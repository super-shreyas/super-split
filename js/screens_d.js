/* Screens D: the friend's Request Pass flow, post-pay, system and error states. */
var SS = SS || {};
SS.screens = SS.screens || {};
(function () {
  var S = SS.state, U = SS.ui, M = SS.money, I = SS.icon;
  var esc = U.esc;

  function creatorOf(tab) { return tab.payerId === 'you' ? SS.userName() : SS.nameOf(tab.payerId); }
  function upiOf(tab) { return tab.payerId === 'you' ? (S.user.vpa || 'you@demo') : ((SS.PEOPLE[tab.payerId] && SS.PEOPLE[tab.payerId].upi) || tab.payerId + '@demo'); }

  function passFront(tab, pid, dim, extra) {
    var share = tab.shares[pid];
    var chip = esc(String(tab.note || tab.title).toUpperCase().slice(0, 16));
    return '<article class="pass-card' + (dim ? ' dim' : '') + (extra || '') + '"><i class="pass-notch l"></i><i class="pass-notch r"></i><i class="glare"></i>' +
      U.avatar(tab.payerId, 76, 'lime') + '<span class="lime-tag">' + esc(creatorOf(tab)) + ' split the bill</span><div class="pass-tear"></div>' +
      '<div class="font-dot hero-amt xl">' + U.dot(share) + '</div>' +
      '<p class="lav body-md center trunc" style="max-width:100%">' + esc(tab.title) + ' \u2022 Total ' + M.fmt(tab.totalPaise) + '</p>' +
      '<div class="row gap8" style="flex-wrap:wrap;justify-content:center"><span class="meta-chip mono">YOUR SHARE ' + M.fmt(share) + '</span><span class="meta-chip mono">' + I('coffee', 14) + chip + '</span><span class="meta-chip mono lime">' + '\u20B90 FEE</span></div>' +
      '<span class="pass-code">PASS ' + esc(tab.passCodes[pid]) + '</span></article>';
  }
  function passCard(tab, pid, dim) {
    return '<div class="pass-wrap"><div class="tilt idle">' + passFront(tab, pid, dim) + '</div></div>';
  }
  // Delight state: the card spins 2.5 turns and lands on a lime PAID back. Tap flips it. Drag tilts it.
  function paidCard(tab, pid, ps) {
    var intro = !ps.introSeen; ps.introSeen = true;
    if (ps.flipAngle == null) ps.flipAngle = 900;
    var back = '<article class="pass-card back"><i class="glare"></i><span class="stamp stamp-paid stamp-big">PAID \u2713</span>' +
      '<div class="font-dot hero-amt xl ink">' + U.dot(tab.shares[pid]) + '</div>' +
      '<p class="body-md center" style="color:var(--ink);font-weight:600">' + esc(creatorOf(tab)) + ' has it</p><span class="pass-code ink">PASS ' + esc(tab.passCodes[pid]) + '</span></article>';
    return '<div class="pass-wrap"><div class="tilt"><div class="flip-inner' + (intro ? ' intro' : '') + '" data-flip="1" data-angle="' + ps.flipAngle + '" style="transform:rotateY(' + ps.flipAngle + 'deg)" role="button" tabindex="0" aria-label="Flip card">' +
      passFront(tab, pid, false, ' face') + back + '</div></div></div>';
  }
  function trust(tab) {
    return '<div class="trust-line">' + I('shield', 16, 'lime') + '<span>Paying ' + esc(creatorOf(tab)) + ' \u2022 verified name</span></div>' +
      (S.flags.newCreator ? '<div class="notice amber">' + I('alert', 20) + '<span>New to super.split. Check you know ' + esc(creatorOf(tab)) + ' before paying.</span></div>' : '');
  }
  function center(icon, title, text, extra) {
    return '<div class="status-center">' + icon + '<h2 style="font-size:22px;line-height:28px;font-weight:700">' + title + '</h2><p class="lav body-md">' + text + '</p>' + (extra || '') + '</div>';
  }

  SS.screens.pass = function () {
    var ps = S.pass;
    var tab = ps && SS.tabById(ps.tabId);
    if (!tab) return SS.screens.errorState({ kind: 'missing' });
    var pid = ps.pid, step = ps.step, share = tab.shares[pid], cname = esc(creatorOf(tab));
    var top = ps.viewer === 'preview'
      ? '<div class="preview-ribbon"><span>Friend view \u2022 preview</span><button data-a="exitPass">Exit preview</button></div>' : '';
    var main = ps.viewer === 'preview' ? '<div class="row between"><span class="wordmark">super.split<i class="wm-dot"></i></span><span class="pass-code">PASS ' + esc(tab.passCodes[pid]) + '</span></div>'
      : U.topbar('Pay ' + creatorOf(tab));
    var body = '', cta = '';
    var amt = M.fmt(share);

    if (step === 'default' || step === 'not_received') {
      body = passCard(tab, pid, false) + trust(tab) +
        (step === 'not_received' ? '<div class="notice amber">' + I('alert', 20) + '<span>' + cname + " hasn't received " + amt + ' yet. Check your UPI app or try again.</span></div>' : '');
      cta = U.ctaBar(U.slide({ label: 'Slide to pay ' + amt, done: 'payStart' }) +
        '<div class="row" style="justify-content:center;gap:0;flex-wrap:wrap"><button class="btn-link" data-a="payStart">Tap to pay ' + amt + '</button><button class="btn-link" style="font-weight:500" data-a="copyUpi">Copy UPI ID instead</button></div>');
    } else if (step === 'interstitial') {
      body = passCard(tab, pid, true) + center('<div class="spinner"></div>', 'Opening your UPI app\u2026', 'Pay ' + amt + ' to ' + cname + ', then come back here.',
        '<button class="btn-link" data-a="passRetry">Cancel</button>');
    } else if (step === 'waiting') {
      body = passCard(tab, pid, true) + '<div class="status-center"><span class="pill pill-paying"><i class="pulse-dot"></i>WAITING FOR CONFIRMATION</span>' +
        '<p class="lav body-md">Finished paying? Tell us and we\'ll let ' + cname + ' know.</p></div>';
      cta = U.ctaBar('<button class="btn-cta" data-a="friendClaim">' + I('check', 20) + " I've paid</button>" +
        '<button class="btn-ghost" data-a="friendFailed">It didn\'t go through</button>' +
        (tab.remote ? '' : '<button class="btn-link" style="font-size:12px;opacity:.7" data-a="simCallback">Demo: simulate bank confirmation \u2713</button>'));
    } else if (step === 'claimed') {
      body = passCard(tab, pid, true) + center(I('hourglass', 40, 'amber-t'), 'Thanks. We told ' + cname + " you've paid.", 'Waiting for ' + cname + ' to confirm. You can close this page.',
        '<span class="pill pill-claimed">CLAIMED \u00B7 WAITING FOR ' + cname.toUpperCase() + '</span>');
      cta = U.ctaBar((tab.remote ? '<button class="btn-cta" data-a="tellPaid">' + I('chat', 20) + ' Tell ' + cname + ' you paid</button>' : '<button class="btn-link" style="font-size:12px;opacity:.7" data-a="simCallback">Demo: simulate bank confirmation \u2713</button>') +
        (ps.viewer === 'preview' ? '<button class="btn-ghost" data-a="exitPass">Back to ' + cname + "'s app</button>" : '<button class="btn-ghost" data-a="' + (tab.remote ? 'goHome' : 'exitPass') + '">' + (tab.remote ? 'Done' : 'Back') + '</button>'));
    } else if (step === 'paid') {
      var conf = '';
      for (var i = 0; i < 18; i++) {
        var r1 = Math.abs(Math.sin(i * 9.1) * 43758.5453) % 1;
        conf += '<i class="confetti" style="left:' + Math.round(r1 * 100) + '%;background:' + ['#B8EA7C', '#8B5CF6', '#F59E0B', '#fff'][i % 4] + ';animation-duration:' + (2 + r1 * 1.5).toFixed(2) + 's"></i>';
      }
      body = conf + paidCard(tab, pid, ps) + '<div class="status-center" style="padding-top:8px">' +
        '<h2 style="font-size:28px;line-height:34px;font-weight:700">' + cname + ' has your ' + amt + '.</h2><p class="lav body-md">' + esc(tab.title) + ' \u2022 ' + esc(SS.ago(tab.paidAt[pid]) || 'just now') + '</p></div>';
      cta = U.ctaBar('<button class="btn-cta" data-a="passDone">Done</button>');
    } else if (step === 'waived') {
      body = passCard(tab, pid, true) + '<div class="notice plain">' + I('heart', 20) + '<span>' + cname + ' waived your share. Nothing to pay.</span></div>';
      cta = U.ctaBar('<button class="btn-cta" data-a="passDone">Done</button>');
    } else if (step === 'expired') {
      body = center(U.mascot('small'), 'This request has expired', 'Ask ' + cname + ' for a new one.', '<button class="btn-ghost" data-a="toast" data-t="Nudged ' + cname + ' (demo)">Ask ' + cname + ' to resend</button>');
    } else if (step === 'offline') {
      body = passCard(tab, pid, true) + center(I('wifioff', 40, 'amber-t'), "You're offline", 'Reconnect to pay ' + amt + '. Your Pass will wait.');
      cta = U.ctaBar('<button class="btn-cta" data-a="passRetry">Try again</button>');
    } else if (step === 'no_app') {
      body = passCard(tab, pid, true) + center(I('phone', 40, 'amber-t'), 'No UPI app found', 'Copy the UPI ID and pay from any app.',
        '<span class="pill pill-count" style="font-size:14px;padding:8px 14px">' + esc(upiOf(tab)) + '</span>');
      cta = U.ctaBar('<button class="btn-cta" data-a="copyUpi">' + I('copy', 20) + ' Copy UPI ID</button><button class="btn-link" style="align-self:center" data-a="friendClaim">I\'ve paid another way</button>');
    } else if (step === 'error') {
      body = passCard(tab, pid, true) + center(I('alert', 40, 'amber-t'), "That didn't work", "Your money didn't move. Try again in a moment.");
      cta = U.ctaBar('<button class="btn-cta" data-a="passRetry">Try again</button>');
    }
    return SS.shell({ top: top, main: main + body, cta: cta });
  };

  // ---------- post-pay (friend side) ----------
  SS.screens.postpay = function () {
    var top = '<div class="preview-ribbon"><span>Friend view \u2022 preview</span><button data-a="exitPass">Exit preview</button></div>';
    var main = '<div style="position:relative;height:220px;overflow:hidden;margin:0 -20px"><div class="mascot-glow" style="right:-20px;top:20px;width:260px;height:220px"></div>' +
      '<img class="mascot" style="position:absolute;right:-8px;top:0;width:190px" src="' + SS.assets.mascot + '" alt=""></div>' +
      '<div class="col gap12"><span class="stamp stamp-paid stamp-big" style="align-self:flex-start">PAID \u2713</span>' +
      '<h1 style="font-size:32px;line-height:38px;letter-spacing:-.4px;font-weight:700">You\'re all set.</h1>' +
      '<p class="lav" style="font-size:16px;line-height:24px">Split your own bills with friends. Free, no daily limit, and everyone pays from their own UPI app.</p></div>';
    var cta = U.ctaBar('<button class="btn-cta" data-a="installApp">Try super.split ' + I('arrow', 20) + '</button><button class="btn-link" style="align-self:center" data-a="exitPass">Not now</button>');
    return SS.shell({ top: top, main: main, cta: cta });
  };

  // ---------- system / error ----------
  SS.screens.errorState = function (p) {
    var k = p.kind, icon, title, text, cta;
    if (k === 'session') { icon = I('lock', 40, 'amber-t'); title = 'Session expired'; text = 'For your safety we signed you out. Log in to see your splits.'; cta = '<button class="btn-cta" data-a="relogin">Log in again</button>'; }
    else if (k === 'missing') { icon = I('search', 40, 'amber-t'); title = "We can't find that split"; text = 'It may have been deleted.'; cta = '<button class="btn-cta" data-a="go" data-to="home">Back to home</button>'; }
    else { icon = I('alert', 40, 'amber-t'); title = 'Something went wrong'; text = 'Your splits are safe. Give it another try.'; cta = '<button class="btn-cta" data-a="go" data-to="home">Try again</button>'; }
    return SS.shell({ main: '<div class="status-center" style="margin:auto 0">' + icon + '<h1 style="font-size:26px;line-height:32px;font-weight:700">' + title + '</h1><p class="lav body-md">' + text + '</p></div>', cta: U.ctaBar(cta) });
  };
})();
