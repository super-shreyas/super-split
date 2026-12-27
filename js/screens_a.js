/* Screens A: splash, onboarding, home, history, empty states. Each screen returns an HTML string. */
var SS = SS || {};
SS.screens = SS.screens || {};
SS.onEnter = SS.onEnter || {};
SS.canvasOf = { home: 'canvas-home', history: 'canvas-home', group: 'canvas-home', splash: 'canvas-splash' };

SS.shell = function (o) {
  var U = SS.ui;
  return (o.top || '') + U.offlineBanner() + '<div class="dot-grid"></div>' + U.arcs() +
    '<main class="main' + (o.dock ? ' has-dock' : '') + '">' + o.main + '</main>' + (o.cta || '') + (o.dock ? U.dock(o.dock) : '');
};

(function () {
  var S = SS.state, U = SS.ui, M = SS.money, I = SS.icon;
  var esc = U.esc;
  function plural(n, a, b) { return n + ' ' + (n === 1 ? a : b); }

  // ---------- splash ----------
  SS.screens.splash = function () {
    return '<div class="dot-grid"></div>' +
      '<svg class="bg-arcs" viewBox="0 0 390 844" fill="none" aria-hidden="true"><circle cx="330" cy="170" r="220" stroke="#fff" stroke-width="1.2"/><circle cx="50" cy="650" r="240" stroke="#fff" stroke-width="1.2"/></svg>' +
      '<div class="splash-body" data-a="splashDone">' +
      '<header><div class="splash-wm">super.split</div>' +
      '<h1 class="splash-h">Split bills.<br><em>Zero drama.</em></h1></header>' +
      '<footer class="col gap12"><div class="brutalist-track" role="progressbar" aria-label="Loading super.split"><div class="lime-stripes"></div></div>' +
      '<p class="caption">Rounding up your squad\u2026</p></footer></div>';
  };
  SS.onEnter.splash = function () {
    var bar = document.querySelector('.lime-stripes');
    requestAnimationFrame(function () { requestAnimationFrame(function () { if (bar) bar.style.width = '100%'; }); });
    clearTimeout(SS._splashT);
    SS._splashT = setTimeout(function () { if (S.route.name === 'splash') { SS.act.splashDone(); SS.touch(); } }, 1500);
  };

  // ---------- onboarding ----------
  SS.screens.onboarding = function () {
    var ob = S.onboard, step = ob.step, body = '', cta = '';
    var dots = '<div class="row gap8" style="justify-content:center">' + [1, 2, 3].map(function (n) {
      return '<i style="height:6px;width:' + (n === step ? 28 : 10) + 'px;border-radius:9px;background:' + (n <= step ? 'var(--lime)' : 'rgba(255,255,255,.2)') + '"></i>';
    }).join('') + '</div>';
    if (step === 1) {
      body = '<div class="col gap16" style="align-items:center;text-align:center;padding-top:8px">' +
        U.avatar('you', 120, 'lime') +
        '<h1 style="font-size:28px;line-height:34px;letter-spacing:-.4px;font-weight:700">What should friends call you?</h1>' +
        '<input id="ob-name" class="note-input" style="text-align:left" maxlength="24" value="' + esc(ob.name) + '" placeholder="Your name" aria-label="Your name" data-input="obName">' +
        '<p class="lav body-md">This shows on every request you send.</p></div>';
      cta = '<button class="btn-cta" data-a="obNext"' + (ob.name.trim() ? '' : ' disabled') + '>Continue ' + I('arrow', 20) + '</button>';
    } else if (step === 2) {
      body = '<div class="hero-card violet" style="align-items:center;text-align:center;gap:14px;padding:32px 24px">' +
        '<div style="width:72px;height:72px;border-radius:50%;background:rgba(9,9,13,.45);border:1px solid rgba(255,255,255,.2);display:grid;place-items:center;color:var(--lime)">' + I('people', 34) + '</div>' +
        '<h1 style="font-size:26px;line-height:32px;font-weight:700;letter-spacing:-.3px">Find your squad</h1>' +
        '<p class="lav body-md">Allow contacts to pick who you split with. We only read names.</p></div>' +
        (S.flags.contactsDenied ? '<div class="notice amber">' + I('alert', 20) + '<span>Contacts are off. You can still add friends by phone number.</span></div>' : '');
      cta = '<button class="btn-cta" data-a="obContacts" data-v="allow">' + I('check', 20) + ' Allow contacts</button>' +
        '<button class="btn-link" data-a="obContacts" data-v="deny" style="align-self:center">Not now</button>';
    } else {
      var st = ob.upiStatus, status = '';
      if (st === 'invalid') status = '<div class="notice amber">' + I('alert', 20) + "<span>That UPI ID doesn't look right. Try name@bank.</span></div>";
      else if (st === 'verifying') status = '<div class="notice plain"><span class="spinner" style="width:20px;height:20px;border-width:3px"></span><span>Checking the name on this UPI ID\u2026</span></div>';
      else if (st === 'verified') status = '<div class="notice lime">' + I('shield', 20) + '<span><b>' + esc(ob.name) + '</b> \u00B7 verified name<br><span style="opacity:.8">Friends will see this before they pay you.</span></span></div>';
      body = '<div class="col gap16"><h1 style="font-size:28px;line-height:34px;letter-spacing:-.4px;font-weight:700">Where should friends pay you?</h1>' +
        '<p class="lav body-md">Add the UPI ID where your friends will send money.</p>' +
        '<input id="ob-upi" class="note-input" style="text-align:left" autocapitalize="off" autocomplete="off" spellcheck="false" value="' + esc(ob.upi) + '" placeholder="yourname@bank" aria-label="UPI ID" data-input="obUpi"' + (st === 'verifying' || st === 'verified' ? ' readonly' : '') + '>' +
        '' + status + '</div>';
      cta = st === 'verified'
        ? '<button class="btn-cta" data-a="obFinish">Finish ' + I('check', 20) + '</button>'
        : '<button class="btn-cta" data-a="obVerify"' + (!ob.upi.trim() || st === 'verifying' ? ' disabled' : '') + '>Verify</button>';
    }
    return SS.shell({
      main: '<div class="home-top">' + U.wordmark() + (step > 1 ? '<button class="btn-link" data-a="obBack">Back</button>' : '<span></span>') + '</div>' + dots + body,
      cta: U.ctaBar(cta)
    });
  };

  // ---------- home ----------
  function tabCard(t, idx) {
    var tot = M.tabTotals(t);
    var friends = M.friendIds(t);
    var pend = friends.filter(function (p) { return !M.CLOSED[t.status[p]]; });
    var action = '<button class="btn-lime-sm" data-a="openTab" data-id="' + t.id + '">Open ' + I('arrow', 16) + '</button>';
    for (var i = 0; i < pend.length; i++) {
      var ni = SS.nudgeInfo(t, pend[i]);
      if (ni.ok) { action = '<button class="btn-lime-sm" data-a="nudge" data-id="' + t.id + '" data-pid="' + pend[i] + '">Nudge ' + esc(SS.nameOf(pend[i])) + ' ' + I('arrow', 16) + '</button>'; break; }
    }
    var badge = t.settledAt ? '<span class="pill pill-count">SETTLED</span>' : '<span class="pill pill-count">' + tot.paidCount + '/' + tot.counted + ' paid</span>';
    return '<article class="tab-card' + (idx > 0 ? ' alt' : '') + '" role="button" tabindex="0" data-a="openTab" data-id="' + t.id + '">' +
      '<div class="row between" style="align-items:flex-start"><span class="sm" style="letter-spacing:.08em;text-transform:uppercase">' + esc(t.title) + '</span>' + badge + '</div>' +
      '<div class="font-dot card-amt">' + U.dot(t.totalPaise) + '</div>' +
      '<div class="row between">' + U.avatarStack(friends, 32, function (p) { return U.ring(SS.displayStatus(t, p)); }) + action + '</div></article>';
  }
  function oweCard(t) {
    var mine = t.shares.you;
    return '<article class="tab-card alt owe" role="button" tabindex="0" data-a="openOwe" data-id="' + t.id + '">' +
      '<div class="row between" style="align-items:flex-start"><span class="sm" style="letter-spacing:.08em;text-transform:uppercase">' + esc(t.title) + '</span>' +
      '<span class="pill pill-pending">' + esc(SS.nameOf(t.payerId)) + ' paid</span></div>' +
      '<div class="font-dot card-amt">' + U.dot(mine) + '</div>' +
      '<div class="row between"><span class="row gap8">' + U.avatar(t.payerId, 32, 'amber') + '<span class="sm lav">' + esc(SS.dueLabel(t) || 'No due date') + '</span></span>' +
      '<button class="btn-lime-sm" data-a="openOwe" data-id="' + t.id + '">Pay ' + esc(SS.nameOf(t.payerId)) + ' ' + I('arrow', 16) + '</button></div></article>';
  }
  function activityRow(ev) {
    var t = ev.tab, share, title, sub, badge, who = ev.pid, rg = 'purple', act = 'openTab';
    if (ev.kind === 'paid') {
      var st = t.status[ev.pid];
      share = t.shares[ev.pid]; title = esc(SS.nameOf(ev.pid)) + ' paid ' + M.fmt(share);
      sub = esc(t.title) + ' \u2022 ' + SS.ago(t.paidAt[ev.pid]); badge = U.statusBadge(st); rg = 'lime';
    } else if (ev.kind === 'you_paid') {
      share = t.shares.you; title = 'You paid ' + esc(SS.nameOf(t.payerId)) + ' ' + M.fmt(share);
      sub = esc(t.title) + ' \u2022 ' + SS.ago(t.paidAt.you); badge = U.statusBadge(t.status.you); rg = 'lime'; act = 'openOwe';
    } else {
      share = t.shares[ev.pid]; title = esc(SS.nameOf(ev.pid)) + ' owes ' + M.fmt(share);
      var due = SS.dueLabel(t);
      sub = esc(t.title) + ' \u2022 ' + (due || 'Sent');
      badge = ev.st === 'overdue' ? '<span class="pill pill-overdue">OVERDUE</span>' : '<span class="pill pill-pending">PENDING</span>';
      rg = ev.st === 'overdue' ? 'amber' : 'purple';
    }
    return '<button class="activity-row" data-a="' + act + '" data-id="' + t.id + '"><span class="row" style="min-width:0">' + U.avatar(who, 40, rg) +
      '<span class="col grow" style="min-width:0"><span class="trunc" style="font-size:16px;font-weight:600">' + title + '</span><span class="sm lav trunc">' + sub + '</span></span></span>' + badge + '</button>';
  }

  // Persistent group: who you usually split with, plus invite / join another house.
  function groupCard() {
    if (!SS.sync.on || !S.house) return '';
    var cur = S.house.code, list = SS.sync.houses().slice();
    if (!list.some(function (h) { return h.house === cur; })) list.unshift({ house: cur, houseName: S.house.name });
    var n = SS.sync.members.length;
    var rows = list.map(function (h) {
      var active = h.house === cur;
      return '<button class="activity-row" style="padding:14px' + (active ? ';border-color:var(--lime)' : '') + '" data-a="openGroupRow" data-h="' + esc(h.house) + '"><span class="col grow" style="min-width:0"><span class="trunc" style="font-size:16px;font-weight:600">' + esc(h.houseName) + '</span>' +
        (active ? '<span class="sm lav">' + n + (n === 1 ? ' person' : ' people') + '</span>' : '') + '</span>' +
        '<span style="display:inline-flex;transform:rotate(-90deg)">' + I('chevron', 18) + '</span></button>';
    }).join('');
    var k = M.simplify(SS.groupBalances()).length, open = SS.openPaymentCount();
    var simp = k < open
      ? '<div class="row between" style="gap:10px"><span class="sm lav">You could settle everything in ' + k + (k === 1 ? ' payment' : ' payments') + ' instead of ' + open + '</span><button class="btn-link" style="min-height:0;padding:0;font-size:14px;white-space:nowrap" data-a="sheet" data-s="simplify">See how</button></div>'
      : '';
    return '<section class="col gap12"><h2 class="label-up">My groups</h2><div class="col gap8">' + rows + '</div>' + simp +
      '<div class="row" style="gap:8px"><button class="btn-ghost" style="flex:1;min-height:44px;font-size:14px" data-a="openCreateGroup">' + I('plus', 18) + ' Create group</button>' +
      '<button class="btn-ghost" style="flex:1;min-height:44px;font-size:14px" data-a="openJoinHouse">' + I('people', 18) + ' Join a group</button></div></section>';
  }

  // ---------- group page: balances + activity ----------
  SS.screens.group = function () {
    var name = S.house ? S.house.name : 'Group';
    var members = SS.sync.members || [], me = SS.sync.me ? SS.sync.me() : null;
    var others = members.filter(function (m) { return m.id !== me; });
    var bal = others.map(function (m) {
      var b = SS.balanceWith(m.id), row;
      if (b > 0) row = '<span class="sm lime">owes you ' + M.fmt(b) + '</span>';
      else if (b < 0) row = '<span class="sm amber-t">you owe ' + M.fmt(-b) + '</span>';
      else row = '<span class="sm lav">settled up</span>';
      return '<div class="activity-row" style="cursor:default"><span class="row" style="min-width:0">' + U.avatar(m.id, 40, b > 0 ? 'lime' : (b < 0 ? 'amber' : 'purple')) +
        '<span class="trunc" style="font-size:16px;font-weight:600">' + esc(m.name) + '</span>' + (m.placeholder ? '<span class="pill pill-pending" style="font-size:11px">Invited</span>' : '') + '</span>' + row + '</div>';
    }).join('');
    var tabs = S.tabs.slice().sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
    var acts = tabs.map(function (t) {
      var tot = M.tabTotals(t), mine = t.payerId === 'you';
      var badge = t.settledAt ? '<span class="stamp stamp-settled">SETTLED \u2713</span>' : '<span class="pill pill-count">' + tot.paidCount + '/' + tot.counted + ' paid</span>';
      return '<button class="activity-row" style="padding:14px" data-a="' + (mine ? 'openTab' : 'openOwe') + '" data-id="' + t.id + '"><span class="col grow" style="min-width:0">' +
        '<span class="trunc" style="font-size:16px;font-weight:600">' + esc(t.title) + '</span><span class="sm lav trunc">' + esc(SS.nameOf(t.payerId)) + ' paid ' + M.fmt(t.totalPaise) + ' \u2022 ' + SS.ago(t.createdAt) + '</span></span>' + badge + '</button>';
    }).join('');
    var main = U.topbar(name) +
      '<div class="col"><h2 style="font-size:24px;font-weight:700">' + esc(name) + '</h2><span class="sm lav">' + plural(members.length, 'person', 'people') + '</span></div>' +
      '<section class="col gap12"><h2 class="label-up">Balances</h2>' + (bal || '<p class="sm lav">No one else has joined yet.</p>') + '</section>' +
      '<section class="col gap12"><h2 class="label-up">Activity</h2>' + (acts || '<div class="dashed-empty">' + I('receipt', 48, 'lime') + '<p class="body-md lav">No bills in this group yet.</p></div>') + '</section>' +
      '<div class="row" style="gap:8px"><button class="btn-ghost" style="flex:1" data-a="inviteShare">' + I('userplus', 18) + ' Invite friends</button>' +
      '<button class="btn-ghost" style="flex:1" data-a="newSplit">' + I('plus', 18) + ' Add expense</button></div>';
    return SS.shell({ main: main, dock: 'home' });
  };

  SS.screens.home = function () {
    var open = SS.openOwed(), owe = SS.oweTabs(), hist = SS.history();
    if (!open.length && !owe.length) return SS.screens.empty({ kind: hist.length ? 'clear' : 'first' });
    var nb = SS.netBalance();
    var pendingFriends = 0;
    open.forEach(function (t) { pendingFriends += M.friendIds(t).filter(function (p) { return !M.CLOSED[t.status[p]]; }).length; });
    var sign = nb.net > 0 ? '+' : (nb.net < 0 ? '\u2212' : '');
    var parts = [];
    if (open.length) parts.push(plural(pendingFriends, 'friend owes you', 'friends owe you'));
    if (owe.length) parts.push('You owe ' + M.fmt(nb.owe));
    parts.push(plural(open.length + owe.length, 'tab open', 'tabs open'));
    var heroLabel = nb.net < 0 ? 'YOU OWE' : 'NET BALANCE';
    var prog = '';
    if (open.length) {
      var pct = nb.receivable ? nb.collected * 100 / nb.receivable : 100;
      prog = '<div class="col gap8" style="padding-top:4px">' + U.progress(pct) +
        '<div class="row between"><span class="sm lime">' + Math.round(pct) + '% collected</span><span class="sm lav">' + M.fmt(nb.owed) + ' pending</span></div></div>';
    }
    var hero = '<section class="hero-card" aria-label="Net balance">' +
      '<svg class="card-rings" viewBox="0 0 342 220" fill="none"><circle cx="171" cy="108" r="56" stroke="#fff" stroke-width="1.2" stroke-dasharray="2 6"/><circle cx="171" cy="108" r="96" stroke="#fff" stroke-width="1.2" stroke-dasharray="2 7"/><circle cx="171" cy="108" r="136" stroke="#fff" stroke-dasharray="2 8"/></svg>' +
      '<div class="row between"><span class="hero-pill">' + heroLabel + '</span><i class="live-dot"></i></div>' +
      '<div class="col gap4"><div class="font-dot hero-amt">' + U.dot(nb.net === 0 ? 0 : Math.abs(nb.net), { sign: sign }) + '</div>' +
      '<p class="lav body-md">' + parts.join(' \u2022 ') + '</p></div>' + prog + '</section>';
    var main = '<div class="home-top">' + U.wordmark() + '<button class="profile-btn" data-a="sheet" data-s="profile" aria-label="Open profile">' + U.avatar('you', 48, 'lime') + '</button></div>' + U.installHint() + hero + groupCard();
    if (open.length) {
      main += '<section class="col gap12"><div class="row between"><h2 class="label-up">Active tabs</h2><span class="sm lime">' + open.length + ' open</span></div>' +
        open.map(tabCard).join('') + '</section>';
    }
    if (owe.length) {
      main += '<section class="col gap12"><div class="row between"><h2 class="label-up">You owe</h2><span class="sm amber-t">' + M.fmt(nb.owe) + '</span></div>' + owe.map(oweCard).join('') + '</section>';
    }
    var acts = SS.recentActivity();
    if (acts.length) main += '<section class="col gap12"><h2 class="label-up">Recent activity</h2><div class="col gap8">' + acts.map(activityRow).join('') + '</div></section>';
    return SS.shell({ main: main, dock: 'home' });
  };

  // ---------- empty states (first-run vs all-clear) ----------
  SS.screens.empty = function (p) {
    var clear = p.kind === 'clear';
    var last = SS.history()[0];
    var hero = '<section class="hero-card" style="align-items:center;text-align:center;gap:12px;padding:28px 24px">' +
      (clear ? '<span class="stamp stamp-settled" style="font-size:13px;padding:6px 12px;transform:rotate(-2deg)">ALL CLEAR \u2713</span>' : '<span class="hero-pill">WELCOME</span>') +
      '<div class="font-dot hero-amt xl">' + U.dot(0) + '</div>' +
      '<p style="font-size:18px;font-weight:600">' + (clear ? 'All settled up. Zero drama.' : "Nothing to settle yet.") + '</p></section>';
    var splitBtn = '<button class="btn-cta" data-a="newSplit">' + I('plus', 20) + ' Split a bill</button>';
    var card = clear
      ? '<div class="dashed-empty">' + I('receipt', 48, 'lime') + '<p class="body-md lav">Nothing open right now.' + (last ? '<br>Last one: <b style="color:#fff">' + esc(last.title) + '</b>, settled ' + SS.ago(last.settledAt) + '.' : '') + '</p>' +
        splitBtn + '<button class="btn-link" data-a="go" data-to="history">See history</button></div>'
      : '<div class="dashed-empty">' + I('receipt', 48, 'lime') + '<p class="body-md lav">No splits yet. Split dinner, cabs or coffee in a few taps.</p>' + splitBtn + '</div>';
    var main = '<div class="home-top">' + U.wordmark() + '<button class="profile-btn" data-a="sheet" data-s="profile" aria-label="Open profile">' + U.avatar('you', 48, 'lime') + '</button></div>' + U.installHint() +
      hero + card + groupCard();
    return SS.shell({ main: main, dock: 'home' });
  };

  // ---------- history ----------
  SS.screens.history = function () {
    var hist = SS.history();
    var main = '<div class="home-top"><h1 style="font-size:28px;line-height:34px;letter-spacing:-.4px;font-weight:700">History</h1><span class="sm lav">' + plural(hist.length, 'settled split', 'settled splits') + '</span></div>';
    if (!hist.length) {
      main += '<div class="dashed-empty">' + I('clock', 32, 'lime') + '<p class="body-md lav">No history yet. Settled splits show up here.</p></div>';
    } else {
      main += '<div class="col gap12">' + hist.map(function (t) {
        var n = Object.keys(t.shares).length;
        var mine = t.payerId === 'you';
        return '<button class="activity-row" style="padding:14px" data-a="' + (mine ? 'openTab' : 'openOwe') + '" data-id="' + t.id + '">' +
          '<span class="row" style="min-width:0">' + U.avatarStack(Object.keys(t.shares).filter(function (p) { return p !== 'you'; }).slice(0, 3), 34, function () { return 'lime'; }) +
          '<span class="col grow" style="min-width:0"><span class="trunc" style="font-size:16px;font-weight:600">' + esc(t.title) + '</span>' +
          '<span class="sm lav trunc">' + M.fmt(t.totalPaise) + ' \u2022 ' + n + ' people \u2022 ' + SS.ago(t.settledAt) + '</span></span></span>' +
          '<span class="stamp stamp-settled">SETTLED \u2713</span></button>';
      }).join('') + '</div>';
    }
    return SS.shell({ main: main, dock: 'history' });
  };
})();
