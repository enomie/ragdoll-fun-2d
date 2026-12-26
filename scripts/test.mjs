// Runs only the tests a change needs.
//   npm test                 the tests affected by the changes since main (uncommitted and new files included)
//   npm test rope climb      the named test files
//   npm test -- --list       only shows what would run
//   npm run test:all         everything, the golden run included
import { execFileSync, spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { selectTests } from './test-map.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const all = readdirSync(new URL('dev/', import.meta.url)).filter((f) => f.endsWith('.test.mjs')).map((f) => f.slice(0, -'.test.mjs'.length));
const args = process.argv.slice(2), flags = args.filter((a) => a.startsWith('--')), names = args.filter((a) => !a.startsWith('--'));
const git = (...a) => execFileSync('git', ['-c', 'core.quotePath=false', ...a], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);

function changedFiles() {
  const [base] = git('merge-base', 'main', 'HEAD');
  return [...git('diff', '--name-only', '--no-renames', base), ...git('ls-files', '--others', '--exclude-standard')];
}

let tests;
const unknown = names.filter((n) => !all.includes(n));
if (unknown.length) {
  console.error('No such test: ' + unknown.join(', ') + '\nThere are: ' + all.join(', '));
  process.exit(1);
}
if (flags.includes('--all')) tests = all;
else if (names.length) tests = names;
else tests = selectTests(changedFiles(), all);

const skipped = all.filter((t) => !tests.includes(t));
console.log(`Tests (${tests.length} of ${all.length}): ${tests.join(', ') || 'none needed'}`);
if (skipped.includes('golden')) console.log('Golden run left out: npm run test:all before a merge.');
if (flags.includes('--list') || !tests.length) process.exit(0);
const run = spawnSync(process.execPath, ['--test', ...tests.map((t) => `scripts/dev/${t}.test.mjs`)], { cwd: root, stdio: 'inherit' });
process.exit(run.status ?? 1);
