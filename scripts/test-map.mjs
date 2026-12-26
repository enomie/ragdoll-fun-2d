// Which tests a changed file needs (used by test.mjs). The golden run is slow and never picked here: it runs only when asked for.
// A source file that is not listed runs every test but the golden run, so a forgotten entry costs time and nothing else.

const CHARACTER = ['brace', 'climb', 'control', 'crouch', 'drum', 'foot', 'rope-arm', 'rope-getup'];
const WALKING = ['glass', 'materials', 'sand', 'sound']; // other tests that move the figure with the controller
const LEVEL = ['levels', 'materials', 'mounts', 'drum'];

// [pattern of the path, tests]; the first match counts.
const MAP = [
  [/^src\/js\/control\/|^src\/js\/(ledge|skeleton)\.js$/, [...CHARACTER, ...WALKING]],
  [/^src\/js\/physics\.js$/, [...CHARACTER, ...WALKING, 'physics', 'polygon', 'injuries', 'mud', 'rope', 'mounts', 'crane-control']],
  [/^src\/js\/world\.js$/, [...CHARACTER, ...WALKING, 'obstacles', 'mounts', 'crane-control']],
  [/^src\/js\/levels\.js$/, [...LEVEL, ...CHARACTER, 'sand', 'crane-control']],
  [/^src\/js\/(mounts|loads)\.js$/, ['mounts', 'levels', 'drum', 'obstacles', 'crane-control']],
  [/^src\/js\/crane-control\.js$/, ['crane-control']],
  [/^src\/js\/rope\.js$/, ['rope', 'rope-arm', 'rope-getup', 'climb', 'glass']],
  [/^src\/js\/polygon\.js$/, ['polygon', 'rope', 'obstacles', 'physics', 'mud', 'glass', 'foot', 'control', 'climb']],
  [/^src\/js\/obstacles\.js$/, ['obstacles', 'levels', 'materials', 'mounts', 'glass']],
  [/^src\/js\/materials\.js$/, ['materials', 'sound', 'mounts', 'glass', 'control']],
  [/^src\/js\/sand\.js$/, ['sand', 'levels', 'mounts']],
  [/^src\/js\/mud\.js$/, ['mud', 'materials']],
  [/^src\/js\/shards\.js$/, ['glass', 'obstacles']],
  [/^src\/js\/rng\.js$/, ['sound', 'sand', 'glass', 'injuries']],
  [/^src\/js\/(sound-events|sound-bank|audio)\.js$/, ['sound', 'injuries']],
  [/^src\/js\/injuries\.js$/, ['injuries', 'sound']],
  [/^src\/js\/screen\.js$/, ['screen']],
  [/^src\/js\/input\.js$/, ['input']],
  [/^src\/js\/signs\.js$/, ['signs', 'i18n']],
  [/^src\/js\/i18n\.js$|^src\/locales\/|^index\.html$/, ['i18n']],
  // the page around the simulation: only the golden run plays it
  [/^src\/js\/(game|camera|hud|render|scenery|palette|dev)\.js$|^src\/(css|fonts)\//, []],
  [/^scripts\/test(-map)?\.mjs$/, ['test-map']],
];

const HELPERS = /^scripts\/dev\/(load-game|stub-page|stub-listeners)\.mjs$/;

/** The tests for the changed paths, out of all test names. */
export function selectTests(paths, all) {
  const needed = new Set(), fast = all.filter((t) => t !== 'golden');
  for (const path of paths) {
    const own = /^scripts\/dev\/(.+)\.test\.mjs$/.exec(path);
    const entry = MAP.find(([pattern]) => pattern.test(path));
    if (own) needed.add(own[1]);
    else if (HELPERS.test(path)) fast.forEach((t) => needed.add(t));
    else if (entry) entry[1].forEach((t) => needed.add(t));
    else if (path.startsWith('src/js/')) fast.forEach((t) => needed.add(t));
  }
  return fast.filter((t) => needed.has(t));
}
