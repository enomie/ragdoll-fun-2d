# Crane control

How the player drives a crane. It describes and points; values (speeds, sizes, limits) belong in the code.

## Idea

Standing at the foot of a crane, the player takes over its trolley and cable: moves what hangs there along the jib, lets it down and takes it up again.

## Which cranes

Every crane of the level has a trolley with something on its hook (`hangs` in `levels.js`), a control box and can be driven.

## Controls

| Input | Effect |
|---|---|
| `C` at the crane foot | crane control on / off |
| `C` anywhere else | attach a rope, as before (the rope buttons work everywhere) |
| `Escape` | crane control off |
| `B` while driving | release what hangs on the hook, or hook on a load |
| on-screen hook button, while driving | the same; off while there is nothing to do |
| Arrow Up / Down | take the cable in / let it out |
| Arrow Left / Right | trolley along the jib |
| on-screen button, shown at the crane foot | crane control on / off (touch) |

By touch the arrow buttons drive, as the arrow keys do.

## Control mode

- **On** only when the figure stands (state `stand`) with its hips above the foot of the crane.
- While on, the arrow keys drive the crane only: the figure does not walk, crouch or jump. Ropes on the hands stay attached.
- **Off** by `C`, `Escape`, the button or a reset, and at once when the figure leaves `stand` (knocked over, roped off its feet) or the pointer grabs it.
- The camera follows the load while control is on, so it stays visible at the far end of the jib, and returns to the figure afterwards.

## Movement

- Trolley and cable speed up and slow down gently. The load stays the same damped double pendulum (`mounts.js`), so it swings from being moved.
- The trolley stays on the working arm, from the cab to its tip (`crane` in `levels.js`); it never goes back over the arm with the weight.
- The cable ends short of the trolley at the top.
- What hangs has a real collider (`mounts.js`): it is kept out of obstacles, floor and sand however it gets there (driven, swinging, pulled by a rope), and tips and slides on what it touches. There are no special rules for driving.
- The cable tells the control: hanging loose, the load stands on something and no more is let out; drawn longer than it is, the load is stuck and trolley and winch stop pulling that way.
- Riding a crate or beam: not while driving, since the figure has to stand at the foot. Ropes anchored on a hang keep moving with it, also after control is off.
- A reset puts trolley and cable back where the level has them.

## Release and hook on

- **Release** at any time, also in mid-air. The load falls on its own and keeps the speed of its swing; ropes anchored on it stay on it.
- **Hook on:** drive the bare hook to a load that lies free: close to its sling, roughly upright and calm (limits in `mounts.js`). Any crane takes any load it reaches.
- A free load is a hang of its own without cable (`mounts.js`): same collider, deck and rope anchors. Balls, pipes and buckets are no decks, so free they can overlap other loads.
- The sling belongs to the load and lies slack on a free one (`loads.js`). The figure ties nothing.
- A reset gives every crane its own load back.

## Control box

- A yellow box on the mast, above the foot, built of flat geometric shapes on the grid, with a few controls on its front. Its yellow is brighter than the crane yellow, so it stands out against the mast.
- A lamp on top and a small one on the front: red; both green while the figure stands in the crane's zone and could take over. While the player has control the upper one blinks orange (red in between) and the front one stays green. The blinking is drawing only, from the game's clock.
- It never collides; like the other drawn pieces of a mount it takes rope anchors.

## Sound

None in this step.

## In the code

| Part | File |
|---|---|
| Mode, key handling for the crane, moving trolley and cable per sub-step | `src/js/crane-control.js` (new) |
| Control box as mounts of a crane, range of its trolley | `levels.js` (`crane`) |
| Drawing of the box's front and lamp | `crane-control.js`, colours in `scenery.js` |
| Collider of what hangs | `mounts.js` |
| Wiring, camera, button | `world.js`, `camera.js`, `hud.js`, `input.js`, `index.html`, `style.css`, `src/locales/` |
| Holding the figure still while driving | `crane-control.js` hands `BR.control.update` released keys |

The rules of the game apply: fixed sub-steps, key state only, no allocations per frame.

## Tests

`scripts/dev/crane-control.test.mjs`:

- control switches on only at the crane foot, and off when the figure is knocked over
- the figure stays put while the arrow keys drive
- the trolley stays on the jib
- lowering stops with the load standing on the floor and on an obstacle
- no load gets into an obstacle
- a reset restores the level's positions
- every load falls, comes to rest and is taken up again
- only the driving player releases and hooks on
- the same input gives the same run

## Open

- Sound of winch and trolley.
