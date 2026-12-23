/* ============================================================
   Vault Dynasty Intelligence 3.0 shared engine (browser + Node).
   Pure analysis helpers. No network, no pricing-model changes and no
   production grading weights. Unknown evidence stays unknown.
   ============================================================ */
(function (root) {
  'use strict';
  const finite = Number.isFinite;
  const DAY = 86400000;
  const TIER_LABELS = {
    A: 'A · dated market, roster and result',
    B: 'B · dated market and roster',
    C: 'C · dated market only',
    D: 'D · insufficient pricing'
  };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (v, d = 0) => finite(v) ? (v > 0 ? '+' : '') + v.toFixed(d) : '—';

  function outcomesApi(opts) {
    if (opts && opts.outcomes) return opts.outcomes;
    if (root.VaultTradeOutcomes) return root.VaultTradeOutcomes;
    if (typeof require === 'function') { try { return require('./trade-outcomes.js'); } catch (e) {} }
    return null;
  }

  /* ---------- Evidence tiers ----------
     A: priced at trade date + verified roster replay + verified title result.
     B: priced at trade date + verified roster replay, without a verified result.
     C: priced at trade date only (market comparison, no roster verification).
     D: missing or unpriced trade/asset evidence; never promoted to C. */
  function evidenceTier(trade) {
    if (!trade || typeof trade !== 'object') {
      return { tier: 'D', label: TIER_LABELS.D, priced: false, dated: false, roster: false, titleResult: false, reasons: ['Trade unavailable'] };
    }
    const reasons = [];
    const priced = trade.valuedAt === 'trade' && !trade.anyMissingValue && finite(trade.fairness?.overallPct);
    if (!priced) reasons.push(trade.valuedAt !== 'trade' ? 'Trade-date price unavailable' : trade.anyMissingValue ? 'At least one asset is unpriced' : 'No historical price gap');
    const dated = !!(trade.marketTiming || trade.pickTiming || trade.marketReturn);
    if (!dated) reasons.push('Dated market evidence unavailable');
    const replay = trade.historicalEvidence?.replay || trade.tx?._rosterReplay?.status || null;
    const roster = ['replayed', 'no-player-transfers', 'partial'].includes(replay);
    if (!roster) reasons.push('Roster replay unavailable');
    else if (replay === 'partial') reasons.push('Roster replay partial');
    const ctx = trade.competitiveContext;
    const titleResult = !!(ctx && ['A', 'B'].every(s => ['champion', 'runner-up', 'not champion'].includes(ctx[s]?.title)));
    if (!titleResult) reasons.push('Verified title result unavailable');
    let tier = 'D';
    if (priced && dated && roster) tier = titleResult ? 'A' : 'B';
    else if (priced && dated) tier = 'C';
    return {
      tier, label: TIER_LABELS[tier], priced, dated, roster, titleResult,
      replay: replay || 'unavailable',
      rosterVerified: replay === 'replayed' || replay === 'no-player-transfers',
      reasons
    };
  }

  /* ---------- Historical roster reconstruction ----------
     Event-sourced weekly membership with explicit unknowns. Snapshots are
     optional weekly checkpoints. Unknown membership is null, never []. */
  function rosterMap(input) {
    if (!input) return null;
    let entries;
    if (Array.isArray(input)) entries = input.map(r => [String(r.rosterId ?? r.roster_id), r.players || r.playerIds || []]);
    else entries = Object.entries(input).map(([rid, v]) => [String(rid), Array.isArray(v) ? v : (v?.players || [])]);
    const out = new Map();
    for (const [rid, players] of entries) out.set(String(rid), new Set((players || []).map(String)));
    return out;
  }
  function rosterObject(map) {
    if (!map) return null;
    const out = {};
    for (const [rid, set] of map) out[rid] = [...set].sort();
    return out;
  }
  function pickKey(p) {
    return [p.season, p.round, p.roster_id ?? p.original_roster_id ?? p.original ?? '?'].join('-');
  }

  function reconstructTimeline(input = {}) {
    const season = String(input.season ?? '');
    const txs = (input.transactions || []).filter(Boolean).slice();
    const ignored = [];
    const complete = [];
    for (const tx of txs) {
      if (tx.status && tx.status !== 'complete') { ignored.push({ transaction_id: tx.transaction_id ?? null, status: tx.status }); continue; }
      if (!finite(Number(tx.created))) { ignored.push({ transaction_id: tx.transaction_id ?? null, status: 'missing-timestamp' }); continue; }
      complete.push(tx);
    }
    complete.sort((a, b) => Number(a.created) - Number(b.created) || String(a.transaction_id ?? '').localeCompare(String(b.transaction_id ?? '')));
    const snapshots = new Map();
    for (const snap of input.rosterSnapshots || []) {
      const week = Number(snap.week);
      if (!Number.isInteger(week) || week < 1) continue;
      snapshots.set(week, rosterMap(snap.rosters ?? snap.rostersByWeek ?? snap));
    }
    const weeks = Math.max(0, Number(input.weeks) || 0, ...snapshots.keys(), ...complete.map(t => Number(t.week) || 0));
    let current = rosterMap(input.initialRosters);
    let known = !!current;
    const weekRows = [];
    const unknownWeeks = [];
    const conflicts = [];
    const applied = [];
    const pickLedger = new Map();
    const draftResults = new Map();
    for (const r of input.draftResults || []) if (r && pickKey(r) !== '---') draftResults.set(pickKey(r), r);
    for (let week = 1; week <= weeks; week++) {
      const weekTxs = complete.filter(t => Number(t.week) === week);
      const snap = snapshots.get(week) || null;
      if (snap) {
        // Validate each completed transaction in this week against the snapshot.
        for (const tx of weekTxs) validateTxAgainstSnapshot(tx, snap, week, conflicts);
        current = snap;
        known = true;
      } else if (known) {
        current = new Map([...current].map(([rid, set]) => [rid, new Set(set)]));
      }
      if (known && current) {
        for (const tx of weekTxs) {
          applyRosterTx(tx, current);
          applied.push({ transaction_id: tx.transaction_id ?? null, week, created: tx.created, type: tx.type || 'unknown' });
        }
        // Pick ledger updates are kept even when roster membership was unknown.
        for (const tx of weekTxs) applyPickTx(tx, pickLedger, conflicts, week);
      } else {
        // Without a known starting roster, applying adds/drops cannot prove a
        // complete roster. Record pick changes only and keep membership unknown.
        for (const tx of weekTxs) {
          applyPickTx(tx, pickLedger, conflicts, week);
          applied.push({ transaction_id: tx.transaction_id ?? null, week, created: tx.created, type: tx.type || 'unknown', rosterUnknown: true });
        }
      }
      // Snapshot roster conflicts: a player cannot belong to two franchises in one week.
      if (known && current) {
        const seen = new Map();
        for (const [rid, set] of current) for (const pid of set) {
          if (seen.has(pid) && seen.get(pid) !== rid) conflicts.push({ week, issue: 'player-on-two-rosters', playerId: pid, rosters: [seen.get(pid), rid] });
          else seen.set(pid, rid);
        }
        weekRows.push({ week, known: true, source: snap ? 'snapshot' : 'replayed', rosters: rosterObject(current) });
      } else {
        unknownWeeks.push(week);
        weekRows.push({ week, known: false, source: 'unknown', rosters: null });
      }
    }
    const pickRows = [...pickLedger.values()].map(p => {
      const draft = draftResults.get(p.key);
      return { ...p, drafted: draft ? { playerId: String(draft.player_id ?? draft.playerId ?? ''), byRosterId: String(draft.by_roster_id ?? draft.roster_id ?? draft.owner_id ?? '') } : null };
    });
    return {
      season,
      status: unknownWeeks.length ? (weekRows.some(w => w.known) ? 'partial' : 'unknown') : 'known',
      weeks: weekRows,
      unknownWeeks,
      conflicts,
      pickLedger: pickRows,
      transactionsApplied: applied,
      transactionsIgnored: ignored,
      limitations: [
        'Weekly matchups or supplied rosters are checkpoints; missing snapshots keep membership unknown.',
        'Pick ledger records ownership transfers only; drafted conversion requires draft results.',
        'No franchise accomplishments or manager intent are inferred from roster membership.'
      ]
    };
  }

  function validateTxAgainstSnapshot(tx, snapshot, week, conflicts) {
    const adds = tx.adds || {}, drops = tx.drops || {};
    for (const [pidRaw, ridRaw] of Object.entries(adds)) {
      const pid = String(pidRaw), rid = String(ridRaw);
      const set = snapshot.get(rid);
      if (!set) continue;
      if (!set.has(pid)) conflicts.push({ week, issue: 'transaction-add-missing-from-snapshot', transaction_id: tx.transaction_id ?? null, playerId: pid, rosterId: rid });
      for (const [other, s] of snapshot) if (other !== rid && s.has(pid)) conflicts.push({ week, issue: 'transaction-add-still-on-other-roster', transaction_id: tx.transaction_id ?? null, playerId: pid, rosters: [rid, other] });
    }
    for (const [pidRaw, ridRaw] of Object.entries(drops)) {
      const pid = String(pidRaw), rid = String(ridRaw);
      const set = snapshot.get(rid);
      if (set && set.has(pid)) conflicts.push({ week, issue: 'transaction-drop-still-on-roster', transaction_id: tx.transaction_id ?? null, playerId: pid, rosterId: rid });
    }
  }
  function applyRosterTx(tx, rosters) {
    const adds = tx.adds || {}, drops = tx.drops || {};
    for (const [pidRaw, ridRaw] of Object.entries(adds)) {
      const pid = String(pidRaw), rid = String(ridRaw);
      for (const set of rosters.values()) set.delete(pid);
      if (!rosters.has(rid)) rosters.set(rid, new Set());
      rosters.get(rid).add(pid);
    }
    for (const [pidRaw, ridRaw] of Object.entries(drops)) {
      const pid = String(pidRaw), rid = String(ridRaw);
      rosters.get(rid)?.delete(pid);
    }
  }
  function applyPickTx(tx, ledger, conflicts, week) {
    for (const p of tx.draft_picks || []) {
      if (!p || !Number.isInteger(Number(p.season)) || !Number.isInteger(Number(p.round))) continue;
      const key = pickKey(p), owner = String(p.owner_id ?? ''), prev = String(p.previous_owner_id ?? '');
      if (!owner || !prev) { conflicts.push({ week, issue: 'pick-transfer-missing-owner', key }); continue; }
      let rec = ledger.get(key);
      if (!rec) {
        rec = { key, season: Number(p.season), round: Number(p.round), originalRosterId: String(p.roster_id ?? p.original_roster_id ?? '?'), owner: prev, history: [] };
        ledger.set(key, rec);
      }
      if (rec.owner !== prev) conflicts.push({ week, issue: 'pick-custody-contradiction', key, expectedOwner: rec.owner, previousOwner: prev, newOwner: owner });
      rec.history.push({ week, transaction_id: tx.transaction_id ?? null, from: prev, to: owner, at: tx.created });
      rec.owner = owner;
    }
  }
  // A strict snapshot value: unknown membership or any missing price withholds the total.
  function rosterValue(snapshot, priceFn) {
    if (!snapshot || snapshot.known === false || snapshot.rosters == null) return { status: 'unknown', total: null, missing: [], priced: 0 };
    const missing = [];
    let total = 0, priced = 0;
    for (const [rid, players] of Object.entries(snapshot.rosters)) {
      for (const pid of players || []) {
        const v = priceFn ? priceFn(pid, rid) : null;
        if (!finite(v) || v < 0) missing.push(String(pid));
        else { total += v; priced++; }
      }
    }
    if (missing.length) return { status: 'partial', total: null, missing, priced };
    return { status: 'known', total, missing: [], priced };
  }

  /* ---------- Trade investment ledger (side view) ---------- */
  function sideOf(g, rosterId) {
    if (!g) return null;
    if (String(g.teamA?.rosterId) === String(rosterId)) return 'A';
    if (String(g.teamB?.rosterId) === String(rosterId)) return 'B';
    return null;
  }
  function assetKey(a) {
    if (!a) return null;
    if (a.type === 'player' || a.id != null) return 'player:' + String(a.id ?? a.name);
    if (a.type === 'pick' || a.season != null) return 'pick:' + [a.season, a.round, a.original].join('-');
    return null;
  }
  function tradeInvestment(g, side, opts = {}) {
    const out = outcomesApi(opts);
    if (!g || !['A', 'B'].includes(side) || !out) {
      return { status: 'unavailable', reason: 'shared outcomes engine unavailable', coverage: evidenceTier(g), market: null, timing: null, outgoing: null, production: null, competition: null, picks: null, legacy: null, limitations: ['Trade evidence unavailable.'] };
    }
    const sr = out.sideResult(g, side);
    const td = out.timingDetail ? out.timingDetail(g) : null;
    const tt = out.tradeTiming ? out.tradeTiming(g) : null;
    const own = sr.marketTiming || null;
    const ti = td?.sides?.[side] || null;
    const prod = g.realizedImprovement?.[side] || null;
    const observed = g._observedImprovement?.[side] || null;
    const comp = g.competitiveContext?.[side] || null;
    const roots = g.assetLineage?.[side]?.roots || [];
    const coverage = evidenceTier(g);
    const investment = {
      status: coverage.tier === 'D' && sr.initial === null ? 'unavailable' : 'available',
      transactionId: g.tx?.transaction_id ?? null,
      season: g.tx?.season ?? null,
      created: g.created ?? null,
      rosterId: String(rosterIdOf(g, side) ?? ''),
      coverage,
      market: {
        edgeAtTrade: finite(sr.initial) ? sr.initial : null,
        edgeNow: finite(sr.current) ? sr.current : null,
        relativeSwing: finite(sr.swing) ? sr.swing : null,
        receivedAtTrade: finite(sr.receivedValue) ? sr.receivedValue : null,
        receivedNow: finite(sr.receivedNow) ? sr.receivedNow : null,
        sentAtTrade: finite(sr.sentValue) ? sr.sentValue : null,
        sentNow: finite(sr.sentNow) ? sr.sentNow : null,
        basis: 'Additive asset marks. Not realized profit.'
      },
      timing: {
        prior30ReceivedPct: finite(own?.momentum?.received) ? own.momentum.received : null,
        prior30SentPct: finite(own?.momentum?.sent) ? own.momentum.sent : null,
        prior30RelativePct: finite(own?.momentum?.relative) ? own.momentum.relative : null,
        packageInitialGap: finite(tt?.initial) ? tt.initial : null,
        packageMomentum: tt?.momentum ? { received: tt.momentum[0], sent: tt.momentum[1] } : null,
        horizons: (tt?.horizons || []).map(h => ({ days: h.days, mature: !!h.mature, swing: finite(h.swing) ? h.swing : null })),
        boughtLowerQuarter: finite(own?.boughtLower) ? own.boughtLower : null,
        soldUpperQuarter: finite(own?.soldHigher) ? own.soldHigher : null,
        dateMismatches: td?.dateMismatches ? td.dateMismatches.length : null,
        basis: 'Relative market timing on one verified observation date per checkpoint; missing or differing dates are withheld.'
      },
      outgoing: {
        base: finite(sr.outgoing?.base) ? sr.outgoing.base : null,
        horizons: (sr.outgoing?.horizons || []).filter(h => h.complete).map(h => ({
          days: h.days, base: h.base, valueAfter: h.valueAfter,
          avoidedLoss: h.avoidedLoss, missedGain: h.missedGain, netChange: h.netChange,
          netReturnPct: h.netReturnPct, observedFrom: h.observedFrom, observedTo: h.observedTo
        })),
        unavailableHorizons: (sr.outgoing?.horizons || []).filter(h => !h.complete).map(h => ({ days: h.days, status: h.status }))
      },
      production: {
        deltaPpg: finite(prod?.deltaPpg) ? prod.deltaPpg : null,
        weeks: finite(prod?.weeks) ? prod.weeks : null,
        totalDelta: finite(prod?.totalDelta) ? prod.totalDelta : null,
        observedPpgDelta: finite(observed?.ppgDelta) ? observed.ppgDelta : null,
        basis: 'Observed starter-window change, including other roster decisions. Not isolated trade causation.'
      },
      competition: {
        directWinsNet: finite(sr.direct?.net) ? sr.direct.net : null,
        allocatedWins: finite(sr.share?.total) ? sr.share.total : null,
        allocatedApproximate: !!sr.share?.approximate,
        title: sr.title ?? null,
        bracket: comp?.bracket ?? null,
        basis: 'Direct reversal and allocated share are separate measures. Never add them.'
      },
      picks: {
        unresolved: sr.unresolvedPicks || [],
        converted: (sr.convertedPicks || []).map(p => ({ name: p.name, converted: p.converted || null }))
      },
      legacy: {
        roots: roots.length,
        disputed: roots.filter(n => n.custodyGap).length,
        assets: roots.map(n => n.asset).filter(Boolean)
      },
      limitations: [
        ...coverage.reasons,
        'Unresolved draft rights have no realized player production.',
        'Direct and allocated competitive effects double-count if summed.'
      ]
    };
    return investment;
  }
  function rosterIdOf(g, side) { return g?.team?.[side]?.rosterId ?? g?.['team' + side]?.rosterId ?? null; }

  /* ---------- Connected asset chains ---------- */
  function tradeChains(grades, rosterId) {
    const rows = (grades || []).filter(g => g && !g.tx?._ownerAttributionUncertain && sideOf(g, rosterId))
      .slice().sort((a, b) => Number(a.created || 0) - Number(b.created || 0));
    const held = new Map(); // asset key -> {tradeId, name, since}
    const edges = [];
    const nodes = new Map();
    for (const g of rows) {
      const side = sideOf(g, rosterId), other = side === 'A' ? 'B' : 'A';
      const id = String(g.tx?.transaction_id ?? '');
      if (id) nodes.set(id, { id, created: g.created, season: g.tx?.season ?? null, received: (g['to' + side] || []).map(a => a.name || assetKey(a)), sent: (g['to' + other] || []).map(a => a.name || assetKey(a)) });
      for (const a of g['to' + other] || []) {
        const k = assetKey(a);
        if (k && held.has(k)) {
          const prior = held.get(k);
          if (prior.tradeId !== id) edges.push({ asset: k, name: a.name || k, fromTrade: prior.tradeId, toTrade: id, since: prior.since, at: g.created });
          held.delete(k);
        }
      }
      for (const a of g['to' + side] || []) {
        const k = assetKey(a);
        if (k && !held.has(k)) held.set(k, { tradeId: id, name: a.name || k, since: g.created });
      }
    }
    return { nodes: [...nodes.values()], edges, openAssets: [...held.values()].map(x => ({ ...x })), transactions: rows.length };
  }

  /* ---------- Manager / franchise report card ---------- */
  function mean(xs) { return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null; }
  function sumFinite(xs) { const v = xs.filter(finite); return v.length ? v.reduce((a, b) => a + b, 0) : null; }
  function managerScorecard(state, rosterId, opts = {}) {
    const out = outcomesApi(opts);
    const teams = state?.teams || [];
    const team = teams.find(t => String(t.rosterId) === String(rosterId)) || null;
    const grades = (state?.allGraded || []).filter(g => !g.tx?._ownerAttributionUncertain && sideOf(g, rosterId));
    const rows = grades.map(g => { const side = sideOf(g, rosterId); return { g, side, inv: tradeInvestment(g, side, { outcomes: out }) }; });
    const tiers = { A: 0, B: 0, C: 0, D: 0 };
    for (const r of rows) tiers[r.inv.coverage.tier]++;
    const priced = rows.filter(r => r.inv.coverage.priced);
    const atTradeEdges = priced.map(r => r.inv.market.edgeAtTrade).filter(finite);
    const swings = priced.map(r => r.inv.market.relativeSwing).filter(finite);
    const timingRows = rows.filter(r => r.inv.timing && finite(r.inv.timing.prior30RelativePct));
    const bought = sumFinite(rows.map(r => r.inv.timing?.boughtLowerQuarter));
    const sold = sumFinite(rows.map(r => r.inv.timing?.soldUpperQuarter));
    const outgoingComplete = rows.flatMap(r => r.inv.outgoing?.horizons || []);
    const prodRows = rows.filter(r => finite(r.inv.production?.deltaPpg));
    const directWins = sumFinite(rows.map(r => r.inv.competition?.directWinsNet));
    const portfolio = state?.managerPortfolio?.get?.(String(rosterId)) || null;
    const playoffs = state?.managerPlayoffPortfolio?.get?.(String(rosterId)) || null;
    const regAllocated = portfolio && finite(portfolio.head) && finite(portfolio.median) ? portfolio.head + portfolio.median : null;
    const postAllocated = playoffs?.weekly?.length ? playoffs.weekly.reduce((n, w) => n + (finite(w.head) ? w.head : 0), 0) : null;
    const titles = rows.map(r => r.inv.competition?.title).filter(Boolean);
    let netPicks = 0, netFirsts = 0, pickTrades = 0;
    for (const r of rows) {
      const picks = r.g.tx?.draft_picks || [];
      if (!picks.length) continue;
      pickTrades++;
      for (const p of picks) {
        const owner = String(p.owner_id ?? ''), prev = String(p.previous_owner_id ?? '');
        if (owner === String(rosterId) && prev !== String(rosterId)) { netPicks++; if (Number(p.round) === 1) netFirsts++; }
        else if (prev === String(rosterId) && owner !== String(rosterId)) { netPicks--; if (Number(p.round) === 1) netFirsts--; }
      }
    }
    const unresolved = rows.reduce((n, r) => n + (r.inv.picks?.unresolved?.length || 0), 0);
    const converted = rows.reduce((n, r) => n + (r.inv.picks?.converted?.length || 0), 0);
    const draftReport = team?.draftReport || [];
    const draftStarts = sumFinite(draftReport.map(d => Number(d.starts)));
    const draftPoints = sumFinite(draftReport.map(d => Number(d.points)));
    const activity = (state?.tradeActivity || []).filter(tx => !tx._ownerAttributionUncertain && (tx.roster_ids || []).some(r => String(r) === String(rosterId)));
    const pending = (state?.pendingTrades || []).filter(tx => (tx.roster_ids || []).some(r => String(r) === String(rosterId)));
    const outgoingRows = rows.flatMap(r => (r.inv.outgoing?.horizons || []).map(h => h));
    const outNet = sumFinite(outgoingRows.map(h => h.netChange));
    const outAvoided = sumFinite(outgoingRows.map(h => h.avoidedLoss));
    const outMissed = sumFinite(outgoingRows.map(h => h.missedGain));
    const receivedCount = rows.reduce((n, r) => n + ((r.g['to' + r.side] || []).length), 0);
    const withEq = portfolio && finite(portfolio.withHead) && finite(portfolio.withMedian) ? portfolio.withHead + portfolio.withMedian : null;
    const withoutEq = portfolio && finite(portfolio.withoutHead) && finite(portfolio.withoutMedian) ? portfolio.withoutHead + portfolio.withoutMedian : null;
    const titleSeasons = new Set();
    for (const r of rows) {
      const t = r.inv.competition?.title;
      if (t) titleSeasons.add(String(r.g.tx?.season ?? '') + ':' + t);
    }
    const championSeasons = new Set([...titleSeasons].filter(x => x.endsWith(':champion')).map(x => x.split(':')[0]));
    const lineup = state?.lineupEvidence || opts.lineupEvidence || null;
    const depth = state?.depthEvidence || opts.depthEvidence || null;
    const luck = state?.scheduleLuck || opts.scheduleLuck || null;
    const rosterSize = finite(team?.players?.length) ? team.players.length : finite(opts.rosterSize) ? opts.rosterSize : null;
    const playoffWeeks = plays => Array.isArray(plays) ? plays.length : 0;
    const playoffHead = plays => sumFinite((plays || []).map(w => w.head));
    const missingNote = 'Not available from the loaded trade evidence; unknown is not zero.';
    const card = {
      schema: 'vault-dynasty-report-card-v1',
      rosterId: String(rosterId),
      teamName: team?.teamName || 'Franchise',
      identity: {
        attribution: 'Franchise totals. No personal credit is inferred from a roster snapshot or a current owner label.',
        ownerLabel: team?.archived ? 'Historical roster · renewal unresolved' : !team?.ownerId ? 'No current primary owner' : 'Current primary owner recorded',
        tradesIncluded: rows.length, tradesExcludedUncertain: (state?.allGraded || []).filter(g => g.tx?._ownerAttributionUncertain && ((String(g.teamA?.rosterId) === String(rosterId)) || (String(g.teamB?.rosterId) === String(rosterId)))).length,
        activityCount: activity.length, pendingCount: pending.length
      },
      sections: [
        { key: 'trading', title: 'Trading effectiveness', measures: [
          { label: 'Verified trades included', value: String(rows.length) },
          { label: 'Priced at trade date', value: priced.length + ' of ' + rows.length },
          { label: 'Mean at-trade market edge', value: num(mean(atTradeEdges), 0), detail: atTradeEdges.length + ' trades with finite edge' },
          { label: 'Mean relative market swing', value: num(mean(swings), 0), detail: swings.length + ' trades with finite swing' }
        ], note: 'Market edges and later swings use additive marks. They are not realized lineup profit.' },
        { key: 'timing', title: 'Market timing', measures: [
          { label: 'Trades with dated prior-return evidence', value: String(timingRows.length) },
          { label: 'Assets bought in lower quarter', value: bought == null ? '—' : String(bought) },
          { label: 'Assets sold from upper quarter', value: sold == null ? '—' : String(sold) },
          { label: 'Complete outgoing horizons observed', value: String(outgoingComplete.length) }
        ], note: 'Timing uses prior dated returns and verified shared observation dates. Missing or differing dates are withheld.' },
        { key: 'preservation', title: 'Asset preservation', measures: [
          { label: 'Complete outgoing horizon observations', value: String(outgoingComplete.length) },
          { label: 'Net change on complete outgoing horizons', value: num(outNet, 2), detail: 'Sum across 7/30/90/365/730-day horizons; not realized profit.' },
          { label: 'Avoided depreciation', value: num(outAvoided, 2), detail: 'Sold assets that fell' },
          { label: 'Missed appreciation', value: num(outMissed, 2), detail: 'Sold assets that rose' },
          { label: 'Unresolved draft rights', value: String(unresolved) }
        ], note: 'Outgoing package changes are gross additive marks on complete horizons only. Unresolved rights carry no realized value.' },
        { key: 'production', title: 'Lineup and production', measures: [
          { label: 'Trades with observed starter-window PPG change', value: String(prodRows.length) },
          { label: 'Mean starter-window PPG change', value: num(mean(prodRows.map(r => r.inv.production.deltaPpg)), 2), detail: 'Observed window includes other roster decisions.' },
          { label: 'Mean observed PPG change', value: num(mean(prodRows.map(r => r.inv.production.observedPpgDelta).filter(finite)), 2) }
        ], note: 'Gross and observed production; not a causal isolation of one trade or one manager.' },
        { key: 'draft', title: 'Draft effectiveness', measures: [
          { label: 'Drafted player report rows', value: String(draftReport.length) },
          { label: 'Verified starter starts', value: draftStarts == null ? '—' : String(draftStarts), detail: draftStarts == null ? 'No draft report' : 'First recorded departure coverage' },
          { label: 'Verified starter points', value: num(draftPoints, 2) },
          { label: 'Net picks in recorded trade details', value: num(netPicks, 0), detail: pickTrades + ' trades with pick fields' },
          { label: 'Net first-round picks', value: num(netFirsts, 0) },
          { label: 'Converted rights with recorded player', value: String(converted) }
        ], note: 'Draft report covers verified starts before first departure. It does not establish who made each selection.' },
        { key: 'roster', title: 'Roster construction', measures: [
          { label: 'Current roster size', value: rosterSize == null ? '—' : String(rosterSize), detail: rosterSize == null ? missingNote : 'Current snapshot only' },
          { label: 'Assets received in rated trades', value: String(receivedCount), detail: 'Players and picks received' },
          { label: 'Trades with pick capital movement', value: String(pickTrades) },
          { label: 'Inherited vs acquired quality', value: 'Not separated', detail: missingNote }
        ], note: 'Roster membership and capital movement are descriptive. Inherited quality requires a dated starting roster.' },
        { key: 'lineup', title: 'Starting lineup decisions', measures: [
          { label: 'Lineup weeks evaluated', value: lineup && finite(lineup.weeks) ? String(lineup.weeks) : '—', detail: lineup ? 'Supplied lineup evidence' : missingNote },
          { label: 'Points left on bench', value: lineup && finite(lineup.benchPointsLeft) ? num(lineup.benchPointsLeft, 2) : '—' },
          { label: 'Actual minus optimal points', value: lineup && finite(lineup.actual) && finite(lineup.optimal) ? num(lineup.actual - lineup.optimal, 2) : '—' }
        ], note: 'Actual lineup efficiency is not inferred from trade outcomes. Missing lineup evidence stays unknown.' },
        { key: 'depth', title: 'Bench and depth management', measures: [
          { label: 'Depth weeks evaluated', value: depth && finite(depth.weeks) ? String(depth.weeks) : '—', detail: depth ? 'Supplied depth evidence' : missingNote },
          { label: 'Usable bench points per week', value: depth && finite(depth.usableBenchPointsPerWeek) ? num(depth.usableBenchPointsPerWeek, 2) : '—' },
          { label: 'Replacement starts covered', value: depth && finite(depth.replacementStarts) ? String(depth.replacementStarts) : '—' }
        ], note: 'Bench and replacement-level contribution needs weekly healthy available production, which is not part of this trade payload.' },
        { key: 'competition', title: 'Competitive improvement', measures: [
          { label: 'Direct reversal net win equivalents', value: num(directWins, 2), detail: 'Separate from allocated share' },
          { label: 'Allocated regular wins', value: num(regAllocated, 2), detail: portfolio ? (portfolio.weeks || 0) + ' covered weeks' : 'No verified portfolio' },
          { label: 'Win equivalents with covered trades', value: num(withEq, 2) },
          { label: 'Counterfactual without covered trades', value: num(withoutEq, 2) }
        ], note: 'Direct reversal, joint allocation and counterfactual portfolio are different measures. Never add them together.' },
        { key: 'playoffs', title: 'Playoff performance', measures: [
          { label: 'Covered playoff matchup weeks', value: String(playoffWeeks(playoffs?.weekly)) },
          { label: 'Playoff win equivalents', value: num(postAllocated, 2) },
          { label: 'Championship-game win equivalents', value: playoffs && finite(playoffs.championshipImpact) && playoffs.championshipWeeks ? num(playoffs.championshipImpact, 2) : '—', detail: playoffs && playoffs.championshipWeeks ? playoffs.championshipWeeks + ' title game(s) covered' : 'No verified title game coverage' }
        ], note: 'Playoff credit holds actual opponents fixed and does not replay qualification, seeding or later rounds.' },
        { key: 'championship', title: 'Championship outcomes', measures: [
          { label: 'Verified title results on rated trades', value: titles.length ? titles.map(t => t === 'champion' ? 'Champion' : t === 'runner-up' ? 'Runner-up' : 'Did not win').join(', ') : 'None verified' },
          { label: 'Distinct champion seasons observed', value: String(championSeasons.size), detail: team?.archived ? 'Historical roster ownership unresolved' : 'Credited to franchise only' }
        ], note: 'A title is credited to the franchise, not assigned to the current manager or to one trade.' },
        { key: 'luck', title: 'Schedule luck', measures: [
          { label: 'Actual wins minus expected wins', value: luck && finite(luck.luck) ? num(luck.luck, 2) : '—', detail: luck ? 'Supplied schedule evidence' : missingNote },
          { label: 'Actual vs median-based win pace', value: portfolio && finite(withEq) ? num(withEq, 2) : '—', detail: 'Covered counterfactual only' }
        ], note: 'Schedule luck requires the full schedule and independent scoring evidence. It is not inferred from the trade payload.' },
        { key: 'evidence', title: 'Evidence coverage', measures: [
          { label: 'Tier A · market, roster and result', value: String(tiers.A) },
          { label: 'Tier B · market and roster', value: String(tiers.B) },
          { label: 'Tier C · market only', value: String(tiers.C) },
          { label: 'Tier D · insufficient pricing', value: String(tiers.D) }
        ], note: 'Tiers describe evidence, not manager quality. No composite score is produced.' }
      ],
      limitations: [
        'Franchise history can span several people. Personal attribution requires separate corroborated evidence.',
        'Observed scoring windows and modeled reversals are not proof that a trade caused a win or title.',
        'Schedule luck and inherited roster quality are not separated into a single rating.',
        'This report card presents separate measures only. It does not create an overall score.'
      ]
    };
    return card;
  }

  function renderScorecardHtml(card) {
    if (!card || !Array.isArray(card.sections)) return '';
    const section = s => '<div class="rounded-lg bg-white/5 p-2 min-w-0"><h4 class="text-[13px] font-semibold text-zinc-100">' + esc(s.title) + '</h4>' +
      '<dl class="mt-1 space-y-1">' + s.measures.map(m => '<div class="flex justify-between gap-2 text-[12px]"><dt class="text-zinc-400">' + esc(m.label) + '</dt><dd class="mono text-zinc-100 text-right">' + esc(m.value) + (m.detail ? '<span class="block text-[10px] text-zinc-500 font-sans">' + esc(m.detail) + '</span>' : '') + '</dd></div>').join('') + '</dl>' +
      (s.note ? '<p class="text-[11px] text-zinc-400 mt-1">' + esc(s.note) + '</p>' : '') + '</div>';
    return '<section class="card rounded-vault-sm px-4 py-3 mt-3" aria-label="Franchise intelligence report" data-dynasty-report="' + esc(card.rosterId) + '">' +
      '<div class="flex items-center justify-between gap-2 flex-wrap"><h3 class="text-[15px] font-semibold text-zinc-100">Franchise intelligence report</h3><span class="text-[11px] text-zinc-400">' + esc(card.teamName) + ' · ' + esc(card.identity.tradesIncluded) + ' verified trades</span></div>' +
      '<p class="text-[12px] text-zinc-400 mt-1">Separate evidence for trading, timing, production, competition and draft capital. No composite score.</p>' +
      '<div class="grid sm:grid-cols-2 gap-2 mt-2">' + card.sections.map(section).join('') + '</div>' +
      '<details class="mt-2 text-[12px] text-zinc-400"><summary class="cursor-pointer">Limits and attribution</summary><p class="mt-1">' + esc(card.identity.attribution) + ' ' + esc(card.identity.ownerLabel) + '. ' + esc(card.identity.pendingCount) + ' pending trade(s). ' + esc(card.identity.tradesExcludedUncertain) + ' uncertain-ownership trade(s) excluded.</p><ul class="list-disc pl-4 mt-1">' + card.limitations.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul></details>' +
      '</section>';
  }

  const api = Object.freeze({
    SCHEMA: 'vault-dynasty-intelligence-v1',
    TIER_LABELS, evidenceTier, reconstructTimeline, rosterValue, tradeInvestment,
    tradeChains, managerScorecard, renderScorecardHtml, sideOf, assetKey
  });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.DynastyIntelligence = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
