/* Read-only audit probe: reproduces the published grade premium tables
   (scripts/build-grade-values.js logic) against the checked-in data files and
   returns full cohort details for the largest premiums. It never writes data.
   Usage: node docs/audit/comprehensive/probes/premium-probe.cjs [topN] [rootDir] */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const TOPN = Number(process.argv[2] || 10);
const ROOT = path.resolve(process.argv[3] || path.resolve(__dirname, '../../../..'));
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const sandbox = {
  console, Math, Date, JSON, Map, Set, WeakMap, Number, String, Array, Object, Promise, setTimeout, clearTimeout,
  window: {}, location: { search: '', pathname: '/', href: '' },
  document: { addEventListener() {}, querySelectorAll: () => [], getElementById: () => null },
  localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, sessionStorage: { getItem: () => null, setItem() {} },
  MutationObserver: class { observe() {} }, HTMLSelectElement: function () {}, navigator: {},
  fetch: async url => { const f = String(url).split('?')[0]; if (!fs.existsSync(path.join(ROOT, f))) return { ok: false, status: 404 }; const body = read(f); return { ok: true, status: 200, json: async () => JSON.parse(body), text: async () => body }; }
};
vm.createContext(sandbox);
vm.runInContext(read('vault-core.js') + '\n;this.Vault = Vault; this.VAULT_CONFIG = VAULT_CONFIG;', sandbox);
vm.runInContext(read('market-data.js') + '\n;this.Market = Market; this.marketLoad = marketLoad; this.marketComps = marketComps; this.marketPremium = marketPremium; this.marketSides = marketSides; this.marketPaid = marketPaid; this.marketAdjText = marketAdjText;', sandbox);
const { Vault } = sandbox;
const MIN = vm.runInContext('MARKET_MIN_COMPS', sandbox), NARROW = vm.runInContext('MARKET_MIN_NARROW', sandbox), CAP = vm.runInContext('MARKET_ADJ_CAP', sandbox);
const RISEN = 1.2;
const median = l => { const s = [...l].sort((a, b) => a - b); return s[Math.floor((s.length - 1) / 2)]; };
const gradeCurrent = JSON.parse(read('data/grade-values.json'));
const ktcValues = JSON.parse(read('data/ktc-values.json'));
const ktcByKey = new Map();
(ktcValues.players || []).forEach(p => ktcByKey.set('n:' + Vault.normalizeName(p.name), { kind: 'player', name: p.name, pos: p.pos, ktcId: p.ktcId, ktcValue: p[read('data/ktc-values.json').valueSource ? 'oneQB' : 'oneQB'] }));
(ktcValues.picks || []).forEach(p => ktcByKey.set(`k:${p.season}-${p.round}`, { kind: 'pick', name: `pick ${p.season} round ${p.round}`, tier: p.slot, ktcId: p.ktcId }));

(async () => {
  const out = { generatedAt: new Date().toISOString(), source: 'checked-in data/market-history + data/ktc-*', minComps: MIN, minNarrow: NARROW, cap: String(CAP), risenFactor: RISEN, formats: {}, extremes: [] };
  for (const qbs of [2, 1]) {
    sandbox.Market.data = null; sandbox.Market.loading = null;
    const league = { roster_positions: qbs === 2 ? ['QB', 'SUPER_FLEX'] : ['QB'], total_rosters: 12, scoring_settings: { rec: 1 } };
    const data = await sandbox.marketLoad(league);
    if (!data || data.failed) throw new Error('market load failed qbs=' + qbs);
    const base = qbs === 2 ? 'sf' : 'oneQB';
    for (const [suffix, tep] of [['', 0], ['_tep', 1], ['_tepp', 2]]) {
      const fmt = base + suffix;
      const prem = {};
      let risen = 0, candidates = 0, underMin = 0;
      for (const key of data.byPlayer.keys()) {
        const main = sandbox.marketComps(key).filter(c => c.main);
        const same = main.filter(c => (c.t.fmt?.tep ?? 0) === tep);
        const pool = same.length >= NARROW ? same : main;
        if (pool.length < MIN) { underMin++; continue; }
        candidates++;
        const now = data.nowValue(key, tep);
        if (now && now >= median(pool.map(c => c.him.value)) * RISEN) { risen++; continue; }
        const rawMedian = median(pool.map(c => sandbox.marketPremium(c)));
        const p = Math.max(-CAP, Math.min(CAP, rawMedian));
        if (Math.abs(p) >= 0.5) prem[key] = Math.round(p * 10) / 10;
      }
      const rows = Object.entries(prem).map(([key, p]) => ({ key, premium: p }));
      rows.sort((a, b) => b.premium - a.premium);
      const premVals = rows.map(r => r.premium);
      out.formats[fmt] = {
        priced: rows.length, tradedKeys: data.byPlayer.size, candidates, underMin, risen,
        min: premVals.length ? premVals[premVals.length - 1] : null, max: premVals.length ? premVals[0] : null,
        over100: premVals.filter(x => x > 100).length, over200: premVals.filter(x => x > 200).length, over400: premVals.filter(x => x > 400).length,
        top: rows.slice(0, 5)
      };
      // Full detail for the extremes of each format.
      for (const row of rows.slice(0, TOPN)) {
        if (!(row.premium >= 100 || row === rows[0])) continue;
        const key = row.key;
        const main = sandbox.marketComps(key).filter(c => c.main);
        const same = main.filter(c => (c.t.fmt?.tep ?? 0) === tep);
        const usedSame = same.length >= NARROW;
        const pool = usedSame ? same : main;
        const comps = pool.map(c => ({
          date: c.t.date, src: c.t.src, fmt: c.t.fmt, shape: c.shape, main: c.main,
          him: { id: c.him.id, name: c.him.name, pos: c.him.pos, value: c.him.value, type: c.him.type },
          ps: c.ps.map(a => ({ type: a.type, id: a.id, name: a.name, pos: a.pos, value: a.value })),
          os: c.os.map(a => ({ type: a.type, id: a.id, name: a.name, pos: a.pos, value: a.value })),
          rawSumHim: c.ps.reduce((s, a) => s + a.value, 0), rawSumOther: c.os.reduce((s, a) => s + a.value, 0),
          paidAvgPct: +c.paid.toFixed(4),
          premiumRatioPct: +sandbox.marketPremium(c).toFixed(4),
          sides: sandbox.marketSides(c.ps, c.os),
          raw: c.raw
        })).sort((a, b) => b.premiumRatioPct - a.premiumRatioPct);
        const now = data.nowValue(key, tep);
        const ktcInfo = ktcByKey.get(key) || null;
        // Independent hand-arithmetic check: recompute ratio premium from side totals returned by the engine
        // (valueA=his side, valueB=other side) and the lower-median rule; also plain raw-sum ratio.
        const ratioFromEngine = comps.map(c => (c.sides.valueB / c.sides.valueA - 1) * 100);
        const plainRawRatio = comps.map(c => (c.rawSumOther / c.rawSumHim - 1) * 100);
        const avgDenominator = comps.map(c => (c.sides.valueB - c.sides.valueA) / ((c.sides.valueA + c.sides.valueB) / 2) * 100);
        const sortedEngine = [...ratioFromEngine].sort((a, b) => a - b);
        const sortedPlain = [...plainRawRatio].sort((a, b) => a - b);
        const sortedAvg = [...avgDenominator].sort((a, b) => a - b);
        const detail = {
          format: fmt, key, name: ktcInfo?.name || key, pos: ktcInfo?.pos || null, premiumPublished: row.premium,
          premiumLowerMedianEngineRatio: +median(ratioFromEngine).toFixed(4),
          premiumLowerMedianPlainRawRatio: +median(plainRawRatio).toFixed(4),
          premiumLowerMedianAverageDenominator: +median(avgDenominator).toFixed(4),
          midpointEngineRatio: +((sortedEngine[Math.floor((sortedEngine.length - 1) / 2)] + sortedEngine[Math.ceil((sortedEngine.length - 1) / 2)]) / 2).toFixed(4),
          upperMedianEngineRatio: +sortedEngine[Math.floor(sortedEngine.length / 2)].toFixed(4),
          poolN: pool.length, mainN: main.length, sameTepN: same.length, usedSameTepPool: usedSame,
          nowKtcValue: now, medianCompHimValue: median(pool.map(c => c.him.value)),
          riseCheckPassed: !(now && now >= median(pool.map(c => c.him.value)) * RISEN),
          comps: comps.slice(0, 25), compDates: { first: pool.map(c => c.t.date).sort()[0], last: pool.map(c => c.t.date).sort().at(-1), distinct: new Set(pool.map(c => c.t.date)).size },
          sources: { ktc: pool.filter(c => c.t.src === 'ktc').length, sleeper: pool.filter(c => c.t.src === 'sleeper').length },
          inPublishedGradeFile: gradeCurrent.formats?.[fmt]?.[key] ?? null,
          gradeMultiplier: gradeCurrent.formats?.[fmt]?.[key] != null ? +(1 + gradeCurrent.formats[fmt][key] / 100).toFixed(4) : null
        };
        out.extremes.push(detail);
      }
    }
  }
  out.extremes.sort((a, b) => b.premiumPublished - a.premiumPublished);
  console.log(JSON.stringify(out, null, 1));
})().catch(e => { console.error(e); process.exit(1); });
