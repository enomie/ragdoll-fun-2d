// Fails if any colour literal outside src/js/palette.js is not a palette colour (npm run check:palette).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url));
const pal = new Set([...readFileSync(join(root, 'src/js/palette.js'), 'utf8').matchAll(/'(#[0-9a-f]{6})'/g)].map((m) => m[1]));
const files = [];
(function walk(d) { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (['.js', '.css', '.html'].includes(extname(p))) files.push(p); } })(join(root, 'src'));
files.push(join(root, 'index.html'));
let bad = 0;
for (const f of files) {
  if (f.endsWith('palette.js')) continue;
  readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
    for (const m of line.matchAll(/#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(\s*[\d.]/g)) {
      if (/^#[0-9a-fA-F]{6}$/.test(m[0]) && pal.has(m[0].toLowerCase())) continue;
      console.log(`${f.replace(root, '')}:${i + 1}  ${m[0]}`); bad++;
    }
  });
}
console.log(bad ? `${bad} colour literal(s) outside the palette` : 'palette ok');
process.exit(bad ? 1 : 0);
