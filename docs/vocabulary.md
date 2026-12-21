# Vocabulary

One agreed name per concept. Read this before writing code; add a term here **before** using it. When renaming, rename everywhere (code, docs, tests).

| Term | Meaning | Forbidden synonyms |
|---|---|---|
| ragdoll | the player figure (`BR.Ragdoll`) | doll, dummy, character, puppet |
| particle | one point mass of the ragdoll | node, bone, vertex |
| constraint | distance or range link between two particles | joint, stick |
| rope | the rope the ragdoll hangs on (`BR.makeRope`), of one rope type | bungee, cord, string |
| rope type | `normal` (does not stretch) or `elastic` (rubber), chosen before the rope is attached | rope mode, rubber |
| anchor | the fixed rope end, set by the player with a click in the level | hook, pivot |
| hold | the particle a rope hangs on (`rope.hold`): hand A or hand B; one rope per hold | grip, attach point |
| right hand / left hand | hand A (turned to the screen, first rope) / hand B (`I.HNA` / `I.HNB`) | main hand |
| foot | ankle, heel, ball and toe of one leg (`FEET` in `physics.js`); ankle = `I.ANKA` / `I.ANKB` | paw |
| sole | the underside of a foot, heel to ball to toe | - |
| ball | the point of the sole where the toes hinge | pad |
| shoe | how a foot is drawn | boot |
| foot IK | ankle height and sole pitch from the ground under the foot | - |
| pitch / roll | angle of a sole (toes up positive) / the extra turn around heel or ball while stepping | tilt |
| hand dot | the yellow dot at the end of each arm; the rope starts at the hold's dot | hand marker |
| aim | the phase after *Attach rope* and before the anchor click: the rope runs from the first free hand's dot to the pointer (`view.aim`) | preview, placing |
| obstacle / shape | a static polygon in a level: ragdoll and rope collide with it. Platforms (`boxes` per level, `BR.polygon.box`) and any other polygon (`polys`) together are `env.polys` in the game, also used by the rope |
| pivot | a corner of an obstacle the rope is currently bent around (`rope.px`, `rope.py`); the last pivot is the active one | bend, knot |
| reel in | a slack rope winds in while another rope pulls, until it is taut too (`BR.reelIn`) | tighten |
| cap | the hat on the head; its brim shows where the ragdoll faces | hat, nose tip |
| material | what an obstacle or the floor is made of: `concrete`, `metal`, `glass`, `earth`, `mud`, `ice` (`BR.materials`); field `mat` | surface type, texture, substance |
| construction site | the large level for trying the materials | building site |
| level | one playable single-height scene with its own size | stage, map, screen |
| level width / level height | extent of a level in metres (`levels.js`) | world size |
| test spot | a named place in a level where a test starts (`spots` in `levels.js`) | station, checkpoint |
| filmstrip | moments of one scripted run shown side by side (`BR.dev.film`) | contact sheet, recording |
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
| gib | tear a limb off (planned) | dismember |
| probe | test circle checked against obstacles before the body moves there | sensor, feeler |
| joint limit | angle range of a limb against its parent segment | stop, clamp |
| windup | going into the knees before a jump takes off | anticipation, pre-jump |
| posture muscles | muscles that pose limbs in the air without changing flight path or spin | air control |
| reset | start the level again with a new ragdoll | restart, respawn |
| cut rope / attach rope | detach the rope of the right or left hand / add a rope on a free hand | release, drop |
| grab | pointer drags a particle | pick, drag (as a noun) |

Units: metres, kilograms, seconds; +y points down.

Language: English only in code and docs. UI strings live in `src/locales/` (EN source, DE translation); keys are dot-separated, lowercase, by area (`hud.reset`), never by text content.
