/* super.split: state and model logic. No DOM here (the render hook is optional). */
var SS = SS || {};
(function () {
  var M = SS.money;
  var MIN = 60000, HOUR = 3600000, DAY = 86400000;

  SS.PEOPLE = {
    you: { name: 'You' }, arjun: { name: 'Arjun' }, priya: { name: 'Priya' }, karan: { name: 'Karan' },
    neha: { name: 'Neha' }, rohan: { name: 'Rohan' }, ananya: { name: 'Ananya' }, vikram: { name: 'Vikram' },
    meera: { name: 'Meera' }, dev: { name: 'Dev' }
  };
  SS.CONTACTS = ['arjun', 'priya', 'karan', 'neha', 'rohan', 'ananya', 'vikram', 'meera', 'dev'];

  var S = SS.state = {
    clock: 0,
    route: { name: 'splash', params: {} },
    stack: [],
    user: { name: 'Shreyas', vpa: 'shreyas@demo', verified: true, onboarded: true },
    flags: { offline: false, contactsDenied: false, noUpiApp: false, linkExpired: false, error: false, newCreator: false, reducedMotion: false },
    tabs: [],
    draft: null,
    pass: null,
    toast: null,
    sheet: null,
    onboard: { step: 1, name: 'Shreyas', upi: '', upiStatus: 'empty' },
    lastSquad: ['you', 'arjun', 'priya', 'karan'],
    pendingCelebrate: null,
    counter: 1,
    guestN: 0,
    demo: false,
    toolsOpen: false
  };

  SS.now = function () { return Date.now() + S.clock; };
  // The person being paid has no UPI ID yet (added to the group, hasn't opened super.split): there is nobody to pay.
  SS.payerWaiting = function (tab) {
    if (!(SS.sync && SS.sync.on) || tab.payerId === 'you') return false;
    var p = SS.PEOPLE[tab.payerId];
    return !(p && p.upi && SS.link.isVpa(p.upi));
  };
  SS.nameOf = function (pid) { return pid === 'you' ? 'You' : (SS.PEOPLE[pid] ? SS.PEOPLE[pid].name : pid); };
  SS.userName = function () { return S.user.name || 'Shreyas'; };
  SS.tabById = function (id) { for (var i = 0; i < S.tabs.length; i++) if (S.tabs[i].id === id) return S.tabs[i]; return null; };

  SS.endOfDay = function (ts) { var d = new Date(ts); d.setHours(23, 59, 59, 999); return d.getTime(); };
  SS.dueTs = function (choice) {
    var now = SS.now();
    var add = { none: null, today: 0, tomorrow: 1, '3d': 3, '7d': 7 }[choice];
    if (add === null || add === undefined) return null;
    return SS.endOfDay(now + add * DAY);
  };
  SS.dueChoiceLabel = function (c) { return { none: 'No due date', today: 'Today', tomorrow: 'Tomorrow', '3d': 'In 3 days', '7d': 'In a week' }[c] || 'No due date'; };

  SS.ago = function (ts) {
    if (!ts) return '';
    var d = SS.now() - ts;
    if (d < 45000) return 'just now';
    if (d < HOUR) return Math.max(1, Math.round(d / MIN)) + 'm ago';
    if (d < DAY) return Math.round(d / HOUR) + 'h ago';
    return Math.round(d / DAY) + 'd ago';
  };
  SS.dueLabel = function (tab) {
    if (!tab.due) return '';
    var now = SS.now();
    if (now > tab.due) return 'Overdue';
    var a = new Date(now).toDateString();
    var b = new Date(tab.due).toDateString();
    if (a === b) return 'Due today';
    if (new Date(now + DAY).toDateString() === b) return 'Due tomorrow';
    var d = new Date(tab.due);
    return 'Due ' + d.getDate() + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()];
  };

  SS.genCode = function (seed) {
    var A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    var h = 2166136261;
    for (var i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619); }
    var out = '';
    for (var k = 0; k < 4; k++) out += A[(h >>> (k * 5)) & 31];
    return out;
  };
  SS.passLink = function (tab, pid) { if (SS.sync && SS.sync.on) return SS.link.baseUrl(); return SS.link ? SS.link.url(tab, pid) : 'split.link/' + (tab.passCodes[pid] || '----'); };
  SS.shortLink = function (tab, pid) { if (SS.sync && SS.sync.on) return SS.link.baseUrl().replace(/^https?:\/\//, '').replace(/\/$/, ''); return 'super.split/p/' + (tab.passCodes[pid] || '----'); };
  SS.shareMessage = function (tab, pid) {
    var n = Object.keys(tab.shares).length;
    var tail = tab.mode === 'equal' ? ', split ' + n + ' ways' : '';
    return 'Hey ' + SS.nameOf(pid) + ', your share for ' + tab.title + ' is ' + M.fmt(tab.shares[pid]) +
      ' (total ' + M.fmt(tab.totalPaise) + tail + '). Pay here: ' + SS.passLink(tab, pid);
  };

  // ---------- statuses ----------
  SS.displayStatus = function (tab, pid) {
    var st = tab.status[pid];
    if ((st === 'sent' || st === 'seen') && tab.due && SS.now() > tab.due) return 'overdue';
    return st;
  };

  SS.afterStatus = function (tab) {
    if (M.isSettled(tab) && !tab.settledAt) {
      tab.settledAt = SS.now();
      if (tab.payerId === 'you') S.pendingCelebrate = tab.id;
    }
    if (!M.isSettled(tab)) tab.settledAt = null;
  };
  SS.setStatus = function (tab, pid, st, source) {
    tab.status[pid] = st;
    if (SS.sync && SS.sync.on) SS.sync.status(tab, pid, st, source);
    if (M.PAID[st]) { tab.paidAt[pid] = SS.now(); tab.paidSource[pid] = source || 'creator'; tab.notReceived[pid] = false; }
    if (st === 'claimed') tab.claimedAt[pid] = SS.now();
    SS.afterStatus(tab);
  };

  SS.nudgeInfo = function (tab, pid) {
    var st = SS.displayStatus(tab, pid);
    if (['sent', 'seen', 'overdue'].indexOf(st) === -1) return { ok: false, reason: 'na' };
    var n = tab.nudges[pid] || { count: 0, last: 0 };
    var now = SS.now();
    if (!tab.sharedAt) return { ok: false, reason: 'unshared' };
    if (st === 'sent' && now - tab.sharedAt < HOUR) return { ok: false, reason: 'soon', waitMs: HOUR - (now - tab.sharedAt) };
    if (n.count >= 3) return { ok: false, reason: 'max' };
    if (n.last && now - n.last < DAY) return { ok: false, reason: 'limited', waitMs: DAY - (now - n.last) };
    return { ok: true };
  };
  SS.doNudge = function (tab, pid) {
    var n = tab.nudges[pid] || (tab.nudges[pid] = { count: 0, last: 0 });
    n.count++; n.last = SS.now();
    if (SS.sync && SS.sync.on) SS.sync.nudge(tab, pid);
  };

  // ---------- derived lists ----------
  SS.myTabs = function () { return S.tabs.filter(function (t) { return t.payerId === 'you'; }); };
  SS.openOwed = function () { return SS.myTabs().filter(function (t) { return !t.settledAt; }); };
  SS.oweTabs = function () {
    return S.tabs.filter(function (t) { return t.payerId !== 'you' && t.shares.you !== undefined && !M.PAID[t.status.you] && t.status.you !== 'waived'; });
  };
  SS.history = function () {
    return S.tabs.filter(function (t) { return t.settledAt; }).sort(function (a, b) { return b.settledAt - a.settledAt; });
  };
  SS.netBalance = function () {
    var owed = 0, collected = 0, receivable = 0, owe = 0;
    SS.openOwed().forEach(function (t) {
      var x = M.tabTotals(t);
      owed += x.pending; collected += x.collected; receivable += x.receivable;
    });
    SS.oweTabs().forEach(function (t) { owe += t.shares.you; });
    return { owed: owed, owe: owe, net: owed - owe, collected: collected, receivable: receivable };
  };
  // Net per person across all open bills (paid/waived/marked_* shares are closed and skipped). + = is owed.
  SS.groupBalances = function () {
    var bal = {};
    S.tabs.forEach(function (t) {
      if (t.settledAt) return;
      M.friendIds(t).forEach(function (pid) {
        if (M.CLOSED[t.status[pid]]) return;
        bal[pid] = (bal[pid] || 0) - t.shares[pid];
        bal[t.payerId] = (bal[t.payerId] || 0) + t.shares[pid];
      });
    });
    return bal;
  };
  // Net between you and one person over open bills. + = they owe you, - = you owe them.
  SS.balanceWith = function (pid) {
    var b = 0;
    S.tabs.forEach(function (t) {
      if (t.settledAt) return;
      if (t.payerId === 'you' && t.shares[pid] !== undefined && !M.CLOSED[t.status[pid]]) b += t.shares[pid];
      if (t.payerId === pid && t.shares.you !== undefined && !M.CLOSED[t.status.you]) b -= t.shares.you;
    });
    return b;
  };
  SS.openPaymentCount = function () {
    var n = 0;
    S.tabs.forEach(function (t) { if (!t.settledAt) M.friendIds(t).forEach(function (pid) { if (!M.CLOSED[t.status[pid]]) n++; }); });
    return n;
  };
  SS.recentActivity = function () {
    var paid = [], pend = [];
    var now = SS.now();
    S.tabs.forEach(function (t) {
      if (t.settledAt && now - t.settledAt > DAY) return;
      if (t.payerId === 'you') {
        M.friendIds(t).forEach(function (pid) {
          var st = SS.displayStatus(t, pid);
          if (M.PAID[st]) paid.push({ ts: t.paidAt[pid] || 0, kind: 'paid', tab: t, pid: pid });
          else if (st !== 'waived') pend.push({ ts: t.createdAt, kind: 'owes', tab: t, pid: pid, st: st });
        });
      } else if (M.PAID[t.status.you]) {
        paid.push({ ts: t.paidAt.you || 0, kind: 'you_paid', tab: t, pid: t.payerId });
      }
    });
    paid.sort(function (a, b) { return b.ts - a.ts; });
    pend.sort(function (a, b) { return b.ts - a.ts; });
    return paid.concat(pend).slice(0, 5);
  };

  // ---------- seeds ----------
  function mkTab(o) {
    var t = {
      id: o.id, title: o.title, note: o.title, totalPaise: o.total, payerId: o.payer, mode: o.mode || 'equal',
      shares: o.shares, status: o.status, paidAt: o.paidAt || {}, paidSource: o.paidSource || {}, claimedAt: {},
      passCodes: o.codes || {}, nudges: {}, sharedAt: o.sharedAt === undefined ? null : o.sharedAt,
      createdAt: o.createdAt, due: o.due === undefined ? null : o.due, settledAt: o.settledAt || null, notReceived: {}
    };
    return t;
  }
  function seedCoffee(now) {
    return mkTab({
      id: 't_coffee', title: 'Third Wave Coffee', total: 240000, payer: 'you',
      shares: { you: 60000, arjun: 60000, priya: 60000, karan: 60000 },
      status: { arjun: 'paid', priya: 'paid', karan: 'sent' },
      paidAt: { arjun: now - 12 * MIN, priya: now - 4 * MIN },
      paidSource: { arjun: 'callback', priya: 'callback' },
      codes: { arjun: '2M9X', priya: '5D1R', karan: '7K3Q' },
      sharedAt: now - 90 * MIN, createdAt: now - 95 * MIN, due: SS.endOfDay(now)
    });
  }
  function seedHistory(now) {
    var goaShare = 216250;
    var goa = mkTab({
      id: 't_goa', title: 'Goa Trip', total: 865000, payer: 'you',
      shares: { you: goaShare, arjun: goaShare, priya: goaShare, karan: goaShare },
      status: { arjun: 'paid', priya: 'marked_cash', karan: 'paid' },
      paidAt: { arjun: now - 3 * DAY, priya: now - 3 * DAY, karan: now - 3 * DAY },
      codes: { arjun: '6G2A', priya: '8P4V', karan: '3Z7B' },
      createdAt: now - 6 * DAY, settledAt: now - 3 * DAY, sharedAt: now - 6 * DAY
    });
    var dinner = mkTab({
      id: 't_dinner', title: 'Friday Dinner', total: 320000, payer: 'you',
      shares: { you: 80000, arjun: 80000, priya: 80000, karan: 80000 },
      status: { arjun: 'paid', priya: 'paid', karan: 'waived' },
      paidAt: { arjun: now - 9 * DAY, priya: now - 9 * DAY },
      codes: { arjun: '4C8D', priya: '2F6K', karan: '9W3M' },
      createdAt: now - 10 * DAY, settledAt: now - 9 * DAY, sharedAt: now - 10 * DAY
    });
    return [goa, dinner];
  }
  function seedBrunch(now) {
    return mkTab({
      id: 't_brunch', title: 'Sunday Brunch', total: 180000, payer: 'arjun',
      shares: { arjun: 60000, you: 60000, priya: 60000 },
      status: { you: 'sent', priya: 'paid' },
      paidAt: { priya: now - 5 * HOUR },
      codes: { you: '4H8N', priya: '9T2C' },
      sharedAt: now - 20 * HOUR, createdAt: now - 21 * HOUR, due: SS.endOfDay(now + DAY)
    });
  }

  SS.mkTab = mkTab;
  SS.seeds = { coffee: seedCoffee, brunch: seedBrunch, history: seedHistory };

  SS.loadScenario = function (name) {
    var now = SS.now();
    S.tabs = []; S.draft = null; S.pass = null; S.sheet = null; S.toast = null;
    S.pendingCelebrate = null; S.stack = [];
    S.demo = name !== 'first_run' && name !== 'fresh';
    if (name === 'fresh') {
      S.user.onboarded = false;
      S.onboard = { step: 1, name: 'Shreyas', upi: '', upiStatus: 'empty' };
      S.route = { name: 'splash', params: {} };
      return;
    }
    S.user.onboarded = true;
    var hist = seedHistory(now);
    if (name === 'owed') S.tabs = [seedCoffee(now)].concat(hist);
    else if (name === 'both') S.tabs = [seedCoffee(now), seedBrunch(now)].concat(hist);
    else if (name === 'you_owe') S.tabs = [seedBrunch(now)].concat(hist);
    else if (name === 'all_clear') S.tabs = hist;
    else S.tabs = []; // first_run
    S.route = { name: 'home', params: {} };
  };

  // ---------- draft (New Split) ----------
  SS.defaultSquad = function () {
    if (!(SS.sync && SS.sync.on)) return S.lastSquad;
    var ids = SS.sync.members.map(function (m) { return SS.sync.toLocal(m.id); });
    var last = S.lastSquad.filter(function (p) { return ids.indexOf(p) !== -1; });
    return ['you'].concat((last.length > 1 ? last : ids).filter(function (p) { return p !== 'you'; }));
  };
  SS.newDraft = function (opts) {
    opts = opts || {};
    return {
      amountStr: opts.amountStr || '', note: opts.note || '', payerId: 'you',
      mode: 'equal', squad: (opts.squad || SS.defaultSquad()).slice(),
      exact: null, edited: {}, exactStr: {}, pct: null, locked: {},
      focus: null, kp: { target: 'amount' }, due: 'none', editTabId: null, search: ''
    };
  };
  // How far the friends' typed amounts exceed the total (0 if they fit; the payer covers the rest).
  SS.exactOver = function (d) {
    var s = 0; d.squad.forEach(function (p) { if (p !== d.payerId) s += (d.exact && d.exact[p]) || 0; });
    return Math.max(0, s - SS.draftTotal(d));
  };
  SS.draftTotal = function (d) { return M.parseAmount(d.amountStr); };
  SS.draftShares = function (d) {
    var total = SS.draftTotal(d);
    if (d.mode === 'exact' && d.exact) {            // payer's share is the remainder, never typed
      var out = {}, others = 0;
      d.squad.forEach(function (p) { if (p !== d.payerId) { out[p] = d.exact[p] || 0; others += out[p]; } });
      out[d.payerId] = Math.max(0, total - others);
      return out;
    }
    if (d.mode === 'percent' && d.pct) return M.splitPercent(total, d.pct, d.squad, d.payerId);
    return M.splitEqual(total, d.squad, d.payerId);
  };
  SS.setMode = function (d, mode) {
    var total = SS.draftTotal(d);
    d.mode = mode;
    d.focus = null;
    if (mode === 'exact') {
      d.exact = M.splitEqual(total, d.squad, d.payerId);
      d.edited = {}; d.exactStr = {};
      d.kp = null;
    } else if (mode === 'percent') {
      d.pct = M.defaultPercents(d.squad, d.payerId);
      d.locked = {};
      d.kp = null;
    }
  };
  SS.reseed = function (d) { if (d.mode !== 'equal') SS.setMode(d, d.mode); };
  SS.toggleSquad = function (d, pid) {
    var i = d.squad.indexOf(pid);
    if (i === -1) d.squad.push(pid);
    else if (pid !== 'you' && pid !== d.payerId) d.squad.splice(i, 1);
    SS.reseed(d);
  };
  SS.draftCheck = function (d) {
    var total = SS.draftTotal(d);
    if (total <= 0) return { ok: false, reason: 'Enter an amount' };
    if (d.squad.length < 2) return { ok: false, reason: 'Add a friend to split with' };
    if (d.mode === 'exact') {
      var over = SS.exactOver(d);
      if (over > 0) return { ok: false, reason: 'Over by ' + M.fmt(over), over: over };
    }
    return { ok: true };
  };

  SS.createTabFromDraft = function (d) {
    var total = SS.draftTotal(d);
    var shares = SS.draftShares(d);
    var id = SS.sync && SS.sync.on ? 't_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8) : 't_' + (S.counter++);
    var status = {}, codes = {};
    d.squad.forEach(function (pid) {
      if (pid === d.payerId) return;
      status[pid] = 'sent';
      codes[pid] = SS.genCode(id + pid);
    });
    var title = (d.note || '').trim() || 'New split';
    var tab = mkTab({
      id: id, title: title, total: total, payer: d.payerId, mode: d.mode,
      shares: shares, status: status, codes: codes, createdAt: SS.now(), due: SS.dueTs(d.due)
    });
    S.tabs.unshift(tab);
    S.lastSquad = d.squad.slice();
    if (SS.sync && SS.sync.on) { tab.createdBy = 'you'; SS.sync.create(tab); }
    return tab;
  };
  SS.updateTabFromDraft = function (tab, d) {
    var shares = SS.draftShares(d);
    var keep = {};
    d.squad.forEach(function (pid) {
      if (pid === tab.payerId) return;
      keep[pid] = tab.status[pid] || 'sent';
      if (!tab.passCodes[pid]) tab.passCodes[pid] = SS.genCode(tab.id + pid);
    });
    tab.status = keep;
    tab.shares = shares;
    tab.totalPaise = SS.draftTotal(d);
    tab.mode = d.mode;
    tab.title = (d.note || '').trim() || tab.title;
    tab.note = tab.title;
    tab.due = SS.dueTs(d.due);
    if (SS.sync && SS.sync.on) SS.sync.update(tab);
  };
  SS.draftFromTab = function (tab) {
    var d = SS.newDraft({ squad: Object.keys(tab.shares) });
    d.amountStr = String(tab.totalPaise / 100);
    d.note = tab.title; d.payerId = tab.payerId; d.editTabId = tab.id; d.kp = null;
    d.mode = 'equal';
    if (tab.mode !== 'equal') { SS.setMode(d, tab.mode); if (tab.mode === 'exact') d.exact = JSON.parse(JSON.stringify(tab.shares)); }
    return d;
  };

  // ---------- friend-side pass flow ----------
  SS.openPass = function (tabId, pid, viewer) {
    var tab = SS.tabById(tabId);
    if (!tab) return;
    var st = tab.status[pid];
    var step = 'default';
    if (S.flags.linkExpired) step = 'expired';
    else if (st === 'waived') step = 'waived';
    else if (M.PAID[st]) step = 'paid';
    else if (st === 'claimed') step = 'claimed';
    else if (st === 'paying') step = 'waiting';
    else if (tab.notReceived[pid]) step = 'not_received';
    if (st === 'sent' && step !== 'expired' && (!(SS.sync && SS.sync.on) || viewer === 'owe')) { tab.status[pid] = 'seen'; if (SS.sync && SS.sync.on) SS.sync.status(tab, pid, 'seen'); }
    S.pass = { tabId: tabId, pid: pid, viewer: viewer || 'preview', step: step };
  };

  // ---------- toast ----------
  var toastTimer = null;
  SS.toast = function (text, kind) {
    S.toast = { text: text, kind: kind || 'ok' };
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { S.toast = null; if (SS.render) SS.render(); }, 2400);
  };
})();
