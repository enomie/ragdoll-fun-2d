/* Ragdoll Fun — the state of the character, what more than one part of the control needs, and small helpers. Loaded first; the other parts
 * of control/ take what they need from BR.controlParts and put theirs there, in the order of index.html. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  const { I, N } = BR.PHYS;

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
  const FALL_SPEED = 8, BODY_HIT = 3, WALL_HIT = 7, AIR_LIMP = 2; // m/s foot landing, m/s other body part, m/s wall, s in the air
  const REST_SPEED = 0.6, REST_TIME = 0.8, GETUP_TIME = 1.8, CURSE_TIME = 1.7; // s unless noted
  // cursing at the sky (silent), one movement out of the getup: s before its end at which the fist starts up, s to raise it, to shake it twice and
  // to let it sink again
  const CURSE_LEAD = 0.45, CURSE_UP = 0.45, CURSE_SHAKING = 0.7, CURSE_DOWN = CURSE_TIME - CURSE_UP - CURSE_SHAKING;
  const CURSE_HEAD = 0.5, CURSE_LEAN = 0.14, CURSE_STEP = 0.21, CURSE_MUS = 0.12; // rad of the head thrown back, rad of the torso, m the back foot steps back, arm muscles
  const PITCH_MAX = 0.8;   // rad, a steeper difference between heel and ball is a step, not a slope
  const HEEL_OFF = 0.7;    // rad, how far the heel lifts before the foot leaves the ground
  // how far a posed foot turns against its shin and its toes against the sole (rad, positive = up), just inside the joint limits (physics.js)
  const ANKLE_UP = 0.58, ANKLE_DOWN = 0.84, TOE_UP = 0.94, TOE_UNDER = -0.06;
  const LEG_STAND = 0.985;
  const STEEP = 1;                      // rise per run of a surface too steep to stand on (45 degrees): the body slides instead
  const STEEP_GAP = 0.05;              // hysteresis below STEEP: getting onto one's feet asks for a flatter surface than staying on them
  const STAND_MIN = 0.2;               // hysteresis in time: s on the feet before the figure goes onto all fours again
  const DROP = 0.35;                    // m, the biggest step down; further below there is no ground for a foot
  const LAND_TILT = 0.7;                // rad, most the torso may lean for a landing on the feet
  const ROPE_CARRIES = 0.95; // rope pull as a share of the body weight: from here on a rope carries a body that has no footing (air, stuck)
  const SUB_H = BR.PHYS.SUB, G_ACC = BR.PHYS.G;
  // slippery and soft ground (env.surfaceAt, env.wadeAt; materials.js)
  const PLAIN = { grip: 1 }, DRY = { depth: 0, speed: 1, jump: 1 };
  const HASTE = 1.7;                                  // Shift on a rope (up and down) and pulling up on a ledge: this much faster

  const NONE = { from: 9, to: 0, slip: 0 }, FALLBACK = { from: 0.7, to: 1.7, slip: 0 };
  const keys = { left: false, right: false, run: false, up: false, down: false };
  const newSwing = () => ({ on: false, u: 0, sx: 0, sy: 0, ey: 0, by: 0, tx: 0, T: 0.3, lift: 0.1 });
  const newFoot = () => ({ pitch: 0, roll: 0, roll0: 0, bend: 0 });
  const sole = { pitch: 0, ground: false }; // result of footOn
  const S = { grade: 0, stride: 0, crawlT: 0, blend: 0, riseT: 0, fresh: false, slip: 0, stuck: false, buried: false, foot: [newFoot(), newFoot()], vy: 0, g0: { pitch: [0, 0], hx: 0, hy: 0, phi: 0, standY: 0, fx: [0, 0], fy: [0, 0], x: new Float64Array(N), y: new Float64Array(N) }, px: new Float64Array(N), py: new Float64Array(N), rx: 0, ry: 0, vx: 0, P: [{ x: 0, y: 0 }, { x: 0, y: 0 }], mode: 'stand', jumpBuffer: 0, hold: false, restT: 0, getT: 0, curseT: 0, airT: 0, landT: 0, landDur: 1, landDip: 0, windup: 0, jumped: false, fallV: 0, lean: 0, phase: 0, swing: [newSwing(), newSwing()], arms: [0, 0, 0, 0], brace: 0,
    duck: 0, lx: 0, ly: 0, ls: 1, lsx: 0, theta: 0, omega: 0, holdT: 0, pullU: 0, pullT: 0, regrab: 0, upUsed: false, stroke: 0, slide: 0, since: 9, was: 'stand' };
  const STUCK_DEPTH = 0.5;  // m, deeper than this in something soft: no walking, no jumping, only the rope helps
  const TOP_AHEAD = 0.6, RISE = 0.4;                 // m over the crest where one stands up, s it takes

  const tilt = (d, hx, hy) => Math.atan2((d.x[I.SHA] + d.x[I.SHB]) * 0.5 - hx, hy - (d.y[I.SHA] + d.y[I.SHB]) * 0.5);
  const smooth = (v) => { const t = Math.max(0, Math.min(1, v)); return t * t * (3 - 2 * t); };
  /** Both feet are on the ground: a step under way is given up. */
  function stopSteps() { S.swing[0].on = S.swing[1].on = false; }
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
  /** Arm angles; k < 1 only moves them that fraction of the way (standing). */
  function setArms(a1, a2, b1, b2, k) {
    const a = S.arms, t = k === undefined ? 1 : k;
    a[0] += (a1 - a[0]) * t; a[1] += (a2 - a[1]) * t; a[2] += (b1 - a[2]) * t; a[3] += (b2 - a[3]) * t;
  }

  BR.controlParts = { WALK, RUN, JUMP_UP, JUMP_BUFFER, WINDUP, WINDUP_DIP, GAIT, UP_SLOW, DOWN_SLOW, SHORT_STEP, UP_LEAN, DOWN_LEAN, STAND_LEAN, SLOPE_DIP, UP_ARM, GRADE_RATE, HIP_X, MUS, MUS_BRAKE, AIR, FALL_SPEED, BODY_HIT, WALL_HIT, AIR_LIMP, REST_SPEED, REST_TIME, GETUP_TIME, CURSE_TIME, CURSE_LEAD, CURSE_UP, CURSE_SHAKING, CURSE_DOWN, CURSE_HEAD, CURSE_LEAN, CURSE_STEP, CURSE_MUS, PITCH_MAX, HEEL_OFF, ANKLE_UP, ANKLE_DOWN, TOE_UP, TOE_UNDER, LEG_STAND, STEEP, STEEP_GAP, STAND_MIN, DROP, LAND_TILT, ROPE_CARRIES, SUB_H, G_ACC, PLAIN, DRY, HASTE, NONE, FALLBACK, keys, sole, S, STUCK_DEPTH, TOP_AHEAD, RISE, tilt, smooth, stopSteps, takeOff, sound, setArms };
})(typeof window !== 'undefined' ? window : globalThis);
