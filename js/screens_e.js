/* Screen E: onboarding (name + PIN + UPI ID; a personal group is created behind the scenes) and joining a house by code. */
var SS = SS || {};
SS.screens = SS.screens || {};
(function () {
  var S = SS.state, U = SS.ui, I = SS.icon, esc = U.esc;
  S.joinForm = S.joinForm || { mode: 'create', name: '', pin: '', house: '', houseName: '', vpa: '', vpaMode: 'phone', vpaLocal: '', vpaHandle: '', vpaOther: '', err: '', busy: false };

  // UPI ID = id + "@" + handle. Picking the handle from chips means "@" is never typed, and a
  // mobile-number ID gets a pure number pad (no switching keyboards mid-ID).
  var HANDLES = ['ybl', 'oksbi', 'okicici', 'okhdfcbank', 'paytm', 'apl', 'axl', 'ibl'];
  function composeVpa(f) {
    var h = f.vpaHandle === '_other' ? f.vpaOther : f.vpaHandle;
    f.vpa = f.vpaLocal && h ? f.vpaLocal + '@' + h : '';
  }
  function vpaField(f) {
    var phone = f.vpaMode !== 'id';
    var seg = '<div class="seg" role="tablist" style="margin:0">' + [['phone', 'Mobile number'], ['id', 'Other ID']].map(function (m) {
      return '<button type="button" role="tab" class="' + ((phone ? 'phone' : 'id') === m[0] ? 'on' : '') + '" data-a="vpaMode" data-m="' + m[0] + '">' + m[1] + '</button>';
    }).join('') + '</div>';
    var chips = HANDLES.concat(['_other']).map(function (h) {
      return '<button type="button" class="meta-chip" style="min-height:40px;padding:0 12px;' + (f.vpaHandle === h ? 'border-color:var(--lime);color:var(--lime)' : '') + '" data-a="vpaHandle" data-h="' + h + '">' + (h === '_other' ? 'Other' : '@' + h) + '</button>';
    }).join('');
    return '<div class="col gap8"><span class="label-up">Your UPI ID (so friends can pay you)</span>' + seg +
      '<input id="jf-vpa" class="note-input" style="text-align:left" value="' + esc(f.vpaLocal) + '" data-input="jfVpaLocal" ' +
      (phone ? 'inputmode="numeric" maxlength="10" placeholder="10-digit mobile number" autocomplete="tel-national"' : 'inputmode="text" maxlength="40" placeholder="yourname" autocomplete="off"') +
      ' enterkeyhint="next" autocapitalize="off" autocorrect="off" spellcheck="false" aria-label="UPI ID before the @">' +
      '<div class="row" style="flex-wrap:wrap;gap:8px">' + chips + '</div>' +
      (f.vpaHandle === '_other' ? '<input id="jf-handle" class="note-input" style="text-align:left" value="' + esc(f.vpaOther) + '" data-input="jfHandleOther" maxlength="30" placeholder="bank handle, e.g. okaxis" enterkeyhint="done" autocapitalize="off" autocorrect="off" spellcheck="false" aria-label="UPI handle after the @">' : '') +
      '<span class="lav sm" id="jf-vpa-prev">' + (f.vpa ? 'Friends will pay ' + esc(f.vpa) : 'Pick your bank handle') + '</span></div>';
  }

  SS.screens.join = function () {
    var f = S.joinForm, create = f.mode === 'create';
    function field(id, label, val, attrs) {
      return '<label class="col gap8"><span class="label-up">' + label + '</span><input id="' + id + '" class="note-input" style="text-align:left" value="' + esc(val) + '" ' + attrs + '></label>';
    }
    var main = '<div class="row between" style="padding-top:8px">' + U.wordmark() + '</div>' +
      '<h1 style="font-size:30px;line-height:36px;font-weight:700;letter-spacing:-.5px">' + (create ? 'Split bills, get paid back' : 'Join a house') + '</h1>' +
      '<p class="lav body-md" style="margin-top:-6px">' + (create ? 'Add friends, split any bill, and they pay from their own UPI app.' : 'Enter the house code your friend shared. Use the same name and PIN to sign back in.') + '</p>' +
      (create ? '' : field('jf-house', 'House code', f.house, 'data-input="jfHouse" maxlength="6" placeholder="ABC234" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck="false"')) +
      field('jf-name', 'Your name', f.name, 'data-input="jfName" maxlength="20" placeholder="Your name" autocapitalize="words" autocomplete="off"') +
      field('jf-pin', 'Your 4-digit PIN', f.pin, 'data-input="jfPin" type="password" inputmode="numeric" maxlength="4" placeholder="\u2022\u2022\u2022\u2022" autocomplete="off"') +
      vpaField(f) +
      (f.err ? '<div class="notice amber">' + I('alert', 20) + '<span>' + esc(f.err) + '</span></div>' : '') +
      '<p class="lav sm">Your PIN keeps your bills private. Don\u2019t forget it.</p>';
    var cta = U.ctaBar('<button class="btn-cta" data-a="joinSubmit"' + (f.busy ? ' disabled' : '') + '>' + (f.busy ? 'Please wait\u2026' : (create ? 'Get started' : 'Join house') + ' ' + I('arrow', 20)) + '</button>' +
      '<button class="btn-link" style="align-self:center" data-a="joinMode" data-m="' + (create ? 'join' : 'create') + '">' + (create ? 'Have a house code or already signed up?' : 'New here? Get started') + '</button>');
    return SS.shell({ main: main, cta: cta });
  };

  var act = SS.act;
  act.joinMode = function (d) { S.joinForm.mode = d.m; S.joinForm.err = ''; };
  SS.input.jfName = function (v) { S.joinForm.name = v; };
  SS.input.jfPin = function (v) { S.joinForm.pin = String(v).replace(/\D/g, '').slice(0, 4); };
  SS.input.jfHouse = function (v) { S.joinForm.house = String(v).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6); };
  SS.input.jfHouseName = function (v) { S.joinForm.houseName = v; };
  function preview(f) {
    var p = typeof document !== 'undefined' && document.getElementById('jf-vpa-prev');
    if (p) p.textContent = f.vpa ? 'Friends will pay ' + f.vpa : 'Pick your bank handle';
  }
  SS.input.jfVpaLocal = function (v) {
    var f = S.joinForm;
    f.vpaLocal = f.vpaMode === 'id' ? String(v).replace(/[^a-zA-Z0-9.\-_]/g, '').slice(0, 40) : String(v).replace(/\D/g, '').slice(0, 10);
    composeVpa(f); preview(f); return f.vpaLocal;
  };
  SS.input.jfHandleOther = function (v) {
    var f = S.joinForm;
    f.vpaOther = String(v).replace(/[^a-zA-Z0-9]/g, '').slice(0, 30);
    composeVpa(f); preview(f); return f.vpaOther;
  };
  act.vpaMode = function (d) { var f = S.joinForm; f.vpaMode = d.m; f.vpaLocal = ''; composeVpa(f); };
  act.vpaHandle = function (d) { var f = S.joinForm; f.vpaHandle = d.h; composeVpa(f); };
  act.joinSubmit = function () {
    var f = S.joinForm; f.err = '';
    if (f.name.trim().length < 2) f.err = 'Enter your name.';
    else if (!/^\d{4}$/.test(f.pin)) f.err = 'PIN must be 4 digits.';
    else if (f.mode === 'join' && !/^[A-Z0-9]{6}$/.test(f.house)) f.err = 'House code is 6 characters.';
    else if (!SS.link.isVpa(f.vpa)) f.err = 'Enter a valid UPI ID, like name@okhdfcbank.';
    if (f.err) return;
    f.busy = true;
    SS.sync.login(f.mode === 'create' ? Object.assign({}, f, { houseName: f.name.trim().slice(0, 16) + "'s group" }) : f).then(function (d) {
      f.busy = false; f.pin = '';
      S.stack = []; S.route = { name: 'home', params: {} };
      SS.toast('Welcome, ' + d.name);
      // Onboarding: offer Add to Home Screen once, only in iOS Safari.
      var P = SS.pwa, asked = false;
      try { asked = localStorage.getItem('ss.installAsked') === '1'; if (!asked) localStorage.setItem('ss.installAsked', '1'); } catch (e) { }
      if (P && P.isIosSafari && !P.standalone && !asked) S.sheet = { type: 'install' };
      SS.touch();
    }, function (e) { f.busy = false; f.err = e.message || 'Could not connect.'; SS.touch(); });
  };
  // Home: join another house (a persistent group) with the code; name, UPI ID come from this account.
  S.joinHouse = S.joinHouse || { code: '', pin: '', err: '', busy: false };
  SS.input.jhCode = function (v) { var c = String(v).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6); S.joinHouse.code = c; return c; };
  SS.input.jhPin = function (v) { var c = String(v).replace(/\D/g, '').slice(0, 4); S.joinHouse.pin = c; return c; };
  act.openJoinHouse = function () { S.joinHouse = { code: '', pin: '', err: '', busy: false }; S.sheet = { type: 'joinhouse' }; };
  act.joinHouseSubmit = function () {
    var j = S.joinHouse; j.err = '';
    if (!/^[A-Z0-9]{6}$/.test(j.code)) j.err = 'House code is 6 characters.';
    else if (!/^\d{4}$/.test(j.pin)) j.err = 'Enter your 4-digit PIN.';
    if (!j.err && SS.sync.queue.length) j.err = 'Still syncing. Try again in a moment.';
    if (j.err) return;
    j.busy = true;
    SS.sync.login({ mode: 'join', house: j.code, name: S.user.name, pin: j.pin, vpa: S.user.vpa }).then(function (d) {
      j.busy = false; S.sheet = null; S.stack = []; S.route = { name: 'home', params: {} };
      SS.toast('Joined ' + d.houseName); SS.touch();
    }, function (e) { j.busy = false; j.err = e.message || 'Could not connect.'; SS.touch(); });
  };
  act.switchHouse = function (d) { if (SS.sync.switchTo(d.h)) { S.sheet = null; S.stack = []; S.route = { name: 'home', params: {} }; SS.toast('Switched to ' + S.house.name); } };
  act.inviteShare = function () {
    SS.shareText(SS.sync.inviteText(), function (ok, aborted, copied) { if (ok) { SS.toast(copied ? 'Invite copied' : 'Invite sent'); SS.touch(); } });
  };
  act.syncLogout = function () { SS.sync.logout(); S.sheet = null; S.stack = []; S.route = { name: 'join', params: {} }; SS.toast('Signed out'); };
})();
