/* Ragdoll Fun — character control: an active ragdoll. Keyboard: arrow keys walk, Shift runs, Space / Arrow Up jumps; on a rope Arrow Up / Down
 * climbs and lets out, on a ledge Arrow Up / Space pulls up and Arrow Down lets go; standing, Arrow Down crouches.
 * A state machine decides how much of the body the character controls: stand and getup = hips, torso, legs and feet follow an animation (root
 * motion, foot steps, foot and leg IK), head and arms stay soft on muscles (env.mus, env.tx, env.ty from skeleton.js);
 * air = posture muscles only; limp = no control at all = a plain ragdoll; climb = the rope gets shorter, muscles only shape the posture;
 * scramble (all fours on a steep face) and hang and pull-up on a ledge (ledge.js) are animation again. update() runs before every physics sub-step,
 * only reads the key state and the physics state, and allocates nothing, so the simulation stays deterministic. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  const { I, N, RADIUS, FOOT, SOLE, FEET } = BR.PHYS, SK = BR.skel, LG = BR.ledge;

  // movement
  const WALK = 1.8, RUN = 4.5;          // m/s body speed
  const JUMP_UP = 6.4;                  // m/s take-off speed
  const JUMP_BUFFER = 0.12;             // s, a jump pressed just before landing still counts
  const WINDUP = 0.14, WINDUP_DIP = 0.2; // s and share of the leg length: going into the knees before the take-off
  const GAIT = [                        // per speed: half = how far a foot lands ahead of the hips (m), T = swing time (s), lift = foot height (m), cycle = rad per metre for the arms
    { half: 0.2, reach: 0.3, T: 0.3, lift: 0.12, cycle: 6.5, arm: 0.45, bend: 0.5, lean: 0.06 },
    { half: 0.3, reach: 0.4, T: 0.24, lift: 0.28, cycle: 4.2, arm: 0.9, bend: 1.1, lean: 0.22 },
  ];
  // slopes (grade = rise per run, smoothed, positive uphill in the facing): speed is measured along the ground and drops further, steps get
  // shorter, the torso leans into a climb and back on the way down, the knees bend
  const UP_SLOW = 0.2, DOWN_SLOW = 0.12, SHORT_STEP = 0.3; // shares per grade
  const UP_LEAN = 0.45, DOWN_LEAN = 0.25, STAND_LEAN = 0.4; // rad per grade; STAND_LEAN: share of it left when standing around
  const SLOPE_DIP = 0.18, UP_ARM = 0.5, GRADE_RATE = 8;    // leg lengths into the knees per grade, more arm swing per grade uphill, 1/s
  const HIP_X = [BR.PHYS.REST[I.HIPA][0], BR.PHYS.REST[I.HIPB][0]]; // m, each hip ahead of the hip centre: a foot steps around its own hip
  // muscles: blend per sub-step towards the target pose (physics.js)
  const MUS = { head: 0.05, arm: 0.04, jump: 0.02, fall: 0.008 }; // jump, fall: arms and legs in the air
  const MUS_BRAKE = 0.2; // share of a soft limb's speed against the body taken away per sub-step (standing, getup): no rubber-band wobble
  const AIR = [0, 0, 0, 0]; // leg angles in the air: [hip A, knee A, hip B, knee B] against the torso
  // when the muscles let go
  const FALL_SPEED = 8, BODY_HIT = 3, WALL_HIT = 7, AIR_LIMP = 2; // m/s foot landing, m/s other body part, m/s wall, s in the air
  const REST_SPEED = 0.6, REST_TIME = 0.8, GETUP_TIME = 1.8, CURSE_TIME = 1.7; // s unless noted
  // cursing at the sky (silent), one movement out of the getup: s before its end at which the fist starts up, s to raise it, to shake it twice and
  // to let it sink again
  const CURSE_LEAD = 0.45, CURSE_UP = 0.45, CURSE_SHAKING = 0.7, CURSE_DOWN = CURSE_TIME - CURSE_UP - CURSE_SHAKING;
  const CURSE_HEAD = 0.5, CURSE_LEAN = 0.14, CURSE_STEP = 0.21, CURSE_MUS = 0.12; // rad of the head thrown back, rad of the torso, m the back foot steps back, arm muscles
  // landing on the feet, by the downward speed at touchdown: from LAND_SOFT (m/s) on the crouch gets deeper and longer, at FALL_SPEED it is a fall
  const LAND_SOFT = 5, LAND_TIME = [0.25, 0.7], LAND_DIP = [0.06, 0.3]; // [soft, hardest]: s, share of the leg length
  // feet: the ankle position and pitch come from the ground under heel and ball (foot IK); roll turns the foot on its ball (heel up) or heel (toes up)
  const PITCH_MAX = 0.8;   // rad, a steeper difference between heel and ball is a step, not a slope
  const HEEL_OFF = 0.7;    // rad, how far the heel lifts before the foot leaves the ground
  const TOE_DOWN = 0.08;     // rad of toes still up at which the ball of a landing foot is heard
  // how far a posed foot turns against its shin and its toes against the sole (rad, positive = up), just inside the joint limits (physics.js)
  const ANKLE_UP = 0.58, ANKLE_DOWN = 0.84, TOE_UP = 0.94, TOE_UNDER = -0.06;
  const SHIN_UP = 2.4, SHIN_FADE = 0.7; // rad from hanging straight down: a shin turned this far up leaves the foot alone, fading in below
  const HEEL_STRIKE = 0.3; // rad, toes up when a stepping foot comes down
  const ROLL_RATE = 14, PITCH_RATE = 30; // 1/s
  const TOE_AHEAD = 0.15;  // m, how far the toes reach before the ankle (a step must not end in a wall)
  const LEG_STAND = 0.985;
  const SINK_RATE = 3;                  // m/s, how fast a foot without ground under it sinks to the length of the leg
  const GETUP_BLEND = 0.35;             // share of the getup during which the lying pose turns into the animation
  const STEEP = 1;                      // rise per run of a surface too steep to stand on (45 degrees): the body slides instead
  const KNEEL_IN = 0.06;                // m, a knee this far under the floor kneels fully
  const FEET_IN = 0.55;                 // share of the getup after which the feet are under the hips
  const DROP = 0.35;                    // m, the biggest step down; further below there is no ground for a foot
  const LAND_TILT = 0.7;                // rad, most the torso may lean for a landing on the feet
  const ROPE_CARRIES = 0.95; // rope pull as a share of the body weight: from here on a rope carries a body that has no footing (air, stuck)
  // bracing against a rope (standing, getup). Shares of the body weight: how much of it a rope may take off the feet, and how much it may pull
  // sideways per weight left on them on a surface of full grip; getting up asks for a reserve (BRACE_GETUP), so the figure does not flip to and fro
  const BRACE_UP = 0.9, BRACE_GRIP = 1.7, BRACE_GETUP = 0.9;
  // the brace: below BRACE_MIN of sideways pull none; most lean (rad), lean per rad of the physical angle (cartoon), m the foot on the anchor
  // side goes out, leg lengths into the knees
  const BRACE_MIN = 0.1, BRACE_LEAN = 0.55, BRACE_GAIN = 1.8, BRACE_FOOT = 0.55, BRACE_DIP = 0.14, BRACE_RATE = 5, BRACE_SLOW = 0.3; // BRACE_SLOW: least share of the walk speed away from the anchor
  // crouching (Arrow Down while standing): m/s, leg lengths into the knees, rad of torso lean, shorter steps (share), 1/s into and out of it
  const CROUCH_WALK = 1.1, CROUCH_DIP = 0.42, CROUCH_LEAN = 0.65, CROUCH_STEP = 0.35, CROUCH_RATE = 7;
  const HEADROOM = [1.55, 1.75], HEADROOM_X = [-0.2, 0, 0.25]; // m above the feet and before the root that have to be free to stand up
  const REACH_SLACK = 0.1; // m a rope may be short of a standing figure's raised hand: still one to stand with
  const HANG_SPEED = 1.2;  // m/s, fastest a figure dangling on a rope puts its feet down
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
  // climbing a rope: m/s of rope taken in (in strokes) and let out, rad/s of the strokes; how far above the hips the rope must lead away
  const CLIMB_UP = 0.9, CLIMB_DOWN = 1.6, STROKE = 9, OVERHEAD = 0.3, OVERSWING = 1, CLIMB_END = 0.12; // CLIMB_END: m of rope left below the anchor or pivot
  const CLIMB_STRETCH = 0.25; // share of its length a rope may be stretched before climbing stops taking it in (two ropes against each other)
  // ledges (ledge.js): m from the shoulder within which a hand gets hold, from which the arms reach out; m/s of falling up to which one can hold on
  const GRIP_REACH = 0.72, SEE_REACH = 1.4, GRIP_FALL = 9, GRIP_RISE = 2.5; // GRIP_RISE: m/s upwards from which on one flies past
  const OVER_REACH = 0.6, OVER_SEARCH = 1, OVER_SPEED = 0.5; // m before the edge where the hips may be, m around them the edge is looked for, m/s that count as coming closer
  const OVER_CLEAR = 0.08; // m the ankles must be predicted above an edge to count as clearing it: the toes hang lower
  const REGRAB = 0.45, HANG_WAIT = 0.15, PULL_TIME = 1.1, PULL_BLEND = 0.15, SWING_LEN = 0.9, SWING_DAMP = 2.5, SWING_MOST = 0.7; // s, s, s, m, 1/s, rad

  // all fours (scramble) on a steep face, per material (materials.js, crawl). Metres along the surface from the point under the hips
  const CRAWL = [1, 1.8], CRAWL_DOWN = 0.8;          // m/s along the surface: climbing (walk, run), backing down
  const SLIDE_ACC = 6, SLIDE_MOST = 4;                // m/s², m/s: sliding down a face (Shift and down), from the speed of backing down
  const HASTE = 1.7;                                  // Shift on a rope (up and down) and pulling up on a ledge: this much faster
  const CRAWL_HIP = 0.46, CRAWL_RAISE = 0.03;        // m of the hips off the surface; rad the shoulders are higher than the hips
  const HAND_U = 0.74, FOOT_U = -0.24, HAND_OUT = 0.065; // m, where hands and feet work around, and how far a hand's middle is off the surface
  const PACE = 0.42, PLANTED = 0.6, PACE_LIFT = 0.12;   // m a limb stays planted over, the share of the cycle it does, m it is lifted
  const PAIR = [0, 0.5];                             // cycle offset: hand and foot of different sides move together
  const TOE_DIG = 0.9;                              // rad, the heel off the face on all fours, the toes staying on it (within the ankle's limit)
  const CRAWL_SLACK = 1.05;                           // how far past `to` a face still counts: one limit to get on it, to move and to hold on
  const CRAWL_BLEND = 0.25, CRAWL_OFF = 0.75;        // s into the pose; share of `from` below which one stands up again
  const FACE_STEP = 0.15, FACE_SAMPLES = 4;          // m, how a face is felt for: evenly steep all along, so stairs are none
  const FACE_DOWN = 0.45;                            // m below an edge where one starts to back down
  const TOP_AHEAD = 0.6, RISE = 0.4;                 // m over the crest where one stands up, s it takes
  const CREST_OVER = 0.75, CREST_BLEND = 0.55;       // m ahead the other side of a peak is taken hold of, s of getting over
  const NONE = { from: 9, to: 0, slip: 0 }, FALLBACK = { from: 0.7, to: 1.7, slip: 0 };
  const LIMB_HARD = [I.ELA, I.HNA, I.ELB, I.HNB];
  const hold = { x: 0, y: 0 };
  const keys = { left: false, right: false, run: false, up: false, down: false };
  const newSwing = () => ({ on: false, u: 0, sx: 0, sy: 0, ey: 0, by: 0, tx: 0, T: 0.3, lift: 0.1 });
  const newFoot = () => ({ pitch: 0, roll: 0, roll0: 0, bend: 0 });
  const sole = { pitch: 0, ground: false }; // result of footOn
  const S = { grade: 0, stride: 0, crawlT: 0, blend: 0, riseT: 0, fresh: false, slip: 0, stuck: false, buried: false, foot: [newFoot(), newFoot()], vy: 0, g0: { pitch: [0, 0], hx: 0, hy: 0, phi: 0, standY: 0, fx: [0, 0], fy: [0, 0], x: new Float64Array(N), y: new Float64Array(N) }, px: new Float64Array(N), py: new Float64Array(N), rx: 0, ry: 0, vx: 0, P: [{ x: 0, y: 0 }, { x: 0, y: 0 }], mode: 'stand', jumpBuffer: 0, hold: false, restT: 0, getT: 0, curseT: 0, airT: 0, landT: 0, landDur: 1, landDip: 0, windup: 0, jumped: false, fallV: 0, lean: 0, phase: 0, swing: [newSwing(), newSwing()], arms: [0, 0, 0, 0], brace: 0,
    duck: 0, lx: 0, ly: 0, ls: 1, lsx: 0, theta: 0, omega: 0, holdT: 0, pullU: 0, pullT: 0, regrab: 0, upUsed: false, stroke: 0, slide: 0, handX: 0, handY: 0 };

  function setKey(e, down) {
    const k = e.key;
    if (down && (e.ctrlKey || e.metaKey || e.altKey || (BR.screen && BR.screen.blocked()))) return; // a browser shortcut, or the game stands still
    if (k === 'ArrowLeft') keys.left = down;
    else if (k === 'ArrowRight') keys.right = down;
    else if (k === 'Shift') keys.run = down;
    else if (k === 'ArrowDown') keys.down = down;
    else if (k === 'ArrowUp') { keys.up = down; if (down && !e.repeat) BR.control.jump(); }
    else if (k === ' ' && down && !e.repeat) BR.control.jump();
    else return;
    if (k !== 'Shift') e.preventDefault(); // no page scroll, no button activation by Space
  }
  const PRESS_KEYS = { left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown' };
  /** An arrow button on the screen: the same as holding that arrow key. */
  function press(name, down) { setKey({ key: PRESS_KEYS[name], preventDefault: function () {} }, down); }
  root.addEventListener('keydown', function (e) { setKey(e, true); });
  root.addEventListener('keyup', function (e) { setKey(e, false); });
  function releaseKeys() { keys.left = keys.right = keys.run = keys.up = keys.down = false; }
  root.addEventListener('blur', releaseKeys);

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
    const top = S.duck > 0.5 ? WALL_PROBE[2] : Infinity; // crouched, the head is lower
    if (x - WALL_R < env.left() || x + WALL_R > env.right()) return true;
    for (let k = 0; k < WALL_PROBE.length; k++) if (WALL_PROBE[k] <= top && solid(env, x, footY - WALL_PROBE[k], WALL_R)) return true;
    return false;
  }
  /** Is there room above the feet at (x, footY) to stand upright, facing f? */
  function headroom(env, x, footY, f) {
    for (let n = 0; n < HEADROOM_X.length; n++) for (let k = 0; k < HEADROOM.length; k++) if (solid(env, x + HEADROOM_X[n] * f, footY - HEADROOM[k], WALL_R)) return false;
    return true;
  }
  /** Could a figure standing at x hold every rope in its raised hand without the rope having to carry it? (y: about where its hips are) */
  function reachable(env, x, y) {
    const ropes = env.ropes, shy = env.groundAt(x, y) - SOLE - LEG_STAND * BR.PHYS.LEG + BR.PHYS.REST[I.SHA][1];
    for (let r = 0; ropes && r < ropes.length; r++) {
      const rope = ropes[r];
      if (rope.on && rope.pre + Math.max(0, Math.hypot(x - rope.ax, shy - rope.ay) - SK.UPPER_ARM - SK.FOREARM) > rope.L + REACH_SLACK) return false;
    }
    return true;
  }
  const roped = (env) => !!env.ropes && env.ropes.some(isOn);
  const isOn = (rope) => rope.on;
  /** Hanging on a rope with the feet on the ground under an upright torso, low enough to simply stand. */
  function footed(d, env, x, y) {
    return d.onGround && Math.abs(tilt(d, x, y)) < LAND_TILT && Math.min(d.y[I.ANKA], d.y[I.ANKB]) - y > 0.5 * BR.PHYS.LEG
      && env.groundAt(x, y) - (y + LEG_STAND * BR.PHYS.LEG) <= DROP && Math.min(d.y[I.ANKA], d.y[I.ANKB]) - env.groundAt(x, y) <= DROP // the feet are not below that surface
      && !steep(env, x, y + 0.5) && reachable(env, x, y);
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
  /** Foot IK for a foot of the standing figure. Over a drop, or left higher than a step above the ground (a tucked leg at a landing), there is
   *  no ground to put it on: it sinks to the length of the leg below the hips and finds the ground there, instead of staying in the air. */
  function footDown(env, x, y, f, h) {
    const ankle = footOn(env, x, y, f);
    return sole.ground ? ankle : Math.max(y, Math.min(S.ry + LEG_STAND * BR.PHYS.LEG, y + SINK_RATE * h));
  }
  /** Height of the ankle of a foot at x, pitched as given, whose lowest sole point rests on the ground (y: about where the ankle is). Toes
   *  stay flat under a raised heel (bend = -pitch). Without ground under it the height stays as it is. */
  function footRest(env, x, y, f, pitch) {
    const low = y + SOLE, c = Math.cos(pitch), s = Math.sin(pitch), heel = FOOT.heel, ball = FOOT.ball;
    const bx = ball[0] * c + ball[1] * s, by = ball[1] * c - ball[0] * s, tc = Math.cos(Math.max(0, pitch)), ts = Math.sin(Math.max(0, pitch));
    const tx = bx + (FOOT.toe[0] - ball[0]) * tc + (FOOT.toe[1] - ball[1]) * ts, ty = by - (FOOT.toe[0] - ball[0]) * ts + (FOOT.toe[1] - ball[1]) * tc;
    let ankle = Infinity, g = env.groundAt(x + (heel[0] * c + heel[1] * s) * f, low);
    if (g - low <= DROP) ankle = g - RADIUS[I.HEELA] - (heel[1] * c - heel[0] * s);
    g = env.groundAt(x + bx * f, low);
    if (g - low <= DROP) ankle = Math.min(ankle, g - RADIUS[I.BALLA] - by);
    g = env.groundAt(x + tx * f, low);
    if (g - low <= DROP) ankle = Math.min(ankle, g - RADIUS[I.TOEA] - ty);
    return ankle === Infinity ? y : ankle;
  }
  /** Getting up with the hips still low, the knee of the foot placed there would be under the floor (and the floor would lift the foot). It rests
   *  on the floor in front of the hip instead, the foot behind it on its toes. */
  function kneel(env, k, f) {
    const knee = k ? I.KNB : I.KNA, hipX = S.rx + HIP_X[k] * f, foot = S.foot[k], P = S.P[k];
    SK.knee(env, k, hipX, S.ry, P.x, P.y, f);
    const floor = env.groundAt(env.tx[knee], S.ry) - RADIUS[knee], under = env.ty[knee] - floor;
    if (under <= 0 || floor - S.ry > SK.THIGH) return;
    const w = smooth(under / KNEEL_IN), dy = floor - S.ry, kx = hipX + f * Math.sqrt(Math.max(0, SK.THIGH * SK.THIGH - dy * dy));
    foot.pitch += (-PITCH_MAX - foot.pitch) * w; foot.bend = Math.max(0, -foot.pitch);
    const y = footRest(env, P.x, P.y, f, foot.pitch), h = y - floor, x = kx - f * Math.sqrt(Math.max(0, SK.SHIN * SK.SHIN - h * h));
    P.x += (x - P.x) * w; P.y = footRest(env, P.x, y, f, foot.pitch);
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
  const TOE_REST = Math.atan2(FOOT.toe[1] - FOOT.ball[1], FOOT.toe[0] - FOOT.ball[0]); // rad, the toes of a flat foot point down a little
  const toeBend = (bend) => Math.max(TOE_UNDER, Math.min(TOE_UP, bend));
  /** How much the sole (pitch, rad) has to turn for the ankle to stay within its range against the shin of leg k, the ankle at (ax, ay). */
  function ankleExcess(env, k, ax, ay, pitch, f) {
    const knee = k ? I.KNB : I.KNA, shin = Math.atan2((ax - env.tx[knee]) * f, ay - env.ty[knee]), a = pitch - shin;
    const over = a > ANKLE_UP ? ANKLE_UP - a : a < -ANKLE_DOWN ? -ANKLE_DOWN - a : 0;
    // with the foot above the knee (legs in the air at the start of the getup) there is no ground to roll on: the fit fades out
    return over * smooth((SHIN_UP - Math.abs(shin)) / SHIN_FADE);
  }
  /** Targets for hips, torso and legs from the root (S.rx, S.ry), the feet (S.P) and the lean; then snap the particles there. */
  function poseHard(d, env, lean, w) { // w < 1: only that far from the lying pose towards the animation (start of the getup)
    SK.upper(env, d.face, S.rx, S.ry, lean, S.arms);
    for (let k = 0; k < 2; k++) {
      const ankle = FEET[k][0], hip = k ? I.HIPB : I.HIPA, foot = S.foot[k], c = Math.cos(foot.pitch), s = Math.sin(foot.pitch);
      // rolling: the ankle turns around the point that stays on the ground, the ball (heel up) or the heel (toes up). A shin leaning further
      // than the ankle gives lifts the heel, as a real one does
      let roll = foot.roll, ax = 0, ay = 0;
      for (let n = 0; n < 4; n++) {
        const at = roll < 0 ? FOOT.ball : FOOT.heel, c2 = Math.cos(foot.pitch + roll), s2 = Math.sin(foot.pitch + roll);
        ax = S.P[k].x + (at[0] * (c - c2) + at[1] * (s - s2)) * d.face; ay = S.P[k].y - at[0] * (s - s2) + at[1] * (c - c2);
        env.tx[ankle] = ax; env.ty[ankle] = ay;
        SK.knee(env, k, env.tx[hip], env.ty[hip], ax, ay, d.face);
        const turn = ankleExcess(env, k, ax, ay, foot.pitch + roll, d.face);
        if (turn === 0 || n === 3) break;
        roll += turn;
      }
      SK.foot(env, k, ax, ay, foot.pitch + roll, toeBend(foot.bend + Math.max(0, foot.roll - roll)), d.face); // the toes stay down
    }
    for (let n = 0; w < 1 && n < HARD.length; n++) {
      const i = HARD[n], G = S.g0;
      env.tx[i] = G.x[i] + (env.tx[i] - G.x[i]) * w; env.ty[i] = G.y[i] + (env.ty[i] - G.y[i]) * w;
    }
    for (let k = 0; w < 1 && k < 2; k++) { // points blended one by one can fold a foot over: rebuild it around its ankle from the blended sole
      const [ankle, heel, ball, toe] = FEET[k], f = d.face, tx = env.tx, ty = env.ty;
      const pitch = Math.atan2(ty[heel] - ty[ball], (tx[ball] - tx[heel]) * f);
      const bend = Math.atan2(ty[ball] - ty[toe], (tx[toe] - tx[ball]) * f) + TOE_REST - pitch;
      SK.foot(env, k, tx[ankle], ty[ankle], pitch, toeBend(Math.atan2(Math.sin(bend), Math.cos(bend))), f);
    }
    const out = wallShift(env), most = OFF_WALL_SPEED * SUB_H, shift = Math.max(-most, Math.min(most, out)); // eased: a jump of the body would be a hit too
    if (shift !== 0) { // e.g. the knees going forward into a crouch: the body gives way instead
      S.rx += shift; S.P[0].x += shift; S.P[1].x += shift; S.vx = 0;
      for (let i = 0; i < N; i++) env.tx[i] += shift;
    }
    if (S.riseT > 0) { env.placed = true; LG.blend(env, S.g0.x, S.g0.y, smooth(1 - S.riseT / RISE)); } // up from all fours
    snap(d, env);
  }
  function startGetup(d, env, hx, hy) {
    const G = S.g0, dx = d.x[I.HEAD] - hx, dy = d.y[I.HEAD] - hy;
    S.mode = 'getup'; S.getT = 0; G.hx = hx; G.hy = hy; G.phi = Math.atan2(dx, -dy) * d.face; // torso angle from upright
    G.fx[0] = d.x[I.ANKA]; G.fy[0] = d.y[I.ANKA]; G.fx[1] = d.x[I.ANKB]; G.fy[1] = d.y[I.ANKB];
    for (let k = 0; k < 2; k++) { G.pitch[k] = pitchOf(d, k, PITCH_MAX); S.foot[k].roll = S.foot[k].bend = 0; }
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
  /** An arm on a rope that the posed hand would stretch reaches straight for the last pivot instead: posing it elsewhere would pull the rope and
   *  throw the body down again, and a straight arm towards the anchor never stretches the rope more than it has to. Judged by the posed hand, not
   *  the real one: the reaching arm slackens the rope, and the pose would take over again at once. */
  function reachForRopes(d, env) {
    const ropes = env.ropes, tx = env.tx, ty = env.ty;
    for (let r = 0; ropes && r < ropes.length; r++) {
      const rope = ropes[r], hand = rope.hold, elbow = hand - 1, shoulder = hand === I.HNA ? I.SHA : I.SHB;
      if (!rope.on || rope.pre + Math.hypot(tx[hand] - rope.ax, ty[hand] - rope.ay) <= rope.L) continue;
      const dx = rope.ax - tx[shoulder], dy = rope.ay - ty[shoulder], l = Math.hypot(dx, dy) || 1e-6, ux = dx / l, uy = dy / l;
      tx[elbow] = tx[shoulder] + ux * SK.UPPER_ARM; ty[elbow] = ty[shoulder] + uy * SK.UPPER_ARM;
      tx[hand] = tx[elbow] + ux * SK.FOREARM; ty[hand] = ty[elbow] + uy * SK.FOREARM;
    }
  }
  /** Can the feet on the ground at x hold against the ropes? Not if they take the weight off them, nor if they pull sideways harder than
   *  the loaded feet grip. reserve < 1 asks for that much room to spare. */
  function holds(d, env, x, y, reserve) {
    const grip = env.surfaceAt ? env.surfaceAt(x, env.groundAt(x, y) - 0.5).grip : PLAIN.grip;
    if (roped(env) && reachable(env, x, y)) return true; // standing there, the rope would hang slack
    return d.pullUp < BRACE_UP * reserve && Math.abs(d.pullX) <= BRACE_GRIP * grip * (1 - d.pullUp) * reserve;
  }
  /** How far to lean against the sideways pull: -1 .. 1, the sign is the side the rope pulls to. */
  function braceFor(d) {
    const side = Math.abs(d.pullX) - BRACE_MIN;
    return side > 0 ? Math.sign(d.pullX) * Math.min(1, Math.atan2(side, Math.max(0, 1 - d.pullUp)) * BRACE_GAIN / BRACE_LEAN) : 0;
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
  function startSwing(env, f, sw, foot, sx, sy, tx, T, lift) {
    foot.roll0 = foot.roll; sw.on = true; sw.u = 0; sw.by = sw.sy = sy; sw.sx = sx; sw.tx = tx; sw.T = T; sw.lift = lift;
    let ey = sy; // the height it will land at, felt for along the way: a climb may end higher than one look reaches
    for (let n = 1; n <= 6; n++) ey = footOn(env, sx + (tx - sx) * n / 6, ey, f);
    sw.ey = ey;
  }
  /** Arm angles; k < 1 only moves them that fraction of the way (standing). */
  function setArms(a1, a2, b1, b2, k) {
    const a = S.arms, t = k === undefined ? 1 : k;
    a[0] += (a1 - a[0]) * t; a[1] += (a2 - a[1]) * t; a[2] += (b1 - a[2]) * t; a[3] += (b2 - a[3]) * t;
  }
  /** The silent curse, t s into it: blends the arms as they are towards a fist raised at the sky and shaken twice, the other arm stiff behind,
   *  and back. Returns how far the pose is taken (0 to 1), for torso and head. */
  function curse(t) {
    const w = smooth(t / CURSE_UP) * (1 - smooth((t - CURSE_UP - CURSE_SHAKING) / CURSE_DOWN)), a = S.arms;
    const u = (t - CURSE_UP) / CURSE_SHAKING, shake = u > 0 && u < 1 ? Math.sin(u * 4 * Math.PI) : 0;
    setArms(a[0] + (2.2 + 0.25 * shake - a[0]) * w, a[1] + (2.8 + 0.65 * shake - a[1]) * w, a[2] + (-0.7 - a[2]) * w, a[3] + (-0.75 - a[3]) * w);
    return w;
  }
  /** The face to the sky: the head target turns around the point between the shoulders. */
  function throwHeadBack(env, f, w) {
    const sx = (env.tx[I.SHA] + env.tx[I.SHB]) / 2, sy = (env.ty[I.SHA] + env.ty[I.SHB]) / 2;
    const a = -CURSE_HEAD * w * f, c = Math.cos(a), s = Math.sin(a);
    const x = env.tx[I.HEAD] - sx, y = env.ty[I.HEAD] - sy;
    env.tx[I.HEAD] = sx + x * c - y * s; env.ty[I.HEAD] = sy + x * s + y * c;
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
  /** The surface at x, for something on a face whose height there is about ref. */
  const faceY = (env, x, ref) => env.groundAt(x, ref - 0.7);
  function crawlOf(env, x, ref) { return env.surfaceAt ? env.surfaceAt(x, faceY(env, x, ref) - 0.1).crawl || NONE : FALLBACK; }
  /** An even face to climb starting at x towards s: its grade (positive = rises that way, negative = falls), 0 if there is none. */
  function faceAt(env, x, ref, s) {
    const c = crawlOf(env, x + s * 0.3, ref);
    let last = faceY(env, x, ref), sum = 0, way = 0;
    if (Math.abs(last - ref) > DROP) return 0;
    for (let n = 1; n <= FACE_SAMPLES; n++) {
      const g = faceY(env, x + s * n * FACE_STEP, last), rise = (last - g) / FACE_STEP;
      if (!way) way = Math.sign(rise);
      if (rise * way < c.from * 0.98 || rise * way > c.to * CRAWL_SLACK) return 0;
      sum += rise; last = g;
    }
    return sum / FACE_SAMPLES;
  }
  /** The grade under a body on all fours at x, facing f uphill: from below the feet to the hands. */
  function crawlGrade(env, x, ref, f) { return (faceY(env, x - f * 0.25, ref) - faceY(env, x + f * 0.4, ref)) / 0.65; }
  /** Down on all fours, head uphill (f), over the surface point at x. over: the pose is not mirrored first but turns into the new one. */
  function enterScramble(d, env, f, x, ref, over) {
    if (over) d.face = f; else if (d.face !== f) d.flip((d.x[I.HIPA] + d.x[I.HIPB]) * 0.5);
    S.mode = 'scramble'; S.rx = x; S.ry = faceY(env, x, ref); S.grade = Math.max(0, crawlGrade(env, x, S.ry, f));
    S.crawlT = 0; S.blend = over ? CREST_BLEND : CRAWL_BLEND; S.phase = 0.3; S.stride = 0; S.slide = 0; S.slip = 0; S.jumpBuffer = S.windup = S.airT = S.curseT = 0; S.jumped = S.fresh = false; S.swing[0].on = S.swing[1].on = false;
    for (let i = 0; i < N; i++) { S.g0.x[i] = S.px[i] = d.x[i]; S.g0.y[i] = S.py[i] = d.y[i]; }
  }
  /** Onto all fours on whatever face lies under x, to either side. */
  function digIn(d, env, x) {
    const ref = env.groundAt(x, d.y[I.HIPA]);
    if (ref - d.y[I.HIPA] > LEG_STAND * BR.PHYS.LEG + DROP) return false;
    for (let s = -1; s <= 1; s += 2) if (faceAt(env, x - s * 0.2, faceY(env, x - s * 0.2, ref), s) > 0) { enterScramble(d, env, s, x, ref); return true; }
    return false;
  }
  function leaveScramble(d, env, to) {
    liftClear(d, env); if (to === 'limp') S.restT = 0;
    S.mode = to; S.airT = S.fallV = 0;
  }
  /** Back on the feet: over the crest onto the flat ahead, or where one is at the foot of the face. The pose turns into the stand (poseHard). */
  function standUp(d, env, f, move) {
    let hx = (d.x[I.HIPA] + d.x[I.HIPB]) * 0.5;
    if (move >= 0) { const ahead = S.rx + f * TOP_AHEAD; if (Math.abs(faceY(env, ahead, S.ry) - S.ry) < TOP_AHEAD) hx = ahead; }
    const ground = faceY(env, hx, S.ry);
    for (let i = 0; i < N; i++) { S.g0.x[i] = d.x[i]; S.g0.y[i] = d.y[i]; }
    enterStand(d, env, hx, ground - LEG_STAND * BR.PHYS.LEG);
    for (let k = 0; k < 2; k++) { S.P[k].x = hx + HIP_X[k] * f; S.P[k].y = footOn(env, S.P[k].x, ground - SOLE, f); S.foot[k].pitch = sole.pitch; }
    S.fresh = false; S.vx = S.lean = 0; S.riseT = RISE; setArms(0.5, 0.9, 0.3, 0.7);
    env.placed = true;
  }
  /** One sub-step on all fours: hands and feet in turn, planted on the surface; dir as in update. */
  function scramble(d, env, h, dir) {
    const f = d.face, c = crawlOf(env, S.rx, S.ry), move = keys.up || dir === f ? 1 : keys.down || dir === -f ? -1 : 0;
    const grade = crawlGrade(env, S.rx, S.ry, f);
    S.jumpBuffer = 0; S.crawlT += h;
    env.placed = true; // hands, feet and knees hug the face and its crest: contacts there would fling the body
    if (grade > c.to * CRAWL_SLACK) { leaveScramble(d, env, 'limp'); return; } // too steep, or nothing to hold on to
    if (grade < c.from * CRAWL_OFF && S.crawlT > S.blend) { // over the crest, or down at the bottom
      // a peak with a face on its far side: over it, and down that one backwards
      const far = S.rx + f * CREST_OVER, ref = faceY(env, far, S.ry);
      if (move > 0 && faceAt(env, far, ref, f) < 0) { enterScramble(d, env, -f, far, ref, true); return; }
      standUp(d, env, f, move);
      return;
    }
    S.grade += (Math.max(0, grade) - S.grade) * Math.min(1, h * GRADE_RATE);
    const a = Math.atan(S.grade), cos = Math.cos(a), sin = Math.sin(a);
    // speed along the surface; loose ground gives way under it
    const sliding = move < 0 && keys.run; // on hands and feet, which stay where they are on the body
    if (sliding && S.slide === 0) sound(env, 'slip', 0.6, S.rx, S.ry);
    S.slide = sliding ? Math.min(SLIDE_MOST, Math.max(CRAWL_DOWN, S.slide) + SLIDE_ACC * h) : 0;
    const speed = sliding ? -S.slide : move > 0 ? CRAWL[keys.run ? 1 : 0] - c.slip : move < 0 ? -CRAWL_DOWN - c.slip : -c.slip;
    let step = speed * h, nx = Math.max(env.left() + 0.3, Math.min(env.right() - 0.3, S.rx + f * step * cos));
    if (step > 0 && crawlGrade(env, nx, S.ry, f) > c.to * CRAWL_SLACK) { nx = S.rx; step = 0; } // a face too steep ahead: stay
    const ground = faceY(env, nx, S.ry);
    if (ground - S.ry > DROP) { takeOff(d); leaveScramble(d, env, 'air'); return; }
    S.rx = nx; S.ry = ground; S.vx = f * speed * cos;
    S.stride += ((step !== 0 && !sliding ? 1 : 0) - S.stride) * Math.min(1, h * GRADE_RATE);
    const before = S.phase; if (!sliding) S.phase += step * PLANTED / PACE;
    const nX = -f * sin, nY = -cos, hipX = S.rx + nX * CRAWL_HIP, hipY = S.ry + nY * CRAWL_HIP;
    SK.upper(env, f, hipX, hipY, Math.PI / 2 - a - CRAWL_RAISE, S.arms);
    for (let limb = 0; limb < 4; limb++) { // feet A, B, hands A, B
      const k = limb & 1, hand = limb > 1, off = PAIR[hand ? 1 - k : k];
      const p = ((S.phase + off) % 1 + 1) % 1, q = (p - PLANTED) / (1 - PLANTED);
      const along = p < PLANTED ? PACE * (0.5 - p / PLANTED) : PACE * (smooth(q) - 0.5);
      const lift = p < PLANTED ? 0 : PACE_LIFT * Math.sin(Math.PI * q) * S.stride;
      const cx = S.rx + f * ((hand ? HAND_U : FOOT_U) + along) * cos, cy = faceY(env, cx, S.ry), out = (hand ? HAND_OUT : SOLE) + lift;
      if (hand) LG.arm(env, k, cx + nX * out, cy + nY * out, f);
      else {
        // the toes are dug into the face, pointing up it, the heel off it: the ankle is where that leaves it, above the ball of the foot
        const hip = k ? I.HIPB : I.HIPA, ankle = FEET[k][0], off = RADIUS[I.BALLA] + lift;
        let pitch = a - TOE_DIG, tx = 0, ty = 0;
        for (let n = 0; n < 4; n++) {
          const c2 = Math.cos(pitch), s2 = Math.sin(pitch);
          tx = cx + nX * off - (FOOT.ball[0] * c2 + FOOT.ball[1] * s2) * f; ty = cy + nY * off + FOOT.ball[0] * s2 - FOOT.ball[1] * c2;
          env.tx[ankle] = tx; env.ty[ankle] = ty;
          SK.knee(env, k, env.tx[hip], env.ty[hip], tx, ty, f);
          const turn = ankleExcess(env, k, tx, ty, pitch, f);
          if (turn === 0 || n === 3) break;
          pitch += turn;
        }
        SK.foot(env, k, tx, ty, pitch, toeBend(a - pitch), f); // the toes keep lying on the face
      }
      const was = ((before + off) % 1 + 1) % 1;
      if (step !== 0 && !sliding && was >= PLANTED && p < PLANTED) sound(env, 'step', hand ? 0.3 : 0.45, cx, cy); // a limb takes hold, up or down
    }
    if (S.crawlT < S.blend) LG.blend(env, S.g0.x, S.g0.y, smooth(S.crawlT / S.blend));
    snap(d, env);
    for (let n = 0; n < LIMB_HARD.length; n++) { const i = LIMB_HARD[n]; d.ox[i] = S.px[i]; d.oy[i] = S.py[i]; d.x[i] = env.tx[i]; d.y[i] = env.ty[i]; S.px[i] = d.x[i]; S.py[i] = d.y[i]; }
    env.mus[I.HEAD] = MUS.head;
  }
  /** Take over from physics: the hips become the root, the feet stand where they are, snapped to the ground. */
  function enterStand(d, env, hx, hy) {
    S.mode = 'stand'; S.slip = 0; S.fresh = true; // the first snap onto the ground gives no speed
    S.windup = 0; S.curseT = 0; S.jumped = false; S.rx = hx; S.ry = hy; S.vx = 0; S.grade = S.stride = S.riseT = 0; S.swing[0].on = S.swing[1].on = false;
    S.duck = headroom(env, hx, env.groundAt(hx, hy), d.face) ? 0 : 1; // under something low one comes up crouched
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

  /** Does a rope lead up from here, so that it can be climbed? */
  function overhead(env, hipY, above) {
    const ropes = env.ropes;
    for (let r = 0; ropes && r < ropes.length; r++) if (ropes[r].on && ropes[r].ay < hipY - above) return true;
    return false;
  }
  /** Take in (dir 1) or let out (-1) every rope that leads up; tautOnly: only one that is stretched. */
  function winchRopes(d, env, h, dir, hipY, tautOnly) {
    const ropes = env.ropes;
    for (let r = 0; r < ropes.length; r++) {
      const rope = ropes[r];
      if (!rope.on || rope.ay >= hipY - OVERHEAD) continue;
      const stretch = rope.pre + Math.hypot(d.x[rope.hold] - rope.ax, d.y[rope.hold] - rope.ay) - rope.L;
      if (dir > 0 && stretch > 0.15 + CLIMB_STRETCH * rope.L) continue;
      if (tautOnly && stretch < 0) continue;
      const rate = (dir > 0 ? CLIMB_UP * (1 - 0.8 * Math.cos(2 * S.stroke)) : -CLIMB_DOWN) * (keys.run ? HASTE : 1);
      const L = Math.max(rope.pre + CLIMB_END, Math.min(Math.max(rope.full, rope.L), rope.L - rate * h));
      BR.setRopeLength(rope, L, d.mass);
    }
  }
  /** Climbing: a free hand reaches up the rope in turn, the legs pull up and push. */
  function climbPose(d, env, hx, hy) {
    const lean = tilt(d, hx, hy) * d.face, wave = Math.sin(S.stroke), ropes = env.ropes;
    setArms(2.6, 2.9, 2.4, 2.8);
    AIR[0] = 0.8 + 0.5 * wave; AIR[1] = -1.5 - 0.3 * wave; AIR[2] = 0.8 - 0.5 * wave; AIR[3] = -1.5 + 0.3 * wave;
    SK.upper(env, d.face, hx, hy, lean, S.arms);
    SK.legs(env, d.face, lean, AIR);
    const mus = env.mus;
    env.musFree = true;
    mus[I.HEAD] = mus[I.KNA] = mus[I.KNB] = MUS.jump;
    for (let n = 0; n < 2; n++) for (let e = 0; e < 4; e++) mus[FEET[n][e]] = MUS.jump;
    for (let k = 0; k < ropes.length; k++) {
      const rope = ropes[k], other = ropes[1 - k];
      if (!rope.on || (other && other.on)) continue; // both hands hold a rope: they follow their ropes
      const hand = rope.hold, free = hand === I.HNA ? 1 : 0, dx = rope.ax - d.x[hand], dy = rope.ay - d.y[hand], l = Math.hypot(dx, dy) || 1e-6;
      const up = Math.min(l, 0.18 + 0.14 * wave);
      LG.arm(env, free, d.x[hand] + (dx / l) * up, d.y[hand] + (dy / l) * up, d.face);
      mus[free ? I.ELB : I.ELA] = mus[free ? I.HNB : I.HNA] = MUS.arm;
    }
  }

  /** Place the whole body on its targets (hang, pull-up). */
  function snapAll(d, env) {
    for (let i = 0; i < N; i++) {
      d.ox[i] = S.px[i]; d.oy[i] = S.py[i]; d.x[i] = env.tx[i]; d.y[i] = env.ty[i]; S.px[i] = d.x[i]; S.py[i] = d.y[i];
    }
  }
  /** While the hands hold a ledge, a rope on them gives way. */
  function payOut(d, env) {
    const ropes = env.ropes;
    for (let r = 0; ropes && r < ropes.length; r++) {
      const rope = ropes[r], L = rope.pre + Math.hypot(d.x[rope.hold] - rope.ax, d.y[rope.hold] - rope.ay);
      if (rope.on && L > rope.L) BR.setRopeLength(rope, L, d.mass);
    }
    d.pull = d.pullX = d.pullUp = 0;
  }
  /** Over the edge from the pose the body has now, towards standing at sx. u: where in the pull-up that pose fits; else it starts from the hang,
   *  or as far in as the ground below leaves room for. */
  function startPull(d, env, sx, u) {
    S.mode = 'pullup'; S.pullU = u !== undefined ? u : LG.from(env.groundAt(S.lx - S.ls * 0.3, S.ly + 0.5) - S.ly); S.pullT = 0; S.lsx = sx; S.jumpBuffer = 0;
    for (let i = 0; i < N; i++) { S.g0.x[i] = d.x[i]; S.g0.y[i] = d.y[i]; }
  }
  /** Get hold of a ledge: hang on it, or swing a leg over right away (sx: where to) where the ground is too near to hang. */
  function grab(d, env, ledge, sx, u) {
    const s = ledge.s;
    S.lx = ledge.x; S.ly = ledge.y; S.ls = s; d.face = s;
    let vx = 0; for (let i = 0; i < N; i++) vx += (d.x[i] - d.ox[i]) * BR.PHYS.MASS_FRAC[i];
    S.omega = Math.max(-4, Math.min(4, (-s * vx) / SUB_H / SWING_LEN)); // the travel speed becomes a swing
    S.theta = 0; S.holdT = 0; S.restT = S.airT = S.windup = S.landT = S.jumpBuffer = 0; S.jumped = false; S.swing[0].on = S.swing[1].on = false;
    for (let i = 0; i < N; i++) { S.px[i] = S.g0.x[i] = d.x[i]; S.py[i] = S.g0.y[i] = d.y[i]; }
    S.mode = 'hang';
    if (sx !== undefined) startPull(d, env, sx, u);
    sound(env, 'step', 0.7, ledge.x + s * 0.1, ledge.y);
  }
  /** A ledge within reach of the shoulders while flying or climbing: get hold of it. Over the ground one only does so wanting to get up (Arrow Up
   *  or steering towards it). */
  function tryGrab(d, env, s) {
    const shx = (d.x[I.SHA] + d.x[I.SHB]) * 0.5, shy = (d.y[I.SHA] + d.y[I.SHB]) * 0.5;
    const ledge = LG.find(env, shx, shy, s, GRIP_REACH);
    if (!ledge || ledge.y > shy + 0.3 || (ledge.x - shx) * s < -0.15) return false; // too low, or one is already over it
    if (S.mode === 'air' && S.vy < -GRIP_RISE && ledge.y > shy - 0.1) return false; // flying up past it; an edge overhead is caught at any speed
    const low = env.groundAt(ledge.x - s * 0.3, ledge.y + 0.5) - ledge.y < LG.HANG_HEIGHT;
    const sx = low && (keys.up || keys[s > 0 ? 'right' : 'left']) ? LG.standX(env, ledge.x, ledge.y, s) : NaN;
    if (low && Number.isNaN(sx)) return false;
    grab(d, env, ledge, low ? sx : undefined);
    return true;
  }
  /** In the air before an edge that is too low to hang from and that the feet will not clear: hands on it and over, instead of running into it. */
  function tryOver(d, env, s) {
    const hipX = (d.x[I.HIPA] + d.x[I.HIPB]) * 0.5, hipY = (d.y[I.HIPA] + d.y[I.HIPB]) * 0.5, shy = (d.y[I.SHA] + d.y[I.SHB]) * 0.5;
    const ledge = LG.find(env, hipX, hipY, s, OVER_SEARCH);
    if (!ledge) return false;
    const gap = (ledge.x - hipX) * s, feet = Math.max(d.y[I.ANKA], d.y[I.ANKB]);
    if (gap < -0.1 || gap > OVER_REACH || ledge.y <= shy + 0.3 || feet <= ledge.y) return false; // not before it, higher up, or already above it
    const vx = ((d.x[I.HIPA] - d.ox[I.HIPA] + d.x[I.HIPB] - d.ox[I.HIPB]) * 0.5 * s) / SUB_H, toward = keys[s > 0 ? 'right' : 'left'];
    if (vx > OVER_SPEED) { // will the feet be above the top when they get there?
      const t = Math.max(0, gap) / vx;
      if (feet + S.vy * t + 0.5 * G_ACC * t * t < ledge.y - OVER_CLEAR) return false;
    } else if (!(toward || keys.up) || (S.vy < -GRIP_RISE && hipY > ledge.y)) return false; // straight up: wait until the hips are up there
    const sx = LG.standX(env, ledge.x, ledge.y, s);
    if (Number.isNaN(sx)) return false;
    grab(d, env, ledge, sx, LG.over(hipY - ledge.y));
    return true;
  }
  /** Flying or falling: get hold of an edge one looks at or steers towards. */
  function catchLedge(d, env, dir) {
    if (keys.down || S.regrab > 0 || S.vy >= GRIP_FALL) return false;
    if (tryGrab(d, env, d.face) || tryOver(d, env, d.face)) return true;
    return dir !== 0 && dir !== d.face && (tryGrab(d, env, dir) || tryOver(d, env, dir));
  }
  function letGo(d) {
    for (let i = 0; i < N; i++) { d.ox[i] = d.x[i] + S.ls * 0.5 * SUB_H; d.oy[i] = d.y[i]; } // a little away from the edge
    S.mode = 'air'; S.airT = S.fallV = 0; S.jumped = false; S.regrab = REGRAB; S.jumpBuffer = 0;
  }
  /** Hanging and pulling up: the body is animation, the grip is the ledge. */
  function onLedge(d, env, h) {
    const s = S.ls;
    if (!LG.is(env, S.lx, S.ly, s)) { letGo(d); return; } // broken away
    env.placed = true;
    if (S.mode === 'hang') {
      S.holdT += h;
      // a damped pendulum below the hands; the surface below the edge stops the swing towards it
      S.omega += (-(G_ACC / SWING_LEN) * Math.sin(S.theta) - SWING_DAMP * S.omega) * h;
      S.theta = Math.min(SWING_MOST, S.theta + S.omega * h);
      const under = Math.min(0, S.theta);
      if (under < 0 && solid(env, S.lx - s * (0.17 + SWING_LEN * Math.sin(under)), S.ly + SWING_LEN, 0.1)) { S.theta = 0; S.omega = Math.max(0, -S.omega * 0.3); }
      else S.theta = Math.max(-SWING_MOST, S.theta);
      LG.hang(env, S.lx, S.ly, s, S.theta);
      if (S.holdT < HANG_WAIT) LG.blend(env, S.g0.x, S.g0.y, smooth(S.holdT / HANG_WAIT)); // no jump into the pose: the hands travel to the edge
      snapAll(d, env); payOut(d, env);
      if (keys.down) { letGo(d); return; }
      if ((keys.up || S.jumpBuffer > 0) && S.holdT >= HANG_WAIT) {
        const sx = LG.standX(env, S.lx, S.ly, s);
        if (!Number.isNaN(sx)) startPull(d, env, sx);
      }
      return;
    }
    S.pullU = Math.min(1, S.pullU + h * (keys.run ? HASTE : 1) / PULL_TIME); S.pullT += h;
    LG.pull(env, S.lx, S.ly, s, S.lsx, S.pullU);
    if (S.pullT < PULL_BLEND) LG.blend(env, S.g0.x, S.g0.y, smooth(S.pullT / PULL_BLEND));
    snapAll(d, env); payOut(d, env);
    if (S.pullU >= 1) {
      S.jumpBuffer = 0; S.upUsed = keys.up; // the held key does not start the next thing
      enterStand(d, env, (d.x[I.HIPA] + d.x[I.HIPB]) * 0.5, (d.y[I.HIPA] + d.y[I.HIPB]) * 0.5);
      sound(env, 'step', 0.5, S.rx, S.ly);
    }
  }

  BR.control = {
    keys, releaseKeys, press,
    mode: function () { return S.mode; },
    /** True while standing crouched. */
    crouching: function () { return S.mode === 'stand' && S.duck > 0.5; },
    /** Where the posed figure holds on to the world: the edge it hangs on, or under its feet; null when physics carries the body. */
    footing: function (d) {
      if (S.mode === 'hang' || S.mode === 'pullup') { hold.x = S.lx; hold.y = S.ly; return hold; }
      if (S.mode !== 'stand' && S.mode !== 'getup') return null;
      hold.x = S.rx; hold.y = Math.max(d.y[I.ANKA], d.y[I.ANKB]) + SOLE;
      return hold;
    },
    /** What it holds on to has moved by (dx, dy): the body and everything the animation remembers about the world go along. */
    carry: function (d, dx, dy) {
      const G = S.g0;
      for (let i = 0; i < N; i++) { d.x[i] += dx; d.ox[i] += dx; d.y[i] += dy; d.oy[i] += dy; S.px[i] += dx; S.py[i] += dy; G.x[i] += dx; G.y[i] += dy; }
      S.rx += dx; S.ry += dy; S.lx += dx; S.ly += dy; S.lsx += dx; G.hx += dx; G.hy += dy; G.standY += dy;
      for (let k = 0; k < 2; k++) {
        const w = S.swing[k];
        S.P[k].x += dx; S.P[k].y += dy; G.fx[k] += dx; G.fy[k] += dy; w.sx += dx; w.tx += dx; w.sy += dy; w.ey += dy; w.by += dy;
      }
    },
    /** Something knocks the standing figure over (falling sand). */
    knock: function () { if (S.mode === 'stand' || S.mode === 'getup') { S.mode = 'limp'; S.restT = S.windup = 0; S.jumped = false; S.swing[0].on = S.swing[1].on = false; } },
    /** True from sinking deep into something soft until the body is out of it again. */
    stuck: function () { return S.stuck; },
    /** Request a jump; it happens as soon as a foot is on the ground (within a short buffer). */
    jump: function (buffer) { S.jumpBuffer = buffer === undefined ? JUMP_BUFFER : buffer; }, // 0 takes the request back
    /** The pointer holds a body part: the muscles let go while it does. */
    setHold: function (on) { S.hold = on; },
    /** Start over: standing on whatever the feet touch. */
    reset: function (d, env) {
      S.restT = S.getT = S.curseT = S.airT = S.landT = S.windup = S.phase = S.jumpBuffer = 0; S.hold = S.stuck = S.buried = S.upUsed = false; S.regrab = S.stroke = S.phase = 0; S.arms.fill(0); S.brace = 0;
      enterStand(d, env, (d.x[I.HIPA] + d.x[I.HIPB]) * 0.5, (d.y[I.HIPA] + d.y[I.HIPB]) * 0.5);
    },

    /** Steer the ragdoll for one sub-step h. env needs: tx, ty, mus (Float64Array N), groundAt(x, y), left(), right(); polys (the obstacles) block walking. */
    update: function (d, env, h) {
      const x = d.x, y = d.y, mus = env.mus;
      S.jumpBuffer = Math.max(0, S.jumpBuffer - h);
      S.landT = Math.max(0, S.landT - h);
      S.riseT = Math.max(0, S.riseT - h);
      env.posed = S.mode === 'stand' || S.mode === 'getup' || S.mode === 'scramble' || S.mode === 'hang' || S.mode === 'pullup'; // the animation places the body: its moves break no glass
      S.regrab = Math.max(0, S.regrab - h);
      env.placed = false; // set by onLedge
      if (!keys.up) S.upUsed = false;
      mus.fill(0); env.musFree = false; env.musBrake = S.mode === 'stand' || S.mode === 'getup' || S.mode === 'scramble' ? MUS_BRAKE : 0;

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
      const dir = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
      // --- ledges: holding on is stronger than a rope or a bump; only the pointer pulls one off
      if (S.mode === 'hang' || S.mode === 'pullup') {
        if (!S.hold) { onLedge(d, env, h); return; }
        S.mode = 'limp'; S.restT = 0; S.regrab = REGRAB;
      }
      // --- climbing a rope: Arrow Up takes it in, Arrow Down lets it out. From the ground only Up, which then is no jump
      const wants = !S.hold && ((keys.up && !S.upUsed) || (keys.down && S.mode !== 'stand'))
        && overhead(env, hy, S.mode === 'climb' ? -OVERSWING : OVERHEAD); // swinging high while climbing does not end it
      if (wants && S.mode !== 'climb') { S.mode = 'climb'; S.jumpBuffer = 0; S.windup = S.airT = 0; S.jumped = false; S.swing[0].on = S.swing[1].on = false; }
      if (S.mode === 'climb') {
        // let down until the feet are on the ground: standing (and, with the key still held, crouching)
        if (wants && !keys.up && footed(d, env, hx, hy)) { enterStand(d, env, hx, hy); return; }
        if (wants) {
          const up = keys.up ? 1 : -1;
          S.jumpBuffer = 0;
          S.stroke += STROKE * h * (keys.run ? HASTE : 1);
          winchRopes(d, env, h, up, hy);
          if (up > 0 && S.regrab <= 0 && (tryGrab(d, env, d.face) || tryGrab(d, env, -d.face))) return;
          climbPose(d, env, hx, hy);
          return;
        }
        S.mode = 'limp'; S.restT = 0;
      }
      // --- hands on an edge: before a bump against it throws the body
      if (S.mode === 'air' && !S.hold && catchLedge(d, env, dir)) return;
      // --- the muscles let go
      // a rope throws one over when the feet cannot hold against it; without footing (air, stuck) when it carries the body
      const torn = (S.mode === 'stand' || S.mode === 'getup' || S.mode === 'scramble') && !S.stuck ? !holds(d, env, hx, hy, 1) : d.pull > ROPE_CARRIES;
      if (S.mode !== 'limp' && (torn || S.hold || (S.mode !== 'getup' && d.impactBody > BODY_HIT) || (S.mode === 'air' && d.impactFoot > 0 && S.vy > FALL_SPEED) || (S.mode === 'air' && d.impactWall > WALL_HIT) || S.airT > AIR_LIMP)) {
        S.mode = 'limp'; S.restT = 0; S.airT = 0; S.windup = 0; S.jumped = false; S.swing[0].on = S.swing[1].on = false;
      }
      if (S.mode === 'limp') {
        // dangling on a rope with the feet on the ground: nothing to get up from
        if (!S.hold && !S.stuck && !S.buried && roped(env) && d.comSpeed(h) < HANG_SPEED && footed(d, env, hx, hy)) { enterStand(d, env, hx, hy); return; }
        // lying still on a surface for a while -> get up
        if (d.contactAge < 0.4 && d.comSpeed(h) < REST_SPEED) S.restT += h; else S.restT = 0;
        // sliding or lying on a steep face: a key towards it digs hands and feet in
        if ((keys.up || dir !== 0) && !S.hold && !S.buried && !S.stuck && d.contactAge < 0.2 && d.comSpeed(h) < 3 && d.pull < 0.1) {
          if (digIn(d, env, hx)) return;
        }
        if (S.restT > REST_TIME && !S.buried && (S.stuck ? d.pull < ROPE_CARRIES * BRACE_GETUP : holds(d, env, hx, hy, BRACE_GETUP)) && !S.hold && env.groundAt(hx, hy) - (hy + LEG_STAND * BR.PHYS.LEG) <= DROP && !steep(env, hx, hy)) startGetup(d, env, hx, hy);
        return;
      }

      if (S.mode === 'scramble') { scramble(d, env, h, dir); return; }

      const run = keys.run ? 1 : 0, g = GAIT[run], vel = run ? RUN : WALK;
      let lean = 0, u = 1;

      if (S.mode === 'getup') {
        // animation from the lying pose: the torso turns up around the hips, the feet come under the hips, the hips rise
        S.getT += h / GETUP_TIME; u = Math.min(1, S.getT);
        const q = smooth(u / 0.7), r = smooth((u - 0.3) / 0.7), G = S.g0, f = d.face;
        S.brace += (braceFor(d) - S.brace) * Math.min(1, h * BRACE_RATE);
        lean = G.phi * (1 - q) - S.brace * f * BRACE_LEAN * q; // G.phi already counts from the facing
        S.rx = G.hx; S.ry = G.hy + (G.standY - G.hy) * r - 0.2 * Math.sin(Math.PI * r);
        for (let k = 0; k < 2; k++) { // the feet slide in along the ground, soles on it, and are there before the hips are up
          const e = smooth(u / FEET_IN), tx = G.hx + f * (k ? -0.06 : 0.06), ty = Math.min(env.groundAt(tx, G.fy[k]), env.groundAt(G.hx, G.hy) + DROP) - SOLE; // no reaching down past an edge
          const x = G.fx[k] + (tx - G.fx[k]) * e, foot = S.foot[k];
          footOn(env, tx, ty, f); foot.pitch = G.pitch[k] + (sole.pitch - G.pitch[k]) * e; foot.bend = Math.max(0, sole.pitch - foot.pitch);
          S.P[k].x = x; S.P[k].y = footRest(env, x, G.fy[k] + (ty - G.fy[k]) * e, f, foot.pitch);
          kneel(env, k, f);
        }
        setArms(0.9 * (1 - u) + 0.08 * u, 1.4 * (1 - u) + 0.5 * u, 0.6 * (1 - u) - 0.05 * u, 1.1 * (1 - u) + 0.4 * u);
        const t = S.getT * GETUP_TIME - (GETUP_TIME - CURSE_LEAD), w = t > 0 ? curse(t) : 0;
        lean -= CURSE_LEAN * w;
        poseHard(d, env, lean, smooth(u / GETUP_BLEND)); // no jump from the lying pose: that would fling the body
        mus[I.HEAD] = MUS.head * u; mus[I.ELA] = mus[I.HNA] = mus[I.ELB] = mus[I.HNB] = w > 0 ? CURSE_MUS : MUS.arm;
        if (w > 0) throwHeadBack(env, d.face, w);
        reachForRopes(d, env);
        if (S.getT >= 1) { enterStand(d, env, S.rx, S.ry); S.curseT = CURSE_TIME - CURSE_LEAD; }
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
        const low = keys.down && !S.stuck && S.windup <= 0 && S.riseT <= 0
          || S.duck > 0.05 && !headroom(env, S.rx, env.groundAt(S.rx, S.ry + 0.4), d.face); // no standing up into what is above
        S.duck += ((low ? 1 : 0) - S.duck) * Math.min(1, h * CROUCH_RATE);
        if (S.duck > 0.25) S.jumpBuffer = 0;
        if (keys.down && roped(env)) winchRopes(d, env, h, -1, hy, true); // a taut rope gives way to the crouch
        S.brace += ((S.stuck ? 0 : braceFor(d)) - S.brace) * Math.min(1, h * BRACE_RATE);
        const pulled = Math.abs(S.brace), to = Math.sign(S.brace);
        // standing around, one turns towards the pull; not while getting up from all fours, mirroring would tie knots into the blend
        const turn = S.riseT > 0 ? d.face : dir !== 0 ? dir : pulled > 0.25 && S.windup <= 0 ? to : d.face;
        if (d.face !== turn) { d.flip(S.rx); S.P[0].x = 2 * S.rx - S.P[0].x; S.P[1].x = 2 * S.rx - S.P[1].x; S.swing[0].on = S.swing[1].on = false; }
        // a steep face ahead (up) or an edge onto one (down, backwards): on all fours
        if ((dir !== 0 || keys.up) && !S.stuck && S.riseT <= 0 && S.landT <= 0 && S.windup <= 0 && S.duck < 0.2) {
          const s = d.face, ref = env.groundAt(S.rx, S.ry + 0.4), face = faceAt(env, S.rx, ref, s);
          if (face > 0) { enterScramble(d, env, s, S.rx, ref); return; }
          if (face < 0 && dir !== 0) { const x = S.rx + s * FACE_DOWN; enterScramble(d, env, -s, x, faceY(env, x, ref - face * FACE_DOWN)); return; }
        }
        // root motion: the hips glide at the walk speed
        // how far into the knees: a landing holds deep first and then rises, a jump dips before the take-off
        const landing = S.landT > 0 ? S.landDip * smooth((S.landDur - S.landT) / 0.09) * smooth(S.landT / (0.75 * S.landDur)) : 0; // down quickly, up gently
        const windup = S.windup > 0 ? WINDUP_DIP * Math.sin(Math.PI * 0.6 * (1 - S.windup / WINDUP)) : 0;
        const groundY = env.groundAt(S.rx, S.ry + 0.4), wade = env.wadeAt ? env.wadeAt(S.rx, groundY) : DRY;
        const depth = wade.depth, speed = wade.speed, jumpShare = wade.jump, stuck = depth > STUCK_DEPTH;
        const grip = depth > 0 || !env.surfaceAt ? PLAIN.grip : env.surfaceAt(S.rx, S.ry + 0.4).grip, slippy = grip < SLIPPY;
        const drag = dir !== 0 && dir === -to ? Math.max(BRACE_SLOW, 1 - pulled) : 1; // away from the anchor the rope holds back
        S.grade += (-slopeAt(env, S.rx, S.ry + 0.4) * d.face - S.grade) * Math.min(1, h * GRADE_RATE);
        const climb = S.grade, steepness = Math.min(1, Math.abs(climb));
        // the speed is one along the ground, and a slope slows further
        const incline = (1 - steepness * (climb > 0 ? UP_SLOW : DOWN_SLOW)) / Math.hypot(1, climb);
        const want = stuck || S.riseT > 0 ? 0 : dir * (vel + (CROUCH_WALK - vel) * S.duck) * speed * drag * incline * (1 - Math.min(1, landing * 2)); // a hard landing stops the walk for a moment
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
        const short = (1 - SHORT_STEP * steepness) * (1 - CROUCH_STEP * S.duck), half = g.half * short;
        if (sliding) { // both feet glide along under the hips, no steps
          sw[0].on = sw[1].on = false; P[0].x += S.vx * h; P[1].x += S.vx * h;
        } else if (!sw[0].on && !sw[1].on) {
          if (moving) {
            const sgn = S.vx > 0 ? 1 : -1, b0 = (S.rx + HIP_X[0] * d.face - P[0].x) * sgn, b1 = (S.rx + HIP_X[1] * d.face - P[1].x) * sgn;
            const k = b0 > b1 ? 0 : 1, behind = k ? b1 : b0, stance = k ? b0 : b1;
            if (behind > half || (Math.abs(b0) < 0.12 && Math.abs(b1) < 0.12)) {
              // the standing foot must not trail further than the leg reaches while this one swings
              const T = Math.max(0.12, Math.min(g.T, (g.reach * short - stance) / Math.max(0.5, Math.abs(S.vx))));
              let tx = S.rx + HIP_X[k] * d.face + sgn * (Math.abs(S.vx) * T + half);
              while ((tx - S.rx) * sgn > 0.1 && solid(env, tx + sgn * TOE_AHEAD, footY - FOOT_PROBE, 0.1)) tx -= sgn * 0.1; // do not step into a wall
              startSwing(env, d.face, sw[k], S.foot[k], P[k].x, P[k].y, tx, T, g.lift + Math.min(depth, 0.2)); // feet come high out of the mud
              if (depth > 0.05) sound(env, 'lift', 0.5, P[k].x, P[k].y);
            }
          } else {
            // standing: bring a stray foot back under the hips
            // braced, the foot on the side of the pull is set out towards it
            const out = to * pulled * BRACE_FOOT, back = 0.06 + (S.curseT > CURSE_DOWN ? CURSE_STEP : 0); // cursing: a step back
            const t0 = S.rx + d.face * 0.06 + (to === d.face ? out : 0), t1 = S.rx - d.face * back + (to === -d.face ? out : 0);
            const e0 = P[0].x - t0, e1 = P[1].x - t1, k = Math.abs(e0) > Math.abs(e1) ? 0 : 1;
            if (Math.abs(k ? e1 : e0) > (pulled > 0.25 ? 0.12 : 0.2)) startSwing(env, d.face, sw[k], S.foot[k], P[k].x, P[k].y, k ? t1 : t0, 0.3, 0.06);
          }
        }
        let tyHip = -1e9; const reach = (LEG_STAND - Math.max(landing, windup, BRACE_DIP * pulled, CROUCH_DIP * S.duck)) * BR.PHYS.LEG;
        let support = 0, supports = 0; // the height the body walks over: between the feet, a swinging one on its way from step to step
        for (let k = 0; k < 2; k++) {
          const f = sw[k], foot = S.foot[k];
          let carries = false, roll = 0, bend = 0, pitch = 0; // a swinging foot or one over a drop carries no weight
          if (f.on) {
            f.u += h / f.T;
            const t = Math.min(1, f.u), e = t * t * (3 - 2 * t);
            P[k].x = f.sx + (f.tx - f.sx) * e;
            f.by = footDown(env, P[k].x, f.by, d.face, h); pitch = sole.pitch;
            const chord = f.sy + (f.ey - f.sy) * e; // straight from step to step, over whatever rises in between
            P[k].y = Math.min(f.by, chord) - f.lift * Math.sin(Math.PI * t);
            support += chord; supports++;
            // from the pushed-off toes to the heel first
            foot.roll = foot.roll0 + ((f.lift >= GAIT[0].lift ? HEEL_STRIKE * (1 - Math.max(0, Math.min(1, climb * 2))) : 0) - foot.roll0) * smooth(t / 0.65);
            foot.bend *= Math.max(0, 1 - h * ROLL_RATE);
            if (t >= 1) { f.on = false; P[k].y = f.by; sound(env, 'step', moving ? (run ? 0.8 : 0.5) : 0.2, P[k].x, f.by); }
          } else {
            P[k].y = footDown(env, P[k].x, P[k].y, d.face, h); pitch = sole.pitch;
            carries = sole.ground;
            const behind = moving ? (S.rx + HIP_X[k] * d.face - P[k].x) * Math.sign(S.vx) : 0; // the heel lifts as the foot falls behind; the toes stay down
            roll = -HEEL_OFF * smooth((behind - 0.04) / half);
            if (foot.roll > TOE_DOWN && foot.roll + (roll - foot.roll) * Math.min(1, h * ROLL_RATE) <= TOE_DOWN) sound(env, 'toe', run ? 0.6 : 0.35, P[k].x, P[k].y); // the sole rolls down onto the toes
            foot.roll += (roll - foot.roll) * Math.min(1, h * ROLL_RATE);
            bend = Math.max(0, -foot.roll); foot.bend = bend;
          }
          foot.pitch += (pitch - foot.pitch) * Math.min(1, h * PITCH_RATE);
          if (carries) {
            support += P[k].y; supports++;
            const dx = Math.max(-reach + 0.1, Math.min(reach - 0.1, S.rx + HIP_X[k] * d.face - P[k].x));
            tyHip = Math.max(tyHip, P[k].y - Math.sqrt(reach * reach - dx * dx));
          }
        }
        if (steep(env, S.rx, S.ry + 0.4)) { // too steep to stand: hands down if there is a hold, else slide
          if (digIn(d, env, S.rx)) return;
          liftClear(d, env); takeOff(d); S.mode = 'air'; S.airT = S.fallV = 0; sw[0].on = sw[1].on = false; return; }
        // the hips are past the edge: fall
        if (env.groundAt(S.rx, S.ry + 0.4) - (S.ry + (LEG_STAND - CROUCH_DIP * S.duck) * BR.PHYS.LEG) > DROP) { liftClear(d, env); takeOff(d); S.mode = 'air'; S.airT = S.fallV = 0; sw[0].on = sw[1].on = false; return; }
        S.stride += ((moving ? 1 : 0) - S.stride) * Math.min(1, h * GRADE_RATE);
        // on a slope the hips follow that line with bent knees, so they neither hang back on the trailing leg nor jump when it lifts
        if (supports > 0 && tyHip > -1e8) tyHip = Math.max(tyHip, support / supports - reach + SLOPE_DIP * steepness * S.stride * BR.PHYS.LEG);
        if (tyHip < -1e8) tyHip = S.ry; // both feet in the air for a moment
        S.ry += (tyHip - S.ry) * Math.min(1, h * 25);
        // pose: steps, arms, lean
        const ease = Math.min(1, h * POSE_RATE);
        if (slippy && (moving || S.slip > 0.1)) { // arms paddling for balance
          S.phase += h * 14; lean = -0.15;
          const a = 1.4 + 0.8 * Math.sin(S.phase), b = 1.4 - 0.8 * Math.sin(S.phase);
          setArms(a, a + 0.5, b, b + 0.5, ease); S.curseT = 0;
        } else if (moving) {
          S.phase += Math.abs(S.vx) * h * g.cycle; lean = g.lean;
          const a = g.arm * (1 + UP_ARM * Math.max(0, climb)) * Math.sin(S.phase);
          setArms(a, a + g.bend, -a, -a + g.bend, ease); S.curseT = 0;
        } else if (S.windup > 0) setArms(-0.7, -0.4, -0.8, -0.5, ease); // arms swing back
        else setArms(0.08, 0.25, -0.05, 0.15, S.curseT > 0 ? 1 : ease);
        let cursing = 0;
        if (S.curseT > 0) { S.curseT -= h; cursing = curse(CURSE_TIME - S.curseT); lean -= CURSE_LEAN * cursing; }
        lean += climb * (climb > 0 ? UP_LEAN : DOWN_LEAN) * (moving ? 1 : STAND_LEAN);
        lean += landing * 0.8 + windup * 1.4 + S.duck * CROUCH_LEAN - S.brace * d.face * BRACE_LEAN;
        S.lean += (lean - S.lean) * ease;
        poseHard(d, env, S.lean, 1); // hips, torso and legs follow the animation exactly; head and arms stay soft
        mus[I.HEAD] = MUS.head; mus[I.ELA] = mus[I.HNA] = mus[I.ELB] = mus[I.HNB] = cursing > 0 ? CURSE_MUS : MUS.arm;
        if (cursing > 0) throwHeadBack(env, d.face, cursing);
        reachForRopes(d, env);
        // jump
        if (stuck) S.jumpBuffer = 0;
        if (S.jumpBuffer > 0 && S.windup <= 0 && S.landT <= 0) { S.windup = WINDUP; S.jumpBuffer = 0; S.curseT = 0; }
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
      if (S.mode === 'air') {
        airPose(d, env);
        const shx = (x[I.SHA] + x[I.SHB]) * 0.5, shy = (y[I.SHA] + y[I.SHB]) * 0.5;
        const ledge = !keys.down && S.regrab <= 0 && LG.find(env, shx, shy, d.face, SEE_REACH);
        if (ledge && ledge.y < shy + 0.3 && (ledge.x - shx) * d.face > -0.15) { // the hands reach for the edge
          for (let k = 0; k < 2; k++) LG.arm(env, k, ledge.x, ledge.y - 0.06, d.face);
          env.mus[I.ELA] = env.mus[I.HNA] = env.mus[I.ELB] = env.mus[I.HNB] = MUS.arm;
        }
      }
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
