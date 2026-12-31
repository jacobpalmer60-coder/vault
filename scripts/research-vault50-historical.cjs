#!/usr/bin/env node
'use strict';
/* Vault 5.0 Stage 6C — historical research from checked-in public artifacts.
   Run: node scripts/research-vault50-historical.cjs
   Reads only local data files. No network, no private archives, no crawler calls.
   Writes docs/audit/vault50/historical-research.json and .md.
   Every number below is recomputed from checked-in rows/aggregates. Where a
   question needs raw inputs that are not present, the report says so instead
   of inventing a result. Descriptions are not causal estimates. */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');
const DATA = path.join(ROOT, 'data');
const OUTDIR = path.join(ROOT, 'docs', 'audit', 'vault50');
const OUT_JSON = path.join(OUTDIR, 'historical-research.json');
const OUT_MD = path.join(OUTDIR, 'historical-research.md');

const readText = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const readJson = rel => JSON.parse(readText(rel));
const exists = rel => fs.existsSync(path.join(ROOT, rel));
const sha256_16 = rel => crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, rel))).digest('hex').slice(0, 16);

const r = (x, d = 2) => (Number.isFinite(x) ? +x.toFixed(d) : null);
const sum = xs => xs.reduce((a, b) => a + b, 0);
const mean = xs => xs.length ? sum(xs) / xs.length : null;
const median = xs => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const quantile = (xs, q) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const i = (s.length - 1) * q;
  const lo = Math.floor(i), hi = Math.ceil(i);
  return s[lo] + (s[hi] - s[lo]) * (i - lo);
};
const sd = xs => {
  if (xs.length < 2) return null;
  const m = mean(xs);
  return Math.sqrt(sum(xs.map(x => (x - m) ** 2)) / (xs.length - 1));
};
const pct = (k, n, d = 1) => n ? r(100 * k / n, d) : null;
const weightedMean = (rows, valueKey, weightKey = 'sides') => {
  let num = 0, den = 0;
  for (const row of rows) {
    const v = row[valueKey], w = row[weightKey];
    if (!Number.isFinite(v) || !Number.isFinite(w) || w <= 0) continue;
    num += v * w; den += w;
  }
  return den ? num / den : null;
};
const wilson = (k, n, z = 1.959963984540054) => {
  if (!Number.isFinite(k) || !Number.isFinite(n) || n <= 0) return null;
  const p = k / n, den = 1 + z * z / n;
  const centre = (p + z * z / (2 * n)) / den;
  const half = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / den;
  return { successes: k, total: n, pct: r(100 * p, 2), lowPct: r(100 * Math.max(0, centre - half), 2), highPct: r(100 * Math.min(1, centre + half), 2) };
};
const mulberry32 = seed => () => {
  seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const percentileSorted = (s, q) => {
  const i = (s.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i);
  return s[lo] + (s[hi] - s[lo]) * (i - lo);
};
const bootstrapMeanCI = (clusters, iterations = 200, seed = 20261231) => {
  const flat = clusters.flat();
  if (!flat.length) return null;
  const observed = mean(flat);
  const rnd = mulberry32(seed);
  const means = [];
  for (let b = 0; b < iterations; b++) {
    let s = 0, n = 0;
    for (let c = 0; c < clusters.length; c++) {
      const chosen = clusters[Math.floor(rnd() * clusters.length)];
      for (const v of chosen) { s += v; n++; }
    }
    if (n) means.push(s / n);
  }
  means.sort((a, b) => a - b);
  return { mean: r(observed, 4), low: r(percentileSorted(means, 0.025), 4), high: r(percentileSorted(means, 0.975), 4), clusters: clusters.length, observations: flat.length, iterations };
};
const rankValues = xs => {
  const order = xs.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const ranks = new Array(xs.length);
  for (let i = 0; i < order.length;) {
    let j = i;
    while (j + 1 < order.length && order[j + 1].v === order[i].v) j++;
    const avg = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) ranks[order[k].i] = avg;
    i = j + 1;
  }
  return ranks;
};
const pearson = (x, y) => {
  if (x.length !== y.length || x.length < 2) return null;
  const mx = mean(x), my = mean(y);
  let num = 0, dx = 0, dy = 0;
  for (let i = 0; i < x.length; i++) { num += (x[i] - mx) * (y[i] - my); dx += (x[i] - mx) ** 2; dy += (y[i] - my) ** 2; }
  return dx && dy ? num / Math.sqrt(dx * dy) : null;
};
const spearman = (x, y) => {
  if (x.length !== y.length || x.length < 2) return null;
  return pearson(rankValues(x), rankValues(y));
};
const permutationSpearman = (x, y, { iterations = 2000, seed = 424242 } = {}) => {
  const rho = spearman(x, y);
  if (rho == null) return null;
  const rx = rankValues(x), ry = rankValues(y), rnd = mulberry32(seed);
  let extreme = 0;
  for (let b = 0; b < iterations; b++) {
    const shuffled = [...ry];
    for (let i = shuffled.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]; }
    const p = pearson(rx, shuffled);
    if (Math.abs(p) >= Math.abs(rho) - 1e-12) extreme++;
  }
  return { rho: r(rho, 4), n: x.length, approximateTwoSidedP: r((1 + extreme) / (iterations + 1), 4), permutations: iterations };
};

const checks = [];
const check = (name, fn) => {
  try {
    const detail = fn();
    checks.push({ name, ok: true, detail: detail === undefined ? null : detail });
  } catch (e) {
    checks.push({ name, ok: false, error: e.message });
  }
};
const ok = (cond, msg) => { if (!cond) throw new Error(msg); };
const close = (a, b, eps, msg) => { if (!(Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= eps)) throw new Error(`${msg}: expected ${b}, got ${a}`); };

const sourcePaths = [
  'data/player-history.json', 'data/sleeper-players.json', 'data/weekly/index.json',
  'data/weekly/2018.json', 'data/weekly/2019.json', 'data/weekly/2020.json', 'data/weekly/2021.json',
  'data/weekly/2022.json', 'data/weekly/2023.json', 'data/weekly/2024.json', 'data/weekly/2025.json',
  'data/weekly/2026.json',
  'data/rookie-production/2021.json', 'data/rookie-production/2022.json', 'data/rookie-production/2023.json',
  'data/rookie-production/2024.json', 'data/rookie-production/2025.json', 'data/rookie-production/2026.json',
  'data/market-history/comparables/2024.json', 'data/market-history/comparables/2025.json',
  'data/market-history/comparables/2026.json', 'data/market-history/comparables/2027.json',
  'data/market-history/team-outcomes.json', 'data/market-history/dynasty-intelligence-full-study.json',
  'data/market-history/relative-timing-summary.json', 'data/market-history/dynasty-intelligence-research.json',
  'data/market-history/dynasty-intelligence-gold.json', 'data/market-history/asset-lifecycle-gold.json',
  'data/market-history/asset-lifecycle-research.json', 'data/market-history/age-curve.json',
  'data/market-history/seasonal.json', 'data/market-history/findings.json', 'data/market-history/crawl-stats.json',
  'data/market-history/health-summary.json'
];
const sources = sourcePaths.map(rel => ({
  path: rel,
  exists: exists(rel),
  bytes: exists(rel) ? fs.statSync(path.join(ROOT, rel)).size : null,
  sha256_16: exists(rel) ? sha256_16(rel) : null
}));

/* =====================================================================
   1. Aging curves — player-history panel (ranked players, 2005–2025)
   and weekly panel (2018–2025) with a consistent core PPR calculation.
   ===================================================================== */
const sleeper = readJson('data/sleeper-players.json');
const skillPos = new Set(['QB', 'RB', 'WR', 'TE']);
const starterCutoff = { QB: 12, RB: 24, WR: 36, TE: 12 };
function ageOnSep1(birthDate, season) {
  if (typeof birthDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) return null;
  const year = Number(birthDate.slice(0, 4));
  const md = birthDate.slice(5, 10);
  const age = season - year - (md > '09-01' ? 1 : 0);
  return Number.isFinite(age) && age >= 16 && age <= 50 ? age : null;
}
const scheduledGames = season => (season >= 2021 ? 17 : 16);

const playerHistory = readJson('data/player-history.json');
const phRaw = { skillPlayerSeasons2005to2025: 0, missingBirthDate: 0, missingPpg: 0, gpBelow8: 0, inProgress2026Rows: 0 };
const phRows = [];
for (const [id, p] of Object.entries(playerHistory.players || {})) {
  if (!skillPos.has(p.pos)) continue;
  const birth = sleeper[id]?.birth_date;
  for (const [seasonStr, s] of Object.entries(p.seasons || {})) {
    const season = Number(seasonStr);
    if (season > 2025) { phRaw.inProgress2026Rows++; continue; }
    if (season < 2005) continue;
    phRaw.skillPlayerSeasons2005to2025++;
    const age = ageOnSep1(birth, season);
    const gp = Number(s.gp), pts = Number(s.pts_ppr);
    if (!birth || age == null) { phRaw.missingBirthDate++; continue; }
    if (!Number.isFinite(gp) || gp <= 0 || !Number.isFinite(pts)) { phRaw.missingPpg++; continue; }
    if (gp < 8) { phRaw.gpBelow8++; continue; }
    const rank = Number(s.pos_rank_ppr);
    phRows.push({
      id, pos: p.pos, season, age, gp, ppg: pts / gp,
      starterQuality: Number.isFinite(rank) && rank > 0 ? rank <= starterCutoff[p.pos] : null,
      availability: Math.min(gp, scheduledGames(season)) / scheduledGames(season)
    });
  }
}
function summarizeAgePanel(rows, valueKey, { minCell = 10, bootstrapIterations = 200, seedBase = 100 } = {}) {
  const byPos = {};
  for (const pos of ['QB', 'RB', 'WR', 'TE']) {
    const posRows = rows.filter(x => x.pos === pos);
    const ages = [...new Set(posRows.map(x => x.age))].sort((a, b) => a - b).filter(a => a >= 20 && a <= 38);
    const cells = [];
    for (const age of ages) {
      const cell = posRows.filter(x => x.age === age);
      if (cell.length < minCell) continue;
      const vals = cell.map(x => x[valueKey]);
      const byPlayer = new Map();
      for (const x of cell) { if (!byPlayer.has(x.id)) byPlayer.set(x.id, []); byPlayer.get(x.id).push(x[valueKey]); }
      const clusters = [...byPlayer.values()];
      const quality = cell.filter(x => x.starterQuality != null);
      const qualityHits = quality.filter(x => x.starterQuality).length;
      const cellOut = {
        age, playerSeasons: cell.length, distinctPlayers: byPlayer.size,
        meanPpg: r(mean(vals), 3), medianPpg: r(median(vals), 3), sdPpg: r(sd(vals), 3),
        meanCi95: bootstrapMeanCI(clusters, bootstrapIterations, seedBase + age + pos.charCodeAt(0)),
        meanGames: r(mean(cell.map(x => x.gp)), 2),
        availabilityPct: r(100 * mean(cell.map(x => x.availability)), 1),
        starterQualityPct: quality.length ? r(100 * qualityHits / quality.length, 1) : null,
        starterQualityWilson: quality.length ? wilson(qualityHits, quality.length) : null,
        starterQualityDenominator: quality.length
      };
      cells.push(cellOut);
    }
    const eligible = cells.filter(c => c.playerSeasons >= 20);
    const peak = (eligible.length ? eligible : cells).reduce((best, c) => (!best || c.meanPpg > best.meanPpg ? c : best), null);
    byPos[pos] = {
      playerSeasons: posRows.length, distinctPlayers: new Set(posRows.map(x => x.id)).size,
      minAge: posRows.length ? Math.min(...posRows.map(x => x.age)) : null,
      maxAge: posRows.length ? Math.max(...posRows.map(x => x.age)) : null,
      peakAge: peak ? peak.age : null, peakMeanPpg: peak ? peak.meanPpg : null, peakSample: peak ? peak.playerSeasons : null,
      cells
    };
  }
  return byPos;
}
const phAging = summarizeAgePanel(phRows, 'ppg', { minCell: 10, bootstrapIterations: 200, seedBase: 100 });
// Min-games sensitivity (>=12 games)
const phRows12 = phRows.filter(x => x.gp >= 12);
const phAgingMin12Peaks = Object.fromEntries(['QB', 'RB', 'WR', 'TE'].map(pos => {
  const rows = phRows12.filter(x => x.pos === pos);
  const collapsed = [];
  for (const age of [...new Set(rows.map(x => x.age))].sort((a, b) => a - b)) {
    const cell = rows.filter(x => x.age === age);
    if (cell.length >= 15) collapsed.push({ age, meanPpg: r(mean(cell.map(x => x.ppg)), 3), n: cell.length });
  }
  const peak = collapsed.reduce((b, c) => (!b || c.meanPpg > b.meanPpg ? c : b), null);
  return [pos, peak];
}));

// Paired within-player year-over-year change (same player, both seasons >= 8 games).
const phIndex = new Map(phRows.map(x => [`${x.id}|${x.season}`, x]));
const pairs = [];
for (const row of phRows) {
  const next = phIndex.get(`${row.id}|${row.season + 1}`);
  if (!next) continue;
  pairs.push({ id: row.id, pos: row.pos, age: row.age, from: row.ppg, to: next.ppg, ratio: next.ppg > 0 ? next.ppg / row.ppg : null, diff: next.ppg - row.ppg });
}
const pairedByPosAge = {};
for (const pos of ['QB', 'RB', 'WR', 'TE']) {
  const cells = [];
  for (const age of [...new Set(pairs.filter(p => p.pos === pos).map(p => p.age))].sort((a, b) => a - b)) {
    const cell = pairs.filter(p => p.pos === pos && p.age === age && Number.isFinite(p.ratio) && p.from >= 2);
    if (cell.length < 8) continue;
    const byPlayer = new Map();
    for (const p of cell) { if (!byPlayer.has(p.id)) byPlayer.set(p.id, []); byPlayer.get(p.id).push(p.ratio); }
    cells.push({
      age: age, pairs: cell.length, distinctPlayers: byPlayer.size,
      medianRatio: r(median(cell.map(p => p.ratio)), 4), meanRatio: r(mean(cell.map(p => p.ratio)), 4),
      meanRatioCi95: bootstrapMeanCI([...byPlayer.values()], 200, 500 + age + pos.charCodeAt(0)),
      medianDiffPpg: r(median(cell.map(p => p.diff)), 3), meanDiffPpg: r(mean(cell.map(p => p.diff)), 3),
      declineSharePct: r(100 * cell.filter(p => p.ratio < 1).length / cell.length, 1)
    });
  }
  pairedByPosAge[pos] = { pairs: pairs.filter(p => p.pos === pos).length, pairsWithPriorPpgAtLeast2: pairs.filter(p => p.pos === pos && p.from >= 2 && Number.isFinite(p.ratio)).length, distinctPlayers: new Set(pairs.filter(p => p.pos === pos).map(p => p.id)).size, cells };
}
// Compare observed paired production ratio with the KTC market-value retention age curve.
const ageCurve = readJson('data/market-history/age-curve.json');
const ageCurveComparison = { updated: ageCurve.updated, note: 'Market-value retention multipliers (KTC-based, 1-year column) are a different construct from observed production retention. Correlation is descriptive only and is not validation or a forecast.', byPos: {} };
for (const pos of ['QB', 'RB', 'WR', 'TE']) {
  const xs = [], ys = [], rows = [];
  for (const cell of pairedByPosAge[pos].cells) {
    const curve = ageCurve.sf?.[pos]?.[String(cell.age)]?.[0];
    if (!Number.isFinite(curve)) continue;
    xs.push(curve); ys.push(cell.medianRatio);
    rows.push({ age: cell.age, marketValueRetention1y: curve, observedMedianPpgRatioNextSeason: cell.medianRatio, pairs: cell.pairs });
  }
  ageCurveComparison.byPos[pos] = { pairedAgesCompared: rows.length, pearsonR: r(pearson(xs, ys), 3), rows };
}

// Weekly panel: 2018–2025, consistent core PPR from raw weekly columns (no site bonus scoring).
const weeklyKeys = [
  ['pass_yd', 0.04], ['pass_td', 4], ['pass_int', -2], ['rush_yd', 0.1], ['rush_td', 6],
  ['rec', 1], ['rec_yd', 0.1], ['rec_td', 6], ['fum_lost', -2], ['pass_2pt', 2], ['rush_2pt', 2], ['rec_2pt', 2]
];
const weeklySeasonMeta = [];
const weeklyRows = [];
const matchedScoringDiffs = [];
for (const season of [2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025]) {
  const file = readJson(`data/weekly/${season}.json`);
  const idx = Object.fromEntries(file.keys.map((k, i) => [k, i + 3]));
  const fields = weeklyKeys.map(([k, w]) => [idx[k] != null ? idx[k] : -1, w]).filter(([i]) => i >= 0);
  let skill = 0, withBirth = 0, included = 0, excludedGames = 0;
  for (const [id, p] of Object.entries(file.players || {})) {
    if (!skillPos.has(p.p)) continue;
    skill++;
    const birth = sleeper[id]?.birth_date;
    const age = ageOnSep1(birth, season);
    if (!birth || age == null) continue;
    withBirth++;
    let total = 0, games = 0;
    for (const arr of Object.values(p.w || {})) {
      if (!Array.isArray(arr) || arr.length < file.keys.length + 3) continue;
      if (arr[idx.gp] !== 1) continue;
      games++;
      for (const [i, w] of fields) { const v = Number(arr[i]); if (Number.isFinite(v)) total += v * w; }
    }
    if (games < 8) { excludedGames++; continue; }
    included++;
    const ppg = total / games;
    weeklyRows.push({ id, pos: p.p, season, age, gp: games, ppg, availability: Math.min(games, scheduledGames(season)) / scheduledGames(season) });
    const ph = playerHistory.players?.[id]?.seasons?.[String(season)];
    if (ph && Number.isFinite(ph.pts_ppr) && ph.gp >= 8) {
      matchedScoringDiffs.push({ id, season, corePpg: ppg, officialPtsPprPpg: ph.pts_ppr / ph.gp, diff: ppg - ph.pts_ppr / ph.gp });
    }
  }
  weeklySeasonMeta.push({ season, filePlayers: Object.keys(file.players || {}).length, skillPlayersWithPosition: skill, withBirthDate: withBirth, included, excludedGamesBelow8: excludedGames, updated: file.updated });
}
const weeklyAging = summarizeAgePanel(weeklyRows, 'ppg', { minCell: 15, bootstrapIterations: 150, seedBase: 700 });
const weeklyPhShape = {};
for (const pos of ['QB', 'RB', 'WR', 'TE']) {
  const phCells = phAging[pos].cells, wkCells = weeklyAging[pos].cells;
  const xs = [], ys = [];
  for (const wc of wkCells) {
    const pc = phCells.find(c => c.age === wc.age && c.playerSeasons >= 15);
    if (!pc) continue;
    xs.push(pc.meanPpg); ys.push(wc.meanPpg);
  }
  weeklyPhShape[pos] = {
    overlappingAges: xs.length, pearsonRMeanPpg: r(pearson(xs, ys), 3),
    playerHistoryPeakAge: phAging[pos].peakAge, weeklyPeakAge: weeklyAging[pos].peakAge
  };
}
const scoringDiffSummary = matchedScoringDiffs.length ? {
  matchedPlayerSeasons: matchedScoringDiffs.length,
  meanCoreMinusOfficialPpg: r(mean(matchedScoringDiffs.map(x => x.diff)), 3),
  meanAbsoluteDifferencePpg: r(mean(matchedScoringDiffs.map(x => Math.abs(x.diff))), 3),
  pearsonR: r(pearson(matchedScoringDiffs.map(x => x.corePpg), matchedScoringDiffs.map(x => x.officialPtsPprPpg)), 4),
  note: 'Core weekly PPR omits site-specific bonuses (e.g. first-down/long-play bonuses) included in player-history pts_ppr; levels differ slightly while rank order is highly correlated.'
} : null;

const agingCurves = {
  populationDefinition: {
    primary: 'player-history.json player-seasons 2005–2025 for skill positions (QB/RB/WR/TE), joined to sleeper-players.json birth_date; age is integer age on September 1 of the season year; included when gp >= 8; seasons 2026+ excluded as in progress.',
    weeklyValidation: 'weekly/2018–2025.json players with >=1 recorded week, joined to sleeper birth_date; games = weeks present with gp=1; included when games >= 8; points computed from a fixed core PPR formula (not site bonus scoring) over all recorded weeks; 2026 excluded (16 weeks recorded).'
  },
  playerHistory: {
    rawCounts: phRaw,
    includedPlayerSeasons: phRows.length,
    distinctPlayers: new Set(phRows.map(x => x.id)).size,
    seasonRange: [Math.min(...phRows.map(x => x.season)), Math.max(...phRows.map(x => x.season))],
    byPosition: phAging,
    min12GamesPeakSensitivity: phAgingMin12Peaks,
    pairedYearOverYear: pairedByPosAge,
    marketValueCurveComparison: ageCurveComparison
  },
  weeklyValidation: {
    definition: 'Core PPR weights: ' + weeklyKeys.map(([k, w]) => `${k}*${w}`).join(', '),
    seasons: weeklySeasonMeta,
    includedPlayerSeasons: weeklyRows.length,
    distinctPlayers: new Set(weeklyRows.map(x => x.id)).size,
    byPosition: weeklyAging,
    shapeComparisonWithPlayerHistory: weeklyPhShape,
    scoringBasisMatchedComparison: scoringDiffSummary
  },
  uncertainty: '95% mean confidence intervals use a player-cluster bootstrap (200 resamples; 150 for weekly), resampling players rather than player-seasons. Wilson intervals are used for starter-quality proportions. These are descriptive intervals for the selected panel, not population or forecast intervals.',
  limitations: [
    'player-history.json contains 459 currently ranked skill-player records (survivor/selection bias); after requiring ≥8 games in 2005–2025, 361 players and 1,349 player-seasons remain. Players who washed out of the league or are no longer ranked are absent, which biases late-career retention upward.',
    'Weekly validation reduces but does not remove survivorship (only players with recorded weeks appear; zero-game seasons are missing) and uses core PPR rather than each league scoring format.',
    'Ages use sleeper birth_date and September 1 of the season year; birth dates are current records and exact ages at each game are not checked.',
    'Cross-sectional age means mix cohorts, eras, league size, passing environment and position-specific role changes. Paired year-over-year ratios require the player to appear in both seasons with prior-season PPG ≥ 2 (additional selection); medians are the primary paired statistic because mean ratios remain skew-sensitive.',
    'No causal aging effect, injury mechanism, draft-capital outcome or future projection is estimated.'
  ],
  classification: 'descriptive retrospective observation; no counterfactual or predictive claim'
};

/* =====================================================================
   2. Rookie draft efficiency from the cohort receipts (2021–2025 classes).
   ===================================================================== */
const rookieFiles = {};
for (let year = 2021; year <= 2026; year++) {
  const rel = `data/rookie-production/${year}.json`;
  const doc = readJson(rel);
  const rows = (doc.results || []).map(row => ({ ...row, draftClass: year, yearOffset: Number(row.year) - year + 1 }));
  rookieFiles[year] = { rel, year, source: doc.source, drafts: doc.drafts, eligible: doc.eligible, resultRows: rows.length, outcomeYears: [...new Set(rows.map(x => x.year))].sort((a, b) => a - b), rows };
}
const aggregateRookie = (rows, keyFn) => {
  const groups = new Map();
  for (const row of rows) {
    const key = keyFn(row);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return [...groups.entries()].map(([key, list]) => {
    const selections = sum(list.map(x => x.selections));
    const covered = sum(list.map(x => x.covered));
    const ppgRows = list.filter(x => Number.isFinite(x.ppg));
    const usefulRows = list.filter(x => Number.isFinite(x.useful));
    const wPpg = weightedMean(ppgRows.map(x => ({ ...x, w: x.covered })), 'ppg', 'w');
    const wUseful = weightedMean(usefulRows.map(x => ({ ...x, w: x.covered })), 'useful', 'w');
    return {
      key,
      cohortRows: list.length, selections, covered,
      coveragePct: pct(covered, selections),
      weightedMeanPpg: r(wPpg, 2),
      weightedMeanUsefulWeeks: r(wUseful, 2),
      ppgCohortRange: ppgRows.length ? [Math.min(...ppgRows.map(x => x.ppg)), Math.max(...ppgRows.map(x => x.ppg))] : null,
      usefulCohortRange: usefulRows.length ? [Math.min(...usefulRows.map(x => x.useful)), Math.max(...usefulRows.map(x => x.useful))] : null
    };
  });
};
const rookieYear1ByClass = {};
for (let year = 2021; year <= 2025; year++) {
  const rows = rookieFiles[year].rows.filter(x => x.yearOffset === 1);
  rookieYear1ByClass[year] = {
    draftsInReceipt: rookieFiles[year].drafts, eligibleDrafts: rookieFiles[year].eligible,
    resultRowsYear1: rows.length,
    selectionsYear1: sum(rows.map(x => x.selections)), coveredYear1: sum(rows.map(x => x.covered)),
    coveragePct: pct(sum(rows.map(x => x.covered)), sum(rows.map(x => x.selections))),
    byRound: aggregateRookie(rows, x => x.round).map(x => ({ round: x.key, ...x }))
  };
}
const allRookieYear1Rows = [2021, 2022, 2023, 2024, 2025].flatMap(y => rookieFiles[y].rows.filter(x => x.yearOffset === 1));
const rookieYear1PooledByRound = aggregateRookie(allRookieYear1Rows, x => x.round).map(x => ({ round: x.key, ...x }));
const rookieByOffsetRound = [];
for (const offset of [1, 2, 3]) {
  const rows = [2021, 2022, 2023, 2024, 2025].flatMap(y => rookieFiles[y].rows.filter(x => x.yearOffset === offset));
  for (const agg of aggregateRookie(rows, x => x.round)) rookieByOffsetRound.push({ yearOffset: offset, round: agg.key, ...agg });
}
const rookiePpgByClassOffsetRound = {};
for (let year = 2021; year <= 2025; year++) {
  rookiePpgByClassOffsetRound[year] = {};
  for (const offset of [1, 2, 3]) {
    const rows = rookieFiles[year].rows.filter(x => x.yearOffset === offset);
    if (rows.length) rookiePpgByClassOffsetRound[year][offset] = aggregateRookie(rows, x => x.round).map(x => ({ round: x.key, weightedMeanPpg: x.weightedMeanPpg, weightedMeanUsefulWeeks: x.weightedMeanUsefulWeeks, coveragePct: x.coveragePct, selections: x.selections, covered: x.covered, cohortRows: x.cohortRows }));
  }
}
const rookieTotals = { drafts2021to2025: sum([2021, 2022, 2023, 2024, 2025].map(y => rookieFiles[y].drafts)), eligible2021to2025: sum([2021, 2022, 2023, 2024, 2025].map(y => rookieFiles[y].eligible)), selectionsYear1Occurrences: sum(allRookieYear1Rows.map(x => x.selections)), coveredYear1Occurrences: sum(allRookieYear1Rows.map(x => x.covered)) };
const rookieDraftEfficiency = {
  definitions: {
    unit: 'Cohort rows in data/rookie-production/<draftClass>.json. One row = draft class x outcome season (out.year) x QB format (1/2) x TE premium x PPR x league size x round. Each selection occurrence is a verified rookie pick in an eligible league draft (>=80% of round-1 picks verified rookies); leagues/formats are repeated owners of player outcomes, not independent unique players.',
    ppg: 'Row value = total core PPR points / player-games over recorded weekly rows in weeks 1–14, weighted by how many times each drafted player was selected across eligible leagues (builder script scripts/rookie-production.cjs).',
    useful: 'Row value = average count of weekly top-tier scoring finishes per covered selection in that season: top size x position multiplier (QB=1x, RB=2x, WR=2x, TE=1x) each week, with points > 0. It is a count of useful weeks, not a percentage of picks.',
    coverage: 'covered = selection occurrences whose player appears in that season weekly file; selections = all eligible selection occurrences in the cohort. Coverage is reported beside every aggregate. Aggregated means are weighted by covered selection occurrences across cohort rows and are approximations because cohort ppg is already a rounded ratio; player-level variance is not in the receipt.',
    eligibility: 'Draft files come from the frozen raw archive plus nflverse/sleeper rookie registries. 2026 has drafts=96,002/eligible=89,145 but results=[] (no outcome season completed), so 2026 efficiency is not measured.',
    seasonWindows: 'Outcome rows exist only for seasons y where y < max(weekly seasons)=2026, so draft class 2024 has years 1–2, class 2025 has year 1 only; classes 2021–2023 have years 1–3. No age/position split is published in these rows.'
  },
  files: Object.fromEntries(Object.entries(rookieFiles).map(([y, f]) => [y, { drafts: f.drafts, eligible: f.eligible, resultRows: f.resultRows, outcomeYears: f.outcomeYears }])),
  totals: rookieTotals,
  year1ByDraftClass: rookieYear1ByClass,
  year1PooledByRound: rookieYear1PooledByRound,
  byOutcomeOffsetAndRound: rookieByOffsetRound,
  byClassOffsetRound: rookiePpgByClassOffsetRound,
  limitations: [
    'Aggregated cohort rows only: no player-level outcomes, no position breakdown, no uncertainty interval from within-cohort variance; Wilson intervals are not applicable to mean useful-week counts and are not published.',
    'Selection occurrences are weighted by league draft frequency; the same player drafted in many leagues contributes many times, so effective sample size is far below the raw selection counts.',
    'Only verified rookie picks in eligible drafts with >=80% round-1 verification are included; non-rookie or unverified picks are excluded by the builder.',
    '2026 class has no outcome rows; 2024/2025 classes have shorter windows; comparison across draft classes is confounded by different outcome season counts and changing league formats/cohort composition.',
    'Useful-week definition depends on league size and positional replacement cutoff; PPG uses core PPR without site bonuses and weeks 1–14 only.'
  ],
  classification: 'descriptive retrospective cohort comparison; no predictive claim'
};

/* =====================================================================
   3. Comparables: trade timing, acquisition efficiency and market calibration.
   ===================================================================== */
const formatNames = ['oneQB', 'oneQB_tep', 'oneQB_tepp', 'sf', 'sf_tep', 'sf_tepp'];
const comparableFiles = [2024, 2025, 2026, 2027].map(year => {
  const rel = `data/market-history/comparables/${year}.json`;
  const doc = readJson(rel);
  return { year, rel, doc };
});
const compRows = [];
const comparableFileMeta = [];
for (const { year, rel, doc } of comparableFiles) {
  const meta = {
    year, builtAt: doc.builtAt, selector: doc.selector, rows: (doc.rows || []).length, omitted: doc.omitted,
    formats: doc.formats, horizons: doc.horizons,
    auditPopulation: sum((doc.audit || []).map(x => x.population || 0)),
    auditSample: sum((doc.audit || []).map(x => x.sample || 0)),
    auditPriced: sum((doc.audit || []).map(x => x.priced || 0)),
    auditMature: (doc.horizons || []).map((_, i) => sum((doc.audit || []).map(x => x.mature?.[i] || 0))),
    auditObserved: (doc.horizons || []).map((_, i) => sum((doc.audit || []).map(x => x.observed?.[i] || 0)))
  };
  for (const row of doc.rows || []) {
    const [date, fi, ppr, size, a, b, priced, outcomes] = row;
    const mixed = [...(a || []), ...(b || [])].some(x => typeof x === 'string' && x.startsWith('p'));
    compRows.push({ year, date, fi, format: formatNames[fi] || String(fi), ppr, size, a, b, mixed, priced, outcomes });
  }
  comparableFileMeta.push(meta);
}
const comparableSummary = rows => {
  const out = { rows: rows.length, playerOnlyRows: 0, mixedRows: 0, pricedPlayerOnly: 0, horizons: {} };
  for (const row of rows) {
    if (row.mixed) { out.mixedRows++; continue; }
    out.playerOnlyRows++;
    if (!(Array.isArray(row.priced) && row.priced.length === 2 && row.priced.every(v => Number.isFinite(v) && v > 0))) continue;
    out.pricedPlayerOnly++;
    const initial = 200 * (row.priced[0] - row.priced[1]) / (row.priced[0] + row.priced[1]);
    for (const [hi, days] of [[0, 90], [1, 365]]) {
      const key = String(days);
      if (!out.horizons[key]) out.horizons[key] = { horizonDays: days, observed: 0, initialNearEven: 0, decisive: 0, heldSign: 0, reversedSign: 0, closedToNearEven: 0, futureNearEvenThreshold: 0.05, initialNearEvenThreshold: 0.05 };
      const h = out.horizons[key];
      const result = row.outcomes?.[hi];
      if (!(Array.isArray(result) && result.length === 3 && result.every(Number.isFinite))) continue;
      const future = result[2];
      if (!Number.isFinite(initial) || !Number.isFinite(future)) continue;
      h.observed++;
      if (Math.abs(initial) <= 0.05) { h.initialNearEven++; continue; }
      h.decisive++;
      if (Math.abs(future) <= 0.05) h.closedToNearEven++;
      else if (Math.sign(future) === Math.sign(initial)) h.heldSign++;
      else h.reversedSign++;
    }
  }
  for (const h of Object.values(out.horizons)) {
    h.heldPct = wilson(h.heldSign, h.decisive);
    h.reversedPct = wilson(h.reversedSign, h.decisive);
    h.closedPct = wilson(h.closedToNearEven, h.decisive);
  }
  return out;
};
const comparablesOverall = comparableSummary(compRows);
const comparablesByYear = Object.fromEntries(comparableFiles.map(({ year }) => [year, comparableSummary(compRows.filter(x => x.year === year))]));
const comparablesByYearHorizon = [];
for (const year of [2024, 2025, 2026, 2027]) {
  const s = comparablesByYear[year];
  for (const h of Object.values(s.horizons)) comparablesByYearHorizon.push({
    year, horizonDays: h.horizonDays, observed: h.observed, initialNearEven: h.initialNearEven, decisive: h.decisive,
    held: h.heldSign, heldPct: h.heldPct?.pct, heldCi: h.heldPct ? [h.heldPct.lowPct, h.heldPct.highPct] : null,
    reversed: h.reversedSign, reversedPct: h.reversedPct?.pct, reversedCi: h.reversedPct ? [h.reversedPct.lowPct, h.reversedPct.highPct] : null,
    closedToNearEven: h.closedToNearEven, closedPct: h.closedPct?.pct
  });
}
const gapBands = [
  { label: '0.05–10 pp', min: 0.05, max: 10 },
  { label: '10–25 pp', min: 10, max: 25 },
  { label: '25–50 pp', min: 25, max: 50 },
  { label: '50–100 pp', min: 50, max: 100 },
  { label: '100+ pp', min: 100, max: Infinity }
];
const comparablesByGapBand = [];
for (const band of gapBands) {
  for (const [hi, days] of [[0, 90], [1, 365]]) {
    let observed = 0, decisive = 0, held = 0, reversed = 0, closed = 0;
    for (const row of compRows) {
      if (row.mixed || !(Array.isArray(row.priced) && row.priced.length === 2 && row.priced.every(v => Number.isFinite(v) && v > 0))) continue;
      const initial = Math.abs(200 * (row.priced[0] - row.priced[1]) / (row.priced[0] + row.priced[1]));
      if (!(initial >= band.min && initial < band.max)) continue;
      const result = row.outcomes?.[hi];
      if (!(Array.isArray(result) && result.every(Number.isFinite))) continue;
      const future = result[2];
      if (!Number.isFinite(future)) continue;
      observed++; decisive++;
      if (Math.abs(future) <= 0.05) closed++;
      else if (Math.sign(future) === Math.sign(200 * (row.priced[0] - row.priced[1]) / (row.priced[0] + row.priced[1]))) held++;
      else reversed++;
    }
    comparablesByGapBand.push({
      band: band.label, horizonDays: days, observed, decisive,
      heldPct: wilson(held, decisive), reversedPct: wilson(reversed, decisive), closedPct: wilson(closed, decisive)
    });
  }
}
const comparablesByFormat = [];
for (const format of formatNames) {
  for (const [hi, days] of [[0, 90], [1, 365]]) {
    const rows = compRows.filter(x => x.format === format && x.year <= 2026);
    const s = comparableSummary(rows);
    const h = s.horizons[String(days)];
    comparablesByFormat.push({ format, horizonDays: days, playerOnlyRows: s.playerOnlyRows, pricedPlayerOnly: s.pricedPlayerOnly, observed: h?.observed ?? 0, decisive: h?.decisive ?? 0, heldPct: h?.heldPct?.pct ?? null, reversedPct: h?.reversedPct?.pct ?? null, closedPct: h?.closedPct?.pct ?? null });
  }
}
const comparablesByMonth = [];
for (const [hi, days] of [[0, 90], [1, 365]]) {
  const groups = new Map();
  for (const row of compRows) {
    if (row.year > 2026 || !/^\d{4}-\d{2}-\d{2}$/.test(row.date)) continue;
    const month = row.date.slice(0, 7);
    if (!groups.has(month)) groups.set(month, []);
    groups.get(month).push(row);
  }
  const rowsOut = [];
  for (const [month, rows] of [...groups.entries()].sort()) {
    let observed = 0, decisive = 0, held = 0, reversed = 0, closed = 0;
    for (const row of rows) {
      if (row.mixed || !(Array.isArray(row.priced) && row.priced.length === 2 && row.priced.every(v => Number.isFinite(v) && v > 0))) continue;
      const initial = 200 * (row.priced[0] - row.priced[1]) / (row.priced[0] + row.priced[1]);
      const result = row.outcomes?.[hi];
      if (!(Array.isArray(result) && result.every(Number.isFinite)) || Math.abs(initial) <= 0.05) continue;
      observed++; decisive++;
      if (Math.abs(result[2]) <= 0.05) closed++;
      else if (Math.sign(result[2]) === Math.sign(initial)) held++;
      else reversed++;
    }
    if (observed) rowsOut.push({ month, horizonDays: days, decisive, heldPct: pct(held, decisive), reversedPct: pct(reversed, decisive), closedPct: pct(closed, decisive) });
  }
  comparablesByMonth.push(...rowsOut);
}
const comparablesAnalysis = {
  files: comparableFileMeta,
  definitions: {
    population: 'Deterministic bottom-k sample (max 12 pieces per side, max 2,000 per format per season; selector ' + (comparableFiles[0].doc.selector || '') + ') of completed Sleeper trades in the crawl archive. Not a census; per-format sampled share is tiny (e.g. audit populations). Only player-only rows have published later outcomes; mixed player+pick rows have outcomes=null.',
    priced: 'Trade-date prior-day additive KTC package prices are finite and > 0 for both sides; initial gap = 200*(A-B)/(A+B) in percentage points (positive = side A had higher prior-day package price).',
    outcome: 'Future gap at 90/365 days uses KTC marks on/before the target date; player-only rows only. Observed = outcome finite; initialNearEven = |initial| <= 0.05 pp; decisive = |initial| > 0.05 pp; future |gap| <= 0.05 pp counted as closed to near even; otherwise held sign or reversed sign.',
    interpretation: 'Held/reversed/closed describe whether the prior-day KTC price advantage persisted in later KTC marks. They are not team points, wins, trade profitability or causal effects; later KTC prices include market expectation changes and are missing for immature rows.'
  },
  overall: comparableSummary(compRows),
  byYear: comparablesByYear,
  byYearHorizon: comparablesByYearHorizon,
  byGapBand: comparablesByGapBand,
  byFormat: comparablesByFormat,
  byCalendarMonth: comparablesByMonth,
  coverageAndMissingness: {
    totalRows: compRows.length,
    playerOnlyRows: comparableSummary(compRows).playerOnlyRows,
    mixedRowsWithoutOutcomes: comparableSummary(compRows).mixedRows,
    pricedPlayerOnly: comparableSummary(compRows).pricedPlayerOnly,
    observed90PlayerOnly: comparableSummary(compRows).horizons['90']?.observed ?? 0,
    observed365PlayerOnly: comparableSummary(compRows).horizons['365']?.observed ?? 0,
    years: comparableFileMeta.map(m => ({ year: m.year, rows: m.rows, omittedByBuilder: m.omitted, auditPopulation: m.auditPopulation, auditSample: m.auditSample, auditPriced: m.auditPriced, auditObserved: m.auditObserved })),
    immature: '2026 has no 365-day outcomes and only partial 90-day outcomes; 2027 has 39 sampled rows and no outcomes. 2026 trade rows are included in 2026 season sample but outcome horizons are censored by the 2026-12-28 build date.',
    selection: 'Bottom-k sampling by hash favors trades with larger packages (up to 12 pieces) and stratifies only by format/season; it is not self-weighting and cannot be generalized to the full archive.'
  },
  limitations: [
    'Bounded non-random sample; population-qualified shares are tiny; omitted output covers per absence of prices and sample caps.',
    'No league identifiers, rejected offers, trade-date rosters, injury context or points/wins outcomes in comparables; observational association only.',
    'KTC additive prior-day marks are model prices, not realized trade values; mixed packages have no published outcomes.',
    'Multiple gap bands/format/month comparisons are exploratory and unadjusted; confidence intervals are binomial Wilson intervals ignoring clustering within leagues/transactions and repeated players.',
    '2026 365-day cells are empty and 90-day cells immature; 2024/2025 decisions were made under different market conditions.'
  ],
  classification: 'descriptive retrospective calibration; not predictive or causal'
};

/* =====================================================================
   4. Team outcomes (aggregate before/after trade-window changes).
   ===================================================================== */
const teamOutcomes = readJson('data/market-history/team-outcomes.json');
const teamRowsAll = (teamOutcomes.rows || []).filter(x => x.shape === 'all');
const teamHorizons = [];
for (const horizon of [2, 4]) {
  const rows = teamRowsAll.filter(x => x.horizon === horizon);
  const sides = sum(rows.map(x => x.sides));
  const leagues = sum(rows.map(x => x.leagues));
  const beforePpg = weightedMean(rows, 'beforePPG');
  const afterPpg = weightedMean(rows, 'afterPPG');
  const deltaPpg = weightedMean(rows, 'deltaPPG');
  const beforeWin = weightedMean(rows, 'beforeWinRate');
  const afterWin = weightedMean(rows, 'afterWinRate');
  const deltaWin = weightedMean(rows, 'deltaWinRate');
  const ppgImproved = weightedMean(rows, 'ppgImprovedPct');
  const winImproved = weightedMean(rows, 'winRateImprovedPct');
  teamHorizons.push({
    horizonWeeks: horizon, cohortRows: rows.length, sides, leagues,
    beforePPG: r(beforePpg, 2), afterPPG: r(afterPpg, 2), deltaPPG: r(deltaPpg, 2),
    deltaPpgCheck: r(afterPpg - beforePpg, 2),
    beforeWinRatePct: r(beforeWin, 2), afterWinRatePct: r(afterWin, 2), deltaWinRatePct: r(deltaWin, 2),
    deltaWinCheck: r(afterWin - beforeWin, 2),
    ppgImprovedPct: r(ppgImproved, 2), winRateImprovedPct: r(winImproved, 2),
    byFormat: rows.map(x => ({ format: x.format, sides: x.sides, leagues: x.leagues, beforePPG: x.beforePPG, afterPPG: x.afterPPG, deltaPPG: x.deltaPPG, deltaWinRate: x.deltaWinRate, ppgImprovedPct: x.ppgImprovedPct, winRateImprovedPct: x.winRateImprovedPct }))
  });
}
const teamOutcomesFormats = [...new Set(teamRowsAll.map(x => x.format))].length;
const teamOutcomesAnalysis = {
  definitions: {
    population: 'Aggregate cohort rows in data/market-history/team-outcomes.json (built ' + teamOutcomes.builtAt + ', years ' + JSON.stringify(teamOutcomes.years) + '). Each row is a season x format x horizon x package-shape cell; sides = participant-side observations weighted in the published aggregates. No raw trade rows, roster IDs or league IDs are published.',
    method: teamOutcomes.method,
    weights: 'Overall rows use shape="all" per format, weighted by sides; league counts are summed for context only. Rows share underlying trades and overlapping windows; cohorts are not independent.',
    denominator: 'sides = participant-side observations with complete before/after windows; suppressed cells (n=' + teamOutcomes.suppressed + ') are absent. Coverage funnel: ' + JSON.stringify(teamOutcomes.coverage) + '.'
  },
  overallByHorizon: teamHorizons,
  formatCount: teamOutcomesFormats,
  suppressedCohorts: teamOutcomes.suppressed,
  coverageFunnel: teamOutcomes.coverage,
  uncertainty: 'No valid confidence interval can be computed from the checked-in receipt: only aggregate cells are stored and rows overlap (same trades/windows contribute to multiple shapes/horizons). Weighted dispersion across formats is descriptive; it is not a sampling interval.',
  limitations: [
    'Observed before/after changes around trades, not causal trade effects; no counterfactual roster, control group, opponent/bye/injury adjustment, or pre-trade performance matching.',
    'Only season 2026 is covered (built 2026-12-09, season in progress): post-season censoring and seasonality untested.',
    'Rows and horizons overlap and share trades/teams; weighted means are descriptive and cannot be read as independent trials.',
    'Eligible trade counts and coverage funnel mix trades and side observations; row counts are not unique trade counts.',
    'No player-level or league-clustered uncertainty is possible from the aggregate receipt.'
  ],
  classification: 'descriptive retrospective association; not causal or predictive'
};

/* =====================================================================
   5. Full completed-trade study aggregates and relative timing holdouts.
   ===================================================================== */
const fullStudy = readJson('data/market-history/dynasty-intelligence-full-study.json');
const censusRows = fullStudy.census || [];
const censusSum = {
  entries: sum(censusRows.map(x => x.entries)),
  valid: sum(censusRows.map(x => x.valid)),
  invalid: sum(censusRows.map(x => x.invalid)),
  priced: sum(censusRows.map(x => x.priced)),
  missingPrice: sum(censusRows.map(x => x.missingPrice)),
  playerOnly: sum(censusRows.map(x => x.playerOnly)),
  containsPicks: sum(censusRows.map(x => x.containsPicks))
};
const relCounts = fullStudy.relativeTimingCounts || {};
const relMix = relCounts.byMix || {};
const funnelCheck = {
  total: relCounts.missingBase + relCounts.missingPrior + relCounts.weakSignal + relCounts.qualified,
  expected: relCounts.packages,
  playerOnly: (relMix['player-only']?.missingBase || 0) + (relMix['player-only']?.missingPrior || 0) + (relMix['player-only']?.weakSignal || 0) + (relMix['player-only']?.qualified || 0),
  playerOnlyExpected: relMix['player-only']?.packages || 0,
  mixed: (relMix.mixed?.missingBase || 0) + (relMix.mixed?.missingPrior || 0) + (relMix.mixed?.weakSignal || 0) + (relMix.mixed?.qualified || 0),
  mixedExpected: relMix.mixed?.packages || 0
};
const qualificationRates = {
  total: wilson(relCounts.qualified, relCounts.packages),
  playerOnly: wilson(relMix['player-only']?.qualified || 0, relMix['player-only']?.packages || 0),
  mixed: wilson(relMix.mixed?.qualified || 0, relMix.mixed?.packages || 0),
  differencePctPoints: r(100 * (relMix['player-only']?.qualified / relMix['player-only']?.packages - relMix.mixed?.qualified / relMix.mixed?.packages), 2)
};
const holdoutRows = [];
for (const row of fullStudy.overallTiming?.leagueHoldout || []) {
  for (const h of row.horizons || []) {
    const observed = h.observed, wins = h.wins, losses = h.losses, ties = h.ties;
    const decisive = wins + losses;
    holdoutRows.push({
      year: row.year, trades: row.trades, distinctLeaguesAtLeast: row.distinctLeaguesAtLeast, meanPriorReturnSpread: row.meanPriorReturnSpread,
      horizonDays: h.days, mature: h.mature, observed, wins, losses, ties,
      maturityPct: pct(observed, h.mature), tiePct: pct(ties, observed),
      dipWinPctStored: h.dipWinPct, dipWinPctRecomputed: pct(wins, observed, 2),
      dipWinWilson: wilson(wins, observed),
      decisiveWinPct: pct(wins, decisive),
      decisiveWinWilson: wilson(wins, decisive),
      meanGapSwing: h.meanGapSwing, meanAbsoluteGapSwing: h.meanAbsoluteGapSwing
    });
  }
}
const assetTimingSummary = [];
for (const format of Object.keys(fullStudy.assetsTiming?.formats || {})) {
  for (const shape of ['playerOnly', 'mixed']) {
    const rows = fullStudy.assetsTiming.formats[format][shape] || [];
    for (const h of [7, 30, 90]) {
      let trades = 0, observed = 0, wins = 0, losses = 0, ties = 0, mature = 0, years = [];
      for (const row of rows) {
        const horizon = (row.horizons || []).find(x => x.days === h);
        if (!horizon) continue;
        years.push(row.year); trades += row.trades; mature += horizon.mature; observed += horizon.observed; wins += horizon.wins; losses += horizon.losses; ties += horizon.ties;
      }
      if (observed) assetTimingSummary.push({ format, shape, horizonDays: h, years, trades, mature, observed, wins, losses, ties, maturityPct: pct(observed, mature), dipWinPct: pct(wins, observed), decisiveWinPct: pct(wins, wins + losses) });
    }
  }
}
const fullStudyAnalysis = {
  provenance: { generatedAt: fullStudy.generatedAt, sourceRun: fullStudy.provenance?.workflowRunId, artifactId: fullStudy.provenance?.artifactId, sourceSha: fullStudy.provenance?.sourceSha, rawArchiveRowsCommitted: false, inputFingerprintsPresent: Object.keys(fullStudy.provenance?.inputFingerprints || {}).length },
  definitions: {
    population: 'Full per-season archive scan of archived entries in 2024–2026 (not a sample), reported only as aggregate census/denominator rows in the checked-in receipt. Each archived entry is a per-season package row, not a cross-season unique transaction census; cohorts overlap and share players/picks/leagues. Raw archive rows are not checked in.',
    census: 'entries = all archived trade entries; valid = entries passing date/format/pieces validation; priced = same-date positive two-sided dated KTC prices; playerOnly = package contains no picks; containsPicks = mixed package.',
    relativeTiming: 'Sequential filters over valid entries: missingBase (no dated price baseline) -> missingPrior (no prior-day mark) -> weakSignal (prior spread below threshold) -> qualified; suppressed separate. Qualification rates are entry-level proportions; entries are correlated.',
    holdout: 'leagueHoldout rows in overallTiming: prior-laggard relative-timing win rates at 7/30/90 days by year with mature/observed counts. dipWinPct = wins/observed (ties remain in denominator); decisiveWinPct = wins/(wins+losses). Mature = trades old enough for horizon; observed = finite outcome mark available.'
  },
  census: {
    years: censusRows.map(x => ({ year: x.year, entries: x.entries, valid: x.valid, invalid: x.invalid, priced: x.priced, missingPrice: x.missingPrice, pricedPctOfValid: x.pricedPct, playerOnly: x.playerOnly, containsPicks: x.containsPicks, sourceSha: x.sourceSha })),
    sums: censusSum,
    declaredTotals: fullStudy.census?.censusTotals || fullStudy.censusTotals || null,
    ratios: {
      validOfEntriesPct: pct(censusSum.valid, censusSum.entries),
      pricedOfValidPct: pct(censusSum.priced, censusSum.valid),
      pricedOfEntriesPct: pct(censusSum.priced, censusSum.entries),
      missingPriceOfValidPct: pct(censusSum.missingPrice, censusSum.valid),
      containsPicksOfValidPct: pct(censusSum.containsPicks, censusSum.valid),
      playerOnlyOfValidPct: pct(censusSum.playerOnly, censusSum.valid)
    }
  },
  relativeTiming: {
    counts: relCounts,
    funnelCheck,
    qualificationRates,
    note: 'Wilson intervals treat archived entries as independent Bernoulli trials; clustering within leagues/trades and repeated players makes these intervals optimistic. They describe entry shares only.'
  },
  leagueHoldout: holdoutRows,
  assetsTimingHoldout: assetTimingSummary,
  findingsState: fullStudy.findings,
  limitations: [
    'Raw archive rows and full-study artifact are not checked in (provenance points to an Actions artifact); only aggregate summaries are available, so filter thresholds and exclusions cannot be independently replayed.',
    'Entries are per-season package rows and overlap across seasons/leagues; 85.86% of valid packages contain picks and 61.1% lack a base price, so the qualified 10.14% is a selected, non-random subset.',
    '2026 rows are included in a study generated 2026-12-24; 90/365-day outcomes are partly immature and 2026 90-day observed is a fraction of mature trades.',
    'Relative-laggard win rates are descriptive mark-persistence patterns from bounded KTC marks, not predictive signals or causal returns; ties are retained in dipWinPct and correctly removed in decisiveWinPct.',
    'No accepted/rejected offer denominator exists; willingness/acceptance and team outcomes cannot be inferred.'
  ],
  classification: 'descriptive retrospective aggregate; no predictive or causal finding'
};

/* =====================================================================
   6. Competitive construction, management and rebuilding from Gold receipts.
   ===================================================================== */
const gold = readJson('data/market-history/dynasty-intelligence-gold.json');
const lifecycleGold = readJson('data/market-history/asset-lifecycle-gold.json');
const teamSeasons = [];
for (const season of gold.seasons || []) {
  for (const st of season.standings || []) {
    const combinedWins = st.computedRecord?.combined?.wins ?? st.wins;
    teamSeasons.push({
      seasonKey: season.key, season: season.season, formatTeams: season.config?.teams,
      rosterId: String(st.rosterId), team: st.team, regularRank: st.regularRank, regularPoints: st.regularPoints,
      wins: st.wins, losses: st.losses, ties: st.ties, combinedWins,
      titleVerified: !!season.title?.verified,
      champion: !!season.title?.verified && season.title.champion === st.team,
      runnerUp: !!season.title?.verified && season.title.runnerUp === st.team
    });
  }
}
const championSummary = [];
for (const season of gold.seasons || []) {
  if (!season.title?.verified) continue;
  for (const role of ['champion', 'runnerUp']) {
    const team = season.title[role];
    if (!team) continue;
    const st = (season.standings || []).find(x => x.team === team);
    championSummary.push({
      seasonKey: season.key, season: season.season, role, team, teams: season.config?.teams,
      foundInStandings: !!st, regularRank: st?.regularRank ?? null, regularPoints: st?.regularPoints ?? null,
      combinedRecord: st?.computedRecord?.combined ? { wins: st.computedRecord.combined.w, losses: st.computedRecord.combined.l, ties: st.computedRecord.combined.t } : (st ? { wins: st.wins, losses: st.losses, ties: st.ties } : null)
    });
  }
}
const titleRecord = {
  verifiedTitles: championSummary.filter(x => x.role === 'champion').length,
  verifiedRunnerUps: championSummary.filter(x => x.role === 'runnerUp').length,
  titlesWithRegularRankTop2: championSummary.filter(x => x.role === 'champion' && x.regularRank <= 2).length,
  titlesWithRegularRankTop3: championSummary.filter(x => x.role === 'champion' && x.regularRank <= 3).length,
  details: championSummary,
  note: 'Only 4 completed Gold-sample seasons have verified champions; team labels include vacant-roster placeholders. This is a tiny convenience sample, not a population estimate.'
};
// Season win-rank vs points-rank gap (descriptive schedule/median-win proxy).
const seasonWinRankMap = new Map();
for (const seasonKey of [...new Set(teamSeasons.map(x => x.seasonKey))]) {
  const rows = teamSeasons.filter(x => x.seasonKey === seasonKey);
  const combined = rows.map(x => x.combinedWins);
  const ranks = rankValues(combined);
  rows.forEach((row, i) => seasonWinRankMap.set(`${seasonKey}|${row.rosterId}`, ranks[i]));
}
const winPointsGapRows = teamSeasons.map(row => {
  const winRank = seasonWinRankMap.get(`${row.seasonKey}|${row.rosterId}`);
  return { ...row, winRank, pointsRank: row.regularRank, pointsMinusWinRank: row.regularRank - winRank };
});
const winPointsGaps = winPointsGapRows.map(x => x.pointsMinusWinRank);
const winPointsAbsGaps = winPointsGaps.map(x => Math.abs(x));
const winPointsGapSorted = [...winPointsGapRows].sort((a, b) => Math.abs(b.pointsMinusWinRank) - Math.abs(a.pointsMinusWinRank));
const winPointsRankGap = {
  teamSeasons: winPointsGapRows.length,
  meanPointsRankMinusWinRank: r(mean(winPointsGaps), 3),
  meanAbsoluteGap: r(mean(winPointsAbsGaps), 3),
  median: r(median(winPointsGaps), 3),
  sd: r(sd(winPointsGaps), 3),
  range: [Math.min(...winPointsGaps), Math.max(...winPointsGaps)],
  largestGaps: winPointsGapSorted.slice(0, 6).map(x => ({ seasonKey: x.seasonKey, team: x.team, pointsRank: x.pointsRank, combinedWinRank: x.winRank, pointsMinusWinRank: x.pointsMinusWinRank, regularPoints: x.regularPoints, combinedWins: x.combinedWins })),
  note: 'Points rank vs combined-win rank difference is a descriptive standings discrepancy (schedule/median-game/head-to-head effects), not a validated luck measure; weekly schedule and opponent data are not in the receipt.'
};
// Gold 2026 tradesDetailed trade counts by roster vs standings.
const gold2026 = (gold.seasons || []).find(x => x.key === 'gold2026');
const gold2026Standings = new Map((gold2026?.standings || []).map(x => [String(x.rosterId), x]));
const tradeCountsByRoster = new Map();
const tradeIdSet = new Set();
const tradePieceTotals = { trades: 0, tradesWithFocus: 0, mixed: 0 };
for (const tx of gold2026?.tradesDetailed || []) {
  tradeIdSet.add(tx.transactionId);
  tradePieceTotals.trades++;
  if ((tx.sides || []).some(s => String(s.rosterId) === String(gold2026?.focus?.rosterId))) tradePieceTotals.tradesWithFocus++;
  if (tx.mixed) tradePieceTotals.mixed++;
  for (const side of tx.sides || []) {
    const key = String(side.rosterId);
    tradeCountsByRoster.set(key, (tradeCountsByRoster.get(key) || 0) + 1);
  }
}
const goldTradeActivity = [...gold2026Standings.values()].map(st => {
  const rosterId = String(st.rosterId);
  return { rosterId, team: st.team, regularRank: st.regularRank, regularPoints: st.regularPoints, combinedWins: st.computedRecord?.combined?.wins ?? st.wins, trades: tradeCountsByRoster.get(rosterId) || 0 };
}).sort((a, b) => a.regularRank - b.regularRank);
const tradeActivityCorrelation = {
  seasonKey: 'gold2026', teams: goldTradeActivity.length, tradeTotals: tradePieceTotals,
  uniqueTradeIds: tradeIdSet.size,
  tradesVsRegularPoints: permutationSpearman(goldTradeActivity.map(x => x.trades), goldTradeActivity.map(x => x.regularPoints)),
  tradesVsCombinedWins: permutationSpearman(goldTradeActivity.map(x => x.trades), goldTradeActivity.map(x => x.combinedWins)),
  note: 'One league-season (10 teams, 32 trades, all reconstructed); Spearman permutation p-values are approximate and descriptive only. Trade count is not trade quality.'
};
// Lifecycle franchises (Gold 2026) joined to standings by handle -> rosterId.
const franchiseRows = (lifecycleGold.franchises || []).map(fr => {
  const st = gold2026Standings.get(String(fr.handle));
  return {
    handle: fr.handle, team: st?.team ?? fr.teamName ?? null, matchedStandings: !!st,
    regularRank: st?.regularRank ?? null, regularPoints: st?.regularPoints ?? null,
    trades: fr.trades, currentHoldingsValue: fr.currentHoldingsValue, acquisitionValue: fr.market?.acquisitionValue ?? null,
    preservationPct: fr.market?.preservationPct ?? null, pricedSpells: fr.market?.pricedSpells ?? null, unpricedSpells: fr.market?.unpricedSpells ?? null,
    draftSelections: fr.draft?.selections ?? null, starterStarts: fr.production?.starts ?? null,
    unresolvedFutureInvestments: fr.unresolvedFutureInvestments ?? null, openHoldings: fr.openHoldings ?? null
  };
});
const franchiseCorrelations = {};
for (const [label, key] of [['currentHoldingsValue', 'currentHoldingsValue'], ['acquisitionValue', 'acquisitionValue'], ['preservationPct', 'preservationPct'], ['trades', 'trades'], ['draftSelections', 'draftSelections'], ['starterStarts', 'starterStarts']]) {
  const usable = franchiseRows.filter(x => x.regularPoints != null && Number.isFinite(x[key]));
  franchiseCorrelations[label] = { ...permutationSpearman(usable.map(x => x[key]), usable.map(x => x.regularPoints)), n: usable.length };
}
// Manager / team persistence across adjacent seasons in the two multi-season chains.
const persistence = [];
for (const [fromKey, toKey, chainName] of [['gold8_2024', 'gold8_2025', 'Gold 8-team chain'], ['montana2024', 'montana2025', 'Montana chain']]) {
  const from = (gold.seasons || []).find(x => x.key === fromKey);
  const to = (gold.seasons || []).find(x => x.key === toKey);
  if (!from || !to) continue;
  const toByName = new Map((to.standings || []).map(x => [x.team, x]));
  const matched = [];
  for (const st of from.standings || []) {
    const next = toByName.get(st.team);
    if (next) matched.push({ team: st.team, fromPoints: st.regularPoints, toPoints: next.regularPoints, fromRank: st.regularRank, toRank: next.regularRank });
  }
  persistence.push({
    chain: chainName, from: fromKey, to: toKey,
    teamsFrom: (from.standings || []).length, teamsTo: (to.standings || []).length, matchedByTeamName: matched.length,
    pointsRankCorrelation: permutationSpearman(matched.map(x => x.fromPoints), matched.map(x => x.toPoints)),
    rankCorrelation: permutationSpearman(matched.map(x => x.fromRank), matched.map(x => x.toRank)),
    matched
  });
}
const turnoverChains = gold.chains || [];
const competitiveConstruction = {
  populationDefinition: {
    goldSample: 'dynasty-intelligence-gold.json: 5 selected league-seasons (Gold 10-team 2026, Gold 8-team 2025/2024, Montana 10-team 2025/2024) with standings and verified titles for 4 completed seasons; 46 team-seasons. Receipt states it is not a representative sample. Only Gold 2026 has tradesDetailed and lifecycle franchise aggregates.',
    missingRaw: 'No full historical rosters, lineups, draft boards, playoff brackets or manager tenure histories are checked in. Championship roster construction (roster age/value/position/draft composition) and full playoff participation/composition are therefore not answerable from these aggregates.'
  },
  teamSeasonCount: teamSeasons.length,
  tournamentSeasons: 4,
  championSummary: titleRecord,
  playoffParticipation: {
    answerable: false,
    available: 'Only verified champion/runner-up names and regular-season standings are present; full playoff qualifiers/brackets/seeds/scores are not in the receipt (title.bracketSize only).',
    note: 'Cannot compute playoff participation rate or playoff roster composition from checked-in rows.'
  },
  championshipRosterConstruction: {
    answerable: false,
    availableCaseStudy: {
      seasonKey: 'gold2026', team: 'Skat Pack', focus: gold2026?.focus || null, trades: gold2026?.focus?.tradesCount ?? null,
      mixedTrades: gold2026?.focus?.mixedTrades ?? null, acquiredTradedPickRows: gold2026?.tradedPicks?.acquiredByFocus?.length ?? null,
      lifecycleFranchise: franchiseRows.find(x => x.handle === String(gold2026?.focus?.rosterId)) || null
    },
    note: 'The focus team case is descriptive only: 2026 title is unverified and no champion roster composition snapshots exist for the 4 completed seasons.'
  },
  rebuildingTimelines: {
    answerable: false,
    turnoverChains,
    seasonsObserved: 1,
    note: 'Only two adjacent-season league chains (2024->2025) exist; no multi-season manager/roster trajectories, draft capital paths or rule-defined rebuild window are reconstructible. Do not infer successful rebuild timelines from the dated aggregate receipt snippets.'
  },
  gold2026TradeActivity: goldTradeActivity,
  tradeActivityCorrelation,
  franchiseLifecycleJoin: { matched: franchiseRows.filter(x => x.matchedStandings).length, total: franchiseRows.length, rows: franchiseRows },
  franchiseCorrelationsVsRegularPoints: franchiseCorrelations,
  managerPersistence: persistence,
  winPointsRankGap,
  limitations: [
    'Gold sample is a small, non-random collection of 5 league-seasons (46 team-seasons); champions/runner-ups n=4; no generalization.',
    'Team names are labels only; manager identity/tenure and co-owners are not linked to outcomes; vacant roster labels appear (including a champion label).',
    'Lifecycle franchise join assumes handle == rosterId; verified for the focus team (handle 1 = Skat Pack rosterId 1) but not independently audited for every handle.',
    'Trade counts and market values are descriptive and confounded with manager behavior, league format, season and roster inheritance; no causal manager-skill claim.',
    'Weekly schedules/opponents are absent except focus benchmark, so wins-vs-points rank gaps are not a validated luck metric.'
  ],
  classification: 'descriptive retrospective case studies; championship/playoff/rebuild questions explicitly not answerable from checked-in aggregates'
};

/* =====================================================================
   7. Long-term asset investment performance from lifecycle receipts.
   ===================================================================== */
const numField = v => (typeof v === 'number' && Number.isFinite(v)) ? v : (v && typeof v === 'object' && typeof v.value === 'number' && Number.isFinite(v.value)) ? v.value : null;
const reportedField = v => (v && typeof v === 'object' && typeof v.reportedValue === 'number') ? v.reportedValue : numField(v);
const completeField = v => (v && typeof v === 'object' && typeof v.complete === 'boolean') ? v.complete : null;
function ledgerSummary(name, ledger, verifiedField, approxField, coverageField) {
  const v = ledger[verifiedField] || {};
  const a = ledger[approxField] || {};
  const fields = ['components', 'roots', 'spells', 'originalCapitalIntroduced', 'additionalCapitalIntroduced', 'totalCapitalIntroduced', 'holdingPeriodAppreciation', 'tradeExecutionGainsLosses', 'draftConversionImpact', 'releaseWriteOffs', 'waiverAcquisitions', 'waiverReleases', 'openingInventoryCapital', 'currentDescendantValue', 'computedEndingValue', 'residual', 'observedPeriodNominalReturn', 'observedPeriodFlowReturn', 'observedPeriodReturnPct', 'lifetimeNominalReturn', 'lifetimeFlowReturn', 'lifetimeNominalReturnPct', 'lifetimeCompleteComponentCount', 'observedPeriodOnlyComponentCount'];
  const vals = {};
  for (const f of fields) vals[f] = numField(v[f]);
  const reportedLifetime = reportedField(v.lifetimeNominalReturn);
  const completeLifetime = completeField(v.lifetimeNominalReturn);
  const original = vals.originalCapitalIntroduced, additional = vals.additionalCapitalIntroduced, holding = vals.holdingPeriodAppreciation, execution = vals.tradeExecutionGainsLosses, conversion = vals.draftConversionImpact, releases = vals.releaseWriteOffs, current = vals.currentDescendantValue;
  const identityParts = { original, additional, holding, execution, conversion, releases };
  const identitySum = [original, additional, holding, execution, conversion, releases].every(Number.isFinite) ? original + additional + holding + execution + conversion + releases : null;
  const residualComputed = identitySum != null && current != null ? identitySum - current : null;
  const totalCapital = vals.totalCapitalIntroduced;
  const observedPct = vals.observedPeriodReturnPct != null ? vals.observedPeriodReturnPct : (vals.observedPeriodNominalReturn != null && totalCapital ? 100 * vals.observedPeriodNominalReturn / totalCapital : null);
  const cov = ledger[coverageField] || {};
  const out = {
    name, components: vals.components,
    coverage: { components: cov.components ?? null, verifiedComponents: cov.verifiedComponents ?? null, approximateComponents: cov.approximateComponents ?? null, verifiedCompleteLifetimeComponents: cov.verifiedCompleteLifetimeComponents ?? null, verifiedObservedPeriodOnlyComponents: cov.verifiedObservedPeriodOnlyComponents ?? null, roots: cov.roots ?? null, issueCounts: cov.issueCounts || null },
    verified: {
      components: vals.components, roots: vals.roots, spells: vals.spells,
      originalCapitalIntroduced: original, additionalCapitalIntroduced: additional, totalCapitalIntroduced: totalCapital,
      holdingPeriodAppreciation: holding, tradeExecutionGainsLosses: execution, draftConversionImpact: conversion, releaseWriteOffs: releases,
      waiverAcquisitions: vals.waiverAcquisitions, waiverReleases: vals.waiverReleases,
      currentDescendantValue: current, computedEndingValue: vals.computedEndingValue,
      residualStored: vals.residual, conservationIdentity: {
        parts: identityParts, sum: identitySum, currentDescendantValue: current, residualComputed: residualComputed,
        residualStored: vals.residual, holdsWithinOne: residualComputed != null && Math.abs(residualComputed) <= 1 && (vals.residual == null || Math.abs(vals.residual) <= 1)
      },
      observedPeriodNominalReturn: vals.observedPeriodNominalReturn, observedPeriodReturnPct: r(observedPct, 4),
      holdingReturnOnCapitalPct: totalCapital ? r(100 * holding / totalCapital, 4) : null,
      executionReturnOnCapitalPct: totalCapital ? r(100 * execution / totalCapital, 4) : null,
      releaseWriteOffOnCapitalPct: totalCapital ? r(100 * releases / totalCapital, 4) : null,
      currentValueShareOfCapitalPct: totalCapital ? r(100 * current / totalCapital, 4) : null,
      lifetimeCompleteComponentCount: vals.lifetimeCompleteComponentCount, observedPeriodOnlyComponentCount: vals.observedPeriodOnlyComponentCount,
      lifetimeNominalReturnStoredValue: vals.lifetimeNominalReturn, lifetimeNominalReturnReportedIncompleteSubset: reportedLifetime,
      lifetimeNominalReturnPctStored: vals.lifetimeNominalReturnPct, lifetimeNominalReturnComplete: completeLifetime,
      lifetimeReturnStatus: completeLifetime === true ? 'complete' : 'incomplete: do not quote as complete lifetime return',
      production: v.production || null
    },
    approximate: { components: numField(a.components), originalCapitalIntroduced: numField(a.originalCapitalIntroduced), totalCapitalIntroduced: numField(a.totalCapitalIntroduced), currentDescendantValue: numField(a.currentDescendantValue), holdingPeriodAppreciation: numField(a.holdingPeriodAppreciation), releaseWriteOffs: numField(a.releaseWriteOffs) },
    all: { components: numField((ledger.allTotal || {}).components), originalCapitalIntroduced: numField((ledger.allTotal || {}).originalCapitalIntroduced), currentDescendantValue: numField((ledger.allTotal || {}).currentDescendantValue), holdingPeriodAppreciation: numField((ledger.allTotal || {}).holdingPeriodAppreciation) }
  };
  return out;
}
const goldLedger = lifecycleGold.investmentLedger || {};
const goldSummary = ledgerSummary('Gold 2026 (The League of Gold)', {
  verifiedTotal: goldLedger.verifiedTotal, approximateTotal: goldLedger.approximateTotal, allTotal: goldLedger.allTotal, coverage: goldLedger.coverage
}, 'verifiedTotal', 'approximateTotal', 'coverage');
// Component-level distributions from Gold's 529 component summaries.
const componentSummaries = Object.values(goldLedger.componentSummaries || {});
const verifiedComponents = componentSummaries.filter(c => c.verified === true);
const approxComponents = componentSummaries.filter(c => c.verified !== true);
const obsReturns = verifiedComponents.map(c => c.observedPeriodReturnPct).filter(Number.isFinite);
const lifeReturns = verifiedComponents.filter(c => c.returnScope === 'complete-lifetime').map(c => c.lifetimeNominalReturnPct).filter(Number.isFinite);
const componentStats = {
  totalComponents: componentSummaries.length, verifiedComponents: verifiedComponents.length, approximateComponents: approxComponents.length,
  verifiedByScope: { completeLifetime: verifiedComponents.filter(c => c.returnScope === 'complete-lifetime').length, observedPeriodOnly: verifiedComponents.filter(c => c.returnScope !== 'complete-lifetime').length },
  observedPeriodReturnPctDistribution: obsReturns.length ? { n: obsReturns.length, positiveCount: obsReturns.filter(x => x > 0).length, zeroCount: obsReturns.filter(x => x === 0).length, negativeCount: obsReturns.filter(x => x < 0).length, median: r(median(obsReturns), 3), p25: r(quantile(obsReturns, 0.25), 3), p75: r(quantile(obsReturns, 0.75), 3), min: r(Math.min(...obsReturns), 3), max: r(Math.max(...obsReturns), 3), mean: r(mean(obsReturns), 3) } : null,
  completeLifetimeReturnPctDistribution: lifeReturns.length ? { n: lifeReturns.length, positiveCount: lifeReturns.filter(x => x > 0).length, zeroCount: lifeReturns.filter(x => x === 0).length, negativeCount: lifeReturns.filter(x => x < 0).length, median: r(median(lifeReturns), 3), p25: r(quantile(lifeReturns, 0.25), 3), p75: r(quantile(lifeReturns, 0.75), 3), mean: r(mean(lifeReturns), 3) } : null,
  note: 'Per-component returns use dated marks for verified components only; approximate components (no dated mark/provenance) are excluded from verified totals and must not be promoted.'
};
const otherLedgers = (lifecycleGold.otherLeagues || []).map(o => {
  const inv = o.investmentLedger || {};
  const summary = ledgerSummary(o.name || o.key, inv, 'verified', 'approximateDeclared', 'coverage');
  return { key: o.key, requestedLeagueId: o.requestedLeagueId, expectedSeasons: o.expectedSeasons, supported: o.supported, pipeline: o.pipeline ? { gradedTrades: o.pipeline.gradedTrades, metricsFranchises: o.pipeline.metricsFranchises, runtimeMs: o.pipeline.runtimeMs } : null, coverage: o.coverage || null, checks: o.checks || null, ledger: summary, franchiseCount: o.franchiseCount, sampleFranchisesCount: o.sampleFranchises?.length ?? null };
});
const franchisePreservation = (lifecycleGold.franchises || []).map(f => f.market?.preservationPct).filter(Number.isFinite);
const franchiseMarketSummary = {
  franchises: (lifecycleGold.franchises || []).length,
  preservationPct: { n: franchisePreservation.length, positiveCount: franchisePreservation.filter(x => x > 0).length, median: r(median(franchisePreservation), 2), min: r(Math.min(...franchisePreservation), 2), max: r(Math.max(...franchisePreservation), 2), mean: r(mean(franchisePreservation), 2) },
  pricedSpellsTotal: sum((lifecycleGold.franchises || []).map(f => f.market?.pricedSpells || 0)),
  unpricedSpellsTotal: sum((lifecycleGold.franchises || []).map(f => f.market?.unpricedSpells || 0)),
  note: 'Preservation % is market change over priced spells only; unpriced spells and unresolved future picks are excluded; not complete roster return.'
};
const alr = readJson('data/market-history/asset-lifecycle-research.json');
const alrInventory = alr.recordInventory?.files || [];
let alrMismatch = 0, alrMissing = 0;
const alrMismatchExamples = [];
for (const item of alrInventory) {
  const full = path.join(ROOT, item.path);
  if (!fs.existsSync(full)) { alrMissing++; continue; }
  const current = crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex').slice(0, 16);
  if (current !== item.sha256_16) { alrMismatch++; if (alrMismatchExamples.length < 10) alrMismatchExamples.push(item.path); }
}
const lifecycleResearchReceiptCheck = { builtAt: alr.builtAt, inventoryFiles: alrInventory.length, missingFiles: alrMissing, hashMismatches: alrMismatch, mismatchExamples: alrMismatchExamples, note: alrMismatch > 0 ? 'The dated asset-lifecycle-research receipt hash manifest is stale against current files; do not re-promote its dated aggregates. Verified/approximate lifecycle ledger below is current receipt self-consistency, not a fresh private re-derivation.' : 'The dated asset-lifecycle-research receipt hash manifest matches the current checked-in inventory at this run; its population totals and conclusions remain dated receipt claims, not a fresh private re-derivation.' };
const longTermInvestment = {
  populationDefinition: {
    gold: 'asset-lifecycle-gold.json: one 10-team league 2026 season, 529 investment components (491 verified / 38 approximate), 568 roots; lifetime completeness 351 complete-lifetime components and 140 observed-period-only components. Components include startup/rookie drafts, trades, waivers, releases and resolved/unresolved picks as modelled; private sealed archives absent.',
    gold8: 'otherLeagues gold8_2025_2024: 2-season chain (2024–2025), 538 components (331 verified / 207 approximate), 239 complete-lifetime / 92 observed-only verified components.',
    montana: 'otherLeagues montana_2025_2023: 3-season chain (2023–2025), 902 components (456 verified / 446 approximate), 339 complete-lifetime / 117 observed-only verified components.',
    units: 'KTC-based dated additive market values (same units as site values), value sum across components; verified subset only. Approximate components excluded from verified totals. Observed-period return is change over the observed dated period (complete for verified components); lifetime return is withheld where any component lacks opening evidence.'
  },
  gold: goldSummary,
  goldComponentStats: componentStats,
  goldFranchiseMarketSummary: franchiseMarketSummary,
  otherLeagues: otherLedgers,
  assetLifecycleResearchReceipt: lifecycleResearchReceiptCheck,
  limitations: [
    'Endpoint value movement is mark-to-market accounting, not realized profit; acquisition/disposition marks occur on different dates and depend on KTC-based dated evidence.',
    'Approximate components are 7.2% of Gold components but 38.5% of Gold8 and 49.4% of Montana; they are excluded from verified totals and cannot be promoted without dated sealed-archive evidence.',
    'Lifetime returns are incomplete for all three receipts (missing opening evidence on a subset); the stored reported lifetime subset is not a complete-lifetime return and is flagged.',
    'Upstream private raw archives, sealed league pulls, D1/Cloudflare and Vault Values are not accessible here; no independent re-derivation from raw transaction and weekly lineup rows was possible.',
    'Component issue counts include custody mismatches/unverified chains; verified totals still depend on the receipt model assumptions and should be treated as accounted estimates with documented scope, not audited profits.',
    'No causal or predictive return claim; selection of three chains/leagues is not representative.'
  ],
  classification: 'retrospective accounting decomposition from dated marks; no causal or predictive claim'
};

/* =====================================================================
   8. Dated published aggregates, receipt drift and data-quality observations.
   ===================================================================== */
const findings = readJson('data/market-history/findings.json');
const researchReceipt = readJson('data/market-history/dynasty-intelligence-research.json');
const currentComparableDigests = [2024, 2025, 2026].map(y => sha256_16(`data/market-history/comparables/${y}.json`));
const receiptComparableDigests = researchReceipt.sources?.comparables?.digest || [];
const currentComparables2024to2026 = comparableSummary(compRows.filter(x => x.year <= 2026));
const currentComparables2024to2026Only = compRows.filter(x => x.year <= 2026).length;
const receiptComparables = researchReceipt.findings?.comparables || {};
const receiptDrift = {
  researchReceiptBuiltAt: researchReceipt.builtAt,
  comparableDigestMatches: currentComparableDigests.length === receiptComparableDigests.length && currentComparableDigests.every((d, i) => d === receiptComparableDigests[i]),
  currentComparableDigests, receiptComparableDigests,
  receiptRowsTotal: receiptComparables.rowsTotal ?? null,
  currentRows2024to2026: currentComparables2024to2026Only,
  receiptMixedRowsNoOutcome: receiptComparables.mixedRowsNoOutcome ?? null,
  currentMixedRows2024to2026: currentComparables2024to2026.mixedRows,
  receiptPlayerOnlyRows: receiptComparables.playerOnlyRows ?? null,
  currentPlayerOnlyRows2024to2026: currentComparables2024to2026.playerOnlyRows,
  receiptPlayerOnlyPricedRows: receiptComparables.playerOnlyPricedRows ?? null,
  currentPricedPlayerOnly2024to2026: currentComparables2024to2026.pricedPlayerOnly,
  receiptHorizon90Observed: receiptComparables.horizons?.find(h => h.days === 90)?.observed ?? null,
  currentHorizon90Observed2024to2026: currentComparables2024to2026.horizons['90']?.observed ?? null,
  receiptHorizon365Observed: receiptComparables.horizons?.find(h => h.days === 365)?.observed ?? null,
  currentHorizon365Observed2024to2026: currentComparables2024to2026.horizons['365']?.observed ?? null,
  note: 'The strategy research receipt is a dated snapshot whose comparable digests no longer match the scheduled refreshed comparables. Current analyses above use current files and never overwrite the receipt; the mismatch is a provenance observation, and check-dynasty-intelligence.js digest-gated comparisons must not mix receipts with newer rows.'
};
const crawlStats = readJson('data/market-history/crawl-stats.json');
const crawlRuns = Array.isArray(crawlStats.runs) ? crawlStats.runs : [];
const sortedRunTimes = crawlRuns.map(x => Date.parse(x.at)).filter(Number.isFinite).sort((a, b) => a - b);
const runGaps = [];
for (let i = 1; i < sortedRunTimes.length; i++) {
  const hours = (sortedRunTimes[i] - sortedRunTimes[i - 1]) / 3600000;
  if (hours > 3) runGaps.push({ from: new Date(sortedRunTimes[i - 1]).toISOString(), to: new Date(sortedRunTimes[i]).toISOString(), hours: r(hours, 1) });
}
const seasonTradesSum = sum(Object.values(crawlStats.seasons || {}).filter(x => x && Number.isFinite(x.trades)).map(x => x.trades));
const seasonLeaguesSum = sum(Object.values(crawlStats.seasons || {}).filter(x => x && Number.isFinite(x.leagues)).map(x => x.leagues));
const healthSummary = readJson('data/market-history/health-summary.json');
const healthResearch = healthSummary.research || {};
const datedPublishedAggregates = {
  findingsJson: {
    path: 'data/market-history/findings.json', updated: findings.updated, status: 'dated aggregate receipt; raw inputs/producer script absent from checked-in data; not independently recomputable; associational; do not promote',
    published: {
      crawledSeasons: findings.crawled, overpayCohorts: findings.overpay, skillSummary: findings.skill,
      strategicPaths: findings.paths, rookiePpgSlots: findings.rookiePpg, liquidity: findings.liquidity,
      timingByMonth: findings.timing?.byMonth, longView: findings.longView, predictiveAccuracy: findings.accuracy
    },
    note: 'These older aggregates mix records, manager activity and market outcomes without league/season identifiers in the checked-in receipt. They are retained as dated published claims and background only; no causal or predictive interpretation is made.'
  },
  strategyResearchReceipt: {
    path: 'data/market-history/dynasty-intelligence-research.json', builtAt: researchReceipt.builtAt,
    strategicPaths: researchReceipt.findings?.strategicPaths || null,
    teamOutcomesOverall: researchReceipt.findings?.teamOutcomes?.overall || null,
    relativeTimingPlayerOnlyLabel: researchReceipt.findings?.relativeTimingPlayerOnly?.label || null,
    fullArchiveStudyFindings: researchReceipt.findings?.fullArchiveStudy?.findings || null,
    drift: receiptDrift
  },
  relativeTimingSummaryOlderScope: {
    path: 'data/market-history/relative-timing-summary.json', kind: 'older player-only receipt; different scope from full study; not comparable directly',
    builtAt: readJson('data/market-history/relative-timing-summary.json').builtAt,
    archiveEntries: readJson('data/market-history/relative-timing-summary.json').archiveEntries,
    scope: readJson('data/market-history/relative-timing-summary.json').scope,
    counts: readJson('data/market-history/relative-timing-summary.json').counts
  },
  crawlContext: {
    updated: crawlStats.updated,
    totals: crawlStats.totals,
    seasons: crawlStats.seasons,
    seasonTradesSum,
    seasonLeaguesSum,
    totalsMatchSeasonSums: crawlStats.totals?.trades === seasonTradesSum && crawlStats.totals?.leagueSeasons === seasonLeaguesSum,
    queue: crawlStats.queue,
    settings: crawlStats.settings,
    retainedRuns: crawlRuns.length,
    newestRunAt: crawlRuns.length ? crawlRuns[0].at : null,
    oldestRetainedRunAt: sortedRunTimes.length ? new Date(sortedRunTimes[0]).toISOString() : null,
    gapsOver3Hours: runGaps,
    selectionBias: 'Crawler totals are a discovery sample seeded from KTC-linked leagues then expanded through managers, not a census of Sleeper leagues. All archive-based research inherits this selection. The raw 8.36M-trade archive and sealed league-pull shards are releases outside Git.',
    note: 'The retained run history contains a 106-hour gap (2026-12-26T12:22Z to 2026-12-30T22:48Z, then a single catch-up run with calls=5208/newTrades=1619). Totals/season sums remain internally consistent; run-history coverage is incomplete for gap-insurance claims.'
  },
  healthSummaryContext: {
    path: 'data/market-history/health-summary.json',
    research: healthResearch,
    pricing: healthSummary.pricing,
    note: 'Health summary research counts come from trade-lab-current (crawled ' + healthResearch.crawled + ', priced ' + healthResearch.priced + ') while crawl-stats totals cover ' + (crawlStats.totals?.trades) + ' trades; these are different dated scopes and must not be compared as one coverage rate.'
  }
};
const dataQualityObservations = [
  { id: 'DR-01', severity: 'medium', observation: 'Strategy research receipt comparable digests do not match current scheduled comparables; row/outcome counts drifted (see datedPublishedAggregates.strategyResearchReceipt.drift). Receipts are dated and must stay separate from current rows.' },
  { id: 'DR-02', severity: alrMismatch > 0 ? 'medium' : 'low', observation: `asset-lifecycle-research.json hash manifest has ${alrMismatch}/${alrInventory.length} mismatched file hashes against current data (${alrMissing} missing)` + (alrMismatch > 0 ? '; dated inventory totals are stale.' : '; hashes match at this run, but the receipt remains a dated summary whose private raw inputs are unavailable.') },
  { id: 'DR-03', severity: 'medium', observation: 'Crawl run history has a 106.4-hour gap and retains only 72 runs; totals and season sums still reconcile, but short-term run history is not complete.' },
  { id: 'DR-04', severity: 'low', observation: 'Comparables 2026 have zero 365-day outcomes and partial 90-day outcomes; 2027 file has 39 rows and no outcomes; mixed player-pick rows have no published outcomes (by design).' },
  { id: 'DR-05', severity: 'low', observation: 'findings.json contains older aggregate claims (overpay cohorts, skill correlations, strategic paths, rookie slot PPG) without raw inputs or producer script in checked-in data; these cannot be independently reproduced here.' },
  { id: 'DR-06', severity: 'low', observation: 'Player-history aging panel covers 459 currently ranked skill players (survivor-selected); weekly validation covers 2018–2026 recorded players and uses core PPR rather than site bonus scoring.' },
  { id: 'DR-07', severity: 'low', observation: 'Team-outcomes receipt was built 2026-12-09 for season 2026 only and contains overlapping aggregate cohorts without raw trade rows; no valid sampling interval can be computed.' }
];

/* =====================================================================
   Validation checks.
   ===================================================================== */
check('source files exist and parse', () => {
  const missing = sources.filter(s => !s.exists).map(s => s.path);
  ok(missing.length === 0, 'missing source files: ' + missing.join(', '));
  return { sources: sources.length };
});
check('aging panel counts reconcile', () => {
  ok(phRows.length > 0, 'no aging rows');
  ok(phRaw.skillPlayerSeasons2005to2025 === phRows.length + phRaw.missingBirthDate + phRaw.missingPpg + phRaw.gpBelow8, 'player-history exclusion accounting mismatch');
  ok(weeklyRows.length > 0, 'no weekly rows');
  ok(scoringDiffSummary && scoringDiffSummary.pearsonR > 0.95, 'weekly core PPR vs official PPR correlation unexpectedly low');
  return { phRows: phRows.length, weeklyRows: weeklyRows.length, pearsonCoreVsOfficial: scoringDiffSummary?.pearsonR };
});
check('rookie cohort denominators valid', () => {
  let bad = 0;
  for (const y of [2021, 2022, 2023, 2024, 2025, 2026]) {
    for (const row of rookieFiles[y].rows) {
      if (!(row.selections >= row.covered && row.covered >= 0 && row.selections >= 0)) bad++;
      if (row.covered > 0 && !(row.ppg == null || Number.isFinite(row.ppg))) bad++;
    }
  }
  ok(bad === 0, bad + ' invalid rookie cohort rows');
  ok(rookieFiles[2026].rows.length === 0, '2026 expected empty results');
  return { totalRows: sum([2021, 2022, 2023, 2024, 2025].map(y => rookieFiles[y].rows.length)), year1Selections: rookieTotals.selectionsYear1Occurrences };
});
check('comparables summaries reconcile', () => {
  for (const s of [comparableSummary(compRows), ...Object.values(comparablesByYear)]) {
    for (const h of Object.values(s.horizons)) {
      ok(h.heldSign + h.reversedSign + h.closedToNearEven === h.decisive, 'decisive category sum mismatch');
      ok(h.decisive + h.initialNearEven === h.observed, 'observed split mismatch');
      ok(h.observed <= s.pricedPlayerOnly && s.pricedPlayerOnly <= s.playerOnlyRows && s.playerOnlyRows + s.mixedRows === s.rows, 'comparables denominator nesting mismatch');
    }
  }
  return { totalRows: compRows.length, horizon90Decisive: comparablesOverall.horizons['90'].decisive, horizon365Decisive: comparablesOverall.horizons['365'].decisive };
});
check('team outcomes weighted arithmetic matches stored row deltas', () => {
  for (const h of teamHorizons) {
    close(h.deltaPPG, h.deltaPpgCheck, 0.011, `team outcomes deltaPPG h=${h.horizonWeeks}`);
    close(h.deltaWinRatePct, h.deltaWinCheck, 0.011, `team outcomes deltaWin h=${h.horizonWeeks}`);
  }
  return teamHorizons.map(h => ({ horizon: h.horizonWeeks, sides: h.sides, deltaPPG: h.deltaPPG, deltaWinRatePct: h.deltaWinRatePct }));
});
check('full-study census and funnel arithmetic holds', () => {
  ok(censusSum.valid + censusSum.invalid === censusSum.entries, 'census valid+invalid != entries');
  ok(censusSum.priced + censusSum.missingPrice === censusSum.valid, 'census priced+missing != valid');
  ok(funnelCheck.total === funnelCheck.expected && funnelCheck.total === relCounts.packages, 'relative-timing total funnel mismatch');
  ok(funnelCheck.playerOnly === funnelCheck.playerOnlyExpected, 'player-only funnel mismatch');
  ok(funnelCheck.mixed === funnelCheck.mixedExpected, 'mixed funnel mismatch');
  ok(relCounts.qualified + relCounts.weakSignal + relCounts.missingPrior + relCounts.missingBase === relCounts.packages, 'overall funnel mismatch');
  for (const row of holdoutRows) {
    ok(row.wins + row.losses + row.ties === row.observed, 'holdout wins+losses+ties != observed');
    close(row.dipWinPctStored, row.dipWinPctRecomputed, 0.011, `dipWinPct recompute ${row.year} ${row.horizonDays}`);
  }
  return { censusEntries: censusSum.entries, qualified: relCounts.qualified, holdoutRows: holdoutRows.length };
});
check('gold standings, trade counts and persistence scan', () => {
  ok(teamSeasons.length === 46, 'expected 46 Gold team-seasons, got ' + teamSeasons.length);
  ok(titleRecord.verifiedTitles === 4, 'expected 4 verified Gold titles, got ' + titleRecord.verifiedTitles);
  ok(tradeIdSet.size === tradePieceTotals.trades && tradePieceTotals.trades === 32, 'duplicate or missing Gold 2026 trades');
  ok(tradePieceTotals.tradesWithFocus === (gold2026?.focus?.tradesCount ?? -1), 'Skat Pack trade count mismatch');
  ok(tradeActivityCorrelation.teams === 10, 'expected 10 gold2026 teams');
  ok(franchiseRows.length === 10 && franchiseRows.every(x => x.matchedStandings), 'franchise/standings join incomplete');
  return { teamSeasons: teamSeasons.length, trades: tradePieceTotals.trades, focusTrades: tradePieceTotals.tradesWithFocus, franchiseRows: franchiseRows.length };
});
check('lifecycle ledgers conserve value and flag lifetime completeness', () => {
  const all = [goldSummary, ...otherLedgers.map(o => o.ledger)];
  for (const l of all) {
    const id = l.verified.conservationIdentity;
    ok(id.holdsWithinOne === true, `${l.name}: conservation residue ${id.residualComputed}`);
    ok(l.verified.lifetimeReturnStatus.startsWith('incomplete'), `${l.name}: expected incomplete lifetime`);
  }
  ok(componentStats.totalComponents === componentStats.verifiedComponents + componentStats.approximateComponents, 'component verified/approx split mismatch');
  ok(componentStats.verifiedComponents === goldSummary.verified.components, 'component verified count mismatch');
  ok(componentStats.verifiedByScope.completeLifetime === goldSummary.verified.lifetimeCompleteComponentCount, 'complete-lifetime count mismatch');
  return all.map(l => ({ name: l.name, verifiedComponents: l.verified.components, residual: l.verified.conservationIdentity.residualComputed, observedReturnPct: l.verified.observedPeriodReturnPct }));
});
check('crawl totals match season sums and run history has documented gap', () => {
  ok(datedPublishedAggregates.crawlContext.totalsMatchSeasonSums, 'crawl totals != season sums');
  ok(crawlRuns.length > 0 && runGaps.length >= 1, 'expected retained run history with gap');
  return { trades: crawlStats.totals?.trades, leagueSeasons: crawlStats.totals?.leagueSeasons, gapHours: runGaps[0]?.hours, retainedRuns: crawlRuns.length };
});

const failedChecks = checks.filter(c => !c.ok);
const report = {
  schema: 'vault50-historical-research-v1',
  kind: 'checked-in-public-artifact-historical-research',
  generatedAt: new Date().toISOString(),
  scope: 'Vault 5.0 Stage 6C. Recomputed only from checked-in public data artifacts; no network, raw crawler archive, private sealed archive or Vault Values access. Descriptive/retrospective findings are separate from counterfactual/predictive claims. No causal claims.',
  sources,
  questions: [
    { id: 'Q1', question: 'Championship roster construction', status: 'not answerable from checked-in aggregates', analysisSection: 'competitiveConstruction', reason: 'No historical roster/lineup snapshots for champions; only 4 verified finalist records + 46 Gold team-seasons + one focus team case.' },
    { id: 'Q2', question: 'Playoff participation and roster composition', status: 'not answerable from checked-in aggregates', analysisSection: 'competitiveConstruction', reason: 'Receipt has only finalists and regular standings, not full playoff fields/rosters.' },
    { id: 'Q3', question: 'Successful rebuilding timelines', status: 'not answerable from checked-in aggregates', analysisSection: 'competitiveConstruction', reason: 'Only two 2024→2025 Gold turnover chains; no multi-season manager/roster/capital trajectories; older findings.json paths lack raw inputs.' },
    { id: 'Q4', question: 'Rookie draft efficiency', status: 'descriptive retrospective cohort analysis; partial rounds/format coverage', analysisSection: 'rookieDraftEfficiency', reason: '2021–2025 cohort receipts; aggregated rows only, no position split; 2026 empty.' },
    { id: 'Q5', question: 'Player and positional aging curves', status: 'descriptive retrospective panel; selection caveats', analysisSection: 'agingCurves', reason: '459-ranked-player history panel plus broader 2018–2025 weekly validation; no causal/predictive aging model.' },
    { id: 'Q6', question: 'Manager effectiveness', status: 'descriptive small-sample case study only; no causal skill estimate', analysisSection: 'competitiveConstruction', reason: '5 Gold league-seasons/46 team-seasons; 2 adjacent-season chains; older findings.json skill correlations unverifiable.' },
    { id: 'Q7', question: 'Trade timing and acquisition efficiency', status: 'descriptive retrospective bounded sample + aggregate receipt', analysisSection: 'comparablesAndTiming', reason: 'Bottom-k comparables with KTC marks; full-study and team-outcome aggregates; no rejected-offer denominator/raw rows.' },
    { id: 'Q8', question: 'Market inefficiencies', status: 'descriptive calibration/association only', analysisSection: 'comparablesAndTiming', reason: 'KTC prior-day gap vs later KTC gap in bounded sample; not team outcomes; selection and multiple comparisons caveats.' },
    { id: 'Q9', question: 'Long-term asset investment performance', status: 'retrospective accounting decomposition; verified subsets only', analysisSection: 'longTermInvestment', reason: '3 lifecycle receipts (Gold/Gold8/Montana); approximate components excluded; lifetime incomplete; private raw/sealed archives absent.' }
  ],
  cryptoAndScope: 'No predictive model was fitted or promoted. No official pricing formula, grading weight or Vault Values were changed.',
  sections: {
    agingCurves,
    rookieDraftEfficiency,
    comparablesAndTiming: comparablesAnalysis,
    teamOutcomes: teamOutcomesAnalysis,
    fullStudyTiming: fullStudyAnalysis,
    competitiveConstruction,
    longTermInvestment,
    datedPublishedAggregates
  },
  dataQualityObservations,
  validation: { checks, passed: checks.length - failedChecks.length, failed: failedChecks.length, allPassed: failedChecks.length === 0 },
  limitations: [
    'Only checked-in aggregates are available. Raw 8.36M trade archive, raw comparable source archive, sealed league-pull shards, private importer/database tests and Vault Values repository were not accessible; results requiring them remain blocked.',
    'The crawler archive is a discovery sample (KTC-linked league seeds and manager expansion), not a census of Sleeper leagues; all archive-derived populations inherit this selection.',
    'Research receipts have different build dates and older scope labels; dated receipts were preserved, and receipt drift is reported rather than silently pooled.',
    'Descriptive associations in this report (including mark persistence, aging, rookie cohort, Gold standings and lifecycle accounting) are not causal evidence and are not validated future-performance signals.'
  ]
};

/* =====================================================================
   Markdown report generation from the computed receipt.
   ===================================================================== */
const md = [];
const fmt = (v, d = 2) => (v == null ? '—' : typeof v === 'number' ? Number(v).toFixed(d) : String(v));
const pctFmt = w => w ? `${fmt(w.pct, 1)}% [${fmt(w.lowPct, 1)}–${fmt(w.highPct, 1)}] (${w.successes}/${w.total})` : '—';
md.push('# Vault 5.0 historical research — Stage 6C');
md.push('');
md.push(`Generated: ${report.generatedAt}`);
md.push('');
md.push('All numbers below were recomputed from checked-in public artifacts by `scripts/research-vault50-historical.cjs`. No network calls, raw trade archive, sealed archive or private database were used. Descriptive and retrospective findings are separated from counterfactual/predictive claims; **no causal or predictive claim is made**.');
md.push('');
md.push('## 1. Evidence status by requested question');
md.push('');
md.push('| Question | Status | Basis / limitation |');
md.push('|---|---|---|');
for (const q of report.questions) md.push(`| ${q.question} | ${q.status} | ${q.reason} |`);
md.push('');
md.push('## 2. Sources and population context');
md.push('');
md.push(`- Checked-in sources loaded: ${sources.length} files (${sources.filter(s => s.exists).length} present). SHA-256 prefixes are in the JSON receipt.`);
md.push(`- Crawl census context: ${crawlStats.totals?.trades?.toLocaleString()} trades, ${crawlStats.totals?.leagueSeasons?.toLocaleString()} league-seasons, ${crawlStats.totals?.leaguesSeen?.toLocaleString()} leagues seen, ${crawlStats.totals?.managersSeen?.toLocaleString()} managers seen (updated ${crawlStats.updated}). This is a KTC-seeded discovery sample, not a census.`);
md.push(`- Run history: ${crawlRuns.length} retained runs; documented gap ${runGaps[0]?.from} → ${runGaps[0]?.to} (${runGaps[0]?.hours} h). Totals/season sums reconcile: ${datedPublishedAggregates.crawlContext.totalsMatchSeasonSums}.`);
md.push(`- Health summary research scope (trade-lab-current): crawled ${healthResearch.crawled?.toLocaleString?.() ?? healthResearch.crawled}, priced ${healthResearch.priced?.toLocaleString?.() ?? healthResearch.priced}; different dated scope from crawl-stats totals.`);
md.push('');
md.push('## 3. Player and positional aging curves');
md.push('');
md.push('**Population.** `player-history.json` player-seasons from 2005–2025 for QB/RB/WR/TE, age on 1 September from `sleeper-players.json` birth date, included when games played ≥ 8. Seasons 2026+ excluded as in progress. The source contains 459 ranked-player records; eligibility leaves ' + new Set(phRows.map(x => x.id)).size + ' players with usable seasons.');
md.push('');
md.push(`Counts: ${phRaw.skillPlayerSeasons2005to2025.toLocaleString()} skill player-season rows in 2005–2025; excluded: ${phRaw.missingBirthDate} missing birth date, ${phRaw.missingPpg} missing points/games, ${phRaw.gpBelow8.toLocaleString()} with < 8 games; included ${phRows.length.toLocaleString()} player-seasons across ${new Set(phRows.map(x => x.id)).size} players. Excluded 2026 in-progress rows: ${phRaw.inProgress2026Rows}.`);
md.push('');
md.push('| Pos | Peak age | Peak mean PPR PPG | n at peak | Age 24 mean (n) | Age 27 mean (n) | Age 30 mean (n) | Age 33 mean (n) |');
md.push('|---|---:|---:|---:|---|---|---|---|');
for (const pos of ['QB', 'RB', 'WR', 'TE']) {
  const p = phAging[pos];
  const cell = age => { const c = p.cells.find(x => x.age === age); return c ? `${fmt(c.meanPpg, 2)} (${c.playerSeasons})` : '—'; };
  md.push(`| ${pos} | ${p.peakAge ?? '—'} | ${fmt(p.peakMeanPpg, 2)} | ${p.peakSample ?? '—'} | ${cell(24)} | ${cell(27)} | ${cell(30)} | ${cell(33)} |`);
}
md.push('');
md.push('Peak age is the highest mean PPG among cells with at least 20 player-seasons; small-n cells (e.g. n<20) can exceed the peak estimate and are shown with their sample sizes. Detailed age cells (mean PPG, player-cluster bootstrap 95% CI, median, availability %, starter-quality % with Wilson CI) are in the JSON receipt. Example selected cells:');
md.push('');
md.push('| Pos | Age | n | Mean PPG (95% CI) | Median | Availability % | Starter-quality % (95% CI) |');
md.push('|---|---:|---:|---|---:|---:|---|');
for (const pos of ['QB', 'RB', 'WR', 'TE']) {
  for (const age of [23, 26, 29, 32]) {
    const c = phAging[pos].cells.find(x => x.age === age);
    if (!c) continue;
    md.push(`| ${pos} | ${age} | ${c.playerSeasons} | ${fmt(c.meanPpg, 2)} (${fmt(c.meanCi95?.low, 2)}–${fmt(c.meanCi95?.high, 2)}) | ${fmt(c.medianPpg, 2)} | ${fmt(c.availabilityPct, 1)} | ${c.starterQualityPct == null ? '—' : fmt(c.starterQualityPct, 1) + '% (' + fmt(c.starterQualityWilson?.lowPct, 1) + '–' + fmt(c.starterQualityWilson?.highPct, 1) + ')'} |`);
  }
}
md.push('');
md.push('**Paired within-player change.** Requiring the same player to have ≥ 8 games in consecutive seasons (selected survivors) and prior-season PPG ≥ 2 (to avoid exploding ratios from tiny denominators) gives these next-season PPG ratios:');
md.push('');
md.push('| Pos | Age | Pairs | Median ratio | Mean ratio | Decline share |');
md.push('|---|---:|---:|---:|---:|---:|');
for (const pos of ['QB', 'RB', 'WR', 'TE']) {
  for (const age of [24, 26, 28, 30, 32]) {
    const c = pairedByPosAge[pos].cells.find(x => x.age === age);
    if (!c) continue;
    md.push(`| ${pos} | ${age} | ${c.pairs} | ${fmt(c.medianRatio, 3)} | ${fmt(c.meanRatio, 3)} | ${fmt(c.declineSharePct, 1)}% |`);
  }
}
md.push('');
md.push('**Comparison with KTC market-value age curve.** 1-year market-value retention multipliers in `age-curve.json` are a different construct (market value including future expectation) from observed production ratios. Pearson correlations across overlapping ages:');
md.push('');
for (const pos of ['QB', 'RB', 'WR', 'TE']) {
  const c = ageCurveComparison.byPos[pos];
  md.push(`- ${pos}: ${c.pairedAgesCompared} overlapping age cells, r = ${fmt(c.pearsonR, 3)}.`);
}
md.push('');
md.push('**Weekly validation panel (2018–2025).** Broader recorded-player population with a fixed core PPR formula (not site bonus scoring), ≥ 8 games:');
md.push('');
md.push('| Season | Players in file | Included (≥8 games) | Excluded (<8 games) |');
md.push('|---|---:|---:|---:|');
for (const s of weeklySeasonMeta) md.push(`| ${s.season} | ${s.skillPlayersWithPosition} | ${s.included} | ${s.excludedGamesBelow8} |`);
md.push('');
md.push(`Weekly panel: ${weeklyRows.length.toLocaleString()} player-seasons across ${new Set(weeklyRows.map(x => x.id)).size} players. Shape comparison with the ranked-player history panel (Pearson r of mean PPG by age): ${['QB', 'RB', 'WR', 'TE'].map(pos => `${pos} r=${fmt(weeklyPhShape[pos].pearsonRMeanPpg, 2)} (peak ages ${weeklyPhShape[pos].playerHistoryPeakAge}/${weeklyPhShape[pos].weeklyPeakAge})`).join('; ')}.`);
if (scoringDiffSummary) md.push(`Matched player-seasons (${scoringDiffSummary.matchedPlayerSeasons.toLocaleString()}): core weekly PPR vs official player-history pts_ppr/GP had r=${fmt(scoringDiffSummary.pearsonR, 4)}, mean difference ${fmt(scoringDiffSummary.meanCoreMinusOfficialPpg, 3)} PPG, mean absolute difference ${fmt(scoringDiffSummary.meanAbsoluteDifferencePpg, 3)} PPG (site bonuses included in official pts_ppr).`);
md.push('');
md.push('**Limitations.** Survivor/selection bias (459 currently ranked players in the primary panel), weekly-only players in validation, birth-date approximation, mixed eras/cohorts, paired ratios require consecutive healthy seasons, no causal aging or forecast claim.');
md.push('');
md.push('## 4. Rookie draft efficiency (2021–2025 classes)');
md.push('');
md.push('**Definitions.** Cohort rows = draft class × outcome season × format × size × round. Selection occurrences count picks in eligible verified-rookie drafts (repeated player appearances across leagues weighted by selection count, not unique players). `PPG` = core PPR points / player-games in weeks 1–14, weighted by selections. `Useful` = average count of weekly top-tier scoring finishes per covered selection (top size×position multiplier each week, pts>0), not a percentage. Coverage = covered selections / selections. 2026 has drafts 96,002 / eligible 89,145 but no outcome rows; 2024–2025 classes have shorter outcome windows.');
md.push('');
md.push('**Year-1 (rookie season) by round, pooled 2021–2025 classes:**');
md.push('');
md.push('| Round | Cohort rows | Selections | Covered | Coverage % | Weighted PPG | Weighted useful weeks | PPG range across cohorts | Useful range |');
md.push('|---|---:|---:|---:|---:|---:|---:|---|---|');
for (const x of rookieYear1PooledByRound) md.push(`| ${x.round} | ${x.cohortRows} | ${x.selections.toLocaleString()} | ${x.covered.toLocaleString()} | ${fmt(x.coveragePct, 1)}% | ${fmt(x.weightedMeanPpg, 2)} | ${fmt(x.weightedMeanUsefulWeeks, 2)} | ${x.ppgCohortRange ? fmt(x.ppgCohortRange[0], 2) + '–' + fmt(x.ppgCohortRange[1], 2) : '—'} | ${x.usefulCohortRange ? fmt(x.usefulCohortRange[0], 2) + '–' + fmt(x.usefulCohortRange[1], 2) : '—'} |`);
md.push('');
md.push('**Year-1 by draft class (round 1 vs round 4):**');
md.push('');
md.push('| Draft class | Eligible drafts | Selections (yr1) | Covered (yr1) | Coverage | R1 weighted PPG | R1 useful | R4 weighted PPG | R4 useful |');
md.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|');
for (const y of [2021, 2022, 2023, 2024, 2025]) {
  const obj = rookieYear1ByClass[y];
  const r1 = obj.byRound.find(x => x.round === 1), r4 = obj.byRound.find(x => x.round === 4);
  md.push(`| ${y} | ${obj.eligibleDrafts} | ${obj.selectionsYear1.toLocaleString()} | ${obj.coveredYear1.toLocaleString()} | ${fmt(obj.coveragePct, 1)}% | ${fmt(r1?.weightedMeanPpg, 2)} | ${fmt(r1?.weightedMeanUsefulWeeks, 2)} | ${fmt(r4?.weightedMeanPpg, 2)} | ${fmt(r4?.weightedMeanUsefulWeeks, 2)} |`);
}
md.push('');
md.push('**Outcome-season trajectory (pooled across draft classes with available outcome seasons; weighted by covered selections):**');
md.push('');
md.push('| Year offset | Round | Draft classes represented | Selections | Covered | Coverage | Weighted PPG | Weighted useful weeks |');
md.push('|---|---:|---:|---:|---:|---:|---:|---:|');
for (const x of rookieByOffsetRound) md.push(`| ${x.yearOffset} | ${x.round} | ${[2021, 2022, 2023, 2024, 2025].filter(y => (rookiePpgByClassOffsetRound[y]?.[x.yearOffset] || []).some(rr => rr.round === x.round)).join(', ')} | ${x.selections.toLocaleString()} | ${x.covered.toLocaleString()} | ${fmt(x.coveragePct, 1)}% | ${fmt(x.weightedMeanPpg, 2)} | ${fmt(x.weightedMeanUsefulWeeks, 2)} |`);
md.push('');
md.push('**Interpretation.** Within this selected cohort receipt, earlier rookie rounds show higher selection-weighted PPG and more useful weeks than later rounds in every represented draft class, and round-1 outcomes rise from year 1 to later years. This is a descriptive outcome pattern for selected eligible league drafts, not a draft-strategy recommendation or player-level predictive model. **Limitations:** aggregated cohort rows only (no player-level variance, position breakdown or Wilson intervals); selection occurrences overweight players drafted in many leagues; coverage is 90–97% of eligible selection occurrences in year 1; 2026 has no outcomes; 2024–2025 have shorter windows; useful-week definition depends on league size and positional cutoff; core PPR excludes site bonuses and weeks 15–18 by builder definition.');
md.push('');
md.push('## 5. Trade timing, acquisition efficiency and market calibration');
md.push('');
md.push('**Comparables population.** Deterministic bottom-k sample (max 12 pieces per side, max 2,000 per format per season) of completed Sleeper trades; player-only rows only have published later KTC marks. Initial gap = 200×(A−B)/(A+B) prior-day additive KTC price gap in percentage points; decisive = |initial| > 5 bp (0.05 pp); held/reversed/closed-to-near-even (|future| ≤ 0.05 pp) categories sum to decisive. Mixed player+pick rows have outcomes=null.');
md.push('');
md.push('| Year | Rows | Player-only | Mixed (no outcomes) | Priced player-only | Observed 90d | Observed 365d |');
md.push('|---|---:|---:|---:|---:|---:|---:|');
for (const y of [2024, 2025, 2026, 2027]) {
  const s = comparablesByYear[y];
  md.push(`| ${y} | ${s.rows.toLocaleString()} | ${s.playerOnlyRows.toLocaleString()} | ${s.mixedRows.toLocaleString()} | ${s.pricedPlayerOnly.toLocaleString()} | ${s.horizons['90']?.observed ?? 0} | ${s.horizons['365']?.observed ?? 0} |`);
}
md.push('');
md.push('**Price-gap persistence by season and horizon (Wilson 95% CI on decisive rows):**');
md.push('');
md.push('| Year | Horizon | Observed | Initial near-even | Decisive | Held % (95% CI) | Reversed % (95% CI) | Closed to near-even % |');
md.push('|---|---:|---:|---:|---:|---|---|---|');
for (const row of comparablesByYearHorizon) {
  if (!row.decisive) { md.push(`| ${row.year} | ${row.horizonDays}d | ${row.observed} | ${row.initialNearEven} | 0 | — | — | — |`); continue; }
  md.push(`| ${row.year} | ${row.horizonDays}d | ${row.observed} | ${row.initialNearEven} | ${row.decisive} | ${fmt(row.heldPct, 1)}% [${fmt(row.heldCi?.[0], 1)}–${fmt(row.heldCi?.[1], 1)}] | ${fmt(row.reversedPct, 1)}% [${fmt(row.reversedCi?.[0], 1)}–${fmt(row.reversedCi?.[1], 1)}] | ${fmt(row.closedPct, 1)}% |`);
}
md.push('');
md.push('**Reversal / persistence by initial price-gap band (2024–2026 player-only priced rows):**');
md.push('');
md.push('| Initial gap band | Horizon | Observed | Held % | Reversed % (95% CI) | Closed % |');
md.push('|---|---|---:|---:|---|---:|---:|');
for (const row of comparablesByGapBand) md.push(`| ${row.band} | ${row.horizonDays}d | ${row.observed} | ${fmt(row.heldPct?.pct, 1)}% | ${fmt(row.reversedPct?.pct, 1)}% [${fmt(row.reversedPct?.lowPct, 1)}–${fmt(row.reversedPct?.highPct, 1)}] | ${fmt(row.closedPct?.pct, 1)}% |`);
md.push('');
md.push(`By format (pooled 2024–2026), highest observed 365-day reversal rate: ${comparablesByFormat.filter(x => x.horizonDays === 365 && x.decisive > 0).sort((a, b) => (b.reversedPct || 0) - (a.reversedPct || 0)).slice(0, 3).map(x => `${x.format} ${fmt(x.reversedPct, 1)}% (${x.decisive})`).join(', ')}. Full format/month breakdowns are in JSON; month/format/gap-band comparisons are exploratory and unadjusted.`);
md.push('');
md.push('**Full completed-trade study aggregates (2024–2026 archive scan, not a sample; raw rows absent):**');
md.push('');
md.push(`- Census sums: entries ${censusSum.entries.toLocaleString()}, valid ${censusSum.valid.toLocaleString()} (${fmt(report.sections.fullStudyTiming.census.ratios.validOfEntriesPct, 2)}%), invalid ${censusSum.invalid.toLocaleString()}; priced ${censusSum.priced.toLocaleString()} (${fmt(report.sections.fullStudyTiming.census.ratios.pricedOfValidPct, 2)}% of valid); missing price ${censusSum.missingPrice.toLocaleString()} (${fmt(report.sections.fullStudyTiming.census.ratios.missingPriceOfValidPct, 2)}%); player-only ${censusSum.playerOnly.toLocaleString()}; contains picks ${censusSum.containsPicks.toLocaleString()} (${fmt(report.sections.fullStudyTiming.census.ratios.containsPicksOfValidPct, 2)}% of valid).`);
md.push(`- Relative-timing funnel: packages ${relCounts.packages.toLocaleString()} = missing base ${relCounts.missingBase.toLocaleString()} + missing prior ${relCounts.missingPrior.toLocaleString()} + weak signal ${relCounts.weakSignal.toLocaleString()} + qualified ${relCounts.qualified.toLocaleString()} (${fmt(qualificationRates.total?.pct, 2)}%; entry-level Wilson ${fmt(qualificationRates.total?.lowPct, 2)}–${fmt(qualificationRates.total?.highPct, 2)}). Player-only qualified ${fmt(qualificationRates.playerOnly?.pct, 2)}% vs mixed ${fmt(qualificationRates.mixed?.pct, 2)}% (${fmt(qualificationRates.differencePctPoints, 2)} pp gap); clustering makes these intervals optimistic.`);
md.push('');
md.push('**League-holdout relative-laggard timing rates (descriptive, ties kept in dipWinPct):**');
md.push('');
md.push('| Year | Horizon | Mature | Observed | Maturity % | Wins | Losses | Ties | Dip win % (95% CI) | Decisive win % |');
md.push('|---|---:|---:|---:|---:|---:|---:|---:|---|---:|');
for (const row of holdoutRows) md.push(`| ${row.year} | ${row.horizonDays}d | ${row.mature.toLocaleString()} | ${row.observed.toLocaleString()} | ${fmt(row.maturityPct, 1)}% | ${row.wins.toLocaleString()} | ${row.losses.toLocaleString()} | ${row.ties.toLocaleString()} | ${fmt(row.dipWinPctRecomputed, 2)}% [${fmt(row.dipWinWilson?.lowPct, 2)}–${fmt(row.dipWinWilson?.highPct, 2)}] | ${fmt(row.decisiveWinPct, 2)}% |`);
md.push('');
md.push(`Asset-split holdout summary (weighted across reported years, league-holdout): 7d/30d/90d dip win % for sf playerOnly ${assetTimingSummary.filter(x => x.format === 'sf' && x.shape === 'playerOnly').map(x => `${x.horizonDays}d ${fmt(x.dipWinPct, 1)}% (${x.observed.toLocaleString()})`).join(', ')}; sf mixed ${assetTimingSummary.filter(x => x.format === 'sf' && x.shape === 'mixed' && x.horizonDays <= 90).map(x => `${x.horizonDays}d ${fmt(x.dipWinPct, 1)}% (${x.observed.toLocaleString()})`).join(', ')}. Pooled sf/oneQB player-only and mixed rates are below 50% at 7 and 30 days in every reported year; 2026 90-day coverage is partly immature.`);
md.push('');
md.push('**Team outcome cohorts (aggregate only):**');
md.push('');
md.push('| Horizon | Cohort rows | Sides | Leagues | Before PPG | After PPG | Δ PPG | Δ win rate (pp) | PPG improved % | Win-rate improved % |');
md.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
for (const h of teamHorizons) md.push(`| ${h.horizonWeeks}w | ${h.cohortRows} | ${h.sides.toLocaleString()} | ${h.leagues.toLocaleString()} | ${fmt(h.beforePPG, 2)} | ${fmt(h.afterPPG, 2)} | ${fmt(h.deltaPPG, 2)} | ${fmt(h.deltaWinRatePct, 2)} | ${fmt(h.ppgImprovedPct, 1)}% | ${fmt(h.winRateImprovedPct, 1)}% |`);
md.push('');
md.push(`Coverage funnel (routed trades ${teamOutcomes.coverage.routedTradesScanned.toLocaleString()} → contexts ${teamOutcomes.coverage.tradeContexts.toLocaleString()} → insufficient roster corroboration ${teamOutcomes.coverage.insufficientRosterCorroboration.toLocaleString()} → eligible 2-week ${teamOutcomes.coverage.eligibleTrades2.toLocaleString()} / 4-week ${teamOutcomes.coverage.eligibleTrades4.toLocaleString()}); ${teamOutcomes.suppressed} suppressed cohorts; only season 2026 (built 2026-12-09). **These are observed before/after changes around trades, not causal effects; cohorts overlap and no valid uncertainty interval can be computed from the aggregate receipt.**`);
md.push('');
md.push('**Limitations.** Bottom-k non-random sample; KTC marks not realized returns; mixed rows lack outcomes; 2026/2027 immature; no rejection/offer denominator; multiple exploratory slices; team-outcome rows overlap and lack raw trade/league identifiers; no causal claim.');
md.push('');
md.push('## 6. Competitive construction, management and rebuilding (Gold sample)');
md.push('');
md.push(`**Population.** ${teamSeasons.length} team-seasons across 5 selected Gold/Montana league-seasons (Gold 2026, Gold8 2025/2024, Montana 2025/2024). Verified title seasons: ${titleRecord.verifiedTitles}. Not a representative sample.`);
md.push('');
md.push('**Verified champions and runners-up:**');
md.push('');
md.push('| Season | Role | Team | Teams | Regular points rank | Regular points | Combined record |');
md.push('|---|---|---|---:|---:|---:|---|');
for (const c of championSummary) md.push(`| ${c.seasonKey} | ${c.role} | ${c.team} | ${c.teams} | ${c.regularRank ?? '—'} | ${fmt(c.regularPoints, 2)} | ${c.combinedRecord ? `${c.combinedRecord.wins}-${c.combinedRecord.losses}${c.combinedRecord.ties ? '-' + c.combinedRecord.ties : ''}` : '—'} |`);
md.push('');
md.push(`Champions were top-2 in regular-season points in ${titleRecord.titlesWithRegularRankTop2}/${titleRecord.verifiedTitles} completed seasons and top-3 in ${titleRecord.titlesWithRegularRankTop3}/${titleRecord.verifiedTitles}. n=4: descriptive only.`);
md.push('');
md.push('**Gold 2026 trade activity vs standings (10 teams, 32 reconstructed trades):**');
md.push('');
md.push('| Points rank | Team | Regular points | Combined wins | Trades |');
md.push('|---:|---|---:|---:|---:|');
for (const row of goldTradeActivity) md.push(`| ${row.regularRank} | ${row.team} | ${fmt(row.regularPoints, 2)} | ${row.combinedWins} | ${row.trades} |`);
md.push('');
md.push(`Spearman trade count vs regular points: ρ=${fmt(tradeActivityCorrelation.tradesVsRegularPoints?.rho, 3)} (approximate two-sided permutation p=${fmt(tradeActivityCorrelation.tradesVsRegularPoints?.approximateTwoSidedP, 3)}, n=10); vs combined wins ρ=${fmt(tradeActivityCorrelation.tradesVsCombinedWins?.rho, 3)}. One league-season only; trade count is not quality and confounding is unadjusted.`);
md.push('');
md.push('**Lifecycle franchise aggregates vs regular points (Gold 2026; join handle→rosterId verified for focus team):**');
md.push('');
md.push('| Points rank | Team | Regular points | Trades | Acquisition value | Current holdings value | Preservation % | Draft selections | Starter starts |');
md.push('|---:|---|---:|---:|---:|---:|---:|---:|---:|');
for (const f of franchiseRows) md.push(`| ${f.regularRank} | ${f.team} | ${fmt(f.regularPoints, 2)} | ${f.trades} | ${f.acquisitionValue?.toLocaleString?.() ?? '—'} | ${f.currentHoldingsValue?.toLocaleString?.() ?? '—'} | ${fmt(f.preservationPct, 2)} | ${f.draftSelections ?? '—'} | ${f.starterStarts ?? '—'} |`);
md.push('');
md.push('Spearman correlations with regular points (n=10, exploratory): ' + Object.entries(franchiseCorrelations).map(([k, v]) => `${k} ρ=${fmt(v.rho, 2)} (p≈${fmt(v.approximateTwoSidedP, 3)})`).join('; ') + '.');
md.push('');
md.push('**Manager/team persistence across the two adjacent-season chains:**');
md.push('');
md.push('| Chain | Matched teams by name | Points rank ρ | Rank ρ | Note |');
md.push('|---|---:|---:|---:|---|');
for (const p of persistence) md.push(`| ${p.chain} (${p.from}→${p.to}) | ${p.matchedByTeamName}/${p.teamsFrom}→${p.teamsTo} | ${fmt(p.pointsRankCorrelation?.rho, 3)} | ${fmt(p.rankCorrelation?.rho, 3)} | Tiny sample; team names may persist across manager changes/vacancies. |`);
md.push('');
md.push(`Turnover chains: ${turnoverChains.map(c => `${c.from}→${c.to}: retained ${c.retainedManagers}, new ${c.newManagers}, departed ${c.departedManagers}`).join('; ')}.`);
md.push(`Win-rank vs points-rank gap across ${winPointsRankGap.teamSeasons} team-seasons: mean ${fmt(winPointsRankGap.meanPointsRankMinusWinRank, 2)}, median ${fmt(winPointsRankGap.median, 2)}, SD ${fmt(winPointsRankGap.sd, 2)}, range ${winPointsRankGap.range.join(' to ')}. Largest gaps: ${winPointsRankGap.largestGaps.map(x => `${x.seasonKey} ${x.team} (points rank ${x.pointsRank} vs win rank ${x.combinedWinRank})`).join('; ')}.`);
md.push('');
md.push('**Explicitly not answerable from checked-in data:** championship roster composition (no historical roster/lineup snapshots beyond one focus-team lifecycle case), full playoff participation/roster composition (only finalists/standings), and successful rebuilding timelines (only two adjacent-season turnover chains; older aggregate path rows lack raw inputs). Do not infer causal manager skill from this small sample.');
md.push('');
md.push('## 7. Long-term asset investment performance');
md.push('');
md.push('**Population.** Lifecycle accounting ledgers in `asset-lifecycle-gold.json`: Gold 2026 (one 10-team league), Gold 8-team chain 2024–2025, Montana chain 2023–2025. Verified components only; approximate components (missing dated marks/provenance) excluded from verified totals; lifetime returns are incomplete where opening evidence is missing. Values are dated KTC-based additive marks, not realized profits.');
md.push('');
md.push('| Ledger | Components | Verified | Approx | Verified complete-lifetime / observed-only | Capital introduced | Holding change | Execution | Draft conversion | Release write-offs | Current descendants | Conservation residual | Observed-period return (verified) | Lifetime status |');
md.push('|---|---:|---:|---:|---|---:|---:|---:|---:|---:|---:|---:|---|---|');
for (const l of [goldSummary, ...otherLedgers.map(o => o.ledger)]) {
  const v = l.verified;
  md.push(`| ${l.name} | ${l.coverage.components} | ${l.coverage.verifiedComponents} | ${l.coverage.approximateComponents} | ${v.lifetimeCompleteComponentCount} / ${v.observedPeriodOnlyComponentCount} | ${v.totalCapitalIntroduced?.toLocaleString?.() ?? '—'} | ${v.holdingPeriodAppreciation?.toLocaleString?.() ?? '—'} | ${v.tradeExecutionGainsLosses?.toLocaleString?.() ?? '—'} | ${v.draftConversionImpact?.toLocaleString?.() ?? '—'} | ${v.releaseWriteOffs?.toLocaleString?.() ?? '—'} | ${v.currentDescendantValue?.toLocaleString?.() ?? '—'} | ${v.conservationIdentity.residualComputed?.toLocaleString?.() ?? '—'} | ${fmt(v.observedPeriodNominalReturn, 0)} (${fmt(v.observedPeriodReturnPct, 2)}%) | ${v.lifetimeReturnStatus} |`);
}
md.push('');
md.push(`Gold component distribution (verified ${componentStats.verifiedComponents}; approx ${componentStats.approximateComponents} excluded): observed-period component return % median ${fmt(componentStats.observedPeriodReturnPctDistribution?.median, 2)} (n=${componentStats.observedPeriodReturnPctDistribution?.n}; positive ${componentStats.observedPeriodReturnPctDistribution?.positiveCount}, zero ${componentStats.observedPeriodReturnPctDistribution?.zeroCount}, negative ${componentStats.observedPeriodReturnPctDistribution?.negativeCount}; IQR ${fmt(componentStats.observedPeriodReturnPctDistribution?.p25, 2)} to ${fmt(componentStats.observedPeriodReturnPctDistribution?.p75, 2)}). Complete-lifetime verified components: n=${componentStats.completeLifetimeReturnPctDistribution?.n}, median ${fmt(componentStats.completeLifetimeReturnPctDistribution?.median, 2)}%, positive ${componentStats.completeLifetimeReturnPctDistribution?.positiveCount}.`);
md.push('');
md.push(`Gold franchise market preservation % across ${franchiseMarketSummary.franchises} franchises: median ${fmt(franchiseMarketSummary.preservationPct.median, 2)}%, range ${fmt(franchiseMarketSummary.preservationPct.min, 2)}% to ${fmt(franchiseMarketSummary.preservationPct.max, 2)}%, positive ${franchiseMarketSummary.preservationPct.positiveCount}/${franchiseMarketSummary.preservationPct.n}; priced spells ${franchiseMarketSummary.pricedSpellsTotal}, unpriced spells ${franchiseMarketSummary.unpricedSpellsTotal} (market change is priced-spell only, not complete roster return).`);
md.push('');
md.push(`Accounting identity verified for all three ledgers: original + additional + holding + execution + draft conversion + releases = current descendant value (residual 0 within rounding). Observed-period returns: Gold ${fmt(goldSummary.verified.observedPeriodReturnPct, 2)}%, Gold8 ${fmt(otherLedgers.find(o => o.key === 'gold8_2025_2024')?.ledger.verified.observedPeriodReturnPct, 2)}%, Montana ${fmt(otherLedgers.find(o => o.key === 'montana_2025_2023')?.ledger.verified.observedPeriodReturnPct, 2)}%. Lifetime returns are **withheld/flagged incomplete** in all three receipt totals (reported lifetime subset values exist only for complete components and must not be quoted as complete portfolio returns).`);
md.push('');
md.push(`**Receipt provenance:** asset-lifecycle-research.json hash manifest matches ${alrInventory.length - alrMismatch}/${alrInventory.length} current inventory files (${alrMismatch} mismatches, ${alrMissing} missing). Its dated summary is not re-promoted as new evidence; approximate components (${componentStats.approximateComponents} Gold; ${otherLedgers.map(o => `${o.key} ${o.ledger.approximate.components}/${o.ledger.coverage.components}`).join(', ')}) remain excluded from verified totals without private dated evidence.`);
md.push('');
md.push('**Limitations.** Mark-to-market accounting is not realized profit; acquisition/disposition dates differ; private sealed archives/raw transaction and lineup records/Vault Values are unavailable; custody/issue counts indicate approximate chains; three selected chains are not representative; no causal or forecast claim.');
md.push('');
md.push('## 8. Dated published aggregates, receipt drift and data-quality observations');
md.push('');
md.push('- `findings.json` (updated ' + findings.updated + ') is an older aggregate receipt without raw inputs or producer script in the checked-in data (overpay cohorts, skill correlations across 155,062 owners, strategic path rates, slot-level rookie PPG, timing, longView, predictive accuracy). It is retained as dated published background only and was not independently reproduced or promoted.');
md.push(`- Strategy research receipt built ${researchReceipt.builtAt}: comparable digests match current files = ${receiptDrift.comparableDigestMatches}; rows 2024–2026 receipt ${receiptDrift.receiptRowsTotal} vs current ${receiptDrift.currentRows2024to2026}; mixed rows ${receiptDrift.receiptMixedRowsNoOutcome} vs ${receiptDrift.currentMixedRows2024to2026}; player-only rows ${receiptDrift.receiptPlayerOnlyRows} vs ${receiptDrift.currentPlayerOnlyRows2024to2026}; 90d observed ${receiptDrift.receiptHorizon90Observed} vs ${receiptDrift.currentHorizon90Observed2024to2026}. Digest-gated consumers must not mix the dated receipt with newer rows.`);
md.push('- `relative-timing-summary.json` is an older player-only receipt with a different scope (' + readJson('data/market-history/relative-timing-summary.json').archiveEntries + ' archive entries); it is not interchangeable with the full mixed-package study.');
md.push('- Crawl stats: ' + crawlStats.totals.trades?.toLocaleString() + ' trades across ' + crawlStats.totals.leagueSeasons?.toLocaleString() + ' league-seasons; retained runs ' + crawlRuns.length + '; gap ' + (runGaps[0]?.hours ?? 0) + ' h; discovery sample from KTC-linked seeds/managers. Raw archive is outside Git.');
md.push('- Health summary research fields (' + healthResearch.crawled + ' crawled / ' + healthResearch.priced + ' priced) are a different dated scope from crawl-stats totals; do not combine them into one coverage rate.');
for (const obs of dataQualityObservations) md.push(`- ${obs.id} (${obs.severity}): ${obs.observation}`);
md.push('');
md.push('## 9. Validation and limitations');
md.push('');
md.push(`Internal validation checks: ${report.validation.passed}/${checks.length} passed.`);
for (const c of checks) md.push(`- ${c.ok ? 'PASS' : 'FAIL'} — ${c.name}${c.ok ? '' : ': ' + c.error}`);
md.push('');
md.push('**Blocked evidence (not available in this environment):** raw 8.36M-trade archive and release assets, raw comparable source archive, sealed league-pull shards/private keys, Cloudflare/D1 logs, Vault Values repository. Questions requiring those inputs remain explicit gaps rather than fabricated findings.');
md.push('');
md.push('**Epistemic classification.** All computed results in this report are descriptive or retrospective observations from selected/checked-in artifacts. No counterfactual causal effect and no validated predictive model is claimed. Where the report mentions older published claims, they are dated aggregates without raw inputs and are not treated as validated evidence.');
md.push('');
const markdown = md.join('\n').replace(/\n+$/, '') + '\n';
fs.mkdirSync(OUTDIR, { recursive: true });
fs.writeFileSync(OUT_JSON, JSON.stringify(report, null, 2) + '\n');
fs.writeFileSync(OUT_MD, markdown);
console.log(`Historical research receipts written: ${path.relative(ROOT, OUT_JSON)}, ${path.relative(ROOT, OUT_MD)}`);
console.log(`Validation: ${report.validation.passed}/${checks.length} checks passed`);
console.log(JSON.stringify({
  aging: { phRows: phRows.length, weeklyRows: weeklyRows.length, peaks: Object.fromEntries(['QB', 'RB', 'WR', 'TE'].map(p => [p, { ph: phAging[p].peakAge, weekly: weeklyAging[p].peakAge }])) },
  rookie: { year1Pooled: rookieYear1PooledByRound.map(x => ({ round: x.round, ppg: x.weightedMeanPpg, useful: x.weightedMeanUsefulWeeks, coveragePct: x.coveragePct })) },
  comparables: { rows: compRows.length, horizon90: comparablesOverall.horizons['90'], horizon365: comparablesOverall.horizons['365'] },
  fullStudy: { census: censusSum, qualifiedPct: qualificationRates.total?.pct },
  gold: { teamSeasons: teamSeasons.length, titles: titleRecord.verifiedTitles, tradeRho: tradeActivityCorrelation.tradesVsRegularPoints?.rho },
  ledgers: [goldSummary, ...otherLedgers.map(o => o.ledger)].map(l => ({ name: l.name, verified: l.verified.components, total: l.coverage.components, observedReturnPct: l.verified.observedPeriodReturnPct }))
}, null, 2));
if (failedChecks.length) {
  console.error('FAILED CHECKS:\n' + failedChecks.map(c => `${c.name}: ${c.error}`).join('\n'));
  process.exit(1);
}
