/* Read-only probe: downstream effect of the +562.5% one-QB premium on
   Tommy DeVito (current main grade-values.json) in Trade Calculator style
   pricing (Vault.marketSideValues default market:true) and display helpers.
   Usage: node docs/audit/comprehensive/probes/premium-impact-probe.cjs <repoRoot> */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ROOT = path.resolve(process.argv[2] || '.');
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
const V = sandbox.Vault;
const grade = JSON.parse(read('data/grade-values.json'));
const ktc = JSON.parse(read('data/ktc-values.json'));
const pickVal = (season, round, slot = 'mid') => ktc.picks.find(p => +p.season === season && +p.round === round && p.slot === slot)?.oneQB ?? null;
const prem = grade.formats.oneQB['n:tommy devito'];
const ktcQb = ktc.players.find(p => p.name === 'Tommy DeVito')?.oneQB ?? null;
const pick3 = pickVal(2027, 3), pick2 = pickVal(2027, 2), pick4 = pickVal(2027, 4);
V.setGradeMarket(null, false, 0);
const player = v => ({ type: 'player', name: 'Tommy DeVito', pos: 'QB', value: v });
const pick = (round, season, v) => ({ type: 'pick', name: `${season} ${round}${['', 'st', 'nd', 'rd', 'th'][round] || 'th'}`, season, round, value: v });
const cases = [
  ['DeVito vs 2027 3rd (mid)', player(ktcQb), pick(3, 2027, pick3)],
  ['DeVito vs 2027 2nd (mid)', player(ktcQb), pick(2, 2027, pick2)],
  ['DeVito vs 2027 4th (mid)', player(ktcQb), pick(4, 2027, pick4)]
];
function side(a, b, withGrade) {
  const A = [a], B = [b];
  const r = withGrade ? V.marketSideValues(A, B) : V.marketSideValues(A, B, { market: false });
  const avg = (r.valueA + r.valueB) / 2 || 1;
  const gap = (r.valueA - r.valueB) / avg * 100; // positive = side A favored
  return { valueA: +r.valueA.toFixed(2), valueB: +r.valueB.toFixed(2), signedGapPct: +gap.toFixed(2), absGapPct: +Math.abs(gap).toFixed(2), bucket: V.fairnessBucket(Math.abs(gap), 0, 0), basis: r.basis || null, raw: [r.rawA, r.rawB], bonus: [r.bonusA, r.bonusB] };
}
const legacy = { ktcQb, pick2, pick3, pick4, premium: prem, gradeMultiplier: 1 + prem / 100, gradeValueDeVito: +(ktcQb * (1 + prem / 100)).toFixed(2) };
V.setGradeMarket(grade, false, 0);
const withGrade = cases.map(([name, a, b]) => ({ name, ...side(a, b, true) }));
V.setGradeMarket(null, false, 0);
const noGrade = cases.map(([name, a, b]) => ({ name, ...side(a, b, false) }));
// marketData-style display phrase/text (ratio premium as % over KTC; the same number is shown as "563% over").
const display = { premiumPct: prem, overKtcMultiple: 1 + prem / 100, averageDenominatorPct: +(200 * (1 + prem / 100 - 1) / (1 + prem / 100 + 1)).toFixed(2) };
console.log(JSON.stringify({ source: path.join(ROOT, 'data/grade-values.json'), updated: grade.updated, oneQbDeVito: legacy, display, comparisonsWithGradeTable: withGrade, comparisonsKtcOnly: noGrade }, null, 1));
