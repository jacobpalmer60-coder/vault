#!/usr/bin/env node
'use strict';
/* Vault 4.4.1 production-resilience checks:
   atomic publication, failed validation, missing/corrupt/stale inputs, injuries
   index (no optional-file 404s), and scheduled-deployment cache consistency. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const ROOT = path.join(__dirname, '..');
const { atomicWriteFileSync, atomicWriteJsonSync, atomicWriteJson } = require('./lib-atomic-write.cjs');
const { build, validateHealthSummary, publishHealthSummary } = require('./build-health-summary.cjs');
const { loadVault } = require('./lib-market.js');
let checks = 0;
const ok = (v, msg = '') => { assert.ok(v, msg); checks++; };
const eq = (a, b, msg = '') => { assert.deepEqual(a, b, msg); checks++; };
const throws = (fn, msg = '') => { assert.throws(fn, msg); checks++; };
const noTemp = dir => ok(!fs.readdirSync(dir).some(f => /\.tmp-/.test(f)), 'no temp publication files remain in ' + dir);
function tempDir(prefix) { return fs.mkdtempSync(path.join(os.tmpdir(), prefix + '-')); }
function cleanup(dir) { fs.rmSync(dir, { recursive: true, force: true }); }
function healthFixture(overrides = {}) {
  const root = tempDir('vault441-health');
  fs.mkdirSync(path.join(root, 'market'), { recursive: true });
  const write = (rel, value) => fs.writeFileSync(path.join(root, rel), typeof value === 'string' ? value : JSON.stringify(value));
  write('ktc-values.json', { players: [{ ktcId: '1', oneQB: 100, sf: 100 }], picks: [], updated: '2026-12-24T00:00:00Z' });
  write('projections.json', { count: 1, season: 2026, players: { 1: {} }, updated: '2026-12-24T00:00:00Z' });
  write('sleeper-players.json', { 1: { first_name: 'One' } });
  for (const [rel, value] of Object.entries(overrides)) write(rel, value);
  return root;
}

async function main() {
  /* ---------- 1. Atomic publication ---------- */
  {
    const dir = tempDir('vault441-atomic');
    try {
      const file = path.join(dir, 'nested', 'data.json');
      atomicWriteJsonSync(file, { ok: true, zero: 0 }, { space: 2 });
      eq(JSON.parse(fs.readFileSync(file, 'utf8')), { ok: true, zero: 0 });
      ok(fs.readFileSync(file, 'utf8').endsWith('\n'));
      noTemp(path.dirname(file));

      // Failed/interrupted rename must leave the known-good destination untouched.
      const knownGood = fs.readFileSync(file, 'utf8');
      const realRename = fs.renameSync;
      fs.renameSync = () => { throw new Error('simulated interrupted rename'); };
      let caught = null;
      try { atomicWriteFileSync(file, '{"ok":false}\n'); } catch (e) { caught = e; }
      fs.renameSync = realRename;
      ok(caught && /simulated interrupted rename/.test(caught.message), 'interrupted publication throws');
      eq(fs.readFileSync(file, 'utf8'), knownGood, 'known-good file survives interrupted rename');
      noTemp(path.dirname(file));

      // Non-serializable values fail before touching the destination.
      caught = null;
      try { atomicWriteJsonSync(file, undefined); } catch (e) { caught = e; }
      ok(caught instanceof TypeError, 'non-serializable JSON is rejected');
      eq(fs.readFileSync(file, 'utf8'), knownGood);
      noTemp(path.dirname(file));

      // Async writer behaves the same.
      await atomicWriteJson(path.join(dir, 'async.json'), { async: 1 });
      eq(JSON.parse(fs.readFileSync(path.join(dir, 'async.json'), 'utf8')), { async: 1 });
      noTemp(dir);
    } finally { cleanup(dir); }
  }

  /* ---------- 2. Failed validation / missing / corrupt / stale sources preserve known-good data ---------- */
  {
    const root = healthFixture();
    try {
      const summary = publishHealthSummary(root);
      eq(validateHealthSummary(summary), summary);
      const target = path.join(root, 'market-history', 'health-summary.json');
      ok(fs.existsSync(target));
      const knownGood = fs.readFileSync(target, 'utf8');
      eq(JSON.parse(knownGood).values.prices.players, 1);
      noTemp(path.dirname(target));

      // Corrupted JSON in a critical source: build throws and existing summary is untouched.
      fs.writeFileSync(path.join(root, 'ktc-values.json'), '{"players": [');
      throws(() => publishHealthSummary(root), 'corrupt source JSON is rejected');
      eq(fs.readFileSync(target, 'utf8'), knownGood, 'corrupt source cannot replace known-good health summary');
      noTemp(path.dirname(target));

      // Missing critical source/coverage: validation throws, existing summary stays.
      fs.rmSync(path.join(root, 'ktc-values.json'));
      fs.writeFileSync(path.join(root, 'projections.json'), JSON.stringify({ count: 0, players: {}, updated: 'not-a-date' }));
      throws(() => publishHealthSummary(root), 'missing prices/projections are rejected');
      eq(fs.readFileSync(target, 'utf8'), knownGood, 'failed validation cannot replace known-good health summary');
      noTemp(path.dirname(target));

      // Stale/invalid timestamp prevents publication too.
      fs.writeFileSync(path.join(root, 'ktc-values.json'), JSON.stringify({ players: [{ ktcId: '1', oneQB: 100 }], picks: [], updated: 'not-a-date' }));
      fs.writeFileSync(path.join(root, 'projections.json'), JSON.stringify({ count: 1, players: { 1: {} }, updated: '2026-12-24T00:00:00Z' }));
      throws(() => validateHealthSummary(build(root)), 'invalid source timestamp is rejected');
      eq(fs.readFileSync(target, 'utf8'), knownGood);
    } finally { cleanup(root); }
    const emptyRoot = tempDir('vault441-empty');
    try {
      const partial = build(emptyRoot);
      ok(partial.values.prices.players == null, 'missing files build partial diagnostics but do not invent data');
      throws(() => validateHealthSummary(partial), 'empty summary cannot be published');
    } finally { cleanup(emptyRoot); }
  }

  /* ---------- 3. Injuries index and optional 2025 file 404 ---------- */
  {
    const indexPath = path.join(ROOT, 'data/history/injuries-index.json');
    ok(fs.existsSync(indexPath), 'injuries index exists');
    const index = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
    eq(index.schema, 'vault-injuries-index-v1');
    ok(index.seasons && typeof index.seasons === 'object');
    for (const [year, file] of Object.entries(index.seasons)) {
      ok(/^injuries-\d{4}\.jsonl$/.test(file) && file.includes(year), 'index entry is a safe existing-season filename: ' + year);
      ok(fs.existsSync(path.join(ROOT, 'data/history', file)), 'index target exists: ' + file);
    }
    ok(index.seasons['2026'] === 'injuries-2026.jsonl');
    ok(!index.seasons['2025'], 'absent 2025 injury file is not indexed');
    const V = loadVault();
    ok(typeof V.loadInjuryBooks === 'function', 'injury index loader is exposed');

    const requested = [];
    const mockFetch = async url => {
      requested.push(String(url));
      if (String(url).endsWith('injuries-index.json')) return { ok: true, status: 200, json: async () => index };
      if (String(url).endsWith('injuries-2026.jsonl')) return { ok: true, status: 200, text: async () => '{"date":"2026-10-19","s":{"1":"Out"}}\nnot-json\n{"date":"2026-10-20","s":{"1":"Questionable"}}\n' };
      return { ok: false, status: 404, json: async () => null, text: async () => '' };
    };
    const books = await V.loadInjuryBooks([2025, 2026, 2024], mockFetch);
    ok(!requested.some(u => u.includes('injuries-2025.jsonl')), 'no request is made for optional injuries-2025.jsonl');
    ok(!requested.some(u => u.includes('injuries-2024.jsonl')), 'no request is made for optional injuries-2024.jsonl');
    eq(requested, ['data/history/injuries-index.json', 'data/history/injuries-2026.jsonl']);
    eq([...books.get(2025)], [], 'absent year resolves to an empty log');
    eq([...books.get(2024)], []);
    eq(books.get(2026).length, 2, 'valid JSONL rows are retained');
    eq(books.get(2026)[1].s['1'], 'Questionable');
    ok(books.get(2026).every(x => x && x.date && x.s), 'corrupt JSONL line is skipped without failing the log');

    // Missing index: do not probe any injuries file.
    const noIndex = [];
    const missingIndex = await V.loadInjuryBooks([2025, 2026], async url => { noIndex.push(String(url)); return { ok: false, status: 404, json: async () => null, text: async () => '' }; });
    eq(noIndex, ['data/history/injuries-index.json']);
    eq([...missingIndex.get(2025)], []); eq([...missingIndex.get(2026)], []);
    // Corrupted index JSON: graceful empty logs.
    const badIndex = await V.loadInjuryBooks([2025], async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('bad index'); } }));
    eq([...badIndex.get(2025)], []);
    // Unsafe path in an index is never requested.
    const unsafe = [];
    await V.loadInjuryBooks([2025], async url => {
      unsafe.push(String(url));
      if (String(url).endsWith('injuries-index.json')) return { ok: true, status: 200, json: async () => ({ schema: 'vault-injuries-index-v1', seasons: { 2025: '../secret.jsonl' } }) };
      return { ok: true, status: 200, text: async () => '' };
    });
    eq(unsafe, ['data/history/injuries-index.json'], 'unsafe index path is rejected');

    // market.js consumes the index and skips absent years, with per-line JSON guards.
    const marketSrc = fs.readFileSync(path.join(ROOT, 'market.js'), 'utf8');
    ok(/injuries-index\.json/.test(marketSrc), 'market injury loader uses the index');
    ok(/JSON\.parse\(l\)/.test(marketSrc) && /catch\s*\{\s*return \[\];\s*\}/.test(marketSrc), 'market injury JSONL parsing is per-line guarded');
  }

  /* ---------- 4. Cache invalidation and scheduled-deployment consistency ---------- */
  {
    const src = fs.readFileSync(path.join(ROOT, 'vault-public-data.js'), 'utf8');
    ok(/public-manifest\.json',\{cache:'no-cache'/.test(src), 'research manifest is revalidated with no-cache');
    ok(/searchParams\.set\('vault-content',hash\)/.test(src) && /u\.href!==info\.url\.href/.test(src), 'verified content cache keys include content hash and evict old hashes');
    ok(/actual!==info\.hash/.test(src), 'content cache verifies downloaded bytes against manifest hash');
    let edgeCalls = 0, directCalls = 0;
    const sandbox = {
      window: {}, console, URL, TextEncoder, setTimeout, clearTimeout, AbortController,
      location: { href: 'https://vault.test/app.html' },
      fetch: async (url, opts) => {
        const u = String(url);
        if (u.includes('/v1/data/market')) {
          edgeCalls++;
          const n = edgeCalls;
          return {
            ok: true, status: 200,
            headers: new Headers({ 'X-Vault-Cache': n === 1 ? 'hit' : 'miss', 'X-Vault-Fetched-At': '2026-12-24T00:00:00Z' }),
            clone() { throw new Error('clone should not be called without Cache API'); },
            json: async () => ({ updated: '2026-12-24T00:00:00Z', call: n })
          };
        }
        if (u.startsWith('data/market-history/trade-lab-current.json')) { directCalls++; ok(opts?.cache === 'no-cache', 'direct fallback uses cache:no-cache'); return { ok: true, status: 200, json: async () => ({ updated: '2026-12-25T00:00:00Z', direct: true }) }; }
        throw new Error('unexpected fetch ' + u);
      }
    };
    vm.createContext(sandbox);
    vm.runInContext(src, sandbox);
    const P = sandbox.window.VaultPublicData;
    ok(P && typeof P.read === 'function');
    const first = await P.read('market');
    eq(edgeCalls, 1); eq(first.source, 'edge cache'); eq(first.stale, false);
    const cached = await P.read('market');
    eq(edgeCalls, 1, 'in-memory fresh cache avoids duplicate fetch'); eq(cached.data.call, 1);
    const refreshed = await P.read('market', { refresh: true });
    eq(edgeCalls, 2, 'explicit refresh bypasses memory cache'); eq(refreshed.data.call, 2);
    // Edge failure falls back to GitHub direct with cache:no-cache.
    sandbox.fetch = async (url, opts) => {
      const u = String(url);
      if (u.includes('/v1/data/recovery')) return { ok: false, status: 503, headers: new Headers(), json: async () => null };
      if (u.startsWith('data/market-history/historical-recovery-coverage.json')) { directCalls++; ok(opts?.cache === 'no-cache', 'direct recovery fallback uses cache:no-cache'); return { ok: true, status: 200, json: async () => ({ updated: '2026-12-25T00:00:00Z', direct: true }) }; }
      throw new Error('unexpected fetch ' + u);
    };
    const direct = await P.read('recovery');
    eq(direct.source, 'GitHub direct'); eq(direct.data.direct, true);
    ok(directCalls >= 1);

    const core = fs.readFileSync(path.join(ROOT, 'vault-core.js'), 'utf8');
    ok(/publicDataResponse\(url\)\s*\{\s*return fetch\(url,\{cache:'no-cache'/.test(core), 'mutable Vault data response uses cache:no-cache');
    ok(/fetchKtcTrades\(qbs\)[\s\S]{0,250}Vault\.publicDataResponse/.test(core), 'KTC trades use revalidated public data response');

    // Service worker never caches mutable data/live responses.
    const sw = fs.readFileSync(path.join(ROOT, 'vault-sw.js'), 'utf8');
    ok(/const CACHE='vault-app-shell-v\d+'/.test(sw), 'service worker has a versioned shell cache');
    ok(!/data\/|sleeper|trade-lab|ktc-values|projections/.test(sw.replace(/\/\*[\s\S]*?\*\//g, '')), 'service worker shell does not cache mutable data endpoints');
    ok(/req\.mode==='navigate'/.test(sw) && /caches\.match\(offline\)/.test(sw), 'offline navigation fallback only');
    ok(/caches\.delete\(k\)/.test(sw), 'old shell caches are invalidated on activate');

    // Scheduled workflows remain and refresh publication preserves concurrent upstream data.
    const workflows = fs.readdirSync(path.join(ROOT, '.github/workflows')).filter(f => f.endsWith('.yml')).map(f => [f, fs.readFileSync(path.join(ROOT, '.github/workflows', f), 'utf8')]);
    for (const name of ['crawl-sleeper.yml', 'refresh-projections.yml', 'market-history.yml', 'confidence-shadow.yml', 'prospective-prices.yml', 'provider-benchmark.yml', 'research-validation.yml', 'live-league-smoke.yml']) {
      const wf = workflows.find(([f]) => f === name)?.[1] || '';
      ok(/^\s*schedule:/m.test(wf), 'scheduled workflow preserved: ' + name);
    }
    const publish = fs.readFileSync(path.join(ROOT, 'scripts/publish-refresh.sh'), 'utf8');
    ok(/Concurrent refresh of \$target\. Preserving upstream\./.test(publish) && /git rebase --onto "\$upstream"/.test(publish), 'refresh publisher preserves concurrent upstream data');
    ok(workflows.every(([f, wf]) => /permissions:\s*\n\s*contents: read/.test(wf)), 'every workflow starts from read-only contents permission');

    // Keep the health summary and asset stamps consistent across deployments:
    // HTML asset stamps are content hashes, and scheduled workflows never edit HTML.
    for (const [f, wf] of workflows) {
      if (['market-history.yml', 'update-data.yml', 'refresh-projections.yml', 'crawl-sleeper.yml'].includes(f)) {
        ok(!/git add[^\n]*\.html|stamp-assets\.js(?![^\n]*--check)/.test(wf), 'scheduled data workflow does not modify HTML stamps: ' + f);
      }
    }
  }

  console.log('Vault 4.4.1 production resilience checks passed (' + checks + ' assertions)');
}
main().catch(e => { console.error(e); process.exit(1); });
