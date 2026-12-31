#!/usr/bin/env node
'use strict';
/* Vault 4.4.1 workflow and dependency integrity checks. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
let checks = 0;
const ok = (v, msg = '') => { assert.ok(v, msg); checks++; };
const eq = (a, b, msg = '') => { assert.deepEqual(a, b, msg); checks++; };

/* ---------- Pinned, reproducible browser-testing dependencies ---------- */
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const lock = JSON.parse(fs.readFileSync(path.join(ROOT, 'package-lock.json'), 'utf8'));
eq(pkg.private, true, 'test package stays private');
eq(pkg.engines?.node, '>=22.12.0', 'package engine matches puppeteer-core requirement');
eq(Object.keys(pkg.dependencies || {}).sort(), ['axe-core', 'playwright', 'puppeteer-core']);
const expectedVersions = { 'axe-core': '4.14.1', playwright: '1.66.1', 'puppeteer-core': '26.3.0' };
for (const [name, version] of Object.entries(expectedVersions)) {
  ok(/^\d+\.\d+\.\d+$/.test(pkg.dependencies[name]), `${name} is exact-pinned`);
  eq(pkg.dependencies[name], version, `${name} expected version`);
  eq(lock.packages?.['']?.dependencies?.[name], version, `${name} lock root matches package.json`);
  eq(lock.packages?.['node_modules/' + name]?.version, version, `${name} installed lock version`);
}
ok(!pkg.dependencies || Object.values(pkg.dependencies).every(v => !/^[~^<>=*]/.test(v)), 'no floating dependency ranges');
eq(lock.lockfileVersion, 3, 'modern lockfile format');
eq(lock.packages?.['']?.engines?.node, pkg.engines.node, 'lock root engine matches package.json');
const lockEntries = Object.entries(lock.packages || {}).filter(([k]) => k);
let registryEntries = 0;
for (const [key, entry] of lockEntries) {
  if (entry.link) continue;
  ok(typeof entry.resolved === 'string' && entry.resolved.startsWith('https://registry.npmjs.org/'), `lock entry uses npm registry: ${key}`);
  ok(typeof entry.integrity === 'string' && entry.integrity.startsWith('sha512-'), `lock entry has sha512 integrity: ${key}`);
  ok(!entry.resolved || !/^git\+|^file:|^https?:\/\/(?!registry\.npmjs\.org\/)/.test(entry.resolved), `no git/file/alternate lock source: ${key}`);
  registryEntries++;
}
ok(registryEntries > 20, 'dependency tree is fully locked');
ok(Object.keys(lock.packages || {}).filter(k => k.startsWith('node_modules/')).length > 20, 'transitive dependencies are locked');

/* ---------- Workflows: least privilege, pinned actions, preserved schedules ---------- */
const WF = path.join(ROOT, '.github/workflows');
const files = fs.readdirSync(WF).filter(f => f.endsWith('.yml')).sort();
ok(files.length >= 18, 'workflow inventory present');
const PINNED = {
  'actions/checkout': '11d5960a326750d5838078e36cf38b85af677262',
  'actions/setup-node': '49933ea5288caeca8642d1e84afbd3f7d6820020',
  'actions/cache/restore': '0057852bfaa89a56745cba8c7296529d2fc39830',
  'actions/cache/save': '0057852bfaa89a56745cba8c7296529d2fc39830',
  'actions/upload-artifact': 'ea165f8d65b6e75b540449e92b4886f43607fa02'
};
const EXPECTED_JOB_WRITES = {
  'confidence-shadow.yml': { capture: ['contents: write'], evaluate: ['contents: write'] },
  'control-source-receipts.yml': { publish: ['actions: read', 'contents: write'] },
  'crawl-sleeper.yml': { crawl: ['actions: write', 'contents: write', 'id-token: write'] },
  'historical-archive-lookup.yml': { build: ['contents: write'] },
  'market-history.yml': { build: ['contents: write'] },
  'prospective-prices.yml': { capture: ['contents: write'] },
  'refresh-projections.yml': { refresh: ['contents: write'] },
  'reprice-market.yml': { reprice: ['contents: write'] },
  'update-data.yml': { update: ['contents: write'] }
};
const SCHEDULES = {
  'confidence-shadow.yml': ['45 13 * * *'],
  'crawl-sleeper.yml': ['5 * * * *'],
  'live-league-smoke.yml': ['25 11 * * *'],
  'market-history.yml': ['0 10 * * 1'],
  'prospective-prices.yml': ['15 12 * * *', '15 14 * * 1'],
  'provider-benchmark.yml': ['30 10 * * *'],
  'refresh-projections.yml': ['20 */3 * * *'],
  'reprice-market.yml': ['20 */6 * * *'],
  'research-validation.yml': ['35 7 * * 1'],
  'update-data.yml': ['0 7 * * *']
};
const seenUses = [];
const foundJobPerms = {};
for (const file of files) {
  const src = fs.readFileSync(path.join(WF, file), 'utf8');
  // Top-level permission is read-only; jobs opt in explicitly.
  ok(/^permissions:\n  contents: read\n/m.test(src), `${file}: top-level permissions are read-only`);
  ok(!/write-all/.test(src), `${file}: no write-all permission`);
  ok(!/pull_request_target/.test(src), `${file}: no pull_request_target`);
  ok(!/^\s*run:.*\$\{\{\s*secrets\./m.test(src), `${file}: secrets are passed through env, not inline in run`);
  ok(!/github\.event\.(?:pull_request|issue|comment)\.(?:title|body|head\.ref)/.test(src), `${file}: untrusted event text is not interpolated into scripts`);

  // Every action reference must be an official actions/* action at the reviewed SHA.
  for (const m of src.matchAll(/^\s*(?:- )?uses:\s*([^\s#]+)(?:\s+#\s*(.*))?$/gm)) {
    const ref = m[1];
    seenUses.push([file, ref]);
    const at = ref.lastIndexOf('@');
    ok(at > 0, `${file}: action reference has a ref: ${ref}`);
    const action = ref.slice(0, at), sha = ref.slice(at + 1);
    ok(Object.hasOwn(PINNED, action), `${file}: action is an approved first-party action: ${action}`);
    eq(sha, PINNED[action], `${file}: ${action} is pinned to the reviewed commit SHA`);
    ok(/^[a-f0-9]{40}$/.test(sha), `${file}: full 40-hex pin for ${action}`);
  }

  // Job-level permissions: parse only the exact reviewed blocks.
  const lines = src.split('\n');
  let inJobs = false, job = null, perms = null;
  const jobsSeen = {};
  for (const line of lines) {
    if (/^jobs:\s*$/.test(line)) { inJobs = true; continue; }
    if (!inJobs) continue;
    const jm = /^  ([A-Za-z0-9_-]+):\s*$/.exec(line);
    if (jm) { job = jm[1]; jobsSeen[job] = []; perms = null; continue; }
    if (/^    permissions:\s*$/.test(line)) { perms = jobsSeen[job] ||= []; continue; }
    if (perms) {
      const pm = /^      ([a-z-]+:\s*(?:read|write))\s*(?:#.*)?$/.exec(line);
      if (pm) { perms.push(pm[1].replace(/\s+/g, ' ')); continue; }
      if (line.trim() === '') continue;
      perms = null;
    }
  }
  const writes = Object.fromEntries(Object.entries(jobsSeen).filter(([, p]) => p.length).map(([j, p]) => [j, [...p].sort()]));
  foundJobPerms[file] = writes;
  eq(writes, EXPECTED_JOB_WRITES[file] || {}, `${file}: job permissions match reviewed least-privilege map`);

  // Schedules preserved exactly.
  if (SCHEDULES[file]) {
    ok(/^\s*schedule:/m.test(src), `${file}: schedule trigger retained`);
    eq([...src.matchAll(/cron:\s*['"]([^'"]+)['"]/g)].map(m => m[1]), SCHEDULES[file], `${file}: cron cadence preserved`);
  } else {
    ok(!/^\s*schedule:/m.test(src), `${file}: no unexpected schedule trigger`);
  }
}
ok(seenUses.length >= 20, 'action uses audited');
ok(seenUses.every(([, ref]) => ref.startsWith('actions/')), 'only official actions/* are used');
for (const [file, ref] of seenUses) ok(!/@(v\d+|main|master|HEAD)$/.test(ref), `${file}: no movable action tags`);

/* ---------- Reproducible installs in workflows that use Node packages ---------- */
const npmWorkflows = files.filter(f => /npm\s+(ci|install)/.test(fs.readFileSync(path.join(WF, f), 'utf8')));
eq(npmWorkflows.sort(), ['browser-smoke.yml', 'live-league-smoke.yml']);
for (const file of npmWorkflows) {
  const src = fs.readFileSync(path.join(WF, file), 'utf8');
  ok(/npm ci --ignore-scripts/.test(src), `${file}: uses lockfile-exact npm ci with scripts disabled`);
  ok(!/npm (?:install|i|ci)(?! --ignore-scripts)/.test(src), `${file}: no non-reproducible npm install`);
  ok(/node-version:\s*'22'/.test(src), `${file}: Node 22 satisfies package engines`);
  ok(/package-lock\.json/.test(src), `${file}: lockfile triggers workflow`);
}

/* ---------- Release/archive permission and integrity guards ---------- */
const crawl = fs.readFileSync(path.join(WF, 'crawl-sleeper.yml'), 'utf8');
ok(/archive-release\.cjs check sleeper-trades/.test(crawl), 'crawler verifies archive before publishing');
ok(/archive-release\.cjs one sleeper-trades-backup/.test(crawl) && /archive-release\.cjs check sleeper-trades-backup/.test(crawl), 'crawler backup is verified and repaired');
ok(/archive-release\.cjs publish sleeper-trades/.test(crawl), 'crawler publishes through integrity-guarded release helper');
ok(/archive-release\.cjs publish sleeper-trades-backup/.test(crawl), 'crawler backup publishes through integrity-guarded release helper');
ok(foundJobPerms['confidence-shadow.yml']?.capture?.includes('contents: write'), 'shadow release job has only the contents write it needs');
ok(!foundJobPerms['confidence-shadow.yml']?.evaluate?.includes('actions: write'), 'shadow evaluate cannot dispatch workflows');
ok(foundJobPerms['crawl-sleeper.yml']?.crawl?.includes('id-token: write'), 'crawler OIDC permission remains scoped to the crawl job');
ok(foundJobPerms['crawl-sleeper.yml']?.crawl?.includes('actions: write'), 'crawler self-chain permission remains scoped');
// Every job must declare a bounded timeout (no implicit 360-minute default).
for (const file of files) {
  const src = fs.readFileSync(path.join(WF, file), 'utf8');
  const jobBlocks = src.split(/\njobs:\n/)[1]?.split(/\n  [A-Za-z0-9_-]+:\s*\n/g) || [];
  const hasJobTimeout = /\n    timeout-minutes:\s*[1-9]\d*\n/.test(src);
  if (/^\s{2}[A-Za-z0-9_-]+:\s*$/m.test(jobBlocks[0] || '') || jobBlocks.length) {
    // A workflow with jobs must bound at least its first job; scripts with
    // multiple jobs are expected to bound each one.
    const jobNames = [...src.matchAll(/^  ([A-Za-z0-9_-]+):\s*$/gm)].map(m => m[1]);
    const jobsPart = src.slice(src.indexOf('\njobs:\n'));
    for (const name of jobNames) {
      const start = jobsPart.indexOf('\n  ' + name + ':\n');
      if (start < 0) continue;
      const rest = jobsPart.slice(start + 1);
      const next = rest.slice(1).search(/\n  [A-Za-z0-9_-]+:\s*\n/);
      const block = next >= 0 ? rest.slice(0, next + 1) : rest;
      ok(/\n    timeout-minutes:\s*[1-9]\d*\n/.test(block), `${file}: job ${name} declares an explicit timeout`);
    }
  } else {
    ok(hasJobTimeout, `${file}: declares an explicit job timeout`);
  }
}
ok(/\n    timeout-minutes:\s*\d+\n/.test(fs.readFileSync(path.join(WF, 'update-data.yml'), 'utf8')), 'daily update has an explicit timeout');
ok(/\n    timeout-minutes:\s*\d+\n/.test(fs.readFileSync(path.join(WF, 'provider-benchmark.yml'), 'utf8')), 'provider benchmark has an explicit timeout');
const shadow = fs.readFileSync(path.join(WF, 'market-reprice-shadow.yml'), 'utf8');
ok(!/chatgpt\/vault-market-pipeline-recovery-20261124/.test(shadow), 'dead archived-branch push trigger removed');
const checkSite = fs.readFileSync(path.join(WF, 'check-site.yml'), 'utf8');
for (const check of ['check-phase0-corrections.js', 'check-vault50-allocation-symmetry.js', 'check-vault50-math-reference.js', 'check-data-integrity.js', 'check-worker-validation.cjs', 'check-atomic-publication.cjs']) {
  ok(checkSite.includes('node scripts/' + check), `critical Vault 5 verification runs in CI: ${check}`);
}
ok(/node scripts\/check-archive-release\.cjs/.test(checkSite), 'archive integrity regression runs in CI');
ok(/node scripts\/check-workflow-security-441\.js/.test(checkSite), 'workflow security check runs in CI');
ok(/node scripts\/check-production-resilience-441\.js/.test(checkSite), 'production resilience check runs in CI');

/* ---------- External data endpoints (audit static invariants) ---------- */
// All network endpoints referenced by scheduled/worker scripts must be HTTPS;
// loopback HTTP is allowed only in local smoke tests.
const scriptFiles = [];
(function walk(dir) {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    const st = fs.statSync(p);
    if (st.isDirectory()) walk(p); else if (/\.(?:js|cjs|mjs|sh)$/.test(f)) scriptFiles.push(p);
  }
})(path.join(ROOT, 'scripts'));
for (const f of fs.readdirSync(ROOT).filter(f => f.endsWith('.js'))) scriptFiles.push(path.join(ROOT, f));
let urls = 0;
for (const file of scriptFiles) {
  const s = fs.readFileSync(file, 'utf8');
  for (const m of s.matchAll(/https?:\/\/[A-Za-z0-9._:-]+/g)) {
    const u = m[0];
    if (u.startsWith('http://127.0.0.1') || u.startsWith('http://localhost') || u.startsWith('http://[::1]') || u.startsWith('http://www.w3.org')) continue;
    ok(u.startsWith('https://'), `${path.relative(ROOT, file)}: external URL uses HTTPS: ${u.slice(0, 60)}`);
    urls++;
  }
}
ok(urls > 10, 'external endpoint scan covered Vault scripts');

console.log(`Vault 4.4.1 workflow security checks passed (${checks} assertions; ${seenUses.length} pinned action uses, ${files.length} workflows)`);
