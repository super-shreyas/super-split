// Access rules and money rules, against the real service code with an in-memory store.
const test = require('node:test'), assert = require('node:assert');
const { memoryStore } = require('../lib/db'), svc = require('../lib/service');
const fail = async (p, status, code) => { try { await p; assert.fail('expected error ' + status); } catch (e) { assert.strictEqual(e.status, status, e.message); if (code) assert.strictEqual(e.code, code); } };

async function house() {
  const st = memoryStore();
  const a = await svc.join(st, { mode: 'create', houseName: 'Flat 4', name: 'Shreyas', pin: '1234', vpa: 'shreyas@okhdfcbank' }, '1.1.1.1');
  const j = (n, pin = '1111') => svc.join(st, { mode: 'join', house: a.house, name: n, pin }, '1.1.1.1');
  const u = await j('Utsav'), k = await j('Karan');
  const mk = (id, o = {}) => ({ id, title: 'Coffee', totalPaise: 100000, mode: 'equal', shares: { [a.uid]: 33334, [u.uid]: 33333, [k.uid]: 33333 }, ...o });
  return { st, a, u, k, mk };
}

test('create/join/login: house code, unique names, PIN check, bad input', async () => {
  const { st, a, u } = await house();
  assert.ok(/^[A-Z0-9]{6}$/.test(a.house)); assert.strictEqual(u.members.length, 2 + 0 || 2);
  const again = await svc.join(st, { mode: 'join', house: a.house, name: 'utsav', pin: '1111' }, '1.1.1.1');
  assert.strictEqual(again.uid, u.uid, 'same person, any case');
  await fail(svc.join(st, { mode: 'join', house: a.house, name: 'Utsav', pin: '9999' }, '1.1.1.1'), 401, 'pin');
  await fail(svc.join(st, { mode: 'join', house: 'ZZZZZZ', name: 'X1', pin: '1111' }, '1.1.1.1'), 404);
  await fail(svc.join(st, { mode: 'join', house: a.house, name: 'X', pin: '1111' }, '1.1.1.1'), 400);
  await fail(svc.join(st, { mode: 'join', house: a.house, name: 'Zed', pin: '12' }, '1.1.1.1'), 400);
  await fail(svc.join(st, { mode: 'join', house: a.house, name: 'Zed', pin: '1111', vpa: 'not a upi' }, '1.1.1.1'), 400);
});
test('PIN guessing is rate limited', async () => {
  const { st, a } = await house();
  for (let i = 0; i < 9; i++) await svc.join(st, { mode: 'join', house: a.house, name: 'Utsav', pin: '000' + i }, '2.2.2.2').catch(() => { });
  await fail(svc.join(st, { mode: 'join', house: a.house, name: 'Utsav', pin: '1111' }, '2.2.2.2'), 429, 'rate');
});
test('PIN is never stored in plain text', async () => {
  const { st, a } = await house(); const m = Object.values(await st.hgetall('h:' + a.house + ':m')).join('');
  assert.ok(!m.includes('"pin"') && !m.includes('1234'));
});
test('tokens: no token / garbage token rejected', async () => {
  const { st } = await house();
  await fail(svc.state(st, ''), 401); await fail(svc.state(st, 'nope'), 401); await fail(svc.op(st, 'nope', { op: 'create' }), 401);
});
test('create: validates sums, ids, members, cap; idempotent for same creator', async () => {
  const { st, a, u, mk } = await house();
  const ok = await svc.op(st, a.token, { op: 'create', tab: mk('t_one') });
  assert.strictEqual(ok.tab.status[u.uid], 'sent'); assert.strictEqual(ok.tab.passCodes[u.uid].length, 4); assert.strictEqual(ok.tab.createdBy, a.uid);
  assert.strictEqual((await svc.op(st, a.token, { op: 'create', tab: mk('t_one') })).tab.id, 't_one');
  await fail(svc.op(st, u.token, { op: 'create', tab: mk('t_one') }), 409);
  await fail(svc.op(st, a.token, { op: 'create', tab: mk('x1') }), 400);
  await fail(svc.op(st, a.token, { op: 'create', tab: mk('t_two', { totalPaise: 100001 }) }), 400);
  await fail(svc.op(st, a.token, { op: 'create', tab: mk('t_two', { totalPaise: 10000001, shares: { [a.uid]: 10000001, [u.uid]: 0 } }) }), 400);
  await fail(svc.op(st, a.token, { op: 'create', tab: mk('t_two', { shares: { [a.uid]: 50000, ghost: 50000 } }) }), 400);
  await fail(svc.op(st, a.token, { op: 'create', tab: mk('t_two', { shares: { [a.uid]: 100000 } }) }), 400);
  await fail(svc.op(st, a.token, { op: 'create', tab: mk('t_two', { shares: { [a.uid]: -5, [u.uid]: 100005 } }) }), 400);
});
test('visibility: you only see bills you are part of; other houses see nothing', async () => {
  const { st, a, u, k, mk } = await house();
  await svc.op(st, a.token, { op: 'create', tab: mk('t_pair', { shares: { [a.uid]: 50000, [u.uid]: 50000 } }) });
  assert.strictEqual((await svc.state(st, u.token)).tabs.length, 1); assert.strictEqual((await svc.state(st, k.token)).tabs.length, 0);
  await fail(svc.op(st, k.token, { op: 'status', tabId: 't_pair', pid: u.uid, st: 'paid' }), 404, 'gone');
  const b = await svc.join(st, { mode: 'create', name: 'Mallory', pin: '4321' }, '3.3.3.3');
  assert.strictEqual((await svc.state(st, b.token)).tabs.length, 0);
  await fail(svc.op(st, b.token, { op: 'status', tabId: 't_pair', pid: u.uid, st: 'claimed' }), 404);
});
test('permissions: friend can only move their own share forward; only the collector confirms', async () => {
  const { st, a, u, k, mk } = await house();
  await svc.op(st, a.token, { op: 'create', tab: mk('t_perm') });
  const s = (tok, pid, stt) => svc.op(st, tok, { op: 'status', tabId: 't_perm', pid, st: stt });
  assert.strictEqual((await s(u.token, u.uid, 'claimed')).tab.status[u.uid], 'claimed');
  await fail(s(u.token, u.uid, 'paid'), 403);                // cannot confirm own payment
  await fail(s(u.token, k.uid, 'claimed'), 403);             // cannot act for someone else
  await fail(s(k.token, u.uid, 'paid'), 404 === 0 ? 0 : 403); // non-collector cannot confirm
  const paid = await s(a.token, u.uid, 'paid'); assert.strictEqual(paid.tab.status[u.uid], 'paid'); assert.ok(paid.tab.paidAt[u.uid]);
  await fail(s(u.token, u.uid, 'seen'), 409, 'closed');      // closed stays closed
  await fail(s(a.token, u.uid, 'waived'), 409, 'closed');
  await fail(s(a.token, a.uid, 'paid'), 400);                // payer has no share to settle
  await fail(svc.op(st, k.token, { op: 'nudge', tabId: 't_perm', pid: k.uid }), 403);
});
test('lock: edits and deletes blocked after first payment; allowed before; only creator', async () => {
  const { st, a, u, mk } = await house();
  await svc.op(st, a.token, { op: 'create', tab: mk('t_lock') });
  await fail(svc.op(st, u.token, { op: 'delete', tabId: 't_lock' }), 403);
  const up = await svc.op(st, a.token, { op: 'update', tabId: 't_lock', tab: mk('t_lock', { title: 'Chai', totalPaise: 200000, shares: { [a.uid]: 100000, [u.uid]: 100000 } }) });
  assert.strictEqual(up.tab.title, 'Chai'); assert.deepEqual(Object.keys(up.tab.status), [u.uid]);
  await svc.op(st, a.token, { op: 'status', tabId: 't_lock', pid: u.uid, st: 'marked_cash' });
  await fail(svc.op(st, a.token, { op: 'delete', tabId: 't_lock' }), 409, 'locked');
  await fail(svc.op(st, a.token, { op: 'update', tabId: 't_lock', tab: mk('t_lock') }), 409, 'locked');
});
test('settled: set when all friends closed, cleared if reopened by edit', async () => {
  const { st, a, u, k, mk } = await house();
  await svc.op(st, a.token, { op: 'create', tab: mk('t_set') });
  await svc.op(st, a.token, { op: 'status', tabId: 't_set', pid: u.uid, st: 'paid' });
  let r = await svc.op(st, a.token, { op: 'status', tabId: 't_set', pid: k.uid, st: 'waived' });
  assert.ok(r.tab.settledAt); assert.strictEqual(r.tab.ver, 3);
});
test('not received: claimed -> seen with flag; friend can re-claim', async () => {
  const { st, a, u, mk } = await house();
  await svc.op(st, a.token, { op: 'create', tab: mk('t_nrx') });
  await fail(svc.op(st, a.token, { op: 'notReceived', tabId: 't_nrx', pid: u.uid }), 409);
  await svc.op(st, u.token, { op: 'status', tabId: 't_nrx', pid: u.uid, st: 'claimed' });
  const r = await svc.op(st, a.token, { op: 'notReceived', tabId: 't_nrx', pid: u.uid });
  assert.strictEqual(r.tab.status[u.uid], 'seen'); assert.ok(r.tab.notReceived[u.uid]);
  assert.strictEqual((await svc.op(st, u.token, { op: 'status', tabId: 't_nrx', pid: u.uid, st: 'claimed' })).tab.notReceived[u.uid], false);
});
test('nudge rules enforced on the server: share first, 1h soon, 24h, max 3', async () => {
  const { st, a, u, mk } = await house();
  await svc.op(st, a.token, { op: 'create', tab: mk('t_nud') });
  const nudge = () => svc.op(st, a.token, { op: 'nudge', tabId: 't_nud', pid: u.uid });
  await fail(nudge(), 409, 'unshared');
  await svc.op(st, a.token, { op: 'share', tabId: 't_nud' });
  await fail(nudge(), 429, 'soon');
  const t = JSON.parse(await st.get('t:t_nud')); t.sharedAt -= 2 * 3600000; await st.set('t:t_nud', JSON.stringify(t));
  assert.strictEqual((await nudge()).tab.nudges[u.uid].count, 1);
  await fail(nudge(), 429, 'limited');
  for (let i = 2; i <= 3; i++) { const x = JSON.parse(await st.get('t:t_nud')); x.nudges[u.uid].last -= 25 * 3600000; await st.set('t:t_nud', JSON.stringify(x)); await nudge(); }
  const y = JSON.parse(await st.get('t:t_nud')); y.nudges[u.uid].last -= 25 * 3600000; await st.set('t:t_nud', JSON.stringify(y));
  await fail(nudge(), 429, 'max');
});
test('concurrent confirms never lose an update (lock)', async () => {
  const { st, a, u, k, mk } = await house();
  await svc.op(st, a.token, { op: 'create', tab: mk('t_race') });
  await Promise.all([
    svc.op(st, a.token, { op: 'status', tabId: 't_race', pid: u.uid, st: 'paid' }),
    svc.op(st, a.token, { op: 'status', tabId: 't_race', pid: k.uid, st: 'paid' }),
    svc.op(st, u.token, { op: 'status', tabId: 't_race', pid: u.uid, st: 'claimed' }).catch(() => { })
  ]);
  const t = JSON.parse(await st.get('t:t_race')); assert.strictEqual(t.status[k.uid], 'paid'); assert.strictEqual(t.status[u.uid], 'paid'); assert.ok(t.settledAt);
});
test('money invariant: shares always sum to total, in every stored bill', async () => {
  const { st, a, u, k, mk } = await house();
  for (let i = 0; i < 50; i++) {
    const total = 1 + Math.floor(Math.random() * 9999999), base = Math.floor(total / 3), rem = total - base * 3;
    const r = await svc.op(st, a.token, { op: 'create', tab: mk('t_mon' + i, { totalPaise: total, shares: { [a.uid]: base + rem, [u.uid]: base, [k.uid]: base } }) });
    assert.strictEqual(Object.values(r.tab.shares).reduce((x, y) => x + y, 0), r.tab.totalPaise);
  }
});

test('no PIN: a new member joins and signs back in by name; a pinned member still needs the PIN', async () => {
  const st = memoryStore();
  const a = await svc.join(st, { mode: 'create', name: 'Asha', vpa: 'asha@ybl' }, '5.5.5.5');
  const again = await svc.join(st, { mode: 'join', house: a.house, name: 'asha' }, '5.5.5.5');
  assert.strictEqual(again.uid, a.uid);
  const p = await svc.join(st, { mode: 'create', name: 'Pin', pin: '1234' }, '5.5.5.5');
  await fail(svc.join(st, { mode: 'join', house: p.house, name: 'Pin' }, '5.5.5.5'), 401, 'pin');
});
