# Active ragdoll

How the player character works. **Keep this file in sync with the code**: any change to `src/js/control/`, `src/js/ledge.js`, `src/js/skeleton.js` or the muscle / impact parts of `src/js/physics.js` updates this doc in the same commit. It describes and points; values (speeds, thresholds, times) live in the code, see the constants at the top of the files in `control/`.

## Idea

An *active ragdoll* is a physics figure with muscles that can be switched on and off. With the muscles off it is a plain ragdoll (limp). With them on, the character controls how much of the body follows an animation. One figure, one set of particles, three levels of control:

| Level | Used by | What drives the particles |
|---|---|---|
| Animation | stand (incl. walk, run), getup | hips, torso, legs and feet are placed exactly every sub-step; head and arms stay soft |
| Full animation | hang, pull-up | every particle is placed; the physics solves no contacts or joints (`env.placed`), so the body can go over an edge |
| Full animation | scramble | hips, torso, legs and arms are placed, the head stays soft; no contacts (`env.placed`) |
| Muscles | head and arms in stand and getup | particles are eased towards a target pose |
| Posture muscles | air, climb | head, arms and legs change their pose against the torso; flight path and spin stay physics (`env.musFree`) |
| None | limp | physics only |

## Layers

- **Physics** — `src/js/physics.js`. Verlet particles with constraints, floor, walls, ceiling and static obstacles (polygons, `env.polys`). The ceiling plate (`env.ceiling`) throws the whole body back down with one change of speed for every particle, so no rotation is added; it is not an impact and triggers no state change by itself. Provides the muscle step (`env.mus`, `env.tx`, `env.ty`), the impact readings the controller reacts to (`impactFoot`, `impactBody`, `impactWall`, `contactAge`, `groundAge`) and helpers (`kick`, `flip`, `comSpeed`). Muscles are momentum-neutral: the rest of the body takes the reaction, so they cannot push the figure through the air. A muscle moves a particle at a limited speed.
- **Skeleton** — `src/js/skeleton.js`. Forward kinematics for torso, head and arms from a lean angle and four arm angles; two-bone inverse kinematics for the legs (knee from hip and ankle, bending towards the facing); heel, ball and toe from ankle, sole pitch and toe bend (`foot`). Writes targets, no allocations.
- **Ledges** — `src/js/ledge.js`. Which corners are ledges, where one can stand after pulling up, two-bone arm IK, the hanging and pull-up poses and the blend into them. No state.
- **Control** — `src/js/control/` (`core.js` holds the shared state, `control.js` the state machine, one file per movement). Key input, the state machine, gait, getup, and the per-sub-step `update`. Runs before every physics sub-step; it reads only key state and physics state, so the simulation stays deterministic.
- **Levels** — `src/js/levels.js`. Obstacles, the surface height under a point (`BR.groundUnder`) and the test spots of the level.
- **World** — `src/js/world.js`. Builds the env (platforms, `groundAt`, target arrays), tells the controller when the pointer holds a body part (`setHold`) and resets it.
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

 stand, limp ──► scramble ──► stand          on all fours on a steep face
 any ──► climb ──► limp, stand               Arrow Up / Down on a rope that leads up
 air, climb ──► hang ──► pullup ──► stand    hands on an edge; hang lets go to limp
```

- **stand** — idle, walk, run. Root motion: the hip centre glides at the target speed. Gait: each foot steps around its own hip (`HIP_X`), else the two legs walk unalike; a foot that falls behind swings to land ahead, straight from step to step and never below the ground on the way; the other foot stays planted; the swing time is shortened so the planted leg never over-stretches. Knees come from IK, arms swing against each other, the torso leans more when running. Lean and arm angles ease towards their target (`POSE_RATE`), because a jump of the hard-placed torso whips the soft head and arms like a rubber band. Obstacles that are too high to step on block the root motion (probes ahead of the body in `control/`), and a swinging foot does not land inside them: the animation places the body exactly, so physics collision alone would not stop it. The posed hips, knees and shoulders are also kept out of walls and the level edges (a crouch pushes the knees forward), else the physics throws the body out; a jump against a wall goes straight up. Turning mirrors the figure (`flip`). Every getup runs straight into a silent curse at the sky (`curse`, `throwHeadBack`, `CURSE_*`): while the body still straightens, the front fist starts up, the face with it and the other arm stiff behind; the back foot steps back, the fist is shaken twice and sinks again. Walking or jumping cuts it off.
- **slopes** — part of stand. The grade under the body (`slopeAt`, smoothed; steps and edges count as flat) sets the gait: the walk speed is one along the ground and drops further, more uphill than down (`UP_SLOW`, `DOWN_SLOW`); steps get shorter (`SHORT_STEP`); the torso leans into a climb and back on the way down (`UP_LEAN`, `DOWN_LEAN`); arms swing more uphill. The hips follow the line between the two feet, a swinging one counted on its way, with the knees bent more the steeper it is (`SLOPE_DIP`): bound to the planted foot alone they would stall on the trailing leg and jump when it lifts.
- **scramble** — on all fours on a steep face. Which grades count is the material's (`crawl` in `materials.js`: from, to, slip; glass and ice have none, steeper than `to` one slides, with a little leeway, `CRAWL_SLACK`, that is the same for getting on, moving and holding on). Entered from stand by pressing towards a face that is evenly steep all along (`faceAt`: stairs and edges are none), or over an edge onto one, then backing down; from limp or a too-steep stand with a key held (`digIn`), so one can catch oneself while sliding. The head is always uphill: the key towards the face or Arrow up climbs, the other one or Arrow down backs down, `Shift` hurries: up it crawls faster, down it slides on hands and feet, gathering speed (`SLIDE_ACC`, `SLIDE_MOST`). Hands and feet take turns in diagonal pairs, planted on the surface, the feet on their toes with the heel raised (`TOE_DIG`): a sole flat on a steep face would be past the ankle's joint limit, and the physics would turn the shoe downhill; the cycle runs with the distance covered, so it reverses going down and freezes when holding still. Loose ground (`slip`) lets one slide without a key. No jump. At a peak with a face on its far side one gets over it and backs down that one (`CREST_OVER`). Otherwise it ends over the crest or at the foot of the face (`standUp`): a short blend up into the stand, during which one neither turns nor walks.
- **crouch** — part of stand: Arrow Down brings the hips down and the torso forward (`CROUCH_DIP`, `CROUCH_LEAN`), the walk is slower with shorter steps (`CROUCH_WALK`, `CROUCH_STEP`), there is no running, jumping or getting onto a steep face. The wall probes above the lowered head do not count, so it fits under low things. It stays down while there is no room to rise (`headroom`), and comes up crouched where a getup or landing ends under something. On a rope, the held key lets out a taut one.
- **windup** — part of stand: a jump first goes into the knees with the arms swung back, then takes off.
- **air** — after a jump or when the hips are past an edge. Near a ledge the arms reach for it, and Arrow Down held means not to catch it. The posture tells which: a jump tucks the legs on the way up and reaches for the ground on the way down, a fall keeps the arms up and searching. No added rotation. A foot touching down under an upright torso, with ground under the hips and the hips high enough above it (`LAND_HIP`: legs still hanging beside an edge would end up inside the obstacle), goes back to stand; a tilted touchdown goes limp.
- **landing** — back in stand, graded by the downward speed: the faster, the deeper and longer the crouch (walking pauses in a deep one). Faster than `FALL_SPEED` is a fall: limp.
- A face steeper than `STEEP` cannot be stood, landed or got up on: the body slides by physics. At every take-off the whole body is first lifted clear of the ground (`liftClear`): a crouch on a slope puts knees and feet into it, which would throw the body off.
- A drop deeper than a step (`DROP`) is no ground: a foot never reaches down past an edge, neither in stand nor in getup. A standing foot without ground sinks to the length of the leg below the hips (`footDown`), so a leg that is tucked at a landing does not stay up.
- **limp** — no control. Entered by: ropes throw it over (see **brace** below; a slack or weakly pulling rope does nothing), slipping on slippery ground, pointer holds a body part, hard landing (judged by the centre-of-mass speed, not by a swinging foot), body impact, wall impact in the air (hands never count; standing, the walls block the root motion instead), too long in the air. Leaves it when the figure has lain still on a surface for a while, with ground under the hips, no pointer holds it and its feet can hold against the ropes with a reserve (`BRACE_GETUP`). Dangling on a rope with the feet on the ground under an upright torso, it stands at once, without a getup (`footed`). Feet on the ground means at that surface: a surface between hips and feet (the top of a girder the legs hang beside) does not count. The force counts, not the stretch: an elastic rope is stretched far by little weight. In stand and getup a **rope arm** whose posed hand would stretch its rope reaches straight for the last pivot instead (`reachForRopes`): posing it elsewhere would pull the rope and throw the figure down again. In limp the rope alone stretches the arm.
- **brace** — part of stand and getup, against ropes. Ropes that a standing figure could hold in its raised hand without being carried by them (`reachable`, `REACH_SLACK`) never throw it over: standing there they hang slack. The pull counts with its direction, all ropes added up (`Ragdoll.pullX`, `pullUp`, shares of the body weight), so ropes against each other cancel. The feet hold while the ropes take no more than `BRACE_UP` of the weight off them and pull sideways no harder than the weight left on them times `BRACE_GRIP` times the grip of the ground: little on ice. The posed body does not move by the force, so this rule is the only way a rope throws it over. Against a sideways pull it leans away (the physical angle, exaggerated by `BRACE_GAIN`), goes into the knees, sets the foot on that side out towards the anchor, turns to the anchor while standing around and walks slower away from it. In the air and stuck there is no footing: the force alone counts (`ROPE_CARRIES`).
- **climb** — Arrow Up takes every rope in that leads up, in strokes; Arrow Down lets it out, at most to the length it was attached with. The body is carried by the rope (a shorter rope is stiffer, `BR.setRopeLength`), swinging stays plain physics, posture muscles add the legs and the free hand reaching up the rope in turn. Entered from limp, air and getup; from stand only with Arrow Up, which then is no jump (`Space` still jumps). Releasing the key goes limp. Letting down until the feet are on the ground ends in stand. A ledge within reach is caught on the way up.
- **hang** — both hands on a ledge, the body a damped pendulum below it (the travel speed becomes the first swing). Caught from air or climb when a ledge one looks at (or steers towards) is near the shoulders and the fall is not too fast; flying up past a ledge below the shoulders does not catch it. Where the ground is too near to hang, only with Arrow Up or the direction towards it held, and straight into the pull-up. Arrow Up or `Space` pulls up if there is room to stand, Arrow Down lets go (held in the air: do not catch). Ropes on the hands give way. A ledge that breaks away drops the figure. Only the pointer pulls one off.
- **over a low edge** — an edge below the chest that the feet will not clear is taken with the hands and pulled over right away (`tryOver`; the feet count as clearing it only with `OVER_CLEAR` to spare, as the toes hang below the ankles), joining the pull-up where the hips are. Catching comes before the impact triggers, so the hands take the bump. A crash into a wall far below its edge still goes limp.
- **pull-up** — an animation from the hang over the edge into the stand (keyframes in `ledge.js`).
- **getup** — an animation from the lying pose: the torso turns up around the hips, the feet slide in under the hips with their soles on the ground (`footRest`, `FEET_IN`), pitched no further than a slope (`PITCH_MAX`) with the toes flat under a raised heel, the hips rise. While the hips are so low that a placed foot would push its knee into the floor, the knee rests on the floor and the foot stays behind it on its toes (`kneel`). Legs that lay raised are lowered during the first part of the blend. Ends in stand. Pointer or rope still interrupt it.

Thresholds and times: constants in `control/` (landing, hit and rest speeds, getup duration, step sizes per walk / run).

## Ledges

A ledge is found anew each time from the obstacle polygons and the ground height (`BR.ledge.is`): a corner on the upper side of a shape, with a surface to one side, a drop to the other and something solid under the surface, and room above it for the hands: the inner corner of a girder's lower flange is none. A lower edge is none, however the shape is tilted, and round things (`round` on the polygon) have none. So every obstacle shape, level data and later drawn shapes, gets ledges without extra data, and broken glass has none. Climbing a wall means catching such an edge; a smooth face without one cannot be climbed.

## Ground

What the figure stands on changes how it moves (`materials.js`; the controller asks `env.surfaceAt` and `env.wadeAt`).

- **Grip** scales speed-up and braking. With less than full grip, even slopes pull the walking figure downhill.
- **Slippery** (grip under `SLIPPY`): pushing against the difference between wanted and actual speed wears the balance down (`SLIP_FALL`, `SLIP_CALM`), so setting off too long, running or turning round **slips**: the feet fly off and the figure goes limp. A short tap only glides; speed carried onto the ice costs nothing. Without a key both feet glide along under the hips, and the arms paddle for balance.
- **Slip is the one place that adds rotation**: ground friction is an outside force, the feet get a push forward and the upper body back.
- **Soft** materials (mud) are no obstacles: feet stand on the solid ground below, and every particle inside loses speed (`env.soft`, `physics.js`). Wading slows the walk, lifts the feet higher and weakens the jump. The rounded surface with its prints (`mud.js`) is only looked at, never felt: all of this goes by the box.
- **Stuck** (deeper than `STUCK_DEPTH`): no walking, no jumping. Attached ropes **winch** in (`BR.reelIn` in `physics.js`), the pull makes the figure limp and drags it out; stuck ends when no particle is inside any more.

- **Breakable** materials (glass): a particle hitting the face faster than `breakSpeed` shatters the shape (`shatter` in `physics.js`); the body keeps most of its speed and goes through. Never while the animation places the body (`env.posed`), so walking cannot break anything.

- **Sand** (`sand.js`, `env.sand`): feet go in a little (walking is slower, the jump weaker), a particle inside loses speed and, deeper down, is carried, so it stays where it stopped. A fall into it is soft. Falling grains knock the standing figure over (`knock`). **Buried** (sand above the hips) means limp, no getting up, and winching ropes like in a mud hole.

## Sounds

The controller reports what the feet do to `env.events` (`sound-events.js`): heel when a swinging foot comes down, toe when the sole rolls down, lift out of mud, landing by fall speed, pushing off for a jump, slip, and on all fours every hand and foot that takes hold, up, down or sliding. The material is what is under that foot; in mud it is mud. Hits of a limp or flying body and dropping into mud are reported by `world.js` from the physics readings (`hitMat`, `hitX`). Events change nothing in the simulation.

Hard impacts of the loose body (limp, air, climb) also make an **injury** sound (`injuries.js`): the physics keeps every particle's impact speed and the facing of the surface (`hitV`, `hitNX`, `hitNY`), and the body part, the side that met the surface and the speed decide which one. The posed figure never gets hurt. Thresholds live in `injuries.js`.

## Feet

A foot is four particles: ankle, heel, ball and toe (`FOOT`, `FEET` in `physics.js`). Ankle, heel and ball are rigid; the toe hinges at the ball.

- **Foot IK** (`footOn` in `control/`): the ground under heel and ball gives the pitch of the sole and the height of the ankle; then the leg IK runs to that ankle, and the hips sink until the lower foot is reached. A difference steeper than `PITCH_MAX` is a step: the foot stays flat on the higher side.
- **Ankle and toes of a posed foot** (`ANKLE_UP`, `ANKLE_DOWN`, `TOE_UP`, `TOE_UNDER` in `control/`, just inside the joint limits): where the shin leans further than the ankle gives, the heel lifts and the toes stay down (standing and walking, steep slopes, all fours). The feet blended from the lying pose in the getup are rebuilt around the ankle, so the blend does not fold the toes over.
- **Rolling**: a stepping foot comes down on its heel (`HEEL_STRIKE`), lies flat, lifts its heel around the ball as it falls behind while the toes stay on the ground (`HEEL_OFF`), and pushes off into the next step.
- **Air and limp**: posture muscles point the feet a little down in the air; limp feet are plain physics inside their joint limits.
- **Corners**: see Obstacles; a sole is one-sided (a corner is always pushed out under it).

## Joint limits

Hips, knees, ankles, toes and elbows only move within an angle range against the parent segment (`LIMIT` in `physics.js`; the parent of a thigh is the torso). The shoulder is free: a real arm gets up behind the body by turning out to the side, which in the side view is the full circle; a stop there folds the elbow of a rope arm. A limit turns the limb back a little per iteration, shared by mass between the two ends; the whole body keeps its angular momentum, so it adds no momentum and a hard hit can exceed it for a moment. The turn gives no speed (the previous position moves along) and whatever still moves the limb further out is removed: a limit that adds speed flings the whole body off the ground. The limits apply in every state and follow the facing (`face`). The neck is limited by distance constraints.

## Obstacles

Every obstacle is a polygon (`src/js/polygon.js`): the platforms (`boxes` per level, turned into four-corner polygons) as well as slopes, triangles and any other shape (`polys` per level). All collide the same way. In `physics.js` each particle (a circle) is pushed out of a polygon along the nearest face or corner; afterwards the velocity bounces a little off the face and loses tangential speed by friction times the normal impulse (friction and bounce come from the shape's material), so a resting body holds on slopes up to the friction angle and slides on steeper ones. A face that points mostly up counts as floor (landing impact, ground contact for the feet), a steeper one as wall. Standing and walking read the surface height under heel and ball from `groundAt` (`BR.groundUnder` in `levels.js`), which includes polygon surfaces, so the figure walks up and down slopes. Between the particles, thigh, shin, arms, torso sides (`LIMBS`) and soles are checked against obstacle corners (`corners` in `physics.js`), so the figure drapes over an edge. A limb has no fixed outside: a corner stays on the side it was on a step before. A sole does have one, told by `face`, so a foot must not turn inside out: its rigid triangle would hold mirrored too, the sole check would draw it around a corner and the figure would hang there; `footSide` in `physics.js` turns a mirrored foot back without giving it speed. Limits: limbs do not collide with each other; a very thin polygon can be tunnelled by a fast particle.

## Input

Arrow left / right walk, `Shift` runs and hurries everything else one steers (crawling, sliding down a face, climbing a rope, pulling up; `HASTE`), `Space` or Arrow up jumps (with a direction held it jumps that way; a jump pressed just before landing still counts). On a rope that leads up Arrow up / down climbs and lets out; on a ledge Arrow up or `Space` pulls up and Arrow down lets go; standing, Arrow down crouches. On touch screens the arrow buttons do the same as the arrow keys (`BR.control.press`); running by touch is open.

## Look

`render.js` draws the figure with black outlines only (darkest palette grey), a head with a face in the torso colour and a hard hat whose brim follows the neck direction and the facing (`face`), a yellow hand dot at the end of each arm and a shoe on each foot. The toe is drawn bent against the sole only within its joint range, even where the physics has its particle further round for a moment. While one rope pulls, a slack one winds in (`BR.reelIn`, called every sub-step from `world.js`), so with two ropes both arms are pulled. The rope bends around obstacles (`rope.js`), so it is drawn as a polyline through its pivots. A slack rope is drawn hanging down in a curve, a pulling rope straight. Each rope starts at the dot of its hold (hand A is drawn in front; the player chooses which hand gets a rope; colours and waves are look only, see `ropeLine`). Rope placement and type are game input, not character state: attaching alone does not trigger limp, only a rope that carries the body does (the hardest pull of any rope counts).

## Adding or changing things

- **New animation**: set the arm angles and lean, and the foot targets in `control/`; build poses through `skeleton.js`. Do not set particle positions anywhere else.
- **New state**: add it to the state machine in `control/`, decide its control level (table above), document it here and in the vocabulary.
- **Tuning**: change the constants at the top of the files in `control/` and the muscle limits in `physics.js`; run `npm test`, then look at it in the browser at the test spots of the level (`?spot`, `BR.dev.film`): throw it, walk off edges, jump from heights.
- **Pitfalls found so far**: blending two poses point by point shortens bones and flips elbows, so `BR.ledge.blend` turns bones instead; a pose where a hand passes through its shoulder flips the elbow; muscles only move positions and so act as springs without friction: soft limbs need braking (`MUS_BRAKE`) or they wobble; position-based muscles inject momentum unless the reaction is removed (already handled); muscles fight the joint limits in `physics.js` if their target is outside them; foot impact speeds are noisy for swinging limbs, so landings are judged by the centre of mass; standing with a part of the posed body inside an obstacle counts as a body hit, so a rule that goes back to stand from limp has to rule that out, or the two states alternate every sub-step and the figure rattles; kinematic particles need their own velocity set, otherwise constraints fake large impacts; a joint rule must not keep a limb's own velocity while pushing it back, or a lying body jitters for ever and never gets up; muscle and animation targets must lie inside the joint limits.

## Moving footholds

Crates and beams on a crane are obstacles that move (`BR.mounts.decks`, `mounts.js`). Ledges, ground height and wall checks find them like any other obstacle. The posed states (stand, getup, hang, pull-up) work in world coordinates, so `world.js` asks `BR.control.footing` where the figure holds on, and after the pendulum's step moves the body and the controller's memory by the same way (`BR.control.carry`). A new controller field that holds a world position has to be added to `carry`, or the figure jumps on a moving load. Physics carries nothing: a limp body slides or is bumped, and passes its momentum to the load (`BR.mounts.load`). A limp or falling body can get caught on a hook or load; Arrow Down frees it by letting it fall through that one for a moment (`letLoose` in `world.js`). Scramble and climb are not carried.

## Roadmap

1. Muscle strength and state machine — **done**.
2. Skeleton, IK legs, clips for idle, walk, run, jump, landing — **done** (first version).
3. Getup and cursing at the sky — **done** (first version).
4. Open: smoother getup from any lying pose, balance and stumbling, damage and splat with limbs tearing off, blood, running by touch.
5. Open: catching ledges depends strongly on height and take-off place. Jumping while standing against a low edge goes straight up and lands in front of it again; some heights in between are only caught with a run-up; at others the catch is a matter of timing and can end limp. The height ladder of the test level shows it.
