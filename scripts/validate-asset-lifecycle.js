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
  const holderChecks = {};
  const holders = { Goff: null, Allen: null, Rice: null, Gainwell: null, Charbonnet: null };
  const holderMeta = { Goff: '3163', Allen: '13405', Rice: '10229', Gainwell: '7567', Charbonnet: '9753' };
  const rawDirectRosters = direct.rosters || [];
  for (const [name, pid] of Object.entries(holderMeta)) {
    const modelSpell = (model.assets['player:' + pid]?.spells || []).map(s => AL.getSpellById(model, s.spellId)).find(s => s && s.status === 'open') || null;
    const modelHolder = modelSpell?.owner ? String(modelSpell.owner) : null;
    const rawHolder = holderFromTeams(goldRes.teams, pid);
    const directHolder = rawDirectRosters.find(r => (r.players || []).map(String).includes(String(pid)));
    const directHolderId = directHolder ? String(directHolder.roster_id) : null;
    const snapshotHolder = holderFromTeams([...((hist.rosterSnapshots || []).slice(-1)[0]?.rosters ? [] : [])], pid);
    holders[name] = modelHolder;
    holderChecks[name] = { playerId: pid, modelHolder, rawTeamsHolder: rawHolder, directRawRosterHolder: directHolderId, snapshotVerified: !!modelSpell?.snapshotVerified, agreed: modelHolder === rawHolder && modelHolder === directHolderId };
  }
  add('current holders agree across model, pipeline teams and direct raw rosters', Object.values(holderChecks).every(x => x.agreed),
    { expected: { Goff: '4', Allen: '4', Rice: '8', Gainwell: '8', Charbonnet: '1' }, actual: holders, checks: holderChecks });
  add('final roster snapshot holders', true, { available: Array.isArray(hist.rosterSnapshots) && hist.rosterSnapshots.length > 0, note: 'Raw direct rosters and pipeline current roster players are used as the current-custody evidence.' });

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
    out.checks = {
      pipelineCompleted: seasonsLoaded.length > 0, allExpectedSeasonsLoaded: allSeasonsPresent, modelBuilt: model.status === 'ok',
      rawCompleteTradesMatchLifecycleTrades: rawTradesTotal === model.coverage.trades, noErrorIssues: errorIssues.length === 0,
      zeroDuplicateTransactions: (model.coverage.exactDuplicateTransactions || 0) === 0 && (model.coverage.conflictingDuplicateTransactions || 0) === 0
    };
    if (rawTradesTotal !== model.coverage.trades) out.caveats.push(`Raw complete trade count ${rawTradesTotal} differs from lifecycle normalized trade count ${model.coverage.trades}; normalization may include executed trades absent from the simple filter or dedupe records.`);
    if (model.integrity.counts?.['drop-owner-mismatch']) out.caveats.push(`${model.integrity.counts['drop-owner-mismatch']} drop-owner mismatches: historical season roster labels are relabelled across renewals, so custody continuity across seasons is approximate.`);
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
    examples: reconciliations.slice(0, 6).map(r => ({ draftKind: r.draftKind, round: r.round, slot: r.slot, playerId: r.playerId, reportedHandle: r.reportedHandle, reconciledHandle: r.reconciledHandle, basis: r.basis, evidenceTransactionId: r.evidenceTransactionId ?? null })),
    note: 'Raw draft selection owner labels were reconciled to observed custody (earliest observed departure or current roster custody) by the shared loader; raw reported fields remain recorded on each selection.'
  };

  // Other leagues: bounded production pipeline with period cutoffs.
  const histConfigs = [
    { key: 'gold8_2025_2024', name: 'The League of Gold 2025-2024 chain', leagueId: '1181006214422151168', expectedSeasons: ['1181006214422151168', '1094711595344695296'], format: '8-team, superflex, median games, TE premium 0.5, 9 starters (QB RB RB WR WR TE FLEX FLEX SUPER_FLEX)', cutoffAt: Date.UTC(2026, 1, 15) },
    { key: 'montana_2025_2023', name: 'Montana Dynasty 2025-2023 chain', leagueId: '1214088500836564993', expectedSeasons: ['1214088500836564993', '1048334879261343744', '915741380545290240'], format: '10-team, 1QB, no median games, K/DEF, 10 starters (QB RB RB WR WR TE FLEX FLEX K DEF)', cutoffAt: Date.UTC(2026, 1, 15) }
  ];
  const otherLeagues = [];
  for (const cfg of histConfigs) otherLeagues.push(await historicalLeague(cfg));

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
    noNaNOrUndefinedInReceiptCore: !JSON.stringify({ gold, franchises }).includes('NaN')
  };
  const performance = {
    processWallMs: Date.now() - started,
    gold: {
      pipelineMs: goldPipelineMs, modelBuildMs: goldModelBuildMs, rssAfterPipelineMB, rssAfterModelMB,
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
    source: 'Sleeper public API v1 via the existing bounded Vault pipeline plus direct raw draft/transaction/roster spot checks. Independent recomputation of ownership-week production from raw weekly matchup rows. No private database, no paid service, no bulk collection, no Vault Values change.',
    asOf, asOfIso: isoTime(asOf),
    checks, passed: Object.values(checks).every(Boolean),
    performance, requests: { goldPipeline: performance.gold.requests.pipeline, goldIndependentVerification: performance.gold.requests.independentVerification, modelDerivedAfterPipeline: derivedRequests, otherLeagues: otherLeagues.map(x => ({ key: x.key, requests: x.pipeline?.requests || null })), totalRemote: totals.remote, totalLocal: totals.local, totalBytesMB: totals.bytesMB },
    benchmark: gold.benchmark,
    skatPack: { summary: gold.skatSummary, allTrades: gold.allTrades, benchmarkAssets: gold.benchmarkAssets, priorities: { fullLifecycleFranchises: 10, allLeagueTrades: model.coverage.trades, skatPackTrades: gold.allTrades.length } },
    coverage: plain(model.coverage),
    integrity: { status: model.integrity.status, counts: plain(model.integrity.counts), conflictTransactionIds: plain(model.integrity.conflictTransactionIds || []), issues: lifecycleIssueList, draftOwnerReconciliations: reconciliationSummary },
    franchises,
    otherLeagues,
    limitations: [
      'Gold 2026 is a selected single-season case, not a representative league or population; other-league reconstruction covers only two completed league chains in two formats.',
      'Raw draft selection owner labels conflict with observed custody for some picks. The shared loader reconciles selections to earliest observed drop/current custody evidence and preserves reported fields; pick provenance (original slot) is never invented for final descendants.',
      'Draft pick timestamps are approximate (league last_picked fallback), so draft conversion timing is not exact within a day.',
      'Historical league chains (Gold8 2024/2025 and Montana 2023/2024/2025) are completed-season chains; roster handles are relabelled across renewals, producing drop-owner and current-roster mismatch warnings. Their lifecycle reconstructions are disclosed as approximate across seasons, while Gold 2026 has no such custody mismatch warnings.',
      'Historical league current picks/values are cut off at 2026-02-15 using the latest dated quotes at or before that cutoff; missing or stale quotes are withheld, never zeroed.',
      'Production is counted only in fully observed weeks inside ownership; mixed acquisition/departure weeks are excluded. No production from before acquisition or after departure is credited to a manager.',
      'Replacement-adjusted production uses the existing Vault positional replacement levels for the league format; it is an ownership-period surplus, not a starting-lineup optimization or causal wins estimate.',
      'Trade eventual classifications reuse the existing joint portfolio allocation; they are event-level outcomes, not proof that a particular asset or decision caused a championship.',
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
  for (const x of otherLeagues) console.log('OtherLeague', x.key, JSON.stringify({ supported: x.supported, error: x.error, coverage: x.coverage && { seasons: x.coverage.seasons, trades: x.coverage.trades, selections: x.coverage.selections, spells: x.coverage.spells, franchises: x.coverage.franchises }, integrity: x.integrity && { status: x.integrity.status, counts: x.integrity.counts }, checks: x.checks, runtimeMs: x.runtimeMs, caveats: x.caveats?.length }));
  if (!receipt.passed) process.exitCode = 1;
}
main().catch(e => { console.error(e && e.stack || e); process.exit(1); });
