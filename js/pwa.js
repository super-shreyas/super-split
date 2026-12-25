/* PWA layer: install prompt, iOS hint, service worker registration, update flow. */
var SS = SS || {};
SS.pwa = { canInstall: false, promptEvent: null, standalone: false, isIosSafari: false, reg: null, refreshing: false };
(function () {
  var P = SS.pwa;
  if (typeof window === 'undefined') return;
  var ua = navigator.userAgent || '';
  P.standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  P.isIosSafari = /iphone|ipad|ipod/i.test(ua) && !/crios|fxios|edgios/i.test(ua);

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();               // keep the prompt for our own "Install app" button
    P.promptEvent = e; P.canInstall = true;
    if (SS.render) SS.render();
  });
  window.addEventListener('appinstalled', function () {
    P.canInstall = false; P.promptEvent = null;
    if (SS.toast) SS.toast('super.split installed');
    if (SS.render) SS.render();
  });
  P.promptInstall = function () {
    var e = P.promptEvent;
    if (!e) { if (SS.toast) SS.toast('Use your browser menu: Add to Home Screen'); return; }
    e.prompt();
    e.userChoice.then(function () { P.promptEvent = null; P.canInstall = false; if (SS.render) SS.render(); });
  };

  function showUpdate(reg) {
    var bar = document.getElementById('update-bar');
    if (!bar) return;
    bar.hidden = false;
    document.getElementById('update-btn').onclick = function () {
      if (reg.waiting) reg.waiting.postMessage({ type: 'SKIP_WAITING' });
      bar.hidden = true;
    };
    document.getElementById('update-later').onclick = function () { bar.hidden = true; };
  }

  // Service workers need https or localhost. They never run from file://, so the single-file demo skips this.
  var okOrigin = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if ('serviceWorker' in navigator && okOrigin) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').then(function (reg) {
        P.reg = reg;
        if (reg.waiting && navigator.serviceWorker.controller) showUpdate(reg);
        reg.addEventListener('updatefound', function () {
          var nw = reg.installing;
          if (!nw) return;
          nw.addEventListener('statechange', function () {
            if (nw.state === 'installed' && navigator.serviceWorker.controller) showUpdate(reg);
          });
        });
        // Look for a new version whenever the app comes back to the foreground.
        document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') reg.update().catch(function () { }); });
      }).catch(function () { /* registration failed: the app still works online */ });
      navigator.serviceWorker.addEventListener('controllerchange', function () {
        if (P.refreshing) return; P.refreshing = true; location.reload();
      });
    });
  }
})();

SS.icons = {
  get: function () { try { return localStorage.getItem('ss.icon') === 'lime' ? 'lime' : 'dark'; } catch (e) { return 'dark'; } },
  apply: function (v) {
    if (typeof document === 'undefined') return;
    var d = v === 'lime' ? 'icons/lime/' : 'icons/';
    var set = function (sel, href) { var l = document.querySelector(sel); if (l) l.setAttribute('href', href); };
    set('link[rel=apple-touch-icon]', d + 'apple-touch-icon-180.png');
    set('link[rel=icon]', d + 'favicon-32.png');
    set('link[rel=manifest]', v === 'lime' ? 'manifest-lime.webmanifest' : 'manifest.webmanifest');
  },
  set: function (v) { try { localStorage.setItem('ss.icon', v); } catch (e) { } SS.icons.apply(v); }
};
SS.icons.apply(SS.icons.get());
