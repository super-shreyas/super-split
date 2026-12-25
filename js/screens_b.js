/* Screens B: New Split (equal / exact / percent), add friends, share preview. */
var SS = SS || {};
SS.screens = SS.screens || {};
(function () {
  var S = SS.state, U = SS.ui, M = SS.money, I = SS.icon;
  var esc = U.esc;

  // Dot-matrix text for a half-typed amount: "2400." -> "₹2,400."
  function typedDot(str) {
    var parts = String(str).split('.');
    var whole = M.groupIndian(parts[0] === '' ? '0' : String(parseInt(parts[0], 10) || 0));
    var html = '<span class="rupee-mark">\u20B9</span>';
    for (var i = 0; i < whole.length; i++) html += whole[i] === ',' ? '<span class="comma-tight">,</span>' : whole[i];
    if (str.indexOf('.') !== -1) html += '<span class="comma-tight">.</span>' + parts[1];
    return html;
  }

  function keypad(d) {
    var target = d.kp.target;
    var label = target === 'amount' ? 'Total bill' : esc(SS.nameOf(target)) + "'s amount";
    var keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back'];
    return '<div class="keypad-dock"><div class="keypad-top"><span class="label-up" style="font-size:12px">' + label + '</span>' +
      '<button class="done-btn" data-a="kpDone">Done</button></div><div class="keypad-grid">' +
      keys.map(function (k) {
        return '<button class="keypad-key" data-a="key" data-k="' + k + '" aria-label="' + (k === 'back' ? 'Backspace' : k) + '">' + (k === 'back' ? I('backspace', 24) : k) + '</button>';
      }).join('') + '</div></div>';
  }

  function squadStrip(d) {
    var items = d.squad.map(function (pid) {
      var removable = pid !== 'you' && pid !== d.payerId;
      return '<div class="squad-item"><span class="av-wrap">' + U.avatar(pid, 52, 'lime') +
        (removable ? '<button class="remove-badge" data-a="rmSquad" data-pid="' + pid + '" aria-label="Remove ' + esc(SS.nameOf(pid)) + '">' + I('x', 12) + '</button>' : '') +
        '</span><span class="trunc" style="max-width:56px">' + esc(SS.nameOf(pid)) + '</span></div>';
    }).join('');
    items += '<div class="squad-item"><button class="add-btn" data-a="go" data-to="friends" aria-label="Add friends">' + I('plus', 22) + '</button><span>+ Add</span></div>';
    return '<section class="col gap12"><div class="row between"><h2 class="label-up">Split with</h2><span class="sm lime">' + d.squad.length + ' selected</span></div><div class="squad">' + items + '</div></section>';
  }

  function equalReadout(d, total, shares) {
    var ids = d.squad;
    var vals = ids.map(function (p) { return shares[p]; });
    var base = Math.min.apply(null, vals);
    var r = total - base * ids.length;
    var note, rows = '';
    if (total <= 0) note = '<span class="note-pill note-lime">Enter an amount to see the split</span>';
    else if (r === 0) note = '<span class="note-pill note-lime">' + I('check', 14) + ' Splits evenly</span>';
    else {
      var names = ids.filter(function (p) { return shares[p] > base; }).map(function (p) { return SS.nameOf(p); });
      note = '<span class="note-pill note-amber">' + M.fmt(r) + ' spare goes to ' + esc(names.join(' & ')) + '</span>';
      rows = '<div class="breakdown-card">' + ids.map(function (p) {
        return '<div class="breakdown-row">' + U.avatar(p, 32, 'lime') + '<span class="grow" style="font-weight:600">' + esc(SS.nameOf(p)) + '</span><span class="font-dot" style="font-size:22px">' + U.dot(shares[p]) + '</span></div>';
      }).join('') + '</div>';
    }
    return '<section class="hero-card readout" style="padding:18px;gap:10px"><div class="row between"><span style="font-size:16px;color:var(--lav)">Each person pays</span>' +
      '<span class="font-dot big">' + U.dot(total > 0 ? base : 0) + '</span></div>' + note + '</section>' + rows;
  }

  function exactBody(d, total) {
    var ids = d.squad;
    var left = total - M.sum(d.exact, ids);
    var banner = left > 0
      ? '<div class="banner banner-amber">' + I('alert', 20) + '<span>' + M.fmt(left) + ' left to assign</span></div>'
      : left < 0 ? '<div class="banner banner-amber">' + I('alert', 20) + '<span>' + M.fmt(-left) + ' over the total</span></div>'
        : '<div class="banner banner-lime">' + I('check', 20) + '<span>Balanced \u2022 \u20B90 left</span></div>';
    var rows = ids.map(function (pid) {
      var focused = d.kp && d.kp.target === pid;
      var label = SS.nameOf(pid) + (pid === d.payerId ? ' (Paid)' : '');
      var rg = focused ? 'amber' : (pid === 'you' ? 'lime' : 'purple');
      var val = focused ? '<span class="font-dot" style="font-size:18px">' + typedDot(d.exactStr[pid] === undefined ? '' : d.exactStr[pid]) + '</span><i class="cursor" style="height:18px;width:2px"></i>' : M.fmt(d.exact[pid]);
      var cls = focused ? ' amber' : (left === 0 && d.edited[pid] ? ' lime' : '');
      return '<div class="participant' + cls + '">' + U.avatar(pid, 44, rg) + '<span class="grow trunc" style="font-size:16px;font-weight:600">' + esc(label) + '</span>' +
        '<button class="amount-pill' + (focused ? ' amber' : (left === 0 && d.edited[pid] ? ' lime' : '')) + '" data-a="kpOpen" data-t="' + pid + '" aria-label="Edit ' + esc(SS.nameOf(pid)) + ' amount">' + val + '</button></div>';
    }).join('');
    var ab = M.autoBalance(d.exact, ids, d.edited, d.focus, total, d.payerId, SS.nameOf);
    var chip = '';
    if (ab && ab.ok) chip = '<button class="helper-chip" data-a="autoBalance">' + I('wand', 18) + esc(ab.label) + '</button>';
    else if (ab) chip = '<button class="helper-chip" disabled>' + I('alert', 18) + "Can't auto-balance. Edit a row.</button>";
    return banner + '<div class="col gap8">' + rows + '</div>' + chip;
  }

  function percentBody(d, total) {
    var ids = d.squad;
    var shares = M.splitPercent(total, d.pct, ids, d.payerId);
    var rows = ids.map(function (pid) {
      var v = d.pct[pid];
      var locked = !!d.locked[pid];
      var others = ids.some(function (o) { return o !== pid && !d.locked[o]; });
      var dis = locked || !others;
      return '<div class="pct-row" data-prow="' + pid + '"><div class="row">' + U.avatar(pid, 40, pid === 'you' ? 'lime' : 'purple') +
        '<span class="col grow"><span style="font-size:16px;font-weight:600">' + esc(SS.nameOf(pid)) + '</span><span class="sm lav" data-pamt="' + pid + '">' + M.fmt(shares[pid]) + '</span></span>' +
        '<span class="pct-pill" data-ppct="' + pid + '">' + v + '%</span>' +
        '<button class="lock-btn' + (locked ? ' on' : '') + '" data-a="togglePctLock" data-pid="' + pid + '" aria-label="' + (locked ? 'Unlock' : 'Lock') + ' ' + esc(SS.nameOf(pid)) + '">' + I(locked ? 'lock' : 'unlock', 18) + '</button></div>' +
        '<input class="range" type="range" min="0" max="100" step="1" value="' + v + '" data-range="' + pid + '"' + (dis ? ' disabled' : '') +
        ' style="background:linear-gradient(90deg,#B8EA7C ' + v + '%,rgba(255,255,255,.16) ' + v + '%)" aria-label="' + esc(SS.nameOf(pid)) + ' percent"></div>';
    }).join('');
    return '<div class="banner banner-lime" data-pbanner>' + I('check', 20) + '<span>100% allocated \u2022 Balanced</span></div><div class="col gap8">' + rows + '</div>';
  }

  SS.screens.newSplit = function () {
    var d = S.draft;
    var total = SS.draftTotal(d);
    var shares = SS.draftShares(d);
    var chk = SS.draftCheck(d);
    var focusedAmt = d.kp && d.kp.target === 'amount';
    var main = U.topbar(d.editTabId ? 'Edit split' : 'New Split', {});
    var typed = d.amountStr;
    var amtHtml = typed === '' ? U.dot(0) : typedDot(typed);
    if (d.mode === 'equal') {
      main += '<section class="hero-card violet input-card' + (focusedAmt ? ' focused' : '') + '" data-a="kpOpen" data-t="amount">' +
        '<span class="hero-pill">TOTAL BILL</span>' +
        '<div class="amt-line font-dot' + (typed === '' ? ' empty' : '') + '">' + amtHtml + (focusedAmt ? '<i class="cursor"></i>' : '') + '</div>' +
        '<input id="note" class="note-input" maxlength="40" placeholder="What\'s this for?" value="' + esc(d.note) + '" data-input="note" aria-label="What is this for"></section>';
    } else {
      main += '<button class="summary-strip" data-a="kpOpen" data-t="amount"><span class="font-dot" style="font-size:26px">' + U.dot(total) + '</span>' +
        '<span class="grow trunc lav" style="font-size:14px">' + esc(d.note || 'No note') + ' \u2022 Paid by ' + esc(SS.nameOf(d.payerId)) + '</span><span class="sm lime">Edit</span></button>';
    }
    main += '<div class="chip-row"><button class="meta-chip" data-a="sheet" data-s="paidby"><span><small>Paid by</small>' + esc(SS.nameOf(d.payerId)) + '</span>' + I('chevron', 16) + '</button>' +
      '<button class="meta-chip" data-a="sheet" data-s="due"><span><small>Due</small>' + esc(SS.dueChoiceLabel(d.due)) + '</span>' + I('chevron', 16) + '</button></div>';
    main += '<div class="seg" role="tablist">' + [['equal', 'Equal'], ['exact', 'Exact \u20B9'], ['percent', '%']].map(function (m) {
      return '<button role="tab" class="' + (d.mode === m[0] ? 'on' : '') + '" data-a="setMode" data-m="' + m[0] + '">' + m[1] + '</button>';
    }).join('') + '</div>';
    main += squadStrip(d);
    if (d.mode === 'equal') main += equalReadout(d, total, shares);
    else if (d.mode === 'exact') main += exactBody(d, total);
    else main += percentBody(d, total);

    var cta;
    if (d.kp) cta = keypad(d);
    else {
      var label = chk.ok ? (d.editTabId ? 'Save changes' : 'Split ' + M.fmt(total)) : chk.reason;
      cta = U.ctaBar('<button class="btn-cta"' + (chk.ok ? ' data-a="createSplit"' : ' disabled') + '>' + esc(label) + '</button>');
    }
    return SS.shell({ main: main, cta: cta });
  };
  SS.onEnter.newSplit = function () { };

  // ---------- add friends ----------
  SS.screens.friends = function () {
    var d = S.draft;
    var q = (d.search || '').toLowerCase();
    var list = (S.demo ? SS.CONTACTS : []).concat(Object.keys(SS.PEOPLE).filter(function (p) { return /^g\d+$/.test(p); }));
    var contacts = S.flags.contactsDenied ? list.filter(function (p) { return /^g\d+$/.test(p); }) : list;
    contacts = contacts.filter(function (p) { return !q || SS.nameOf(p).toLowerCase().indexOf(q) !== -1; });
    var sel = d.squad.filter(function (p) { return p !== 'you'; });
    var main = U.topbar('Add flatmates') +
      '<div class="search-shell">' + I('search', 20, 'lav') + '<input id="friend-search" class="search-input" placeholder="Search flatmates" value="' + esc(d.search) + '" data-input="search" aria-label="Search contacts"></div>';
    if (S.flags.contactsDenied) main += '<div class="notice amber">' + I('alert', 20) + '<span>Contacts are off, so only friends you add by number show here. <button class="btn-link" style="min-height:0;padding:0" data-a="toast" data-t="Open Settings to allow contacts (demo)">Open settings</button></span></div>';
    if (sel.length) {
      main += '<div class="squad">' + sel.map(function (p) {
        return '<div class="squad-item"><span class="av-wrap">' + U.avatar(p, 48, 'lime') + '<button class="remove-badge" data-a="rmSquad" data-pid="' + p + '" aria-label="Remove ' + esc(SS.nameOf(p)) + '">' + I('x', 12) + '</button></span><span class="trunc" style="max-width:56px">' + esc(SS.nameOf(p)) + '</span></div>';
      }).join('') + '</div>';
    }
    main += '<div class="col gap8">' + (contacts.length ? contacts.map(function (p) {
      var on = d.squad.indexOf(p) !== -1;
      return '<button class="contact-row' + (on ? ' on' : '') + '" data-a="toggleFriend" data-pid="' + p + '">' + U.avatar(p, 44, on ? 'lime' : 'purple') +
        '<span class="grow" style="font-size:16px;font-weight:600">' + esc(SS.nameOf(p)) + '</span><span class="check' + (on ? ' on' : '') + '">' + I('check', 16) + '</span></button>';
    }).join('') : '<p class="lav body-md center" style="padding:16px">No one yet. Add a flatmate by name below.</p>') + '</div>';
    main += '<div class="col gap8"><h2 class="label-up">Add a flatmate</h2><div class="row gap8"><input id="guest-num" class="note-input" style="text-align:left;flex:1" maxlength="20" autocapitalize="words" autocomplete="off" value="' + esc(d.guestNum || '') + '" placeholder="Name" data-input="guest" aria-label="Flatmate name">' +
      '<button class="btn-ghost" data-a="addGuest">' + I('userplus', 18) + 'Add</button></div><p class="lav sm">They get a link to pay you. No app or contact access needed. Saved for next time.</p></div>';
    var cta = U.ctaBar('<button class="btn-cta" data-a="back">Done \u2022 ' + sel.length + ' selected</button>');
    return SS.shell({ main: main, cta: cta });
  };

  // ---------- share preview ----------
  SS.screens.share = function (p) {
    var tab = SS.tabById(p.tabId);
    if (!tab) return SS.screens.errorState({ kind: 'missing' });
    var friends = M.friendIds(tab);
    var sel = S.shareSel && friends.indexOf(S.shareSel) !== -1 ? S.shareSel : friends[0];
    var link = SS.passLink(tab, sel), short = SS.shortLink(tab, sel);
    var msg = esc(SS.shareMessage(tab, sel)).replace(esc(link), '<span class="link">' + esc(short) + '</span>');
    var main = U.topbar('Send the requests') +
      '<p class="lav body-md" style="margin-top:-4px">Each friend gets their own Pass link. Pick one to preview.</p>' +
      '<div class="squad" style="gap:10px">' + friends.map(function (f) {
        return '<button class="squad-item" style="width:64px" data-a="shareSel" data-pid="' + f + '">' + U.avatar(f, 52, f === sel ? 'lime' : 'purple') + '<span class="trunc" style="max-width:64px;opacity:' + (f === sel ? 1 : .6) + '">' + esc(SS.nameOf(f)) + '</span></button>';
      }).join('') + '</div>' +
      '<button class="pass-card" style="padding:18px;gap:8px;text-align:center" data-a="previewPass" data-id="' + tab.id + '" data-pid="' + sel + '" aria-label="Preview ' + esc(SS.nameOf(sel)) + "'s Pass\">" +
      '<span class="lime-tag">' + esc(SS.userName()) + ' split the bill</span>' +
      '<span class="font-dot" style="font-size:44px;line-height:1">' + U.dot(tab.shares[sel]) + '</span>' +
      '<span class="lav body-md trunc" style="max-width:100%">' + esc(tab.title) + ' \u2022 Total ' + M.fmt(tab.totalPaise) + '</span>' +
      '<span class="pass-code">PASS ' + esc(tab.passCodes[sel]) + '</span><span class="sm lime">Tap to preview as ' + esc(SS.nameOf(sel)) + '</span></button>' +
      '<div class="col gap8"><h2 class="label-up">Message</h2><div class="wa-bubble">' + msg + '<div class="wa-time">now \u2713\u2713</div></div></div>';
    var cta = U.ctaBar('<button class="btn-cta" data-a="shareWa" data-id="' + tab.id + '">' + I('chat', 20) + ' Send to ' + esc(SS.nameOf(sel)) + '</button>' +
      '<div class="row" style="justify-content:center"><button class="btn-ghost" data-a="copyLink" data-id="' + tab.id + '">' + I('copy', 18) + ' Copy link</button>' +
      '<button class="btn-link" data-a="shareSkip" data-id="' + tab.id + '">Skip for now</button></div>');
    return SS.shell({ main: main, cta: cta });
  };
})();
