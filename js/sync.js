/* Live sync with the house server. Local state is an optimistic cache; the server is the truth. DOM-free. */
var SS = SS || {};
(function () {
  var S = SS.state, M = SS.money;
  var SKEY = 'super.split.session', QKEY = 'super.split.queue', PKEY = 'super.split.phoneAsked';
  var MAPPED = ['shares', 'status', 'paidAt', 'paidSource', 'claimedAt', 'passCodes', 'nudges', 'notReceived'];

  var Y = SS.sync = { on: false, session: null, v: null, inflight: 0, queue: [], timer: null, active: 0, down: false, members: [], first: true };
  S.house = null;

  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { } }
  function lsDel(k) { try { localStorage.removeItem(k); } catch (e) { } }

  Y.me = function () { return Y.session && Y.session.uid; };
  Y.toLocal = function (uid) { return uid === Y.me() ? 'you' : uid; };
  Y.toServer = function (pid) { return pid === 'you' ? Y.me() : pid; };
  function mapObj(o, f) { var r = {}; Object.keys(o || {}).forEach(function (k) { r[f(k)] = o[k]; }); return r; }

  Y.tabIn = function (t) {
    var x = JSON.parse(JSON.stringify(t));
    MAPPED.forEach(function (k) { x[k] = mapObj(x[k], Y.toLocal); });
    x.payerId = Y.toLocal(t.payerId); x.createdBy = Y.toLocal(t.createdBy);
    x.remote = x.payerId !== 'you';           // you are paying: real UPI hand-off
    return x;
  };
  Y.tabOut = function (tab) {
    return { id: tab.id, title: tab.title, totalPaise: tab.totalPaise, payerId: Y.toServer(tab.payerId), mode: tab.mode, due: tab.due || null, shares: mapObj(tab.shares, Y.toServer) };
  };

  // ---------- session ----------
  Y.loadSession = function () {
    try { var s = JSON.parse(lsGet(SKEY) || 'null'); if (s && s.token && s.uid) { Y.session = s; Y.on = true; } } catch (e) { }
    try { Y.queue = JSON.parse(lsGet(QKEY) || '[]'); } catch (e) { Y.queue = []; }
    return Y.on;
  };
  function applyMembers(list) {
    Y.members = list.slice();
    list.forEach(function (m) { SS.PEOPLE[m.id] = { name: m.name, upi: m.upi, placeholder: !!m.placeholder }; if (m.id === Y.me()) { S.user.name = m.name; S.user.vpa = m.upi; } });
  }
  // Sign in by mobile number: the server hands back a token for every group this number is in.
  Y.signinPhone = function (phone) {
    return api('/api/signin', { phone: phone }, false).then(function (d) {
      var last = d.houses.filter(function (h) { return h.house === d.last; })[0] || d.houses[0];
      d.houses.filter(function (h) { return h !== last; }).concat([last]).forEach(function (h) { Y.remember({ house: h.house, houseName: h.houseName, token: h.token, uid: h.uid }); });
      Y.session = { token: last.token, uid: last.uid, house: last.house, houseName: last.houseName }; Y.on = true; Y.v = null;
      lsSet(SKEY, JSON.stringify(Y.session));
      S.user.name = last.name; S.user.vpa = last.vpa; S.user.phone = phone; Y.hasPhone = true; S.user.onboarded = true; S.demo = false; S.tabs = []; S.house = { code: last.house, name: last.houseName };
      applyMembers(last.members); Y.start(); return { name: last.name, houses: d.houses.length };
    });
  };
  Y.login = function (f) {
    return api('/api/join', { mode: f.mode === 'create' ? 'create' : 'join', signin: f.mode === 'signin', house: f.house, houseName: f.houseName, name: f.name, pin: f.pin, vpa: f.vpa, phone: f.phone }, false).then(function (d) {
      Y.session = { token: d.token, uid: d.uid, house: d.house, houseName: d.houseName }; Y.on = true; Y.v = null;
      lsSet(SKEY, JSON.stringify(Y.session));
      Y.remember(Y.session);
      S.user.name = d.name; S.user.vpa = d.vpa; if (f.phone) S.user.phone = f.phone; Y.hasPhone = d.hasPhone !== false; S.user.onboarded = true; S.demo = false; S.tabs = []; S.house = { code: d.house, name: d.houseName };
      applyMembers(d.members); Y.start(); return d;
    });
  };
  Y.people = []; Y.hasPhone = true; Y.sessionPhones = {};   // sessionPhones: numbers typed this session only (never read back from the server)
  // Add someone to this group: { ref } from another group, or { name, phone }. Then refresh so they show up.
  Y.addMember = function (body) {
    return api('/api/op', Object.assign({ op: 'addMember' }, body)).then(function (r) {
      if (body.phone && r.member) Y.sessionPhones[r.member.id] = body.phone;
      return Y.poll(true).then(function () { return r; });
    });
  };
  // Link your mobile number so you can be added to groups. Other groups on this device are linked too (best effort).
  Y.setPhone = function (phone) {
    return api('/api/op', { op: 'setPhone', phone: phone }).then(function (r) {
      S.user.phone = phone; Y.hasPhone = true;
      Y.houses().filter(function (h) { return !Y.session || h.house !== Y.session.house; }).forEach(function (h) { api('/api/op', { op: 'setPhone', phone: phone }, true, h.token).catch(function () { }); });
      return r;
    });
  };
  // New group for the signed-in person: same create path as onboarding, then it becomes the active group.
  Y.createGroup = function (name) {
    if (Y.queue.length) return Promise.reject(new Error('Still syncing. Try again in a moment.'));
    if (!S.user.phone) return Promise.reject(Object.assign(new Error('Add your mobile number first.'), { code: 'phone' }));
    return Y.login({ mode: 'create', houseName: name, name: S.user.name, vpa: S.user.vpa, pin: '', phone: S.user.phone });
  };
  // All houses this person is in, so one account can keep several persistent groups.
  var HKEY = 'super.split.houses';
  Y.houses = function () { try { return JSON.parse(lsGet(HKEY) || '[]'); } catch (e) { return []; } };
  Y.remember = function (sess) {
    var list = Y.houses().filter(function (h) { return h.house !== sess.house; });
    list.unshift({ house: sess.house, houseName: sess.houseName, token: sess.token, uid: sess.uid });
    lsSet(HKEY, JSON.stringify(list.slice(0, 8)));
  };
  Y.switchTo = function (code) {
    var h = Y.houses().filter(function (x) { return x.house === code; })[0];
    if (!h || Y.queue.length || (Y.session && Y.session.house === code)) return false;
    Y.stop(); Y.session = { token: h.token, uid: h.uid, house: h.house, houseName: h.houseName }; Y.v = null; Y.members = [];
    lsSet(SKEY, JSON.stringify(Y.session)); Y.remember(Y.session);
    S.tabs = []; S.house = { code: h.house, name: h.houseName }; Y.start(); return true;
  };
  Y.logout = function () {
    Y.stop(); Y.on = false; Y.session = null; Y.v = null; Y.queue = []; lsDel(SKEY); lsDel(QKEY); lsDel(HKEY); S.house = null; S.tabs = [];
  };

  // ---------- network ----------
  function api(path, body, auth, token) {
    var h = { 'Content-Type': 'application/json' };
    if (token) h.Authorization = 'Bearer ' + token;
    else if (auth !== false && Y.session) h.Authorization = 'Bearer ' + Y.session.token;
    return fetch(path, { method: body ? 'POST' : 'GET', headers: h, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) { var e = new Error(j.error || 'Server error'); e.status = r.status; e.code = j.code; throw e; }
        return j;
      });
    });
  }
  Y.api = api;

  // ---------- poll ----------
  function pendingIds() { var o = {}; Y.queue.forEach(function (q) { if (q.tabId) o[q.tabId] = 1; }); return o; }
  Y.apply = function (d) {
    var before = {}; S.tabs.forEach(function (t) { before[t.id] = t; });
    S.house = { code: d.house, name: d.houseName }; Y.session.houseName = d.houseName; Y.v = d.v;
    applyMembers(d.members);
    Y.people = d.people || []; Y.hasPhone = d.hasPhone !== false;
    (d.memberships || []).forEach(function (m) { Y.remember({ house: m.house, houseName: m.houseName, token: m.token, uid: m.uid }); });
    (d.notices || []).forEach(function (n) { SS.toast(n.by + ' added you to ' + n.houseName); });
    if (!Y.hasPhone && !S.sheet && lsGet(PKEY) !== '1') { lsSet(PKEY, '1'); S.phoneForm = { phone: '', err: '', busy: false }; S.sheet = { type: 'phone' }; }
    var pend = pendingIds(), incoming = d.tabs.map(Y.tabIn);
    var keep = S.tabs.filter(function (t) { return pend[t.id] && !incoming.some(function (x) { return x.id === t.id; }); });
    var next = incoming.map(function (t) { return pend[t.id] && before[t.id] ? before[t.id] : t; }).concat(keep);
    if (!Y.first) next.forEach(function (t) { notify(before[t.id], t); });
    Y.first = false;
    S.tabs = next;
    if (S.pass && !SS.tabById(S.pass.tabId)) { S.pass = null; if (S.route.name === 'pass') { S.route = { name: 'home', params: {} }; S.stack = []; } }
    var rt = S.route.params && (S.route.params.id || S.route.params.tabId);
    if (rt && ['tracker', 'share'].indexOf(S.route.name) !== -1 && !SS.tabById(rt)) { S.route = { name: 'home', params: {} }; S.stack = []; }
    // Keep an open pass in step with the server (e.g. creator confirms while the friend watches).
    if (S.pass && S.route.name === 'pass') {
      var tab = SS.tabById(S.pass.tabId), st = tab && tab.status[S.pass.pid];
      if (st && M.PAID[st] && S.pass.step !== 'paid') S.pass.step = 'paid';
      else if (st === 'waived') S.pass.step = 'waived';
      else if (tab && tab.notReceived[S.pass.pid] && S.pass.step === 'claimed') S.pass.step = 'not_received';
    }
  };
  function notify(old, t) {
    var N = SS.nameOf;
    if (!old) { if (t.payerId !== 'you' && t.shares.you !== undefined) SS.toast(N(t.payerId) + ' sent you ' + M.fmt(t.shares.you) + ' \u2022 ' + t.title); return; }
    if (t.payerId === 'you') M.friendIds(t).forEach(function (p) {
      if (old.status[p] !== 'claimed' && t.status[p] === 'claimed') SS.toast(N(p) + ' says they paid ' + M.fmt(t.shares[p]), 'ok');
    });
    else {
      var a = (old.nudges && old.nudges.you && old.nudges.you.count) || 0, b = (t.nudges && t.nudges.you && t.nudges.you.count) || 0;
      if (b > a) SS.toast(N(t.payerId) + ' nudged you for ' + M.fmt(t.shares.you), 'warn');
      if (!M.PAID[old.status.you] && M.PAID[t.status.you]) SS.toast(N(t.payerId) + ' confirmed your payment');
    }
  }
  Y.poll = function (force) {
    if (!Y.on || Y.polling) return Promise.resolve();
    Y.polling = true;
    return flush().then(function () { return api('/api/state' + (force || Y.v == null ? '' : '?v=' + Y.v)); }).then(function (d) {
      Y.down = false;
      if (!d.unchanged) { Y.apply(d); SS.save(); Y.active = Date.now(); }
      if (SS.render) SS.render();
    }).catch(function (e) {
      if (e.status === 401) { Y.logout(); S.route = { name: 'join', params: {} }; S.stack = []; SS.toast('Please sign in again.', 'warn'); if (SS.render) SS.render(); return; }
      if (!Y.down) { Y.down = true; SS.toast("Can't reach the server. Showing saved data.", 'warn'); if (SS.render) SS.render(); }
    }).then(function () { Y.polling = false; });
  };
  Y.start = function () {
    Y.stop(); Y.first = true;
    var tick = function () {
      var hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
      var busy = Date.now() - Math.max(Y.active, Y.touched || 0) < 120000;
      if (!hidden) Y.poll();
      Y.timer = setTimeout(tick, busy ? 5000 : 20000);
    };
    tick();
  };
  Y.stop = function () { clearTimeout(Y.timer); Y.timer = null; };
  Y.kick = function () { Y.touched = Date.now(); };

  // ---------- operations (optimistic locally, then to the server) ----------
  function persistQ() { lsSet(QKEY, JSON.stringify(Y.queue)); }
  function flush() {
    if (Y.sendP) return Y.sendP;
    if (!Y.queue.length) return Promise.resolve();
    Y.sendP = run().then(function () { Y.sendP = null; }, function (e) { Y.sendP = null; throw e; });
    return Y.sendP;
  }
  function run() {
    if (!Y.queue.length) return Promise.resolve();
    var q = Y.queue[0];
    return api('/api/op', q.body).then(function (r) {
      Y.queue.shift(); persistQ();
      if (r.deleted) S.tabs = S.tabs.filter(function (t) { return t.id !== r.deleted; });
      else if (r.tab) { var t = Y.tabIn(r.tab), i = -1; S.tabs.forEach(function (x, k) { if (x.id === t.id) i = k; }); if (i >= 0) S.tabs[i] = t; else S.tabs.unshift(t); }
      Y.v = null;
      return run();
    }).catch(function (e) {
      if (e.status && e.status !== 503) {                 // rejected by the rules: drop it and resync
        Y.queue.shift(); persistQ(); Y.v = null;
        if (e.code !== 'closed') SS.toast(e.message, 'warn');
        return run();
      }
      throw e;                                            // network trouble: keep queue, retry at next poll
    });
  }
  Y.op = function (body, tabId) {
    if (!Y.on) return;
    if (body.op === 'nudge') { body.tabId = body.tabId || tabId; }
    Y.queue.push({ body: body, tabId: tabId || body.tabId }); persistQ(); Y.kick();
    Y.flushing = flush().then(function () { return Y.poll(true); }).catch(function () { SS.toast("Saved. Will sync when you're back online.", 'warn'); });
    return Y.flushing;
  };
  Y.status = function (tab, pid, st, source) { Y.op({ op: 'status', tabId: tab.id, pid: Y.toServer(pid), st: st, source: source }, tab.id); };
  Y.create = function (tab) { Y.op({ op: 'create', tab: Y.tabOut(tab) }, tab.id); Y.op({ op: 'share', tabId: tab.id }, tab.id); };
  Y.update = function (tab) { Y.op({ op: 'update', tabId: tab.id, tab: Y.tabOut(tab) }, tab.id); };
  Y.remove = function (id) { Y.op({ op: 'delete', tabId: id }, id); };
  Y.nudge = function (tab, pid) { Y.op({ op: 'nudge', tabId: tab.id, pid: Y.toServer(pid) }, tab.id); };
  Y.notReceived = function (tab, pid) { Y.op({ op: 'notReceived', tabId: tab.id, pid: Y.toServer(pid) }, tab.id); };

  Y.inviteUrl = function () { return SS.link.baseUrl() + '#/j/' + (S.house ? S.house.code : ''); };
  Y.inviteText = function () { return 'Join ' + (S.house ? S.house.name : 'our group') + ' on super.split: ' + Y.inviteUrl(); };

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && Y.on) { Y.kick(); Y.poll(true); } });
    window.addEventListener('online', function () { if (Y.on) Y.poll(true); });
  }
})();
