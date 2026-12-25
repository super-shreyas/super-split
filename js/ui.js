/* super.split: shared UI builders. Each returns an HTML string. */
var SS = SS || {};
SS.ui = (function () {
  var M = SS.money;
  var I = SS.icon;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // Dot-matrix amount. The rupee sign and commas use the UI font so they always render.
  function dot(paise, o) {
    o = o || {};
    var t = M.fmt(Math.abs(paise));
    var sign = o.sign !== undefined ? o.sign : (paise < 0 ? '\u2212' : '');
    var html = '';
    if (sign) html += '<span class="dot-sign">' + sign + '</span>';
    for (var i = 0; i < t.length; i++) {
      var ch = t[i];
      if (ch === '\u20B9') html += '<span class="rupee-mark">\u20B9</span>';
      else if (ch === ',' || ch === '.') html += '<span class="comma-tight">' + ch + '</span>';
      else html += ch;
    }
    return html;
  }

  function ring(st) {
    if (st === 'paid' || st === 'marked_cash' || st === 'marked_upi') return 'lime';
    if (st === 'claimed' || st === 'overdue' || st === 'paying') return 'amber';
    return 'purple';
  }

  function avatar(pid, size, rg, extra) {
    size = size || 40;
    var src = SS.avatarSrc(pid);
    var fb = pid === 'arjun' ? ' onerror="this.onerror=null;this.src=SS.svgAvatarSrc(\'arjun\')"' : '';
    return '<span class="av ring-' + (rg || 'purple') + (extra ? ' ' + extra : '') + '" style="width:' + size + 'px;height:' + size + 'px">' +
      '<img src="' + src + '" alt="' + esc(SS.nameOf(pid)) + '"' + fb + ' draggable="false"></span>';
  }
  function avatarStack(pids, size, rgFn) {
    return '<span class="av-stack">' + pids.map(function (p) { return avatar(p, size, rgFn ? rgFn(p) : 'lime'); }).join('') + '</span>';
  }

  // Status pill or stamp for a friend's share.
  function statusBadge(st, tab, pid) {
    switch (st) {
      case 'sent': return '<span class="pill pill-sent">SENT</span>';
      case 'seen': return '<span class="pill pill-seen">SEEN</span>';
      case 'paying': return '<span class="pill pill-paying"><i class="pulse-dot"></i>PAYING\u2026</span>';
      case 'claimed': return '<span class="pill pill-claimed">CLAIMED \u00B7 CONFIRM</span>';
      case 'overdue': return '<span class="pill pill-overdue">OVERDUE</span>';
      case 'paid': return '<span class="stamp stamp-paid">PAID \u2713</span>';
      case 'marked_cash': return '<span class="stamp stamp-paid">PAID \u2713<small>CASH</small></span>';
      case 'marked_upi': return '<span class="stamp stamp-paid">PAID \u2713<small>OTHER UPI</small></span>';
      case 'waived': return '<span class="stamp stamp-waived">WAIVED</span>';
    }
    return '';
  }

  function progress(pct, cls) {
    return '<div class="progress ' + (cls || '') + '" role="progressbar" aria-valuenow="' + Math.round(pct) + '" aria-valuemin="0" aria-valuemax="100">' +
      '<div class="progress-fill" style="width:' + Math.max(0, Math.min(100, pct)) + '%"></div></div>';
  }

  function topbar(title, o) {
    o = o || {};
    return '<header class="topbar">' +
      (o.noBack ? '<span class="tb-spacer"></span>' : '<button class="icon-btn" data-a="back" aria-label="Back">' + I('back', 22) + '</button>') +
      '<h1 class="tb-title' + (o.dotTitle ? ' font-dot' : '') + '">' + (o.titleHtml || esc(title)) + '</h1>' +
      (o.right || '<span class="tb-spacer"></span>') + '</header>';
  }

  function wordmark() {
    return '<span class="wordmark">super.split<i class="wm-dot"></i></span>';
  }

  // Slide control. data-done names the action to run at >= 80%.
  function slide(o) {
    return '<div class="slide ' + (o.cls || '') + '" data-slide="1" data-done="' + o.done + '"' + (o.data || '') + '>' +
      '<div class="slide-dash"></div>' +
      '<span class="slide-label">' + esc(o.label) + '</span>' +
      '<button type="button" class="slide-thumb" aria-label="' + esc(o.label) + '. Drag right, or press Enter.">' + I(o.icon || 'scissors', 22) + '</button>' +
      '</div>';
  }

  function ctaBar(inner) { return '<div class="cta-bar">' + inner + '</div>'; }

  function mascot(cls) {
    return '<img class="mascot ' + (cls || '') + '" src="' + SS.assets.mascot + '" alt="" draggable="false">';
  }

  function arcs(extra) {
    return '<svg class="bg-arcs" viewBox="0 0 390 844" fill="none" aria-hidden="true">' +
      '<circle cx="320" cy="110" r="145" stroke="#fff" stroke-width="1.2"/>' +
      '<circle cx="65" cy="430" r="170" stroke="#fff" stroke-width="1.2"/>' +
      '<circle cx="330" cy="720" r="150" stroke="#fff" stroke-width="1.2"/>' + (extra || '') + '</svg>';
  }

  function dock(active) {
    return '<div class="dock-wrap"><nav class="dock-glass" aria-label="Primary">' +
      '<button class="dock-btn' + (active === 'home' ? ' on' : '') + '" data-a="go" data-to="home" aria-label="Home">' + I('home', 24, '', active === 'home') + (active === 'home' ? '<i class="dock-dot"></i>' : '') + '</button>' +
      '<button class="plus-btn" data-a="newSplit" aria-label="Start a new split">' + I('plus', 28) + '</button>' +
      '<button class="dock-btn' + (active === 'history' ? ' on' : '') + '" data-a="go" data-to="history" aria-label="History">' + I('clock', 24) + (active === 'history' ? '<i class="dock-dot"></i>' : '') + '</button>' +
      '</nav></div>';
  }

  function installHint() {
    var P = SS.pwa;
    if (!P || !P.isIosSafari || P.standalone || SS.state.user.hintDismissed) return '';
    return '<div class="notice plain" style="align-items:flex-start">' + SS.icon('info', 20, 'lime') + '<span style="flex:1">Install on your iPhone: tap <b>Share</b>, then <b>Add to Home Screen</b>. After that, use only the home-screen app: Safari and the app keep separate data.</span><button class="btn-link" style="min-height:0;padding:0" data-a="dismissHint">Got it</button></div>';
  }
  function offlineBanner() {
    return SS.state.flags.offline ? '<div class="offline-banner">' + I('wifioff', 16) + "<span>You're offline. Changes sync when you reconnect.</span></div>" : '';
  }

  return {
    esc: esc, dot: dot, ring: ring, avatar: avatar, avatarStack: avatarStack, statusBadge: statusBadge,
    progress: progress, topbar: topbar, wordmark: wordmark, slide: slide, ctaBar: ctaBar, mascot: mascot,
    arcs: arcs, dock: dock, offlineBanner: offlineBanner, installHint: installHint
  };
})();
