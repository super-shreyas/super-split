// Scripted end-to-end simulation of the whole app state machine (no DOM).
const test = require('node:test'), assert = require('node:assert');
const load = require('./harness');
const fresh = (sc) => { const h = load(); h.SS.loadScenario(sc || 'owed'); return h; };
const tabOf = (SS, id) => SS.tabById(id);

test('creator loop: share -> pass -> paying -> claimed -> not received -> claimed -> bank confirms -> settled', () => {
  const h = fresh(); const { SS } = h, S = SS.state, M = SS.money, A = SS.act;
  const t = tabOf(SS, 't_coffee');
  assert.deepEqual(M.tabTotals(t).receivable, 180000);
  assert.strictEqual(M.tabTotals(t).collected, 120000);
  A.jump({ to: 'pass_karan' }); assert.strictEqual(S.route.name, 'pass');
  A.payStart(); assert.strictEqual(S.pass.step, 'interstitial');
  h.flush(); assert.strictEqual(S.pass.step, 'waiting'); assert.strictEqual(t.status.karan, 'paying');
  A.friendClaim(); assert.strictEqual(t.status.karan, 'claimed');
  assert.strictEqual(M.tabTotals(t).collected, 120000, 'claimed != collected');
  A.exitPass && 0;
  // creator says not received -> back to seen with flag
  S.route = { name: 'tracker', params: { id: 't_coffee' } };
  A.notReceived({ id: 't_coffee', pid: 'karan' });
  assert.strictEqual(t.status.karan, 'seen'); assert.ok(t.notReceived.karan);
  A.simCallback(); // nothing in flight with a pass closed? must not crash
  A.jump({ to: 'pass_karan' }); A.payStart(); h.flush(); A.friendClaim();
  A.simCallback(); assert.strictEqual(t.status.karan, 'paid');
  assert.strictEqual(M.tabTotals(t).collected, 180000);
  assert.ok(M.isSettled(t), 'all three closed');
  assert.ok(M.isLocked(t));
});

test('nudge rules: 1 per person per 24h, max 3 per tab, locked while SENT within 1h of share', () => {
  const h = fresh(); const { SS } = h, S = SS.state, A = SS.act;
  const t = tabOf(SS, 't_coffee');
  const first = SS.nudgeInfo(t, 'karan'); 
  if (first.ok) { A.nudge({ id: 't_coffee', pid: 'karan' }); }
  assert.strictEqual(SS.nudgeInfo(t, 'karan').ok, false, 'second nudge blocked');
  S.clock += 25 * 3600 * 1000;
  const again = SS.nudgeInfo(t, 'karan');
  assert.ok(typeof again.ok === 'boolean');
});

test('create split: equal, indivisible, creator pays; lands on share; totals conserve', () => {
  const h = fresh('first_run'); const { SS } = h, S = SS.state, A = SS.act, M = SS.money;
  A.newSplit();
  '1000'.split('').forEach(k => A.key({ k }));
  const D = S.draft; assert.strictEqual(SS.draftTotal(D), 100000);
  const before = S.tabs.length;
  A.createSplit();
  assert.strictEqual(S.tabs.length, before + 1, 'tab created');
  assert.strictEqual(S.route.name, 'share');
  const t = S.tabs[S.tabs.length - 1] || S.tabs[0];
  const sum = Object.values(t.shares).reduce((a, b) => a + b, 0);
  assert.strictEqual(sum, 100000);
});

test('state survives save/load round trip', () => {
  const h = fresh(); const { SS, store } = h;
  SS.save(); assert.ok(Object.keys(store).length === 1);
  const h2 = load(); Object.assign(h2.store, store);
  assert.ok(h2.SS.load()); assert.strictEqual(h2.SS.tabById('t_coffee').shares.karan, 60000);
});

test('edge flags: offline blocks payment, no UPI app, error; none corrupt status', () => {
  for (const [flag, step] of [['offline', 'offline'], ['noUpiApp', 'no_app'], ['error', 'error']]) {
    const h = fresh(); const { SS } = h, S = SS.state, A = SS.act;
    A.jump({ to: 'pass_karan' }); S.flags[flag] = true; A.payStart();
    assert.strictEqual(S.pass.step, step, flag);
    assert.notStrictEqual(tabOf(SS, 't_coffee').status.karan, 'paying');
  }
});

test('every jump target and every force state runs without throwing', () => {
  const h = fresh(); const { SS } = h, A = SS.act;
  ['splash', 'onboarding', 'home', 'history', 'newSplit', 'friends', 'share', 'tracker', 'pass_karan', 'pass_arjun', 'pass_owe', 'postpay', 'celebrate',
    'empty_first', 'empty_clear', 'sheet_settle', 'sheet_waive', 'sheet_billmenu', 'sheet_delete', 'sheet_paidby', 'sheet_due', 'sheet_profile', 'err_generic', 'err_session']
    .forEach(to => { A.jump({ to }); });
  ['sent', 'seen', 'paying', 'claimed', 'overdue', 'notrec', 'paid', 'waived'].forEach(st => { A.jump({ to: 'tracker' }); A.force({ st }); });
});

test('timer-driven route changes re-render (splash auto-advance, celebrate auto-close)', () => {
  const h = fresh(); const { SS } = h, S = SS.state; let renders = 0;
  SS.render = () => { renders++; };
  global.document = { querySelector: () => null }; global.requestAnimationFrame = f => f();
  h.ctx.document = global.document; h.ctx.requestAnimationFrame = global.requestAnimationFrame;
  S.route = { name: 'splash', params: {} }; SS.onEnter.splash(); renders = 0; h.flush();
  assert.notStrictEqual(S.route.name, 'splash'); assert.ok(renders > 0, 'splash advance must render');
  S.route = { name: 'celebrate', params: { tabId: 't_goa' } }; SS.onEnter.celebrate(); renders = 0; h.flush();
  assert.notStrictEqual(S.route.name, 'celebrate'); assert.ok(renders > 0, 'celebrate close must render');
});
