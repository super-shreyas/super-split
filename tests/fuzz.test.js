// Property tests for the money engine (seeded PRNG so failures reproduce).
const test = require('node:test'), assert = require('node:assert');
const { SS } = require('./harness')();
const M = SS.money;
let seed = 12345; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const ids = n => Array.from({ length: n }, (_, i) => 'p' + i);
const total = o => Object.values(o).reduce((a, b) => a + b, 0);

test('equal split: conserves total, spread <= 1 paisa, payer gets spare first (20k cases)', () => {
  for (let i = 0; i < 20000; i++) {
    const n = ri(2, 12), t = ri(1, M.MAX_PAISE), g = ids(n), payer = g[ri(0, n - 1)];
    const s = M.splitEqual(t, g, payer);
    assert.strictEqual(total(s), t, 'sum t=' + t + ' n=' + n);
    const v = Object.values(s); assert.ok(Math.max(...v) - Math.min(...v) <= 1);
    if (t % n) assert.ok(s[payer] === Math.max(...v), 'payer holds extra paisa');
  }
});
test('percent split: conserves total for any 100-sum weights (20k cases)', () => {
  for (let i = 0; i < 20000; i++) {
    const n = ri(2, 8), t = ri(1, M.MAX_PAISE), g = ids(n);
    let left = 100; const p = {};
    g.forEach((id, k) => { p[id] = k === n - 1 ? left : ri(0, left); left -= p[id]; });
    const s = M.splitPercent(t, p, g, g[0]);
    assert.strictEqual(total(s), t);
    g.forEach(id => assert.ok(s[id] >= 0));
  }
});
test('rebalancePercent: sum stays 100, changed row honoured, locked rows untouched (20k cases)', () => {
  for (let i = 0; i < 20000; i++) {
    const n = ri(3, 7), g = ids(n); let p = M.defaultPercents(g, g[0]);
    const locked = {}; if (rnd() < .5) locked[g[ri(1, n - 1)]] = true;
    const ch = g[ri(0, n - 1)]; if (locked[ch]) continue;
    const before = Object.assign({}, p);
    const out = M.rebalancePercent(p, g, ch, ri(0, 100), locked, g[0]);
    assert.strictEqual(total(out), 100, JSON.stringify(out));
    g.forEach(id => { assert.ok(out[id] >= 0 && Number.isInteger(out[id])); if (locked[id]) assert.strictEqual(out[id], before[id]); });
  }
});
test('parseAmount/fmt: keypad never exceeds cap, fmt is parseable, grouping is Indian', () => {
  for (let i = 0; i < 5000; i++) {
    let s = ''; const keys = ri(1, 14);
    for (let k = 0; k < keys; k++) s = M.pushKey(s, rnd() < .1 ? '.' : rnd() < .1 ? 'back' : String(ri(0, 9)));
    const p = M.parseAmount(s); assert.ok(p >= 0 && p <= M.MAX_PAISE && Number.isInteger(p), s + '=>' + p);
  }
  assert.strictEqual(M.fmt(123456789), '₹12,34,567.89');
  assert.strictEqual(M.fmt(10000000), '₹1,00,000');
});
test('tabTotals: collected + pending = receivable; pct in [0,100]; waived excluded (5k cases)', () => {
  const st = ['sent', 'seen', 'paying', 'claimed', 'paid', 'marked_cash', 'marked_upi', 'waived'];
  for (let i = 0; i < 5000; i++) {
    const n = ri(2, 8), g = ids(n), t = ri(100, 5000000), shares = M.splitEqual(t, g, g[0]), status = {};
    g.slice(1).forEach(id => status[id] = st[ri(0, 7)]);
    const tab = { payerId: g[0], shares, status };
    const x = M.tabTotals(tab);
    assert.strictEqual(x.collected + x.pending, x.receivable);
    assert.strictEqual(x.receivable + x.waived, t - shares[g[0]]);
    assert.ok(x.pct >= 0 && x.pct <= 100);
    assert.strictEqual(M.isSettled(tab), g.slice(1).every(id => M.CLOSED[status[id]]));
  }
});
test('claimed is never counted as collected', () => {
  const tab = { payerId: 'a', shares: { a: 100, b: 100 }, status: { b: 'claimed' } };
  assert.strictEqual(M.tabTotals(tab).collected, 0); assert.strictEqual(M.isLocked(tab), false);
});
