# Requirements

Target state of Ragdoll Fun. Status: **done** = in the code now, **open** = not built yet. Update this file whenever a requirement is decided or changes.

## Game concept

- Mix of Tarzan, Spider-Man, Crayon Physics Deluxe and Deep Drop. Concept doc: https://claude.ai/artifact/9wrnPBCyG17bRjxaSBxuvN
- The ragdoll swings on a rope that hangs on its hand — **done** (hand turned to the screen, `rope.hold`).
- The arm on a rope stays stretched towards the anchor: free shoulder, the arm reaches for the rope while standing and getting up — **done** (`reachForRopes` in `control/`).
- The ragdoll braces against a rope: standing and getting up depend on the direction of the pull and the grip of the ground, not on its force alone; it leans away from the anchor — **done** (`holds` in `control/`); fine-tuning by playing — **open**.
- Climbing up a rope and letting oneself down (Tarzan), Arrow up / down, only off the ground: from the ground Arrow up jumps into the rope first; back on the ground the figure stands — **done** (state `climb` in `control/`).
- Catching the edge of a wall or platform when jumping at it or barely reaching it while falling, hanging, pulling up — **done** (`src/js/ledge.js`; test spots `wall` and `rope`). Climbing a wall means catching an edge; smooth faces cannot be climbed.
- Climbing and ledges by touch — **done** (the arrow buttons).
- One rope per hand, so up to two ropes at once; the player chooses which rope to cut, right or left hand — **done** (`env.ropes`).
- A slack rope winds in while another rope pulls, so both arms hang taut — **done** (`BR.reelIn`).
- Obstacles bend the rope: a rope never passes through an obstacle, it wraps around its corners (pivots) and unwraps when the hand swings back. Works for any polygon (convex or concave), boxes are polygons with four corners — **done** (`src/js/rope.js`). A rope cannot be attached through an obstacle (the aim line turns grey and dashed) — **done**.
- Obstacle shapes other than boxes (slopes, triangles, any polygon) the ragdoll collides with, slides on, stands on and walks on; the rope bends around them too — **done** (`polys` per level, `src/js/polygon.js`). Corners also collide with limbs, torso and soles between their points — **done** (`physics.js`).
- Rope placement: *Attach right rope* / *Attach left rope* starts the rope at the yellow dot of that hand and it follows the pointer; the next click sets the loose end (anchor) — **done** (`aim` in `world.js`).
- Rope type chosen by the player: normal rope (does not stretch) or elastic rope — **done** (`rope type` radio group, key `T`).
- Right and left rope have their own colour (red, blue), ropes and buttons alike; an elastic rope is waved and its waves stretch with it — **done** (`ropeLine` in `render.js`).
- Look of the ragdoll: black outlines only, head with an orange hard hat (the longer front brim shows the facing), face in the torso colour, yellow dot at the end of each arm, shoes — **done** (`render.js`).
- Feet with a flat sole and toes: they lie on slopes (foot IK) and roll from heel to toes when walking — **done** (`FOOT` in `physics.js`, `control/`).
- The player draws shapes with limited ink — **open**.
- Blood stays — **open**.
- Level goal, death (splat, gibbing) and restart flow — **open**.

## World and camera

- Tall world: every level is equally high, several screens of it, with walls left and right, a floor and a ceiling; width is free — **done** (`BR.LEVEL_H`).
- One scale for everything: the screen always shows the same height, levels never differ in zoom — **done** (`BR.VIEW_H`). Finding the right value, above all on phones, so the ragdoll is not too small (`?storeys=<n>` to compare) — **open**.
- The camera scrolls horizontally and vertically, only when the ragdoll would leave the middle of the screen, clamped to the level — **done**.
- In a fast fall the camera looks ahead, so one sees where one is falling — **done** (`camera.js`).
- Sky by height: pale horizon, blue sky, clouds, dark space with stars; compressed like a cartoon, not realistic: a ten-storey high-rise, then clouds, soon space — **done** (`scenery.js`).
- A plate at the top bounces the ragdoll off — **done**. It takes no rope anchor.
- How one gets up there (rope, elastic rope, drawn shapes, more anchors) — **open**, to be found by playing.
- Gravity is the same everywhere — **done**.
- The ragdoll stays easy to see against every part of the sky, dark space included — **open** (the black outline vanishes there).
- Physics, ink and rope lengths are in metres and do not depend on the screen; only drawing, pointer mapping and line widths scale — **done**.
- Level borders (walls, floor, ceiling) are the level bounds, not the screen — **done**.

## Level and building parts

- For now one level only; width is unlimited, so everything to test is built into it, with named test spots — **done** (`levels.js`). The stations are ordered from left to right by ability and rise in difficulty — **done**. Magnified view, slow motion and a filmstrip for developers — **done** (`dev.js`).
- One measure for all parts: a grid that divides well, nothing solid or drawn on static things thinner than one step, so shapes never get too small — **done** for level data (`BR.GRID`); for drawn ink shapes — **open**. Naturally free shapes (ragdoll, rope, clouds, stars, sliding sand, the surface of mud) are exempt.
- Parts are flat fills: no outlines, light strips or reflections — **done**.
- Steel beams: seen from the end an I (flanges wider than the web), seen from the side a long beam with the web shaded — **done** (`girder`, `beam` in `levels.js`).
- A glass pane in the air needs a steel girder on the left and on the right and sits in their notches, as high as the web; it is see-through blue only — **done** (`pane`, `holders` in `levels.js`). A pane lying on the ground needs none.
- Houses are scenery with balconies and a roof to stand on — **done** (first version).

Character system: [docs/active-ragdoll.md](docs/active-ragdoll.md) (states, layers, roadmap).

## Signs

- Caution signs (yellow, header bar, icon, message), in German and English, placed by coordinates, bare or on a signpost with a plastic foot; the first one asks to wear a hard hat ([docs/signs.md](docs/signs.md)) — **done** (`signs.js`).

## Construction site and layers

- The level is a construction site up into space. Layers from front to back: obstacles; mounts right behind them, moving with them; distance layers; sky — **done** (`mounts.js`, `scenery.js`).
- Nothing floats: every obstacle is held by something that leads down to the floor, a house, a wall or the plate — **done** (tested).
- A rope is anchored only on the drawn pieces of the mount layer (and house fronts), exactly where one clicks, without grid; not on obstacles, walls, floor or plate — **done** (`BR.mounts.anchor`).
- Distance layers with parallax across and up (landscape, industry skyline, house blocks, unfinished storeys), built on their own coarser grids — **done** (first version); tuning speeds, colours and content by playing — **open**.
- Readable at a glance: obstacles solid, mounts as lattice in a muted colour, distance fading into the sky in bluish tones only, without cranes that would pass for mounts — **done** (first version).
- Cranes are slim: thin lattice whose zigzag ends exactly at an upright, a short counter arm, cables off the grid and behind the steel, a cab with a slanted front, a foot that nothing stands in front of — **done** (`mounts.js`, `crane` in `levels.js`).
- Cranes are put together from height, arm lengths and a trolley with cable and load; cable and load have weight, get a push at the start, swing out and give way to a rope pulling on them, behind the obstacles; hooks and loads collide with the ragdoll (not with ropes) and with obstacles, floor and sand; one can stand on the loads that are decks, hang from their edges and pull up; ropes of both types hold on hooks and loads and their anchor swings along; loads have their own colours; an S-shaped hook, the load on its own pivot in the bowl, a sling looped through it — **done** (`crane` in `levels.js`, `drawHangs` in `mounts.js`).
- Crane control: at a crane foot `C` takes over trolley and cable with the arrow keys, down until the load stands; a yellow control box on the mast with a lamp that blinks while driving (`docs/crane-control.md`) — **done** (`crane-control.js`); winch sounds and tuning by playing — **open**.
- Crane hook: while driving a crane, `B` and a button release what hangs on the hook, set down or in mid-air (then it falls and keeps its swing), and hook on a load that stands within reach of the hook; the sling belongs to the load and stays on it (`docs/crane-control.md`) — **done** (`mounts.js`, `crane-control.js`); tuning by playing — **open**.
- The concrete weights of the cranes collide with the ragdoll (stand on them, hang from their edges), not with ropes — **done** (`BR.mounts.weights`).
- One system for all cranes: every crane is driven from its foot and carries something; more loads: site container, pallet, working platform, wrecking ball, cable drum, concrete slab hung askew; overlong arms cut — **done** (`loads.js`, `crane` in `levels.js`).
- One holds on to upper edges only, never to a lower one, and not to round things (wrecking ball, cable drum) — **done** (`upper` in `ledge.js`).
- Mounts drawn as a richer kit (brackets, crane hooks, scaffold bays) — **open**.

## Materials, sound and construction site

Built in this order, each step playable on its own: materials and test level, physics of the materials, audio, breaking glass, sand.

- Every obstacle and the floor of a level have one material: concrete, metal, wood, plastic, glass, earth, mud or ice (one per obstacle, not per face), each with its own look — **done** (`src/js/materials.js`, `mat` and `floor` in `levels.js`).
- Material palette: everything made of a material looks like it, in obstacles, floor, mounts, loads and helmet (orange plastic), and sounds like it; exception: the cranes, behind the action, and their hooks are crane yellow, their foot a mix of it and concrete — **done** (`materials.js`, `MOUNT` in `scenery.js`, `loads.js`, `sound-bank.js`); fine-tuning colours and sounds by playing — **open**.
- Material tests in a row at the start of the level, all equally long: a patch of every material, then a block of every solid one; after them the low passage, too high above to climb onto — **done** (`levels.js`).
- A testing place for the materials, part of the one level — **done** (stations of the test level; a construction site with machines — **open**) (`levels.js`).
- Friction and bounce per material for the lying ragdoll — **done** (`materials.js`, `physics.js`).
- Ice is slapstick: very slippery, the ragdoll can slip and fall as soon as it sets off — **done** (holding a direction too long from standstill, running or turning round throws the feet out; a short tap only glides; speed carried onto the ice is kept).
- Mud: shallow puddles that slow walking and weaken the jump, and single deep holes that hold the ragdoll until the rope pulls it out — **done** (while stuck, attached ropes winch in).
- Mud looks like a soft, rounded mass; feet and body leave prints pressed down more than pushed aside (only a small swell) that slowly flow shut — **done** (`src/js/mud.js`). Mud sticking to the figure and leaving marks — not for now.
- Glass breaks on a hard impact; collision, rope pivots and standing follow at once; shards are only drawn, they do not collide — **done** (`breakSpeed` in `materials.js`, `shatter` in `physics.js`, `shards.js`); walking, running and jumping on a pane leave it whole; a reset makes it whole again.
- Footstep, landing and impact sounds per material, depending on speed; synthesized in code into buffers prepared before use, no audio files; extensible for further materials and sound types (Web Audio) — **done** (`sound-bank.js`, `audio.js`; sound on / off button, key `M`). Fine-tuning by ear and continuous sounds (sliding, rope) — **open**.
- Injury sounds (nobody dies, nothing is remembered): neck, spine, ribs, knee, limb, face, helmet and winded, by the body part, the side and the speed of the impact; one per impact, over the material's sound — **done** (`injuries.js`, `sound-bank.js`).
- Sand: hills that slide when too steep, containers with a flap, falling sand; a height profile with falling grains, no tunnels; the ragdoll sinks in, can be buried and pulls itself out with the rope; the rope passes through sand; own sounds — **done** (`sand.js`; one hopper with a clickable flap over a container, a heap; falling sand knocks the standing figure over). Sand on platforms, draining containers and chutes — **open**.
- Shapes drawn by the player carry a material too (choosing it comes later) — **open**.
- Moving machines: cranes move and are driven; tipper and conveyor come later — **open**.

## Controls

- Mouse / touch: drag any body part and throw it — **done**. Must work while the camera scrolls — **done**.
- `N` / Reset, `L` / `R` as the left / right hand button, `C` / attach a rope, `X` / `Z` / cut the right or left rope — **done**.
- The ragdoll starts standing on the ground at the left wall of the level, rope detached — **done**.
- On a rope Arrow up / down climbs, on a ledge Arrow up pulls up and Arrow down lets go — **done**.
- Arrow down while standing crouches, with a direction it walks crouched; a low passage in the test level needs it — **done** (`control/`).
- With a rope in the hand it stands as soon as its feet reach the ground and a standing figure could hold the rope — **done** (`reachable` in `control/`).
- Walk with the arrow keys, run with `Shift`, jump with `Space` or Arrow up; jumping with a direction held jumps that way — **done**.
- `Shift` speeds up every steered movement in every direction; climbing down a steep face it becomes a slide — **done** (`control/`).
- Walking fits the ground: on slopes slower, smaller steps, leaning into the climb and back on the way down, the hips moving evenly — **done** (`control/`).
- Steep concrete, earth and sand: climbing them on all fours, giving way to sliding when steeper; how much it holds depends on the material — **done** (first version, `crawl` in `materials.js`, scramble in `control/`).
- Active ragdoll: walk, run and jump are animated (feet planted by IK, arms swing); the ragdoll goes limp on pointer drag, hard landing, hits and when the rope pulls it, lies still and gets up by itself, then curses at the sky with a shaken fist, silently (no voice) — **done** (first version, see `control/`).
- Smoother getup from any lying pose, stumbling and balance, damage and splat — **open**.
- Static platforms to stand and land on — **done** (boxes per level); slopes and any other polygon — **done** (`polys`); drawn ink shapes — **open**.
- All buttons are square tiles of one size with icons of one style — **done**.
- Arrow buttons for walking (bottom left) and jumping / crouching (bottom right) — **done**; running by touch (tap an arrow button, then press it again and hold) — **done**.
- Drawing shapes with the pointer (ink) — **open**.
- Top bar: reset at the top left and sound on / off and fullscreen at the top right as SVG icons without background, the rope buttons centred at the bottom (left hand on the left, right hand on the right), the rope type as a joined button group of icons (straight or waved rope) — **done** (`index.html`, `style.css`).

## Platform

- Browser, desktop and mobile (mobile first): pointer events, `touch-action: none`, safe-area insets.
- Plain scripts, no ES module syntax, nothing newer than ES2019 without a fallback; Vite only serves the dev server.
- Physics is deterministic: fixed sub-steps; if chance is ever needed, a seeded generator.
- Colours only from `palette.js`; no black drop shadows; outlines only on the ragdoll; no `shadowBlur` / `ctx.filter`; no per-frame allocations.
- localStorage always in try/catch.

- Fullscreen on / off with an icon at the top right (`F`); on an iPhone, where pages have no fullscreen, instructions to add it to the home screen — **done** (`screen.js`); trying it on real devices — **open**.
- Touch devices play in landscape only; upright the game stands still behind a notice — **done**.
- Browser and system controls out of the way (menu, zoom, selection, back; in fullscreen also shortcuts and sleep), as far as a web page can — **done**; system gestures cannot be blocked.
- Installable app with icons and manifest — **done**; serving it over HTTPS — **open** (with the build).

## Project setup (guidelines)

- English code and docs; UI texts via i18n with English source and German translation — **done** (`src/locales/`, `src/js/i18n.js`; locale files are plain scripts, not JSON, so file:// keeps working). A button at the top right switches the language — **done**.
- Vocabulary in `docs/vocabulary.md` — **done**.
- Git repo, branch workflow, backup and src-tree scripts — **done**.
- Vitest, `npm run build` runs tests first, `dist/` deployable to a plain Apache/PHP server from any folder (relative base) — **open** (no build yet).
