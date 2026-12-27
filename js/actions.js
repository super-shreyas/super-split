/* super.split: navigation, actions and persistence. DOM-free so the whole app can be simulated in node. */
var SS = SS || {};
(function () {
  var S = SS.state, M = SS.money;
  var HOUR = 3600000;
  var KEY = 'super.split.v1';

  // ---------- persistence ----------
  SS.save = function () {
    try {
      if (typeof localStorage === 'undefined') return;
      var guests = {};
      Object.keys(SS.PEOPLE).forEach(function (k) { if (/^(g\d+|x_\w+)$/.test(k)) guests[k] = { name: SS.PEOPLE[k].name, upi: SS.PEOPLE[k].upi || '' }; });
      localStorage.setItem(KEY, JSON.stringify({
        v: 1, user: S.user, tabs: S.tabs, lastSquad: S.lastSquad, counter: S.counter, guestN: S.guestN, guests: guests, demo: S.demo,
        flags: { reducedMotion: S.flags.reducedMotion, contactsDenied: S.flags.contactsDenied }
      }));
    } catch (e) { /* storage can be blocked (private mode). The app still works, it just won't remember. */ }
  };
  SS.load = function () {
    try {
      if (typeof localStorage === 'undefined') return false;
      var raw = localStorage.getItem(KEY);
      if (!raw) return false;
      var d = JSON.parse(raw);
      if (!d || d.v !== 1 || !d.user || !Array.isArray(d.tabs)) return false;
      S.user = d.user; S.tabs = d.tabs; S.lastSquad = d.lastSquad || S.lastSquad; S.counter = d.counter || 1; S.guestN = d.guestN || 0;
      Object.keys(d.guests || {}).forEach(function (id) { var g = d.guests[id]; SS.PEOPLE[id] = typeof g === 'string' ? { name: g } : { name: g.name, upi: g.upi }; });
      S.demo = !!d.demo;
      if (d.flags) { S.flags.reducedMotion = !!d.flags.reducedMotion; S.flags.contactsDenied = !!d.flags.contactsDenied; }
      return true;
    } catch (e) { return false; }
  };
  SS.clearSave = function () { try { if (typeof localStorage !== 'undefined') localStorage.removeItem(KEY); } catch (e) { } };
  SS.touch = function () { SS.save(); if (SS.render) SS.render(); };

  // ---------- navigation ----------
  SS.afterNav = function () {
    if (S.pendingCelebrate && ['tracker', 'home', 'history'].indexOf(S.route.name) !== -1) {
      S.route = { name: 'celebrate', params: { tabId: S.pendingCelebrate } };
      S.pendingCelebrate = null;
    }
  };
  SS.go = function (name, params, replace) {
    if (!replace) S.stack.push(S.route);
    S.route = { name: name, params: params || {} };
    S.sheet = null;
    SS.afterNav();
  };
  SS.back = function () {
    var prev = S.stack.pop();
    S.route = prev || { name: 'home', params: {} };
    S.sheet = null;
    SS.afterNav();
  };

  var act = SS.act = {};
  SS.input = {};

  function need(id) { return SS.tabById(id); }
  function offlineBlock(what) {
    if (!S.flags.offline) return false;
    SS.toast("You're offline. " + what + ' when you reconnect.', 'warn');
    return true;
  }

  // ---------- generic ----------
  act.go = function (d) {
    if (d.to === 'home' || d.to === 'history') { S.stack = []; S.route = { name: d.to, params: {} }; S.sheet = null; SS.afterNav(); }
    else SS.go(d.to);
  };
  act.back = function () { SS.back(); };
  act.toast = function (d) { SS.toast(d.t); };
  act.sheet = function (d) { S.sheet = { type: d.s, id: d.id }; };
  act.closeSheet = function () { S.sheet = null; };
  act.toggleFlag = function (d) { S.flags[d.f] = !S.flags[d.f]; };

  // ---------- splash and onboarding ----------
  act.splashDone = function () {
    clearTimeout(SS._splashT);
    if (S.route.name !== 'splash') return;
    S.stack = [];
    S.route = { name: SS.sync.on || (S.user.onboarded && S.demo) ? 'home' : 'join', params: {} };
  };
  SS.input.obName = function (v) { S.onboard.name = v; };
  SS.input.obUpi = function (v) { S.onboard.upi = v; if (S.onboard.upiStatus === 'invalid') S.onboard.upiStatus = 'empty'; };
  act.obNext = function () { if (S.onboard.name.trim()) S.onboard.step = 3; };
  act.obBack = function () { S.onboard.step = S.onboard.step === 3 ? 1 : Math.max(1, S.onboard.step - 1); };
  act.obContacts = function (d) {
    S.flags.contactsDenied = d.v === 'deny';
    S.onboard.step = 3;
    if (d.v === 'deny') SS.toast('Contacts are off. You can add friends by number.', 'warn');
  };
  act.obDemoUpi = function () { S.onboard.upi = 'shreyas@demo'; S.onboard.upiStatus = 'empty'; };
  act.obVerify = function () {
    var ob = S.onboard;
    if (!/^[a-z0-9._-]{2,}@[a-z]{2,}$/i.test(ob.upi.trim())) { ob.upiStatus = 'invalid'; return; }
    ob.upiStatus = 'verifying';
    clearTimeout(SS._verT);
    SS._verT = setTimeout(function () { if (S.onboard.upiStatus === 'verifying') { S.onboard.upiStatus = 'verified'; SS.touch(); } }, 1000);
  };
  act.obFinish = function () {
    var ob = S.onboard;
    S.user.name = ob.name.trim() || 'Shreyas';
    S.user.vpa = ob.upi.trim();
    S.user.onboarded = true;
    SS.loadScenario('first_run');
    SS.toast('Welcome, ' + S.user.name + '!');
  };
  act.relogin = function () { S.stack = []; S.route = { name: 'home', params: {} }; SS.toast('Welcome back'); };
  act.logout = function () { if (SS.sync.on) { act.syncLogout(); return; } SS.clearSave(); SS.loadScenario('fresh'); };
  act.resetDemo = function () { SS.loadScenario('owed'); SS.toast('Demo data restored'); };
  act.scenario = function (d) { SS.loadScenario(d.n); };

  // ---------- new split ----------
  act.newSplit = function () {
    S.draft = SS.newDraft();
    S.draft.kp = { target: 'amount', fresh: true };
    SS.go('newSplit');
  };
  function paiseToStr(p) {
    var w = Math.floor(p / 100), c = p % 100;
    if (!c) return String(w);
    return w + '.' + (c < 10 ? '0' + c : (c % 10 === 0 ? String(c / 10) : String(c)));
  }
  SS.paiseToStr = paiseToStr;
  SS.input.note = function (v) { if (S.draft) S.draft.note = v; };
  SS.input.search = function (v) { if (S.draft) S.draft.search = v; };
  SS.input.guest = function (v) { if (S.draft) S.draft.guestNum = String(v).replace(/[<>]/g, '').slice(0, 20); };
  SS.input.range = function (pid, v) {
    var D = S.draft; if (!D || D.mode !== 'percent') return;
    // The payer's % is the remainder: every other row is held, so only the payer row absorbs the change.
    var hold = {}; D.squad.forEach(function (p) { if (p !== D.payerId && p !== pid) hold[p] = true; });
    if (pid === D.payerId) return;
    D.pct = M.rebalancePercent(D.pct, D.squad, pid, Number(v), hold, D.payerId);
  };
  // Native keyboard: handlers return the cleaned string so the field can be corrected without a re-render.
  SS.input.amt = function (v) {
    var D = S.draft; if (!D) return v;
    var s = M.sanitizeAmount(v);
    D.amountStr = s; SS.reseed(D);
    return s;
  };
  SS.input.exactAmt = function (v, el) {
    var D = S.draft, pid = el && el.getAttribute('data-pid'); if (!D || !pid) return v;
    var s = M.sanitizeAmount(v);
    D.exactStr[pid] = s; D.exact[pid] = M.parseAmount(s); D.edited[pid] = true; D.focus = pid;
    return s;
  };
  act.focusAmt = function () { var el = typeof document !== 'undefined' && document.getElementById('amt'); if (el) el.focus(); };
  act.setMode = function (d) {
    var D = S.draft; if (!D || D.mode === d.m) return;
    if (d.m === 'equal') { D.mode = 'equal'; D.focus = null; }
    else SS.setMode(D, d.m);
  };
  act.toggleFriend = function (d) { SS.toggleSquad(S.draft, d.pid); };
  act.rmSquad = function (d) { SS.toggleSquad(S.draft, d.pid); };
  act.addGuest = function () {
    var D = S.draft; if (!D) return;
    var n = String(D.guestNum || '').trim();
    if (n.length < 2) { SS.toast('Enter a name', 'warn'); return; }
    var dup = Object.keys(SS.PEOPLE).filter(function (k) { return /^g\d+$/.test(k) && SS.PEOPLE[k].name.toLowerCase() === n.toLowerCase(); })[0];
    var id = dup;
    if (!id) { id = 'g' + (++S.guestN); SS.PEOPLE[id] = { name: n }; }
    if (D.squad.indexOf(id) === -1) { D.squad.push(id); SS.reseed(D); }
    D.guestNum = '';
    SS.toast('Added ' + SS.PEOPLE[id].name);
  };
  act.autoBalance = function () {
    var D = S.draft; if (!D || D.mode !== 'exact') return;
    var ab = M.autoBalance(D.exact, D.squad, D.edited, D.focus, SS.draftTotal(D), D.payerId, SS.nameOf);
    if (ab && ab.ok) { D.exact = ab.next; D.kp = null; }
  };
  act.setPayer = function (d) { var D = S.draft; D.payerId = d.pid; SS.reseed(D); S.sheet = null; };
  act.setDue = function (d) { S.draft.due = d.v; S.sheet = null; };
  act.createSplit = function () {
    var D = S.draft; if (!D) return;
    var chk = SS.draftCheck(D);
    if (!chk.ok) return;
    if (D.editTabId) {
      var t = need(D.editTabId);
      if (!t || M.isLocked(t)) { SS.toast('This bill is locked.', 'warn'); return; }
      SS.updateTabFromDraft(t, D);
      S.draft = null;
      SS.go('tracker', { id: t.id }, true);
      SS.toast('Changes saved');
      return;
    }
    var tab = SS.createTabFromDraft(D);
    S.draft = null;
    if (tab.payerId === 'you') { S.shareSel = null; SS.go('share', { tabId: tab.id }, true); }
    else { S.stack = []; S.route = { name: 'home', params: {} }; SS.toast('Added. You owe ' + SS.nameOf(tab.payerId) + ' ' + M.fmt(tab.shares.you)); }
  };

  // ---------- tabs, tracker, sharing ----------
  act.openTab = function (d) { if (need(d.id)) SS.go('tracker', { id: d.id }); };
  act.openOwe = function (d) { if (need(d.id)) { SS.openPass(d.id, 'you', 'owe'); SS.go('pass'); } };
  act.tabShare = function (d) { S.sheet = null; SS.go('share', { tabId: d.id }); };
  act.shareSel = function (d) { S.shareSel = d.pid; };
  act.previewPass = function (d) { SS.openPass(d.id, d.pid, 'preview'); SS.go('pass'); };
  // iOS share sheet. Must be called straight from a tap. Falls back to clipboard.
  SS.shareText = function (text, onDone, title) {
    var nav = typeof navigator !== 'undefined' ? navigator : null;
    if (nav && nav.share) {
      nav.share({ text: text, title: title || 'super.split' }).then(function () { onDone(true); }, function (e) { onDone(false, e && e.name === 'AbortError'); });
      return;
    }
    try { if (nav && nav.clipboard) nav.clipboard.writeText(text); } catch (e) { }
    onDone(true, false, true);
  };
  act.shareWa = function (d) {
    var t = need(d.id); if (!t) return;
    var pid = S.shareSel && M.friendIds(t).indexOf(S.shareSel) !== -1 ? S.shareSel : M.friendIds(t)[0];
    SS.shareText(SS.shareMessage(t, pid), function (ok, aborted, copied) {
      if (!ok) { if (!aborted) SS.toast("Couldn't open Share. Link copied instead.", 'warn'); return; }
      if (!t.sharedAt) t.sharedAt = SS.now();
      t.sentTo = t.sentTo || {}; t.sentTo[pid] = SS.now();
      var rest = M.friendIds(t).filter(function (f) { return !t.sentTo[f]; });
      if (copied) SS.toast('Copied. Paste it to ' + SS.nameOf(pid));
      else SS.toast('Sent to ' + SS.nameOf(pid) + (rest.length ? '. Next: ' + SS.nameOf(rest[0]) : ''));
      if (rest.length) S.shareSel = rest[0]; else SS.go('tracker', { id: t.id }, true);
      SS.touch();
    }, 'Pay ' + SS.userName());
  };
  act.copyLink = function (d) {
    var t = need(d.id); var pid = S.shareSel || M.friendIds(t)[0];
    try { if (typeof navigator !== 'undefined' && navigator.clipboard) navigator.clipboard.writeText(SS.shareMessage(t, pid)); } catch (e) { }
    SS.toast('Message copied');
  };
  act.shareSkip = function (d) { SS.go('tracker', { id: d.id }, true); };
  act.nudge = function (d) {
    var t = need(d.id); if (!t) return;
    var name = SS.nameOf(d.pid);
    var info = SS.nudgeInfo(t, d.pid);
    if (info.ok) {
      SS.shareText(SS.link.nudgeText(t, d.pid), function (ok, aborted, copied) {
        if (!ok) { if (!aborted) SS.toast("Couldn't open Share.", 'warn'); return; }
        SS.doNudge(t, d.pid); SS.toast(copied ? 'Reminder copied. Paste it to ' + name : 'Nudge sent to ' + name); SS.touch();
      });
      return;
    }
    var msg = {
      limited: 'You nudged ' + name + ' today. Try again tomorrow.',
      max: 'Max 3 nudges sent for this bill.',
      soon: 'Give ' + name + ' a little longer first.',
      unshared: 'Share the requests first.',
      na: ''
    }[info.reason];
    if (msg) SS.toast(msg, 'warn');
  };
  act.openSettle = function (d) { S.sheet = { type: 'settle', id: d.id, pid: d.pid, opt: 'cash' }; };
  act.settleOpt = function (d) { if (S.sheet) S.sheet.opt = d.o; };
  act.settleConfirm = function () {
    var sh = S.sheet; if (!sh) return;
    var t = need(sh.id); if (!t) return;
    var st = { cash: 'marked_cash', upi: 'marked_upi', waive: 'waived' }[sh.opt];
    SS.setStatus(t, sh.pid, st, 'creator');
    S.sheet = null;
    SS.toast(sh.opt === 'waive' ? 'Waived ' + M.fmt(t.shares[sh.pid]) : SS.nameOf(sh.pid) + ' marked as paid');
    SS.afterNav();
  };
  act.confirmReceived = function (d) {
    var t = need(d.id); if (!t) return;
    SS.setStatus(t, d.pid, 'paid', 'creator');
    SS.toast('Confirmed. ' + SS.nameOf(d.pid) + ' is paid up.');
    SS.afterNav();
  };
  act.notReceived = function (d) {
    var t = need(d.id); if (!t) return;
    t.status[d.pid] = 'seen'; t.notReceived[d.pid] = true;
    SS.afterStatus(t);
    if (SS.sync.on) SS.sync.notReceived(t, d.pid);
    SS.toast("Told " + SS.nameOf(d.pid) + " it hasn't arrived", 'warn');
  };
  act.editBill = function (d) {
    var t = need(d.id); if (!t || M.isLocked(t)) return;
    S.draft = SS.draftFromTab(t); S.sheet = null; SS.go('newSplit');
  };
  act.addExpense = function (d) {
    var t = need(d.id); if (!t) return;
    S.draft = SS.newDraft({ squad: Object.keys(t.shares) }); S.draft.kp = { target: 'amount', fresh: true };
    S.sheet = null; SS.go('newSplit');
  };
  act.deleteAsk = function (d) { S.sheet = { type: 'delete', id: d.id }; };
  act.deleteDo = function (d) {
    var t = need(d.id); if (!t || M.isLocked(t)) return;
    S.tabs = S.tabs.filter(function (x) { return x.id !== d.id; });
    if (SS.sync.on) SS.sync.remove(d.id);
    S.sheet = null; S.stack = []; S.route = { name: 'home', params: {} };
    SS.toast('Bill deleted');
  };
  act.celebrateDone = function () { clearTimeout(SS._celT); S.stack = []; S.route = { name: 'home', params: {} }; };

  // ---------- friend's pass flow ----------
  act.payStart = function () {
    var ps = S.pass; if (!ps) return;
    var tab = need(ps.tabId); if (!tab) return;
    if (ps.step !== 'default' && ps.step !== 'not_received' && ps.step !== 'offline' && ps.step !== 'error') return;
    if (SS.payerWaiting(tab)) { SS.toast('Waiting for ' + SS.nameOf(tab.payerId) + ' to open super.split', 'warn'); return; }
    if (tab.remote && ps.viewer === 'owe' && SS.link.isVpa(SS.PEOPLE[tab.payerId].upi)) { S.sheet = { type: 'payapp' }; return; }
    if (S.flags.offline) { ps.step = 'offline'; return; }
    if (S.flags.noUpiApp) { ps.step = 'no_app'; return; }
    if (S.flags.error) { ps.step = 'error'; return; }
    ps.step = 'interstitial';
    tab.notReceived[ps.pid] = false;
    clearTimeout(SS._payT);
    SS._payT = setTimeout(function () {
      if (S.pass === ps && ps.step === 'interstitial') { tab.status[ps.pid] = 'paying'; ps.step = 'waiting'; SS.touch(); }
    }, 1400);
  };
  // Runs ~350ms after tapping an app link (see app.js) so the browser has already left for the UPI app.
  act.payOpened = function () {
    var ps = S.pass; if (!ps) return;
    var tab = need(ps.tabId); if (!tab) return;
    if (!M.PAID[tab.status[ps.pid]] && tab.status[ps.pid] !== 'paying') { tab.status[ps.pid] = 'paying'; if (SS.sync.on) SS.sync.status(tab, ps.pid, 'paying'); }
    ps.step = 'waiting'; S.sheet = null;
  };
  act.tellPaid = function () {
    var ps = S.pass; if (!ps) return; var tab = need(ps.tabId);
    SS.shareText(SS.link.paidText(tab, ps.pid), function (ok, aborted, copied) {
      if (ok) { SS.toast(copied ? 'Copied. Paste it to ' + SS.nameOf(tab.payerId) : 'Sent'); SS.touch(); }
    });
  };
  act.passRetry = function () {
    var ps = S.pass; if (!ps) return;
    if (ps.step === 'offline' && S.flags.offline) { SS.toast('Still offline. Check your connection.', 'warn'); return; }
    clearTimeout(SS._payT);
    ps.step = 'default';
    if (S.flags.error) { S.flags.error = false; }
  };
  act.friendClaim = function () {
    var ps = S.pass; if (!ps) return;
    var tab = need(ps.tabId);
    SS.setStatus(tab, ps.pid, 'claimed');
    ps.step = 'claimed';
  };
  act.friendFailed = function () {
    var ps = S.pass; if (!ps) return;
    var tab = need(ps.tabId);
    tab.status[ps.pid] = 'seen'; ps.step = 'default'; if (SS.sync.on) SS.sync.status(tab, ps.pid, 'seen');
    SS.toast("No worries. Try again when you're ready.");
  };
  act.simCallback = function () {
    var ps = S.pass, tab, pid;
    if (ps) { tab = need(ps.tabId); pid = ps.pid; }
    else {
      tab = need('t_coffee'); if (!tab) return;
      pid = M.friendIds(tab).filter(function (p) { return tab.status[p] === 'paying' || tab.status[p] === 'claimed'; })[0];
      if (!pid) { SS.toast('No payment in progress', 'warn'); return; }
    }
    SS.setStatus(tab, pid, 'paid', 'callback');
    if (ps) ps.step = 'paid';
    SS.toast('Bank confirmed ' + M.fmt(tab.shares[pid]));
  };
  act.copyUpi = function () {
    var ps = S.pass; var tab = ps && need(ps.tabId);
    try { if (tab && typeof navigator !== 'undefined' && navigator.clipboard) navigator.clipboard.writeText(tab.payerId === 'you' ? S.user.vpa : ((SS.PEOPLE[tab.payerId] && SS.PEOPLE[tab.payerId].upi) || tab.payerId + '@demo')); } catch (e) { }
    SS.toast('UPI ID copied');
  };
  act.passDone = function () {
    var ps = S.pass; if (!ps) return;
    if (ps.viewer === 'owe') { S.pass = null; S.stack = []; S.route = { name: 'home', params: {} }; SS.toast('Marked as paid.'); }
    else { S.route = { name: 'postpay', params: {} }; }
  };
  act.dismissHint = function () { S.user.hintDismissed = true; };
  act.openGroup = function () { SS.go('group'); };
  act.setIcon = function (d) { SS.icons.set(d.v); SS.toast('Icon set. Remove the app and Add to Home Screen again to see it.'); };
  act.goHome = function () { clearTimeout(SS._payT); S.pass = null; S.stack = []; S.route = { name: 'home', params: {} }; };
  act.exitPass = function () { clearTimeout(SS._payT); S.pass = null; SS.back(); };
  act.installApp = function () {
    if (SS.pwa && SS.pwa.promptInstall) SS.pwa.promptInstall();
    else SS.toast('Use your browser menu: Add to Home Screen');
    if (S.route.name === 'postpay') { S.pass = null; S.stack = []; S.route = { name: 'home', params: {} }; }
  };

  // ---------- prototype tools ----------
  function ensureCoffee() {
    if (!SS.tabById('t_coffee')) SS.loadScenario('owed');
    S.user.onboarded = true;
  }
  function ensureBrunch() {
    if (!SS.tabById('t_brunch')) S.tabs.unshift(SS.seeds.brunch(SS.now()));
  }
  act.jump = function (d) {
    var to = d.to;
    S.sheet = null; S.stack = [];
    if (to === 'splash') { S.route = { name: 'splash', params: {} }; return; }
    if (to === 'empty_first') { SS.loadScenario('first_run'); return; }
    if (to === 'empty_clear') { SS.loadScenario('all_clear'); return; }
    ensureCoffee();
    if (to === 'home') S.route = { name: 'home', params: {} };
    else if (to === 'history') S.route = { name: 'history', params: {} };
    else if (to === 'newSplit') { S.draft = SS.newDraft(); S.draft.kp = { target: 'amount', fresh: true }; S.route = { name: 'newSplit', params: {} }; }
    else if (to === 'friends') { S.draft = SS.newDraft(); S.draft.kp = null; S.route = { name: 'friends', params: {} }; }
    else if (to === 'share') S.route = { name: 'share', params: { tabId: 't_coffee' } };
    else if (to === 'tracker') S.route = { name: 'tracker', params: { id: 't_coffee' } };
    else if (to === 'pass_karan' || to === 'pass_arjun') { SS.openPass('t_coffee', to === 'pass_karan' ? 'karan' : 'arjun', 'preview'); S.route = { name: 'pass', params: {} }; }
    else if (to === 'pass_owe') { ensureBrunch(); SS.openPass('t_brunch', 'you', 'owe'); S.route = { name: 'pass', params: {} }; }
    else if (to === 'postpay') S.route = { name: 'postpay', params: {} };
    else if (to === 'celebrate') S.route = { name: 'celebrate', params: { tabId: 't_goa' } };
    else if (to === 'err_generic') S.route = { name: 'error', params: { kind: 'generic' } };
    else if (to === 'err_session') S.route = { name: 'error', params: { kind: 'session' } };
    else if (to === 'onboarding') { S.onboard = { step: 1, name: 'Shreyas', upi: '', upiStatus: 'empty' }; S.route = { name: 'onboarding', params: {} }; }
    else if (to.indexOf('sheet_') === 0) {
      var k = to.slice(6);
      if (k === 'paidby' || k === 'due') { S.draft = SS.newDraft(); S.draft.kp = null; S.draft.amountStr = '2400'; S.route = { name: 'newSplit', params: {} }; S.sheet = { type: k }; }
      else if (k === 'profile') { S.route = { name: 'home', params: {} }; S.sheet = { type: 'profile' }; }
      else {
        S.route = { name: 'tracker', params: { id: 't_coffee' } };
        S.sheet = k === 'settle' ? { type: 'settle', id: 't_coffee', pid: 'karan', opt: 'cash' } : k === 'waive' ? { type: 'settle', id: 't_coffee', pid: 'karan', opt: 'waive' } : { type: k, id: 't_coffee' };
      }
    }
    SS.afterNav();
  };
  act.force = function (d) {
    ensureCoffee();
    var t = SS.tabById('t_coffee'), st = d.st, now = SS.now();
    t.notReceived.karan = false;
    if (st === 'overdue') { t.status.karan = 'sent'; t.due = now - HOUR; }
    else {
      if (t.due && t.due < now) t.due = SS.endOfDay(now);
      SS.setStatus(t, 'karan', st, 'callback');
      if (st === 'notrec') { t.status.karan = 'seen'; t.notReceived.karan = true; }
    }
    if (st === 'sent' || st === 'seen') t.settledAt = null;
    SS.afterStatus(t);
    if (S.route.name === 'pass') { /* keep friend view in sync */ var tab = need(S.pass.tabId); if (tab && S.pass.pid === 'karan') SS.openPass('t_coffee', 'karan', S.pass.viewer); }
  };
  act.ff = function (d) { S.clock += Number(d.ms); SS.toast('Time moved forward'); };
  act.flag = function (d) { S.flags[d.f] = !S.flags[d.f]; };
  act.toolsToggle = function () { S.toolsOpen = !S.toolsOpen; };
})();
