# CLAUDE.md

Ragdoll Fun — 2D ragdoll + rope physics game base (browser, desktop + mobile). Details: [README.md](README.md).

## Game design

Mix of Tarzan, Spider-Man, Crayon Physics Deluxe and Deep Drop: the ragdoll swings on a rope (normal or elastic, the player's choice) that hangs on its hand, the player draws shapes with limited ink, blood stays. Full-height levels: the level always fills the screen height, never scrolls vertically; if it is wider than the screen the camera scrolls horizontally (only when the ragdoll would leave the screen, clamped to the level). Concept doc: https://claude.ai/artifact/9wrnPBCyG17bRjxaSBxuvN. Requirements (with done/open status): [REQUIREMENTS.md](REQUIREMENTS.md) — read it before feature work and keep it current.

Level sizes: a level's height always maps to the screen height, so levels may differ in height (= zoom level); width is free and scrolls horizontally when wider than the screen.

## Run

- `npm install` once, then `npm start` (Vite dev server) → http://localhost:<port> (preview config: `.claude/launch.json`, `ragdoll-fun`). `npm test`, `npm run check:palette`, `npm run tree`, `npm run backup` (port: see `vite.config.js`).

## Testing

The first level (`levels.js`) is the test ground: every situation the character has to cope with, each with a named spot. Keep it that way: a new ability or obstacle kind gets its place and spot there, and a test in `scripts/dev/levels.test.mjs`. To look at it in the browser use `?spot`, `?zoom`, `?slow` or `BR.dev.film` (filmstrip of a deterministic run; options in `dev.js`). Coding agents: film a run instead of judging the tiny figure from a screenshot, and try pointer dragging before calling it untested.

## Rules

- Vite is the only dependency and only serves the dev server; the game stays plain scripts, no ES module syntax, nothing newer than ES2019 without a fallback.
- Physics stays deterministic: fixed sub-steps (`SUB` in `physics.js`), no `Math.random` (if chance is ever needed, a seeded generator).
- Colours only from `src/js/palette.js` (`P.c4`, CSS `var(--c4)`); run `npm run check:palette`. No black drop shadows; outlines only on the ragdoll.
- Active ragdoll: `src/js/control.js` is a state machine (stand, air, limp, getup). Stand and getup are animation: hips, torso, legs and feet are placed exactly each sub-step (root motion, foot steps, foot IK to the ground, rolling over heel and toes, two-bone leg IK from `skeleton.js`), head and arms stay soft; because placing overrides collision, obstacles too high to step on block walking in the controller. Soft head and arms use muscles (`env.mus`, `env.tx`, `env.ty`: blend per sub-step towards a target, momentum-neutral). In the air, posture muscles pose head, arms and legs but keep linear and angular momentum (`env.musFree`); limp is plain physics. Nothing may add rotation. Joint limits (`physics.js`) apply in all states. The controller runs before every sub-step, reads only key state and physics state, and allocates nothing, so input stays deterministic.
- Character docs: `docs/active-ragdoll.md` describes the whole character system. Update it in the same commit whenever `control.js`, `skeleton.js` or the muscle / impact code in `physics.js` changes (states, triggers, pitfalls, roadmap).
- Triggers for limp: a rope carrying the body (by its force as a share of the body weight, `Ragdoll.pull` against `ROPE_CARRIES`; a weaker pull or a merely attached rope does not count), pointer holds a part, hard landing, body or wall hit, long fall. Getting up starts after lying still. Thresholds live in `control.js`.
- All obstacles are static polygons (`env.polys`): per level in `levels.js` platforms (`boxes`, turned into polygons) and any other shape (`polys`); one collision path for all. `groundAt` (`BR.groundUnder` in `levels.js`) gives the surface height under an x for standing and walking. Touch controls for walking are still open.
- Materials: `src/js/materials.js` is the only place that says what a material is like (look, friction, bounce, grip, soft volumes). Soft shapes (mud) are not in `env.polys`: nothing collides with them and ropes pass through (`env.soft`). Slipping on ice is the one deliberate exception to "nothing may add rotation". Every obstacle (`mat`) and floor (`floor`) in `levels.js` has one; `BR.shapesOf` carries it on the shape (`shape.mat`).
- Breaking glass: `physics.js` detects the hard hit and calls `env.shatter`; `game.js` removes the shape from the obstacles (the same array the rope uses), lets ropes drop its corners (`BR.rope.drop`) and bursts shards. Levels are built anew on reset.
- Sand: `sand.js` is no obstacle but a height profile per bed (no tunnels); `game.js` adds it to `groundAt`, `physics.js` slows and carries particles inside (`env.sand`), the rope passes through. Volume is conserved (grains carry it).
- Sound: the simulation only writes events (`sound-events.js`: kind, material, strength, x) from `control.js` (feet) and `game.js` (hits, splash); `audio.js` plays them after the sub-steps and never feeds back. Sounds are synthesized (`sound-bank.js`, seeded, no audio files): a new material is a recipe, a new kind a shape and an entry in `KINDS`. Voices are built once; only the buffer source is new per sound.
- Mobile first: pointer events, `touch-action: none`, safe-area insets, no `shadowBlur`/`ctx.filter`, no per-frame allocations.
- localStorage always in try/catch.
- Docs describe only the current state and contain no concrete values (sizes, timings, colours, limits): point to the file that defines them. Update README.md and this file with every change.
- General guidelines: English for code, comments, docs and commits; read `docs/vocabulary.md` before writing code and extend it before introducing a new term; camelCase names, kebab-case files, no abbreviations unless in the vocabulary.
- Git: `main` always works, work on `feat/`, `fix/`, `chore/` branches, small commits with `feat:`/`fix:`/`docs:`/`refactor:`/`chore:` prefix; `npm run backup` before bigger changes.
- i18n: no hard-coded UI strings. Add the key to `src/locales/en.js` and `de.js` (same keys, enforced by a test), use `BR.t(key)` in code or `data-i18n` in HTML. Locales are plain scripts instead of JSON so the game still runs via file://.
- Still to adopt: Vitest (tests use `node --test` for now), renaming the short legacy names to the vocabulary.
- Ropes hang on the hands (`rope.hold`, `BR.makeRope(..., hold)`), a deliberate change in `physics.js` vs. Deep Drop (ankles there): one rope per hand, `env.ropes`, hand A (turned to the screen) first. The player places them: *Attach rope* starts the aim phase on the first free hand (rope from the yellow hand dot to the pointer), the next click sets the anchor (`game.js`); *Cut right rope* / *Cut left rope* cut the rope of one hand. A slack rope winds in while another pulls (`BR.reelIn` in `physics.js`). Obstacles bend the rope (`src/js/rope.js`): pivots at the corners of any polygon (`env.shapes`, the same polygons the ragdoll collides with); `physics.js` pulls the hand towards the last pivot (`rope.ax`, `rope.ay`) with `rope.pre` as the fixed length before it. The ragdoll collides with these polygons (`src/js/polygon.js`, `env.polys`): a particle with a radius is pushed out along the nearest face or corner, Coulomb friction along it (slopes hold up to the friction angle). Look of the ragdoll (`render.js`): black outlines only, with one thickness on every part (hand dots included), head with a cap whose brim shows the facing, face in the torso colour, yellow hand dots, shoes in the outline colour. A foot is four particles (ankle, heel, ball, toe; `FOOT`, `FEET` in `physics.js`); corners cannot poke through a limb or a sole (`LIMBS` and `corners` in `physics.js`, `BR.polygon.limb` / `corner`).
- `physics.js`, `palette.js` come from the sibling game Deep Drop (`../2d_bungee_ragdoll_simulator `).
