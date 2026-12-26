/* super.split: DOM layer. Rendering, event delegation, slide controls, init. */
var SS = SS || {};
(function () {
  var S = SS.state, M = SS.money, U = SS.ui, I = SS.icon;
  var lastKey = null, lastSheet = null;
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
    var oldSheet = document.querySelector('#overlay .sheet'), sheetScroll = oldSheet ? oldSheet.scrollTop : 0;

    var html;
    try { html = fn(r.params || {}); }
    catch (e) { if (window.console) console.error(e); html = SS.screens.errorState({ kind: 'generic' }); }
    screen.className = 'screen ' + (SS.canvasOf[r.name] || '') + (changed ? ' enter' : '');
    screen.innerHTML = html;
    var ov = document.getElementById('overlay'), sh = S.sheet;
    var sheetKey = sh ? sh.type + ':' + (sh.id || '') : null;
    ov.innerHTML = SS.sheets.render();
    // Only a newly opened sheet animates; re-renders from inside it (toggles etc.) stay still and keep their scroll.
    if (sheetKey && sheetKey === lastSheet) {
      Array.prototype.forEach.call(ov.querySelectorAll('.scrim, .sheet'), function (el) { el.classList.add('still'); });
      var ns = ov.querySelector('.sheet'); if (ns) ns.scrollTop = sheetScroll;
    }
    lastSheet = sheetKey;
    var t = S.toast;
    document.getElementById('toast').innerHTML = t ? '<div class="toast' + (t.kind === 'warn' ? ' warn' : '') + '">' + I(t.kind === 'warn' ? 'alert' : 'check', 20, t.kind === 'warn' ? 'amber-t' : 'lime') + '<span>' + U.esc(t.text) + '</span></div>' : '';
    document.body.classList.toggle('reduced', !!S.flags.reducedMotion);

    var newMain = screen.querySelector('.main');
    if (newMain && !changed) newMain.scrollTop = scroll;
    if (fid) {
      var again = document.getElementById(fid);
      if (again) { SS._restoring = true; again.focus(); SS._restoring = false; if (sel && again.setSelectionRange) { try { again.setSelectionRange(sel[0], sel[1]); } catch (e) { } } }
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
      if (SS.sync.on) SS.sync.kick();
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
        var clean = SS.input[name](t.value, t);
        // Handlers may return a sanitised value; write it back without a re-render so the caret and keyboard stay put.
        if (typeof clean === 'string' && clean !== t.value) t.value = clean;
        if (name === 'search' || name === 'obName' || name === 'obUpi' || name === 'amt' || name === 'exactAmt') SS.render();
        else SS.save();
      } else if (t.getAttribute && t.getAttribute('data-range')) {
        SS.input.range(t.getAttribute('data-range'), t.value);
        updatePercentDom();
      }
    });
    document.addEventListener('focusin', function (e) {
      var el = e.target;
      if (!el || el.tagName !== 'INPUT') return;
      if (el.getAttribute('data-input') === 'exactAmt' && S.draft) S.draft.focus = el.getAttribute('data-pid');
      // Amount fields: select the whole value on tap so Backspace clears it and typing replaces it.
      if (!SS._restoring && (el.id === 'amt' || el.getAttribute('data-input') === 'exactAmt')) setTimeout(function () { try { el.setSelectionRange(0, el.value.length); } catch (e) { } }, 0);
      // Keep the focused field clear of the keyboard.
      setTimeout(function () { if (document.activeElement === el && el.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 300);
    });
    // Enter closes the keyboard so the primary button is visible (enterkeyhint="done" labels the key).
    document.addEventListener('keydown', function (e) {
      var el = e.target;
      if (e.key !== 'Enter' || !el || el.tagName !== 'INPUT' || el.type === 'range') return;
      e.preventDefault(); el.blur();
      var cta = document.querySelector('.cta-bar .btn-cta:not([disabled])');
      if (cta && cta.scrollIntoView) cta.scrollIntoView({ block: 'nearest' });
    });
    // iOS does not resize the layout when the keyboard opens: fit the app to the visual viewport so the CTA stays above it.
    if (window.visualViewport && window.matchMedia && matchMedia('(max-width:520px)').matches) {
      var dev = document.getElementById('device'), vv = window.visualViewport;
      var fit = function () {
        var kb = window.innerHeight - vv.height > 120;
        dev.style.height = kb ? vv.height + 'px' : '';
        dev.style.transform = kb && vv.offsetTop ? 'translateY(' + vv.offsetTop + 'px)' : '';
      };
      vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit);
    }
    window.addEventListener('online', function () { S.flags.offline = false; SS.touch(); });
    window.addEventListener('offline', function () { S.flags.offline = true; SS.touch(); });
  }

  // House invite link (#/j/ABC234): prefill the join form.
  function openFromHash() {
    if (!location.hash) return;
    var house = SS.link.houseFromHash(location.hash);
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { }
    if (!house) return;
    if (SS.sync.on) { SS.toast("You're already in a group."); return; }
    S.joinForm.mode = 'join'; S.joinForm.house = house; S.route = { name: 'splash', params: {} };
  }

  SS.init = function () {
    // iOS Safari ignores user-scalable=no: block pinch gestures explicitly.
    ['gesturestart', 'gesturechange', 'gestureend'].forEach(function (g) { document.addEventListener(g, function (e) { e.preventDefault(); }); });
    document.addEventListener('touchmove', function (e) { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
    var synced = SS.sync.loadSession();
    var loaded = SS.load();
    if (!loaded) { if (synced) { S.tabs = []; S.route = { name: 'splash', params: {} }; } else SS.loadScenario('fresh'); }
    else { S.route = { name: 'splash', params: {} }; S.stack = []; }
    if (synced) { S.demo = false; S.user.onboarded = true; }
    else if (!loaded) S.user.onboarded = false;
    try { if (/[?&]tools=1\b/.test(location.search)) document.body.classList.add('tools-on'); } catch (e) { }
    openFromHash();
    if (synced) SS.sync.start();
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
