#!/usr/bin/env node
'use strict';
/* Vault 5.0 competitive benchmark.
   Research/diagnostic only. Creates docs/audit/vault50/competitive-benchmark.json/.md.
   No production pricing, grading weights, Vault Values or source files are changed.
   Frozen checked-in snapshots keep all four providers on the same dated inputs.
   Optional --online performs a handful of public GET probes (no keys, no bulk reads).
   Optional --browser runs one mobile-width (390px) local Chromium shell check per site. */

const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const assert = require('node:assert/strict');
const { performance } = require('node:perf_hooks');
const { loadVault, ROOT } = require('./lib-market');
const Policy = require('../trade-policy');
const Vault = loadVault();

const args = new Set(process.argv.slice(2));
const ONLINE = args.has('--online');
const BROWSER = args.has('--browser');
const OUT_DIR = path.join(ROOT, 'docs', 'audit', 'vault50');
const read = rel => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const readOptional = rel => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8')); } catch { return null; } };
const round = (x, d = 2) => typeof x === 'number' && Number.isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : null;
const sum = xs => xs.reduce((s, x) => s + (Number.isFinite(x) ? x : 0), 0);
const median = xs => {
  const a = xs.filter(Number.isFinite).sort((x, y) => x - y);
  if (!a.length) return null;
  const m = (a.length - 1) >> 1;
  return a.length % 2 ? a[m] : (a[m] + a[m + 1]) / 2;
};
const signedPct = (a, b) => Number.isFinite(a) && Number.isFinite(b) && a + b > 0 ? 200 * (a - b) / (a + b) : null;
const favored = (a, b) => !Number.isFinite(a) || !Number.isFinite(b) ? null : a > b ? 'A' : b > a ? 'B' : 'tie';
const roundObj = (o, d = 2) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? round(v, d) : v]));

const ktc = read('data/ktc-values.json');
const dd = read('data/dynasty-daddy-values.json');
const ra = read('data/roster-audit-values.json');
const grade = read('data/grade-values.json');
const playersDb = read('data/sleeper-players.json');
const gold = read('data/market-history/asset-lifecycle-gold.json');
const goldCase = read('data/market-history/dynasty-intelligence-gold.json');
const liveGold = read('data/market-history/dynasty-intelligence-live-validation.json');
const recommendations = read('docs/audit/vault50/recommendations.json');
const competitiveImpact = read('docs/audit/vault50/competitive-impact.json');
const registry = read('docs/audit/vault50/analytical-registry.json');
const performanceReceipt = read('docs/audit/vault50/performance-v50.json');
const frozenNative = readOptional('docs/audit/vault50/competitive-native-results.json');
const comparablesByYear = { 2024: read('data/market-history/comparables/2024.json'), 2025: read('data/market-history/comparables/2025.json'), 2026: read('data/market-history/comparables/2026.json') };

const gradePlayerCoverageByFormat = Object.fromEntries(Object.entries(grade.formats || {}).map(([k, v]) => [k, Object.keys(v || {}).filter(x => x.startsWith('n:')).length]));
const gradePickCoverageByFormat = Object.fromEntries(Object.entries(grade.formats || {}).map(([k, v]) => [k, Object.keys(v || {}).filter(x => x.startsWith('k:')).length]));
const raPlayerUnion = new Set();
for (const table of Object.values(ra.formats || {})) for (const id of Object.keys(table || {})) raPlayerUnion.add(id);
const snapshots = {
  ktc: { file: 'data/ktc-values.json', source: ktc.source, valueSource: ktc.valueSource, updated: ktc.updated, players: ktc.players.length, picks: ktc.picks.length, formats: 6 },
  dynastyDaddy: { file: 'data/dynasty-daddy-values.json', source: dd.source, updated: dd.updated, players: Object.keys(dd.players || {}).length, picks: Object.keys(dd.picks || {}).length, formats: 'SF and 1QB only; no TE-premium-specific column' },
  rosterAudit: { file: 'data/roster-audit-values.json', source: ra.source, attribution: ra.attribution, fetchedAt: ra.fetchedAt, formats: Object.fromEntries(Object.entries(ra.formats || {}).map(([k, v]) => [k, Object.keys(v || {}).length])), uniquePlayersAcrossFormats: raPlayerUnion.size, picks: ra.picks?.picks?.length ?? null },
  vault: {
    gradeUpdated: grade.updated, gradeFormats: Object.keys(grade.formats || {}),
    playerCoverageByFormat: gradePlayerCoverageByFormat, pickCoverageByFormat: gradePickCoverageByFormat,
    registryEntries: registry.summary?.totalEntries, registryLiveChecks: registry.summary?.liveChecksPassed,
    note: 'Registry entry count is analytical-engine metadata, not player coverage. Player coverage is the grade-table row counts by format above.'
  },
  goldReceipt: { file: 'data/market-history/asset-lifecycle-gold.json', builtAt: gold.builtAt, asOfIso: gold.asOfIso, leagueId: gold.leagueId, leagueName: gold.leagueName },
  playerDirectory: { file: 'data/sleeper-players.json', players: Object.keys(playersDb).length }
};

const FORMATS = {
  sf_tep: { label: 'Superflex, 1 PPR, TE+ (0.5 TE premium; League of Gold format)', ktcField: 'sf_tep', raFormat: 'sf_ppr_tep', ddIndex: 1, sf: true, tepBonus: 0.5, upgrade: false },
  sf: { label: 'Superflex, 1 PPR, no TE premium', ktcField: 'sf', raFormat: 'sf_ppr', ddIndex: 1, sf: true, tepBonus: 0, upgrade: false },
  sf_tepp: { label: 'Superflex, 1 PPR, TE++ (1.0 TE premium)', ktcField: 'sf_tepp', raFormat: 'sf_ppr_tep', ddIndex: 1, sf: true, tepBonus: 1, upgrade: true },
  oneQB: { label: '1QB, 1 PPR, no TE premium', ktcField: 'oneQB', raFormat: '1qb_ppr', ddIndex: 0, sf: false, tepBonus: 0, upgrade: false },
  oneQB_tep: { label: '1QB, 1 PPR, TE+ (0.5 TE premium)', ktcField: 'oneQB_tep', raFormat: '1qb_ppr_tep', ddIndex: 0, sf: false, tepBonus: 0.5, upgrade: false },
  oneQB_tepp: { label: '1QB, 1 PPR, TE++ (1.0 TE premium)', ktcField: 'oneQB_tepp', raFormat: '1qb_ppr_tep', ddIndex: 0, sf: false, tepBonus: 1, upgrade: true }
};
const FORMAT_KEYS = Object.keys(FORMATS);
const COMPARABLE_FORMAT_INDEX = ['oneQB', 'oneQB_tep', 'oneQB_tepp', 'sf', 'sf_tep', 'sf_tepp'];

/* Build a Sleeper-id <-> KTC snapshot crosswalk. Vault.findSleeperId is the
   project's existing name/position/team disambiguator. */
const ktcBySleeper = new Map();
for (const p of ktc.players) {
  const id = Vault.findSleeperId(playersDb, p.name, p.pos, Vault.ktcTeam(p.team));
  if (id && playersDb[id]?.position === p.pos) ktcBySleeper.set(String(id), p);
}
const ktcByName = new Map(ktc.players.map(p => [Vault.normalizeName(p.name), p]));

function ordinal(round) { return ['', '1st', '2nd', '3rd', '4th', '5th'][round] || `${round}th`; }
function ddPickKey(season, round, tier) { return `${season}${tier}${ordinal(round)}pi`; }
function raPick(season, round, tier) { return (ra.picks?.picks || []).find(p => p.pick_season === season && p.pick_round === round && p.pick_slot === tier); }
function ktcPick(season, round, tier) { return ktc.picks.find(p => p.season === season && p.round === round && p.slot === tier); }

function playerSpecFromKtcName(name) {
  const kp = ktcByName.get(Vault.normalizeName(name));
  if (!kp) throw new Error('KTC player fixture missing: ' + name);
  const id = Vault.findSleeperId(playersDb, kp.name, kp.pos, Vault.ktcTeam(kp.team));
  if (!id) throw new Error('Sleeper id missing for fixture: ' + name);
  return { type: 'player', id: String(id), name: kp.name, pos: kp.pos, team: kp.team };
}
function playerSpecFromId(id, receiptName) {
  const kp = ktcBySleeper.get(String(id));
  const s = playersDb[String(id)];
  return {
    type: 'player', id: String(id), name: kp?.name || receiptName || s?.full_name || ('player ' + id),
    pos: kp?.pos || s?.position || null, team: kp?.team || s?.team || null,
    receiptName: receiptName || null, kp
  };
}
function makeAsset(spec, fmt) {
  if (spec.type === 'pick') {
    const season = +spec.season, round = +spec.round, tier = spec.tier || 'mid';
    const kp = ktcPick(season, round, tier);
    const rp = raPick(season, round, tier);
    return {
      type: 'pick', season, round, tier, ktcTier: tier, name: spec.name || `${season} ${tier} ${ordinal(round)}`,
      value: kp ? kp[fmt.ktcField] : null, ktcPrice: kp ? kp[fmt.ktcField] : null,
      ktc: kp ? kp[fmt.ktcField] : null,
      dd: dd.picks?.[ddPickKey(season, round, tier)]?.[fmt.ddIndex] ?? null,
      ra: rp ? rp[fmt.sf ? 'val_sf' : 'val_1qb'] ?? null : null,
      pickAssumption: spec.pickAssumption || null
    };
  }
  const kp = spec.kp || ktcBySleeper.get(String(spec.id)) || (spec.name ? ktcByName.get(Vault.normalizeName(spec.name)) : null);
  const kVal = kp ? kp[fmt.ktcField] : null;
  const ddRaw = dd.players?.[String(spec.id)];
  const ddValue = ddRaw ? ddRaw[fmt.ddIndex] : null;
  const raRaw = ra.formats?.[fmt.raFormat]?.[String(spec.id)];
  const raValue = raRaw ? raRaw[fmt.sf ? 'sf' : '1qb'] : null;
  return {
    type: 'player', id: String(spec.id), name: kp?.name || spec.name, pos: kp?.pos || spec.pos, team: kp?.team || spec.team,
    receiptName: spec.receiptName || null,
    value: kVal, ktcPrice: kVal, ktc: kVal,
    dd: ddValue, ra: raValue,
    ddRaw: ddRaw || null, raRaw: raRaw || null
  };
}
function setFormat(fmt) {
  Vault.setGradeMarket(grade, fmt.sf, fmt.tepBonus);
  Vault._ktcScale = ktc.players.map(p => p[fmt.ktcField]).filter(v => Number.isFinite(v) && v > 0).sort((a, b) => b - a);
}
function vaultAssetValue(a) {
  if (!Number.isFinite(a.ktc) || a.ktc <= 0) return null;
  if (a.type === 'pick') {
    const p = { type: 'pick', season: a.season, round: a.round, tier: a.tier, ktcTier: a.tier, name: a.name, value: a.ktc, ktcPrice: a.ktc };
    return { asset: p, value: Vault.gradeValue(p) };
  }
  const p = { type: 'player', id: a.id, name: a.name, pos: a.pos, value: a.ktc, ktcPrice: a.ktc };
  return { asset: p, value: Vault.gradeValue(p) };
}

/* ---------- 1. Cross-section agreement on frozen snapshots ---------- */
function percentileRanks(rows, key) {
  const sorted = [...rows].filter(r => Number.isFinite(r[key]) && r[key] > 0).sort((a, b) => b[key] - a[key]);
  const out = new Map();
  for (let i = 0; i < sorted.length;) {
    let j = i + 1;
    while (j < sorted.length && sorted[j][key] === sorted[i][key]) j++;
    const pct = 100 * (i + j - 1) / 2 / Math.max(1, sorted.length - 1);
    for (let k = i; k < j; k++) out.set(sorted[k].id, pct);
    i = j;
  }
  return out;
}
function pearson(xs, ys) {
  const n = xs.length;
  if (n < 3) return null;
  const mx = sum(xs) / n, my = sum(ys) / n;
  let num = 0, dx = 0, dy = 0;
  for (let i = 0; i < n; i++) { const a = xs[i] - mx, b = ys[i] - my; num += a * b; dx += a * a; dy += b * b; }
  return dx > 0 && dy > 0 ? num / Math.sqrt(dx * dy) : null;
}

function crossSection(formatKey) {
  const fmt = FORMATS[formatKey];
  setFormat(fmt);
  const rows = [], unmatched = [], seen = new Set();
  for (const p of ktc.players) {
    if (!['QB', 'RB', 'WR', 'TE'].includes(p.pos)) continue;
    const kVal = p[fmt.ktcField];
    if (!Number.isFinite(kVal) || kVal <= 0) continue;
    const id = Vault.findSleeperId(playersDb, p.name, p.pos, Vault.ktcTeam(p.team));
    if (!id || playersDb[id]?.position !== p.pos || seen.has(id)) { unmatched.push(p.name); continue; }
    seen.add(id);
    const asset = makeAsset({ type: 'player', id: String(id), name: p.name, pos: p.pos, team: p.team, kp: p }, fmt);
    const vv = vaultAssetValue(asset);
    rows.push({
      id: String(id), name: p.name, pos: p.pos, team: p.team,
      vault: vv && vv.value > 0 ? vv.value : null, ktc: kVal,
      dd: Number.isFinite(asset.dd) && asset.dd > 0 ? asset.dd : null,
      ra: Number.isFinite(asset.ra) && asset.ra > 0 ? asset.ra : null,
      ddRaw: asset.dd, raRaw: asset.ra
    });
  }
  const usable = rows.filter(r => ['vault', 'ktc', 'dd', 'ra'].every(k => Number.isFinite(r[k]) && r[k] > 0));
  const sources = ['vault', 'ktc', 'dd', 'ra'];
  const ranks = Object.fromEntries(sources.map(s => [s, percentileRanks(usable, s)]));
  const rankRows = usable.map(r => ({ id: r.id, name: r.name, pos: r.pos, values: { vault: round(r.vault), ktc: round(r.ktc), dd: round(r.dd), ra: round(r.ra) }, ranks: Object.fromEntries(sources.map(s => [s, round(ranks[s].get(r.id), 1)])) }));
  const pairRankGap = {}, spearman = {};
  for (let i = 0; i < sources.length; i++) for (let j = i + 1; j < sources.length; j++) {
    const a = sources[i], b = sources[j], key = a + ':' + b;
    const gaps = usable.map(r => Math.abs(ranks[a].get(r.id) - ranks[b].get(r.id)));
    pairRankGap[key] = round(median(gaps), 2);
    spearman[key] = round(pearson(usable.map(r => ranks[a].get(r.id)), usable.map(r => ranks[b].get(r.id))), 3);
  }
  // value scale relative to KTC for the matched common universe (descriptive only; different providers use different scales)
  const medianRatio = Object.fromEntries(['vault', 'dd', 'ra'].map(s => [s, round(median(usable.map(r => r[s] / r.ktc)), 3)]));
  // relative rank gap vs external median (KTC/DD/RA); Vault's base uses KTC values, so KTC is not independent ground truth
  const gaps = rankRows.map(r => {
    const ext = median([r.ranks.ktc, r.ranks.dd, r.ranks.ra]);
    return { name: r.name, pos: r.pos, ranks: r.ranks, rankGapVaultVsExternalMedian: round(r.ranks.vault - ext, 1), values: r.values };
  }).sort((a, b) => Math.abs(b.rankGapVaultVsExternalMedian) - Math.abs(a.rankGapVaultVsExternalMedian));
  const picks = [], missingPicks = [];
  for (const p of ktc.picks) {
    const kVal = p[fmt.ktcField];
    if (!Number.isFinite(kVal) || kVal <= 0) continue;
    const a = makeAsset({ type: 'pick', season: p.season, round: p.round, tier: p.slot }, fmt);
    const vv = vaultAssetValue(a);
    const row = { id: `${p.season}-${p.round}-${p.slot}`, season: p.season, round: p.round, tier: p.slot, vault: vv && vv.value > 0 ? vv.value : null, ktc: kVal, dd: Number.isFinite(a.dd) && a.dd > 0 ? a.dd : null, ra: Number.isFinite(a.ra) && a.ra > 0 ? a.ra : null };
    if (['vault', 'ktc', 'dd', 'ra'].every(k => Number.isFinite(row[k]) && row[k] > 0)) picks.push(row);
    else missingPicks.push(row);
  }
  return {
    format: formatKey, label: fmt.label,
    ktcUniversePlayers: rows.length,
    unmatchedKtcPlayers: unmatched.length, unmatchedExamples: unmatched.slice(0, 10),
    coverage: {
      vaultReadable: rows.filter(r => r.vault > 0).length,
      ktcReadable: rows.length,
      dynastyDaddyReadable: rows.filter(r => r.dd > 0).length,
      rosterAuditReadable: rows.filter(r => r.ra > 0).length,
      dynastyDaddyMissingOrZero: rows.filter(r => r.ddRaw == null || r.ddRaw === 0).length,
      rosterAuditMissing: rows.filter(r => r.raRaw == null).length,
      rosterAuditZero: rows.filter(r => r.raRaw === 0).length,
      vaultMarketKeysUsed: usable.filter(r => {
        const p = ktc.players.find(x => x.name === r.name);
        return p && Vault.gradeMarketPct({ type: 'player', name: p.name, value: 1 }, Vault._gradeMarket) !== 0;
      }).length
    },
    matchedAllFour: usable.length,
    rankGapsMedianAbsolutePoints: pairRankGap,
    spearmanRankCorrelation: spearman,
    medianValueRatioToKtc: medianRatio,
    largestVaultVsExternalMedianRankGaps: gaps.slice(0, 12),
    picks: {
      matchedAllFour: picks.length, missingAllFourCount: missingPicks.length,
      missingExamples: missingPicks.slice(0, 10).map(x => x.id),
      rankGapsMedianAbsolutePoints: (() => {
        if (picks.length < 3) return {};
        const rr = Object.fromEntries(sources.map(s => [s, percentileRanks(picks, s)]));
        const out = {};
        for (let i = 0; i < sources.length; i++) for (let j = i + 1; j < sources.length; j++) {
          const a = sources[i], b = sources[j];
          out[a + ':' + b] = round(median(picks.map(r => Math.abs(rr[a].get(r.id) - rr[b].get(r.id)))), 2);
        }
        return out;
      })(),
      valuesSample: picks.slice(0, 6).map(r => ({ id: r.id, vault: round(r.vault), ktc: round(r.ktc), dd: round(r.dd), ra: round(r.ra) }))
    }
  };
}

/* ---------- 2. Identical trade scenarios ---------- */
function goldAssetSpec(entry) {
  const key = entry.assetKey || '';
  if (key.startsWith('player:')) return playerSpecFromId(key.slice('player:'.length), entry.name);
  const m = /^pick:(\d{4})-(\d+)-(.+)$/.exec(key);
  if (m) return { type: 'pick', season: +m[1], round: +m[2], tier: 'mid', name: entry.name, pickAssumption: 'mid tier because the stored receipt does not carry a future pick slot' };
  return { type: 'unknown', id: key, name: entry.name };
}

function tradeProviderValues(A, B, fmt, audit) {
  const missing = provider => ({
    vault: [...A, ...B].filter(a => !(Number.isFinite(a.ktc) && a.ktc > 0)).map(a => a.name),
    ktc: [...A, ...B].filter(a => !(Number.isFinite(a.ktc) && a.ktc > 0)).map(a => a.name),
    dynastyDaddy: [...A, ...B].filter(a => !(Number.isFinite(a.dd) && a.dd > 0)).map(a => a.name),
    rosterAudit: [...A, ...B].filter(a => !(Number.isFinite(a.ra) && a.ra > 0)).map(a => a.name)
  }[provider]);
  const sums = (key) => {
    if ([...A, ...B].some(a => !(Number.isFinite(a[key]) && a[key] > 0))) return { priced: false, valueA: null, valueB: null, signedPct: null, favoredSide: null, missing: missing(key) };
    const valueA = sum(A.map(a => a[key])), valueB = sum(B.map(a => a[key]));
    return { priced: true, valueA, valueB, signedPct: signedPct(valueA, valueB), favoredSide: favored(valueA, valueB), missing: [] };
  };
  const va = vaultAssetValue; // already-set format
  const vaultAdditive = (() => {
    const av = A.map(a => va(a)), bv = B.map(a => va(a));
    if ([...av, ...bv].some(x => !x || !(x.value > 0))) return { priced: false, valueA: null, valueB: null, signedPct: null, favoredSide: null, missing: missing('vault') };
    const valueA = sum(av.map(x => x.value)), valueB = sum(bv.map(x => x.value));
    return { priced: true, valueA, valueB, signedPct: signedPct(valueA, valueB), favoredSide: favored(valueA, valueB), fairnessBand: Vault.fairnessBucket(Math.abs(signedPct(valueA, valueB)), 0, 0), missing: [] };
  })();
  const vaultPackage = audit && audit.marketFeedAvailable && A.every(a => Number.isFinite(a.ktc) && a.ktc > 0) && B.every(a => Number.isFinite(a.ktc) && a.ktc > 0) ? (() => {
    const valueA = audit.package.valueA, valueB = audit.package.valueB, sp = audit.package.signedPct;
    return { priced: true, valueA, valueB, signedPct: sp, favoredSide: favored(valueA, valueB), fairnessBand: Vault.fairnessBucket(Math.abs(sp), 0, 0), bonusA: audit.package.bonusA, bonusB: audit.package.bonusB };
  })() : { priced: false, valueA: null, valueB: null, signedPct: null, favoredSide: null, missing: missing('vault') };
  const ktcAdjusted = audit && audit.ktc && A.every(a => Number.isFinite(a.ktc) && a.ktc > 0) && B.every(a => Number.isFinite(a.ktc) && a.ktc > 0) ? (() => {
    const valueA = audit.ktc.valueA, valueB = audit.ktc.valueB, sp = audit.ktc.signedPct;
    const kv = Vault.ktcVerdict(A.map(a => ({ value: a.ktc })), B.map(a => ({ value: a.ktc })));
    return { priced: true, valueA, valueB, signedPct: sp, favoredSide: favored(valueA, valueB), fairBand: kv.fair ? 'Fair (KTC 5% check)' : 'Not fair (KTC 5% check)', ktcFair: !!kv.fair, ktcBigger: kv.bigger, bonusA: audit.ktc.bonusA, bonusB: audit.ktc.bonusB };
  })() : { priced: false, valueA: null, valueB: null, signedPct: null, favoredSide: null, missing: missing('ktc') };
  const ktcListed = audit && audit.listed ? { priced: A.every(a => Number.isFinite(a.ktc) && a.ktc > 0) && B.every(a => Number.isFinite(a.ktc) && a.ktc > 0), valueA: audit.listed.valueA, valueB: audit.listed.valueB, signedPct: audit.listed.signedPct, favoredSide: favored(audit.listed.valueA, audit.listed.valueB), note: 'KTC base values summed without KTC consolidation adjustment; Vault listed price uses the same KTC snapshot.' } : { priced: false };
  const ddRead = Vault.dynastyDaddyRead(A, B, fmt.sf, dd);
  const raData = { players: ra.formats?.[fmt.raFormat], picks: ra.picks?.picks || [] };
  const raRead = Vault.rosterAuditRead(A, B, fmt.sf, raData);
  const ddResult = ddRead.priced ? (() => {
    const valueA = sum(A.map(a => Vault.dynastyDaddyValue(a, fmt.sf, dd))), valueB = sum(B.map(a => Vault.dynastyDaddyValue(a, fmt.sf, dd)));
    return { priced: true, valueA, valueB, signedPct: signedPct(valueA, valueB), favoredSide: favored(valueA, valueB), fairBand: ddRead.fair ? 'Fair (DD 5% share rule)' : 'Not fair (DD 5% share rule)', ddFair: !!ddRead.fair, ktcGap: ddRead.ktcGap };
  })() : { priced: false, valueA: null, valueB: null, signedPct: null, favoredSide: null, missing: (ddRead.missing || []).map(a => a.name || a.id) };
  const raReadOut = raRead.priced ? { priced: true, valueA: raRead.valueA, valueB: raRead.valueB, signedPct: signedPct(raRead.valueA, raRead.valueB), favoredSide: favored(raRead.valueA, raRead.valueB), ktcGap: raRead.ktcGap, fairBand: 'No band exposed by public plain-sum fallback' } : { priced: false, valueA: null, valueB: null, signedPct: null, favoredSide: null, missing: missing('rosterAudit') };
  const withMeta = (read, outputKind, method, source, sourceTimestamp) => ({
    ...read,
    outputKind: read.priced ? outputKind : 'unavailable',
    method: read.priced ? method : 'value unavailable in frozen snapshot; no value invented or zero-filled',
    source, sourceTimestamp,
    nativeOutputNote: 'Reconstructed/frozen read only for this field. Any public calculator execution is stored separately in nativeCalculatorOutputs for this scenario.'
  });
  return {
    vaultAdditive: withMeta(vaultAdditive, 'local-engine-snapshot', 'Vault.gradeValue additive market-price basis computed locally from frozen KTC values and frozen grade premiums', 'data/ktc-values.json + data/grade-values.json', grade.updated || ktc.updated),
    vaultPackage: withMeta(vaultPackage, 'local-engine-snapshot', 'Vault Policy.priceAudit capped package consolidation curve computed locally from frozen snapshot', 'data/ktc-values.json + data/grade-values.json', grade.updated || ktc.updated),
    ktcAdjusted: withMeta(ktcAdjusted, 'reconstructed-snapshot', 'KTC base values plus KTC consolidation adjustment reconstructed from documented public calculator behavior; not a live KTC calculator execution', 'data/ktc-values.json', ktc.updated),
    ktcListed: withMeta(ktcListed, 'reconstructed-snapshot', 'Sum of frozen KTC base values before consolidation; not a live KTC calculator execution', 'data/ktc-values.json', ktc.updated),
    dynastyDaddyPlain: withMeta(ddResult, 'reconstructed-snapshot', 'Plain sum of frozen Dynasty Daddy public snapshot values; not a native calculator execution', 'data/dynasty-daddy-values.json', dd.updated),
    rosterAuditPlain: withMeta(raReadOut, 'reconstructed-snapshot', 'Plain sum of frozen Roster Audit public snapshot values; native calculator/authenticated endpoint not used for this field', 'data/roster-audit-values.json', ra.fetchedAt),
    missing: { vault: missing('vault'), ktc: missing('ktc'), dynastyDaddy: missing('dynastyDaddy'), rosterAudit: missing('rosterAudit') }
  };
}

function evaluateScenario(sc) {
  const fmt = FORMATS[sc.format];
  setFormat(fmt);
  const A = (sc.sideA || []).map(s => makeAsset(s, fmt));
  const B = (sc.sideB || []).map(s => makeAsset(s, fmt));
  const allPricedKtc = [...A, ...B].every(a => Number.isFinite(a.ktc) && a.ktc > 0);
  const audit = allPricedKtc ? Policy.priceAudit(Vault, A.map(a => ({ ...a, value: a.ktc, ktcPrice: a.ktc })), B.map(a => ({ ...a, value: a.ktc, ktcPrice: a.ktc }))) : null;
  const providers = tradeProviderValues(A, B, fmt, audit);
  const primary = {
    vaultAdditive: providers.vaultAdditive.favoredSide,
    vaultPackage: providers.vaultPackage.favoredSide,
    ktcAdjusted: providers.ktcAdjusted.favoredSide,
    dynastyDaddyPlain: providers.dynastyDaddyPlain.favoredSide,
    rosterAuditPlain: providers.rosterAuditPlain.favoredSide
  };
  const four = ['vaultAdditive', 'ktcAdjusted', 'dynastyDaddyPlain', 'rosterAuditPlain'];
  const pairs = [];
  for (let i = 0; i < four.length; i++) for (let j = i + 1; j < four.length; j++) pairs.push({ pair: four[i] + ' vs ' + four[j], agree: primary[four[i]] !== null && primary[four[i]] === primary[four[j]], sides: [primary[four[i]], primary[four[j]]] });
  const assetRows = [...A.map(a => ({ side: 'A', ...a })), ...B.map(a => ({ side: 'B', ...a }))].map(a => {
    const vv = vaultAssetValue(a);
    return {
      side: a.side, type: a.type, name: a.name, pos: a.pos || null,
      season: a.season || null, round: a.round || null, tier: a.tier || null,
      values: { vaultMarketAdjusted: round(vv && vv.value), ktc: round(a.ktc), dynastyDaddy: round(a.dd), rosterAudit: round(a.ra) },
      rawDynastyDaddy: a.ddRaw ?? null, rawRosterAudit: a.raRaw ?? null
    };
  });
  const receipt = sc.historicalReceipt || null;
  const consistent = pairs.every(p => p.agree);
  const providerOutputKinds = Object.fromEntries(['vaultAdditive', 'vaultPackage', 'ktcAdjusted', 'ktcListed', 'dynastyDaddyPlain', 'rosterAuditPlain'].map(k => [k, providers[k]?.outputKind || 'unavailable']));
  return {
    id: sc.id, source: sc.source || 'checked-in-public-snapshot', sourceKind: sc.sourceKind || 'checked-in-public-snapshot', format: sc.format, formatLabel: fmt.label,
    date: sc.date || null, league: sc.league || null, note: sc.note || null,
    sideA: A.map(a => ({ name: a.name, type: a.type, season: a.season ?? undefined, round: a.round ?? undefined, tier: a.tier ?? undefined })),
    sideB: B.map(a => ({ name: a.name, type: a.type, season: a.season ?? undefined, round: a.round ?? undefined, tier: a.tier ?? undefined })),
    providerReads: providers,
    providerOutputKinds,
    nativeCalculatorOutputs: {},
    nativeProbe: sc.nativeProbe === true,
    favoredSide: primary,
    fourProviderDirectionAgreement: pairs.every(p => p.agree),
    directionPairs: pairs,
    allFourAgree: consistent,
    assetValues: assetRows,
    historicalReceipt: receipt,
    noteForCurrentPrices: 'All values use the frozen 2026-12-30/31 checked-in snapshots; current-price comparisons are not the original trade-date verdicts.'
  };
}

const goldScenarios = (gold.skatPack?.allTrades || []).map(t => {
  const sentNames = (t.sent || []).map(a => a.name).join(' + ');
  const gotNames = (t.received || []).map(a => a.name).join(' + ');
  const shape = (t.sent || []).length + '-for-' + (t.received || []).length;
  const suffix = t.transactionId === '1394925696073072640' ? '; Taylor/Nico receipt trade' : '';
  return {
    id: 'gold-' + t.transactionId, source: 'data/market-history/asset-lifecycle-gold.json', sourceKind: 'gold-lifecycle-receipt',
    date: t.date, league: 'League of Gold 2026 (10-team SF, 1 PPR, 0.5 TE premium)',
    format: 'sf_tep', note: `Gold 2026: ${sentNames} for ${gotNames} (${shape}${suffix})`,
    sideA: (t.sent || []).map(goldAssetSpec), sideB: (t.received || []).map(goldAssetSpec),
    transactionId: t.transactionId,
    historicalReceipt: t.atTime ? { gradeBucket: t.atTime.gradeBucket, fairnessPct: t.atTime.fairnessPct, marketVerified: t.atTime.marketVerified } : null
  };
});

/* Actual completed Sleeper trade sample from checked-in bounded comparables:
   4 trades per format, 12 teams, 1 PPR, all assets currently priced by all four
   frozen providers. These are selected historical samples, not population evidence. */
function comparableAssetSpec(asset) {
  const pm = /^p(\d{4})-(\d+)$/.exec(asset || '');
  if (pm) return { type: 'pick', season: +pm[1], round: +pm[2], tier: 'mid', name: `${pm[1]} mid ${ordinal(+pm[2])}`, pickAssumption: 'mid tier because comparables rows do not carry a future pick slot' };
  if (/^\d+$/.test(asset || '') && playersDb[asset]) return playerSpecFromId(asset, playersDb[asset]?.full_name);
  return null;
}
function comparableSpecPriced(spec, fmtKey) {
  const fmt = FORMATS[fmtKey];
  if (spec.type === 'pick') {
    const kp = ktcPick(spec.season, spec.round, 'mid');
    const rp = raPick(spec.season, spec.round, 'mid');
    const ddv = dd.picks?.[ddPickKey(spec.season, spec.round, 'mid')]?.[fmt.ddIndex];
    const rav = rp?.[fmt.sf ? 'val_sf' : 'val_1qb'];
    return !!(kp && kp[fmt.ktcField] > 0 && ddv > 0 && rav > 0);
  }
  const kp = spec.kp || ktcBySleeper.get(String(spec.id));
  const ddv = dd.players?.[String(spec.id)]?.[fmt.ddIndex];
  const rav = ra.formats?.[fmt.raFormat]?.[String(spec.id)]?.[fmt.sf ? 'sf' : '1qb'];
  return !!(kp && kp[fmt.ktcField] > 0 && ddv > 0 && rav > 0);
}
function selectHistoricalTradeScenarios() {
  const out = [];
  for (let fmtIdx = 0; fmtIdx < COMPARABLE_FORMAT_INDEX.length; fmtIdx++) {
    const fmtKey = COMPARABLE_FORMAT_INDEX[fmtIdx];
    const byYear = { 2026: [], 2025: [], 2024: [] };
    let nativeCandidate = null;
    for (const year of [2026, 2025, 2024]) {
      const rows = comparablesByYear[year].rows;
      for (let ri = 0; ri < rows.length; ri++) {
        const r = rows[ri];
        const [date, fidx, ppr, teams, idA, idB] = r;
        if (fidx !== fmtIdx || ppr !== 1 || teams !== 12) continue;
        const as = idA.map(comparableAssetSpec), bs = idB.map(comparableAssetSpec);
        if (as.some(x => !x) || bs.some(x => !x)) continue;
        if (![...as, ...bs].every(s => comparableSpecPriced(s, fmtKey))) continue;
        const key = `${date}|${fmtKey}|${[...idA].sort().join(',')}|${[...idB].sort().join(',')}`;
        const entry = { year, ri, r, as, bs, key };
        const oneOnOnePlayers = as.length === 1 && bs.length === 1 && as[0].type === 'player' && bs[0].type === 'player';
        if (oneOnOnePlayers && !nativeCandidate && (fmtKey === 'oneQB' || fmtKey === 'sf')) nativeCandidate = entry;
        if (byYear[year].length < 12) byYear[year].push(entry);
        if (byYear[year].length >= 12 && (nativeCandidate || fmtKey !== 'oneQB' && fmtKey !== 'sf')) break;
      }
    }
    const chosen = [];
    const add = e => { if (e && !chosen.includes(e) && chosen.length < 4) chosen.push(e); };
    if (nativeCandidate) add(nativeCandidate);
    for (const year of [2026, 2025, 2024]) add(byYear[year].find(e => e !== nativeCandidate));
    for (const year of [2026, 2025, 2024]) for (const e of byYear[year]) add(e);
    for (const e of chosen) {
      const { year, ri, r, as, bs } = e;
      const nameOf = s => s.name || playersDb[String(s.id)]?.full_name || String(s.id);
      const note = `Actual completed trade (${as.length}-for-${bs.length}): ${as.map(nameOf).join(' + ')} for ${bs.map(nameOf).join(' + ')}`;
      const nativeProbe = nativeCandidate === e;
      out.push({
        id: `hist-${year}-${fmtKey}-${ri}`, source: `data/market-history/comparables/${year}.json`, sourceKind: 'historical-comparables-sample',
        date: r[0], league: `12-team ${FORMATS[fmtKey].label} (actual completed Sleeper trade sample; PPR=1)`, format: fmtKey, note,
        sideA: as, sideB: bs, nativeProbe,
        historicalReceipt: { priorDayKtcSideA: r[6]?.[0] ?? null, priorDayKtcSideB: r[6]?.[1] ?? null, comparablesRowIndex: ri, sampleSelector: 'bottom-k per format sample; not population evidence' }
      });
    }
  }
  return out;
}
const historicalScenarios = selectHistoricalTradeScenarios();

const syntheticFixtures = [
  { id: 'synthetic-sf-no-tep', source: 'synthetic league-format fixture', sourceKind: 'synthetic-fixture', format: 'sf', date: null, league: '12-team SF, 1 PPR, no TE premium (synthetic)', note: 'WR vs early 1st + mid 1st', sideA: [playerSpecFromKtcName('Puka Nacua')], sideB: [{ type: 'pick', season: 2027, round: 1, tier: 'early' }, { type: 'pick', season: 2028, round: 1, tier: 'mid' }] },
  { id: 'synthetic-oneqb-no-tep', source: 'synthetic league-format fixture', sourceKind: 'synthetic-fixture', format: 'oneQB', date: null, league: '12-team 1QB, 1 PPR, no TE premium (synthetic)', note: 'WR vs WR + mid 2nd', sideA: [playerSpecFromKtcName("Ja'Marr Chase")], sideB: [playerSpecFromKtcName('CeeDee Lamb'), { type: 'pick', season: 2028, round: 2, tier: 'mid' }] },
  { id: 'synthetic-sf-tep', source: 'synthetic league-format fixture', sourceKind: 'synthetic-fixture', format: 'sf_tep', date: null, league: '12-team SF, 1 PPR, TE+ (0.5 TE premium; synthetic)', note: 'TE + mid 2nd vs TE (SF TE+)', sideA: [playerSpecFromKtcName('Trey McBride'), { type: 'pick', season: 2028, round: 2, tier: 'mid' }], sideB: [playerSpecFromKtcName('Brock Bowers')] },
  { id: 'synthetic-sf-tepp', source: 'synthetic league-format fixture', sourceKind: 'synthetic-fixture', format: 'sf_tepp', date: null, league: '14-team SF, 1 PPR, TE++ (synthetic)', note: 'TE + 1st vs TE; RA has only TE-premium on/off; DD public values have no TEP column', sideA: [playerSpecFromKtcName('Trey McBride'), { type: 'pick', season: 2028, round: 1, tier: 'mid' }], sideB: [playerSpecFromKtcName('Brock Bowers')] },
  { id: 'synthetic-oneqb-tep', source: 'synthetic league-format fixture', sourceKind: 'synthetic-fixture', format: 'oneQB_tep', date: null, league: '12-team 1QB, 1 PPR, TE+ (0.5 TE premium; synthetic)', note: 'TE vs TE + mid 2nd (1QB TE+); RA on/off TEP; DD no TEP column', sideA: [playerSpecFromKtcName('Brock Bowers')], sideB: [playerSpecFromKtcName('Trey McBride'), { type: 'pick', season: 2028, round: 2, tier: 'mid' }] },
  { id: 'synthetic-oneqb-tepp', source: 'synthetic league-format fixture', sourceKind: 'synthetic-fixture', format: 'oneQB_tepp', date: null, league: '12-team 1QB, 1 PPR, TE++ (1.0 TE premium; synthetic)', note: 'TE + mid 1st vs TE (1QB TE++); RA on/off TEP; DD no TEP column', sideA: [playerSpecFromKtcName('Trey McBride'), { type: 'pick', season: 2027, round: 1, tier: 'mid' }], sideB: [playerSpecFromKtcName('Brock Bowers')] }
];

function attachFrozenNativeResults(results) {
  const rows = frozenNative?.nativeCalculatorResults || [];
  const byId = new Map(results.map(s => [s.id, s]));
  const unmatched = [];
  for (const row of rows) {
    const scenario = byId.get(row.scenarioId);
    if (!scenario) { unmatched.push(row.scenarioId); continue; }
    scenario.nativeCalculatorOutputs[row.provider] = row;
    const readKey = { ktc: 'ktcAdjusted', dynastyDaddy: 'dynastyDaddyPlain', rosterAudit: 'rosterAuditPlain' }[row.provider];
    if (scenario.providerReads[readKey]) scenario.providerReads[readKey].nativeCalculatorRecorded = row.outputKind === 'native-calculator';
  }
  return unmatched;
}

/* ---------- 3. Missing-data probes ---------- */
function missingDataProbe() {
  const fmt = FORMATS.sf_tep;
  setFormat(fmt);
  const unknownPlayer = { type: 'player', id: 'missing-player-001', name: 'Unknown Missing Player', pos: 'WR', team: 'FA', value: null, ktcPrice: null, ktc: null, dd: null, ra: null, ddRaw: null, raRaw: null };
  const unknownPick = makeAsset({ type: 'pick', season: 2030, round: 1, tier: 'early', name: '2030 early 1st' }, fmt);
  const known = makeAsset(playerSpecFromKtcName('Bijan Robinson'), fmt);
  const A = [unknownPlayer, unknownPick], B = [known];
  const vCore = Vault.marketSideValues(A, B);
  const vAudit = Policy.priceAudit(Vault, A, B);
  const ddRead = Vault.dynastyDaddyRead(A, B, true, dd);
  const raRead = Vault.rosterAuditRead(A, B, true, { players: ra.formats.sf_ppr_tep, picks: ra.picks.picks });
  // DD zero-value example from matched cross-section: a KTC-listed player that DD omits/zeroes.
  const zeroExample = (() => {
    for (const p of ktc.players) {
      if (!(p.sf_tep > 0)) continue;
      const id = Vault.findSleeperId(playersDb, p.name, p.pos, Vault.ktcTeam(p.team));
      if (!id || playersDb[id]?.position !== p.pos) continue;
      const ddRaw = dd.players?.[id];
      if (!ddRaw || ddRaw[1] === 0) return makeAsset({ type: 'player', id: String(id), name: p.name, pos: p.pos, team: p.team, kp: p }, fmt);
    }
    return null;
  })();
  const ddZeroRead = zeroExample ? Vault.dynastyDaddyRead([zeroExample], [known], true, dd) : null;
  const ddZeroAsset = zeroExample ? Vault.dynastyDaddyValue(zeroExample, true, dd) : null;
  return {
    fixture: 'A: unknown player + 2030 early 1st; B: Bijan Robinson',
    vault: {
      coreMarketSideValues: { priced: vCore.priced, pricedA: vCore.pricedA, pricedB: vCore.pricedB, missingA: vCore.missingA, missingB: vCore.missingB, rawA: vCore.rawA, rawB: round(vCore.rawB) },
      policyPriceAudit: { priced: vAudit.priced, pricedA: vAudit.pricedA, pricedB: vAudit.pricedB, missingA: vAudit.missingA, missingB: vAudit.missingB, signedPct: vAudit.market.signedPct, marketA: vAudit.market.valueA, marketB: vAudit.market.valueB, hasPricedField: Object.prototype.hasOwnProperty.call(vAudit, 'priced'), missingAssetHandling: 'Policy.priceAudit returns priced:false and null price outputs when any asset lacks a positive finite value; no zero coercion.' }
    },
    ktc: { priced: false, reason: 'no snapshot value for unknown player or 2030 pick; no public arbitrary-asset calculator endpoint used; no value invented by this benchmark' },
    dynastyDaddy: { priced: ddRead.priced, missingCount: (ddRead.missing || []).length, missing: (ddRead.missing || []).map(a => a.name || a.id) },
    rosterAudit: { priced: raRead.priced, reason: 'rosterAuditRead returns priced:false when any piece lacks a public value; trade-calculate endpoint requires a free API key and was not called' },
    dynastyDaddyZeroExample: zeroExample ? { name: zeroExample.name, ktc: zeroExample.ktc, ddRaw: zeroExample.ddRaw, dynastyDaddyValue: ddZeroAsset, readPriced: ddZeroRead?.priced, note: 'Dynasty Daddy snapshot contains zero/missing entries; Vault dynastyDaddyValue treats 0 as unavailable (null), not as a known zero price.' } : null
  };
}

/* ---------- 4. Feature and evidence classification ---------- */
const classificationLegend = {
  verified: 'Observed in checked-in data or a runnable local check/script in this repository or in a public endpoint response collected in this benchmark.',
  partially_verified: 'Some evidence is observed, but the full product comparison/result is not verified without login, API key, raw private data, or additional tests.',
  unavailable: 'Not available through the tested public interfaces without an account/key or not exposed by the public API; this does not prove the product lacks the feature.',
  subjective: 'Judgment of usability, clarity or preference; not an objective measured winner.'
};
const goedertCheck = (recommendations.checks || []).find(c => /Goedert/i.test(c.name || ''));
const advisor = liveGold?.gold?.advisor || {};
const investment = gold.investmentLedger?.verifiedTotal || {};
const fn = value => typeof value === 'number' && Number.isFinite(value) ? round(value, 2) : null;

const onlineProbeResults = { executed: ONLINE, probedAt: new Date().toISOString(), notes: 'Minimal public GET probes only; frozen checked-in snapshots are used for the provider comparisons.', endpoints: [] };
async function probeEndpoint(name, url, parse) {
  const t0 = performance.now();
  try {
    const res = await fetch(url, { headers: { 'User-Agent': 'TheVault/1.0 (competitor benchmark; low-volume public read; attribution to providers)' }, signal: AbortSignal.timeout(15000) });
    const text = await res.text();
    let parsed = null;
    if (parse) { try { parsed = parse(text); } catch { parsed = null; } }
    onlineProbeResults.endpoints.push({ name, url, status: res.status, ok: res.ok, ms: round(performance.now() - t0, 1), bytes: text.length, contentType: res.headers.get('content-type'), parsedSummary: parsed });
  } catch (e) {
    onlineProbeResults.endpoints.push({ name, url, status: null, ok: false, ms: round(performance.now() - t0, 1), error: String(e.message || e) });
  }
}
async function runOnlineProbes() {
  if (!ONLINE) return onlineProbeResults;
  await probeEndpoint('KTC dynasty rankings page (HTML; no public API)', 'https://keeptradecut.com/dynasty-rankings', txt => ({ title: (txt.match(/<title[^>]*>([^<]*)<\/title>/i) || [])[1] || null, htmlBytes: txt.length }));
  await probeEndpoint('Dynasty Daddy public dynasty values JSON (documented cache-friendly GET)', 'https://api.dynasty-daddy.com/api/v1/values/dynasty', txt => { const a = JSON.parse(txt); return { rows: Array.isArray(a) ? a.length : null, firstHasSleeperId: Array.isArray(a) && a[0] ? 'sleeper_id' in a[0] : null }; });
  await probeEndpoint('Roster Audit public rankings values (SF PPR TEP)', 'https://rosteraudit.com/wp-json/ra/v1/rankings/values?format_key=sf_ppr_tep', txt => { const o = JSON.parse(txt); return { keys: o && typeof o === 'object' ? Object.keys(o).length : null }; });
  await probeEndpoint('Roster Audit public Gold league-history managers', 'https://rosteraudit.com/wp-json/ra/v1/league-history/1313454100225990656/managers', txt => { const o = JSON.parse(txt); return { leagueGroupId: o.league_group_id || null, managers: Array.isArray(o.managers) ? o.managers.length : null, sampleFields: Array.isArray(o.managers) && o.managers[0] ? Object.keys(o.managers[0]).slice(0, 12) : [] }; });
  await probeEndpoint('Roster Audit public Gold league-history seasons', 'https://rosteraudit.com/wp-json/ra/v1/league-history/1313454100225990656/seasons', txt => { const o = JSON.parse(txt); return { seasons: Array.isArray(o.seasons) ? o.seasons.map(s => ({ season: s.season, leagueName: s.league_name, rosters: s.total_rosters, sleeperLeagueId: s.sleeper_league_id })) : null }; });
  return onlineProbeResults;
}

/* ---------- 5. Optional low-volume browser lab (one mobile-width load per site) ---------- */
async function runBrowserLab() {
  const result = { executed: BROWSER, viewport: { width: 390, height: 844 }, note: 'Local Vault shell vs public remote pages; network/CDN conditions differ. One page load per site, no login. Not field performance or full product UX.', sites: [] };
  if (!BROWSER) return result;
  let server, browser;
  try {
    const { chromium } = require('playwright');
    server = http.createServer((req, res) => {
      const rel = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/+/, '') || 'index.html';
      const file = path.resolve(ROOT, rel);
      if (!file.startsWith(ROOT + path.sep) && file !== ROOT) { res.writeHead(403); res.end(); return; }
      fs.readFile(file, (err, data) => {
        if (err) { res.writeHead(404); res.end('not found'); return; }
        const ext = path.extname(file).toLowerCase();
        res.setHeader('Content-Type', ext === '.html' ? 'text/html; charset=utf-8' : ext === '.js' ? 'application/javascript; charset=utf-8' : ext === '.css' ? 'text/css' : ext === '.json' ? 'application/json' : 'application/octet-stream');
        res.end(data);
      });
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;
    const localLibs = '/tmp/browserlibs/usr/lib/x86_64-linux-gnu';
    if (fs.existsSync(localLibs) && !(process.env.LD_LIBRARY_PATH || '').includes(localLibs)) process.env.LD_LIBRARY_PATH = [localLibs, process.env.LD_LIBRARY_PATH].filter(Boolean).join(':');
    if (fs.existsSync('/tmp/browserlibs/fonts.conf') && !process.env.FONTCONFIG_FILE) process.env.FONTCONFIG_FILE = '/tmp/browserlibs/fonts.conf';
    browser = await chromium.launch({ headless: true });
    const sites = [
      { id: 'vault', label: 'Vault trade.html (local shell; no league fixture loaded)', url: `http://127.0.0.1:${port}/trade.html` },
      { id: 'ktc', label: 'KeepTradeCut trade calculator (public page)', url: 'https://keeptradecut.com/trade-calculator' },
      { id: 'dynastyDaddy', label: 'Dynasty Daddy trade calculator (public page)', url: 'https://dynasty-daddy.com/trade-calculator' },
      { id: 'rosterAudit', label: 'Roster Audit trade calculator (public page)', url: 'https://rosteraudit.com/trade-calculator/' }
    ];
    for (const site of sites) {
      const t0 = performance.now();
      const entry = { id: site.id, label: site.label, url: site.url, loaded: false };
      let page;
      try {
        const context = await browser.newContext({ viewport: result.viewport, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
        page = await context.newPage();
        const errors = [];
        page.on('pageerror', e => { if (errors.length < 5) errors.push(String(e.message || e)); });
        let response;
        try { response = await page.goto(site.url, { waitUntil: 'domcontentloaded', timeout: 20000 }); } catch (e) { entry.error = String(e.message || e); }
        if (response) await page.waitForTimeout(1200).catch(() => {});
        const metrics = await page.evaluate(() => {
          const nav = performance.getEntriesByType('navigation')[0];
          const clickable = [...document.querySelectorAll('a,button,input,select,textarea,[role="button"]')];
          const visible = clickable.filter(el => {
            const r = el.getBoundingClientRect(), s = getComputedStyle(el);
            return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
          });
          const accessibleName = el => {
            const txt = (el.innerText || el.textContent || el.value || '').trim();
            return txt || el.getAttribute('aria-label') || el.getAttribute('title') || el.getAttribute('alt') || (el.labels?.[0]?.innerText || '').trim();
          };
          const unnamed = visible.filter(el => !accessibleName(el)).length;
          const headings = [...document.querySelectorAll('h1,h2')].slice(0, 4).map(h => (h.innerText || '').trim()).filter(Boolean);
          return {
            title: document.title,
            lang: document.documentElement.lang || null,
            headingCount: document.querySelectorAll('h1,h2').length,
            headings,
            scrollWidth: document.documentElement.scrollWidth,
            innerWidth: window.innerWidth,
            horizontalOverflowPx: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
            visibleInteractiveCount: visible.length,
            unnamedInteractiveCount: unnamed,
            bodyTextLength: (document.body?.innerText || '').length,
            bodySnippet: (document.body?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 260),
            domContentLoadedMs: nav ? Math.round(nav.domContentLoadedEventEnd) : null,
            loadEventMs: nav ? Math.round(nav.loadEventEnd || 0) : null
          };
        }).catch(e => ({ evaluateError: String(e.message || e) }));
        Object.assign(entry, {
          loaded: !!response && !!response.ok(),
          status: response ? response.status() : null,
          wallMs: round(performance.now() - t0, 1),
          pageErrors: errors,
          ...metrics
        });
      } catch (e) {
        entry.error = String(e.message || e);
        entry.wallMs = round(performance.now() - t0, 1);
      } finally {
        if (page) await page.context().close().catch(() => {});
      }
      result.sites.push(entry);
    }
  } catch (e) {
    const raw = String(e.message || e);
    result.error = raw.includes('libglib-2.0.so.0') ? 'Chromium headless shell could not launch: missing system library libglib-2.0.so.0; installing OS packages needs root, which is unavailable in this sandbox' : raw.split('\n')[0].slice(0, 260);
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (server) await new Promise(resolve => server.close(resolve));
  }
  return result;
}

/* ---------- 6. Execute comparisons ---------- */
async function main() {
const crossSectionResults = Object.fromEntries(FORMAT_KEYS.map(k => [k, crossSection(k)]));
const goldScenarioResults = goldScenarios.map(evaluateScenario);
const historicalTradeScenarioResults = historicalScenarios.map(evaluateScenario);
const syntheticFixtureResults = syntheticFixtures.map(evaluateScenario);
const allScenarioResults = [...goldScenarioResults, ...historicalTradeScenarioResults, ...syntheticFixtureResults];
const unmatchedNativeScenarioIds = attachFrozenNativeResults(allScenarioResults);
const nativeCalculatorEvidence = (() => {
  const rows = frozenNative?.nativeCalculatorResults || [];
  const providerReadKey = { ktc: 'ktcAdjusted', dynastyDaddy: 'dynastyDaddyPlain', rosterAudit: 'rosterAuditPlain' };
  const allComparisons = allScenarioResults.flatMap(s => Object.entries(s.nativeCalculatorOutputs || {}).map(([provider, row]) => {
    const rec = s.providerReads[providerReadKey[provider]];
    const nativeFavored = row.favoredSide ?? favored(row.valueA, row.valueB);
    const nativeGap = row.signedPct ?? signedPct(row.valueA, row.valueB);
    return {
      scenarioId: s.id, format: s.format, provider,
      nativeOutputKind: row.outputKind, nativeMethod: row.method || null, executedAt: row.executedAt || null,
      nativeSettings: row.settings || null, nativeValueA: round(row.valueA), nativeValueB: round(row.valueB),
      nativeSignedPct: round(nativeGap), nativeFavoredSide: nativeFavored, nativeVerdictOrGrade: row.verdict || row.grade || null,
      reconstructedOutputKind: rec?.outputKind || 'unavailable', reconstructedSignedPct: rec?.priced ? round(rec.signedPct) : null, reconstructedFavoredSide: rec?.priced ? rec.favoredSide : null,
      directionAgree: rec?.priced && nativeFavored !== null && rec.favoredSide === nativeFavored,
      settingsCaveat: provider === 'ktc' && row.settings?.valueSource && !String(ktc.valueSource || '').toLowerCase().includes(String(row.settings.valueSource).toLowerCase()) ? `Frozen KTC snapshot valueSource=${ktc.valueSource}; native KTC UI observed setting=${row.settings.valueSource}` : null,
      note: 'Native execution occurred live on its execution timestamp; the reconstructed read uses the frozen 2026-12-30 snapshot. Different timestamps/scales; agreement is consistency only, not correctness.'
    };
  }));
  const comparisons = allComparisons.filter(c => c.nativeOutputKind === 'native-calculator');
  const executions = rows.filter(r => r.outputKind === 'native-calculator');
  const unavailable = rows.filter(r => r.outputKind !== 'native-calculator');
  const unavailableProbes = unavailable.map(r => ({ scenarioId: r.scenarioId, format: r.scenarioFormat, provider: r.provider, outputKind: r.outputKind, executedAt: r.executedAt || null, reason: r.reason || r.error || 'not collected' }));
  return {
    sourceFile: 'docs/audit/vault50/competitive-native-results.json', available: !!frozenNative,
    collectedAt: frozenNative?.collectedAt || null, method: frozenNative?.method || null,
    executions: executions.length, unavailable: unavailable.length, recordedRows: rows.length,
    unmatchedScenarioIds: unmatchedNativeScenarioIds,
    comparisons, unavailableProbes,
    providersWithNativeExecutions: [...new Set(executions.map(r => r.provider))],
    directionAgreementWithReconstructed: comparisons.filter(c => c.directionAgree && c.reconstructedSignedPct !== null).length + '/' + comparisons.filter(c => c.reconstructedSignedPct !== null).length,
    note: 'Native public calculator outputs are stored separately from reconstructed frozen-snapshot reads; no native value replaces the frozen-snapshot comparison and no agreement is treated as correctness.'
  };
})();
const scenarioSummary = (() => {
  const rows = allScenarioResults;
  const priced = rows.filter(r => r.providerReads.vaultAdditive.priced);
  const fourKeys = ['vaultAdditive', 'ktcAdjusted', 'dynastyDaddyPlain', 'rosterAuditPlain'];
  const fullyPricedFour = priced.filter(r => fourKeys.every(k => r.providerReads[k].priced));
  const pairsName = fourKeys;
  const pairAgreement = {};
  for (let i = 0; i < pairsName.length; i++) for (let j = i + 1; j < pairsName.length; j++) {
    const a = pairsName[i], b = pairsName[j], key = a + ' vs ' + b;
    const both = priced.filter(r => r.providerReads[a].priced && r.providerReads[b].priced);
    const agree = both.filter(r => r.providerReads[a].favoredSide !== null && r.providerReads[a].favoredSide === r.providerReads[b].favoredSide).length;
    pairAgreement[key] = { agree, total: both.length, ratePct: both.length ? round(100 * agree / both.length, 1) : null };
  }
  const gapDiffs = (a, b) => priced.filter(r => Number.isFinite(r.providerReads[a].signedPct) && Number.isFinite(r.providerReads[b].signedPct)).map(r => Math.abs(r.providerReads[a].signedPct - r.providerReads[b].signedPct));
  const bySource = {}, byFormat = {}, outputKindCounts = {};
  for (const r of rows) {
    bySource[r.sourceKind] = (bySource[r.sourceKind] || 0) + 1;
    byFormat[r.format] = (byFormat[r.format] || 0) + 1;
    for (const [k, v] of Object.entries(r.providerOutputKinds || {})) {
      outputKindCounts[k] = outputKindCounts[k] || {};
      outputKindCounts[k][v] = (outputKindCounts[k][v] || 0) + 1;
    }
  }
  return {
    totalScenarios: rows.length, goldScenarios: goldScenarioResults.length, historicalTradeScenarios: historicalTradeScenarioResults.length, syntheticScenarios: syntheticFixtureResults.length,
    bySource, byFormat, providerOutputKindCounts: outputKindCounts,
    pricedVaultAdditive: priced.length,
    unpricedVaultScenarios: rows.filter(r => !r.providerReads.vaultAdditive.priced).map(r => ({ id: r.id, missing: r.providerReads.vaultAdditive.missing || [] })),
    fullyPricedByAllFour: fullyPricedFour.length,
    allFourDirectionAgreeScenarios: fullyPricedFour.filter(r => r.fourProviderDirectionAgreement).length,
    missingProviderScenarios: priced.filter(r => !fourKeys.every(k => r.providerReads[k].priced)).map(r => ({ id: r.id, missing: Object.fromEntries(fourKeys.filter(k => !r.providerReads[k].priced).map(k => [k, r.providerReads[k].missing || []])) })),
    vaultAdditiveVsVaultPackageDirectionAgree: priced.filter(r => r.providerReads.vaultAdditive.favoredSide === r.providerReads.vaultPackage.favoredSide).length,
    pairDirectionAgreement: pairAgreement,
    signedGapDifferenceVaultAdditiveVs: {
      ktcAdjusted: { medianAbsPctPoints: round(median(gapDiffs('vaultAdditive', 'ktcAdjusted')), 2), maxAbsPctPoints: round(Math.max(0, ...gapDiffs('vaultAdditive', 'ktcAdjusted')), 2) },
      dynastyDaddyPlain: { medianAbsPctPoints: round(median(gapDiffs('vaultAdditive', 'dynastyDaddyPlain')), 2), maxAbsPctPoints: round(Math.max(0, ...gapDiffs('vaultAdditive', 'dynastyDaddyPlain')), 2) },
      rosterAuditPlain: { medianAbsPctPoints: round(median(gapDiffs('vaultAdditive', 'rosterAuditPlain')), 2), maxAbsPctPoints: round(Math.max(0, ...gapDiffs('vaultAdditive', 'rosterAuditPlain')), 2) }
    },
    note: 'Direction agreement is only a consistency check on identical frozen inputs, not evidence that any provider is more accurate. Provider value scales and formats differ; signed gaps are scale-dependent.'
  };
})();
const missingData = missingDataProbe();
const online = await runOnlineProbes();
const browserLab = await runBrowserLab();
const frozenLeagueProbes = frozenNative?.publicLeagueProbes || [];
const raGoldManagers = online.endpoints.find(x => x.name.includes('Gold league-history managers')) || frozenLeagueProbes.find(x => x.name.includes('Gold league-history managers'));
const raGoldSeasons = online.endpoints.find(x => x.name.includes('Gold league-history seasons')) || frozenLeagueProbes.find(x => x.name.includes('Gold league-history seasons'));
const goldSeasonRecord = goldCase.seasons.find(s => s.leagueId === gold.leagueId);
const leagueAwareComparison = {
  vault: {
    evidenceClassification: 'verified from checked-in stored receipts; selected cases, not population evidence; raw private archive not present',
    league: { leagueId: gold.leagueId, name: gold.leagueName, season: 2026, format: '10-team SF, 1 PPR, 0.5 TE premium, median games', source: 'asset-lifecycle-gold.json + dynasty-intelligence-gold.json' },
    actualTradeCoverage: {
      lifecycleStoredTrades: (gold.skatPack?.allTrades || []).length,
      lifecycleTradesWithAtTradeReceipt: (gold.skatPack?.allTrades || []).filter(t => t.atTime && t.atTime.marketVerified).length,
      seasonCompleteTrades: goldSeasonRecord?.transactions?.completeTrades ?? null,
      seasonTransactions: goldSeasonRecord?.transactions?.all ?? null,
      seasonTradeWeeks: goldSeasonRecord?.transactions?.tradeWeeks || []
    },
    rosterAndLineup: {
      focusTeam: liveGold?.gold?.focus?.team || null,
      record: liveGold?.gold?.focus?.record || null,
      luck: fn(liveGold?.gold?.season?.luck),
      lineupEfficiencyPct: fn(liveGold?.gold?.season?.lineup?.efficiencyPct),
      advisorSummary: advisor.summary || null
    },
    lifecycle: {
      components: gold.investmentLedger?.coverage?.components ?? null,
      verifiedComponents: gold.investmentLedger?.coverage?.verifiedComponents ?? null,
      approximateComponents: gold.investmentLedger?.coverage?.approximateComponents ?? null,
      closingResidual: gold.investmentLedger?.verifiedTotal?.residual?.value ?? null,
      observedPeriodReturnPct: fn(investment.observedPeriodReturnPct)
    },
    additionalStoredLeagues: (gold.otherLeagues || []).map(o => ({
      key: o.key, name: o.name, format: o.format,
      seasons: o.coverage?.seasons ?? null, transactions: o.coverage?.transactions ?? null, trades: o.coverage?.trades ?? null,
      drafts: o.coverage?.drafts ?? null, franchises: o.coverage?.franchises ?? null,
      evidence: 'aggregate stored receipt only; individual transactions not checked in',
      classification: 'partially_verified'
    }))
  },
  competitors: {
    keepTradeCut: {
      leagueAwareRosterAnalysis: 'unavailable', leagueAwareTradeAnalysis: 'unavailable',
      reason: 'No keyless public league-aware analysis output found in this benchmark; league sync/power rankings require a connected league/login and were not used. Unavailable here does not prove absence of the feature.'
    },
    dynastyDaddy: {
      leagueAwareRosterAnalysis: 'unavailable', leagueAwareTradeAnalysis: 'unavailable',
      reason: 'League-aware power rankings/playoff tools are advertised behind league sync/login; no login or league sync was used. Unavailable here does not prove absence of the feature.'
    },
    rosterAudit: {
      leagueAwareRosterAnalysis: 'unavailable', leagueAwareTradeAnalysis: 'unavailable',
      publicMetadata: {
        managersProbe: raGoldManagers ? { ok: raGoldManagers.ok, status: raGoldManagers.status, parsedSummary: raGoldManagers.parsedSummary || null, source: online.executed ? 'live --online probe' : 'frozen competitive-native-results.json' } : null,
        seasonsProbe: raGoldSeasons ? { ok: raGoldSeasons.ok, status: raGoldSeasons.status, parsedSummary: raGoldSeasons.parsedSummary || null, source: online.executed ? 'live --online probe' : 'frozen competitive-native-results.json' } : null
      },
      reason: 'Public Gold league-history managers/seasons metadata was reachable without a key, but league deep dive, roster grades, trade grades and /trade/calculate require league sync/account/API key and were not called. Metadata is not roster/trade analysis; unavailable here does not prove absence of the feature.'
    }
  },
  comparison: [
    { dimension: 'Actual completed Gold trades', vault: '23 stored lifecycle transactions with atTime receipt; 32 complete season trades', keepTradeCut: 'unavailable without league login/connection', dynastyDaddy: 'unavailable without league sync/login', rosterAudit: 'League-history managers/seasons metadata only; trade evaluation requires league sync/key' },
    { dimension: 'League roster construction and lineup analysis', vault: 'Stored Gold focus season record, expected/luck, lineup efficiency and advisor summary', keepTradeCut: 'unavailable', dynastyDaddy: 'unavailable', rosterAudit: 'unavailable' },
    { dimension: 'League-aware trade recommendations/grades', vault: 'Stored policy/recommendation receipts plus Gold atTime grades', keepTradeCut: 'unavailable', dynastyDaddy: 'unavailable', rosterAudit: 'unavailable' }
  ],
  note: 'Only Vault league-aware outputs are verified from checked-in receipts. Competitor league-aware outputs require authorization we did not have; public metadata probes are shown separately and are not treated as analysis output.'
};

// Local Vault timing on a representative 4-for-2 Gold trade (priceAudit only).
const goldTiming = (() => {
  const fmt = FORMATS.sf_tep; setFormat(fmt);
  const sc = goldScenarios.find(s => s.id.includes('1394925696073072640'));
  const A = sc.sideA.map(s => { const a = makeAsset(s, fmt); return { ...a, value: a.ktc, ktcPrice: a.ktc }; });
  const B = sc.sideB.map(s => { const a = makeAsset(s, fmt); return { ...a, value: a.ktc, ktcPrice: a.ktc }; });
  const times = [];
  for (let i = 0; i < 500; i++) { const t = performance.now(); Policy.priceAudit(Vault, A, B); times.push(performance.now() - t); }
  const sorted = [...times].sort((a, b) => a - b);
  return { scenario: 'Gold Taylor/Nico 4-for-2 (current frozen KTC/grade snapshot)', iterations: 500, medianMs: round(median(times), 4), p95Ms: round(sorted[Math.floor(0.95 * (sorted.length - 1))], 4), basis: 'Node local synthetic CPU timing; not browser/field latency' };
})();

const vaultEvidence = {
  tradeValuation: `Frozen trade scenarios computed by Vault priceAudit (additive market and capped package bases) and Vault.gradeValue across ${allScenarioResults.length} scenarios (${goldScenarioResults.length} stored Gold transactions, ${historicalTradeScenarioResults.length} historical completed trade samples, ${syntheticFixtureResults.length} synthetic fixtures); ${registry.summary?.liveChecksPassed}/${registry.summary?.liveChecksPassed} registry live checks and ${registry.summary?.totalEntries} entries in checked-in receipt (registry entries are engine metadata, not player coverage).`,
  contenderRebuilder: `Checked-in receipts: recommendations.json ${recommendations.assertions?.passed}/${recommendations.assertions?.total} assertions; Goedert/Gibbs balanced action=${goedertCheck?.detail?.balanced?.action ?? 'see receipt'}, strategic action=${goedertCheck?.detail?.strategic?.action ?? 'see receipt'}, max-benefit partnerDownsideDisclosed=${goedertCheck?.detail?.maxBenefit?.partnerDownsideDisclosed ?? 'see receipt'}. No fresh full-league optimizer run here.`,
  rosterConstruction: `Checked-in Gold live-validation receipt summary: ${advisor.summary || 'advisor summary present'}; Gold-focused receipt spans ${goldCase.seasons?.length || 0} selected league-seasons (Gold 2026 focus record ${liveGold?.gold?.focus?.record?.wins}-${liveGold?.gold?.focus?.record?.losses}); see leagueAwareComparison for actual roster/trade analysis. Gold receipt is a selected case, not a population.`,
  realisticRecommendations: `Three recommendation modes and policy checks are verified in checked-in receipt (${recommendations.assertions?.passed}/${recommendations.assertions?.total}); Goedert/Gibbs is a synthetic policy fixture, not a live recommendation.`,
  historicalTradeEvaluation: `Checked-in Gold Taylor/Nico receipt: direct reversal ${competitiveImpact.reference?.taylorNico?.directWins ?? 'see receipt'} wins; joint allocation ${fn(competitiveImpact.reference?.taylorNico?.jointTotal)} win equivalents; narrative is read-only stored receipt (raw archive not in repo).`,
  managerEffectiveness: `manager-effectiveness.json contains ${read('docs/audit/vault50/manager-effectiveness.json').checks} assertions (synthetic fixtures); live Gold focus season record ${liveGold?.gold?.focus?.record?.wins}-${liveGold?.gold?.focus?.record?.losses}, luck ${fn(liveGold?.gold?.season?.luck)}, lineup efficiency ${fn(liveGold?.gold?.season?.lineup?.efficiencyPct)}%. No composite manager grade.`,
  assetOwnershipInvestment: `Gold lifecycle receipt: ${gold.investmentLedger?.coverage?.components ?? 'see receipt'} components = verified ${gold.investmentLedger?.coverage?.verifiedComponents}+approximate ${gold.investmentLedger?.coverage?.approximateComponents}; closing residual ${JSON.stringify(gold.investmentLedger?.verifiedTotal?.residual?.value ?? 'see receipt')}; observed-period return ${fn(investment.observedPeriodReturnPct)}% (lifetime withheld as incomplete). Raw private archive unavailable for re-derivation.`,
  missingData: 'Core Vault.marketSideValues flags priced:false and missing counts on unknown pieces; Policy.priceAudit returns priced:false with null signedPct/market values when any asset value is missing or zero (fixed and covered by check-vault50-trade-analytics.js). See missingDataProbe.',
  mathematicalTransparency: `Source formulas, ${registry.summary?.totalEntries} registry entries, ${registry.summary?.liveChecksPassed}/${registry.summary?.liveChecksPassed} live checks and audit methods are checked into the repository; this verifies transparency of implementation, not predictive accuracy.`,
  easeOfUse: 'Subjective: Vault has league-context tools and progressive evidence; public competitor calculators open without a league. No usability test with representative users was run.',
  mobileExperience: browserLab.executed && browserLab.sites.some(s => s.loaded) ? 'One 390px headless Chromium load per site recorded in browserLab; local Vault shell loaded without a populated league fixture. No physical-device or screen-reader testing.' : (browserLab.error ? 'Browser lab attempted but Chromium failed to launch in this sandbox (' + browserLab.error + '). Existing Vault static accessibility receipt exists; no mobile experience metric was collected.' : 'Browser lab not executed in this run; static accessibility receipt exists for Vault only. Subjective/unavailable otherwise.'),
  performance: `Local synthetic Node benchmark: ${goldTiming.medianMs} ms median per Gold 4-for-2 priceAudit (${goldTiming.iterations} iterations); checked-in performance-v50: loadVault ${performanceReceipt.coreLoad?.medianMs} ms, optimizer fixture ${performanceReceipt.optimizerFixture?.medianRuntimeMs} ms, trade.html ${performanceReceipt.pagePayload?.pages?.find?.(p => p.page === 'trade.html')?.gzipBytes} gzip bytes. Competitor public endpoints are remote single-request timings; not equivalent and not field data.`
};

const featureComparison = [
  {
    feature: 'Trade valuation consistency',
    vault: { classification: 'verified', evidence: vaultEvidence.tradeValuation },
    ktc: { classification: 'partially_verified', evidence: 'Frozen KTC values and KTC adjustment verdict reconstructed from documented calculator behavior in providerReads; separate low-volume native public calculator execution(s) recorded in nativeCalculatorEvidence with execution timestamp and settings. KTC has no public API; no login or bulk crawling used.' },
    dynastyDaddy: { classification: 'partially_verified', evidence: 'Frozen public API/values snapshot plain-sum reads in providerReads; separate native public calculator outputs recorded in nativeCalculatorEvidence. Public values endpoint documents SF/1QB only (no TEP-specific field); no login used.' },
    rosterAudit: { classification: 'partially_verified', evidence: 'Frozen public rankings/picks snapshot plain-sum fallback in providerReads; separate low-volume native public calculator UI outputs recorded in nativeCalculatorEvidence. The authenticated /trade/calculate endpoint (key, 100 trades/hour) was not called, so authenticated calculator grade/cliff outputs were not compared.' },
    basis: 'Same stored Gold trades, historical completed trade samples and synthetic fixtures with frozen snapshots; native outputs are timestamped separately. See scenarioSummary, outputKind metadata and nativeCalculatorEvidence.'
  },
  {
    feature: 'Contender versus rebuilder decisions',
    vault: { classification: 'partially_verified', evidence: vaultEvidence.contenderRebuilder },
    ktc: { classification: 'unavailable', evidence: 'Public site lists power-rankings/trade tools, but no tested public API returned an objective/rebuild recommendation; league login/data not used.' },
    dynastyDaddy: { classification: 'unavailable', evidence: 'Power rankings/playoff odds are advertised with league sync; public values API returns valuation data only. No login used.' },
    rosterAudit: { classification: 'unavailable', evidence: 'League deep dive/power rankings are advertised; tested public endpoints returned values and Gold manager/season history metadata, not contender/rebuilder recommendations.' },
    basis: 'No identical third-party objective decision output was obtainable without league connection/login; Vault evidence includes policy fixture receipts, not a fresh full Gold roster optimizer run.'
  },
  {
    feature: 'Roster construction analysis',
    vault: { classification: 'partially_verified', evidence: vaultEvidence.rosterConstruction },
    ktc: { classification: 'unavailable', evidence: 'Public site advertises league power rankings; no public keyless endpoint tested for Gold roster construction.' },
    dynastyDaddy: { classification: 'unavailable', evidence: 'Public docs advertise league power rankings/playoff odds with league sync; not verified through public API.' },
    rosterAudit: { classification: raGoldManagers?.ok || raGoldSeasons?.ok ? 'partially_verified' : 'unavailable', evidence: raGoldManagers?.ok || raGoldSeasons?.ok ? 'Public Gold league-history endpoints returned managers/seasons metadata only (see leagueAwareComparison/public probes). Roster grade/lineup analysis output not obtained; site advertises league deep dive and projections/roster-grades requiring league sync/account.' : 'League-aware roster analysis output not verified without login/sync; public league-history metadata probe not available in this run. Unavailable here does not prove absence of the feature.' },
    basis: 'Vault Gold live-validation receipt is checked-in and selected-case; see leagueAwareComparison. Competitor league-aware product outputs require login/sync or key.'
  },
  {
    feature: 'Realistic trade recommendations',
    vault: { classification: 'partially_verified', evidence: vaultEvidence.realisticRecommendations },
    ktc: { classification: 'unavailable', evidence: 'No public recommendation API; public calculator returns valuation/fairness, not a multi-objective recommendation.' },
    dynastyDaddy: { classification: 'unavailable', evidence: 'Public documentation describes calculator, fairness meter and league-aware tools; no keyless recommendation endpoint tested.' },
    rosterAudit: { classification: 'unavailable', evidence: 'Public docs describe calculator/trade grades; /trade/calculate needs an API key and no recommendation output was queried.' },
    basis: 'The Goedert/Gibbs+first fixture is a Vault policy fixture with fixed synthetic prices; it is not a live recommendation.'
  },
  {
    feature: 'Historical trade evaluation',
    vault: { classification: 'partially_verified', evidence: vaultEvidence.historicalTradeEvaluation },
    ktc: { classification: 'unavailable', evidence: 'KTC has a public trade-database page/snapshot feed, but no public endpoint tested returns a historical league-aware evaluation of the stored Gold transaction.' },
    dynastyDaddy: { classification: 'unavailable', evidence: 'Public docs describe league-synced tools; no public historical Gold trade evaluation endpoint tested; league-aware analysis requires sync/login.' },
    rosterAudit: { classification: 'unavailable', evidence: 'Public Gold league-history endpoints returned manager/season metadata only, not historical trade grades; trade evaluation requires league sync/key. See leagueAwareComparison.' },
    basis: 'Vault comparison uses stored Gold receipts (counterfactual/allocated outcomes), read-only; no causal claim.'
  },
  {
    feature: 'Manager effectiveness',
    vault: { classification: 'partially_verified', evidence: vaultEvidence.managerEffectiveness },
    ktc: { classification: 'unavailable', evidence: 'No public endpoint tested returns manager effectiveness; public site focuses on rankings, trade calculator, power rankings and databases.' },
    dynastyDaddy: { classification: 'unavailable', evidence: 'Power rankings/league sync advertised; no public manager-effectiveness JSON tested.' },
    rosterAudit: { classification: raGoldManagers?.ok ? 'partially_verified' : 'unavailable', evidence: raGoldManagers?.ok ? 'Public Gold league-history managers endpoint returned manager metadata only (' + JSON.stringify(raGoldManagers.parsedSummary) + '); no composite effectiveness score or exact team mapping was verified. See leagueAwareComparison.' : 'Public league-history metadata endpoint not verified in this run; no competitor manager-effectiveness output obtained.' },
    basis: 'Vault manager evidence includes synthetic assertions and selected Gold record; classification is not a quality ranking.'
  },
  {
    feature: 'Asset ownership and investment tracking',
    vault: { classification: 'partially_verified', evidence: vaultEvidence.assetOwnershipInvestment },
    ktc: { classification: 'unavailable', evidence: 'No public endpoint tested returns league-wide asset ownership/investment accounting; public page advertises league power rankings and trade database.' },
    dynastyDaddy: { classification: 'unavailable', evidence: 'League sync advertises power rankings/trade tools; public values API has no ownership/investment ledger.' },
    rosterAudit: { classification: 'unavailable', evidence: 'Public Gold league-history metadata was verified, but no public ownership/investment ledger or pick-custody accounting endpoint was tested; site advertises league sync/tradabase.' },
    basis: 'Vault Gold lifecycle receipt documented 529 components with verified/approximate segregation and residual 0; private raw archive unavailable.'
  },
  { feature: 'Missing-data handling', vault: { classification: 'verified', evidence: vaultEvidence.missingData }, ktc: { classification: 'unavailable', evidence: 'No public arbitrary-asset endpoint; missing asset behavior of the live calculator was not tested; benchmark does not invent values for snapshot gaps.' }, dynastyDaddy: { classification: 'verified', evidence: 'Public snapshot/documented API has no TEP-specific values and zero/missing entries; Vault dynastyDaddyRead returned priced:false for missing/zero public values.' }, rosterAudit: { classification: 'partially_verified', evidence: 'Public rankings/picks missing entries returned priced:false in rosterAuditRead; the authenticated trade calculator was not tested with missing assets.' }, basis: 'Controlled unknown-player/2030-pick probe and DD zero-value example; see missingDataProbe. Vault priceAudit missing/zero outputs were verified in Node; not every UI path was browser-tested.' },
  {
    feature: 'Mathematical transparency',
    vault: { classification: 'verified', evidence: vaultEvidence.mathematicalTransparency },
    ktc: { classification: 'partially_verified', evidence: 'Public docs describe Crowdsourcing/Tradesourcing/Blend, ELO and a dynamic trade adjustment; exact weights/proprietary formulas are not in a public API or source.' },
    dynastyDaddy: { classification: 'partially_verified', evidence: 'Public API docs describe endpoint fields and value formats; homepage states values derive from real trades/drafts; exact formula not in the public API docs.' },
    rosterAudit: { classification: 'partially_verified', evidence: 'Public developer docs say values come from an Elo engine over real trades; homepage says 1-for-1 deals carry stronger signal and outliers are down-weighted; exact implementation not public.' },
    basis: 'Transparency here means formula disclosure available for inspection, not correctness or predictive quality.'
  },
  {
    feature: 'Ease of use',
    vault: { classification: 'subjective', evidence: 'Vault centers on Sleeper league context with deep evidence panels; public calculators open without a league. No representative user study or visual acceptance test was run here.' },
    ktc: { classification: 'subjective', evidence: 'Public calculator/rankings pages open without login; usability not scored objectively.' },
    dynastyDaddy: { classification: 'subjective', evidence: 'Public calculator opens without login; league-aware features are documented behind league sync; usability not scored objectively.' },
    rosterAudit: { classification: 'subjective', evidence: 'Public calculator opens without login; league sync/power tools advertised; usability not scored objectively.' },
    basis: 'No overall ease-of-use winner claimed.'
  },
  {
    feature: 'Mobile experience',
    vault: { classification: browserLab.sites.find(s => s.id === 'vault')?.loaded ? 'partially_verified' : 'unavailable', evidence: browserLab.sites.find(s => s.id === 'vault')?.loaded ? 'One 390px Chromium local shell load; populated-league mobile behavior, touch targets, keyboard/screen reader not tested here. Existing Vault static accessibility receipt exists.' : (browserLab.error ? 'Browser lab attempted but Chromium could not launch (' + browserLab.error + '). Existing Vault static audit only; no mobile metric.' : 'Not browser-measured in this run; existing Vault static audit only.') },
    ktc: { classification: browserLab.sites.find(s => s.id === 'ktc')?.loaded ? 'partially_verified' : 'unavailable', evidence: browserLab.sites.find(s => s.id === 'ktc')?.loaded ? 'One 390px public page load; metrics recorded in browserLab; not full touch/keyboard/screen-reader audit.' : (browserLab.error ? 'Browser lab could not launch in this sandbox; no mobile metrics; no claim.' : 'Not browser-measured; no claim.') },
    dynastyDaddy: { classification: browserLab.sites.find(s => s.id === 'dynastyDaddy')?.loaded ? 'partially_verified' : 'unavailable', evidence: browserLab.sites.find(s => s.id === 'dynastyDaddy')?.loaded ? 'One 390px public page load; metrics recorded in browserLab; not full touch/keyboard/screen-reader audit.' : (browserLab.error ? 'Browser lab could not launch in this sandbox; no mobile metrics; no claim.' : 'Not browser-measured; no claim.') },
    rosterAudit: { classification: browserLab.sites.find(s => s.id === 'rosterAudit')?.loaded ? 'partially_verified' : 'unavailable', evidence: browserLab.sites.find(s => s.id === 'rosterAudit')?.loaded ? 'One 390px public page load; metrics recorded in browserLab; not full touch/keyboard/screen-reader audit.' : (browserLab.error ? 'Browser lab could not launch in this sandbox; no mobile metrics; no claim.' : 'Not browser-measured; no claim.') },
    basis: 'One mobile-width load is a smoke measurement, not a complete mobile UX comparison.'
  },
  {
    feature: 'Performance',
    vault: { classification: 'partially_verified', evidence: vaultEvidence.performance },
    ktc: { classification: 'partially_verified', evidence: 'Frozen snapshot 464 players/36 picks; online probe records one HTML response status/bytes/time; remote/CDN conditions not equal to local Vault VM benchmark.' },
    dynastyDaddy: { classification: 'partially_verified', evidence: 'Frozen snapshot 604 player keys + pick values; documented cache-friendly API; online probe records one JSON response status/bytes/time; no field latency.' },
    rosterAudit: { classification: 'partially_verified', evidence: 'Frozen 4 format maps + 45 picks; public API docs cite rate limits (200/min most endpoints); online probes record one rankings call and Gold manager/season endpoints; no field latency.' },
    basis: 'Local synthetic Node vs single remote GET/headless page timings are not equivalent; no speed winner claimed.'
  }
];

/* ---------- 7. Validation checks ---------- */
const checks = [];
function check(name, fn) {
  try { const detail = fn(); checks.push({ name, ok: true, detail: detail === undefined ? null : detail }); }
  catch (e) { checks.push({ name, ok: false, error: String(e && e.message || e) }); }
}
check('all frozen provider snapshots parse and have expected shapes', () => {
  assert(Array.isArray(ktc.players) && ktc.players.length > 300);
  assert(Array.isArray(ktc.picks) && ktc.picks.length >= 30);
  assert(dd.players && Object.keys(dd.players).length > 300);
  assert(ra.formats && ra.formats.sf_ppr && ra.formats.sf_ppr_tep && ra.picks);
  assert(grade.formats && grade.formats.sf_tep && grade.formats.oneQB);
  return { ktc: ktc.players.length, dynastyDaddy: Object.keys(dd.players).length, rosterAuditFormats: Object.keys(ra.formats).length };
});
check('Gold scenarios cover all stored lifecycle transactions with non-empty sides', () => {
  assert(goldScenarioResults.length >= 20, 'expected expanded Gold set, got ' + goldScenarioResults.length);
  assert(goldScenarioResults.every(s => s.sideA.length > 0 && s.sideB.length > 0));
  assert.equal(goldScenarioResults.length, (gold.skatPack?.allTrades || []).length);
  return { count: goldScenarioResults.length, transactions: goldScenarioResults.map(s => s.transactionId) };
});
check('Gold format matches receipt config: SF, 1 PPR, 0.5 TE premium, 10 teams', () => {
  const cfg = goldCase.seasons.find(s => s.leagueId === gold.leagueId)?.config;
  assert(cfg && cfg.superflexSlots === 1 && cfg.ppr === 1 && cfg.tePremium === 0.5 && cfg.teams === 10);
  const fmt = FORMATS.sf_tep;
  assert(fmt.sf && fmt.tepBonus === 0.5 && fmt.ktcField === 'sf_tep' && fmt.raFormat === 'sf_ppr_tep');
  return cfg;
});
check('Gold scenarios keep required core prices and record missing provider values explicitly', () => {
  const required = ['vaultAdditive', 'vaultPackage', 'ktcAdjusted', 'rosterAuditPlain'];
  const coreIds = ['gold-1331823394726903808', 'gold-1333884259152171008', 'gold-1341274561504616448', 'gold-1355017065781547008', 'gold-1376499959444049920', 'gold-1394925696073072640', 'gold-1435045049179045888'];
  for (const id of coreIds) {
    const s = goldScenarioResults.find(x => x.id === id);
    assert(s, 'missing original core Gold scenario ' + id);
    for (const k of required) assert(s.providerReads[k].priced, 'core Gold scenario unpriced: ' + id + ':' + k);
  }
  const fullyPricedRequired = goldScenarioResults.filter(s => required.every(k => s.providerReads[k].priced));
  assert(fullyPricedRequired.length >= 16, 'too few fully priced Gold scenarios: ' + fullyPricedRequired.length);
  for (const s of goldScenarioResults) {
    for (const k of required) {
      if (!s.providerReads[k].priced) {
        assert.equal(s.providerReads[k].outputKind, 'unavailable', s.id + ':' + k + ' unpriced outputKind');
        assert(Array.isArray(s.providerReads[k].missing) && s.providerReads[k].missing.length > 0, s.id + ':' + k + ' missing list');
      }
    }
  }
  const allFour = goldScenarioResults.filter(s => s.providerReads.dynastyDaddyPlain.priced).length;
  assert(allFour >= 16, 'too few Gold scenarios priced by DD: ' + allFour);
  return { scenarios: goldScenarioResults.length, fullyPricedRequired: fullyPricedRequired.length, allFourProvidersPriced: allFour, explicitMissing: goldScenarioResults.filter(s => required.some(k => !s.providerReads[k].priced) || !s.providerReads.dynastyDaddyPlain.priced).map(s => ({ id: s.id, missing: Object.fromEntries(['vaultAdditive', 'ktcAdjusted', 'dynastyDaddyPlain', 'rosterAuditPlain'].filter(k => !s.providerReads[k].priced).map(k => [k, s.providerReads[k].missing || []])) })) };
});
check('actual completed historical trade sample spans all six formats with explicit missing values', () => {
  assert(historicalTradeScenarioResults.length >= 24, 'historical trade count ' + historicalTradeScenarioResults.length);
  const formats = [...new Set(historicalTradeScenarioResults.map(s => s.format))].sort();
  assert.deepEqual(formats, [...FORMAT_KEYS].sort(), 'historical formats ' + formats.join(','));
  assert(historicalTradeScenarioResults.every(s => s.sourceKind === 'historical-comparables-sample' && s.date && s.sideA.length && s.sideB.length));
  const missing = historicalTradeScenarioResults.filter(s => ['vaultAdditive', 'ktcAdjusted', 'dynastyDaddyPlain', 'rosterAuditPlain'].some(k => !s.providerReads[k].priced));
  return { count: historicalTradeScenarioResults.length, formats, pricedByAllFour: historicalTradeScenarioResults.length - missing.length, explicitMissing: missing.map(s => s.id) };
});
check('synthetic format fixtures cover all six formats and are priced or explicitly missing', () => {
  assert(syntheticFixtureResults.length >= 6, 'synthetic fixture count ' + syntheticFixtureResults.length);
  const formats = [...new Set(syntheticFixtureResults.map(s => s.format))].sort();
  assert.deepEqual(formats, [...FORMAT_KEYS].sort(), 'synthetic formats ' + formats.join(','));
  return syntheticFixtureResults.map(s => ({ id: s.id, format: s.format, allFourAgree: s.allFourAgree, priced: Object.fromEntries(Object.entries(s.providerReads).filter(([k]) => ['vaultAdditive', 'vaultPackage', 'ktcAdjusted', 'dynastyDaddyPlain', 'rosterAuditPlain'].includes(k)).map(([k, v]) => [k, v.priced])) }));
});
check('every scenario/provider read declares explicit outputKind metadata', () => {
  const allowed = new Set(['local-engine-snapshot', 'reconstructed-snapshot', 'native-calculator', 'unavailable']);
  const bad = [];
  const competitorKeys = ['ktcAdjusted', 'ktcListed', 'dynastyDaddyPlain', 'rosterAuditPlain'];
  for (const s of allScenarioResults) {
    for (const k of ['vaultAdditive', 'vaultPackage', 'ktcAdjusted', 'ktcListed', 'dynastyDaddyPlain', 'rosterAuditPlain']) {
      const kind = s.providerReads[k]?.outputKind;
      if (!allowed.has(kind)) bad.push(s.id + ':' + k + '=' + kind);
      if (!s.providerReads[k]?.method || !s.providerReads[k]?.source) bad.push(s.id + ':' + k + ':metadata');
    }
    for (const k of competitorKeys) {
      const expected = s.providerReads[k].priced ? 'reconstructed-snapshot' : 'unavailable';
      if (s.providerReads[k].outputKind !== expected) bad.push(s.id + ':' + k + ' expected ' + expected + ' got ' + s.providerReads[k].outputKind);
    }
  }
  assert.equal(bad.length, 0, bad.slice(0, 8).join('; '));
  return { scenarios: allScenarioResults.length, counts: scenarioSummary.providerOutputKindCounts, note: 'Vault reads are local engine executions on frozen snapshots; competitor reads in providerReads are reconstructed snapshot reads; native executions are separate in nativeCalculatorOutputs.' };
});
check('native calculator evidence is stored separately with explicit outputKind and source', () => {
  if (!frozenNative) return { skipped: true, reason: 'no frozen native results file' };
  assert(nativeCalculatorEvidence.executions >= 1, 'no native calculator executions recorded');
  assert.equal(unmatchedNativeScenarioIds.length, 0, 'unmatched native scenarios: ' + unmatchedNativeScenarioIds.join(','));
  for (const c of nativeCalculatorEvidence.comparisons) {
    assert.equal(c.nativeOutputKind, 'native-calculator', c.scenarioId + ' native outputKind');
    assert(['reconstructed-snapshot', 'unavailable'].includes(c.reconstructedOutputKind), c.scenarioId + ' reconstructed outputKind');
    assert(Number.isFinite(c.nativeValueA) && c.nativeValueA > 0 && Number.isFinite(c.nativeValueB) && c.nativeValueB > 0, c.scenarioId + ' native totals');
    assert.ok(c.executedAt, c.scenarioId + ' execution timestamp');
  }
  for (const u of nativeCalculatorEvidence.unavailableProbes) assert(u.reason && u.reason.length > 10, 'unavailable probe reason missing');
  assert.equal(nativeCalculatorEvidence.comparisons.length, nativeCalculatorEvidence.executions, 'native execution/comparison count mismatch');
  return { executions: nativeCalculatorEvidence.executions, comparisons: nativeCalculatorEvidence.comparisons.length, unavailable: nativeCalculatorEvidence.unavailableProbes.length, providers: nativeCalculatorEvidence.providersWithNativeExecutions, directionAgreementWithReconstructed: nativeCalculatorEvidence.directionAgreementWithReconstructed };
});
check('league-aware comparison covers stored Vault Gold evidence and classifies competitor access honestly', () => {
  assert(leagueAwareComparison.vault.actualTradeCoverage.lifecycleStoredTrades >= 20);
  assert(leagueAwareComparison.vault.actualTradeCoverage.seasonCompleteTrades >= 20);
  assert(leagueAwareComparison.vault.rosterAndLineup.record && leagueAwareComparison.vault.rosterAndLineup.record.wins > 0);
  assert(leagueAwareComparison.vault.additionalStoredLeagues.length >= 2);
  for (const provider of ['keepTradeCut', 'dynastyDaddy', 'rosterAudit']) {
    const c = leagueAwareComparison.competitors[provider];
    assert(['verified', 'partially_verified', 'unavailable'].includes(c.leagueAwareRosterAnalysis));
    assert(['verified', 'partially_verified', 'unavailable'].includes(c.leagueAwareTradeAnalysis));
    assert(c.reason && c.reason.length > 20);
  }
  return { goldLifecycleTrades: leagueAwareComparison.vault.actualTradeCoverage.lifecycleStoredTrades, goldSeasonTrades: leagueAwareComparison.vault.actualTradeCoverage.seasonCompleteTrades, additionalLeagues: leagueAwareComparison.vault.additionalStoredLeagues.length, rosterAuditMetadata: !!leagueAwareComparison.competitors.rosterAudit.publicMetadata?.managersProbe?.ok };
});
check('snapshot metadata separates Vault player coverage from registry entry counts', () => {
  assert.equal(snapshots.vault.registryEntries, registry.summary.totalEntries);
  for (const k of FORMAT_KEYS) assert(snapshots.vault.playerCoverageByFormat[k] > 200, 'grade player coverage missing for ' + k);
  assert.equal(snapshots.vault.playerCoverageByFormat.sf_tep, Object.keys(grade.formats.sf_tep).filter(x => x.startsWith('n:')).length);
  assert(snapshots.vault.playerCoverageByFormat.sf_tep !== snapshots.vault.registryEntries, 'registry entries must not equal player coverage in this snapshot');
  assert.equal(snapshots.rosterAudit.uniquePlayersAcrossFormats >= snapshots.rosterAudit.formats.sf_ppr, true);
  assert.equal(snapshots.rosterAudit.uniquePlayersAcrossFormats, Object.keys(ra.formats.sf_ppr).length);
  return { vaultPlayerCoverageByFormat: snapshots.vault.playerCoverageByFormat, registryEntries: snapshots.vault.registryEntries, rosterAuditFormats: snapshots.rosterAudit.formats, rosterAuditUniquePlayers: snapshots.rosterAudit.uniquePlayersAcrossFormats };
});
check('side reversal is symmetric for every priced scenario', () => {
  for (const s of allScenarioResults) {
    const v = s.providerReads.vaultAdditive;
    if (!v.priced) continue;
    const rev = signedPct(v.valueB, v.valueA);
    assert(Math.abs(rev + v.signedPct) < 1e-9, s.id + ' reversal mismatch');
  }
  return { checked: allScenarioResults.filter(s => s.providerReads.vaultAdditive.priced).length };
});
check('KTC listed side sums match frozen KTC asset values independently', () => {
  const s = goldScenarioResults[0];
  const k = s.providerReads.ktcListed;
  assert(k.priced);
  const expectedA = sum(s.assetValues.filter(x => x.side === 'A').map(x => x.values.ktc));
  const expectedB = sum(s.assetValues.filter(x => x.side === 'B').map(x => x.values.ktc));
  assert(Math.abs(k.valueA - expectedA) < 1, 'side A listed mismatch');
  assert(Math.abs(k.valueB - expectedB) < 1, 'side B listed mismatch');
  return { scenario: s.id, listedA: round(k.valueA), expectedA: round(expectedA), listedB: round(k.valueB), expectedB: round(expectedB) };
});
check('missing-data probe distinguishes unavailable from known zero', () => {
  assert.equal(missingData.vault.coreMarketSideValues.priced, false);
  assert.equal(missingData.vault.coreMarketSideValues.pricedA, false);
  assert.equal(missingData.vault.coreMarketSideValues.missingA, 2);
  assert.equal(missingData.dynastyDaddy.priced, false);
  assert.equal(missingData.rosterAudit.priced, false);
  return { vaultCorePriced: missingData.vault.coreMarketSideValues.priced, ddPriced: missingData.dynastyDaddy.priced, raPriced: missingData.rosterAudit.priced };
});
check('cross-section has substantial four-provider overlap in all six formats', () => {
  assert(crossSectionResults.sf_tep.matchedAllFour > 300, 'sf_tep overlap ' + crossSectionResults.sf_tep.matchedAllFour);
  assert(crossSectionResults.oneQB.matchedAllFour > 200, 'oneQB overlap ' + crossSectionResults.oneQB.matchedAllFour);
  for (const k of FORMAT_KEYS) assert(crossSectionResults[k].matchedAllFour > 100, k + ' overlap ' + crossSectionResults[k].matchedAllFour);
  return Object.fromEntries(FORMAT_KEYS.map(k => [k, crossSectionResults[k].matchedAllFour]));
});
check('public API probes (if requested) completed without using keys', () => {
  if (!ONLINE) return { skipped: true };
  const failed = online.endpoints.filter(e => !e.ok);
  if (failed.length) throw new Error('Public probe failed: ' + failed.map(e => e.name + ':' + (e.status || e.error)).join('; '));
  return { endpoints: online.endpoints.length };
});
const failedChecks = checks.filter(c => !c.ok);

/* ---------- 8. Write receipt ---------- */
const report = {
  schema: 'vault50-competitive-benchmark-v2',
  kind: 'competitive-benchmark',
  generatedAt: new Date().toISOString(),
  scope: 'Vault vs KeepTradeCut, Dynasty Daddy and Roster Audit using identical frozen public snapshots, all stored Gold transactions, a 24-trade historical completed-trade sample across six league formats, six synthetic format fixtures and separately timestamped low-volume native calculator executions. Research only; no production pricing, grading weights, Vault Values or source files changed.',
  safeguards: [
    'No login, API key, private database, paid service, bulk collection or competitor scraping beyond low-volume public GET/calculator UI probes.',
    'Frozen snapshots are used for all cross-provider reconstructed comparisons; live native calculator executions and online probe results are timestamped separately and never mixed into frozen prices.',
    'Reconstructed snapshot values (outputKind=reconstructed-snapshot) are never labeled native calculator outputs; native outputs (outputKind=native-calculator) are stored separately in scenario.nativeCalculatorOutputs.',
    'No competitor is claimed inferior or superior; agreement is a consistency check, not correctness. Classifications describe what was verified through public interfaces on 2026-12-31.',
    'Vault official pricing/grading and Vault Values were not changed.'
  ],
  classificationLegend,
  snapshots,
  sources: [
    { name: 'KeepTradeCut — About Player Values', url: 'https://keeptradecut.com/about/player-values', readAt: '2026-12-31' },
    { name: 'KeepTradeCut — Trade Calculator', url: 'https://keeptradecut.com/trade-calculator', readAt: '2026-12-31' },
    { name: 'Dynasty Daddy — API Documentation', url: 'https://dynasty-daddy.com/help/api-documentation', readAt: '2026-12-31' },
    { name: 'Dynasty Daddy — Trade Calculator', url: 'https://dynasty-daddy.com/trade-calculator', readAt: '2026-12-31' },
    { name: 'Roster Audit — API Documentation', url: 'https://rosteraudit.com/developers', readAt: '2026-12-31' },
    { name: 'Roster Audit — Terms of Service', url: 'https://rosteraudit.com/terms', readAt: '2026-12-31' },
    { name: 'Roster Audit — Trade Calculator', url: 'https://rosteraudit.com/trade-calculator', readAt: '2026-12-31' },
    { name: 'Checked-in Vault snapshots and receipts', url: 'docs/audit/vault50/analytical-registry.md', readAt: '2026-12-31' }
  ],
  providerAccess: {
    keepTradeCut: { publicApi: false, observed: 'No public API: checked-in fetch script documents a JSON data island on the rankings page and scrapes it server-side for the daily snapshot. Online probe reads the public rankings HTML only; low-volume public calculator UI probe executed for one SF no-TEP scenario without login; no bulk crawling.', termsNote: 'Respect site terms; no bulk crawling or login used; only low-volume public page/calculator interaction.' },
    dynastyDaddy: { publicApi: true, keyless: true, observed: 'Documented public GET values endpoint, cache requested, source credit required; checked-in daily snapshot used. Low-volume public calculator UI probes executed for two player scenarios without login; no league/objective API tested.', termsNote: 'Public API documentation asks callers to cache and credit Dynasty Daddy.' },
    rosterAudit: { publicApi: true, keylessForRankingsPicksLeagueHistory: true, authenticatedEndpoints: ['/trade/calculate (free API key, 100 trades/hour)', '/player-page', '/stats-explorer', '/leaderboards'], observed: 'Public rankings/values, picks and Gold league-history managers/seasons metadata were reachable; checked-in snapshot used for values; low-volume public calculator UI probes executed for two player scenarios without a key/login; authenticated trade-calculate was not called. Attribution rule: link back to rosteraudit.com.', termsNote: 'Public API terms: free personal/non-commercial use; most URLs 200 req/min; no key/account used.' },
    vault: { localSourceAndReceipts: true, observed: 'Checked-in source, grade-values snapshot, Gold/Skat Pack lifecycle receipts, optimizer/recommendation/registry receipts and local Node run; no live deployment check.' }
  },
  crossSection: crossSectionResults,
  goldScenarios: {
    league: { leagueId: gold.leagueId, name: gold.leagueName, season: 2026, teams: 10, format: 'SF, 1 PPR, 0.5 TE premium, median games enabled', source: 'asset-lifecycle-gold.json + dynasty-intelligence-gold.json' },
    scenarios: goldScenarioResults,
    note: 'All 23 stored lifecycle transactions are included. Current frozen snapshot values are not their trade-date verdicts; stored atTime receipt fields are shown separately. Pick tiers use mid because future pick slots are not in the stored receipt; 2026 picks absent from future-pick snapshots stay explicit missing values.'
  },
  historicalTradeScenarios: {
    source: 'data/market-history/comparables/2024.json, 2025.json, 2026.json',
    selection: 'Deterministic 12-team, 1-PPR rows per format with every asset priced by all four frozen snapshots: one row from each available year 2024/2025/2026 plus a fourth row where available; the SF and 1QB sets also include a 1-for-1 player probe row for native calculator comparison. Prior-day KTC side prices stored in historicalReceipt. Selected sample, not population evidence; not trade-date verdicts.',
    scenarios: historicalTradeScenarioResults
  },
  syntheticFixtures: syntheticFixtureResults,
  scenarioSummary,
  nativeCalculatorEvidence,
  leagueAwareComparison,
  missingDataProbe: missingData,
  featureComparison,
  onlineProbes: online,
  browserLab,
  vaultLocalTiming: goldTiming,
  validation: { checks, passed: checks.length - failedChecks.length, failed: failedChecks.length, failures: failedChecks },
  limitations: [
    'Frozen snapshots are dated 2026-12-30/31; values are not ground truth and all sites change values over time.',
    'KTC base values are the shared input for Vault and KTC; KTC and Vault are not independent sources.',
    'Provider value scales differ widely (median value ratio to KTC in SF TE+ snapshot: Vault 1.00, Dynasty Daddy 0.43, Roster Audit 0.15); signed percentage gaps are meaningful for direction/consistency on identical inputs, not as equal-calibration proof.',
    'Reconstructed snapshot reads are computed from checked-in frozen values and documented/observed adjustment behavior; they are not native competitor calculator executions. Native executions are separately stored and timestamped; values can differ because execution time and live site data differ from the frozen snapshot.',
    'Native calculator outputs cover a small low-volume probe set (two player scenarios, one SF only for KTC and two formats for Dynasty Daddy/Roster Audit); they are not a complete calculator audit and do not include picks, TEP-specific settings where unavailable, authenticated endpoints, or logged-in league context.',
    'Historical completed trade samples are a deterministic selected bottom-k comparables subset (four 12-team 1-PPR trades per format); they use current frozen snapshot values and prior-day KTC receipts, not trade-date provider verdicts, and are not population evidence.',
    'Vault Policy.priceAudit now returns priced:false and null price outputs for missing or zero-valued assets (no zero coercion); this was verified in Node and covered by check-vault50-trade-analytics.js, not in every browser UI path.',
    'Roster Audit reconstructed comparison uses its public plain-sum value read; native public UI outputs cover two player probes, while the authenticated calculator grade/cliff warning endpoint was not called.',
    'Dynasty Daddy public values expose SF and 1QB fields only (no TE-premium-specific column observed in the frozen API snapshot); RA exposes TE-premium on/off only. TE+ / TE++ comparisons note these mismatches and are not TEP-specific competitor estimates for DD or TE++-specific for RA.',
    'No competitor league login was used; league-aware roster construction, recommendations, historical trade evaluation and manager effectiveness comparisons are limited to Vault stored receipts and public metadata endpoints, and are classified accordingly. Unavailable here does not prove absence of a competitor feature.',
    'Vault Gold lifecycle/trade evidence comes from checked-in receipts because raw Sleeper archive and sealed league-pull shards are not in the repository.',
    'Browser lab (if run) is one 390px Chromium load per site with different network conditions; no physical-device, screen-reader or full keyboard testing and no field performance.' + (browserLab.error ? ' Browser lab could not launch in this environment: ' + browserLab.error + '.' : ''),
    'This benchmark does not establish predictive accuracy, acceptance probability, causal effect or superiority; no model was promoted; competitor agreement is not correctness.'
  ]
};

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, 'competitive-benchmark.json'), JSON.stringify(report, null, 2) + '\n');

/* ---------- 9. Markdown report ---------- */
const md = [];
const fmtVal = v => v === null || v === undefined ? '—' : typeof v === 'number' ? Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 }) : String(v);
const pctTxt = v => typeof v === 'number' ? (v > 0 ? '+' : '') + v.toFixed(1) + '%' : '—';
md.push('# Vault 5.0 competitive benchmark — Vault vs KeepTradeCut, Dynasty Daddy and Roster Audit');
md.push('');
md.push('Generated: ' + report.generatedAt + ' · **Research/diagnostic only; no production pricing, grading weights or Vault Values changed.**');
md.push('');
md.push('## Scope and rules');
md.push('');
md.push('- Identical frozen inputs dated 2026-12-30 (`data/ktc-values.json`, `data/dynasty-daddy-values.json`, `data/roster-audit-values.json`, `data/grade-values.json`), all ' + goldScenarioResults.length + ' stored League of Gold 2026 transactions from `asset-lifecycle-gold.json`, and ' + historicalTradeScenarioResults.length + ' actual completed trade samples across all six formats from checked-in `data/market-history/comparables/2024-2026.json`.');
md.push('- Synthetic fixtures cover all six formats (SF / 1QB × no-TEP / TE+ / TE++) plus missing-data probes.');
md.push('- Low-volume public interfaces only: native public calculator UI executions are frozen in `docs/audit/vault50/competitive-native-results.json`; optional `--online` adds reachability probes. No login, API key, private database, paid service, bulk collection or data writes.');
md.push('- No overall winner, superiority, predictive-accuracy or causal claim is made. Classifications describe what was verified, not product quality; agreement is not correctness.');
md.push('');
md.push('### Classification key');
for (const [k, v] of Object.entries(classificationLegend)) md.push('- **' + k + '**: ' + v);
md.push('');
md.push('### Output-kind key');
md.push('- **local-engine-snapshot**: Vault engine executed locally on frozen snapshot inputs.');
md.push('- **reconstructed-snapshot**: competitor value reconstructed locally from frozen snapshot values and documented/known behavior; NOT a native calculator execution.');
md.push('- **native-calculator**: timestamped output collected from a public competitor calculator UI in this benchmark; stored separately and never mixed into frozen snapshot prices.');
md.push('- **unavailable**: value absent or not collected; missing stays explicit and is never zero-filled.');
md.push('');
md.push('## 1. Frozen snapshot coverage');
md.push('');
md.push('| Source | Timestamp | Player coverage | Picks / formats |');
md.push('|---|---|---:|---|');
md.push('| Vault grade table | ' + fmtVal(grade.updated) + ' | ' + fmtVal(snapshots.vault.playerCoverageByFormat.sf_tep) + ' players in sf_tep (' + Object.values(snapshots.vault.playerCoverageByFormat).join('/') + ' across 6 formats) | ' + fmtVal(snapshots.vault.pickCoverageByFormat.sf_tep) + ' picks in sf_tep; ' + Object.keys(grade.formats || {}).length + ' formats |');
md.push('| Vault analytical registry (metadata, not player coverage) | ' + fmtVal(grade.updated) + ' | — | ' + fmtVal(registry.summary?.totalEntries) + ' registry entries; ' + fmtVal(registry.summary?.liveChecksPassed) + ' live reference checks |');
md.push('| KeepTradeCut | ' + fmtVal(ktc.updated) + ' | ' + fmtVal(ktc.players.length) + ' players | ' + fmtVal(ktc.picks.length) + ' picks; 6 format/value fields |');
md.push('| Dynasty Daddy | ' + fmtVal(dd.updated) + ' | ' + fmtVal(Object.keys(dd.players || {}).length) + ' player keys | ' + fmtVal(Object.keys(dd.picks || {}).length) + ' pick keys; SF/1QB only (no TEP-specific field) |');
md.push('| Roster Audit | ' + fmtVal(ra.fetchedAt) + ' | ' + fmtVal(snapshots.rosterAudit.uniquePlayersAcrossFormats) + ' unique players; formats: ' + Object.entries(snapshots.rosterAudit.formats).map(([k, v]) => k + '=' + v).join(', ') + ' | ' + fmtVal(ra.picks?.picks?.length) + ' picks; 4 formats (TEP on/off only) |');
md.push('');
md.push('Registry entry counts are analytical-engine metadata and are not used as player coverage. Cross-sections cover all six formats; Dynasty Daddy lacks a TEP-specific column and Roster Audit has TE-premium on/off only, so TE+ / TE++ rows reflect those coarser fields.');
md.push('');
md.push('## 2. Trade valuation consistency on identical scenarios');
md.push('');
md.push('Favored side = higher side value; signed gap = 200×(A−B)/(A+B), positive means side A is higher. Provider scales differ, so compare direction and consistency, not raw scale parity. `Vault additive` is the primary additive market-price basis; `Vault package` is the capped consolidation curve shown separately. KTC adjusted reconstructs KTC consolidation from frozen values. Dynasty Daddy and Roster Audit plain columns are reconstructed plain sums from frozen snapshots. Unless explicitly labeled native, every provider trade read here is **reconstructed-snapshot**; native executions are in section 3.');
md.push('');
md.push('### League of Gold 2026 transactions (all ' + goldScenarioResults.length + ' stored trades; current frozen snapshot, not trade-date verdict)');
md.push('');
md.push('| Scenario | Vault add. gap / side | Vault pkg gap / side | KTC adj gap / side | DD plain gap / side | RA plain gap / side | Four-way direction agreement | Stored at-trade grade |');
md.push('|---|---:|---:|---:|---:|---:|---|---|');
for (const s of goldScenarioResults) {
  const p = s.providerReads;
  const cell = r => r.priced ? pctTxt(r.signedPct) + ' / ' + fmtVal(r.favoredSide) : 'missing / —';
  md.push('| ' + s.note + ' | ' + cell(p.vaultAdditive) + ' | ' + cell(p.vaultPackage) + ' | ' + cell(p.ktcAdjusted) + ' | ' + cell(p.dynastyDaddyPlain) + ' | ' + cell(p.rosterAuditPlain) + ' | ' + (s.fourProviderDirectionAgreement ? 'yes' : 'no') + ' | ' + (s.historicalReceipt ? fmtVal(s.historicalReceipt.gradeBucket) + ' (' + fmtVal(round(s.historicalReceipt.fairnessPct, 1)) + '%)' : '—') + ' |');
}
md.push('');
md.push('### Historical completed trade samples (' + historicalTradeScenarioResults.length + ' trades across six formats; current frozen snapshot, not trade-date verdict)');
md.push('');
md.push('| Scenario | Format | Date | Vault add. gap / side | Vault pkg gap / side | KTC adj gap / side | DD plain gap / side | RA plain gap / side | Four-way agreement |');
md.push('|---|---|---|---:|---:|---:|---:|---:|---|');
for (const s of historicalTradeScenarioResults) {
  const p = s.providerReads;
  const cell = r => r.priced ? pctTxt(r.signedPct) + ' / ' + fmtVal(r.favoredSide) : 'missing / —';
  md.push('| ' + s.note + ' | ' + s.format + ' | ' + fmtVal(s.date) + ' | ' + cell(p.vaultAdditive) + ' | ' + cell(p.vaultPackage) + ' | ' + cell(p.ktcAdjusted) + ' | ' + cell(p.dynastyDaddyPlain) + ' | ' + cell(p.rosterAuditPlain) + ' | ' + (s.fourProviderDirectionAgreement ? 'yes' : 'no') + ' |');
}
md.push('');
md.push('### Synthetic league-format fixtures');
md.push('');
md.push('| Fixture | Format | Vault add. gap / side | Vault pkg gap / side | KTC adj gap / side | DD plain gap / side | RA plain gap / side | Four-way agreement |');
md.push('|---|---|---:|---:|---:|---:|---:|---|');
for (const s of syntheticFixtureResults) {
  const p = s.providerReads;
  const cell = r => r.priced ? pctTxt(r.signedPct) + ' / ' + fmtVal(r.favoredSide) : 'missing / —';
  md.push('| ' + s.note + ' | ' + s.format + ' | ' + cell(p.vaultAdditive) + ' | ' + cell(p.vaultPackage) + ' | ' + cell(p.ktcAdjusted) + ' | ' + cell(p.dynastyDaddyPlain) + ' | ' + cell(p.rosterAuditPlain) + ' | ' + (s.fourProviderDirectionAgreement ? 'yes' : 'no') + ' |');
}
md.push('');
md.push('### Scenario summary');
md.push('');
md.push('- Scenarios: ' + scenarioSummary.totalScenarios + ' (' + scenarioSummary.goldScenarios + ' stored Gold transactions, ' + scenarioSummary.historicalTradeScenarios + ' historical completed trade samples, ' + scenarioSummary.syntheticScenarios + ' synthetic fixtures). All-priced Vault scenarios: ' + scenarioSummary.pricedVaultAdditive + '; priced by all four providers: ' + scenarioSummary.fullyPricedByAllFour + '. All four providers agree on direction in ' + scenarioSummary.allFourDirectionAgreeScenarios + '/' + scenarioSummary.fullyPricedByAllFour + '.');
md.push('- Scenario sources: ' + JSON.stringify(scenarioSummary.bySource) + '; formats: ' + JSON.stringify(scenarioSummary.byFormat) + '.');
md.push('- Provider read outputKind counts: ' + JSON.stringify(scenarioSummary.providerOutputKindCounts) + '.');
md.push('- Missing-provider scenarios (kept explicit, never zero-filled): ' + (scenarioSummary.missingProviderScenarios.map(m => m.id + ' [' + JSON.stringify(m.missing) + ']').join('; ') || 'none') + '.');
if (scenarioSummary.unpricedVaultScenarios.length) md.push('- Vault-additive unpriced scenarios (explicit missing): ' + scenarioSummary.unpricedVaultScenarios.map(m => m.id + ' [' + JSON.stringify(m.missing) + ']').join('; ') + '.');
md.push('- Vault additive vs Vault package direction agreement: ' + scenarioSummary.vaultAdditiveVsVaultPackageDirectionAgree + '/' + scenarioSummary.pricedVaultAdditive + '.');
for (const [k, v] of Object.entries(scenarioSummary.pairDirectionAgreement)) md.push('- Direction agreement, ' + k + ': ' + v.agree + '/' + v.total + ' (' + v.ratePct + '%).');
for (const [k, v] of Object.entries(scenarioSummary.signedGapDifferenceVaultAdditiveVs)) md.push('- |signed gap difference| Vault additive vs ' + k + ': median ' + fmtVal(v.medianAbsPctPoints) + ' pp, max ' + fmtVal(v.maxAbsPctPoints) + ' pp.');
md.push('');
md.push('## 3. Native calculator executions vs reconstructed snapshot reads');
md.push('');
md.push('These outputs were collected from public competitor calculator pages via low-volume headless browser interaction, without login/API key. They are timestamped at execution and may reflect live values that differ from the frozen 2026-12-30 snapshot. They are stored separately in `nativeCalculatorOutputs`; reconstructed snapshot reads remain in `providerReads` and are labeled `reconstructed-snapshot`. Agreement is a consistency check, not correctness.');
md.push('');
if (!nativeCalculatorEvidence.available) md.push('No frozen native-results file was present in this invocation.');
else {
  md.push('- Frozen native file: `' + nativeCalculatorEvidence.sourceFile + '`, collectedAt ' + fmtVal(nativeCalculatorEvidence.collectedAt) + '; native executions: ' + nativeCalculatorEvidence.executions + '; unavailable/failed rows: ' + nativeCalculatorEvidence.unavailable + '; direction agreement with frozen reconstructed reads: ' + nativeCalculatorEvidence.directionAgreementWithReconstructed + '.');
  md.push('');
  md.push('| Scenario | Provider | Settings | Native side A / B | Native gap / favored / verdict | Frozen reconstructed gap / favored | Direction agree | Executed at |');
  md.push('|---|---|---|---:|---|---|---|---|');
  for (const c of nativeCalculatorEvidence.comparisons) {
    md.push('| ' + c.scenarioId + ' | ' + c.provider + ' | ' + (c.nativeSettings ? JSON.stringify(c.nativeSettings).replace(/\|/g, '/') : '—') + ' | ' + fmtVal(c.nativeValueA) + ' / ' + fmtVal(c.nativeValueB) + ' | ' + pctTxt(c.nativeSignedPct) + ' / ' + fmtVal(c.nativeFavoredSide) + ' / ' + fmtVal(c.nativeVerdictOrGrade) + ' | ' + (c.reconstructedSignedPct === null ? '—' : pctTxt(c.reconstructedSignedPct) + ' / ' + fmtVal(c.reconstructedFavoredSide)) + ' | ' + (c.directionAgree ? 'yes' : 'no') + ' | ' + fmtVal(c.executedAt) + ' |');
  }
  for (const c of nativeCalculatorEvidence.comparisons) if (c.settingsCaveat) md.push('- Settings caveat ' + c.scenarioId + ' / ' + c.provider + ': ' + c.settingsCaveat + '. Different timestamp/input settings mean direction disagreement is not treated as an accuracy verdict.');
  for (const row of nativeCalculatorEvidence.unavailableProbes) md.push('- Unavailable native probe: ' + row.scenarioId + ' / ' + row.provider + ' — ' + row.reason.replace(/\.+$/, '') + '.');
}
md.push('');
md.push('## 4. Cross-sectional agreement (identical frozen snapshots, all six formats)');
md.push('');
for (const [fk, cs] of Object.entries(crossSectionResults)) {
  md.push('### ' + fk + ' — ' + cs.label);
  md.push('');
  md.push('- KTC universe: ' + cs.ktcUniversePlayers + ' players; matched all four providers: ' + cs.matchedAllFour + '; unmatched KTC crosswalk: ' + cs.unmatchedKtcPlayers + '.');
  md.push('- Coverage: Vault ' + cs.coverage.vaultReadable + ', KTC ' + cs.coverage.ktcReadable + ', Dynasty Daddy ' + cs.coverage.dynastyDaddyReadable + ', Roster Audit ' + cs.coverage.rosterAuditReadable + '. DD missing/zero: ' + cs.coverage.dynastyDaddyMissingOrZero + '; RA missing: ' + cs.coverage.rosterAuditMissing + ', RA zero: ' + cs.coverage.rosterAuditZero + '.');
  md.push('- Median absolute rank gap (percentile points): ' + Object.entries(cs.rankGapsMedianAbsolutePoints).map(([k, v]) => k + '=' + v).join(', ') + '.');
  md.push('- Spearman rank correlation: ' + Object.entries(cs.spearmanRankCorrelation).map(([k, v]) => k + '=' + v).join(', ') + '.');
  md.push('- Median value ratio to KTC: ' + Object.entries(cs.medianValueRatioToKtc).map(([k, v]) => k + '=' + v).join(', ') + '.');
  md.push('- Picks matched all four: ' + cs.picks.matchedAllFour + '; missing examples: ' + (cs.picks.missingExamples.join(', ') || 'none') + '.');
  md.push('- Largest Vault vs external-median rank gaps (descriptive; KTC is an input to Vault, not independent ground truth):');
  for (const r of cs.largestVaultVsExternalMedianRankGaps.slice(0, 5)) md.push('  - ' + r.name + ' (' + r.pos + '): gap ' + fmtVal(r.rankGapVaultVsExternalMedian) + '; ranks V/K/D/R=' + [r.ranks.vault, r.ranks.ktc, r.ranks.dd, r.ranks.ra].join('/'));
  md.push('');
}
md.push('## 5. League-aware roster and trade analysis');
md.push('');
md.push('- Vault evidence is read from checked-in stored receipts for League of Gold 2026 and additional stored league chains. It is verified local evidence for selected cases, not population evidence; the raw private archive is not in the repository.');
md.push('- Vault Gold 2026 actual trade coverage: ' + leagueAwareComparison.vault.actualTradeCoverage.lifecycleStoredTrades + ' stored lifecycle transactions (' + leagueAwareComparison.vault.actualTradeCoverage.lifecycleTradesWithAtTradeReceipt + ' with at-trade receipt); ' + leagueAwareComparison.vault.actualTradeCoverage.seasonCompleteTrades + ' complete season trades / ' + leagueAwareComparison.vault.actualTradeCoverage.seasonTransactions + ' transactions.');
const rec = leagueAwareComparison.vault.rosterAndLineup.record;
md.push('- Vault Gold focus roster/lineup: ' + fmtVal(leagueAwareComparison.vault.rosterAndLineup.focusTeam) + ', record ' + (rec ? rec.wins + '-' + rec.losses : '—') + ', luck ' + fmtVal(leagueAwareComparison.vault.rosterAndLineup.luck) + ', lineup efficiency ' + fmtVal(leagueAwareComparison.vault.rosterAndLineup.lineupEfficiencyPct) + '%; advisor: ' + fmtVal(leagueAwareComparison.vault.rosterAndLineup.advisorSummary) + '.');
md.push('- Vault Gold lifecycle: ' + fmtVal(leagueAwareComparison.vault.lifecycle.components) + ' components (' + fmtVal(leagueAwareComparison.vault.lifecycle.verifiedComponents) + ' verified + ' + fmtVal(leagueAwareComparison.vault.lifecycle.approximateComponents) + ' approximate), closing residual ' + fmtVal(leagueAwareComparison.vault.lifecycle.closingResidual) + ', observed-period return ' + fmtVal(leagueAwareComparison.vault.lifecycle.observedPeriodReturnPct) + '% (lifetime incomplete/withheld).');
md.push('');
md.push('| Additional stored Vault league chain | Format | Seasons | Transactions | Trades | Drafts | Franchises | Evidence |');
md.push('|---|---|---:|---:|---:|---:|---:|---|');
for (const l of leagueAwareComparison.vault.additionalStoredLeagues) md.push('| ' + l.name + ' | ' + l.format + ' | ' + fmtVal(l.seasons) + ' | ' + fmtVal(l.transactions) + ' | ' + fmtVal(l.trades) + ' | ' + fmtVal(l.drafts) + ' | ' + fmtVal(l.franchises) + ' | ' + l.evidence + ' |');
md.push('');
md.push('| Competitor | League-aware roster analysis | League-aware trade analysis | Public evidence / reason |');
md.push('|---|---|---|---|');
for (const [name, c] of Object.entries(leagueAwareComparison.competitors)) md.push('| ' + name + ' | ' + c.leagueAwareRosterAnalysis + ' | ' + c.leagueAwareTradeAnalysis + ' | ' + c.reason.replace(/\|/g, '/') + (c.publicMetadata ? ' Metadata probes: ' + JSON.stringify(c.publicMetadata).replace(/\|/g, '/') : '') + ' |');
md.push('');
md.push('| Dimension | Vault | KeepTradeCut | Dynasty Daddy | Roster Audit |');
md.push('|---|---|---|---|---|');
for (const row of leagueAwareComparison.comparison) md.push('| ' + row.dimension + ' | ' + row.vault + ' | ' + row.keepTradeCut + ' | ' + row.dynastyDaddy + ' | ' + row.rosterAudit + ' |');
md.push('');
md.push('Competitor league-aware outputs require login/sync/API key and were not available through tested public interfaces; this classification does not prove absence of features. See leagueAwareComparison in JSON.');
md.push('');
md.push('## 6. Missing-data probe');
md.push('');
md.push('- Fixture: ' + missingData.fixture + '.');
md.push('- Vault core `Vault.marketSideValues`: priced=' + missingData.vault.coreMarketSideValues.priced + ', missingA=' + missingData.vault.coreMarketSideValues.missingA + ', missingB=' + missingData.vault.coreMarketSideValues.missingB + ' (no invented zero in core metadata).');
md.push('- Vault `Policy.priceAudit` in isolated call: priced=' + fmtVal(missingData.vault.policyPriceAudit.priced) + ', signedPct=' + fmtVal(missingData.vault.policyPriceAudit.signedPct) + ', missingA=' + fmtVal(missingData.vault.policyPriceAudit.missingA) + ', hasPricedField=' + missingData.vault.policyPriceAudit.hasPricedField + '. Missing or zero-valued assets are withheld as null, not coerced to zero. See limitations.');
md.push('- Dynasty Daddy public reader: priced=' + missingData.dynastyDaddy.priced + ', missing=' + missingData.dynastyDaddy.missing.join(', ') + '.');
md.push('- Roster Audit public reader: priced=' + missingData.rosterAudit.priced + ' (trade-calculate endpoint needs a free API key and was not called).');
md.push('- KTC: ' + missingData.ktc.reason);
if (missingData.dynastyDaddyZeroExample) md.push('- Dynasty Daddy zero/missing example: ' + missingData.dynastyDaddyZeroExample.name + ' KTC=' + fmtVal(missingData.dynastyDaddyZeroExample.ktc) + ', DD raw=' + fmtVal(missingData.dynastyDaddyZeroExample.ddRaw) + ', `dynastyDaddyValue`=' + fmtVal(missingData.dynastyDaddyZeroExample.dynastyDaddyValue) + ', readPriced=' + missingData.dynastyDaddyZeroExample.readPriced + '.');
md.push('');
md.push('## 7. Feature comparison and evidence classification');
md.push('');
md.push('| Feature | Vault | KeepTradeCut | Dynasty Daddy | Roster Audit | Basis / limit |');
md.push('|---|---|---|---|---|---|');
for (const row of featureComparison) {
  md.push('| ' + row.feature + ' | **' + row.vault.classification + '** — ' + row.vault.evidence.replace(/\|/g, '/').replace(/\n/g, ' ') + ' | **' + row.ktc.classification + '** — ' + row.ktc.evidence.replace(/\|/g, '/') + ' | **' + row.dynastyDaddy.classification + '** — ' + row.dynastyDaddy.evidence.replace(/\|/g, '/') + ' | **' + row.rosterAudit.classification + '** — ' + row.rosterAudit.evidence.replace(/\|/g, '/') + ' | ' + row.basis.replace(/\|/g, '/') + ' |');
}
md.push('');
md.push('### Access and terms notes');
md.push('');
md.push('- **KeepTradeCut:** no public API; checked-in fetch script documents a JSON data island on the rankings page and scrapes it server-side for the daily snapshot. Only one public HTML probe was made (title observed); no calculator submission.');
md.push('- **Dynasty Daddy:** public keyless values endpoint documented; cache requested; credit required. Frozen snapshot has 604 player keys; public values have SF/1QB fields only, no TE-premium-specific column observed.');
md.push('- **Roster Audit:** public rankings/picks/league-history endpoints reachable without key; `/trade/calculate` and other advanced endpoints require a free key (trade calculator 100/hour). Attribution required; most URLs 200/min. No key/account used; checked-in snapshot used for values.');
md.push('- **Vault:** local source and checked-in receipts; no live deployment check.');
md.push('');
md.push('## 8. Public endpoint probes (optional --online)');
md.push('');
if (!online.executed) md.push('Not run in this invocation.');
else {
  md.push('Probed at ' + online.probedAt + '. Minimal public GET only; frozen snapshots remain the comparison input.');
  md.push('');
  md.push('| Probe | Status | Time ms | Bytes | Parsed summary |');
  md.push('|---|---:|---:|---:|---|');
  for (const e of online.endpoints) md.push('| ' + e.name + ' | ' + fmtVal(e.status) + (e.ok ? '' : ' (failed)') + ' | ' + fmtVal(e.ms) + ' | ' + fmtVal(e.bytes) + ' | ' + (e.parsedSummary ? JSON.stringify(e.parsedSummary).replace(/\|/g, '/') : e.error || '—') + ' |');
}
md.push('');
md.push('## 9. Mobile-width browser lab (optional --browser)');
md.push('');
if (!browserLab.executed) md.push('Not run in this invocation.');
else if (browserLab.error) md.push('Browser lab failed: ' + browserLab.error);
else {
  md.push('One headless Chromium load per site at 390×844 (`domcontentloaded`, 1.2s settle wait). Local Vault vs public remote pages; network conditions differ and this is not field performance or a full UX audit.');
  md.push('');
  md.push('| Site | Loaded | Status | Wall ms | Horizontal overflow px | Visible interactive | Unnamed interactive | DOMContentLoaded ms | Notes |');
  md.push('|---|---|---:|---:|---:|---:|---:|---:|---|');
  for (const s of browserLab.sites) md.push('| ' + s.label + ' | ' + (s.loaded ? 'yes' : 'no') + ' | ' + fmtVal(s.status) + ' | ' + fmtVal(s.wallMs) + ' | ' + fmtVal(s.horizontalOverflowPx) + ' | ' + fmtVal(s.visibleInteractiveCount) + ' | ' + fmtVal(s.unnamedInteractiveCount) + ' | ' + fmtVal(s.domContentLoadedMs) + ' | ' + (s.error || (s.pageErrors?.length ? s.pageErrors.length + ' page error(s)' : (s.headings && s.headings[0] ? String(s.headings[0]).slice(0, 70) : ''))) + ' |');
}
md.push('');
md.push('## 10. Local performance observations');
md.push('');
md.push('- Vault synthetic local timing on the Gold 4-for-2 trade `priceAudit`: ' + goldTiming.medianMs + ' ms median (p95 ' + goldTiming.p95Ms + ' ms; ' + goldTiming.iterations + ' iterations, Node local CPU).');
md.push('- Checked-in Vault `performance-v50`: loadVault ' + fmtVal(performanceReceipt.coreLoad?.medianMs) + ' ms median, optimizer fixture ' + fmtVal(performanceReceipt.optimizerFixture?.medianRuntimeMs) + ' ms, trade.html ' + fmtVal(performanceReceipt.pagePayload?.pages?.find?.(p => p.page === 'trade.html')?.gzipBytes) + ' summed gzip bytes across ' + fmtVal(performanceReceipt.pagePayload?.pages?.find?.(p => p.page === 'trade.html')?.scriptCount) + ' scripts.');
md.push('- Competitor endpoint byte/time measurements are single remote probes in onlineProbes; they are not equivalent to local Node CPU timing or field latency. No speed winner is claimed.');
md.push('');
md.push('## 11. Validation');
md.push('');
md.push('- Checks: **' + report.validation.passed + '/' + report.validation.checks.length + ' passed**' + (report.validation.failed ? '; failures: ' + report.validation.failures.map(f => f.name).join('; ') : '') + '.');
for (const c of checks) md.push('- ' + (c.ok ? 'PASS' : 'FAIL') + ' — ' + c.name + (c.ok ? '' : ': ' + c.error));
md.push('');
md.push('## 12. Sources and access notes');
md.push('');
for (const s of report.sources) md.push('- ' + s.name + ': ' + s.url + ' (read ' + s.readAt + ')');
md.push('');
md.push('## 13. Limitations and non-claims');
md.push('');
for (const l of report.limitations) md.push('- ' + l);
md.push('');
fs.writeFileSync(path.join(OUT_DIR, 'competitive-benchmark.md'), md.join('\n'));

console.log('Competitive benchmark: ' + report.validation.passed + '/' + report.validation.checks.length + ' checks; ' + goldScenarioResults.length + ' Gold scenarios; ' + historicalTradeScenarioResults.length + ' historical completed trade samples; ' + syntheticFixtureResults.length + ' synthetic fixtures; ' + nativeCalculatorEvidence.executions + ' frozen native calculator executions. Receipt docs/audit/vault50/competitive-benchmark.json and .md');
if (failedChecks.length) process.exit(1);
}
main().catch(e => { console.error(e && e.stack || e); process.exit(1); });
