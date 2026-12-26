#!/usr/bin/env node
/* Vault 5.0 static accessibility and product-guardrail audit.
 * Scans static markup on every public page for machine-checkable names,
 * labels, language, viewport, heading and dialog rules, plus the shared
 * skip-link installation. Browser-only checks (keyboard traversal, axe,
 * contrast, target sizes, responsive widths, screen readers) cannot run in
 * this sandbox and are recorded as not run.
 * Run: node scripts/check-vault50-accessibility.js
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const results = [];
function check(name, fn) {
  try { const detail = fn(); results.push({ name, ok: true, detail: detail === undefined ? null : detail }); }
  catch (e) { results.push({ name, ok: false, error: e && e.stack ? e.stack.split('\n').slice(0, 4).join('\n') : String(e) }); }
}
function assert(cond, msg) { if (!cond) throw new Error(msg || 'assertion failed'); }
const pages = fs.readdirSync(ROOT).filter(f => f.endsWith('.html')).sort();
const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function staticMarkup(html) {
  return html.replace(/<script\b[\s\S]*?<\/script>/gi, '').replace(/<style\b[\s\S]*?<\/style>/gi, '');
}
function accessibleText(inner) {
  return inner.replace(/<svg[\s\S]*?<\/svg>/gi, '').replace(/<[^>]+>/g, '').replace(/&[a-z#0-9]+;/gi, 'x').trim();
}
function auditPage(file) {
  const raw = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const markup = staticMarkup(raw);
  const findings = [];
  const add = (rule, severity, detail) => findings.push({ rule, severity, detail });
  if (!/<html[^>]*\blang=["'][^"']+["']/i.test(markup)) add('html-lang', 'error', 'missing html lang');
  if (!/<meta[^>]*name=["']viewport["']/i.test(markup)) add('viewport', 'error', 'missing viewport meta');
  const title = (markup.match(/<title>([\s\S]*?)<\/title>/i) || [])[1];
  if (!title || !title.trim()) add('title', 'error', 'missing document title');
  const h1 = (markup.match(/<h1\b/gi) || []).length;
  if (h1 === 0) add('h1', 'error', 'no h1 heading');
  else if (h1 > 1) add('h1', 'advisory', `${h1} h1 headings on one page`);

  for (const m of markup.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/gi)) {
    const attrs = m[1];
    if (/aria-label=|aria-labelledby=|title=/.test(attrs)) continue;
    if (accessibleText(m[2])) continue;
    const id = (attrs.match(/\bid=["']([^"']+)["']/) || [])[1];
    const populated = id && new RegExp(escapeRe(id)).test(raw) && new RegExp('\\b' + escapeRe(id) + '\\b').test(raw.replace(markup, ''));
    add('button-name', populated ? 'advisory' : 'error', `button without static accessible name${id ? ' #' + id : ''}${populated ? ' (populated by page script; verify runtime name)' : ''}`);
  }
  for (const m of markup.matchAll(/<input\b([^>]*)>/gi)) {
    const attrs = m[1], at = m.index;
    if (/type=["'](hidden|submit|button)["']/i.test(attrs)) continue;
    if (/aria-label=|aria-labelledby=|title=/.test(attrs)) continue;
    const id = (attrs.match(/\bid=["']([^"']+)["']/) || [])[1];
    if (id && new RegExp('for=["\']' + escapeRe(id) + '["\']').test(markup)) continue;
    const before = markup.slice(0, at), lastLabel = before.lastIndexOf('<label');
    const openWrapped = lastLabel >= 0 && !before.slice(lastLabel).includes('</label>');
    if (openWrapped) continue;
    add('input-label', 'error', `input without explicit or wrapping label${id ? ' #' + id : ''}`);
  }
  for (const m of markup.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const attrs = m[1], inner = m[2];
    if (/aria-label=|title=/.test(attrs) || /<img\b/i.test(inner)) continue;
    if (accessibleText(inner)) continue;
    const id = (attrs.match(/\bid=["']([^"']+)["']/) || [])[1];
    const populated = id && new RegExp('\\b' + escapeRe(id) + '\\b').test(raw.replace(markup, ''));
    add('link-name', populated ? 'advisory' : 'error', `link without static accessible name${id ? ' #' + id : ''}${populated ? ' (populated by page script; verify runtime name)' : ''}`);
  }
  for (const m of markup.matchAll(/<img\b([^>]*)>/gi)) {
    if (!/\balt=/.test(m[1])) add('img-alt', 'error', 'image missing alt attribute');
  }
  for (const m of markup.matchAll(/<dialog\b([^>]*)>/gi)) {
    if (!/aria-label=|aria-labelledby=/.test(m[1])) add('dialog-label', 'error', 'dialog missing accessible name');
  }
  if (/\btabindex=["']?[1-9]/.test(markup)) add('positive-tabindex', 'error', 'positive tabindex disrupts focus order');
  return { file, findings };
}

const audit = pages.map(auditPage);
const allFindings = audit.flatMap(p => p.findings.map(f => ({ ...f, page: p.file })));
const errors = allFindings.filter(f => f.severity === 'error');
const advisories = allFindings.filter(f => f.severity === 'advisory');

check('all public pages have static language, viewport, title and heading structure', () => {
  const bad = errors.filter(f => ['html-lang', 'viewport', 'title', 'h1'].includes(f.rule));
  assert(bad.length === 0, bad.map(f => `${f.page}: ${f.rule} ${f.detail}`).join('; '));
  return { pages: pages.length };
});
check('static controls and images have accessible names and labels', () => {
  const bad = errors.filter(f => ['button-name', 'input-label', 'link-name', 'img-alt'].includes(f.rule));
  assert(bad.length === 0, bad.map(f => `${f.page}: ${f.rule} ${f.detail}`).join('; '));
  return { hardErrors: 0, advisoryRuntimePopulated: advisories.filter(f => f.rule === 'button-name' || f.rule === 'link-name').length };
});
check('dialogs are named and no positive tabindex exists', () => {
  const bad = errors.filter(f => ['dialog-label', 'positive-tabindex'].includes(f.rule));
  assert(bad.length === 0, bad.map(f => `${f.page}: ${f.rule} ${f.detail}`).join('; '));
  return { ok: true };
});
check('shared skip link and focus styling are installed', () => {
  const nav = fs.readFileSync(path.join(ROOT, 'vault-nav.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'vault.css'), 'utf8');
  assert(/installSkipLink\(\)/.test(nav), 'vault-nav.js installs skip link');
  assert(/Skip to main content/.test(nav), 'skip link text present');
  assert(/\.skip-link:focus/.test(css), 'visible focused skip-link style');
  assert(/min-height:44px/.test(css.match(/\.skip-link\{[^}]+\}/)?.[0] || ''), 'skip link target height');
  return { installedBy: 'vault-nav.js', pagesWithNav: pages.filter(f => /vault-nav\.js/.test(fs.readFileSync(path.join(ROOT, f), 'utf8'))).length };
});
check('transition workspace exposes explicit labels and status announcements', () => {
  const html = fs.readFileSync(path.join(ROOT, 'transition.html'), 'utf8');
  assert(/<main\b[^>]*data-league-required/.test(html), 'transition main');
  assert(/Nothing here is sent to Sleeper/.test(html) && /Hypothetical plan only/.test(html), 'hypothetical-only disclosure');
  assert(/aria-live="polite"/.test(html), 'live status regions');
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
  const staticIds = ids.filter(id => !id.includes('$'));
  assert(new Set(staticIds).size === staticIds.length, 'unique literal IDs');
  return { literalIds: staticIds.length, hasLiveStatus: true };
});

const failed = results.filter(r => !r.ok);
const receipt = {
  schema: 'vault50-accessibility-audit-v1',
  generatedAt: new Date().toISOString(),
  status: failed.length ? 'failed' : 'passed',
  checks: results,
  scan: {
    pages: pages.length,
    hardErrors: errors.length,
    advisoryFindings: advisories.map(f => ({ page: f.page, rule: f.rule, detail: f.detail })),
    staticRules: ['html lang', 'viewport meta', 'document title', 'heading structure', 'static button/link names', 'input labels', 'image alt', 'dialog names', 'positive tabindex', 'skip link']
  },
  notRun: [
    'Visual inspection at 320/375/390/430/768/1024/1280/1920 widths (no Chromium/Playwright in sandbox)',
    'Keyboard-only traversal and focus-visible inspection in a browser',
    'axe-core or other automated contrast/ARIA runtime scan',
    'Screen reader / assistive technology validation',
    'Measured touch-target sizes and pointer/coarse-pointer layout (CSS audit only)',
    'Physical mobile devices and landscape orientation'
  ],
  note: 'Static checks are necessary but not sufficient. UI and accessibility remain unverified visually until browser gates run.'
};
fs.writeFileSync(path.join(ROOT, 'docs/audit/vault50/accessibility-audit.json'), JSON.stringify(receipt, null, 2) + '\n');
for (const r of results) console.log((r.ok ? 'PASS ' : 'FAIL ') + r.name);
if (advisories.length) console.log('Advisories: ' + advisories.map(f => `${f.page} ${f.rule} (${f.detail})`).join('; '));
if (failed.length) { for (const f of failed) console.error(f.error || f.name); process.exit(1); }
console.log(`Vault 5.0 accessibility audit: ${results.length}/${results.length} passed; ${pages.length} pages, ${errors.length} hard static errors, ${advisories.length} advisory`);
