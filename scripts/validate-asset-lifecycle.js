#!/usr/bin/env node
'use strict';
/* Real-league validation for the universal asset lifecycle engine.
   - Gold (League of Gold 2026): full bounded production pipeline + lifecycle model.
   - Independent verification from raw draft, transaction, roster and weekly
     matchup records (plus direct public API spot checks for draft picks,
     transactions and rosters).
   - Gold8 2024/2025 and Montana 2023/2024/2025 chains reconstructed through the
     same bounded pipeline with period cutoffs and disclosed integrity warnings.
   Writes compact receipts only; no raw rows are stored. No paid service, no
   bulk collection, no Vault Values change. */
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const BASE = 'https://api.sleeper.app/v1';
const GOLD_ID = '1313454100225990656';
const OUT = path.join(ROOT, 'data/market-history/asset-lifecycle-gold.json');
const AL = require('../asset-lifecycle.js');
const { loadVault } = require('./lib-market.js');
const nativeFetch = globalThis.fetch;

const round = (x, d = 2) => Number.isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : null;
const plain = o => o == null ? o : JSON.parse(JSON.stringify(o));
const isoDate = ms => Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : null;
const isoTime = ms => Number.isFinite(ms) ? new Date(ms).toISOString() : null;
const close = (a, b, eps = 1e-6) => (a == null && b == null) || (Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= eps);
const pad2 = n => String(n).padStart(2, '0');
const pickLabel = row => row ? `${row.round}.${pad2(row.draft_slot ?? row.slot)}` : null;
const asList = v => Array.isArray(v) ? v : (v == null ? [] : Object.values(v));
const plainMap = m => m instanceof Map ? Object.fromEntries(m) : (m && typeof m === 'object' ? m : {});
const pickKeyOf = p => `pick:${Number(p.season)}-${Number(p.round)}-${String(p.originalHandle ?? p.original ?? p.roster_id)}`;

function makeFetch(counter) {
  return async (url, opts) => {
    const u = String(url);
    if (/^https?:\/\//.test(u)) {
      counter.remote++;
      const res = await nativeFetch(u, opts);
      try { counter.bytes += (await res.clone().arrayBuffer()).byteLength; } catch (e) {}
      return res;
    }
    counter.local++;
    const p = u.split('?')[0].replace(/^\.\//, '').replace(/^\//, '');
    const fp = path.join(ROOT, decodeURIComponent(p));
    if (!fs.existsSync(fp)) return new Response('not found', { status: 404 });
    const b = fs.readFileSync(fp); counter.bytes += b.length;
    return new Response(b, { status: 200 });
  };
}
async function api(endpoint, counter) {
  let lastErr = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    counter.remote++;
    try {
      const res = await nativeFetch(BASE + endpoint, { signal: AbortSignal.timeout(20000), headers: { 'user-agent': 'vault-asset-lifecycle-validation/1.0' } });
      if (res.status === 404) return null;
      if (res.status === 429 || res.status >= 500 || !res.ok) throw new Error('HTTP ' + res.status);
      const text = await res.text(); counter.bytes += text.length;
      return JSON.parse(text);
    } catch (e) { lastErr = e; await new Promise(r => setTimeout(r, 350 * (attempt + 1))); }
  }
  throw new Error(endpoint + ': ' + (lastErr && lastErr.message || 'request failed'));
}

/* Independent ownership-week arithmetic. Deliberately does not call Vault.ownershipProduction
   or the lifecycle engine: it reads raw weekly matchup rows and applies the documented
   conservative completed-week boundary directly. */
function independentProduction(pid, owner, acqAt, depAt, ev, asOfMs, pos, level) {
  const season = Number(ev.season);
  const sep1 = new Date(Date.UTC(season, 8, 1));
  const monday = 1 + (8 - sep1.getUTCDay()) % 7;
  const kickoff = Date.UTC(season, 8, monday + 3);
  const weekMs = 7 * 86400000;
  const firstComplete = kickoff + 5 * 86400000 + 12 * 3600000;
  const completed = ms => Math.max(0, Math.min(season <= 2020 ? 17 : 18, 1 + Math.floor((ms - firstComplete) / weekMs)));
  const from = acqAt, until = Math.min(asOfMs, depAt ?? asOfMs);
  const throughEvidence = Math.max(Number(ev.through) || 0, Number(ev.playoffThrough) || 0);
  const out = {
    season, starts: 0, bench: 0, points: 0, benchPoints: 0, pointWeeks: 0, benchPointWeeks: 0, covered: 0, missing: 0,
    partial: false, usage: [], replacementAdjusted: null
  };
  if (!Number.isFinite(from) || !Number.isFinite(until) || until <= kickoff || from >= Date.UTC(season + 1, 1, 1)) {
    out.points = null;
    if (Number.isFinite(level)) out.replacementAdjusted = { status: 'known', starter: 0, bench: 0, total: 0, eligibleStarts: 0, eligibleBench: 0, missing: 0, position: pos, replacementLevel: level };
    return out;
  }
  const through = Math.min(throughEvidence, completed(until));
  const before = from < kickoff ? 0 : completed(from);
  const startWeek = Number(ev.settings?.start_week ?? 1);
  const first = Math.max(startWeek, from < kickoff ? 1 : before + 2);
  const rosterMap = ev.rosterByOwner instanceof Map ? ev.rosterByOwner : new Map(Object.entries(ev.rosterByOwner || {}));
  const rid = rosterMap.get(String(owner));
  const matchups = ev.matchups instanceof Map ? ev.matchups : new Map(Object.entries(ev.matchups || {}));
  if (first <= through) {
    if ((ev.missingWeeks || []).length || rid == null) {
      out.partial = true; out.missing += through - first + 1;
    } else {
      for (let w = first; w <= through; w++) {
        const rows = matchups.get(w);
        const m = Array.isArray(rows) ? rows.find(x => String(x.roster_id) === String(rid)) : null;
        if (!Array.isArray(m?.starters) || !Array.isArray(m?.players)) { out.missing++; out.partial = true; continue; }
        const started = m.starters.map(String).includes(String(pid));
        const held = m.players.map(String).includes(String(pid));
        if (!started && !held) { out.missing++; out.partial = true; continue; }
        out.covered++;
        const raw = m.players_points?.[String(pid)];
        const pts = Number.isFinite(raw) ? Number(raw) : null;
        out.usage.push({ season, week: w, started, points: pts, rawPlayersPoints: raw, rosterId: String(m.roster_id) });
        if (started) {
          out.starts++;
          if (pts != null) { out.points += pts; out.pointWeeks++; } else { out.missing++; out.partial = true; }
        } else {
          out.bench++;
          if (pts != null) { out.benchPoints += pts; out.benchPointWeeks++; } else { out.missing++; out.partial = true; }
        }
      }
    }
  }
  out.points = (out.pointWeeks || (!out.starts && out.covered)) ? out.points : null;
  if (Number.isFinite(level)) {
    let rs = 0, rb = 0, es = 0, eb = 0, rm = 0, rp = out.partial;
    for (const u of out.usage) {
      if (u.points == null) { rm++; rp = true; continue; }
      const surplus = u.points - level;
      if (u.started) { es++; rs += surplus; } else { eb++; rb += surplus; }
    }
    out.replacementAdjusted = {
      status: rm ? (es + eb ? 'partial' : 'unavailable') : 'known', starter: es ? rs : 0, bench: eb ? rb : 0, total: rs + rb,
      eligibleStarts: es, eligibleBench: eb, missing: rm, position: pos, replacementLevel: level
    };
  }
  return out;
}

function rawTxSides(tx, handle = '1') {
  const h = String(handle);
  const adds = tx?.adds || {}, drops = tx?.drops || {};
  const received = Object.entries(adds).filter(([, to]) => String(to) === h).map(([pid]) => String(pid)).sort();
  const sent = Object.entries(drops).filter(([, from]) => String(from) === h).map(([pid]) => String(pid)).sort();
  const draftPicks = tx?.draft_picks || [];
  const receivedPicks = draftPicks.filter(p => p.owner_id != null && String(p.owner_id) === h && String(p.previous_owner_id) !== h)
    .map(p => `${Number(p.season)}-${Number(p.round)}-${String(p.roster_id)}`).sort();
  const sentPicks = draftPicks.filter(p => p.previous_owner_id != null && String(p.previous_owner_id) === h && String(p.owner_id) !== h)
    .map(p => `${Number(p.season)}-${Number(p.round)}-${String(p.roster_id)}`).sort();
  return { sentPlayers: sent, receivedPlayers: received, sentPicks, receivedPicks };
}
function holderFromTeams(teams, pid) {
  const id = String(pid);
  for (const t of teams || []) if ((t.rosterPlayers || []).map(String).includes(id)) return String(t.rosterId);
  return null;
}
/* Independent raw-matchup recount for the Jonathan Taylor/Nico Collins direct reversal.
   Reads raw weekly roster rows, players_points, custom_points, matchup ids, roster slots
   and the league median setting. It does not call Vault.realizedTradeImprovement, the
   shared lineup optimizer or the joint allocation engine. */
function independentJtNicoRecount({ hist, lcSeason, playerInfo, txId, skatHandle = '1' }) {
  const ev = lcSeason?.evidence || {};
  const matchups = ev.matchups instanceof Map ? ev.matchups : new Map(Object.entries(ev.matchups || {}));
  const rosterByOwner = ev.rosterByOwner instanceof Map ? ev.rosterByOwner : new Map(Object.entries(ev.rosterByOwner || {}));
  const slots = (hist?.slots || lcSeason?.slots || []).filter(s => !['BN', 'IR', 'TAXI'].includes(String(s).toUpperCase()));
  const slotEligible = slot => {
    const s = String(slot).toUpperCase();
    if (['QB', 'RB', 'WR', 'TE', 'K', 'DEF'].includes(s)) return [s];
    if (s === 'FLEX') return ['RB', 'WR', 'TE'];
    if (s === 'SUPER_FLEX' || s === 'SUPERFLEX' || s === 'OP') return ['QB', 'RB', 'WR', 'TE'];
    if (s === 'WRRB_FLEX') return ['RB', 'WR'];
    if (s === 'REC_FLEX') return ['WR', 'TE'];
    return null;
  };
  const eligibility = slots.map(slotEligible);
  const unsupported = reason => ({ supported: false, reason, matchesEngine: false, weeks: 0, rows: [], changedWeeks: [], sums: null });
  if (!slots.length || eligibility.some(x => !x)) return unsupported('unsupported-slots');
  if (asList(ev.missingWeeks).length) return unsupported('missing-evidence-weeks');
  const through = Number(ev.through);
  if (!Number.isInteger(through) || through < 1) return unsupported('no-completed-weeks');
  const rawTx = (hist?.transactions || []).find(t => String(t.transaction_id) === String(txId));
  if (!rawTx) return unsupported('raw-transaction-not-found');
  const franchiseMap = hist?.franchiseMap || {};
  const handleOfRid = rid => String(franchiseMap[String(rid)] ?? '');
  const ids = asList(rawTx.roster_ids).map(rid => handleOfRid(rid)).filter(Boolean);
  if (ids.length !== 2 || !ids.includes(String(skatHandle))) return unsupported('raw-transaction-teams');
  const adds = rawTx.adds || {};
  const incoming = ids.map(h => Object.entries(adds).filter(([, rid]) => handleOfRid(rid) === h).map(([pid]) => String(pid)).sort());
  if (!incoming.flat().length || incoming.flat().length !== Object.keys(adds).length) return unsupported('raw-transaction-players');
  const ridOf = ids.map(h => { const rid = rosterByOwner.get(h); return rid == null ? null : String(rid); });
  if (ridOf.some(x => !x)) return unsupported('roster-mapping');
  const skatIndex = ids.indexOf(String(skatHandle));
  if (skatIndex < 0) return unsupported('skat-side');
  const points = new Map(), conflicts = new Set();
  function bestLineup(pool) {
    const list = [];
    for (const id of pool) {
      const info = playerInfo?.[id] || {};
      // Match the engine's documented rule: raw Sleeper position (playersDb[id].position), not the KTC display fallback.
      const pos = String(info.position || info.fantasyPos || '').toUpperCase();
      if (!pos) return null;
      if (!eligibility.some(ps => ps.includes(pos))) continue;
      if (conflicts.has(id) || !points.has(id)) return null;
      list.push({ pos, pts: points.get(id) });
    }
    const m = slots.length, full = 1 << m, memo = new Map();
    function solve(i, mask) {
      if (i === list.length) return 0;
      const key = i * full + mask;
      if (memo.has(key)) return memo.get(key);
      let best = solve(i + 1, mask);
      const p = list[i];
      for (let s = 0; s < m; s++) if (!(mask & (1 << s)) && eligibility[s].includes(p.pos)) {
        const value = p.pts + solve(i + 1, mask | (1 << s));
        if (value > best) best = value;
      }
      memo.set(key, best); return best;
    }
    return solve(0, 0);
  }
  const rawRows = [];
  for (let w = 1; w <= through; w++) {
    const raw = matchups.get(w) ?? matchups.get(String(w));
    if (!Array.isArray(raw)) return { ...unsupported('missing-matchups-week-' + w), rows: rawRows };
    const rows = raw.map(r => r?.custom_points == null ? r : { ...r, points: r.custom_points });
    const expected = Number(ev.expectedRosters);
    if (rows.length < 2 || new Set(rows.map(r => String(r.roster_id))).size !== rows.length || (Number.isInteger(expected) && expected > 0 && rows.length !== expected)) return { ...unsupported('invalid-matchup-rows-week-' + w), rows: rawRows };
    points.clear(); conflicts.clear();
    for (const row of rows) for (const [pid, v] of Object.entries(row.players_points || {})) {
      if (!Number.isFinite(v)) continue;
      if (points.has(pid) && points.get(pid) !== v) conflicts.add(pid);
      points.set(pid, v);
    }
    const pair = ridOf.map(rid => rows.find(r => String(r.roster_id) === rid));
    if (pair.some(r => !Array.isArray(r?.players) || !Array.isArray(r?.starters))) return { ...unsupported('roster-payload-week-' + w), rows: rawRows };
    const pools = pair.map(r => new Set([...r.players, ...r.starters].filter(id => id != null && String(id) !== '0').map(String)));
    if (pools.some((pool, i) => incoming[i].some(id => !pool.has(id)) || incoming[1 - i].some(id => pool.has(id)))) return { ...unsupported('trade-not-held-week-' + w), rows: rawRows };
    const sides = pools.map((pool, i) => {
      const alt = new Set(pool);
      for (const id of incoming[i]) alt.delete(id);
      for (const id of incoming[1 - i]) alt.add(id);
      const withLineup = bestLineup(pool), withoutLineup = bestLineup(alt);
      return Number.isFinite(withLineup) && Number.isFinite(withoutLineup) ? { withLineup, withoutLineup } : null;
    });
    if (sides.some(x => !x)) return { ...unsupported('lineup-unavailable-week-' + w), rows: rawRows };
    if (conflicts.size) return { ...unsupported('conflicting-player-points-week-' + w), rows: rawRows };
    const scoresActual = new Map(rows.map(r => [String(r.roster_id), Number(r.points)]));
    if ([...scoresActual.values()].some(v => !Number.isFinite(v)) || rows.some(r => r.matchup_id == null)) return { ...unsupported('score-payload-week-' + w), rows: rawRows };
    const matchupsByGame = new Map();
    for (const r of rows) { const k = String(r.matchup_id); if (!matchupsByGame.has(k)) matchupsByGame.set(k, []); matchupsByGame.get(k).push(String(r.roster_id)); }
    if ([...matchupsByGame.values()].some(group => group.length !== 2)) return { ...unsupported('matchup-pairing-week-' + w), rows: rawRows };
    const scoresWithout = new Map(scoresActual);
    sides.forEach((s, i) => { const rid = ridOf[i]; scoresWithout.set(rid, Math.round((scoresActual.get(rid) + s.withoutLineup - s.withLineup) * 1e8) / 1e8); });
    const medianOf = m => { const a = [...m.values()].sort((x, y) => x - y); return (a[Math.floor((a.length - 1) / 2)] + a[Math.floor(a.length / 2)]) / 2; };
    const medianActual = medianOf(scoresActual), medianWithout = medianOf(scoresWithout);
    const hasMedian = Number(ev.settings?.league_average_match) === 1;
    const win = (a, b) => a > b ? 1 : a < b ? 0 : 0.5;
    const i = skatIndex, rid = ridOf[i], opp = matchupsByGame.get(String(pair[i].matchup_id)).find(x => x !== rid);
    if (!opp) return { ...unsupported('opponent-missing-week-' + w), rows: rawRows };
    const headActual = win(scoresActual.get(rid), scoresActual.get(opp)), headWithout = win(scoresWithout.get(rid), scoresWithout.get(opp));
    const medActual = hasMedian ? win(scoresActual.get(rid), medianActual) : null, medWithout = hasMedian ? win(scoresWithout.get(rid), medianWithout) : null;
    rawRows.push({
      week: w, actualTeamPoints: round(scoresActual.get(rid), 2), withoutTeamPoints: round(scoresWithout.get(rid), 2),
      opponentRid: opp, opponentActual: round(scoresActual.get(opp), 2), opponentWithout: round(scoresWithout.get(opp), 2),
      headActual, headWithout, medianActual: medActual, medianWithout: medWithout,
      headChange: headActual - headWithout, medianChange: hasMedian ? medActual - medWithout : 0,
      changed: headActual !== headWithout || (hasMedian && medActual !== medWithout),
      lineupWith: round(sides[i].withLineup, 2), lineupWithout: round(sides[i].withoutLineup, 2)
    });
  }
  const changedWeeks = rawRows.filter(r => r.changed);
  return {
    supported: true, reason: null, matchesEngine: true, txId: String(txId), skatHandle: String(skatHandle),
    source: 'Independent recount from raw weekly Sleeper matchup rows (roster membership, players_points, custom_points, matchup_id, league median setting and roster slots); no Vault lineup, outcome or allocation helper is called.',
    weeks: rawRows.length, rows: rawRows, changedWeeks,
    sums: {
      weeks: rawRows.length, weeksWithChangedOutcome: changedWeeks.length,
      headChangedWeeks: rawRows.filter(r => r.headChange !== 0).length, medianChangedWeeks: rawRows.filter(r => r.medianChange !== 0).length,
      headWins: round(changedWeeks.reduce((n, r) => n + r.headChange, 0), 4), medianWins: round(changedWeeks.reduce((n, r) => n + r.medianChange, 0), 4)
    }
  };
}
function verifyBenchmark({ goldRes, model, lc, hist, lcSeason, direct, asOf }) {
  const rawDraftRows = hist.draftResults || [];
  const rawTxRows = hist.transactions || [];
  const selRows = lc.selections || [];
  const ev = lcSeason.evidence;
  const playerInfo = lc.playerInfo || {};
  const levels = lc.replacementLevels || {};
  const checks = [];
  const add = (name, pass, detail) => { checks.push({ name, pass: !!pass, detail: detail == null ? null : detail }); return !!pass; };
  const draftAsset = (pid, kind) => (model.assets['player:' + pid]?.spells || []).map(s => AL.getSpellById(model, s.spellId)).find(s => s && s.owner === '1' && (kind === 'startup' ? s.acquisitionType === 'startup-draft' : s.acquisitionType === 'rookie-draft')) || null;

  function verifyDraftPick(label, pid, kind, expectedPick, expectedOriginal, expectedSelecting) {
    const raw = rawDraftRows.find(r => String(r.player_id) === String(pid)) || null;
    const sel = selRows.find(s => String(s.playerId) === String(pid)) || null;
    const directPick = (direct.picks[kind] || []).find(p => String(p.player_id) === String(pid)) || null;
    const spell = draftAsset(pid, kind);
    const pick = raw ? pickLabel(raw) : null;
    const original = sel ? String(sel.originalHandle) : null;
    const selecting = sel ? String(sel.selectingHandle) : null;
    add(label + ' raw draft record', raw && raw.draft_kind === kind && pick === expectedPick && Number(raw.overall) === Number(raw.pick_no ?? raw.overall),
      { draftId: raw?.draft_id, round: raw?.round, draftSlot: raw?.draft_slot, overall: raw?.overall, pick, playerName: raw?.player_name });
    add(label + ' direct raw draft pick', directPick && Number(directPick.round) === Number(raw?.round) && Number(directPick.draft_slot) === Number(raw?.draft_slot) && String(directPick.player_id) === String(pid),
      directPick ? { draftId: directPick.draft_id, round: directPick.round, draftSlot: directPick.draft_slot, pickNo: directPick.pick_no, rosterId: String(directPick.roster_id), pickedBy: directPick.picked_by } : { error: direct.errors?.picks || 'not found' });
    add(label + ' lifecycle selection', sel && original === String(expectedOriginal) && selecting === String(expectedSelecting),
      sel ? { originalHandle: sel.originalHandle, selectingHandle: sel.selectingHandle, reportedSelectingHandle: sel.reportedSelectingHandle ?? null, ownerReconciliation: sel.ownerReconciliation ? { basis: sel.ownerReconciliation.basis, reported: sel.ownerReconciliation.reportedHandle, reconciled: sel.ownerReconciliation.reconciledHandle, evidenceTransactionId: sel.ownerReconciliation.evidenceTransactionId } : null } : null);
    add(label + ' model acquisition spell', spell && spell.status !== undefined && spell.acquisitionType === (kind === 'startup' ? 'startup-draft' : 'rookie-draft') && Number(spell.acquiredAt) === Number(raw?.picked_at),
      spell ? { spellId: spell.spellId, owner: spell.owner, acquisitionType: spell.acquisitionType, acquiredAt: spell.acquiredAt, viaPickRightSpellId: spell.viaPickRightSpellId, viaDraftOriginalHandle: spell.viaDraft?.originalHandle ?? null } : null);
    if (kind === 'rookie' && spell) add(label + ' rookie original pick provenance', String(spell.viaDraft?.originalHandle) === String(expectedOriginal) && spell.viaPickRightSpellId != null,
      { originalHandle: spell.viaDraft?.originalHandle, selectingHandle: spell.viaDraft?.selectingHandle, viaPickRightSpellId: spell.viaPickRightSpellId });
    return {
      pick, playerId: String(pid), playerName: raw?.player_name || sel?.playerName || null, draftKind: kind,
      originalHandle: original, selectingHandle: selecting, ownerHandle: selecting,
      round: raw?.round ?? null, slot: raw?.draft_slot ?? null, overall: raw?.overall ?? null, draftId: raw?.draft_id || sel?.draftId || null,
      rawDraftReport: raw ? { rosterId: raw.roster_id, originalRosterId: raw.original_roster_id, ownerId: raw.owner_id, byRosterId: raw.by_roster_id, reconciledOwner: raw.reconciled_owner ?? null } : null,
      directRawPick: directPick ? { rosterId: directPick.roster_id, draftSlot: directPick.draft_slot, pickNo: directPick.pick_no, pickedAt: directPick.picked_at } : null,
      modelSpellId: spell?.spellId || null, modelAcquiredAt: spell?.acquiredAt ?? null
    };
  }

  const goff = verifyDraftPick('startup 10.06 Goff', '3163', 'startup', '10.06', '1', '1');
  const allen = verifyDraftPick('rookie 3.03 Allen', '13405', 'rookie', '3.03', '6', '1');
  const gainwell = verifyDraftPick('startup 18.06 Gainwell', '7567', 'startup', '18.06', '1', '1');

  // Transactions: pipeline raw record + direct raw API transaction + normalized lifecycle tx + model timing sides.
  const raw1 = rawTxRows.find(t => String(t.transaction_id) === '1376499959444049920') || null;
  const raw2 = rawTxRows.find(t => String(t.transaction_id) === '1435045049179045888') || null;
  const direct1 = (direct.txWeek1 || []).find(t => String(t.transaction_id) === '1376499959444049920') || null;
  const direct2 = (direct.txWeek13 || []).find(t => String(t.transaction_id) === '1435045049179045888') || null;
  const lc1 = (lcSeason.transactions || []).find(t => String(t.transactionId) === '1376499959444049920') || null;
  const lc2 = (lcSeason.transactions || []).find(t => String(t.transactionId) === '1435045049179045888') || null;
  const event1 = model.events.find(e => e.id === 'tx:1376499959444049920') || null;
  const event2 = model.events.find(e => e.id === 'tx:1435045049179045888') || null;
  function timingRefs(ev) {
    const side = ev?.timing?.sides?.['1']; if (!side) return { sent: [], received: [], sentSpells: [], receivedSpells: [] };
    return {
      sent: (side.sent || []).map(x => ({ assetKey: x.assetKey, name: x.name, spellId: x.spellId, status: x.status, acquisitionType: x.acquisitionType })),
      received: (side.received || []).map(x => ({ assetKey: x.assetKey, name: x.name, spellId: x.spellId, status: x.status, acquisitionType: x.acquisitionType })),
      sentSpells: (ev?.sides?.['1']?.sentSpells || []).map(id => AL.getSpellById(model, id)).filter(Boolean),
      receivedSpells: (ev?.sides?.['1']?.receivedSpells || []).map(id => AL.getSpellById(model, id)).filter(Boolean)
    };
  }
  const tr1 = timingRefs(event1), tr2 = timingRefs(event2);
  const s1raw = rawTxSides(raw1, '1'), s1direct = rawTxSides(direct1, '1'), s2raw = rawTxSides(raw2, '1'), s2direct = rawTxSides(direct2, '1');
  add('trade 1 raw history record', raw1 && raw1.type === 'trade' && raw1.status === 'complete' && asList(raw1.roster_ids).map(String).includes('1'),
    { transactionId: raw1?.transaction_id, created: raw1?.created, statusUpdated: raw1?.status_updated, ...s1raw });
  add('trade 1 direct raw transaction', direct1 && JSON.stringify(s1direct) === JSON.stringify(s1raw), { matched: !!direct1, ...s1direct });
  add('trade 1 normalized lifecycle transaction', lc1 && JSON.stringify(rawTxSides({ adds: Object.fromEntries((lc1.adds || []).map(a => [a.playerId, a.toHandle])), drops: Object.fromEntries((lc1.drops || []).map(d => [d.playerId, d.fromHandle])), draft_picks: (lc1.draftPicks || []).map(p => ({ season: p.season, round: p.round, roster_id: p.originalHandle, owner_id: p.ownerHandle, previous_owner_id: p.previousOwnerHandle })) }, '1')) === JSON.stringify(s1raw),
    { at: lc1?.at, atIso: isoTime(lc1?.at) });
  const playerIds = list => list.filter(x => String(x.assetKey).startsWith('player:')).map(x => x.assetKey.replace('player:', '')).sort();
  const pickKeys = list => list.filter(x => String(x.assetKey).startsWith('pick:')).map(x => x.assetKey).sort();
  const tr1Sent = playerIds(tr1.sent), tr1Recv = playerIds(tr1.received);
  add('trade 1 model timing sides', JSON.stringify(tr1Sent) === JSON.stringify(s1raw.sentPlayers) && JSON.stringify(tr1Recv) === JSON.stringify(s1raw.receivedPlayers) && JSON.stringify(pickKeys(tr1.sent)) === JSON.stringify(s1raw.sentPicks.map(k => 'pick:' + k)) && JSON.stringify(pickKeys(tr1.received)) === JSON.stringify(s1raw.receivedPicks.map(k => 'pick:' + k)),
    { sentFromSkatPack: tr1Sent, receivedBySkatPack: tr1Recv, sentPicksFromSkatPack: pickKeys(tr1.sent), receivedPicksBySkatPack: pickKeys(tr1.received), edgeCount: model.graph.edges.filter(e => e.eventId === event1?.id).length, sharedEdges: model.graph.edges.filter(e => e.eventId === event1?.id && e.shared).length });

  add('trade 2 raw history record', raw2 && raw2.type === 'trade' && raw2.status === 'complete' && asList(raw2.roster_ids).map(String).includes('1'),
    { transactionId: raw2?.transaction_id, created: raw2?.created, statusUpdated: raw2?.status_updated, ...s2raw });
  add('trade 2 direct raw transaction', direct2 && JSON.stringify(s2direct) === JSON.stringify(s2raw), { matched: !!direct2, ...s2direct });
  add('trade 2 normalized lifecycle transaction', lc2 && JSON.stringify(rawTxSides({ adds: Object.fromEntries((lc2.adds || []).map(a => [a.playerId, a.toHandle])), drops: Object.fromEntries((lc2.drops || []).map(d => [d.playerId, d.fromHandle])), draft_picks: (lc2.draftPicks || []).map(p => ({ season: p.season, round: p.round, roster_id: p.originalHandle, owner_id: p.ownerHandle, previous_owner_id: p.previousOwnerHandle })) }, '1')) === JSON.stringify(s2raw),
    { at: lc2?.at, atIso: isoTime(lc2?.at), draftPicks: (lc2?.draftPicks || []).map(p => ({ key: p.key, originalHandle: p.originalHandle, previousOwnerHandle: p.previousOwnerHandle, ownerHandle: p.ownerHandle })) });
  const tr2Sent = playerIds(tr2.sent), tr2Recv = playerIds(tr2.received);
  const tr2SentPicks = pickKeys(tr2.sent), tr2RecvPicks = pickKeys(tr2.received);
  add('trade 2 model timing sides', JSON.stringify(tr2Sent) === JSON.stringify(s2raw.sentPlayers) && JSON.stringify(tr2Recv) === JSON.stringify(s2raw.receivedPlayers) && JSON.stringify(tr2SentPicks) === JSON.stringify(s2raw.sentPicks.map(k => 'pick:' + k)) && JSON.stringify(tr2RecvPicks) === JSON.stringify(s2raw.receivedPicks.map(k => 'pick:' + k)),
    { sentFromSkatPack: tr2Sent, sentPicksFromSkatPack: tr2SentPicks, receivedBySkatPack: tr2Recv, receivedPicksBySkatPack: tr2RecvPicks, edgeCount: model.graph.edges.filter(e => e.eventId === event2?.id).length, sharedEdges: model.graph.edges.filter(e => e.eventId === event2?.id && e.shared).length });

  // No false per-asset pairing inside either package: all outgoing spells of the side connect to the whole incoming package.
  for (const [label, event, sentCount, recvCount] of [['trade 1', event1, 2, 1], ['trade 2', event2, 2, 3]]) {
    const edges = model.graph.edges.filter(e => e.eventId === event?.id);
    const side1Edges = edges.filter(e => String(e.owner) === '1');
    const side8Edges = edges.filter(e => String(e.owner) !== '1');
    const side8Expected = label === 'trade 1' ? 1 * 2 : 3 * 2;
    add(label + ' shared package graph', side1Edges.length === sentCount * recvCount && side8Edges.length === side8Expected && edges.every(e => e.shared === true),
      { skatPackSent: sentCount, skatPackReceived: recvCount, skatPackConsiderationEdges: side1Edges.length, counterpartyConsiderationEdges: side8Edges.length, totalEdges: edges.length, allShared: edges.every(e => e.shared === true) });
  }

  // Current holders from raw pipeline teams, direct raw rosters and model open spells.
  const rosterToHandle = hist.franchiseMap || {};
  const finalSnapshot = [...(hist.rosterSnapshots || [])].sort((a, b) => Number(a.week) - Number(b.week)).slice(-1)[0] || null;
  const snapshotWeek = finalSnapshot ? Number(finalSnapshot.week) : null;
  const snapshotHolderOf = pid => {
    if (!finalSnapshot?.rosters) return null;
    for (const [rid, ids] of Object.entries(finalSnapshot.rosters)) {
      if ((Array.isArray(ids) ? ids : []).map(String).includes(String(pid))) return String(rosterToHandle[rid] ?? rid);
    }
    return null;
  };
  const holderChecks = {};
  const holders = { Goff: null, Allen: null, Rice: null, Gainwell: null, Charbonnet: null };
  const holderMeta = { Goff: '3163', Allen: '13405', Rice: '10229', Gainwell: '7567', Charbonnet: '9753' };
  const rawDirectRosters = direct.rosters || [];
  for (const [name, pid] of Object.entries(holderMeta)) {
    const modelSpell = (model.assets['player:' + pid]?.spells || []).map(s => AL.getSpellById(model, s.spellId)).find(s => s && s.status === 'open') || null;
    const snapshotHolder = snapshotHolderOf(pid);
    const modelHolder = modelSpell?.owner ? String(modelSpell.owner) : null;
    const rawHolder = holderFromTeams(goldRes.teams, pid);
    const directHolder = rawDirectRosters.find(r => (r.players || []).map(String).includes(String(pid)));
    const directHolderId = directHolder ? String(directHolder.roster_id) : null;
    holders[name] = modelHolder;
    holderChecks[name] = { playerId: pid, modelHolder, rawTeamsHolder: rawHolder, directRawRosterHolder: directHolderId, snapshotHolder, snapshotWeek, snapshotVerified: !!modelSpell?.snapshotVerified, snapshotAgreed: modelHolder === snapshotHolder, agreed: modelHolder === rawHolder && modelHolder === directHolderId };
  }
  add('current holders agree across model, pipeline teams and direct raw rosters', Object.values(holderChecks).every(x => x.agreed),
    { expected: { Goff: '4', Allen: '4', Rice: '8', Gainwell: '8', Charbonnet: '1' }, actual: holders, checks: holderChecks });
  const finalSnapshotAgreement = !!finalSnapshot && Object.values(holderChecks).every(x => x.snapshotHolder === x.modelHolder && x.snapshotAgreed === true);
  add('final roster snapshot holders', finalSnapshotAgreement,
    { snapshotWeek, snapshotWeeks: (hist.rosterSnapshots || []).length, expected: { Goff: '4', Allen: '4', Rice: '8', Gainwell: '8', Charbonnet: '1' }, snapshotHolders: Object.fromEntries(Object.entries(holderChecks).map(([name, c]) => [name, c.snapshotHolder])), agreesWithModel: finalSnapshotAgreement, note: 'Final end-of-week matchup roster snapshot (Sleeper roster IDs mapped through history.franchiseMap) must match the model, pipeline teams and direct raw roster holders. No longer a placeholder assertion.' });

  // Future picks: every unresolved pick right held by Skat Pack at the cutoff, plus every pick spell Skat Pack closed.
  const skatPickRows = [];
  const skatClosedPicks = [];
  for (const asset of Object.values(model.assets)) {
    if (asset.type !== 'pick') continue;
    for (const spRaw of asset.spells || []) {
      const sp = AL.getSpellById(model, spRaw.spellId); if (!sp) continue;
      if (sp.status === 'open' && String(sp.owner) === '1') {
        const key = asset.assetKey;
        const txRaw = event2 && (tr2.received || []).find(x => x.assetKey === key);
        skatPickRows.push({
          key, season: asset.pick?.season ?? null, round: asset.pick?.round ?? null, originalHandle: String(asset.pick?.originalHandle ?? ''),
          ownerHandle: '1', originalOwnerHandle: String(asset.pick?.originalHandle ?? ''),
          acquisitionType: sp.acquisitionType, acquiredAt: sp.acquiredAt, acquiredDate: isoDate(sp.acquiredAt),
          status: asset.currentStatus || null, converted: asset.meta?.convertedAt != null,
          value: sp.currentMarketValue?.value ?? sp.displayCurrentValue?.value ?? null, valueStatus: sp.currentMarketValue?.status || sp.displayCurrentValue?.status || 'unavailable',
          snapshotVerified: sp.snapshotVerified, provenanceNote: sp.provenanceIncomplete ? 'prior or current custody without full observed transfer chain' : null,
          fromTrade2: !!txRaw
        });
      } else if (sp.status === 'closed' && String(sp.owner) === '1' && (sp.dispositionType === 'draft-conversion' || sp.dispositionType === 'trade')) {
        const convPlayerId = sp.convertedToPlayerId || asset.meta?.convertedToPlayerId || null;
        skatClosedPicks.push({
          key: asset.assetKey, season: asset.pick?.season ?? null, round: asset.pick?.round ?? null, originalHandle: String(asset.pick?.originalHandle ?? ''),
          acquisitionType: sp.acquisitionType, acquiredAt: sp.acquiredAt, disposedAt: sp.departedAt, dispositionDate: isoDate(sp.departedAt),
          dispositionType: sp.dispositionType, dispositionToHandle: sp.dispositionToHandle ?? null,
          convertedPlayerId: sp.dispositionType === 'draft-conversion' ? convPlayerId : null,
          convertedPlayerName: sp.dispositionType === 'draft-conversion' && convPlayerId ? (playerInfo[String(convPlayerId)]?.name || null) : null
        });
      }
    }
  }
  skatPickRows.sort((a, b) => String(a.key).localeCompare(String(b.key), undefined, { numeric: true }));
  skatClosedPicks.sort((a, b) => Number(a.disposedAt || 0) - Number(b.disposedAt || 0) || String(a.key).localeCompare(String(b.key)));
  const need = ['pick:2027-3-8', 'pick:2028-2-8'];
  add('future picks from trade 2 tracked to current holder', need.every(k => skatPickRows.some(p => p.key === k && p.ownerHandle === '1' && p.converted === false && p.status !== 'converted-to-player')),
    { required: need, matching: skatPickRows.filter(p => need.includes(p.key)).map(p => ({ key: p.key, season: p.season, round: p.round, originalHandle: p.originalHandle, value: p.value, acquisitionType: p.acquisitionType, status: p.status, fromTrade2: p.fromTrade2 })) });
  for (const pk of ['pick:2027-3-8', 'pick:2028-2-8']) {
    const asset = model.assets[pk];
    const open = (asset?.spells || []).map(s => AL.getSpellById(model, s.spellId)).find(s => s && s.status === 'open');
    add(pk + ' unresolved and original owner 8', asset && open?.owner === '1' && String(asset.pick?.originalHandle) === '8' && asset.meta?.convertedAt == null && s2raw.receivedPicks.includes(pk.slice(5)),
      { originalHandle: asset?.pick?.originalHandle, owner: open?.owner, status: asset?.currentStatus, convertedAt: asset?.meta?.convertedAt ?? null, spells: (asset?.spells || []).map(s => { const sp = AL.getSpellById(model, s.spellId); return { owner: sp.owner, status: sp.status, acquisitionType: sp.acquisitionType, dispositionType: sp.dispositionType }; }) });
  }

  // Ownership-specific production recomputed independently from raw weekly roster rows.
  const benchPlayers = [
    ['Goff', '3163'], ['Allen', '13405'], ['Rice', '10229'], ['Gainwell', '7567'], ['Charbonnet', '9753']
  ];
  const production = [];
  for (const [label, pid] of benchPlayers) {
    const asset = model.assets['player:' + pid];
    const spells = (asset?.spells || []).map(s => AL.getSpellById(model, s.spellId)).filter(Boolean);
    const info = playerInfo[String(pid)] || {};
    const pos = info.fantasyPos || info.position || null;
    const level = Number(levels[pos]);
    const spellChecks = [];
    const seenWeeks = new Map();
    let overlap = false, mismatch = false;
    for (const sp of spells) {
      const p = sp.production || {};
      const useAsOf = model.builtAt || asOf;
      const dep = sp.status === 'closed' ? sp.departedAt : null;
      const ind = sp.acquiredAt == null || sp.originUnobserved ? null : independentProduction(pid, sp.owner, sp.acquiredAt, dep, ev, useAsOf, pos, Number.isFinite(level) ? level : null);
      const engineUsage = p.usage || [];
      const indUsage = ind ? ind.usage : [];
      const usageMatch = ind != null && engineUsage.length === indUsage.length && engineUsage.every((u, i) => {
        const v = indUsage[i];
        return v && Number(u.week) === Number(v.week) && !!u.started === !!v.started && close(u.points, v.points, 1e-9);
      });
      for (const u of engineUsage) {
        const key = `${u.season}-${u.week}`;
        if (seenWeeks.has(key)) overlap = true;
        seenWeeks.set(key, sp.spellId);
      }
      // No observed usage weeks means no replacement-adjusted contribution; the engine
      // exposes null (not zero), while the independent raw check starts at zero counts.
      const noUsageWeeks = ind != null && ind.covered === 0;
      const raE = p.replacementAdjusted || null, raI = noUsageWeeks ? null : (ind?.replacementAdjusted || null);
      const raMatch = !Number.isFinite(level) ? true : (noUsageWeeks ? raE == null : (raE && raI && raE.status === raI.status && close(raE.total, raI.total, 1e-6) && close(raE.starter, raI.starter, 1e-6) && close(raE.bench, raI.bench, 1e-6)));
      const numericMatch = ind != null && p.status !== 'unavailable' && close(p.starts, ind.starts, 0) && close(p.bench, ind.bench, 0) && close(p.points, ind.points, 1e-6) && close(p.benchPoints, ind.benchPoints, 1e-6) && close(p.covered, ind.covered, 0);
      const okSpell = ind == null ? (p.starts == null || p.starts === 0) : (numericMatch && usageMatch && raMatch);
      if (!okSpell) mismatch = true;
      spellChecks.push({
        spellId: sp.spellId, owner: sp.owner, acquisitionType: sp.acquisitionType, acquiredAt: sp.acquiredAt, acquiredDate: isoDate(sp.acquiredAt),
        departedAt: dep, departedDate: isoDate(dep), status: sp.status, dispositionType: sp.dispositionType, dispositionToHandle: sp.dispositionToHandle ?? null,
        engine: { status: p.status || null, starts: p.starts ?? null, bench: p.bench ?? null, points: p.points ?? null, benchPoints: p.benchPoints ?? null, covered: p.covered ?? null, missing: p.missing ?? null, raStatus: raE?.status || null, raTotal: raE?.total ?? null },
        independent: ind ? { starts: ind.starts, bench: ind.bench, points: ind.points, benchPoints: ind.benchPoints, covered: ind.covered, missing: ind.missing, raTotal: ind.replacementAdjusted?.total ?? null, position: pos, replacementLevel: Number.isFinite(level) ? level : null, weeks: indUsage.map(u => ({ week: u.week, started: u.started, points: u.points })) } : null,
        matches: okSpell
      });
    }
    // Across-spell boundary and no-double-count checks.
    const unionCovered = seenWeeks.size;
    const totalCovered = spells.reduce((n, sp) => n + (sp.production?.covered || 0), 0);
    const noDoubleCount = !mismatch && !overlap && unionCovered === totalCovered;
    production.push({
      playerId: String(pid), name: info.name || label, position: pos, positionReplacementLevel: Number.isFinite(level) ? level : null,
      spells: spellChecks, totalObservedWeeks: unionCovered, totalEngineCoveredWeeks: totalCovered,
      overlapDetected: overlap, independentMismatch: mismatch, noDoubleCount,
      boundaryNote: 'Only fully observed weeks with the player on the owning roster (or in its starting lineup) and inside the acquisition/departure bounds are counted. Mixed acquisition/departure weeks stay excluded; no week is counted by two spells.'
    });
  }
  add('benchmark production independently matches and never double counts', production.every(p => p.noDoubleCount),
    production.map(p => ({ playerId: p.playerId, name: p.name, spells: p.spells.length, noDoubleCount: p.noDoubleCount, overlapDetected: p.overlapDetected, independentMismatch: p.independentMismatch })));

  // Skat Pack full lifecycle summary and complete trade list.
  const skat = model.franchises['1'];
  const skatTradeEvents = model.events.filter(e => e.kind === 'transaction' && e.eventType === 'trade' && e.sides && e.sides['1']);
  const rawCompleteTrades = rawTxRows.filter(t => t.type === 'trade' && t.status === 'complete');
  const rawSkatTrades = rawCompleteTrades.filter(t => asList(t.roster_ids).map(String).includes('1'));
  const allTrades = skatTradeEvents.map(e => {
    const side = e.timing?.sides?.['1'] || null;
    const sent = (side?.sent || (e.sides['1'].sentSpells || []).map(id => AL.getSpellById(model, id))).filter(Boolean).map(x => ({ spellId: x.spellId, assetKey: x.assetKey, name: x.name, type: x.type }))
      .filter(x => x.spellId);
    const recv = (side?.received || (e.sides['1'].receivedSpells || []).map(id => AL.getSpellById(model, id))).filter(Boolean).map(x => ({ spellId: x.spellId, assetKey: x.assetKey, name: x.name, type: x.type }))
      .filter(x => x.spellId);
    return {
      transactionId: String(e.transactionId), eventId: e.id, at: e.at, date: isoDate(e.at), atIso: isoTime(e.at), season: e.season, week: e.tx?.week ?? null,
      partners: Object.keys(e.sides).filter(h => String(h) !== '1'), multiTeam: !!e.txSummary?.multiTeam,
      sent, received: recv,
      atTime: side?.atTime?.atTimeReasonableness ? { gradeBucket: side.atTime.atTimeReasonableness.gradeBucket, fairnessPct: side.atTime.atTimeReasonableness.fairnessPct, marketVerified: side.atTime.atTimeReasonableness.marketVerified } : null,
      eventual: side?.eventual ? { classification: side.eventual.classification, allocatedRegularWins: side.eventual.allocatedRegularWins ?? null, marketValueSacrificedAtTrade: side.eventual.marketValueSacrificedAtTrade ?? null, relativeSacrificePct: side.eventual.relativeSacrificePct ?? null } : null,
      edgeCount: model.graph.edges.filter(x => x.eventId === e.id).length, sharedEdgeCount: model.graph.edges.filter(x => x.eventId === e.id && x.shared).length
    };
  });
  const tradeClassifications = {};
  for (const t of allTrades) { const k = t.eventual?.classification || 'unknown'; tradeClassifications[k] = (tradeClassifications[k] || 0) + 1; }
  add('all Skat Pack trades reconstructed from raw history', skatTradeEvents.length === rawSkatTrades.length && allTrades.length === skatTradeEvents.length,
    { modelSkatPackTrades: skatTradeEvents.length, rawSkatPackTrades: rawSkatTrades.length, rawCompleteLeagueTrades: rawCompleteTrades.length, normalizedLeagueTrades: model.coverage.trades, skatPackParticipantTradeSharePct: rawCompleteTrades.length ? round(100 * rawSkatTrades.length / rawCompleteTrades.length, 1) : null });

  // Every raw Skat Pack trade side (players and picks), not only the two benchmark deals.
  const modelSideOf = t => {
    const sent = t.sent || [], recv = t.received || [];
    const playersOf = list => list.filter(x => x.type === 'player').map(x => String(x.assetKey).replace(/^player:/, '')).sort();
    const picksOf = list => list.filter(x => x.type === 'pick').map(x => String(x.assetKey).replace(/^pick:/, '')).sort();
    return { sentPlayers: playersOf(sent), receivedPlayers: playersOf(recv), sentPicks: picksOf(sent), receivedPicks: picksOf(recv) };
  };
  const rawSideOf = t => { const s = rawTxSides(t, '1'); return { sentPlayers: s.sentPlayers, receivedPlayers: s.receivedPlayers, sentPicks: s.sentPicks, receivedPicks: s.receivedPicks }; };
  const rawTradeById = new Map(rawSkatTrades.map(t => [String(t.transaction_id), t]));
  const modelTradeById = new Map(allTrades.map(t => [t.transactionId, t]));
  const tradeSideComparisons = rawSkatTrades.map(t => {
    const id = String(t.transaction_id), raw = rawSideOf(t), m = modelTradeById.get(id), modelSide = m ? modelSideOf(m) : null;
    const matched = !!modelSide && ['sentPlayers', 'receivedPlayers', 'sentPicks', 'receivedPicks'].every(k => JSON.stringify(raw[k]) === JSON.stringify(modelSide[k]));
    return { transactionId: id, raw, model: modelSide, matched };
  });
  const tradeSideMismatches = tradeSideComparisons.filter(c => !c.matched);
  const allTradeIdsMatch = rawSkatTrades.length === allTrades.length && rawSkatTrades.every(t => modelTradeById.has(String(t.transaction_id))) && allTrades.every(t => rawTradeById.has(t.transactionId));
  add('all Skat Pack raw trade sides match model assets', allTradeIdsMatch && tradeSideComparisons.length === 23 && tradeSideMismatches.length === 0,
    { rawTrades: rawSkatTrades.length, modelTrades: allTrades.length, comparedSides: tradeSideComparisons.length, matchedSides: tradeSideComparisons.length - tradeSideMismatches.length, allTransactionIdsMatch: allTradeIdsMatch, mismatches: tradeSideMismatches });
  // Explicit raw-history spot checks on six non-benchmark trades, reusing the raw transactions already fetched above.
  const SPOT_TRADE_IDS = ['1349238361511985152', '1331823394726903808', '1333884259152171008', '1378901354868649984', '1393058867763507200', '1356783234234478592'];
  for (const id of SPOT_TRADE_IDS) {
    const raw = rawTradeById.get(id) || null, comp = tradeSideComparisons.find(c => c.transactionId === id) || null;
    add('raw spot check ' + id, !!raw && raw.type === 'trade' && raw.status === 'complete' && asList(raw.roster_ids).map(String).includes('1') && !!comp && comp.matched,
      { rawRecord: raw ? { type: raw.type, status: raw.status, created: raw.created ?? null, rosterIds: asList(raw.roster_ids).map(String), sides: rawSideOf(raw) } : null, modelSides: comp?.model || null, matched: !!comp?.matched });
  }
  add('all 32 league trades reconstructed across every franchise', rawCompleteTrades.length === 32 && model.coverage.trades === 32 && rawCompleteTrades.every(t => model.tradeIndex[String(t.transaction_id)]),
    { rawCompleteLeagueTrades: rawCompleteTrades.length, normalizedLeagueTrades: model.coverage.trades, modelTradeIndexEntries: Object.keys(model.tradeIndex || {}).length, skatPackTrades: skatTradeEvents.length, nonSkatPackTrades: rawCompleteTrades.length - skatTradeEvents.length });

  // Skat Pack production aggregate must equal the sum of its own spells (one contribution per spell).
  const skatProdSpells = Object.values(model.assets).flatMap(a => (a.spells || []).map(s => AL.getSpellById(model, s.spellId))).filter(sp => sp && sp.owner === '1' && String(sp.type) === 'player');
  const skatAgg = { starts: 0, bench: 0, points: 0, ra: 0, spellsWithUsage: 0 };
  for (const sp of skatProdSpells) {
    if (!sp.production || sp.production.status === 'unavailable' || sp.production.status === 'no-observed-weeks') continue;
    skatAgg.starts += sp.production.starts || 0; skatAgg.bench += sp.production.bench || 0; skatAgg.points += Number(sp.production.points) || 0;
    if (sp.production.replacementAdjusted?.status === 'known' && Number.isFinite(sp.production.replacementAdjusted.total)) skatAgg.ra += sp.production.replacementAdjusted.total;
    if ((sp.production.covered || 0) > 0) skatAgg.spellsWithUsage++;
  }
  const apiProd = skat.production?.all || {};
  add('Skat Pack aggregate production equals sum of ownership spells', skatAgg.starts === (apiProd.starts || 0) && skatAgg.bench === (apiProd.bench || 0) && close(skatAgg.points, apiProd.starterPointsReported || 0, 1e-4),
    { engineAll: { starts: apiProd.starts ?? null, bench: apiProd.bench ?? null, starterPointsReported: apiProd.starterPointsReported ?? null, benchPointsReported: apiProd.benchPointsReported ?? null, raTotal: apiProd.replacementAdjusted?.total ?? null }, summedSpells: skatAgg, spellsWithUsage: skatAgg.spellsWithUsage });

  const skatSummary = {
    handle: '1', teamName: skat?.teamName || null, currentManagerId: skat?.currentManagerId || null, tenureStartSeason: skat?.tenureStartSeason ?? null,
    seasonsObserved: skat?.seasonsObserved ?? null,
    production: plain(skat?.production || null), market: plain(skat?.market || null),
    inherited: skat?.inherited ? { spellsCount: skat.inherited.spellsCount, openCount: skat.inherited.openCount, openValue: skat.inherited.openValue } : null,
    currentManagerInvestments: skat?.currentManagerInvestments ? { managerId: skat.currentManagerInvestments.managerId, spellsCount: skat.currentManagerInvestments.spellsCount, market: plain(skat.currentManagerInvestments.market), productionByAcquisitions: plain(skat.currentManagerInvestments.productionByAcquisitions) } : null,
    draftCapital: skat?.draftCapital ? {
      selections: skat.draftCapital.selections, startupSelections: skat.draftCapital.startupSelections, rookieSelections: skat.draftCapital.rookieSelections,
      rookieSelectionsUsingAcquiredPick: skat.draftCapital.rookieSelectionsUsingAcquiredPick, acquiredPickSelections: plain(skat.draftCapital.acquiredPickSelections),
      pickRightsAcquiredInTrades: skat.draftCapital.pickRightsAcquiredInTrades, pickRightsTradedAway: skat.draftCapital.pickRightsTradedAway,
      firstRoundPicksIn: skat.draftCapital.firstRoundPicksIn, firstRoundPicksOut: skat.draftCapital.firstRoundPicksOut,
      currentDescendantsFromSelections: { count: skat.draftCapital.currentDescendantsFromSelections?.count ?? null, totalCurrentValueAllOwners: skat.draftCapital.currentDescendantsFromSelections?.totalCurrentValueAllOwners ?? null, totalCurrentValueHeldByFranchise: skat.draftCapital.currentDescendantsFromSelections?.totalCurrentValueHeldByFranchise ?? null }
    } : null,
    buying: plain(skat?.buying || null), selling: plain(skat?.selling || null), valueSacrifice: plain(skat?.valueSacrifice || null),
    competitive: skat?.competitive ? { titles: plain(skat.competitive.titles || []), regularPortfolio: plain(skat.competitive.regularPortfolio || null), playoffPortfolio: plain(skat.competitive.playoffPortfolio || null) } : null,
    currentHoldings: (skat?.currentHoldings || []).map(h => ({ spellId: h.spellId, assetKey: h.assetKey, name: h.name, type: h.type, category: h.category, verified: h.verified, value: h.value, displayValue: h.displayValue, unresolvedFuture: h.unresolvedFuture })),
    inheritedAssets: (skat?.inherited?.heldAssets || []).map(h => ({ spellId: h.spellId, assetKey: h.assetKey, name: h.name, category: h.category })),
    unresolvedFutureInvestments: (skat?.unresolvedFutureInvestments || []).map(h => ({ assetKey: h.assetKey, name: h.name, type: h.type, category: h.category, value: h.value, displayValue: h.displayValue, season: h.season ?? null, round: h.round ?? null, originalHandle: h.originalHandle ?? null })),
    heldFromEarlierTransactionsCount: (skat?.heldFromEarlierTransactions || []).length,
    tradeCount: allTrades.length, tradeClassifications,
    seasons: (skat?.seasons || []).map(s => ({ season: s.season, leagueId: s.leagueId, managerId: s.managerId ?? s.primaryManagerId ?? null, record: plain(s.record || null), expectedWins: s.expectedWins ?? null, luck: s.luck ?? null, lineupEfficiencyPct: s.lineupEfficiencyPct ?? null, title: s.title ?? null, bracket: s.bracket ?? null }))
  };

  const benchmark = {
    verified: checks.every(c => c.pass) && Object.keys(model.franchises).length === 10 && model.coverage.selections === 340 && skatTradeEvents.length === rawSkatTrades.length && rawSkatTrades.length > 0,
    startupGoff: goff, rookieAllen: allen, startupGainwell: gainwell,
    trade1: {
      transactionId: '1376499959444049920', at: event1?.at ?? null, date: isoDate(event1?.at), atIso: isoTime(event1?.at),
      sentFromSkatPack: tr1Sent, receivedBySkatPack: tr1Recv, sentPicksFromSkatPack: [], receivedPicksBySkatPack: [],
      rawSent: s1raw, rawReceived: s1raw.receivedPlayers, sharedPackageGraph: true, sentNames: tr1.sent.map(x => x.name), receivedNames: tr1.received.map(x => x.name)
    },
    trade2: {
      transactionId: '1435045049179045888', at: event2?.at ?? null, date: isoDate(event2?.at), atIso: isoTime(event2?.at),
      sentFromSkatPack: tr2Sent, sentPicksFromSkatPack: tr2.sent.map(x => x.assetKey).filter(k => k.startsWith('pick:')).sort(),
      receivedBySkatPack: { players: tr2Recv, picks: tr2RecvPicks.map(k => k.replace(/^pick:/, '')).sort() },
      receivedPickAssetKeys: tr2RecvPicks,
      sentPicksFromTradeRecord: s2raw.sentPicks, receivedPicksFromTradeRecord: s2raw.receivedPicks,
      rawSent: s2raw, rawReceived: s2raw.receivedPlayers, sharedPackageGraph: true, sentNames: tr2.sent.map(x => x.name), receivedNames: tr2.received.map(x => x.name)
    },
    currentHolders: holders, holderVerification: holderChecks,
    futurePicks: skatPickRows, resolvedOrTradedPickHistory: skatClosedPicks,
    production,
    counts: { skatPackTrades: skatTradeEvents.length, leagueTrades: rawCompleteTrades.length, franchises: Object.keys(model.franchises).length, draftSelections: model.coverage.selections, startupSelections: model.coverage.startupSelections, rookieSelections: model.coverage.rookieSelections, rawCompleteLeagueTrades: rawCompleteTrades.length, normalizedTransactions: model.coverage.transactions },
    independentChecks: checks
  };

  // Full combined investment history for the five benchmark players.
  const benchmarkAssets = benchPlayers.map(([label, pid]) => ({
    label, playerId: String(pid), assetKey: 'player:' + pid, name: playerInfo[String(pid)]?.name || label,
    currentHolder: holders[label], spells: (model.assets['player:' + pid]?.spells || []).map(s => {
      const sp = AL.getSpellById(model, s.spellId);
      return {
        spellId: sp.spellId, owner: sp.owner, ownerName: sp.ownerName, acquisitionType: sp.acquisitionType, acquisitionEventId: sp.acquisitionEventId, acquisitionTxId: sp.acquisitionTxId,
        acquiredAt: sp.acquiredAt, acquiredDate: isoDate(sp.acquiredAt), acquisitionMarketValue: sp.acquisitionMarketValue ? { status: sp.acquisitionMarketValue.status, value: sp.acquisitionMarketValue.value, date: sp.acquisitionMarketValue.date || null } : null,
        status: sp.status, dispositionType: sp.dispositionType, dispositionToHandle: sp.dispositionToHandle ?? null, departedAt: sp.departedAt, departedDate: isoDate(sp.departedAt),
        dispositionMarketValue: sp.dispositionMarketValue ? { status: sp.dispositionMarketValue.status, value: sp.dispositionMarketValue.value } : null,
        currentMarketValue: sp.currentMarketValue ? { status: sp.currentMarketValue.status, value: sp.currentMarketValue.value, date: sp.currentMarketValue.date || null } : null,
        market: sp.market ? { status: sp.market.status, acquisitionValue: sp.market.acquisitionValue ?? null, change: sp.market.change ?? null, changePct: sp.market.changePct ?? null, realized: sp.market.realized ?? null } : null,
        production: sp.production ? { status: sp.production.status, starts: sp.production.starts, bench: sp.production.bench, points: sp.production.points, benchPoints: sp.production.benchPoints, covered: sp.production.covered, missing: sp.production.missing, replacementAdjusted: sp.production.replacementAdjusted ? { status: sp.production.replacementAdjusted.status, total: sp.production.replacementAdjusted.total, starter: sp.production.replacementAdjusted.starter, bench: sp.production.replacementAdjusted.bench } : null } : null,
        classifications: plain(sp.classifications || null), acquisitionHorizons: sp.acquisitionHorizons ? { status: sp.acquisitionHorizons.status, horizons: (sp.acquisitionHorizons.horizons || []).map(h => ({ days: h.days, status: h.status, value: h.value ?? null, change: h.change ?? null, changePct: h.changePct ?? null })) } : null,
        dispositionHorizons: sp.dispositionHorizons ? { status: sp.dispositionHorizons.status, horizons: (sp.dispositionHorizons.horizons || []).map(h => ({ days: h.days, status: h.status, value: h.value ?? null, change: h.change ?? null, changePct: h.changePct ?? null })) } : null
      };
    })
  }));

  return { benchmark, skatSummary, allTrades, benchmarkAssets, checks };
}

function franchiseCoverage(model) {
  const tradesByHandle = new Map();
  for (const e of model.events) {
    if (e.kind !== 'transaction' || e.eventType !== 'trade' || !e.sides) continue;
    for (const h of Object.keys(e.sides)) {
      if (!tradesByHandle.has(String(h))) tradesByHandle.set(String(h), new Set());
      tradesByHandle.get(String(h)).add(e.transactionId);
    }
  }
  return Object.values(model.franchises).map(f => {
    const p = f.production?.all || {}, m = f.market?.all || {}, dc = f.draftCapital || {}, inh = f.inherited || {};
    const spells = Object.values(model.assets).reduce((n, a) => n + (a.spells || []).reduce((k, s) => k + (AL.getSpellById(model, s.spellId)?.owner === String(f.handle ?? f.id) ? 1 : 0), 0), 0);
    return {
      handle: String(f.handle ?? f.id ?? ''), teamName: f.teamName || null, currentManagerId: f.currentManagerId || null, tenureStartSeason: f.tenureStartSeason ?? null,
      managerChanged: !!f.managerChangedAcrossLoadedHistory, seasonsObserved: f.seasonsObserved ?? null,
      trades: tradesByHandle.get(String(f.handle ?? f.id ?? ''))?.size ?? 0,
      spells: m.spells ?? spells, openHoldings: (f.currentHoldings || []).length, unresolvedFutureInvestments: (f.unresolvedFutureInvestments || []).length,
      currentHoldingsValue: f.market?.currentHoldingsValue ?? null,
      production: { starts: p.starts ?? null, bench: p.bench ?? null, starterPointsReported: p.starterPointsReported ?? null, benchPointsReported: p.benchPointsReported ?? null, raStatus: p.replacementAdjusted?.status ?? null, raTotal: p.replacementAdjusted?.total ?? null, starterPointsComplete: p.starterPointsComplete ?? null },
      market: { pricedSpells: m.pricedSpells ?? null, unpricedSpells: m.unpricedSpells ?? null, acquisitionValue: m.acquisitionValue ?? null, totalChange: m.totalChange ?? null, realizedChange: m.realizedChange ?? null, unrealizedChange: m.unrealizedChange ?? null, preservationPct: m.preservationPct ?? null },
      draft: { selections: dc.selections ?? null, startupSelections: dc.startupSelections ?? null, rookieSelections: dc.rookieSelections ?? null, acquiredPickSelections: (dc.acquiredPickSelections || []).length, pickRightsIn: dc.pickRightsAcquiredInTrades ?? null, pickRightsOut: dc.pickRightsTradedAway ?? null, firstRoundPicksIn: dc.firstRoundPicksIn ?? null, firstRoundPicksOut: dc.firstRoundPicksOut ?? null, selectionDescendantsUnionValue: dc.currentDescendantsFromSelections?.totalCurrentValueAllOwners ?? null },
      inherited: { spellsCount: inh.spellsCount ?? null, openCount: inh.openCount ?? null, openValue: inh.openValue ?? null },
      originUncertainSpells: f.originUncertain?.spellsCount ?? null
    };
  }).sort((a, b) => String(a.handle).localeCompare(String(b.handle), undefined, { numeric: true }));
}

async function historicalLeague(cfg) {
  const started = Date.now(), counter = { remote: 0, local: 0, bytes: 0 };
  const out = {
    key: cfg.key, name: cfg.name, requestedLeagueId: cfg.leagueId, expectedSeasons: cfg.expectedSeasons, expectedSeasonCount: cfg.expectedSeasons.length,
    format: cfg.format, cutoffAt: cfg.cutoffAt, cutoffDate: isoDate(cfg.cutoffAt), pipeline: null, coverage: null, integrity: null, checks: {}, supported: false, error: null, caveats: []
  };
  try {
    const Vault = loadVault(makeFetch(counter));
    const res = await Vault.fetchAndGradeAllTrades(cfg.leagueId, { includeOutcomes: true, includeManagerPortfolio: true });
    const pipelineMs = Date.now() - started;
    const rssMB = round(process.memoryUsage().rss / 1048576, 1);
    const state = { ...res, league: res.league, leagueId: cfg.leagueId };
    const model = AL.buildLifecycle(state, { vault: Vault, asOf: cfg.cutoffAt });
    const seasonsLoaded = (res.lifecycle?.seasons || []).map(s => ({ season: Number(s.season), leagueId: String(s.leagueId), transactions: (s.transactions || []).length, selections: (s.selections || []).length, drafts: (s.drafts || []).length, finalRosters: Object.keys(s.finalRosters || {}).length, owners: Object.keys(s.owners || {}).length }));
    const rawTradesBySeason = (res.history || []).map(h => ({ season: Number(h.season), leagueId: String(h.leagueId), completeTrades: (h.transactions || []).filter(t => t.type === 'trade' && t.status === 'complete').length, transactions: (h.transactions || []).length, draftResults: (h.draftResults || []).length, rosterSnapshots: (h.rosterSnapshots || []).length }));
    const errorIssues = (model.integrity?.issues || []).filter(i => i.severity === 'error');
    const present = new Set(seasonsLoaded.map(s => s.leagueId));
    const allSeasonsPresent = cfg.expectedSeasons.every(id => present.has(String(id)));
    const rawTradesTotal = rawTradesBySeason.reduce((n, x) => n + x.completeTrades, 0);
    out.pipeline = { requests: { remote: counter.remote, local: counter.local, total: counter.remote + counter.local }, bytesMB: round(counter.bytes / 1048576, 2), runtimeMs: pipelineMs, rssMB, weekErrors: (res.weekErrors || []).length, gradedTrades: (res.allGraded || []).length, metricsFranchises: res.seasonMetricsByFranchise?.size || 0 };
    out.seasonsLoaded = seasonsLoaded;
    out.rawSeasonRecords = rawTradesBySeason;
    out.coverage = {
      seasons: model.coverage.seasonCount, transactions: model.coverage.transactions, trades: model.coverage.trades, multiTeamTrades: model.coverage.multiTeamTrades,
      drafts: model.coverage.drafts, selections: model.coverage.selections, startupSelections: model.coverage.startupSelections, rookieSelections: model.coverage.rookieSelections,
      spells: model.coverage.spells, playersTracked: model.coverage.playersTracked, picksTracked: model.coverage.picksTracked, convertedPicks: model.coverage.convertedPicks,
      franchises: Object.keys(model.franchises || {}).length, currentRosterPlaceholders: model.coverage.currentRosterPlaceholders, market: plain(model.coverage.market), production: plain(model.coverage.production)
    };
    out.integrity = { status: model.integrity.status, counts: plain(model.integrity.counts), errorIssueCount: errorIssues.length, errorIssueCodes: [...new Set(errorIssues.map(i => i.code))], conflictTransactionIds: plain(model.integrity.conflictTransactionIds || []) };
    out.franchiseCount = Object.keys(model.franchises || {}).length;
    out.sampleFranchises = franchiseCoverage(model).slice(0, 3);
    // Lifetime ledger segmentation: renewal custody disagreements are excluded from verified totals and reported as a separate approximate segment.
    const histInv = AL.investmentLedgerFor(model), histComps = histInv.components || [], histVerified = histComps.filter(c => c.verified), histApprox = histComps.filter(c => !c.verified);
    const custodyCodes = ['drop-owner-mismatch', 'current-roster-mismatch', 'open-spell-owner-not-in-current-league'];
    out.investmentLedger = {
      coverage: plain(histInv.coverage || null),
      components: histComps.length, verifiedComponents: histVerified.length, approximateComponents: histApprox.length,
      verified: ledgerTotals(histVerified), approximateDeclared: ledgerTotals(histApprox),
      segmentation: {
        policy: 'Verified totals include only complete components with dated acquisition/terminal values and verified custody. Renewal-related custody disagreements (drop-owner mismatch, roster renewal mismatch, inferred transfers, unresolved origin/provenance) are segmented into approximate components and never added to verified totals.',
        renewalCustodyWarningCounts: Object.fromEntries(custodyCodes.map(k => [k, model.integrity?.counts?.[k] ?? 0])),
        approximateIssueCounts: plain(histInv.coverage?.issueCounts || {}),
        allComponentsClassified: histVerified.every(c => c.verified) && histApprox.every(c => !c.verified) && histVerified.length + histApprox.length === histComps.length
      }
    };
    out.checks = {
      pipelineCompleted: seasonsLoaded.length > 0, allExpectedSeasonsLoaded: allSeasonsPresent, modelBuilt: model.status === 'ok',
      rawCompleteTradesMatchLifecycleTrades: rawTradesTotal === model.coverage.trades, noErrorIssues: errorIssues.length === 0,
      zeroDuplicateTransactions: (model.coverage.exactDuplicateTransactions || 0) === 0 && (model.coverage.conflictingDuplicateTransactions || 0) === 0,
      ledgerSegmentedVerifiedVsApproximate: out.investmentLedger.segmentation.allComponentsClassified
    };
    if (rawTradesTotal !== model.coverage.trades) out.caveats.push(`Raw complete trade count ${rawTradesTotal} differs from lifecycle normalized trade count ${model.coverage.trades}; normalization may include executed trades absent from the simple filter or dedupe records.`);
    if (model.integrity.counts?.['drop-owner-mismatch']) out.caveats.push(`${model.integrity.counts['drop-owner-mismatch']} drop-owner mismatches: historical season roster labels are relabelled across renewals, so custody continuity across seasons is approximate and is segmented out of verified ledger totals (${histApprox.length} approximate components, ${histVerified.length} verified).`);
    if (model.integrity.counts?.['current-roster-mismatch'] || model.integrity.counts?.['open-spell-owner-not-in-current-league']) out.caveats.push('Season-end rosters are used as the cutoff snapshot; open spells from earlier seasons can point at handles not present in the final season roster labeling.');
    if (model.integrity.counts?.['current-pick-not-open']) out.caveats.push(`${model.integrity.counts['current-pick-not-open']} current pick ledger entries are already converted/closed in the loaded historical events.`);
    if (model.integrity.counts?.['draft-pick-timestamp-approximate']) out.caveats.push('Draft pick timestamps are approximate (league last_picked/pick timestamp fallback); draft dates are not used for within-week production.');
    if (model.integrity.counts?.['open-picks-missing-from-snapshot']) out.caveats.push(`${model.integrity.counts['open-picks-missing-from-snapshot']} open historical pick rights are absent from the period pick ledger.`);
    out.supported = out.checks.pipelineCompleted && out.checks.allExpectedSeasonsLoaded && out.checks.modelBuilt && out.checks.rawCompleteTradesMatchLifecycleTrades && out.checks.noErrorIssues;
    out.runtimeMs = Date.now() - started;
  } catch (e) {
    out.error = String(e && e.message || e);
    out.pipeline = { requests: { remote: counter.remote, local: counter.local, total: counter.remote + counter.local }, bytesMB: round(counter.bytes / 1048576, 2), runtimeMs: Date.now() - started };
    out.checks = { pipelineCompleted: false, allExpectedSeasonsLoaded: false, modelBuilt: false, rawCompleteTradesMatchLifecycleTrades: false, noErrorIssues: false };
  }
  return out;
}

const LEDGER_EPS = 0.011;
function compactLedgerSegment(l) {
  if (!l) return null;
  const line = x => x ? { value: x.value ?? null, reportedValue: x.reportedValue ?? null, complete: !!x.complete } : null;
  return {
    componentCount: l.componentCount, roots: l.roots ?? null, spells: l.spells ?? null, returnScope: l.returnScope ?? null, lifetimeCompleteComponentCount: l.lifetimeCompleteComponentCount ?? null, observedPeriodOnlyComponentCount: l.observedPeriodOnlyComponentCount ?? null,
    capital: { originalCapitalIntroduced: line(l.capital?.originalCapitalIntroduced), additionalCapitalIntroduced: line(l.capital?.additionalCapitalIntroduced), totalCapitalIntroduced: line(l.capital?.totalCapitalIntroduced), waiverAcquisitions: line(l.capital?.waiverAcquisitions), openingInventoryCapital: line(l.capital?.openingInventoryCapital) },
    flows: { holdingPeriodAppreciation: line(l.flows?.holdingPeriodAppreciation), tradeExecutionGainsLosses: line(l.flows?.tradeExecutionGainsLosses), draftConversionImpact: line(l.flows?.draftConversionImpact), releaseWriteOffs: line(l.flows?.releaseWriteOffs), waiverReleases: line(l.flows?.waiverReleases), otherReleaseWriteOffs: line(l.flows?.otherReleaseWriteOffs) },
    terminal: { currentDescendantValue: line(l.terminal?.currentDescendantValue), currentVerifiedDescendantValue: line(l.terminal?.currentVerifiedDescendantValue), complete: l.terminal?.complete ?? null },
    observedPeriodNominalReturn: line(l.observedPeriodNominalReturn), observedPeriodFlowReturn: line(l.observedPeriodFlowReturn), observedPeriodReturnPct: l.observedPeriodReturnPct ?? null, observedPeriodPctPopulation: plain(l.observedPeriodPctPopulation || null),
    lifetimeNominalReturn: line(l.lifetimeNominalReturn), lifetimeFlowReturn: line(l.lifetimeFlowReturn), lifetimeNominalReturnPct: l.lifetimeNominalReturnPct ?? null, lifetimePctPopulation: plain(l.lifetimePctPopulation || null),
    returnScope: l.returnScope ?? null, lifetimeCompleteComponentCount: l.lifetimeCompleteComponentCount ?? null, observedPeriodOnlyComponentCount: l.observedPeriodOnlyComponentCount ?? null,
    reconciliation: { complete: l.reconciliation?.complete ?? null, reconciled: l.reconciliation?.reconciled ?? null, residual: line(l.reconciliation?.residual), lifetimeComplete: l.reconciliation?.lifetimeComplete ?? null },
    production: plain(l.production || null), issueCounts: plain(l.issueCounts || null)
  };
}
function ledgerSum(list, getter) {
  let total = 0, known = 0, missing = 0;
  for (const c of list) { const v = getter(c); if (Number.isFinite(v)) { total += v; known++; } else missing++; }
  return { value: missing === 0 && known > 0 ? total : null, reportedValue: known > 0 ? total : null, complete: missing === 0, known, missing };
}
function ledgerTotals(list) {
  const line = getter => ledgerSum(list, getter);
  const original = line(c => c.originalCapitalIntroduced), additional = line(c => c.additionalCapitalIntroduced), totalCapital = line(c => c.totalCapitalIntroduced);
  const holding = line(c => c.holdingPeriodAppreciation), execution = line(c => c.tradeExecutionGainsLosses), conversion = line(c => c.draftConversionImpact), releases = line(c => c.releaseWriteOffs);
  const current = line(c => c.currentDescendantValue), computed = line(c => c.reconciliation.computedEndingValue), residual = line(c => c.reconciliation.residual);
  const observedReturn = line(c => c.observedPeriodNominalReturn), observedFlow = line(c => c.observedPeriodFlowReturn);
  const lifetime = line(c => c.lifetimeNominalReturn), flow = line(c => c.lifetimeFlowReturn);
  const waiverAcq = line(c => c.waiverAcquisitions), waiverRel = line(c => c.waiverReleases), openingPicks = line(c => c.openingInventoryCapital);
  const production = { starts: line(c => c.production?.starts).reportedValue, bench: line(c => c.production?.bench).reportedValue, starterPointsReported: line(c => c.production?.starterPointsReported).reportedValue, benchPointsReported: line(c => c.production?.benchPointsReported).reportedValue, spells: line(c => c.production?.playerSpells).reportedValue };
  // Percentages require a complete matched population for that return scope.
  const pctFor = (ret, cap) => ret.complete && cap.complete && ret.value != null && cap.value != null && cap.value > 0 ? round(100 * ret.value / cap.value, 4) : null;
  const pct = pctFor(lifetime, totalCapital), observedPct = pctFor(observedReturn, totalCapital);
  return {
    components: list.length, roots: list.reduce((n, c) => n + c.rootCount, 0), spells: list.reduce((n, c) => n + c.spellCount, 0),
    originalCapitalIntroduced: original, additionalCapitalIntroduced: additional, totalCapitalIntroduced: totalCapital,
    holdingPeriodAppreciation: holding, tradeExecutionGainsLosses: execution, draftConversionImpact: conversion, releaseWriteOffs: releases,
    waiverAcquisitions: waiverAcq, waiverReleases: waiverRel, openingInventoryCapital: openingPicks,
    currentDescendantValue: current, computedEndingValue: computed, residual, observedPeriodNominalReturn: observedReturn, observedPeriodFlowReturn: observedFlow, observedPeriodReturnPct: observedPct,
    lifetimeNominalReturn: lifetime, lifetimeFlowReturn: flow, lifetimeNominalReturnPct: pct,
    lifetimeCompleteComponentCount: list.filter(c => c.openingComplete === true).length, observedPeriodOnlyComponentCount: list.filter(c => c.openingComplete === false).length,
    production, reconciliationComplete: list.every(c => c.reconciliation?.complete), reconciled: residual.value != null && Math.abs(residual.value) <= LEDGER_EPS
  };
}
function ledgerComponentDetail(c) {
  return {
    componentId: c.componentId, owner: c.owner, ownerName: c.ownerName, verified: c.verified, verificationStatus: c.verificationStatus, completeness: c.completeness,
    returnScope: c.returnScope, openingComplete: c.openingComplete, observedFrom: c.observedFrom, returns: c.returns,
    rootCount: c.rootCount, spellCount: c.spellCount, roots: c.roots.map(r => ({ spellId: r.spellId, assetKey: r.assetKey, name: r.name, type: r.type, acquisitionType: r.acquisitionType, acquisitionDate: r.acquisitionDate, openingValue: r.openingValue, openingBasis: r.openingBasis, openingObserved: r.openingObserved, openingDate: r.openingDate, observedFrom: r.observedFrom, isFounding: r.isFounding, verified: r.verified })),
    originalCapitalIntroduced: c.originalCapitalIntroduced, additionalCapitalIntroduced: c.additionalCapitalIntroduced, totalCapitalIntroduced: c.totalCapitalIntroduced,
    waiverAcquisitions: c.waiverAcquisitions, openingInventoryCapital: c.openingInventoryCapital,
    holdingPeriodAppreciation: c.holdingPeriodAppreciation, tradeExecutionGainsLosses: c.tradeExecutionGainsLosses, draftConversionImpact: c.draftConversionImpact, releaseWriteOffs: c.releaseWriteOffs,
    currentDescendantValue: c.currentDescendantValue, currentVerifiedDescendantValue: c.currentVerifiedDescendantValue,
    observedPeriodNominalReturn: c.observedPeriodNominalReturn, observedPeriodFlowReturn: c.observedPeriodFlowReturn, observedPeriodReturnPct: c.observedPeriodReturnPct,
    lifetimeNominalReturn: c.lifetimeNominalReturn, lifetimeFlowReturn: c.lifetimeFlowReturn, lifetimeNominalReturnPct: c.lifetimeNominalReturnPct,
    reconciliation: c.reconciliation,
    terminals: c.terminals.map(t => ({ spellId: t.spellId, assetKey: t.assetKey, name: t.name, type: t.type, ownerName: t.ownerName, value: t.value, valueStatus: t.valueStatus, quoteDate: t.quoteDate, verified: t.verified })),
    intermediateTransactions: c.intermediateTransactions.map(e => e.kind === 'trade' ? {
      kind: 'trade', date: e.date, transactionId: e.transactionId, multiTeam: e.multiTeam, owner: e.owner, partnerHandles: e.partnerHandles, observationDates: e.observationDates, executionObservationDate: e.executionObservationDate,
      sent: e.sent.map(x => ({ name: x.name, type: x.type, value: x.value, status: x.status, observationDate: x.observationDate })), received: e.received.map(x => ({ name: x.name, type: x.type, value: x.value, status: x.status, observationDate: x.observationDate })), tradeExecutionGain: e.tradeExecutionGain
    } : e.kind === 'draft-conversion' ? {
      kind: 'draft-conversion', date: e.date, draftId: e.draftId, draftKind: e.draftKind,
      from: { name: e.from?.name, type: e.from?.type, value: e.from?.value, status: e.from?.status }, to: { name: e.to?.name, type: e.to?.type, value: e.to?.value, status: e.to?.status }, conversionImpact: e.conversionImpact
    } : {
      kind: 'release', date: e.date, dispositionType: e.dispositionType, name: e.name, marketMark: e.marketMark, writeOff: e.writeOff, proceeds: e.proceeds, inferred: e.inferred
    }),
    production: c.production ? { playerSpells: c.production.playerSpells, starts: c.production.starts, bench: c.production.bench, starterPointsReported: c.production.starterPointsReported, benchPointsReported: c.production.benchPointsReported, starterPointsComplete: c.production.starterPointsComplete, benchPointsComplete: c.production.benchPointsComplete, replacementAdjusted: c.production.replacementAdjusted } : null,
    issueCounts: c.issueCounts, issues: c.issues.map(i => ({ code: i.code, spellId: i.spellId ?? null, eventId: i.eventId ?? null, residual: i.residual ?? null }))
  };
}
function verifyInvestmentLedger(model) {
  const inv = AL.investmentLedgerFor(model), comps = inv.components || [], checks = [];
  const add = (name, pass, detail) => checks.push({ name, pass: !!pass, ...(detail !== undefined ? { detail } : {}) });
  const verified = comps.filter(c => c.verified), approximate = comps.filter(c => !c.verified);
  const coverage = model.coverage?.investmentLedger || {};
  const idSet = new Set(comps.map(c => c.componentId));
  add('ledger components unique and match coverage counts', idSet.size === comps.length && coverage.components === comps.length && coverage.verifiedComponents === verified.length && coverage.approximateComponents === approximate.length, { components: comps.length, verified: verified.length, approximate: approximate.length, coverage: plain(coverage) });
  const allSpellIds = []; for (const a of Object.values(model.assets || {})) for (const s of a.spells || []) allSpellIds.push(s.spellId);
  const seen = new Map(); for (const c of comps) for (const id of c.spellIds) seen.set(id, (seen.get(id) || 0) + 1);
  const partitionOk = allSpellIds.length === seen.size && allSpellIds.every(id => seen.get(id) === 1) && comps.reduce((n, c) => n + c.spellIds.length, 0) === allSpellIds.length;
  add('every ownership spell belongs to exactly one investment component', partitionOk, { spells: allSpellIds.length, mapped: seen.size, componentSpellSum: comps.reduce((n, c) => n + c.spellIds.length, 0) });
  const rootIds = comps.flatMap(c => c.roots.map(r => r.spellId));
  add('each opening root is counted once', new Set(rootIds).size === rootIds.length && comps.every(c => c.rootCount === c.roots.length), { rootCount: rootIds.length, uniqueRoots: new Set(rootIds).size });
  const componentFailures = [];
  for (const c of comps) {
    const founding = c.roots.filter(r => r.isFounding), others = c.roots.filter(r => !r.isFounding);
    const rootSum = others.length === 0 ? 0 : others.reduce((n, r) => n + (Number.isFinite(r.openingValue) ? r.openingValue : NaN), 0);
    const linesFinite = [c.originalCapitalIntroduced, c.additionalCapitalIntroduced, c.totalCapitalIntroduced, c.holdingPeriodAppreciation, c.tradeExecutionGainsLosses, c.draftConversionImpact, c.releaseWriteOffs, c.currentDescendantValue].every(Number.isFinite);
    const capOk = founding.length === 1 && founding[0].openingValue === c.originalCapitalIntroduced && (others.length === 0 ? c.additionalCapitalIntroduced === 0 : Math.abs(rootSum - c.additionalCapitalIntroduced) <= 0.01) && Math.abs(c.originalCapitalIntroduced + c.additionalCapitalIntroduced - c.totalCapitalIntroduced) <= 0.01;
    const computed = linesFinite ? c.totalCapitalIntroduced + c.holdingPeriodAppreciation + c.tradeExecutionGainsLosses + c.draftConversionImpact + c.releaseWriteOffs : null;
    const observedReturn = linesFinite ? c.currentDescendantValue - c.totalCapitalIntroduced : null;
    const observedFlow = linesFinite ? c.holdingPeriodAppreciation + c.tradeExecutionGainsLosses + c.draftConversionImpact + c.releaseWriteOffs : null;
    const expectedObservedPct = Number.isFinite(observedReturn) && c.totalCapitalIntroduced > 0 ? round(100 * observedReturn / c.totalCapitalIntroduced, 4) : null;
    const pctClose = (a, b) => (a == null && b == null) || (Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= 1e-4);
    const returnOk = linesFinite ? (
      Number.isFinite(c.observedPeriodNominalReturn) && Math.abs(c.observedPeriodNominalReturn - observedReturn) <= 0.01 &&
      Number.isFinite(c.observedPeriodFlowReturn) && Math.abs(c.observedPeriodFlowReturn - observedFlow) <= 0.01 &&
      pctClose(c.observedPeriodReturnPct, expectedObservedPct) &&
      (c.openingComplete === true
        ? (c.returnScope === 'complete-lifetime' && Number.isFinite(c.lifetimeNominalReturn) && Math.abs(c.lifetimeNominalReturn - observedReturn) <= 0.01 && Number.isFinite(c.lifetimeFlowReturn) && Math.abs(c.lifetimeFlowReturn - observedFlow) <= 0.01 && pctClose(c.lifetimeNominalReturnPct, expectedObservedPct))
        : (c.openingComplete === false && c.returnScope === 'observed-period' && c.lifetimeNominalReturn === null && c.lifetimeFlowReturn === null && c.lifetimeNominalReturnPct === null))
    ) : !c.verified;
    const identityOk = linesFinite ? (Math.abs(c.reconciliation.computedEndingValue - computed) <= 0.01 && Math.abs((computed - c.currentDescendantValue) - c.reconciliation.residual) <= 0.01 && returnOk) : !c.verified;
    const tradeEvents = (c.intermediateTransactions || []).filter(e => e.kind === 'trade');
    const convEvents = (c.intermediateTransactions || []).filter(e => e.kind === 'draft-conversion');
    const relEvents = (c.intermediateTransactions || []).filter(e => e.kind === 'release');
    const tradeSumOk = !Number.isFinite(c.tradeExecutionGainsLosses) || (tradeEvents.every(e => Number.isFinite(e.tradeExecutionGain)) && Math.abs(tradeEvents.reduce((n, e) => n + e.tradeExecutionGain, 0) - c.tradeExecutionGainsLosses) <= 0.01);
    const convSumOk = !Number.isFinite(c.draftConversionImpact) || (convEvents.every(e => Number.isFinite(e.conversionImpact)) && Math.abs(convEvents.reduce((n, e) => n + e.conversionImpact, 0) - c.draftConversionImpact) <= 0.01);
    const relSumOk = !Number.isFinite(c.releaseWriteOffs) || (relEvents.every(e => e.proceeds === 0 && e.writeOff < 0 && e.marketMark > 0) && Math.abs(relEvents.reduce((n, e) => n + e.writeOff, 0) - c.releaseWriteOffs) <= 0.01);
    const verifiedOk = !c.verified || (c.issues.length === 0 && c.terminals.every(t => t.verified) && c.roots.every(r => r.verified) && c.reconciliation.complete && c.reconciliation.reconciled && Math.abs(c.reconciliation.residual) <= 0.01);
    const approximateOk = c.verified || c.issues.length > 0 || !c.reconciliation.complete;
    if (!(founding.length <= 1 && capOk && identityOk && returnOk && tradeSumOk && convSumOk && relSumOk && verifiedOk && approximateOk)) {
      componentFailures.push({ componentId: c.componentId, verified: c.verified, founding: founding.length, capOk, identityOk, returnOk, tradeSumOk, convSumOk, relSumOk, verifiedOk, approximateOk, residual: c.reconciliation.residual, computed, current: c.currentDescendantValue, reconciliation: c.reconciliation, issues: Object.keys(c.issueCounts || {}) });
    }
  }
  add('every component reconciles capital, flows, events and terminal value; verified components have no unresolved issue', componentFailures.length === 0, { checked: comps.length, failures: componentFailures.slice(0, 10) });
  const vTotals = ledgerTotals(verified), aTotals = ledgerTotals(approximate), allTotals = ledgerTotals(comps);
  const vIdentity = vTotals.originalCapitalIntroduced.value != null && vTotals.additionalCapitalIntroduced.value != null && vTotals.totalCapitalIntroduced.value != null && Math.abs(vTotals.originalCapitalIntroduced.value + vTotals.additionalCapitalIntroduced.value - vTotals.totalCapitalIntroduced.value) <= 0.01;
  const vFlow = [vTotals.holdingPeriodAppreciation.value, vTotals.tradeExecutionGainsLosses.value, vTotals.draftConversionImpact.value, vTotals.releaseWriteOffs.value];
  const vObservedOk = vIdentity && vFlow.every(Number.isFinite) && vTotals.currentDescendantValue.value != null && vTotals.observedPeriodNominalReturn.value != null && Math.abs((vTotals.currentDescendantValue.value - vTotals.totalCapitalIntroduced.value) - vTotals.observedPeriodNominalReturn.value) <= 0.01 && Math.abs(vTotals.observedPeriodFlowReturn.value - vTotals.observedPeriodNominalReturn.value) <= 0.01 && vTotals.observedPeriodReturnPct != null && Math.abs(vTotals.observedPeriodReturnPct - round(100 * vTotals.observedPeriodNominalReturn.value / vTotals.totalCapitalIntroduced.value, 4)) <= 1e-4;
  const vRecon = vObservedOk && Math.abs(vTotals.totalCapitalIntroduced.value + vFlow[0] + vFlow[1] + vFlow[2] + vFlow[3] - vTotals.currentDescendantValue.value) <= 0.01 && Math.abs(vTotals.residual.value) <= 0.01;
  const vMixedScope = verified.some(c => c.openingComplete === false);
  const vReturnScopeOk = vMixedScope
    ? (vTotals.lifetimeNominalReturn.value === null && vTotals.lifetimeNominalReturnPct === null && vTotals.observedPeriodOnlyComponentCount > 0)
    : (verified.length === 0 || (vTotals.lifetimeNominalReturn.value != null && Math.abs(vTotals.lifetimeNominalReturn.value - vTotals.observedPeriodNominalReturn.value) <= 0.01 && vTotals.lifetimeNominalReturnPct != null && Math.abs(vTotals.lifetimeNominalReturnPct - vTotals.observedPeriodReturnPct) <= 1e-4));
  add('verified segment reconciles exactly and excludes every approximate component', verified.every(c => c.verified) && approximate.every(c => !c.verified) && vRecon && verified.length + approximate.length === comps.length, { verified: vTotals, approximate: aTotals });
  add('verified return scopes are classified and lifetime percentage is withheld for unmatched populations', vReturnScopeOk, { mixedScope: vMixedScope, observedPeriodOnly: vTotals.observedPeriodOnlyComponentCount, lifetimeComplete: vTotals.lifetimeCompleteComponentCount, observedPct: vTotals.observedPeriodReturnPct, lifetimePct: vTotals.lifetimeNominalReturnPct, coverage: plain(coverage) });
  const releaseEvents = comps.flatMap(c => (c.intermediateTransactions || []).filter(e => e.kind === 'release'));
  add('releases use zero proceeds and a negative market write-off', releaseEvents.every(e => e.proceeds === 0 && e.writeOff < 0 && e.marketMark > 0), { releases: releaseEvents.length, proceedsSum: releaseEvents.reduce((n, e) => n + e.proceeds, 0), writeOffSum: round(releaseEvents.reduce((n, e) => n + e.writeOff, 0), 2) });
  const continuityCross = [];
  for (const c of comps) for (const id of c.spellIds) { const sp = AL.getSpellById(model, id); if (sp?.previousSpellId) { const prevComp = AL.investmentComponentForSpell(model, sp.previousSpellId); if (prevComp && prevComp.componentId !== c.componentId) continuityCross.push({ spellId: id, previousSpellId: sp.previousSpellId, assetKey: sp.assetKey, owner: c.owner, previousOwner: prevComp.owner, currentComponent: c.componentId, previousComponent: prevComp.componentId }); else if (prevComp) continuityCross.push({ sameComponent: true, spellId: id }); } }
  const sameCompContinuity = continuityCross.filter(x => x.sameComponent);
  add('reacquisitions stay in separate investment components and never merge prior roots', sameCompContinuity.length === 0, { crossComponentReacquisitions: continuityCross.filter(x => !x.sameComponent), sameComponentReacquisitions: sameCompContinuity.length });
  const managerFailures = [];
  for (const f of Object.values(model.franchises || {})) {
    const h = String(f.handle ?? f.id); const own = comps.filter(c => String(c.owner) === h), ownV = own.filter(c => c.verified), ownA = own.filter(c => !c.verified);
    const led = f.investmentLedger || {}, mv = led.verified || {}, ma = led.approximate || {};
    const sumsV = ledgerTotals(ownV), sumsA = ledgerTotals(ownA);
    const eq = (a, b) => Math.abs((a ?? 0) - (b ?? 0)) <= 0.011;
    const countsOk = mv.componentCount === ownV.length && ma.componentCount === ownA.length && led.componentCount === own.length;
    const verifiedOk = !ownV.length || (eq(mv.capital?.originalCapitalIntroduced?.reportedValue, sumsV.originalCapitalIntroduced.reportedValue) && eq(mv.capital?.additionalCapitalIntroduced?.reportedValue, sumsV.additionalCapitalIntroduced.reportedValue) && eq(mv.capital?.totalCapitalIntroduced?.reportedValue, sumsV.totalCapitalIntroduced.reportedValue) && eq(mv.flows?.holdingPeriodAppreciation?.reportedValue, sumsV.holdingPeriodAppreciation.reportedValue) && eq(mv.flows?.tradeExecutionGainsLosses?.reportedValue, sumsV.tradeExecutionGainsLosses.reportedValue) && eq(mv.flows?.draftConversionImpact?.reportedValue, sumsV.draftConversionImpact.reportedValue) && eq(mv.flows?.releaseWriteOffs?.reportedValue, sumsV.releaseWriteOffs.reportedValue) && eq(mv.terminal?.currentDescendantValue?.reportedValue, sumsV.currentDescendantValue.reportedValue) && eq(mv.reconciliation?.residual?.reportedValue, sumsV.residual.reportedValue) && mv.reconciliation?.complete === true && (mv.reconciliation?.reconciled === true || sumsV.reconciled) && eq(mv.observedPeriodNominalReturn?.reportedValue, sumsV.observedPeriodNominalReturn.reportedValue) && eq(mv.observedPeriodReturnPct, sumsV.observedPeriodReturnPct) && eq(mv.lifetimeNominalReturnPct, sumsV.lifetimeNominalReturnPct) && mv.observedPeriodOnlyComponentCount === sumsV.observedPeriodOnlyComponentCount && mv.lifetimeCompleteComponentCount === sumsV.lifetimeCompleteComponentCount);
    const approxOk = !ownA.length || (eq(ma.capital?.originalCapitalIntroduced?.reportedValue, sumsA.originalCapitalIntroduced.reportedValue) && eq(ma.terminal?.currentDescendantValue?.reportedValue, sumsA.currentDescendantValue.reportedValue) && ma.componentCount === ownA.length);
    const scopeOk = /ownership-period market change/.test(f.market?.scope || '') && f.market?.all !== undefined;
    const holdings = f.currentHoldings || [];
    const currentHeldSum = holdings.filter(x => x.verified && Number.isFinite(x.value)).reduce((n, x) => n + x.value, 0);
    const currentInvSum = holdings.filter(x => x.investmentVerified && Number.isFinite(x.value)).reduce((n, x) => n + x.value, 0);
    const currentOk = (f.market?.currentHoldingsValue == null) || Math.abs(f.market.currentHoldingsValue - round(currentHeldSum, 0)) <= 1;
    const verifiedCurrentOk = (f.market?.currentInvestmentVerifiedValue == null) || (Math.abs(f.market.currentInvestmentVerifiedValue - currentInvSum) <= 1 && Math.abs(currentInvSum - (mv.terminal?.currentDescendantValue?.reportedValue ?? 0)) <= 1);
    if (!(countsOk && verifiedOk && approxOk && scopeOk && currentOk && verifiedCurrentOk)) managerFailures.push({ handle: h, countsOk, verifiedOk, approxOk, scopeOk, currentOk, verifiedCurrentOk, currentHoldingsValue: f.market?.currentHoldingsValue, currentHeldSum: round(currentHeldSum, 0), currentInvSum: round(currentInvSum, 0), verifiedCurrent: f.market?.currentInvestmentVerifiedValue, verifiedTerminal: mv.terminal?.currentDescendantValue?.reportedValue, approximateTerminal: ma.terminal?.currentDescendantValue?.reportedValue });
  }
  add('manager verified and approximate ledger renderers match components and market scope is ownership-period only', managerFailures.length === 0, { managers: Object.keys(model.franchises || {}).length, failures: managerFailures.slice(0, 10) });
  return { checks, components: comps, verifiedTotal: vTotals, approximateTotal: aTotals, allTotal: allTotals, coverage: plain(coverage), verifiedComponents: verified.length, approximateComponents: approximate.length, continuityCross: continuityCross.filter(x => !x.sameComponent) };
}

/* Verify the official pick ledgers and observed pick-transfer chains against the
   model, then collect dated evidence for every unresolved post-draft custody move
   and classify the remaining approximate components. */
function verifyPickLedgerAndCustody({ model, lc, lcSeason, hist, direct, ledgerAudit }) {
  /* ---------- Official pick ledgers vs observed transaction chains ---------- */
  const rawTxRows = hist.transactions || [];
  const rawCompleteTrades = rawTxRows.filter(t => t.type === 'trade' && t.status === 'complete').sort((a, b) => Number(a.created || 0) - Number(b.created || 0));
  const chains = new Map();
  let hops = 0;
  for (const t of rawCompleteTrades) for (const pk of t.draft_picks || []) {
    if (pk.season == null || pk.round == null || pk.roster_id == null) continue;
    const key = `pick:${Number(pk.season)}-${Number(pk.round)}-${String(pk.roster_id)}`;
    let c = chains.get(key);
    if (!c) { c = { key, season: Number(pk.season), round: Number(pk.round), originalHandle: String(pk.roster_id), owner: String(pk.roster_id), hops: [], linked: true }; chains.set(key, c); }
    const prev = pk.previous_owner_id != null ? String(pk.previous_owner_id) : null;
    const owner = pk.owner_id != null ? String(pk.owner_id) : null;
    const ownerBefore = c.owner;
    const chained = prev != null && prev === ownerBefore && owner != null && owner !== ownerBefore;
    if (chained) c.owner = owner; else c.linked = false;
    hops++;
    c.hops.push({ transactionId: String(t.transaction_id), at: t.created ?? null, date: isoDate(t.created), previousOwnerHandle: prev, ownerHandle: owner, ownerBeforeHandle: ownerBefore, chained });
  }
  const chainList = [...chains.values()].sort((a, b) => a.key.localeCompare(b.key, undefined, { numeric: true }));
  const chainSummary = chainList.map(c => ({ pickKey: c.key, season: c.season, round: c.round, originalHandle: c.originalHandle, ownerHandle: c.owner, linked: c.linked, hops: c.hops.map(h => ({ date: h.date, transactionId: h.transactionId, previousOwnerHandle: h.previousOwnerHandle, ownerHandle: h.ownerHandle })) }));

  const leagueRows = asList(direct.leagueTradedPicks);
  const leagueByKey = new Map();
  for (const row of leagueRows) { const key = `pick:${Number(row.season)}-${Number(row.round)}-${String(row.roster_id)}`; leagueByKey.set(key, { ...row, key }); }
  const leagueMatched = [], leagueMismatched = [], leagueUnobserved = [];
  for (const c of chainList) {
    const row = leagueByKey.get(c.key);
    const last = c.hops[c.hops.length - 1];
    const ok = !!row && c.linked && String(row.owner_id) === c.owner && String(row.previous_owner_id) === String(last.previousOwnerHandle);
    if (ok) leagueMatched.push({ pickKey: c.key, ownerHandle: c.owner, previousOwnerHandle: String(last.previousOwnerHandle), hops: c.hops.length });
    else leagueMismatched.push({ pickKey: c.key, reason: row ? 'ledger row differs from observed transaction chain' : 'missing from league traded-picks ledger', ledger: row ? { ownerHandle: String(row.owner_id), previousOwnerHandle: String(row.previous_owner_id) } : null, observedOwnerHandle: c.owner, observedPreviousOwnerHandle: last.previousOwnerHandle, linked: c.linked });
  }
  for (const row of leagueRows) {
    const key = `pick:${Number(row.season)}-${Number(row.round)}-${String(row.roster_id)}`;
    if (!chains.has(key)) leagueUnobserved.push({ pickKey: key, season: Number(row.season), round: Number(row.round), originalHandle: String(row.roster_id), previousOwnerHandle: row.previous_owner_id != null ? String(row.previous_owner_id) : null, ownerHandle: row.owner_id != null ? String(row.owner_id) : null, source: 'Sleeper league traded-picks ledger (current snapshot, no per-row timestamp)' });
  }

  const rookieDraftId = '1325385903538974720';
  const rookieRows = asList(direct.rookieTradedPicks);
  const rookieByKey = new Map();
  for (const row of rookieRows) { const key = `pick:${Number(row.season)}-${Number(row.round)}-${String(row.roster_id)}`; rookieByKey.set(key, { ...row, key }); }
  const traded2026 = chainList.filter(c => c.season === 2026);
  const rookieLedgerMatched = [], rookieLedgerMismatched = [];
  for (const c of traded2026) {
    const row = rookieByKey.get(c.key);
    const last = c.hops[c.hops.length - 1];
    const ok = !!row && c.linked && String(row.owner_id) === c.owner && String(row.previous_owner_id) === String(last.previousOwnerHandle);
    if (ok) rookieLedgerMatched.push({ pickKey: c.key, ownerHandle: c.owner, previousOwnerHandle: String(last.previousOwnerHandle), hops: c.hops.length });
    else rookieLedgerMismatched.push({ pickKey: c.key, reason: row ? 'draft ledger row differs from observed transaction chain' : 'missing from rookie draft traded-picks ledger', ledger: row ? { ownerHandle: String(row.owner_id), previousOwnerHandle: String(row.previous_owner_id) } : null, observedOwnerHandle: c.owner, observedPreviousOwnerHandle: last.previousOwnerHandle });
  }
  for (const row of rookieRows) {
    const key = `pick:${Number(row.season)}-${Number(row.round)}-${String(row.roster_id)}`;
    if (!traded2026.some(c => c.key === key)) rookieLedgerMismatched.push({ pickKey: key, reason: 'rookie draft traded-picks row has no observed transaction chain' });
  }

  const rookieSels = (lcSeason.selections || []).filter(s => s.draftKind === 'rookie');
  const rawRookiePicks = asList(direct.picks?.rookie);
  const rawByKey = new Map();
  for (const p of rawRookiePicks) rawByKey.set(`${Number(p.round)}|${Number(p.draft_slot)}|${String(p.player_id)}`, p);
  const selMismatches = [], rawPickRosterMismatches = [], nonTradedRookieSels = [], untradedSpellFailures = [];
  for (const sel of rookieSels) {
    const key = `pick:${Number(sel.season)}-${Number(sel.round)}-${String(sel.originalHandle)}`;
    const ledger = rookieByKey.get(key) || leagueByKey.get(key) || null;
    const expectedOwner = ledger && ledger.owner_id != null ? String(ledger.owner_id) : String(sel.originalHandle);
    if (String(sel.selectingHandle) !== expectedOwner) selMismatches.push({ pickKey: key, playerId: String(sel.playerId), originalHandle: String(sel.originalHandle), selectingHandle: String(sel.selectingHandle), expectedOwner, ledgerOwnerHandle: ledger ? String(ledger.owner_id) : null });
    if (!rookieByKey.has(key)) {
      nonTradedRookieSels.push({ pickKey: key, round: sel.round, overall: sel.overall, playerId: String(sel.playerId), originalHandle: String(sel.originalHandle), selectingHandle: String(sel.selectingHandle) });
      if (String(sel.selectingHandle) !== String(sel.originalHandle)) untradedSpellFailures.push({ pickKey: key, issue: 'untraded rookie pick selection is not on its original owner' });
      const asset = model.assets?.[key];
      const firstRef = asset && asset.spells?.length ? asset.spells[0] : null;
      const firstSpell = firstRef ? AL.getSpellById(model, typeof firstRef === 'string' ? firstRef : firstRef.spellId) : null;
      if (!firstSpell || String(firstSpell.owner) !== String(sel.originalHandle) || firstSpell.acquisitionType !== 'original-own-pick' || firstSpell.provenanceIncomplete) untradedSpellFailures.push({ pickKey: key, issue: 'untraded pick root is not an original-own-pick on the original owner', firstSpell: firstSpell ? { owner: firstSpell.owner, acquisitionType: firstSpell.acquisitionType, provenanceIncomplete: !!firstSpell.provenanceIncomplete } : null });
    }
    const raw = rawByKey.get(`${Number(sel.round)}|${Number(sel.slot)}|${String(sel.playerId)}`);
    if (!raw || String(raw.roster_id) !== String(sel.selectingHandle)) rawPickRosterMismatches.push({ pickKey: key, playerId: String(sel.playerId), rawRosterId: raw ? String(raw.roster_id) : null, selectingHandle: String(sel.selectingHandle) });
  }
  const rawMatchedCount = rookieSels.filter(sel => rawByKey.has(`${Number(sel.round)}|${Number(sel.slot)}|${String(sel.playerId)}`)).length;
  const rawPickUnmatched = rawRookiePicks.filter(p => !rookieSels.some(sel => Number(sel.round) === Number(p.round) && Number(sel.slot) === Number(p.draft_slot) && String(sel.playerId) === String(p.player_id)));
  const allReconciliations = (lc.seasons || []).flatMap(s => s.draftOwnerReconciliations || []);
  const rookieReconciliations = allReconciliations.filter(r => r.draftKind === 'rookie');
  const draftRecByKind = allReconciliations.reduce((m, r) => { const k = r.draftKind || 'unknown'; m[k] = (m[k] || 0) + 1; return m; }, {});
  const draftTransferIssues = (model.integrity?.issues || []).filter(i => i.code === 'draft-pick-right-transfer-unobserved');
  const draftTransferIssueCount = Number(model.integrity?.counts?.['draft-pick-right-transfer-unobserved'] ?? 0);

  const priorChecks = [];
  for (const u of leagueUnobserved) {
    const asset = model.assets?.[u.pickKey];
    const spells = (asset?.spells || []).map(x => AL.getSpellById(model, x.spellId)).filter(Boolean);
    const open = spells.find(sp => sp.status === 'open') || spells[spells.length - 1] || null;
    const comp = open ? AL.investmentComponentForSpell(model, open.spellId) : null;
    const issue = (model.integrity?.issues || []).find(i => i.code === 'unobserved-prior-pick-transfer' && i.assetKey === u.pickKey) || null;
    u.model = open ? {
      ownerHandle: open.owner, acquisitionType: open.acquisitionType, provenanceIncomplete: !!open.provenanceIncomplete, snapshotVerified: open.snapshotVerified ?? null,
      componentId: comp?.componentId || null, componentOwnerName: comp?.ownerName || null, componentVerified: comp?.verified ?? null, componentIssueCounts: plain(comp?.issueCounts || null)
    } : null;
    u.integrityIssue = !!issue;
    priorChecks.push(!!open && String(open.owner) === String(u.ownerHandle) && open.acquisitionType === 'prior-transfer-unobserved' && !!open.provenanceIncomplete && open.snapshotVerified === true && !!comp && comp.verified === false && !!(comp.issueCounts && comp.issueCounts['unresolved-origin']) && !!issue);
  }
  const pickLedgerChecks = {
    leagueTradedPickLedgerMatchesObservedChains: leagueRows.length === 25 && leagueByKey.size === 25 && chainList.length === 24 && hops === 26 && chainList.every(c => c.linked) && leagueMatched.length === 24 && leagueMismatched.length === 0,
    rookieDraftTradedPickLedgerMatchesObservedChains: rookieRows.length === 9 && rookieByKey.size === 9 && traded2026.length === 9 && rookieLedgerMatched.length === 9 && rookieLedgerMismatched.length === 0,
    rookieDraftSelectionsMatchPickLedgersAndRawPicks: rookieSels.length === 40 && rawRookiePicks.length === 40 && rawMatchedCount === rookieSels.length && rawPickUnmatched.length === 0 && selMismatches.length === 0 && rawPickRosterMismatches.length === 0,
    untradedRookiePicksUseOriginalOwnPickRoots: nonTradedRookieSels.length === 31 && nonTradedRookieSels.every(s => s.selectingHandle === s.originalHandle) && untradedSpellFailures.length === 0,
    noFalseRookiePickTransferWarnings: rookieReconciliations.length === 0 && draftTransferIssues.length === 0 && draftTransferIssueCount === 0,
    unobservedPriorPickTransferDisclosedAsApproximate: leagueUnobserved.length === 1 && leagueUnobserved[0].pickKey === 'pick:2027-3-7' && leagueUnobserved[0].ownerHandle === '3' && leagueUnobserved[0].previousOwnerHandle === '7' && priorChecks.length === 1 && priorChecks.every(Boolean)
  };
  const pickLedgerEvidence = {
    source: 'Sleeper public API: GET /league/{id}/traded_picks, GET /draft/{rookieDraftId}/traded_picks and GET /draft/{id}/picks, compared with complete-trade draft_picks rows in the normalized 2026 transaction history.',
    observed: { tradedPicks: chainList.length, hops, chains: chainSummary },
    leagueLedger: { rows: leagueRows.length, uniquePicks: leagueByKey.size, matched: leagueMatched, mismatched: leagueMismatched, unobserved: leagueUnobserved },
    rookieDraftLedger: { draftId: rookieDraftId, rows: rookieRows.length, uniquePicks: rookieByKey.size, matched: rookieLedgerMatched, mismatched: rookieLedgerMismatched },
    draftSelections: {
      rookieSelections: rookieSels.length, tradedRookieSelections: rookieSels.length - nonTradedRookieSels.length, untradedRookieSelections: nonTradedRookieSels.length,
      untradedOriginalOwnerSelections: nonTradedRookieSels.filter(s => s.selectingHandle === s.originalHandle).length,
      selectionMismatches: selMismatches, rawPicks: rawRookiePicks.length, rawPicksWithoutSelection: rawPickUnmatched.length, rawPickMismatches: rawPickRosterMismatches, untradedRootFailures: untradedSpellFailures
    },
    reconciliation: { total: allReconciliations.length, byDraftKind: draftRecByKind, rookieReconciliations: rookieReconciliations.length, falseDraftTransferWarningCount: draftTransferIssueCount, draftTransferWarningDetails: draftTransferIssues.map(i => ({ assetKey: i.assetKey, owner: i.owner })) },
    checks: pickLedgerChecks,
    note: 'A rookie pick owner is reconciled only to a consistent observed pick-right transfer chain, never to later player roster custody. All 9 traded 2026 rookie picks match both the rookie draft and league traded-picks ledgers and their observed chains; all 31 untraded rookie picks stay with their original owner. One 2027 third-round pick (original Team 7, owned by Team 3) is in the league ledger without an observed transfer and stays approximate.'
  };

  /* ---------- Dated post-draft custody evidence ---------- */
  const ev = lcSeason.evidence || {};
  const matchups = ev.matchups instanceof Map ? ev.matchups : new Map(Object.entries(ev.matchups || {}));
  const rosterByOwner = ev.rosterByOwner instanceof Map ? ev.rosterByOwner : new Map(Object.entries(ev.rosterByOwner || {}));
  const ridToHandle = new Map();
  for (const [h, rid] of rosterByOwner) ridToHandle.set(String(rid), String(h));
  const weekKeys = [...matchups.keys()].map(Number).filter(Number.isFinite).sort((a, b) => a - b);
  const weekByPlayer = new Map();
  const weeksWithRosters = [];
  for (const w of weekKeys) {
    const rows = asList(matchups.get(w) ?? matchups.get(String(w)));
    if (!rows.length) continue;
    let seen = 0;
    for (const r of rows) {
      const h = ridToHandle.get(String(r.roster_id)); if (h == null) continue;
      seen++;
      for (const pid of r.players || []) { const id = String(pid); if (!weekByPlayer.has(id)) weekByPlayer.set(id, []); weekByPlayer.get(id).push({ week: w, handle: h }); }
    }
    if (seen) weeksWithRosters.push(w);
  }
  const maxWeek = weekKeys.length ? weekKeys[weekKeys.length - 1] : null;
  const currentByPlayer = new Map();
  for (const t of lc.currentTeams || []) for (const pid of t.rosterPlayers || []) { const id = String(pid); if (!currentByPlayer.has(id)) currentByPlayer.set(id, String(t.handle)); }
  const playerTransactions = pid => (lcSeason.transactions || []).filter(t => asList(t.adds).some(a => String(a.playerId) === pid) || asList(t.drops).some(d => String(d.playerId) === pid))
    .map(t => ({
      transactionId: String(t.transactionId), at: t.at ?? null, date: isoDate(t.at), type: t.type || 'unknown',
      adds: asList(t.adds).filter(a => String(a.playerId) === pid).map(a => ({ toHandle: a.toHandle != null ? String(a.toHandle) : null, fromHandle: a.fromHandle != null ? String(a.fromHandle) : null })),
      drops: asList(t.drops).filter(d => String(d.playerId) === pid).map(d => ({ fromHandle: d.fromHandle != null ? String(d.fromHandle) : null }))
    }));
  const seasonNum = Number(lcSeason.season) || 2026;
  const sep1 = new Date(Date.UTC(seasonNum, 8, 1));
  const firstMonday = 1 + (8 - sep1.getUTCDay()) % 7;
  const weekOneKickoff = Date.UTC(seasonNum, 8, firstMonday + 3);
  const weekStartIso = w => isoDate(weekOneKickoff + (Number(w) - 1) * 7 * 86400000);
  const dateBasis = 'NFL week start (Thursday kickoff) derived with the same formula as the Vault ownership-production boundary';
  const cases = [];
  for (const sel of rookieSels) {
    const pid = String(sel.playerId);
    const draftOwner = String(sel.selectingHandle);
    const spells = (model.assets?.['player:' + pid]?.spells || []).map(x => AL.getSpellById(model, x.spellId)).filter(Boolean);
    const draftSpell = spells.find(sp => sp.acquisitionType === 'rookie-draft' && sp.viaDraft && String(sp.viaDraft.draftId) === String(sel.draftId) && Number(sp.viaDraft.overall) === Number(sel.overall)) || spells.find(sp => sp.acquisitionType === 'rookie-draft' && String(sp.owner) === draftOwner);
    if (!draftSpell) continue;
    const unresolved = !!(draftSpell.custodyMismatch || draftSpell.custodyUnverifiedAtCutoff || draftSpell.closureInferred || (draftSpell.status === 'open' && draftSpell.snapshotVerified !== true));
    if (!unresolved) continue;
    const weeks = weekByPlayer.get(pid) || [];
    const weekNumbers = weeks.map(w => w.week);
    const firstWeek = weekNumbers.length ? Math.min(...weekNumbers) : null;
    const lastWeek = weekNumbers.length ? Math.max(...weekNumbers) : null;
    const byHandle = {};
    for (const w of weeks) { if (!byHandle[w.handle]) byHandle[w.handle] = []; byHandle[w.handle].push(w.week); }
    for (const h of Object.keys(byHandle)) { const list = byHandle[h]; byHandle[h] = { weeks: list.length, firstWeek: Math.min(...list), lastWeek: Math.max(...list) }; }
    const obsTx = playerTransactions(pid);
    const currentHandle = currentByPlayer.get(pid) || null;
    const pickKey = `pick:${Number(sel.season)}-${Number(sel.round)}-${String(sel.originalHandle)}`;
    const pickChain = chains.get(pickKey) || null;
    const comp = AL.investmentComponentForSpell(model, draftSpell.spellId);
    const playerName = sel.playerName || lc.playerInfo?.[pid]?.name || model.assets?.['player:' + pid]?.name || `Player ${pid}`;
    cases.push({
      playerId: pid, playerName, pickKey, round: sel.round, slot: sel.slot, overall: sel.overall, draftId: String(sel.draftId), draftDate: isoDate(sel.at), draftDateBasis: sel.atBasis || null,
      originalPickOwner: String(sel.originalHandle), draftingOwner: draftOwner, draftingOwnerName: lc.franchiseNames?.[draftOwner] || ('Team ' + draftOwner),
      pickTradedObserved: !!pickChain, pickTransferHops: pickChain ? pickChain.hops.map(h => ({ date: h.date, transactionId: h.transactionId, previousOwnerHandle: h.previousOwnerHandle, ownerHandle: h.ownerHandle })) : [],
      pickLedgerOwnerHandle: rookieByKey.get(pickKey) ? String(rookieByKey.get(pickKey).owner_id) : (leagueByKey.get(pickKey) ? String(leagueByKey.get(pickKey).owner_id) : null),
      observedWeeklyCustody: { weeksObserved: weeks.length, firstWeek, firstWeekStart: firstWeek != null ? weekStartIso(firstWeek) : null, lastWeek, lastWeekStart: lastWeek != null ? weekStartIso(lastWeek) : null, byHandle, source: 'Sleeper weekly matchup roster membership (fully observed weeks)' },
      currentRosterHandle: currentHandle, observedTransactions: obsTx,
      draftingOwnerSpell: {
        spellId: draftSpell.spellId, status: draftSpell.status, custodyMismatch: !!draftSpell.custodyMismatch, custodyUnverifiedAtCutoff: !!draftSpell.custodyUnverifiedAtCutoff,
        snapshotVerified: draftSpell.snapshotVerified ?? null, closureInferred: !!draftSpell.closureInferred, dispositionType: draftSpell.dispositionType || null,
        componentIssues: comp ? Object.keys(comp.issueCounts || {}).sort() : []
      },
      componentId: comp?.componentId || null, componentOwnerName: comp?.ownerName || null, componentVerified: comp?.verified ?? null,
      conclusion: weeks.length
        ? `Drafted by ${draftOwner} on ${isoDate(sel.at)}; weekly rosters place the player with ${Object.keys(byHandle).join(', ')} in weeks ${firstWeek}-${lastWeek} (${weekStartIso(firstWeek)} to ${weekStartIso(lastWeek)}) with no observed transaction from the drafting owner. The post-draft custody move lacks dated acquisition evidence, so the component stays approximate.`
        : `Drafted by ${draftOwner} on ${isoDate(sel.at)}; not on any weekly roster or the current roster. Observed transactions: ${obsTx.map(t => `${t.type} ${t.date} (drop from ${t.drops.map(d => d.fromHandle).join(', ') || 'unknown'})`).join('; ') || 'none'}. No dated acquisition by the observed holder exists, so the component stays approximate.`
    });
  }
  cases.sort((a, b) => Number(a.overall) - Number(b.overall) || String(a.playerId).localeCompare(String(b.playerId), undefined, { numeric: true }));
  const EXPECTED_CUSTODY_IDS = ['13272', '13274', '13279', '13281', '13288', '13298', '13305', '13317', '13319', '13320', '13346', '13404'];
  const weeklyCases = cases.filter(c => c.observedWeeklyCustody.weeksObserved > 0);
  const inferredCases = cases.filter(c => c.draftingOwnerSpell.closureInferred);
  const caseTx = cases.flatMap(c => c.observedTransactions.map(t => ({ playerId: c.playerId, ...t })));
  const weeksComplete = weekKeys.length > 0 && weekKeys.every((w, i) => w === i + 1) && weekKeys.length === Math.max(Number(ev.through) || 0, Number(ev.playoffThrough) || 0) && weekKeys.length === weeksWithRosters.length && asList(ev.missingWeeks).length === 0;
  const weeklyCustodyConsistent = weeklyCases.length === 11 && weeklyCases.every(c => {
    const handles = Object.keys(c.observedWeeklyCustody.byHandle);
    const h = handles[0];
    return handles.length === 1 && h !== c.draftingOwner && c.observedWeeklyCustody.firstWeek === 1 && c.observedWeeklyCustody.lastWeek === maxWeek && c.observedWeeklyCustody.byHandle[h].weeks === maxWeek && c.observedWeeklyCustody.firstWeekStart === weekStartIso(1) && c.observedWeeklyCustody.lastWeekStart === weekStartIso(maxWeek) && c.currentRosterHandle === h;
  });
  const inferredDropDated = inferredCases.length === 1 && inferredCases[0].observedWeeklyCustody.weeksObserved === 0 && inferredCases[0].currentRosterHandle === null && inferredCases[0].observedTransactions.length === 1 && inferredCases[0].observedTransactions[0].type === 'free_agent' && !!inferredCases[0].observedTransactions[0].date && inferredCases[0].observedTransactions[0].drops.some(d => d.fromHandle === '3') && inferredCases[0].observedTransactions[0].adds.length === 0;
  const noObservedAcquisition = caseTx.length === 1 && caseTx.every(t => t.type === 'free_agent' && t.drops.length === 1 && t.drops[0].fromHandle === '3' && t.adds.length === 0) && cases.every(c => !c.observedTransactions.some(t => t.drops.some(d => d.fromHandle === c.draftingOwner)));
  const custodyChecks = {
    postDraftCustodyCasesCompleteAndApproximate: cases.length === 12 && EXPECTED_CUSTODY_IDS.every(id => cases.some(c => c.playerId === id)) && cases.every(c => !!c.componentId && c.componentVerified === false && (c.observedWeeklyCustody.weeksObserved > 0 || c.observedTransactions.length > 0)),
    weeklyCustodyEvidenceDatedAndContinuous: weeksComplete && weeklyCustodyConsistent,
    inferredDropCaseHasDatedObservedDrop: inferredDropDated,
    noObservedAcquisitionExplainsCustodyMove: noObservedAcquisition
  };
  const custodyEvidence = {
    source: `Sleeper weekly matchup roster membership from the normalized 2026 evidence (weeks 1-${maxWeek}), the current roster snapshot, and normalized transaction adds/drops.`,
    season: Number(lcSeason.season), weeksObserved: weekKeys, weeksWithRosters, missingWeeks: asList(ev.missingWeeks), through: ev.through ?? null, playoffThrough: ev.playoffThrough ?? null, dateBasis,
    cases,
    summary: {
      cases: cases.length, weeklyCustodyCases: weeklyCases.length, inferredDropCases: inferredCases.length, observedPlayerTransactions: caseTx.length,
      allComponentsApproximate: cases.every(c => c.componentVerified === false), expectedCaseIdsFound: EXPECTED_CUSTODY_IDS.filter(id => cases.some(c => c.playerId === id)).length
    },
    checks: custodyChecks,
    note: 'Weekly roster membership and drops are dated evidence of who held each player. They do not prove an acquisition transaction, date or consideration. All 12 cases lack an observed acquisition by the observed holder, so their components stay out of verified totals.'
  };

  /* ---------- Remaining approximate components: missing dated marks only ---------- */
  const approximateComponents = (ledgerAudit?.components || []).filter(c => !c.verified);
  const custodyComponentIds = new Set(cases.map(c => c.componentId).filter(Boolean));
  const priorPickKeys = new Set(leagueUnobserved.map(u => u.pickKey));
  const missingMarkComponents = approximateComponents.filter(c => !custodyComponentIds.has(c.componentId) && !(c.assetKeys || []).some(k => priorPickKeys.has(k)));
  const byIssue = {};
  for (const c of missingMarkComponents) for (const k of Object.keys(c.issueCounts || {})) byIssue[k] = (byIssue[k] || 0) + 1;
  const unpricedEvidence = {
    approximateComponents: approximateComponents.length,
    postDraftCustodyUnresolvedComponents: approximateComponents.filter(c => custodyComponentIds.has(c.componentId)).length,
    unobservedPriorPickTransferComponents: approximateComponents.filter(c => (c.assetKeys || []).some(k => priorPickKeys.has(k))).length,
    missingDatedMarkComponents: missingMarkComponents.length, missingMarkIssueCounts: byIssue,
    missingDatedMarkReason: 'Each component below is missing only a dated market mark: the player has no usable dated KTC quote at the event date or cutoff (absent from the dated price snapshot at that time, or never present in the dated history). Undated current values are not substituted and pricing is unchanged.',
    components: missingMarkComponents.map(c => ({
      componentId: c.componentId, ownerName: c.ownerName, issueCounts: plain(c.issueCounts || null),
      spells: (c.spellIds || []).map(id => AL.getSpellById(model, id)).filter(sp => sp && sp.type === 'player').map(sp => {
        const q = x => x ? { status: x.status || 'unavailable', date: x.date || null, ageDays: x.ageDays ?? null } : null;
        return { playerId: sp.assetKey.replace(/^player:/, ''), playerName: sp.name, status: sp.status, acquisitionType: sp.acquisitionType, dispositionType: sp.dispositionType || null, acquiredDate: isoDate(sp.acquiredAt), departedDate: isoDate(sp.departedAt), acquisitionQuote: q(sp.acquisitionMarketValue), dispositionQuote: q(sp.dispositionMarketValue), currentQuote: q(sp.currentMarketValue) };
      })
    }))
  };
  return { pickLedgerEvidence, custodyEvidence, unpricedEvidence };
}

async function main() {
  const started = Date.now(), goldCounter = { remote: 0, local: 0, bytes: 0 };
  const Vault = loadVault(makeFetch(goldCounter));
  const pipelineStart = Date.now();
  const goldRes = await Vault.fetchAndGradeAllTrades(GOLD_ID, { includeOutcomes: true, includeManagerPortfolio: true });
  const goldPipelineMs = Date.now() - pipelineStart;
  const rssAfterPipelineMB = round(process.memoryUsage().rss / 1048576, 1);
  const afterPipelineRequests = { remote: goldCounter.remote, local: goldCounter.local, bytes: goldCounter.bytes };
  const lc = goldRes.lifecycle;
  if (!lc || !Array.isArray(lc.seasons) || !lc.seasons.length) throw new Error('Gold pipeline returned no lifecycle input');

  // Direct public API spot checks (raw source records, independent of pipeline normalization).
  const verifyCounter = { remote: 0, local: 0, bytes: 0 };
  const direct = { picks: {}, errors: {} };
  const startupDraftId = '1316349160005328896', rookieDraftId = '1325385903538974720';
  for (const [kind, draftId] of [['startup', startupDraftId], ['rookie', rookieDraftId]]) {
    try { direct.picks[kind] = await api('/draft/' + draftId + '/picks', verifyCounter) || []; }
    catch (e) { direct.picks[kind] = []; direct.errors.picks = String(e.message || e); }
  }
  for (const [key, week] of [['txWeek1', 1], ['txWeek13', 13]]) {
    try { direct[key] = await api('/league/' + GOLD_ID + '/transactions/' + week, verifyCounter) || []; }
    catch (e) { direct[key] = []; direct.errors[key] = String(e.message || e); }
  }
  try { direct.rosters = await api('/league/' + GOLD_ID + '/rosters', verifyCounter) || []; }
  catch (e) { direct.rosters = []; direct.errors.rosters = String(e.message || e); }
  try { direct.leagueTradedPicks = await api('/league/' + GOLD_ID + '/traded_picks', verifyCounter) || []; }
  catch (e) { direct.leagueTradedPicks = []; direct.errors.leagueTradedPicks = String(e.message || e); }
  try { direct.rookieTradedPicks = await api('/draft/' + rookieDraftId + '/traded_picks', verifyCounter) || []; }
  catch (e) { direct.rookieTradedPicks = []; direct.errors.rookieTradedPicks = String(e.message || e); }

  const asOf = Date.now();
  const buildStart = Date.now();
  const state = { ...goldRes, league: goldRes.league, leagueId: GOLD_ID };
  const model = AL.buildLifecycle(state, { vault: Vault, asOf });
  const goldModelBuildMs = Date.now() - buildStart;
  const rssAfterModelMB = round(process.memoryUsage().rss / 1048576, 1);
  const derivedRequests = { remote: goldCounter.remote - afterPipelineRequests.remote, local: goldCounter.local - afterPipelineRequests.local };
  const hStart = process.hrtime.bigint();
  const cache = AL.createLifecycleCache();
  const cachedBuild = AL.buildCached(cache, state, { vault: Vault, asOf });
  const cacheBuildMs = round(Number(process.hrtime.bigint() - hStart) / 1e6, 3);
  const hHit = process.hrtime.bigint();
  const cachedHit = AL.buildCached(cache, state, { vault: Vault, asOf });
  const cacheHitMs = round(Number(process.hrtime.bigint() - hHit) / 1e6, 4);
  const cacheStats = plain(cache.stats());

  const hist = goldRes.history.find(h => Number(h.season) === 2026) || goldRes.history[0];
  const lcSeason = lc.seasons.find(s => Number(s.season) === 2026) || lc.seasons[0];
  const gold = verifyBenchmark({ goldRes, model, lc, hist, lcSeason, direct, asOf });
  const franchises = franchiseCoverage(model);
  const lifecycleIssueList = (model.integrity?.issues || []).filter(i => !/draft-pick-timestamp-approximate/.test(i.code)).slice(0, 60);
  const reconciliations = (lc.seasons || []).flatMap(s => s.draftOwnerReconciliations || []);
  const reconciliationSummary = {
    count: reconciliations.length,
    byDraftKind: reconciliations.reduce((m, r) => { const k = r.draftKind || 'unknown'; m[k] = (m[k] || 0) + 1; return m; }, {}),
    byBasis: reconciliations.reduce((m, r) => { const k = r.basis || 'unknown'; m[k] = (m[k] || 0) + 1; return m; }, {}),
    examples: reconciliations.slice(0, 6).map(r => ({ draftKind: r.draftKind, round: r.round, slot: r.slot, playerId: r.playerId, reportedHandle: r.reportedHandle, reconciledHandle: r.reconciledHandle, basis: r.basis, evidenceTransactionId: r.evidenceTransactionId ?? null })),
    note: 'A consistent observed pick-right transfer chain is primary evidence for rookie selections, so a proven pick owner is never overwritten by later roster custody. Rookie selections with no observed pick transfer keep the reported pick owner. Startup selections have no pick-right ledger and reconcile to earliest observed departure, else current roster custody. Raw reported fields remain recorded on each selection.'
  };

  // Other leagues: bounded production pipeline with period cutoffs.
  const histConfigs = [
    { key: 'gold8_2025_2024', name: 'The League of Gold 2025-2024 chain', leagueId: '1181006214422151168', expectedSeasons: ['1181006214422151168', '1094711595344695296'], format: '8-team, superflex, median games, TE premium 0.5, 9 starters (QB RB RB WR WR TE FLEX FLEX SUPER_FLEX)', cutoffAt: Date.UTC(2026, 1, 15) },
    { key: 'montana_2025_2023', name: 'Montana Dynasty 2025-2023 chain', leagueId: '1214088500836564993', expectedSeasons: ['1214088500836564993', '1048334879261343744', '915741380545290240'], format: '10-team, 1QB, no median games, K/DEF, 10 starters (QB RB RB WR WR TE FLEX FLEX K DEF)', cutoffAt: Date.UTC(2026, 1, 15) }
  ];
  const otherLeagues = [];
  for (const cfg of histConfigs) otherLeagues.push(await historicalLeague(cfg));

  // Independent lifetime ledger recomputation over every component, plus the five-player chain and JT/Nico weekly decomposition.
  const ledgerVerifyStart = Date.now();
  const ledgerAudit = verifyInvestmentLedger(model);
  const ledgerVerificationMs = Date.now() - ledgerVerifyStart;
  const pickLedgerCustody = verifyPickLedgerAndCustody({ model, lc, lcSeason, hist, direct, ledgerAudit });
  const { pickLedgerEvidence, custodyEvidence, unpricedEvidence } = pickLedgerCustody;
  const chainAssets = gold.benchmarkAssets.map(a => ({
    label: a.label, name: a.name, playerId: a.playerId, assetKey: a.assetKey, currentHolder: a.currentHolder,
    spells: (model.assets[a.assetKey]?.spells || []).map(s => {
      const sp = AL.getSpellById(model, s.spellId), comp = AL.investmentComponentForSpell(model, s.spellId);
      return { spellId: s.spellId, owner: sp.owner, ownerName: sp.ownerName, acquisitionType: sp.acquisitionType, acquisitionDate: isoDate(sp.acquiredAt), acquisitionValue: sp.acquisitionMarketValue?.value ?? null, dispositionType: sp.dispositionType || null, dispositionDate: isoDate(sp.departedAt), dispositionValue: sp.dispositionMarketValue?.value ?? null, status: sp.status, currentValue: sp.currentMarketValue?.value ?? null, componentId: comp?.componentId || null, componentVerified: comp?.verified ?? null, componentOwner: comp?.ownerName ?? null }
    })
  }));
  const chainCompMap = new Map();
  for (const a of chainAssets) for (const s of a.spells) { const c = AL.investmentComponentForSpell(model, s.spellId); if (c) chainCompMap.set(c.componentId, c); }
  const chainComponents = [...chainCompMap.values()].map(ledgerComponentDetail).sort((a, b) => Number(b.verified) - Number(a.verified) || String(a.componentId).localeCompare(String(b.componentId)));
  const chainEventMap = new Map();
  for (const c of chainComponents) for (const e of c.intermediateTransactions) { const k = e.kind === 'trade' ? `trade:${e.transactionId || e.date}:${e.owner}` : e.kind === 'draft-conversion' ? `conv:${e.date}:${e.to?.name}` : `rel:${e.date}:${e.name}`; if (!chainEventMap.has(k)) chainEventMap.set(k, { ...e, componentId: c.componentId, componentVerified: c.verified }); }
  const chainEvents = [...chainEventMap.values()].sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')) || String(a.kind).localeCompare(String(b.kind)));
  const chainNames = chainAssets.map(a => a.name);
  const chainTrades = gold.allTrades.filter(t => [...(t.sent || []), ...(t.received || [])].some(x => chainNames.some(n => String(x.name || '').includes(n) || n.includes(String(x.name || '')))));
  const chainTradeIds = [...new Set(chainTrades.map(t => t.transactionId))];
  const chainChecks = {
    allFiveAssetsMappedToComponents: chainAssets.length === 5 && chainAssets.every(a => a.spells.length > 0 && a.spells.every(s => s.componentId)),
    allChainTransactionsCaptured: chainTradeIds.length > 0 && chainTradeIds.every(id => chainEvents.some(e => e.transactionId === id)),
    verifiedChainComponentsReconcileExactly: chainComponents.filter(c => c.verified).every(c => c.reconciliation.complete && c.reconciliation.reconciled && Math.abs(c.reconciliation.residual) <= 0.01 && c.issues.length === 0),
    everyChainSpellAccountedOnce: chainAssets.every(a => new Set(a.spells.map(s => s.spellId)).size === a.spells.length)
  };
  const chain = {
    assets: chainAssets, components: chainComponents, events: chainEvents, trades: chainTrades.map(t => ({ transactionId: t.transactionId, date: t.date, partners: t.partners, sent: t.sent.map(x => x.name), received: t.received.map(x => x.name) })),
    counts: { assets: chainAssets.length, spells: chainAssets.reduce((n, a) => n + a.spells.length, 0), components: chainComponents.length, verifiedComponents: chainComponents.filter(c => c.verified).length, approximateComponents: chainComponents.filter(c => !c.verified).length, events: chainEvents.length, trades: chainTradeIds.length },
    checks: chainChecks, note: 'Complete ledger trace for Jared Goff, Kaytron Allen, Rashee Rice, Kenneth Gainwell and Zach Charbonnet. Verified components reconcile exactly; approximate components (for example unresolved draft custody) are shown separately with their issues, never merged into verified totals.'
  };
  const JT_ID = '1394925696073072640';
  const jtWeeks = (goldRes.allGraded || []).map(g => {
    const id = String(g.tx?.transaction_id ?? g.id ?? ''); if (id !== JT_ID) return null;
    const side = String(g.teamA?.rosterId) === '1' ? 'A' : (String(g.teamB?.rosterId) === '1' ? 'B' : null); if (!side) return null;
    const share = g.allocatedOutcome?.[side]?.regular || null, playoffShare = g.allocatedOutcome?.[side]?.playoff || null;
    const direct = g.gameLedger?.[side] || null, directSummary = direct ? { games: direct.games ?? null, actualWins: direct.actualWins ?? null, withoutWins: direct.withoutWins ?? null, gained: direct.gained ?? null, lost: direct.lost ?? null, tieChanges: direct.tieChanges ?? null, net: direct.net ?? null, changedGames: Array.isArray(direct.changed) ? direct.changed.length : null } : null;
    const realWeeks = g.realizedImprovement?.weekly || [], shareWeeks = share?.weekly || [];
    const shareByWeek = new Map(shareWeeks.map(w => [`${Number(w.year)}-${Number(w.week)}`, w]));
    const rows = realWeeks.map(w => {
      const year = Number(w.year ?? w.season ?? g.tx?.season ?? g.season);
      const rec = w['record' + side], aw = shareByWeek.get(`${year}-${Number(w.week)}`) || null;
      const observed = rec ? { opponent: rec.opponent ?? null, actualPoints: rec.actual ?? null, withoutPoints: rec.without ?? null, opponentActual: rec.opponentActual ?? null, opponentWithout: rec.opponentWithout ?? null, headActual: rec.headActual ?? null, headWithout: rec.headWithout ?? null, medianActual: rec.medianActual ?? null, medianWithout: rec.medianWithout ?? null } : null;
      const directReversal = rec ? { headChange: rec.headToHeadDelta ?? 0, medianChange: rec.medianDelta ?? 0, totalWinChange: (rec.headToHeadDelta ?? 0) + (rec.medianDelta ?? 0), headOutcomeChanged: (rec.headToHeadDelta ?? 0) !== 0, medianOutcomeChanged: (rec.medianDelta ?? 0) !== 0 } : null;
      const jointAllocation = aw ? { jointTrades: aw.jointTrades ?? null, method: aw.method || null, allocatedHead: aw.head ?? 0, allocatedMedian: aw.median ?? 0, allocatedPoints: aw.points ?? null, allocatedTotalWins: aw.totalWins ?? ((aw.head ?? 0) + (aw.median ?? 0)), jointDelta: aw.jointDelta ? plain(aw.jointDelta) : null, coveredTradeActual: aw.with ? plain(aw.with) : null, coveredTradeWithout: aw.without ? plain(aw.without) : null } : null;
      return { year, week: Number(w.week), observed, directReversal, jointAllocation };
    });
    const sum = getter => rows.reduce((n, r) => n + (Number.isFinite(getter(r)) ? getter(r) : 0), 0);
    const directHead = sum(r => r.directReversal?.headChange), directMedian = sum(r => r.directReversal?.medianChange);
    const allocHeadSum = sum(r => r.jointAllocation?.allocatedHead), allocMedianSum = sum(r => r.jointAllocation?.allocatedMedian);
    const observedFromWeekly = { withHead: sum(r => r.jointAllocation?.coveredTradeActual?.head), withMedian: sum(r => r.jointAllocation?.coveredTradeActual?.median), withoutHead: sum(r => r.jointAllocation?.coveredTradeWithout?.head), withoutMedian: sum(r => r.jointAllocation?.coveredTradeWithout?.median), pointsWith: round(sum(r => r.jointAllocation?.coveredTradeActual?.points), 2), pointsWithout: round(sum(r => r.jointAllocation?.coveredTradeWithout?.points), 2) };
    const fullPortfolio = goldRes.managerPortfolio?.get?.('1') || goldRes.managerPortfolio?.['1'] || null;
    return {
      transactionId: id, date: isoDate(g.created ?? g.tx?.created), teams: [g.teamA?.teamName || null, g.teamB?.teamName || null], skatSide: side,
      observed: {
        portfolioRecord: { weeks: share?.weeks ?? rows.length, withHead: observedFromWeekly.withHead, withMedian: observedFromWeekly.withMedian, withTotalWins: observedFromWeekly.withHead + observedFromWeekly.withMedian, withoutHead: observedFromWeekly.withoutHead, withoutMedian: observedFromWeekly.withoutMedian, withoutTotalWins: observedFromWeekly.withoutHead + observedFromWeekly.withoutMedian, pointsWith: observedFromWeekly.pointsWith, pointsWithout: observedFromWeekly.pointsWithout, scope: 'Covered-week lineup totals with all covered trades active versus removing every covered trade active in each week. These are observed/counterfactual totals, not causal attribution.' },
        seasonPortfolioSummary: fullPortfolio ? { weeks: fullPortfolio.weeks ?? null, withHead: fullPortfolio.withHead ?? null, withMedian: fullPortfolio.withMedian ?? null, withoutHead: fullPortfolio.withoutHead ?? null, withoutMedian: fullPortfolio.withoutMedian ?? null, head: fullPortfolio.head ?? null, median: fullPortfolio.median ?? null, approxWeeks: fullPortfolio.approxWeeks ?? null, exactWeeks: fullPortfolio.exactWeeks ?? null } : null,
        directGameLedgerSummary: directSummary,
        note: 'Observed results are the actual league outcomes and lineup totals while the trade was in place; gameLedger counts head-to-head plus median games across all regular-season games.'
      },
      directReversalEstimate: {
        weeks: rows.length, weeksWithChangedOutcome: rows.filter(r => r.directReversal && (r.directReversal.headOutcomeChanged || r.directReversal.medianOutcomeChanged)).length,
        headChangedWeeks: rows.filter(r => r.directReversal?.headOutcomeChanged).length, medianChangedWeeks: rows.filter(r => r.directReversal?.medianOutcomeChanged).length,
        headWins: round(directHead, 4), medianWins: round(directMedian, 4), totalWins: round(directHead + directMedian, 4),
        gameLedgerNet: directSummary?.net ?? null,
        note: 'Direct reversal removes only this trade from the weekly lineups. It is a scenario estimate for changed outcomes while the trade was held, not proof of causation.'
      },
      jointAllocationEstimate: share ? {
        headWins: round(share.head ?? 0, 4), medianWins: round(share.median ?? 0, 4), totalAllocatedWinEquivalents: round((share.head ?? 0) + (share.median ?? 0), 4), allocatedPoints: round(share.points ?? 0, 4),
        weeklyHeadSum: round(allocHeadSum, 4), weeklyMedianSum: round(allocMedianSum, 4), weeks: share.weeks ?? null, exactWeeks: share.exactWeeks ?? 0, approxWeeks: share.approxWeeks ?? share.weeks ?? null, titleWeeks: share.titleWeeks ?? null,
        note: 'Joint allocation spreads shared-week credit across all overlapping trades using Shapley-style marginal averages (exact when few, sampling when many). The weekly rows show this trade marginal share versus removing all covered trades, so the figures are counterfactual estimates, not causal facts.'
      } : null,
      weekly: rows,
      guardrail: 'Observed results, direct reversal scenario and joint allocation estimate are separate. Counterfactual estimates are not causal facts and do not show that this trade alone caused wins, losses or titles.'
    };
  }).find(Boolean) || null;
  const jtRows = jtWeeks?.weekly || [];
  const jtWeeklySum = getter => jtRows.reduce((n, r) => n + (Number.isFinite(getter(r)) ? getter(r) : 0), 0);
  const jtAllocTotal = jtWeeks?.jointAllocationEstimate?.totalAllocatedWinEquivalents ?? null;
  const jtChecks = {
    jtNicoTradeFoundWithWeeklyRows: !!jtWeeks && jtRows.length === 14 && jtWeeks.transactionId === JT_ID,
    jtWeeklyAllocationsMatchTotals: !!jtWeeks && Math.abs(jtWeeklySum(r => r.jointAllocation?.allocatedHead) - (jtWeeks.jointAllocationEstimate?.headWins ?? NaN)) <= 0.01 && Math.abs(jtWeeklySum(r => r.jointAllocation?.allocatedMedian) - (jtWeeks.jointAllocationEstimate?.medianWins ?? NaN)) <= 0.01 && Math.abs(jtWeeklySum(r => r.directReversal?.headChange) - (jtWeeks.directReversalEstimate?.headWins ?? NaN)) <= 0.01 && Math.abs(jtWeeklySum(r => r.directReversal?.medianChange) - (jtWeeks.directReversalEstimate?.medianWins ?? NaN)) <= 0.01,
    jtDirectReversalMatchesGameLedger: !!jtWeeks && jtWeeks.directReversalEstimate?.gameLedgerNet != null && Math.abs(jtWeeks.directReversalEstimate.totalWins - jtWeeks.directReversalEstimate.gameLedgerNet) <= 0.01,
    jtSeparatesObservedDirectJoint: !!jtWeeks && !!jtWeeks.observed?.portfolioRecord && !!jtWeeks.directReversalEstimate && !!jtWeeks.jointAllocationEstimate && jtRows.every(r => r.observed && r.directReversal && r.jointAllocation) && /not causal facts/i.test(jtWeeks.guardrail || '')
  };

  // Independent raw-matchup recount of the JT/Nico direct reversal, including every changed week.
  const rawJt = independentJtNicoRecount({ hist, lcSeason, playerInfo: lc.playerInfo || {}, txId: JT_ID });
  const rawByWeek = new Map((rawJt.rows || []).map(r => [Number(r.week), r]));
  const rawComparisons = jtRows.map(r => {
    const raw = rawByWeek.get(Number(r.week)) || null, obs = r.observed || {}, dir = r.directReversal || {};
    const match = !!raw && close(obs.actualPoints, raw.actualTeamPoints, 0.02) && close(obs.withoutPoints, raw.withoutTeamPoints, 0.02) && close(obs.opponentActual, raw.opponentActual, 0.02) && close(obs.opponentWithout, raw.opponentWithout, 0.02) && String(obs.opponent) === String(raw.opponentRid) && obs.headActual === raw.headActual && obs.headWithout === raw.headWithout && obs.medianActual === raw.medianActual && obs.medianWithout === raw.medianWithout && (dir.headChange ?? 0) === raw.headChange && (dir.medianChange ?? 0) === raw.medianChange;
    return { week: Number(r.week), match, raw, engine: { actualPoints: obs.actualPoints ?? null, withoutPoints: obs.withoutPoints ?? null, opponentActual: obs.opponentActual ?? null, opponentWithout: obs.opponentWithout ?? null, headActual: obs.headActual ?? null, headWithout: obs.headWithout ?? null, medianActual: obs.medianActual ?? null, medianWithout: obs.medianWithout ?? null, headChange: dir.headChange ?? 0, medianChange: dir.medianChange ?? 0 } };
  });
  const rawChanged = rawJt.changedWeeks || [];
  const engineChanged = jtRows.filter(r => r.directReversal?.headOutcomeChanged || r.directReversal?.medianOutcomeChanged);
  const sameChangedWeeks = rawJt.supported === true && rawChanged.length === engineChanged.length && rawChanged.every(w => engineChanged.some(e => Number(e.week) === w.week));
  const rawSums = rawJt.sums || {};
  const rawRecountChecks = {
    independentRawMatchupRecountSucceeded: rawJt.supported === true && rawJt.weeks === 14 && rawComparisons.length === 14 && rawComparisons.every(x => x.match),
    independentRawChangedWeeksMatch: sameChangedWeeks,
    independentRawDirectTotalsMatch: rawJt.supported === true && close(rawSums.headWins, jtWeeks?.directReversalEstimate?.headWins, 0.01) && close(rawSums.medianWins, jtWeeks?.directReversalEstimate?.medianWins, 0.01) && close(rawSums.headWins + rawSums.medianWins, jtWeeks?.directReversalEstimate?.totalWins, 0.01) && rawSums.weeksWithChangedOutcome === jtWeeks?.directReversalEstimate?.weeksWithChangedOutcome && rawSums.headChangedWeeks === jtWeeks?.directReversalEstimate?.headChangedWeeks && rawSums.medianChangedWeeks === jtWeeks?.directReversalEstimate?.medianChangedWeeks
  };
  jtChecks.jtIndependentRawMatchupRecount = Object.values(rawRecountChecks).every(Boolean);
  if (jtWeeks) jtWeeks.independentRawRecount = {
    source: rawJt.source, supported: rawJt.supported, reason: rawJt.reason, weeks: rawJt.weeks, sums: rawSums,
    changedWeeks: rawChanged, checks: rawRecountChecks,
    comparisons: rawComparisons.map(x => ({ week: x.week, match: x.match, raw: x.raw, engine: x.engine }))
  };

  // Investigate every materially positive/negative allocated win result across the league.
  const compactJointRow = (w, phase) => ({ phase, year: w.year ?? null, week: w.week ?? null, method: w.method || null, jointTrades: w.jointTrades ?? null, head: round(w.head, 4), median: round(w.median, 4), totalWins: round(w.totalWins, 4), points: round(w.points, 2), with: w.with ? { head: w.with.head, median: w.with.median ?? 0, points: round(w.with.points, 2) } : null, without: w.without ? { head: w.without.head, median: w.without.median ?? 0, points: round(w.without.points, 2) } : null, jointDelta: w.jointDelta ? { head: round(w.jointDelta.head, 4), median: round(w.jointDelta.median ?? 0, 4), points: round(w.jointDelta.points, 2) } : null });
  const allocatedTradesAudit = (goldRes.allGraded || []).map(g => {
    const id = String(g.tx?.transaction_id ?? g.id ?? '');
    const sides = ['A', 'B'].map(side => {
      const reg = g.allocatedOutcome?.[side]?.regular || null, post = g.allocatedOutcome?.[side]?.playoff || null;
      const allocReg = reg && Number.isFinite(reg.head) && Number.isFinite(reg.median) ? reg.head + reg.median : null;
      const allocPost = post && Number.isFinite(post.head) ? post.head : null;
      const direct = g.gameLedger?.[side] || null;
      const material = (allocReg !== null && Math.abs(allocReg) >= 0.5) || (allocPost !== null && Math.abs(allocPost) >= 0.5) || (!!direct && Number.isFinite(direct.net) && Math.abs(direct.net) >= 1);
      const directChanged = (direct?.changed || []).map(c => ({ week: c.week ?? null, phase: c.phase || 'regular', kind: c.kind || null, opponent: c.opponent ?? null, championship: !!c.championship, actual: c.actual ?? null, without: c.without ?? null, scoreActual: c.scoreActual ?? null, scoreWithout: c.scoreWithout ?? null, targetActual: c.targetActual ?? null, targetWithout: c.targetWithout ?? null }));
      const jointWeekly = material ? [...(reg?.weekly || []).map(w => compactJointRow(w, 'regular')), ...(post?.weekly || []).map(w => compactJointRow(w, 'playoff'))] : [];
      const regWeekly = jointWeekly.filter(w => w.phase === 'regular');
      return {
        side, team: g['team' + side]?.teamName || null, rosterId: g['team' + side]?.rosterId != null ? String(g['team' + side].rosterId) : null,
        allocatedRegular: round(allocReg, 4), allocatedRegularHead: reg ? round(reg.head, 4) : null, allocatedRegularMedian: reg ? round(reg.median, 4) : null, allocatedPoints: reg ? round(reg.points, 2) : null,
        allocatedPlayoff: round(allocPost, 4), allocatedTitle: post && post.titleWeeks > 0 ? round(post.titleHead, 4) : null,
        directNet: direct && Number.isFinite(direct.net) ? direct.net : null, directGames: direct?.games ?? null, directActualWins: direct?.actualWins ?? null, directWithoutWins: direct?.withoutWins ?? null,
        material, weeks: reg?.weeks ?? 0, approxWeeks: reg?.approxWeeks ?? 0, exactWeeks: reg?.exactWeeks ?? 0,
        directChangedWeeks: directChanged, changedOutcomeCount: directChanged.length,
        jointWeeklySum: regWeekly.length ? round(regWeekly.reduce((n, w) => n + (w.head ?? 0) + (w.median ?? 0), 0), 4) : null,
        jointWeekly
      };
    });
    return { transactionId: id, date: isoDate(g.created ?? g.tx?.created), teams: [g.teamA?.teamName || null, g.teamB?.teamName || null], sides };
  }).filter(t => t.transactionId);
  const materialAllocatedSides = allocatedTradesAudit.flatMap(t => t.sides.filter(s => s.material).map(s => ({ transactionId: t.transactionId, date: t.date, teams: t.teams, ...s })));
  const allocatedMaterialSummary = {
    tradesAudited: allocatedTradesAudit.length, sidesAudited: allocatedTradesAudit.reduce((n, t) => n + t.sides.length, 0),
    materialSides: materialAllocatedSides.length,
    materialPositive: materialAllocatedSides.filter(s => (s.allocatedRegular ?? 0) > 0).length,
    materialNegative: materialAllocatedSides.filter(s => (s.allocatedRegular ?? 0) < 0).length,
    materialByTeam: materialAllocatedSides.reduce((m, s) => { const k = s.team || 'unknown'; m[k] = (m[k] || 0) + 1; return m; }, {}),
    materialThreshold: 'Material = absolute regular-season allocated win equivalents >= 0.5, or absolute playoff/title allocated win equivalents >= 0.5, or absolute direct game-ledger net >= 1.0. Every material side includes all covered weekly lineup/counterfactual/marginal-share rows and direct changed outcomes; every trade side is listed.',
    note: 'Observed results, direct reversal scenarios and joint portfolio allocations are separate. Allocated win equivalents are counterfactual estimates from joint allocations across overlapping trades; they are not causal facts.'
  };
  const materialChecks = {
    everyLeagueTradeBothSidesAudited: allocatedTradesAudit.length > 0 && allocatedTradesAudit.every(t => t.sides.length === 2),
    everyMaterialAllocatedResultHasWeeklyExplanation: materialAllocatedSides.length > 0 && materialAllocatedSides.every(s => {
      const regWeeks = s.jointWeekly.filter(w => w.phase === 'regular');
      return s.jointWeekly.length > 0 && regWeeks.length === s.weeks && Math.abs((s.jointWeeklySum ?? 0) - (s.allocatedRegular ?? 0)) <= 0.02 && s.directChangedWeeks.length === s.changedOutcomeCount;
    }),
    everyChangedOutcomeHasObservedScores: materialAllocatedSides.every(s => s.directChangedWeeks.every(w => Number.isFinite(w.scoreActual) && Number.isFinite(w.scoreWithout) && [0, 0.5, 1].includes(w.actual) && [0, 0.5, 1].includes(w.without))),
    jtNicoIsMaterialPositiveAndExplained: materialAllocatedSides.some(s => s.transactionId === JT_ID && (s.allocatedRegular ?? 0) >= 5.39 && s.jointWeekly.length === 14 && s.directChangedWeeks.length >= 1)
  };

  const checks = {
    goldPipelineCompleted: goldRes.history.length === 1 && (hist.transactions || []).length === 196 && (hist.draftResults || []).length === 340,
    goldModelCoverage: model.coverage.transactions === 198 && model.coverage.trades === 32 && model.coverage.selections === 340 && model.coverage.drafts === 2 && Object.keys(model.franchises).length === 10,
    goldDirectRawRequestsSucceeded: Object.keys(direct.errors).length === 0,
    goldBenchmarkVerified: gold.benchmark.verified === true,
    goldProductionNoDoubleCount: gold.benchmark.production.every(p => p.noDoubleCount),
    goldAllSkatPackTradesReconstructed: gold.benchmark.independentChecks.some(c => c.name === 'all Skat Pack trades reconstructed from raw history' && c.pass),
    goldAllLeagueTradesReconstructed: gold.benchmark.independentChecks.some(c => c.name === 'all 32 league trades reconstructed across every franchise' && c.pass),
    goldNoErrorIntegrityIssues: (model.integrity?.issues || []).every(i => i.severity !== 'error'),
    zeroAdditionalModelRequests: derivedRequests.remote === 0 && derivedRequests.local === 0,
    cacheWorks: cacheStats.builds === 1 && cacheStats.hits === 1 && cacheStats.size === 1 && cachedBuild === cachedHit,
    otherLeaguesModelBuilt: otherLeagues.every(x => x.checks?.modelBuilt),
    otherLeaguesSupported: otherLeagues.every(x => x.supported === true),
    otherLeaguesLedgerSegmented: otherLeagues.every(x => x.investmentLedger?.segmentation?.allComponentsClassified === true),
    investmentLedgerIndependentChecks: ledgerAudit.checks.every(c => c.pass),
    investmentChainVerified: Object.values(chainChecks).every(Boolean),
    jtNicoWeeklyDecompositionVerified: Object.values(jtChecks).every(Boolean),
    allocatedOutcomeAuditComplete: Object.values(materialChecks).every(Boolean),
    pickLedgerEvidenceVerified: Object.values(pickLedgerEvidence.checks).every(Boolean),
    postDraftCustodyEvidenceVerified: Object.values(custodyEvidence.checks).every(Boolean),
    noNaNOrUndefinedInReceiptCore: !JSON.stringify({ gold, franchises, chain, jtWeeks }).includes('NaN')
  };
  const performance = {
    processWallMs: Date.now() - started,
    gold: {
      pipelineMs: goldPipelineMs, modelBuildMs: goldModelBuildMs, ledgerVerificationMs, rssAfterPipelineMB, rssAfterModelMB,
      heapUsedAfterModelMB: round(process.memoryUsage().heapUsed / 1048576, 1),
      cache: { buildMs: cacheBuildMs, hitMs: cacheHitMs, stats: cacheStats, sameObjectOnHit: cachedBuild === cachedHit },
      requests: { pipeline: { remote: afterPipelineRequests.remote, local: afterPipelineRequests.local, total: afterPipelineRequests.remote + afterPipelineRequests.local, bytesMB: round(afterPipelineRequests.bytes / 1048576, 2) }, independentVerification: { remote: verifyCounter.remote, local: verifyCounter.local, total: verifyCounter.remote + verifyCounter.local, bytesMB: round(verifyCounter.bytes / 1048576, 2) }, modelDerived: derivedRequests }
    },
    otherLeagues: otherLeagues.map(x => ({ key: x.key, runtimeMs: x.runtimeMs ?? x.pipeline?.runtimeMs ?? null, requests: x.pipeline?.requests || null, rssMB: x.pipeline?.rssMB ?? null }))
  };
  const totals = {
    remote: afterPipelineRequests.remote + verifyCounter.remote + otherLeagues.reduce((n, x) => n + (x.pipeline?.requests?.remote || 0), 0),
    local: afterPipelineRequests.local + verifyCounter.local + otherLeagues.reduce((n, x) => n + (x.pipeline?.requests?.local || 0), 0),
    bytesMB: round((afterPipelineRequests.bytes + verifyCounter.bytes + otherLeagues.reduce((n, x) => n + (x.pipeline?.requests?.bytesMB || 0) * 1048576, 0)) / 1048576, 2)
  };
  const receipt = {
    schema: 'vault-asset-lifecycle-validation-v1', kind: 'asset-lifecycle-gold-validation', builtAt: new Date().toISOString(), leagueId: GOLD_ID, leagueName: lc.leagueName || goldRes.league?.name || 'The League of Gold',
    source: 'Sleeper public API v1 via the existing bounded Vault pipeline plus direct raw draft/transaction/roster/traded-picks spot checks. Official pick ledgers and observed pick-transfer chains checked against the model; weekly matchup roster membership and observed transactions collected as dated custody evidence. Independent recomputation of ownership-week production from raw weekly matchup rows. No private database, no paid service, no bulk collection, no Vault Values change.',
    asOf, asOfIso: isoTime(asOf),
    checks, passed: Object.values(checks).every(Boolean),
    performance, requests: { goldPipeline: performance.gold.requests.pipeline, goldIndependentVerification: performance.gold.requests.independentVerification, modelDerivedAfterPipeline: derivedRequests, otherLeagues: otherLeagues.map(x => ({ key: x.key, requests: x.pipeline?.requests || null })), totalRemote: totals.remote, totalLocal: totals.local, totalBytesMB: totals.bytesMB },
    benchmark: gold.benchmark,
    skatPack: { summary: gold.skatSummary, investmentLedger: model.franchises['1']?.investmentLedger ? { verified: compactLedgerSegment(model.franchises['1'].investmentLedger.verified), approximate: compactLedgerSegment(model.franchises['1'].investmentLedger.approximate), marketScope: model.franchises['1'].market?.scope || null, currentHoldingsValue: model.franchises['1'].market?.currentHoldingsValue ?? null, currentInvestmentVerifiedValue: model.franchises['1'].market?.currentInvestmentVerifiedValue ?? null } : null, allTrades: gold.allTrades, benchmarkAssets: gold.benchmarkAssets, priorities: { fullLifecycleFranchises: 10, allLeagueTrades: model.coverage.trades, skatPackTrades: gold.allTrades.length } },
    coverage: plain(model.coverage),
    integrity: { status: model.integrity.status, counts: plain(model.integrity.counts), conflictTransactionIds: plain(model.integrity.conflictTransactionIds || []), issues: lifecycleIssueList, draftOwnerReconciliations: reconciliationSummary },
    pickLedgerEvidence,
    custodyEvidence,
    unpricedEvidence,
    franchises,
    otherLeagues,
    investmentLedger: { coverage: ledgerAudit.coverage, verifiedTotal: ledgerAudit.verifiedTotal, approximateTotal: ledgerAudit.approximateTotal, allTotal: ledgerAudit.allTotal, crossComponentReacquisitions: ledgerAudit.continuityCross, independentChecks: ledgerAudit.checks, componentSummaries: ledgerAudit.components.map(c => ({ componentId: c.componentId, ownerName: c.ownerName, verified: c.verified, returnScope: c.returnScope, openingComplete: c.openingComplete, observedFrom: c.observedFrom, rootCount: c.rootCount, spellCount: c.spellCount, assetKeys: c.assetKeys, originalCapitalIntroduced: c.originalCapitalIntroduced, additionalCapitalIntroduced: c.additionalCapitalIntroduced, holdingPeriodAppreciation: c.holdingPeriodAppreciation, tradeExecutionGainsLosses: c.tradeExecutionGainsLosses, draftConversionImpact: c.draftConversionImpact, releaseWriteOffs: c.releaseWriteOffs, currentDescendantValue: c.currentDescendantValue, observedPeriodNominalReturn: c.observedPeriodNominalReturn, observedPeriodReturnPct: c.observedPeriodReturnPct, lifetimeNominalReturn: c.lifetimeNominalReturn, lifetimeNominalReturnPct: c.lifetimeNominalReturnPct, residual: c.reconciliation.residual, issueCounts: c.issueCounts })) },
    investmentChain: chain,
    jtNicoTrade: jtWeeks,
    allocatedOutcomeAudit: {
      summary: allocatedMaterialSummary,
      checks: materialChecks,
      trades: allocatedTradesAudit.map(t => ({
        transactionId: t.transactionId, date: t.date, teams: t.teams,
        sides: t.sides.map(s => ({
          side: s.side, team: s.team, rosterId: s.rosterId, allocatedRegular: s.allocatedRegular, allocatedRegularHead: s.allocatedRegularHead, allocatedRegularMedian: s.allocatedRegularMedian, allocatedPoints: s.allocatedPoints,
          allocatedPlayoff: s.allocatedPlayoff, allocatedTitle: s.allocatedTitle, directNet: s.directNet, directGames: s.directGames, directActualWins: s.directActualWins, directWithoutWins: s.directWithoutWins,
          material: s.material, weeks: s.weeks, approxWeeks: s.approxWeeks, exactWeeks: s.exactWeeks, changedOutcomeCount: s.changedOutcomeCount, directChangedWeeks: s.directChangedWeeks
        }))
      })),
      materialSides: materialAllocatedSides
    },
    materialChecks,
    limitations: [
      'Gold 2026 is a selected single-season case, not a representative league or population; other-league reconstruction covers only two completed league chains in two formats.',
      'Rookie pick ownership follows the reported draft pick owner unless a consistent observed pick-right transfer chain disagrees; later player roster custody never rewrites a rookie pick owner. Startup selections have no pick-right ledger and reconcile to earliest observed departure, else current roster custody. Reported fields are preserved; pick provenance (original slot) is never invented for final descendants.',
      'Draft pick timestamps are approximate (league last_picked fallback), so draft conversion timing is not exact within a day.',
      'Raw player custody can conflict with observed transactions. Gold 2026 has 12 post-draft rookie player-custody cases: 11 players sit on a non-drafting roster at every observed week and at the cutoff, and one player was dropped by a team other than the drafter without an observed acquisition. No observed transfer explains these moves, so those components stay approximate. Historical league chains (Gold8 2024/2025 and Montana 2023/2024/2025) are completed-season chains with roster-handle relabelling across renewals, producing drop-owner and current-roster mismatch warnings; their reconstructions are disclosed as approximate across seasons.',
      'Sleeper league traded-picks (25 rows) and rookie-draft traded-picks (9 rows) ledgers match every observed pick-transfer chain (24 picks, 26 hops). One league ledger row (2027 round 3, original Team 7, owned by Team 3) has no observed acquisition transaction; it is disclosed as an unobserved prior pick transfer and remains approximate.',
      'Deep or unranked players without a usable dated KTC quote at the event date or cutoff stay unpriced and approximate; undated current KTC values are never substituted. Weekly roster membership and drops are dated evidence of custody, not evidence of an acquisition transaction or consideration.',
      'Historical league current picks/values are cut off at 2026-02-15 using the latest dated quotes at or before that cutoff; missing or stale quotes are withheld, never zeroed.',
      'Production is counted only in fully observed weeks inside ownership; mixed acquisition/departure weeks are excluded. No production from before acquisition or after departure is credited to a manager.',
      'Replacement-adjusted production uses the existing Vault positional replacement levels for the league format; it is an ownership-period surplus, not a starting-lineup optimization or causal wins estimate.',
      'Trade eventual classifications reuse the existing joint portfolio allocation; they are event-level outcomes, not proof that a particular asset or decision caused a championship.',
      'Investment ledger trade execution and draft conversion figures value packages at dated market marks; they are not cash proceeds. Trade execution gain/loss requires one common observation date across every outgoing and incoming mark; differing or undated marks withhold execution gain/loss and make the component approximate. Released players use zero proceeds and a negative market write-off.',
      'Original-own pick rights with no dated acquisition quote use the first later dated market value as an observed-period baseline. Those components are verified for observed-period accounting only: complete-lifetime return and lifetime percentage are withheld, and the observed-period identity (capital + flows = current descendants) must reconcile. Aggregate percentages are computed only from matched components with positive capital; mixed populations withhold the lifetime percentage.',
      'Allocated win equivalents for the Jonathan Taylor/Nico Collins trade and other shared-week trades are joint counterfactual estimates, not causal facts. Observed results, direct reversal scenarios and joint allocations are reported separately.',
      'Gold8 and Montana renewal custody disagreements are explicitly segmented into approximate ledger components; verified totals exclude those components.',
      'No predictive model, grading-weight change, production-pricing change, or Vault Values change is introduced.'
    ]
  };
  // Strip any undefined values recursively for a stable compact JSON receipt.
  const clean = JSON.parse(JSON.stringify(receipt, (k, v) => v === undefined ? undefined : v));
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT + '.tmp', JSON.stringify(clean, null, 2));
  fs.renameSync(OUT + '.tmp', OUT);
  console.log('Asset lifecycle validation passed=' + receipt.passed + '; file=' + path.relative(ROOT, OUT) + ' (' + fs.statSync(OUT).size + ' bytes)');
  console.log('Checks', JSON.stringify(checks));
  console.log('Performance', JSON.stringify(performance));
  console.log('Requests', JSON.stringify(receipt.requests));
  console.log('Gold benchmark verified', gold.benchmark.verified, 'counts', JSON.stringify(gold.benchmark.counts), 'holders', JSON.stringify(gold.benchmark.currentHolders));
  console.log('Gold failed independent checks', JSON.stringify(gold.benchmark.independentChecks.filter(c => !c.pass).map(c => c.name)));
  console.log('Gold production', JSON.stringify(gold.benchmark.production.map(p => ({ player: p.name, id: p.playerId, noDoubleCount: p.noDoubleCount, spells: p.spells.map(s => ({ owner: s.owner, starts: s.engine.starts, bench: s.engine.bench, points: s.engine.points, ra: s.engine.raTotal, match: s.matches })) }))));
  console.log('Skat Pack', JSON.stringify({ trades: gold.allTrades.length, classifications: gold.skatSummary.tradeClassifications, market: { acq: gold.skatSummary.market?.all?.acquisitionValue, change: gold.skatSummary.market?.all?.totalChange, realized: gold.skatSummary.market?.all?.realizedChange, unrealized: gold.skatSummary.market?.all?.unrealizedChange, current: gold.skatSummary.market?.currentHoldingsValue }, production: { starts: gold.skatSummary.production?.all?.starts, bench: gold.skatSummary.production?.all?.bench, starterPoints: gold.skatSummary.production?.all?.starterPointsReported, ra: gold.skatSummary.production?.all?.replacementAdjusted?.total }, unresolved: gold.skatSummary.unresolvedFutureInvestments?.length, picks: gold.skatSummary.draftCapital?.selections }));
  console.log('Allocated audit', JSON.stringify(allocatedMaterialSummary), JSON.stringify(materialChecks));
  console.log('Material sides', JSON.stringify(materialAllocatedSides.map(s => ({ tx: s.transactionId, date: s.date, team: s.team, opp: s.teams?.filter(x => x !== s.team)?.[0] || null, alloc: s.allocatedRegular, direct: s.directNet, weeks: s.weeks, changed: s.changedOutcomeCount, approxWeeks: s.approxWeeks }))));
  console.log('Pick ledger & custody', JSON.stringify({ pickChecks: pickLedgerEvidence.checks, custodyChecks: custodyEvidence.checks, custodySummary: custodyEvidence.summary, unpriced: { approximateComponents: unpricedEvidence.approximateComponents, postDraftCustodyUnresolvedComponents: unpricedEvidence.postDraftCustodyUnresolvedComponents, unobservedPriorPickTransferComponents: unpricedEvidence.unobservedPriorPickTransferComponents, missingDatedMarkComponents: unpricedEvidence.missingDatedMarkComponents, missingMarkIssueCounts: unpricedEvidence.missingMarkIssueCounts } }));
  for (const x of otherLeagues) console.log('OtherLeague', x.key, JSON.stringify({ supported: x.supported, error: x.error, coverage: x.coverage && { seasons: x.coverage.seasons, trades: x.coverage.trades, selections: x.coverage.selections, spells: x.coverage.spells, franchises: x.coverage.franchises }, integrity: x.integrity && { status: x.integrity.status, counts: x.integrity.counts }, checks: x.checks, runtimeMs: x.runtimeMs, caveats: x.caveats?.length }));
  if (!receipt.passed) process.exitCode = 1;
}
main().catch(e => { console.error(e && e.stack || e); process.exit(1); });
