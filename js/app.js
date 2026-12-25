/* super.split: DOM layer. Rendering, event delegation, slide controls, init. */
var SS = SS || {};
(function () {
  var S = SS.state, M = SS.money, U = SS.ui, I = SS.icon;
  var lastKey = null;
  SS.screens.error = SS.screens.errorState;

  function routeKey(r) { return r.name + ':' + ((r.params && (r.params.id || r.params.tabId)) || ''); }

  SS.render = function () {
    var screen = document.getElementById('screen');
    if (!screen) return;
    var r = S.route;
    var fn = SS.screens[r.name] || SS.screens.errorState;
    var key = routeKey(r);
    var changed = key !== lastKey;

    var ae = document.activeElement, fid = ae && ae.id, sel = null;
    if (ae && ae.tagName === 'INPUT' && fid) sel = [ae.selectionStart, ae.selectionEnd];
    var oldMain = screen.querySelector('.main');
    var scroll = oldMain ? oldMain.scrollTop : 0;

    var html;
    try { html = fn(r.params || {}); }
    catch (e) { if (window.console) console.error(e); html = SS.screens.errorState({ kind: 'generic' }); }
    screen.className = 'screen ' + (SS.canvasOf[r.name] || '') + (changed ? ' enter' : '');
    screen.innerHTML = html;
    document.getElementById('overlay').innerHTML = SS.sheets.render();
    var t = S.toast;
    document.getElementById('toast').innerHTML = t ? '<div class="toast' + (t.kind === 'warn' ? ' warn' : '') + '">' + I(t.kind === 'warn' ? 'alert' : 'check', 20, t.kind === 'warn' ? 'amber-t' : 'lime') + '<span>' + U.esc(t.text) + '</span></div>' : '';
    document.body.classList.toggle('reduced', !!S.flags.reducedMotion);

    var newMain = screen.querySelector('.main');
    if (newMain && !changed) newMain.scrollTop = scroll;
    if (fid) {
      var again = document.getElementById(fid);
      if (again) { again.focus(); if (sel && again.setSelectionRange) { try { again.setSelectionRange(sel[0], sel[1]); } catch (e) { } } }
    }
    bindSlides();
    bindTilt();
    lastKey = key;
    if (changed && SS.onEnter[r.name]) SS.onEnter[r.name]();
    if (SS.renderTools) SS.renderTools();
  };

  // ---------- slide controls (pointer events, spring snap-back, 80% trigger) ----------
  function bindSlides() {
    var list = document.querySelectorAll('.slide');
    Array.prototype.forEach.call(list, function (sl) {
      var thumb = sl.querySelector('.slide-thumb');
      var done = sl.getAttribute('data-done');
      var startX = 0, dx = 0, max = 1, dragging = false, fired = false;
      function fire() {
        if (fired) return; fired = true;
        var fn = SS.act[done];
        if (fn) { fn({}, sl); SS.touch(); }
      }
      thumb.addEventListener('pointerdown', function (e) {
        dragging = true; startX = e.clientX; max = Math.max(1, sl.clientWidth - thumb.offsetWidth - 6);
        thumb.classList.remove('snap');
        try { thumb.setPointerCapture(e.pointerId); } catch (x) { }
        e.preventDefault();
      });
      thumb.addEventListener('pointermove', function (e) {
        if (!dragging) return;
        dx = Math.max(0, Math.min(max, e.clientX - startX));
        thumb.style.transform = 'translateX(' + dx + 'px)';
      });
      function end() {
        if (!dragging) return;
        dragging = false; thumb.classList.add('snap');
        if (dx / max >= 0.8) { thumb.style.transform = 'translateX(' + max + 'px)'; setTimeout(fire, 180); }
        else { dx = 0; thumb.style.transform = 'translateX(0)'; }
      }
      thumb.addEventListener('pointerup', end);
      thumb.addEventListener('pointercancel', end);
      thumb.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fire(); } });
    });
  }

  // ---------- tilt on drag (3D), glare follows the finger; tap flips a flippable card ----------
  function bindTilt() {
    Array.prototype.forEach.call(document.querySelectorAll('.tilt'), function (el) {
      var wrap = el.parentNode, MAX = 14, moved = false, sx = 0, sy = 0;
      var reduce = S.flags.reducedMotion || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      function pos(e) {
        var r = wrap.getBoundingClientRect();
        var x = Math.max(-1, Math.min(1, (e.clientX - r.left) / r.width * 2 - 1));
        var y = Math.max(-1, Math.min(1, (e.clientY - r.top) / r.height * 2 - 1));
        el.style.transform = 'rotateY(' + (x * MAX).toFixed(1) + 'deg) rotateX(' + (-y * MAX).toFixed(1) + 'deg)';
        Array.prototype.forEach.call(el.querySelectorAll('.glare'), function (g) { g.style.setProperty('--gx', ((x + 1) * 50) + '%'); g.style.setProperty('--gy', ((y + 1) * 50) + '%'); });
      }
      el.addEventListener('pointerdown', function (e) {
        if (reduce) return;
        moved = false; sx = e.clientX; sy = e.clientY;
        el.classList.remove('idle'); el.style.animation = 'none'; el.classList.add('drag'); pos(e);
        try { el.setPointerCapture(e.pointerId); } catch (x) { }
      });
      el.addEventListener('pointermove', function (e) {
        if (!el.classList.contains('drag')) return;
        if (Math.abs(e.clientX - sx) + Math.abs(e.clientY - sy) > 6) moved = true;
        pos(e);
      });
      function end() {
        if (!el.classList.contains('drag')) return;
        el.classList.remove('drag'); el.style.transform = 'rotateY(0) rotateX(0)';
      }
      el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
      el.addEventListener('click', function (e) {
        var f = el.querySelector('[data-flip]');
        if (!f || moved) { moved = false; return; }
        var a = Number(f.getAttribute('data-angle')) + 180;
        f.classList.remove('intro'); f.setAttribute('data-angle', a); f.style.transform = 'rotateY(' + a + 'deg)';
        if (S.pass) S.pass.flipAngle = a;
      });
      el.addEventListener('keydown', function (e) { if ((e.key === 'Enter' || e.key === ' ') && el.querySelector('[data-flip]')) { e.preventDefault(); el.click(); } });
    });
  }

  // ---------- percent sliders update in place so dragging is not interrupted ----------
  function updatePercentDom() {
    var D = S.draft; if (!D || !D.pct) return;
    var shares = M.splitPercent(SS.draftTotal(D), D.pct, D.squad, D.payerId);
    D.squad.forEach(function (pid) {
      var v = D.pct[pid];
      var r = document.querySelector('[data-range="' + pid + '"]');
      if (r) { r.value = v; r.style.background = 'linear-gradient(90deg,#B8EA7C ' + v + '%,rgba(255,255,255,.16) ' + v + '%)'; }
      var pp = document.querySelector('[data-ppct="' + pid + '"]'); if (pp) pp.textContent = v + '%';
      var pa = document.querySelector('[data-pamt="' + pid + '"]'); if (pa) pa.textContent = M.fmt(shares[pid]);
    });
  }

  function bindEvents() {
    document.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('input')) return;
      var el = e.target.closest ? e.target.closest('[data-a]') : null;
      if (!el || el.disabled) return;
      var fn = SS.act[el.getAttribute('data-a')];
      if (!fn) return;
      if (el.tagName === 'A') { // let the browser hand off to the UPI app before we re-render
        var data = el.dataset; setTimeout(function () { fn(data, el); SS.touch(); }, 350); return;
      }
      fn(el.dataset, el);
      SS.touch();
    });
    document.addEventListener('keydown', function (e) {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.getAttribute && e.target.getAttribute('role') === 'button' && e.target.getAttribute('data-a')) {
        e.preventDefault(); e.target.click();
      }
      if (e.key === 'Escape' && S.sheet) { S.sheet = null; SS.render(); }
    });
    document.addEventListener('input', function (e) {
      var t = e.target;
      var name = t.getAttribute && t.getAttribute('data-input');
      if (name && SS.input[name]) {
        SS.input[name](t.value);
        if (name === 'search' || name === 'obName' || name === 'obUpi') SS.render();
        else SS.save();
      } else if (t.getAttribute && t.getAttribute('data-range')) {
        SS.input.range(t.getAttribute('data-range'), t.value);
        updatePercentDom();
      }
    });
    document.addEventListener('focusin', function (e) {
      // Typing a note: swap the on-screen keypad for the phone keyboard without re-rendering.
      if (e.target.id === 'note' && S.draft && S.draft.kp) {
        S.draft.kp = null;
        var kp = document.querySelector('.keypad-dock'); if (kp && kp.parentNode) kp.parentNode.removeChild(kp);
        var bar = document.querySelector('.cta-bar[hidden]'); if (bar) bar.removeAttribute('hidden');
        var card = document.querySelector('.input-card.focused'); if (card) card.classList.remove('focused');
      }
    });
    window.addEventListener('online', function () { S.flags.offline = false; SS.touch(); });
    window.addEventListener('offline', function () { S.flags.offline = true; SS.touch(); });
  }

  // Open a Pass link (#/p/<payload>) straight to the pay screen. Works before onboarding.
  function openFromHash() {
    var p = SS.link.fromHash(location.hash);
    if (!location.hash) return;
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { }
    if (!p) { SS.toast('That link looks broken. Ask for a new one.', 'warn'); return; }
    var tab = SS.link.importPass(p);
    S.user.onboarded = S.user.onboarded || false;
    S.stack = []; S.route = { name: 'home', params: {} };
    SS.openPass(tab.id, 'you', 'owe');
    S.route = { name: 'pass', params: {} };
    SS.save();
  }

  SS.init = function () {
    var loaded = SS.load();
    if (!loaded) SS.loadScenario('fresh');
    else { S.route = { name: 'splash', params: {} }; S.stack = []; }
    try { if (/[?&]tools=1\b/.test(location.search)) document.body.classList.add('tools-on'); } catch (e) { }
    openFromHash();
    window.addEventListener('hashchange', function () { openFromHash(); SS.touch(); });
    if (typeof navigator !== 'undefined' && navigator.onLine === false) S.flags.offline = true;
    bindEvents();
    SS.render();
    // Home-screen shortcut: ?action=new opens a new split once the splash is done.
    try {
      if (/[?&]action=new\b/.test(location.search)) {
        var iv = setInterval(function () { if (S.route.name === 'home') { clearInterval(iv); SS.act.newSplit(); SS.touch(); } }, 200);
        setTimeout(function () { clearInterval(iv); }, 6000);
      }
    } catch (e) { }
  };
  document.addEventListener('DOMContentLoaded', function () { SS.init(); });
})();
