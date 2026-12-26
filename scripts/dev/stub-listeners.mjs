// Test helper: browser-only listener registration becomes a no-op in node (a test that wants the events installs its own first).
globalThis.addEventListener ??= () => {};
