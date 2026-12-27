/* Screens B: New Split (equal / exact / percent), add friends, share preview. */
var SS = SS || {};
SS.screens = SS.screens || {};
(function () {
  var S = SS.state, U = SS.ui, M = SS.money, I = SS.icon;
  var esc = U.esc;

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

  function ownLabel(d) { return d.payerId === 'you' ? 'Your share' : esc(SS.nameOf(d.payerId)) + "'s share"; }
  function exactBody(d, total) {
    var ids = d.squad, over = SS.exactOver(d), mine = SS.draftShares(d)[d.payerId];
    var banner = over > 0
      ? '<div class="banner banner-amber">' + I('alert', 20) + '<span>Over by ' + M.fmt(over) + '</span></div>'
      : '<div class="banner banner-lime">' + I('check', 20) + '<span>' + ownLabel(d) + ' ' + M.fmt(mine) + '</span></div>';
    var rows = ids.map(function (pid) {
      var av = U.avatar(pid, 44, pid === 'you' ? 'lime' : 'purple');
      if (pid === d.payerId) {
        return '<div class="participant lime">' + av + '<span class="grow trunc" style="font-size:16px;font-weight:600">' + esc(SS.nameOf(pid)) + ' (Paid)</span>' +
          '<span class="amount-pill lime" data-own-share style="justify-content:flex-end"><span class="sm lav" style="margin-right:6px">' + (d.payerId === 'you' ? 'Your share' : 'Share') + '</span><b>' + M.fmt(mine) + '</b></span></div>';
      }
      var s = d.exactStr[pid];
      var val = s !== undefined && M.parseAmount(s) === d.exact[pid] ? s : (d.exact[pid] ? SS.paiseToStr(d.exact[pid]) : '');
      return '<div class="participant">' + av + '<span class="grow trunc" style="font-size:16px;font-weight:600">' + esc(SS.nameOf(pid)) + '</span>' +
        '<label class="amount-pill"><span class="rupee-pre"></span><input id="ex-' + pid + '" class="pill-input" inputmode="decimal" enterkeyhint="done" autocomplete="off" placeholder="0" data-input="exactAmt" data-pid="' + pid + '" aria-label="' + esc(SS.nameOf(pid)) + ' amount in rupees" value="' + esc(val) + '"></label></div>';
    }).join('');
    return banner + '<div class="col gap8">' + rows + '</div>';
  }

  function percentBody(d, total) {
    var ids = d.squad;
    var shares = M.splitPercent(total, d.pct, ids, d.payerId);
    var rows = ids.map(function (pid) {
      var v = d.pct[pid], isPayer = pid === d.payerId;
      return '<div class="pct-row" data-prow="' + pid + '"><div class="row">' + U.avatar(pid, 40, pid === 'you' ? 'lime' : 'purple') +
        '<span class="col grow"><span style="font-size:16px;font-weight:600">' + esc(SS.nameOf(pid)) + (isPayer ? ' \u00B7 ' + ownLabel(d).toLowerCase() : '') + '</span><span class="sm lav" data-pamt="' + pid + '">' + M.fmt(shares[pid]) + '</span></span>' +
        '<span class="pct-pill" data-ppct="' + pid + '">' + v + '%</span></div>' +
        (isPayer ? '' : '<input class="range" type="range" min="0" max="100" step="1" value="' + v + '" data-range="' + pid + '"' +
          ' style="background:linear-gradient(90deg,#B8EA7C ' + v + '%,rgba(255,255,255,.16) ' + v + '%)" aria-label="' + esc(SS.nameOf(pid)) + ' percent">') + '</div>';
    }).join('');
    return '<div class="banner banner-lime" data-pbanner>' + I('check', 20) + '<span>100% allocated \u2022 Balanced</span></div><div class="col gap8">' + rows + '</div>';
  }

  SS.screens.newSplit = function () {
    var d = S.draft;
    var total = SS.draftTotal(d);
    var shares = SS.draftShares(d);
    var chk = SS.draftCheck(d);
    var main = U.topbar(d.editTabId ? 'Edit split' : 'New Split', {});
    // Same hero in every mode so switching Equal/Exact/% never reflows the top of the screen.
    main += '<section class="hero-card violet input-card">' +
      '<span class="hero-pill">TOTAL BILL</span>' +
      '<label class="amt-line font-dot"><span class="rupee-mark rupee-pre"></span>' +
      '<input id="amt" class="amt-input" inputmode="decimal" enterkeyhint="done" autocomplete="off" autocorrect="off" placeholder="0" data-input="amt" aria-label="Total bill in rupees" value="' + esc(d.amountStr) + '"></label>' +
      '<input id="note" class="note-input" maxlength="40" enterkeyhint="done" placeholder="What\'s this for?" value="' + esc(d.note) + '" data-input="note" aria-label="What is this for"></section>';
    main += '<div class="chip-row"><button class="meta-chip" data-a="sheet" data-s="paidby"><span><small>Paid by</small>' + esc(SS.nameOf(d.payerId)) + '</span>' + I('chevron', 16) + '</button>' +
      '<button class="meta-chip" data-a="sheet" data-s="due"><span><small>Due</small>' + esc(SS.dueChoiceLabel(d.due)) + '</span>' + I('chevron', 16) + '</button></div>';
    main += '<div class="seg" role="tablist">' + [['equal', 'Equal'], ['exact', 'Exact \u20B9'], ['percent', '%']].map(function (m) {
      return '<button role="tab" class="' + (d.mode === m[0] ? 'on' : '') + '" data-a="setMode" data-m="' + m[0] + '">' + m[1] + '</button>';
    }).join('') + '</div>';
    main += squadStrip(d);
    if (d.mode === 'equal') main += equalReadout(d, total, shares);
    else if (d.mode === 'exact') main += exactBody(d, total);
    else main += percentBody(d, total);

    var label = chk.ok ? (d.editTabId ? 'Save changes' : 'Split ' + M.fmt(total)) : chk.reason;
    var needAmt = !chk.ok && total <= 0;
    var cta = U.ctaBar('<button class="btn-cta"' + (chk.ok ? ' data-a="createSplit"' : needAmt ? ' data-a="focusAmt"' : ' disabled') + '>' + esc(label) + '</button>');
    return SS.shell({ main: main, cta: cta });
  };
  // Opening a new split goes straight to the amount with the keyboard up (the tap that opened it is the user gesture iOS needs).
  SS.onEnter.newSplit = function () {
    var d = S.draft, el = typeof document !== 'undefined' && document.getElementById('amt');
    if (el && d && !d.editTabId && !d.amountStr) el.focus();
  };

  // ---------- add friends ----------
  SS.screens.friends = function () {
    var d = S.draft;
    var q = (d.search || '').toLowerCase();
    var syncOn = SS.sync && SS.sync.on;
    var list = syncOn ? SS.sync.members.map(function (m) { return SS.sync.toLocal(m.id); }).filter(function (p) { return p !== 'you'; }) : (S.demo ? SS.CONTACTS : []).concat(Object.keys(SS.PEOPLE).filter(function (p) { return /^g\d+$/.test(p); }));
    var contacts = S.flags.contactsDenied ? list.filter(function (p) { return /^g\d+$/.test(p); }) : list;
    contacts = contacts.filter(function (p) { return !q || SS.nameOf(p).toLowerCase().indexOf(q) !== -1; });
    var sel = d.squad.filter(function (p) { return p !== 'you'; });
    var main = U.topbar('Add friends') +
      '<div class="search-shell">' + I('search', 20, 'lav') + '<input id="friend-search" class="search-input" placeholder="Search friends" value="' + esc(d.search) + '" data-input="search" aria-label="Search contacts"></div>';
    if (S.flags.contactsDenied) main += '<div class="notice amber">' + I('alert', 20) + '<span>Contacts are off, so only friends you add by number show here. <button class="btn-link" style="min-height:0;padding:0" data-a="toast" data-t="Open Settings to allow contacts">Open settings</button></span></div>';
    if (sel.length) {
      main += '<div class="squad">' + sel.map(function (p) {
        return '<div class="squad-item"><span class="av-wrap">' + U.avatar(p, 48, 'lime') + '<button class="remove-badge" data-a="rmSquad" data-pid="' + p + '" aria-label="Remove ' + esc(SS.nameOf(p)) + '">' + I('x', 12) + '</button></span><span class="trunc" style="max-width:56px">' + esc(SS.nameOf(p)) + '</span></div>';
      }).join('') + '</div>';
    }
    if (syncOn) main += '<h2 class="label-up">In this group</h2>';
    main += '<div class="col gap8">' + (contacts.length ? contacts.map(function (p) {
      var on = d.squad.indexOf(p) !== -1, inv = SS.PEOPLE[p] && SS.PEOPLE[p].placeholder;
      return '<button class="contact-row' + (on ? ' on' : '') + '" data-a="toggleFriend" data-pid="' + p + '">' + U.avatar(p, 44, on ? 'lime' : 'purple') +
        '<span class="grow" style="font-size:16px;font-weight:600">' + esc(SS.nameOf(p)) + (inv ? ' <span class="pill pill-pending" style="font-size:11px;margin-left:6px">Invited</span>' : '') + '</span><span class="check' + (on ? ' on' : '') + '">' + I('check', 16) + '</span></button>' +
        (inv ? '<button class="btn-link" style="align-self:flex-start;min-height:0;padding:0 0 0 58px;font-size:14px" data-a="inviteInvited" data-pid="' + p + '">Invite on WhatsApp</button>' : '');
    }).join('') : '<p class="lav body-md center" style="padding:16px">No one else is in this group yet. Invite a friend below.</p>') + '</div>';
    if (syncOn) {
      var ppl = (SS.sync.people || []).filter(function (x) { return !q || x.name.toLowerCase().indexOf(q) !== -1; });
      if (ppl.length) main += '<div class="col gap8"><h2 class="label-up">From your other groups</h2>' + ppl.map(function (x) {
        return '<button class="contact-row" data-a="addPerson" data-ref="' + esc(x.ref) + '">' + I('userplus', 22, 'lav') + '<span class="grow" style="font-size:16px;font-weight:600">' + esc(x.name) + '</span><span class="sm lime">Add</span></button>';
      }).join('') + '</div>';
      var ab = S.addByNum = S.addByNum || { name: '', phone: '', err: '', busy: false };
      main += '<div class="col gap8"><h2 class="label-up">Add by number</h2>' +
        '<input id="ab-name" class="note-input" style="text-align:left" maxlength="20" autocomplete="off" autocapitalize="words" placeholder="Name" value="' + esc(ab.name) + '" data-input="abName" aria-label="Their name" enterkeyhint="next">' +
        '<div class="row gap8"><input id="ab-phone" class="note-input" style="text-align:left;flex:1" inputmode="numeric" maxlength="10" autocomplete="off" placeholder="10-digit mobile number" value="' + esc(ab.phone) + '" data-input="abPhone" aria-label="Their mobile number" enterkeyhint="done">' +
        '<button class="btn-ghost" data-a="addByNumber"' + (ab.busy ? ' disabled' : '') + '>' + I('userplus', 18) + 'Add</button></div>' +
        (ab.err ? '<div class="notice amber">' + I('alert', 20) + '<span>' + esc(ab.err) + '</span></div>' : '') +
        '<p class="lav sm">If they are not on super.split yet, they show as Invited and can still be in your split.</p></div>';
    }
    if (syncOn) main += '<div class="col gap8"><h2 class="label-up">Someone missing?</h2><button class="btn-ghost" data-a="inviteShare">' + I('userplus', 18) + 'Invite to ' + esc(S.house ? S.house.name : 'your group') + '</button></div>';
    else main += '<div class="col gap8"><h2 class="label-up">Add a friend</h2><div class="row gap8"><input id="guest-num" class="note-input" style="text-align:left;flex:1" maxlength="20" autocapitalize="words" autocomplete="off" value="' + esc(d.guestNum || '') + '" placeholder="Name" data-input="guest" aria-label="Flatmate name">' +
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
    var main = U.topbar('Split created') +
      '<div class="notice lime">' + I('check', 20) + '<span>Split created. Your friends can see their share.</span></div>' +
      '<h2 class="label-up" style="margin-top:4px">Nudge them on WhatsApp (optional)</h2>' +
      '<div class="squad" style="gap:10px">' + friends.map(function (f) {
        return '<button class="squad-item" style="width:64px" data-a="shareSel" data-pid="' + f + '">' + U.avatar(f, 52, f === sel ? 'lime' : 'purple') + '<span class="trunc" style="max-width:64px;opacity:' + (f === sel ? 1 : .6) + '">' + esc(SS.nameOf(f)) + '</span></button>';
      }).join('') + '</div>' +
      '<button class="pass-card" style="padding:18px;gap:8px;text-align:center" data-a="previewPass" data-id="' + tab.id + '" data-pid="' + sel + '" aria-label="Preview ' + esc(SS.nameOf(sel)) + "'s Pass\">" +
      '<span class="lime-tag">' + esc(SS.userName()) + ' split the bill</span>' +
      '<span class="font-dot" style="font-size:44px;line-height:1">' + U.dot(tab.shares[sel]) + '</span>' +
      '<span class="lav body-md trunc" style="max-width:100%">' + esc(tab.title) + ' \u2022 Total ' + M.fmt(tab.totalPaise) + '</span>' +
      '<span class="pass-code">PASS ' + esc(tab.passCodes[sel]) + '</span><span class="sm lime">Request for ' + esc(SS.nameOf(sel)) + '</span></button>' +
      '<div class="col gap8"><div class="wa-bubble">' + msg + '<div class="wa-time">now \u2713\u2713</div></div></div>';
    var cta = U.ctaBar('<button class="btn-cta" data-a="shareSkip" data-id="' + tab.id + '">View bill</button>' +
      '<div class="row" style="justify-content:center;gap:8px"><button class="btn-ghost" data-a="shareWa" data-id="' + tab.id + '">' + I('chat', 18) + ' Message ' + esc(SS.nameOf(sel)) + '</button>' +
      '<button class="btn-ghost" data-a="copyLink" data-id="' + tab.id + '">' + I('copy', 18) + ' Copy link</button></div>');
    return SS.shell({ main: main, cta: cta });
  };
})();
