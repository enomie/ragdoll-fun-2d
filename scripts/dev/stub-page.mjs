// Test helper: a stand-in page for game.js. It keeps every listener so that a test can play with keys, pointer and buttons, and
// its canvas writes every drawing call down while `page.record` is set.
const listeners = new Map();
function listen(target) {
  return (type, fn) => { const list = listeners.get(target) || {}; (list[type] ||= []).push(fn); listeners.set(target, list); };
}
const elements = new Map();

export const page = {
  width: 1200, height: 800, record: null, frame: null,
  emit(target, type, event) { for (const fn of (listeners.get(target) || {})[type] || []) fn.call(target, event); },
  element(id) { if (!elements.has(id)) elements.set(id, element(id)); return elements.get(id); },
  window: null,
};

const round = (v) => (typeof v === 'number' ? Math.round(v * 1e3) / 1e3 : typeof v === 'object' && v ? '[o]' : v);
function context() {
  const props = {};
  const made = { addColorStop: (...a) => { if (page.record) page.record('stop', a.map(round)); } };
  const calls = {}; // one function per name: the game calls thousands a frame
  return new Proxy(props, {
    get(_, name) {
      if (name in props) return props[name];
      return (calls[name] ||= (...args) => {
        if (page.record) page.record(name, args.map(round));
        if (name === 'measureText') return { width: 1 };
        return made;
      });
    },
    set(_, name, value) { props[name] = value; if (page.record) page.record(name, [round(value)]); return true; },
  });
}

function element(id) {
  const attributes = {}, classes = new Set();
  const el = {
    id, hidden: false, title: '', checked: false, value: '', parentNode: null,
    classList: {
      add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c),
      toggle: (c, on) => { const next = on === undefined ? !classes.has(c) : !!on; if (next) classes.add(c); else classes.delete(c); return next; },
    },
    setAttribute: (n, v) => { attributes[n] = String(v); }, getAttribute: (n) => (n in attributes ? attributes[n] : null),
    blur() {}, setPointerCapture() {},
    getContext: () => context(),
    getBoundingClientRect: () => ({ top: page.height - 80, bottom: page.height - 16 }),
  };
  el.addEventListener = listen(el);
  return el;
}

const radios = ['normal', 'elastic'].map((value) => { const r = element('rope-' + value); r.value = value; r.parentNode = element('label-' + value); return r; });
const pads = ['left', 'right', 'down', 'up'].map((name) => { const b = element('pad-' + name); b.setAttribute('data-press', name); return b; });

page.window = globalThis;
globalThis.addEventListener = listen(globalThis);
globalThis.innerWidth = page.width; globalThis.innerHeight = page.height; globalThis.devicePixelRatio = 1;
globalThis.requestAnimationFrame = (fn) => { page.frame = fn; };
export const document = {
  getElementById: (id) => page.element(id), getElementsByName: () => radios,
  querySelector: () => pads[0], querySelectorAll: () => pads,
};
