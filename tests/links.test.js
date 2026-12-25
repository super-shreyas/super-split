// Stateless pass links, UPI deep links, share-sheet messages, remote pay flow.
const test = require('node:test'), assert = require('node:assert');
const load = require('./harness');
const setup = () => { const h = load(); h.SS.loadScenario('owed'); h.SS.state.user.vpa = 'shreyas@okhdfcbank'; return h; };

test('encode/decode round trip incl. unicode and rupee amounts', () => {
  const { SS } = setup(), L = SS.link, t = SS.tabById('t_coffee');
  t.title = 'Chai \u2615 & Samosa \u0905'; SS.state.user.name = 'Shreyas \u0936';
  const p = L.decode(L.encode(t, 'karan'));
  assert.strictEqual(p.a, 60000); assert.strictEqual(p.T, 240000); assert.strictEqual(p.t, 'Chai \u2615 & Samosa \u0905');
  assert.strictEqual(p.u, 'shreyas@okhdfcbank'); assert.strictEqual(p.k, '7K3Q'); assert.strictEqual(p.f, 'Karan');
});
test('url is a hash link and parses back; payload is short', () => {
  const { SS } = setup(), t = SS.tabById('t_coffee'), u = SS.link.url(t, 'karan');
  assert.ok(/#\/p\/[A-Za-z0-9_-]+$/.test(u)); assert.ok(u.length < 400, 'length ' + u.length);
  assert.strictEqual(SS.link.fromHash(u.slice(u.indexOf('#'))).a, 60000);
});
test('decode rejects garbage, tampered types, absurd amounts, bad UPI, HTML', () => {
  const { SS } = setup(), L = SS.link, enc = o => L.b64enc(JSON.stringify(o));
  const ok = { v: 1, i: 'x', k: 'ABCD', c: 'A', u: 'a@b', t: 'T', a: 100, T: 200, d: 0, f: '' };
  assert.ok(L.decode(enc(ok)));
  for (const bad of [{ ...ok, v: 2 }, { ...ok, a: -5 }, { ...ok, a: 1.5 }, { ...ok, a: '100' }, { ...ok, T: 50 }, { ...ok, T: 1e12 }, { ...ok, a: 0 }])
    assert.strictEqual(L.decode(enc(bad)), null, JSON.stringify(bad));
  assert.strictEqual(L.decode('!!!notbase64'), null); assert.strictEqual(L.decode(''), null); assert.strictEqual(L.decode(L.b64enc('{bad json')), null);
  assert.strictEqual(L.decode(enc({ ...ok, u: 'x y@z; rm' })).u, '', 'bad VPA dropped');
  assert.ok(!/[<>]/.test(L.decode(enc({ ...ok, t: '<img onerror=x>', c: '<b>x</b>' })).t + L.decode(enc({ ...ok, c: '<b>x</b>' })).c));
  assert.strictEqual(L.fromHash('#/p/'), null); assert.strictEqual(L.fromHash('#/evil/abc'), null);
});
test('importPass: creates a you-owe tab, idempotent, keeps progress on reopen', () => {
  const a = setup(), friend = load(); const F = friend.SS; F.loadScenario('first_run');
  const p = F.link.decode(a.SS.link.encode(a.SS.tabById('t_coffee'), 'karan'));
  const t = F.link.importPass(p);
  assert.strictEqual(t.shares.you, 60000); assert.strictEqual(t.totalPaise, 240000); assert.strictEqual(F.money.tabTotals(t).receivable, 60000);
  assert.ok(F.oweTabs().includes(t)); assert.strictEqual(F.PEOPLE[t.payerId].upi, 'shreyas@okhdfcbank');
  t.status.you = 'claimed'; const again = F.link.importPass(p);
  assert.strictEqual(again, t); assert.strictEqual(again.status.you, 'claimed'); assert.strictEqual(F.state.tabs.filter(x => x.remote).length, 1);
});
test('UPI deep links: exact paise amount, encoded fields, per-app schemes', () => {
  const { SS } = setup(), L = SS.link;
  const u = L.appUrl('any', 'shreyas@okhdfcbank', 'Shreyas S', 216250, 'Goa Trip & more');
  assert.ok(u.startsWith('upi://pay?pa=shreyas%40okhdfcbank&pn=Shreyas%20S&am=2162.50&cu=INR&tn=Goa%20Trip%20%26%20more'), u);
  assert.ok(L.appUrl('gpay', 'a@b', 'A', 5, 'x').includes('am=0.05')); assert.ok(L.appUrl('phonepe', 'a@b', 'A', 100, 'x').startsWith('phonepe://pay?'));
  assert.ok(L.appUrl('paytm', 'a@b', 'A', 100, 'x').startsWith('paytmmp://pay?'));
});
test('real pay flow: owe pass -> app sheet -> payOpened -> waiting -> claim; no simulated bank callback offered', () => {
  const a = setup(), h = load(), F = h.SS, S = F.state; F.loadScenario('first_run');
  const t = F.link.importPass(F.link.decode(a.SS.link.encode(a.SS.tabById('t_coffee'), 'karan')));
  F.openPass(t.id, 'you', 'owe'); S.route = { name: 'pass', params: {} };
  F.act.payStart(); assert.strictEqual(S.sheet.type, 'payapp'); assert.ok(/upi:\/\/pay\?pa=shreyas%40okhdfcbank&pn=Shreyas&am=600\.00/.test(F.sheets.render().replace(/&amp;/g, '&')));
  F.act.payOpened(); assert.strictEqual(S.pass.step, 'waiting'); assert.strictEqual(t.status.you, 'paying'); assert.strictEqual(S.sheet, null);
  assert.ok(!F.screens.pass({}).includes('simCallback'));
  F.act.friendClaim(); assert.strictEqual(t.status.you, 'claimed');
  const html = F.screens.pass({}); assert.ok(html.includes('tellPaid')); assert.ok(!html.includes('simCallback'));
});
test('share sheet: nudge counts only when sent; cancel does not burn the nudge; fallback copies', async () => {
  const h = setup(), { SS } = h, S = SS.state, t = SS.tabById('t_coffee');
  let calls = [], mode = 'ok'; h.ctx.navigator = { share: (o) => { calls.push(o.text); return mode === 'ok' ? Promise.resolve() : Promise.reject({ name: 'AbortError' }); } };
  mode = 'abort'; SS.act.nudge({ id: 't_coffee', pid: 'karan' }); await new Promise(r => setImmediate(r));
  assert.strictEqual((t.nudges.karan || { count: 0 }).count, 0, 'abort keeps nudge available');
  assert.ok(calls[0].includes('Reminder: \u20B9600 for Third Wave Coffee') && /#\/p\//.test(calls[0]));
  mode = 'ok'; SS.act.nudge({ id: 't_coffee', pid: 'karan' }); await new Promise(r => setImmediate(r));
  assert.strictEqual(t.nudges.karan.count, 1); SS.act.nudge({ id: 't_coffee', pid: 'karan' }); assert.strictEqual(t.nudges.karan.count, 1, '24h limit still enforced');
  assert.ok(SS.link.paidText(t, 'karan').includes('ref 7K3Q'));
});
test('save/load keeps flatmates and remote payer UPI', () => {
  const a = setup(), h = load(), F = h.SS; F.loadScenario('first_run');
  F.state.draft = F.newDraft(); F.state.draft.guestNum = 'Rohan'; F.act.addGuest(); F.state.draft.guestNum = 'rohan'; F.act.addGuest();
  assert.strictEqual(Object.keys(F.PEOPLE).filter(k => /^g\d+$/.test(k)).length, 1, 'duplicate name reuses person');
  F.link.importPass(F.link.decode(a.SS.link.encode(a.SS.tabById('t_coffee'), 'karan'))); F.save();
  const h2 = load(); Object.assign(h2.store, h.store); assert.ok(h2.SS.load());
  assert.strictEqual(h2.SS.PEOPLE.g1.name, 'Rohan'); assert.ok(Object.values(h2.SS.PEOPLE).some(p => p.upi === 'shreyas@okhdfcbank'));
});
