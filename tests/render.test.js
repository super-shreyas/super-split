// Render smoke: every screen x scenario x flag renders clean HTML; every data-a / data-input has a handler;
// every CSS class used in markup is defined.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const load = require('./harness');
const SCREENS = ['splash', 'onboarding', 'home', 'history', 'newSplit', 'friends', 'share', 'tracker', 'celebrate', 'pass', 'postpay', 'error'];
const JUMPS = ['splash', 'onboarding', 'home', 'history', 'newSplit', 'friends', 'share', 'tracker', 'pass_karan', 'pass_arjun', 'pass_owe', 'postpay', 'celebrate',
  'empty_first', 'empty_clear', 'sheet_settle', 'sheet_waive', 'sheet_billmenu', 'sheet_delete', 'sheet_paidby', 'sheet_due', 'sheet_profile', 'err_generic', 'err_session'];
const STATES = ['sent', 'seen', 'paying', 'claimed', 'overdue', 'notrec', 'paid', 'waived'];

function collect() {
  const h = load(); const { SS } = h, S = SS.state, out = [];
  const snap = (label) => {
    const r = S.route; const fn = SS.screens[r.name] || SS.screens.errorState;
    let html = fn(r.params || {}); html += SS.sheets.render();
    out.push([label, html]);
  };
  for (const sc of ['fresh', 'owed', 'both', 'you_owe', 'all_clear', 'first_run']) {
    SS.loadScenario(sc);
    for (const j of JUMPS) { SS.act.jump({ to: j }); snap(sc + '/' + j); }
    for (const st of STATES) { SS.act.jump({ to: 'tracker' }); SS.act.force({ st }); snap(sc + '/tracker/' + st); SS.act.jump({ to: 'pass_karan' }); snap(sc + '/pass/' + st); }
  }
  for (const f of ['offline', 'contactsDenied', 'noUpiApp', 'linkExpired', 'error', 'newCreator']) {
    SS.loadScenario('owed'); SS.state.flags[f] = true;
    for (const j of ['home', 'newSplit', 'friends', 'tracker', 'pass_karan', 'pass_owe']) { SS.act.jump({ to: j }); snap(f + '/' + j); }
    SS.act.payStart && SS.state.pass && (SS.act.payStart(), snap(f + '/payStart'));
  }
  return { out, SS };
}
const { out, SS } = collect();

test('all screens render non-empty with no undefined / NaN / [object', () => {
  assert.ok(out.length > 250);
  const bad = out.filter(([, h]) => typeof h !== 'string' || h.length < 80 || /undefined|NaN|\[object|null</.test(h.replace(/data-[a-z]+="null"/g, '')));
  assert.deepEqual(bad.map(b => b[0]), []);
});
test('every data-a has an action and every data-input has an input handler', () => {
  const a = new Set(), inp = new Set();
  out.forEach(([, h]) => { for (const m of h.matchAll(/data-a="([^"]+)"/g)) a.add(m[1]); for (const m of h.matchAll(/data-input="([^"]+)"/g)) inp.add(m[1]); for (const m of h.matchAll(/data-done="([^"]+)"/g)) a.add(m[1]); });
  assert.deepEqual([...a].filter(x => !SS.act[x]), []);
  assert.deepEqual([...inp].filter(x => !SS.input[x]), []);
});
test('every CSS class used in markup is defined in app.css', () => {
  const css = fs.readFileSync(path.join(__dirname, '../css/app.css'), 'utf8');
  const defined = new Set([...css.matchAll(/\.([a-zA-Z][\w-]*)/g)].map(m => m[1]));
  const used = new Set(); out.forEach(([, h]) => { for (const m of h.matchAll(/class="([^"]+)"/g)) m[1].split(/\s+/).forEach(c => c && used.add(c)); });
  const dyn = c => /^(ic|row|col|gap\d+|enter|on|off|open)$/.test(c);
  const missing = [...used].filter(c => !defined.has(c) && !dyn(c));
  assert.deepEqual(missing, [], 'classes without CSS (may be intentional hooks): ' + missing.join(','));
});
test('amounts shown are always well-formed rupee strings', () => {
  const bad = []; out.forEach(([l, h]) => { const t = h.replace(/Exact ₹/g, 'Exact').replace(/<[^>]+>/g, ''); for (const m of t.matchAll(/₹(?!\s|$)[^\s]{0,14}/g)) if (!/^₹[\d,]+(\.\d{1,2})?/.test(m[0])) bad.push(l + ':' + m[0]); });
  assert.deepEqual(bad.slice(0, 5), []);
});

// ---------- group page ----------
test('group screen renders; balances sum to 0 and pairwise balances match your net', () => {
  const h = load(), { SS } = h, S = SS.state;
  SS.loadScenario('owed');
  S.house = { code: 'ABC234', name: 'Flat' };
  SS.sync.on = true; SS.sync.session = { uid: 'you' }; SS.sync.me = () => 'you';
  SS.sync.members = Object.keys(S.tabs[0].shares).map(id => ({ id, name: SS.nameOf(id), upi: 'x@y' }));
  const bal = SS.groupBalances();
  assert.strictEqual(Object.values(bal).reduce((a, b) => a + b, 0), 0);
  const pair = SS.sync.members.filter(m => m.id !== 'you').reduce((s, m) => s + SS.balanceWith(m.id), 0);
  assert.strictEqual(pair, bal.you || 0);
  S.route = { name: 'group', params: {} };
  const html = SS.screens.group();
  assert.ok(/Balances/.test(html) && /Activity/.test(html) && /Invite friends/.test(html) && /Add expense/.test(html) && !/undefined|NaN|\[object/.test(html));
  assert.ok(/data-a="openGroupRow"/.test(SS.screens.home()));
});
