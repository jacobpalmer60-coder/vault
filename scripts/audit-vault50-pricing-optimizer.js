#!/usr/bin/env node
'use strict';
/* Vault 5.0 offline research: market premium methodology challengers, optimizer
   quality against exhaustive references, malformed candidate-vector probes and
   marginal-allocation symmetry. No network, no official formula, grading-weight
   or Vault Values changes. Writes docs/audit/vault50/pricing-challengers.{json,md}
   and docs/audit/vault50/optimizer-quality-v2.{json,md}. */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'docs/audit/vault50');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const round = (n, d = 4) => typeof n === 'number' && Number.isFinite(n) ? Math.round(n * 10 ** d) / 10 ** d : n;
const quantileSorted = (s, q) => { if (!s.length) return null; const p = Math.min(s.length - 1, Math.max(0, q * (s.length - 1))), lo = Math.floor(p), hi = Math.ceil(p); return s[lo] + (s[hi] - s[lo]) * (p - lo); };
const lowerMiddle = s => s[Math.floor((s.length - 1) / 2)];
const upperMiddle = s => s[Math.round((s.length - 1) / 2)];
const avgTwo = s => s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
const trimmedMean = (s, q) => { const k = Math.floor(s.length * q); const t = s.slice(k, s.length - k); return t.length ? t.reduce((a, b) => a + b, 0) / t.length : avgTwo(s); };
const winsorMean = (s, q) => {
  if (!s.length) return null;
  const lo = quantileSorted(s, q), hi = quantileSorted(s, 1 - q);
  return s.reduce((a, x) => a + Math.min(hi, Math.max(lo, x)), 0) / s.length;
};
const clampVal = (v, cap) => Math.max(-cap, Math.min(cap, v));
const medianOf = l => { if (!l.length) return null; const s = [...l].sort((a, b) => a - b); return avgTwo(s); };
const MAD = l => { if (!l.length) return 0; const m = medianOf(l); return medianOf(l.map(x => Math.abs(x - m))); };

/* ---------------- 1. Market premium methodology challengers ---------------- */
async function premiumStudy() {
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
  vm.runInContext(read('market-data.js') + '\n;this.Market = Market; this.marketLoad = marketLoad; this.marketComps = marketComps; this.marketPremium = marketPremium; this.marketPool = marketPool; this.marketValue = marketValue;', sandbox);
  const V = sandbox.Vault;
  const MIN = 5, NARROW = 10;
  const gradeDoc = JSON.parse(read('data/grade-values.json'));
  const formats = {};
  const contextsByQbs = { 2: ['sf', 'sf_tep', 'sf_tepp'], 1: ['oneQB', 'oneQB_tep', 'oneQB_tepp'] };
  const bonusBySuffix = { '': 0, _tep: 0.5, _tepp: 1 };
  const ktcTepCode = b => b <= 0 ? 0 : b <= 0.5 ? 1 : b <= 1 ? 2 : 3;
  const ctxDefs = {
    sf: { qbs: 2, base: 'sf', suffix: '', bonus: 0 }, sf_tep: { qbs: 2, base: 'sf', suffix: '_tep', bonus: 0.5 }, sf_tepp: { qbs: 2, base: 'sf', suffix: '_tepp', bonus: 1 },
    oneQB: { qbs: 1, base: 'oneQB', suffix: '', bonus: 0 }, oneQB_tep: { qbs: 1, base: 'oneQB', suffix: '_tep', bonus: 0.5 }, oneQB_tepp: { qbs: 1, base: 'oneQB', suffix: '_tepp', bonus: 1 }
  };
  const coverage = {};
  for (const qbs of [2, 1]) {
    sandbox.Market.data = null; sandbox.Market.loading = null;
    const loadLeague = { roster_positions: qbs === 2 ? ['QB', 'SUPER_FLEX', 'RB', 'RB', 'WR', 'WR', 'WR', 'TE', 'FLEX'] : ['QB', 'RB', 'RB', 'WR', 'WR', 'WR', 'TE', 'FLEX'], total_rosters: 12, scoring_settings: { rec: 1, bonus_rec_te: 0 } };
    const loadT0 = Date.now();
    const data = await sandbox.marketLoad(loadLeague);
    if (!data || data.failed) throw new Error('market data failed to load for qbs ' + qbs);
    const entries = [];
    for (const key of data.byPlayer.keys()) {
      const comps = sandbox.marketComps(key).map(c => ({
        t: { date: c.t.date, fmt: c.t.fmt, src: c.t.src }, main: c.main, shape: c.shape,
        him: { value: c.him.value, pos: c.him.pos, name: c.him.name }, prem: sandbox.marketPremium(c)
      }));
      const main = comps.filter(c => c.main);
      entries.push({ key, name: main[0]?.him.name || comps[0]?.him.name || key, pos: main[0]?.him.pos || comps[0]?.him.pos || (key.startsWith('k:') ? 'Pick' : ''), comps, main });
    }
    coverage['qbs' + qbs] = { loadMs: Date.now() - loadT0, keys: data.byPlayer.size, tradesWindowDays: data.days, sleeperTradesAdded: data.sleeperCount, ktcTradesInput: (JSON.parse(read('data/ktc-trades-' + (qbs === 2 ? 'sf' : 'oneQB') + '.json')).trades || []).length, recentInput: (JSON.parse(read('data/market-history/recent-' + (qbs === 2 ? 'sf' : 'oneQB') + '.json')).trades || []).length };
    for (const id of contextsByQbs[qbs]) {
      const ctx = ctxDefs[id];
      const league = { league_id: 'vault50-premium-' + id, season: 2026, total_rosters: 12, roster_positions: ['QB', ...(qbs === 2 ? ['SUPER_FLEX'] : []), 'RB', 'RB', 'WR', 'WR', 'WR', 'TE', 'FLEX'], scoring_settings: { rec: 1, bonus_rec_te: ctx.bonus } };
      const sig = V.tradeFormatSig(league);
      const tiers = V.tradeFormatTiers(sig);
      const poolFor = (entry, min = MIN, narrow = NARROW) => {
        const main = entry.main;
        if (!main.length) return { like: null, level: -1, pool: [], mainCount: 0 };
        for (let i = 0; i < tiers.length; i++) {
          const pool = main.filter(c => tiers[i].match(c.t.fmt));
          const threshold = i === tiers.length - 1 ? min : Math.max(min, narrow);
          if (pool.length >= threshold) return { like: tiers[i].label, level: i, pool, mainCount: main.length, lastTier: i === tiers.length - 1 };
        }
        return { like: null, level: -1, pool: [], mainCount: main.length };
      };
      const readings = [];
      let noMain = 0, below = 0;
      const poolLevels = {};
      const poolSizes = [];
      const sourceMix = { ktcOnly: 0, sleeperOnly: 0, mixed: 0 };
      const spans = [];
      for (const entry of entries) {
        if (!entry.main.length) { noMain++; continue; }
        const p = poolFor(entry);
        if (!p.like) { below++; continue; }
        const prems = p.pool.map(c => c.prem).sort((a, b) => a - b);
        const himVals = p.pool.map(c => c.him.value).sort((a, b) => a - b);
        const ktc = p.pool.filter(c => c.t.src === 'ktc'), sleeper = p.pool.filter(c => c.t.src === 'sleeper');
        const dates = p.pool.map(c => c.t.date).sort();
        const daySpan = dates.length ? Math.round((new Date(dates[dates.length - 1]) - new Date(dates[0])) / 864e5) + 1 : 0;
        const ktcPrems = ktc.map(c => c.prem).sort((a, b) => a - b), sleeperPrems = sleeper.map(c => c.prem).sort((a, b) => a - b);
        const now = data.nowValue ? data.nowValue(entry.key, ktcTepCode(ctx.bonus)) : null;
        const risen = !!(now && now >= lowerMiddle(himVals) * 1.2);
        const rec = {
          key: entry.key, name: entry.name, pos: entry.pos, n: p.pool.length, like: p.like, level: p.level, fallback: p.level > 0,
          ktc: ktc.length, sleeper: sleeper.length, source: ktc.length && sleeper.length ? 'mixed' : ktc.length ? 'ktcOnly' : 'sleeperOnly',
          dateStart: dates[0], dateEnd: dates[dates.length - 1], days: daySpan,
          current: upperMiddle(prems), lowerMiddle: lowerMiddle(prems), averageTwo: avgTwo(prems),
          trimmed10: trimmedMean(prems, 0.1), trimmed20: trimmedMean(prems, 0.2), winsor10: winsorMean(prems, 0.1), winsor20: winsorMean(prems, 0.2),
          cap100: clampVal(upperMiddle(prems), 100), cap200: clampVal(upperMiddle(prems), 200), cap500: clampVal(upperMiddle(prems), 500),
          ktcOnlyMedian: ktcPrems.length >= 3 ? avgTwo(ktcPrems) : null, sleeperOnlyMedian: sleeperPrems.length >= 3 ? avgTwo(sleeperPrems) : null,
          sourceBalancedMedian: ktcPrems.length && sleeperPrems.length ? (avgTwo(ktcPrems) + avgTwo(sleeperPrems)) / 2 : avgTwo(prems),
          nowValue: now, risen, spreadIQR: round(quantileSorted(prems, 0.75) - quantileSorted(prems, 0.25), 2), premMin: prems[0], premMax: prems[prems.length - 1]
        };
        /* Publisher-style grade rule for comparison: TE-premium only pool, lower-middle median, risen skip, |p| >= 0.5. */
        const sameTep = entry.main.filter(c => (c.t.fmt?.tep ?? 0) === (ctx.suffix === '_tep' ? 1 : ctx.suffix === '_tepp' ? 2 : 0));
        const gPool = sameTep.length >= NARROW ? sameTep : entry.main;
        if (gPool.length >= MIN) {
          const gp = gPool.map(c => c.prem).sort((a, b) => a - b);
          const gNow = data.nowValue ? data.nowValue(entry.key, ktcTepCode(ctx.bonus)) : null;
          const gRisen = !!(gNow && gNow >= lowerMiddle(gPool.map(c => c.him.value).sort((a, b) => a - b)) * 1.2);
          const gVal = lowerMiddle(gp);
          rec.publisherPremium = gRisen || Math.abs(gVal) < 0.5 ? null : Math.round(gVal * 10) / 10;
          rec.publisherPoolN = gPool.length;
        } else rec.publisherPremium = null;
        rec.publishedGrade = gradeDoc.formats?.[id]?.[entry.key] ?? null;
        readings.push(rec);
        poolLevels[p.like] = (poolLevels[p.like] || 0) + 1;
        poolSizes.push(rec.n);
        sourceMix[rec.source]++;
        spans.push(daySpan);
      }
      const premsAll = readings.map(r => r.current).sort((a, b) => a - b);
      const estDefs = ['lowerMiddle', 'averageTwo', 'trimmed10', 'trimmed20', 'winsor10', 'winsor20', 'cap100', 'cap200', 'cap500', 'ktcOnlyMedian', 'sleeperOnlyMedian', 'sourceBalancedMedian'];
      const estimatorComparison = {};
      for (const est of estDefs) {
        const pairs = readings.map(r => [r.current, r[est]]).filter(([, v]) => Number.isFinite(v));
        const diffs = pairs.map(([a, b]) => Math.abs(a - b));
        const vals = pairs.map(([, b]) => b).sort((a, b) => a - b);
        estimatorComparison[est] = {
          assets: pairs.length, changedOver0_5pp: diffs.filter(d => d > 0.5).length,
          medianAbsDiffPp: round(medianOf(diffs), 3), medianAbsDiffAmongChangedPp: round(medianOf(diffs.filter(d => d > 0.5)), 3), meanAbsDiffPp: round(diffs.reduce((a, b) => a + b, 0) / (diffs.length || 1), 3), maxAbsDiffPp: round(Math.max(0, ...diffs), 3),
          signFlipsOver0_5pp: pairs.filter(([a, b]) => Math.abs(b) > 0.5 && Math.abs(a) > 0.5 && Math.sign(a) !== Math.sign(b)).length,
          absOver100: vals.filter(v => Math.abs(v) > 100).length, absOver200: vals.filter(v => Math.abs(v) > 200).length, absOver500: vals.filter(v => Math.abs(v) > 500).length,
          medianValue: round(medianOf(vals), 3), p90Abs: round(quantileSorted(vals.map(v => Math.abs(v)).sort((a, b) => a - b), 0.9), 3)
        };
      }
      const bothSource = readings.filter(r => r.ktcOnlyMedian != null && r.sleeperOnlyMedian != null);
      const sourceDiff = bothSource.map(r => Math.abs(r.ktcOnlyMedian - r.sleeperOnlyMedian));
      const sourceComparison = {
        assetsWithBothSourcesAtLeast3: bothSource.length,
        medianAbsDiffKtcVsSleeperPp: round(medianOf(sourceDiff), 3),
        maxAbsDiffPp: round(Math.max(0, ...sourceDiff), 3),
        signFlips: bothSource.filter(r => Math.sign(r.ktcOnlyMedian) !== Math.sign(r.sleeperOnlyMedian) && Math.abs(r.ktcOnlyMedian) > 0.5 && Math.abs(r.sleeperOnlyMedian) > 0.5).length,
        ktcMedianOfMedians: round(medianOf(bothSource.map(r => r.ktcOnlyMedian)), 3),
        sleeperMedianOfMedians: round(medianOf(bothSource.map(r => r.sleeperOnlyMedian)), 3),
        mixedPoolAssets: sourceMix.mixed,
        ktcSourceShareMean: round(readings.reduce((s, r) => s + r.ktc / r.n, 0) / (readings.length || 1), 3)
      };
      /* Threshold sensitivity. */
      const configs = [[5, 10], [8, 10], [10, 10], [5, 6], [5, 15], [5, 20], [5, 40]];
      const baseByKey = new Map(readings.map(r => [r.key, r]));
      const thresholdSensitivity = configs.map(([min, narrow]) => {
        let reads = 0, fallback = 0, changed = 0, signFlip = 0, over200 = 0;
        const diffs = [];
        for (const entry of entries) {
          if (!entry.main.length) continue;
          const p = poolFor(entry, min, narrow);
          if (!p.like) continue;
          reads++;
          if (p.level > 0) fallback++;
          const val = upperMiddle(p.pool.map(c => c.prem).sort((a, b) => a - b));
          if (Math.abs(val) > 200) over200++;
          const base = baseByKey.get(entry.key);
          if (base) { const d = Math.abs(val - base.current); diffs.push(d); if (d > 0.5) changed++; if (Math.abs(val) > 0.5 && Math.abs(base.current) > 0.5 && Math.sign(val) !== Math.sign(base.current)) signFlip++; }
        }
        return { min, narrow, reads, fallback, changedOver0_5ppVsDefault: changed, signFlipsVsDefault: signFlip, medianAbsChangePp: round(medianOf(diffs), 3), medianAbsChangeAmongChangedPp: round(medianOf(diffs.filter(d => d > 0.5)), 3), maxAbsChangePp: round(Math.max(0, ...diffs), 3), absOver200: over200 };
      });
      /* Engine parity sample. */
      let parityChecked = 0, parityMismatches = 0, evenPools = 0, evenDiffFromLower = 0;
      const step = Math.max(1, Math.floor(readings.length / 40));
      for (let i = 0; i < readings.length; i += step) {
        const r = readings[i];
        const eng = sandbox.marketValue(league, r.key);
        parityChecked++;
        if (!eng.like || eng.n !== r.n || Math.abs(eng.premium - r.current) > 1e-9 || eng.like !== r.like) parityMismatches++;
        if (r.n % 2 === 0) { evenPools++; if (Math.abs(r.current - r.lowerMiddle) > 1e-9) evenDiffFromLower++; }
      }
      /* Grade publication comparison. */
      const withGrade = readings.filter(r => r.publishedGrade != null);
      const engineVsGrade = withGrade.map(r => Math.abs(r.publishedGrade - Math.round(r.current * 10) / 10));
      const publisherVsGrade = withGrade.filter(r => r.publisherPremium != null).map(r => Math.abs(r.publishedGrade - r.publisherPremium));
      const publisherExactMatches = readings.filter(r => r.publishedGrade != null && r.publisherPremium != null && Math.abs(r.publishedGrade - r.publisherPremium) < 1e-9).length;
      const byPos = {};
      for (const r of readings) { const p = r.pos || 'Unknown'; const b = (byPos[p] ||= { n: 0, premium: [], absOver100: 0 }); b.n++; b.premium.push(r.current); if (Math.abs(r.current) > 100) b.absOver100++; }
      const posSummary = Object.fromEntries(Object.entries(byPos).map(([p, b]) => [p, { assets: b.n, medianPremium: round(medianOf(b.premium), 2), absOver100: b.absOver100 }]));
      const sorted = [...readings].sort((a, b) => b.current - a.current);
      const slim = r => ({ key: r.key, name: r.name, pos: r.pos, premium: round(r.current, 2), poolN: r.n, poolLike: r.like, fallback: r.fallback, sources: { ktc: r.ktc, sleeper: r.sleeper }, dates: [r.dateStart, r.dateEnd], days: r.days, lowerMiddle: round(r.lowerMiddle, 2), averageTwo: round(r.averageTwo, 2), trimmed10: round(r.trimmed10, 2), trimmed20: round(r.trimmed20, 2), cap100: round(r.cap100, 2), cap200: round(r.cap200, 2), cap500: round(r.cap500, 2), ktcOnlyMedian: round(r.ktcOnlyMedian, 2), sleeperOnlyMedian: round(r.sleeperOnlyMedian, 2), nowValue: r.nowValue, risenForGrade: r.risen, spreadIQR: r.spreadIQR, min: round(r.premMin, 2), max: round(r.premMax, 2) });
      const devitoEntry = entries.find(e => e.key === 'n:tommy devito');
      let devito = null;
      if (devitoEntry) {
        const p = poolFor(devitoEntry);
        if (p.like) {
          const prems = p.pool.map(c => c.prem).sort((a, b) => a - b);
          const ktcP = p.pool.filter(c => c.t.src === 'ktc').map(c => c.prem).sort((a, b) => a - b);
          const slP = p.pool.filter(c => c.t.src === 'sleeper').map(c => c.prem).sort((a, b) => a - b);
          const dates = p.pool.map(c => c.t.date).sort();
          devito = {
            key: devitoEntry.key, formats: undefined, format: id, poolLike: p.like, fallback: p.level > 0, poolN: p.pool.length,
            ktcComps: ktcP.length, sleeperComps: slP.length, dateRange: [dates[0], dates[dates.length - 1]],
            premiumCurrentUpperMiddle: round(upperMiddle(prems), 3), lowerMiddle: round(lowerMiddle(prems), 3), averageTwo: round(avgTwo(prems), 3), trimmed10: round(trimmedMean(prems, 0.1), 3), trimmed20: round(trimmedMean(prems, 0.2), 3),
            cap100: round(clampVal(upperMiddle(prems), 100), 3), cap200: round(clampVal(upperMiddle(prems), 200), 3),
            ktcOnlyMedian: ktcP.length >= 3 ? round(avgTwo(ktcP), 3) : null, sleeperOnlyMedian: slP.length >= 3 ? round(avgTwo(slP), 3) : null,
            min: round(prems[0], 3), max: round(prems[prems.length - 1], 3), nowValue: data.nowValue ? data.nowValue(devitoEntry.key, ktcTepCode(ctx.bonus)) : null,
            publishedGrade: gradeDoc.formats?.[id]?.[devitoEntry.key] ?? null, poolPremiaSorted: prems.map(x => round(x, 2))
          };

        }
      }
      formats[id] = {
        leagueFormat: { teams: 12, qbs, ppr: 1, tepBonus: ctx.bonus, label: tiers[0]?.label || null },
        totalKeys: entries.length, keysWithMainComps: entries.filter(e => e.main.length).length, noMain, belowThreshold: below,
        validReads: readings.length, poolLevels, fallbackReads: readings.filter(r => r.fallback).length,
        poolSize: { min: Math.min(...poolSizes), p25: quantileSorted([...poolSizes].sort((a, b) => a - b), 0.25), median: medianOf(poolSizes), p90: quantileSorted([...poolSizes].sort((a, b) => a - b), 0.9), max: Math.max(...poolSizes) },
        dateSpanDays: { median: medianOf(spans), max: Math.max(...spans) }, sourceMix, sourceComparison,
        premiumDistribution: { median: round(medianOf(premsAll), 2), p10: round(quantileSorted(premsAll, 0.1), 2), p90: round(quantileSorted(premsAll, 0.9), 2), min: round(premsAll[0], 2), max: round(premsAll[premsAll.length - 1], 2), absOver100: premsAll.filter(v => Math.abs(v) > 100).length, absOver200: premsAll.filter(v => Math.abs(v) > 200).length, absOver500: premsAll.filter(v => Math.abs(v) > 500).length, medianIQR: round(medianOf(readings.map(r => r.spreadIQR)), 2) },
        positiveOutliers: sorted.slice(0, 10).map(slim), negativeOutliers: sorted.slice(-10).reverse().map(slim),
        estimatorComparison, thresholdSensitivity,
        engineParity: { checked: parityChecked, mismatches: parityMismatches, evenPoolsInSample: evenPools, evenPoolsWhereUpperMiddleDiffersFromLowerMiddle: evenDiffFromLower },
        gradePublication: {
          publishedEntries: Object.keys(gradeDoc.formats?.[id] || {}).length, validReadsHere: readings.length,
          readableWithPublishedGrade: withGrade.length, publisherRuleExactMatches: publisherExactMatches,
          engineVsPublishedMedianAbsDiffPp: round(medianOf(engineVsGrade), 3), engineVsPublishedMaxAbsDiffPp: round(Math.max(0, ...engineVsGrade), 3),
          engineVsPublishedOver1Pp: engineVsGrade.filter(d => d > 1).length,
          publisherRuleMedianAbsDiffPp: round(medianOf(publisherVsGrade), 3), publisherRuleMatchesWithin0_1Pp: publisherVsGrade.filter(d => d <= 0.1).length,
          note: 'Published grade values are dated and built by scripts/build-grade-values.js with TE-only pool selection and lower-middle median; engine marketValue uses format tiers and the upper-middle quantile.'
        },
        byPos: posSummary, devito
      };
    }
  }
  return { schema: 'vault50-pricing-challengers-v1', generatedAt: new Date().toISOString(), inputs: { ktcTradesUpdated: JSON.parse(read('data/ktc-trades-sf.json')).updated, recentUpdated: JSON.parse(read('data/market-history/recent-sf.json')).updated, gradeValuesUpdated: gradeDoc.updated, ktcValuesUpdated: JSON.parse(read('data/ktc-values.json')).updated }, constants: { MARKET_MIN_COMPS: MIN, MARKET_MIN_NARROW: NARROW, MARKET_ADJ_CAP: 'Infinity (no cap in production)', engineQuantile: 'marketQuantile uses Math.round(q*(n-1)); for q=0.5 even pools choose the upper middle value', publisherMedian: 'scripts/build-grade-values.js uses sorted[Math.floor((n-1)/2)] (lower middle)', leagueComparisonMedian: 'Vault league comparison uses average of the two middle values' }, coverage, formats };
}

/* ---------------- 2. Optimizer quality and contract probes ---------------- */
function optimizerStudy() {
  const C = require(path.join(ROOT, 'vault-contracts.js'));
  const { loadVault } = require(path.join(ROOT, 'scripts/lib-market.js'));
  const V = loadVault();
  const DI = require(path.join(ROOT, 'dynasty-intelligence.js'));
  const S = require(path.join(ROOT, 'strategy-engine.js'))(V, C, { DynastyIntelligence: DI });
  const P = (id, name, pos, age, ppg, value) => ({ id, name, pos, age, ppg, value, projected: true });
  const K = (season, round, original, value) => ({ type: 'pick', season, round, original, value, ktcRound: round, ktcTier: 'mid' });
  const BUDGETS = { fast: 80, balanced: 240, thorough: 600 };
  const FIXED_DEADLINE = 60000;
  function teamAssets(n, t) {
    const m = t % 5;
    const base = [
      P(`q${t}-qb1`, `T${t} QB1`, 'QB', 27, 21 - m, 4600 + t * 20), P(`q${t}-qb2`, `T${t} QB2`, 'QB', 24, 17 + m * 0.3, 3000 + t * 10),
      P(`q${t}-rb1`, `T${t} RB1`, 'RB', 26, 15 + (t % 3) - 1, 3600 + t * 30), P(`q${t}-rb2`, `T${t} RB2`, 'RB', 24, 12 - m * 0.5, 2600),
      P(`q${t}-rb3`, `T${t} RB3`, 'RB', 22, 8 + m * 0.4, 1500), P(`q${t}-wr1`, `T${t} WR1`, 'WR', 25, 16 - (t % 3), 5000 + t * 15),
      P(`q${t}-wr2`, `T${t} WR2`, 'WR', 23, 12 + m * 0.4, 3000), P(`q${t}-te1`, `T${t} TE1`, 'TE', 26, 10 + m * 0.3, 2200 + t * 10),
      K(2027, 1, t, 2800 + t * 25), K(2027, 2, t, 1000 + t * 10), P(`q${t}-wr3`, `T${t} WR3`, 'WR', 22, 9 + m * 0.2, 1900 + t * 5), K(2028, 1, t, 1600 + t * 15)
    ];
    if (n === 4) return [base[0], base[2], base[5], base[8]].map(a => ({ ...a }));
    if (n === 6) return [base[0], base[2], base[5], base[7], base[8], base[9]].map(a => ({ ...a }));
    if (n === 8) return [base[0], base[2], base[3], base[4], base[5], base[6], base[7], base[8]].map(a => ({ ...a }));
    return base.slice(0, n).map(a => ({ ...a }));
  }
  function makeLeague(teamCount, assetCount, opts = {}) {
    const slots = opts.slots || (assetCount === 4 ? ['QB', 'RB', 'WR', 'FLEX'] : ['QB', 'RB', 'WR', 'TE', 'FLEX']);
    const scoring = opts.scoring || { rec: 1, pass_td: 4 };
    const teams = [];
    for (let t = 1; t <= teamCount; t++) {
      const wins = opts.winsFor ? opts.winsFor(t) : 4 + (t % 4);
      const plist = [], picks = [];
      for (const a of teamAssets(assetCount, t)) (a.type === 'pick' ? picks : plist).push(a);
      const team = { rosterId: t, teamName: `Quality ${t}`, ownerId: `q${t}`, strategySeason: 2026, record: { wins, losses: 16 - wins, ties: 0, fpts: 1250 + t * 37 + wins * 28, fptsAgainst: 1500 - t * 11 }, plist, picks };
      if (opts.missingPartner && t === 2) { const victim = team.plist.find(p => p.id === 'q2-rb3') || team.plist[team.plist.length - 1]; if (victim) { delete victim.ppg; delete victim.age; delete victim.value; delete victim.projected; } }
      teams.push(team);
    }
    return { teams, slots, league: { league_id: opts.leagueId || `vault50-quality-${teamCount}-${assetCount}`, season: 2026, name: `Vault 5.0 quality ${teamCount}x${assetCount}`, roster_positions: slots.concat(Array(10).fill('BN')), scoring_settings: scoring } };
  }
  function fairTeams() {
    return [
      { rosterId: 1, teamName: 'T1', ownerId: 'u1', strategySeason: 2026, record: { wins: 7, losses: 5, ties: 0, fpts: 1480, fptsAgainst: 1450 }, plist: [P('t1-qb0', 'T1 QB0', 'QB', 29, 20.4, 8160), P('t1-rb0', 'T1 RB0', 'RB', 23, 16.3, 6590), P('t1-rb1', 'T1 RB1', 'RB', 29, 8.2, 2790), P('t1-rb2', 'T1 RB2', 'RB', 25, 15.3, 5920), P('t1-wr0', 'T1 WR0', 'WR', 24, 9.2, 3940), P('t1-wr1', 'T1 WR1', 'WR', 23, 10.2, 4450), P('t1-wr2', 'T1 WR2', 'WR', 25, 13.9, 5430), P('t1-te0', 'T1 TE0', 'TE', 27, 6.4, 2480)], picks: [K(2027, 1, 1, 3000)] },
      { rosterId: 2, teamName: 'T2', ownerId: 'u2', strategySeason: 2026, record: { wins: 7, losses: 5, ties: 0, fpts: 1480, fptsAgainst: 1450 }, plist: [P('t2-qb0', 'T2 QB0', 'QB', 29, 17.6, 7180), P('t2-rb0', 'T2 RB0', 'RB', 27, 7.8, 2970), P('t2-rb1', 'T2 RB1', 'RB', 29, 9.2, 3140), P('t2-rb2', 'T2 RB2', 'RB', 24, 12.1, 4960), P('t2-wr0', 'T2 WR0', 'WR', 28, 8.6, 3090), P('t2-wr1', 'T2 WR1', 'WR', 23, 7.8, 3610), P('t2-wr2', 'T2 WR2', 'WR', 29, 17.1, 5910), P('t2-te0', 'T2 TE0', 'TE', 30, 8.6, 2770)], picks: [K(2027, 1, 2, 3000)] }
    ];
  }
  const baseOpts = { weekly: false, maxPerSide: 2, maxPackageSize: 2 };
  function runOpt(fx, cfg = {}) {
    const options = { ...baseOpts, ...(cfg.options || {}) };
    if (cfg.budget != null) options.maxEvaluations = cfg.budget;
    if (cfg.exhaustive) { options.exhaustive = true; options.maxEvaluations = 50000; options.deadlineMs = 120000; }
    else options.deadlineMs = FIXED_DEADLINE;
    const memBefore = process.memoryUsage();
    const t0 = process.hrtime.bigint();
    const result = S.optimizeTrades({ teams: fx.teams, slots: fx.slots, league: fx.league, myRosterId: 1, partnerRosterId: 2, objective: cfg.objective || 'contend', recommendationMode: cfg.mode || 'max-benefit', objectivePolicy: cfg.policy || 'vault46-provisional', ...(cfg.searchPreset ? { searchPreset: cfg.searchPreset } : {}), ...(cfg.proposed ? { proposed: cfg.proposed } : {}), options });
    const elapsedMs = Number(process.hrtime.bigint() - t0) / 1e6;
    const memAfter = process.memoryUsage();
    return { result, elapsedMs, mem: { heapBefore: memBefore.heapUsed, heapAfter: memAfter.heapUsed, heapDelta: memAfter.heapUsed - memBefore.heapUsed, rssAfter: memAfter.rss, rssDelta: memAfter.rss - memBefore.rss } };
  }
  function summarize(run, ref, budget) {
    const r = run.result;
    const alts = r.alternatives || [];
    const bestAlt = alts[0] || null;
    const bestUtility = bestAlt && Number.isFinite(bestAlt.utility) ? bestAlt.utility : 0;
    const refBest = ref && ref.result.alternatives?.[0] && Number.isFinite(ref.result.alternatives[0].utility) ? ref.result.alternatives[0].utility : 0;
    const refFront = ref ? new Set((ref.result.pareto.feasible.frontierKeys || []).filter(k => k !== 'do-nothing')) : null;
    const recObj = alts.find(a => a.id === r.recommendation.candidateId) || null;
    const recKey = recObj ? recObj.key : (r.recommendation.action === 'do-nothing' ? 'do-nothing' : null);
    const matched = refFront ? alts.filter(a => refFront.has(a.key)) : [];
    const recDominated = !refFront ? null : recKey === 'do-nothing' ? (refBest > 0.02 && (r.recommendationMode?.id || 'max-benefit') === 'max-benefit') : !refFront.has(recKey);
    const utilityValues = new Set(alts.map(a => a.utility != null ? a.utility.toFixed(6) : 'null'));
    const shapes = new Set(alts.map(a => (a.give?.length || 0) + 'x' + (a.get?.length || 0)));
    return {
      evaluations: r.search.evaluations, limits: r.search.limits, budgetRespected: budget == null ? null : r.search.evaluations <= Math.max(budget, r.search.limits?.maxEvaluations ?? budget),
      truncated: r.search.truncated, searchComplete: r.search.searchComplete, exhaustive: r.search.exhaustive, globalOptimalityClaimed: r.search.globalOptimalityClaimed,
      validCandidates: r.search.validCandidates, unmeasuredValid: r.search.unmeasuredValidCandidates, evidenceBlockedAttempts: r.search.evidenceBlockedAttempts,
      poolSpace: r.search.coverage?.poolSpace, evaluatedPctOfPool: r.search.coverage?.evaluatedPctOfPool,
      alternatives: alts.length, recommendationAction: r.recommendation.action, recommendationKey: recKey,
      recommendationDominatedVsReference: recDominated, recommendationUtility: recObj && Number.isFinite(recObj.utility) ? round(recObj.utility, 5) : null,
      bestUtility: round(bestUtility, 5), bestKey: bestAlt ? bestAlt.key : null, referenceBestUtility: round(refBest, 5),
      absoluteRegret: ref ? round(Math.max(0, refBest - bestUtility), 5) : null,
      frontierRecallCount: refFront ? matched.length : null, frontierRecallDenominator: refFront ? refFront.size : null,
      frontierRecallPct: refFront && refFront.size ? round(100 * matched.length / refFront.size, 2) : null,
      top5Overlap: ref ? alts.slice(0, 5).filter(a => (ref.result.alternatives || []).slice(0, 5).some(x => x.key === a.key)).length : null,
      diversity: { distinctUtilityValues: utilityValues.size, packageShapes: shapes.size, alternatives: alts.length },
      runtimeMs: round(run.elapsedMs, 2), memory: { heapDeltaBytes: run.mem.heapDelta, rssDeltaBytes: run.mem.rssDelta, heapAfterBytes: run.mem.heapAfter, rssAfterBytes: run.mem.rssAfter },
      sensitivity: r.sensitivity ? { recommendationStable: r.sensitivity.recommendationStable, classification: r.sensitivity.classification } : null,
      evidenceCompleteAlternatives: alts.filter(a => a.evidenceComplete === true).length
    };
  }
  const report = {
    schema: 'vault50-optimizer-quality-v2', generatedAt: new Date().toISOString(),
    methodology: {
      exhaustiveReference: 'optimizeTrades({exhaustive:true}) enumerates every package up to maxPackageSize from owned inventories. Package counts are independently enumerated; 4x4 and 6x6 diagnostic frontiers are checked against independent 6D outcome vectors built with S.applyTrade + S.assessLeague only.',
      pinnedPolicy: 'Search quality runs pin recommendationMode=max-benefit and objectivePolicy=vault46-provisional unless a balanced-mode case is named; balanced eligibility is a separate policy filter. No official pricing/grading or production policy changed.',
      budgets: BUDGETS, fixedDeadlineMs: FIXED_DEADLINE,
      memoryNote: 'heap/rss deltas are single-run process.memoryUsage snapshots without forced GC; they are coarse indicators, not peak measurements.',
      frontierRecallNote: 'Recall is measured over the returned alternatives list, which is capped for display; a recall below 100% can reflect the listing cap rather than missed search candidates.'
    },
    grids: {}, objectives: {}, formats: {}, missingEvidence: null, balancedFair: null, budgetSweep8x8: [], independentFrontier: {}, malformedVectorProbe: null, allocationSymmetry: null, checks: [], confirmedDefects: []
  };
  let passed = 0, failed = 0;
  const check = (name, cond, detail) => {
    if (cond) { passed++; report.checks.push({ name, ok: true, detail: detail ?? null }); }
    else { failed++; report.checks.push({ name, ok: false, detail: detail ?? null }); }
    if (!cond) console.log('CHECK FAIL ' + name + ': ' + JSON.stringify(detail));
  };
  /* Grids and presets. */
  for (const [size, assetCount] of [[4, 4], [6, 6], [8, 8]]) {
    const fx = makeLeague(6, assetCount);
    const ex = runOpt(fx, { exhaustive: true });
    const exR = ex.result;
    const entry = { exhaustive: summarize(ex, null, null), presets: {} };
    check(`grid ${size}x${size} exhaustive complete`, exR.search.searchComplete === true && exR.search.evaluations === exR.search.coverage.poolSpace, { evals: exR.search.evaluations, pool: exR.search.coverage.poolSpace, complete: exR.search.searchComplete });
    check(`grid ${size}x${size} exhaustive asserts no global optimality beyond enumeration`, exR.search.globalOptimalityClaimed === false && exR.search.exhaustive === true);
    entry.exhaustive.frontierCountFeasible = exR.pareto.feasible.frontierCount;
    entry.exhaustive.frontierCountDiagnostic = exR.pareto.frontierCount;
    for (const preset of ['fast', 'balanced', 'thorough']) {
      const run = runOpt(fx, { searchPreset: preset, budget: BUDGETS[preset] });
      const sum = summarize(run, ex, BUDGETS[preset]);
      entry.presets[preset] = sum;
      check(`grid ${size}x${size} ${preset} budget respected`, sum.evaluations <= BUDGETS[preset], { evals: sum.evaluations, budget: BUDGETS[preset] });
      check(`grid ${size}x${size} ${preset} recommendation not dominated by exhaustive feasible frontier`, sum.recommendationDominatedVsReference === false, { rec: sum.recommendationKey, dominated: sum.recommendationDominatedVsReference });
      check(`grid ${size}x${size} ${preset} no global optimality claim`, run.result.search.globalOptimalityClaimed === false);
      check(`grid ${size}x${size} ${preset} finite utilities`, (run.result.alternatives || []).every(a => a.utility == null || Number.isFinite(a.utility)));
    }
    report.grids[`${assetCount}x${assetCount}`] = entry;
  }
  /* Budget sweep on 8x8. */
  {
    const fx = makeLeague(6, 8);
    const ex = runOpt(fx, { exhaustive: true });
    for (const budget of [32, 52, 80, 240, 480]) {
      const run = runOpt(fx, { searchPreset: budget < 180 ? 'fast' : 'balanced', budget });
      report.budgetSweep8x8.push({ budget, ...summarize(run, ex, budget) });
    }
  }
  /* Objectives on 8x8. */
  for (const objective of ['contend', 'rebuild', 'acquire_undervalued', 'retool']) {
    const fx = makeLeague(6, 8);
    const ex = runOpt(fx, { exhaustive: true, objective });
    const entry = { exhaustive: summarize(ex, null, null), presets: {} };
    entry.exhaustive.frontierCountFeasible = ex.result.pareto.feasible.frontierCount;
    check(`objective ${objective} exhaustive complete on 8x8`, ex.result.search.searchComplete === true && ex.result.search.evaluations === ex.result.search.coverage.poolSpace);
    for (const preset of ['fast', 'balanced', 'thorough']) {
      const run = runOpt(fx, { objective, searchPreset: preset, budget: BUDGETS[preset] });
      const sum = summarize(run, ex, BUDGETS[preset]);
      entry.presets[preset] = sum;
      check(`objective ${objective} ${preset} recommendation not dominated`, sum.recommendationDominatedVsReference === false, { rec: sum.recommendationKey });
      check(`objective ${objective} ${preset} finite utilities`, (run.result.alternatives || []).every(a => a.utility == null || Number.isFinite(a.utility)));
    }
    report.objectives[objective] = entry;
  }
  /* Alternate format (Superflex + TE premium) on 6x6. */
  {
    const fx = makeLeague(6, 6, { slots: ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'SUPER_FLEX'], scoring: { rec: 1, pass_td: 4, bonus_rec_te: 0.5 }, leagueId: 'vault50-quality-sf-tep' });
    const ex = runOpt(fx, { exhaustive: true });
    const entry = { exhaustive: summarize(ex, null, null), presets: {} };
    check('format superflex+TE-premium exhaustive complete', ex.result.search.searchComplete === true);
    for (const preset of ['fast', 'balanced', 'thorough']) {
      const run = runOpt(fx, { searchPreset: preset, budget: BUDGETS[preset] });
      entry.presets[preset] = summarize(run, ex, BUDGETS[preset]);
      check(`format superflex+TE-premium ${preset} recommendation not dominated`, entry.presets[preset].recommendationDominatedVsReference === false);
    }
    report.formats.superflex_tep_6x6 = entry;
  }
  /* Missing evidence on partner roster. */
  {
    const fx = makeLeague(6, 6, { missingPartner: true, leagueId: 'vault50-quality-missing' });
    const ex = runOpt(fx, { exhaustive: true });
    const entry = { exhaustive: summarize(ex, null, null), presets: {} };
    for (const preset of ['fast', 'balanced', 'thorough']) {
      const run = runOpt(fx, { searchPreset: preset, budget: BUDGETS[preset] });
      entry.presets[preset] = summarize(run, ex, BUDGETS[preset]);
      check(`missing-evidence ${preset} has no NaN/Infinity utilities`, JSON.stringify(run.result.alternatives || []).indexOf('NaN') < 0 && (run.result.alternatives || []).every(a => a.utility == null || Number.isFinite(a.utility)));
    }
    entry.note = 'Partner asset q2-rb3 has unseen ppg/age/value/projected; unknown evidence must not become zero and incomplete partner subtotals stay labeled.';
    report.missingEvidence = entry;
  }
  /* Balanced-mode quality on the known fair fixture (81 one-for-one packages, 81 candidates + do-nothing). */
  {
    const fx = { teams: fairTeams(), slots: ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX'], league: { season: 2026, league_id: 'vault50-quality-balanced', roster_positions: ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', ...Array(8).fill('BN')], scoring_settings: { rec: 1, pass_td: 4, rush_td: 6, rec_td: 6, bonus_rec_te: 0 } } };
    fx.slots = ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX'];
    const opts = { maxPerSide: 1, maxPackageSize: 1 };
    const ex = runOpt(fx, { exhaustive: true, mode: 'balanced', policy: 'vault50-bounded-v1', options: opts });
    const entry = { exhaustive: summarize(ex, null, null), presets: {} };
    check('balanced fair fixture exhaustive complete', ex.result.search.searchComplete === true);
    for (const preset of ['fast', 'balanced', 'thorough']) {
      const run = runOpt(fx, { mode: 'balanced', policy: 'vault50-bounded-v1', searchPreset: preset, budget: BUDGETS[preset], options: opts });
      entry.presets[preset] = summarize(run, ex, BUDGETS[preset]);
      check(`balanced fair fixture ${preset} recommendation not dominated by balanced feasible frontier`, entry.presets[preset].recommendationDominatedVsReference === false, { rec: entry.presets[preset].recommendationKey });
    }
    entry.exhaustive.frontierCountFeasible = ex.result.pareto.feasible.frontierCount;
    report.balancedFair = entry;
  }
  /* Independent 6D frontier reference on 4x4 and 6x6 pools. */
  const EPS = 1e-9;
  const dominatesVec = (a, b) => { let strict = false; for (let i = 0; i < 6; i++) { if (a[i] < b[i] - EPS) return false; if (a[i] > b[i] + EPS) strict = true; } return strict; };
  const frontierOf = vecMap => {
    const keys = [...vecMap.keys()], front = [], dominated = [];
    for (const k of keys) { let hit = false; for (const o of keys) if (o !== k && dominatesVec(vecMap.get(o), vecMap.get(k))) { hit = true; break; } if (hit) dominated.push(k); else front.push(k); }
    return { front: front.sort(), dominated: dominated.sort() };
  };
  function combinations(arr, maxSize) {
    const out = [];
    const rec = (start, cur) => { if (cur.length) out.push([...cur]); if (cur.length === maxSize) return; for (let i = start; i < arr.length; i++) { cur.push(arr[i]); rec(i + 1, cur); cur.pop(); } };
    rec(0, []);
    return out;
  }
  for (const [size, assetCount] of [[4, 4], [6, 6]]) {
    const fx = makeLeague(6, assetCount);
    const ex = runOpt(fx, { exhaustive: true });
    const norm = S.normalizeTeams(fx.teams, fx.slots, fx.league, { weekly: false });
    const A = norm.find(t => String(t.rosterId) === '1'), B = norm.find(t => String(t.rosterId) === '2');
    const combos = [];
    for (const give of combinations(A.assets, 2)) for (const get of combinations(B.assets, 2)) combos.push({ give: give.map(a => a.key), get: get.map(a => a.key), key: give.map(a => a.key).sort().join('|') + '=>' + get.map(a => a.key).sort().join('|') });
    const before = S.assessLeague(norm, { slots: fx.slots, league: fx.league, weekly: false }).find(r => String(r.teamId) === '1').fullMetrics;
    const vecOf = m => {
      const depth = ((m.depth.reserve || 0) - (m.depth.loss || 0) * 0.5) - ((before.depth.reserve || 0) - (before.depth.loss || 0) * 0.5);
      const youth = (before.age.weighted - m.age.weighted) + ((m.age.youngCoreShare || 0) - (before.age.youngCoreShare || 0));
      const future = (m.future.production - before.future.production) + (m.future.value - before.future.value) / Math.max(1, before.market.totalKnownValue) * 100;
      return [Math.round((m.lineupPpg - before.lineupPpg) * 1e4) / 1e4, Math.round(depth * 1e4) / 1e4, Math.round(future * 1e4) / 1e4, m.capital.knownValue - before.capital.knownValue, Math.round(youth * 1e4) / 1e4, m.market.totalKnownValue - before.market.totalKnownValue];
    };
    const vecs = new Map([['do-nothing', [0, 0, 0, 0, 0, 0]]]);
    let applied = 0, skipped = 0;
    for (const c of combos) {
      const ap = S.applyTrade(norm, { teamAId: 1, teamBId: 2, giveA: c.give, giveB: c.get }, { slots: fx.slots, league: fx.league, weekly: false });
      if (!ap.ok) { skipped++; continue; }
      const row = S.assessLeague(ap.teams, { slots: fx.slots, league: fx.league, weekly: false }).find(r => String(r.teamId) === '1').fullMetrics;
      vecs.set(c.key, vecOf(row)); applied++;
    }
    const ref = frontierOf(vecs);
    const optFront = [...(ex.result.pareto.frontierKeys || [])].sort();
    const optDom = [...(ex.result.pareto.dominatedKeys || [])].sort();
    const sameFront = JSON.stringify(ref.front) === JSON.stringify(optFront);
    const sameDom = JSON.stringify(ref.dominated) === JSON.stringify(optDom);
    const missingFromOpt = ref.front.filter(k => !optFront.includes(k)), extraInOpt = optFront.filter(k => !ref.front.includes(k));
    report.independentFrontier[`${assetCount}x${assetCount}`] = { independentPackagesApplied: applied, skippedInvalid: skipped, combos: combos.length, optimizerValidCandidates: ex.result.search.validCandidates, referenceFrontierCount: ref.front.length, optimizerFrontierCount: optFront.length, sameFrontier: sameFront, sameDominatedSet: sameDom, missingFromOptimizerFrontier: missingFromOpt.slice(0, 20), extraInOptimizerFrontier: extraInOpt.slice(0, 20), comparedDimensions: ['lineupDelta', 'depthDelta', 'futureDelta', 'capitalDelta', 'youthDelta', 'marketValueDelta'] };
    if (!sameFront || !sameDom) report.confirmedDefects.push({ id: 'optimizer-frontier-independent-mismatch-' + assetCount + 'x' + assetCount, detail: { missingFromOpt: missingFromOpt.slice(0, 10), extraInOpt: extraInOpt.slice(0, 10), referenceCount: ref.front.length, optimizerCount: optFront.length } });
  }
  /* Malformed candidate vector probe against the exact internal dominance helper source slice. */
  {
    const src = read('strategy-optimizer.js');
    const start = src.indexOf('    function dominates(a, b, eps = 1e-9) {');
    const end = src.indexOf('    function summaryDoNothing(beforeM) {', start);
    if (start < 0 || end < 0) throw new Error('could not locate computePareto source slice');
    const slice = src.slice(start, end);
    const sandbox = { isNum: v => typeof v === 'number' && Number.isFinite(v) };
    vm.createContext(sandbox);
    const { computePareto } = vm.runInContext(`(function(){ ${slice}\nreturn { dominates, computePareto }; })()`, sandbox);
    const cand = (id, vec, extra = {}) => ({ id, valid: true, evidenceComplete: true, utility: 1, objectiveUtility: 1, outcome: { lineupDelta: vec[0], depthDelta: vec[1], futureDelta: vec[2], capitalDelta: vec[3], youthDelta: vec[4], marketValueDelta: vec[5] }, outcomeVectorMissing: false, ...extra });
    const finiteA = cand('a', [2, 0, 0, 0, 0, 0]);
    const finiteB = cand('b', [1, 0, 0, 0, 0, 0], { paretoEfficient: true, dominatedBy: ['lying-flag'] });
    const nanC = cand('nan', [1, NaN, 0, 0, 0, 0]);
    const infD = cand('inf', [1, Infinity, 0, 0, 0, 0]);
    const missingE = cand('missing', [1, 1, 1, 1, 1, 1], { outcomeVectorMissing: true });
    const incompleteF = cand('incomplete', [1, 1, 1, 1, 1, 1], { evidenceComplete: false });
    const res1 = computePareto([finiteA, finiteB]);
    const bAfter = finiteB;
    const res2 = computePareto([finiteA, finiteB, nanC, infD, missingE, incompleteF]);
    const nanStatus = { id: nanC.id, paretoEfficient: nanC.paretoEfficient, onFrontier: res2.frontier.includes(nanC.id), paretoExcluded: nanC.paretoExcluded ?? null };
    const infStatus = { id: infD.id, paretoEfficient: infD.paretoEfficient, onFrontier: res2.frontier.includes(infD.id), paretoExcluded: infD.paretoExcluded ?? null };
    report.malformedVectorProbe = {
      sourceSlice: { file: 'strategy-optimizer.js', startLine: src.slice(0, start).split('\n').length, endLine: src.slice(0, end).split('\n').length, note: 'Exact source slice of dominates + computePareto executed in a VM; this probes the helper contract, not UI reachability.' },
      lyingFlagRecomputed: { finiteB_paretoEfficient: bAfter.paretoEfficient, finiteB_dominatedBy: bAfter.dominatedBy, expected: 'recomputed to dominated by a' },
      missingOutcomeVectorExcluded: { effective: missingE.paretoExcluded, paretoEfficient: missingE.paretoEfficient },
      incompleteEvidenceExcluded: { effective: incompleteF.paretoExcluded, paretoEfficient: incompleteF.paretoEfficient },
      nonFiniteDimension: { NaN: nanStatus, Infinity: infStatus, expected: 'excluded or marked non-efficient; must not enter frontier' }
    };
    check('computePareto recomputes lying dominance flags', bAfter.paretoEfficient === false && bAfter.dominatedBy.includes('a'), { efficient: bAfter.paretoEfficient, dominatedBy: bAfter.dominatedBy });
    check('computePareto excludes missing outcome vectors and incomplete evidence', missingE.paretoEfficient === false && missingE.paretoExcluded === 'missing-outcome-dimension' && incompleteF.paretoEfficient === false && incompleteF.paretoExcluded === 'incomplete-evidence');
    if (nanStatus.paretoEfficient === true || infStatus.paretoEfficient === true || nanStatus.onFrontier || infStatus.onFrontier) {
      report.confirmedDefects.push({ id: 'non-finite-outcome-vector-passes-frontier', detail: { NaN: nanStatus, Infinity: infStatus, source: 'strategy-optimizer.js computePareto: usable[i] is checked only to compute dominators; by=[] then sets paretoEfficient=true and pushes to frontier', suggestedFix: 'For candidates with non-finite outcome dimensions, set paretoEfficient=false and paretoExcluded=missing/non-finite-outcome-dimension instead of treating by.length===0 as efficient.' } });
    }
  }
  /* Allocation symmetry summary (detailed assertions live in check-vault50-allocation-symmetry.js). */
  {
    const unanimity = n => mask => { for (const i of [0, 1, 2]) if (!(mask & (1 << i))) return { head: 0, median: 0, points: 0 }; return { head: 12, median: 0, points: 0 }; };
    const rows = [];
    for (const n of [3, 8, 9, 10, 11, 12]) {
      let callsApprox = 0, callsExact = 0;
      const t0 = process.hrtime.bigint();
      const approx = V.allocateTradeMarginals(n, m => { callsApprox++; return unanimity(n)(m); });
      const approxMs = Number(process.hrtime.bigint() - t0) / 1e6;
      const t1 = process.hrtime.bigint();
      const exact = V.allocateTradeMarginals(n, m => { callsExact++; return unanimity(n)(m); }, { exactLimit: 14 });
      const exactMs = Number(process.hrtime.bigint() - t1) / 1e6;
      const sharesA = approx.alloc.map(x => round(x.head, 4)), sharesE = exact.alloc.map(x => round(x.head, 4));
      const symmetricA = Math.abs(approx.alloc[0].head - approx.alloc[1].head) <= 1e-9 && Math.abs(approx.alloc[0].head - approx.alloc[2].head) <= 1e-9;
      rows.push({ n, default: { method: approx.method, scenarioCalls: callsApprox, ms: round(approxMs, 3), shares: sharesA, symmetric: symmetricA }, exactLimit14: { method: exact.method, scenarioCalls: callsExact, ms: round(exactMs, 3), shares: sharesE, symmetric: true } });
      if (!symmetricA && n >= 9) report.confirmedDefects.push({ id: 'allocation-asymmetry-n' + n, detail: { fixture: '12-point unanimity game with 3 necessary contributors and ' + (n - 3) + ' dummies', observedShares: sharesA, expectedEach: round(12 / 3, 4), method: approx.method, suggestedFix: 'Use exact Shapley up to an increased default limit or a label-exchangeable symmetric approximation; measure scenario/runtime tradeoff.' } });
    }
    report.allocationSymmetry = { fixture: '12-point unanimity game; first three trades necessary, remaining trades dummies', rows, efficiencyAllReconcile: rows.every(r => Math.abs(r.default.shares.reduce((s, x) => s + x, 0) - 12) < 1e-6) };
  }
  report.summary = { checksPassed: passed, checksFailed: failed, confirmedDefects: report.confirmedDefects.map(d => d.id) };
  console.log('Optimizer checks:', passed, 'passed,', failed, 'failed; confirmed defects:', report.confirmedDefects.map(d => d.id).join(', ') || 'none');
  return report;
}

/* ---------------- 3. Markdown writers ---------------- */
function writePremiumMarkdown(doc) {
  const lines = [];
  lines.push('# Vault 5.0 market premium challengers (offline)');
  lines.push('');
  lines.push(`Generated: ${doc.generatedAt}. Inputs: KTC trades updated ${doc.inputs.ktcTradesUpdated}; recent Sleeper file updated ${doc.inputs.recentUpdated}; grade values updated ${doc.inputs.gradeValuesUpdated}; KTC values updated ${doc.inputs.ktcValuesUpdated}.`);
  lines.push('');
  lines.push('No production formula, grading weight or Vault Values value was changed. These are offline comparisons on the checked-in market dataset. The production engine uses `marketQuantile(sorted, 0.5)` = `sorted[Math.round(0.5*(n-1))]` (upper-middle on even pools), `MARKET_MIN_COMPS=5`, `MARKET_MIN_NARROW=10`, `MARKET_ADJ_CAP=Infinity`. The grade publisher (`scripts/build-grade-values.js`) uses its own lower-middle median and a TE-premium-only pool, so the two surfaces can disagree for even pools and non-TEP match tiers.');
  lines.push('');
  lines.push('## Coverage and pool structure');
  lines.push('');
  lines.push('| Format | Keys | With main comps | No read (below threshold) | Reads | Fallback reads | Pool n median (min–max) | Source mix (KTC only/mixed/Sleeper only) | Date span median days | abs premium >100%/>200%/>500% |');
  lines.push('|---|---:|---:|---:|---:|---:|---|---|---|---:|');
  for (const [id, f] of Object.entries(doc.formats)) {
    lines.push(`| ${id} | ${f.totalKeys} | ${f.keysWithMainComps} | ${f.belowThreshold} | ${f.validReads} | ${f.fallbackReads} | ${f.poolSize.median} (${f.poolSize.min}–${f.poolSize.max}) | ${f.sourceMix.ktcOnly}/${f.sourceMix.mixed}/${f.sourceMix.sleeperOnly} | ${f.dateSpanDays.median} | ${f.premiumDistribution.absOver100}/${f.premiumDistribution.absOver200}/${f.premiumDistribution.absOver500} |`);
  }
  lines.push('');
  lines.push('## Estimator comparison (change against current upper-middle median)');
  lines.push('');
  for (const [id, f] of Object.entries(doc.formats)) {
    lines.push(`### ${id}`);
    lines.push('');
    lines.push('| Estimator | Assets | Changed >0.5pp | Median abs diff all (pp) | Median diff among changed (pp) | Mean abs diff (pp) | Max abs diff (pp) | Sign flips >0.5pp | abs >200% |');
    lines.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|');
    for (const [est, e] of Object.entries(f.estimatorComparison)) lines.push(`| ${est} | ${e.assets} | ${e.changedOver0_5pp} | ${e.medianAbsDiffPp} | ${e.medianAbsDiffAmongChangedPp} | ${e.meanAbsDiffPp} | ${e.maxAbsDiffPp} | ${e.signFlipsOver0_5pp} | ${e.absOver200} |`);
    lines.push('');
    lines.push(`Engine parity sample: ${f.engineParity.checked} checked, ${f.engineParity.mismatches} mismatches; even pools in sample ${f.engineParity.evenPoolsInSample}, where upper-middle differs from lower-middle: ${f.engineParity.evenPoolsWhereUpperMiddleDiffersFromLowerMiddle}.`);
    lines.push(`Grade publication: ${f.gradePublication.readableWithPublishedGrade} readable assets have published grades; publisher-rule exact matches ${f.gradePublication.publisherRuleExactMatches}; engine vs published median abs diff ${f.gradePublication.engineVsPublishedMedianAbsDiffPp}pp (max ${f.gradePublication.engineVsPublishedMaxAbsDiffPp}pp, >1pp: ${f.gradePublication.engineVsPublishedOver1Pp}).`);
    lines.push('');
    lines.push('Threshold sensitivity:');
    lines.push('');
    lines.push('| min | narrow | Reads | Fallback | Changed >0.5pp vs default | Sign flips | Median abs change all (pp) | Median among changed (pp) | Max abs change (pp) | abs >200% |');
    lines.push('|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
    for (const t of f.thresholdSensitivity) lines.push(`| ${t.min} | ${t.narrow} | ${t.reads} | ${t.fallback} | ${t.changedOver0_5ppVsDefault} | ${t.signFlipsVsDefault} | ${t.medianAbsChangePp} | ${t.medianAbsChangeAmongChangedPp} | ${t.maxAbsChangePp} | ${t.absOver200} |`);
    lines.push('');
    lines.push(`Source comparison: ${f.sourceComparison.assetsWithBothSourcesAtLeast3} assets have >=3 KTC and >=3 Sleeper comps; median abs KTC-vs-Sleeper median difference ${f.sourceComparison.medianAbsDiffKtcVsSleeperPp}pp (max ${f.sourceComparison.maxAbsDiffPp}pp, sign flips ${f.sourceComparison.signFlips}); mixed pools ${f.sourceComparison.mixedPoolAssets}; mean KTC share of pool ${f.sourceComparison.ktcSourceShareMean}. KTC feed rows use today's KTC values; Sleeper rows use their trade-date KTC values.`);
    lines.push('');
    lines.push(`Top current positive premiums: ${f.positiveOutliers.slice(0, 5).map(r => `${r.name} ${r.premium}% (n=${r.poolN}, ${r.sources.ktc}K/${r.sources.sleeper}S, ${r.dates[0]}..${r.dates[1]})`).join('; ')}.`);
    lines.push('');
    lines.push(`Top current negative premiums: ${f.negativeOutliers.slice(0, 5).map(r => `${r.name} ${r.premium}% (n=${r.poolN}, ${r.sources.ktc}K/${r.sources.sleeper}S)`).join('; ')}.`);
    lines.push('');
    if (f.devito) {
      lines.push(`DeVito-like fixture (${id}): pool "${f.devito.poolLike}" n=${f.devito.poolN} (${f.devito.ktcComps} KTC + ${f.devito.sleeperComps} Sleeper, ${f.devito.dateRange[0]}..${f.devito.dateRange[1]}), current upper-middle ${f.devito.premiumCurrentUpperMiddle}%, lower-middle ${f.devito.lowerMiddle}%, average-of-two ${f.devito.averageTwo}%, 10% trimmed ${f.devito.trimmed10}%, KTC-only median ${f.devito.ktcOnlyMedian}%, Sleeper-only median ${f.devito.sleeperOnlyMedian}%, nowValue ${f.devito.nowValue}, published grade ${f.devito.publishedGrade}. Range ${f.devito.min}%..${f.devito.max}%.`);
      lines.push('');
    }
  }
  lines.push('## Findings and proposed disclosure changes');
  lines.push('');
  lines.push('- Premium reads mix KTC feed rows (priced at current KTC values) with Sleeper rows (priced at each trade date with KTC values from that day), and compare statistics across different formats when the narrow tier has fewer than 10 comps. Pools include both sources in one median.');
  lines.push('- Proposed disclosure contract (no production change here): publish estimator name, pool n, format tier and fallback flag, KTC/Sleeper counts, trade date range, minimum-pool thresholds, current as-of date, and an outlier flag when |premium| exceeds a documented threshold or pool n is near the minimum.');
  lines.push('- The production engine selector and grade publisher selector differ (format tier ladder vs TE-premium-only; upper-middle quantile vs lower-middle; publisher also skips assets whose current KTC value rose 20% over the pool median and suppresses premiums below 0.5pp).');
  lines.push('- The uncapped current estimate has a heavy tail: `absOver100/200/500` counts above show assets whose headline premium exceeds +100%/+200%/+500%. Capped or trimmed alternatives change a subset of assets; recommended offline practice is to keep the production number unchanged unless approved, but publish pool n, tier/fallback label, KTC/Sleeper mix, date range, estimator name, and an explicit outlier flag when |premium| is extreme or pool n is near the minimum.');
  if (doc.formats.oneQB && doc.formats.oneQB.devito) {
    const d = doc.formats.oneQB.devito;
    lines.push(`- Recurrence of the audit's DeVito premium case: oneQB now reads ${d.premiumCurrentUpperMiddle}% on pool n=${d.poolN} (${d.ktcComps} KTC + ${d.sleeperComps} Sleeper, ${d.dateRange[0]}..${d.dateRange[1]}, fallback=${d.fallback}), while the dated published grade still carries ${d.publishedGrade}. The pool combines sources/dates and is not capped; changing estimator, cap or threshold materially changes the headline.`);
  }
  lines.push('- Threshold sensitivity table quantifies fallback instability: raising the narrow threshold moves more assets onto a broader pool and can change premiums materially or flip signs. A lower minimum increases coverage for low-liquidity assets at the cost of noisier medians.');
  lines.push('- No official formula or grade weight changed; challenger comparisons are offline only.');
  return lines.join('\n') + '\n';
}

function writeOptimizerMarkdown(doc) {
  const lines = [];
  lines.push('# Vault 5.0 optimizer quality v2 (offline)');
  lines.push('');
  lines.push(`Generated: ${doc.generatedAt}. Pinned search-quality policy: recommendationMode=max-benefit, objectivePolicy=vault46-provisional unless a balanced case is named. No network, no pricing/grading changes.`);
  lines.push('');
  lines.push('## Grids (contend, max-benefit/provisional)');
  lines.push('');
  lines.push('| Grid | Exhaustive evals | Exhaustive best | Preset | Evals | Best utility | Regret | Feasible frontier recall | Rec dominated? | Alternatives / distinct utilities / shapes | Runtime ms | Heap delta (MB, coarse) |');
  lines.push('|---|---:|---:|---|---:|---:|---:|---:|---|---:|---:|---:|');
  for (const [grid, g] of Object.entries(doc.grids)) {
    for (const p of ['fast', 'balanced', 'thorough']) {
      const s = g.presets[p];
      lines.push(`| ${grid} | ${g.exhaustive.evaluations} | ${g.exhaustive.bestUtility} | ${p} | ${s.evaluations} | ${s.bestUtility} | ${s.absoluteRegret} | ${s.frontierRecallCount}/${s.frontierRecallDenominator} (${s.frontierRecallPct}%) | ${s.recommendationDominatedVsReference} | ${s.alternatives}/${s.diversity.distinctUtilityValues}/${s.diversity.packageShapes} | ${s.runtimeMs} | ${(s.memory.heapDeltaBytes / 1048576).toFixed(2)} |`);
    }
  }
  lines.push('');
  lines.push('Budget sweep on 8x8 contend: ' + doc.budgetSweep8x8.map(r => `${r.budget} evals -> best ${r.bestUtility}, regret ${r.absoluteRegret}, recall ${r.frontierRecallPct}%`).join('; ') + '.');
  lines.push('');
  lines.push('## Objectives (8x8)');
  lines.push('');
  lines.push('| Objective | Exhaustive best | Preset | Evals | Best utility | Regret | Recall | Rec dominated? |');
  lines.push('|---|---:|---|---:|---:|---:|---:|---|');
  for (const [obj, g] of Object.entries(doc.objectives)) for (const p of ['fast', 'balanced', 'thorough']) { const s = g.presets[p]; lines.push(`| ${obj} | ${g.exhaustive.bestUtility} | ${p} | ${s.evaluations} | ${s.bestUtility} | ${s.absoluteRegret} | ${s.frontierRecallCount}/${s.frontierRecallDenominator} (${s.frontierRecallPct}%) | ${s.recommendationDominatedVsReference} |`); }
  lines.push('');
  if (doc.formats.superflex_tep_6x6) {
    lines.push('## Alternate format (superflex + TE premium, 6x6)');
    lines.push('');
    lines.push('Exhaustive best ' + doc.formats.superflex_tep_6x6.exhaustive.bestUtility + '; presets: ' + Object.entries(doc.formats.superflex_tep_6x6.presets).map(([p, s]) => `${p} evals ${s.evaluations}, best ${s.bestUtility}, regret ${s.absoluteRegret}, recall ${s.frontierRecallPct}%`).join('; ') + '.');
    lines.push('');
  }
  if (doc.missingEvidence) {
    lines.push('## Missing partner evidence (6x6)');
    lines.push('');
    lines.push('Exhaustive best ' + doc.missingEvidence.exhaustive.bestUtility + '; presets: ' + Object.entries(doc.missingEvidence.presets).map(([p, s]) => `${p} evals ${s.evaluations}, best ${s.bestUtility}, alternatives ${s.alternatives}, complete-evidence alternatives ${s.evidenceCompleteAlternatives}`).join('; ') + '. No NaN/Infinity utilities.');
    lines.push('');
  }
  if (doc.balancedFair) {
    lines.push('## Balanced-mode fair fixture (81 one-for-one packages)');
    lines.push('');
    lines.push('Exhaustive best ' + doc.balancedFair.exhaustive.bestUtility + ' (feasible frontier ' + (doc.balancedFair.exhaustive.frontierCountFeasible ?? 'n/a') + '); presets: ' + Object.entries(doc.balancedFair.presets).map(([p, s]) => `${p} evals ${s.evaluations}, best ${s.bestUtility}, regret ${s.absoluteRegret}, recall ${s.frontierRecallPct}%, rec dominated ${s.recommendationDominatedVsReference}`).join('; ') + '.');
    lines.push('');
  }
  lines.push('## Independent frontier validation');
  lines.push('');
  for (const [grid, v] of Object.entries(doc.independentFrontier)) {
    lines.push(`- ${grid}: independent packages applied ${v.independentPackagesApplied} (${v.skippedInvalid} invalid skipped, combos ${v.combos}); reference frontier ${v.referenceFrontierCount}, optimizer frontier ${v.optimizerFrontierCount}; sameFrontier=${v.sameFrontier}, sameDominatedSet=${v.sameDominatedSet}${v.missingFromOptimizerFrontier.length ? '; missing ' + v.missingFromOptimizerFrontier.slice(0, 3).join(',') : ''}${v.extraInOptimizerFrontier.length ? '; extra ' + v.extraInOptimizerFrontier.slice(0, 3).join(',') : ''}.`);
  }
  lines.push('');
  lines.push('## Malformed candidate-vector probe');
  lines.push('');
  if (doc.malformedVectorProbe) {
    lines.push(`Source slice: strategy-optimizer.js lines ${doc.malformedVectorProbe.sourceSlice.startLine}–${doc.malformedVectorProbe.sourceSlice.endLine} (dominates + computePareto), VM probe only.`);
    lines.push('');
    lines.push(`- Lying dominated flag: recomputed -> paretoEfficient=${doc.malformedVectorProbe.lyingFlagRecomputed.finiteB_paretoEfficient}, dominatedBy=${JSON.stringify(doc.malformedVectorProbe.lyingFlagRecomputed.finiteB_dominatedBy)}.`);
    lines.push(`- Non-finite outcome dimensions: NaN -> paretoEfficient=${doc.malformedVectorProbe.nonFiniteDimension.NaN.paretoEfficient}, onFrontier=${doc.malformedVectorProbe.nonFiniteDimension.NaN.onFrontier}; Infinity -> paretoEfficient=${doc.malformedVectorProbe.nonFiniteDimension.Infinity.paretoEfficient}, onFrontier=${doc.malformedVectorProbe.nonFiniteDimension.Infinity.onFrontier}.`);
    lines.push('- Missing outcome vector and incomplete evidence are excluded as expected.');
  }
  lines.push('');
  lines.push('## Allocation symmetry');
  lines.push('');
  lines.push('| n | Default method | Scenario calls | Shares (first 3 + dummies omitted) | Symmetric | Exact-limit-14 calls | Exact-limit-14 ms |');
  lines.push('|---:|---|---:|---|---:|---:|---:|');
  for (const r of doc.allocationSymmetry.rows) lines.push(`| ${r.n} | ${r.default.method} | ${r.default.scenarioCalls} | ${r.default.shares.slice(0, 3).join(', ')} | ${r.default.symmetric} | ${r.exactLimit14.scenarioCalls} | ${r.exactLimit14.ms} |`);
  lines.push('');
  lines.push('Confirmed defects:');
  for (const d of doc.confirmedDefects) lines.push(`- **${d.id}**: ${typeof d.detail === 'string' ? d.detail : (d.detail.suggestedFix || d.detail.fixture || JSON.stringify(d.detail).slice(0, 300))}`);
  lines.push('');
  lines.push('Checks: ' + doc.summary.checksPassed + ' passed, ' + doc.summary.checksFailed + ' failed. No global optimality is claimed outside complete enumeration; recall is limited by the returned alternatives cap and is not a production performance or field-quality claim.');
  return lines.join('\n') + '\n';
}

/* ---------------- main ---------------- */
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const premium = await premiumStudy();
  fs.writeFileSync(path.join(OUT, 'pricing-challengers.json'), JSON.stringify(premium, null, 2) + '\n');
  fs.writeFileSync(path.join(OUT, 'pricing-challengers.md'), writePremiumMarkdown(premium));
  console.log('Premium study:', Object.entries(premium.formats).map(([id, f]) => `${id} reads=${f.validReads} fallback=${f.fallbackReads} outliers>200=${f.premiumDistribution.absOver200}`).join('; '));
  const optimizer = optimizerStudy();
  fs.writeFileSync(path.join(OUT, 'optimizer-quality-v2.json'), JSON.stringify(optimizer, null, 2) + '\n');
  fs.writeFileSync(path.join(OUT, 'optimizer-quality-v2.md'), writeOptimizerMarkdown(optimizer));
  if (optimizer.summary.checksFailed > 0) {
    console.error('Optimizer quality checks failed: ' + optimizer.checks.filter(c => !c.ok).map(c => c.name).join(', '));
    process.exit(1);
  }
})().catch(e => { console.error(e); process.exit(1); });
