/* Screens C: tracker, celebration, sheets (settle, bill menu, delete, paid-by, due, profile). */
var SS = SS || {};
SS.screens = SS.screens || {};
(function () {
  var S = SS.state, U = SS.ui, M = SS.money, I = SS.icon;
  var esc = U.esc;

  function subText(tab, pid, st) {
    var share = M.fmt(tab.shares[pid]);
    switch (st) {
      case 'sent': return 'Owes ' + share + (tab.sharedAt ? ' \u2022 Sent ' + SS.ago(tab.sharedAt) : ' \u2022 Not shared yet');
      case 'seen': return 'Opened the Pass \u2022 Owes ' + share;
      case 'paying': return 'Paying now\u2026';
      case 'claimed': return 'Says paid ' + SS.ago(tab.claimedAt[pid]);
      case 'overdue': return 'Overdue \u2022 Owes ' + share;
      case 'paid': return 'Paid ' + SS.ago(tab.paidAt[pid]);
      case 'marked_cash': return 'Paid in cash ' + SS.ago(tab.paidAt[pid]);
      case 'marked_upi': return 'Paid via another UPI app ' + SS.ago(tab.paidAt[pid]);
      case 'waived': return 'Waived \u2022 you covered ' + share;
    }
    return '';
  }
  SS.subText = subText;

  function nudgeBtn(tab, pid) {
    var info = SS.nudgeInfo(tab, pid);
    var name = esc(SS.nameOf(pid));
    if (info.ok) return '<button class="btn-outline-lime" data-a="nudge" data-id="' + tab.id + '" data-pid="' + pid + '" aria-label="Nudge ' + name + '">' + I('bell', 16) + 'Nudge</button>';
    var label = { soon: 'Nudge in ' + Math.max(1, Math.ceil((info.waitMs || 0) / 60000)) + 'm', limited: 'Nudged today', max: 'Max nudges', unshared: 'Share first' }[info.reason] || 'Nudge';
    return '<button class="btn-outline-lime" disabled data-a="nudge" data-id="' + tab.id + '" data-pid="' + pid + '">' + I('bell', 16) + label + '</button>';
  }

  function friendRow(tab, pid) {
    var st = SS.displayStatus(tab, pid);
    var name = esc(SS.nameOf(pid));
    var head = '<div class="row">' + U.avatar(pid, 44, U.ring(st)) +
      '<div class="col grow" style="min-width:0"><span class="trunc" style="font-size:17px;font-weight:600">' + name + '</span><span class="sm lav trunc">' + esc(subText(tab, pid, st)) + '</span></div>' +
      (st === 'claimed' ? '' : U.statusBadge(st)) + '</div>';
    if (st === 'claimed') {
      return '<div class="receipt-row">' + head.replace('</div></div>', '</div></div>') +
        '<div class="claimed-box"><div class="row between">' + '<span style="font-size:14px;font-weight:600;color:#FDE68A">' + name + ' says he paid ' + M.fmt(tab.shares[pid]) + '. Confirm?</span>' + U.statusBadge('claimed') + '</div>' +
        '<div class="claimed-grid"><button class="btn-confirm" data-a="confirmReceived" data-id="' + tab.id + '" data-pid="' + pid + '">Confirm received</button>' +
        '<button class="btn-reject" data-a="notReceived" data-id="' + tab.id + '" data-pid="' + pid + '">Not received</button></div></div></div>';
    }
    var actions = '';
    if (st === 'sent' || st === 'seen' || st === 'overdue') {
      actions = '<div class="row-actions">' + nudgeBtn(tab, pid) +
        '<button class="btn-ghost" style="min-height:40px;font-size:13px;padding:0 14px" data-a="openSettle" data-id="' + tab.id + '" data-pid="' + pid + '">Mark as paid</button>' +
        '</div>';
    } else if (st === 'paying') {
      actions = '<div class="row-actions"><span class="sm lav">Waiting for the payment to land\u2026</span>' +
        '</div>';
    }
    return '<div class="receipt-row">' + head + actions + '</div>';
  }

  SS.screens.tracker = function (p) {
    var tab = SS.tabById(p.id);
    if (!tab) return SS.screens.errorState({ kind: 'missing' });
    var tot = M.tabTotals(tab), friends = M.friendIds(tab);
    var settled = !!tab.settledAt, locked = M.isLocked(tab);
    var waivedN = friends.filter(function (f) { return tab.status[f] === 'waived'; }).length;
    var dueL = SS.dueLabel(tab);
    var pill = settled ? 'SETTLED \u2713' : 'LIVE TAB \u2022 ' + tot.paidCount + ' of ' + tot.counted + ' paid';
    var subHero = settled
      ? '<p class="lav body-md">' + tot.paidCount + ' paid' + (waivedN ? ' \u00B7 ' + waivedN + ' waived (' + M.fmt(tot.waived) + ')' : '') + '</p>'
      : '<div class="row between"><span class="sm lav">' + esc(dueL || 'No due date') + '</span><span class="sm lime">' + M.fmt(tot.pending) + ' pending</span></div>';
    var hero = '<section class="hero-card violet" aria-label="Progress">' +
      '<svg class="card-rings" viewBox="0 0 342 200" fill="none"><circle cx="280" cy="40" r="90" stroke="#fff" stroke-width="1.2" stroke-dasharray="2 7"/></svg>' +
      '<div class="row between"><span class="hero-pill">' + pill + '</span><i class="live-dot"' + (settled ? ' style="opacity:.4"' : '') + '></i></div>' +
      '<div class="row" style="align-items:baseline;gap:8px;flex-wrap:wrap"><span class="font-dot hero-amt">' + U.dot(tot.collected) + '</span><span class="lav" style="font-size:15px">/ ' + M.fmt(tot.receivable) + ' collected</span></div>' +
      U.progress(tot.pct, 'tall') + subHero + '</section>';
    var eq = friends.every(function (f) { return tab.shares[f] === tab.shares[friends[0]]; });
    var main = U.topbar(tab.title, { right: '<button class="icon-btn" data-a="sheet" data-s="billmenu" data-id="' + tab.id + '" aria-label="More options">' + I('more', 22) + '</button>' }) + hero;
    if (locked && !settled) main += '<div class="lock-note">' + I('lock', 16) + '<span>Someone already paid, so this bill is locked. Add another expense instead.</span></div>';
    main += '<div class="row between"><h2 class="label-up">Squad receipt</h2>' + (eq ? '<span class="sm lav">' + M.fmt(tab.shares[friends[0]]) + ' / each</span>' : '<span class="sm lav">Shares differ</span>') + '</div>' +
      '<div class="receipt-list">' + friends.map(function (f) { return friendRow(tab, f); }).join('') + '</div>';
    var cta = U.ctaBar(settled
      ? '<button class="btn-cta" data-a="go" data-to="home">Back to home</button>'
      : '<button class="btn-cta" data-a="tabShare" data-id="' + tab.id + '">Share on WhatsApp ' + I('arrow', 20) + '</button>');
    return SS.shell({ main: main, cta: cta });
  };

  // ---------- celebration ----------
  SS.screens.celebrate = function (p) {
    var tab = SS.tabById(p.tabId);
    var colors = ['#B8EA7C', '#8B5CF6', '#F59E0B', '#FFFFFF', '#4F46E5'];
    var conf = '';
    for (var i = 0; i < 30; i++) {
      var r1 = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1, r2 = Math.abs(Math.sin(i * 78.233) * 12345.678) % 1;
      conf += '<i class="confetti" style="left:' + Math.round(r1 * 100) + '%;background:' + colors[i % colors.length] + ';animation-duration:' + (2.2 + r2 * 2).toFixed(2) + 's;animation-delay:' + (r2 * .8).toFixed(2) + 's;--r:' + Math.round(360 + r1 * 540) + 'deg"></i>';
    }
    var tot = tab ? M.tabTotals(tab) : null;
    var waivedN = tab ? M.friendIds(tab).filter(function (f) { return tab.status[f] === 'waived'; }).length : 0;
    return '<div class="dot-grid"></div>' + conf + '<div class="celebrate-body">' +
      '<span class="stamp stamp-settled stamp-big pop">SETTLED \u2713</span>' +
      '<h1 style="font-size:32px;line-height:38px;letter-spacing:-.4px;font-weight:700">Fully settled.<br><span class="lime" style="font-style:italic">Zero drama.</span></h1>' +
      (tab ? '<div class="font-dot hero-amt">' + U.dot(tot.collected) + '</div><p class="lav body-md">' + esc(tab.title) + ' \u2022 ' + tot.paidCount + ' paid' + (waivedN ? ' \u00B7 ' + waivedN + ' waived' : '') + '</p>' : '') +
      '<div style="align-self:center">' + I('wand', 48, 'lime') + '</div>' +
      '<button class="btn-cta" style="margin-top:8px" data-a="celebrateDone">Back to home</button></div>';
  };
  SS.onEnter.celebrate = function () { clearTimeout(SS._celT); SS._celT = setTimeout(function () { if (S.route.name === 'celebrate') { SS.act.celebrateDone(); SS.touch(); } }, 6000); };

  // ---------- sheets ----------
  SS.sheets = {
    render: function () {
      var sh = S.sheet;
      if (!sh) return '';
      var body = '';
      if (sh.type === 'settle') body = settleSheet(sh);
      else if (sh.type === 'billmenu') body = billMenu(sh);
      else if (sh.type === 'delete') body = deleteSheet(sh);
      else if (sh.type === 'paidby') body = paidBySheet();
      else if (sh.type === 'due') body = dueSheet();
      else if (sh.type === 'profile') body = profileSheet();
      else if (sh.type === 'payapp') body = payAppSheet();
      else if (sh.type === 'install') body = installSheet();
      else if (sh.type === 'joinhouse') body = joinHouseSheet();
      else if (sh.type === 'simplify') body = simplifySheet();
      else if (sh.type === 'creategroup') body = createGroupSheet();
      else if (sh.type === 'phone') body = phoneSheet();
      return '<div class="scrim" data-a="closeSheet"></div><div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>' + body + '</div>';
    }
  };

  function settleSheet(sh) {
    var tab = SS.tabById(sh.id); if (!tab) return '';
    var pid = sh.pid, share = tab.shares[pid], name = esc(SS.nameOf(pid));
    var opts = [
      ['cash', 'cash', 'Paid in cash', 'You got the cash from ' + name],
      ['upi', 'wallet', 'Paid via another UPI app', name + ' sent it from a different app'],
      ['waive', 'heart', 'Waive this share', "You'll cover " + M.fmt(share) + ". It won't count as collected."]
    ];
    var cta = sh.opt === 'waive' ? 'Waive ' + M.fmt(share) : 'Confirm paid \u2713';
    return '<div class="col gap12" style="align-items:center">' + U.avatar(pid, 72, 'lime') + '<h2 style="font-size:24px;line-height:30px;font-weight:700;letter-spacing:-.3px">Settle ' + name + "'s share?</h2>" +
      '<div class="font-dot sheet-amt">' + U.dot(share) + '</div></div>' +
      '<div class="col gap8">' + opts.map(function (o) {
        return '<button class="option' + (sh.opt === o[0] ? ' on' : '') + '" data-a="settleOpt" data-o="' + o[0] + '" role="radio" aria-checked="' + (sh.opt === o[0]) + '">' +
          '<span style="color:' + (sh.opt === o[0] ? 'var(--lime)' : 'var(--lav)') + '">' + I(o[1], 22) + '</span><span class="col"><span style="font-size:16px;font-weight:600">' + o[2] + '</span><span class="sub">' + o[3] + '</span></span><i class="radio"></i></button>';
      }).join('') + '</div>' +
      '<button class="btn-cta" data-a="settleConfirm">' + cta + '</button><button class="btn-link" style="align-self:center" data-a="closeSheet">Cancel</button>';
  }

  function billMenu(sh) {
    var tab = SS.tabById(sh.id); if (!tab) return '';
    var locked = M.isLocked(tab);
    return '<h2 style="font-size:18px;font-weight:700">' + esc(tab.title) + '</h2><div class="col">' +
      '<button class="menu-item"' + (locked ? ' disabled' : ' data-a="editBill" data-id="' + tab.id + '"') + '>' + I('edit', 22) + '<span>Edit bill' + (locked ? '<span class="sub">Locked after the first payment</span>' : '') + '</span></button>' +
      '<button class="menu-item" data-a="addExpense" data-id="' + tab.id + '">' + I('plus', 22) + '<span>Add another expense<span class="sub">Same squad, new bill</span></span></button>' +
      '<button class="menu-item" data-a="tabShare" data-id="' + tab.id + '">' + I('chat', 22) + '<span>Share requests again</span></button>' +
      '<button class="menu-item danger"' + (locked ? ' disabled' : ' data-a="deleteAsk" data-id="' + tab.id + '"') + '>' + I('trash', 22) + '<span>Delete bill' + (locked ? '<span class="sub">Can\'t delete after someone has paid</span>' : '') + '</span></button></div>' +
      '<button class="btn-link" style="align-self:center" data-a="closeSheet">Close</button>';
  }
  function deleteSheet(sh) {
    var tab = SS.tabById(sh.id); if (!tab) return '';
    return '<div class="col gap12 center" style="align-items:center"><div style="width:64px;height:64px;border-radius:50%;display:grid;place-items:center;background:rgba(245,158,11,.14);border:1.5px solid var(--amber);color:var(--amber-t)">' + I('trash', 28) + '</div>' +
      '<h2 style="font-size:22px;font-weight:700">Delete ' + esc(tab.title) + '?</h2><p class="lav body-md">Friends\' Pass links will stop working. This can\'t be undone.</p></div>' +
      '<button class="btn-reject" style="min-height:56px;font-size:16px" data-a="deleteDo" data-id="' + tab.id + '">Delete bill</button><button class="btn-link" style="align-self:center" data-a="closeSheet">Cancel</button>';
  }
  function paidBySheet() {
    var d = S.draft; if (!d) return '';
    return '<h2 style="font-size:20px;font-weight:700">Who paid the bill?</h2><div class="col gap8">' + d.squad.filter(function (pid) { return !(SS.PEOPLE[pid] && SS.PEOPLE[pid].placeholder); }).map(function (pid) {
      return '<button class="option' + (d.payerId === pid ? ' on' : '') + '" data-a="setPayer" data-pid="' + pid + '">' + U.avatar(pid, 40, d.payerId === pid ? 'lime' : 'purple') +
        '<span style="font-size:16px;font-weight:600">' + esc(SS.nameOf(pid)) + '</span><i class="radio"></i></button>';
    }).join('') + '</div><button class="btn-link" style="align-self:center" data-a="closeSheet">Close</button>';
  }
  function dueSheet() {
    var d = S.draft; if (!d) return '';
    return '<h2 style="font-size:20px;font-weight:700">Due date</h2><div class="col gap8">' + ['none', 'today', 'tomorrow', '3d', '7d'].map(function (c) {
      return '<button class="option' + (d.due === c ? ' on' : '') + '" data-a="setDue" data-v="' + c + '">' + I('calendar', 22, 'lav') + '<span style="font-size:16px;font-weight:600">' + esc(SS.dueChoiceLabel(c)) + '</span><i class="radio"></i></button>';
    }).join('') + '</div><button class="btn-link" style="align-self:center" data-a="closeSheet">Close</button>';
  }
  function payAppSheet() {
    var ps = S.pass, tab = ps && SS.tabById(ps.tabId); if (!tab) return '';
    var who = SS.PEOPLE[tab.payerId] || { name: 'them', upi: '' };
    var amt = tab.shares[ps.pid], note = tab.title;
    if (SS.payerWaiting(tab)) return '<div class="notice plain">' + I('hourglass', 20) + '<span>Waiting for ' + esc(who.name) + ' to open super.split</span></div><button class="btn-link" style="align-self:center" data-a="closeSheet">Close</button>';
    return '<div class="col gap12" style="align-items:center"><h2 style="font-size:22px;line-height:28px;font-weight:700">Pay ' + esc(who.name) + '</h2>' +
      '<div class="font-dot sheet-amt">' + U.dot(amt) + '</div><p class="lav body-md center">Choose your UPI app. It opens with the amount filled in.</p></div>' +
      '<div class="col gap8">' + SS.link.APPS.map(function (a) {
        return '<a class="option" data-a="payOpened" href="' + esc(SS.link.appUrl(a.id, who.upi, who.name, amt, note)) + '">' + I('wallet', 22, 'lime') + '<span class="col"><span style="font-size:16px;font-weight:600">' + a.name + '</span></span></a>';
      }).join('') +
      '<button class="option" data-a="copyUpi">' + I('copy', 22, 'lav') + '<span class="col"><span style="font-size:16px;font-weight:600">Copy UPI ID</span><span class="sub">' + esc(who.upi) + '</span></span></button></div>' +
      '<button class="btn-link" style="align-self:center" data-a="closeSheet">Cancel</button>';
  }

  // Add to Home Screen: iOS only installs from Safari's Share menu, so we show the steps.
  function installSheet() {
    var step = function (n, t) { return '<div class="option" style="cursor:default"><span class="lime" style="font-weight:700;font-size:18px;width:22px">' + n + '</span><span style="font-size:16px;font-weight:600">' + t + '</span></div>'; };
    return '<div class="col gap12" style="align-items:center"><img src="icons/favicon-32.png" width="56" height="56" alt="" style="border-radius:14px"><h2 style="font-size:22px;line-height:28px;font-weight:700">Add super.split to your Home Screen</h2>' +
      '<p class="lav body-md center">Opens like an app and lets you get nudges. Safari and the Home Screen app keep separate data, so sign in again once after installing.</p></div>' +
      '<div class="col gap8">' + step(1, 'Tap <b>Share</b> in Safari\u2019s toolbar') + step(2, 'Choose <b>Add to Home Screen</b>') + step(3, 'Tap <b>Add</b>, then open super.split from your Home Screen') + '</div>' +
      '<button class="btn-cta" data-a="closeSheet">Got it</button>';
  }

  function joinHouseSheet() {
    var j = S.joinHouse || {};
    return '<div class="col gap12"><h2 style="font-size:22px;line-height:28px;font-weight:700">Join a group</h2><p class="lav body-md">Enter the code a friend shared. Bills stay separate in each group.</p></div>' +
      '<div class="col gap8"><input id="jh-code" class="note-input" style="text-align:left" value="' + esc(j.code || '') + '" data-input="jhCode" maxlength="6" placeholder="Group code" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="done" aria-label="Group code">' +
      '</div>' +
      (j.err ? '<div class="notice amber">' + I('alert', 20) + '<span>' + esc(j.err) + '</span></div>' : '') +
      '<button class="btn-cta" data-a="joinHouseSubmit"' + (j.busy ? ' disabled' : '') + '>' + (j.busy ? 'Please wait\u2026' : 'Join group') + '</button>' +
      '<button class="btn-link" style="align-self:center" data-a="closeSheet">Cancel</button>';
  }

  function phoneSheet() {
    var f = S.phoneForm || {};
    return '<div class="col gap12"><h2 style="font-size:22px;line-height:28px;font-weight:700">Add your mobile number</h2><p class="lav body-md">So friends can add you to their groups, and you can keep one identity everywhere.</p></div>' +
      '<input id="pf-phone" class="note-input" style="text-align:left" value="' + esc(f.phone || '') + '" data-input="pfPhone" inputmode="numeric" placeholder="10-digit mobile number" autocomplete="tel-national" enterkeyhint="done" aria-label="Mobile number">' +
      (f.err ? '<div class="notice amber">' + I('alert', 20) + '<span>' + esc(f.err) + '</span></div>' : '') +
      '<button class="btn-cta" data-a="phoneSubmit"' + (f.busy ? ' disabled' : '') + '>' + (f.busy ? 'Please wait\u2026' : 'Save') + '</button>' +
      '<button class="btn-link" style="align-self:center" data-a="closeSheet">Not now</button>';
  }
  function createGroupSheet() {
    var c = S.createGroup || {};
    return '<div class="col gap12"><h2 style="font-size:22px;line-height:28px;font-weight:700">Create group</h2><p class="lav body-md">Bills stay separate in each group. Invite friends with its code.</p></div>' +
      '<input id="cg-name" class="note-input" style="text-align:left" value="' + esc(c.name || '') + '" data-input="cgName" maxlength="30" placeholder="Group name" autocomplete="off" enterkeyhint="done" aria-label="Group name">' +
      (c.err ? '<div class="notice amber">' + I('alert', 20) + '<span>' + esc(c.err) + '</span></div>' : '') +
      '<button class="btn-cta" data-a="createGroupSubmit"' + (c.busy ? ' disabled' : '') + '>' + (c.busy ? 'Please wait\u2026' : 'Create group') + '</button>' +
      '<button class="btn-link" style="align-self:center" data-a="closeSheet">Cancel</button>';
  }

  function housesList() {
    var cur = S.house && S.house.code, hs = SS.sync.houses().filter(function (h) { return h.house !== cur; });
    return hs.map(function (h) {
      return '<button class="option" data-a="switchHouse" data-h="' + esc(h.house) + '">' + I('people', 22, 'lav') + '<span class="col"><span style="font-size:16px;font-weight:600">' + esc(h.houseName) + '</span><span class="sub">Switch to this group</span></span></button>';
    }).join('');
  }

  function simplifySheet() {
    var tr = M.simplify(SS.groupBalances());
    var rows = tr.map(function (t) {
      var verb = t.from === 'you' ? 'You pay ' : esc(SS.nameOf(t.from)) + ' pays ';
      return '<div class="option" style="cursor:default"><span style="color:var(--lime)">' + I('arrow', 22) + '</span><span style="font-size:16px;font-weight:600">' + verb + esc(SS.nameOf(t.to)) + ' ' + M.fmt(t.paise) + '</span></div>';
    }).join('');
    return '<h2 style="font-size:22px;font-weight:700">Settle in ' + tr.length + (tr.length === 1 ? ' payment' : ' payments') + '</h2>' +
      '<p class="lav body-md">A suggestion only. Nothing changes until people pay their own requests.</p><div class="col gap8">' + rows + '</div>' +
      '<button class="btn-link" style="align-self:center" data-a="closeSheet">Close</button>';
  }
  function profileSheet() {
    var iosHint = SS.pwa && SS.pwa.isIosSafari && !SS.pwa.standalone;
    var canInstall = SS.pwa && SS.pwa.canInstall;
    var install = canInstall
      ? '<button class="option" data-a="installApp">' + I('plus', 22, 'lime') + '<span class="col"><span style="font-size:16px;font-weight:600">Install app</span><span class="sub">Add super.split to your home screen</span></span></button>'
      : iosHint ? '<button class="option" data-a="sheet" data-s="install">' + I('plus', 22, 'lime') + '<span class="col"><span style="font-size:16px;font-weight:600">Add to Home Screen</span><span class="sub">Use it like an app</span></span></button>' : '';
    var live = SS.sync.on;
    var group = live ? '<div class="option" style="cursor:default">' + I('people', 22, 'lime') + '<span class="col"><span style="font-size:16px;font-weight:600">' + esc(S.house ? S.house.name : 'Your group') + '</span><span class="sub">Group code ' + esc(S.house ? S.house.code : '') + ' \u2022 ' + SS.sync.members.length + ' people</span></span></div>' +
      '<button class="option" data-a="inviteShare">' + I('userplus', 22, 'lav') + '<span style="font-size:16px;font-weight:600">Invite to this group</span></button>' + housesList() : '';
    var icons = '<div class="col gap8"><span class="sub">Home Screen icon</span><p class="lav sm" style="margin-top:-4px">Changes the app icon on your phone. The app itself looks the same.</p><div style="display:flex;gap:8px">' + ['dark', 'lime'].map(function (v) {
      var on = (SS.icons ? SS.icons.get() : 'dark') === v;
      return '<button class="option" style="flex:1;justify-content:center' + (on ? ';border-color:var(--lime)' : '') + '" data-a="setIcon" data-v="' + v + '"><img src="icons/' + (v === 'lime' ? 'lime/' : '') + 'favicon-32.png" width="32" height="32" alt="" style="border-radius:8px"><span style="font-size:16px;font-weight:600;text-transform:capitalize">' + v + '</span></button>';
    }).join('') + '</div></div>';
    return '<div class="col gap12" style="align-items:center">' + U.avatar('you', 72, 'lime') + '<h2 style="font-size:24px;font-weight:700">' + esc(SS.userName()) + '</h2>' +
      '<span class="pill pill-count" style="gap:8px">' + I('shield', 14) + esc(S.user.vpa || 'No UPI ID') + '</span></div>' +
      '<div class="col gap8">' + group + '</div>' + (install ? '<div class="col gap8">' + install + '</div>' : '') +
      '<button class="option" data-a="toggleFlag" data-f="reducedMotion">' + I('sliders', 22, 'lav') + '<span class="col"><span style="font-size:16px;font-weight:600">Reduce motion</span><span class="sub">' + (S.flags.reducedMotion ? 'On' : 'Off') + '</span></span></button>' +
      icons +
      '<button class="option" data-a="logout">' + I('logout', 22, 'lav') + '<span style="font-size:16px;font-weight:600">Log out</span></button>' +
      '<button class="btn-link" style="align-self:center" data-a="closeSheet">Close</button>';
  }
})();
