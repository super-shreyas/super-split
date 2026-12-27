// Two phones, one server: the client sync layer against the real service code (in-memory store, fake fetch).
const test = require('node:test'), assert = require('node:assert');
const load = require('./harness');
const { memoryStore } = require('../lib/db'), svc = require('../lib/service');

let phoneN = 0; const nextPhone = () => '97654' + String(10000 + ++phoneN);
const tick = async (n = 12) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };
function net(store) {
  let down = false;
  const f = async (path, o) => {
    if (down) throw new TypeError('network');
    const [p, q] = path.split('?'); const body = o.body ? JSON.parse(o.body) : {}; const tok = String((o.headers || {}).Authorization || '').replace('Bearer ', '');
    let out, status = 200;
    try { out = p === '/api/join' ? await svc.join(store, body, '9.9.9.9') : p === '/api/signin' ? await svc.signin(store, body, '9.9.9.9') : p === '/api/state' ? await svc.state(store, tok, q ? q.split('=')[1] : undefined) : await svc.op(store, tok, body); }
    catch (e) { status = e.status || 500; out = { error: e.message, code: e.code }; }
    return { ok: status < 400, status, json: async () => JSON.parse(JSON.stringify(out)) };
  };
  f.setDown = (v) => { down = v; };
  return f;
}
async function phone(store, form) {
  const f = net(store), h = load({ fetch: f }), { SS } = h; SS.sync.__store = store;
  SS.state.joinForm = { err: '', busy: false, ...(form.mode !== 'signin' && !form.phone ? { phone: nextPhone() } : {}), ...form };
  SS.state.route = { name: 'join', params: {} };
  SS.act.joinSubmit(); await tick();
  return { ...h, f, S: SS.state, poll: async () => { await SS.sync.poll(true); await tick(); } };
}
async function flat() {
  const st = memoryStore();
  const a = await phone(st, { mode: 'create', houseName: 'Flat', name: 'Shreyas', pin: '1234', vpa: 'shreyas@okhdfcbank' });
  const code = a.S.house.code;
  const u = await phone(st, { mode: 'join', house: code, name: 'Utsav', pin: '1111', vpa: 'utsav@okicici' });
  await a.poll();
  return { st, a, u, code };
}
const newSplit = (p, amount, note) => { const { SS, S } = p; SS.act.newSplit(); S.draft.amountStr = amount; S.draft.note = note; SS.act.createSplit(); };

test('join screen validates before calling the server; bad PIN shows a message', async () => {
  const st = memoryStore(), p = await phone(st, { mode: 'create', houseName: 'F', name: 'A', pin: '12', vpa: 'bad' });
  assert.ok(p.S.joinForm.err && !p.SS.sync.on);
  const ok = await phone(st, { mode: 'create', houseName: 'F', name: 'Asha', pin: '1234', vpa: 'asha@okaxis' });
  assert.ok(ok.SS.sync.on && ok.S.route.name === 'home' && /^[A-Z0-9]{6}$/.test(ok.S.house.code));
  const wrong = await phone(st, { mode: 'join', house: ok.S.house.code, name: 'Asha', pin: '9999', vpa: 'asha@okaxis' });
  assert.strictEqual(wrong.S.joinForm.err, 'Wrong PIN for that name.'); assert.ok(!wrong.SS.sync.on);
  const nohouse = await phone(st, { mode: 'join', house: 'ZZZZZZ', name: 'Bob', pin: '1234', vpa: 'bob@okaxis' });
  assert.ok(/couldn't find/i.test(nohouse.S.joinForm.err));
});
test('flatmates appear as friends; new split defaults to the whole flat', async () => {
  const { a, u } = await flat();
  assert.deepEqual(a.SS.sync.members.map((m) => m.name).sort(), ['Shreyas', 'Utsav']);
  a.SS.act.newSplit(); assert.strictEqual(a.S.draft.squad.length, 2); assert.strictEqual(a.S.draft.squad[0], 'you');
  assert.ok(a.SS.screens.friends !== undefined);
});
test('LIVE: a split created on one phone shows up on the other, and the money loop closes', async () => {
  const { a, u } = await flat(), M = a.SS.money;
  newSplit(a, '600', 'Chai'); await tick(30);
  const mine = a.S.tabs[0]; assert.strictEqual(mine.totalPaise, 60000); assert.strictEqual(mine.payerId, 'you');
  assert.deepEqual(Object.values(mine.shares).sort(), [30000, 30000]);
  await u.poll();
  const theirs = u.S.tabs[0]; assert.ok(theirs, 'Utsav sees the bill'); assert.strictEqual(theirs.payerId !== 'you', true); assert.strictEqual(theirs.shares.you, 30000); assert.ok(theirs.remote);
  assert.ok(u.SS.oweTabs().length === 1 && u.SS.nameOf(theirs.payerId) === 'Shreyas');
  assert.ok(/ sent you /.test(String((u.S.toast || {}).text)), 'toast on new bill');
  // Utsav opens the pass and pays through a UPI app
  u.SS.act.openOwe({ id: theirs.id }); await tick();
  u.SS.act.payStart(); assert.strictEqual(u.S.sheet.type, 'payapp');
  u.SS.act.payOpened(); await tick(30); assert.strictEqual(u.S.tabs[0].status.you, 'paying');
  await a.poll(); assert.strictEqual(a.S.tabs[0].status[Object.keys(a.S.tabs[0].status)[0]], 'paying');
  u.SS.act.friendClaim(); await tick(30);
  await a.poll(); const pid = Object.keys(a.S.tabs[0].status)[0];
  assert.strictEqual(a.S.tabs[0].status[pid], 'claimed'); assert.ok(/says they paid/.test(a.S.toast.text));
  // not received, then re-claim, then confirm
  a.SS.act.notReceived({ id: a.S.tabs[0].id, pid }); await tick(30);
  await u.poll(); assert.strictEqual(u.S.tabs[0].status.you, 'seen'); assert.ok(u.S.tabs[0].notReceived.you);
  u.SS.act.openOwe({ id: u.S.tabs[0].id }); u.SS.act.payStart(); u.SS.act.payOpened(); u.SS.act.friendClaim(); await tick(40);
  a.SS.act.confirmReceived({ id: a.S.tabs[0].id, pid }); await tick(40);
  assert.ok(M.isSettled(a.S.tabs[0]) && a.S.tabs[0].settledAt);
  await u.poll(); assert.ok(M.PAID[u.S.tabs[0].status.you]); assert.ok(/confirmed your payment/.test(u.S.toast.text));
});
test('server rules reach the UI: friend cannot confirm their own payment; locked bill cannot be deleted', async () => {
  const { a, u } = await flat();
  newSplit(a, '100', 'Snacks'); await tick(30); await u.poll();
  const t = u.S.tabs[0]; u.SS.setStatus(t, 'you', 'paid', 'creator'); await tick(30);
  await u.poll(); assert.strictEqual(u.S.tabs[0].status.you, 'sent', 'server refused; client resynced');
  await a.poll(); const mine = a.S.tabs[0], pid = Object.keys(mine.status)[0];
  a.SS.act.confirmReceived({ id: mine.id, pid }); await tick(30);
  a.SS.act.deleteDo({ id: mine.id }); await tick(30); await a.poll();
  assert.strictEqual(a.S.tabs.length, 1, 'delete refused after payment and bill restored');
});
test('nudge: server enforces the rules and the friend is told', async () => {
  const { a, u } = await flat();
  newSplit(a, '300', 'Gas'); await tick(30); await u.poll();
  let mine = a.S.tabs[0]; const pid = Object.keys(mine.status)[0];
  assert.strictEqual(a.SS.nudgeInfo(mine, pid).reason, 'soon', 'client mirrors the 1h rule');
  a.SS.doNudge(mine, pid); await tick(30);               // forced past the client check: the server must refuse it
  await a.poll(); mine = a.S.tabs[0];
  assert.ok(!mine.nudges[pid] || mine.nudges[pid].count === 0, 'server refused nudge inside the first hour');
  const raw = JSON.parse(await st0(a, mine.id)); raw.sharedAt -= 2 * 3600000; await put(a, mine.id, raw);
  a.SS.doNudge(mine, pid); await tick(30); await u.poll();
  assert.strictEqual(u.S.tabs[0].nudges.you.count, 1); assert.ok(/nudged you/.test(u.S.toast.text));
});
const st0 = async (p, id) => p.SS.sync.__store.get('t:' + id), put = async (p, id, o) => p.SS.sync.__store.set('t:' + id, JSON.stringify(o));
test('offline: actions queue and flush when the network returns; no duplicate bills', async () => {
  const { a, u } = await flat();
  a.f.setDown(true); newSplit(a, '250', 'Dinner'); await tick(30);
  assert.strictEqual(a.S.tabs.length, 1, 'visible locally'); assert.ok(a.SS.sync.queue.length >= 1);
  a.f.setDown(false); await a.poll(); await a.poll(); await tick();
  assert.strictEqual(a.SS.sync.queue.length, 0); assert.strictEqual(a.S.tabs.length, 1);
  await u.poll(); assert.strictEqual(u.S.tabs.length, 1);
});
test('session survives reload; logout clears it', async () => {
  const { a, st } = await flat();
  assert.ok(a.store['super.split.session']);
  const again = load({ fetch: net(st) }); Object.assign(again.store, a.store); assert.ok(again.SS.sync.loadSession()); assert.strictEqual(again.SS.sync.session.uid, a.SS.sync.session.uid);
  a.SS.act.syncLogout(); assert.ok(!a.store['super.split.session'] && a.S.route.name === 'join' && a.S.tabs.length === 0 && !a.SS.sync.on);
});
test('revoked or expired token: next poll lands on the sign-in screen', async () => {
  const { a, st } = await flat();
  await st.del('tok:' + a.SS.sync.session.token);
  await a.SS.sync.poll(true); await tick();
  assert.strictEqual(a.S.route.name, 'join'); assert.ok(!a.SS.sync.on); assert.ok(!a.store['super.split.session']);
});

test('join screen renders and every control has a handler', async () => {
  const p = await phone(memoryStore(), { mode: 'join', house: '', name: '', pin: '', vpa: '' });
  for (const mode of ['join', 'create']) {
    p.S.joinForm.mode = mode; const html = p.SS.screens.join();
    for (const m of html.matchAll(/data-a="([^"]+)"/g)) assert.ok(p.SS.act[m[1]], m[1]);
    for (const m of html.matchAll(/data-input="([^"]+)"/g)) assert.ok(p.SS.input[m[1]], m[1]);
    assert.ok(!/undefined|NaN/.test(html));
  }
});
test('house invite link prefills the join form', () => {
  const { SS } = load(); assert.strictEqual(SS.link.houseFromHash('#/j/abc234'), 'ABC234'); assert.strictEqual(SS.link.houseFromHash('#/j/ab'), null);
});

test('home: a solo user joins another house by code and lands in it', async () => {
  const st = memoryStore();
  const host = await phone(st, { mode: 'create', houseName: 'Flat', name: 'Shreyas', pin: '1234', vpa: 'shreyas@okhdfcbank' });
  const me = await phone(st, { mode: 'create', houseName: "Utsav's group", name: 'Utsav', pin: '4321', vpa: 'utsav@ybl' });
  const solo = me.S.house.code;
  me.SS.act.openJoinHouse(); me.SS.input.jhCode(host.S.house.code); 
  me.SS.act.joinHouseSubmit(); await tick();
  assert.notStrictEqual(me.S.house.code, solo);
  assert.strictEqual(me.S.house.code, host.S.house.code);
  assert.strictEqual(me.S.sheet, null);
  assert.ok(me.SS.screens.home().includes('My groups'));
  me.SS.act.openJoinHouse(); assert.ok(me.SS.sheets.render().includes('Join a group'));
});

test('sign in: existing name works without a UPI ID; unknown name is refused and offers Join as new', async () => {
  const st = memoryStore(), a = await phone(st, { mode: 'create', houseName: 'F', name: 'Asha', pin: '', vpa: 'asha@okaxis' });
  const code = a.S.house.code;
  const ok = await phone(st, { mode: 'signin', house: code, name: 'Asha', pin: '', vpa: '' });
  assert.ok(ok.SS.sync.on && ok.S.route.name === 'home' && ok.S.user.vpa === 'asha@okaxis');
  const no = await phone(st, { mode: 'signin', house: code, name: 'Ashaa', pin: '', vpa: '' });
  assert.ok(!no.SS.sync.on && no.S.joinForm.errCode === 'noname' && /couldn't find that name/i.test(no.S.joinForm.err));
  assert.ok(/data-a="joinAsNew"/.test(no.SS.screens.join()));
  assert.strictEqual((await svc.join(st, { mode: 'join', house: code, name: 'Ashaa', vpa: 'ashaa@okaxis', phone: nextPhone() }, '9.9.9.9')).members.length, 2); // joining as new still works
  no.SS.act.joinAsNew(); assert.strictEqual(no.S.joinForm.mode, 'join');
});

test('create group: becomes the active group, remembered, tabs reset; empty name refused', async () => {
  const st = memoryStore(), p = await phone(st, { mode: 'create', houseName: 'Flat', name: 'Asha', pin: '', vpa: 'asha@okaxis' });
  const first = p.S.house.code;
  p.SS.act.openCreateGroup(); p.SS.input.cgName('x'); p.SS.act.createGroupSubmit();
  assert.ok(p.S.createGroup.err && p.S.house.code === first);
  p.SS.input.cgName('Goa trip'); p.SS.act.createGroupSubmit(); await tick();
  assert.ok(p.S.house.code !== first && p.S.house.name === 'Goa trip' && p.S.sheet === null && p.SS.sync.houses().length === 2);
  assert.ok(p.SS.screens.home().includes('Goa trip') && p.SS.screens.home().includes('Asha&#39;s group'));
  assert.ok(p.SS.act.openGroupRow({ h: first }) === undefined && p.S.house.code === first && p.S.route.name === 'group');
});

// ---------- people across groups (client) ----------
test('onboarding asks for a mobile number: UPI digits mirror into it until typed over; bad number refused', async () => {
  const h = load(), { SS } = h, S = SS.state;
  S.joinForm = { mode: 'create', name: 'Asha', pin: '', house: '', houseName: '', vpa: '', vpaMode: 'phone', vpaLocal: '', vpaHandle: 'ybl', vpaOther: '', phone: '', err: '', busy: false };
  assert.ok(/Mobile number/.test(SS.screens.join()) && /inputmode="numeric"/.test(SS.screens.join()) && !/maxlength="10"/.test(SS.screens.join()));
  SS.input.jfVpaLocal('9876543210'); assert.strictEqual(S.joinForm.phone, '9876543210');
  SS.input.jfPhone('9123456780'); SS.input.jfVpaLocal('9876543211'); assert.strictEqual(S.joinForm.phone, '9123456780', 'typed phone is not overwritten');
  S.joinForm.phone = '12345'; SS.act.joinSubmit(); assert.strictEqual(S.joinForm.err, 'Enter a 10-digit mobile number.');
  S.joinForm.mode = 'signin'; assert.ok(!/id="jf-phone"/.test(SS.screens.join()), 'sign in does not ask for it');
});
test('add by number + from your other groups: invited badge, auto-join notice, membership remembered', async () => {
  const st = memoryStore();
  const a = await phone(st, { mode: 'create', houseName: 'Flat', name: 'Asha', pin: '', vpa: 'asha@okaxis', phone: '9876543210' });
  const b = await phone(st, { mode: 'create', houseName: 'Goa', name: 'Bee', pin: '', vpa: 'bee@okaxis', phone: '9123456780' });
  a.SS.state.draft = a.SS.newDraft(); a.SS.state.route = { name: 'friends', params: {} };
  let html = a.SS.screens.friends();
  assert.ok(/Add by number/.test(html) && /In this group/.test(html));
  // a stranger: placeholder, shown as Invited with a WhatsApp invite
  a.SS.input.abName('Karan'); a.SS.input.abPhone('+91 99887 76655'); assert.strictEqual(a.S.addByNum.phone, '9988776655');
  a.SS.act.addByNumber(); await tick();
  html = a.SS.screens.friends();
  assert.ok(/Invited/.test(html) && /Invite on WhatsApp/.test(html) && !html.includes('9988776655'));
  assert.ok(a.S.draft.squad.length === 2, 'added person is selected for the split');
  // someone already on super.split in another group: auto-joined, they are told
  a.S.addByNum = { name: 'Bee', phone: '9123456780', err: '', busy: false }; a.SS.act.addByNumber(); await tick();
  await b.poll();
  assert.ok(b.SS.sync.houses().some((x) => x.house === a.S.house.code), 'membership token stored');
  assert.ok(/added you to/.test(b.S.toast && b.S.toast.text) && /Asha/.test(b.S.toast.text));
  b.SS.act.switchHouse({ h: a.S.house.code }); await tick(); assert.strictEqual(b.S.house.code, a.S.house.code);
});
test('from your other groups: tap adds them to this group', async () => {
  const st = memoryStore();
  const a = await phone(st, { mode: 'create', houseName: 'Flat', name: 'Asha', pin: '', vpa: 'asha@okaxis', phone: '9876543210' });
  const c = await phone(st, { mode: 'join', house: a.S.house.code, name: 'Cy', pin: '', vpa: 'cy@ybl', phone: '9234567801' });
  a.SS.sync.createGroup('Trip'); await tick(); await a.poll();
  assert.strictEqual(a.S.house.name, 'Trip');
  assert.deepEqual(a.SS.sync.people.map((p) => p.name), ['Cy']);
  a.SS.state.draft = a.SS.newDraft(); a.SS.state.route = { name: 'friends', params: {} };
  assert.ok(/From your other groups/.test(a.SS.screens.friends()));
  a.SS.act.addPerson({ ref: a.SS.sync.people[0].ref }); await tick(); await a.poll();
  assert.ok(a.SS.sync.members.some((m) => m.name === 'Cy'));
  assert.ok(!/From your other groups/.test(a.SS.screens.friends()));
});
test('older account with no number gets a one-time prompt; saving it links the account', async () => {
  const st = memoryStore();
  const a = await phone(st, { mode: 'create', houseName: 'Flat', name: 'Asha', pin: '', vpa: 'asha@okaxis', phone: '9876543210' });
  const key = 'h:' + a.S.house.code + ':m', rec = JSON.parse((await st.hgetall(key))[a.SS.sync.me()]);
  delete rec.phone; delete rec.gid; await st.hset(key, a.SS.sync.me(), JSON.stringify(rec));
  await a.poll();
  assert.strictEqual(a.S.sheet && a.S.sheet.type, 'phone'); assert.ok(/Add your mobile number/.test(a.SS.sheets.render()));
  a.SS.input.pfPhone('12'); a.SS.act.phoneSubmit(); assert.strictEqual(a.S.phoneForm.err, 'Enter a 10-digit mobile number.');
  a.SS.input.pfPhone('9876543210'); a.SS.act.phoneSubmit(); await tick();
  assert.strictEqual(a.S.sheet, null); assert.strictEqual(a.S.user.phone, '9876543210'); assert.ok(a.SS.sync.hasPhone);
});

// ---------- sign in by mobile number (client) ----------
test('PWA with empty storage: mobile number alone signs in and shows every group; errors keep a Get started link', async () => {
  const st = memoryStore();
  const a = await phone(st, { mode: 'create', houseName: 'Flat', name: 'Asha', pin: '', vpa: 'asha@okaxis', phone: '9876543210' });
  await a.SS.sync.createGroup('Trip'); await tick();
  const fresh = load({ fetch: net(st) });                               // new device: empty localStorage, no session
  fresh.SS.state.joinForm = { mode: 'phone', name: '', phone: '', err: '', busy: false }; fresh.SS.state.route = { name: 'join', params: {} };
  const html = fresh.SS.screens.join();
  assert.ok(/Welcome back/.test(html) && /id="jf-phone"/.test(html) && /enterkeyhint="go"/.test(html));
  assert.ok(!/jf-house|jf-name|jf-vpa|handle-chip|optional/i.test(html), 'only the mobile number field');
  assert.ok(/Sign in with a group code/.test(html) && /New here\? Get started/.test(html));
  fresh.SS.input.jfPhone('12'); fresh.SS.act.joinSubmit(); assert.strictEqual(fresh.SS.state.joinForm.err, 'Enter a 10-digit mobile number.');
  fresh.SS.input.jfPhone('9000000077'); fresh.SS.act.joinSubmit(); await tick();
  assert.strictEqual(fresh.SS.state.joinForm.errCode, 'noaccount'); assert.ok(/No account for this number/.test(fresh.SS.state.joinForm.err));
  assert.ok(/data-m="create">Get started</.test(fresh.SS.screens.join()));
  fresh.SS.input.jfPhone('9876543210'); fresh.SS.act.joinSubmit(); await tick();
  const S = fresh.SS.state;
  assert.ok(fresh.SS.sync.on && S.route.name === 'home' && S.house.name === 'Trip');
  assert.strictEqual(fresh.SS.sync.houses().length, 2);
  assert.ok(/Welcome back, Asha/.test(S.toast.text));
  const other = fresh.SS.sync.houses().filter((h) => h.house !== S.house.code)[0];
  fresh.SS.act.switchHouse({ h: other.house }); await tick();
  assert.strictEqual(S.house.code, other.house); assert.ok(S.house.name !== 'Trip');
  assert.ok(/data-m="phone"/.test((() => { const x = load(); x.SS.state.joinForm = { mode: 'create', name: '', phone: '', vpa: '', vpaMode: 'phone', err: '', busy: false }; return x.SS.screens.join(); })()), 'welcome screen links to phone sign-in');
});

// ---------- pay screen when the payee has no UPI ID yet; phone inputs have no maxlength ----------
test('payee who has not opened the app: pay screen says so and Pay/UPI buttons are disabled', async () => {
  const st = memoryStore();
  const a = await phone(st, { mode: 'create', houseName: 'Flat', name: 'Asha', pin: '', vpa: 'asha@okaxis', phone: '9876543210' });
  const b = await phone(st, { mode: 'create', houseName: 'Goa', name: 'Bee', pin: '', vpa: 'bee@okaxis', phone: '9123456780' });
  await a.SS.sync.addMember({ name: 'Beezy', phone: '9123456780' });   // auto-joined, Bee has not polled yet
  // Bee's view of Asha's group (via the membership token) once Bee has opened the app is fine; here: Asha's friend owes the pending member
  const pend = a.SS.sync.members.find((m) => m.name === 'Beezy');
  assert.ok(pend && pend.placeholder && !pend.upi);
  const c = await phone(st, { mode: 'join', house: a.S.house.code, name: 'Cy', pin: '', vpa: 'cy@ybl', phone: '9234567801' });
  // a bill paid by a payer with no UPI: build it locally the way the server would show it
  const S = c.SS.state; c.SS.sync.members = [{ id: 'u_pend', name: 'Beezy', upi: '', placeholder: true }];
  c.SS.PEOPLE.u_pend = { name: 'Beezy', upi: '', placeholder: true };
  S.tabs = [{ id: 't_w1', title: 'Dinner', note: 'Dinner', totalPaise: 20000, payerId: 'u_pend', mode: 'equal', shares: { u_pend: 10000, you: 10000 }, status: { you: 'sent' }, paidAt: {}, paidSource: {}, claimedAt: {}, passCodes: { you: 'ABCD' }, nudges: {}, notReceived: {}, createdAt: 1, remote: true }];
  c.SS.act.openOwe({ id: 't_w1' });
  const html = c.SS.screens.pass(S.route.params || {});
  assert.ok(/Waiting for Beezy to open super.split/.test(html), 'message shown');
  assert.ok(/<button class="btn-cta" disabled>Pay/.test(html) && !/data-a="payStart"/.test(html) && !/Copy UPI ID/.test(html), 'no way to start paying');
  c.SS.act.payStart(); assert.strictEqual(S.sheet, null); assert.strictEqual(S.pass.step, 'default');
  S.sheet = { type: 'payapp' }; assert.ok(!/href=/.test(c.SS.sheets.render()) && /Waiting for Beezy/.test(c.SS.sheets.render()));
  c.SS.PEOPLE.u_pend.upi = 'beezy@okaxis'; S.sheet = null;                      // once they open the app and have a UPI ID, paying works
  assert.ok(/data-a="payStart"/.test(c.SS.screens.pass(S.route.params || {})));
});
test('phone inputs: no maxlength; typed or pasted +91 / 91 / 0 numbers are cleaned to 10 digits', async () => {
  const h = load(), { SS } = h, S = SS.state;
  S.joinForm = { mode: 'create', name: 'A', pin: '', house: '', houseName: '', vpa: '', vpaMode: 'phone', vpaLocal: '', vpaHandle: 'ybl', vpaOther: '', phone: '', err: '', busy: false };
  assert.ok(!/maxlength="10"/.test(SS.screens.join()));
  assert.strictEqual(SS.input.jfPhone('+91 98765 43210'), '9876543210');
  assert.strictEqual(SS.input.jfPhone('098765 43210'), '9876543210');
  assert.strictEqual(SS.input.jfPhone('98765432101234'), '9876543210');
  assert.strictEqual(SS.input.jfVpaLocal('+919876543211'), '9876543211');          // the UPI box in mobile mode is a phone input too
  assert.strictEqual(SS.input.pfPhone('919876543210'), '9876543210');
  S.addByNum = { name: '', phone: '', err: '', busy: false };
  assert.strictEqual(SS.input.abPhone('+91-98765-43210'), '9876543210');
  S.draft = SS.newDraft(); S.route = { name: 'friends', params: {} }; SS.sync.on = true; S.house = { code: 'ABC234', name: 'F' }; SS.sync.members = [];
  assert.ok(/id="ab-phone"/.test(SS.screens.friends()) && !/maxlength="10"/.test(SS.screens.friends()));
  S.phoneForm = { phone: '', err: '', busy: false }; S.sheet = { type: 'phone' }; assert.ok(!/maxlength="10"/.test(SS.sheets.render()));
});
