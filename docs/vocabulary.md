# Vocabulary

One agreed name per concept. Read this before writing code; add a term here **before** using it. When renaming, rename everywhere (code, docs, tests).

| Term | Meaning | Forbidden synonyms |
|---|---|---|
| ragdoll | the player figure (`BR.Ragdoll`) | doll, dummy, character, puppet |
| particle | one point mass of the ragdoll | node, bone, vertex |
| constraint | distance or range link between two particles | joint, stick |
| rope | the elastic rope the ragdoll hangs on (`BR.makeRope`) | bungee, cord, string |
| anchor | the fixed rope end in the level | hook, pivot |
| hold | the particle the rope hangs on (`rope.hold`) | grip, attach point |
| level | one playable single-height scene with its own size | stage, map, screen |
| level width / level height | extent of a level in metres (`levels` in `game.js`) | world size |
| camera | horizontal scroll position of the view (`view.camX`) | viewport offset, scroll |
| zoom | screen pixels per metre, derived from level height (`view.ppm`) | scale |
| platform | static box the ragdoll can stand on (`boxes` per level) | ledge, block |
| stand / air / limp / getup | the character states in `control.js`; limp = no muscles, a plain ragdoll | mode, phase |
| muscle | per-particle pull towards a target pose (`env.mus`) | spring, motor |
| root | the hip centre the animation is built around | pelvis, origin |
| step | one swing of a foot to a new planted position | stride |
| walk / run / jump | keyboard-driven movement (`control.js`) | move, hop |
| floor | bottom boundary of a level | ground |
| ink | limited drawing resource for player shapes (planned) | paint, pencil |
| splat | death by hitting a surface too fast | crash |
| gib | tear a limb off | dismember |
| reset | start the level again with a new ragdoll | restart, respawn |
| cut rope / attach rope | detach / re-attach the rope | release, drop |
| grab | pointer drags a particle | pick, drag (as a noun) |

Units: metres, kilograms, seconds; +y points down.

Language: English only in code and docs. UI strings live in `src/locales/` (EN source, DE translation); keys are dot-separated, lowercase, by area (`hud.reset`), never by text content.
