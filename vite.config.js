// Dev server only. The game itself stays plain scripts (no ES modules, no bundling).
export default {
  server: { port: 7134, strictPort: true, host: true }, // host: reachable from a phone on the same network
};
