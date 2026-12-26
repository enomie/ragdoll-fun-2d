# Vocabulary

One agreed name per concept. Read this before writing code; add a term here **before** using it. When renaming, rename everywhere (code, docs, tests).

| Term | Meaning | Forbidden synonyms |
|---|---|---|
| ragdoll | the player figure (`BR.Ragdoll`) | doll, dummy, character, puppet |
| particle | one point mass of the ragdoll | node, bone, vertex |
| constraint | distance or range link between two particles | joint, stick |
| rope | the rope the ragdoll hangs on (`BR.makeRope`), of one rope type | bungee, cord, string |
| rope type | `normal` (does not stretch) or `elastic` (rubber), chosen before the rope is attached | rope mode, rubber |
| wave | one bend of the drawn line of an elastic rope; longer and flatter the more it is stretched | ripple, coil |
| anchor | the fixed rope end, set by the player with a click in the level | hook, pivot |
| mount | a part of the structure right behind the obstacles (lattice, post, chain; `mounts` in `levels.js`): holds them, takes rope anchors; only the weights of the cranes collide, with the body | support, hanger |
| lattice / post / chain | the kinds of mounts: a truss (crane mast or jib), a thin upright, links hanging from above | truss, strut, cable |
| crane | mounts that make a tower crane: mast, slewing ring, head, jib with its two arms, peak with ties, cab, weight (`crane` in `levels.js`) | - |
| hang / load | what a crane's trolley carries on its swinging cable (the rows in `loads.js`; `hangs` in `levels.js`) | cargo, pendant |
| deck | a load one can stand on and hang from (crate, beam, toilet, container, pallet, platform, drum, slab): a moving obstacle for the body, not for ropes (`BR.mounts.decks`) | platform (that is a static box) |
| trolley | the carriage under a jib from which the cable hangs | cat |
| crane control | the mode in which the arrow keys drive a crane's trolley and cable (`docs/crane-control.md`) | remote, crane mode |
| control box | the box on a crane mast, with a lamp, that belongs to crane control | console, panel |
| piece | one flat polygon of a mount, drawn and taking rope anchors (`mounts.js`) | face (that is the climbable surface) |
| distance layer | one of the silhouettes behind the level that move slower than the camera (`LAYERS` in `scenery.js`) | backdrop, parallax background |
| hold | the particle a rope hangs on (`rope.hold`): hand A or hand B; one rope per hold | grip, attach point |
| right hand / left hand | hand A (turned to the screen) / hand B (`I.HNA` / `I.HNB`) | main hand |
| foot | ankle, heel, ball and toe of one leg (`FEET` in `physics.js`); ankle = `I.ANKA` / `I.ANKB` | paw |
| sole | the underside of a foot, heel to ball to toe | - |
| ball | the point of the sole where the toes hinge | pad |
| shoe | how a foot is drawn | boot |
| foot IK | ankle height and sole pitch from the ground under the foot | - |
| pitch / roll | angle of a sole (toes up positive) / the extra turn around heel or ball while stepping | tilt |
| brace | standing against the sideways pull of a rope: leaning away, a foot set towards the anchor | resist, counter-lean |
| rope arm | the arm whose hand a rope hangs on; standing and getting up it reaches for the anchor (`reachForRopes`) | grip arm |
| ledge | a corner on the upper side of an obstacle that is not round, with a surface to one side and a drop to the other: one can hang on it (`ledge.js`) | edge grip, corner |
| climb | taking a rope in (and letting it out) with the hands on it, Arrow Up / Down | reel in (that is the slack rope) |
| crouch | standing low in the knees with the torso forward (Arrow Down), walking included (code: `duck`, how far down) | squat, sneak |
| hang | holding a ledge with both hands, feet free | dangle, cling |
| pull-up | from hanging over the edge into the stand | mantle, vault |
| immersive | the game has the whole screen: in fullscreen, or started as an installed app | kiosk, app mode |
| turn notice / install hint | what covers the game on a touch device held upright / tells an iPhone how to add it to the home screen | overlay, popup, splash |
| hand dot | the yellow dot at the end of each arm; the rope starts at the hold's dot | hand marker |
| aim | the phase after *Attach right / left rope* and before the anchor click: the rope runs from that hand's dot to the pointer (`view.aim`) | preview, placing |
| obstacle / shape | a static polygon in a level: ragdoll and rope collide with it. Platforms (`boxes` per level, `BR.polygon.box`) and any other polygon (`polys`) together are `env.polys` in the game, also used by the rope |
| pivot | a corner of an obstacle the rope is currently bent around (`rope.px`, `rope.py`); the last pivot is the active one | bend, knot |
| rope pull | the force of a rope as a share of the body weight (`Ragdoll.pull`, smoothed) | tension, load |
| reel in | a slack rope winds in while another rope pulls, until it is taut too (`BR.reelIn`) | tighten |
| helmet | the orange hard hat on the head; the longer front of its brim shows where the ragdoll faces | cap, hat, nose tip |
| sign | a drawn caution sign: plate, header, icon, message (`docs/signs.md`) | board, panel, billboard |
| signpost / sign foot | the tube a sign can stand on / the plastic base of that tube | sign pole, stand, pedestal |
| material | what an obstacle or the floor is made of: `concrete`, `metal`, `wood`, `plastic`, `glass`, `earth`, `mud`, `ice` (`BR.materials`); field `mat` | surface type, texture, substance |
| material palette | all materials with their look and behaviour (`BR.materials`) | colour set |
| material tests | the patches and blocks of every material in a row at the start of the level | material yard |
| soft | a material that is no obstacle but a volume to wade in (mud): slows and holds | liquid, fluid |
| print | the dent a part of the ragdoll leaves in the surface of mud (`mud.js`); the swell is the displaced mud beside it | crater, hole (the deep mud hole is a place) |
| rest shape | the height profile mud flows back to (`bed.rest`) | default, original |
| wade | to be in something soft with the feet on the solid ground below (`BR.wadeAt`: depth) | sink level |
| grip | how much of the normal speed-up and braking a surface gives (walking) | traction |
| slip | feet flying off on slippery ground after pushing too hard; the ragdoll goes limp | skid |
| stuck | deeper in something soft than one can walk out of; only a rope helps | trapped |
| winch | while stuck, every attached rope winds in, taut or not | hoist |
| sound event | something audible that happened in the simulation: kind, material, strength, x (`BR.soundEvents`) | trigger, message |
| sound kind | `step` (heel), `toe`, `lift`, `land`, `hit` (body), `slip`, `shatter` | sound type |
| sound bank | the synthesized buffers per material and kind, several variants each (`BR.soundBank`) | sample set, library |
| injury | what a hard impact of the loose body sounds like it did (`neckSnap`, `spineCrack`, `ribCrunch`, `kneePop`, `limbSnap`, `faceSmack`, `helmetClonk`, `winded`; `BR.injuries`); sound only, nothing is remembered | damage, wound |
| voice | one of the fixed playback chains in the audio engine | channel, track |
| shatter | a breakable shape hit hard is taken out of the level at once | destroy, crack |
| pane | a breakable glass shape | window |
| shard | a drawn piece of a broken pane, collides with nothing but the ground (`BR.shards`) | splinter, debris |
| sand bed | a height profile of sand over a flat base (`sand.js`) | pile grid, terrain |
| hopper | a container above a bed with a flap; open, it pours | silo, funnel |
| flap | the clickable lid under a hopper | valve, gate |
| grain | one falling piece of sand, carrying a fixed area | particle (that is the ragdoll's) |
| buried | sand stands above the hips: no getting up, only a rope helps | covered |
| test ground | the one level, with a station for every situation (`levels.js`) | construction site, building site |
| level | one playable scene: as high as every other, with its own width | stage, map, screen |
| level width / level height | extent of a level in metres; the height is the same for all (`BR.LEVEL_H`) | world size |
| test spot | a named place in a level where a test starts (`spots` in `levels.js`) | station, checkpoint |
| filmstrip | moments of one scripted run shown side by side (`BR.dev.film`) | contact sheet, recording |
| camera | scroll position of the view (`view.camX`, `view.camY`) | viewport offset, scroll |
| zoom | magnification by the test tools (`?zoom`) over the normal scale | - |
| view height | metres of height the screen shows (`BR.VIEW_H`); it sets the scale (`view.ppm`) | scale |
| storey | one floor of a house, `BR.STOREY` high | level, floor |
| ceiling plate | the plate at the top of a level that bounces one off (`BR.CEILING` thick, `env.ceiling` its underside) | lid, roof |
| grid | the measure everything solid is built in (`BR.GRID`); one step = one grid unit | raster, tile |
| beam | a steel beam seen from the side (`beam`, `BR.BEAM`) | girder, joist |
| girder | a steel beam seen from its end: an I-shaped obstacle (`girder` in `levels.js`) | I-beam, profile |
| facade | a house front drawn behind everything, nothing collides with it (`facades`) | backdrop |
| scenery | what is only drawn behind and around the level: sky, clouds, stars, facades, walls (`BR.scenery`) | background |
| platform | static box the ragdoll can stand on (`boxes` per level) | block |
| stand / air / limp / getup / climb / hang / pull-up | the character states in `control/` (`pullup` in code); limp = no muscles, a plain ragdoll | mode, phase |
| muscle | per-particle pull towards a target pose (`env.mus`) | spring, motor |
| root | the hip centre the animation is built around | pelvis, origin |
| step | one swing of a foot to a new planted position | stride |
| scramble | the state on all fours on a steep face; values per material are called `crawl` | crawl (as state name) |
| face | an evenly steep surface that can be climbed on all fours | - |
| grade | rise per run of the ground under the walking figure, positive uphill (`S.grade` in `control/`) | incline, gradient |
| walk / run / jump | keyboard-driven movement (`control/`) | move, hop |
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
