const store = new Map();
globalThis.localStorage = { getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k), clear: () => store.clear() };
const jar = new Map();
globalThis.document = { getElementsByTagName: () => [{ src: 'http://localhost/plugin-asl.js' }], createElement: () => ({}), head: { appendChild() {} } };
const dl = {};
document.addEventListener = (n, f) => (dl[n] = dl[n] || []).push(f);
document.__fire = (n) => (dl[n] || []).forEach((f) => f());
Object.defineProperty(document, 'cookie', {
    get: () => Array.from(jar, ([k, v]) => k + '=' + v).join('; '),
    set: (s) => { const [kv] = s.split(';'); const i = kv.indexOf('='); jar.set(kv.slice(0, i).trim(), kv.slice(i + 1)); },
});
globalThis.__jar = jar;
globalThis.window = globalThis; window.location = { hostname: 'localhost', href: 'http://localhost/', protocol: 'http:' };
const wl = {};
window.addEventListener = (n, f) => (wl[n] = wl[n] || []).push(f);
window.__fire = (n) => (wl[n] || []).forEach((f) => f());
const listeners = {};
globalThis.kiwi = { on: (n, f) => (listeners[n] = listeners[n] || []).push(f), emit: (n, ...a) => (listeners[n] || []).forEach(f => f(...a)), Vue: { observable: o => o }, state: { pluginASL: { hotChannels: new Set() } }, _listeners: listeners };
