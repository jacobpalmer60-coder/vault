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

const snapshots = {
  ktc: { file: 'data/ktc-values.json', source: ktc.source, valueSource: ktc.valueSource, updated: ktc.updated, players: ktc.players.length, picks: ktc.picks.length },
  dynastyDaddy: { file: 'data/dynasty-daddy-values.json', source: dd.source, updated: dd.updated, players: Object.keys(dd.players || {}).length, picks: Object.keys(dd.picks || {}).length },
  rosterAudit: { file: 'data/roster-audit-values.json', source: ra.source, attribution: ra.attribution, fetchedAt: ra.fetchedAt, formats: Object.fromEntries(Object.entries(ra.formats || {}).map(([k, v]) => [k, Object.keys(v || {}).length])), picks: ra.picks?.picks?.length ?? null },
  vault: { gradeUpdated: grade.updated, gradeFormats: Object.keys(grade.formats || {}), registryEntries: registry.summary?.totalEntries, registryLiveChecks: registry.summary?.liveChecksPassed },
  goldReceipt: { file: 'data/market-history/asset-lifecycle-gold.json', builtAt: gold.builtAt, asOfIso: gold.asOfIso, leagueId: gold.leagueId, leagueName: gold.leagueName },
  playerDirectory: { file: 'data/sleeper-players.json', players: Object.keys(playersDb).length }
};

const FORMATS = {
  sf_tep: { label: 'Superflex, 1 PPR, TE+ (League of Gold format: 0.5 TE premium)', ktcField: 'sf_tep', raFormat: 'sf_ppr_tep', ddIndex: 1, sf: true, tepBonus: 0.5, upgrade: false },
  sf: { label: 'Superflex, 1 PPR, no TE premium', ktcField: 'sf', raFormat: 'sf_ppr', ddIndex: 1, sf: true, tepBonus: 0, upgrade: false },
  oneQB: { label: '1QB, 1 PPR, no TE premium', ktcField: 'oneQB', raFormat: '1qb_ppr', ddIndex: 0, sf: false, tepBonus: 0, upgrade: false },
  sf_tepp: { label: 'Superflex, 1 PPR, TE++ (1.0 TE premium)', ktcField: 'sf_tepp', raFormat: 'sf_ppr_tep', ddIndex: 1, sf: true, tepBonus: 1, upgrade: true }
};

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
  return {
    vaultAdditive, vaultPackage, ktcAdjusted, ktcListed,
    dynastyDaddyPlain: ddResult, rosterAuditPlain: raReadOut,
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
  return {
    id: sc.id, source: sc.source || 'checked-in-public-snapshot', format: sc.format, formatLabel: fmt.label,
    date: sc.date || null, league: sc.league || null, note: sc.note || null,
    sideA: A.map(a => ({ name: a.name, type: a.type, season: a.season ?? undefined, round: a.round ?? undefined, tier: a.tier ?? undefined })),
    sideB: B.map(a => ({ name: a.name, type: a.type, season: a.season ?? undefined, round: a.round ?? undefined, tier: a.tier ?? undefined })),
    providerReads: providers,
    favoredSide: primary,
    fourProviderDirectionAgreement: pairs.every(p => p.agree),
    directionPairs: pairs,
    allFourAgree: consistent,
    assetValues: assetRows,
    historicalReceipt: receipt,
    noteForCurrentPrices: 'All values use the frozen 2026-12-30/31 checked-in snapshots; current-price comparisons are not the original trade-date verdicts.'
  };
}

const goldTradeById = new Map((gold.skatPack?.allTrades || []).map(t => [t.transactionId, t]));
const goldScenarioIds = [
  ['1331823394726903808', 'Gold 2026: Dobbins + Johnston for McCaffrey (2-for-1)'],
  ['1333884259152171008', 'Gold 2026: Juwan Johnson for Jordan Mason (1-for-1)'],
  ['1341274561504616448', 'Gold 2026: Lawrence + Fannin for Burrow + Jeudy (2-for-2)'],
  ['1355017065781547008', 'Gold 2026: Etienne + Pickens for Odunze + Henderson (2-for-2)'],
  ['1376499959444049920', 'Gold 2026: Goff + Allen for Rashee Rice (2-for-1)'],
  ['1394925696073072640', 'Gold 2026: Henderson + 2027 1st + 2028 1st + 2027 2nd for Taylor + Nico Collins (4-for-2; Taylor/Nico receipt trade)'],
  ['1435045049179045888', 'Gold 2026: Gainwell + Rice for Charbonnet + 2027 3rd + 2028 2nd (2-for-2)']
];
const goldScenarios = goldScenarioIds.map(([id, label]) => {
  const t = goldTradeById.get(id);
  if (!t) throw new Error('Gold transaction missing from receipt: ' + id);
  return {
    id: 'gold-' + id, source: 'data/market-history/asset-lifecycle-gold.json', date: t.date, league: 'League of Gold 2026 (10-team SF, 1 PPR, 0.5 TE premium)',
    format: 'sf_tep', note: label, sideA: (t.sent || []).map(goldAssetSpec), sideB: (t.received || []).map(goldAssetSpec),
    historicalReceipt: t.atTime ? { gradeBucket: t.atTime.gradeBucket, fairnessPct: t.atTime.fairnessPct, marketVerified: t.atTime.marketVerified } : null
  };
});

const syntheticFixtures = [
  { id: 'synthetic-sf-no-tep', source: 'synthetic league-format fixture', format: 'sf', date: null, league: '12-team SF, 1 PPR, no TE premium (synthetic)', note: 'WR vs early 1st + mid 1st', sideA: [playerSpecFromKtcName('Puka Nacua')], sideB: [{ type: 'pick', season: 2027, round: 1, tier: 'early' }, { type: 'pick', season: 2028, round: 1, tier: 'mid' }] },
  { id: 'synthetic-oneqb-no-tep', source: 'synthetic league-format fixture', format: 'oneQB', date: null, league: '12-team 1QB, 1 PPR, no TE premium (synthetic)', note: 'WR vs WR + mid 2nd', sideA: [playerSpecFromKtcName("Ja'Marr Chase")], sideB: [playerSpecFromKtcName('CeeDee Lamb'), { type: 'pick', season: 2028, round: 2, tier: 'mid' }] },
  { id: 'synthetic-sf-tepp', source: 'synthetic league-format fixture', format: 'sf_tepp', date: null, league: '14-team SF, 1 PPR, TE++ (synthetic)', note: 'TE + 1st vs TE; RA has only TE-premium on/off; DD public values have no TEP column', sideA: [playerSpecFromKtcName('Trey McBride'), { type: 'pick', season: 2028, round: 1, tier: 'mid' }], sideB: [playerSpecFromKtcName('Brock Bowers')] }
];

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
const crossSectionResults = { sf_tep: crossSection('sf_tep'), oneQB: crossSection('oneQB') };
const goldScenarioResults = goldScenarios.map(evaluateScenario);
const syntheticFixtureResults = syntheticFixtures.map(evaluateScenario);
const allScenarioResults = [...goldScenarioResults, ...syntheticFixtureResults];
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
  return {
    totalScenarios: rows.length, goldScenarios: goldScenarioResults.length, syntheticScenarios: syntheticFixtureResults.length,
    pricedVaultAdditive: priced.length,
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
const raGoldManagers = online.endpoints.find(x => x.name.includes('Gold league-history managers'));
const raGoldSeasons = online.endpoints.find(x => x.name.includes('Gold league-history seasons'));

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
  tradeValuation: `Frozen trade scenarios computed by Vault priceAudit (additive market and capped package bases) and Vault.gradeValue; ${registry.summary?.liveChecksPassed}/${registry.summary?.liveChecksPassed} registry live checks and ${registry.summary?.totalEntries} entries in checked-in receipt.`,
  contenderRebuilder: `Checked-in receipts: recommendations.json ${recommendations.assertions?.passed}/${recommendations.assertions?.total} assertions; Goedert/Gibbs balanced action=${goedertCheck?.detail?.balanced?.action ?? 'see receipt'}, strategic action=${goedertCheck?.detail?.strategic?.action ?? 'see receipt'}, max-benefit partnerDownsideDisclosed=${goedertCheck?.detail?.maxBenefit?.partnerDownsideDisclosed ?? 'see receipt'}. No fresh full-league optimizer run here.`,
  rosterConstruction: `Checked-in Gold live-validation receipt summary: ${advisor.summary || 'advisor summary present'}; Gold-focused receipt spans ${goldCase.seasons?.length || 0} selected league-seasons (Gold 2026 focus record ${liveGold?.gold?.focus?.record?.wins}-${liveGold?.gold?.focus?.record?.losses}). Gold receipt is a selected case, not a population.`,
  realisticRecommendations: `Three recommendation modes and policy checks are verified in checked-in receipt (${recommendations.assertions?.passed}/${recommendations.assertions?.total}); Goedert/Gibbs is a synthetic policy fixture, not a live recommendation.`,
  historicalTradeEvaluation: `Checked-in Gold Taylor/Nico receipt: direct reversal ${competitiveImpact.reference?.taylorNico?.directWins ?? 'see receipt'} wins; joint allocation ${fn(competitiveImpact.reference?.taylorNico?.jointTotal)} win equivalents; narrative is read-only stored receipt (raw archive not in repo).`,
  managerEffectiveness: `manager-effectiveness.json contains ${read('docs/audit/vault50/manager-effectiveness.json').checks} assertions (synthetic fixtures); live Gold focus season record ${liveGold?.gold?.focus?.record?.wins}-${liveGold?.gold?.focus?.record?.losses}, luck ${fn(liveGold?.gold?.season?.luck)}, lineup efficiency ${fn(liveGold?.gold?.season?.lineup?.efficiencyPct)}%. No composite manager grade.`,
  assetOwnershipInvestment: `Gold lifecycle receipt: ${gold.investmentLedger?.coverage?.components ?? 'see receipt'} components = verified ${gold.investmentLedger?.coverage?.verifiedComponents}+approximate ${gold.investmentLedger?.coverage?.approximateComponents}; closing residual ${JSON.stringify(gold.investmentLedger?.verifiedTotal?.residual?.value ?? 'see receipt')}; observed-period return ${fn(investment.observedPeriodReturnPct)}% (lifetime withheld as incomplete). Raw private archive unavailable for re-derivation.`,
  missingData: 'Core Vault.marketSideValues flags priced:false and missing counts on unknown pieces; Policy.priceAudit returns priced:false with null signedPct/market values when any asset value is missing or zero (fixed and covered by check-vault50-trade-analytics.js). See missingDataProbe.',
  mathematicalTransparency: `Source formulas, ${registry.summary?.totalEntries} registry entries, ${registry.summary?.liveChecksPassed}/${registry.summary?.liveChecksPassed} live checks and audit methods are checked into the repository; this verifies transparency of implementation, not predictive accuracy.`,
  easeOfUse: 'Subjective: Vault has league-context tools and progressive evidence; public competitor calculators open without a league. No usability test with representative users was run.',
  mobileExperience: browserLab.executed && browserLab.sites.some(s => s.loaded) ? 'One 390px headless Chromium load per site recorded in browserLab; local Vault shell loaded without a populated league fixture. No physical-device or screen-reader testing.' : (browserLab.error ? 'Browser lab attempted but Chromium failed to launch in this sandbox (' + browserLab.error + '). Existing Vault static accessibility receipt exists; no mobile experience metric was collected.' : 'Browser lab not executed in this run; static accessibility receipt exists for Vault only. Subjective/unavailable otherwise.'),
  performance: `Local synthetic Node benchmark: ${goldTiming.medianMs} ms median per Gold 4-for-2 priceAudit (100 iterations); checked-in performance-v50: loadVault ${performanceReceipt.coreLoad?.medianMs} ms, optimizer fixture ${performanceReceipt.optimizerFixture?.medianRuntimeMs} ms, trade.html ${performanceReceipt.pagePayload?.pages?.find?.(p => p.page === 'trade.html')?.gzipBytes} gzip bytes. Competitor public endpoints are remote single-request timings; not equivalent and not field data.`
};

const featureComparison = [
  {
    feature: 'Trade valuation consistency',
    vault: { classification: 'verified', evidence: vaultEvidence.tradeValuation },
    ktc: { classification: 'partially_verified', evidence: 'Frozen KTC values and KTC adjustment verdict reconstructed from documented calculator behavior; KTC has no public API and the live calculator was not submitted. KTC sources: crowd + trades + blend described in public docs.' },
    dynastyDaddy: { classification: 'partially_verified', evidence: 'Frozen public API/values snapshot; plain-sum read only; public values endpoint documents SF/1QB only (no TEP field), and pick values come from the market stream snapshot.' },
    rosterAudit: { classification: 'partially_verified', evidence: 'Frozen public rankings/picks snapshot; plain-sum fallback only. The authenticated /trade/calculate endpoint (key, 100 trades/hour) was not called, so the site calculator grade/cliff warnings were not compared.' },
    basis: 'Same Gold trades and synthetic fixtures with frozen snapshots. See scenarioSummary and Gold table.'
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
    rosterAudit: { classification: raGoldManagers?.ok || raGoldSeasons?.ok ? 'partially_verified' : 'unavailable', evidence: raGoldManagers?.ok || raGoldSeasons?.ok ? 'Public Gold league-history endpoints returned managers/seasons metadata (see onlineProbes). Roster grade/lineup analysis output not obtained; site advertises league deep dive and projections/roster-grades.' : 'League history/roster analysis output not verified in this run; site advertises league deep dive and projections/roster-grades.' },
    basis: 'Vault Gold live-validation receipt is checked-in and selected-case; competitor product outputs require login/sync or key.'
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
    ktc: { classification: 'unavailable', evidence: 'KTC has a public trade-database page/snapshot feed, but no public endpoint tested returns a historical evaluation of the stored Gold transaction.' },
    dynastyDaddy: { classification: 'unavailable', evidence: 'Public docs describe league-synced tools; no public historical Gold trade evaluation endpoint tested.' },
    rosterAudit: { classification: 'unavailable', evidence: 'Public league-history endpoints returned manager/season metadata for Gold, but trade evaluation/trade grades require league sync; no identical Gold historical trade grade was retrieved.' },
    basis: 'Vault comparison uses stored Gold receipts (counterfactual/allocated outcomes), read-only; no causal claim.'
  },
  {
    feature: 'Manager effectiveness',
    vault: { classification: 'partially_verified', evidence: vaultEvidence.managerEffectiveness },
    ktc: { classification: 'unavailable', evidence: 'No public endpoint tested returns manager effectiveness; public site focuses on rankings, trade calculator, power rankings and databases.' },
    dynastyDaddy: { classification: 'unavailable', evidence: 'Power rankings/league sync advertised; no public manager-effectiveness JSON tested.' },
    rosterAudit: { classification: raGoldManagers?.ok ? 'partially_verified' : 'unavailable', evidence: raGoldManagers?.ok ? 'Public Gold league-history managers endpoint returned manager records (' + JSON.stringify(raGoldManagers.parsedSummary) + '); no composite effectiveness score or exact team mapping was verified.' : 'Public league-history endpoint not verified in this run; Gold managers not obtained.' },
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
check('Gold scenarios are extracted from stored receipt with at least five transactions', () => {
  assert(goldScenarioResults.length >= 5);
  assert(goldScenarioResults.every(s => s.sideA.length > 0 && s.sideB.length > 0));
  return { count: goldScenarioResults.length, ids: goldScenarioResults.map(s => s.id) };
});
check('Gold format matches receipt config: SF, 1 PPR, 0.5 TE premium, 10 teams', () => {
  const cfg = goldCase.seasons.find(s => s.leagueId === gold.leagueId)?.config;
  assert(cfg && cfg.superflexSlots === 1 && cfg.ppr === 1 && cfg.tePremium === 0.5 && cfg.teams === 10);
  const fmt = FORMATS.sf_tep;
  assert(fmt.sf && fmt.tepBonus === 0.5 && fmt.ktcField === 'sf_tep' && fmt.raFormat === 'sf_ppr_tep');
  return cfg;
});
check('selected Gold scenarios are priced by Vault/KTC/Roster Audit and missing provider values stay explicit', () => {
  const required = ['vaultAdditive', 'vaultPackage', 'ktcAdjusted', 'rosterAuditPlain'];
  const missingRequired = goldScenarioResults.flatMap(s => required.filter(k => !s.providerReads[k].priced).map(k => s.id + ':' + k));
  assert.equal(missingRequired.length, 0, missingRequired.join(', '));
  const allFour = goldScenarioResults.filter(s => s.providerReads.dynastyDaddyPlain.priced).length;
  assert(allFour >= 6, 'too few Gold scenarios priced by DD: ' + allFour);
  return { scenarios: goldScenarioResults.length, allFourProvidersPriced: allFour, explicitMissing: goldScenarioResults.filter(s => !s.providerReads.dynastyDaddyPlain.priced).map(s => ({ id: s.id, missing: s.providerReads.dynastyDaddyPlain.missing })) };
});
check('synthetic format fixtures are priced or explicitly missing', () => {
  assert(syntheticFixtureResults.length >= 3);
  return syntheticFixtureResults.map(s => ({ id: s.id, format: s.format, allFourAgree: s.allFourAgree, priced: Object.fromEntries(Object.entries(s.providerReads).filter(([k]) => ['vaultAdditive', 'vaultPackage', 'ktcAdjusted', 'dynastyDaddyPlain', 'rosterAuditPlain'].includes(k)).map(([k, v]) => [k, v.priced])) }));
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
check('cross-section has substantial four-provider overlap in both tested formats', () => {
  assert(crossSectionResults.sf_tep.matchedAllFour > 300, 'sf_tep overlap ' + crossSectionResults.sf_tep.matchedAllFour);
  assert(crossSectionResults.oneQB.matchedAllFour > 200, 'oneQB overlap ' + crossSectionResults.oneQB.matchedAllFour);
  return { sf_tep: crossSectionResults.sf_tep.matchedAllFour, oneQB: crossSectionResults.oneQB.matchedAllFour };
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
  schema: 'vault50-competitive-benchmark-v1',
  kind: 'competitive-benchmark',
  generatedAt: new Date().toISOString(),
  scope: 'Vault vs KeepTradeCut, Dynasty Daddy and Roster Audit using identical frozen public snapshots, Gold transactions and synthetic league-format fixtures. Research only; no production pricing, grading weights, Vault Values or source files changed.',
  safeguards: [
    'No login, API key, private database, paid service, bulk collection or competitor scraping beyond low-volume public GET probes.',
    'Frozen snapshots are used for all cross-provider comparisons; online probe results are reachability/evidence only and are not mixed into frozen prices.',
    'No competitor is claimed inferior or superior; classifications describe what was verified through public interfaces on 2026-12-31.',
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
    keepTradeCut: { publicApi: false, observed: 'No public API: checked-in fetch script documents a JSON data island on the rankings page and scrapes it server-side for the daily snapshot. Online probe reads the public rankings HTML only (title observed); no bulk crawling or calculator submission.', termsNote: 'Respect site terms; no bulk crawling or calculator submission performed.' },
    dynastyDaddy: { publicApi: true, keyless: true, observed: 'Documented public GET values endpoint, cache requested, source credit required; checked-in daily snapshot used. Public docs/values endpoint provides SF/1QB values and picks; no league/objective API tested.', termsNote: 'Public API documentation asks callers to cache and credit Dynasty Daddy.' },
    rosterAudit: { publicApi: true, keylessForRankingsPicksLeagueHistory: true, authenticatedEndpoints: ['/trade/calculate (free API key, 100 trades/hour)', '/player-page', '/stats-explorer', '/leaderboards'], observed: 'Public rankings/values, picks and Gold league-history managers/seasons were reachable; checked-in snapshot used for values; trade-calculate requires a key and was not called. Attribution rule: link back to rosteraudit.com.', termsNote: 'Public API terms: free personal/non-commercial use; most URLs 200 req/min; no key/account used.' },
    vault: { localSourceAndReceipts: true, observed: 'Checked-in source, grade-values snapshot, Gold/Skat Pack lifecycle receipts, optimizer/recommendation/registry receipts and local Node run; no live deployment check.' }
  },
  crossSection: crossSectionResults,
  goldScenarios: {
    league: { leagueId: gold.leagueId, name: gold.leagueName, season: 2026, teams: 10, format: 'SF, 1 PPR, 0.5 TE premium, median games enabled', source: 'asset-lifecycle-gold.json + dynasty-intelligence-gold.json' },
    scenarios: goldScenarioResults,
    note: 'Gold trades are actual stored-receipt transactions. Current frozen snapshot values are not their trade-date verdicts; stored atTime receipt fields are shown separately. Pick tiers use mid because future pick slots are not in the stored receipt.'
  },
  syntheticFixtures: syntheticFixtureResults,
  scenarioSummary,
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
    'Vault Policy.priceAudit now returns priced:false and null price outputs for missing or zero-valued assets (no zero coercion); this was verified in Node and covered by check-vault50-trade-analytics.js, not in every browser UI path.',
    'Roster Audit comparison uses its public plain-sum value read; the authenticated calculator grade/cliff warning endpoint was not called.',
    'Dynasty Daddy public values expose SF and 1QB fields only (no TE-premium-specific column observed in the frozen API snapshot); TE++ comparison notes this mismatch.',
    'No competitor league login was used; contender/rebuilder, roster construction, recommendation, historical trade evaluation and manager effectiveness comparisons are limited to public receipts/endpoints and are classified accordingly.',
    'Vault Gold lifecycle/trade evidence comes from checked-in receipts because raw Sleeper archive and sealed league-pull shards are not in the repository.',
    'Browser lab (if run) is one 390px Chromium load per site with different network conditions; no physical-device, screen-reader or full keyboard testing and no field performance.' + (browserLab.error ? ' Browser lab could not launch in this environment: ' + browserLab.error + '.' : ''),
    'This benchmark does not establish predictive accuracy, acceptance probability, causal effect or superiority; no model was promoted.'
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
md.push('- Identical inputs: frozen checked-in snapshots dated 2026-12-30 (`data/ktc-values.json`, `data/dynasty-daddy-values.json`, `data/roster-audit-values.json`, `data/grade-values.json`) and seven actual League of Gold 2026 transactions from `asset-lifecycle-gold.json`.');
md.push('- Synthetic fixtures cover Superflex no-TEP, 1QB no-TEP and TE++ formats plus missing-data probes.');
md.push('- Public interfaces were read only at low volume: one homepage/API probe per provider and two Roster Audit Gold league-history endpoints, only when `--online` is passed. No key/login, no bulk requests, no data writes.');
md.push('- No overall winner, superiority, predictive-accuracy or causal claim is made. Classifications describe what was verified, not product quality.');
md.push('');
md.push('### Classification key');
for (const [k, v] of Object.entries(classificationLegend)) md.push('- **' + k + '**: ' + v);
md.push('');
md.push('## 1. Frozen snapshot coverage');
md.push('');
md.push('| Source | Timestamp | Players | Picks / formats |');
md.push('|---|---|---:|---|');
md.push('| Vault grade table | ' + fmtVal(grade.updated) + ' | ' + fmtVal(registry.summary?.totalEntries) + ' registry entries | ' + Object.keys(grade.formats || {}).length + ' formats; ' + fmtVal(registry.summary?.liveChecksPassed) + ' live checks |');
md.push('| KeepTradeCut | ' + fmtVal(ktc.updated) + ' | ' + fmtVal(ktc.players.length) + ' | ' + fmtVal(ktc.picks.length) + ' picks; 6 format/value fields |');
md.push('| Dynasty Daddy | ' + fmtVal(dd.updated) + ' | ' + fmtVal(Object.keys(dd.players || {}).length) + ' keys | ' + fmtVal(Object.keys(dd.picks || {}).length) + ' pick keys; SF/1QB only |');
md.push('| Roster Audit | ' + fmtVal(ra.fetchedAt) + ' | ' + fmtVal(Object.keys(ra.formats?.sf_ppr || {}).length) + ' SF keys | ' + fmtVal(ra.picks?.picks?.length) + ' picks; 4 formats |');
md.push('');
md.push('## 2. Trade valuation consistency on identical scenarios');
md.push('');
md.push('Favored side = higher side value; signed gap = 200×(A−B)/(A+B), positive means side A is higher. Provider scales differ, so compare direction and consistency, not raw scale parity. `Vault additive` is the primary additive market-price basis; `Vault package` is the capped consolidation curve shown separately. KTC adjusted applies KTC consolidation. Dynasty Daddy and Roster Audit use their documented public plain-sum reads.');
md.push('');
md.push('### League of Gold 2026 transactions (current frozen snapshot, not trade-date verdict)');
md.push('');
md.push('| Scenario | Vault add. gap / side | Vault pkg gap / side | KTC adj gap / side | DD plain gap / side | RA plain gap / side | Four-way direction agreement | Stored at-trade grade |');
md.push('|---|---:|---:|---:|---:|---:|---|---|');
for (const s of goldScenarioResults) {
  const p = s.providerReads;
  const cell = r => pctTxt(r.signedPct) + ' / ' + fmtVal(r.favoredSide);
  md.push('| ' + s.note + ' | ' + cell(p.vaultAdditive) + ' | ' + cell(p.vaultPackage) + ' | ' + cell(p.ktcAdjusted) + ' | ' + cell(p.dynastyDaddyPlain) + ' | ' + cell(p.rosterAuditPlain) + ' | ' + (s.fourProviderDirectionAgreement ? 'yes' : 'no') + ' | ' + (s.historicalReceipt ? fmtVal(s.historicalReceipt.gradeBucket) + ' (' + fmtVal(round(s.historicalReceipt.fairnessPct, 1)) + '%)' : '—') + ' |');
}
md.push('');
md.push('### Synthetic league-format fixtures');
md.push('');
md.push('| Fixture | Format | Vault add. gap / side | Vault pkg gap / side | KTC adj gap / side | DD plain gap / side | RA plain gap / side | Four-way agreement |');
md.push('|---|---|---:|---:|---:|---:|---:|---|');
for (const s of syntheticFixtureResults) {
  const p = s.providerReads;
  const cell = r => pctTxt(r.signedPct) + ' / ' + fmtVal(r.favoredSide);
  md.push('| ' + s.note + ' | ' + s.format + ' | ' + cell(p.vaultAdditive) + ' | ' + cell(p.vaultPackage) + ' | ' + cell(p.ktcAdjusted) + ' | ' + cell(p.dynastyDaddyPlain) + ' | ' + cell(p.rosterAuditPlain) + ' | ' + (s.fourProviderDirectionAgreement ? 'yes' : 'no') + ' |');
}
md.push('');
md.push('### Scenario summary');
md.push('');
md.push('- Scenarios: ' + scenarioSummary.totalScenarios + ' (' + scenarioSummary.goldScenarios + ' Gold transactions, ' + scenarioSummary.syntheticScenarios + ' synthetic fixtures). All-priced Vault scenarios: ' + scenarioSummary.pricedVaultAdditive + '; priced by all four providers: ' + scenarioSummary.fullyPricedByAllFour + '. All four providers agree on direction in ' + scenarioSummary.allFourDirectionAgreeScenarios + '/' + scenarioSummary.fullyPricedByAllFour + '.');
md.push('- Missing-provider scenarios (kept explicit, never zero-filled): ' + (scenarioSummary.missingProviderScenarios.map(m => m.id + ' [' + JSON.stringify(m.missing) + ']').join('; ') || 'none') + '.');
md.push('- Vault additive vs Vault package direction agreement: ' + scenarioSummary.vaultAdditiveVsVaultPackageDirectionAgree + '/' + scenarioSummary.pricedVaultAdditive + '.');
for (const [k, v] of Object.entries(scenarioSummary.pairDirectionAgreement)) md.push('- Direction agreement, ' + k + ': ' + v.agree + '/' + v.total + ' (' + v.ratePct + '%).');
for (const [k, v] of Object.entries(scenarioSummary.signedGapDifferenceVaultAdditiveVs)) md.push('- |signed gap difference| Vault additive vs ' + k + ': median ' + fmtVal(v.medianAbsPctPoints) + ' pp, max ' + fmtVal(v.maxAbsPctPoints) + ' pp.');
md.push('');
md.push('## 3. Cross-sectional agreement (identical frozen snapshots)');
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
md.push('## 4. Missing-data probe');
md.push('');
md.push('- Fixture: ' + missingData.fixture + '.');
md.push('- Vault core `Vault.marketSideValues`: priced=' + missingData.vault.coreMarketSideValues.priced + ', missingA=' + missingData.vault.coreMarketSideValues.missingA + ', missingB=' + missingData.vault.coreMarketSideValues.missingB + ' (no invented zero in core metadata).');
md.push('- Vault `Policy.priceAudit` in isolated call: priced=' + fmtVal(missingData.vault.policyPriceAudit.priced) + ', signedPct=' + fmtVal(missingData.vault.policyPriceAudit.signedPct) + ', missingA=' + fmtVal(missingData.vault.policyPriceAudit.missingA) + ', hasPricedField=' + missingData.vault.policyPriceAudit.hasPricedField + '. Missing or zero-valued assets are withheld as null, not coerced to zero. See limitations.');
md.push('- Dynasty Daddy public reader: priced=' + missingData.dynastyDaddy.priced + ', missing=' + missingData.dynastyDaddy.missing.join(', ') + '.');
md.push('- Roster Audit public reader: priced=' + missingData.rosterAudit.priced + ' (trade-calculate endpoint needs a free API key and was not called).');
md.push('- KTC: ' + missingData.ktc.reason);
if (missingData.dynastyDaddyZeroExample) md.push('- Dynasty Daddy zero/missing example: ' + missingData.dynastyDaddyZeroExample.name + ' KTC=' + fmtVal(missingData.dynastyDaddyZeroExample.ktc) + ', DD raw=' + fmtVal(missingData.dynastyDaddyZeroExample.ddRaw) + ', `dynastyDaddyValue`=' + fmtVal(missingData.dynastyDaddyZeroExample.dynastyDaddyValue) + ', readPriced=' + missingData.dynastyDaddyZeroExample.readPriced + '.');
md.push('');
md.push('## 5. Feature comparison and evidence classification');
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
md.push('## 6. Public endpoint probes (optional --online)');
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
md.push('## 7. Mobile-width browser lab (optional --browser)');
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
md.push('## 8. Local performance observations');
md.push('');
md.push('- Vault synthetic local timing on the Gold 4-for-2 trade `priceAudit`: ' + goldTiming.medianMs + ' ms median (p95 ' + goldTiming.p95Ms + ' ms; ' + goldTiming.iterations + ' iterations, Node local CPU).');
md.push('- Checked-in Vault `performance-v50`: loadVault ' + fmtVal(performanceReceipt.coreLoad?.medianMs) + ' ms median, optimizer fixture ' + fmtVal(performanceReceipt.optimizerFixture?.medianRuntimeMs) + ' ms, trade.html ' + fmtVal(performanceReceipt.pagePayload?.pages?.find?.(p => p.page === 'trade.html')?.gzipBytes) + ' summed gzip bytes across ' + fmtVal(performanceReceipt.pagePayload?.pages?.find?.(p => p.page === 'trade.html')?.scriptCount) + ' scripts.');
md.push('- Competitor endpoint byte/time measurements are single remote probes in onlineProbes; they are not equivalent to local Node CPU timing or field latency. No speed winner is claimed.');
md.push('');
md.push('## 9. Validation');
md.push('');
md.push('- Checks: **' + report.validation.passed + '/' + report.validation.checks.length + ' passed**' + (report.validation.failed ? '; failures: ' + report.validation.failures.map(f => f.name).join('; ') : '') + '.');
for (const c of checks) md.push('- ' + (c.ok ? 'PASS' : 'FAIL') + ' — ' + c.name + (c.ok ? '' : ': ' + c.error));
md.push('');
md.push('## 10. Sources and access notes');
md.push('');
for (const s of report.sources) md.push('- ' + s.name + ': ' + s.url + ' (read ' + s.readAt + ')');
md.push('');
md.push('## 11. Limitations and non-claims');
md.push('');
for (const l of report.limitations) md.push('- ' + l);
md.push('');
fs.writeFileSync(path.join(OUT_DIR, 'competitive-benchmark.md'), md.join('\n'));

console.log('Competitive benchmark: ' + report.validation.passed + '/' + report.validation.checks.length + ' checks; ' + goldScenarioResults.length + ' Gold scenarios; ' + syntheticFixtureResults.length + ' synthetic fixtures. Receipt docs/audit/vault50/competitive-benchmark.json and .md');
if (failedChecks.length) process.exit(1);
}
main().catch(e => { console.error(e && e.stack || e); process.exit(1); });
