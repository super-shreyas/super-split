# super.split (PWA prototype)

Bill-centric split app in SuperMoney's look. Vanilla JS, no build step, no dependencies.

## Run
- Quick look: open `dist/super-split-demo.html` (single file; no service worker on file://).
- Real PWA: `python3 -m http.server 8080` in this folder, open http://localhost:8080. Install via browser menu.
- Phone: deploy folder to any HTTPS static host (GitHub Pages / Netlify / Vercel). iOS: Share > Add to Home Screen.
- Rebuild single file: `python3 build.py`.

## Test
`node --test tests/*.test.js` (money math, fuzz, flow simulation, render smoke, PWA audit). Needs Node 18+.

## Release
Bump `VERSION` in `sw.js` on every change to shipped files, else installed users keep the old cache.
Users see an "Update ready" bar; SW activates only after they tap Reload.

## Layout
`js/money.js` integer-paise math. `js/store.js` state + seeds. `js/actions.js` DOM-free logic. `js/screens_*.js` pure render fns. `js/app.js` DOM glue. `js/tools.js` prototype panel (remove for product).

## Deploy (Vercel)
1. `git init && git add . && git commit -m "super.split"`; push to a GitHub repo.
2. vercel.com > Add New Project > import repo. Framework: Other. Build command: none. Output directory: `.` (root). Deploy.
3. Open the https URL on your phone. Android: Install app. iOS Safari: Share > Add to Home Screen.
4. Every later release: bump `VERSION` in `sw.js`, push; Vercel redeploys; users get the "Update ready" bar.

## Using it with flatmates (iPhone)
- No backend. A Pass link carries the bill in its `#/p/...` hash; the friend opens it in Safari (no install needed), taps a UPI app, then "Tell <name> you paid" via the share sheet. The creator confirms in the tracker.
- Install = Share > Add to Home Screen, once, from the deployed https URL. Safari and the installed app keep separate data on iOS, so create splits only in the installed app.
- Pass links are not signed: anyone with the link can see the amount and your UPI ID. Fine for flatmates.
- Dev tools panel: append `?tools=1` to the URL.
- To verify on device: UPI app schemes (`gpay://`, `phonepe://`, `paytmmp://`, `upi://`), share sheet, install icon/splash.

## Live sync (Vercel + Redis)
- `api/*.js` + `lib/*.js` are Vercel serverless functions. Data lives in Upstash Redis, added from Vercel > Storage / Marketplace. Env vars (`UPSTASH_REDIS_REST_URL`/`_TOKEN` or `KV_REST_API_URL`/`_TOKEN`) are injected automatically.
- Sign-in = house code + name + 4-digit PIN. All rules (who can confirm, lock after first payment, nudge limits, amounts) are enforced in `lib/service.js` and tested in `tests/server.test.js`.
- The app polls every 5s while active (20s when idle, paused when hidden) using a version counter, so a poll costs 2 Redis commands.
- Without the database configured, `/api/*` returns 503 and the app can't sign in.
