# Active ragdoll

How the player character works. **Keep this file in sync with the code**: any change to `src/js/control.js`, `src/js/skeleton.js` or the muscle / impact parts of `src/js/physics.js` updates this doc in the same commit. It describes and points; values (speeds, thresholds, times) live in the code, see the constants at the top of `control.js`.

## Idea

An *active ragdoll* is a physics figure with muscles that can be switched on and off. With the muscles off it is a plain ragdoll (limp). With them on, the character controls how much of the body follows an animation. One figure, one set of particles, three levels of control:

| Level | Used by | What drives the particles |
|---|---|---|
| Animation | stand (incl. walk, run), getup | hips, torso and legs are placed exactly every sub-step; head and arms stay soft |
| Muscles | air | particles are eased towards a target pose |
| None | limp | physics only |

## Layers

- **Physics** — `src/js/physics.js`. Verlet particles with constraints, floor, walls, ceiling and static platforms (`env.boxes`). Provides the muscle step (`env.mus`, `env.tx`, `env.ty`), the impact readings the controller reacts to (`impactFoot`, `impactBody`, `impactWall`, `contactAge`, `groundAge`) and helpers (`kick`, `flip`, `comSpeed`). Muscles are momentum-neutral: the rest of the body takes the reaction, so they cannot push the figure through the air. A muscle moves a particle at a limited speed.
- **Skeleton** — `src/js/skeleton.js`. Forward kinematics for torso, head and arms from a lean angle and four arm angles; two-bone inverse kinematics for the legs (knee from hip and foot, bending towards the facing). Writes targets, no allocations.
- **Control** — `src/js/control.js`. Key input, the state machine, gait, getup, and the per-sub-step `update`. Runs before every physics sub-step; it reads only key state and physics state, so the simulation stays deterministic.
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

- **stand** — idle, walk, run. Root motion: the hip centre glides at the target speed. Gait: a foot that falls behind the hips swings to land ahead; the other foot stays planted; the swing time is shortened so the planted leg never over-stretches. Knees come from IK, arms swing against each other, the torso leans more when running. Turning mirrors the figure (`flip`). After a getup it brushes itself off while idle.
- **air** — after a jump or walking off an edge. Arms up, torso and head by muscles, legs hang loose. Landing goes back to stand with a short crouch.
- **limp** — no control. Entered by: the rope pulls (stretched beyond a small margin; a slack rope does nothing), pointer holds a body part, hard landing (judged by the centre-of-mass speed, not by a swinging foot), body or wall impact, too long in the air. Leaves it when the figure has lain still on a surface for a while and no pulling rope or pointer holds it.
- **getup** — an animation from the lying pose: the torso turns up around the hips, the feet come under the hips, the hips rise. Ends in stand. Pointer or rope still interrupt it.

Thresholds and times: constants in `control.js` (landing, hit and rest speeds, getup duration, step sizes per walk / run).

## Obstacles

Platforms are boxes; slopes, triangles and any other polygon (`polys` per level, `src/js/polygon.js`) are collision shapes too. In `physics.js` each particle (a circle) is pushed out of a polygon along the nearest face or corner; afterwards the velocity bounces a little off the face and loses tangential speed by friction times the normal impulse, so a resting body holds on slopes up to the friction angle and slides on steeper ones. A face that points mostly up counts as floor (landing impact, ground contact for the feet), a steeper one as wall. Standing and walking read the surface height under a foot from `groundAt` (`game.js`), which includes polygon surfaces, so the figure walks up and down slopes. Limits: limbs collide as points with a radius, not as segments; a very thin polygon can be tunnelled by a fast particle.

## Input

Arrow left / right walk, `Shift` runs, `Space` or Arrow up jumps (with a direction held it jumps that way; a jump pressed just before landing still counts). Touch controls are open.

## Look

`render.js` draws the figure with black outlines only (darkest palette grey), a blue head with a nose tip line that follows the neck direction and the facing (`face`), and a yellow hand dot at the end of each arm. While one rope pulls, a slack one winds in (`BR.reelIn`, called every sub-step from `game.js`), so with two ropes both arms are pulled. The rope bends around obstacles (`rope.js`), so it is drawn as a polyline through its pivots. A slack rope is drawn hanging down in a curve, a pulling rope straight. Each rope starts at the dot of its hold (hand A is drawn in front and gets the first rope, hand B the second). Rope placement and type are game input, not character state: attaching alone does not trigger limp, only a pulling rope does (the stretch of the most stretched rope counts).

## Adding or changing things

- **New animation**: set the arm angles and lean, and the foot targets in `control.js`; build poses through `skeleton.js`. Do not set particle positions anywhere else.
- **New state**: add it to the state machine in `control.js`, decide its control level (table above), document it here and in the vocabulary.
- **Tuning**: change the constants at the top of `control.js` and the muscle limits in `physics.js`; run `npm test`, then try it in the browser (throw it, walk off edges, jump from heights).
- **Pitfalls found so far**: position-based muscles inject momentum unless the reaction is removed (already handled); muscles on the knees fight the knee-bend rule in `physics.js`; foot impact speeds are noisy for swinging limbs, so landings are judged by the centre of mass; kinematic particles need their own velocity set, otherwise constraints fake large impacts.

## Roadmap

1. Muscle strength and state machine — **done**.
2. Skeleton, IK legs, clips for idle, walk, run, jump, landing — **done** (first version).
3. Getup and brush-off — **done** (first version).
4. Open: smoother getup from any lying pose, limbs colliding with platforms and slopes as segments, balance and stumbling, damage and splat with limbs tearing off, blood, hand IK (rope, ledges), crouch before a jump, touch controls.
