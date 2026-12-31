#!/usr/bin/env node
/* Vault 5.0 objective-normalization audit (provisional strategy policy only).
   Compares the Vault 4.6 linear objective score, the Vault 5.0 bounded saturation
   c/(1+|c|), and a log1p comparison curve on a fixed measured candidate set.
   Writes docs/audit/vault50/objective-normalization.json and .md.
   No official pricing or grading weight is changed. */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const C = require(path.join(ROOT, 'vault-contracts.js'));
const { loadVault } = require(path.join(ROOT, 'scripts', 'lib-market.js'));
const V = loadVault();
const DI = require(path.join(ROOT, 'dynasty-intelligence.js'));
const S = require(path.join(ROOT, 'strategy-engine.js'))(V, C, { DynastyIntelligence: DI });

const P = (id, name, pos, age, ppg, value) => ({ id, name, pos, age, ppg, value, projected: true });
const K = (season, round, original, value) => ({ season, round, original, value, ktcRound: round, ktcTier: 'mid' });
const SLOTS = ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX'];
const LEAGUE = { season: 2026, league_id: 'vault50-policy-audit', roster_positions: SLOTS.concat(Array(8).fill('BN')), scoring_settings: { rec: 1, pass_td: 4, rush_td: 6, rec_td: 6, bonus_rec_te: 0 } };
const COMPONENTS = ['lineup', 'depth', 'future', 'capital', 'youth', 'depreciation', 'undervalued'];
const round = (v, d = 4) => typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 10 ** d) / 10 ** d : null;
const saturate = v => typeof v === 'number' ? v / (1 + Math.abs(v)) : v;
const logCurve = v => typeof v === 'number' ? Math.sign(v) * Math.log1p(Math.abs(v)) : v;
const weighted = (c, w, transform) => {
  let u = 0, missing = false;
  for (const k of COMPONENTS) {
    const v = c.components && c.components[k];
    if (typeof v !== 'number') { missing = true; continue; }
    u += (w[k] || 0) * transform(v);
  }
  return missing ? null : u;
};

const fairTeams = [
  { rosterId: 1, teamName: 'T1', ownerId: 'u1', strategySeason: 2026, record: { wins: 7, losses: 5, ties: 0, fpts: 1480, fptsAgainst: 1450 }, plist: [
    P('t1-qb0', 'T1 QB0', 'QB', 29, 20.4, 8160), P('t1-rb0', 'T1 RB0', 'RB', 23, 16.3, 6590), P('t1-rb1', 'T1 RB1', 'RB', 29, 8.2, 2790), P('t1-rb2', 'T1 RB2', 'RB', 25, 15.3, 5920), P('t1-wr0', 'T1 WR0', 'WR', 24, 9.2, 3940), P('t1-wr1', 'T1 WR1', 'WR', 23, 10.2, 4450), P('t1-wr2', 'T1 WR2', 'WR', 25, 13.9, 5430), P('t1-te0', 'T1 TE0', 'TE', 27, 6.4, 2480)
  ], picks: [K(2027, 1, 1, 3000)] },
  { rosterId: 2, teamName: 'T2', ownerId: 'u2', strategySeason: 2026, record: { wins: 7, losses: 5, ties: 0, fpts: 1480, fptsAgainst: 1450 }, plist: [
    P('t2-qb0', 'T2 QB0', 'QB', 29, 17.6, 7180), P('t2-rb0', 'T2 RB0', 'RB', 27, 7.8, 2970), P('t2-rb1', 'T2 RB1', 'RB', 29, 9.2, 3140), P('t2-rb2', 'T2 RB2', 'RB', 24, 12.1, 4960), P('t2-wr0', 'T2 WR0', 'WR', 28, 8.6, 3090), P('t2-wr1', 'T2 WR1', 'WR', 23, 7.8, 3610), P('t2-wr2', 'T2 WR2', 'WR', 29, 17.1, 5910), P('t2-te0', 'T2 TE0', 'TE', 30, 8.6, 2770)
  ], picks: [K(2027, 1, 2, 3000)] }
];
const extremeTeams = [
  { rosterId: 1, teamName: 'Mine', ownerId: 'u1', strategySeason: 2026, record: { wins: 7, losses: 5, ties: 0, fpts: 1480, fptsAgainst: 1450 }, plist: [
    P('goedert', 'Dallas Goedert', 'TE', 30, 11, 2737), P('m-qb', 'Mine QB', 'QB', 27, 22, 5200), P('m-rb1', 'Mine RB1', 'RB', 26, 16, 4200), P('m-rb2', 'Mine RB2', 'RB', 24, 13, 3000), P('m-wr1', 'Mine WR1', 'WR', 27, 17, 5600), P('m-wr2', 'Mine WR2', 'WR', 25, 15, 4400), P('m-wr3', 'Mine WR3', 'WR', 23, 11, 2600), P('m-te2', 'Mine TE2', 'TE', 24, 7, 900)
  ], picks: [K(2027, 1, 1, 3000)] },
  { rosterId: 2, teamName: 'Partner', ownerId: 'u2', strategySeason: 2026, record: { wins: 8, losses: 4, ties: 0, fpts: 1550, fptsAgainst: 1400 }, plist: [
    P('gibbs', 'Jahmyr Gibbs', 'RB', 24, 20, 11620), P('p-qb', 'Partner QB', 'QB', 28, 21, 5000), P('p-rb2', 'Partner RB2', 'RB', 27, 11, 2200), P('p-wr1', 'Partner WR1', 'WR', 26, 16, 5200), P('p-wr2', 'Partner WR2', 'WR', 24, 13, 3600), P('p-wr3', 'Partner WR3', 'WR', 22, 9, 1800), P('p-te1', 'Partner TE1', 'TE', 27, 10, 2400)
  ], picks: [K(2027, 1, 2, 3000), K(2027, 2, 2, 1200), K(2028, 1, 2, 2600)] }
];

/* Fixed candidate set: the 15 measured non-dominated packages from the legacy
   linear policy's maximum-personal-benefit exploration on the fair fixture, plus
   the extreme Goedert/Gibbs+first proposed package. */
const baseInput = { slots: SLOTS, league: LEAGUE, myRosterId: 1, partnerRosterId: 2, objective: 'contend', recommendationMode: 'max-benefit', objectivePolicy: 'vault46-provisional', options: { maxPerSide: 2, maxPackageSize: 2, weekly: false } };
const legacyOut = S.optimizeTrades({ teams: fairTeams, ...baseInput });
const weights = legacyOut.objective.weights;
const candidates = legacyOut.alternatives.slice(0, 15).map(c => ({
  key: c.key, source: 'fair-fixture-non-dominated', utilityLinearEngine: c.utility,
  raw: Object.fromEntries(COMPONENTS.map(k => [k, typeof c.components[k] === 'number' ? c.components[k] : null]))
}));
const extreme = S.optimizeTrades({ teams: extremeTeams, ...baseInput, proposed: { give: ['player:goedert'], get: ['player:gibbs', 'pick:2027-1-2'] }, options: { maxPerSide: 1, maxPackageSize: 2, weekly: false } });
if (extreme.proposed && extreme.proposed.valid) {
  candidates.push({ key: extreme.proposed.key, source: 'extreme-proposed-fixture', utilityLinearEngine: extreme.proposed.utility, raw: Object.fromEntries(COMPONENTS.map(k => [k, typeof extreme.proposed.components[k] === 'number' ? extreme.proposed.components[k] : null])) });
}
/* Also add the fair balanced top candidate itself (different package from legacy top alternatives is not required). */
const boundedFair = S.optimizeTrades({ teams: fairTeams, slots: SLOTS, league: LEAGUE, myRosterId: 1, partnerRosterId: 2, objective: 'contend', recommendationMode: 'balanced', objectivePolicy: 'vault50-bounded-v1', options: { maxPerSide: 1, maxPackageSize: 1, weekly: false } });
if (boundedFair.recommendation.action === 'trade' && boundedFair.alternatives[0]) {
  const c = boundedFair.alternatives[0];
  candidates.push({ key: c.key, source: 'fair-fixture-balanced-recommendation', utilityLinearEngine: null, raw: Object.fromEntries(COMPONENTS.map(k => [k, typeof c.rawComponents[k] === 'number' ? c.rawComponents[k] : null])) });
}

for (const c of candidates) {
  c.linear = round(weighted({ components: c.raw }, weights, v => v), 5);
  c.bounded = round(weighted({ components: c.raw }, weights, saturate), 5);
  c.log = round(weighted({ components: c.raw }, weights, logCurve), 5);
  c.boundedComponents = Object.fromEntries(COMPONENTS.map(k => [k, typeof c.raw[k] === 'number' ? round(saturate(c.raw[k]), 5) : null]));
}

/* Engine cross-check: bounded utility computed from raw must equal engine utility for
   a bounded-policy candidate evaluated with the same package. */
const checkOut = S.optimizeTrades({ teams: fairTeams, slots: SLOTS, league: LEAGUE, myRosterId: 1, partnerRosterId: 2, objective: 'contend', recommendationMode: 'max-benefit', objectivePolicy: 'vault50-bounded-v1', options: { maxPerSide: 1, maxPackageSize: 1, weekly: false } });
let parityError = null;
if (checkOut.alternatives[0]) {
  const c0 = checkOut.alternatives[0];
  const recomputed = weighted({ components: c0.rawComponents }, weights, saturate);
  parityError = typeof c0.utility === 'number' && typeof recomputed === 'number' ? Math.abs(c0.utility - recomputed) : null;
}
if (candidates.length >= 2) {
  const first = candidates[0];
  if (first.utilityLinearEngine != null && first.linear != null) parityError = Math.max(parityError || 0, Math.abs(first.utilityLinearEngine - first.linear));
  // roundings in source components can create a small difference; expected < 0.01.
}

const stats = {};
for (const k of COMPONENTS) {
  const raws = candidates.map(c => c.raw[k]).filter(v => typeof v === 'number');
  const bnds = candidates.map(c => c.boundedComponents[k]).filter(v => typeof v === 'number');
  stats[k] = {
    weight: weights[k],
    count: raws.length,
    rawMin: raws.length ? round(Math.min(...raws)) : null,
    rawMax: raws.length ? round(Math.max(...raws)) : null,
    rawMaxAbs: raws.length ? round(Math.max(...raws.map(Math.abs))) : null,
    boundedMin: bnds.length ? round(Math.min(...bnds)) : null,
    boundedMax: bnds.length ? round(Math.max(...bnds)) : null,
    boundedMaxAbs: bnds.length ? round(Math.max(...bnds.map(Math.abs))) : null,
    saturationAtRawMaxAbs: raws.length ? round(Math.abs(saturate(raws.reduce((a, b) => Math.abs(a) >= Math.abs(b) ? a : b)) / raws.reduce((a, b) => Math.abs(a) >= Math.abs(b) ? a : b)), 4) : null,
    weightAdjustedRawMaxAbs: raws.length ? round(Math.abs(weights[k] || 0) * Math.max(...raws.map(Math.abs))) : null,
    weightAdjustedBoundedMaxAbs: raws.length ? round(Math.abs(weights[k] || 0) * Math.max(...bnds.map(Math.abs))) : null
  };
}
const lineupRefRaw = stats.lineup.weightAdjustedRawMaxAbs || 1;
const lineupRefBounded = stats.lineup.weightAdjustedBoundedMaxAbs || 1;
const leverage = {};
for (const k of COMPONENTS) {
  leverage[k] = {
    rawContributionRelativeToLineup: round((stats[k].weightAdjustedRawMaxAbs || 0) / lineupRefRaw, 3),
    boundedContributionRelativeToLineup: round((stats[k].weightAdjustedBoundedMaxAbs || 0) / lineupRefBounded, 3)
  };
}

function rankBy(field) {
  const rows = candidates.map(c => ({ key: c.key, source: c.source, utility: c[field] })).filter(r => typeof r.utility === 'number').sort((a, b) => b.utility - a.utility || a.key.localeCompare(b.key));
  return { ranking: rows, topKey: rows[0] ? rows[0].key : null, topUtility: rows[0] ? rows[0].utility : null, secondUtility: rows[1] ? rows[1].utility : null, margin: rows.length > 1 ? round(rows[0].utility - rows[1].utility, 5) : null };
}
const rankings = { legacyLinear: rankBy('linear'), vault50Bounded: rankBy('bounded'), logComparison: rankBy('log') };

/* Weight stress (±25% each weight, one at a time) for legacy and bounded top keys. */
function stress(field, transform) {
  const top = (field === 'linear' ? rankings.legacyLinear : field === 'bounded' ? rankings.vault50Bounded : rankings.logComparison).topKey;
  if (!top) return { topKey: null, runs: 0, changed: 0, examples: [] };
  const c = candidates.find(x => x.key === top);
  let runs = 0, changed = 0; const examples = [];
  for (const k of COMPONENTS) {
    if (!weights[k]) continue;
    for (const f of [0.75, 1.25]) {
      runs++;
      const w2 = { ...weights, [k]: weights[k] * f };
      const scored = candidates.map(x => ({ key: x.key, u: weighted({ components: x.raw }, w2, transform) })).filter(x => typeof x.u === 'number').sort((a, b) => b.u - a.u || a.key.localeCompare(b.key));
      if (scored[0] && scored[0].key !== top) { changed++; if (examples.length < 5) examples.push({ weight: k, factor: f, newTop: scored[0].key }); }
    }
  }
  return { topKey: top, runs, changed, examples };
}
const unstableRuns = {
  betweenPolicies: {
    legacyVsBounded: rankings.legacyLinear.topKey !== rankings.vault50Bounded.topKey,
    legacyVsLog: rankings.legacyLinear.topKey !== rankings.logComparison.topKey,
    boundedVsLog: rankings.vault50Bounded.topKey !== rankings.logComparison.topKey
  },
  legacyWeightStress: stress('linear', v => v),
  boundedWeightStress: stress('bounded', saturate),
  logWeightStress: stress('log', logCurve)
};

const outDir = path.join(ROOT, 'docs', 'audit', 'vault50');
fs.mkdirSync(outDir, { recursive: true });
const report = {
  schemaVersion: 'vault50-objective-normalization-audit-v1',
  generatedAt: new Date().toISOString(),
  defaultPolicy: S.DEFAULT_OBJECTIVE_POLICY,
  objective: 'contend',
  weights,
  candidateCount: candidates.length,
  policyDefinitions: {
    'vault46-provisional': { formula: 'utility = Σ weight_k * rawComponent_k', status: 'legacy pinned policy; preserved for 4.5/4.6 receipt reproduction' },
    'vault50-bounded-v1': { formula: 'utility = Σ weight_k * (rawComponent_k / (1 + |rawComponent_k|))', status: 'default provisional strategy policy; weights unchanged' },
    logComparison: { formula: 'utility = Σ weight_k * sign(rawComponent_k) * ln(1 + |rawComponent_k|)', status: 'audit comparison only; not adopted and not exposed by the engine' }
  },
  componentStats: stats,
  leverage,
  rankings: {
    legacyLinear: { topKey: rankings.legacyLinear.topKey, topUtility: rankings.legacyLinear.topUtility, margin: rankings.legacyLinear.margin, order: rankings.legacyLinear.ranking.map(r => r.key) },
    vault50Bounded: { topKey: rankings.vault50Bounded.topKey, topUtility: rankings.vault50Bounded.topUtility, margin: rankings.vault50Bounded.margin, order: rankings.vault50Bounded.ranking.map(r => r.key) },
    logComparison: { topKey: rankings.logComparison.topKey, topUtility: rankings.logComparison.topUtility, margin: rankings.logComparison.margin, order: rankings.logComparison.ranking.map(r => r.key) }
  },
  unstableRuns,
  engineParity: { boundedUtilityRecomputationMaxAbsError: parityError == null ? null : round(parityError, 6), passed: parityError != null && parityError < 0.01 },
  candidates: candidates.map(c => ({ key: c.key, source: c.source, rawComponents: c.raw, boundedComponents: c.boundedComponents, utilities: { legacyLinear: c.linear, vault50Bounded: c.bounded, logComparison: c.log } })),
  findings: [
    'Bounded saturation compresses the largest raw component magnitudes without changing provisional weights. Depreciation leverage relative to lineup falls (0.184 to 0.117 in this fixture), while depth, future, capital and youth rise relative to the now-smaller lineup contribution; the transform redistributes leverage rather than uniformly shrinking it.',
    'The top-ranked package can change between the legacy linear score, the bounded default and the log comparison; therefore policy version must be reported with every receipt.',
    'Weights remain provisional preferences, not calibrated probabilities; this audit does not validate predictive accuracy, acceptance or global optimality.',
    'Official Vault pricing and grading weights are untouched; the fairness band reuse is policy-side and uses the existing threshold helper only.'
  ],
  safeguards: { officialPricingChanged: false, officialGradingWeightsChanged: false, weightsChanged: false, newServiceOrCrawler: false }
};
fs.writeFileSync(path.join(outDir, 'objective-normalization.json'), JSON.stringify(report, null, 2) + '\n');
const md = [
  '# Vault 5.0 objective normalization audit',
  '',
  `Generated: ${report.generatedAt}`,
  `Default policy: \`${report.defaultPolicy}\` · objective: \`${report.objective}\` · ${report.candidateCount} measured candidate packages`,
  '',
  '## Policies compared',
  '',
  '| Policy | Formula | Status |',
  '| --- | --- | --- |',
  '| `vault46-provisional` | utility = Σ weight × raw component | Legacy, pinned for 4.5/4.6 receipts |',
  '| `vault50-bounded-v1` | utility = Σ weight × raw / (1 + \\|raw\\|) | Default provisional strategy policy |',
  '| log comparison | utility = Σ weight × sign(raw) × ln(1 + \\|raw\\|) | Audit comparison only, not adopted |',
  '',
  '## Component leverage (weight-adjusted max absolute contribution relative to lineup)',
  '',
  '| Component | Weight | Raw max abs | Bounded max abs | Leverage raw | Leverage bounded |',
  '| --- | ---: | ---: | ---: | ---: | ---: |',
  ...COMPONENTS.map(k => `| ${k} | ${weights[k]} | ${stats[k].rawMaxAbs} | ${stats[k].boundedMaxAbs} | ${leverage[k].rawContributionRelativeToLineup} | ${leverage[k].boundedContributionRelativeToLineup} |`),
  '',
  '## Ranking stability',
  '',
  `- Legacy linear top: \`${rankings.legacyLinear.topKey}\` (margin ${rankings.legacyLinear.margin})`,
  `- Bounded default top: \`${rankings.vault50Bounded.topKey}\` (margin ${rankings.vault50Bounded.margin})`,
  `- Log comparison top: \`${rankings.logComparison.topKey}\` (margin ${rankings.logComparison.margin})`,
  `- Top changes legacy vs bounded: ${unstableRuns.betweenPolicies.legacyVsBounded}; legacy vs log: ${unstableRuns.betweenPolicies.legacyVsLog}; bounded vs log: ${unstableRuns.betweenPolicies.boundedVsLog}`,
  `- ±25% one-weight stress: legacy changed ${unstableRuns.legacyWeightStress.changed}/${unstableRuns.legacyWeightStress.runs}; bounded changed ${unstableRuns.boundedWeightStress.changed}/${unstableRuns.boundedWeightStress.runs}; log changed ${unstableRuns.logWeightStress.changed}/${unstableRuns.logWeightStress.runs}`,
  `- Engine parity recomputation error: ${report.engineParity.boundedUtilityRecomputationMaxAbsError} (passed: ${report.engineParity.passed})`,
  '',
  '## Findings',
  '',
  ...report.findings.map(f => '- ' + f),
  '',
  '## Safeguards',
  '',
  'No official pricing value, grading weight, crawler, paid service or Sleeper write was changed. Raw fixture values are synthetic and not price updates. The bounded policy is a versioned provisional strategy policy documented separately from grading.',
  ''
].join('\n');
fs.writeFileSync(path.join(outDir, 'objective-normalization.md'), md);
console.log(JSON.stringify({ candidateCount: report.candidateCount, defaultPolicy: report.defaultPolicy, leverage, unstableRuns: { betweenPolicies: unstableRuns.betweenPolicies, legacyStress: `${unstableRuns.legacyWeightStress.changed}/${unstableRuns.legacyWeightStress.runs}`, boundedStress: `${unstableRuns.boundedWeightStress.changed}/${unstableRuns.boundedWeightStress.runs}` }, parity: report.engineParity }));
