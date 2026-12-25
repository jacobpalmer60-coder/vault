#!/usr/bin/env node
'use strict';
/* Collect production Core Web Vitals (where supported by Chromium) from the
   deployed Vault Pages URL. Saves a budget-checked artifact with --out. */
const fs = require('node:fs');
const path = require('node:path');
const args = process.argv.slice(2);
const outIndex = args.indexOf('--out');
const outPath = outIndex >= 0 ? args[outIndex + 1] : null;
const urlArg = args.find(a => a.startsWith('https://'));
const url = urlArg || 'https://jacobpalmer60-coder.github.io/vault/';

async function run() {
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    const context = await browser.newContext({ viewport: { width: 1365, height: 900 } });
    const page = await context.newPage();
    await page.addInitScript(() => {
      const v = window.__vaultVitals = { lcp: null, cls: 0, shifts: 0, events: [], longTasks: 0, longTaskMs: 0, supported: {} };
      try { v.supported.lcp = typeof PerformanceObserver !== 'undefined' && PerformanceObserver.supportedEntryTypes?.includes('largest-contentful-paint'); if (v.supported.lcp) new PerformanceObserver(list => { for (const e of list.getEntries()) v.lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true }); } catch {}
      try { v.supported.cls = typeof PerformanceObserver !== 'undefined' && PerformanceObserver.supportedEntryTypes?.includes('layout-shift'); if (v.supported.cls) new PerformanceObserver(list => { for (const e of list.getEntries()) if (!e.hadRecentInput) { v.cls += e.value; v.shifts++; } }).observe({ type: 'layout-shift', buffered: true }); } catch {}
      try { v.supported.event = typeof PerformanceObserver !== 'undefined' && PerformanceObserver.supportedEntryTypes?.includes('event'); if (v.supported.event) new PerformanceObserver(list => { for (const e of list.getEntries()) v.events.push({ name: e.name, duration: e.duration }); }).observe({ type: 'event', buffered: true, durationThreshold: 16 }); } catch {}
      try { v.supported.longtask = typeof PerformanceObserver !== 'undefined' && PerformanceObserver.supportedEntryTypes?.includes('longtask'); if (v.supported.longtask) new PerformanceObserver(list => { for (const e of list.getEntries()) { v.longTasks++; v.longTaskMs += e.duration; } }).observe({ type: 'longtask', buffered: true }); } catch {}
    });
    const response = await page.goto(url, { waitUntil: 'load', timeout: 60000 });
    if (!response || response.status() >= 400) throw new Error('production page unavailable: ' + (response ? response.status() : 'no response'));
    await page.waitForTimeout(5000);
    const metrics = await page.evaluate(() => {
      const nav = performance.getEntriesByType('navigation')[0];
      const paints = performance.getEntriesByType('paint');
      const fcp = paints.find(p => p.name === 'first-contentful-paint')?.startTime ?? null;
      const v = window.__vaultVitals || {};
      const events = v.events || [];
      const durations = events.map(e => e.duration).sort((a, b) => a - b);
      const p98 = durations.length ? durations[Math.min(durations.length - 1, Math.floor(durations.length * 0.98))] : null;
      const resources = performance.getEntriesByType('resource');
      const round = (x, d = 2) => x == null || !Number.isFinite(x) ? null : Math.round(x * 10 ** d) / 10 ** d;
      return {
        status: 'ok',
        title: document.title,
        ttfbMs: round(nav ? nav.responseStart - nav.startTime : null),
        domContentLoadedMs: round(nav ? nav.domContentLoadedEventEnd : null),
        loadMs: round(nav ? nav.loadEventEnd : null),
        fcpMs: round(fcp),
        lcpMs: round(v.supported?.lcp ? v.lcp : null),
        cls: round(v.supported?.cls ? v.cls : null, 4),
        inpMs: round(v.supported?.event ? p98 : null),
        maxEventMs: round(durations.length ? durations[durations.length - 1] : null),
        eventCount: events.length,
        longTasks: v.longTasks ?? 0,
        longTaskMs: round(v.longTaskMs ?? 0),
        shiftCount: v.shifts ?? 0,
        resourceCount: resources.length,
        resourceTransferKB: round(resources.reduce((n, r) => n + (r.transferSize || 0), 0) / 1024, 1),
        supported: v.supported || {},
        viewport: { width: innerWidth, height: innerHeight }
      };
    });
    const result = {
      schema: 'vault-production-web-vitals-441-v1',
      collectedAt: new Date().toISOString(),
      url, browser: 'chromium ' + browser.version(), engine: 'chromium',
      fixture: 'live production GitHub Pages',
      metrics: {
        ttfbMs: metrics.ttfbMs, fcpMs: metrics.fcpMs, lcpMs: metrics.lcpMs, cls: metrics.cls,
        inpMs: metrics.inpMs, maxEventMs: metrics.maxEventMs, eventCount: metrics.eventCount,
        domContentLoadedMs: metrics.domContentLoadedMs, loadMs: metrics.loadMs,
        longTasks: metrics.longTasks, longTaskMs: metrics.longTaskMs, shiftCount: metrics.shiftCount,
        resourceCount: metrics.resourceCount, resourceTransferKB: metrics.resourceTransferKB
      },
      supported: metrics.supported, title: metrics.title, viewport: metrics.viewport,
      budgets: { ttfbMs: 2000, fcpMs: 3000, lcpMs: 4000, cls: 0.25, inpMs: 500 }
    };
    if (outPath) { fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true }); fs.writeFileSync(path.resolve(outPath), JSON.stringify(result, null, 2) + '\n'); }
    console.log(JSON.stringify(result.metrics));
  } finally { await browser.close(); }
}
run().catch(e => { console.error(e); process.exit(1); });
