/* Ragdoll Fun — character control: an active ragdoll. Keyboard: arrow keys walk, Shift runs, Space / Arrow Up jumps.
 * A state machine decides how much of the body the character controls: stand and getup = hips, torso, legs and feet follow an animation (root
 * motion, foot steps, foot and leg IK), head and arms stay soft on muscles (env.mus, env.tx, env.ty from skeleton.js);
 * air = posture muscles only; limp = no control at all = a plain ragdoll. update() runs before every physics sub-step,
 * only reads the key state and the physics state, and allocates nothing, so the simulation stays deterministic. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  const { I, N, RADIUS, FOOT, SOLE, FEET } = BR.PHYS, SK = BR.skel;

  // movement
  const WALK = 1.8, RUN = 4.5;          // m/s body speed
  const JUMP_UP = 6.4;                  // m/s take-off speed
  const JUMP_BUFFER = 0.12;             // s, a jump pressed just before landing still counts
  const WINDUP = 0.14, WINDUP_DIP = 0.2; // s and share of the leg length: going into the knees before the take-off
  const GAIT = [                        // per speed: half = how far a foot lands ahead of the hips (m), T = swing time (s), lift = foot height (m), cycle = rad per metre for the arms
    { half: 0.2, reach: 0.3, T: 0.3, lift: 0.12, cycle: 6.5, arm: 0.45, bend: 0.5, lean: 0.06 },
    { half: 0.3, reach: 0.4, T: 0.24, lift: 0.28, cycle: 4.2, arm: 0.9, bend: 1.1, lean: 0.22 },
  ];
  // muscles: blend per sub-step towards the target pose (physics.js)
  const MUS = { head: 0.05, arm: 0.04, jump: 0.02, fall: 0.008 }; // jump, fall: arms and legs in the air
  const MUS_BRAKE = 0.2; // share of a soft limb's speed against the body taken away per sub-step (standing, getup): no rubber-band wobble
  const AIR = [0, 0, 0, 0]; // leg angles in the air: [hip A, knee A, hip B, knee B] against the torso
  // when the muscles let go
  const FALL_SPEED = 8, BODY_HIT = 3, WALL_HIT = 7, AIR_LIMP = 2; // m/s foot landing, m/s other body part, m/s wall, s in the air
  const REST_SPEED = 0.6, REST_TIME = 0.8, GETUP_TIME = 1.8, BRUSH_TIME = 1.6; // s unless noted
  // landing on the feet, by the downward speed at touchdown: from LAND_SOFT (m/s) on the crouch gets deeper and longer, at FALL_SPEED it is a fall
  const LAND_SOFT = 5, LAND_TIME = [0.25, 0.7], LAND_DIP = [0.06, 0.3]; // [soft, hardest]: s, share of the leg length
  // feet: the ankle position and pitch come from the ground under heel and ball (foot IK); roll turns the foot on its ball (heel up) or heel (toes up)
  const PITCH_MAX = 0.8;   // rad, a steeper difference between heel and ball is a step, not a slope
  const HEEL_OFF = 0.7;    // rad, how far the heel lifts before the foot leaves the ground
  const TOE_DOWN = 0.08;     // rad of toes still up at which the ball of a landing foot is heard
  const HEEL_STRIKE = 0.3; // rad, toes up when a stepping foot comes down
  const ROLL_RATE = 14, PITCH_RATE = 30; // 1/s
  const TOE_AHEAD = 0.15;  // m, how far the toes reach before the ankle (a step must not end in a wall)
  const LEG_STAND = 0.985;
  const GETUP_BLEND = 0.35;             // share of the getup during which the lying pose turns into the animation
  const STEEP = 1;                      // rise per run of a surface too steep to stand on (45 degrees): the body slides instead
  const DROP = 0.35;                    // m, the biggest step down; further below there is no ground for a foot
  const LAND_TILT = 0.7;                // rad, most the torso may lean for a landing on the feet
  const ROPE_CARRIES = 0.95, ROPE_EASED = 0.85; // rope pull as a share of the body weight: from the first on the rope carries the body (limp), below the second one can get up
  const ACCEL = 14;                     // m/s^2, how fast the walk speed changes
  const SUB_H = BR.PHYS.SUB, G_ACC = BR.PHYS.G;
  // slippery and soft ground (env.surfaceAt, env.wadeAt; materials.js)
  const SLIPPY = 0.2;       // grip under which one can slip and fall
  const SLIP_FALL = 1;      // m of speed difference (integrated) the legs take while pushing on slippery ground, then they fly off
  const SLIP_CALM = 0.6;    // m/s, how fast that wears off while not pushing
  const STUCK_DEPTH = 0.5;  // m, deeper than this in something soft: no walking, no jumping, only the rope helps
  const PLAIN = { grip: 1 }, DRY = { depth: 0, speed: 1, jump: 1 };
  const UPPER_BODY = [I.HEAD, I.SHA, I.SHB], LEG_PARTS = [I.KNA, I.KNB].concat(FEET[0], FEET[1]);
  const POSE_RATE = 12; // 1/s, how fast torso lean and arm angles follow their target while standing: a jump of the hard-placed torso would whip the soft head and arms
  // walls while standing: the animation places the body exactly, so it must not walk into an obstacle
  const WALL_PROBE = [0.55, 0.95, 1.35, 1.55]; // m above the feet (from above a step the feet can take up to the head)
  const WALL_AHEAD = 0.22, WALL_R = 0.12; // m, how far before the root the probes sit, and their radius
  const FOOT_PROBE = 0.45; // m above the feet: an obstacle this high is a wall for a swinging foot, not a step
  const OFF_WALL_SPEED = 2; // m/s, fastest the posed body gives way to a wall
  const pushed = { x: 0, y: 0, nx: 0, ny: 0 };

  const keys = { left: false, right: false, run: false };
  const newSwing = () => ({ on: false, u: 0, sx: 0, by: 0, tx: 0, T: 0.3, lift: 0.1 });
  const newFoot = () => ({ pitch: 0, roll: 0, roll0: 0, bend: 0 });
  const sole = { pitch: 0, ground: false }; // result of footOn
  const S = { fresh: false, slip: 0, stuck: false, buried: false, foot: [newFoot(), newFoot()], vy: 0, g0: { pitch: [0, 0], hx: 0, hy: 0, phi: 0, standY: 0, fx: [0, 0], fy: [0, 0], x: new Float64Array(N), y: new Float64Array(N) }, px: new Float64Array(N), py: new Float64Array(N), rx: 0, ry: 0, vx: 0, P: [{ x: 0, y: 0 }, { x: 0, y: 0 }], mode: 'stand', jumpBuffer: 0, hold: false, restT: 0, getT: 0, brushT: 0, airT: 0, landT: 0, landDur: 1, landDip: 0, windup: 0, jumped: false, fallV: 0, lean: 0, phase: 0, swing: [newSwing(), newSwing()], arms: [0, 0, 0, 0] };

  function setKey(e, down) {
    const k = e.key;
    if (k === 'ArrowLeft') keys.left = down;
    else if (k === 'ArrowRight') keys.right = down;
    else if (k === 'Shift') keys.run = down;
    else if ((k === ' ' || k === 'ArrowUp') && down && !e.repeat) BR.control.jump();
    else return;
    if (k !== 'Shift') e.preventDefault(); // no page scroll, no button activation by Space
  }
  root.addEventListener('keydown', function (e) { setKey(e, true); });
  root.addEventListener('keyup', function (e) { setKey(e, false); });
  root.addEventListener('blur', function () { keys.left = keys.right = keys.run = false; });

  /** Does the circle (x, y, r) overlap an obstacle? */
  function solid(env, x, y, r) {
    const polys = env.polys;
    for (let k = 0; polys && k < polys.length; k++) if (BR.polygon.push(polys[k], x, y, r, pushed)) return true;
    return false;
  }
  /** How far (m, along x) the posed body has to move to get hips, knees and shoulders out of a wall. A part placed inside an obstacle would be thrown out by the physics. */
  function wallShift(env) {
    const polys = env.polys;
    let shift = 0;
    for (let n = 0; n < OFF_WALL.length; n++) {
      const i = OFF_WALL[n], over = Math.max(0, env.left() + RADIUS[i] + 0.01 - env.tx[i]) - Math.max(0, env.tx[i] - (env.right() - RADIUS[i] - 0.01)); // the edges of the level are walls too
      if (Math.abs(over) > Math.abs(shift)) shift = over;
      for (let k = 0; polys && k < polys.length; k++) {
        if (!BR.polygon.push(polys[k], env.tx[i], env.ty[i], RADIUS[i] + 0.01, pushed) || Math.abs(pushed.nx) < 0.9) continue; // floors and slopes are not walls
        if (Math.abs(pushed.x - env.tx[i]) > Math.abs(shift)) shift = pushed.x - env.tx[i];
      }
    }
    return shift;
  }
  function wallAt(env, x, footY) {
    if (x - WALL_R < env.left() || x + WALL_R > env.right()) return true;
    for (let k = 0; k < WALL_PROBE.length; k++) if (solid(env, x, footY - WALL_PROBE[k], WALL_R)) return true;
    return false;
  }

  /** Foot IK: the height of the ankle of a flat or sloped foot at x whose ankle is now at height y, facing f. Leaves the pitch of the sole and
   *  whether there is ground in `sole`. Over a drop the height stays as it is. */
  function footOn(env, x, y, f) {
    const low = y + SOLE, heelX = x + FOOT.heel[0] * f, ballX = x + FOOT.ball[0] * f;
    let heel = env.groundAt(heelX, low), ball = env.groundAt(ballX, low);
    const noHeel = heel - low > DROP, noBall = ball - low > DROP;
    sole.pitch = 0; sole.ground = !(noHeel && noBall);
    if (!sole.ground) return y;
    if (!noHeel && !noBall) sole.pitch = Math.atan2(heel - ball, FOOT.ball[0] - FOOT.heel[0]);
    if (Math.abs(sole.pitch) > PITCH_MAX) sole.pitch = 0; // a step: stand flat on the higher side
    const c = Math.cos(sole.pitch), s = Math.sin(sole.pitch);
    let ankle = Infinity;
    if (!noHeel) ankle = heel - RADIUS[I.HEELA] - (FOOT.heel[1] * c - FOOT.heel[0] * s);
    if (!noBall) ankle = Math.min(ankle, ball - RADIUS[I.BALLA] - (FOOT.ball[1] * c - FOOT.ball[0] * s));
    const mid = env.groundAt(x, low); // a crest between heel and ball
    if (mid - low <= DROP) ankle = Math.min(ankle, mid - SOLE / c);
    return ankle;
  }
  /** Pitch (rad, toes up) of the sole of foot k as the particles lie, at most `most`. */
  function pitchOf(d, k, most) {
    const heel = FEET[k][1], ball = FEET[k][2];
    return Math.max(-most, Math.min(most, Math.atan2(d.y[heel] - d.y[ball], (d.x[ball] - d.x[heel]) * d.face)));
  }
  const tilt = (d, hx, hy) => Math.atan2((d.x[I.SHA] + d.x[I.SHB]) * 0.5 - hx, hy - (d.y[I.SHA] + d.y[I.SHB]) * 0.5);

  const OFF_WALL = [I.HIPA, I.HIPB, I.KNA, I.KNB, I.SHA, I.SHB]; // not the feet: they step up against edges
  /** Is the ground under x (at about height y) too steep to stand on? Both sides must rise the same way, so a step or an edge does not count. */
  function steep(env, x, y) {
    const e = 0.08, g = env.groundAt(x, y), a = g - env.groundAt(x - e, y), b = env.groundAt(x + e, y) - g;
    return a * b > 0 && Math.min(Math.abs(a), Math.abs(b)) > e * STEEP && Math.max(Math.abs(a), Math.abs(b)) < DROP;
  }

  const smooth = (v) => { const t = Math.max(0, Math.min(1, v)); return t * t * (3 - 2 * t); };
  /** Targets for hips, torso and legs from the root (S.rx, S.ry), the feet (S.P) and the lean; then snap the particles there. */
  function poseHard(d, env, lean, w) { // w < 1: only that far from the lying pose towards the animation (start of the getup)
    SK.upper(env, d.face, S.rx, S.ry, lean, S.arms);
    for (let k = 0; k < 2; k++) {
      const ankle = FEET[k][0], hip = k ? I.HIPB : I.HIPA, foot = S.foot[k], c = Math.cos(foot.pitch), s = Math.sin(foot.pitch);
      // rolling: the ankle turns around the point that stays on the ground, the ball (heel up) or the heel (toes up)
      const at = foot.roll < 0 ? FOOT.ball : FOOT.heel, c2 = Math.cos(foot.pitch + foot.roll), s2 = Math.sin(foot.pitch + foot.roll);
      const ax = S.P[k].x + (at[0] * (c - c2) + at[1] * (s - s2)) * d.face, ay = S.P[k].y - at[0] * (s - s2) + at[1] * (c - c2);
      env.tx[ankle] = ax; env.ty[ankle] = ay;
      SK.knee(env, k, env.tx[hip], env.ty[hip], ax, ay, d.face);
      SK.foot(env, k, ax, ay, foot.pitch + foot.roll, foot.bend, d.face);
    }
    for (let n = 0; w < 1 && n < HARD.length; n++) {
      const i = HARD[n], G = S.g0;
      env.tx[i] = G.x[i] + (env.tx[i] - G.x[i]) * w; env.ty[i] = G.y[i] + (env.ty[i] - G.y[i]) * w;
    }
    const out = wallShift(env), most = OFF_WALL_SPEED * SUB_H, shift = Math.max(-most, Math.min(most, out)); // eased: a jump of the body would be a hit too
    if (shift !== 0) { // e.g. the knees going forward into a crouch: the body gives way instead
      S.rx += shift; S.P[0].x += shift; S.P[1].x += shift; S.vx = 0;
      for (let i = 0; i < N; i++) env.tx[i] += shift;
    }
    snap(d, env);
  }
  function startGetup(d, env, hx, hy) {
    const G = S.g0, dx = d.x[I.HEAD] - hx, dy = d.y[I.HEAD] - hy;
    S.mode = 'getup'; S.getT = 0; G.hx = hx; G.hy = hy; G.phi = Math.atan2(dx, -dy) * d.face; // torso angle from upright
    G.fx[0] = d.x[I.ANKA]; G.fy[0] = d.y[I.ANKA]; G.fx[1] = d.x[I.ANKB]; G.fy[1] = d.y[I.ANKB];
    for (let k = 0; k < 2; k++) { G.pitch[k] = pitchOf(d, k, Math.PI); S.foot[k].roll = S.foot[k].bend = 0; }
    G.standY = env.groundAt(hx, G.hy) - LEG_STAND * BR.PHYS.LEG;
    for (let i = 0; i < N; i++) { S.px[i] = G.x[i] = d.x[i]; S.py[i] = G.y[i] = d.y[i]; }
    S.swing[0].on = S.swing[1].on = false;
  }
  /** Leaving the ground: the body keeps only its travel speed. The step animation moves single limbs fast, which would start a spin. */
  function takeOff(d) { for (let i = 0; i < N; i++) { d.ox[i] = d.x[i] - S.vx * SUB_H; d.oy[i] = d.y[i]; } }
  /** A sound event of the feet at x: on what is under them (in mud it sounds like mud). */
  function sound(env, kind, strength, x, y) {
    if (!env.events) return;
    const wade = env.wadeAt ? env.wadeAt(x, env.groundAt(x, y)) : DRY;
    const mat = wade.depth > 0.05 ? wade.mat : env.surfaceAt ? env.surfaceAt(x, y).id : 'concrete';
    env.events.push(kind, mat, strength, x);
    if (mat === 'sand' && env.sand) env.sand.imprint(x, y);
  }
  /** The feet fly off forwards (dir), the upper body drops back. Ground friction is an outside force: the one place where rotation is added. */
  function slipOver(d, env, dir) {
    sound(env, 'slip', 0.8, S.rx, S.ry + 0.4);
    liftClear(d, env); takeOff(d);
    for (let n = 0; n < LEG_PARTS.length; n++) { const i = LEG_PARTS[n]; d.ox[i] -= dir * 2.5 * SUB_H; d.oy[i] += 1.5 * SUB_H; }
    for (let n = 0; n < UPPER_BODY.length; n++) d.ox[UPPER_BODY[n]] += dir * 1.5 * SUB_H;
    S.mode = 'limp'; S.restT = S.slip = S.windup = 0; S.jumped = false; S.swing[0].on = S.swing[1].on = false;
  }
  /** How much the ground falls away to the right at x: rise per run of an even slope, 0 on flat ground, steps and edges. */
  function slopeAt(env, x, y) {
    const e = 0.15, g = env.groundAt(x, y), a = g - env.groundAt(x - e, y), b = env.groundAt(x + e, y) - g;
    return a * b > 0 && Math.abs(a - b) < 0.03 && Math.abs(a + b) < 2 * e * STEEP ? (a + b) / (2 * e) : 0;
  }
  /** An arm on a taut rope follows the rope, not the pose: muscles pulling it away would stretch the rope and throw the body down again. */
  function yieldToRopes(d, env) {
    const ropes = env.ropes;
    for (let r = 0; ropes && r < ropes.length; r++) {
      const rope = ropes[r], hand = rope.hold;
      if (rope.on && rope.pre + Math.hypot(d.x[hand] - rope.ax, d.y[hand] - rope.ay) > rope.L) env.mus[hand] = env.mus[hand - 1] = 0;
    }
  }
  /** Jump (wanted): legs tucked and arms forward on the way up, legs reaching for the ground on the way down. Fall: arms up and searching. */
  function airPose(d, env) {
    const x = d.x, y = d.y, hx = (x[I.HIPA] + x[I.HIPB]) * 0.5, hy = (y[I.HIPA] + y[I.HIPB]) * 0.5, lean = tilt(d, hx, hy) * d.face;
    const down = smooth((S.vy + 1) / 3), wave = Math.sin(S.airT * 9);
    // arm angles against the torso: positive = forward and up; SK.upper takes them from straight down, so take the lean off
    if (S.jumped) {
      setArms(1.9 - 0.7 * down - lean, 2.3 - 0.6 * down - lean, 1.6 - 0.6 * down - lean, 2.1 - 0.5 * down - lean);
      AIR[0] = 1 - 0.5 * down; AIR[1] = -1.5 + down; AIR[2] = 0.4; AIR[3] = -1.1 + 0.6 * down;
    } else {
      setArms(2.3 + 0.4 * wave - lean, 2.7 + 0.4 * wave - lean, 1.9 - 0.4 * wave - lean, 2.4 - 0.4 * wave - lean);
      AIR[0] = 0.4 + 0.25 * wave; AIR[1] = -0.7; AIR[2] = 0.1 - 0.25 * wave; AIR[3] = -0.6;
    }
    SK.upper(env, d.face, hx, hy, lean, S.arms);
    SK.legs(env, d.face, lean, AIR);
    const k = S.jumped ? MUS.jump : MUS.fall, mus = env.mus;
    env.musFree = true;
    mus[I.HEAD] = mus[I.ELA] = mus[I.HNA] = mus[I.ELB] = mus[I.HNB] = mus[I.KNA] = mus[I.KNB] = k;
    for (let n = 0; n < 2; n++) for (let e = 0; e < 4; e++) mus[FEET[n][e]] = k;
  }
  /** Move the whole body up until nothing is inside an obstacle. A crouch on a slope puts knees or feet into it, and the physics would throw
   *  them out at the take-off. Moving everything together changes no velocity and no limb length. */
  function liftClear(d, env) {
    let lift = 0;
    for (let tries = 0; tries < 40; tries++) {
      let inside = false;
      for (let i = 0; !inside && i < N; i++) inside = solid(env, d.x[i], d.y[i] - lift, RADIUS[i] - 0.005);
      if (!inside) break;
      lift += 0.02;
    }
    for (let i = 0; i < N; i++) { d.y[i] -= lift; d.oy[i] -= lift; }
  }
  function startSwing(sw, foot, sx, sy, tx, T, lift) { foot.roll0 = foot.roll; sw.on = true; sw.u = 0; sw.by = sy; sw.sx = sx; sw.tx = tx; sw.T = T; sw.lift = lift; }
  /** Arm angles; k < 1 only moves them that fraction of the way (standing). */
  function setArms(a1, a2, b1, b2, k) {
    const a = S.arms, t = k === undefined ? 1 : k;
    a[0] += (a1 - a[0]) * t; a[1] += (a2 - a[1]) * t; a[2] += (b1 - a[2]) * t; a[3] += (b2 - a[3]) * t;
  }
  const HARD = [I.HIPA, I.HIPB, I.SHA, I.SHB, I.KNA, I.KNB].concat(FEET[0], FEET[1]); // particles the animation places exactly (stand, getup)
  /** Put the animated particles on their targets; their velocity is the animation's own step, not what the constraints did to them. */
  function snap(d, env) {
    for (let n = 0; n < HARD.length; n++) {
      const i = HARD[n];
      d.ox[i] = S.fresh ? env.tx[i] : S.px[i]; d.oy[i] = S.fresh ? env.ty[i] : S.py[i]; d.x[i] = env.tx[i]; d.y[i] = env.ty[i]; S.px[i] = d.x[i]; S.py[i] = d.y[i];
    }
    S.fresh = false;
  }
  /** Take over from physics: the hips become the root, the feet stand where they are, snapped to the ground. */
  function enterStand(d, env, hx, hy) {
    S.mode = 'stand'; S.slip = 0; S.fresh = true; // the first snap onto the ground gives no speed
    S.windup = 0; S.jumped = false; S.rx = hx; S.ry = hy; S.vx = 0; S.swing[0].on = S.swing[1].on = false;
    for (let k = 0; k < 2; k++) {
      const a = FEET[k][0], foot = S.foot[k];
      S.P[k].x = d.x[a]; S.P[k].y = footOn(env, d.x[a], d.y[a], d.face);
      foot.pitch = pitchOf(d, k, PITCH_MAX); foot.roll = foot.bend = 0; // from the angle the foot has right now
    }
    for (let i = 0; i < N; i++) { S.px[i] = d.x[i]; S.py[i] = d.y[i]; }
    S.vx = (d.x[I.HIPA] - d.ox[I.HIPA]) / SUB_H;
    // carry on from the torso angle the body has right now
    S.lean = tilt(d, hx, hy) * d.face;
  }

  BR.control = {
    keys,
    mode: function () { return S.mode; },
    /** Something knocks the standing figure over (falling sand). */
    knock: function () { if (S.mode === 'stand' || S.mode === 'getup') { S.mode = 'limp'; S.restT = S.windup = 0; S.jumped = false; S.swing[0].on = S.swing[1].on = false; } },
    /** True from sinking deep into something soft until the body is out of it again. */
    stuck: function () { return S.stuck; },
    /** Request a jump; it happens as soon as a foot is on the ground (within a short buffer). */
    jump: function () { S.jumpBuffer = JUMP_BUFFER; },
    /** The pointer holds a body part: the muscles let go while it does. */
    setHold: function (on) { S.hold = on; },
    /** Start over: standing on whatever the feet touch. */
    reset: function (d, env) {
      S.restT = S.getT = S.brushT = S.airT = S.landT = S.windup = S.phase = S.jumpBuffer = 0; S.hold = S.stuck = S.buried = false;
      enterStand(d, env, (d.x[I.HIPA] + d.x[I.HIPB]) * 0.5, (d.y[I.HIPA] + d.y[I.HIPB]) * 0.5);
    },

    /** Steer the ragdoll for one sub-step h. env needs: tx, ty, mus (Float64Array N), groundAt(x, y), left(), right(); polys (the obstacles) block walking. */
    update: function (d, env, h) {
      const x = d.x, y = d.y, mus = env.mus;
      S.jumpBuffer = Math.max(0, S.jumpBuffer - h);
      S.landT = Math.max(0, S.landT - h);
      env.posed = S.mode === 'stand' || S.mode === 'getup'; // the animation places the body: its moves break no glass
      mus.fill(0); env.musFree = false; env.musBrake = S.mode === 'stand' || S.mode === 'getup' ? MUS_BRAKE : 0;

      let vy = 0; for (let i = 0; i < N; i++) vy += (y[i] - d.oy[i]) * BR.PHYS.MASS_FRAC[i];
      S.vy = vy / h; // downward speed of the centre of mass: a landing is judged by it, not by a swinging foot
      const hx = (x[I.HIPA] + x[I.HIPB]) * 0.5, hy = (y[I.HIPA] + y[I.HIPB]) * 0.5;
      if (env.wadeAt) {
        const ground = env.groundAt(hx, hy), depth = env.wadeAt(hx, ground).depth;
        // buried: the sand stands above the hips. Only a rope helps, as in a deep mud hole
        S.buried = !!env.sand && env.sand.surface(hx, hy) < hy - 0.15;
        if (S.buried || (depth > STUCK_DEPTH && hy > ground - depth - 0.1)) S.stuck = true; else if (S.stuck && !env.wet(d)) S.stuck = false;
        if (S.buried) this.knock();
      }
      // --- the muscles let go
      if (S.mode !== 'limp' && (d.pull > ROPE_CARRIES || S.hold || (S.mode !== 'getup' && d.impactBody > BODY_HIT) || (S.mode === 'air' && d.impactFoot > 0 && S.vy > FALL_SPEED) || (S.mode === 'air' && d.impactWall > WALL_HIT) || S.airT > AIR_LIMP)) {
        S.mode = 'limp'; S.restT = 0; S.airT = 0; S.windup = 0; S.jumped = false; S.swing[0].on = S.swing[1].on = false;
      }
      if (S.mode === 'limp') {
        // lying still on a surface for a while -> get up
        if (d.contactAge < 0.4 && d.comSpeed(h) < REST_SPEED) S.restT += h; else S.restT = 0;
        if (S.restT > REST_TIME && !S.buried && !(d.pull > ROPE_EASED) && !S.hold && env.groundAt(hx, hy) - (hy + LEG_STAND * BR.PHYS.LEG) <= DROP && !steep(env, hx, hy)) startGetup(d, env, hx, hy);
        return;
      }

      const dir = (keys.right ? 1 : 0) - (keys.left ? 1 : 0), run = keys.run ? 1 : 0, g = GAIT[run], vel = run ? RUN : WALK;
      let lean = 0, u = 1;

      if (S.mode === 'getup') {
        // animation from the lying pose: the torso turns up around the hips, the feet come under the hips, the hips rise
        S.getT += h / GETUP_TIME; u = Math.min(1, S.getT);
        const q = smooth(u / 0.7), r = smooth((u - 0.3) / 0.7), G = S.g0, f = d.face;
        lean = G.phi * (1 - q); // G.phi already counts from the facing
        S.rx = G.hx; S.ry = G.hy + (G.standY - G.hy) * r - 0.2 * Math.sin(Math.PI * r);
        for (let k = 0; k < 2; k++) {
          const e = smooth(u / 0.8), tx = G.hx + f * (k ? -0.06 : 0.06), ty = Math.min(env.groundAt(tx, G.fy[k]), env.groundAt(G.hx, G.hy) + DROP) - SOLE; // no reaching down past an edge
          footOn(env, tx, ty, f); S.foot[k].pitch = G.pitch[k] + (sole.pitch - G.pitch[k]) * e;
          S.P[k].x = G.fx[k] + (tx - G.fx[k]) * e; S.P[k].y = G.fy[k] + (ty - G.fy[k]) * e - 0.15 * Math.sin(Math.PI * e);
        }
        setArms(0.9 * (1 - u) + 0.08 * u, 1.4 * (1 - u) + 0.5 * u, 0.6 * (1 - u) - 0.05 * u, 1.1 * (1 - u) + 0.4 * u);
        poseHard(d, env, lean, smooth(u / GETUP_BLEND)); // no jump from the lying pose: that would fling the body
        mus[I.HEAD] = MUS.head * u; mus[I.ELA] = mus[I.HNA] = mus[I.ELB] = mus[I.HNB] = MUS.arm;
        yieldToRopes(d, env);
        if (S.getT >= 1) { enterStand(d, env, S.rx, S.ry); S.brushT = BRUSH_TIME; }
        return;
      } else if (S.mode === 'air') {
        // pure physics, no muscles; a foot touching down under an upright torso -> stand, else it tumbles
        S.airT += h;
        S.fallV = Math.max(S.fallV, S.vy); // the speed before the touchdown: the legs have already slowed the body when it is noticed
        // (only with ground under the hips: a foot left behind on a ledge does not carry a body that is past the edge)
        if (d.onGround && d.groundAge === 0 && S.airT > 0.1 && env.groundAt(hx, hy) - (hy + LEG_STAND * BR.PHYS.LEG) <= DROP && !steep(env, hx, hy + 0.5)) {
          if (Math.abs(tilt(d, hx, hy)) > LAND_TILT) { S.mode = 'limp'; S.restT = 0; return; }
          const hard = Math.max(0, Math.min(1, (S.fallV - LAND_SOFT) / (FALL_SPEED - LAND_SOFT)));
          enterStand(d, env, hx, hy);
          sound(env, 'land', 0.45 + 0.55 * hard, hx, hy + 0.4);
          S.landT = S.landDur = LAND_TIME[0] + (LAND_TIME[1] - LAND_TIME[0]) * hard; S.landDip = LAND_DIP[0] + (LAND_DIP[1] - LAND_DIP[0]) * hard;
        }
      }

      if (S.mode === 'stand') {
        S.airT = 0;
        if (dir !== 0 && d.face !== dir) { d.flip(S.rx); S.P[0].x = 2 * S.rx - S.P[0].x; S.P[1].x = 2 * S.rx - S.P[1].x; S.swing[0].on = S.swing[1].on = false; }
        // root motion: the hips glide at the walk speed
        // how far into the knees: a landing holds deep first and then rises, a jump dips before the take-off
        const landing = S.landT > 0 ? S.landDip * smooth((S.landDur - S.landT) / 0.09) * smooth(S.landT / (0.75 * S.landDur)) : 0; // down quickly, up gently
        const windup = S.windup > 0 ? WINDUP_DIP * Math.sin(Math.PI * 0.6 * (1 - S.windup / WINDUP)) : 0;
        const groundY = env.groundAt(S.rx, S.ry + 0.4), wade = env.wadeAt ? env.wadeAt(S.rx, groundY) : DRY;
        const depth = wade.depth, speed = wade.speed, jumpShare = wade.jump, stuck = depth > STUCK_DEPTH;
        const grip = depth > 0 || !env.surfaceAt ? PLAIN.grip : env.surfaceAt(S.rx, S.ry + 0.4).grip, slippy = grip < SLIPPY;
        const want = stuck ? 0 : dir * vel * speed * (1 - Math.min(1, landing * 2)); // a hard landing stops the walk for a moment
        S.vx += Math.max(-ACCEL * grip * h, Math.min(ACCEL * grip * h, want - S.vx));
        if (grip < 1) { const k = slopeAt(env, S.rx, S.ry + 0.4); S.vx += G_ACC * (k / Math.sqrt(1 + k * k)) * (1 - grip) * h; }
        // pushing on slippery ground wears the balance down until the feet fly off
        if (slippy && want !== 0) S.slip += Math.abs(want - S.vx) * h; else S.slip = Math.max(0, S.slip - SLIP_CALM * h);
        if (S.slip > SLIP_FALL) { slipOver(d, env, dir); return; }
        const nextX = Math.max(env.left() + 0.3, Math.min(env.right() - 0.3, S.rx + S.vx * h)), way = Math.sign(nextX - S.rx);
        const footY = Math.min(S.ry + LEG_STAND * BR.PHYS.LEG, env.groundAt(S.rx, S.ry + 0.4));
        if (way !== 0 && wallAt(env, nextX + way * WALL_AHEAD, footY)) S.vx = 0; else S.rx = nextX;
        // gait: a foot behind the hips by more than half a step swings to land half a step ahead
        const sw = S.swing, P = S.P, moving = Math.abs(S.vx) > 0.3;
        const sliding = slippy && dir === 0 && moving;
        if (sliding) { // both feet glide along under the hips, no steps
          sw[0].on = sw[1].on = false; P[0].x += S.vx * h; P[1].x += S.vx * h;
        } else if (!sw[0].on && !sw[1].on) {
          if (moving) {
            const sgn = S.vx > 0 ? 1 : -1, b0 = (S.rx - P[0].x) * sgn, b1 = (S.rx - P[1].x) * sgn, k = b0 > b1 ? 0 : 1, behind = k ? b1 : b0, stance = k ? b0 : b1;
            if (behind > g.half || (Math.abs(b0) < 0.12 && Math.abs(b1) < 0.12)) {
              // the standing foot must not trail further than the leg reaches while this one swings
              const T = Math.max(0.12, Math.min(g.T, (g.reach - stance) / Math.max(0.5, Math.abs(S.vx))));
              let tx = S.rx + sgn * (Math.abs(S.vx) * T + g.half);
              while ((tx - S.rx) * sgn > 0.1 && solid(env, tx + sgn * TOE_AHEAD, footY - FOOT_PROBE, 0.1)) tx -= sgn * 0.1; // do not step into a wall
              startSwing(sw[k], S.foot[k], P[k].x, P[k].y, tx, T, g.lift + Math.min(depth, 0.2)); // feet come high out of the mud
              if (depth > 0.05) sound(env, 'lift', 0.5, P[k].x, P[k].y);
            }
          } else {
            // standing: bring a stray foot back under the hips
            const e0 = P[0].x - (S.rx + d.face * 0.06), e1 = P[1].x - (S.rx - d.face * 0.06), k = Math.abs(e0) > Math.abs(e1) ? 0 : 1;
            if (Math.abs(k ? e1 : e0) > 0.2) startSwing(sw[k], S.foot[k], P[k].x, P[k].y, S.rx + d.face * (k ? -0.06 : 0.06), 0.3, 0.06);
          }
        }
        let tyHip = -1e9; const reach = (LEG_STAND - Math.max(landing, windup)) * BR.PHYS.LEG;
        for (let k = 0; k < 2; k++) {
          const f = sw[k], foot = S.foot[k];
          let carries = false, roll = 0, bend = 0, pitch = 0; // a swinging foot or one over a drop carries no weight
          if (f.on) {
            f.u += h / f.T;
            const t = Math.min(1, f.u), e = t * t * (3 - 2 * t);
            P[k].x = f.sx + (f.tx - f.sx) * e;
            f.by = footOn(env, P[k].x, f.by, d.face); pitch = sole.pitch;
            P[k].y = f.by - f.lift * Math.sin(Math.PI * t);
            // from the pushed-off toes to the heel first
            foot.roll = foot.roll0 + ((f.lift >= GAIT[0].lift ? HEEL_STRIKE : 0) - foot.roll0) * smooth(t / 0.65);
            foot.bend *= Math.max(0, 1 - h * ROLL_RATE);
            if (t >= 1) { f.on = false; P[k].y = f.by; sound(env, 'step', moving ? (run ? 0.8 : 0.5) : 0.2, P[k].x, f.by); }
          } else {
            P[k].y = footOn(env, P[k].x, P[k].y, d.face); pitch = sole.pitch;
            carries = sole.ground;
            const behind = moving ? (S.rx - P[k].x) * Math.sign(S.vx) : 0; // the heel lifts as the foot falls behind; the toes stay down
            roll = -HEEL_OFF * smooth((behind - 0.04) / g.half);
            if (foot.roll > TOE_DOWN && foot.roll + (roll - foot.roll) * Math.min(1, h * ROLL_RATE) <= TOE_DOWN) sound(env, 'toe', run ? 0.6 : 0.35, P[k].x, P[k].y); // the sole rolls down onto the toes
            foot.roll += (roll - foot.roll) * Math.min(1, h * ROLL_RATE);
            bend = Math.max(0, -foot.roll); foot.bend = bend;
          }
          foot.pitch += (pitch - foot.pitch) * Math.min(1, h * PITCH_RATE);
          if (carries) {
            const dx = Math.max(-reach + 0.1, Math.min(reach - 0.1, S.rx - P[k].x));
            tyHip = Math.max(tyHip, P[k].y - Math.sqrt(reach * reach - dx * dx));
          }
        }
        if (steep(env, S.rx, S.ry + 0.4)) { liftClear(d, env); takeOff(d); S.mode = 'air'; S.airT = S.fallV = 0; sw[0].on = sw[1].on = false; return; }
        // the hips are past the edge: fall
        if (env.groundAt(S.rx, S.ry + 0.4) - (S.ry + LEG_STAND * BR.PHYS.LEG) > DROP) { liftClear(d, env); takeOff(d); S.mode = 'air'; S.airT = S.fallV = 0; sw[0].on = sw[1].on = false; return; }
        if (tyHip < -1e8) tyHip = S.ry; // both feet in the air for a moment
        S.ry += (tyHip - S.ry) * Math.min(1, h * 25);
        // pose: steps, arms, lean
        const ease = Math.min(1, h * POSE_RATE);
        if (slippy && (moving || S.slip > 0.1)) { // arms paddling for balance
          S.phase += h * 14; lean = -0.15;
          const a = 1.4 + 0.8 * Math.sin(S.phase), b = 1.4 - 0.8 * Math.sin(S.phase);
          setArms(a, a + 0.5, b, b + 0.5, ease); S.brushT = 0;
        } else if (moving) {
          S.phase += Math.abs(S.vx) * h * g.cycle; lean = g.lean;
          const a = g.arm * Math.sin(S.phase);
          setArms(a, a + g.bend, -a, -a + g.bend, ease); S.brushT = 0;
        } else if (S.windup > 0) setArms(-0.7, -0.4, -0.8, -0.5, ease); // arms swing back
        else if (S.brushT > 0) {
          S.brushT -= h; setArms(0.5 + 0.3 * Math.sin(S.brushT * 16), 1.7, -0.05, 0.15, ease); // brushing the dust off
        } else setArms(0.08, 0.25, -0.05, 0.15, ease);
        lean += landing * 0.8 + windup * 1.4;
        S.lean += (lean - S.lean) * ease;
        poseHard(d, env, S.lean, 1); // hips, torso and legs follow the animation exactly; head and arms stay soft
        mus[I.HEAD] = MUS.head; mus[I.ELA] = mus[I.HNA] = mus[I.ELB] = mus[I.HNB] = MUS.arm;
        yieldToRopes(d, env);
        // jump
        if (stuck) S.jumpBuffer = 0;
        if (S.jumpBuffer > 0 && S.windup <= 0 && S.landT <= 0) { S.windup = WINDUP; S.jumpBuffer = 0; S.brushT = 0; }
        if (S.windup > 0 && (S.windup -= h) <= 0) {
          sound(env, 'step', 0.9, S.rx, S.ry + 0.4); // pushing off
          S.windup = 0; S.jumped = true; // against a wall there is no way forward: straight up
          const go = dir !== 0 && !wallAt(env, S.rx + dir * (WALL_AHEAD + 0.15), env.groundAt(S.rx, S.ry + 0.4)) ? dir : 0;
          if (go === 0) S.vx = 0;
          liftClear(d, env); takeOff(d); d.kick(go * (run ? RUN * 1.1 : WALK * 1.9) * jumpShare, -JUMP_UP * jumpShare); d.groundAge = 1; S.jumpBuffer = 0; S.mode = 'air'; S.airT = S.fallV = 0;
          sw[0].on = sw[1].on = false;
        }
        return;
      }

      // --- air: the muscles only shape the posture against the torso (physics keeps flight path and spin, env.musFree)
      if (S.mode === 'air') airPose(d, env);
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
