# Signs

Requirements for the caution signs on the test ground. **Status: built** (`src/js/signs.js`: measures and icons; `signs` in `src/js/levels.js`: which signs stand where). Open points are at the end.

## Sign

From the outside in, top to bottom:

1. Yellow plate with rounded corners.
2. A black line, set in from the edge, with a yellow margin around it.
3. Inside the line, a red header bar with `CAUTION` / `ACHTUNG` in white, bold.
4. A square space for an icon (SVG).
5. The message in black, centred.

- The width is the same for all signs. A longer message wraps and makes the sign longer; nothing is shrunk or cut off.
- A sign is about as large as the ragdoll, not larger; on a phone its icon tells more than its message. The size is set in one place (`SIZE` in `signs.js`).
- Typeface: Roboto Condensed (`--font`).
- Language: header and message follow the language of the game and change with the `DE` / `EN` button. All texts are keys in `src/locales/`.
- Colours from `src/js/palette.js` only.
- The black line is a wanted exception to "outlines only on the ragdoll" and "materials are filled only".

## Placing

A sign is placed by its coordinates in `src/js/levels.js`, in one of two ways:

| Kind | What is drawn | Where it is |
|---|---|---|
| plate only | the sign | at the given position |
| on a signpost | the sign, a tube as signpost, a sign foot of plastic | the foot stands on the floor or on top of an obstacle |

```
 ┌──────────┐
 │   sign   │
 └───┬──┬───┘
     │  │      signpost (tube)
    _│__│_
   /______\    sign foot (plastic, orange)
 ▔▔▔▔▔▔▔▔▔▔▔▔  floor or obstacle
```

## Behaviour

Signs are only drawn: nothing collides with them, they take no rope anchor, they do not move. Obstacles, hanging loads, the ropes and the ragdoll are drawn in front of them.

## Administering signs

- **A new sign:** one row in `SIGNS` in `src/js/signs.js` (its name and icon) and the key `sign.<name>` in every file in `src/locales/` (its message).
- **Putting one up:** one line in `signs` in `src/js/levels.js`: `sign(name, x, height)` on a signpost, `plate(name, x, height)` bare. `x` counts from the left wall, the height from the ground.
- The tests check that every sign has its messages and that no signpost floats or stands inside an obstacle.

Which signs there are and where they stand is in those two places.

## Open points

- Should a signpost fall over when the ragdoll runs into it? Assumed no.

## Sign ideas

Collected, not built.

| Icon | EN | DE |
|---|---|---|
| safety vest | WEAR SAFETY VEST | WARNWESTE TRAGEN |
| safety boot | WEAR SAFETY SHOES | SICHERHEITSSCHUHE TRAGEN |
| harness on a rope | FALL PROTECTION REQUIRED | ABSTURZSICHERUNG TRAGEN |

Two signs with more on them, which the layout does not cover yet:

- **Protective equipment required** (`PPE REQUIRED` / `SCHUTZAUSRÜSTUNG PFLICHT`): several icons in a grid, each with a short message.
- **Equipment list**: several icons above a longer text (boots, hard hat, gloves when the task needs them, fall protection from a height, vest and goggles).
