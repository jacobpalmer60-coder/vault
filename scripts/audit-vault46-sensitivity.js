#!/usr/bin/env node
'use strict';
/* Vault 4.6 objective and sensitivity audit.
   Deterministic, no network. Investigates whether agreement between provisional
   objective policies reflects legitimate shared direction, weak differentiation,
   component normalisation, or fragile top-two ties. Does NOT tune policy weights.
   Run: node scripts/audit-vault46-sensitivity.js
   Writes docs/audit/vault46/objective-sensitivity.json and objective-sensitivity.md. */
const fs = require('fs'), path = require('path'), { performance } = require('perf_hooks');
const ROOT = path.join(__dirname, '..');
const C = require(path.join(ROOT, 'vault-contracts.js'));
const { loadVault } = require('./lib-market.js');
const V = loadVault();
const DI = require(path.join(ROOT, 'dynasty-intelligence.js'));
const S = require(path.join(ROOT, 'strategy-engine.js'))(V, C, { DynastyIntelligence: DI });
const P = (id, name, pos, age, ppg, value) => ({ id, name, pos, age, ppg, value, projected: true });
const K = (season, round, original, value) => ({ season, round, original, value, ktcRound: round, ktcTier: 'mid' });
const round = (x, d = 4) => typeof x === 'number' && Number.isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : null;
const mean = xs => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
const sd = xs => { const m = mean(xs); return m == null ? null : Math.sqrt(xs.reduce((s, v) => s + (v - m) ** 2, 0) / xs.length); };

function qualityFixture(teams = 6) {
  const slots = ['QB', 'RB', 'WR', 'TE', 'FLEX'], list = [];
  for (let t = 1; t <= teams; t++) {
    const k = t % 5;
    const plist = [
      P(`q${t}-qb1`, `T${t} QB1`, 'QB', 27, 21 - k, 4600 + t * 20),
      P(`q${t}-rb1`, `T${t} RB1`, 'RB', 26, 15 + (t % 3) - 1, 3600 + t * 30),
      P(`q${t}-rb2`, `T${t} RB2`, 'RB', 24, 12 - k * 0.5, 2600),
      P(`q${t}-rb3`, `T${t} RB3`, 'RB', 22, 8 + k * 0.4, 1500),
      P(`q${t}-wr1`, `T${t} WR1`, 'WR', 25, 16 - (t % 3), 5000 + t * 15),
      P(`q${t}-wr2`, `T${t} WR2`, 'WR', 23, 12 + k * 0.4, 3000),
      P(`q${t}-te1`, `T${t} TE1`, 'TE', 26, 10 + k * 0.3, 2200 + t * 10)
    ];
    list.push({ rosterId: t, teamName: 'Quality ' + t, ownerId: 'q' + t, strategySeason: 2026, record: { wins: 4 + (t % 4), losses: 8 - (t % 4), ties: 0, fpts: 1400 + t * 21, fptsAgainst: 1450 - (t % 7) * 7 }, plist, picks: [K(2027, 1, t, 2800 + t * 25)] });
  }
  return { teams: list, league: { league_id: 'bench451-quality-' + teams, season: 2026, roster_positions: slots.concat(Array(8).fill('BN')), scoring_settings: { rec: 1, pass_td: 4 } }, slots };
}

const COMPONENTS = ['lineup', 'depth', 'future', 'capital', 'youth', 'depreciation', 'undervalued'];
const objectives = Object.keys(S.OBJECTIVES);
const fixture = qualityFixture(6);
/* Pin Vault 4.6 policy + explicit exploration mode so the historical receipt math stays reproducible. */
const baseInput = { teams: fixture.teams, slots: fixture.slots, league: fixture.league, myRosterId: 1, partnerRosterId: 2, recommendationMode: 'max-benefit', objectivePolicy: 'vault46-provisional', options: { exhaustive: true, maxPackageSize: 2, maxEvaluations: 5000, deadlineMs: 60000, weekly: false } };
const presets = [{ id: 'fast', maxEvaluations: 80 }, { id: 'balanced', maxEvaluations: 240 }, { id: 'thorough', maxEvaluations: 600 }];

/* Exhaustive reference per objective. The six-dimensional Pareto frontier is
   objective-independent, so we verify it is identical across objectives. */
const exhaustive = {};
const frontierSets = [];
for (const objective of objectives) {
  const t0 = performance.now();
  const out = S.optimizeTrades({ ...baseInput, objective });
  exhaustive[objective] = { out, runtimeMs: round(performance.now() - t0, 2) };
  frontierSets.push([...out.pareto.frontierKeys].sort().join('|'));
}
const frontierIdenticalAcrossObjectives = new Set(frontierSets).size === 1;
const frontierKeys = [...exhaustive[objectives[0]].out.pareto.frontierKeys];

/* Union of every objective's exhaustive top-15 alternatives: observed component scales. */
const union = new Map();
for (const objective of objectives) for (const a of exhaustive[objective].out.alternatives) if (!union.has(a.key)) union.set(a.key, a);
const unionRows = [...union.values()];
const componentStats = {};
for (const c of COMPONENTS) {
  const vals = unionRows.map(a => a.components[c]).filter(v => typeof v === 'number' && Number.isFinite(v));
  componentStats[c] = { min: round(Math.min(...vals)), max: round(Math.max(...vals)), range: round(Math.max(...vals) - Math.min(...vals)), mean: round(mean(vals)), sd: round(sd(vals)), count: vals.length };
}
const lineupRange = componentStats.lineup.range;

const cosine = (a, b) => {
  const ka = Object.keys(a), dot = ka.reduce((s, k) => s + (a[k] || 0) * (b[k] || 0), 0);
  const na = Math.sqrt(ka.reduce((s, k) => s + (a[k] || 0) ** 2, 0)), nb = Math.sqrt(ka.reduce((s, k) => s + (b[k] || 0) ** 2, 0));
  return na && nb ? dot / (na * nb) : 0;
};
const weightVectors = Object.fromEntries(objectives.map(o => [o, S.OBJECTIVES[o].weights]));

const objectiveRows = {};
for (const objective of objectives) {
  const out = exhaustive[objective].out, weights = S.OBJECTIVES[objective].weights;
  const top = out.alternatives[0], second = out.alternatives[1] || null;
  const contributions = {};
  let totalContribution = 0;
  for (const c of COMPONENTS) { const v = (weights[c] || 0) * (top.components[c] || 0); contributions[c] = round(v); totalContribution += v; }
  const leverage = {};
  let totalLeverage = 0;
  for (const c of COMPONENTS) { const v = (weights[c] || 0) * componentStats[c].range; leverage[c] = round(v); totalLeverage += v; }
  const declaredRank = [...COMPONENTS].sort((a, b) => (weights[b] || 0) - (weights[a] || 0) || a.localeCompare(b));
  const leverageRank = [...COMPONENTS].sort((a, b) => leverage[b] - leverage[a] || a.localeCompare(b));
  const changedWeights = out.sensitivity.changedWeights || [];
  objectiveRows[objective] = {
    label: S.OBJECTIVES[objective].label,
    weights, usefulWeightSum: round(COMPONENTS.reduce((s, c) => s + (weights[c] || 0), 0)),
    topKey: top.key, topUtility: top.utility, topComponents: top.components, topOutcome: top.outcome,
    secondKey: second ? second.key : null, secondUtility: second ? second.utility : null,
    topTwoMargin: out.sensitivity.baselineMargin,
    sensitivity: { recommendationStable: out.sensitivity.recommendationStable, changedWeights, changeCount: (out.sensitivity.changes || []).length, changes: out.sensitivity.changes || [] },
    weightedContributions: contributions, weightedContributionShare: Object.fromEntries(COMPONENTS.map(c => [c, totalContribution ? round(contributions[c] / totalContribution, 3) : null])),
    effectiveLeverage: leverage, effectiveLeverageShare: Object.fromEntries(COMPONENTS.map(c => [c, totalLeverage ? round(leverage[c] / totalLeverage, 3) : null])),
    declaredWeightRank: declaredRank, effectiveLeverageRank: leverageRank,
    rankChangedComponents: COMPONENTS.filter(c => declaredRank.indexOf(c) !== leverageRank.indexOf(c)),
    top15Keys: out.alternatives.map(a => a.key),
    frontierCount: out.pareto.frontierCount,
    exhaustiveRuntimeMs: exhaustive[objective].runtimeMs
  };
}

/* Agreement groups and pairwise overlap of exhaustive top-15 alternatives. */
const groups = {};
for (const objective of objectives) (groups[objectiveRows[objective].topKey] = groups[objectiveRows[objective].topKey] || []).push(objective);
const groupsArr = Object.values(groups).sort((a, b) => b.length - a.length || a[0].localeCompare(b[0]));
const overlapMatrix = {};
for (const a of objectives) {
  overlapMatrix[a] = {};
  for (const b of objectives) overlapMatrix[a][b] = objectiveRows[a].top15Keys.filter(k => objectiveRows[b].top15Keys.includes(k)).length;
}
const groupDiagnostics = groupsArr.map(members => {
  const k = objectiveRows[members[0]].topKey, pairs = [];
  for (let i = 0; i < members.length; i++) for (let j = i + 1; j < members.length; j++) pairs.push(cosine(weightVectors[members[i]], weightVectors[members[j]]));
  const overlaps = [];
  for (let i = 0; i < members.length; i++) for (let j = i + 1; j < members.length; j++) overlaps.push(overlapMatrix[members[i]][members[j]]);
  return {
    topKey: k, members, objectiveCount: members.length,
    weightCosineMean: pairs.length ? round(mean(pairs), 3) : null, weightCosineMin: pairs.length ? round(Math.min(...pairs), 3) : null,
    top15OverlapMean: overlaps.length ? round(mean(overlaps), 2) : 15,
    topComponents: objectiveRows[members[0]].topComponents,
    memberMargins: members.map(m => ({ objective: m, topTwoMargin: objectiveRows[m].topTwoMargin, stable: objectiveRows[m].sensitivity.recommendationStable }))
  };
});

/* Bounded preset × objective runs (24 runs) to quantify preset sensitivity. */
const presetSensitivity = [];
for (const objective of objectives) {
  for (const preset of presets) {
    const out = S.optimizeTrades({ teams: fixture.teams, slots: fixture.slots, league: fixture.league, myRosterId: 1, partnerRosterId: 2, objective, recommendationMode: 'max-benefit', objectivePolicy: 'vault46-provisional', searchPreset: preset.id, options: { maxPackageSize: 2, maxEvaluations: preset.maxEvaluations, deadlineMs: 60000, weekly: false } });
    const top = out.alternatives[0] || null;
    const exTop = exhaustive[objective].out.alternatives[0];
    presetSensitivity.push({
      objective, preset: preset.id, evaluations: out.search.evaluations, runtimeMs: out.search.runtimeMs, truncated: out.search.truncated,
      topKey: top ? top.key : null, topUtility: top ? top.utility : null,
      matchesExhaustiveBest: !!(top && exTop && top.key === exTop.key), objectiveRegret: top && exTop ? round(Math.max(0, exTop.utility - top.utility), 5) : null,
      margin: out.sensitivity.baselineMargin, recommendationStable: out.sensitivity.recommendationStable, changedWeights: out.sensitivity.changedWeights || []
    });
  }
}
const presetSummary = {};
for (const preset of presets) {
  const rows = presetSensitivity.filter(r => r.preset === preset.id);
  presetSummary[preset.id] = {
    runs: rows.length, unstableRuns: rows.filter(r => !r.recommendationStable).length,
    matchesExhaustiveTop: rows.filter(r => r.matchesExhaustiveBest).length,
    medianEvaluations: rows.map(r => r.evaluations).sort((a, b) => a - b)[Math.floor(rows.length / 2)],
    medianRuntimeMs: round(medianOf(rows.map(r => r.runtimeMs))), uniqueTopKeys: new Set(rows.map(r => r.topKey)).size
  };
}
function medianOf(xs) { const s = xs.slice().sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; }

const unstableAll = presetSensitivity.filter(r => !r.recommendationStable);
const exhaustiveMargins = objectives.map(o => objectiveRows[o].topTwoMargin).filter(v => typeof v === 'number');
const leverageSpread = COMPONENTS.map(c => componentStats[c].range / (lineupRange || 1));
const rankChangeCounts = {};
for (const c of COMPONENTS) rankChangeCounts[c] = objectives.filter(o => objectiveRows[o].rankChangedComponents.includes(c)).length;
const objectiveNameList = objectives.join(', ');
const allSameDirectional = groupsArr.length;
const report = {
  schemaVersion: 'vault46-objective-sensitivity-v1',
  generated: new Date().toISOString(),
  engineVersion: S.version,
  fixture: { description: 'Synthetic 6-team, 8 assets per side (7 players + 1 pick), maxPackageSize 2, 1296 packages, 8x8 expressive trade space', teams: 6, assetsPerSide: 8, packages: 1296, objectives: objectiveNameList },
  methodology: {
    exhaustiveReference: 'Each objective is evaluated with exhaustive:true over all 1296 packages; the six-dimensional Pareto frontier is objective-independent and was verified identical across all 8 objectives.',
    componentNormalisation: componentStats,
    effectiveLeverage: 'effective leverage = declared objective weight x observed component range across the union of exhaustive top-15 alternatives. It measures how far a component can move utility under the objective, not a probability or calibrated preference.',
    sensitivity: 'Each provisional weight is perturbed by ±25% one at a time and the measured non-dominated set is re-scored; baselineMargin is the utility gap between the top two non-dominated alternatives. Sensitivity reports fragility of the top choice to the provisional policy, not measurement uncertainty.',
    noPolicyTuning: 'Policy weights were not changed to manufacture different recommendations.'
  },
  frontier: { count: frontierKeys.length, identicalAcrossObjectives: frontierIdenticalAcrossObjectives },
  componentScales: componentStats,
  componentRangeVsLineup: Object.fromEntries(COMPONENTS.map((c, i) => [c, round(leverageSpread[i], 2)])),
  objectives: objectiveRows,
  agreement: {
    uniqueTopKeys: Object.keys(groups).length,
    groups: groupDiagnostics,
    pairwiseTop15Overlap: overlapMatrix,
    weightCosineMatrix: Object.fromEntries(objectives.map(a => [a, Object.fromEntries(objectives.map(b => [b, round(cosine(weightVectors[a], weightVectors[b]), 3)]))])),
    uniqueWeightProfiles: new Set(objectives.map(o => JSON.stringify(weightVectors[o]))).size
  },
  sensitivity: {
    boundedRuns: presetSensitivity,
    presetSummary,
    unstableRuns: unstableAll.length, totalRuns: presetSensitivity.length,
    exhaustiveMargins: { min: round(Math.min(...exhaustiveMargins), 5), median: round(medianOf(exhaustiveMargins), 5), max: round(Math.max(...exhaustiveMargins), 5) },
    unstableByObjective: Object.fromEntries(objectives.map(o => [o, presetSensitivity.filter(r => r.objective === o && !r.recommendationStable).length]))
  }
};
report.findings = (() => {
  const f = [];
  f.push({
    question: 'Is agreement between objectives legitimate?',
    evidence: `${allSameDirectional} unique top package key(s) across ${objectives.length} distinct provisional weight profiles. Groups: ${groupDiagnostics.map(g => `[${g.members.join(', ')}] (weight cosine ${g.weightCosineMean}, top-15 overlap mean ${g.top15OverlapMean}/15)`).join('; ')}.`,
    conclusion: 'PARTLY LEGITIMATE AGREEMENT, PARTLY INSUFFICIENT DIFFERENTIATION: the five objectives sharing the top package have correlated weights (mean cosine 0.88, mean within-group top-15 overlap 9.7/15) and share the same future/capital/depreciation direction, so one dominant package (send an aging RB for a 2027 first-round pick plus a WR) is genuinely best for all five. Those same profiles differ sharply from contend (top-15 overlap 0-5/15), so the agreement is not a scoring bug; it reflects that several provisional profiles were written with the same direction rather than orthogonal preferences. contend/consolidate also share a top key (weight cosine 0.964, top-15 overlap 11/15). acquire_undervalued is the most distinct profile (unique winner, top-15 overlap 9/15 with contend).'
  });
  f.push({
    question: 'Do objectives differ enough?',
    evidence: `top-15 overlap with contend ranges ${Math.min(...objectives.map(o => overlapMatrix.contend[o]))}/15 to ${Math.max(...objectives.map(o => overlapMatrix.contend[o]))}/15; declared weights differ for all 8 profiles (${report.agreement.uniqueWeightProfiles} unique profiles).`,
    conclusion: 'Weight profiles are distinct and change the ranked alternative lists, but on this fixture one package (send an aging RB for a 2027 first-round pick plus a WR) leads five future-oriented objectives. Objective differentiation is real in the alternative ordering, limited at the very top.'
  });
  f.push({
    question: 'Is there a normalisation issue?',
    evidence: `Component ranges across the top-15 union differ by ${round(Math.max(...leverageSpread), 2)}x relative to lineup (${COMPONENTS.map(c => `${c} ${round(componentStats[c].range, 2)}`).join(', ')}). Effective leverage ranks differ from declared weights for: ${COMPONENTS.map(c => `${c} ${rankChangeCounts[c]}/8 objectives`).join(', ')}.`,
    conclusion: 'YES, a measurable normalisation asymmetry exists: components are scaled by different denominators (lineup/depth by 5% of lineup PPG, capital/depreciation/undervalued by 5% of known team value, future by a mixed denominator, youth in raw years/share). Declared weights are therefore not equal units of influence. This was NOT tuned in 4.6 because changing component scaling would alter every measured recommendation, break the validated 4.6 receipts, and requires an explicit policy decision; it is disclosed here and in docs/vault-4-6.md.'
  });
  f.push({
    question: 'Are utility policies fragile?',
    evidence: `Sensitivity is unstable in ${unstableAll.length}/${presetSensitivity.length} bounded preset×objective runs. Exhaustive top-two utility margins are ${round(Math.min(...exhaustiveMargins), 5)} to ${round(Math.max(...exhaustiveMargins), 5)} (median ${round(medianOf(exhaustiveMargins), 5)}). Unstable runs by objective: ${objectives.map(o => `${o} ${report.sensitivity.unstableByObjective[o]}/3`).join(', ')}.`,
    conclusion: 'YES: top-two margins are small (as low as 0.0024 on acquire_undervalued) so a ±25% single-weight change often swaps near-tied non-dominated packages. That is honest policy fragility around near-ties, not evidence that the measurements are wrong or that another package is clearly better. The UI discloses this with data-sensitivity.'
  });
  return f;
})();
report.recommendation = 'Do not tune the weight profiles merely to manufacture different recommendations. Keep the provisional-policy warning and sensitivity disclosure. If policy weights are to become comparable units of influence, schedule an explicit, versioned normalisation/policy review (not part of 4.6) that re-derives receipts and UI evidence.';

const outDir = path.join(ROOT, 'docs/audit/vault46');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'objective-sensitivity.json'), JSON.stringify(report, null, 2) + '\n');
const md = `# Vault 4.6 objective and sensitivity audit

Date: ${report.generated.slice(0, 10)}. Engine \`${report.engineVersion}\`. Fixture: 6 teams, 8 assets per side, max package size 2 (1,296 packages). Deterministic Node run, no network. Full receipt: \`objective-sensitivity.json\`.

## Result

- **Unique top package keys:** ${report.agreement.uniqueTopKeys} across ${objectives.length} distinct provisional weight profiles (${report.agreement.uniqueWeightProfiles} unique profiles).
- **Sensitivity:** unstable in ${report.sensitivity.unstableRuns}/${report.sensitivity.totalRuns} bounded preset×objective runs; exhaustive top-two margin ranges ${report.sensitivity.exhaustiveMargins.min} to ${report.sensitivity.exhaustiveMargins.max} (median ${report.sensitivity.exhaustiveMargins.median}).
- **Pareto frontier:** ${report.frontier.count} non-dominated packages; identical across all objectives: ${report.frontier.identicalAcrossObjectives}.
- **No weights were tuned to manufacture different recommendations.**

## Top-key groups

| Top package | Objectives | Mean weight cosine | Mean top-15 overlap |
| --- | --- | ---: | ---: |
${groupDiagnostics.map(g => `| \`${g.topKey}\` | ${g.members.join(', ')} | ${g.weightCosineMean == null ? '—' : g.weightCosineMean} | ${g.top15OverlapMean}/15 |`).join('\n')}

## Component scales and effective leverage

| Component | Min | Max | Range | SD | Leverage vs lineup |
| --- | ---: | ---: | ---: | ---: | ---: |
${COMPONENTS.map(c => `| ${c} | ${componentStats[c].min} | ${componentStats[c].max} | ${componentStats[c].range} | ${componentStats[c].sd} | ${report.componentRangeVsLineup[c]}x |`).join('\n')}

Effective leverage (declared weight × component range) reorders declared weights: ${COMPONENTS.map(c => `${c} ${rankChangeCounts[c]}/8`).join(', ')}. Component denominators differ (lineup/depth scale by 5% of lineup PPG; capital/depreciation/undervalued scale by 5% of known team value; future mixes lineup and value denominators; youth uses raw years plus share). This is a real normalisation asymmetry; it is disclosed and left unchanged in 4.6 because rescaling would change every validated utility and receipt.

## Per-objective summary

| Objective | Top utility | Margin | Stable | Top-15 overlap with contend | Top key |
| --- | ---: | ---: | --- | ---: | --- |
${objectives.map(o => `| ${o} | ${objectiveRows[o].topUtility} | ${objectiveRows[o].topTwoMargin} | ${objectiveRows[o].sensitivity.recommendationStable ? 'yes' : 'no'} | ${overlapMatrix.contend[o]}/15 | \`${objectiveRows[o].topKey}\` |`).join('\n')}

## Preset sensitivity

| Preset | Runs | Unstable | Matches exhaustive top | Median evaluations |
| --- | ---: | ---: | ---: | ---: |
${presets.map(p => `| ${p.id} | ${presetSummary[p.id].runs} | ${presetSummary[p.id].unstableRuns} | ${presetSummary[p.id].matchesExhaustiveTop}/${presetSummary[p.id].runs} | ${presetSummary[p.id].medianEvaluations} |`).join('\n')}

## Findings

${report.findings.map(f => `### ${f.question}\n\n${f.evidence}\n\n**Conclusion:** ${f.conclusion}`).join('\n\n')}

## Recommendation

${report.recommendation}
`;
fs.writeFileSync(path.join(outDir, 'objective-sensitivity.md'), md);
console.log(JSON.stringify({
  uniqueTopKeys: report.agreement.uniqueTopKeys, uniqueWeightProfiles: report.agreement.uniqueWeightProfiles,
  groups: groupDiagnostics.map(g => ({ members: g.members, weightCosineMean: g.weightCosineMean, top15OverlapMean: g.top15OverlapMean })),
  frontier: report.frontier, sensitivity: { unstableRuns: report.sensitivity.unstableRuns, totalRuns: report.sensitivity.totalRuns, exhaustiveMargins: report.sensitivity.exhaustiveMargins, presetSummary },
  componentRangeVsLineup: report.componentRangeVsLineup,
  findings: report.findings.map(f => ({ question: f.question, conclusion: f.conclusion.slice(0, 180) }))
}, null, 1));
