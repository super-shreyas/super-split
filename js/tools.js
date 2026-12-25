/* Prototype tools panel: jump to any screen or state, force statuses, toggle edge cases. */
var SS = SS || {};
(function () {
  var S = SS.state;
  var last = '';

  function b(label, a, data, on) {
    var attrs = '';
    Object.keys(data || {}).forEach(function (k) { attrs += ' data-' + k + '="' + data[k] + '"'; });
    return '<button class="t' + (on ? ' on' : '') + '" data-a="' + a + '"' + attrs + '>' + label + '</button>';
  }

  SS.renderTools = function () {
    var el = document.getElementById('tools');
    if (!el) return;
    var f = S.flags;
    var jumps = [['Splash', 'splash'], ['Onboarding', 'onboarding'], ['Home', 'home'], ['History', 'history'], ['New split', 'newSplit'], ['Add friends', 'friends'],
      ['Share', 'share'], ['Tracker', 'tracker'], ["Pass: Karan", 'pass_karan'], ['Pass: Arjun', 'pass_arjun'], ['Pass: you owe', 'pass_owe'], ['Post-pay', 'postpay'],
      ['Celebrate', 'celebrate'], ['Empty: first run', 'empty_first'], ['Empty: all clear', 'empty_clear'], ['Settle sheet', 'sheet_settle'], ['Waive sheet', 'sheet_waive'],
      ['Bill menu', 'sheet_billmenu'], ['Delete sheet', 'sheet_delete'], ['Paid-by sheet', 'sheet_paidby'], ['Due sheet', 'sheet_due'], ['Profile', 'sheet_profile'],
      ['Error', 'err_generic'], ['Session expired', 'err_session']];
    var forces = [['Sent', 'sent'], ['Seen', 'seen'], ['Paying', 'paying'], ['Claimed', 'claimed'], ['Overdue', 'overdue'], ['Not received', 'notrec'], ['Paid', 'paid'], ['Waived', 'waived']];
    var flags = [['Offline', 'offline'], ['Contacts denied', 'contactsDenied'], ['No UPI app', 'noUpiApp'], ['Link expired', 'linkExpired'], ['Payment fails', 'error'], ['New-creator warning', 'newCreator'], ['Reduce motion', 'reducedMotion']];
    var scen = [['Fresh install', 'fresh'], ['First run', 'first_run'], ['Owed (demo)', 'owed'], ['You owe', 'you_owe'], ['Both', 'both'], ['All clear', 'all_clear']];
    var html = '<div><div class="wordmark" style="font-size:18px">super.split<i class="wm-dot"></i></div><p class="hint" style="margin-top:6px">Prototype tools. Jump to any screen or state. Not part of the product.</p></div>' +
      '<div><h3>Scenario</h3><div class="grid">' + scen.map(function (x) { return b(x[0], 'scenario', { n: x[1] }); }).join('') + '</div></div>' +
      '<div><h3>Jump to</h3><div class="grid">' + jumps.map(function (x) { return b(x[0], 'jump', { to: x[1] }); }).join('') + '</div></div>' +
      "<div><h3>Karan's share (Third Wave Coffee)</h3><div class=\"grid\">" + forces.map(function (x) { return b(x[0], 'force', { st: x[1] }); }).join('') + b('Bank confirms \u2713', 'simCallback', {}) + '</div></div>' +
      '<div><h3>Edge cases</h3><div class="grid">' + flags.map(function (x) { return b(x[0], 'flag', { f: x[1] }, f[x[1]]); }).join('') + '</div></div>' +
      '<div><h3>Time</h3><div class="grid">' + b('+1 hour', 'ff', { ms: 3600000 }) + b('+1 day', 'ff', { ms: 86400000 }) + '</div></div>' +
      (SS.pwa && SS.pwa.canInstall ? '<div><h3>App</h3><div class="grid">' + b('Install app', 'installApp', {}) + '</div></div>' : '');
    el.classList.toggle('open', !!S.toolsOpen);
    if (html === last) return;
    last = html;
    var sc = el.scrollTop;
    el.innerHTML = html;
    el.scrollTop = sc;
  };
})();
