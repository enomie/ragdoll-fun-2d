// Draws the app icons (home screen, installed app) from the palette: the ragdoll with its hard hat on a rope (npm run icons).
import { readFileSync, writeFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const source = readFileSync(join(root, 'src/js/palette.js'), 'utf8');
const rgb = (name) => source.match(new RegExp(`${name}: '#([0-9a-f]{6})'`))[1].match(/../g).map((h) => parseInt(h, 16));

// shapes in a square of 100, later ones on top: a line with round ends [colour, x0, y0, x1, y1, radius]; a dot has both ends equal
const limb = (x0, y0, x1, y1, r, fill) => [['g10', x0, y0, x1, y1, r + 1.4], [fill, x0, y0, x1, y1, r]];
const shapes = [
  ['c1', 62, -5, 62, 27, 1.3], // rope
  // colours of the figure as render.js draws it: the far side darker, the face in the colour of the suit
  ...limb(52, 56, 62, 66, 4, 'c13'), ...limb(62, 66, 70, 74, 3.6, 'c13'),
  ...limb(47, 43, 36, 49, 3.2, 'c13'), ...limb(36, 49, 29, 44, 3, 'c13'),
  ...limb(49, 43, 50, 56, 7, 'c12'),
  ...limb(48, 56, 38, 68, 4, 'c12'), ...limb(38, 68, 41, 79, 3.6, 'c12'),
  ...limb(47, 29, 47, 29, 9, 'c12'),
  ...limb(52, 43, 61, 36, 3.2, 'c12'), ...limb(61, 36, 62, 27, 3, 'c12'),
  ['c4', 62, 27, 62, 27, 3.4], ['c4', 29, 44, 29, 44, 3.4], // hand dots
  ...limb(41, 23, 53, 23, 4.5, 'c2'), ...limb(40, 25.5, 59, 25.5, 1.6, 'c2'), // hard hat
];

/** Colour of the point (x, y) of the square. */
function at(x, y) {
  for (let i = shapes.length - 1; i >= 0; i--) {
    const [fill, x0, y0, x1, y1, r] = shapes[i], dx = x1 - x0, dy = y1 - y0;
    const t = dx || dy ? Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy))) : 0;
    if (Math.hypot(x - x0 - t * dx, y - y0 - t * dy) <= r) return fill;
  }
  return 'g9';
}

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]), head = Buffer.alloc(4), tail = Buffer.alloc(4);
  head.writeUInt32BE(data.length); tail.writeUInt32BE(crc32(body));
  return Buffer.concat([head, body, tail]);
}

function png(size) {
  const SS = 4, colors = {}, rows = Buffer.alloc(size * (size * 3 + 1));
  for (let py = 0; py < size; py++) for (let px = 0; px < size; px++) {
    const sum = [0, 0, 0];
    for (let j = 0; j < SS; j++) for (let i = 0; i < SS; i++) {
      const name = at((px + (i + 0.5) / SS) * 100 / size, (py + (j + 0.5) / SS) * 100 / size), c = (colors[name] ||= rgb(name));
      for (let k = 0; k < 3; k++) sum[k] += c[k];
    }
    for (let k = 0; k < 3; k++) rows[py * (size * 3 + 1) + 1 + px * 3 + k] = Math.round(sum[k] / (SS * SS));
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0); head.writeUInt32BE(size, 4); head[8] = 8; head[9] = 2; // 8 bits per channel, RGB
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

for (const size of [180, 192, 512]) writeFileSync(join(root, `src/icons/app-${size}.png`), png(size));
console.log('icons written to src/icons/');
