/* Server logic. Pure: takes a store, returns plain objects, throws HttpError. Every rule lives here. */
const crypto = require('crypto');
const MAX = 10000000, HOUR = 3600000, DAY = 86400000;
const CLOSED = { paid: 1, marked_cash: 1, marked_upi: 1, waived: 1 };
const PAID = { paid: 1, marked_cash: 1, marked_upi: 1 };
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const VPA = /^[a-zA-Z0-9.\-_]{2,64}@[a-zA-Z][a-zA-Z0-9]{1,30}$/;
const MODES = { equal: 1, exact: 1, percent: 1 };
const MAX_MEMBERS = 12, MAX_TABS = 300;

class HttpError extends Error { constructor(status, msg, code) { super(msg); this.status = status; this.code = code || ''; } }
const bad = (m, c) => new HttpError(400, m, c);
const clean = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n);
const rcode = (n) => { const b = crypto.randomBytes(n); let s = ''; for (let i = 0; i < n; i++) s += ALPHA[b[i] % 32]; return s; };
const hashPin = (pin, salt) => crypto.scryptSync(pin, salt, 32).toString('hex');
const same = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const J = (s) => (s ? JSON.parse(s) : null);

async function limit(store, key, max, ttl) { if ((await store.incr(key, ttl)) > max) throw new HttpError(429, 'Too many tries. Wait a few minutes.', 'rate'); }

// Phone numbers: digits only, drop +91 / 91 / 0, 10 digits starting 6-9. Full numbers never leave the server.
function normPhone(raw) {
  let d = String(raw == null ? '' : raw).replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  if (!/^[6-9]\d{9}$/.test(d)) throw bad('Enter a 10-digit mobile number.', 'phone');
  return d;
}
function pub(uid, m) {
  const o = { id: uid, name: m.name, upi: m.vpa || '' };
  if (m.placeholder || m.pending) o.placeholder = true;   // "Invited": not on the app yet. Registered-but-not-opened looks the same, so adding a number reveals nothing.
  if (m.phone) o.phoneLast4 = m.phone.slice(-4);
  return o;
}
// Global identity: one gid per mobile number; g:{gid}:houses maps house -> uid in that house.
async function gidFor(store, phone) {
  let gid = await store.get('ph:' + phone);
  if (gid) return gid;
  gid = 'g_' + rcode(10);
  if (!(await store.setnx('ph:' + phone, gid))) return store.get('ph:' + phone);
  await store.set('g:' + gid, JSON.stringify({ phone }));
  return gid;
}
async function register(store, house, uid, rec) {   // index a member by phone and record the membership under their gid
  rec.gid = await gidFor(store, rec.phone);
  await store.set('h:' + house + ':ph:' + rec.phone, uid);
  await store.hset('g:' + rec.gid + ':houses', house, uid);
}
async function putMember(store, house, uid, rec) { await store.hset('h:' + house + ':m', uid, JSON.stringify(rec)); }
async function members(store, house) {
  const h = await store.hgetall('h:' + house + ':m'); const out = {};
  Object.keys(h).forEach((u) => { out[u] = J(h[u]); }); return out;
}

async function join(store, b, ip) {
  await limit(store, 'rl:ip:' + ip, 60, 900);
  const mode = b.mode === 'create' ? 'create' : 'join';
  const name = clean(b.name, 20), pin = String(b.pin || ''), vpa = clean(b.vpa, 64);
  if (name.length < 2) throw bad('Enter your name (2+ letters).');
  if (pin && !/^\d{4}$/.test(pin)) throw bad('PIN must be 4 digits.');
  if (vpa && !VPA.test(vpa)) throw bad('That UPI ID looks wrong.');
  const phone = b.phone ? normPhone(b.phone) : '';
  if (mode === 'create' && !phone) throw bad('Enter a 10-digit mobile number.', 'phone');
  let house;
  if (mode === 'create') {
    const hname = clean(b.houseName, 30) || 'Our group';
    for (let i = 0; i < 5; i++) { const c = rcode(6); if (await store.setnx('h:' + c, JSON.stringify({ name: hname, createdAt: Date.now() }))) { house = c; break; } }
    if (!house) throw new HttpError(500, 'Try again.');
  } else {
    house = clean(b.house, 8).toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(house) || !(await store.get('h:' + house))) throw new HttpError(404, "We couldn't find that group. Check the code and try again.", 'nohouse');
  }
  const meta = J(await store.get('h:' + house));
  const nkey = 'h:' + house + ':n:' + name.toLowerCase();
  await limit(store, 'rl:login:' + nkey, 10, 900);
  if (phone) await limit(store, 'rl:loginph:' + house + ':' + phone, 10, 900);
  const byName = await store.get(nkey), byPhone = phone ? await store.get('h:' + house + ':ph:' + phone) : null;
  if (byName && byPhone && byName !== byPhone) throw new HttpError(409, 'That name or number already belongs to someone else in this group.', 'taken');
  let uid = byName || byPhone, rec;
  const ms0 = uid ? await store.hgetall('h:' + house + ':m') : {};
  if (uid) rec = J(ms0[uid]);
  if (uid && rec && rec.placeholder) {
    // Claim an invited spot: same uid, so every bill already assigned to it stays attached.
    if (!phone || rec.phone !== phone) throw new HttpError(409, 'That name is already taken in this group.', 'taken');
    if (name.toLowerCase() !== rec.name.toLowerCase()) {
      if (!(await store.setnx(nkey, uid))) throw new HttpError(409, 'That name is already taken in this group.', 'taken');
      await store.del('h:' + house + ':n:' + rec.name.toLowerCase());
    }
    const salt = pin ? crypto.randomBytes(8).toString('hex') : '';
    rec = { ...rec, name, vpa, salt, hash: pin ? hashPin(pin, salt) : '' }; delete rec.placeholder;
    await register(store, house, uid, rec); await putMember(store, house, uid, rec); await bump(store, house);
  } else if (uid && rec) {
    if (rec.hash && !same(hashPin(pin, rec.salt), rec.hash)) throw new HttpError(401, 'Wrong PIN for that name.', 'pin');
    let dirty = false;
    if (vpa && vpa !== rec.vpa) { rec.vpa = vpa; dirty = true; }
    if (phone && !rec.phone) { rec.phone = phone; await register(store, house, uid, rec); dirty = true; }
    if (dirty) await putMember(store, house, uid, rec);
  } else {
    if (b.signin) throw new HttpError(404, "We couldn't find that name in this group. Check the spelling or join as new.", 'noname');
    if (!phone) throw bad('Enter a 10-digit mobile number.', 'phone');
    if (Object.keys(await members(store, house)).length >= MAX_MEMBERS) throw bad('This group is full.');
    uid = 'u_' + rcode(8);
    if (!(await store.setnx(nkey, uid))) throw new HttpError(409, 'That name was just taken.');
    const salt = pin ? crypto.randomBytes(8).toString('hex') : '';
    rec = { name, vpa, salt, hash: pin ? hashPin(pin, salt) : '', createdAt: Date.now(), phone };
    await register(store, house, uid, rec); await putMember(store, house, uid, rec); await bump(store, house);
  }
  const token = crypto.randomBytes(24).toString('hex');
  await store.set('tok:' + token, JSON.stringify({ h: house, u: uid }), { ex: 180 * 86400 });
  const ms = await members(store, house);
  return { token, uid, house, houseName: meta.name, name: rec.name, vpa: rec.vpa || '', hasPhone: !!rec.phone, members: Object.keys(ms).map((u) => pub(u, ms[u])) };
}

// Sign in with a mobile number: a fresh token for every group that number belongs to. Only what state() already shows.
async function signin(store, b, ip) {
  await limit(store, 'rl:si:ip:' + ip, 10, 600);
  const phone = normPhone(b.phone);
  await limit(store, 'rl:si:ph:' + phone, 10, 600);
  const gid = await store.get('ph:' + phone);
  if (!gid) throw new HttpError(404, 'No account for this number. Get started instead.', 'noaccount');
  const mine = await store.hgetall('g:' + gid + ':houses'), houses = [];
  for (const house of Object.keys(mine).slice(0, 12)) {
    const meta = J(await store.get('h:' + house)), ms = await members(store, house), rec = ms[mine[house]];
    if (!meta || !rec || rec.placeholder) continue;
    const token = crypto.randomBytes(24).toString('hex');
    await store.set('tok:' + token, JSON.stringify({ h: house, u: mine[house] }), { ex: 180 * 86400 });
    const at = Number(await store.get('h:' + house + ':at')) || 0;
    houses.push({ house, houseName: meta.name, uid: mine[house], token, name: rec.name, vpa: rec.vpa || '', at, members: Object.keys(ms).map((x) => pub(x, ms[x])) });
  }
  if (!houses.length) throw new HttpError(404, 'No account for this number. Get started instead.', 'noaccount');
  houses.sort((a, c) => c.at - a.at);
  return { last: houses[0].house, name: houses[0].name, houses: houses.map(({ at, ...h }) => h) };
}

async function auth(store, token) {
  const t = J(token ? await store.get('tok:' + String(token).slice(0, 64)) : null);
  if (!t) throw new HttpError(401, 'Please sign in again.', 'auth');
  return { h: t.h, u: t.u };
}

const visible = (t, u) => t.payerId === u || t.createdBy === u || t.shares[u] !== undefined;
const friends = (t) => Object.keys(t.shares).filter((p) => p !== t.payerId);
const isSettled = (t) => { const f = friends(t); return f.length > 0 && f.every((p) => CLOSED[t.status[p]]); };
const isLocked = (t) => friends(t).some((p) => PAID[t.status[p]]);
const afterStatus = (t) => { if (isSettled(t)) t.settledAt = t.settledAt || Date.now(); else t.settledAt = null; };

// 'at' is a global monotonic counter, not a clock: ordering is exact and tests need no sleeps.
async function bump(store, h) { await store.incr('h:' + h + ':v'); await store.set('h:' + h + ':at', String(await store.incr('cfg:clock'))); }

// People the caller knows from their other groups. Refs are one-way hashes (never a uid, gid or phone).
async function refSalt(store) {
  let v = await store.get('cfg:refsalt');
  if (!v) { await store.setnx('cfg:refsalt', rcode(16)); v = await store.get('cfg:refsalt'); }
  return v;
}
const refOf = (salt, myGid, theirGid) => crypto.createHash('sha256').update(salt + ':' + myGid + ':' + theirGid).digest('base64url').slice(0, 22);
async function peopleFor(store, gid, house, ms) {
  const salt = await refSalt(store), inHere = new Set(Object.values(ms).map((m) => m.gid).filter(Boolean)), out = [], seen = new Set();
  const mine = await store.hgetall('g:' + gid + ':houses');
  for (const oh of Object.keys(mine).filter((x) => x !== house).slice(0, 8)) {
    const oms = await members(store, oh);
    Object.keys(oms).forEach((x) => {
      const m = oms[x];
      if (!m.gid || m.gid === gid || m.placeholder || inHere.has(m.gid) || seen.has(m.gid)) return;
      seen.add(m.gid); out.push({ name: m.name, ref: refOf(salt, gid, m.gid), gid: m.gid });
    });
  }
  return out;
}
async function inbox(store, gid) {
  const [n, p] = await store.mget(['g:' + gid + ':notices', 'g:' + gid + ':pend']);
  return { has: !!(n || p) };
}
// Hand over unseen notices and tokens for groups this person was added to, then clear them.
async function takeInbox(store, gid, rec) {
  return withLock(store, 'gn:' + gid, async () => {
    const [n, p] = await store.mget(['g:' + gid + ':notices', 'g:' + gid + ':pend']);
    const notices = J(n) || [], pend = J(p) || [], memberships = [];
    for (const x of pend) {
      const meta = J(await store.get('h:' + x.house)); if (!meta) continue;
      const hm = J((await store.hgetall('h:' + x.house + ':m'))[x.uid]); if (!hm) continue;
      delete hm.pending; if (!hm.vpa && rec.vpa) hm.vpa = rec.vpa;
      await putMember(store, x.house, x.uid, hm); await bump(store, x.house);
      const token = crypto.randomBytes(24).toString('hex');
      await store.set('tok:' + token, JSON.stringify({ h: x.house, u: x.uid }), { ex: 180 * 86400 });
      memberships.push({ house: x.house, houseName: meta.name, uid: x.uid, token });
    }
    if (n) await store.del('g:' + gid + ':notices'); if (p) await store.del('g:' + gid + ':pend');
    return { notices, memberships };
  });
}

async function state(store, token, since) {
  const { h, u } = await auth(store, token);
  const ms = await members(store, h);
  if (!ms[u]) throw new HttpError(401, 'Please sign in again.', 'auth');
  const me = ms[u], v = parseInt((await store.get('h:' + h + ':v')) || '0', 10);
  const waiting = me.gid ? (await inbox(store, me.gid)).has : false;
  if (!waiting && since !== undefined && since !== null && since !== '' && Number(since) === v) return { unchanged: true, v };
  const meta = J(await store.get('h:' + h));
  const ids = await store.smembers('h:' + h + ':tabs');
  const rows = (await store.mget(ids.map((i) => 't:' + i))).map(J).filter(Boolean).filter((t) => visible(t, u));
  rows.sort((a, b) => b.createdAt - a.createdAt);
  const out = { me: u, house: h, houseName: meta.name, members: Object.keys(ms).map((x) => pub(x, ms[x])), tabs: rows.slice(0, 150), now: Date.now(), v, hasPhone: !!me.phone, notices: [], memberships: [], people: [] };
  if (me.gid) {
    if (waiting) Object.assign(out, await takeInbox(store, me.gid, me));
    out.people = (await peopleFor(store, me.gid, h, ms)).map((x) => ({ name: x.name, ref: x.ref }));
  }
  return out;
}

function validateShares(shares, total, ms, payerId) {
  if (!shares || typeof shares !== 'object') throw bad('Bad shares.');
  const keys = Object.keys(shares);
  if (keys.length < 2 || keys.length > MAX_MEMBERS) throw bad('Pick at least one friend.');
  let sum = 0;
  keys.forEach((k) => { if (!ms[k]) throw bad('Unknown person.'); const v = shares[k]; if (!Number.isInteger(v) || v < 0 || v > MAX) throw bad('Bad amount.'); sum += v; });
  if (sum !== total) throw bad('Shares must add up to the total.');
  if (shares[payerId] === undefined) throw bad('Payer must be in the split.');
}
function validateCore(b, ms, u) {
  const total = b.totalPaise;
  if (!Number.isInteger(total) || total < 1 || total > MAX) throw bad('Amount must be between ₹0.01 and ₹1,00,000.');
  const title = clean(b.title, 40); if (!title) throw bad('Add a note.');
  const payerId = b.payerId || u; if (!ms[payerId] || ms[payerId].placeholder || ms[payerId].pending) throw bad('Unknown payer.');
  validateShares(b.shares, total, ms, payerId);
  const due = Number.isInteger(b.due) && b.due > 0 ? b.due : null;
  return { title, total, payerId, due, mode: MODES[b.mode] ? b.mode : 'equal' };
}

async function withLock(store, id, fn) {
  const key = 'lock:' + id;
  for (let i = 0; i < 20; i++) {
    if (await store.setnx(key, '1', { px: 4000 })) { try { return await fn(); } finally { await store.del(key); } }
    await new Promise((r) => setTimeout(r, 60));
  }
  throw new HttpError(503, 'Busy, try again.');
}

async function op(store, token, b) {
  const { h, u } = await auth(store, token);
  const ms = await members(store, h); if (!ms[u]) throw new HttpError(401, 'Please sign in again.', 'auth');
  const now = Date.now();
  if (b.op === 'create') {
    const x = b.tab || {};
    const id = String(x.id || '');
    if (!/^t_[A-Za-z0-9_]{3,40}$/.test(id)) throw bad('Bad id.');
    const have = J(await store.get('t:' + id));
    if (have) { if (have.createdBy === u) return { tab: have }; throw new HttpError(409, 'Exists.'); }
    if ((await store.smembers('h:' + h + ':tabs')).length >= MAX_TABS) throw bad('This group has too many bills.');
    const c = validateCore(x, ms, u);
    const status = {}, codes = {};
    Object.keys(x.shares).forEach((p) => { if (p !== c.payerId) { status[p] = 'sent'; codes[p] = rcode(4); } });
    const t = { id, house: h, createdBy: u, title: c.title, note: c.title, totalPaise: c.total, payerId: c.payerId, mode: c.mode, shares: x.shares, status, paidAt: {}, paidSource: {}, claimedAt: {}, passCodes: codes, nudges: {}, sharedAt: null, createdAt: now, due: c.due, settledAt: null, notReceived: {}, ver: 1 };
    await store.set('t:' + id, JSON.stringify(t)); await store.sadd('h:' + h + ':tabs', id); await bump(store, h);
    return { tab: t };
  }
  if (b.op === 'addMember') return addMember(store, h, u, ms, b);
  if (b.op === 'setPhone') return setPhone(store, h, u, ms, b);
  const id = String(b.tabId || '');
  if (!/^t_[A-Za-z0-9_]{3,40}$/.test(id)) throw bad('Bad id.');
  return withLock(store, id, async () => {
    const t = J(await store.get('t:' + id));
    if (!t || t.house !== h || !visible(t, u)) throw new HttpError(404, 'Bill not found.', 'gone');
    const owner = u === t.payerId || u === t.createdBy;   // may share / manage the bill
    const collector = u === t.payerId;                     // the one who receives the money confirms it
    const pid = b.pid;
    const save = async () => { t.ver = (t.ver || 0) + 1; await store.set('t:' + id, JSON.stringify(t)); await bump(store, h); return { tab: t }; };

    if (b.op === 'delete') {
      if (t.createdBy !== u) throw new HttpError(403, 'Only the creator can delete.');
      if (isLocked(t)) throw new HttpError(409, "Can't delete after someone has paid.", 'locked');
      await store.del('t:' + id); await store.srem('h:' + h + ':tabs', id); await bump(store, h); return { deleted: id };
    }
    if (b.op === 'update') {
      if (t.createdBy !== u) throw new HttpError(403, 'Only the creator can edit.');
      if (isLocked(t)) throw new HttpError(409, 'Locked after the first payment.', 'locked');
      const c = validateCore({ ...b.tab, payerId: t.payerId }, ms, u);
      t.title = c.title; t.note = c.title; t.totalPaise = c.total; t.mode = c.mode; t.due = c.due; t.shares = b.tab.shares;
      const st = {}, codes = {};
      Object.keys(t.shares).forEach((p) => { if (p !== t.payerId) { st[p] = t.status[p] || 'sent'; codes[p] = t.passCodes[p] || rcode(4); } });
      t.status = st; t.passCodes = codes; afterStatus(t);
      return save();
    }
    if (b.op === 'share') { if (!owner) throw new HttpError(403, 'Not yours.'); if (!t.sharedAt) t.sharedAt = now; return save(); }
    if (!pid || pid === t.payerId || t.shares[pid] === undefined) throw bad('Bad person.');
    const cur = t.status[pid];

    if (b.op === 'status') {
      const st = b.st;
      if (u === pid) {                                 // a friend acting on their own share
        if (CLOSED[cur]) throw new HttpError(409, 'Already closed.', 'closed');
        if (['seen', 'paying', 'claimed'].indexOf(st) === -1) throw new HttpError(403, 'Not allowed.');
        if (st === 'paying') t.notReceived[pid] = false;
        if (st === 'claimed') { t.claimedAt[pid] = now; t.notReceived[pid] = false; }
        t.status[pid] = st;
      } else if (collector) {                         // the person collecting the money
        if (['paid', 'marked_cash', 'marked_upi', 'waived'].indexOf(st) === -1) throw new HttpError(403, 'Not allowed.');
        if (CLOSED[cur]) throw new HttpError(409, 'Already closed.', 'closed');
        t.status[pid] = st; t.notReceived[pid] = false;
        if (PAID[st]) { t.paidAt[pid] = now; t.paidSource[pid] = b.source === 'callback' ? 'callback' : 'creator'; }
      } else throw new HttpError(403, 'Not allowed.');
      afterStatus(t); return save();
    }
    if (b.op === 'notReceived') {
      if (!collector) throw new HttpError(403, 'Not yours.');
      if (cur !== 'claimed') throw new HttpError(409, 'Nothing to dispute.');
      t.status[pid] = 'seen'; t.notReceived[pid] = true; afterStatus(t); return save();
    }
    if (b.op === 'nudge') {
      if (!collector) throw new HttpError(403, 'Not yours.');
      const overdue = t.due && now > t.due && (cur === 'sent' || cur === 'seen');
      if (['sent', 'seen'].indexOf(cur) === -1 && !overdue) throw new HttpError(409, 'No nudge needed.', 'na');
      const n = t.nudges[pid] || (t.nudges[pid] = { count: 0, last: 0 });
      if (!t.sharedAt) throw new HttpError(409, 'Share the requests first.', 'unshared');
      if (cur === 'sent' && now - t.sharedAt < HOUR) throw new HttpError(429, 'Give them a little longer first.', 'soon');
      if (n.count >= 3) throw new HttpError(429, 'Max 3 nudges for this bill.', 'max');
      if (n.last && now - n.last < DAY) throw new HttpError(429, 'Already nudged today.', 'limited');
      n.count++; n.last = now; return save();
    }
    throw bad('Unknown action.');
  });
}

async function addToHouse(store, h, u, ms, name, gid, phone) {   // a known person: real member, no PIN, auto-joined
  const nkey = 'h:' + h + ':n:' + name.toLowerCase(), uid = 'u_' + rcode(8);
  if (!(await store.setnx(nkey, uid))) throw new HttpError(409, 'That name is already in this group.', 'taken');
  const rec = { name, vpa: '', salt: '', hash: '', createdAt: Date.now(), phone, gid, pending: true };
  await store.set('h:' + h + ':ph:' + phone, uid); await store.hset('g:' + gid + ':houses', h, uid);
  await putMember(store, h, uid, rec);
  const meta = J(await store.get('h:' + h));
  await withLock(store, 'gn:' + gid, async () => {
    const [n, p] = await store.mget(['g:' + gid + ':notices', 'g:' + gid + ':pend']);
    const notices = (J(n) || []).slice(-19), pend = (J(p) || []).slice(-19);
    notices.push({ house: h, houseName: meta.name, by: ms[u].name, at: Date.now() }); pend.push({ house: h, uid });
    await store.set('g:' + gid + ':notices', JSON.stringify(notices)); await store.set('g:' + gid + ':pend', JSON.stringify(pend));
  });
  await bump(store, h);
  return { member: pub(uid, rec) };
}
async function addMember(store, h, u, ms, b) {
  await limit(store, 'rl:add:' + u, 20, 3600);
  const full = () => { if (Object.keys(ms).length >= MAX_MEMBERS) throw bad('This group is full.'); };
  if (b.ref) {                                                   // someone from one of your other groups
    const me = ms[u]; if (!me.gid) throw bad('Add your mobile number first.', 'phone');
    const hit = (await peopleFor(store, me.gid, h, ms)).filter((x) => x.ref === String(b.ref))[0];
    if (!hit) throw new HttpError(404, "We couldn't find that person.", 'noperson');
    full();
    const g = J(await store.get('g:' + hit.gid));
    return addToHouse(store, h, u, ms, hit.name, hit.gid, g.phone);
  }
  const phone = normPhone(b.phone), name = clean(b.name, 20);
  if (name.length < 2) throw bad('Enter their name (2+ letters).');
  const have = await store.get('h:' + h + ':ph:' + phone);
  if (have && ms[have]) return { member: pub(have, ms[have]) };
  full();
  const gid = await store.get('ph:' + phone);
  if (gid) return addToHouse(store, h, u, ms, name, gid, phone);
  const nkey = 'h:' + h + ':n:' + name.toLowerCase(), uid = 'u_' + rcode(8);   // not on super.split yet: a placeholder that can hold shares
  if (!(await store.setnx(nkey, uid))) throw new HttpError(409, 'That name is already in this group.', 'taken');
  const rec = { name, vpa: '', salt: '', hash: '', createdAt: Date.now(), phone, placeholder: true };
  await store.set('h:' + h + ':ph:' + phone, uid); await putMember(store, h, uid, rec); await bump(store, h);
  return { member: pub(uid, rec) };
}
async function setPhone(store, h, u, ms, b) {
  await limit(store, 'rl:setph:' + u, 10, 3600);
  const rec = ms[u], phone = normPhone(b.phone);
  if (rec.phone) return { ok: true, hasPhone: true };
  const have = await store.get('h:' + h + ':ph:' + phone);
  if (have && have !== u) throw new HttpError(409, 'That number is already added in this group.', 'taken');
  rec.phone = phone; await register(store, h, u, rec); await putMember(store, h, u, rec); await bump(store, h);
  return { ok: true, hasPhone: true };
}

module.exports = { join, signin, state, op, HttpError, auth, _t: { clean, rcode } };
