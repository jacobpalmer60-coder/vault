#!/usr/bin/env node
'use strict';
/* Focused checks for Vault 5.0 additive pricing provenance.
   Verifies existing marketValue premium arithmetic is unchanged, the five pricing
   concepts are separated, provenance fields and disclosure HTML are present, and
   Trade Calculator/player-card wiring exists. Offline; writes only the receipt. */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ROOT = path.resolve(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const json = f => JSON.parse(read(f));
const checks = [];
const ok = (name, cond, detail) => { checks.push({ name, ok: !!cond, detail: detail === undefined ? null : detail }); console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : ' — ' + JSON.stringify(detail))); };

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
  vm.runInContext(read('vault-core.js') + '\n;this.Vault = Vault;', sandbox);
  vm.runInContext(read('market-data.js') + '\n;this.Market = Market; this.marketLoad = marketLoad; this.marketComps = marketComps; this.marketPremium = marketPremium; this.marketValue = marketValue;', sandbox);
  return sandbox;
}

(async () => {
  const sandbox = makeSandbox();
  const V = sandbox.Vault;
  const league = { league_id: 'vault50-provenance-check', season: 2026, total_rosters: 12,
    roster_positions: ['QB', 'SUPER_FLEX', 'RB', 'RB', 'WR', 'WR', 'WR', 'TE', 'FLEX'],
    scoring_settings: { rec: 1, bonus_rec_te: 0.5 } };
  sandbox.Market.data = null; sandbox.Market.loading = null;
  const data = await sandbox.marketLoad(league);

  // 1. Existing marketValue arithmetic is unchanged; new fields are additive metadata only.
  const read1 = sandbox.marketValue(league, 'n:tommy devito');
  const main = sandbox.marketComps('n:tommy devito').filter(c => c.main);
  const tiers = V.tradeFormatTiers(V.tradeFormatSig(league));
  let pool = null, level = null, thresholdUsed = null;
  for (let i = 0; i < tiers.length; i++) {
    const p = main.filter(c => tiers[i].match(c.t.fmt));
    const need = i === tiers.length - 1 ? 5 : Math.max(5, 10);
    if (p.length >= need) { pool = p; level = i; thresholdUsed = need; break; }
  }
  const prems = pool.map(c => sandbox.marketPremium(c)).sort((a, b) => a - b);
  const q = (sorted, x) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(x * (sorted.length - 1))))];
  ok('marketValue formula unchanged against independent pool recomputation', !!pool && read1.n === pool.length && read1.premium === q(prems, 0.5) && read1.low === q(prems, 0.25) && read1.high === q(prems, 0.75) && read1.p10 === q(prems, 0.1) && read1.p90 === q(prems, 0.9), { n: read1.n, premium: read1.premium, expected: q(prems, 0.5) });
  ok('marketValue exposes comparable population metadata', read1.sampleSize === read1.n && read1.formatTier === tiers[level].label && read1.formatTierIndex === level && read1.thresholdUsed === thresholdUsed && Number.isInteger(read1.sourceMix.ktc) && Number.isInteger(read1.sourceMix.sleeper) && !!read1.dateStart && !!read1.dateEnd, { estimator: read1.estimator, tier: read1.formatTier, level, sourceMix: read1.sourceMix, dateStart: read1.dateStart, dateEnd: read1.dateEnd });
  ok('marketValue exposes estimator version and empirical uncertainty', read1.estimator.version === 'vault50-runtime-market-read-v1' && read1.uncertainty.n === read1.n && /empirical quantile spread/.test(read1.uncertainty.method) && read1.uncertainty.low === read1.low && read1.uncertainty.high === read1.high, read1.uncertainty);
  ok('marketValue below-threshold read remains unavailable with explicit fields', (() => { const r = sandbox.marketValue(league, 'n:not a real player'); return !r.like && r.premium === undefined && r.estimator && r.unavailableReason; })(), sandbox.marketValue(league, 'n:not a real player'));

  // 2. Published vs runtime comparison metadata in marketPlayer.
  const gradeDoc = json('data/grade-values.json');
  V.setGradeMarket(gradeDoc, true, 0.5);
  sandbox.marketValue(league, 'n:tommy devito');
  // Re-run player read through browser-equivalent globals in a fresh sandbox section.
  vm.runInContext('this.__mp = marketPlayer; this.__mkey = marketKeyOf;', sandbox);
  const mp = sandbox.__mp(league, 'Tommy DeVito', 'QB');
  ok('marketPlayer keeps applied published headline and adds runtime-vs-published fields', !!mp.read && mp.read.premium === mp.adj && Number.isFinite(mp.read.runtimePremium) && mp.read.runtimePremium !== undefined && mp.read.publishedGradeAvailable === true && typeof mp.read.publishedRule === 'string' && mp.read.runtimeVsPublished && mp.read.runtimeVsPublished.runtimeEstimator.version === 'vault50-runtime-market-read-v1', { adj: mp.adj, premium: mp.read && mp.read.premium, runtimePremium: mp.read && mp.read.runtimePremium, diff: mp.read && mp.read.publishedVsRuntimePp });

  // 3. Five pricing concepts are separated and disclosed for a trade audit.
  const Policy = require(path.join(ROOT, 'trade-policy.js'));
  const Prov = require(path.join(ROOT, 'pricing-provenance.js'));
  const { loadVault } = require(path.join(ROOT, 'scripts/lib-market.js'));
  const V2 = loadVault();
  V2.setGradeMarket({ updated: '2026-12-30T00:00:00Z', formats: { sf_tep: { 'n:denzel boston': 10, 'n:corey kiner': -5, 'n:george kittle': -2 } } }, true, 0.5);
  const player = (name, value, pos, key) => ({ type: 'player', name, key: key || 'n:' + name.toLowerCase(), pos, value });
  const A = [player('Denzel Boston', 4472, 'WR'), player('Corey Kiner', 1984, 'RB')];
  const B = [player('George Kittle', 4524, 'TE')];
  const audit = Policy.priceAudit(V2, A, B);
  const ledger = Policy.ledger(V2, A, B);
  const independentListedA = A.reduce((s, a) => s + (a.ktcPrice ?? a.value), 0);
  ok('priceAudit numeric outputs preserved after provenance attachment', audit.listed.valueA === independentListedA && audit.additive.valueA === ledger.additiveA && audit.package.valueA === ledger.packageA && audit.market.valueA === ledger.packageA, { listed: audit.listed.valueA, expectedListed: independentListedA, additive: audit.additive.valueA, package: audit.package.valueA });
  const p = audit.provenance;
  ok('priceAudit exposes five separated concepts on both sides', !!p && p.version === Prov.VERSION && ['referenceMarketValue', 'observedAcquisitionCost', 'marketPremium', 'packageConsolidationAdjustment', 'rosterSpecificUtility'].every(k => k in p.sides.A && k in p.sides.B), p && Object.keys(p.sides.A));
  ok('hypothetical trade does not invent observed acquisition cost or roster utility', p.sides.A.observedAcquisitionCost.value === null && p.sides.A.observedAcquisitionCost.status === 'not-observed' && p.sides.A.rosterSpecificUtility.value === null && p.sides.A.rosterSpecificUtility.status === 'not-a-price', p.sides.A);
  ok('package consolidation adjustment is side-level and distinct from market premium', Number.isFinite(p.sides.A.marketPremium.valueAdjustment) && Number.isFinite(p.sides.A.packageConsolidationAdjustment.valueAdjustment) && Math.abs(p.sides.A.marketPremium.valueAdjustment - (audit.additive.valueA - audit.listed.valueA)) < 1e-6 && Math.abs(p.sides.A.packageConsolidationAdjustment.valueAdjustment - (audit.package.valueA - audit.additive.valueA)) < 1e-6, { premiumAdj: p.sides.A.marketPremium.valueAdjustment, packageAdj: p.sides.A.packageConsolidationAdjustment.valueAdjustment });
  ok('per-asset provenance discloses estimator version, date window, fallback, uncertainty and published-vs-runtime difference when runtime loaded', (() => {
    const fakeRead = { ...read1, n: 12, sampleSize: 12, premium: 12.5, low: 1, high: 20, p10: -5, p90: 30, dateStart: '2026-11-20', dateEnd: '2026-12-20', days: 31, formatFallback: true, formatTierIndex: 2, formatTier: 'Superflex, TE+', thresholdUsed: 10, sourceMix: { ktc: 3, sleeper: 9, mixed: true }, populationDescription: '12 completed trades (test)', uncertainty: { method: 'empirical quantile spread (test)', n: 12, low: 1, high: 20, p10: -5, p90: 30, iqr: 19, min: -9, max: 40 }, estimator: { name: 'upper-middle median (nearest-rank q=0.5)', version: 'vault50-runtime-market-read-v1', thresholds: { minimum: 5, narrow: 10 }, cap: 'none' } };
    Prov.attach(audit, { Vault: V2, sendA: A, sendB: B, marketReady: true, marketValue: () => fakeRead, acquisition: { A: 6200 }, utility: { A: { value: 4.2, status: 'reported', source: 'synthetic test' } } });
    const a0 = audit.provenance.assets[0], q = a0.provenance;
    return q.runtimeReadStatus === 'loaded' && q.estimatorVersion === 'vault50-runtime-market-read-v1' && q.population.sampleSize === 12 && q.population.dateWindow.start === '2026-11-20' && q.population.dateWindow.end === '2026-12-20' && q.population.formatFallback === true && q.uncertainty.method.includes('empirical') && Number.isFinite(a0.marketPremium.publishedVsRuntimePp) && audit.provenance.sides.A.observedAcquisitionCost.value === 6200 && audit.provenance.sides.A.rosterSpecificUtility.value === 4.2;
  })(), audit.provenance.assets[0].provenance);
  const html = Prov.html(audit.provenance, x => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'));
  ok('provenance HTML discloses all five concepts, estimator, population, uncertainty and runtime-vs-published reasons', ['Reference market value', 'Observed acquisition cost', 'Market premium', 'Package consolidation', 'Roster-specific utility', 'vault50-runtime-market-read-v1', 'sample n=12', '2026-11-20..2026-12-20', 'fallback tier', 'Empirical range', 'Runtime versus published pricing differences', 'Median convention', 'risen filter'].every(t => html.includes(t)), { length: html.length });
  const evil = { ...audit.provenance, assets: [{ ...audit.provenance.assets[0], name: '<img src=x onerror=1>' }] };
  ok('provenance HTML escapes asset names', !Prov.html(evil, x => String(x).replace(/</g, '&lt;').replace(/>/g, '&gt;')).includes('<img'));

  // 4. Calculator and player-card UI wiring exists and preserves existing selectors.
  const trade = read('trade.html');
  ok('Trade Calculator loads pricing-provenance.js and attaches/discloses it on demand', trade.includes('pricing-provenance.js') && trade.includes('attachPricingProvenance(VaultTradePolicy.priceAudit(Vault, aAssets, bAssets)') && trade.includes('loadTradePricingProvenance') && trade.includes('VaultPriceAuditUI.html(prices, teamA, teamB, Vault.escapeHtml)'), null);
  const auditUi = read('trade-price-audit-ui.js');
  ok('Trade Calculator pricing disclosure inserts provenance within the existing comparison details', auditUi.includes('ontoggle=') && auditUi.includes('VaultPricingProvenance.html(prices.provenance') && auditUi.includes('Compare how the pricing methods value this trade'));
  ok('player card renders a price-provenance disclosure without changing the market-value heading', read('player-card.js').includes('Price provenance') && read('player-card.js').includes('runtime comparable read') && read('player-card.js').includes('not a confidence interval'));

  const passed = checks.filter(c => c.ok).length;
  const receipt = {
    schema: 'vault50-pricing-provenance-check-v1', generatedAt: new Date().toISOString(),
    scope: 'Offline verification of additive pricing provenance and disclosure; no official formula, weight, grade or Vault Value changed.',
    summary: { passed, failed: checks.length - passed, total: checks.length },
    checks,
    examples: {
      runtimeRead: { key: 'n:tommy devito', n: read1.n, premium: read1.premium, estimator: read1.estimator, uncertainty: read1.uncertainty, dateWindow: [read1.dateStart, read1.dateEnd], formatTier: read1.formatTier, formatFallback: read1.formatFallback, sourceMix: read1.sourceMix },
      auditProvenanceSides: audit.provenance.sides,
      auditRuntimeVsPublished: audit.provenance.runtimeVsPublished
    }
  };
  const out = path.join(ROOT, 'docs/audit/vault50');
  fs.writeFileSync(path.join(out, 'pricing-provenance.json'), JSON.stringify(receipt, null, 2) + '\n');
  const md = ['# Vault 5.0 pricing provenance verification', '', 'Generated: ' + receipt.generatedAt + '. Offline additive disclosure check; official pricing formulas, grading weights and Vault Values unchanged.', '', `Checks: **${passed}/${checks.length} passed**.`, '', ...checks.map(c => '- ' + (c.ok ? 'PASS' : 'FAIL') + ' — ' + c.name), '', '## Scope', '', receipt.scope, ''];
  fs.writeFileSync(path.join(out, 'pricing-provenance.md'), md.join('\n'));
  console.log('Pricing provenance checks: ' + passed + '/' + checks.length);
  process.exit(passed === checks.length ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
