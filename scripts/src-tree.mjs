// Writes the directory tree of src/ into src/src-tree.txt. Run after adding or removing files: npm run tree
import { readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'src');
const out = join(src, 'src-tree.txt');

function walk(dir, prefix) {
  const names = readdirSync(dir).filter((n) => n !== '.DS_Store' && join(dir, n) !== out).sort();
  const lines = [];
  names.forEach((name, i) => {
    const last = i === names.length - 1;
    const full = join(dir, name);
    const isDir = statSync(full).isDirectory();
    lines.push(prefix + (last ? '└─ ' : '├─ ') + name + (isDir ? '/' : ''));
    if (isDir) lines.push(...walk(full, prefix + (last ? '   ' : '│  ')));
  });
  return lines;
}

writeFileSync(out, ['src/', ...walk(src, '')].join('\n') + '\n');
console.log('wrote src/src-tree.txt');
