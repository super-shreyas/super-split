/* Screen E: onboarding (name + PIN + UPI ID; a personal group is created behind the scenes) and joining a house by code. */
var SS = SS || {};
SS.screens = SS.screens || {};
(function () {
  var S = SS.state, U = SS.ui, I = SS.icon, esc = U.esc;
  S.joinForm = S.joinForm || { mode: 'create', name: '', phone: '', pin: '', house: '', houseName: '', vpa: '', vpaMode: 'phone', vpaLocal: '', vpaHandle: '', vpaOther: '', err: '', busy: false };

  // UPI ID = id + "@" + handle. Picking the handle from chips means "@" is never typed, and a
  // mobile-number ID gets a pure number pad (no switching keyboards mid-ID).
  var HANDLES = ['ybl', 'oksbi', 'okicici', 'okhdfcbank', 'paytm', 'apl', 'axl', 'ibl'];
  function composeVpa(f) {
    var h = f.vpaHandle === '_other' ? f.vpaOther : f.vpaHandle;
    f.vpa = f.vpaLocal && h ? f.vpaLocal + '@' + h : '';
  }
  function vpaField(f, optional) {
    var phone = f.vpaMode !== 'id';
    var h = f.vpaHandle === '_other' ? f.vpaOther : f.vpaHandle;
    var chips = HANDLES.concat(['_other']).map(function (x) {
      return '<button type="button" class="handle-chip' + (f.vpaHandle === x ? ' on' : '') + '" data-a="vpaHandle" data-h="' + x + '">' + (x === '_other' ? 'Other' : '@' + x) + '</button>';
    }).join('');
    return '<div class="col gap8"><span class="label-up">Your UPI ID' + (optional ? ' (optional)' : '') + '</span>' +
      '<div class="vpa-box"><input id="jf-vpa" value="' + esc(f.vpaLocal) + '" data-input="jfVpaLocal" ' +
      (phone ? 'inputmode="numeric" maxlength="10" placeholder="Mobile number" autocomplete="tel-national"' : 'inputmode="text" maxlength="40" placeholder="yourname" autocomplete="off"') +
      ' enterkeyhint="next" autocapitalize="off" autocorrect="off" spellcheck="false" aria-label="UPI ID before the @"><span class="vpa-suf" id="jf-vpa-suf">' + (h ? '@' + esc(h) : '@bank') + '</span></div>' +
      '<span class="lav sm">Friends pay you on this ID. ' + (phone ? 'Not a number? ' : 'Use your mobile number instead? ') + '<button type="button" class="btn-link" style="min-height:0;padding:0;font-size:inherit" data-a="vpaMode" data-m="' + (phone ? 'id' : 'phone') + '">' + (phone ? 'Use a different ID' : 'Switch back') + '</button></span>' +
      '<span class="sm lav" style="margin-top:4px">Choose your bank</span><div class="row" style="flex-wrap:wrap;gap:8px">' + chips + '</div>' +
      (f.vpaHandle === '_other' ? '<input id="jf-handle" class="note-input" style="text-align:left" value="' + esc(f.vpaOther) + '" data-input="jfHandleOther" maxlength="30" placeholder="bank handle, e.g. okaxis" enterkeyhint="done" autocapitalize="off" autocorrect="off" spellcheck="false" aria-label="UPI handle after the @">' : '') + '</div>';
  }

  SS.screens.join = function () {
    var f = S.joinForm, create = f.mode === 'create', signin = f.mode === 'signin', byPhone = f.mode === 'phone';
    function field(id, label, val, attrs) {
      return '<label class="col gap8"><span class="label-up">' + label + '</span><input id="' + id + '" class="note-input" style="text-align:left" value="' + esc(val) + '" ' + attrs + '></label>';
    }
    var main = '<div class="row between" style="padding-top:8px">' + U.wordmark() + '</div>' +
      '<h1 style="font-size:30px;line-height:36px;font-weight:700;letter-spacing:-.5px">' + (create ? 'Split bills. Get paid back.' : (signin || byPhone) ? 'Welcome back' : 'Join a group') + '</h1>' +
      '<p class="lav body-md" style="margin-top:-6px">' + (create ? 'Add friends, split the bill. They pay from any UPI app.' : byPhone ? 'Enter the mobile number you signed up with.' : signin ? 'Enter your group code and the name you joined with.' : 'Enter the group code your friend shared.') + '</p>' +
      (create || byPhone ? '' : field('jf-house', 'Group code', f.house, 'data-input="jfHouse" maxlength="6" placeholder="ABC234" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck="false"')) +
      (byPhone ? '' : field('jf-name', 'Your name', f.name, 'data-input="jfName" maxlength="20" placeholder="Your name" autocapitalize="words" autocomplete="off"')) +
      (signin ? '' : field('jf-phone', 'Mobile number', f.phone, 'data-input="jfPhone" inputmode="numeric" maxlength="10" placeholder="10-digit mobile number" autocomplete="tel-national" enterkeyhint="' + (byPhone ? 'go' : 'next') + '"')) +
      (signin || byPhone ? '' : vpaField(f)) +
      (f.err ? '<div class="notice amber">' + I('alert', 20) + '<span>' + esc(f.err) + '</span></div>' : '') +
      (f.errCode === 'noname' ? '<button class="btn-ghost" data-a="joinAsNew">Join as new</button>' : '') +
      (f.errCode === 'noaccount' ? '<button class="btn-link" style="align-self:flex-start;min-height:0;padding:0" data-a="joinMode" data-m="create">Get started</button>' : '') +
'';
    var link = function (m, t) { return '<button class="btn-link" style="align-self:center" data-a="joinMode" data-m="' + m + '">' + t + '</button>'; };
    var cta = U.ctaBar('<button class="btn-cta" data-a="joinSubmit"' + (f.busy ? ' disabled' : '') + '>' + (f.busy ? 'Please wait\u2026' : (create ? 'Get started' : (signin || byPhone) ? 'Sign in' : 'Join group') + ' ' + I('arrow', 20)) + '</button>' +
      (create ? '' : link('create', 'New here? Get started')) +
      (create ? link('join', 'Join with a group code') : '') +
      (byPhone ? '' : link('phone', create || f.mode === 'join' ? 'Already use super.split? Sign in' : 'Sign in with mobile number')) +
      (byPhone ? '<button class="btn-link" style="align-self:center;min-height:0;font-size:13px;opacity:.8" data-a="joinMode" data-m="signin">No mobile number saved? Sign in with a group code</button>' : ''));
    return SS.shell({ main: main, cta: cta });
  };

  var act = SS.act;
  act.joinMode = function (d) { S.joinForm.mode = d.m; S.joinForm.err = ''; S.joinForm.errCode = ''; };
  act.joinAsNew = function () { S.joinForm.mode = 'join'; S.joinForm.err = ''; S.joinForm.errCode = ''; };
  SS.input.jfName = function (v) { S.joinForm.name = v; };
  SS.input.jfPin = function (v) { S.joinForm.pin = String(v).replace(/\D/g, '').slice(0, 4); };
  // Digits only; a pasted +91 / 91 / 0 prefix is dropped (same rule as the server).
  function cleanPhone(v) { var d = String(v).replace(/\D/g, ''); if (d.length === 12 && d.indexOf('91') === 0) d = d.slice(2); else if (d.length === 11 && d.charAt(0) === '0') d = d.slice(1); return d.slice(0, 10); }
  SS.input.jfPhone = function (v) { var f = S.joinForm; f.phone = cleanPhone(v); f.phoneMirrored = false; return f.phone; };
  SS.input.jfHouse = function (v) { S.joinForm.house = String(v).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6); };
  SS.input.jfHouseName = function (v) { S.joinForm.houseName = v; };
  function preview(f) {
    var p = typeof document !== 'undefined' && document.getElementById('jf-vpa-suf');
    var h = f.vpaHandle === '_other' ? f.vpaOther : f.vpaHandle;
    if (p) p.textContent = h ? '@' + h : '@bank';
  }
  SS.input.jfVpaLocal = function (v) {
    var f = S.joinForm;
    f.vpaLocal = f.vpaMode === 'id' ? String(v).replace(/[^a-zA-Z0-9.\-_]/g, '').slice(0, 40) : String(v).replace(/\D/g, '').slice(0, 10);
    composeVpa(f); preview(f);
    // A mobile-number UPI ID doubles as the phone field until they type one themselves.
    if (f.vpaMode !== 'id' && (!f.phone || f.phoneMirrored)) {
      f.phone = f.vpaLocal; f.phoneMirrored = true;
      var pe = typeof document !== 'undefined' && document.getElementById('jf-phone'); if (pe) pe.value = f.phone;
    }
    return f.vpaLocal;
  };
  SS.input.jfHandleOther = function (v) {
    var f = S.joinForm;
    f.vpaOther = String(v).replace(/[^a-zA-Z0-9]/g, '').slice(0, 30);
    composeVpa(f); preview(f); return f.vpaOther;
  };
  act.vpaMode = function (d) { var f = S.joinForm; f.vpaMode = d.m; f.vpaLocal = ''; composeVpa(f); };
  act.vpaHandle = function (d) { var f = S.joinForm; f.vpaHandle = d.h; composeVpa(f); };
  act.joinSubmit = function () {
    var f = S.joinForm; f.err = ''; f.errCode = '';
    if (f.mode === 'phone') {                                  // sign in by mobile number only
      if (!/^[6-9]\d{9}$/.test(f.phone)) { f.err = 'Enter a 10-digit mobile number.'; return; }
      f.busy = true;
      SS.sync.signinPhone(f.phone).then(function (d) {
        f.busy = false; S.stack = []; S.route = { name: 'home', params: {} };
        SS.toast('Welcome back, ' + d.name); SS.touch();
      }, function (e) { f.busy = false; f.err = e.message || 'Could not connect.'; f.errCode = e.code || ''; SS.touch(); });
      return;
    }
    if (f.name.trim().length < 2) f.err = 'Enter your name.';
    else if (f.mode !== 'create' && !/^[A-Z0-9]{6}$/.test(f.house)) f.err = 'Group code is 6 characters.';
    else if (f.mode !== 'signin' && !/^[6-9]\d{9}$/.test(f.phone)) f.err = 'Enter a 10-digit mobile number.';
    else if (f.mode !== 'signin' && !SS.link.isVpa(f.vpa)) f.err = 'Add your mobile number or UPI ID, then choose your bank.';
    if (f.err) return;
    f.busy = true;
    SS.sync.login(f.mode === 'create' ? Object.assign({}, f, { houseName: f.name.trim().slice(0, 16) + "'s group" }) : f).then(function (d) {
      f.busy = false;
      S.stack = []; S.route = { name: 'home', params: {} };
      SS.toast('Welcome, ' + d.name);
      // Onboarding: offer Add to Home Screen once, only in iOS Safari.
      var P = SS.pwa, asked = false;
      try { asked = localStorage.getItem('ss.installAsked') === '1'; if (!asked) localStorage.setItem('ss.installAsked', '1'); } catch (e) { }
      if (P && P.isIosSafari && !P.standalone && !asked) S.sheet = { type: 'install' };
      SS.touch();
    }, function (e) { f.busy = false; f.err = e.message || 'Could not connect.'; f.errCode = e.code || ''; SS.touch(); });
  };
  // Home: join another group with its code; name, UPI ID come from this account.
  S.joinHouse = S.joinHouse || { code: '', pin: '', err: '', busy: false };
  SS.input.jhCode = function (v) { var c = String(v).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6); S.joinHouse.code = c; return c; };
  SS.input.jhPin = function (v) { var c = String(v).replace(/\D/g, '').slice(0, 4); S.joinHouse.pin = c; return c; };
  act.openJoinHouse = function () { S.joinHouse = { code: '', pin: '', err: '', busy: false }; S.sheet = { type: 'joinhouse' }; };
  act.joinHouseSubmit = function () {
    var j = S.joinHouse; j.err = '';
    if (!/^[A-Z0-9]{6}$/.test(j.code)) j.err = 'Group code is 6 characters.';
    if (!j.err && !S.user.phone) { j.err = 'Add your mobile number first.'; S.phoneForm = { phone: '', err: '', busy: false }; S.sheet = { type: 'phone' }; return; }
    if (!j.err && SS.sync.queue.length) j.err = 'Still syncing. Try again in a moment.';
    if (j.err) return;
    j.busy = true;
    SS.sync.login({ mode: 'join', house: j.code, name: S.user.name, pin: '', vpa: S.user.vpa, phone: S.user.phone }).then(function (d) {
      j.busy = false; S.sheet = null; S.stack = []; S.route = { name: 'home', params: {} };
      SS.toast('Joined ' + d.houseName); SS.touch();
    }, function (e) { j.busy = false; j.err = e.message || 'Could not connect.'; SS.touch(); });
  };
  S.createGroup = S.createGroup || { name: '', err: '', busy: false };
  SS.input.cgName = function (v) { S.createGroup.name = String(v).slice(0, 30); };
  act.openCreateGroup = function () { S.createGroup = { name: '', err: '', busy: false }; S.sheet = { type: 'creategroup' }; };
  act.createGroupSubmit = function () {
    var c = S.createGroup, nm = c.name.trim(); c.err = '';
    if (nm.length < 2 || nm.length > 30) c.err = 'Group name needs 2 to 30 characters.';
    if (c.err) return;
    c.busy = true;
    SS.sync.createGroup(nm).then(function () {
      c.busy = false; S.sheet = null; S.stack = []; S.route = { name: 'home', params: {} };
      SS.toast('Group created'); SS.touch();
    }, function (e) {
      c.busy = false; c.err = e.message || 'Could not connect.';
      if (e.code === 'phone') { S.phoneForm = { phone: '', err: '', busy: false }; S.sheet = { type: 'phone' }; }
      SS.touch();
    });
  };
  // "Add your mobile number" (one-time prompt for older accounts, and when an action needs it).
  S.phoneForm = S.phoneForm || { phone: '', err: '', busy: false };
  SS.input.pfPhone = function (v) { var c = cleanPhone(v); S.phoneForm.phone = c; return c; };
  act.phoneSubmit = function () {
    var f = S.phoneForm; f.err = '';
    if (!/^[6-9]\d{9}$/.test(f.phone)) { f.err = 'Enter a 10-digit mobile number.'; return; }
    f.busy = true;
    SS.sync.setPhone(f.phone).then(function () { f.busy = false; S.sheet = null; SS.toast('Mobile number saved'); SS.touch(); },
      function (e) { f.busy = false; f.err = e.message || 'Could not connect.'; SS.touch(); });
  };
  // Home: tap a group = make it active (if it isn't) and open its page.
  act.openGroupRow = function (d) {
    if (!S.house || S.house.code !== d.h) {
      if (!SS.sync.switchTo(d.h)) { SS.toast('Still syncing. Try again in a moment.', 'warn'); return; }
    }
    SS.go('group');
  };
  act.switchHouse = function (d) { if (SS.sync.switchTo(d.h)) { S.sheet = null; S.stack = []; S.route = { name: 'home', params: {} }; SS.toast('Switched to ' + S.house.name); } };
  // Add people to this group from the friends screen, and put them in the draft split.
  SS.input.abName = function (v) { S.addByNum = S.addByNum || {}; S.addByNum.name = String(v).slice(0, 20); };
  SS.input.abPhone = function (v) { S.addByNum = S.addByNum || {}; var c = cleanPhone(v); S.addByNum.phone = c; return c; };
  function addedToSquad(r) {
    var id = r && r.member && SS.sync.toLocal(r.member.id), D = S.draft;
    if (id && D && D.squad.indexOf(id) === -1) { D.squad.push(id); SS.reseed(D); }
  }
  act.addPerson = function (d) {
    SS.sync.addMember({ ref: d.ref }).then(function (r) { addedToSquad(r); SS.toast(((r.member && r.member.name) || 'Friend') + ' added'); SS.touch(); },
      function (e) { SS.toast(e.message || 'Could not add them.', 'warn'); SS.touch(); });
  };
  act.addByNumber = function () {
    var a = S.addByNum = S.addByNum || { name: '', phone: '', err: '', busy: false }; a.err = '';
    if (a.name.trim().length < 2) a.err = 'Enter their name.';
    else if (!/^[6-9]\d{9}$/.test(a.phone)) a.err = 'Enter a 10-digit mobile number.';
    if (a.err) return;
    a.busy = true;
    SS.sync.addMember({ name: a.name.trim(), phone: a.phone }).then(function (r) {
      a.busy = false; a.name = ''; a.phone = ''; addedToSquad(r); SS.toast(r.member.name + ' added'); SS.touch();
    }, function (e) { a.busy = false; a.err = e.message || 'Could not add them.'; SS.touch(); });
  };
  // Invited (not yet on the app): WhatsApp them directly if we typed their number this session, otherwise the normal invite share.
  act.inviteInvited = function (d) {
    var num = SS.sync.sessionPhones[d.pid];
    if (num && typeof window !== 'undefined' && window.open) { window.open('https://wa.me/91' + num + '?text=' + encodeURIComponent(SS.sync.inviteText()), '_blank'); return; }
    act.inviteShare();
  };
  act.inviteShare = function () {
    SS.shareText(SS.sync.inviteText(), function (ok, aborted, copied) { if (ok) { SS.toast(copied ? 'Invite copied' : 'Invite sent'); SS.touch(); } });
  };
  act.syncLogout = function () { SS.sync.logout(); S.sheet = null; S.stack = []; S.route = { name: 'join', params: {} }; SS.toast('Signed out'); };
})();
