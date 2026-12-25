/* Stateless Pass links and UPI deep links. No backend: the Pass is encoded in the URL hash. DOM-free. */
var SS = SS || {};
(function () {
  var M = SS.money, S = SS.state;
  var B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

  function utf8(str) {
    var out = [];
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c >= 0xD800 && c < 0xDC00 && i + 1 < str.length) { c = 0x10000 + ((c - 0xD800) << 10) + (str.charCodeAt(++i) - 0xDC00); }
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xC0 | (c >> 6), 0x80 | (c & 63));
      else if (c < 0x10000) out.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      else out.push(0xF0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return out;
  }
  function fromUtf8(b) {
    var s = '', i = 0;
    while (i < b.length) {
      var c = b[i++], n;
      if (c < 0x80) n = c;
      else if (c < 0xE0) n = ((c & 31) << 6) | (b[i++] & 63);
      else if (c < 0xF0) { n = ((c & 15) << 12) | ((b[i++] & 63) << 6); n |= b[i++] & 63; }
      else { n = ((c & 7) << 18) | ((b[i++] & 63) << 12); n |= (b[i++] & 63) << 6; n |= b[i++] & 63; n -= 0x10000; s += String.fromCharCode(0xD800 + (n >> 10)); n = 0xDC00 + (n & 1023); }
      s += String.fromCharCode(n);
    }
    return s;
  }
  function b64enc(str) {
    var b = utf8(str), o = '';
    for (var i = 0; i < b.length; i += 3) {
      var n = (b[i] << 16) | ((b[i + 1] || 0) << 8) | (b[i + 2] || 0);
      o += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < b.length ? B64[(n >> 6) & 63] : '') + (i + 2 < b.length ? B64[n & 63] : '');
    }
    return o;
  }
  function b64dec(s) {
    var b = [], buf = 0, bits = 0;
    for (var i = 0; i < s.length; i++) {
      var v = B64.indexOf(s[i]); if (v < 0) return null;
      buf = (buf << 6) | v; bits += 6;
      if (bits >= 8) { bits -= 8; b.push((buf >> bits) & 255); buf &= (1 << bits) - 1; }
    }
    return fromUtf8(b);
  }

  function clean(s, n) { return String(s == null ? '' : s).replace(/[\u0000-\u001f<>]/g, '').slice(0, n); }
  var VPA = /^[a-zA-Z0-9.\-_]{2,64}@[a-zA-Z][a-zA-Z0-9]{1,30}$/;

  var L = SS.link = {};
  L.b64enc = b64enc; L.b64dec = b64dec; L.isVpa = function (v) { return VPA.test(String(v || '')); };

  L.baseUrl = function () {
    try { if (typeof location !== 'undefined' && location.href) return location.origin + location.pathname.replace(/index\.html$/, ''); } catch (e) { }
    return 'https://super-split.example/';
  };

  L.encode = function (tab, pid) {
    return b64enc(JSON.stringify({
      v: 1, i: tab.id, k: tab.passCodes[pid], c: SS.userName(), u: S.user.vpa || '', t: tab.title,
      a: tab.shares[pid], T: tab.totalPaise, d: tab.due || 0, f: SS.nameOf(pid)
    }));
  };
  L.url = function (tab, pid) { return L.baseUrl() + '#/p/' + L.encode(tab, pid); };

  // Returns a validated payload or null. Never trust a link: it is external input.
  L.decode = function (str) {
    try {
      var j = b64dec(String(str || '').slice(0, 2000)); if (!j) return null;
      var p = JSON.parse(j);
      if (!p || p.v !== 1) return null;
      var a = p.a, T = p.T;
      if (!Number.isInteger(a) || !Number.isInteger(T) || a <= 0 || T < a || T > M.MAX_PAISE) return null;
      var u = clean(p.u, 64); if (u && !VPA.test(u)) u = '';
      return { id: clean(p.i, 40), k: clean(p.k, 8), c: clean(p.c, 24) || 'A friend', u: u, t: clean(p.t, 40) || 'Split', a: a, T: T, d: Number.isInteger(p.d) && p.d > 0 ? p.d : 0, f: clean(p.f, 24) };
    } catch (e) { return null; }
  };

  // Pull "#/p/<payload>" out of a hash string.
  L.houseFromHash = function (hash) { var m = /^#\/j\/([A-Za-z0-9]{6})$/.exec(hash || ''); return m ? m[1].toUpperCase() : null; };
  L.fromHash = function (hash) { var m = /^#\/p\/([A-Za-z0-9_-]+)$/.exec(hash || ''); return m ? L.decode(m[1]) : null; };

  // Turn an incoming pass into a local "you owe" tab. Idempotent: re-opening the link keeps progress.
  L.importPass = function (p) {
    var id = 'in_' + p.id + '_' + p.k;
    var ex = SS.tabById(id); if (ex) return ex;
    var h = 0, seed = p.c + '|' + p.u; for (var i = 0; i < seed.length; i++) h = (Math.imul(h, 31) + seed.charCodeAt(i)) >>> 0;
    var payer = 'x_' + h.toString(36);
    SS.PEOPLE[payer] = { name: p.c, upi: p.u };
    var now = SS.now();
    var tab = SS.mkTab({
      id: id, title: p.t, total: p.T, payer: payer, shares: (function () { var o = {}; o[payer] = p.T - p.a; o.you = p.a; return o; })(),
      status: { you: 'sent' }, codes: { you: p.k }, sharedAt: now, createdAt: now, due: p.d || null
    });
    tab.remote = true;
    S.tabs.unshift(tab);
    return tab;
  };

  // UPI deep links. Schemes per app are community-documented; verify on a real iPhone.
  L.upiQuery = function (vpa, name, paise, note) {
    var rs = Math.floor(paise / 100) + '.' + ('0' + (paise % 100)).slice(-2);
    return 'pa=' + encodeURIComponent(vpa) + '&pn=' + encodeURIComponent(name) + '&am=' + rs + '&cu=INR&tn=' + encodeURIComponent(String(note).slice(0, 40));
  };
  L.APPS = [
    { id: 'gpay', name: 'Google Pay', scheme: 'gpay://upi/pay?' },
    { id: 'phonepe', name: 'PhonePe', scheme: 'phonepe://pay?' },
    { id: 'paytm', name: 'Paytm', scheme: 'paytmmp://pay?' },
    { id: 'any', name: 'Other UPI app', scheme: 'upi://pay?' }
  ];
  L.appUrl = function (appId, vpa, name, paise, note) {
    var a = L.APPS.filter(function (x) { return x.id === appId; })[0] || L.APPS[3];
    return a.scheme + L.upiQuery(vpa, name, paise, note);
  };

  // Plain-text messages for the iOS share sheet.
  L.nudgeText = function (tab, pid) {
    return 'Reminder: ' + M.fmt(tab.shares[pid]) + ' for ' + tab.title + '. Pay here: ' + SS.passLink(tab, pid);
  };
  L.paidText = function (tab, pid) {
    return 'Paid ' + M.fmt(tab.shares[pid]) + ' for ' + tab.title + '. Please confirm when it lands. (ref ' + tab.passCodes[pid] + ')';
  };
})();
