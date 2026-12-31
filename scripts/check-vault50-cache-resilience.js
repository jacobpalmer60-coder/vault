#!/usr/bin/env node
/* Vault 5.0 shared data loading and cache resilience audit.
 * Executes market-data.js in an isolated VM with a stub Vault and mock fetch to
 * verify in-flight request sharing, cache-key separation, monthly merge offsets
 * and failed-feed recovery. No network access.
 * Run: node scripts/check-vault50-cache-resilience.js
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ROOT = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(ROOT, 'market-data.js'), 'utf8');
const checks = [];
function check(name, fn) { checks.push([name, fn]); }
function assert(cond, msg) { if (!cond) throw new Error(msg || 'assertion failed'); }
function eq(a, b, msg) { if (a !== b) throw new Error((msg || 'not equal') + `: got ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`); }

function loadMarketModule(fetchImpl, vaultOverrides = {}) {
  const calls = { grade: 0, history: 0, marketSet: 0 };
  const Vault = {
    _tradeEpoch: 0, _gradeMarket: null, _gradeFormat: null, _gradeHistory: null, _historyFormat: null,
    tradeFormatSig: league => ({ qbs: Number(league?.qbs || 1) }),
    ktcTepSuffix: () => '',
    fetchGradeValues: async () => ({ updated: '2026-12-01', formats: { oneQB: { p: 1500 } } }),
    setGradeMarket(grade, isSF, tep) { calls.marketSet++; if (grade) { Vault._gradeMarket = new Map([['p', 1500]]); Vault._gradeFormat = (isSF ? 'sf' : 'oneQB'); } },
    loadGradeHistory: async () => { Vault._gradeHistory = []; Vault._historyFormat = 'oneQB'; return Vault._gradeHistory; },
    ...vaultOverrides
  };
  const sandbox = {
    Vault, console, fetch: fetchImpl || (async () => { throw new Error('unexpected fetch'); }),
    Date, Math, Map, Set, JSON, Promise, Object, Array, Number, String, Error
  };
  vm.createContext(sandbox);
  vm.runInContext(source + '\n;this.__api={fetchMarketDaily,marketGradeLoad,marketLoadKey,Market};', sandbox, { filename: 'market-data.js' });
  return { api: sandbox.__api, calls, sandbox, Vault };
}

check('concurrent daily requests share one in-flight fetch and merge monthly offsets independently', async () => {
  const requested = [];
  // Daily rows store day offsets from daily.from, not ISO date strings.
  const daily = { from: '2026-01-10', players: { p: [[0, 10, 5], [2, 12, 7]] } };
  const monthly = { players: { p: [['2025-12', 9, 4]] } };
  const fetchImpl = async url => {
    requested.push(url);
    await Promise.resolve();
    return { ok: true, json: async () => url.includes('daily') ? daily : monthly };
  };
  const { api } = loadMarketModule(fetchImpl);
  const [a, b] = await Promise.all([api.fetchMarketDaily(2), api.fetchMarketDaily(2)]);
  eq(JSON.stringify(a), JSON.stringify(b), 'concurrent callers get identical value');
  eq(requested.filter(u => u.includes('daily-sf')).length, 1, 'one daily request');
  eq(requested.filter(u => u.includes('monthly-sf')).length, 1, 'one monthly request');
  // Independent offset reference: from = min(2025-12-15, 2026-01-10) = 2025-12-15.
  const from = '2025-12-15';
  const off = d => Math.round((new Date(d + 'T00:00:00Z') - new Date(from + 'T00:00:00Z')) / 864e5);
  eq(a.from, from);
  eq(JSON.stringify(a.players.p), JSON.stringify([[0, 9, 4], [off('2026-01-10'), 10, 5], [off('2026-01-12'), 12, 7]]));
  return { requests: requested.length, from: a.from, mergedPoints: a.players.p };
});

check('history option and QB format use separate cache keys without cross-talk', async () => {
  const requested = [];
  const fetchImpl = async url => {
    requested.push(url);
    return {
      ok: true,
      json: async () => url.includes('monthly')
        ? (url.includes('-sf') ? { players: {} } : { players: { p: [['2025-12', 9, 4]] } })
        : { from: url.includes('-sf') ? '2026-01-10' : '2026-01-08', players: { p: [[0, 1, 1]] } }
    };
  };
  const { api } = loadMarketModule(fetchImpl);
  const noHistory = await api.fetchMarketDaily(1, { history: false });
  const full = await api.fetchMarketDaily(1);
  const sf = await api.fetchMarketDaily(2);
  eq(noHistory.from, '2026-01-08');
  eq(full.from, '2025-12-15', 'monthly extends oneQB range');
  eq(sf.from, '2026-01-10', 'sf key independent');
  eq(requested.filter(u => u.includes('monthly-oneQB')).length, 1, 'history:false skipped monthly but later history:true loaded it');
  eq(requested.filter(u => u.includes('monthly-sf')).length, 1, 'sf history loaded');
  eq(requested.filter(u => u.includes('daily-oneQB')).length, 2, 'oneQB daily cached per key');
  return { requests: requested };
});

check('missing daily feed is evicted and recovers on a later call', async () => {
  let online = false, dailyCalls = 0;
  const fetchImpl = async url => {
    if (url.includes('daily')) dailyCalls++;
    if (!online) return { ok: false, status: 503, json: async () => ({}) };
    return {
      ok: true,
      json: async () => url.includes('daily')
        ? { from: '2026-01-10', players: { p: [[0, 4, 2]] } }
        : { players: {} }
    };
  };
  const { api } = loadMarketModule(fetchImpl);
  const failed = await api.fetchMarketDaily(1);
  eq(failed, null, 'failed feed returns null');
  online = true;
  const recovered = await api.fetchMarketDaily(1);
  assert(recovered && recovered.from === '2026-01-10', 'recovered after failure');
  assert(dailyCalls >= 2, 'failed request was not permanently memoized');
  const cached = await api.fetchMarketDaily(1);
  eq(cached.from, '2026-01-10');
  eq(dailyCalls, 2, 'successful result is cached');
  return { failedCallsBeforeRecovery: 1, dailyCalls, recovered: true };
});

check('daily feed with no monthly keys returns daily rows unchanged', async () => {
  const daily = { from: '2026-01-10', players: { p: [[0, 10, 5]] } };
  const fetchImpl = async url => ({ ok: true, json: async () => url.includes('daily') ? daily : { players: {} } });
  const { api } = loadMarketModule(fetchImpl);
  const got = await api.fetchMarketDaily(1);
  eq(JSON.stringify(got), JSON.stringify(daily));
  return { unchanged: true };
});

check('market grade history load deduplicates concurrent callers and retries after rejection', async () => {
  let fail = true, gradeCalls = 0, historyCalls = 0;
  const { api, Vault } = loadMarketModule(null, {
    fetchGradeValues: async () => {
      gradeCalls++;
      await Promise.resolve();
      if (fail) throw new Error('temporary');
      return { updated: '2026-12-01', formats: { oneQB: { p: 1500 } } };
    },
    loadGradeHistory: async () => {
      historyCalls++;
      await Promise.resolve();
      Vault._gradeHistory = [];
      Vault._historyFormat = 'oneQB';
      return Vault._gradeHistory;
    }
  });
  const league = { league_id: 'L1', qbs: 1, scoring_settings: {} };
  await Promise.all([api.marketGradeLoad(league), api.marketGradeLoad(league)]);
  eq(gradeCalls, 1, 'one grade fetch for concurrent callers even when rejecting');
  assert(Vault._gradeMarket == null, 'rejected grade leaves market unset');
  fail = false;
  await api.marketGradeLoad(league);
  eq(gradeCalls, 2, 'retry after rejection');
  assert(Vault._gradeMarket && Vault._gradeFormat === 'oneQB', 'grade loaded on retry');
  eq(historyCalls, 1, 'history loaded once while format unchanged');
  return { gradeCalls, historyCalls, recovered: true };
});


check('partial monthly failure is retryable without losing usable daily marks', async () => {
  let monthlyOnline=false, dailyCalls=0, monthlyCalls=0;
  const {api}=loadMarketModule(async url=>{
    if(url.includes('daily')){dailyCalls++;return {ok:true,json:async()=>({from:'2026-01-10',players:{p:[[0,10,5]]}})};}
    monthlyCalls++;
    return {ok:monthlyOnline,json:async()=>({players:{p:[['2025-12',9,4]]}})};
  });
  eq((await api.fetchMarketDaily(1)).from,'2026-01-10');
  monthlyOnline=true;
  eq((await api.fetchMarketDaily(1)).from,'2025-12-15');
  eq((await api.fetchMarketDaily(1)).from,'2025-12-15');
  eq(dailyCalls,2);eq(monthlyCalls,2);
  return {dailyCalls,monthlyCalls};
});

check('resolved-null grade/history responses do not stick in loader', async () => {
  let online=false, gradeCalls=0, historyCalls=0;
  const {api,Vault}=loadMarketModule(null,{
    fetchGradeValues:async()=>{gradeCalls++;return online?{formats:{oneQB:{p:1500}}}:null;},
    loadGradeHistory:async()=>{historyCalls++;Vault._historyFormat='oneQB';return Vault._gradeHistory=online?[]:null;}
  });
  const league={league_id:'L1',qbs:1,scoring_settings:{}};
  await api.marketGradeLoad(league);
  assert(!Vault._gradeMarket&&!Vault._gradeHistory,'missing feeds remain unavailable');
  online=true;
  await Promise.all([api.marketGradeLoad(league),api.marketGradeLoad(league)]);
  assert(Vault._gradeMarket&&Vault._gradeHistory,'both recover');
  await api.marketGradeLoad(league);eq(gradeCalls,2);eq(historyCalls,2);
  return {gradeCalls,historyCalls};
});

check('public manifest failures recover while concurrent fetches deduplicate',async()=>{
  const src=fs.readFileSync(path.join(ROOT,'vault-public-data.js'),'utf8');
  let requests=0,online=false;
  const sandbox={window:{},AbortSignal,Date,console,fetch:async()=>{requests++;await Promise.resolve();return {ok:online,json:async()=>({schema:1,algorithm:'git-blob-sha1',files:{players:{hash:'a'.repeat(40)}}})};}};
  vm.createContext(sandbox);
  vm.runInContext(src.replace(/\}\)\(\);\s*$/, 'globalThis.__manifest=manifest;})();'),sandbox);
  const fn=sandbox.__manifest;
  const [a,b]=await Promise.all([fn(),fn()]);eq(a,null);eq(b,null);eq(requests,1);
  online=true;
  const [c,d]=await Promise.all([fn(),fn()]);eq(c.players.hash,'a'.repeat(40));eq(d.players.hash,c.players.hash);eq(requests,2);
  await fn();eq(requests,2);
  return {requests};
});

check('player weekly feed keyed by season, no undefined URI, concurrent reads share and failed reads retry',async()=>{
  const src=fs.readFileSync(path.join(ROOT,'player-card.js'),'utf8');
  const requested=[];let online=false;
  const response=async url=>{requested.push(url);await Promise.resolve();return {ok:online,json:async()=>({source:url})};};
  const sandbox={window:{},document:{addEventListener(){},createElement(){return {}},body:{appendChild(){}}},Vault:{publicDataResponse:response},console};
  vm.createContext(sandbox);
  vm.runInContext(src.replace(/\}\)\(\);\s*$/, 'globalThis.__weekly={read:loadWeekly,set(s){leagueObj=s==null?null:{season:s}}};})();'),sandbox);
  const api=sandbox.__weekly;
  eq(await api.read(),null);eq(requested.length,0);
  api.set(2025);const [a,b]=await Promise.all([api.read(),api.read()]);eq(a,null);eq(b,null);eq(requested.length,1);
  online=true;eq((await api.read()).source,'data/weekly/2025.json');
  await api.read();eq(requested.length,2);
  api.set(2026);eq((await api.read()).source,'data/weekly/2026.json');
  api.set(2025);eq((await api.read()).source,'data/weekly/2025.json');eq(requested.length,3);
  return {requested};
});

(async () => {
  const results = [];
  for (const [name, fn] of checks) {
    try { const detail = await fn(); results.push({ name, ok: true, detail: detail === undefined ? null : detail }); }
    catch (e) { results.push({ name, ok: false, error: e && e.stack ? e.stack.split('\n').slice(0, 4).join('\n') : String(e) }); }
  }
  const failed = results.filter(r => !r.ok);
  const receipt = {
    schema: 'vault50-cache-resilience-v1',
    generatedAt: new Date().toISOString(),
    status: failed.length ? 'failed' : 'passed',
    checks: results,
    defectFixed: {
      file: 'market-data.js',
      function: 'fetchMarketDaily',
      defect: 'A failed or missing daily market feed stored its resolved null promise in marketDailyCache for the session, preventing recovery without reload.',
      fix: 'Evict the cache entry before returning null so a later request retries; successful results stay cached.',
      evidence: 'checks: missing daily feed is evicted and recovers on a later call (daily fetch count 2, third call cached)'
    },
    scope: 'isolated VM execution of market-data.js, vault-public-data.js and player-card.js with mock fetch; no browser/network measurement',
    notRun: ['Real network failure/recovery in a browser', 'Full 29-script trade chain load timing and memory', 'Service-worker/cache-storage behavior across reloads']
  };
  fs.writeFileSync(path.join(ROOT, 'docs/audit/vault50/cache-resilience.json'), JSON.stringify(receipt, null, 2) + '\n');
  for (const r of results) console.log((r.ok ? 'PASS ' : 'FAIL ') + r.name);
  if (failed.length) { for (const f of failed) console.error(f.error || f.name); process.exit(1); }
  console.log(`Vault 5.0 cache resilience: ${results.length}/${results.length} passed; receipt docs/audit/vault50/cache-resilience.json`);
})();
