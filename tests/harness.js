// Loads the app (without DOM files) into a vm with fake timers and storage.
const fs = require('fs'), path = require('path'), vm = require('vm');
module.exports = function load(opts) {
  const timers = []; let tid = 0;
  const store = {};
  const ctx = vm.createContext({
    console,
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
    setTimeout: (fn, ms) => { timers.push({ id: ++tid, fn, ms }); return tid; },
    clearTimeout: id => { const i = timers.findIndex(t => t.id === id); if (i >= 0) timers.splice(i, 1); },
    setInterval: () => 0, clearInterval: () => { },
    navigator: { onLine: true }, Date, Math, JSON, Promise, fetch: opts && opts.fetch
  });
  ['money', 'assets', 'icons', 'avatars', 'store', 'links', 'sync', 'ui', 'screens_a', 'screens_b', 'screens_c', 'screens_d', 'actions', 'screens_e'].forEach(f =>
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/' + f + '.js'), 'utf8'), ctx, { filename: f + '.js' }));
  ctx.SS.screens.error = ctx.SS.screens.errorState;
  return { SS: ctx.SS, ctx, store, flush: () => { const t = timers.splice(0); t.forEach(x => x.fn()); }, pending: () => timers.length };
};
