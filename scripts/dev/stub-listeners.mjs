// Test helper: browser-only listener registration becomes a no-op in node.
globalThis.addEventListener = () => {};
