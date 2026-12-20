// Copies the key files into .backups/backup-YYYYMMDD-HHMMSS (hidden, git-ignored). Run before bigger changes: npm run backup
import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const keep = ['src', 'scripts', 'docs', 'server', 'index.html', 'package.json', 'vite.config.js', 'README.md', 'CLAUDE.md', 'REQUIREMENTS.md', '.claude'];
const p = (n) => String(n).padStart(2, '0');
const d = new Date();
const stamp = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
const target = join(root, '.backups', `backup-${stamp}`);

mkdirSync(target, { recursive: true });
for (const name of keep) {
  if (existsSync(join(root, name))) cpSync(join(root, name), join(target, name), { recursive: true });
}
console.log('backup written to .backups/backup-' + stamp);
