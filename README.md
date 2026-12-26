# Ragdoll Fun

2D ragdoll + rope physics base for a desktop and mobile browser game. The game is plain scripts, no build step.

## Run

```bash
npm install    # once
npm start      # dev server (port and network access: see vite.config.js)
npm test       # only the tests the changes since main need
npm run test:all   # all tests, including the golden run of the whole game
npm run check:palette
npm run tree   # regenerate src/src-tree.txt
npm run backup # copy key files into .backups/
npm run icons  # draw the app icons (src/icons/) from the palette
```

## Controls

- Screen: reset (top left), language (its two letters), sound and fullscreen (top right) are bare icons, the rope buttons and the rope type (icons: straight rope or waved elastic rope) sit centred at the bottom: the left hand, the rope type, the right hand. Every button is a square tile of one size. A hand shows its letter (attach) or scissors (cut); the full names are the tooltips. Icons: the rope types are our own, the others come from [Tabler Icons](https://tabler.io/icons) ([MIT licence](src/icons/tabler-license.txt)).
- Mouse / touch: drag any body part and throw it.
- Arrow buttons: left and right at the bottom left, down (crouch, let down) and up (jump, climb, pull up) at the bottom right; they act like the arrow keys, several at once, also while driving a crane. Tapped and at once pressed again and held, a button also works as `Shift` (run, hurry).
- Fullscreen: the icon at the top right or `F`. An iPhone has no fullscreen for web pages: there the icon tells how to add the game to the home screen, from where it starts without browser bars. See *Screen and browser*.
- Arrow left / right: walk, `Shift`: run, `Space` or Arrow up: jump (with an arrow held it jumps that way). On slopes it goes slower, takes smaller steps and leans into the climb or back on the way down. Steep faces of concrete, earth or sand it climbs on all fours (keep the arrow towards the slope pressed; the other one backs down, with `Shift` it slides down; on sand it slides without a key). `Shift` also hurries climbing a rope, up and down, and pulling up onto a ledge. Pull or throw it with the pointer, hit the ground hard or let a rope lift it or pull harder than its feet can hold and it goes limp (below that it braces against the rope; an attached rope that only tugs changes nothing); once it lies still it gets up and shakes its fist at the sky.
- Crouching: Arrow down while standing, with left / right it walks crouched. It stays down while there is something right above. `?spot=crouch` shows the low passage.
- Climbing: with a rope leading up, jump into it with Arrow up (with an arrow held, that way) and keep it held to climb; Arrow down lets it out. It climbs only off the ground; back on the ground it stands, and with Arrow down held it crouches. Jumping or falling past an edge the hands catch it: Arrow up or `Space` pulls up, Arrow down lets go; with Arrow up held through the jump it goes straight up and over. `?spot=wall` and `?spot=rope` show it.
- Ground: on ice, holding a direction from standstill, running or turning round throws you on your back; tap to glide. Mud slows and keeps prints that slowly flow shut; in a deep mud hole attach a rope and it winches you out.
- Glass breaks when something falls or is thrown onto it hard enough; `N` makes it whole again. `?spot=drop` shows it.
- Sand (at the loose-ground station): click the flap under the hopper to pour. Feet sink in; under enough sand you are buried until a rope pulls you out. `?spot=container` starts under the hopper.
- Sound: starts with the first click or key press (browsers require it); the speaker icon at the top right or `M`.
- Crane control: standing at the foot of a crane with a trolley, `C` (or the crane button) takes it over: Arrow up / down take the cable in and out, Arrow left / right drive the trolley, `C` or `Esc` gives it back. `B` (or the hook button) releases what hangs on the hook, also in mid-air, or hooks on a load lying free. See `docs/crane-control.md`.
- `L` / `R`: the same as the button of the left / right hand (attach its rope, again to cancel; cut it once it hangs).
- `N` or the reset icon at the top left: new ragdoll. The ragdoll starts on the ground without a rope. *Attach right rope* or *Attach left rope* (`C`: the first free hand, the one turned to the screen first; at a crane foot `C` takes the crane instead) starts a rope at the yellow dot of that hand and it follows the pointer; the next click sets its loose end (`Esc` or *Cancel* aborts). The rope bends around obstacles; it holds only on the drawn pieces of the layer behind the action (crane, hook and load hanging from it, post, chain, house front) and cannot be attached through an obstacle (otherwise the aim line is grey and dashed). Each hand takes one rope, in either order; a slack rope winds in while the other one pulls, so both end up taut. *Cut right rope* (`X`) and *Cut left rope* (`Z`) cut the rope of that hand (right = hand A, left = hand B). The rope type choice (`T` switches): normal rope or elastic rope for the next attach. Each hand has its own colour, for its rope and its buttons (red right, blue left); a normal rope is a smooth line, an elastic one is waved, and stretching it makes the waves longer and flatter. Language: the `DE` / `EN` button at the top right (the choice is kept); `?lang=de|en` overrides it on load (default: browser language).

## Screen and browser

`src/js/screen.js`. On a touch device the game is played in landscape only: held upright it stands still, silent, behind a notice to turn the device (in fullscreen and as an installed app the orientation is also locked where the browser can).

Always off: context menu and long press, zoom (pinch, double tap, wheel, zoom shortcuts), selecting and dragging, swiping back with a trackpad, the middle, back and forward mouse buttons. In fullscreen or as an installed app also: browser shortcuts, the display going to sleep, and the back button (an extra history entry takes it); in Chrome and Edge the keyboard is locked, so a short `Esc` belongs to the game and holding it leaves fullscreen.

A web page cannot block system gestures (home, control centre, notifications) or every system shortcut, and an iPad or an Android phone can always leave fullscreen. Keyboard lock, keeping the display on and installing need a secure origin (HTTPS or localhost), so they are missing on a phone that opens the dev server over the local network.

## World

One level, a construction site far higher than the screen: the ground with cranes and a high-rise, above it sky, clouds and space, and at the top a plate that bounces you off. The cranes differ in height and reach, and from each a load swings from the cable at the start and comes to rest; pull on it with a rope and it gives way as far as its weight lets it. Most loads can be stood on and climbed. The camera scrolls in both directions and looks ahead when you fall fast.

## Test tools

The level is the test ground: the ragdoll starts at the left wall, and to the right follow the stations from the material tests and the low passage over slopes, a ladder of ever higher blocks, drops, loose ground, rope places, glass and town up into the sky. Its test spots are listed in `src/js/levels.js`. `?spot=<name>` starts there, `?storeys=<n>` sets how many storeys of height the screen shows, `?zoom=<n>` magnifies and follows the ragdoll, `?slow=<n>` runs slower. In the console `BR.dev.film({ spot, right: true, ... })` shows moments of a scripted run side by side (options in `src/js/dev.js`, a click closes it).

## Layout

- `index.html` — plain scripts, no ES modules (also works via file://).
- `src/src-tree.txt` — generated tree of `src/`.
- `src/locales/` — UI strings per language (`en.js` is the source, `de.js` the translation); `src/js/i18n.js` — `BR.t(key)`, language detection, `data-i18n` in `index.html`.
- `src/js/signs.js` — the caution signs (`docs/signs.md`).
- `src/fonts/` — the typeface, Roboto Condensed ([SIL Open Font License](src/fonts/LICENSE.txt)), declared in `src/css/style.css`.
- `src/js/palette.js` — the only colour source.
- `src/js/rng.js` — seeded random numbers. `src/js/obstacles.js` — a polygon gets its material here; the lists of obstacles of a world, with add and remove.
- `src/js/polygon.js` — polygon obstacles: circle against polygon, corner against limb and sole, surface height under an x (slopes, triangles, any shape).
- `src/js/rope.js` — rope vs. obstacles: the rope bends around the corners of any polygon (boxes are four-corner polygons) and unwraps again.
- `src/js/physics.js` — Verlet ragdoll with joint limits and a normal or elastic rope hanging on one hand.
- `src/js/skeleton.js` — forward kinematics for torso and arms, two-bone IK for the legs, placement of heel, ball and toe.
- `src/js/control/` — character control: key input and the state machine (stand, air, limp, getup, climb, hang, pull-up, scramble), one file per concern.
- `src/js/ledge.js` — ledges: which corners one can hang on, arm IK, the hanging and pull-up poses.
- `src/js/crane-control.js` — driving a crane's trolley and cable, its control box.
- `src/js/mounts.js` — cranes, posts and chains behind the obstacles, and what hangs on the cranes (swinging, colliding, decks; the loads themselves in `src/js/loads.js`), the colliding counterweights; where a rope can be anchored.
- `src/js/scenery.js` — sky by height, clouds, stars, distance layers, house fronts, walls and ceiling plate.
- `src/js/render.js` — canvas drawing. `src/js/world.js` — the simulation of a running level. `src/js/game.js` — the page around it: screen, loop, player actions. `src/js/camera.js`, `src/js/hud.js` (what the buttons show), `src/js/input.js` (keys, pointer, buttons).
- `src/js/materials.js` — the material palette, one entry per material: look and behaviour of everything made of it. The level has stations for trying them.
- `src/js/sound-events.js` — what the simulation reports as audible. `src/js/sound-bank.js` — synthesizes every sound per material and kind. `src/js/audio.js` — Web Audio engine.
- `src/js/injuries.js` — which crack a hard impact of the loose body makes (sound only).
- `src/js/shards.js` — the pieces of broken glass, drawn only.
- `src/js/sand.js` — sand beds (height profiles that slide), hoppers and falling grains.
- `src/js/mud.js` — the surface of mud: a rounded height profile that keeps prints and flows back.
- `src/js/levels.js` — level data and test spots. `src/js/dev.js` — test tools.
- `src/css/style.css` — layout.
- `scripts/` — palette check, app icons, src tree, backup, test selection; `scripts/dev/` holds the tests.
- `docs/crane-control.md` — how crane control works.
- `docs/active-ragdoll.md` — how the character works (states, animation, muscles); kept in sync with the code.
- `docs/vocabulary.md` — agreed names for concepts. [REQUIREMENTS.md](REQUIREMENTS.md) — target state and status.
