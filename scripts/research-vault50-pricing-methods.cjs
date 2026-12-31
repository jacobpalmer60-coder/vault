#!/usr/bin/env node
'use strict';
/* Vault 5.0 offline pricing-methodology investigation.
   Uses only frozen checked-in public files. No network, no production pricing
   changes, no official grade/weight/Vault Values changes. Writes:
     docs/audit/vault50/pricing-methods.json
     docs/audit/vault50/pricing-methods.md
*/
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'docs', 'audit', 'vault50');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const json = f => JSON.parse(read(f));
const sha = f => crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, f))).digest('hex').slice(0, 16);
const round = (n, d = 4) => Number.isFinite(n) ? Math.round(n * 10 ** d) / 10 ** d : null;
const sum = a => a.reduce((x, y) => x + y, 0);
const quantileSorted = (s, q) => { if (!s.length) return null; const p = Math.min(s.length - 1, Math.max(0, q * (s.length - 1))), lo = Math.floor(p), hi = Math.ceil(p); return s[lo] + (s[hi] - s[lo]) * (p - lo); };
const lowerMiddle = s => s[Math.floor((s.length - 1) / 2)];
const upperMiddle = s => s[Math.round((s.length - 1) / 2)];
const midpointMedian = s => { if (!s.length) return null; return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
const sortedNums = a => [...a].filter(Number.isFinite).sort((x, y) => x - y);
const medianOf = a => { const s = sortedNums(a); return s.length ? midpointMedian(s) : null; };
const trimmedMean = (s, q) => { const k = Math.floor(s.length * q), t = s.slice(k, s.length - k); return t.length ? sum(t) / t.length : midpointMedian(s); };
const winsorMean = (s, q) => { if (!s.length) return null; const lo = quantileSorted(s, q), hi = quantileSorted(s, 1 - q); return sum(s.map(x => Math.min(hi, Math.max(lo, x)))) / s.length; };
const clampVal = (v, cap) => Math.max(-cap, Math.min(cap, v));
const shrink = (est, n, prior, k) => n > 0 ? (n * est + k * prior) / (n + k) : prior;
const pct = (x, d = 2) => Number.isFinite(x) ? round(100 * x, d) : null;

/* ---------------- VM loader: exact production market-data code on frozen files ---------------- */
function makeSandbox() {
  const sandbox = {
    console: { log() {}, warn() {}, error() {} }, Math, Date, JSON, Map, Set, WeakMap, Number, String, Array, Object, Promise, setTimeout, clearTimeout,
    window: {}, location: { search: '', pathname: '/', href: '' },
    document: { addEventListener() {}, querySelectorAll: () => [], getElementById: () => null },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, sessionStorage: { getItem: () => null, setItem() {} },
    MutationObserver: class { observe() {} }, HTMLSelectElement: function () {}, navigator: {},
    fetch: async url => {
      const f = String(url).split('?')[0];
      if (!fs.existsSync(path.join(ROOT, f))) return { ok: false, status: 404 };
      const body = read(f);
      return { ok: true, status: 200, json: async () => JSON.parse(body), text: async () => body };
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(read('vault-core.js') + '\n;this.Vault = Vault; this.VAULT_CONFIG = VAULT_CONFIG;', sandbox);
  vm.runInContext(read('market-data.js') + '\n;this.Market = Market; this.marketLoad = marketLoad; this.marketComps = marketComps; this.marketPremium = marketPremium; this.marketValue = marketValue; this.marketPaid = marketPaid;', sandbox);
  return sandbox;
}

const FORMAT_CTX = {
  sf: { qbs: 2, base: 'sf', suffix: '', bonus: 0, tep: 0 },
  sf_tep: { qbs: 2, base: 'sf', suffix: '_tep', bonus: 0.5, tep: 1 },
  sf_tepp: { qbs: 2, base: 'sf', suffix: '_tepp', bonus: 1, tep: 2 },
  oneQB: { qbs: 1, base: 'oneQB', suffix: '', bonus: 0, tep: 0 },
  oneQB_tep: { qbs: 1, base: 'oneQB', suffix: '_tep', bonus: 0.5, tep: 1 },
  oneQB_tepp: { qbs: 1, base: 'oneQB', suffix: '_tepp', bonus: 1, tep: 2 }
};
const CONTEXTS_BY_QBS = { 2: ['sf', 'sf_tep', 'sf_tepp'], 1: ['oneQB', 'oneQB_tep', 'oneQB_tepp'] };

function leagueFor(id) {
  const ctx = FORMAT_CTX[id];
  return { league_id: 'vault50-pricing-methods-' + id, season: 2026, total_rosters: 12,
    roster_positions: ['QB', ...(ctx.qbs === 2 ? ['SUPER_FLEX'] : []), 'RB', 'RB', 'WR', 'WR', 'WR', 'TE', 'FLEX'],
    scoring_settings: { rec: 1, bonus_rec_te: ctx.bonus } };
}

function selectPool(entry, tiers, ids, thresholds) {
  const main = entry.main;
  if (!main.length) return null;
  for (let k = 0; k < ids.length; k++) {
    const i = ids[k], pool = main.filter(c => tiers[i].match(c.t.fmt));
    if (pool.length >= thresholds[k]) return { like: tiers[i].label, level: i, pool, mainCount: main.length, lastTier: i === tiers.length - 1 };
  }
  return null;
}
const PRODUCTION_TIERS = { ids: [0, 1, 2, 3], thresholds: [10, 10, 10, 5] };

function makeHistoryTools(qbs) {
  const fmt = qbs === 2 ? 'sf' : 'oneQB';
  const doc = json('data/history/players-' + fmt + '.json');
  const dateIndex = new Map(doc.dates.map((d, i) => [d, i]));
  const cache = new Map();
  const decode = name => {
    if (cache.has(name)) return cache.get(name);
    const row = doc.players[name];
    if (!row) { cache.set(name, null); return null; }
    const [start, initial, ...deltas] = row;
    const indices = [start], vals = [initial];
    let cur = initial, idx = start;
    for (const d of deltas) {
      idx++;
      if (d !== null) { cur += d; indices.push(idx); vals.push(cur); }
    }
    const obs = { indices, vals };
    cache.set(name, obs);
    return obs;
  };
  const quote = (name, date) => {
    const target = dateIndex.get(date), obs = decode(name);
    if (target == null || !obs) return null;
    let lo = 0, hi = obs.indices.length - 1, ans = -1;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (obs.indices[mid] <= target) { ans = mid; lo = mid + 1; } else hi = mid - 1; }
    return ans >= 0 ? obs.vals[ans] : null;
  };
  return { doc, dateIndex, quote };
}

function diffSummary(pairs) {
  const d = pairs.map(([a, b]) => Math.abs(a - b));
  const changed = d.filter(x => x > 0.5);
  return {
    assets: pairs.length,
    changedOver0_5pp: changed.length,
    medianAbsDiffPp: round(medianOf(d), 3),
    medianAbsDiffAmongChangedPp: changed.length ? round(medianOf(changed), 3) : null,
    meanAbsDiffPp: round(d.length ? sum(d) / d.length : null, 3),
    maxAbsDiffPp: round(d.length ? Math.max(...d) : null, 3),
    signFlipsOver0_5pp: pairs.filter(([a, b]) => Math.abs(a) > 0.5 && Math.abs(b) > 0.5 && Math.sign(a) !== Math.sign(b)).length
  };
}

async function mainStudy() {
  const sandbox = makeSandbox();
  const V = sandbox.Vault;
  const gradeDoc = json('data/grade-values.json');
  const MIN = 5, NARROW = 10;
  const formats = {};
  const aggregate = { estimatorComparison: {}, thresholdSensitivity: {}, publisherRuntimeDecomposition: { publishedNullReasons: {}, snapshotConsistent: {} }, teMatching: {}, coverageByFormat: {} };
  const aggEstDiffs = {};
  const extremeDetails = { 'n:tommy devito': {}, 'n:mason rudolph': {} };

  for (const qbs of [2, 1]) {
    sandbox.Market.data = null; sandbox.Market.loading = null;
    const data = await sandbox.marketLoad(leagueFor(qbs === 2 ? 'sf' : 'oneQB'));
    if (!data || data.failed) throw new Error('marketLoad failed qbs=' + qbs);
    const entries = [];
    for (const key of data.byPlayer.keys()) {
      const comps = sandbox.marketComps(key).map(c => ({
        t: c.t, main: c.main, shape: c.shape, dir: c.dir,
        him: c.him, prem: sandbox.marketPremium(c), paid: sandbox.marketPaid(c.ps, c.os),
        otherTotal: sum((c.os || []).map(a => a.value || 0))
      }));
      const main = comps.filter(c => c.main);
      entries.push({ key, name: main[0]?.him.name || comps[0]?.him.name || key, pos: main[0]?.him.pos || comps[0]?.him.pos || (key.startsWith('k:') ? 'Pick' : ''), comps, main });
    }
    aggregate.coverageByFormat['qbs' + qbs] = { keys: data.byPlayer.size, windowDays: data.days, sleeperAdded: data.sleeperCount };

    for (const id of CONTEXTS_BY_QBS[qbs]) {
      const ctx = FORMAT_CTX[id];
      const league = leagueFor(id);
      const tiers = V.tradeFormatTiers(V.tradeFormatSig(league));
      const readings = [];
      let noMain = 0, below = 0, parityChecked = 0, parityMismatch = 0;
      let parityEven = 0, parityEvenDiff = 0;
      const poolLevels = {};
      const poolSizes = [];
      const sourceMix = { ktcOnly: 0, sleeperOnly: 0, mixed: 0 };
      const datesSpan = [];
      const tepMix = { allSameTep: 0, mixedTep: 0, fallbackMixedTep: 0, fallbackSameTep: 0, sameTepCounts: [], publisherFallback: 0, publisherFallbackMixedTep: 0 };

      for (const entry of entries) {
        if (!entry.main.length) { noMain++; continue; }
        const p = selectPool(entry, tiers, PRODUCTION_TIERS.ids, PRODUCTION_TIERS.thresholds);
        if (!p) { below++; continue; }
        const prems = sortedNums(p.pool.map(c => c.prem));
        if (!prems.length) { below++; continue; }
        const himVals = sortedNums(p.pool.map(c => c.him.value));
        const ktc = p.pool.filter(c => c.t?.src === 'ktc'), sleeper = p.pool.filter(c => c.t?.src !== 'ktc');
        const dates = p.pool.map(c => c.t.date).filter(Boolean).sort();
        const now = data.nowValue ? data.nowValue(entry.key, ctx.tep) : null;
        const risen = !!(now && now >= lowerMiddle(himVals) * 1.2);
        const sameTep = entry.main.filter(c => (c.t.fmt?.tep ?? 0) === ctx.tep);
        const gPool = sameTep.length >= NARROW ? sameTep : entry.main;
        const gPrems = sortedNums(gPool.map(c => c.prem));
        const gRisen = !!(now && gPool.length && now >= lowerMiddle(sortedNums(gPool.map(c => c.him.value))) * 1.2);
        const gRaw = gPrems.length ? lowerMiddle(gPrems) : null;
        const publisherPremium = gPool.length >= MIN && gRaw != null && !gRisen && Math.abs(gRaw) >= 0.5 ? Math.round(gRaw * 10) / 10 : null;
        const poolTepSet = new Set(p.pool.map(c => c.t.fmt?.tep ?? 0));
        const allSameTep = poolTepSet.size <= 1;
        if (allSameTep) tepMix.allSameTep++; else tepMix.mixedTep++;
        if (p.level > 0) {
          if (allSameTep) tepMix.fallbackSameTep++; else tepMix.fallbackMixedTep++;
        }
        tepMix.sameTepCounts.push(sameTep.length);
        const pubFallback = sameTep.length < NARROW;
        if (pubFallback) {
          tepMix.publisherFallback++;
          if (new Set(entry.main.map(c => c.t.fmt?.tep ?? 0)).size > 1) tepMix.publisherFallbackMixedTep++;
        }
        const rec = {
          key: entry.key, name: entry.name, pos: entry.pos, n: p.pool.length, like: p.like, level: p.level, fallback: p.level > 0,
          ktc: ktc.length, sleeper: sleeper.length, source: ktc.length && sleeper.length ? 'mixed' : ktc.length ? 'ktcOnly' : 'sleeperOnly',
          dateStart: dates[0] || null, dateEnd: dates[dates.length - 1] || null,
          days: dates.length ? Math.round((Date.parse(dates[dates.length - 1]) - Date.parse(dates[0])) / 864e5) + 1 : 0,
          nowValue: now, risen,
          upperMiddle: upperMiddle(prems), lowerMiddle: lowerMiddle(prems), midpointMedian: midpointMedian(prems),
          trimmed10: trimmedMean(prems, 0.1), trimmed20: trimmedMean(prems, 0.2), winsor10: winsorMean(prems, 0.1), winsor20: winsorMean(prems, 0.2),
          cap100: clampVal(upperMiddle(prems), 100), cap200: clampVal(upperMiddle(prems), 200), cap500: clampVal(upperMiddle(prems), 500),
          mad: medianOf(prems.map(x => Math.abs(x - midpointMedian(prems)))),
          spreadIQR: round(quantileSorted(prems, 0.75) - quantileSorted(prems, 0.25), 2),
          premMin: prems[0], premMax: prems[prems.length - 1],
          sameTepCount: sameTep.length, poolAllSameTep: allSameTep,
          publisherPoolN: gPool.length, publisherPoolSame: gPool.length === p.pool.length && gPool.every(c => p.pool.includes(c)),
          publisherPoolUpper: gPrems.length ? upperMiddle(gPrems) : null,
          publisherPoolLowerRaw: gRaw, publisherRisen: gRisen, publisherRule: publisherPremium,
          publishedGrade: gradeDoc.formats?.[id]?.[entry.key] ?? null,
          allPrems: prems
        };
        /* Shrinkage toward position and zero priors (computed in a second pass after all readings). */
        readings.push(rec);
        poolLevels[p.like] = (poolLevels[p.like] || 0) + 1;
        poolSizes.push(rec.n);
        sourceMix[rec.source]++;
        datesSpan.push(rec.days);

        /* Verify our replica of the runtime pool/value against production marketValue on a bounded sample. */
        if (parityChecked < 40) {
          parityChecked++;
          const mv = sandbox.marketValue(league, entry.key);
          if (!mv || mv.n !== rec.n || !Number.isFinite(mv.premium) || Math.abs(mv.premium - rec.upperMiddle) > 1e-9) parityMismatch++;
          if (rec.n % 2 === 0) { parityEven++; if (Math.abs(rec.upperMiddle - rec.lowerMiddle) > 1e-12) parityEvenDiff++; }
        }
        for (const ek of Object.keys(extremeDetails)) {
          if (entry.key === ek) {
            const poolRows = arr => arr.slice().sort((a, b) => a.prem - b.prem).map(c => ({
              date: c.t.date, src: c.t.src, shape: c.shape, fmt: c.t.fmt || null,
              him: c.him?.value, pos: c.him?.pos, otherTotal: round(c.otherTotal, 2), premium: round(c.prem, 3)
            }));
            extremeDetails[ek][id] = {
              name: rec.name, pos: rec.pos, nowValue: rec.nowValue, runtimePoolN: rec.n, runtimeLike: rec.like, fallback: rec.fallback,
              runtimeUpperMiddle: round(rec.upperMiddle, 3), runtimeLowerMiddle: round(rec.lowerMiddle, 3), runtimeMidpoint: round(rec.midpointMedian, 3),
              runtimeTrimmed10: round(rec.trimmed10, 3), runtimeWinsor10: round(rec.winsor10, 3), cap100: round(rec.cap100, 3), cap200: round(rec.cap200, 3),
              ktcComps: rec.ktc, sleeperComps: rec.sleeper, dateRange: [rec.dateStart, rec.dateEnd], source: rec.source,
              publishedGrade: rec.publishedGrade, publisherPoolN: rec.publisherPoolN, publisherPoolSame: rec.publisherPoolSame,
              publisherPoolUpper: round(rec.publisherPoolUpper, 3), publisherPoolLowerRaw: round(rec.publisherPoolLowerRaw, 3),
              publisherRisen: rec.publisherRisen, publisherRule: rec.publisherRule,
              poolPremiumSorted: rec.allPrems.map(x => round(x, 3)),
              runtimePoolComps: poolRows(p.pool),
              publisherPoolComps: poolRows(gPool),
              runtimeSameTepComps: p.pool.filter(c => (c.t.fmt?.tep ?? 0) === ctx.tep).length,
              runtimeMixedTepComps: p.pool.filter(c => (c.t.fmt?.tep ?? 0) !== ctx.tep).length,
              publisherSameTepComps: gPool.filter(c => (c.t.fmt?.tep ?? 0) === ctx.tep).length,
              publisherMixedTepComps: gPool.filter(c => (c.t.fmt?.tep ?? 0) !== ctx.tep).length
            };
          }
        }
      }

      /* Position and global priors for shrinkage; use midpoint median across this format's readings. */
      const posGroups = new Map();
      for (const r of readings) {
        const g = posGroups.get(r.pos) || []; g.push(r.midpointMedian); posGroups.set(r.pos, g);
      }
      const posPrior = new Map([...posGroups].map(([k, v]) => [k, medianOf(v)]));
      const globalPrior = medianOf(readings.map(r => r.midpointMedian));
      for (const r of readings) {
        const pp = posPrior.get(r.pos) ?? globalPrior;
        r.shrinkZeroK5 = shrink(r.midpointMedian, r.n, 0, 5);
        r.shrinkZeroK10 = shrink(r.midpointMedian, r.n, 0, 10);
        r.shrinkZeroK20 = shrink(r.midpointMedian, r.n, 0, 20);
        r.shrinkPositionK10 = shrink(r.midpointMedian, r.n, pp, 10);
        r.shrinkPositionK20 = shrink(r.midpointMedian, r.n, pp, 20);
      }

      /* Estimator comparison on identical pools. */
      const estDefs = ['lowerMiddle', 'midpointMedian', 'upperMiddle', 'trimmed10', 'trimmed20', 'winsor10', 'winsor20', 'cap100', 'cap200', 'cap500', 'shrinkZeroK5', 'shrinkZeroK10', 'shrinkZeroK20', 'shrinkPositionK10', 'shrinkPositionK20'];
      const estimatorComparison = {};
      for (const est of estDefs) {
        const pairs = readings.map(r => [r.upperMiddle, r[est]]).filter(([, v]) => Number.isFinite(v));
        if (!aggEstDiffs[est]) aggEstDiffs[est] = [];
        for (const [a, b] of pairs) aggEstDiffs[est].push(Math.abs(a - b));
        const vals = pairs.map(([, b]) => b);
        estimatorComparison[est] = {
          ...diffSummary(pairs),
          absOver100: vals.filter(v => Math.abs(v) > 100).length,
          absOver200: vals.filter(v => Math.abs(v) > 200).length,
          absOver500: vals.filter(v => Math.abs(v) > 500).length
        };
      }
      const medianConventionComparison = {
        lowerVsUpper: diffSummary(readings.map(r => [r.upperMiddle, r.lowerMiddle])),
        midpointVsUpper: diffSummary(readings.map(r => [r.upperMiddle, r.midpointMedian])),
        midpointVsLower: diffSummary(readings.map(r => [r.lowerMiddle, r.midpointMedian])),
        evenPoolAssets: readings.filter(r => r.n % 2 === 0).length,
        oddPoolAssets: readings.filter(r => r.n % 2 === 1).length,
        evenPoolsWhereConventionsDiffer: readings.filter(r => r.n % 2 === 0 && Math.abs(r.upperMiddle - r.lowerMiddle) > 1e-12).length
      };

      /* Threshold/matching sensitivity on identical assets. */
      const configs = [
        ['production(min5,narrow10,ladder)', [0, 1, 2, 3], [10, 10, 10, 5]],
        ['min8', [0, 1, 2, 3], [10, 10, 10, 8]],
        ['min10', [0, 1, 2, 3], [10, 10, 10, 10]],
        ['narrow6', [0, 1, 2, 3], [6, 6, 6, 5]],
        ['narrow15', [0, 1, 2, 3], [15, 15, 15, 5]],
        ['narrow20', [0, 1, 2, 3], [20, 20, 20, 5]],
        ['narrow40', [0, 1, 2, 3], [40, 40, 40, 5]],
        ['exactFormatOnlyMin5', [0], [5]],
        ['exactFormatOnlyMin10', [0], [10]],
        ['scoringFormatStrictMin5', [1], [5]],
        ['scoringFormatStrictMin10', [1], [10]],
        ['tepStrictMin5', [0, 1, 2], [5, 5, 5]],
        ['tepStrictMin10', [0, 1, 2], [10, 10, 10]]
      ];
      const baseByKey = new Map(readings.map(r => [r.key, r]));
      const thresholdSensitivity = [];
      for (const [name, ids, thresholds] of configs) {
        let reads = 0, fallback = 0, common = 0;
        const diffs = [];
        let signFlips = 0, over200 = 0;
        for (const entry of entries) {
          if (!entry.main.length) continue;
          const p = selectPool(entry, tiers, ids, thresholds);
          if (!p) continue;
          const prems = sortedNums(p.pool.map(c => c.prem));
          if (!prems.length) continue;
          const val = upperMiddle(prems); reads++;
          if (p.level !== ids[0]) fallback++;
          if (Math.abs(val) > 200) over200++;
          const base = baseByKey.get(entry.key);
          if (base) { common++; const d = Math.abs(val - base.upperMiddle); diffs.push(d); if (Math.abs(val) > 0.5 && Math.abs(base.upperMiddle) > 0.5 && Math.sign(val) !== Math.sign(base.upperMiddle)) signFlips++; }
        }
        thresholdSensitivity.push({
          config: name, validReads: reads, fallbackReads: fallback, commonWithProduction: common, changedOver0_5pp: diffs.filter(d => d > 0.5).length,
          medianAbsChangeAllPp: round(medianOf(diffs), 3), maxAbsChangePp: round(diffs.length ? Math.max(...diffs) : null, 3),
          signFlipsOver0_5pp: signFlips, absOver200: over200
        });
      }

      /* Publisher vs runtime decomposition. */
      const publishedRows = readings.filter(r => r.publishedGrade != null);
      const comparable = [];
      for (const r of publishedRows) {
        const pub = r.publishedGrade;
        comparable.push({
          key: r.key, samePool: r.publisherPoolSame, n: r.n,
          runtimeUpper: r.upperMiddle, runtimeLower: r.lowerMiddle, runtimeMidpoint: r.midpointMedian,
          pubPoolUpper: r.publisherPoolUpper, pubPoolLower: r.publisherPoolLowerRaw,
          publisherRule: r.publisherRule, published: pub
        });
      }
      const absPair = (field) => {
        const d = comparable.map(x => Math.abs(x[field] - x.published)).filter(Number.isFinite);
        return { medianAbsDiffPp: round(medianOf(d), 3), maxAbsDiffPp: round(d.length ? Math.max(...d) : null, 3), over0_5pp: d.filter(x => x > 0.5).length, over1Pp: d.filter(x => x > 1).length, over5Pp: d.filter(x => x > 5).length, within0_1Pp: d.filter(x => x <= 0.1).length };
      };
      const pubNull = readings.filter(r => r.publishedGrade == null);
      const snapshotConsistentRows = comparable.filter(x => Number.isFinite(x.publisherRule) && Math.abs(x.publisherRule - x.published) <= 0.1);
      const snapshotConsistent = {
        assets: snapshotConsistentRows.length,
        samePool: snapshotConsistentRows.filter(x => x.samePool).length,
        differentPool: snapshotConsistentRows.filter(x => !x.samePool).length,
        runtimeUpperOver0_5: snapshotConsistentRows.filter(x => Math.abs(x.runtimeUpper - x.published) > 0.5).length,
        runtimeLowerOver0_5: snapshotConsistentRows.filter(x => Math.abs(x.runtimeLower - x.published) > 0.5).length,
        publisherPoolUpperOver0_5: snapshotConsistentRows.filter(x => Number.isFinite(x.pubPoolUpper) && Math.abs(x.pubPoolUpper - x.published) > 0.5).length,
        medianConventionDiffersOver0_5: snapshotConsistentRows.filter(x => Math.abs(x.runtimeUpper - x.runtimeLower) > 0.5).length
      };
      const publisherRuntimeDecomposition = {
        readableAssets: readings.length,
        publishedAssets: publishedRows.length,
        snapshotConsistent,
        runtimeVsPublished: absPair('runtimeUpper'),
        runtimeLowerOnSameRuntimePoolVsPublished: absPair('runtimeLower'),
        publisherPoolUpperVsPublished: absPair('pubPoolUpper'),
        publisherPoolLowerRawVsPublished: absPair('pubPoolLower'),
        publisherRuleRecomputedVsPublished: absPair('publisherRule'),
        samePoolAmongPublished: comparable.filter(x => x.samePool).length,
        differentPoolAmongPublished: comparable.filter(x => !x.samePool).length,
        medianConventionDiffersOver0_5ppAmongPublished: comparable.filter(x => Math.abs(x.runtimeUpper - x.runtimeLower) > 0.5).length,
        publishedNullWithRuntimeRead: pubNull.length,
        publishedNullReasons: {
          publisherPoolBelowMin: pubNull.filter(r => r.publisherPoolN < MIN).length,
          publisherRisen: pubNull.filter(r => r.publisherPoolN >= MIN && r.publisherRisen).length,
          suppressedAbsLt0_5: pubNull.filter(r => r.publisherPoolN >= MIN && !r.publisherRisen && r.publisherPoolLowerRaw != null && Math.abs(r.publisherPoolLowerRaw) < 0.5).length,
          publisherRuleHasValueButPublishedNull: pubNull.filter(r => r.publisherRule != null).length
        },
        publishedNullRuntimeUpperAbsOver100: pubNull.filter(r => Math.abs(r.upperMiddle) > 100).length,
        publishedNullRuntimeUpperOver200: pubNull.filter(r => Math.abs(r.upperMiddle) > 200).length
      };
      const teMatching = {
        validReads: readings.length,
        poolsAllSameTep: tepMix.allSameTep,
        poolsMixedTep: tepMix.mixedTep,
        fallbackPoolsMixedTep: tepMix.fallbackMixedTep,
        fallbackPoolsSameTep: tepMix.fallbackSameTep,
        sameTepCountMedian: medianOf(tepMix.sameTepCounts),
        sameTepCountBelowNarrow: tepMix.sameTepCounts.filter(n => n < NARROW).length,
        publisherFallbackCount: tepMix.publisherFallback,
        publisherFallbackPoolMixedTep: tepMix.publisherFallbackMixedTep
      };

      const premsAll = readings.map(r => r.upperMiddle).sort((a, b) => a - b);
      const top = readings.slice().sort((a, b) => b.upperMiddle - a.upperMiddle).slice(0, 8);
      formats[id] = {
        leagueFormat: { teams: 12, qbs: ctx.qbs, ppr: 1, tepBonus: ctx.bonus, label: tiers[0]?.label || null },
        totalKeys: entries.length, keysWithMainComps: entries.filter(e => e.main.length).length, noMain, belowThreshold: below,
        validReads: readings.length, poolLevels, fallbackReads: readings.filter(r => r.fallback).length,
        poolSize: { min: Math.min(...poolSizes), p25: quantileSorted([...poolSizes].sort((a, b) => a - b), 0.25), median: medianOf(poolSizes), p90: quantileSorted([...poolSizes].sort((a, b) => a - b), 0.9), max: Math.max(...poolSizes) },
        dateSpanDays: { median: medianOf(datesSpan), max: Math.max(...datesSpan) },
        sourceMix,
        premiumDistribution: { median: round(medianOf(premsAll), 2), p10: round(quantileSorted(premsAll, 0.1), 2), p90: round(quantileSorted(premsAll, 0.9), 2), min: round(premsAll[0], 2), max: round(premsAll[premsAll.length - 1], 2), absOver100: premsAll.filter(v => Math.abs(v) > 100).length, absOver200: premsAll.filter(v => Math.abs(v) > 200).length, absOver500: premsAll.filter(v => Math.abs(v) > 500).length, medianIQR: round(medianOf(readings.map(r => r.spreadIQR)), 2) },
        estimatorComparison, medianConventionComparison, thresholdSensitivity, publisherRuntimeDecomposition, teMatching,
        topPositive: top.map(r => ({ key: r.key, name: r.name, pos: r.pos, n: r.n, ktc: r.ktc, sleeper: r.sleeper, fallback: r.fallback, upperMiddle: round(r.upperMiddle, 2), lowerMiddle: round(r.lowerMiddle, 2), midpoint: round(r.midpointMedian, 2), publishedGrade: r.publishedGrade, poolRange: [round(r.premMin, 1), round(r.premMax, 1)], days: r.days })),
        engineParitySample: { checked: parityChecked, mismatches: parityMismatch, evenPools: parityEven, evenPoolsWhereUpperMiddleDiffersFromLowerMiddle: parityEvenDiff },
        engineParityNote: 'Pool selection and upper-middle premium were replicated from market-data.js and checked against production marketValue on a bounded per-format sample; mismatches are reported, not hidden.'
      };
      aggregate.coverageByFormat[id] = { validReads: readings.length, fallbackReads: readings.filter(r => r.fallback).length, poolMedian: medianOf(poolSizes), sourceMix, absOver200: premsAll.filter(v => Math.abs(v) > 200).length };

      for (const [k, v] of Object.entries(estimatorComparison)) {
        if (!aggregate.estimatorComparison[k]) aggregate.estimatorComparison[k] = { assets: 0, changedOver0_5pp: 0, signFlipsOver0_5pp: 0, absOver100: 0, absOver200: 0, absOver500: 0, diffs: [] };
        const a = aggregate.estimatorComparison[k]; a.assets += v.assets; a.changedOver0_5pp += v.changedOver0_5pp; a.signFlipsOver0_5pp += v.signFlipsOver0_5pp; a.absOver100 += v.absOver100; a.absOver200 += v.absOver200; a.absOver500 += v.absOver500;
      }
      for (const row of thresholdSensitivity) {
        if (!aggregate.thresholdSensitivity[row.config]) aggregate.thresholdSensitivity[row.config] = { validReads: 0, fallbackReads: 0, commonWithProduction: 0, changedOver0_5pp: 0, signFlipsOver0_5pp: 0, absOver200: 0 };
        const a = aggregate.thresholdSensitivity[row.config]; a.validReads += row.validReads; a.fallbackReads += row.fallbackReads; a.commonWithProduction += row.commonWithProduction; a.changedOver0_5pp += row.changedOver0_5pp; a.signFlipsOver0_5pp += row.signFlipsOver0_5pp; a.absOver200 += row.absOver200;
      }
      for (const k of ['readableAssets', 'publishedAssets', 'samePoolAmongPublished', 'differentPoolAmongPublished', 'medianConventionDiffersOver0_5ppAmongPublished', 'publishedNullWithRuntimeRead', 'publishedNullRuntimeUpperAbsOver100', 'publishedNullRuntimeUpperOver200']) {
        aggregate.publisherRuntimeDecomposition[k] = (aggregate.publisherRuntimeDecomposition[k] || 0) + publisherRuntimeDecomposition[k];
      }
      for (const [k, v] of Object.entries(publisherRuntimeDecomposition.publishedNullReasons)) aggregate.publisherRuntimeDecomposition.publishedNullReasons[k] = (aggregate.publisherRuntimeDecomposition.publishedNullReasons[k] || 0) + v;
      for (const [k, v] of Object.entries(publisherRuntimeDecomposition.snapshotConsistent)) aggregate.publisherRuntimeDecomposition.snapshotConsistent[k] = (aggregate.publisherRuntimeDecomposition.snapshotConsistent[k] || 0) + v;
      for (const k of ['validReads', 'poolsAllSameTep', 'poolsMixedTep', 'fallbackPoolsMixedTep', 'fallbackPoolsSameTep', 'sameTepCountBelowNarrow', 'publisherFallbackCount', 'publisherFallbackPoolMixedTep']) {
        aggregate.teMatching[k] = (aggregate.teMatching[k] || 0) + teMatching[k];
      }
    }
  }
  for (const [k, a] of Object.entries(aggregate.estimatorComparison)) {
    const diffs = aggEstDiffs[k] || [], changed = diffs.filter(d => d > 0.5);
    a.medianAbsDiffPp = round(medianOf(diffs), 3);
    a.medianAbsDiffAmongChangedPp = changed.length ? round(medianOf(changed), 3) : null;
    a.meanAbsDiffPp = round(diffs.length ? sum(diffs) / diffs.length : null, 3);
    a.maxAbsDiffPp = round(diffs.length ? Math.max(...diffs) : null, 3);
    delete a.diffs;
  }
  return { formats, aggregate, extremeDetails, gradeUpdated: gradeDoc.updated };
}

/* ---------------- Held-out completed trades (frozen comparables) ---------------- */
function comparablesHoldout() {
  const years = [2024, 2025, 2026];
  const out = { sourceNote: 'data/market-history/comparables/{2024,2025,2026}.json; deterministic bottom-k per season/format; player-only rows have base side prices r[6] and later side return/gap r[7][0]=90d, r[7][1]=365d; mixed rows have no published outcomes. No per-asset premium is stored, so this evaluates trade-date KTC gap persistence, not estimator variants.', years: {}, lambdaHoldout: {} };
  const rowsByYear = {};
  for (const year of years) {
    const d = json('data/market-history/comparables/' + year + '.json');
    const rows = d.rows || [];
    const playerOnly = rows.filter(r => r.length === 8 && !([...r[4], ...r[5]].some(x => typeof x === 'string' && x.startsWith('p20'))) && Array.isArray(r[6]) && r[6].every(v => Number.isFinite(v) && v > 0));
    rowsByYear[year] = playerOnly;
    const horizons = [];
    for (let h = 0; h < 2; h++) {
      let n = 0, observed = 0;
      const absFuture = [], absInitialErr = [], absZeroErr = [], signedChange = [];
      let decisive = 0, held = 0, reversed = 0, closed = 0, favNarrow = 0, lagNarrow = 0;
      for (const r of rows) {
        if (!r[6] || !r[6].every(v => Number.isFinite(v) && v > 0)) continue;
        if (!Array.isArray(r[7]?.[h]) || r[7][h].length !== 3 || !r[7][h].every(Number.isFinite)) continue;
        const pa = r[6][0], pb = r[6][1], init = 200 * (pa - pb) / (pa + pb), fut = r[7][h][2];
        n++; observed++;
        absFuture.push(Math.abs(fut)); absInitialErr.push(Math.abs(init - fut)); absZeroErr.push(Math.abs(fut)); signedChange.push(fut - init);
        if (Math.abs(init) > 0.05) {
          decisive++;
          const aI = Math.abs(init), aF = Math.abs(fut);
          if (aF <= 0.05) closed++;
          else if (Math.sign(fut) === Math.sign(init)) { held++; if (aF < aI) { favNarrow++; if (fut < 0) {} } }
          else { reversed++; lagNarrow++; }
        }
      }
      horizons.push({
        horizon: h === 0 ? 90 : 365, rows: rows.length, playerOnlyRows: playerOnly.length, observed: n, missingOutcomeRows: rows.length - n,
        decisive, favoriteHeldPct: pct(held / decisive), favoriteReversedPct: pct(reversed / decisive), closedToNearEvenPct: pct(closed / decisive),
        meanAbsInitialGapErrorPp: round(mean(absInitialErr), 3), meanAbsZeroGapErrorPp: round(mean(absZeroErr), 3),
        medianAbsFutureGapPp: round(medianOf(absFuture), 3), meanSignedChangePp: round(mean(signedChange), 3),
        baselineNote: 'Initial-gap baseline predicts future gap = trade-date initial gap; zero-gap baseline predicts future gap = 0.'
      });
    }
    out.years[year] = { builtAt: d.builtAt, rows: rows.length, playerOnlyPricedRows: playerOnly.length, horizons };
  }
  function mean(a) { return a.length ? sum(a) / a.length : null; }
  function fitLambda(rows, h) {
    const data = [];
    for (const r of rows) {
      if (!Array.isArray(r[7]?.[h]) || !r[7][h].every(Number.isFinite)) continue;
      const init = 200 * (r[6][0] - r[6][1]) / (r[6][0] + r[6][1]), fut = r[7][h][2];
      if (Number.isFinite(init) && Number.isFinite(fut)) data.push([init, fut]);
    }
    if (!data.length) return null;
    let best = { lambda: 1, mae: null };
    for (let k = 0; k <= 20; k++) {
      const lam = k / 20, mae = mean(data.map(([x, y]) => Math.abs(lam * x - y)));
      if (best.mae == null || mae < best.mae - 1e-12) best = { lambda: lam, mae };
    }
    return { n: data.length, lambda: best.lambda, mae: round(best.mae, 3), maeAt1: round(mean(data.map(([x, y]) => Math.abs(x - y))), 3), maeAt0: round(mean(data.map(([, y]) => Math.abs(y))), 3) };
  }
  for (const h of [0, 1]) {
    const train = fitLambda(rowsByYear[2024], h), test = fitLambda(rowsByYear[2025], h);
    let testAtTrain = null;
    if (train) {
      const rows = [];
      for (const r of rowsByYear[2025]) {
        if (!Array.isArray(r[7]?.[h]) || !r[7][h].every(Number.isFinite)) continue;
        const init = 200 * (r[6][0] - r[6][1]) / (r[6][0] + r[6][1]), fut = r[7][h][2];
        if (Number.isFinite(init) && Number.isFinite(fut)) rows.push(Math.abs(train.lambda * init - fut));
      }
      testAtTrain = { n: rows.length, mae: round(mean(rows), 3) };
    }
    out.lambdaHoldout[h === 0 ? '90d' : '365d'] = { train2024: train, test2025: test, test2025Using2024Lambda: testAtTrain, method: 'Grid search lambda in [0,1] on 2024 player-only rows; evaluate on 2025. Exponential down-weighting of trade-date KTC gap; descriptive holdout, not a pricing promotion.' };
  }
  return out;
}

/* ---------------- Chronological player-price holdout (frozen current pool inputs, no future comps) ---------------- */
async function playerHistoryHoldout(sandbox) {
  const V = sandbox.Vault;
  const cutoffs = [{ date: '2026-11-30', days: 30 }, { date: '2026-12-08', days: 22 }];
  const result = { method: 'For each cutoff, estimate premiums only from completed-trade comps dated on or before the cutoff, then compare adjusted price = KTC_at_cutoff*(1+premium/100) with later KTC observed in data/history/players-<format>.json at cutoff + horizon. No post-cutoff trade or future outcome enters pool selection. Short horizon; KTC value is a market mark, not a realized outcome.', cutoffs: {} };
  for (const qbs of [2, 1]) {
    sandbox.Market.data = null; sandbox.Market.loading = null;
    const data = await sandbox.marketLoad(leagueFor(qbs === 2 ? 'sf' : 'oneQB'));
    const hist = makeHistoryTools(qbs);
    const base = qbs === 2 ? 'sf' : 'oneQB';
    const entries = [];
    for (const key of data.byPlayer.keys()) {
      if (!key.startsWith('n:')) continue;
      const comps = sandbox.marketComps(key).map(c => ({ t: c.t, main: c.main, him: c.him, prem: sandbox.marketPremium(c) }));
      const main = comps.filter(c => c.main);
      if (main.length) entries.push({ key, pos: main[0]?.him.pos || '', main });
    }
    for (const cut of cutoffs) {
      const ci = hist.dateIndex.get(cut.date);
      if (ci == null) throw new Error('history cutoff missing ' + cut.date);
      const horizonDate = hist.doc.dates[Math.min(hist.doc.dates.length - 1, ci + cut.days)];
      const tiers = V.tradeFormatTiers(V.tradeFormatSig(leagueFor(base)));
      const cutoffEntries = entries.map(e => ({ ...e, main: e.main.filter(c => c.t.date <= cut.date) }));
      const pools = [];
      let missingHistory = 0, missingFuture = 0;
      for (const e of cutoffEntries) {
        const p = selectPool(e, tiers, PRODUCTION_TIERS.ids, PRODUCTION_TIERS.thresholds);
        if (!p) continue;
        const prems = sortedNums(p.pool.map(c => c.prem));
        if (!prems.length) continue;
        const name = e.key.slice(2);
        const v0 = hist.quote(name, cut.date), v1 = hist.quote(name, horizonDate);
        if (!(v0 > 0)) { missingHistory++; continue; }
        if (!(v1 > 0)) { missingFuture++; continue; }
        pools.push({ key: e.key, pos: e.pos, n: prems.length, prems, v0, v1 });
      }
      const posGroups = new Map();
      for (const p of pools) { const g = posGroups.get(p.pos) || []; g.push(midpointMedian(p.prems)); posGroups.set(p.pos, g); }
      const posPrior = new Map([...posGroups].map(([k, v]) => [k, medianOf(v)]));
      const globalPrior = medianOf(pools.map(p => midpointMedian(p.prems)));
      const estFns = {
        lowerMiddle: s => lowerMiddle(s), upperMiddle: s => upperMiddle(s), midpointMedian: s => midpointMedian(s),
        trimmed10: s => trimmedMean(s, 0.1), winsor10: s => winsorMean(s, 0.1), trimmed20: s => trimmedMean(s, 0.2), winsor20: s => winsorMean(s, 0.2),
        cap100: s => clampVal(upperMiddle(s), 100), cap200: s => clampVal(upperMiddle(s), 200), cap500: s => clampVal(upperMiddle(s), 500)
      };
      const rows = [];
      for (const p of pools) {
        const prior = posPrior.get(p.pos) ?? globalPrior;
        const row = { key: p.key, pos: p.pos, n: p.n, base: p.v0, actual: p.v1 };
        for (const [name, fn] of Object.entries(estFns)) row[name] = fn(p.prems);
        row.shrinkZeroK10 = shrink(midpointMedian(p.prems), p.n, 0, 10);
        row.shrinkPositionK10 = shrink(midpointMedian(p.prems), p.n, prior, 10);
        row.shrinkPositionK20 = shrink(midpointMedian(p.prems), p.n, prior, 20);
        rows.push(row);
      }
      const metrics = {};
      for (const name of ['unchangedKtc', ...Object.keys(estFns), 'shrinkZeroK10', 'shrinkPositionK10', 'shrinkPositionK20']) {
        const errs = [], signed = [], hits = [];
        for (const r of rows) {
          const est = name === 'unchangedKtc' ? 0 : r[name];
          if (!Number.isFinite(est)) continue;
          const pred = r.base * (1 + est / 100), act = r.actual;
          const e = (pred - act) / act; errs.push(Math.abs(e)); signed.push(e);
          if (name !== 'unchangedKtc' && Math.abs(pred - r.base) > 1e-9 && Math.abs(act - r.base) > 1e-9) hits.push(Math.sign(pred - r.base) === Math.sign(act - r.base));
        }
        metrics[name] = { n: errs.length, medianAbsPctError: round(medianOf(errs) * 100, 2), meanAbsPctError: round(errs.length ? sum(errs) / errs.length * 100 : null, 2), medianSignedPctError: round(medianOf(signed) * 100, 2), directionalHitRatePct: hits.length ? round(100 * hits.filter(Boolean).length / hits.length, 2) : null };
      }
      if (!result.cutoffs[cut.date]) result.cutoffs[cut.date] = { horizonDays: cut.days, targetDate: horizonDate, formats: {} };
      result.cutoffs[cut.date].formats[base] = {
        assetsWithCutoffPool: rows.length + missingHistory + missingFuture, assetsWithFullOutcome: rows.length, missingHistoryAtCutoff: missingHistory, missingFutureQuote: missingFuture,
        poolSizeMedian: medianOf(rows.map(r => r.n)), estimators: metrics
      };
    }
  }
  return result;
}

/* ---------------- Held-out actual completed-trade acquisition prices ---------------- */
/* The KTC completed-trade feed records actual trade terms (which assets each side
   received), priced on the frozen 2026-12-30 KTC sheet. For each trade we take the
   unique highest-KTC headliner, compute the observed acquisition premium as what
   the acquiring side actually sent relative to the headliner's side (the production
   marketPremium formula), then estimate that premium using ONLY trades dated before
   a chronological cutoff. This evaluates observed completed-trade prices rather
   than later KTC player values. No network, no promotion. */
function actualTradeHoldout(sandbox) {
  const V = sandbox.Vault;
  const ktc = json('data/ktc-values.json');
  const byId = new Map();
  (ktc.players || []).forEach(p => { if (p.ktcId != null) byId.set(String(p.ktcId), { type: 'player', id: String(p.ktcId), name: p.name, pos: p.pos, row: p }); });
  (ktc.picks || []).forEach(p => { if (p.ktcId != null) byId.set(String(p.ktcId), { type: 'pick', id: String(p.ktcId), name: V.pickName({ season: p.season, round: p.round, tier: p.slot }), season: +p.season, round: +p.round, row: p }); });
  function decode(qbs) {
    const base = qbs === 2 ? 'sf' : 'oneQB';
    const doc = json('data/ktc-trades-' + base + '.json');
    const priced = (id, field) => {
      const a = byId.get(String(id)); if (!a) return null;
      const value = a.row[field] ?? a.row[base]; if (!(value > 0)) return null;
      const { row, ...rest } = a; return { ...rest, value };
    };
    const rows = []; let skippedUnpricedRows = 0;
    for (const r of doc.trades || []) {
      const [d, teams, ppr, tep, starters, t1, t2] = r;
      if (!Array.isArray(t1) || !Array.isArray(t2) || !t1.length || !t2.length) { skippedUnpricedRows++; continue; }
      const field = base + (tep >= 2 ? '_tepp' : tep === 1 ? '_tep' : '');
      const s1 = t1.map(id => priced(id, field)), s2 = t2.map(id => priced(id, field));
      if (s1.some(x => !x) || s2.some(x => !x)) { skippedUnpricedRows++; continue; }
      rows.push({ date: String(doc.dates[d]).slice(0, 10), teams, ppr, tep, qbs, starters, s1, s2 });
    }
    return { doc, rows, skippedUnpricedRows };
  }
  const keyOf = a => a.type === 'pick' ? `k:${a.season}-${a.round}` : 'n:' + V.normalizeName(a.name);
  const formats = {};
  const cutoffs = ['2026-12-22', '2026-12-24', '2026-12-26'];
  const estimatorNames = ['unchangedKtc', 'runtimeUpperMiddle', 'lowerMiddle', 'midpointMedian', 'trimmed10', 'winsor10', 'cap200', 'shrinkZeroK10'];
  const estFns = {
    runtimeUpperMiddle: s => upperMiddle(s), lowerMiddle: s => lowerMiddle(s), midpointMedian: s => midpointMedian(s),
    trimmed10: s => trimmedMean(s, 0.1), winsor10: s => winsorMean(s, 0.1),
    cap200: s => clampVal(upperMiddle(s), 200), shrinkZeroK10: s => shrink(midpointMedian(s), s.length, 0, 10)
  };
  function metrics(rows, name) {
    const absPp = [], absCost = [], signed = [], dir = [];
    for (const r of rows) {
      const p = r.preds[name], y = r.o.y;
      if (!Number.isFinite(p) || !Number.isFinite(y)) continue;
      absPp.push(Math.abs(p - y)); signed.push(p - y);
      const obs = 1 + y / 100;
      if (obs > 0) absCost.push(Math.abs((1 + p / 100 - obs) / obs) * 100);
      if (Math.abs(y) > 0.5) dir.push(p !== 0 && Math.sign(p) === Math.sign(y));
    }
    return { n: absPp.length, medianAbsPremiumErrorPp: round(medianOf(absPp), 3), meanAbsPremiumErrorPp: round(absPp.length ? sum(absPp) / absPp.length : null, 3),
      medianAbsAcquisitionCostErrorPct: round(medianOf(absCost), 3), meanAbsAcquisitionCostErrorPct: round(absCost.length ? sum(absCost) / absCost.length : null, 3),
      medianSignedPremiumErrorPp: round(medianOf(signed), 3), decisiveActual: dir.length,
      directionHitPct: dir.length ? round(100 * dir.filter(Boolean).length / dir.length, 2) : null };
  }
  for (const qbs of [2, 1]) {
    const base = qbs === 2 ? 'sf' : 'oneQB';
    const { doc, rows, skippedUnpricedRows } = decode(qbs);
    const dates = rows.map(r => r.date).sort();
    const dateMin = dates[0], dateMax = dates[dates.length - 1];
    const comps = new Map(), observations = [];
    for (const r of rows) {
      const fmt = { teams: r.teams, qbs: r.qbs, ppr: r.ppr, tep: r.tep };
      for (const [ps, os] of [[r.s1, r.s2], [r.s2, r.s1]]) {
        for (const him of ps) {
          if (!ps.every(x => x.value <= him.value)) continue;
          const key = keyOf(him);
          if (!key || key === 'n:') continue;
          const prem = sandbox.marketPremium({ ps, os, him });
          if (!Number.isFinite(prem)) continue;
          if (!comps.has(key)) comps.set(key, []);
          comps.get(key).push({ date: r.date, him, fmt, prem });
        }
      }
      const all = [...r.s1.map(a => ({ a, side: 0 })), ...r.s2.map(a => ({ a, side: 1 }))];
      const max = Math.max(...all.map(x => x.a.value));
      const tops = all.filter(x => x.a.value === max);
      if (tops.length !== 1) continue;
      const top = tops[0], ps = top.side === 0 ? r.s1 : r.s2, os = top.side === 0 ? r.s2 : r.s1;
      const key = keyOf(top.a); if (!key || key === 'n:') continue;
      const y = sandbox.marketPremium({ ps, os, him: top.a });
      if (!Number.isFinite(y)) continue;
      observations.push({ date: r.date, key, type: top.a.type, pos: top.a.pos || 'Pick', name: top.a.name, value: top.a.value, y, fmt });
    }
    const out = {
      sourceFile: 'data/ktc-trades-' + base + '.json', sourceUpdated: doc.updated || null,
      sourceNote: 'Completed trades from the frozen KTC public trade feed; row values are priced on the 2026-12-30 KTC sheet (current snapshot), so this evaluates actual completed-trade terms, not historical trade-date KTC marks and not later KTC player values.',
      window: { from: dateMin, to: dateMax, days: dates.length ? Math.round((Date.parse(dateMax) - Date.parse(dateMin)) / 864e5) + 1 : 0 },
      totalRows: (doc.trades || []).length, decodedRows: rows.length, skippedUnpricedRows,
      headlinerObservations: observations.length,
      headlinerTypes: { players: observations.filter(o => o.type === 'player').length, picks: observations.filter(o => o.type === 'pick').length },
      cutoffs: {}
    };
    for (const cutoff of cutoffs) {
      const test = observations.filter(o => o.date >= cutoff);
      const evalRows = [];
      for (const o of test) {
        const pre = (comps.get(o.key) || []).filter(c => c.date < cutoff);
        const tiers = V.tradeFormatTiers(o.fmt);
        let selected = null;
        for (let i = 0; i < tiers.length; i++) {
          const pool = pre.filter(c => tiers[i].match(c.fmt));
          const need = i === tiers.length - 1 ? 5 : Math.max(5, 10);
          if (pool.length >= need) { selected = { like: tiers[i].label, level: i, fallback: i > 0, pool, thresholdUsed: need }; break; }
        }
        const prems = selected ? sortedNums(selected.pool.map(c => c.prem)) : [];
        const preds = { unchangedKtc: 0 };
        for (const name of estimatorNames) {
          if (name === 'unchangedKtc') continue;
          preds[name] = selected && prems.length ? estFns[name](prems) : 0;
        }
        evalRows.push({ o, preds, hasPool: !!selected, selected, prems, n: prems.length, fallback: !!(selected && selected.fallback) });
      }
      const readable = evalRows.filter(r => r.hasPool && r.n > 0);
      const estimatorsAll = {}, estimatorsReadable = {};
      for (const name of estimatorNames) { estimatorsAll[name] = metrics(evalRows, name); estimatorsReadable[name] = metrics(readable, name); }
      const covered = readable.map(r => {
        const s = r.prems, q25 = quantileSorted(s, 0.25), q75 = quantileSorted(s, 0.75), q10 = quantileSorted(s, 0.10), q90 = quantileSorted(s, 0.90);
        return { y: r.o.y, inIqr: r.o.y >= q25 && r.o.y <= q75, inP10P90: r.o.y >= q10 && r.o.y <= q90, widthIqr: q75 - q25, widthP10P90: q90 - q10 };
      });
      const bucketDefs = [
        { id: '< -50%', test: p => p < -50 }, { id: '-50..-10%', test: p => p >= -50 && p < -10 },
        { id: '-10..0%', test: p => p >= -10 && p < 0 }, { id: '0..10%', test: p => p >= 0 && p < 10 },
        { id: '10..25%', test: p => p >= 10 && p < 25 }, { id: '25..100%', test: p => p >= 25 && p < 100 },
        { id: '>= 100%', test: p => p >= 100 }
      ];
      const calibration = bucketDefs.map(b => {
        const rs = readable.filter(r => b.test(r.preds.runtimeUpperMiddle));
        const ys = rs.map(r => r.o.y), ps = rs.map(r => r.preds.runtimeUpperMiddle);
        const cost = rs.map(r => { const obs = 1 + r.o.y / 100; return obs > 0 ? Math.abs((1 + r.preds.runtimeUpperMiddle / 100 - obs) / obs) * 100 : null; }).filter(Number.isFinite);
        return { bucket: b.id, n: rs.length, meanPredictedPp: round(ps.length ? sum(ps) / ps.length : null, 2), medianActualPp: round(medianOf(ys), 2), medianAbsErrorPp: round(medianOf(rs.map(r => Math.abs(r.preds.runtimeUpperMiddle - r.o.y))), 3), medianAbsCostErrorPct: round(medianOf(cost), 3) };
      });
      const byType = { players: {}, picks: {} };
      for (const type of ['players', 'picks']) {
        const rs = evalRows.filter(r => (r.o.type === 'player' ? 'players' : 'picks') === type);
        for (const name of ['unchangedKtc', 'runtimeUpperMiddle']) byType[type][name] = metrics(rs, name);
      }
      out.cutoffs[cutoff] = {
        trainWindow: { from: dateMin, to: rows.filter(r => r.date < cutoff).map(r => r.date).sort().pop() || null },
        holdoutWindow: { from: cutoff, to: dateMax },
        trainTrades: rows.filter(r => r.date < cutoff).length, holdoutTrades: rows.filter(r => r.date >= cutoff).length,
        holdoutObservations: test.length, productionReadableObservations: readable.length,
        productionReadablePct: test.length ? round(100 * readable.length / test.length, 2) : null,
        poolSizeMedian: medianOf(readable.map(r => r.n)), fallbackTierObservations: readable.filter(r => r.fallback).length,
        estimatorsAllHoldout: estimatorsAll, estimatorsProductionReadable: estimatorsReadable, byType,
        uncertaintyCoverage: {
          n: covered.length,
          actualInPoolIqrPct: covered.length ? round(100 * covered.filter(x => x.inIqr).length / covered.length, 2) : null,
          actualInPoolP10P90Pct: covered.length ? round(100 * covered.filter(x => x.inP10P90).length / covered.length, 2) : null,
          medianPoolIqrWidthPp: round(medianOf(covered.map(x => x.widthIqr)), 2),
          medianPoolP10P90WidthPp: round(medianOf(covered.map(x => x.widthP10P90)), 2),
          note: 'Empirical pre-cutoff comparable-pool quantile coverage of the held-out actual acquisition premium; observed spread, not a confidence interval.'
        },
        calibrationRuntimeUpperMiddle: calibration
      };
    }
    formats[base] = out;
  }
  return {
    method: 'Chronological holdout on frozen KTC public completed trades. One unique highest-KTC headliner per trade; observed acquisition premium = production marketPremium formula (other side adjusted KTC / headliner side adjusted KTC - 1). Predictors use only comps dated strictly before each cutoff, with production tier thresholds (10/10/10/5) and same trade format codes; missing pre-cutoff pool falls back to unchanged KTC (premium 0). Evaluated on actual completed-trade terms, not later KTC player values.',
    cutoffs,
    formats
  };
}

/* ---------------- Market price versus acquisition utility illustration ---------------- */
function acquisitionIllustration(sandbox) {
  const proj = json('data/projections.json');
  const players = proj.players || {};
  function ppg(name) {
    for (const p of Object.values(players)) {
      if (p.name !== name) continue;
      const wk = Array.isArray(p.wp) ? p.wp.filter(v => Number.isFinite(v) && v > 0) : [];
      return wk.length ? round(sum(wk) / wk.length, 2) : null;
    }
    return null;
  }
  const allen = ppg('Josh Allen'), devito = ppg('Tommy DeVito'), rudolph = ppg('Mason Rudolph');
  const V = sandbox.Vault;
  const mk = (id, pos, val) => ({ id, name: id, pos, ppg: val, projected: true });
  const lineup = slots => V.seasonLineupDetail([mk('allen', 'QB', allen), mk('devito', 'QB', devito)], slots).total;
  const without = slots => V.seasonLineupDetail([mk('allen', 'QB', allen)], slots).total;
  const oneqb = { slots: ['QB'], withBoth: lineup(['QB']), withoutDevito: without(['QB']), marginalDevito: round(lineup(['QB']) - without(['QB']), 2) };
  const superflex = { slots: ['QB', 'SUPER_FLEX'], withBoth: lineup(['QB', 'SUPER_FLEX']), withoutDevito: without(['QB', 'SUPER_FLEX']), marginalDevito: round(lineup(['QB', 'SUPER_FLEX']) - without(['QB', 'SUPER_FLEX']), 2) };
  return {
    playerProjectedPpg: { JoshAllen: allen, TommyDeVito: devito, MasonRudolph: rudolph },
    source: 'data/projections.json (2026; mean of positive weekly projected points wp; checked-in frozen file)',
    syntheticRoster: 'QB Josh Allen and QB Tommy DeVito only. This is a controlled roster illustration, not a real league or recommendation.',
    legalLineupMarginal: { oneQB: oneqb, superflex: superflex },
    interpretation: 'Market premium is a ratio of what managers paid to KTC value. Acquisition utility is the legal-lineup or roster benefit of adding/holding an asset in a specific league format and roster. In a 1QB lineup, DeVito has zero marginal lineup production behind Allen while his raw premium is extreme; in Superflex the same player fills a second QB slot. Price and utility answer different questions and should not be substituted for each other.'
  };
}

async function main() {
  const inputs = {};
  for (const f of ['data/ktc-trades-oneQB.json', 'data/ktc-trades-sf.json', 'data/market-history/recent-oneQB.json', 'data/market-history/recent-sf.json', 'data/grade-values.json', 'data/ktc-values.json', 'data/history/players-oneQB.json', 'data/history/players-sf.json', 'data/market-history/comparables/2024.json', 'data/market-history/comparables/2025.json', 'data/market-history/comparables/2026.json', 'data/projections.json']) inputs[f] = { sha256_16: sha(f), bytes: fs.statSync(path.join(ROOT, f)).size };
  const sandbox = makeSandbox();
  const mainResult = await mainStudy();
  const comparables = comparablesHoldout();
  const playerHistory = await playerHistoryHoldout(sandbox);
  const acquisition = acquisitionIllustration(sandbox);
  const actualTradePrices = actualTradeHoldout(sandbox);

  const report = {
    schema: 'vault50-pricing-methods-v2',
    generatedAt: new Date().toISOString(),
    scope: 'Offline pricing methodology investigation using frozen checked-in public files. No network, no production pricing formula, grade weight, Vault Value or publisher change.',
    inputs,
    codeInputs: Object.fromEntries(['vault-core.js', 'market-data.js', 'pricing-provenance.js', 'trade-policy.js', 'scripts/build-grade-values.js'].map(f => [f, { sha256_16: sha(f), bytes: fs.statSync(path.join(ROOT, f)).size }])),
    definitions: {
      engine: 'market-data.js marketValue uses format tier ladder (12-team league context for these probes), threshold 10 for narrow tiers and 5 for broad QB fallback, marketQuantile(q=0.5) = sorted[Math.round(q*(n-1))] = upper-middle on even pools, MARKET_ADJ_CAP=Infinity, no risen filter, no 0.5pp suppression in the raw read.',
      publisher: 'scripts/build-grade-values.js uses same-TEP main pool when count>=10 else all main comps for QB format, sorted[Math.floor((n-1)/2)] = lower-middle, skips if current KTC >= 1.2*lower-middle trade-date KTC value, suppresses |premium|<0.5, rounds to 0.1pp.',
      estimators: 'lowerMiddle=sorted[floor((n-1)/2)]; upperMiddle=sorted[round((n-1)/2)]; midpointMedian=average of two middle for even n (same as linear q=.5); trimmed/winsor at 10%/20%; caps at 100/200/500pp; shrinkZeroK=(n*midpoint+k*0)/(n+k); shrinkPositionK=(n*midpoint+k*positionMedian)/(n+k).',
      acquisitionUtility: 'Acquisition utility is the roster-specific change in legal lineup/bench/future utility after adding or removing an asset; it is not the same as a market premium over KTC.'
    },
    formats: mainResult.formats,
    aggregate: mainResult.aggregate,
    extremeCases: mainResult.extremeDetails,
    comparablesHoldout: comparables,
    playerHistoryHoldout: playerHistory,
    actualTradePriceHoldout: actualTradePrices,
    acquisitionUtilityIllustration: acquisition,
    disclosureContract: {
      status: 'implemented additively in pricing-provenance.js, market-data.js read metadata, trade-policy.js priceAudit.provenance, Trade Calculator pricing disclosure and player-card disclosure; official pricing formulas, grading weights and Vault Values unchanged',
      fields: ['five separated concepts: reference market value, observed acquisition cost, market premium, package consolidation adjustment, roster-specific utility', 'estimator name and version', 'comparable population description, sample size, format tier label and fallback flag', 'KTC vs Sleeper comp counts', 'trade date range and as-of date', 'minimum/narrow thresholds', 'empirical uncertainty p25..p75, p10..p90 and observed range (not a confidence interval)', 'published grade vs runtime premium difference and reason list', 'unavailable reason when below threshold or runtime feed not loaded'],
      recommendedNextStep: 'If owners later approve a pricing revision, evaluate a disclosed publisher/runtime unified selector and a capped or shrunk fallback on longer chronological actual-trade and later-value holdouts before changing any official value. Keep official pricing unchanged until then.'
    },
    limitations: [
      'Comparable pools combine KTC feed rows priced at current KTC values with Sleeper rows priced at each trade date; this is a source/date mix, not a single-date panel.',
      'The comparables 2024/2025 files are bounded deterministic bottom-k samples, not the full archive; 2026 365-day outcomes are mostly immature; mixed rows have no published outcomes. No per-asset premium is stored there, so they test trade-date KTC gap persistence, not estimator variants.',
      'Player-price holdout horizons are only 22 or 30 days and cover only players still present in the frozen history; 2026-12-08 cutoff pools use trades before that date only. It is a short-horizon diagnostic, not a production promotion or predictive claim.',
      'Actual-trade-price holdout uses the frozen KTC trade feed window 2026-12-14..2026-12-30; all rows are priced on the 2026-12-30 KTC sheet, so chronological cutoffs separate trade-term dates but not historical KTC snapshots. It evaluates one unique highest-KTC headliner per trade against actual completed-trade terms, with production tier thresholds; it is descriptive, not a pricing promotion or predictive claim.',
      'Estimator comparisons use a 12-team, 1PPR league context for all six format sheets; other league sizes/PPR settings can select different pools.',
      'Acquisition-utility illustration uses checked-in 2026 weekly projections and a synthetic two-player roster; it is not a real team or recommendation.',
      'No network, raw archive, private archive, official formula, grade weight or Vault Values value was changed.'
    ]
  };

  const md = [];
  md.push('# Vault 5.0 offline pricing methodology investigation');
  md.push('');
  md.push('Generated: ' + report.generatedAt + '. Frozen checked-in public inputs only. No official pricing, grading weight or Vault Values change.');
  md.push('');
  md.push('## Scope and definitions');
  md.push('');
  md.push('- **Runtime engine:** ' + report.definitions.engine);
  md.push('- **Grade publisher:** ' + report.definitions.publisher);
  md.push('- **Estimators:** ' + report.definitions.estimators);
  md.push('');
  md.push('## Aggregate coverage and estimator comparison');
  md.push('');
  md.push('| Format | Valid reads | Fallback reads | Pool median | Mixed KTC/Sleeper | |premium|>200 |');
  md.push('|---|---:|---:|---:|---:|---:|');
  for (const [id, f] of Object.entries(mainResult.formats)) md.push(`| ${id} | ${f.validReads} | ${f.fallbackReads} | ${f.poolSize.median} | ${f.sourceMix.mixed} | ${f.premiumDistribution.absOver200} |`);
  md.push('');
  md.push('### Same-pool estimator differences versus runtime upper-middle');
  md.push('');
  md.push('| Estimator | Assets | Changed >0.5pp | Median abs diff (pp) | Median among changed (pp) | Max abs diff (pp) | Sign flips >0.5pp | |v|>200 |');
  md.push('|---|---:|---:|---:|---:|---:|---:|---:|');
  for (const [name, a] of Object.entries(mainResult.aggregate.estimatorComparison)) md.push(`| ${name} | ${a.assets} | ${a.changedOver0_5pp} | ${a.medianAbsDiffPp ?? '—'} | ${a.medianAbsDiffAmongChangedPp ?? '—'} | ${a.maxAbsDiffPp ?? '—'} | ${a.signFlipsOver0_5pp} | ${a.absOver200} |`);
  md.push('');
  md.push('### Median convention comparison (identical runtime pools)');
  md.push('');
  md.push('| Format | Even pools | Even pools differing | Lower vs upper changed >0.5pp | Midpoint vs upper changed >0.5pp | Lower vs midpoint changed >0.5pp |');
  md.push('|---|---:|---:|---:|---:|---:|');
  for (const [id, f] of Object.entries(mainResult.formats)) { const m = f.medianConventionComparison; md.push(`| ${id} | ${m.evenPoolAssets} | ${m.evenPoolsWhereConventionsDiffer} | ${m.lowerVsUpper.changedOver0_5pp} | ${m.midpointVsUpper.changedOver0_5pp} | ${m.midpointVsLower.changedOver0_5pp} |`); }
  md.push('');
  md.push('## Publisher/runtime disagreement');
  md.push('');
  md.push('Aggregate decomposition: `' + JSON.stringify(mainResult.aggregate.publisherRuntimeDecomposition) + '`.');
  md.push('');
  md.push(`Snapshot-consistent subset (published grade equals recomputed publisher rule within 0.1pp): ${mainResult.aggregate.publisherRuntimeDecomposition.snapshotConsistent.assets}/${mainResult.aggregate.publisherRuntimeDecomposition.publishedAssets} published assets. Among them, ${mainResult.aggregate.publisherRuntimeDecomposition.snapshotConsistent.differentPool} use a different pool than runtime, ${mainResult.aggregate.publisherRuntimeDecomposition.snapshotConsistent.runtimeUpperOver0_5} differ from runtime upper-middle >0.5pp, and ${mainResult.aggregate.publisherRuntimeDecomposition.snapshotConsistent.medianConventionDiffersOver0_5} have runtime upper vs lower differing >0.5pp. The remaining recomputation mismatches reflect frozen input drift between the grade file and newer market files (same-day updates), not a formula change.`);
  md.push('');
  md.push('| Format | Published | Same pool | Different pool | Upper vs published >0.5pp | Runtime lower on same pool >0.5pp | Publisher pool upper >0.5pp | Publisher rule match <=0.1pp | Published null (risen / suppressed / below min) |');
  md.push('|---|---:|---:|---:|---:|---:|---:|---:|---|');
  for (const [id, f] of Object.entries(mainResult.formats)) {
    const p = f.publisherRuntimeDecomposition;
    md.push(`| ${id} | ${p.publishedAssets} | ${p.samePoolAmongPublished} | ${p.differentPoolAmongPublished} | ${p.runtimeVsPublished.over0_5pp} | ${p.runtimeLowerOnSameRuntimePoolVsPublished.over0_5pp} | ${p.publisherPoolUpperVsPublished.over0_5pp} | ${p.publisherRuleRecomputedVsPublished.within0_1Pp} | ${p.publishedNullReasons.publisherRisen} / ${p.publishedNullReasons.suppressedAbsLt0_5} / ${p.publishedNullReasons.publisherPoolBelowMin} |`);
  }
  md.push('');
  md.push('The decomposition separates pool selection, median convention, risen/suppression filters and snapshot drift. Per-format absolute-difference medians and maxima are in the JSON receipt.');
  md.push('');
  md.push('## Sample-size, league-size, scoring and TE-premium matching');
  md.push('');
  md.push('| Config | Valid reads | Fallback reads | Changed >0.5pp vs production | Sign flips | |v|>200 |');
  md.push('|---|---:|---:|---:|---:|---:|');
  for (const [name, a] of Object.entries(mainResult.aggregate.thresholdSensitivity)) md.push(`| ${name} | ${a.validReads} | ${a.fallbackReads} | ${a.changedOver0_5pp} | ${a.signFlipsOver0_5pp} | ${a.absOver200} |`);
  md.push('');
  md.push('TE matching totals: ' + JSON.stringify(mainResult.aggregate.teMatching));
  md.push('');
  md.push('## DeVito and Mason Rudolph extremes');
  md.push('');
  for (const [key, byFmt] of Object.entries(mainResult.extremeDetails)) {
    md.push('### ' + key);
    md.push('');
    for (const [id, d] of Object.entries(byFmt)) {
      md.push(`- **${id}**: pool n=${d.runtimePoolN} (${d.ktcComps} KTC/${d.sleeperComps} Sleeper, ${d.source}), ${d.runtimeLike}, ${d.dateRange[0]}..${d.dateRange[1]}, current KTC ${d.nowValue}, runtime upper-middle ${d.runtimeUpperMiddle}% / lower-middle ${d.runtimeLowerMiddle}% / midpoint ${d.runtimeMidpoint}% / trimmed10 ${d.runtimeTrimmed10}% / winsor10 ${d.runtimeWinsor10}% / cap200 ${d.cap200}%; published grade ${d.publishedGrade}; publisher pool n=${d.publisherPoolN} (same=${d.publisherPoolSame}) lower-raw ${d.publisherPoolLowerRaw}% rule=${d.publisherRule} risen=${d.publisherRisen}; same-TEP comps runtime ${d.runtimeSameTepComps}/${d.runtimePoolN}, publisher ${d.publisherSameTepComps}/${d.publisherPoolN}; range ${d.poolPremiumSorted[0]}%..${d.poolPremiumSorted[d.poolPremiumSorted.length - 1]}%.`);
    }
    const d = byFmt.oneQB;
    if (d) {
      md.push('');
      md.push('**Actual `oneQB` pool used for the extreme:**');
      md.push('');
      md.push('| Date | Source | Shape | Him KTC | Other side | Premium % |');
      md.push('|---|---|---|---:|---:|---:|');
      for (const c of d.runtimePoolComps) md.push(`| ${c.date} | ${c.src} | ${c.shape} | ${c.him} | ${c.otherTotal} | ${c.premium} |`);
    }
    md.push('');
  }
  md.push('These extremes are small low-KTC-denominator QB pools where traded returns include draft picks or higher-valued pieces. The raw ratio `(other/him - 1)*100` is unbounded; the median of a dozen mixed-source comps moves with one comp and with even/odd parity. DeVito `oneQB` has 12 comps (1 KTC + 11 Sleeper, 2026-11-24..2026-12-24) and moves from 562.5% (lower-middle) to 758% (upper-middle) to 660.25% (midpoint); the `oneQB_tep`/`oneQB_tepp` sheets reuse the same broad 12-comp pool because same-TEP comps are below the narrow threshold (published 562.5%). Mason Rudolph `oneQB` has 10 Sleeper comps (2026-11-25..2026-12-07); its lower-middle is 362.5% and upper-middle 393.69%. Full per-comp evidence for every format is in the JSON receipt.');
  md.push('');
  md.push('## Held-out completed trades (frozen comparables)');
  md.push('');
  md.push('| Year | Player-only priced rows | Horizon | Observed | Mean abs initial-gap error (pp) | Mean abs zero-gap error (pp) | Favorite held % | Reversed % |');
  md.push('|---|---:|---:|---:|---:|---:|---:|---:|');
  for (const [year, y] of Object.entries(comparables.years)) for (const h of y.horizons) md.push(`| ${year} | ${y.playerOnlyPricedRows} | ${h.horizon}d | ${h.observed} | ${h.meanAbsInitialGapErrorPp ?? '—'} | ${h.meanAbsZeroGapErrorPp ?? '—'} | ${h.favoriteHeldPct ?? '—'} | ${h.favoriteReversedPct ?? '—'} |`);
  md.push('');
  md.push('Chronological gap-shrinkage fit: ' + JSON.stringify(comparables.lambdaHoldout));
  md.push('');
  md.push('## Short-horizon player-price holdout');
  md.push('');
  md.push('| Cutoff | Format | Pools | Full outcomes | Missing future | Estimator | Median abs % error | Mean abs % error | Directional hit % |');
  md.push('|---|---|---:|---:|---:|---|---:|---:|---:|');
  for (const [cut, c] of Object.entries(playerHistory.cutoffs)) for (const [fmt, f] of Object.entries(c.formats)) for (const [name, m] of Object.entries(f.estimators)) md.push(`| ${cut} | ${fmt} | ${f.assetsWithCutoffPool} | ${f.assetsWithFullOutcome} | ${f.missingFutureQuote} | ${name} | ${m.medianAbsPctError ?? '—'} | ${m.meanAbsPctError ?? '—'} | ${m.directionalHitRatePct ?? '—'} |`);
  md.push('');
  md.push('## Held-out actual completed-trade acquisition prices');
  md.push('');
  md.push(actualTradePrices.method);
  md.push('');
  md.push('Primary chronological split: cutoff 2026-12-24 (train 2026-12-14..2026-12-23; holdout 2026-12-24..2026-12-30). Actual acquisition premium comes from completed trade terms, not later KTC player values. Missing pre-cutoff pools fall back to unchanged KTC (0% premium) in the all-holdout rows; production-readable rows use the identical pre-cutoff pool across estimators.');
  md.push('');
  for (const fmt of ['sf', 'oneQB']) {
    const f = actualTradePrices.formats[fmt], c = f.cutoffs['2026-12-24'];
    md.push(`### ${fmt} — primary cutoff 2026-12-24`);
    md.push('');
    md.push(`Feed window ${f.window.from}..${f.window.to} (${f.window.days}d); decoded ${f.decodedRows}/${f.totalRows} trades, ${f.headlinerObservations} unique headliners (${f.headlinerTypes.players} players, ${f.headlinerTypes.picks} picks); train ${c.trainTrades} / holdout ${c.holdoutTrades} trades; holdout headliners ${c.holdoutObservations}; production-readable ${c.productionReadableObservations} (${c.productionReadablePct}%); median pool n ${c.poolSizeMedian}; fallback-tier reads ${c.fallbackTierObservations}.`);
    md.push('');
    md.push('| Population | Estimator | n | Median abs premium error (pp) | Mean abs premium error (pp) | Median abs acquisition-cost error (%) | Direction hit % |');
    md.push('|---|---|---:|---:|---:|---:|---:|');
    for (const [popLabel, key] of [['all holdout (KTC fallback when unreadable)', 'estimatorsAllHoldout'], ['production-readable pre-cutoff pool', 'estimatorsProductionReadable']]) {
      for (const [name, m] of Object.entries(c[key])) md.push(`| ${popLabel} | ${name} | ${m.n} | ${m.medianAbsPremiumErrorPp ?? '—'} | ${m.meanAbsPremiumErrorPp ?? '—'} | ${m.medianAbsAcquisitionCostErrorPct ?? '—'} | ${m.directionHitPct ?? '—'} |`);
    }
    md.push('');
    const u = c.uncertaintyCoverage;
    md.push(`Pre-cutoff pool empirical uncertainty: actual held-out premium inside p25..p75 ${u.actualInPoolIqrPct}% (median width ${u.medianPoolIqrWidthPp}pp); inside p10..p90 ${u.actualInPoolP10P90Pct}% (median width ${u.medianPoolP10P90WidthPp}pp). Observed spread, not a confidence interval.`);
    md.push('');
    md.push('| Predicted premium bucket (runtime upper-middle) | n | Mean predicted (pp) | Median actual (pp) | Median abs error (pp) | Median abs cost error (%) |');
    md.push('|---|---:|---:|---:|---:|---:|');
    for (const b of c.calibrationRuntimeUpperMiddle) md.push(`| ${b.bucket} | ${b.n} | ${b.meanPredictedPp ?? '—'} | ${b.medianActualPp ?? '—'} | ${b.medianAbsErrorPp ?? '—'} | ${b.medianAbsCostErrorPct ?? '—'} |`);
    md.push('');
  }
  md.push('### Chronological cutoff sensitivity (actual trade prices)');
  md.push('');
  md.push('| Format | Cutoff | Holdout headliners | Readable % | Estimator | All-holdout median abs error (pp) | Readable-pool median abs error (pp) | All-holdout median abs cost error (%) |');
  md.push('|---|---|---:|---:|---|---:|---:|---:|');
  for (const fmt of ['sf', 'oneQB']) for (const [cut, c] of Object.entries(actualTradePrices.formats[fmt].cutoffs)) for (const name of ['unchangedKtc', 'runtimeUpperMiddle', 'lowerMiddle', 'midpointMedian', 'shrinkZeroK10']) {
    const a = c.estimatorsAllHoldout[name], r = c.estimatorsProductionReadable[name];
    md.push(`| ${fmt} | ${cut} | ${c.holdoutObservations} | ${c.productionReadablePct} | ${name} | ${a.medianAbsPremiumErrorPp} | ${r.medianAbsPremiumErrorPp} | ${a.medianAbsAcquisitionCostErrorPct} |`);
  }
  md.push('');
  md.push('## Market pricing versus acquisition utility');
  md.push('');
  md.push(JSON.stringify(acquisition, null, 2));
  md.push('');
  md.push('## Findings');
  md.push('');
  const est = mainResult.aggregate.estimatorComparison;
  const pdec = mainResult.aggregate.publisherRuntimeDecomposition;
  md.push(`- Production runtime and publisher use different selectors and medians. On 1,950 identical pools, lower-middle changes ${est.lowerMiddle.changedOver0_5pp} assets (>0.5pp, ${est.lowerMiddle.signFlipsOver0_5pp} sign flips) and midpoint changes ${est.midpointMedian.changedOver0_5pp} (${est.midpointMedian.signFlipsOver0_5pp} sign flips) versus runtime upper-middle. Publisher/runtime: ${pdec.publishedAssets} published assets, ${pdec.samePoolAmongPublished} same pool and ${pdec.differentPoolAmongPublished} different pool; median convention differs >0.5pp on ${pdec.medianConventionDiffersOver0_5ppAmongPublished} published assets; ${pdec.publishedNullWithRuntimeRead} published-null assets still have a runtime read. The publisher also applies a risen filter and a 0.5pp suppression.`);
  md.push(`- The DeVito/Rudolph extremes are reproducible small-pool ratio artefacts, not data errors. They are sensitive to comp mix, parity, cap/shrinkage and pool thresholds. DeVito oneQB: lower-middle 562.5%, upper-middle 758%, midpoint 660.25%, cap200 200%; Rudolph oneQB: lower-middle 362.5%, upper-middle 393.69%, midpoint 378.08%, cap200 200%.`);
  md.push(`- Robust estimators reduce tail extremes but change many ordinary assets: trimmed10 changes ${est.trimmed10.changedOver0_5pp}/1,950 assets, winsor10 ${est.winsor10.changedOver0_5pp}, shrinkZeroK10 ${est.shrinkZeroK10.changedOver0_5pp}, while cap200 changes only ${est.cap200.changedOver0_5pp} and removes all >200% tails. None is promoted here. Shrinking toward zero or position reduces small-sample uncertainty but biases genuine premiums, and cap200 leaves the bulk of the distribution unchanged while limiting the tail.`);
  const c8 = playerHistory.cutoffs['2026-12-08'].formats, c11 = playerHistory.cutoffs['2026-11-30'].formats;
  md.push(`- Held-out completed trades show initial KTC gap is informative but not perfectly persistent (2024→2025 90d fit lambda ${comparables.lambdaHoldout['90d'].train2024.lambda}; 365d lambda ${comparables.lambdaHoldout['365d'].train2024.lambda}). In the short-horizon player-price holdout (2026-12-08 cutoff, 22d), unchanged KTC has median absolute error ${c8.sf.estimators.unchangedKtc.medianAbsPctError}% (sf) / ${c8.oneQB.estimators.unchangedKtc.medianAbsPctError}% (oneQB), while runtime upper-middle is ${c8.sf.estimators.upperMiddle.medianAbsPctError}% / ${c8.oneQB.estimators.upperMiddle.medianAbsPctError}% and shrinkZeroK10 is ${c8.sf.estimators.shrinkZeroK10.medianAbsPctError}% / ${c8.oneQB.estimators.shrinkZeroK10.medianAbsPctError}%. This is a diagnostic only: KTC marks are not team outcomes, the horizon is short, and every premium-adjusted estimator is worse than unchanged KTC at predicting later KTC in this sample.`);
  md.push('- Market price answers "what did managers pay relative to KTC?" Acquisition utility answers "what does this asset add to this roster and format?". A high market premium can coexist with zero legal-lineup marginal (DeVito behind Josh Allen in 1QB) and positive marginal in Superflex.');
  const ap24 = actualTradePrices.formats;
  md.push(`- Held-out actual completed-trade prices (primary cutoff 2026-12-24, frozen KTC feed): on the production-readable pre-cutoff pool, runtime upper-middle median absolute premium error is ${ap24.sf.cutoffs['2026-12-24'].estimatorsProductionReadable.runtimeUpperMiddle.medianAbsPremiumErrorPp}pp (sf, n=${ap24.sf.cutoffs['2026-12-24'].estimatorsProductionReadable.runtimeUpperMiddle.n}) and ${ap24.oneQB.cutoffs['2026-12-24'].estimatorsProductionReadable.runtimeUpperMiddle.medianAbsPremiumErrorPp}pp (oneQB, n=${ap24.oneQB.cutoffs['2026-12-24'].estimatorsProductionReadable.runtimeUpperMiddle.n}); unchanged KTC is ${ap24.sf.cutoffs['2026-12-24'].estimatorsProductionReadable.unchangedKtc.medianAbsPremiumErrorPp}pp / ${ap24.oneQB.cutoffs['2026-12-24'].estimatorsProductionReadable.unchangedKtc.medianAbsPremiumErrorPp}pp on the identical pools and ${ap24.sf.cutoffs['2026-12-24'].estimatorsAllHoldout.unchangedKtc.medianAbsPremiumErrorPp}pp / ${ap24.oneQB.cutoffs['2026-12-24'].estimatorsAllHoldout.unchangedKtc.medianAbsPremiumErrorPp}pp across all held-out headliners. Actual-trade terms are noisy and this feed window is only 17 days; no estimator is promoted.`);
  md.push('');
  md.push('## Implemented additive disclosure contract');
  md.push('');
  md.push('- Implemented in `pricing-provenance.js` and attached to `trade-policy.js` `priceAudit.provenance`, Trade Calculator pricing disclosure (`trade.html` + `trade-price-audit-ui.js`) and player-card market disclosure (`player-card.js`). Runtime read metadata is additive in `market-data.js`; official formulas, grading weights and Vault Values are unchanged.');
  md.push('- Disclosed: five separated pricing concepts, estimator/version, comparable population description, sample n, format tier/fallback, source mix, date window/as-of, thresholds, empirical uncertainty spread, published-vs-runtime difference and reasons, and unavailable reason when below threshold or runtime feed is not loaded.');
  md.push('- Do not change official pricing, grading weights or Vault Values without explicit approval. A future revision should be evaluated on a longer chronological actual-trade and later-value holdout and disclosed as a separate version.');
  md.push('');
  md.push('## Limitations');
  md.push('');
  for (const l of report.limitations) md.push('- ' + l);
  md.push('');
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, 'pricing-methods.json'), JSON.stringify(report, null, 2) + '\n');
  fs.writeFileSync(path.join(OUT, 'pricing-methods.md'), md.join('\n'));
  console.log(JSON.stringify({
    formats: Object.keys(mainResult.formats),
    aggregateEstimatorKeys: Object.keys(mainResult.aggregate.estimatorComparison).length,
    devito: Object.fromEntries(Object.entries(mainResult.extremeDetails['n:tommy devito']).map(([k, v]) => [k, { n: v.runtimePoolN, upper: v.runtimeUpperMiddle, lower: v.runtimeLowerMiddle, pub: v.publishedGrade, pubPoolN: v.publisherPoolN, pubRule: v.publisherRule }])),
    rudolph: Object.fromEntries(Object.entries(mainResult.extremeDetails['n:mason rudolph']).map(([k, v]) => [k, { n: v.runtimePoolN, upper: v.runtimeUpperMiddle, lower: v.runtimeLowerMiddle, pub: v.publishedGrade, pubPoolN: v.publisherPoolN, pubRule: v.publisherRule }])),
    holdoutCutoffs: Object.keys(playerHistory.cutoffs),
    comparablesYears: Object.keys(comparables.years)
  }, null, 2));
}
main().catch(e => { console.error(e); process.exit(1); });
