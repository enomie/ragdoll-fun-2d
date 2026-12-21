# Active ragdoll

How the player character works. **Keep this file in sync with the code**: any change to `src/js/control.js`, `src/js/skeleton.js` or the muscle / impact parts of `src/js/physics.js` updates this doc in the same commit. It describes and points; values (speeds, thresholds, times) live in the code, see the constants at the top of `control.js`.

## Idea

An *active ragdoll* is a physics figure with muscles that can be switched on and off. With the muscles off it is a plain ragdoll (limp). With them on, the character controls how much of the body follows an animation. One figure, one set of particles, three levels of control:

| Level | Used by | What drives the particles |
|---|---|---|
| Animation | stand (incl. walk, run), getup | hips, torso, legs and feet are placed exactly every sub-step; head and arms stay soft |
| Muscles | head and arms in stand and getup | particles are eased towards a target pose |
| Posture muscles | air | head, arms and legs change their pose against the torso; flight path and spin stay physics (`env.musFree`) |
| None | limp | physics only |

## Layers

- **Physics** — `src/js/physics.js`. Verlet particles with constraints, floor, walls, ceiling and static obstacles (polygons, `env.polys`). Provides the muscle step (`env.mus`, `env.tx`, `env.ty`), the impact readings the controller reacts to (`impactFoot`, `impactBody`, `impactWall`, `contactAge`, `groundAge`) and helpers (`kick`, `flip`, `comSpeed`). Muscles are momentum-neutral: the rest of the body takes the reaction, so they cannot push the figure through the air. A muscle moves a particle at a limited speed.
- **Skeleton** — `src/js/skeleton.js`. Forward kinematics for torso, head and arms from a lean angle and four arm angles; two-bone inverse kinematics for the legs (knee from hip and ankle, bending towards the facing); heel, ball and toe from ankle, sole pitch and toe bend (`foot`). Writes targets, no allocations.
- **Control** — `src/js/control.js`. Key input, the state machine, gait, getup, and the per-sub-step `update`. Runs before every physics sub-step; it reads only key state and physics state, so the simulation stays deterministic.
- **Levels** — `src/js/levels.js`. Obstacles, the surface height under a point (`BR.groundUnder`) and the test spots of the first level.
- **Game** — `src/js/game.js`. Builds the env (platforms, `groundAt`, target arrays), tells the controller when the pointer holds a body part (`setHold`) and resets it.
- **Render** — `src/js/render.js`. Draws the particles; knows nothing about states.

## States

```
          jump / walk off edge             landing
 stand ───────────────────────────► air ───────────────► stand
   │  ▲                               │
   │  │ end of getup                  │ hard landing, long fall
   │  │                               ▼
   │  └────────── getup ◄──────── limp ◄── pointer holds a part, rope pulling,
   │              lying still            body or wall hit
   └──────────────────────────────────► (same triggers from stand)
```

- **stand** — idle, walk, run. Root motion: the hip centre glides at the target speed. Gait: a foot that falls behind the hips swings to land ahead; the other foot stays planted; the swing time is shortened so the planted leg never over-stretches. Knees come from IK, arms swing against each other, the torso leans more when running. Lean and arm angles ease towards their target (`POSE_RATE`), because a jump of the hard-placed torso whips the soft head and arms like a rubber band. Obstacles that are too high to step on block the root motion (probes ahead of the body in `control.js`), and a swinging foot does not land inside them: the animation places the body exactly, so physics collision alone would not stop it. The posed hips, knees and shoulders are also kept out of walls and the level edges (a crouch pushes the knees forward), else the physics throws the body out; a jump against a wall goes straight up. Turning mirrors the figure (`flip`). After a getup it brushes itself off while idle.
- **windup** — part of stand: a jump first goes into the knees with the arms swung back, then takes off.
- **air** — after a jump or when the hips are past an edge. The posture tells which: a jump tucks the legs on the way up and reaches for the ground on the way down, a fall keeps the arms up and searching. No added rotation. A foot touching down under an upright torso, with ground under the hips, goes back to stand; a tilted touchdown goes limp.
- **landing** — back in stand, graded by the downward speed: the faster, the deeper and longer the crouch (walking pauses in a deep one). Faster than `FALL_SPEED` is a fall: limp.
- A face steeper than `STEEP` cannot be stood, landed or got up on: the body slides by physics. At every take-off the whole body is first lifted clear of the ground (`liftClear`): a crouch on a slope puts knees and feet into it, which would throw the body off.
- A drop deeper than a step (`DROP`) is no ground: a foot never reaches down past an edge, neither in stand nor in getup.
- **limp** — no control. Entered by: the rope pulls (stretched beyond a small margin; a slack rope does nothing), pointer holds a body part, hard landing (judged by the centre-of-mass speed, not by a swinging foot), body impact, wall impact in the air (hands never count; standing, the walls block the root motion instead), too long in the air. Leaves it when the figure has lain still on a surface for a while, with ground under the hips, and no pulling rope or pointer holds it.
- **getup** — an animation from the lying pose: the torso turns up around the hips, the feet come under the hips, the hips rise. Ends in stand. Pointer or rope still interrupt it.

Thresholds and times: constants in `control.js` (landing, hit and rest speeds, getup duration, step sizes per walk / run).

## Feet

A foot is four particles: ankle, heel, ball and toe (`FOOT`, `FEET` in `physics.js`). Ankle, heel and ball are rigid; the toe hinges at the ball.

- **Foot IK** (`footOn` in `control.js`): the ground under heel and ball gives the pitch of the sole and the height of the ankle; then the leg IK runs to that ankle, and the hips sink until the lower foot is reached. A difference steeper than `PITCH_MAX` is a step: the foot stays flat on the higher side.
- **Rolling**: a stepping foot comes down on its heel (`HEEL_STRIKE`), lies flat, lifts its heel around the ball as it falls behind while the toes stay on the ground (`HEEL_OFF`), and pushes off into the next step.
- **Air and limp**: posture muscles point the feet a little down in the air; limp feet are plain physics inside their joint limits.
- **Corners**: see Obstacles; a sole is one-sided (a corner is always pushed out under it).

## Joint limits

Hips, knees, ankles, toes, shoulders and elbows only move within an angle range against the parent segment (`LIMIT` in `physics.js`; the parent of thigh and upper arm is the torso). A limit turns the limb back a little per iteration, shared by mass between the two ends; the whole body keeps its angular momentum, so it adds no momentum and a hard hit can exceed it for a moment. The turn gives no speed (the previous position moves along) and whatever still moves the limb further out is removed: a limit that adds speed flings the whole body off the ground. The limits apply in every state and follow the facing (`face`). The neck is limited by distance constraints.

## Obstacles

Every obstacle is a polygon (`src/js/polygon.js`): the platforms (`boxes` per level, turned into four-corner polygons) as well as slopes, triangles and any other shape (`polys` per level). All collide the same way. In `physics.js` each particle (a circle) is pushed out of a polygon along the nearest face or corner; afterwards the velocity bounces a little off the face and loses tangential speed by friction times the normal impulse, so a resting body holds on slopes up to the friction angle and slides on steeper ones. A face that points mostly up counts as floor (landing impact, ground contact for the feet), a steeper one as wall. Standing and walking read the surface height under heel and ball from `groundAt` (`BR.groundUnder` in `levels.js`), which includes polygon surfaces, so the figure walks up and down slopes. Between the particles, thigh, shin, arms, torso sides (`LIMBS`) and soles are checked against obstacle corners (`corners` in `physics.js`), so the figure drapes over an edge. A limb has no fixed outside: a corner stays on the side it was on a step before. Limits: limbs do not collide with each other; a very thin polygon can be tunnelled by a fast particle.

## Input

Arrow left / right walk, `Shift` runs, `Space` or Arrow up jumps (with a direction held it jumps that way; a jump pressed just before landing still counts). Touch controls are open.

## Look

`render.js` draws the figure with black outlines only (darkest palette grey), a head with a face in the torso colour and a cap whose brim follows the neck direction and the facing (`face`), a yellow hand dot at the end of each arm and a shoe on each foot. While one rope pulls, a slack one winds in (`BR.reelIn`, called every sub-step from `game.js`), so with two ropes both arms are pulled. The rope bends around obstacles (`rope.js`), so it is drawn as a polyline through its pivots. A slack rope is drawn hanging down in a curve, a pulling rope straight. Each rope starts at the dot of its hold (hand A is drawn in front and gets the first rope, hand B the second). Rope placement and type are game input, not character state: attaching alone does not trigger limp, only a pulling rope does (the stretch of the most stretched rope counts).

## Adding or changing things

- **New animation**: set the arm angles and lean, and the foot targets in `control.js`; build poses through `skeleton.js`. Do not set particle positions anywhere else.
- **New state**: add it to the state machine in `control.js`, decide its control level (table above), document it here and in the vocabulary.
- **Tuning**: change the constants at the top of `control.js` and the muscle limits in `physics.js`; run `npm test`, then look at it in the browser at the test spots of the first level (`?spot`, `BR.dev.film`): throw it, walk off edges, jump from heights.
- **Pitfalls found so far**: muscles only move positions and so act as springs without friction: soft limbs need braking (`MUS_BRAKE`) or they wobble; position-based muscles inject momentum unless the reaction is removed (already handled); muscles fight the joint limits in `physics.js` if their target is outside them; foot impact speeds are noisy for swinging limbs, so landings are judged by the centre of mass; kinematic particles need their own velocity set, otherwise constraints fake large impacts; a joint rule must not keep a limb's own velocity while pushing it back, or a lying body jitters for ever and never gets up; muscle and animation targets must lie inside the joint limits.

## Roadmap

1. Muscle strength and state machine — **done**.
2. Skeleton, IK legs, clips for idle, walk, run, jump, landing — **done** (first version).
3. Getup and brush-off — **done** (first version).
4. Open: smoother getup from any lying pose, balance and stumbling, damage and splat with limbs tearing off, blood, hand IK (rope, ledges), touch controls.
