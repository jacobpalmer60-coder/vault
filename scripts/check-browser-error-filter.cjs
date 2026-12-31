#!/usr/bin/env node
'use strict';
/* Regression checks for the narrow browser-error filter used by
   scripts/check-vault46-browser.cjs.
   Default run is offline and uses an EventEmitter page double.
   --browser additionally runs a real Chromium page with both a genuine
   cross-origin failure and application exceptions that contain network words,
   proving those exceptions still fail acceptance. */
const http = require('node:http');
const { EventEmitter } = require('node:events');
const { attachBrowserErrorCollector } = require('./lib-browser-error-filter.cjs');

const checks = [];
const ok = (name, cond, detail) => {
  checks.push({ name, ok: !!cond, detail: detail === undefined ? null : detail });
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : ' — ' + JSON.stringify(detail)));
};
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const ORIGIN = 'http://127.0.0.1:46057';

function fakePage() {
  const page = new EventEmitter();
  page.fail = (url, errorText = 'net::ERR_FAILED') => page.emit('requestfailed', { url: () => url, failure: () => ({ errorText }) });
  page.respond = (url, status) => page.emit('response', { url: () => url, status: () => status });
  page.pageerror = message => page.emit('pageerror', new Error(message));
  page.console = (text, url) => page.emit('console', { type: () => 'error', text: () => text, location: () => ({ url }) });
  return page;
}
function collect(page) {
  const bucket = {};
  const errors = attachBrowserErrorCollector(page, { origin: ORIGIN, bucket, key: 'test' });
  return { bucket, errors, slot: bucket.test };
}

(async () => {
  // 1. WebKit CORS pageerror with a recorded external 403 response is ignored.
  {
    const page = fakePage(); const { errors, slot } = collect(page);
    page.respond('https://api.sleeper.app/v1/state/nfl', 403);
    page.pageerror('Origin http://127.0.0.1:46057 is not allowed by Access-Control-Allow-Origin. Status code: 403');
    await wait(140);
    ok('verified WebKit external CORS pageerror is ignored', errors.length === 0 && slot.ignoredNetworkErrors.length === 1, { errors, ignored: slot.ignoredNetworkErrors });
  }

  // 2. Same message before the response event settles as ignored once the failure arrives.
  {
    const page = fakePage(); const { errors, slot } = collect(page);
    page.pageerror('Origin http://127.0.0.1:46057 is not allowed by Access-Control-Allow-Origin. Status code: 403');
    page.respond('https://api.sleeper.app/v1/state/nfl', 403);
    await wait(140);
    ok('verified external CORS pageerror is ignored regardless of event order', errors.length === 0 && slot.ignoredNetworkErrors.length === 1, { errors, ignored: slot.ignoredNetworkErrors });
  }

  // 3. Chromium CORS console error followed by the request failure (observed browser order).
  {
    const page = fakePage(); const { errors, slot } = collect(page);
    page.console("Access to fetch at 'https://api.sleeper.app/v1/state/nfl' from origin 'http://127.0.0.1:46057' has been blocked by CORS policy: No 'Access-Control-Allow-Origin' header is present on the requested resource.", ORIGIN + '/market.html');
    page.fail('https://api.sleeper.app/v1/state/nfl');
    await wait(140);
    ok('verified external CORS console error is ignored with browser event order', errors.length === 0 && slot.ignoredNetworkErrors.length === 1, { errors, ignored: slot.ignoredNetworkErrors });
  }

  // 3b. WebKit combined "Failed to load resource: Origin ..." message (console or
  //     pageerror) is ignored only when backed by a recorded external 403 failure.
  {
    const page = fakePage(); const { errors, slot } = collect(page);
    page.respond('https://api.sleeper.app/v1/state/nfl', 403);
    const message = 'Failed to load resource: Origin http://127.0.0.1:46057 is not allowed by Access-Control-Allow-Origin. Status code: 403';
    page.console(message, ORIGIN + '/market.html');
    page.pageerror(message);
    await wait(140);
    ok('verified WebKit combined CORS resource message is ignored for console and pageerror', errors.length === 0 && slot.ignoredNetworkErrors.length === 2, { errors, ignored: slot.ignoredNetworkErrors });
  }
  {
    const page = fakePage(); const { errors, slot } = collect(page);
    page.respond('https://api.sleeper.app/v1/state/nfl', 403);
    page.pageerror('Failed to load resource: Origin https://example.com is not allowed by Access-Control-Allow-Origin. Status code: 403');
    page.pageerror('Failed to load resource: Origin http://127.0.0.1:46057 is not allowed by Access-Control-Allow-Origin. Status code: 403 (app)');
    const page2 = fakePage(); const other = collect(page2);
    page2.pageerror('Failed to load resource: Origin http://127.0.0.1:46057 is not allowed by Access-Control-Allow-Origin. Status code: 403');
    await wait(140);
    ok('WebKit combined CORS resource message without local origin or external failure still fails acceptance', errors.length === 2 && other.errors.length === 1 && slot.ignoredNetworkErrors.length === 0 && other.slot.ignoredNetworkErrors.length === 0, { errors, other: other.errors, ignored: slot.ignoredNetworkErrors });
  }

  // 4. External resource 403 console error and failed-resource net error.
  {
    const page = fakePage(); const { errors, slot } = collect(page);
    page.respond('https://fonts.gstatic.com/s/inter/x.woff2', 403);
    page.console('Failed to load resource: the server responded with a status of 403 (Forbidden)', 'https://fonts.gstatic.com/s/inter/x.woff2');
    page.console('Failed to load resource: net::ERR_FAILED', 'https://api.sleeper.app/v1/players/nfl');
    page.fail('https://api.sleeper.app/v1/players/nfl');
    await wait(140);
    ok('verified external resource console errors are ignored', errors.length === 0 && slot.ignoredNetworkErrors.length === 2, { errors, ignored: slot.ignoredNetworkErrors });
  }

  // 5. Local (same-origin) resource failures are application errors, never ignored.
  {
    const page = fakePage(); const { errors, slot } = collect(page);
    page.respond(ORIGIN + '/missing.js', 404);
    page.console('Failed to load resource: the server responded with a status of 404 (Not Found)', ORIGIN + '/missing.js');
    page.console('Failed to load resource: net::ERR_FAILED', ORIGIN + '/missing.json');
    await wait(140);
    ok('same-origin resource failures are not treated as external noise', errors.length === 2 && slot.ignoredNetworkErrors.length === 0, { errors, ignored: slot.ignoredNetworkErrors });
  }

  // 6. Application exceptions containing network-related words still fail acceptance,
  //    even when a genuine external network failure is present on the same page.
  {
    const page = fakePage(); const { errors, slot } = collect(page);
    page.respond('https://api.sleeper.app/v1/state/nfl', 403);
    const appErrors = [
      'CORS config missing for player panel',
      'Access-Control-Allow-Origin header check failed in app code',
      'ERR_FAILED while rendering roster',
      'workers.dev endpoint config is missing',
      'Failed to load resource for player',
      'net::ERR encountered in parser',
      'Request failed with status of 404',
      'Server returned Status code: 403',
      'Failed to fetch player data'
    ];
    for (const message of appErrors) page.pageerror(message);
    await wait(140);
    ok('application exceptions with network words are never ignored', errors.length === appErrors.length && appErrors.every(m => errors.includes(m)) && slot.ignoredNetworkErrors.length === 0, { errors, ignored: slot.ignoredNetworkErrors });
  }

  // 7. Application console errors with network words and a local location remain errors.
  {
    const page = fakePage(); const { errors, slot } = collect(page);
    page.respond('https://api.sleeper.app/v1/state/nfl', 403);
    page.console('CORS config missing', ORIGIN + '/app.js');
    page.console('Failed to load resource for player', ORIGIN + '/app.js');
    page.console('Failed to load resource: net::ERR_FAILED', ORIGIN + '/app.js');
    page.console('Failed to load resource: the server responded with a status of 403 (Forbidden)', ORIGIN + '/app.js');
    await wait(140);
    ok('application console errors with network words are never ignored', errors.length === 4 && slot.ignoredNetworkErrors.length === 0, { errors, ignored: slot.ignoredNetworkErrors });
  }

  // 8. Browser-format CORS text is only eligible when it names this page origin and
  //    an external failure is actually observed.
  {
    const page = fakePage(); const { errors, slot } = collect(page);
    page.pageerror('Origin http://127.0.0.1:46057 is not allowed by Access-Control-Allow-Origin. Status code: 403');
    await wait(140);
    ok('unverified browser-format CORS message still fails acceptance', errors.length === 1 && slot.ignoredNetworkErrors.length === 0, { errors, ignored: slot.ignoredNetworkErrors });
  }
  {
    const page = fakePage(); const { errors, slot } = collect(page);
    page.respond('https://api.sleeper.app/v1/state/nfl', 403);
    page.pageerror('Origin https://example.com is not allowed by Access-Control-Allow-Origin. Status code: 403');
    page.pageerror('Origin http://127.0.0.1:46057 is not allowed by Access-Control-Allow-Origin. Status code: 403 (app)');
    await wait(140);
    ok('non-browser or foreign-origin CORS-shaped exceptions still fail acceptance', errors.length === 2 && slot.ignoredNetworkErrors.length === 0, { errors, ignored: slot.ignoredNetworkErrors });
  }

  // 9. Arbitrary uncaught exceptions with no network relation still fail.
  {
    const page = fakePage(); const { errors } = collect(page);
    page.pageerror("TypeError: Cannot read properties of undefined (reading 'value')");
    ok('ordinary application exception still fails acceptance', errors.length === 1, errors);
  }

  const purePassed = checks.filter(c => c.ok).length;

  if (process.argv.includes('--browser')) {
    let chromium;
    try { ({ chromium } = require('playwright')); } catch (e) { console.error('Playwright is required for --browser: ' + e.message); process.exit(1); }
    const blocked = http.createServer((req, res) => { res.writeHead(403, { 'Content-Type': 'text/plain' }); res.end('blocked'); });
    await new Promise(r => blocked.listen(0, '127.0.0.1', r));
    const blockedOrigin = 'http://127.0.0.1:' + blocked.address().port;
    const app = http.createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      if (req.url === '/app.html') {
        res.end(`<!doctype html><title>app</title><script>
          fetch(${JSON.stringify(blockedOrigin + '/blocked')}).catch(() => {});
          const img = new Image(); img.src = ${JSON.stringify(blockedOrigin + '/blocked.png')};
          setTimeout(() => { console.error('Failed to load resource for player'); throw new Error('CORS config missing for player'); }, 40);
        </script>`);
      } else {
        res.end(`<!doctype html><title>clean</title><script>
          fetch(${JSON.stringify(blockedOrigin + '/blocked')}).catch(() => {});
          const img = new Image(); img.src = ${JSON.stringify(blockedOrigin + '/blocked.png')};
        </script>`);
      }
    });
    await new Promise(r => app.listen(0, '127.0.0.1', r));
    const appOrigin = 'http://127.0.0.1:' + app.address().port;
    let browser;
    try {
      browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
      const context = await browser.newContext();
      const appPage = await context.newPage();
      const appBucket = {};
      const appErrors = attachBrowserErrorCollector(appPage, { origin: appOrigin, bucket: appBucket, key: 'app' });
      await appPage.goto(appOrigin + '/app.html', { waitUntil: 'domcontentloaded' });
      await appPage.waitForTimeout(500);
      ok('real Chromium: application exception containing network words fails acceptance despite external failures',
        appErrors.some(m => /Failed to load resource for player/.test(m)) && appErrors.some(m => /CORS config missing/.test(m)) && appBucket.app.ignoredNetworkErrors.length > 0,
        { errors: appErrors, ignored: appBucket.app.ignoredNetworkErrors });

      const cleanPage = await context.newPage();
      const cleanBucket = {};
      const cleanErrors = attachBrowserErrorCollector(cleanPage, { origin: appOrigin, bucket: cleanBucket, key: 'clean' });
      await cleanPage.goto(appOrigin + '/clean.html', { waitUntil: 'domcontentloaded' });
      await cleanPage.waitForTimeout(500);
      ok('real Chromium: verified external network failures alone do not fail acceptance',
        cleanErrors.length === 0 && cleanBucket.clean.ignoredNetworkErrors.length > 0,
        { errors: cleanErrors, ignored: cleanBucket.clean.ignoredNetworkErrors });
      await context.close();
    } catch (e) {
      ok('real Chromium: browser error-filter check runs', false, String(e && e.stack || e));
    } finally {
      if (browser) await browser.close().catch(() => {});
      await new Promise(r => app.close(r));
      await new Promise(r => blocked.close(r));
    }
  }

  const passed = checks.filter(c => c.ok).length;
  console.log('Browser error filter checks: ' + passed + '/' + checks.length + (process.argv.includes('--browser') ? ' (with Chromium)' : ' (offline)'));
  process.exit(passed === checks.length ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
