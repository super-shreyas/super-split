// Static PWA audit against the web.dev / MDN installability + iOS checklist.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const R = f => path.join(__dirname, '..', f), read = f => fs.readFileSync(R(f), 'utf8');
const man = JSON.parse(read('manifest.webmanifest')), html = read('index.html'), sw = read('sw.js');
const png = f => { const b = fs.readFileSync(R(f)); return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), sig: b.slice(1, 4).toString() }; };

test('manifest: required fields, standalone, colours, scope contains start_url', () => {
  for (const k of ['name', 'short_name', 'start_url', 'display', 'background_color', 'theme_color', 'icons', 'id', 'scope']) assert.ok(man[k], k);
  assert.strictEqual(man.display, 'standalone'); assert.ok(man.short_name.length <= 12);
  assert.ok(man.start_url.startsWith('./') && man.scope === './');
});
test('icons: 192 + 512 any, separate 512 maskable, files exist with true dimensions', () => {
  const by = (s, p) => man.icons.find(i => i.sizes === s && i.purpose === p);
  assert.ok(by('192x192', 'any') && by('512x512', 'any') && by('512x512', 'maskable'));
  assert.ok(!man.icons.some(i => /any maskable|maskable any/.test(i.purpose || '')), 'no combined purpose');
  man.icons.forEach(i => { const d = png(i.src); assert.strictEqual(d.sig, 'PNG'); assert.strictEqual(d.w + 'x' + d.h, i.sizes); });
  assert.deepEqual([png('icons/apple-touch-icon-180.png').w, png('icons/apple-touch-icon-180.png').h], [180, 180]);
});
test('html head: viewport-fit=cover, theme-color, apple tags, manifest + touch icon links, title, description, lang', () => {
  for (const s of ['viewport-fit=cover', 'name="theme-color"', 'rel="manifest"', 'rel="apple-touch-icon"', 'apple-mobile-web-app-capable', 'apple-mobile-web-app-title', 'name="description"', '<html lang=', '<title>'])
    assert.ok(html.includes(s), s);
  // Deliberate app-feel choice: pinch-zoom disabled (a11y trade-off accepted by owner).
  assert.ok(/maximum-scale=1/.test(html) && /user-scalable=no/.test(html), 'zoom locked for app feel');
});
test('service worker: precache covers every script/css/asset index.html loads; versioned cache; old caches deleted; no blind skipWaiting', () => {
  const shell = [...sw.matchAll(/'([^']+\.(?:js|css|png|jpg|webp|html|webmanifest))'/g)].map(m => m[1]);
  const refs = [...html.matchAll(/(?:src|href)="((?:js|css|assets|icons)\/[^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(refs.filter(r => !shell.includes(r)), []);
  assert.deepEqual(shell.filter(f => !fs.existsSync(R(f))), []);
  assert.ok(/const VERSION/.test(sw) && /caches\.delete/.test(sw) && /clients\.claim/.test(sw));
  const install = sw.slice(sw.indexOf("'install'"), sw.indexOf("'activate'"));
  assert.ok(!/skipWaiting/.test(install), 'skipWaiting only on user message'); assert.ok(/SKIP_WAITING/.test(sw));
  assert.ok(/offline\.html/.test(sw));
});
test('pwa.js: https/localhost guard, beforeinstallprompt captured, update prompt, reload once', () => {
  const p = read('js/pwa.js');
  for (const s of ['beforeinstallprompt', 'appinstalled', "location.protocol === 'https:'", 'localhost', 'controllerchange', 'SKIP_WAITING', 'updatefound']) assert.ok(p.includes(s), s);
});
test('iOS: inputs >= 16px, safe-area insets used, focus-visible styles, reduced motion honoured', () => {
  const css = read('css/app.css');
  assert.ok(/env\(safe-area-inset-bottom\)/.test(css) && /:focus-visible/.test(css) && /prefers-reduced-motion/.test(css));
  const small = [...css.matchAll(/(\.[\w-]*input[\w-]*)\s*\{[^}]*font-size:\s*(\d+)px/g)].filter(m => +m[2] < 16 && !/note-pill/.test(m[1]));
  assert.deepEqual(small.map(m => m[0].slice(0, 40)), []);
});
test('no localStorage use without try/catch', () => {
  for (const f of fs.readdirSync(R('js'))) { const s = read('js/' + f); if (/localStorage\./.test(s)) assert.ok(/try\s*\{[\s\S]*localStorage/.test(s), f); }
});
