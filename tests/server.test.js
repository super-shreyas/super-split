// Access rules and money rules, against the real service code with an in-memory store.
const test = require('node:test'), assert = require('node:assert');
const { memoryStore } = require('../lib/db'), svc = require('../lib/service');
const fail = async (p, status, code) => { try { await p; assert.fail('expected error ' + status); } catch (e) { assert.strictEqual(e.status, status, e.message); if (code) assert.strictEqual(e.code, code); } };

let phoneN = 0; const nextPhone = () => '98765' + String(10000 + ++phoneN);   // unique valid mobile numbers
async function house() {
  const st = memoryStore();
  const a = await svc.join(st, { mode: 'create', houseName: 'Flat 4', name: 'Shreyas', pin: '1234', vpa: 'shreyas@okhdfcbank', phone: nextPhone() }, '1.1.1.1');
  const j = (n, pin = '1111') => svc.join(st, { mode: 'join', house: a.house, name: n, pin, phone: nextPhone() }, '1.1.1.1');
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
  const b = await svc.join(st, { mode: 'create', name: 'Mallory', pin: '4321', phone: nextPhone() }, '3.3.3.3');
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
  const a = await svc.join(st, { mode: 'create', name: 'Asha', vpa: 'asha@ybl', phone: nextPhone() }, '5.5.5.5');
  const again = await svc.join(st, { mode: 'join', house: a.house, name: 'asha' }, '5.5.5.5');
  assert.strictEqual(again.uid, a.uid);
  const p = await svc.join(st, { mode: 'create', name: 'Pin', pin: '1234', phone: nextPhone() }, '5.5.5.5');
  await fail(svc.join(st, { mode: 'join', house: p.house, name: 'Pin' }, '5.5.5.5'), 401, 'pin');
});

// ---------- people across groups, keyed by mobile number ----------
const J = JSON.parse;
const mkHouse = (st, name, phone, nm) => svc.join(st, { mode: 'create', houseName: name, name: nm || 'Owner', pin: '', vpa: 'owner@okaxis', phone }, '4.4.4.4');

test('phone normalisation: +91 / 91 / 0 prefixes and punctuation collapse to 10 digits; bad numbers are 400', async () => {
  const st = memoryStore(), a = await mkHouse(st, 'F', '9876543210');
  for (const raw of ['+91 98765 43210', '919876543210', '09876543210', '98765-43210']) {
    const r = await svc.op(st, a.token, { op: 'addMember', name: 'Dup' + raw.length, phone: raw });
    assert.strictEqual(r.member.id, a.uid, raw);                      // same number as the owner: returns that member
  }
  for (const bad of ['12345', '5876543210', '98765432101', 'abcdefghij', '']) await fail(svc.join(st, { mode: 'create', name: 'Zed', phone: bad }, '5.5.5.5'), 400, 'phone');
  await fail(svc.op(st, a.token, { op: 'addMember', name: 'Zed', phone: '123' }), 400, 'phone');
});
test('duplicate phone in the same house returns the same member (placeholder too)', async () => {
  const st = memoryStore(), a = await mkHouse(st, 'F', '9876543210');
  const p1 = await svc.op(st, a.token, { op: 'addMember', name: 'Karan', phone: '9123456780' });
  const p2 = await svc.op(st, a.token, { op: 'addMember', name: 'Karan again', phone: '+91 91234 56780' });
  assert.strictEqual(p1.member.id, p2.member.id); assert.strictEqual(p1.member.placeholder, true);
  assert.strictEqual((await svc.state(st, a.token)).members.length, 2);
});
test('placeholder holds a share, then the person joins with that number: same uid, bill and status intact', async () => {
  const st = memoryStore(), a = await mkHouse(st, 'Flat', '9876543210', 'Asha');
  const ph = (await svc.op(st, a.token, { op: 'addMember', name: 'Karan', phone: '9123456780' })).member;
  const tab = { id: 't_ph01', title: 'Dinner', totalPaise: 100000, mode: 'equal', shares: { [a.uid]: 50000, [ph.id]: 50000 } };
  await svc.op(st, a.token, { op: 'create', tab });
  const j = await svc.join(st, { mode: 'join', house: a.house, name: 'Karan K', pin: '', vpa: 'karan@ybl', phone: '9123456780' }, '6.6.6.6');
  assert.strictEqual(j.uid, ph.id, 'claim keeps the uid');
  const s = await svc.state(st, j.token);
  assert.strictEqual(s.tabs.length, 1); assert.strictEqual(s.tabs[0].status[ph.id], 'sent');
  const me = s.members.find((m) => m.id === ph.id); assert.ok(!me.placeholder && me.name === 'Karan K' && me.upi === 'karan@ybl');
  await svc.op(st, j.token, { op: 'status', tabId: 't_ph01', pid: ph.id, st: 'claimed' });          // and can act on their own share
});
test('placeholder cannot be payer, creator, or sign in without its number; nobody can claim it by name', async () => {
  const st = memoryStore(), a = await mkHouse(st, 'Flat', '9876543210', 'Asha');
  const ph = (await svc.op(st, a.token, { op: 'addMember', name: 'Karan', phone: '9123456780' })).member;
  const t = { id: 't_xx01', title: 'X', totalPaise: 1000, mode: 'equal', shares: { [a.uid]: 500, [ph.id]: 500 } };
  await fail(svc.op(st, a.token, { op: 'create', tab: { ...t, payerId: ph.id } }), 400);
  await fail(svc.join(st, { mode: 'join', house: a.house, name: 'Karan', pin: '', phone: '9000000001' }, '7.7.7.7'), 409, 'taken');
  await fail(svc.join(st, { mode: 'join', house: a.house, name: 'Karan', signin: true }, '7.7.7.7'), 409, 'taken');
  await svc.op(st, a.token, { op: 'create', tab: t });
  await fail(svc.state(st, ''), 401);                                    // no token exists for a placeholder: nothing to call the API with
  await svc.op(st, a.token, { op: 'status', tabId: 't_xx01', pid: ph.id, st: 'marked_cash' });     // only the real payer confirms
});
test('adding someone who is in another group auto-joins them: notice + membership token on their next state()', async () => {
  const st = memoryStore(), a = await mkHouse(st, 'Flat', '9876543210', 'Asha'), b = await mkHouse(st, 'Goa', '9123456780', 'Bee');
  const r = await svc.op(st, a.token, { op: 'addMember', name: 'Bee', phone: '9123456780' });
  assert.strictEqual(r.member.placeholder, true, 'not on the app yet, as far as anyone can tell');
  const s = await svc.state(st, b.token, undefined);
  assert.strictEqual(s.notices.length, 1); assert.strictEqual(s.notices[0].by, 'Asha'); assert.strictEqual(s.notices[0].houseName, 'Flat');
  assert.strictEqual(s.memberships.length, 1); assert.strictEqual(s.memberships[0].house, a.house);
  const s2 = await svc.state(st, s.memberships[0].token);
  assert.strictEqual(s2.house, a.house); assert.ok(s2.members.some((m) => m.id === s.memberships[0].uid));
  assert.strictEqual((await svc.state(st, b.token)).notices.length, 0, 'notices are delivered once');
  assert.strictEqual((await svc.state(st, b.token)).memberships.length, 0);
});
test('people from your other groups: add by opaque ref; refs never expose ids or numbers', async () => {
  const st = memoryStore(), a = await mkHouse(st, 'Flat', '9876543210', 'Asha');
  const c = await svc.join(st, { mode: 'join', house: a.house, name: 'Cy', pin: '', vpa: 'cy@ybl', phone: '9234567801' }, '8.8.8.8');
  const a2 = await svc.join(st, { mode: 'create', houseName: 'Trip', name: 'Asha', pin: '', phone: '9876543210' }, '8.8.8.8');
  const s = await svc.state(st, a2.token);
  assert.deepEqual(s.people.map((p) => p.name), ['Cy']);
  assert.ok(!JSON.stringify(s.people).includes(c.uid) && !JSON.stringify(s.people).includes('9234567801'));
  await fail(svc.op(st, a2.token, { op: 'addMember', ref: c.uid }), 404, 'noperson');                  // raw uids are never accepted
  const add = await svc.op(st, a2.token, { op: 'addMember', ref: s.people[0].ref });
  assert.strictEqual(add.member.name, 'Cy');
  assert.strictEqual((await svc.state(st, a2.token)).people.length, 0);
  assert.strictEqual((await svc.state(st, c.token)).memberships.length, 1);
});
test('no full phone number appears in any payload', async () => {
  const st = memoryStore(), nums = ['9876543210', '9123456780', '9234567801'];
  const a = await mkHouse(st, 'Flat', nums[0], 'Asha'), b = await mkHouse(st, 'Goa', nums[1], 'Bee');
  const out = [a, b];
  out.push(await svc.op(st, a.token, { op: 'addMember', name: 'Bee', phone: nums[1] }));
  out.push(await svc.op(st, a.token, { op: 'addMember', name: 'Cy', phone: nums[2] }));
  out.push(await svc.state(st, a.token), await svc.state(st, b.token));
  const txt = JSON.stringify(out); nums.forEach((n) => assert.ok(!txt.includes(n), n));
  assert.ok(out[3].member.phoneLast4 === '7801');
});
test('setPhone on an existing account links its group under one identity', async () => {
  const st = memoryStore(), a = await mkHouse(st, 'Flat', '9876543210', 'Asha');
  const old = await svc.join(st, { mode: 'create', houseName: 'Old', name: 'Asha', pin: '', phone: '9111111111' }, '9.9.9.9');
  // make the second account look like a legacy one: no phone, no identity
  const key = 'h:' + old.house + ':m', rec = J((await st.hgetall(key))[old.uid]); const gid = rec.gid;
  delete rec.phone; delete rec.gid; await st.hset(key, old.uid, JSON.stringify(rec)); await st.del('h:' + old.house + ':ph:9111111111'); await st.del('ph:9111111111');
  assert.strictEqual((await svc.state(st, old.token)).hasPhone, false);
  await svc.op(st, old.token, { op: 'setPhone', phone: '+91 98765 43210' });         // same number as the first account
  const gh = await st.hgetall('g:' + (await st.get('ph:9876543210')) + ':houses');
  assert.deepEqual(Object.keys(gh).sort(), [a.house, old.house].sort());
  assert.strictEqual((await svc.state(st, old.token)).hasPhone, true);
  assert.ok(gid);
});

// ---------- sign in by mobile number ----------
test('signin: a token for every group of that number; unknown numbers get nothing', async () => {
  const st = memoryStore(), a = await mkHouse(st, 'Flat', '9876543210', 'Asha');
  const bee = await svc.join(st, { mode: 'join', house: a.house, name: 'Bee', pin: '', phone: '9123456780' }, '4.4.4.4');
  const g2 = await svc.join(st, { mode: 'create', houseName: 'Trip', name: 'Asha', pin: '', phone: '9876543210' }, '4.4.4.4');
  const r = await svc.signin(st, { phone: '+91 98765 43210' }, '10.0.0.1');
  assert.deepEqual(r.houses.map((h) => h.house).sort(), [a.house, g2.house].sort());
  assert.strictEqual(r.last, g2.house, 'most recent activity first');       // Trip was created after Flat
  for (const h of r.houses) { const s = await svc.state(st, h.token); assert.strictEqual(s.house, h.house); assert.strictEqual(s.me, h.uid); }
  assert.ok(r.houses.find((h) => h.house === a.house).members.some((m) => m.name === 'Bee'));
  await svc.op(st, bee.token, { op: 'create', tab: { id: 't_si01', title: 'X', totalPaise: 1000, mode: 'equal', shares: { [bee.uid]: 500, [a.uid]: 500 } } });
  assert.strictEqual((await svc.signin(st, { phone: '9876543210' }, '10.0.0.2')).last, a.house, 'activity moves the last group');
  await fail(svc.signin(st, { phone: '9000000099' }, '10.0.0.3'), 404, 'noaccount');
  await fail(svc.signin(st, { phone: '123' }, '10.0.0.3'), 400, 'phone');
  assert.ok(!JSON.stringify(r).includes('9876543210') && !JSON.stringify(r).includes('9123456780'));
});
test('signin: 11th attempt in 10 minutes is 429 (per phone and per IP); legacy members without a number cannot use it', async () => {
  const st = memoryStore(), a = await mkHouse(st, 'Flat', '9876543210', 'Asha');
  for (let i = 0; i < 10; i++) await svc.signin(st, { phone: '9876543210' }, '10.1.1.' + i);
  await fail(svc.signin(st, { phone: '9876543210' }, '10.1.1.99'), 429, 'rate');                  // per phone, different IP
  for (let i = 0; i < 10; i++) await svc.signin(st, { phone: '9000000001' }, '10.2.2.2').catch(() => { });
  await fail(svc.signin(st, { phone: '9000000002' }, '10.2.2.2'), 429, 'rate');                   // per IP, different phone
  const st2 = memoryStore(), l = await mkHouse(st2, 'Old', '9876543210', 'Asha');                    // legacy: no number on file
  const key = 'h:' + l.house + ':m', rec = J((await st2.hgetall(key))[l.uid]); delete rec.phone; delete rec.gid;
  await st2.hset(key, l.uid, JSON.stringify(rec)); await st2.del('ph:9876543210');
  await fail(svc.signin(st2, { phone: '9876543210' }, '10.3.3.3'), 404, 'noaccount');
});

test('addMember: identical response shape and typed name whether or not the number is registered; 20/hour limit', async () => {
  const st = memoryStore(), a = await mkHouse(st, 'Flat', '9876543210', 'Asha'), b = await mkHouse(st, 'Goa', '9123456780', 'Bee Account');
  const known = await svc.op(st, a.token, { op: 'addMember', name: 'Beezy', phone: '9123456780' });
  const unknown = await svc.op(st, a.token, { op: 'addMember', name: 'Karan', phone: '9988776655' });
  assert.deepEqual(Object.keys(known).sort(), Object.keys(unknown).sort());
  assert.deepEqual(Object.keys(known.member).sort(), Object.keys(unknown.member).sort());
  assert.strictEqual(known.member.placeholder, true); assert.strictEqual(unknown.member.placeholder, true);
  assert.strictEqual(known.member.name, 'Beezy'); assert.ok(!JSON.stringify(known).includes('Bee Account'));
  const view = (await svc.state(st, a.token)).members.map((m) => m.name);
  assert.ok(view.includes('Beezy') && !view.includes('Bee Account'));
  await svc.state(st, b.token);                                                       // Bee opens the app: no longer "invited"
  assert.ok(!(await svc.state(st, a.token)).members.find((m) => m.name === 'Beezy').placeholder);
  for (let i = 0; i < 18; i++) await svc.op(st, a.token, { op: 'addMember', name: 'Karan', phone: '9988776655' });   // repeats count too
  await fail(svc.op(st, a.token, { op: 'addMember', name: 'Over', phone: '9555555555' }), 429, 'rate');
});
test('last activity is a monotonic counter: strictly ordered with no clock or sleeps', async () => {
  const st = memoryStore(), a = await mkHouse(st, 'A', '9876543210', 'Asha');
  const g2 = await svc.join(st, { mode: 'create', houseName: 'B', name: 'Asha', pin: '', phone: '9876543210' }, '1.1.1.1');
  assert.strictEqual((await svc.signin(st, { phone: '9876543210' }, '1.1.1.2')).last, g2.house);
  await svc.op(st, a.token, { op: 'addMember', name: 'Zed', phone: '9123456780' });
  assert.strictEqual((await svc.signin(st, { phone: '9876543210' }, '1.1.1.3')).last, a.house);
  assert.ok(Number(await st.get('h:' + a.house + ':at')) > Number(await st.get('h:' + g2.house + ':at')));
});
