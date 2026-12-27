// Run: node --test tests/
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm'); // note: objects from the vm realm have a different prototype, so deepEqual (loose) is used

const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/money.js'), 'utf8'), ctx);
const M = ctx.SS.money;
const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);

test('formats with Indian grouping and paise', () => {
  assert.strictEqual(M.fmt(240000), '₹2,400');
  assert.strictEqual(M.fmt(10000000), '₹1,00,000');
  assert.strictEqual(M.fmt(33334), '₹333.34');
  assert.strictEqual(M.fmt(216250), '₹2,162.50');
  assert.strictEqual(M.fmt(-60000), '\u2212₹600');
});

test('divisible: 2400 / 4 = 600 each', () => {
  const s = M.splitEqual(240000, ['you', 'arjun', 'priya', 'karan'], 'you');
  assert.deepEqual(s, { you: 60000, arjun: 60000, priya: 60000, karan: 60000 });
});

test('not divisible: 1000 / 3 gives spare paisa to payer', () => {
  const s = M.splitEqual(100000, ['you', 'a', 'b'], 'you');
  assert.deepEqual(s, { you: 33334, a: 33333, b: 33333 });
  assert.strictEqual(sum(s), 100000);
});

test('payer not first in list still gets the spare paisa', () => {
  const s = M.splitEqual(100000, ['a', 'b', 'you'], 'you');
  assert.strictEqual(s.you, 33334);
  assert.strictEqual(sum(s), 100000);
});

test('two spare paise: payer first, then list order', () => {
  const s = M.splitEqual(100001, ['you', 'a', 'b'], 'you'); // 333.33*3 = 999.99 + 2 paise
  assert.strictEqual(sum(s), 100001);
  assert.strictEqual(s.you, 33334);
  assert.strictEqual(s.a, 33334);
  assert.strictEqual(s.b, 33333);
});

test('exact: 600/700/500/400 leaves 200 and auto-balance adds to focused Karan', () => {
  const ids = ['you', 'arjun', 'priya', 'karan'];
  const shares = { you: 60000, arjun: 70000, priya: 50000, karan: 40000 };
  const edited = { you: true, arjun: true, priya: true, karan: true };
  const ab = M.autoBalance(shares, ids, edited, 'karan', 240000, 'you', (id) => id[0].toUpperCase() + id.slice(1));
  assert.strictEqual(ab.remaining, 20000);
  assert.deepEqual(ab.targets, ['karan']);
  assert.strictEqual(ab.next.karan, 60000);
  assert.strictEqual(sum(ab.next), 240000);
  assert.strictEqual(ab.label, 'Add ₹200 to Karan \u2192 ₹600');
});

test('exact: spreads over unedited rows when some exist', () => {
  const ids = ['you', 'a', 'b', 'c'];
  const shares = { you: 50000, a: 50000, b: 50000, c: 50000 };
  const edited = { you: true, a: true };
  const ab = M.autoBalance(shares, ids, edited, 'a', 240000, 'you');
  assert.deepEqual(ab.targets, ['b', 'c']);
  assert.strictEqual(sum(ab.next), 240000);
  assert.strictEqual(ab.next.b, 70000);
});

test('exact: over-assigned total shows a take-off chip', () => {
  const ids = ['you', 'a'];
  const shares = { you: 150000, a: 100000 };
  const ab = M.autoBalance(shares, ids, { you: true, a: true }, 'a', 200000, 'you', (id) => id);
  assert.strictEqual(ab.remaining, -50000);
  assert.strictEqual(ab.next.a, 50000);
  assert.ok(ab.ok);
});

test('exact: balanced returns null', () => {
  const ids = ['you', 'a'];
  assert.strictEqual(M.autoBalance({ you: 100000, a: 100000 }, ids, {}, 'a', 200000, 'you'), null);
});

test('percent drag: Arjun 25 -> 40, others 20 each; amounts 960/480/480/480', () => {
  const ids = ['you', 'arjun', 'priya', 'karan'];
  const p = M.rebalancePercent({ you: 25, arjun: 25, priya: 25, karan: 25 }, ids, 'arjun', 40, {}, 'you');
  assert.deepEqual(p, { you: 20, arjun: 40, priya: 20, karan: 20 });
  const s = M.splitPercent(240000, p, ids, 'you');
  assert.deepEqual(s, { you: 48000, arjun: 96000, priya: 48000, karan: 48000 });
});

test('percent three-way default is 34/33/33 with payer first, sums to 100', () => {
  const p = M.defaultPercents(['you', 'a', 'b'], 'you');
  assert.deepEqual(p, { you: 34, a: 33, b: 33 });
});

test('percent: locked rows do not move; sum stays 100', () => {
  const ids = ['you', 'a', 'b', 'c'];
  const p = M.rebalancePercent({ you: 25, a: 25, b: 25, c: 25 }, ids, 'a', 50, { b: true }, 'you');
  assert.strictEqual(p.b, 25);
  assert.strictEqual(p.a + p.you + p.c + p.b, 100);
  assert.strictEqual(p.a, 50);
});

test('percent: cannot exceed what locked rows leave', () => {
  const ids = ['you', 'a', 'b'];
  const p = M.rebalancePercent({ you: 40, a: 30, b: 30 }, ids, 'a', 90, { b: true, you: true }, 'you');
  assert.strictEqual(p.a, 30);
});

test('keypad: decimals, leading zero, cap', () => {
  assert.strictEqual(M.pushKey('', '5'), '5');
  assert.strictEqual(M.pushKey('0', '7'), '7');
  assert.strictEqual(M.pushKey('', '.'), '0.');
  assert.strictEqual(M.pushKey('12.5', '5'), '12.55');
  assert.strictEqual(M.pushKey('12.55', '1'), '12.55');
  assert.strictEqual(M.pushKey('100000', '0'), '100000');
  assert.strictEqual(M.pushKey('2400', 'back'), '240');
  assert.strictEqual(M.parseAmount('2400.5'), 240050);
});

test('Third Wave Coffee demo: receivable 1800, collected 1200, 67%', () => {
  const tab = {
    payerId: 'you',
    shares: { you: 60000, arjun: 60000, priya: 60000, karan: 60000 },
    status: { arjun: 'paid', priya: 'paid', karan: 'sent' }
  };
  const t = M.tabTotals(tab);
  assert.strictEqual(t.receivable, 180000);
  assert.strictEqual(t.collected, 120000);
  assert.strictEqual(t.pending, 60000);
  assert.strictEqual(Math.round(t.pct), 67);
  assert.strictEqual(M.isSettled(tab), false);
  assert.strictEqual(M.isLocked(tab), true);
});

test('waive: receivable drops, tab settles, creator absorbs', () => {
  const tab = {
    payerId: 'you',
    shares: { you: 60000, arjun: 60000, priya: 60000, karan: 60000 },
    status: { arjun: 'paid', priya: 'paid', karan: 'waived' }
  };
  const t = M.tabTotals(tab);
  assert.strictEqual(t.receivable, 120000);
  assert.strictEqual(t.collected, 120000);
  assert.strictEqual(t.waived, 60000);
  assert.strictEqual(t.pct, 100);
  assert.strictEqual(M.isSettled(tab), true);
});

test('claimed is not collected', () => {
  const tab = {
    payerId: 'you',
    shares: { you: 60000, karan: 60000 },
    status: { karan: 'claimed' }
  };
  assert.strictEqual(M.tabTotals(tab).collected, 0);
  assert.strictEqual(M.isSettled(tab), false);
});

test('sanitizeAmount: native-keyboard input is cleaned, capped, 2dp', () => {
  assert.strictEqual(M.sanitizeAmount('₹1,200.505'), '1200.50');
  assert.strictEqual(M.sanitizeAmount('abc'), '');
  assert.strictEqual(M.sanitizeAmount('1,200'), '1200');
  assert.strictEqual(M.sanitizeAmount('99999999'), '99999');
});

// ---------- debt simplification ----------
const simp = (b) => ctx.SS.money.simplify(b);
test('simplify: A->B->C->A cycle nets to zero, no transfers', () => {
  assert.strictEqual(simp({ a: 0, b: 0, c: 0 }).length, 0);
});
test('simplify: 3-person chain reduces to 2 transfers', () => {
  // a owes b 300, b owes c 300 (net: a -300, b 0, c +300) collapses to one; add a second debt for 2
  const t = simp({ a: -500, b: 200, c: 300 });
  assert.strictEqual(t.length, 2);
  assert.deepEqual(t.map(x => x.paise).sort(), [200, 300]);
});
test('simplify: rejects non-zero sum and non-integers', () => {
  assert.throws(() => simp({ a: 100, b: -50 }));
  assert.throws(() => simp({ a: 0.5, b: -0.5 }));
});
test('simplify: fuzz 200 cases conserve total, end at zero, at most n-1 transfers', () => {
  let seed = 7; const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  for (let k = 0; k < 200; k++) {
    const n = 2 + Math.floor(rnd() * 7), bal = {}; let sum = 0;
    for (let i = 0; i < n - 1; i++) { const v = Math.round((rnd() - 0.5) * 200000); bal['p' + i] = v; sum += v; }
    bal['p' + (n - 1)] = -sum;
    const t = simp(bal), end = Object.assign({}, bal);
    t.forEach(x => { assert.ok(Number.isInteger(x.paise) && x.paise > 0); end[x.from] += x.paise; end[x.to] -= x.paise; });
    Object.keys(end).forEach(id => assert.strictEqual(end[id], 0));
    assert.ok(t.length <= n - 1);
    assert.strictEqual(t.reduce((s, x) => s + x.paise, 0) <= Object.values(bal).filter(v => v > 0).reduce((s, v) => s + v, 0), true);
  }
});

// ---------- exact / percent: payer's share is automatic ----------
test('exact: payer share = total - others, shares always sum to total; over-assigned blocks', () => {
  const h = require('./harness')(), { SS } = h;
  for (let k = 0; k < 200; k++) {
    const total = 100 + k * 137, d = SS.newDraft({ squad: ['you', 'arjun', 'priya'], amountStr: SS.paiseToStr(total) });
    SS.setMode(d, 'exact');
    d.exact.arjun = (k * 31) % (total / 2 | 0); d.exact.priya = (k * 17) % (total / 2 | 0); d.exact.you = 999999; // payer typed value is ignored
    const s = SS.draftShares(d), sum = s.you + s.arjun + s.priya;
    assert.strictEqual(sum, total); assert.ok(s.you >= 0); assert.ok(SS.draftCheck(d).ok);
  }
  const d = SS.newDraft({ squad: ['you', 'arjun'], amountStr: '100' }); SS.setMode(d, 'exact'); d.exact.arjun = 15000;
  assert.strictEqual(SS.exactOver(d), 5000); assert.ok(!SS.draftCheck(d).ok && /Over by/.test(SS.draftCheck(d).reason));
  assert.ok(/Over by/.test(SS.screens.newSplit.call ? (SS.state.draft = d, SS.state.route = { name: 'newSplit', params: {} }, SS.screens.newSplit()) : ''));
});
test('percent: payer % is the remainder; shares sum to total in paise', () => {
  const h = require('./harness')(), { SS } = h;
  for (let k = 0; k < 200; k++) {
    const total = 101 + k * 313, d = SS.newDraft({ squad: ['you', 'arjun', 'priya'], amountStr: SS.paiseToStr(total) });
    SS.setMode(d, 'percent'); SS.state.draft = d;
    SS.input.range('arjun', (k * 7) % 101); SS.input.range('priya', (k * 11) % 101); SS.input.range('you', 5); // payer slider is inert
    const p = d.pct, s = SS.draftShares(d);
    assert.strictEqual(p.you + p.arjun + p.priya, 100); assert.ok(p.you >= 0);
    assert.strictEqual(s.you + s.arjun + s.priya, total);
  }
});
