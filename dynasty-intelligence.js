/* ============================================================
   Vault Dynasty Intelligence 3.0 shared engine (browser + Node).
   Pure analysis helpers. No network, no pricing-model changes and no
   production grading weights. Unknown or disputed evidence stays unknown.
   ============================================================ */
(function (root) {
  'use strict';
  const Contracts = (typeof module !== 'undefined' && module.exports) ? require('./vault-contracts.js') : root.VaultContracts;
  if (!Contracts) throw Error('vault-contracts.js must load before dynasty-intelligence.js');
  const finite = Number.isFinite;
  const DAY = 86400000;
  const TITLE_VALUES = ['champion', 'runner-up', 'not champion'];
  const TIER_LABELS = {
    A: 'A · verified dated market, roster and title result',
    B: 'B · verified dated market and roster',
    C: 'C · verified dated market only',
    D: 'D · insufficient or unverified pricing/date evidence'
  };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (v, d = 0) => finite(v) ? (v > 0 ? '+' : '') + v.toFixed(d) : '—';
  const numeric = v => Contracts.numberOrNull(v);

  function outcomesApi(opts) {
    if (opts && opts.outcomes) return opts.outcomes;
    if (root.VaultTradeOutcomes) return root.VaultTradeOutcomes;
    if (typeof require === 'function') { try { return require('./trade-outcomes.js'); } catch (e) {} }
    return null;
  }
  function stableStringify(value) {
    if (value === null || typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) return '[' + value.map(stableStringify).join(',') + ']';
    return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + stableStringify(value[k])).join(',') + '}';
  }
  function digest(value) {
    const s = stableStringify(value);
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(16);
  }
  function validDate(s) {
    return Contracts.validIsoDate(s);
  }

  /* ---------- Asset identity ---------- */
  function assetKey(a) {
    if (!a || typeof a !== 'object') return null;
    if (a.type === 'player') return a.id != null && String(a.id).trim() !== '' ? 'player:' + String(a.id) : null;
    if (a.type === 'pick') {
      const season = Contracts.positiveInteger(a.season), round = Contracts.positiveInteger(a.round), original = Contracts.positiveInteger(a.original);
      return season != null && season > 2000 && round != null && original != null
        ? 'pick:' + season + '-' + round + '-' + original : null;
    }
    return null;
  }
  function assetTitle(a) {
    return a?.name || (a?.type === 'pick' ? 'Pick ' + [a?.season, a?.round, a?.original].filter(v => v != null).join(' ') : 'Asset');
  }

  /* ---------- Verified market evidence ----------
     Complete means: trade-date valuation, all assets priced positively with a
     unique identity, and one verified dated base quote per asset. Every quote
     must be dated, fresh (<= 7 days before completion), on the same observation
     date and match the recorded asset value. Missing/empty marks or mixed
     dates do not qualify. */
  function markForAsset(g, side, asset) {
    const id = assetKey(asset);
    if (!id) return { mark: null, issue: 'Asset identity unavailable' };
    if (asset.type === 'player') {
      const list = Array.isArray(g.marketTiming?.[side]) ? g.marketTiming[side] : [];
      const hits = list.filter(m => m && String(m.id ?? '') === String(asset.id));
      return hits.length === 1 ? { mark: hits[0] } : { mark: null, issue: 'Player quote missing or duplicated: ' + assetTitle(asset) };
    }
    if (asset.type === 'pick') {
      const list = Array.isArray(g.pickTiming?.[side]) ? g.pickTiming[side] : [];
      const want = [asset.season, asset.round, asset.original].join('-');
      const hits = list.filter(m => m && String(m.id ?? '') === want);
      return hits.length === 1 ? { mark: hits[0] } : { mark: null, issue: 'Pick quote missing or duplicated: ' + assetTitle(asset) };
    }
    return { mark: null, issue: 'Unsupported asset type' };
  }
  function verifiedMarketEvidence(g) {
    const reasons = [];
    if (!g || typeof g !== 'object') return { ok: false, reasons: ['Trade unavailable'], baseDate: null, assets: [] };
    if (g.valuedAt !== 'trade') reasons.push('Trade-date valuation unavailable');
    if (g.anyMissingValue !== false) reasons.push('At least one asset is unpriced or missing-value flag is not false');
    const created = Contracts.timestampOrNull(g.created);
    if (created == null) reasons.push('Trade timestamp missing');
    if (!finite(g.fairness?.overallPct) || !finite(g.signedPctDiff)) reasons.push('Trade-date price gap missing');
    const toA = Array.isArray(g.toA) ? g.toA : [], toB = Array.isArray(g.toB) ? g.toB : [];
    if (!toA.length || !toB.length) reasons.push('Empty trade side');
    const all = [...toA.map(a => ({ a, side: 'A' })), ...toB.map(a => ({ a, side: 'B' }))];
    const keys = new Set(), assets = [];
    for (const { a, side } of all) {
      const key = assetKey(a);
      if (!key) { reasons.push('Asset identity missing: ' + assetTitle(a)); continue; }
      if (keys.has(key)) { reasons.push('Duplicate asset identity in package: ' + assetTitle(a)); continue; }
      keys.add(key);
      const recorded = Contracts.positiveNumber(a.value);
      if (recorded == null) { reasons.push('Asset value missing: ' + assetTitle(a)); continue; }
      const hit = markForAsset(g, side, a);
      if (!hit.mark) { reasons.push(hit.issue); continue; }
      const base = hit.mark.base;
      const quoted = Contracts.positiveNumber(base?.value);
      if (!base || quoted == null) { reasons.push('Dated base quote missing: ' + assetTitle(a)); continue; }
      if (!validDate(base.date)) { reasons.push('Quote observation date missing or invalid: ' + assetTitle(a)); continue; }
      const baseAt = Contracts.timestampOrNull(base.at);
      if (baseAt == null) { reasons.push('Quote timestamp missing: ' + assetTitle(a)); continue; }
      if (created == null) { reasons.push('Trade timestamp missing: ' + assetTitle(a)); continue; }
      if (baseAt > created) { reasons.push('Quote is after trade completion: ' + assetTitle(a)); continue; }
      if (created - baseAt > 7 * DAY) { reasons.push('Quote is stale (more than 7 days before trade): ' + assetTitle(a)); continue; }
      if (Math.abs(recorded - quoted) > Math.max(1e-6, Math.abs(recorded) * 1e-6)) { reasons.push('Recorded asset value does not match dated quote: ' + assetTitle(a)); continue; }
      assets.push({ side, key, name: assetTitle(a), type: a.type, value: recorded, date: base.date, at: baseAt });
    }
    const dates = [...new Set(assets.map(x => x.date))];
    if (assets.length && dates.length > 1) reasons.push('Package quotes mix observation dates: ' + dates.join(', '));
    if (assets.length !== all.length && !reasons.length) reasons.push('Not every asset has verified dated evidence');
    return { ok: reasons.length === 0, reasons: [...new Set(reasons)], baseDate: dates.length === 1 && assets.length === all.length ? dates[0] : null, assets };
  }

  /* ---------- Verified roster evidence ----------
     A full replay must be complete and consistent. Partial replay, missing
     counts, an empty evidence object, missing pick custody fields or an asset
     lineage with a custody gap/partial flag cannot qualify. */
  function verifiedRosterEvidence(trade) {
    const reasons = [];
    const tx = trade?.tx;
    if (!tx || typeof tx !== 'object') return { ok: false, reasons: ['Transaction evidence unavailable'] };
    const replay = tx._rosterReplay || null, he = trade.historicalEvidence;
    const allowed = ['replayed', 'no-player-transfers'];
    const replayStatus = replay?.status ?? null;
    if (!replayStatus) reasons.push('Roster replay status unavailable');
    else if (!allowed.includes(replayStatus)) reasons.push('Roster replay not complete: ' + replayStatus);
    if (replay) {
      const counts = replay.rosterCountsBefore;
      if (!Array.isArray(counts) || counts.length !== 2 || counts.some(n => !Number.isInteger(n) || n < 0)) reasons.push('Roster replay counts missing or invalid');
    }
    if (he !== undefined) {
      if (!he || typeof he !== 'object' || Array.isArray(he) || !Object.keys(he).length) reasons.push('Historical evidence object is empty or invalid');
      else {
        if (!allowed.includes(he.replay)) reasons.push('Historical evidence replay not complete: ' + (he.replay ?? 'missing'));
        else if (replayStatus && he.replay !== replayStatus) reasons.push('Roster replay statuses conflict');
        if (he.reason === 'estimate-error') reasons.push('Historical estimate failed');
      }
    }
    if (!replay && he === undefined) reasons.push('Roster replay evidence unavailable');
    for (const p of tx.draft_picks || []) {
      const season = Contracts.seasonOrNull(p?.season), round = Contracts.positiveInteger(p?.round);
      if (season == null || season < 2000 || round == null || p.owner_id == null || p.previous_owner_id == null || p.roster_id == null) {
        reasons.push('Pick custody fields missing');
        break;
      }
    }
    for (const side of ['A', 'B']) {
      const tree = trade.assetLineage?.[side];
      if (!tree) continue;
      if (tree.partial) reasons.push('Asset lineage partial on side ' + side);
      if (tree.connection?.partial) reasons.push('Connected lineage partial on side ' + side);
      const stack = [...(tree.roots || [])];
      while (stack.length) {
        const n = stack.pop();
        if (!n) continue;
        if (n.custodyGap) { reasons.push('Disputed custody on side ' + side); stack.length = 0; break; }
        if (['uncertain-transfer', 'shared-event-reference', 'trace-limit'].includes(n.status)) { reasons.push('Uncertain asset movement (' + n.status + ') on side ' + side); stack.length = 0; break; }
        for (const c of n.children || []) stack.push(c);
      }
    }
    return { ok: reasons.length === 0, reasons: [...new Set(reasons)], replay: replayStatus || 'unavailable', replayValidated: replayStatus ? allowed.includes(replayStatus) : false };
  }
  function verifiedTitleResult(trade) {
    const reasons = [];
    const ctx = trade?.competitiveContext, year = Contracts.seasonOrNull(trade?.tx?.season);
    if (!ctx || typeof ctx !== 'object') return { ok: false, reasons: ['Championship context unavailable'] };
    if (year == null) reasons.push('Trade season unavailable');
    for (const side of ['A', 'B']) {
      const c = ctx[side];
      if (!c || typeof c !== 'object') { reasons.push('Championship result unavailable for side ' + side); continue; }
      if (c.season !== undefined && (year == null || Contracts.seasonOrNull(c.season) !== year)) reasons.push('Championship context season mismatch for side ' + side);
      if (!TITLE_VALUES.includes(c.title)) reasons.push('Verified title result unavailable for side ' + side);
    }
    return { ok: reasons.length === 0, reasons: [...new Set(reasons)], titles: { A: ctx.A?.title ?? null, B: ctx.B?.title ?? null } };
  }
  function verifiedTitleFor(g, side) {
    return verifiedTitleResult(g).ok ? g.competitiveContext[side].title : null;
  }

  /* ---------- Evidence tiers ---------- */
  function evidenceTier(trade) {
    const market = verifiedMarketEvidence(trade);
    const roster = verifiedRosterEvidence(trade);
    const title = verifiedTitleResult(trade);
    const reasons = [];
    if (!market.ok) reasons.push(...market.reasons);
    if (!roster.ok) reasons.push(...roster.reasons);
    if (!title.ok) reasons.push(...title.reasons);
    let tier = 'D';
    if (market.ok && roster.ok && title.ok) tier = 'A';
    else if (market.ok && roster.ok) tier = 'B';
    else if (market.ok) tier = 'C';
    return {
      tier, label: TIER_LABELS[tier],
      priced: market.ok, dated: market.ok, marketVerified: market.ok, rosterVerified: roster.ok, titleResult: title.ok,
      roster: roster.ok, replay: roster.replay,
      baseDate: market.baseDate, reasons: [...new Set(reasons)],
      basis: 'Evidence coverage only. A championship result does not by itself show that a trade was effective.'
    };
  }

  /* ---------- Historical roster reconstruction ----------
     Timing contract:
     - snapshotSemantics 'end-of-week' (default): a weekly snapshot is the
       membership AFTER all transactions effective in that week. It is
       authoritative; week transactions are never replayed onto it. When the
       prior week is verified and the transaction log for the week is complete,
       transactions are replayed only to validate that they reconcile to the
       snapshot. Mismatch marks the snapshot disputed.
     - snapshotSemantics 'start-of-week': a snapshot is membership BEFORE that
       week's transactions. It must match the previous verified end state; the
       week's complete transactions are then replayed on it. Incomplete week
       transactions leave end membership unknown.
     - Transaction effective time: integer `week` bucket plus `created`
       timestamp ordering. Missing week buckets, missing timestamps and
       non-complete statuses are excluded and never guessed.
     - completeWeeks / transactionCompleteness declare which weekly transaction
       logs are complete. Unlisted weeks are unknown/incomplete and cannot
       produce a verified end state without a verified snapshot.
     Unknown or disputed snapshots are null and never valued. */
  function cloneRosters(map) { return new Map([...map].map(([rid, set]) => [rid, new Set(set)])); }
  function rosterObject(map) {
    if (!map) return null;
    const out = {};
    for (const rid of [...map.keys()].map(String).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))) out[rid] = [...map.get(rid) || []].sort();
    return out;
  }
  function rosterString(map) {
    const o = rosterObject(map);
    return o ? stableStringify(o) : 'null';
  }
  function parseRosterInput(input) {
    if (!input) return { map: null, issues: [] };
    const issues = [];
    let entries;
    if (Array.isArray(input)) entries = input.map(r => [String(r?.rosterId ?? r?.roster_id ?? ''), r?.players ?? r?.playerIds ?? []]);
    else if (typeof input === 'object') entries = Object.entries(input).map(([rid, v]) => [String(rid), Array.isArray(v) ? v : (v?.players || [])]);
    else return { map: null, issues: [{ issue: 'invalid-roster-container' }] };
    const map = new Map();
    for (const [rid, players] of entries) {
      if (!rid || rid === 'undefined' || rid === 'null') { issues.push({ issue: 'missing-roster-id' }); return { map: null, issues }; }
      if (map.has(rid)) { issues.push({ issue: 'duplicate-roster-id', rosterId: rid }); return { map: null, issues }; }
      if (!Array.isArray(players)) { issues.push({ issue: 'invalid-roster-list', rosterId: rid }); return { map: null, issues }; }
      const set = new Set();
      for (const p of players) {
        if (p == null || String(p).trim() === '') { issues.push({ issue: 'invalid-player-id', rosterId: rid }); return { map: null, issues }; }
        if (set.has(String(p))) { issues.push({ issue: 'duplicate-player-in-roster', rosterId: rid, playerId: String(p) }); return { map: null, issues }; }
        set.add(String(p));
      }
      map.set(rid, set);
    }
    const seen = new Map();
    for (const [rid, set] of map) for (const pid of set) {
      if (seen.has(pid) && seen.get(pid) !== rid) { issues.push({ issue: 'player-on-two-rosters', playerId: pid, rosters: [seen.get(pid), rid] }); return { map: null, issues }; }
      seen.set(pid, rid);
    }
    return { map, issues };
  }
  function reconstructTimeline(input = {}) {
    const season = String(input.season ?? '');
    const snapshotSemantics = input.snapshotSemantics || 'end-of-week';
    if (!['end-of-week', 'start-of-week'].includes(snapshotSemantics)) throw new Error('snapshotSemantics must be end-of-week or start-of-week');
    const conflicts = [], ignored = [], duplicatesRemoved = [];
    /* Snapshots. */
    const snapshotRaw = new Map();
    for (const snap of input.rosterSnapshots || []) {
      const week = Contracts.positiveInteger(snap?.week);
      if (week == null) { conflicts.push({ issue: 'invalid-snapshot-week', week: snap?.week ?? null }); continue; }
      const parsed = parseRosterInput(snap.rosters ?? snap.rostersByWeek ?? snap);
      const rec = { map: parsed.map, issues: parsed.issues.map(x => ({ week, ...x })) };
      if (parsed.issues.length) rec.invalid = true;
      if (snapshotRaw.has(week)) {
        const old = snapshotRaw.get(week);
        if (!old.map || !rec.map || rosterString(old.map) !== rosterString(rec.map)) {
          snapshotRaw.set(week, { map: null, invalid: true, issues: [...old.issues, ...rec.issues, { week, issue: 'conflicting-snapshots' }] });
        }
      } else snapshotRaw.set(week, rec);
    }
    /* Deepest week. */
    let weeks = Math.max(0, Contracts.positiveInteger(input.weeks) ?? 0, ...snapshotRaw.keys());
    for (const tx of input.transactions || []) {
      const w = Contracts.positiveInteger(tx?.week);
      if (w != null && w <= 40) weeks = Math.max(weeks, w);
    }
    /* Transaction dedupe and validation. */
    const byId = new Map(), noId = [];
    for (const tx of input.transactions || []) {
      if (!tx || typeof tx !== 'object') { ignored.push({ transaction_id: null, reason: 'invalid-transaction' }); continue; }
      const id = String(tx.transaction_id ?? '').trim();
      if (!id) { ignored.push({ transaction_id: null, reason: 'missing-transaction-id', week: tx.week ?? null }); continue; }
      const canonical = stableStringify(tx);
      if (!byId.has(id)) byId.set(id, { tx, canonical, duplicates: 0, conflict: false });
      else {
        const row = byId.get(id);
        if (row.canonical === canonical) { row.duplicates++; duplicatesRemoved.push(id); }
        else row.conflict = true;
      }
    }
    const placeable = [], unorderableWeeks = new Set(), disputedTxWeeks = new Set();
    let unplacedCount = 0, duplicateConflictCount = 0;
    for (const [id, row] of byId) {
      if (row.conflict) {
        duplicateConflictCount++;
        const w = Contracts.positiveInteger(row.tx?.week);
        if (w != null) disputedTxWeeks.add(w);
        conflicts.push({ issue: 'duplicate-transaction-conflict', transaction_id: id, week: w });
        ignored.push({ transaction_id: id, reason: 'duplicate-transaction-conflict' });
        continue;
      }
      const tx = row.tx;
      if (tx.status !== 'complete') { ignored.push({ transaction_id: id, reason: 'status:' + String(tx.status ?? 'missing') }); continue; }
      const created = Contracts.timestampOrNull(tx.created), week = Contracts.positiveInteger(tx.week);
      if (created == null) {
        ignored.push({ transaction_id: id, reason: 'missing-timestamp' });
        if (week != null) unorderableWeeks.add(week); else unplacedCount++;
        continue;
      }
      if (week == null || week > weeks) {
        ignored.push({ transaction_id: id, reason: 'missing-or-invalid-week' }); unplacedCount++; continue;
      }
      placeable.push({ id, tx, created, week });
    }
    placeable.sort((a, b) => a.week - b.week || a.created - b.created || a.id.localeCompare(b.id));
    /* Completeness contract. */
    const tc = input.transactionCompleteness && typeof input.transactionCompleteness === 'object' ? input.transactionCompleteness : null;
    const completeWeeks = Array.isArray(input.completeWeeks) ? new Set(input.completeWeeks.map(n => Contracts.positiveInteger(n)).filter(n => n != null)) : null;
    const logUncertain = unplacedCount > 0 || duplicateConflictCount > 0;
    function declaredCompleteness(w) {
      if (tc) {
        const raw = Object.prototype.hasOwnProperty.call(tc, w) ? tc[w] : Object.prototype.hasOwnProperty.call(tc, String(w)) ? tc[String(w)] : null;
        if (raw != null) return ['complete', 'incomplete', 'unknown'].includes(raw) ? raw : 'unknown';
      }
      if (completeWeeks) return completeWeeks.has(w) ? 'complete' : 'incomplete';
      return 'unknown';
    }
    function effectiveCompleteness(w) {
      let c = declaredCompleteness(w);
      if (unorderableWeeks.has(w) || disputedTxWeeks.has(w)) c = 'incomplete';
      if (logUncertain && c === 'complete') c = 'unknown';
      return c;
    }
    /* Initial state. */
    let state = null, stateVerified = false;
    if (input.initialRosters) {
      const init = parseRosterInput(input.initialRosters);
      if (init.issues.length) conflicts.push(...init.issues.map(x => ({ week: 0, ...x })));
      else if (init.map) { state = cloneRosters(init.map); stateVerified = true; }
    }
    const weekRows = [], unknownWeeks = [], disputedWeeks = [], applied = [], incorporated = [];
    const pickLedger = new Map(), draftResults = new Map(), pickConflicts = [];
    for (const r of input.draftResults || []) {
      // Startup draft selections are not future-pick conversions. Only rookie
      // draft results map a pick right (season-round-original owner) to a player.
      if (!r || r.draft_kind === 'startup') continue;
      const season = Contracts.seasonOrNull(r?.season), round = Contracts.positiveInteger(r?.round);
      const key = [season, round, String(r?.roster_id ?? r?.original_roster_id ?? '?')].join('-');
      if (season != null && round != null) {
        const prior = draftResults.get(key);
        if (!prior) draftResults.set(key, r);
        else if (String(prior.player_id ?? '') !== String(r.player_id ?? '')) pickConflicts.push({ week: 0, issue: 'ambiguous-draft-result', key, draft_ids: [prior.draft_id, r.draft_id].filter(Boolean) });
      }
    }
    function touchCounts(tx) { return new Set([...Object.keys(tx.adds || {}), ...Object.keys(tx.drops || {})]); }
    function applyWeekReplay(base, txs) {
      const map = cloneRosters(base), local = [], done = [];
      const timeTouches = new Map();
      for (const t of txs) {
        for (const pid of touchCounts(t.tx)) {
          const key = t.created + ':' + pid;
          if (timeTouches.has(key) && timeTouches.get(key) !== t.id) { local.push({ week: t.week, issue: 'ambiguous-same-time-transfer', playerId: pid, transaction_ids: [timeTouches.get(key), t.id] }); continue; }
          timeTouches.set(key, t.id);
        }
      }
      if (local.length) return { map: null, local, done };
      for (const t of txs) {
        const tx = t.tx, adds = tx.adds || {}, drops = tx.drops || {}, bad = [];
        if (typeof adds !== 'object' || Array.isArray(adds) || typeof drops !== 'object' || Array.isArray(drops)) { local.push({ week: t.week, issue: 'malformed-transaction-moves', transaction_id: t.id }); break; }
        const dropPids = new Set(Object.keys(drops).map(String));
        for (const [pidRaw, ridRaw] of Object.entries(drops)) {
          const pid = String(pidRaw), rid = String(ridRaw), set = map.get(rid);
          if (!set) bad.push({ week: t.week, issue: 'drop-unknown-roster', transaction_id: t.id, playerId: pid, rosterId: rid });
          else if (!set.has(pid)) bad.push({ week: t.week, issue: 'drop-player-not-held', transaction_id: t.id, playerId: pid, rosterId: rid });
        }
        for (const [pidRaw, ridRaw] of Object.entries(adds)) {
          const pid = String(pidRaw), rid = String(ridRaw);
          if (!map.has(rid)) { bad.push({ week: t.week, issue: 'add-unknown-roster', transaction_id: t.id, playerId: pid, rosterId: rid }); continue; }
          for (const [other, set] of map) if (other !== rid && set.has(pid) && !(dropPids.has(pid) && String(drops[pid]) === other)) bad.push({ week: t.week, issue: 'add-player-not-dropped', transaction_id: t.id, playerId: pid, heldBy: other, to: rid });
          if (dropPids.has(pid) && String(drops[pid]) === rid) bad.push({ week: t.week, issue: 'add-and-drop-same-roster', transaction_id: t.id, playerId: pid, rosterId: rid });
        }
        if (bad.length) { local.push(...bad); break; }
        for (const [pidRaw, ridRaw] of Object.entries(drops)) map.get(String(ridRaw))?.delete(String(pidRaw));
        for (const [pidRaw, ridRaw] of Object.entries(adds)) {
          const pid = String(pidRaw), rid = String(ridRaw);
          for (const set of map.values()) set.delete(pid);
          map.get(rid).add(pid);
        }
        done.push(t.id);
      }
      return local.length ? { map: null, local, done: [] } : { map, local: [], done };
    }
    function applyPickTx(tx, week) {
      for (const p of tx.draft_picks || []) {
        const seasonN = Contracts.seasonOrNull(p?.season), roundN = Contracts.positiveInteger(p?.round);
        if (seasonN == null || seasonN < 2000 || roundN == null) { pickConflicts.push({ week, issue: 'invalid-pick-data', transaction_id: tx.transaction_id }); continue; }
        const original = p.roster_id ?? p.original_roster_id ?? p.original;
        const owner = p.owner_id == null ? '' : String(p.owner_id), prev = p.previous_owner_id == null ? '' : String(p.previous_owner_id);
        const key = [seasonN, roundN, String(original ?? '?')].join('-');
        if (original == null || !owner || !prev) { pickConflicts.push({ week, issue: 'pick-transfer-missing-custody', key, transaction_id: tx.transaction_id }); continue; }
        let rec = pickLedger.get(key);
        if (!rec) {
          rec = { key, season: seasonN, round: roundN, originalRosterId: String(original), owner: prev, history: [] };
          pickLedger.set(key, rec);
          if (prev !== String(original)) pickConflicts.push({ week, issue: 'pick-origin-unobserved', key, originalRosterId: String(original), firstObservedPreviousOwner: prev, newOwner: owner, transaction_id: tx.transaction_id ?? null });
        }
        if (rec.owner !== prev) pickConflicts.push({ week, issue: 'pick-custody-contradiction', key, expectedOwner: rec.owner, previousOwner: prev, newOwner: owner, transaction_id: tx.transaction_id });
        rec.history.push({ week, transaction_id: tx.transaction_id ?? null, from: prev, to: owner, at: tx.created });
        rec.owner = owner;
      }
    }
    const picksProcessedWeeks = [], picksSkippedWeeks = [];
    for (let week = 1; week <= weeks; week++) {
      const snap = snapshotRaw.get(week) || null;
      const weekTxs = placeable.filter(t => t.week === week);
      let txComp = effectiveCompleteness(week);
      const weekConflictsStart = conflicts.length;
      let row = null, txsAppliedNow = [], txsIncorporatedNow = [];
      if (snap && snap.invalid) {
        conflicts.push(...snap.issues);
        row = { week, known: false, verified: false, disputed: true, source: 'disputed-snapshot', transactionCompleteness: txComp, replayValidated: false, rosters: null };
        state = null; stateVerified = false;
      } else if (snapshotSemantics === 'end-of-week' && snap) {
        let replayValidated = false, mismatch = false;
        if (state && stateVerified && txComp === 'complete') {
          const replay = applyWeekReplay(state, weekTxs);
          if (replay.local.length) { conflicts.push(...replay.local); mismatch = true; }
          else if (rosterString(replay.map) !== rosterString(snap.map)) { conflicts.push({ week, issue: 'snapshot-replay-mismatch', transaction_ids: weekTxs.map(t => t.id) }); mismatch = true; }
          else { replayValidated = true; txsIncorporatedNow = weekTxs.map(t => ({ transaction_id: t.id, week, created: t.created, status: 'incorporated-validated' })); }
        } else {
          txsIncorporatedNow = weekTxs.map(t => ({ transaction_id: t.id, week, created: t.created, status: 'incorporated-unvalidated' }));
        }
        if (mismatch) {
          row = { week, known: false, verified: false, disputed: true, source: 'snapshot-replay-conflict', transactionCompleteness: txComp, replayValidated: false, rosters: null };
          state = null; stateVerified = false;
        } else {
          row = { week, known: true, verified: true, disputed: false, source: replayValidated ? 'snapshot+replay-validated' : 'snapshot', snapshotSemantics, transactionCompleteness: txComp, replayValidated, rosters: rosterObject(snap.map) };
          state = cloneRosters(snap.map); stateVerified = true;
        }
      } else {
        // start-of-week snapshot resets state before replay; end-of-week without snapshot continues prior state.
        let base = state, baseVerified = stateVerified, src = 'replayed';
        if (snapshotSemantics === 'start-of-week' && snap) {
          if (state && stateVerified && rosterString(state) !== rosterString(snap.map)) {
            conflicts.push({ week, issue: 'start-snapshot-mismatch' });
            base = null; baseVerified = false;
            row = { week, known: false, verified: false, disputed: true, source: 'start-snapshot-conflict', transactionCompleteness: txComp, replayValidated: false, rosters: null };
            state = null; stateVerified = false;
          } else { base = cloneRosters(snap.map); baseVerified = true; src = 'start-snapshot+replay'; }
        }
        if (!row) {
          if (!base || !baseVerified) {
            row = { week, known: false, verified: false, disputed: false, source: 'missing-starting-roster', transactionCompleteness: txComp, replayValidated: false, rosters: null };
            unknownWeeks.push(week); state = null; stateVerified = false;
          } else if (txComp !== 'complete') {
            row = { week, known: false, verified: false, disputed: false, source: 'incomplete-transactions', transactionCompleteness: txComp, replayValidated: false, rosters: null };
            unknownWeeks.push(week); state = null; stateVerified = false;
          } else {
            const replay = applyWeekReplay(base, weekTxs);
            if (replay.local.length) {
              conflicts.push(...replay.local);
              row = { week, known: false, verified: false, disputed: true, source: 'transaction-replay-conflict', transactionCompleteness: txComp, replayValidated: false, rosters: null };
              state = null; stateVerified = false;
            } else {
              row = { week, known: true, verified: true, disputed: false, source: src, snapshotSemantics, transactionCompleteness: txComp, replayValidated: true, rosters: rosterObject(replay.map) };
              state = replay.map; stateVerified = true;
              txsAppliedNow = weekTxs.map(t => ({ transaction_id: t.id, week, created: t.created }));
            }
          }
        }
      }
      let weekDisputed = !!row.disputed;
      if (disputedTxWeeks.has(week) && !weekDisputed) {
        weekDisputed = true; row.disputed = true; row.known = false; row.verified = false; row.rosters = null; row.source = 'duplicate-transaction-conflict';
        state = null; stateVerified = false;
      }
      if (row.disputed) disputedWeeks.push(week);
      if (!row.known) unknownWeeks.push(week);
      if (weekTxs.length) applied.push(...txsAppliedNow);
      if (txsIncorporatedNow.length) incorporated.push(...txsIncorporatedNow);
      /* Pick ledger: only complete, non-disputed weeks. */
      const pickTxs = weekTxs.filter(t => (t.tx.draft_picks || []).length);
      if (pickTxs.length) {
        if (txComp === 'complete' && !weekDisputed) {
          for (const t of pickTxs) applyPickTx(t.tx, week);
          picksProcessedWeeks.push(week);
        } else { picksSkippedWeeks.push(week); }
      }
      if (row.known && row.rosters) row.verified = row.verified === true;
      weekRows.push(row);
    }
    const pickRows = [...pickLedger.values()].map(p => {
      const draft = draftResults.get(p.key);
      const drafted = draft ? { playerId: String(draft.player_id ?? draft.playerId ?? ''), byRosterId: String(draft.by_roster_id ?? draft.roster_id ?? draft.owner_id ?? '') } : null;
      if (drafted && drafted.byRosterId && drafted.byRosterId !== String(p.owner)) {
        const last = p.history.length ? p.history[p.history.length - 1] : null;
        pickConflicts.push({ week: last ? last.week : 0, issue: 'draft-custody-mismatch', key: p.key, ledgerOwner: String(p.owner), draftedBy: drafted.byRosterId, transaction_id: last ? last.transaction_id ?? null : null });
      }
      return { ...p, drafted };
    });
    conflicts.push(...pickConflicts);
    const pickStatus = pickConflicts.length ? 'disputed' : picksSkippedWeeks.length ? 'partial' : 'verified';
    const knownRows = weekRows.filter(w => w.verified && w.known);
    return {
      season, snapshotSemantics,
      leagueId: input.leagueId != null ? String(input.leagueId) : null,
      sourceRevision: input.sourceRevision != null ? String(input.sourceRevision) : null,
      franchiseMap: input.franchiseMap && typeof input.franchiseMap === 'object' ? { ...input.franchiseMap } : null,
      status: weekRows.length === 0 ? 'unknown' : knownRows.length === weekRows.length ? 'known' : knownRows.length ? 'partial' : 'unknown',
      weeks: weekRows, unknownWeeks: [...new Set(unknownWeeks)].sort((a, b) => a - b), disputedWeeks: [...new Set(disputedWeeks)].sort((a, b) => a - b),
      conflicts, ignoredTransactions: ignored, ignored: ignored,
      duplicatesRemoved: [...new Set(duplicatesRemoved)],
      transactionsApplied: applied, transactionsIncorporated: incorporated,
      pickLedger: pickRows, pickLedgerStatus: pickStatus, picksProcessedWeeks, picksSkippedWeeks,
      transactionLog: { completeWeeks: weeks ? Array.from({ length: weeks }, (_, i) => i + 1).filter(w => declaredCompleteness(w) === 'complete' && !logUncertain) : [], unplacedCompleteTransactions: unplacedCount, duplicateConflicts: duplicateConflictCount },
      limitations: [
        'Weekly matchups or supplied rosters are checkpoints; missing snapshots keep membership unknown.',
        'End-of-week snapshots incorporate their week transactions and are never replayed onto themselves; a replay from the prior verified week only validates reconciliation.',
        'Unknown transaction completeness cannot verify an end state without a verified snapshot.',
        'Pick custody is updated only from complete, non-disputed weeks; snapshot membership does not prove pick custody.',
        'No manager intent or franchise accomplishment is inferred from roster membership.'
      ]
    };
  }
  function rosterValue(snapshot, priceFn) {
    if (!snapshot || snapshot.known === false || snapshot.rosters == null || snapshot.disputed) {
      return { status: snapshot?.disputed ? 'disputed' : 'unknown', total: null, missing: [], priced: 0 };
    }
    if (snapshot.verified !== true) return { status: 'unknown', total: null, missing: [], priced: 0 };
    const missing = [];
    let total = 0, priced = 0;
    for (const [rid, players] of Object.entries(snapshot.rosters)) {
      if (!Array.isArray(players)) return { status: 'partial', total: null, missing: ['invalid-roster:' + rid], priced };
      for (const pid of players) {
        const v = priceFn ? priceFn(pid, rid) : null;
        if (!finite(v) || v < 0) missing.push(String(pid));
        else { total += v; priced++; }
      }
    }
    if (missing.length) return { status: 'partial', total: null, missing, priced };
    return { status: 'known', total, missing: [], priced };
  }
  /* Reusable memoized snapshot cache keyed by league, season, source revision
     and spec digest. A newer source revision or a different league never
     reuses another snapshot; a plain season alias is scoped to the same
     league/revision namespace so older callers still work. */
  function buildReconstructionCache(options = {}) {
    const store = new Map();
    let builds = 0, hits = 0;
    const base = {
      leagueId: options.leagueId != null ? String(options.leagueId) : null,
      sourceRevision: options.sourceRevision != null ? String(options.sourceRevision) : null
    };
    function namespaceOf(spec) {
      return {
        leagueId: spec.leagueId != null ? String(spec.leagueId) : base.leagueId,
        season: spec.season != null ? String(spec.season) : '',
        sourceRevision: spec.sourceRevision != null ? String(spec.sourceRevision) : base.sourceRevision
      };
    }
    function prefix(n) { return (n.leagueId || '') + '|' + (n.season || '') + '|' + (n.sourceRevision || ''); }
    function get(spec) {
      if (typeof spec === 'string' || typeof spec === 'number') {
        const alias = 'alias|' + prefix({ leagueId: base.leagueId, season: String(spec), sourceRevision: base.sourceRevision });
        if (store.has(alias)) { hits++; return store.get(alias); }
        return null;
      }
      if (!spec || typeof spec !== 'object') return null;
      const n = namespaceOf(spec), key = 'spec|' + prefix(n) + '|' + digest(spec);
      if (store.has(key)) { hits++; return store.get(key); }
      const timeline = reconstructTimeline(spec); builds++; store.set(key, timeline);
      if (spec.season != null) {
        const alias = 'alias|' + prefix(n);
        store.set(alias, timeline);
      }
      return timeline;
    }
    return {
      get,
      clear() { store.clear(); hits = 0; builds = 0; },
      stats: () => ({ builds, hits, size: store.size, snapshotSemantics: options.snapshotSemantics || 'end-of-week', namespace: { ...base } })
    };
  }

  /* ---------- Historical evidence quality and roster evolution ----------
     Weekly membership and transaction replay are separate evidence layers.
     A valid weekly snapshot proves that week's roster even when transaction
     replay is unvalidated. Disputed snapshots and missing weeks never get a
     valuation. */
  function historyQuality(timeline) {
    const weeks = Array.isArray(timeline?.weeks) ? timeline.weeks : [];
    const rows = weeks.map(w => {
      let quality;
      if (w.disputed) quality = 'disputed';
      else if (!w.known || !w.verified || w.rosters == null) quality = 'unavailable';
      else if (w.replayValidated === true) quality = 'verified';
      else quality = 'partial';
      return { week: w.week, quality };
    });
    const counts = { verified: 0, partial: 0, disputed: 0, unavailable: 0 };
    for (const r of rows) counts[r.quality]++;
    let historyStatus;
    if (!rows.length || counts.unavailable === rows.length) historyStatus = 'unavailable';
    else if (counts.disputed === rows.length) historyStatus = 'disputed';
    else if (counts.verified === rows.length && counts.partial === 0) historyStatus = 'verified';
    else historyStatus = 'partial';
    const membershipStatus = counts.verified + counts.partial === rows.length && rows.length ? 'verified' : counts.verified + counts.partial > 0 ? 'partial' : counts.disputed ? 'disputed' : 'unavailable';
    return {
      historyStatus, membershipStatus, counts, weeks: rows,
      pickLedgerStatus: timeline?.pickLedgerStatus || 'unavailable',
      transactionCompleteWeeks: timeline?.transactionLog?.completeWeeks?.length || 0,
      conflictCount: timeline?.conflicts?.length || 0,
      sourceRevision: timeline?.sourceRevision || null, leagueId: timeline?.leagueId || null, season: timeline?.season || null
    };
  }
  // Resolve one seasonal local roster key from either an explicit local key or
  // a franchise handle. Never fall back to an unrelated local key when a
  // franchise handle is absent from that season: that silently valued another
  // team's roster after a league renewal relabelled roster ids.
  function resolveSeasonRosterId(timeline, opts = {}) {
    const map = timeline?.franchiseMap || {};
    const mapKeys = Object.keys(map);
    const requested = opts.rosterId != null ? String(opts.rosterId) : null;
    const franchiseKey = opts.franchiseId != null ? String(opts.franchiseId) : null;
    if (!mapKeys.length) return requested ?? franchiseKey ?? null;
    if (requested != null && mapKeys.includes(requested)) {
      if (franchiseKey == null || String(map[requested]) === franchiseKey) return requested;
    }
    const target = franchiseKey ?? requested;
    if (target == null) return null;
    const matches = mapKeys.filter(k => String(map[k]) === target);
    return matches.length === 1 ? matches[0] : null;
  }
  function historyEvolution(timeline, opts = {}) {
    const franchiseId = opts.franchiseId != null ? String(opts.franchiseId) : null;
    const priceFn = typeof opts.priceFn === 'function' ? opts.priceFn : null;
    const weekDates = opts.weekDates || {};
    const map = timeline?.franchiseMap || {};
    const rosterId = resolveSeasonRosterId(timeline, { rosterId: opts.rosterId, franchiseId });
    const rows = (timeline?.weeks || []).map(w => {
      const date = weekDates[w.week] || weekDates[String(w.week)] || null;
      if (w.disputed) return { week: w.week, status: 'disputed', value: null, rosterCount: null, priced: 0, missing: 0, priceDate: date };
      if (!w.known || !w.verified || !w.rosters || !rosterId) return { week: w.week, status: 'unavailable', value: null, rosterCount: null, priced: 0, missing: 0, priceDate: date };
      const players = Array.isArray(w.rosters[rosterId]) ? w.rosters[rosterId] : null;
      if (!players) return { week: w.week, status: 'unavailable', value: null, rosterCount: null, priced: 0, missing: 0, priceDate: date };
      const observations = players.map(pid => priceFn ? priceFn(pid, date) : null);
      const priced = observations.filter(v => finite(v) && v >= 0).length;
      const missing = players.length - priced;
      if (!date || !priceFn) return { week: w.week, status: 'unavailable', value: null, rosterCount: players.length, priced, missing, priceDate: date };
      if (missing > 0) return { week: w.week, status: 'partial', value: null, rosterCount: players.length, priced, missing, priceDate: date };
      return { week: w.week, status: w.replayValidated === true ? 'verified' : 'partial', value: observations.reduce((a, b) => a + b, 0), rosterCount: players.length, priced, missing: 0, priceDate: date, evidence: w.replayValidated === true ? 'snapshot+replay' : 'snapshot' };
    });
    const known = rows.filter(r => r.value != null);
    const verified = rosterId ? (timeline?.weeks || []).filter(w => w.known && w.verified && !w.disputed && w.rosters && Array.isArray(w.rosters[rosterId])) : [];
    const firstRoster = verified[0] ? new Set(verified[0].rosters[rosterId].map(String)) : null;
    const lastRoster = verified.length ? new Set(verified[verified.length - 1].rosters[rosterId].map(String)) : null;
    const overlap = firstRoster && lastRoster ? {
      firstWeek: verified[0].week, lastWeek: verified[verified.length - 1].week,
      retained: [...firstRoster].filter(p => lastRoster.has(p)).sort(),
      added: [...lastRoster].filter(p => !firstRoster.has(p)).sort(),
      removed: [...firstRoster].filter(p => !lastRoster.has(p)).sort()
    } : null;
    return {
      leagueId: timeline?.leagueId || null, season: timeline?.season || null, franchiseId, rosterId,
      weeks: rows, valuedWeeks: known.length, missingWeeks: rows.length - known.length,
      first: known[0] || null, latest: known[known.length - 1] || null,
      change: known.length >= 2 ? known[known.length - 1].value - known[0].value : null,
      overlap, quality: historyQuality(timeline),
      basis: 'Player-only market value at the NFL week-end quote date. Picks are not part of weekly matchup membership. Any missing player price withholds the week total.'
    };
  }

  /* ---------- Trade investment ledger (side view) ---------- */
  function sideOf(g, rosterId) {
    if (!g) return null;
    if (String(g.teamA?.rosterId) === String(rosterId)) return 'A';
    if (String(g.teamB?.rosterId) === String(rosterId)) return 'B';
    return null;
  }
  function rosterIdOf(g, side) { return g?.team?.[side]?.rosterId ?? g?.['team' + side]?.rosterId ?? null; }
  function tradeInvestment(g, side, opts = {}) {
    const out = outcomesApi(opts);
    if (!g || !['A', 'B'].includes(side) || !out) {
      return { status: 'unavailable', reason: 'shared outcomes engine unavailable', coverage: evidenceTier(g), market: null, timing: null, outgoing: null, production: null, competition: null, picks: null, legacy: null, limitations: ['Trade evidence unavailable.'] };
    }
    const sr = out.sideResult(g, side);
    const td = out.timingDetail ? out.timingDetail(g) : null;
    const tt = out.tradeTiming ? out.tradeTiming(g) : null;
    const own = sr.marketTiming || null;
    const prod = g.realizedImprovement?.[side] || null;
    const observed = g._observedImprovement?.[side] || null;
    const comp = g.competitiveContext?.[side] || null;
    const roots = g.assetLineage?.[side]?.roots || [];
    const coverage = evidenceTier(g);
    const sign = side === 'A' ? 1 : -1;
    const momentum = own?.momentum && finite(own.momentum.received) && finite(own.momentum.sent)
      ? { received: own.momentum.received, sent: own.momentum.sent, relative: finite(own.momentum.relative) ? own.momentum.relative : own.momentum.received - own.momentum.sent }
      : (tt?.momentum && finite(tt.momentum[0]) && finite(tt.momentum[1])
        ? { received: side === 'A' ? tt.momentum[0] : tt.momentum[1], sent: side === 'A' ? tt.momentum[1] : tt.momentum[0], relative: side === 'A' ? tt.momentum[0] - tt.momentum[1] : tt.momentum[1] - tt.momentum[0] }
        : null);
    const title = verifiedTitleFor(g, side);
    const investment = {
      status: 'available',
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
        basis: 'Additive asset marks from the selected side. Not realized profit.'
      },
      timing: {
        prior30ReceivedPct: momentum ? momentum.received : null,
        prior30SentPct: momentum ? momentum.sent : null,
        prior30RelativePct: momentum ? momentum.relative : null,
        packageInitialGap: finite(tt?.initial) ? tt.initial * sign : null,
        packageMomentum: momentum ? { received: momentum.received, sent: momentum.sent } : null,
        horizons: (tt?.horizons || []).map(h => ({ days: h.days, mature: !!h.mature, swing: finite(h.swing) ? h.swing * sign : null })),
        boughtLowerQuarter: finite(own?.boughtLower) ? own.boughtLower : null,
        soldUpperQuarter: finite(own?.soldHigher) ? own.soldHigher : null,
        dateMismatches: td?.dateMismatches ? td.dateMismatches.length : null,
        basis: 'Side-perspective relative timing: received minus sent. Initial gap and each horizon swing flip sign for side B. Package dates must match; missing dates are withheld.'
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
        standaloneDirectWinsNet: finite(sr.direct?.net) ? sr.direct.net : null,
        allocatedWins: finite(sr.share?.total) ? sr.share.total : null,
        allocatedApproximate: !!sr.share?.approximate,
        title,
        bracket: comp?.bracket ?? null,
        basis: 'Standalone reversal and allocated share are separate per-trade measures. They are never summed into total wins.'
      },
      picks: {
        unresolved: sr.unresolvedPicks || [],
        converted: (sr.convertedPicks || []).map(p => ({ name: p.name, converted: p.converted || null }))
      },
      legacy: {
        roots: roots.length,
        disputed: roots.filter(n => n.custodyGap).length,
        partial: !!(g.assetLineage?.[side]?.partial || g.assetLineage?.[side]?.connection?.partial),
        assets: roots.map(n => n.asset).filter(Boolean)
      },
      limitations: [
        ...coverage.reasons,
        'Unresolved draft rights have no realized player production.',
        'Standalone direct reversal, allocated share and joint portfolio effects must not be summed together.'
      ]
    };
    return investment;
  }

  /* ---------- Connected chains using the existing verified lineage engine ---------- */
  function lineageNodeStats(roots) {
    const out = { roots: 0, drafted: 0, draftCustodyGaps: 0, traded: 0, departed: 0, open: 0, uncertain: 0, custodyGaps: 0 };
    const stack = [...(roots || [])];
    while (stack.length) {
      const n = stack.pop(); if (!n) continue;
      out.roots++;
      if (n.custodyGap) out.custodyGaps++;
      if (n.status === 'drafted') { out.drafted++; if (n.custodyGap || (n.children || []).some(c => c.status === 'custody-gap')) out.draftCustodyGaps++; }
      else if (n.status === 'traded') out.traded++;
      else if (n.status === 'departed') out.departed++;
      else if (n.status === 'no-recorded-exit') out.open++;
      else if (['uncertain-transfer', 'shared-event-reference', 'trace-limit'].includes(n.status)) out.uncertain++;
      for (const c of n.children || []) stack.push(c);
    }
    return out;
  }
  function tradeChains(grades, rosterId, opts = {}) {
    const out = outcomesApi(opts);
    if (!out || typeof out.managerHistory !== 'function') {
      return { source: 'unavailable', verified: false, chainCount: 0, chains: [], standalone: [], unverifiedTrades: [], incidents: {}, accounting: { trades: 0, uniqueTrades: 0, duplicateTrades: [] }, limitations: ['Existing lineage/outcomes engine unavailable.'] };
    }
    const rowsIn = (grades || []).filter(g => g && !g.tx?._ownerAttributionUncertain && sideOf(g, rosterId));
    // Activity lets the existing managerHistory retain rows without a grade; verified lineage comes only from assetLineage.
    const activity = Array.isArray(opts.activity) ? opts.activity : rowsIn.map(g => g.tx).filter(Boolean);
    const history = out.managerHistory(grades || [], activity, rosterId, opts.portfolio || null, opts.playoffs || null);
    const gradeById = new Map(rowsIn.map(g => [String(g.tx?.transaction_id), g]));
    const lineageByTrade = new Map(), allIncidents = new Map();
    const releasedBefore = new Map(); // asset -> {tradeId, created}
    const ordered = history.rows.slice().sort((a, b) => (a.at || 0) - (b.at || 0) || String(a.id).localeCompare(String(b.id)));
    for (const r of ordered) {
      const g = r.g || gradeById.get(String(r.id)), side = r.s || (g ? sideOf(g, rosterId) : null);
      const tree = g && side ? g.assetLineage?.[side] : null;
      const conn = tree?.connection || null;
      const stats = lineageNodeStats(tree?.roots || []);
      const evidence = {
        transactionId: String(r.id), created: r.at || null, season: r.year ?? null, side,
        lineageAvailable: !!tree, lineagePartial: !tree || !!tree.partial || !!conn?.partial,
        verified: !!tree && !tree.partial && !conn?.partial,
        stats, prior: conn?.prior || [], links: conn?.links || [], mixed: conn?.mixed || [], retained: conn?.retained || [],
        account: conn?.account || null, reacquisitions: [], nonTradeDepartures: []
      };
      const roots = tree?.roots || [];
      const stack = roots.slice();
      while (stack.length) {
        const n = stack.pop(); if (!n) continue;
        if (n.status === 'departed') {
          evidence.nonTradeDepartures.push({ asset: n.asset, name: n.name || n.asset, at: n.departedAt ?? n.at ?? null });
          if (n.asset && !releasedBefore.has(n.asset)) releasedBefore.set(n.asset, { tradeId: String(r.id), at: n.departedAt ?? n.at ?? r.at ?? 0 });
        }
        if (n.asset && releasedBefore.has(n.asset) && releasedBefore.get(n.asset).tradeId !== String(r.id)) {
          const prev = releasedBefore.get(n.asset);
          if (r.at == null || prev.at == null || r.at >= prev.at) {
            evidence.reacquisitions.push({ asset: n.asset, name: n.name || n.asset, releasedByTrade: prev.tradeId, reacquiredInTrade: String(r.id), at: r.at ?? null });
            releasedBefore.delete(n.asset);
          }
        }
        for (const c of n.children || []) stack.push(c);
      }
      lineageByTrade.set(String(r.id), evidence);
      const addIncident = (type, asset) => {
        const key = type + ':' + String(r.id) + ':' + String(asset || '');
        if (!allIncidents.has(key)) allIncidents.set(key, { type, tradeId: String(r.id), asset: asset || null });
      };
      if (stats.draftCustodyGaps) addIncident('draft-custody-gap', null);
      if (stats.custodyGaps) addIncident('custody-gap', null);
      if (stats.uncertain) addIncident('uncertain-movement', null);
      for (let i = 0; i < stats.drafted; i++) addIncident('draft-conversion', null);
      for (let i = 0; i < stats.departed; i++) addIncident('non-trade-departure', null);
      for (const p of evidence.prior) addIncident('prior-holding', p.asset);
      for (const a of evidence.reacquisitions) addIncident('reacquisition', a.asset);
      for (const a of evidence.nonTradeDepartures) addIncident('release-or-waiver-departure', a.asset);
    }
    const summarizeRow = r => {
      const id = String(r.id);
      return {
        transactionId: id, created: r.at || null, season: r.year ?? null, side: r.s || null,
        received: r.lineage?.roots?.map(n => n.name || n.asset) || [], lineage: lineageByTrade.get(id) || null,
        graded: !!r.g, priced: !!r.priced
      };
    };
    const chains = (history.chains || []).map((c, idx) => {
      const tradeIds = c.rows.map(r => String(r.id));
      const incidents = {};
      for (const id of tradeIds) {
        const ev = lineageByTrade.get(id); if (!ev) continue;
        const st = ev.stats;
        if (st.drafted) incidents.draftConversions = (incidents.draftConversions || 0) + st.drafted;
        if (st.departed) incidents.nonTradeDepartures = (incidents.nonTradeDepartures || 0) + st.departed;
        if (st.uncertain) incidents.uncertainMovements = (incidents.uncertainMovements || 0) + st.uncertain;
        if (st.custodyGaps) incidents.custodyGaps = (incidents.custodyGaps || 0) + st.custodyGaps;
        if (ev.reacquisitions.length) incidents.reacquisitions = (incidents.reacquisitions || 0) + ev.reacquisitions.length;
        if (ev.nonTradeDepartures.length) incidents.releaseOrWaiverDepartures = (incidents.releaseOrWaiverDepartures || 0) + ev.nonTradeDepartures.length;
        if (ev.prior.length) incidents.priorHoldings = (incidents.priorHoldings || 0) + ev.prior.length;
      }
      return {
        chainId: 'chain-' + (idx + 1), tradeIds, trades: c.rows.map(summarizeRow), edges: c.edges,
        partial: !!c.partial, covered: c.covered, share: finite(c.share) ? c.share : null,
        verified: !c.partial && c.rows.every(r => lineageByTrade.get(String(r.id))?.verified === true),
        incidents,
        evidence: c.rows.map(r => lineageByTrade.get(String(r.id)) || null)
      };
    });
    const chained = new Set(chains.flatMap(c => c.tradeIds));
    const standalone = history.rows.filter(r => !chained.has(String(r.id))).map(r => ({
      transactionId: String(r.id), created: r.at || null, season: r.year ?? null, side: r.s || null,
      lineageAvailable: !!lineageByTrade.get(String(r.id))?.lineageAvailable,
      verified: lineageByTrade.get(String(r.id))?.verified === true,
      lineage: lineageByTrade.get(String(r.id)) || null
    }));
    const allIds = history.rows.map(r => String(r.id));
    const placedIds = [...chains.flatMap(c => c.tradeIds), ...standalone.map(s => s.transactionId)];
    const duplicateTrades = placedIds.filter((id, i) => placedIds.indexOf(id) !== i);
    const incidentsList = [...allIncidents.values()];
    const incidentCounts = {};
    for (const i of incidentsList) incidentCounts[i.type] = (incidentCounts[i.type] || 0) + 1;
    const unverifiedTrades = allIds.filter(id => { const ev = lineageByTrade.get(id); return !ev || !ev.verified; });
    return {
      source: 'Existing Vault assetLineage via VaultTradeOutcomes.managerHistory',
      verified: allIds.length > 0 && unverifiedTrades.length === 0 && chains.every(c => c.verified),
      chainCount: chains.length, chains, standalone,
      edges: chains.flatMap(c => c.edges.map(e => ({ ...e, chainId: c.chainId }))),
      unverifiedTrades, incidents: incidentCounts, incidentDetails: incidentsList,
      accounting: {
        trades: history.rows.length, placedTrades: placedIds.length, uniquePlacedTrades: new Set(placedIds).size,
        duplicateTrades: [...new Set(duplicateTrades)], everyTradeOnce: placedIds.length === allIds.length && duplicateTrades.length === 0,
        note: 'Each trade appears in at most one chain or standalone row. Linked asset moves come from existing lineage; no parallel movement replay.'
      },
      limitations: [
        'Chains use existing Vault lineage output. Trades without lineage remain unverified and are never guessed.',
        'A non-trade departure (waiver/release or other movement) ends continuous possession; a later same-asset acquisition is flagged as a reacquisition, not a continuous chain link.',
        'Draft conversions and custody gaps come from existing lineage custody checks.',
        'Linked allocated shares belong to one joint portfolio and are not added to standalone reversal totals.'
      ]
    };
  }

  /* ---------- Live history cache for one loaded league snapshot ---------- */
  const historyCaches = new WeakMap();
  function historyCacheFor(state) {
    if (!state || typeof state !== 'object') return null;
    if (!historyCaches.has(state)) {
      historyCaches.set(state, buildReconstructionCache({ leagueId: state.leagueId || state.league?.league_id || null }));
    }
    return historyCaches.get(state);
  }
  function historyIntelligence(state) {
    const cache = historyCacheFor(state);
    if (!cache || !Array.isArray(state?.history) || !state.history.length) {
      return { status: 'unavailable', seasons: [], cache: cache ? cache.stats() : null, limitations: ['No historical weekly evidence was loaded for this league snapshot.'] };
    }
    const seasons = state.history.map(entry => {
      const spec = entry && Array.isArray(entry.draftResults) && entry.draftResults.some(r => r && r.draft_kind === 'startup')
        ? { ...entry, draftResults: entry.draftResults.filter(r => !r || r.draft_kind !== 'startup') } : entry;
      const timeline = cache.get(spec);
      const quality = historyQuality(timeline);
      return { leagueId: entry.leagueId, season: entry.season, sourceRevision: entry.sourceRevision, quality, timeline, weekEndDates: entry.weekEndDates || {}, transactionBoundary: entry.transactionBoundary || null };
    });
    const status = seasons.every(s => s.quality.historyStatus === 'verified') ? 'verified'
      : seasons.some(s => s.quality.counts.verified + s.quality.counts.partial > 0) ? 'partial'
      : seasons.some(s => s.quality.historyStatus === 'disputed') ? 'disputed' : 'unavailable';
    return { status, seasons, cache: cache.stats(), limitations: separateLimitations('history') };
  }
  function historyForFranchise(state, rosterId) {
    const intelligence = historyIntelligence(state);
    const priceFn = state?.historyPricer && typeof state.historyPricer.playerValue === 'function'
      ? (pid, date) => state.historyPricer.playerValue(pid, date) : null;
    const key = String(rosterId);
    const franchiseHandles = new Set();
    for (const s of intelligence.seasons) for (const h of Object.values(s.timeline?.franchiseMap || {})) franchiseHandles.add(String(h));
    const callerIsFranchise = franchiseHandles.has(key);
    const seasons = intelligence.seasons.map(s => {
      const evolution = callerIsFranchise
        ? historyEvolution(s.timeline, { franchiseId: key, priceFn, weekDates: s.weekEndDates })
        : historyEvolution(s.timeline, { rosterId: key, priceFn, weekDates: s.weekEndDates });
      return { season: s.season, leagueId: s.leagueId, quality: s.quality, transactionBoundary: s.transactionBoundary, evolution };
    }).sort((a, b) => (b.season || 0) - (a.season || 0));
    return { status: intelligence.status, seasons, latest: seasons[0] || null, cache: intelligence.cache, limitations: intelligence.limitations };
  }
  function separateLimitations(kind) {
    if (kind === 'history') return [
      'Weekly roster membership comes from weekly matchup rosters. Valid snapshots are verified even when transaction replay is not validated.',
      'Sleeper transaction buckets are offset from weekly matchup snapshots. Transaction replay validation is withheld instead of marking valid rosters disputed.',
      'Roster market values use one dated player quote per verified week. Missing prices withhold the week total; picks are not part of weekly roster membership.'
    ];
    return [];
  }
  function seasonMetricRows(state, rosterId) {
    const map = state?.seasonMetricsByFranchise;
    if (!map) return [];
    const rows = map instanceof Map ? (map.get(String(rosterId)) || map.get(rosterId)) : (map[String(rosterId)] || map[rosterId]);
    return Array.isArray(rows) ? rows.slice().sort((a, b) => b.season - a.season) : [];
  }
  function tenureEvidence(team, history) {
    const ownership = Array.isArray(team?.ownershipHistory) ? team.ownershipHistory.slice() : [];
    const byYear = ownership.filter(r => r && Contracts.seasonOrNull(r.year) != null).sort((a, b) => Contracts.seasonOrNull(b.year) - Contracts.seasonOrNull(a.year));
    const latest = byYear[0] || null;
    const latestPrimary = latest?.primary != null ? String(latest.primary) : null;
    let consecutive = 0, changes = 0, vacant = 0;
    for (let i = 0; i < byYear.length; i++) {
      const p = byYear[i].primary != null ? String(byYear[i].primary) : null;
      if (!p) vacant++;
      if (i > 0) {
        const prev = byYear[i - 1].primary != null ? String(byYear[i - 1].primary) : null;
        if (p && prev && p !== prev) changes++;
      }
    }
    if (latestPrimary) for (const row of byYear) { if (row.primary == null || String(row.primary) !== latestPrimary) break; consecutive++; }
    const latestEvolution = history?.latest?.evolution || null;
    const first = latestEvolution?.first || null, end = latestEvolution?.latest || null;
    const overlap = latestEvolution?.overlap || null;
    return {
      observedSeasons: byYear.length, latestSeason: latest ? Contracts.seasonOrNull(latest.year) : null, latestPrimary,
      consecutiveSeasons: consecutive || null, managerChanges: byYear.length > 1 ? changes : null, vacantSeasons: byYear.length ? vacant : null,
      firstVerifiedWeek: overlap ? overlap.firstWeek : null, latestVerifiedWeek: overlap ? overlap.lastWeek : null,
      firstValue: first ? first.value : null, latestValue: end ? end.value : null,
      valueChange: first && end ? end.value - first.value : null,
      retained: overlap ? overlap.retained.length : null, added: overlap ? overlap.added.length : null, removed: overlap ? overlap.removed.length : null,
      retainedAssets: overlap ? overlap.retained : [],
      weeklyValued: (latestEvolution?.weeks || []).filter(x => x.value != null).length, weeklyTotal: (latestEvolution?.weeks || []).length
    };
  }

  /* ---------- Manager tenure attribution and inherited roster decomposition ---------- */
  function ownershipRows(team) {
    const rows = Array.isArray(team?.ownershipHistory) ? team.ownershipHistory : [];
    return rows.filter(r => r && Contracts.seasonOrNull(r.year) != null).map(r => ({
      year: Contracts.seasonOrNull(r.year),
      primary: r.primary != null && String(r.primary).trim() !== '' ? String(r.primary) : null,
      coOwners: Array.isArray(r.coOwners) ? r.coOwners.filter(v => v != null && String(v).trim() !== '').map(String) : []
    })).sort((a, b) => b.year - a.year);
  }
  function transactionYear(tx, fallbackAt) {
    const season = Contracts.seasonOrNull(tx?.season);
    if (season != null) return season;
    const at = finite(tx?.created) ? tx.created : finite(fallbackAt) ? fallbackAt : null;
    if (at == null) return null;
    const d = new Date(at);
    return Number.isFinite(d.getTime()) ? d.getUTCFullYear() : null;
  }
  function seasonTenureBucket(ownership, currentTenure, latestPrimary, year) {
    const row = (ownership || []).find(r => r.year === year) || null;
    if (!row) return { bucket: 'unknown', row: null, reason: 'no ownership row for that season' };
    if (row.primary == null) return { bucket: 'vacant', row, reason: 'vacant roster-season' };
    if (currentTenure && row.primary === currentTenure.primary && currentTenure.seasons.includes(year))
      return { bucket: 'current', row, reason: 'primary account during its continuous tenure' };
    if (latestPrimary && row.primary === latestPrimary)
      return { bucket: 'prior', row, reason: 'primary account before a break in continuous tenure' };
    return { bucket: 'prior', row, reason: 'different primary account' };
  }
  // Separates current primary tenure seasons from earlier managers, vacancies and
  // seasons without ownership rows. Actor-verified counts additionally require the
  // existing supported creator/manager evidence; they never infer a personal actor
  // from a roster snapshot alone.
  function managerTenureEvidence(team, opts = {}) {
    const ownership = ownershipRows(team);
    const latest = ownership[0] || null;
    const latestPrimary = latest?.primary ?? null;
    const identityConflict = latestPrimary != null && team?.ownerId != null && String(team.ownerId) !== latestPrimary;
    let currentTenure = null;
    if (latestPrimary && !identityConflict) {
      const seasons = [];
      let expected = latest.year, contiguous = true;
      for (const row of ownership) {
        if (row.primary !== latestPrimary) break;
        if (row.year !== expected) { contiguous = false; break; }
        seasons.push(row.year); expected--;
      }
      if (seasons.length) {
        const sorted = seasons.slice().sort((a, b) => a - b);
        currentTenure = { primary: latestPrimary, seasons: sorted, startSeason: sorted[0], endSeason: sorted[sorted.length - 1], contiguous, observedFromSeason: sorted[0] };
      }
    }
    const rosterId = opts.rosterId != null ? String(opts.rosterId) : null;
    const tradeRows = Array.isArray(opts.tradeRows) ? opts.tradeRows : [];
    const tradeBuckets = [];
    const tradeCounts = { franchise: tradeRows.length, currentTenureSeason: 0, currentVerifiedActor: 0, priorTenure: 0, vacantOrUnknown: 0, actorUnconfirmedWithinCurrent: 0 };
    for (const row of tradeRows) {
      const g = row?.g || row || {}, tx = g.tx || {};
      const year = transactionYear(tx, g.created);
      const scope = year == null ? { bucket: 'unknown', row: null, reason: 'season and date unavailable' } : seasonTenureBucket(ownership, currentTenure, latestPrimary, year);
      const evidence = Array.isArray(tx.attribution) && rosterId != null
        ? tx.attribution.find(a => String(a?.handle) === rosterId && a?.role === 'primary' && a?.managerId != null && String(a.managerId).trim() !== '') : null;
      const actorManagerId = evidence ? String(evidence.managerId) : null;
      const inCurrent = scope.bucket === 'current';
      const actorConfirmed = inCurrent && actorManagerId === latestPrimary;
      let bucket;
      if (inCurrent) {
        tradeCounts.currentTenureSeason++;
        if (actorConfirmed) { bucket = 'currentVerifiedActor'; tradeCounts.currentVerifiedActor++; }
        else { bucket = 'currentTenureSeason'; tradeCounts.actorUnconfirmedWithinCurrent++; }
      } else if (scope.bucket === 'prior') { bucket = 'priorTenure'; tradeCounts.priorTenure++; }
      else { bucket = 'vacantOrUnknown'; tradeCounts.vacantOrUnknown++; }
      tradeBuckets.push({ year, scope: scope.bucket, reason: scope.reason, bucket, actorConfirmed, actorManagerId, inCurrent });
    }
    const activity = Array.isArray(opts.activity) ? opts.activity : [];
    const waiverTx = activity.filter(tx => ['waiver', 'free_agent'].includes(String(tx?.type || '')));
    const waiverCounts = { franchise: waiverTx.length, currentTenureSeason: 0, currentVerifiedActor: 0, priorTenure: 0, vacantOrUnknown: 0, actorUnconfirmedWithinCurrent: 0 };
    const waiverBuckets = waiverTx.map(tx => {
      const year = transactionYear(tx, tx?.created);
      const scope = year == null ? { bucket: 'unknown', row: null, reason: 'season and date unavailable' } : seasonTenureBucket(ownership, currentTenure, latestPrimary, year);
      const creator = tx?.creator != null && String(tx.creator).trim() !== '' ? String(tx.creator) : null;
      const verified = scope.bucket === 'current' && !tx?.settings?.is_commish && creator != null && creator === latestPrimary;
      if (scope.bucket === 'current') {
        waiverCounts.currentTenureSeason++;
        if (verified) waiverCounts.currentVerifiedActor++; else waiverCounts.actorUnconfirmedWithinCurrent++;
      } else if (scope.bucket === 'prior') waiverCounts.priorTenure++;
      else waiverCounts.vacantOrUnknown++;
      return { year, scope: scope.bucket, reason: scope.reason, verified, creator };
    });
    const draftReport = Array.isArray(opts.draftReport) ? opts.draftReport : [];
    const draftCounts = { franchise: draftReport.length, currentTenureSeason: 0, priorTenure: 0, vacantOrUnknown: 0, actorUnconfirmedWithinCurrent: draftReport.length };
    const draftBuckets = draftReport.map(d => {
      const year = Contracts.seasonOrNull(d?.year ?? d?.season);
      const scope = year == null ? { bucket: 'unknown', row: null, reason: 'draft year unavailable' } : seasonTenureBucket(ownership, currentTenure, latestPrimary, year);
      if (scope.bucket === 'current') draftCounts.currentTenureSeason++;
      else if (scope.bucket === 'prior') draftCounts.priorTenure++;
      else draftCounts.vacantOrUnknown++;
      return { year, scope: scope.bucket, reason: scope.reason };
    });
    draftCounts.actorUnconfirmedWithinCurrent = draftCounts.currentTenureSeason;
    return {
      ownership, latestSeason: latest?.year ?? null, latestPrimary, identityConflict, currentTenure,
      attribution: { trades: tradeCounts, waivers: waiverCounts, draft: draftCounts },
      tradeBuckets, waiverBuckets, draftBuckets,
      scope: 'Current primary tenure is the latest uninterrupted consecutive ownership block. Tenure-season counts use ownershipHistory year and are not personal credit without supported actor evidence; actor-verified counts require existing creator/manager evidence.'
    };
  }
  const decompositionBase = () => ({
    status: 'unavailable', reason: null,
    startValue: null, currentValue: null, inheritedRetainedValue: null, inheritedRetainedStartValue: null,
    inheritedHoldingChange: null, inheritedDepartedValue: null, inheritedAttrition: null, acquiredValue: null,
    change: null, inheritedSharePct: null, acquiredSharePct: null, identityResidual: null,
    startCount: null, currentCount: null, retainedIds: [], departedIds: [], acquiredIds: [], missingStartIds: [], missingCurrentIds: [],
    note: 'Membership and dated value decomposition only. Holding change combines market movement and roster moves; additions are not proof of causal manager credit.'
  });
  function inheritedRosterDecomposition(input = {}) {
    const out = decompositionBase();
    if (!Array.isArray(input.startAssets) || !Array.isArray(input.currentAssets))
      return { ...out, reason: 'Start and current membership arrays required.' };
    const clean = list => {
      const seen = new Set(), items = [], dup = [];
      for (const a of list) {
        const id = a?.id != null && String(a.id).trim() !== '' ? String(a.id) : null;
        if (!id) return { invalid: 'Asset without a usable identity.' };
        if (seen.has(id)) dup.push(id); else seen.add(id);
        const raw = a.value;
        const value = typeof raw === 'number' && Number.isFinite(raw) && raw >= 0 ? raw
          : raw == null || raw === '' || typeof raw === 'boolean' ? null : Contracts.nonNegativeNumber(raw);
        items.push({ id, value: value != null && value >= 0 ? value : null });
      }
      if (dup.length) return { invalid: 'Duplicate asset identities: ' + [...new Set(dup)].join(', ') };
      return { items };
    };
    const start = clean(input.startAssets), current = clean(input.currentAssets);
    if (start.invalid || current.invalid) return { ...out, status: 'invalid', reason: start.invalid || current.invalid };
    const startIds = start.items.map(a => a.id), currentIds = current.items.map(a => a.id);
    const startSet = new Set(startIds), currentSet = new Set(currentIds);
    const retainedIds = startIds.filter(id => currentSet.has(id)).sort();
    const departedIds = startIds.filter(id => !currentSet.has(id)).sort();
    const acquiredIds = currentIds.filter(id => !startSet.has(id)).sort();
    const missingStartIds = start.items.filter(a => a.value == null).map(a => a.id).sort();
    const missingCurrentIds = current.items.filter(a => a.value == null).map(a => a.id).sort();
    const membership = { startCount: startIds.length, currentCount: currentIds.length, retainedIds, departedIds, acquiredIds, missingStartIds, missingCurrentIds };
    if (missingStartIds.length || missingCurrentIds.length)
      return { ...out, ...membership, status: 'incomplete', reason: 'Missing or unpriced asset value(s); totals withheld.' };
    const startMap = new Map(start.items.map(a => [a.id, a.value])), currentMap = new Map(current.items.map(a => [a.id, a.value]));
    const sum = (ids, map) => ids.reduce((n, id) => n + map.get(id), 0);
    const startValue = sum(startIds, startMap), currentValue = sum(currentIds, currentMap);
    const inheritedRetainedStartValue = sum(retainedIds, startMap);
    const inheritedRetainedValue = sum(retainedIds, currentMap);
    const inheritedDepartedValue = sum(departedIds, startMap);
    const acquiredValue = sum(acquiredIds, currentMap);
    const inheritedHoldingChange = inheritedRetainedValue - inheritedRetainedStartValue;
    const inheritedAttrition = -inheritedDepartedValue;
    const change = currentValue - startValue;
    const identityResidual = currentValue - (startValue + inheritedHoldingChange + inheritedAttrition + acquiredValue);
    return {
      ...out, ...membership, status: 'ok',
      startValue, currentValue, inheritedRetainedValue, inheritedRetainedStartValue,
      inheritedHoldingChange, inheritedDepartedValue, inheritedAttrition, acquiredValue,
      change, inheritedSharePct: currentValue > 0 ? 100 * inheritedRetainedValue / currentValue : null,
      acquiredSharePct: currentValue > 0 ? 100 * acquiredValue / currentValue : null,
      identityResidual
    };
  }
  function tenureRosterBaseline(state, rosterId, tenure) {
    if (!tenure || !Array.isArray(tenure.seasons) || !tenure.seasons.length)
      return { ...decompositionBase(), status: 'unavailable', reason: 'No continuous current primary tenure in ownership history.' };
    const priceFn = state?.historyPricer && typeof state.historyPricer.playerValue === 'function' ? state.historyPricer : null;
    const intelligence = historyIntelligence(state);
    if (!priceFn || !intelligence.seasons.length)
      return { ...decompositionBase(), status: 'unavailable', reason: 'No dated history snapshots and price function loaded.' };
    const seasonRows = historyForFranchise(state, rosterId).seasons || [];
    const snapshots = [];
    for (const s of seasonRows) {
      const year = Contracts.seasonOrNull(s.season);
      if (!tenure.seasons.includes(year) || !s.evolution || s.evolution.rosterId == null) continue;
      const intel = intelligence.seasons.find(x => Contracts.seasonOrNull(x.season) === year && String(x.leagueId) === String(s.leagueId));
      const timeline = intel?.timeline || null, weekDates = intel?.weekEndDates || {};
      const localId = String(s.evolution.rosterId);
      for (const w of timeline?.weeks || []) {
        if (!(w.known && w.verified && !w.disputed && w.rosters && Array.isArray(w.rosters[localId]))) continue;
        const date = weekDates[w.week] ?? weekDates[String(w.week)] ?? null;
        if (!date) continue;
        snapshots.push({ year, week: w.week, date, ids: w.rosters[localId].map(String) });
      }
    }
    snapshots.sort((a, b) => a.year - b.year || a.week - b.week);
    if (snapshots.length < 2 || snapshots[0].date === snapshots[snapshots.length - 1].date)
      return { ...decompositionBase(), status: 'insufficient-observations', reason: 'At least two distinct verified priced weeks within the current tenure are required.' };
    const first = snapshots[0], last = snapshots[snapshots.length - 1];
    const startAssets = first.ids.map(pid => ({ id: pid, value: priceFn.playerValue(pid, first.date) }));
    const currentAssets = last.ids.map(pid => ({ id: pid, value: priceFn.playerValue(pid, last.date) }));
    const decomposition = inheritedRosterDecomposition({ startAssets, currentAssets });
    const baselineAligned = first.year === tenure.startSeason;
    return {
      ...decomposition,
      baselineSeason: first.year, baselineWeek: first.week, baselineDate: first.date,
      latestSeason: last.year, latestWeek: last.week, latestDate: last.date,
      tenureStartSeason: tenure.startSeason, baselineAligned,
      alignmentNote: baselineAligned ? 'First verified snapshot falls in the tenure start season.'
        : 'History begins after the tenure start season; players added before the first verified snapshot cannot be separated and are counted as inherited membership.',
      limitations: [
        'Weekly membership comes from verified matchup rosters; picks are not part of weekly roster membership.',
        'Holding change combines market movement and roster moves. Membership additions are not proof that the current manager acquired them alone.'
      ]
    };
  }
  function lineupSeasonAggregate(rows) {
    const valid = (Array.isArray(rows) ? rows : []).filter(r => r && r.lineup && ['known', 'partial'].includes(r.lineup.status) && finite(r.lineup.started) && finite(r.lineup.optimal) && finite(r.lineup.weeks) && r.lineup.weeks > 0);
    if (!valid.length) return { status: 'unavailable', seasons: 0, weeks: 0, started: null, optimal: null, benchUsable: null, efficiencyPct: null, partialSeasons: 0, seasonYears: [] };
    const started = valid.reduce((n, r) => n + r.lineup.started, 0);
    const optimal = valid.reduce((n, r) => n + r.lineup.optimal, 0);
    const weeks = valid.reduce((n, r) => n + r.lineup.weeks, 0);
    const benchUsable = valid.every(r => finite(r.lineup.benchUsable)) ? valid.reduce((n, r) => n + r.lineup.benchUsable, 0) : null;
    const partialSeasons = valid.filter(r => r.lineup.status === 'partial' || r.complete === false).length;
    return {
      status: partialSeasons ? 'partial' : 'observed', seasons: valid.length, weeks, started, optimal, benchUsable,
      efficiencyPct: optimal > 0 ? 100 * started / optimal : null, partialSeasons,
      seasonYears: valid.map(r => r.season).filter(Contracts.seasonOrNull).sort((a, b) => a - b),
      note: 'Weekly started and legal optimal points are additive across covered weeks; missing or partial seasons stay explicit. League size/rules can differ by season.'
    };
  }
  function luckSeasonAggregate(rows) {
    const valid = (Array.isArray(rows) ? rows : []).filter(r => finite(r?.luck) && finite(r?.actualWins) && finite(r?.expectedWins));
    if (!valid.length) return { status: 'unavailable', seasons: 0, meanLuck: null, minLuck: null, maxLuck: null, meanActualWins: null, meanExpectedWins: null, seasonYears: [] };
    const meanOf = fn => valid.reduce((n, r) => n + fn(r), 0) / valid.length;
    return {
      status: valid.some(r => r.complete === false) ? 'partial' : 'observed', seasons: valid.length,
      meanLuck: meanOf(r => r.luck), minLuck: Math.min(...valid.map(r => r.luck)), maxLuck: Math.max(...valid.map(r => r.luck)),
      meanActualWins: meanOf(r => r.actualWins), meanExpectedWins: meanOf(r => r.expectedWins),
      seasonYears: valid.map(r => r.season).filter(Contracts.seasonOrNull).sort((a, b) => a - b),
      note: 'Per-season actual minus expected wins; seasons can differ in games and league size, so the mean is descriptive and not a comparable total.'
    };
  }
  function draftOutcomeSummary(rows) {
    const valid = (Array.isArray(rows) ? rows : []).filter(Boolean);
    const kindOf = d => d.draftKind === 'startup' ? 'startup' : d.draftKind === 'rookie' ? 'rookie' : d.draftKind == null || d.draftKind === '' ? 'unspecified' : String(d.draftKind);
    const summarize = list => {
      const coveredRows = list.filter(d => finite(d.covered) && d.covered >= 0);
      const startRows = list.filter(d => finite(d.starts) && d.starts >= 0);
      const pointRows = list.filter(d => finite(d.points));
      const coveredWeeks = coveredRows.reduce((n, d) => n + d.covered, 0);
      const starts = startRows.reduce((n, d) => n + d.starts, 0);
      const completeStartRows = coveredRows.filter(d => finite(d.starts) && d.starts >= 0);
      // The numerator must use the same covered rows as the denominator; starts
      // recorded for rows without verified coverage are a different population.
      const coveredStarts = completeStartRows.reduce((n, d) => n + d.starts, 0);
      const starterRatePct = coveredRows.length && completeStartRows.length === coveredRows.length && coveredWeeks > 0 ? 100 * coveredStarts / coveredWeeks : null;
      const pointStartRows = pointRows.filter(d => finite(d.starts) && d.starts > 0);
      const pointStarts = pointStartRows.reduce((n, d) => n + d.starts, 0);
      const pointStartPoints = pointStartRows.reduce((n, d) => n + d.points, 0);
      const points = pointRows.reduce((n, d) => n + d.points, 0);
      const rounds = [...new Set(list.map(d => Contracts.positiveInteger(d.round)).filter(v => v != null))].sort((a, b) => a - b).map(round => {
        const rr = list.filter(d => Contracts.positiveInteger(d.round) === round);
        const roundCovered = rr.filter(d => finite(d.covered) && d.covered >= 0);
        const roundStarts = rr.filter(d => finite(d.starts) && d.starts >= 0);
        const roundComplete = roundCovered.filter(d => finite(d.starts) && d.starts >= 0);
        const roundCoveredWeeks = roundCovered.reduce((n, d) => n + d.covered, 0);
        const roundStarterTotal = roundComplete.reduce((n, d) => n + d.starts, 0);
        // Match the top-level rule: missing starts on a covered row withhold the
        // rate, and negative coverage/starts rows are excluded from every count.
        const roundRate = roundCovered.length && roundComplete.length === roundCovered.length && roundCoveredWeeks > 0
          ? 100 * roundStarterTotal / roundCoveredWeeks : null;
        return { round, rows: rr.length, coveredWeeks: roundCoveredWeeks, starts: roundStarts.reduce((n, d) => n + d.starts, 0), rowsMissingCoverage: rr.length - roundCovered.length, rowsMissingStarts: rr.length - roundStarts.length, starterRatePct: roundRate };
      });
      return {
        rows: list.length, coveredRows: coveredRows.length, startRows: startRows.length, pointRows: pointRows.length,
        coveredWeeks: coveredRows.length ? coveredWeeks : null, starts: startRows.length ? starts : null,
        starterRatePct, starterPointsTotal: pointRows.length ? points : null,
        pointsPerStart: pointStartRows.length && pointStarts > 0 ? pointStartPoints / pointStarts : null,
        rowsMissingCoverage: list.length - coveredRows.length, rowsMissingStarts: list.length - startRows.length,
        rowsMissingPoints: list.length - pointRows.length, rounds
      };
    };
    return {
      rows: valid.length, all: summarize(valid),
      startup: summarize(valid.filter(d => kindOf(d) === 'startup')),
      rookie: summarize(valid.filter(d => kindOf(d) === 'rookie')),
      unspecified: summarize(valid.filter(d => kindOf(d) === 'unspecified')),
      otherKinds: [...new Set(valid.map(kindOf).filter(k => !['startup', 'rookie', 'unspecified'].includes(k)))],
      limitations: [
        'draftReport rows keyed to one selecting franchise cover verified full regular weeks before first departure; a dash stays missing, never zero.',
        'Rows do not identify original vs acquired pick rights, selection-day prices, positions or current descendants; those questions require separate selection evidence.'
      ]
    };
  }

  /* ---------- Manager / franchise report card ---------- */
  function mean(xs) { return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null; }
  function sumFinite(xs) { const v = xs.filter(finite); return v.length ? v.reduce((a, b) => a + b, 0) : null; }
  function outgoingCohorts(rows) {
    const days = [7, 30, 90, 365, 730];
    const outgoingTrades = rows.filter(r => (r.g['to' + (r.side === 'A' ? 'B' : 'A')] || []).length > 0 && r.inv.outgoing);
    return days.map(d => {
      const complete = [], incomplete = [];
      for (const r of outgoingTrades) {
        const h = (r.inv.outgoing.horizons || []).find(x => x.days === d);
        if (h && finite(h.netChange) && finite(h.base) && h.base > 0) complete.push({ ...h, tradeId: r.g.tx?.transaction_id ?? null });
        else incomplete.push(r);
      }
      const base = sumFinite(complete.map(h => h.base));
      const net = sumFinite(complete.map(h => h.netChange));
      const avoided = sumFinite(complete.map(h => h.avoidedLoss));
      const missed = sumFinite(complete.map(h => h.missedGain));
      return {
        days: d, eligibleTrades: outgoingTrades.length, completeTrades: complete.length,
        missingOrPending: outgoingTrades.length - complete.length,
        base, netChange: net, netReturnPct: base != null && base > 0 && net != null ? 100 * net / base : null,
        avoidedLoss: avoided, missedGain: missed, tradeIds: complete.map(h => h.tradeId)
      };
    });
  }
  function acquiredLineupUsage(rows) {
    const seen = new Map();
    let partial = false, startedMissingPoints = 0, benchMissingPoints = 0;
    for (const r of rows) {
      const g = r.g, side = r.side;
      let usageRows = Array.isArray(g.strategicUsage?.[side]) ? g.strategicUsage[side] : null;
      if (!usageRows) {
        usageRows = [];
        const stack = [...(g.assetLineage?.[side]?.roots || [])];
        while (stack.length) {
          const n = stack.pop(); if (!n) continue;
          if (n.asset?.startsWith('player:') && n.production) usageRows.push({ id: n.asset.slice(7), usage: n.production.usage || [], partial: !!(n.production.partial || g.assetLineage?.[side]?.partial) });
          for (const c of n.children || []) stack.push(c);
        }
      }
      for (const u of usageRows) {
        if (u.partial) partial = true;
        for (const w of u.usage || []) {
          if (!Number.isInteger(w.season) || !Number.isInteger(w.week)) { partial = true; continue; }
          const key = [String(u.id ?? u.name), w.season, w.week].join(':');
          if (seen.has(key)) continue;
          const entry = { season: w.season, week: w.week, started: w.started === true, points: finite(w.points) ? w.points : null };
          seen.set(key, entry);
        }
      }
    }
    let starts = 0, bench = 0, starterPoints = 0, benchPoints = 0, starterPtsKnown = true, benchPtsKnown = true;
    for (const w of seen.values()) {
      if (w.started) { starts++; if (w.points == null) { starterPtsKnown = false; startedMissingPoints++; } else starterPoints += w.points; }
      else { bench++; if (w.points == null) { benchPtsKnown = false; benchMissingPoints++; } else benchPoints += w.points; }
    }
    const covered = seen.size;
    return {
      covered, starts, bench,
      starterPoints: starts === 0 ? null : starterPtsKnown ? starterPoints : null,
      benchPoints: bench === 0 ? null : benchPtsKnown ? benchPoints : null,
      benchPointsPerCoveredWeek: covered && benchPtsKnown ? benchPoints / covered : null,
      missingStartedPoints: startedMissingPoints, missingBenchPoints: benchMissingPoints, partial,
      source: 'existing assetLineage / strategicUsage actual starters and bench entries for players acquired in rated trades'
    };
  }
  function managerScorecard(state, rosterId, opts = {}) {
    const out = outcomesApi(opts);
    const teams = state?.teams || [];
    const team = teams.find(t => String(t.rosterId) === String(rosterId)) || null;
    const grades = (state?.allGraded || []).filter(g => !g.tx?._ownerAttributionUncertain && sideOf(g, rosterId));
    const rows = grades.map(g => { const side = sideOf(g, rosterId); return { g, side, inv: tradeInvestment(g, side, { outcomes: out }) }; });
    const tiers = { A: 0, B: 0, C: 0, D: 0 };
    for (const r of rows) tiers[r.inv.coverage.tier]++;
    const marketVerified = rows.filter(r => r.inv.coverage.marketVerified);
    const atTradeEdges = marketVerified.map(r => r.inv.market.edgeAtTrade).filter(finite);
    const swings = marketVerified.map(r => r.inv.market.relativeSwing).filter(finite);
    const timingRows = rows.filter(r => r.inv.timing && finite(r.inv.timing.prior30RelativePct));
    const meanPriorRelative = mean(timingRows.map(r => r.inv.timing.prior30RelativePct));
    const bought = sumFinite(rows.map(r => r.inv.timing?.boughtLowerQuarter));
    const sold = sumFinite(rows.map(r => r.inv.timing?.soldUpperQuarter));
    const cohorts = outgoingCohorts(rows);
    const outgoingCompleteCount = cohorts.reduce((n, c) => n + c.completeTrades, 0);
    const prodRows = rows.filter(r => finite(r.inv.production?.deltaPpg));
    const usage = acquiredLineupUsage(rows);
    const seasonRows = seasonMetricRows(state, rosterId);
    const season = seasonRows[0] || null;
    const historyData = historyForFranchise(state, rosterId);
    const tenure = tenureEvidence(team, historyData);
    const lineup = state?.lineupEvidence || opts.lineupEvidence || null;
    const fullLuck = state?.scheduleLuck || opts.scheduleLuck || null;
    const seasonLineup = season?.lineup || null;
    const seasonLuck = season || null;
    const portfolio = state?.managerPortfolio?.get?.(String(rosterId)) || null;
    const playoffs = state?.managerPlayoffPortfolio?.get?.(String(rosterId)) || null;
    const regNet = portfolio && portfolio.weeks > 0 && finite(portfolio.head) && finite(portfolio.median) ? portfolio.head + portfolio.median : null;
    const postNet = playoffs && playoffs.weeks > 0 && finite(playoffs.head) ? playoffs.head : null;
    const titleGameNet = playoffs && playoffs.championshipWeeks > 0 && finite(playoffs.championshipImpact) ? playoffs.championshipImpact : null;
    const withEq = portfolio && finite(portfolio.withHead) && finite(portfolio.withMedian) ? portfolio.withHead + portfolio.withMedian : null;
    const withoutEq = portfolio && finite(portfolio.withoutHead) && finite(portfolio.withoutMedian) ? portfolio.withoutHead + portfolio.withoutMedian : null;
    const standalone = rows.map(r => r.inv.competition?.standaloneDirectWinsNet).filter(finite);
    const standaloneSummary = standalone.length ? {
      trades: standalone.length, positive: standalone.filter(v => v > 0.000001).length,
      negative: standalone.filter(v => v < -0.000001).length, neutral: standalone.filter(v => Math.abs(v) <= 0.000001).length,
      min: Math.min(...standalone), max: Math.max(...standalone), sumNotUsed: true
    } : null;
    let draw = null;
    if (out && typeof out.portfolioGames === 'function' && typeof out.opponentDraw === 'function') {
      try { const games = out.portfolioGames(portfolio, playoffs); draw = games?.length ? out.opponentDraw(games) : null; } catch (e) { draw = null; }
    }
    const titlesBySeason = new Map(), bracketBySeason = new Map(), placeBySeason = new Map();
    for (const r of rows) {
      const seasonKey = String(r.g.tx?.season ?? '');
      const t = r.inv.competition?.title;
      if (t) titlesBySeason.set(seasonKey, t === 'champion' ? 'champion' : t === 'runner-up' ? 'runner-up' : 'not champion');
      const ctx = r.g.competitiveContext?.[r.side];
      if (ctx?.bracket) bracketBySeason.set(seasonKey, ctx.bracket);
      if (Number.isInteger(ctx?.finalPlace) && ctx.finalPlace > 0) placeBySeason.set(seasonKey, ctx.finalPlace);
    }
    const championSeasons = [...titlesBySeason.values()].filter(t => t === 'champion').length;
    const titleList = [...new Set(titlesBySeason.values())];
    const bracketList = [...new Set(bracketBySeason.values())];
    const placeList = [...placeBySeason.values()].sort((a, b) => a - b);
    const pickTransferSummary = list => {
      let netPicks = 0, netFirsts = 0, pickTrades = 0, pickDataIncomplete = 0;
      for (const r of list) {
        const picks = r.g.tx?.draft_picks || [];
        if (!picks.length) continue;
        if (picks.some(p => !p || p.owner_id == null || p.previous_owner_id == null || Contracts.positiveInteger(p.round) == null || Contracts.seasonOrNull(p.season) == null)) { pickDataIncomplete++; continue; }
        pickTrades++;
        for (const p of picks) {
          const owner = String(p.owner_id), prev = String(p.previous_owner_id), round = Contracts.positiveInteger(p.round);
          if (owner === String(rosterId) && prev !== String(rosterId)) { netPicks++; if (round === 1) netFirsts++; }
          else if (prev === String(rosterId) && owner !== String(rosterId)) { netPicks--; if (round === 1) netFirsts--; }
        }
      }
      return { netPicks, netFirsts, pickTrades, pickDataIncomplete };
    };
    const allPicks = pickTransferSummary(rows);
    let netPicks = allPicks.netPicks, netFirsts = allPicks.netFirsts, pickTrades = allPicks.pickTrades, pickDataIncomplete = allPicks.pickDataIncomplete;
    const unresolved = rows.reduce((n, r) => n + (r.inv.picks?.unresolved?.length || 0), 0);
    const converted = rows.reduce((n, r) => n + (r.inv.picks?.converted?.length || 0), 0);
    // Per-season ledger reuses the same row-level evidence as the report card.
    // Allocated portfolio wins come from the joint manager portfolio's byTrade
    // shares; standalone reversal estimates are never added here.
    const seasonLedger = (() => {
      const bySeason = new Map();
      for (const r of rows) {
        const year = Contracts.seasonOrNull(r.g.tx?.season);
        if (year == null) continue;
        if (!bySeason.has(year)) bySeason.set(year, { season: year, rows: [] });
        bySeason.get(year).rows.push(r);
      }
      return [...bySeason.values()].sort((a, b) => b.season - a.season).map(bucket => {
        const sr = bucket.rows;
        const edges = sr.filter(r => r.inv.coverage.marketVerified).map(r => r.inv.market.edgeAtTrade).filter(finite);
        const swings = sr.filter(r => r.inv.coverage.marketVerified).map(r => r.inv.market.relativeSwing).filter(finite);
        const timing = sr.map(r => r.inv.timing?.prior30RelativePct).filter(finite);
        const prod = sr.map(r => r.inv.production?.deltaPpg).filter(finite);
        let spNet = 0, spFirsts = 0, spPickTrades = 0, spPickIncomplete = 0;
        for (const r of sr) {
          const picks = r.g.tx?.draft_picks || [];
          if (!picks.length) continue;
          if (picks.some(p => !p || p.owner_id == null || p.previous_owner_id == null || Contracts.positiveInteger(p.round) == null || Contracts.seasonOrNull(p.season) == null)) { spPickIncomplete++; continue; }
          spPickTrades++;
          for (const p of picks) {
            const owner = String(p.owner_id), prev = String(p.previous_owner_id), round = Contracts.positiveInteger(p.round);
            if (owner === String(rosterId) && prev !== String(rosterId)) { spNet++; if (round === 1) spFirsts++; }
            else if (prev === String(rosterId) && owner !== String(rosterId)) { spNet--; if (round === 1) spFirsts--; }
          }
        }
        let allocWins = null, allocTrades = 0;
        for (const r of sr) {
          const id = String(r.g.tx?.transaction_id ?? '');
          const v = portfolio?.byTrade?.[id];
          if (v && Contracts.positiveInteger(v.weeks) != null && finite(v.head) && finite(v.median)) { allocWins = (allocWins || 0) + v.head + v.median; allocTrades++; }
        }
        const titleRow = sr.map(r => r.inv.competition?.title).find(Boolean);
        const title = titleRow === 'champion' ? 'champion' : titleRow === 'runner-up' ? 'runner-up' : titleRow === 'not champion' ? 'not champion' : null;
        const bracket = sr.map(r => r.g.competitiveContext?.[r.side]?.bracket).find(Boolean) || null;
        return { season: bucket.season, trades: sr.length, marketVerified: edges.length,
          meanAtTradeEdge: mean(edges), meanRelativeSwing: mean(swings),
          timingTrades: timing.length, meanPrior30RelativePct: mean(timing),
          productionTrades: prod.length, meanProductionDelta: mean(prod),
          pickTrades: spPickTrades, pickIncomplete: spPickIncomplete, netPicks: spPickTrades ? spNet : null, netFirsts: spPickTrades ? spFirsts : null,
          allocatedWins: allocTrades ? allocWins : null, allocatedTrades: allocTrades, title, bracket };
      });
    })();
    const draftReport = Array.isArray(team?.draftReport) ? team.draftReport : [];
    const startRows = draftReport.filter(d => finite(d?.starts));
    const pointRows = draftReport.filter(d => finite(d?.points));
    const coveredRows = draftReport.filter(d => finite(d?.covered));
    const draftStarts = startRows.length ? startRows.reduce((n, d) => n + d.starts, 0) : null;
    const draftPoints = pointRows.length ? pointRows.reduce((n, d) => n + d.points, 0) : null;
    const draftCovered = coveredRows.length ? coveredRows.reduce((n, d) => n + d.covered, 0) : null;
    const activity = (state?.tradeActivity || []).filter(tx => !tx._ownerAttributionUncertain && (tx.roster_ids || []).some(r => String(r) === String(rosterId)));
    const pending = (state?.pendingTrades || []).filter(tx => (tx.roster_ids || []).some(r => String(r) === String(rosterId)));
    const managerTenure = managerTenureEvidence(team, { rosterId, tradeRows: rows, activity, draftReport });
    const tenureBucket = year => seasonTenureBucket(managerTenure.ownership, managerTenure.currentTenure, managerTenure.latestPrimary, year);
    const currentTradeRows = managerTenure.currentTenure ? rows.filter((r, i) => managerTenure.tradeBuckets[i]?.inCurrent === true) : [];
    const currentVerifiedRows = managerTenure.currentTenure ? rows.filter((r, i) => managerTenure.tradeBuckets[i]?.actorConfirmed === true) : [];
    const currentDraftRows = managerTenure.draftBuckets.map((b, i) => b.scope === 'current' ? draftReport[i] : null).filter(Boolean);
    const currentSeasonRows = managerTenure.currentTenure ? seasonRows.filter(r => tenureBucket(Contracts.seasonOrNull(r.season)).bucket === 'current') : [];
    const allDraftSummary = draftOutcomeSummary(draftReport), currentDraftSummary = draftOutcomeSummary(currentDraftRows);
    const lineupAll = lineupSeasonAggregate(seasonRows), lineupCurrent = lineupSeasonAggregate(currentSeasonRows);
    const luckAll = luckSeasonAggregate(seasonRows), luckCurrent = luckSeasonAggregate(currentSeasonRows);
    const inherited = tenureRosterBaseline(state, rosterId, managerTenure.currentTenure);
    const currentCohorts = managerTenure.currentTenure ? outgoingCohorts(currentTradeRows) : [];
    const currentPickTransfers = pickTransferSummary(currentTradeRows);
    const currentUsage = managerTenure.currentTenure ? acquiredLineupUsage(currentTradeRows) : null;
    const summarizeStandalone = list => {
      const vals = list.map(r => r.inv.competition?.standaloneDirectWinsNet).filter(finite);
      return vals.length ? {
        trades: vals.length, positive: vals.filter(v => v > 0.000001).length,
        negative: vals.filter(v => v < -0.000001).length, neutral: vals.filter(v => Math.abs(v) <= 0.000001).length,
        min: Math.min(...vals), max: Math.max(...vals), sumNotUsed: true
      } : null;
    };
    const currentStandaloneSummary = managerTenure.currentTenure ? summarizeStandalone(currentTradeRows) : null;
    let currentAllocWins = null, currentAllocTrades = 0;
    if (managerTenure.currentTenure) for (const r of currentTradeRows) {
      const v = portfolio?.byTrade?.[String(r.g.tx?.transaction_id ?? '')];
      if (v && Contracts.positiveInteger(v.weeks) != null && finite(v.head) && finite(v.median)) { currentAllocWins = (currentAllocWins || 0) + v.head + v.median; currentAllocTrades++; }
    }
    const lineupExplicit = lineup && [lineup.actual, lineup.optimal, lineup.weeks].some(finite);
    const lineupActual = numeric(lineup?.actual), lineupOptimal = numeric(lineup?.optimal), lineupWeeks = numeric(lineup?.weeks), benchLeft = numeric(lineup?.benchPointsLeft);
    const rosterPlayers = Array.isArray(team?.rosterPlayers) ? team.rosterPlayers : null;
    const rosterSize = rosterPlayers ? rosterPlayers.length : null;
    const pos = k => numeric(team?.[k]);
    const currentPicks = Array.isArray(team?.picks) ? team.picks.length : null;
    const currentTotal = numeric(team?.total);
    // Waiver / free-agent activity joins loaded complete transactions to the
    // current roster snapshot. Missing roster, lineup or FAAB evidence stays
    // unknown, never zero. This is activity and retained-asset evidence, not a
    // causal waiver grade.
    const currentRosterKnown = Array.isArray(team?.rosterPlayers);
    const waiverForRows = idx => managerTenure.waiverBuckets[idx] || null;
    const currentRosterIds = new Set((currentRosterKnown ? team.rosterPlayers : []).map(String));
    const lineupKnown = Array.isArray(team?.lineup) && team.lineup.length > 0;
    const lineupStarterIds = new Set((lineupKnown ? team.lineup : []).filter(s => s && s.id != null && String(s.id) !== '0' && String(s.id) !== '').map(s => String(s.id)));
    const playerById = new Map((Array.isArray(team?.plist) ? team.plist : []).map(p => [String(p.id), p]));
    const waiverTx = activity.filter(tx => ['waiver', 'free_agent'].includes(String(tx.type || '')));
    const waiverRowIndex = new Map(waiverTx.map((tx, i) => [tx, i]));
    const waiverAdded = new Set(), waiverDropped = new Set();
    const currentWaiverAdded = new Set();
    let faabRecorded = 0, faabBids = 0, currentFaabRecorded = 0, currentFaabBids = 0;
    for (const tx of waiverTx) {
      const wb = waiverForRows(waiverRowIndex.get(tx));
      for (const [pid, to] of Object.entries(tx.adds || {})) {
        if (String(to) === String(rosterId)) { waiverAdded.add(String(pid)); if (wb?.scope === 'current') currentWaiverAdded.add(String(pid)); }
      }
      for (const [pid, from] of Object.entries(tx.drops || {})) if (String(from) === String(rosterId)) waiverDropped.add(String(pid));
      const bid = Contracts.nonNegativeNumber(tx.settings?.waiver_bid ?? tx.waiver_bid);
      if (bid != null) { faabRecorded += bid; faabBids++; if (wb?.scope === 'current') { currentFaabRecorded += bid; currentFaabBids++; } }
    }
    const waiverStill = currentRosterKnown ? [...waiverAdded].filter(id => currentRosterIds.has(id)) : null;
    const waiverPricedStill = waiverStill ? waiverStill.map(id => playerById.get(id)).filter(p => p && finite(p.value) && p.value > 0) : null;
    const waiverStillStarters = waiverStill && lineupKnown ? waiverStill.filter(id => lineupStarterIds.has(id)) : null;
    const waiverStarterRows = waiverStillStarters ? waiverStillStarters.map(id => playerById.get(id)).filter(Boolean) : null;
    const waiverStarterPpg = waiverStarterRows && waiverStarterRows.length && waiverStarterRows.every(p => p.projected !== false && finite(p.ppg)) ? waiverStarterRows.reduce((n, p) => n + p.ppg, 0) : null;
    const currentWaiverStill = currentRosterKnown ? [...currentWaiverAdded].filter(id => currentRosterIds.has(id)) : null;
    const currentWaiverStarterCount = currentWaiverStill && lineupKnown ? currentWaiverStill.filter(id => lineupStarterIds.has(id)).length : null;
    const rc = team ? rosterConstruction(team, state?.league) : null;
    const ownership = Array.isArray(team?.ownershipHistory) ? team.ownershipHistory : [];
    const years = ownership.map(h => Contracts.seasonOrNull(h?.year ?? h?.season)).filter(y => y != null).sort((a, b) => a - b);
    const knownPrimaries = new Set(ownership.map(h => h?.primary).filter(v => v != null && String(v).trim() !== '').map(String));
    const vacantSeasons = ownership.filter(h => h?.primary == null).length;
    const coOwnerSeasons = ownership.filter(h => Array.isArray(h?.coOwners) && h.coOwners.length > 0).length;
    const latest = ownership.slice().sort((a, b) => (Contracts.seasonOrNull(b?.year ?? b?.season) ?? 0) - (Contracts.seasonOrNull(a?.year ?? a?.season) ?? 0))[0] || null;
    const rec = latest?.record || {};
    const latestRecord = {
      wins: numeric(rec.wins), losses: numeric(rec.losses), ties: numeric(rec.ties),
      points: numeric(rec.fpts) != null ? numeric(rec.fpts) + (numeric(rec.fpts_decimal) != null ? numeric(rec.fpts_decimal) / 100 : 0) : null
    };
    const hasLatestRecord = [latestRecord.wins, latestRecord.losses, latestRecord.points].some(finite);
    const highlights = [];
    if (season) {
      const recTxt = [season.record.w, season.record.l, season.record.t ? season.record.t : null].filter(v => v != null).join('–');
      const fmt = v => finite(v) ? v.toFixed(1) : '—';
      const parts = ['Record ' + recTxt, 'H2H ' + season.h2h.w + '–' + season.h2h.l, season.format.median ? 'median ' + season.med.w + '–' + season.med.l : 'no median games', 'all-play ' + season.allPlay.w + '–' + season.allPlay.l];
      highlights.push({ key: 'record', text: parts.join(' · '), detail: 'Expected ' + fmt(season.expectedWins) + ' wins; schedule luck ' + (season.luck >= 0 ? '+' : '') + fmt(season.luck) + ' across ' + season.weeksCovered + ' weeks.' });
      if (season.lineup.status !== 'unavailable' && season.lineup.status !== 'not-applicable') {
        highlights.push({ key: 'lineup', text: 'Legal lineup efficiency ' + fmt(season.lineup.efficiencyPct) + '%', detail: fmt(season.lineup.benchUsable) + ' usable bench points over ' + season.lineup.weeks + ' weeks (actual starters vs legal optimal lineup).' });
      }
    }
    if (portfolio && portfolio.weeks) {
      highlights.push({ key: 'trades', text: rows.length + ' verified trades · joint portfolio ' + (finite(regNet) ? num(regNet, 2) : '—') + ' regular win equivalents', detail: 'Standalone reversals are separate and never added to the joint total.' });
    }
    if (historyData.seasons.length) {
      const hq = historyData.seasons[0].quality;
      const c = hq.counts;
      highlights.push({ key: 'history', text: 'History: ' + c.verified + ' verified, ' + c.partial + ' partial, ' + c.disputed + ' disputed, ' + c.unavailable + ' unavailable weeks', detail: hq.historyStatus === 'partial' ? 'Weekly roster membership can be verified from snapshots; transaction replay validation is partial.' : 'See reconstruction detail.' });
    }
    if (!highlights.length) highlights.push({ key: 'empty', text: 'No season or trade evidence loaded yet.', detail: 'Load a league to populate the report card.' });
    const currentMarketVerified = currentTradeRows.filter(r => r.inv.coverage.marketVerified);
    const currentTimingRows = currentTradeRows.filter(r => r.inv.timing && finite(r.inv.timing.prior30RelativePct));
    const currentProdRows = currentTradeRows.filter(r => finite(r.inv.production?.deltaPpg));
    const currentWaiverTx = waiverTx.filter(tx => managerTenure.waiverBuckets[waiverRowIndex.get(tx)]?.scope === 'current');
    const tenureAvailable = !!managerTenure.currentTenure;
    const tenureCard = {
      schema: 'vault-manager-tenure-v1',
      status: tenureAvailable ? 'available' : 'unavailable',
      reason: tenureAvailable ? null : managerTenure.identityConflict ? 'Current team ownerId differs from the latest primary ownership row.' : 'No continuous current primary tenure in ownership history.',
      scope: managerTenure.scope,
      currentPrimary: managerTenure.currentTenure?.primary ?? null,
      latestPrimary: managerTenure.latestPrimary,
      identityConflict: managerTenure.identityConflict,
      ownershipSeasons: managerTenure.ownership.length,
      currentTenure: managerTenure.currentTenure,
      attribution: managerTenure.attribution,
      franchise: { lineup: lineupAll, luck: luckAll, draft: allDraftSummary },
      inheritedRoster: inherited,
      measures: tenureAvailable ? {
        trades: { total: currentTradeRows.length, actorVerified: currentVerifiedRows.length, marketVerified: currentMarketVerified.length,
          meanAtTradeEdge: mean(currentMarketVerified.map(r => r.inv.market.edgeAtTrade).filter(finite)),
          meanRelativeSwing: mean(currentMarketVerified.map(r => r.inv.market.relativeSwing).filter(finite)) },
        timing: { trades: currentTimingRows.length, meanPrior30RelativePct: mean(currentTimingRows.map(r => r.inv.timing.prior30RelativePct)),
          boughtLowerQuarter: sumFinite(currentTradeRows.map(r => r.inv.timing?.boughtLowerQuarter)),
          soldUpperQuarter: sumFinite(currentTradeRows.map(r => r.inv.timing?.soldUpperQuarter)) },
        preservation: currentCohorts,
        production: { trades: currentProdRows.length, meanDeltaPpg: mean(currentProdRows.map(r => r.inv.production.deltaPpg)),
          meanObservedPpgDelta: mean(currentTradeRows.map(r => r.inv.production?.observedPpgDelta).filter(finite)) },
        picks: currentPickTransfers,
        waivers: { transactions: currentWaiverTx.length, actorVerified: managerTenure.attribution.waivers.currentVerifiedActor,
          actorUnconfirmed: managerTenure.attribution.waivers.actorUnconfirmedWithinCurrent,
          recordedFaab: currentFaabBids ? currentFaabRecorded : null, faabTransactions: currentFaabBids,
          addsStillOnRoster: currentWaiverStill == null ? null : currentWaiverStill.length,
          addsCurrentlyStarting: currentWaiverStarterCount },
        draft: currentDraftSummary,
        lineup: lineupCurrent,
        luck: luckCurrent,
        acquiredUsage: currentUsage,
        competition: { allocatedWins: currentAllocTrades ? currentAllocWins : null, allocatedTrades: currentAllocTrades, standalone: currentStandaloneSummary }
      } : null,
      limitations: [
        'Current tenure is the latest uninterrupted consecutive ownership block in ownershipHistory. Tenure-season counts use the season owner and do not prove which person executed a move.',
        'Actor-verified counts require existing supported primary creator/manager evidence. Co-owner, vacant, unknown or prior-manager seasons stay separate.',
        'Inherited roster decomposition compares verified dated snapshots inside the tenure. Holding change includes market movement; membership additions are not causal proof.',
        'These are separate descriptive measures. No composite manager grade or causal ranking is produced.'
      ]
    };
    if (tenureAvailable) highlights.push({ key: 'tenure',
      text: 'Current primary tenure: ' + managerTenure.currentTenure.seasons.length + ' consecutive season' + (managerTenure.currentTenure.seasons.length === 1 ? '' : 's') + ' (' + managerTenure.currentTenure.startSeason + '–' + managerTenure.currentTenure.endSeason + ') · ' + currentTradeRows.length + ' tenure-season trade' + (currentTradeRows.length === 1 ? '' : 's') + ' (' + currentVerifiedRows.length + ' actor-verified)',
      detail: tenureCard.attribution.trades.priorTenure + ' prior-tenure trade(s), ' + tenureCard.attribution.trades.vacantOrUnknown + ' vacant/unknown-season trade(s). Inherited vs acquired: ' + (inherited.status === 'ok' ? inherited.inheritedSharePct.toFixed(1) + '% inherited / ' + inherited.acquiredSharePct.toFixed(1) + '% added' : 'unavailable (' + (inherited.reason || inherited.status) + ')') + '.' });
    const card = {
      highlights,
      tenure: tenureCard,
      schema: 'vault-dynasty-report-card-v2',
      rosterId: String(rosterId),
      teamName: team?.teamName || 'Franchise',
      seasons: seasonLedger,
      identity: {
        attribution: 'Franchise totals. No personal credit is inferred from a roster snapshot or a current owner label.',
        ownerLabel: team?.archived ? 'Historical roster · renewal unresolved' : !team?.ownerId ? 'No current primary owner' : 'Current primary owner recorded',
        tradesIncluded: rows.length,
        tradesExcludedUncertain: (state?.allGraded || []).filter(g => g.tx?._ownerAttributionUncertain && (String(g.teamA?.rosterId) === String(rosterId) || String(g.teamB?.rosterId) === String(rosterId))).length,
        activityCount: activity.length, pendingCount: pending.length
      },
      sections: [
        { key: 'trading', title: 'Trading effectiveness', measures: [
          { label: 'Verified trades included', value: String(rows.length) },
          { label: 'Market-verified at trade date', value: marketVerified.length + ' of ' + rows.length },
          { label: 'Mean at-trade market edge', value: num(mean(atTradeEdges), 0), detail: atTradeEdges.length + ' trades with verified edge' },
          { label: 'Mean relative market swing', value: num(mean(swings), 0), detail: swings.length + ' trades with verified swing' }
        ], note: 'Additive asset marks from the selected side. Market edge and later swing are not realized lineup profit.' },
        { key: 'timing', title: 'Market timing', measures: [
          { label: 'Trades with dated prior-return evidence', value: String(timingRows.length) },
          { label: 'Mean prior-30-day relative return', value: meanPriorRelative == null ? '—' : num(meanPriorRelative, 2), detail: timingRows.length ? 'Received minus sent, ' + timingRows.length + ' dated packages' : 'No dated prior momentum' },
          { label: 'Assets bought in lower quarter', value: bought == null ? '—' : String(bought) },
          { label: 'Assets sold from upper quarter', value: sold == null ? '—' : String(sold) },
          { label: 'Trades with mismatched quote dates', value: String(rows.filter(r => (r.inv.timing?.dateMismatches || 0) > 0).length) }
        ], note: 'Prior 30-day returns and range ranks use one dated observation per asset. Missing or differing dates are withheld; no zero substitute.' },
        { key: 'preservation', title: 'Asset preservation by matched horizon', cohorts, measures: [
          ...cohorts.filter(c => c.eligibleTrades > 0).map(c => ({
            label: c.days + '-day complete outgoing cohort',
            value: c.completeTrades ? num(c.netChange, 2) + (c.netReturnPct == null ? '' : ' (' + num(c.netReturnPct, 2) + '%)') : '—',
            detail: c.completeTrades + ' of ' + c.eligibleTrades + ' trades complete' + (c.base != null ? ' · base ' + c.base.toFixed(0) + ' · avoided ' + (c.avoidedLoss ?? 0).toFixed(0) + ' · missed ' + (c.missedGain ?? 0).toFixed(0) : '') + ' · not summed across horizons'
          })),
          ...(rows.some(r => (r.inv.outgoing?.horizons || []).length) ? [] : [{ label: 'Traded-away packages', value: 'None rated' }]),
          { label: 'Unresolved draft rights', value: String(unresolved) }
        ], note: 'Each horizon is a matched cohort: one observation per trade. Cumulative horizons are never added into a total return. Net % uses the summed complete bases in that cohort.' },
        { key: 'production', title: 'Trade-window production', measures: [
          { label: 'Trades with observed starter-window PPG change', value: String(prodRows.length) },
          { label: 'Mean starter-window PPG change', value: num(mean(prodRows.map(r => r.inv.production.deltaPpg)), 2), detail: 'Observed window includes other roster decisions.' },
          { label: 'Mean observed PPG change', value: num(mean(rows.map(r => r.inv.production?.observedPpgDelta).filter(finite)), 2) }
        ], note: 'Gross and observed production in each trade ownership window; not a causal isolation of one trade or one manager.' },
        { key: 'draft', title: 'Draft effectiveness', measures: [
          { label: 'Drafted player report rows', value: String(draftReport.length) },
          { label: 'Rows with verified starts', value: String(startRows.length), detail: startRows.length ? draftCovered == null ? 'Coverage unavailable' : draftCovered + ' covered weeks' : 'No verified start rows' },
          { label: 'Verified starter starts', value: draftStarts == null ? '—' : String(draftStarts) },
          { label: 'Verified starter points', value: draftPoints == null ? '—' : num(draftPoints, 2) },
          { label: 'Net picks in complete pick records', value: pickDataIncomplete ? num(netPicks, 0) + ' (partial)' : num(netPicks, 0), detail: pickTrades + ' trades with complete pick fields' + (pickDataIncomplete ? ' · ' + pickDataIncomplete + ' incomplete' : '') },
          { label: 'Net first-round picks', value: num(netFirsts, 0) },
          { label: 'Converted rights with recorded player', value: String(converted) },
          { label: 'Startup / rookie report rows', value: allDraftSummary.startup.rows + ' / ' + allDraftSummary.rookie.rows, detail: allDraftSummary.unspecified.rows ? allDraftSummary.unspecified.rows + ' row(s) with draft kind unspecified' : 'Rows classified by recorded draft kind' },
          { label: 'Starter share of covered draft player-weeks', value: allDraftSummary.all.starterRatePct == null ? '—' : allDraftSummary.all.starterRatePct.toFixed(1) + '%', detail: allDraftSummary.all.starterRatePct == null ? 'Needs starts and covered weeks for every covered row' : allDraftSummary.all.starts + ' verified starts / ' + allDraftSummary.all.coveredWeeks + ' covered player-weeks across ' + allDraftSummary.all.coveredRows + ' complete row(s)' },
          { label: 'Starter points per verified start', value: allDraftSummary.all.pointsPerStart == null ? '—' : allDraftSummary.all.pointsPerStart.toFixed(2), detail: allDraftSummary.all.pointsPerStart == null ? 'Needs scored starts on rows with verified points' : allDraftSummary.all.pointRows + ' row(s) with points; ' + allDraftSummary.all.rowsMissingPoints + ' missing points' }
        ], note: 'Draft report covers verified full regular-week starts on the selecting franchise before first departure. Null points/coverage stay missing, never zero. Startup and rookie classes are separated; pick provenance, positions and descendants require separate selection evidence.' },
        { key: 'waivers', title: 'Waiver and free-agent activity', measures: [
          { label: 'Waiver / free-agent transactions', value: String(waiverTx.length), detail: 'Loaded completed transactions in this franchise\'s activity only' },
          { label: 'Recorded FAAB bids', value: faabBids ? faabRecorded.toLocaleString('en-US') : '—', detail: faabBids ? faabBids + ' of ' + waiverTx.length + ' transactions include a bid field; missing bids are not counted' : 'No recorded bid field; missing FAAB is not zero' },
          { label: 'Players added / dropped', value: waiverAdded.size + ' / ' + waiverDropped.size, detail: 'Unique players in observed waiver and free-agent transactions' },
          { label: 'Waiver adds still on roster', value: waiverStill == null ? '—' : String(waiverStill.length), detail: waiverStill == null ? 'Current roster snapshot unavailable' : 'Join with current roster snapshot; dropped or departed adds are not counted' },
          { label: 'Waiver adds currently starting', value: waiverStillStarters == null ? '—' : String(waiverStillStarters.length), detail: waiverStarterRows && waiverStarterRows.length ? (waiverStarterPpg == null ? 'Starter projections incomplete' : 'Projected ' + waiverStarterPpg.toFixed(1) + ' starter PPG') : 'No starter evidence or no retained waiver adds starting' },
          { label: 'Current market value of retained waiver adds', value: waiverPricedStill == null ? '—' : waiverPricedStill.length ? waiverPricedStill.reduce((n, p) => n + p.value, 0).toLocaleString('en-US') : '—', detail: waiverPricedStill == null ? 'Current roster snapshot unavailable' : waiverPricedStill.length + ' of ' + (waiverStill ? waiverStill.length : 0) + ' retained adds have a positive price; unpriced adds stay excluded' },
          { label: 'Current-tenure waiver transactions', value: tenureAvailable ? String(currentWaiverTx.length) : '—', detail: tenureAvailable ? managerTenure.attribution.waivers.currentVerifiedActor + ' actor-verified · ' + managerTenure.attribution.waivers.actorUnconfirmedWithinCurrent + ' tenure-season with unconfirmed actor · ' + managerTenure.attribution.waivers.priorTenure + ' prior-tenure' : (tenureCard.reason || 'No continuous current tenure') },
          { label: 'Current-tenure retained waiver adds', value: currentWaiverStill == null ? '—' : String(currentWaiverStill.length), detail: currentWaiverStill == null ? 'Current roster snapshot unavailable' : currentWaiverStarterCount == null ? 'Lineup snapshot unavailable' : currentWaiverStarterCount + ' currently starting; ' + (currentFaabBids ? 'recorded FAAB ' + currentFaabRecorded : 'no recorded FAAB bid') }
        ], note: 'Observed waiver and free-agent adds/drops joined to the current roster snapshot. Production while held, drop outcomes and FAAB not present in source fields are not inferred; this is not a waiver effectiveness grade. Current-tenure counts use ownershipHistory season scope and separate actor-verified bids.' },
        { key: 'renewal', title: 'Rebuilding and renewal evidence', measures: [
          { label: 'Current value-weighted age', value: rc && finite(rc.weightedAge) ? rc.weightedAge.toFixed(1) : '—', detail: rc && rc.pricedPlayers ? rc.pricedPlayers + ' priced players with age' : 'Priced roster evidence unavailable' },
          { label: 'Draft capital share', value: rc && finite(rc.pickSharePct) ? rc.pickSharePct.toFixed(1) + '%' : '—', detail: rc ? rc.pricedPicks + ' of ' + rc.pickCount + ' picks priced' : 'Priced pick evidence unavailable' },
          { label: 'Verified snapshot value change', value: tenure.valueChange == null ? '—' : tenure.valueChange.toFixed(0), detail: tenure.firstVerifiedWeek && tenure.latestVerifiedWeek ? 'Weeks ' + tenure.firstVerifiedWeek + ' to ' + tenure.latestVerifiedWeek + '; market movement and roster moves combined' : 'Needs two verified priced snapshots' },
          { label: 'Roster turnover from first verified snapshot', value: tenure.retained == null ? '—' : tenure.retained + ' retained · ' + tenure.added + ' added · ' + tenure.removed + ' removed', detail: 'Membership evidence only; no manager credit inferred' },
          { label: 'Net picks in complete records', value: pickTrades ? num(netPicks, 0) + ' picks / ' + num(netFirsts, 0) + ' firsts' : '—', detail: pickDataIncomplete ? pickDataIncomplete + ' trade(s) had incomplete pick fields and were excluded' : 'Pick transfers only, including picks later traded away' },
          { label: 'Draft report verified starter points', value: draftPoints == null ? '—' : num(draftPoints, 2), detail: draftStarts == null ? 'No verified starts' : draftStarts + ' starts on selecting franchise' },
          { label: 'Inherited vs acquired current value', value: inherited.status === 'ok' ? 'Inherited ' + inherited.inheritedRetainedValue.toFixed(0) + ' (' + inherited.inheritedSharePct.toFixed(1) + '%) · acquired ' + inherited.acquiredValue.toFixed(0) + ' (' + inherited.acquiredSharePct.toFixed(1) + '%)' : '—', detail: inherited.status === 'ok' ? 'Start ' + inherited.startValue.toFixed(0) + ' → current ' + inherited.currentValue.toFixed(0) + ' · ' + inherited.baselineSeason + ' W' + inherited.baselineWeek + ' → ' + inherited.latestSeason + ' W' + inherited.latestWeek + (inherited.baselineAligned ? '' : ' · baseline after tenure start') : (inherited.reason || inherited.status) },
          { label: 'Inherited roster holding change', value: inherited.status === 'ok' ? num(inherited.inheritedHoldingChange, 0) : '—', detail: inherited.status === 'ok' ? 'Retained ' + inherited.retainedIds.length + ' · departed ' + inherited.departedIds.length + ' (−' + inherited.inheritedDepartedValue.toFixed(0) + ' start value) · added ' + inherited.acquiredIds.length + ' · identity residual ' + inherited.identityResidual.toFixed(6) : 'Decomposition unavailable' }
        ], note: 'Separate age, capital, turnover and drafted-player evidence. Younger players are not automatically better for every plan and picks are not guaranteed production. This is not a rebuild grade. Inherited vs acquired value compares dated verified snapshots within the current tenure; holding change includes market movement.' },
        { key: 'roster', title: 'Roster construction', measures: [
          { label: 'Current roster size', value: rosterSize == null ? '—' : String(rosterSize), detail: rosterSize == null ? 'Roster snapshot field unavailable' : 'Current snapshot only' },
          { label: 'Current QB / RB / WR / TE', value: [pos('qb'), pos('rb'), pos('wr'), pos('te')].every(v => v != null) ? [pos('qb'), pos('rb'), pos('wr'), pos('te')].join(' / ') : '—' },
          { label: 'Current owned picks', value: currentPicks == null ? '—' : String(currentPicks), detail: 'Current pick list only' },
          { label: 'Current snapshot market value', value: currentTotal == null ? '—' : currentTotal.toFixed(0) },
          ...(historyData.latest ? [
            { label: 'Weekly membership evidence', value: historyData.latest.quality.counts.verified + ' verified / ' + historyData.latest.quality.counts.partial + ' partial / ' + historyData.latest.quality.counts.disputed + ' disputed / ' + historyData.latest.quality.counts.unavailable + ' unavailable weeks', detail: 'History status ' + historyData.latest.quality.historyStatus + ' · pick ledger ' + historyData.latest.quality.pickLedgerStatus },
            { label: 'First verified roster value', value: tenure.firstValue == null ? '—' : tenure.firstValue.toFixed(0), detail: tenure.firstVerifiedWeek ? 'Week ' + tenure.firstVerifiedWeek + ' · one dated player quote per player' : 'No priced verified week' },
            { label: 'Latest verified roster value', value: tenure.latestValue == null ? '—' : tenure.latestValue.toFixed(0), detail: tenure.latestVerifiedWeek ? 'Week ' + tenure.latestVerifiedWeek + ' · player-only value' : 'No priced verified week' },
            { label: 'Verified snapshot market change', value: tenure.valueChange == null ? '—' : tenure.valueChange.toFixed(0), detail: 'Market movement and roster moves combined; not a causal management result' },
            { label: 'Players kept from first verified snapshot', value: tenure.retained == null ? '—' : tenure.retained + ' retained · ' + tenure.added + ' added · ' + tenure.removed + ' removed', detail: tenure.firstVerifiedWeek && tenure.latestVerifiedWeek ? 'Weeks ' + tenure.firstVerifiedWeek + ' to ' + tenure.latestVerifiedWeek + ' · membership evidence only' : 'Needs two verified weeks' }
          ] : []),
          { label: 'Inherited vs acquired quality', value: 'Not causally separated', detail: 'The verified baseline and turnover show what changed, not which manager acquired each player or why. No causal split is inferred.' }
        ], note: 'Roster size, positional counts and current picks read the existing team snapshot contract. History values use the existing dated player pricer only on verified weekly snapshots; missing prices stay unknown.' },
        { key: 'lineup', title: 'Starting lineup decisions', measures: [
          ...(seasonLineup && seasonLineup.status !== 'unavailable' && seasonLineup.status !== 'not-applicable' ? [
            { label: 'Full-season lineup measurement', value: (season.season || 'Season') + ' · ' + seasonLineup.weeks + ' weeks', detail: season.complete ? 'Full regular season' : 'Through week ' + season.throughWeek + ' · incomplete season' },
            { label: 'Legal lineup efficiency', value: seasonLineup.efficiencyPct == null ? '—' : seasonLineup.efficiencyPct.toFixed(1) + '%', detail: seasonLineup.started != null && seasonLineup.optimal != null ? 'Started ' + seasonLineup.started.toFixed(1) + ' / optimal ' + seasonLineup.optimal.toFixed(1) : 'Optimal lineup unavailable' },
            { label: 'Usable bench production', value: seasonLineup.benchUsable == null ? '—' : seasonLineup.benchUsable.toFixed(1), detail: 'Actual starters vs legal optimal lineup; points left on bench' },
            { label: 'Actual minus optimal points', value: seasonLineup.benchUsable == null ? '—' : num(-seasonLineup.benchUsable, 2) },
            ...(season.replacement && season.replacement.status === 'known' ? [
              { label: 'Replacement-level contribution', value: season.replacement.started.toFixed(1) + ' started / ' + season.replacement.optimal.toFixed(1) + ' optimal', detail: 'Actual QB/RB/WR/TE points over positional replacement; bench gain ' + season.replacement.benchUsable.toFixed(1) }
            ] : [{ label: 'Replacement-level contribution', value: '—', detail: season.replacement ? 'Status: ' + season.replacement.status : 'Replacement levels unavailable' }])
          ] : []),
          ...(!seasonLineup && lineupExplicit ? [
            { label: 'Lineup weeks supplied', value: lineupWeeks == null ? '—' : String(lineupWeeks) },
            { label: 'Actual minus optimal points', value: lineupActual != null && lineupOptimal != null ? num(lineupActual - lineupOptimal, 2) : '—' },
            { label: 'Points left on bench', value: benchLeft == null ? '—' : num(benchLeft, 2) }
          ] : []),
          { label: 'Acquired-player covered player-weeks', value: usage.covered ? String(usage.covered) : '—', detail: usage.covered ? (usage.partial ? 'Partial coverage' : 'Verified lineup entries') : 'No covered acquired-player weeks' },
          { label: 'Acquired-player starts', value: usage.covered ? String(usage.starts) : '—' },
          { label: 'Starter points from acquired players', value: usage.starterPoints == null ? '—' : usage.starterPoints.toFixed(1), detail: usage.missingStartedPoints ? usage.missingStartedPoints + ' started weeks missing points' : 'Gross starter points' },
          { label: 'Pooled lineup efficiency, observed seasons', value: lineupAll.efficiencyPct == null ? '—' : lineupAll.efficiencyPct.toFixed(1) + '%', detail: lineupAll.seasons ? lineupAll.seasons + ' season(s) · ' + lineupAll.weeks + ' weeks · started ' + lineupAll.started.toFixed(1) + ' / optimal ' + lineupAll.optimal.toFixed(1) + (lineupAll.partialSeasons ? ' · ' + lineupAll.partialSeasons + ' partial season(s)' : '') : 'No full-season lineup evidence' },
          { label: 'Current-tenure lineup efficiency', value: tenureAvailable ? (lineupCurrent.efficiencyPct == null ? '—' : lineupCurrent.efficiencyPct.toFixed(1) + '%') : '—', detail: tenureAvailable ? (lineupCurrent.seasons ? lineupCurrent.seasons + ' season(s) · ' + lineupCurrent.weeks + ' weeks · bench ' + (lineupCurrent.benchUsable == null ? '—' : lineupCurrent.benchUsable.toFixed(1)) : 'No season within current tenure loaded') : (tenureCard.reason || 'No continuous current tenure') }
        ], note: 'Full-season efficiency uses actual starters and the legal optimal lineup from weekly matchup rosters (existing optimal-slot math). Non-starters on the season-end taxi/IR lists are excluded because weekly designation is unavailable; actual starters always count. Acquired-player usage is separate and never added to team totals. Pooled efficiency sums started and optimal points over covered weeks, not a mean of percentages.' },
        { key: 'depth', title: 'Bench and depth management', measures: [
          { label: 'Acquired-player bench appearances', value: usage.covered ? String(usage.bench) : '—' },
          { label: 'Bench points from acquired players', value: usage.benchPoints == null ? '—' : usage.benchPoints.toFixed(1), detail: usage.missingBenchPoints ? usage.missingBenchPoints + ' bench weeks missing points' : 'Gross bench points, not replacement value' },
          { label: 'Bench points per covered player-week', value: usage.benchPointsPerCoveredWeek == null ? '—' : num(usage.benchPointsPerCoveredWeek, 2) }
        ], note: 'Bench appearances and points of players acquired in rated trades, deduplicated by player-season-week. Not full roster depth or replacement-level lineup value.' },
        { key: 'competition', title: 'Competitive improvement (joint portfolio)', measures: [
          { label: 'Joint regular net win equivalents', value: num(regNet, 2), detail: portfolio && portfolio.weeks ? portfolio.weeks + ' covered weeks · ' + (portfolio.exactWeeks || 0) + ' exact · ' + (portfolio.approxWeeks || 0) + ' approximate · ' + (portfolio.skipped || 0) + ' skipped' : 'No jointly scoreable regular portfolio' },
          { label: 'With covered trades (win equivalents)', value: num(withEq, 2) },
          { label: 'Counterfactual without covered trades', value: num(withoutEq, 2) },
          { label: 'Standalone direct reversal coverage', value: standaloneSummary ? String(standaloneSummary.trades) + ' trades (not summed)' : '—', detail: standaloneSummary ? '+' + standaloneSummary.positive + ' / −' + standaloneSummary.negative + ' / 0 ' + standaloneSummary.neutral + ' · range ' + num(standaloneSummary.min, 2) + ' to ' + num(standaloneSummary.max, 2) : 'No standalone reversal evidence' },
          { label: 'Current-tenure allocated joint wins', value: tenureAvailable ? (currentAllocTrades ? num(currentAllocWins, 2) : '—') : '—', detail: tenureAvailable ? currentAllocTrades + ' tenure-season trade(s) with joint allocation' : (tenureCard.reason || 'No continuous current tenure') },
          { label: 'Current-tenure standalone reversal coverage', value: tenureAvailable && currentStandaloneSummary ? String(currentStandaloneSummary.trades) + ' trades (not summed)' : '—', detail: tenureAvailable && currentStandaloneSummary ? '+' + currentStandaloneSummary.positive + ' / −' + currentStandaloneSummary.negative + ' / 0 ' + currentStandaloneSummary.neutral : 'No current-tenure standalone reversal evidence' }
        ], note: 'Combined impact comes only from the existing joint manager portfolio allocation, which handles overlapping trades each covered week. Standalone reversals are shown separately and are never added together or to the joint total. Current-tenure measures include tenure-season trades even where the personal actor is unconfirmed.' },
        { key: 'playoffs', title: 'Playoff and championship outcomes', measures: [
          { label: 'Covered playoff matchup weeks', value: playoffs && finite(playoffs.weeks) ? String(playoffs.weeks) : '—', detail: playoffs ? (playoffs.skipped || 0) + ' skipped' : 'No joint playoff portfolio' },
          { label: 'Playoff win equivalents', value: num(postNet, 2) },
          { label: 'Championship-game win equivalents', value: num(titleGameNet, 2), detail: playoffs && playoffs.championshipWeeks ? playoffs.championshipWeeks + ' title game(s) covered' : 'No verified title game coverage' },
          { label: 'Verified title results', value: titleList.length ? titleList.map(t => t === 'champion' ? 'Champion' : t === 'runner-up' ? 'Runner-up' : 'Did not win').join(', ') : 'None verified' },
          { label: 'Distinct champion seasons observed', value: String(championSeasons), detail: team?.archived ? 'Historical roster ownership unresolved' : 'Credited to franchise only' },
          { label: 'Verified bracket position', value: bracketList.length ? bracketList.join(', ') : '—' },
          { label: 'Final regular placement', value: placeList.length ? placeList.join(', ') : '—', detail: 'From verified full-season standings when available' }
        ], note: 'Joint playoff portfolio holds actual opponents fixed. Titles require verified complete bracket results and credit the franchise, not an inferred manager or one trade.' },
        { key: 'luck', title: 'Schedule luck', measures: [
          ...(seasonLuck ? [
            { label: 'Full-season record', value: seasonLuck.record.w + '–' + seasonLuck.record.l + (seasonLuck.record.t ? '–' + seasonLuck.record.t : ''), detail: 'H2H ' + seasonLuck.h2h.w + '–' + seasonLuck.h2h.l + (seasonLuck.format.median ? ' · median ' + seasonLuck.med.w + '–' + seasonLuck.med.l : ' · no median games') },
            { label: 'All-play record', value: seasonLuck.allPlay.w + '–' + seasonLuck.allPlay.l + (seasonLuck.allPlay.t ? '–' + seasonLuck.allPlay.t : ''), detail: 'Each week against all ' + (seasonLuck.format.teamCount - 1) + ' other teams · ' + seasonLuck.weeksCovered + ' weeks' },
            { label: 'Actual vs expected wins', value: seasonLuck.actualWins.toFixed(1) + ' vs ' + seasonLuck.expectedWins.toFixed(1), detail: seasonLuck.format.median ? 'Expected = H2H all-play win share + median game results' : 'Expected = H2H all-play win share; no median games' },
            { label: 'Schedule luck', value: num(seasonLuck.luck, 2), detail: seasonLuck.luckSd.toFixed(2) + ' SD · ' + seasonLuck.weeksCovered + ' weeks' }
          ] : []),
          { label: 'Covered-week opponent draw', value: draw && finite(draw.delta) ? num(draw.delta, 2) : '—', detail: draw && draw.weeks ? draw.weeks + ' paired regular weeks · head-to-head wins minus median wins' : 'Requires paired head-to-head and median portfolio games' },
          { label: 'Pooled schedule luck, observed seasons', value: luckAll.meanLuck == null ? '—' : num(luckAll.meanLuck, 2), detail: luckAll.seasons ? luckAll.seasons + ' season(s) · mean actual ' + luckAll.meanActualWins.toFixed(1) + ' vs expected ' + luckAll.meanExpectedWins.toFixed(1) + ' · range ' + num(luckAll.minLuck, 2) + ' to ' + num(luckAll.maxLuck, 2) : 'No multi-season schedule evidence' },
          { label: 'Current-tenure mean schedule luck', value: tenureAvailable ? num(luckCurrent.meanLuck, 2) : '—', detail: tenureAvailable ? (luckCurrent.seasons ? luckCurrent.seasons + ' season(s) · mean actual ' + luckCurrent.meanActualWins.toFixed(1) + ' vs expected ' + luckCurrent.meanExpectedWins.toFixed(1) : 'No season within current tenure loaded') : (tenureCard.reason || 'No continuous current tenure') },
          ...(!seasonLuck && fullLuck && finite(fullLuck.luck) ? [
            { label: 'Full-season actual minus expected wins', value: num(fullLuck.luck, 2), detail: fullLuck.weeks ? fullLuck.weeks + ' weeks supplied' : 'Supplied schedule evidence' },
            ...(finite(fullLuck.actualWins) && finite(fullLuck.expectedWins) ? [{ label: 'Actual vs expected wins', value: fullLuck.actualWins.toFixed(1) + ' vs ' + fullLuck.expectedWins.toFixed(1) }] : [])
          ] : [])
        ], note: 'Full-season expected wins use each week\'s all-play win share for head-to-head games. Median games are deterministic against the weekly median and shown separately when the league uses them. Leftover opponent draw is separate and covers only the joint portfolio\'s paired weeks.' },
        { key: 'franchise', title: 'Franchise management history', measures: [
          { label: 'Observed roster-seasons', value: ownership.length ? String(ownership.length) : '—', detail: years.length ? years[0] + '–' + years[years.length - 1] : 'No ownership history' },
          { label: 'Distinct primary managers observed', value: ownership.length ? String(knownPrimaries.size) : '—' },
          { label: 'Vacant roster-seasons', value: ownership.length ? String(vacantSeasons) : '—' },
          { label: 'Seasons with co-owners', value: ownership.length ? String(coOwnerSeasons) : '—' },
          { label: 'Latest observed roster record', value: hasLatestRecord ? [latestRecord.wins, latestRecord.losses, latestRecord.ties].every(v => v != null) ? latestRecord.wins + '–' + latestRecord.losses + '–' + latestRecord.ties : '—' : '—', detail: hasLatestRecord && latestRecord.points != null ? latestRecord.points.toFixed(2) + ' points' : 'Record unavailable' },
          { label: 'Latest primary account tenure', value: tenure.consecutiveSeasons ? tenure.consecutiveSeasons + ' consecutive season' + (tenure.consecutiveSeasons === 1 ? '' : 's') : '—', detail: tenure.latestPrimary ? 'Same primary account across latest observed roster-seasons' : 'Latest observed roster is vacant' },
          { label: 'Primary-manager changes observed', value: tenure.managerChanges == null ? '—' : String(tenure.managerChanges), detail: tenure.latestSeason ? 'Latest observed season ' + tenure.latestSeason : 'No dated ownership rows' },
          { label: 'Manager tenure attribution', value: 'Franchise only', detail: 'Account continuity is shown. No personal credit for prior-seat trades is inferred without corroborated actor evidence.' },
          { label: 'Current primary tenure seasons', value: tenureAvailable ? String(managerTenure.currentTenure.seasons.length) : '—', detail: tenureAvailable ? managerTenure.currentTenure.startSeason + '–' + managerTenure.currentTenure.endSeason + ' · consecutive block' + (managerTenure.currentTenure.contiguous ? '' : ' (year gap detected)') + ' · primary ' + managerTenure.currentTenure.primary : (tenureCard.reason || 'No continuous current tenure') },
          { label: 'Trades in current primary tenure', value: tenureAvailable ? currentTradeRows.length + ' tenure-season · ' + currentVerifiedRows.length + ' actor-verified' : '—', detail: managerTenure.attribution.trades.franchise + ' franchise trade(s) total · ' + managerTenure.attribution.trades.priorTenure + ' prior-tenure · ' + managerTenure.attribution.trades.vacantOrUnknown + ' vacant/unknown-season' },
          { label: 'Current-tenure draft report rows', value: tenureAvailable ? String(currentDraftSummary.rows) : '—', detail: 'Selections are attributed to the primary account holding the roster that season; no individual draft-actor evidence is inferred.' }
        ], note: 'Reads existing team.ownershipHistory roster-season rows. Account continuity, vacancy and manager changes are shown as evidence, not used to credit one person with another’s results. Current-tenure rows require the latest uninterrupted consecutive primary block; prior managers, vacancies and unknown seasons stay separate.' },
        { key: 'evidence', title: 'Evidence coverage', measures: [
          { label: 'Tier A · verified market, roster and title result', value: String(tiers.A) },
          { label: 'Tier B · verified market and roster', value: String(tiers.B) },
          { label: 'Tier C · verified market only', value: String(tiers.C) },
          { label: 'Tier D · insufficient/unverified evidence', value: String(tiers.D) }
        ], note: 'Tiers describe evidence coverage, not manager quality. Partial replay, disputed custody, missing dates and empty evidence do not qualify. No composite score is produced.' }
      ],
      limitations: [
        'Franchise history can span several people. Personal attribution requires separate corroborated evidence.',
        'Observed scoring windows, standalone reversals and joint allocations are different measures. They are never summed into total wins caused by trading.',
        'Acquired-player usage covers players acquired in rated trades; full-season lineup efficiency is separate and covers the whole roster.',
        'Weekly roster membership can be verified from matchup snapshots while transaction replay validation stays partial. Disputed or missing weeks are never valued.',
        'Full-season lineup efficiency excludes non-starters on each season-end taxi/IR list because weekly taxi/IR designations are not published; actual starters always count.',
        'Verified snapshot market value changes include market movement and every roster move. They do not isolate management decisions.',
        'Waiver/FAAB rows join observed transactions to the current roster snapshot; production while held and drop outcomes are not inferred, and missing bids are not zero.',
        'Season ledger rows reuse the same trade evidence; allocated portfolio wins are joint allocated shares, never additive standalone reversal estimates.',
        'This report card presents separate measures only. It does not create an overall score.'
      ]
    };
    return card;
  }

  function renderScorecardHtml(card) {
    if (!card || !Array.isArray(card.sections)) return '';
    const section = s => '<div class="rounded-lg bg-white/5 p-2 min-w-0"><h4 class="text-[13px] font-semibold text-zinc-100">' + esc(s.title) + '</h4>' +
      '<dl class="mt-1 space-y-1">' + s.measures.map(m => '<div class="flex justify-between gap-2 text-[12px]"><dt class="text-zinc-400 min-w-0 break-words">' + esc(m.label) + '</dt><dd class="mono text-zinc-100 text-right min-w-0 break-words">' + esc(m.value) + (m.detail ? '<span class="block text-[10px] text-zinc-500 font-sans">' + esc(m.detail) + '</span>' : '') + '</dd></div>').join('') + '</dl>' +
      (s.note ? '<p class="text-[11px] text-zinc-400 mt-1">' + esc(s.note) + '</p>' : '') + '</div>';
    const highlights = Array.isArray(card.highlights) ? card.highlights.map(h => '<div class="rounded-lg border border-white/10 px-2.5 py-2 min-w-0"><p class="text-[12px] text-zinc-100 leading-snug">' + esc(h.text) + '</p><p class="text-[11px] text-zinc-400 mt-0.5 leading-snug">' + esc(h.detail) + '</p></div>').join('') : '';
    const fnum = (v, d = 2) => finite(v) ? (v > 0 ? '+' : '') + v.toFixed(d) : '—';
    const seasonRows = Array.isArray(card.seasons) ? card.seasons.map(s => '<div class="border-t border-white/10 py-2" data-season-ledger="' + esc(String(s.season)) + '"><div class="flex justify-between gap-2 flex-wrap"><strong>Season ' + esc(String(s.season)) + ' · ' + esc(String(s.trades)) + ' trade' + (s.trades === 1 ? '' : 's') + '</strong><span>' + esc(s.title === 'champion' ? 'Champion' : s.title === 'runner-up' ? 'Runner-up' : s.title === 'not champion' ? 'Did not win title' : (s.bracket || '')) + '</span></div><p class="text-[11px] text-zinc-400 mt-0.5">Mean at-trade edge ' + esc(s.meanAtTradeEdge == null ? '—' : Math.round(s.meanAtTradeEdge).toLocaleString('en-US')) + ' · mean swing ' + esc(s.meanRelativeSwing == null ? '—' : Math.round(s.meanRelativeSwing).toLocaleString('en-US')) + ' · mean prior-30d ' + esc(s.meanPrior30RelativePct == null ? '—' : fnum(s.meanPrior30RelativePct)) + ' · mean production ' + esc(s.meanProductionDelta == null ? '—' : fnum(s.meanProductionDelta)) + ' PPG · allocated joint wins ' + esc(s.allocatedWins == null ? '—' : fnum(s.allocatedWins)) + ' · net picks ' + esc(s.netPicks == null ? '—' : (s.netPicks > 0 ? '+' : '') + s.netPicks) + (s.netFirsts == null ? '' : ' (firsts ' + (s.netFirsts > 0 ? '+' : '') + s.netFirsts + ')') + (s.pickIncomplete ? ' · ' + s.pickIncomplete + ' incomplete pick trade(s)' : '') + '</p></div>').join('') : '';
    const seasonsBlock = seasonRows ? '<details class="mt-2 rounded-lg border border-white/10 p-2 text-[12px] text-zinc-300" data-dynasty-seasons="1"><summary class="cursor-pointer text-[13px] text-zinc-100">Season-by-season trade ledger (' + card.seasons.length + ')</summary><div class="mt-1">' + seasonRows + '</div><p class="text-[11px] text-zinc-500 mt-1">Same evidence as the report card, grouped by trade season. Allocated portfolio wins are joint allocated shares; standalone reversal estimates are never added.</p></details>' : '';
    const tenureBlock = (() => {
      const t = card.tenure; if (!t) return '';
      const num = (v, d = 2) => finite(v) ? (v > 0 ? '+' : '') + v.toFixed(d) : '—';
      const val = v => v == null ? '—' : String(v);
      const att = t.attribution || {}, tr = att.trades || {}, wa = att.waivers || {}, dr = att.draft || {};
      const cur = t.currentTenure, m = t.measures;
      const line = (label, value) => '<div class="flex justify-between gap-2"><span class="text-zinc-400">' + esc(label) + '</span><span class="mono text-zinc-100 text-right">' + esc(value) + '</span></div>';
      const tenureRows = [];
      if (cur) {
        tenureRows.push(line('Current primary tenure', cur.seasons.length + ' season' + (cur.seasons.length === 1 ? '' : 's') + ' · ' + cur.startSeason + '–' + cur.endSeason));
        tenureRows.push(line('Tenure-season trades', (tr.currentTenureSeason ?? 0) + ' · ' + (tr.currentVerifiedActor ?? 0) + ' actor-verified'));
        tenureRows.push(line('Prior / vacant / unknown trades', (tr.priorTenure ?? 0) + ' / ' + (tr.vacantOrUnknown ?? 0) + ' (classified together above)'));
        tenureRows.push(line('Tenure-season waivers', (wa.currentTenureSeason ?? 0) + ' · ' + (wa.currentVerifiedActor ?? 0) + ' actor-verified'));
        tenureRows.push(line('Tenure-season draft rows', val(dr.currentTenureSeason)));
        if (m) {
          tenureRows.push(line('Current-tenure trades · mean edge / swing', m.trades.marketVerified + ' verified · edge ' + num(m.trades.meanAtTradeEdge, 0) + ' · swing ' + num(m.trades.meanRelativeSwing, 0)));
          tenureRows.push(line('Current-tenure timing · prior-30d', m.timing.trades + ' dated · mean ' + num(m.timing.meanPrior30RelativePct) + '% · bought low ' + val(m.timing.boughtLowerQuarter) + ' / sold high ' + val(m.timing.soldUpperQuarter)));
          tenureRows.push(line('Current-tenure production', m.production.trades + ' trades · mean starter-window ' + num(m.production.meanDeltaPpg) + ' PPG · observed ' + num(m.production.meanObservedPpgDelta) + ' PPG'));
          tenureRows.push(line('Current-tenure picks', m.picks.pickTrades + ' complete record(s) · net ' + (m.picks.netPicks > 0 ? '+' : '') + m.picks.netPicks + ' picks / ' + (m.picks.netFirsts > 0 ? '+' : '') + m.picks.netFirsts + ' firsts'));
          tenureRows.push(line('Current-tenure lineup efficiency', m.lineup.efficiencyPct == null ? '—' : m.lineup.efficiencyPct.toFixed(1) + '% · ' + m.lineup.seasons + ' season(s) · ' + m.lineup.weeks + ' weeks'));
          tenureRows.push(line('Current-tenure mean schedule luck', num(m.luck.meanLuck) + ' · ' + m.luck.seasons + ' season(s)'));
          tenureRows.push(line('Current-tenure joint / standalone', (m.competition.allocatedTrades ? num(m.competition.allocatedWins) + ' allocated (' + m.competition.allocatedTrades + ')' : 'no joint allocation') + ' · standalone ' + (m.competition.standalone ? m.competition.standalone.trades + ' trades (not summed)' : 'none')));
        }
      } else {
        tenureRows.push('<p class="text-zinc-400">' + esc(t.reason || 'Current tenure unavailable') + '</p>');
      }
      const inh = t.inheritedRoster || {};
      const inhHtml = inh.status === 'ok'
        ? line('Inherited vs acquired current value', 'inherited ' + inh.inheritedRetainedValue.toFixed(0) + ' (' + inh.inheritedSharePct.toFixed(1) + '%) · acquired ' + inh.acquiredValue.toFixed(0) + ' (' + inh.acquiredSharePct.toFixed(1) + '%)') +
          line('Inherited holding change / attrition', num(inh.inheritedHoldingChange, 0) + ' / ' + num(inh.inheritedAttrition, 0) + ' · start ' + inh.startValue.toFixed(0) + ' → current ' + inh.currentValue.toFixed(0)) +
          '<p class="text-[11px] text-zinc-500 mt-1">Baseline ' + esc(String(inh.baselineSeason)) + ' W' + esc(String(inh.baselineWeek)) + ' → ' + esc(String(inh.latestSeason)) + ' W' + esc(String(inh.latestWeek)) + '. ' + esc(inh.alignmentNote || '') + ' Holding change combines market movement and roster moves; membership additions are not causal proof. Identity residual ' + esc(inh.identityResidual.toFixed(6)) + '.</p>'
        : '<p class="text-zinc-400">Inherited roster decomposition: ' + esc(inh.reason || inh.status || 'unavailable') + '</p>';
      const f = t.franchise || {};
      const franchiseLine = line('Pooled observed-seasons lineup efficiency', f.lineup && f.lineup.efficiencyPct != null ? f.lineup.efficiencyPct.toFixed(1) + '% · ' + f.lineup.seasons + ' season(s) · bench ' + (f.lineup.benchUsable == null ? '—' : f.lineup.benchUsable.toFixed(1)) : '—') +
        line('Observed-seasons mean schedule luck', f.luck && f.luck.meanLuck != null ? num(f.luck.meanLuck) + ' · ' + f.luck.seasons + ' season(s)' : '—') +
        line('Draft report rows · starter rate', f.draft ? f.draft.all.rows + ' rows · ' + (f.draft.all.starterRatePct == null ? '—' : f.draft.all.starterRatePct.toFixed(1) + '%') : '—');
      return '<details class="mt-2 rounded-lg border border-white/10 p-2 text-[12px] text-zinc-300" data-manager-tenure="1"><summary class="cursor-pointer text-[13px] text-zinc-100">Current manager tenure · separate measures, no composite grade</summary><div class="mt-1.5 space-y-0.5">' + tenureRows.join('') + '<div class="border-t border-white/10 mt-2 pt-2 space-y-0.5"><strong>Inherited roster strength</strong>' + inhHtml + '</div><div class="border-t border-white/10 mt-2 pt-2 space-y-0.5"><strong>Franchise observed-season aggregates</strong>' + franchiseLine + '</div><p class="text-[11px] text-zinc-500 mt-1.5">' + esc(t.scope) + ' No composite manager grade or causal ranking is produced.</p></div></details>';
    })();
    return '<section class="card rounded-vault-sm px-4 py-3 mt-3" aria-label="Franchise intelligence report" data-dynasty-report="' + esc(card.rosterId) + '">' +
      '<div class="flex items-center justify-between gap-2 flex-wrap"><h3 class="text-[15px] font-semibold text-zinc-100">Franchise intelligence report</h3><span class="text-[11px] text-zinc-400">' + esc(card.teamName) + ' · ' + esc(card.identity.tradesIncluded) + ' verified trades</span></div>' +
      (highlights ? '<div class="grid gap-1.5 mt-2">' + highlights + '</div>' : '') +
      tenureBlock +
      '<details class="mt-2 text-[12px] text-zinc-400" data-dynasty-details><summary class="cursor-pointer text-[13px] text-zinc-200">Full evidence sections · separate measures, no composite score</summary>' +
      '<div class="grid sm:grid-cols-2 gap-2 mt-2">' + card.sections.map(section).join('') + '</div></details>' + seasonsBlock +
      '<details class="mt-2 text-[12px] text-zinc-400"><summary class="cursor-pointer">Limits and attribution</summary><p class="mt-1">' + esc(card.identity.attribution) + ' ' + esc(card.identity.ownerLabel) + '. ' + esc(card.identity.pendingCount) + ' pending trade(s). ' + esc(card.identity.tradesExcludedUncertain) + ' uncertain-ownership trade(s) excluded.</p><ul class="list-disc pl-4 mt-1">' + card.limitations.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul></details>' +
      '</section>';
  }

  /* ---------- Roster construction profile (descriptive, priced inputs) ----------
     Reports position value shares, starter/bench split, pick share, top-3
     concentration and value-weighted age. No composite score or prediction. */
  function rosterConstruction(team, league) {
    const base = { status: 'unavailable', teamName: team?.teamName || 'Roster', positions: [], playerValue: null, pickValue: null, totalValue: null, top3SharePct: null, benchSharePct: null, pickSharePct: null, weightedAge: null, pricedPlayers: 0, totalPlayers: 0, agedPlayers: 0, pricedPicks: 0, pickCount: 0, pricingComplete: false, availabilityCovered: 0, injuryFlags: 0, flaggedStarters: null, flaggedStarterValue: null, flaggedStarterUnpriced: null, flaggedBench: null, starterPricedCount: null, benchPricedCount: null, benchTop: null };
    if (!team || !Array.isArray(team.plist) || !team.plist.length) return { ...base, reason: 'Roster player list unavailable.' };
    const val = p => Contracts.positiveNumber(p?.value) ?? 0;
    const players = team.plist.filter(Boolean);
    const priced = players.filter(p => Contracts.positiveNumber(p?.value) != null).sort((a, b) => val(b) - val(a));
    const playerValue = priced.length ? priced.reduce((n, p) => n + val(p), 0) : null;
    const picksKnown = Array.isArray(team.picks);
    const picks = picksKnown ? team.picks.filter(Boolean) : [];
    const pricedPicks = picks.filter(p => Contracts.positiveNumber(p?.value) != null);
    const pickValue = picksKnown ? (picks.length === 0 ? 0 : (pricedPicks.length ? pricedPicks.reduce((n, p) => n + Contracts.positiveNumber(p.value), 0) : null)) : null;
    const totalValue = finite(playerValue) && finite(pickValue) ? playerValue + pickValue : null;
    const pricingComplete = players.length > 0 && priced.length === players.length && picksKnown && pricedPicks.length === picks.length;
    const bucket = p => ['QB', 'RB', 'WR', 'TE'].includes(String(p.pos || '').toUpperCase()) ? String(p.pos).toUpperCase() : 'OTHER';
    const groups = new Map();
    for (const p of priced) { const k = bucket(p); const g = groups.get(k) || { pos: k, value: 0, count: 0 }; g.value += val(p); g.count++; groups.set(k, g); }
    const positions = [...groups.values()].map(g => ({ ...g, sharePct: playerValue > 0 ? 100 * g.value / playerValue : null })).sort((a, b) => b.value - a.value || a.pos.localeCompare(b.pos));
    const top3Value = priced.slice(0, 3).reduce((n, p) => n + val(p), 0);
    const lineup = Array.isArray(team.lineup) ? team.lineup.filter(s => s && s.id != null && String(s.id) !== '0' && String(s.id) !== '') : [];
    const starterIds = new Set(lineup.map(s => String(s.id)));
    const bench = lineup.length ? priced.filter(p => p.id != null && !starterIds.has(String(p.id))) : null;
    const benchSharePct = bench ? (playerValue > 0 ? 100 * bench.reduce((n, p) => n + val(p), 0) / playerValue : null) : null;
    const aged = priced.filter(p => Contracts.positiveNumber(p.age) != null);
    const weightedAge = aged.length && playerValue > 0 ? aged.reduce((n, p) => n + Contracts.positiveNumber(p.age) * val(p), 0) / aged.reduce((n, p) => n + val(p), 0) : null;
    // Availability and bench-only evidence read existing Sleeper status and
    // weekly availability fields on the roster contract. Missing status is
    // unknown, not proof of health, and lineup entries without value use the
    // priced-player join by id.
    const lineupKnown = lineup.length > 0;
    const pricedById = new Map(priced.map(p => [String(p.id), p]));
    const availabilityCovered = players.filter(p => typeof p.avail === 'string' && p.avail.length > 0).length;
    const injuryFlags = players.filter(p => p && p.injury).length;
    const flaggedStarterRows = lineupKnown ? lineup.filter(s => s && s.injury && (!s.id || String(s.id) !== '0')) : null;
    const flaggedStarterPriced = flaggedStarterRows ? flaggedStarterRows.map(s => pricedById.get(String(s.id))).filter(Boolean) : null;
    const flaggedStarterValue = flaggedStarterRows ? (flaggedStarterPriced.length ? flaggedStarterPriced.reduce((n, p) => n + val(p), 0) : null) : null;
    const flaggedStarterUnpriced = flaggedStarterRows ? flaggedStarterRows.length - flaggedStarterPriced.length : null;
    const flaggedBench = bench ? bench.filter(p => p && p.injury).length : null;
    const starterPricedCount = lineupKnown ? priced.filter(p => starterIds.has(String(p.id))).length : null;
    const benchPricedCount = bench ? bench.length : null;
    const benchTop = bench && bench.length ? { name: bench[0].name || 'Player', pos: bench[0].pos || '', value: val(bench[0]) } : null;
    return { ...base, status: 'ok', teamName: team.teamName || 'Roster', playerValue, pickValue, totalValue,
      pickSharePct: finite(totalValue) && totalValue > 0 ? 100 * pickValue / totalValue : null,
      top3SharePct: playerValue > 0 ? 100 * top3Value / playerValue : null,
      benchSharePct, weightedAge, positions, pricedPlayers: priced.length, totalPlayers: players.length, agedPlayers: aged.length,
      pricedPicks: picksKnown ? pricedPicks.length : null, pickCount: picksKnown ? picks.length : null, pricingComplete,
      availabilityCovered, injuryFlags, flaggedStarters: flaggedStarterRows ? flaggedStarterRows.length : null,
      flaggedStarterValue, flaggedStarterUnpriced, flaggedBench, starterPricedCount, benchPricedCount, benchTop,
      leagueSeason: league?.season || null };
  }
  function renderConstructionProfileHtml(c) {
    if (!c || c.status === 'unavailable') return '<section class="vault-panel" data-construction-profile="unavailable"><h2 class="vault-panel-heading" style="display:block"><span class="vault-kicker">ROSTER CONSTRUCTION</span><br>Construction profile</h2><p class="vault-meta mt-2">' + esc(c?.reason || 'Roster data unavailable.') + '</p></section>';
    const n = v => finite(v) ? (Math.abs(v) >= 1000 ? Math.round(v).toLocaleString('en-US') : (+v).toFixed(1)) : '—';
    const p = v => finite(v) ? (+v).toFixed(1) + '%' : '—';
    const tile = (label, value, note) => '<div style="min-width:0;padding:11px 12px;border:1px solid var(--line);border-radius:10px;background:rgba(0,0,0,.14)"><div class="text-[11px] text-zinc-400">' + esc(label) + '</div><div class="text-[20px] font-semibold mt-1" style="font-variant-numeric:tabular-nums">' + esc(value) + '</div><div class="text-[11px] text-zinc-400 mt-1">' + esc(note) + '</div></div>';
    const rows = c.positions.map(x => '<tr><td data-label="Position">' + esc(x.pos) + '</td><td class="value" data-label="Priced players">' + esc(String(x.count)) + '</td><td class="value" data-label="Player value">' + esc(n(x.value)) + '</td><td class="value" data-label="Share of player value">' + esc(p(x.sharePct)) + '</td></tr>').join('');
    return '<section class="vault-panel" data-construction-profile="ok" aria-label="Roster construction profile"><div class="vault-panel-heading"><div><div class="vault-kicker">ROSTER CONSTRUCTION</div><h2>Construction profile</h2></div></div>' +
      '<p class="vault-meta mt-2">Priced players only: ' + esc(String(c.pricedPlayers)) + ' of ' + esc(String(c.totalPlayers)) + ' players and ' + esc(String(c.pricedPicks)) + ' of ' + esc(String(c.pickCount)) + ' picks have modeled values. Missing prices are excluded, not counted as zero. Availability/status coverage: ' + esc(String(c.availabilityCovered ?? 0)) + ' of ' + esc(String(c.totalPlayers)) + ' players; missing status stays unknown.</p>' +
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:9px;margin-top:12px">' +
      tile('Player value', n(c.playerValue), 'Priced roster assets') + tile('Draft capital share', p(c.pickSharePct), n(c.pickValue) + ' modeled pick value') +
      tile('Top-3 concentration', p(c.top3SharePct), 'Share of player value in top 3') + tile('Starter/bench split', c.benchSharePct == null ? '—' : p(100 - c.benchSharePct) + ' starters', c.benchSharePct == null ? 'Lineup unavailable' : p(c.benchSharePct) + ' of player value on bench') +
      tile('Value-weighted age', c.weightedAge == null ? '—' : c.weightedAge.toFixed(1), 'Priced players with age') +
      tile('Injury-flagged starters', c.flaggedStarters == null ? '—' : String(c.flaggedStarters), c.flaggedStarters == null ? 'Lineup unavailable' : c.flaggedStarters === 0 ? 'No injury-flagged projected starters' : (c.flaggedStarterValue == null ? 'Starter value unavailable' : n(c.flaggedStarterValue) + ' market value flagged' + (c.flaggedStarterUnpriced ? ' · ' + c.flaggedStarterUnpriced + ' unpriced' : ''))) +
      tile('Bench-only priced assets', c.benchPricedCount == null ? '—' : String(c.benchPricedCount), c.benchTop ? c.benchTop.name + ' · ' + n(c.benchTop.value) : 'No priced bench assets') + '</div>' +
      '<div class="vault-table-wrap mt-3" tabindex="0" role="region" aria-label="Position value shares table. Scroll sideways to see all columns."><table class="vault-table" aria-label="Position value shares"><thead><tr><th>Position</th><th class="value">Priced</th><th class="value">Value</th><th class="value">Share</th></tr></thead><tbody>' + (rows || '<tr><td colspan="4" class="muted">No positive player prices available.</td></tr>') + '</tbody></table></div>' +
      '<p class="vault-scroll-hint" hidden>Scroll sideways to see all columns →</p>' +
      '<p class="vault-meta mt-2">Descriptive construction measures from the current priced roster. They are not a projection, a grade, or a recommendation.</p></section>';
  }
  // Show the table's sideways-scroll cue only when the wrapper really overflows.
  function syncScrollRegions(root) {
    const scope = root && root.querySelectorAll ? root : (typeof document !== 'undefined' ? document : null);
    if (!scope) return;
    scope.querySelectorAll('.vault-table-wrap').forEach(wrap => {
      const hint = wrap.nextElementSibling;
      if (!hint || !hint.classList || !hint.classList.contains('vault-scroll-hint')) return;
      hint.hidden = !(wrap.scrollWidth > wrap.clientWidth + 2);
    });
  }

  /* ---------- Actionable roster brief (calculated, not predictive) ----------
     Uses only loaded roster/projection/market/pick fields and the existing
     legal lineup. It explains measured weaknesses, expendable bench value and
     draft options. It does not create a new projection or predictive model. */
  function advisorBrief(team, opts = {}) {
    const unavailable = reason => ({
      status: 'unavailable', teamName: team?.teamName || 'Roster', actionItems: [], weaknesses: [], strengths: [], expendable: [], draft: null, strategy: null,
      summary: reason || 'Roster data unavailable.', method: 'No calculation possible without roster data.', limitations: ['Missing roster evidence stays unknown.']
    });
    if (!team || !Array.isArray(team.plist) || !team.plist.length) return unavailable('Roster player list unavailable.');
    const lineup = Array.isArray(team.lineup) ? team.lineup : [];
    if (!lineup.length) return unavailable('Legal starting lineup unavailable; bench and opportunity-cost calculations need the current optimal lineup.');
    const starterIds = new Set(lineup.filter(s => s && s.id != null && String(s.id).trim() !== '' && (!s.id || String(s.id) !== '0')).map(s => String(s.id)));
    const skill = new Set(['QB', 'RB', 'WR', 'TE']);
    const weaknesses = [], strengths = [];
    let unknownVorp = 0, missingProjections = 0;
    for (const s of lineup) {
      if (!s) continue;
      if (!s.id || String(s.id) === '0') { weaknesses.push({ type: 'empty-slot', slot: s.slot || 'Slot', text: 'Empty ' + (s.slot || 'starting') + ' slot in the projected optimal lineup.' }); continue; }
      if (!skill.has(s.pos)) continue;
      if (s.projected === false || !finite(s.ppg)) missingProjections++;
      if (!finite(s.vorp)) { unknownVorp++; continue; }
      if (s.vorp <= 0) {
        const level = finite(s.ppg) && finite(s.vorp) ? s.ppg - s.vorp : null;
        weaknesses.push({ type: 'below-replacement', slot: s.slot || 'Slot', id: String(s.id), name: s.name || 'Player', pos: s.pos, vorp: s.vorp, ppg: finite(s.ppg) ? s.ppg : null, text: (s.slot || 'Slot') + ': ' + (s.name || 'Player') + ' (' + s.pos + ') projects ' + (finite(s.ppg) ? s.ppg.toFixed(1) : '—') + ' PPG' + (level != null ? ', ' + Math.abs(s.vorp).toFixed(1) + ' below replacement (' + level.toFixed(1) + ' PPG)' : ', at or below replacement') + '.' });
      } else if (s.vorp > 0) {
        strengths.push({ slot: s.slot || 'Slot', id: String(s.id), name: s.name || 'Player', pos: s.pos, vorp: s.vorp, text: (s.slot || 'Slot') + ': ' + (s.name || 'Player') + ' (' + s.pos + ') is +' + s.vorp.toFixed(1) + ' PPG over replacement.' });
      }
    }
    weaknesses.sort((a, b) => (a.vorp ?? -999) - (b.vorp ?? -999));
    strengths.sort((a, b) => (b.vorp ?? 0) - (a.vorp ?? 0));
    const bench = team.plist.filter(p => p && !starterIds.has(String(p.id)) && finite(p.value) && p.value > 0)
      .sort((a, b) => b.value - a.value);
    const benchValue = bench.reduce((n, p) => n + p.value, 0);
    const totalValue = finite(team.total) ? team.total : null;
    const benchSharePct = totalValue && totalValue > 0 ? 100 * benchValue / totalValue : null;
    const startable = team.startable && typeof team.startable === 'object' ? team.startable : null;
    const posCount = team.posCount && typeof team.posCount === 'object' ? team.posCount : null;
    const expendable = bench.slice(0, 5).map(p => {
      const key = String(p.pos || '').toLowerCase();
      const surplus = !!(startable && posCount && finite(startable[key]) && finite(posCount[key]) && posCount[key] > startable[key]);
      return { id: p.id != null ? String(p.id) : null, name: p.name || 'Player', pos: p.pos || '', value: p.value, ppg: finite(p.ppg) ? p.ppg : null, age: finite(p.age) ? p.age : null, vorp: finite(p.vorp) ? p.vorp : null, surplus, text: (p.name || 'Player') + ' (' + (p.pos || '?') + ', ' + p.value.toLocaleString('en-US') + ' market value)' + (surplus ? ' · position has surplus bodies' : '') };
    });
    // Every owned pick is a tradable asset. Unpriced picks stay in the count and
    // make the modeled pick-value budget unavailable instead of silently dropping
    // to a smaller "priced picks only" package.
    const allPicks = Array.isArray(team.picks) ? team.picks.filter(Boolean) : [];
    const picks = allPicks.filter(p => Contracts.positiveNumber(p.value) != null);
    const unpricedPicks = allPicks.length - picks.length;
    const byYear = new Map();
    for (const p of allPicks) { const y = Contracts.seasonOrNull(p.season); if (y == null) continue; if (!byYear.has(y)) byYear.set(y, []); byYear.get(y).push(p); }
    const years = [...byYear.keys()].sort((a, b) => a - b);
    const isFirst = p => Contracts.positiveInteger(p.round) === 1;
    const firsts = allPicks.filter(isFirst);
    const picksValue = allPicks.length === 0 ? 0 : (unpricedPicks ? null : picks.reduce((n, p) => n + Contracts.positiveNumber(p.value), 0));
    const draft = allPicks.length ? {
      count: allPicks.length, pricedCount: picks.length, unpriced: unpricedPicks, firsts: firsts.length, value: picksValue,
      years: years.map(y => ({ year: y, count: byYear.get(y).length, firsts: byYear.get(y).filter(isFirst).length })),
      best: picks.slice().sort((a, b) => Contracts.positiveNumber(b.value) - Contracts.positiveNumber(a.value)).slice(0, 3).map(p => ({ season: p.season, round: p.round, value: Contracts.positiveNumber(p.value), text: p.season + ' R' + p.round + ' · ' + Contracts.positiveNumber(p.value).toLocaleString('en-US') + ' market value' }))
    } : { count: 0, pricedCount: 0, unpriced: 0, firsts: 0, value: 0, years: [], best: [] };
    let profile = null;
    try { profile = root.Vault && typeof root.Vault.strategicProfile === 'function' ? root.Vault.strategicProfile(team) : null; } catch (e) { profile = null; }
    if (opts.mode && profile) profile = { ...profile, mode: opts.mode };
    const strategy = profile ? { mode: profile.mode || null, description: profile.description || null, out: !!profile.out, windowStart: profile.windowStart ?? null, windowEnd: profile.windowEnd ?? null } : null;
    // Historical evidence is optional and only used when the caller already
    // loaded it. Current roster evidence is never silently replaced by it.
    let historical = null;
    {
      const bits = [];
      const h = opts.history && Array.isArray(opts.history.seasons) ? opts.history.seasons[0] : null;
      const q = h && h.quality ? h.quality : null;
      const evo = h && h.evolution ? h.evolution : null;
      const m = opts.metrics || null;
      if (q && q.counts) bits.push('Weekly roster evidence: ' + q.counts.verified + ' verified, ' + q.counts.partial + ' partial, ' + q.counts.disputed + ' disputed, ' + q.counts.unavailable + ' unavailable weeks (' + q.historyStatus + ').');
      if (evo) {
        if (evo.valueChange != null) bits.push('Verified player market value changed by ' + (evo.valueChange >= 0 ? '+' : '') + evo.valueChange.toFixed(0) + ' from week ' + evo.overlap.firstWeek + ' to week ' + evo.overlap.lastWeek + '; this combines market movement and roster moves.');
        if (evo.overlap) bits.push('Roster turnover at the verified boundaries: ' + evo.overlap.retained.length + ' kept, ' + evo.overlap.added.length + ' added, ' + evo.overlap.removed.length + ' removed.');
      }
      let lineupEfficiencyPct = null, luck = null;
      if (m) {
        if (m.lineup && m.lineup.efficiencyPct != null) { lineupEfficiencyPct = m.lineup.efficiencyPct; bits.push('Full-season legal lineup efficiency: ' + m.lineup.efficiencyPct.toFixed(1) + '% (' + m.lineup.weeks + ' weeks).'); }
        if (finite(m.luck)) { luck = m.luck; bits.push('Schedule luck: ' + (m.luck >= 0 ? '+' : '') + m.luck.toFixed(2) + ' wins versus all-play/median expectation across ' + m.weeksCovered + ' weeks.'); }
      }
      const ownership = Array.isArray(team.ownershipHistory) ? team.ownershipHistory : [];
      if (ownership.length) {
        const years = ownership.map(x => Contracts.seasonOrNull(x?.year ?? x?.season)).filter(y => y != null).sort((a, b) => a - b);
        const primaries = new Set(ownership.map(x => x?.primary).filter(v => v != null && String(v).trim() !== '').map(String));
        bits.push('Franchise history: ' + ownership.length + ' observed roster-season' + (ownership.length === 1 ? '' : 's') + (years.length ? ' (' + years[0] + '–' + years[years.length - 1] + ')' : '') + ' and ' + primaries.size + ' distinct primary account' + (primaries.size === 1 ? '' : 's') + '.');
      }
      const draftReport = Array.isArray(team.draftReport) ? team.draftReport : [];
      if (draftReport.length) {
        const covered = draftReport.filter(d => finite(d?.starts));
        const starts = covered.reduce((n, d) => n + d.starts, 0);
        bits.push('Draft report: ' + draftReport.length + ' drafted player row' + (draftReport.length === 1 ? '' : 's') + (covered.length ? ', ' + starts + ' verified starter starts on the selecting franchise' : ', starts not yet verified') + '.');
      }
      if (bits.length) historical = { summary: bits.join(' '), bits, lineupEfficiencyPct, luck };
    }
    const weaknessGain = weaknesses.reduce((n, w) => n + (finite(w.vorp) && w.vorp < 0 ? -w.vorp : 0), 0);
    const starterRows = lineup.filter(s => s && s.id && String(s.id) !== '0' && skill.has(s.pos));
    const missingStarterProjections = starterRows.filter(s => s.projected === false || !finite(s.ppg)).length;
    const currentStarterPpg = starterRows.length && missingStarterProjections ? null : starterRows.reduce((n, s) => n + (finite(s.ppg) ? s.ppg : 0), 0);
    const emptySlots = weaknesses.filter(w => w.type === 'empty-slot').length;
    const doNothing = {
      legalLineupPpg: currentStarterPpg,
      weakSlotCount: weaknesses.length, emptySlotCount: emptySlots, shortfallPpg: weaknessGain,
      benchValue, draftValue: picksValue,
      note: 'Doing nothing keeps the current legal projected lineup and all players and picks. It costs no market value or draft capital, and it leaves weak or empty projected starting slots unresolved.',
      accounting: 'Only filled skill slots with a saved projection are summed. Empty slots contribute zero, not an assumed replacement player.'
    };
    const tradeTargets = weaknesses.slice(0, 5).map(w => {
      const replacementPpg = w.type === 'below-replacement' && finite(w.ppg) && finite(w.vorp) ? w.ppg - w.vorp : null;
      const shortfallPpg = w.type === 'below-replacement' && finite(w.vorp) ? -w.vorp : null;
      return {
        slot: w.slot, name: w.name || null, type: w.type,
        currentPpg: finite(w.ppg) ? w.ppg : null, replacementPpg, shortfallPpg,
        benchBudgetValue: benchValue, draftBudgetValue: picksValue,
        action: w.type === 'empty-slot'
          ? 'Fill ' + w.slot + ' with a legal starter. Compare his projected PPG with the current best legal option; pay only if he enters the projected lineup.'
          : 'Replace ' + (w.name || 'current starter') + ' at ' + w.slot + ': currently ' + (finite(w.ppg) ? w.ppg.toFixed(1) : '—') + ' PPG' + (shortfallPpg != null ? ', ' + shortfallPpg.toFixed(1) + ' below replacement (' + replacementPpg.toFixed(1) + ' PPG).' : ', below replacement.') + ' Target an upgrade that beats this level in the legal lineup; do nothing leaves this shortfall.'
      };
    });
    const actionItems = [];
    if (unknownVorp > 0) actionItems.push('Replacement evidence is unavailable for ' + unknownVorp + ' filled projected starting slot' + (unknownVorp === 1 ? '' : 's') + '; this brief cannot confirm whether those slots are below replacement.');
    if (missingProjections > 0) actionItems.push('Saved projections are missing for ' + missingProjections + ' starting slot' + (missingProjections === 1 ? '' : 's') + '; the current lineup total is unavailable rather than counted as zero.');
    if (weaknesses.length) {
      const names = weaknesses.slice(0, 3).map(w => w.slot + (w.name ? ' (' + w.name + ')' : ''));
      actionItems.push('Upgrade the weakest projected starting slot' + (weaknesses.length === 1 ? '' : 's') + ': ' + names.join(', ') + '.' + (weaknessGain > 0 ? ' Current shortfall is ' + weaknessGain.toFixed(1) + ' projected PPG below replacement across those slots.' : ''));
    } else if (!unknownVorp && !missingProjections && lineup.length) {
      actionItems.push('No projected starting slot is below replacement. Keep the starting core and protect depth.');
    }
    const lineupText = currentStarterPpg == null ? 'an unavailable projected starter PPG total (missing projection or replacement evidence)' : currentStarterPpg.toFixed(1) + ' starter PPG from filled projected skill slots';
    actionItems.push('Compare with doing nothing: retaining this legal lineup projects ' + lineupText + '; it costs no players, market value or picks' + (weaknesses.length ? ', but leaves ' + weaknesses.length + ' weak or empty starting slot' + (weaknesses.length === 1 ? '' : 's') + ' and ' + weaknessGain.toFixed(1) + ' projected PPG below replacement unresolved.' : unknownVorp || missingProjections ? ', while unknown replacement or projection evidence keeps part of the lineup unresolved.' : ' and has no below-replacement starting slot.'));
    if (tradeTargets.length) actionItems.push('First trade target: ' + tradeTargets[0].slot + ' — ' + tradeTargets[0].action + ' Budget evidence: expendable bench ' + benchValue.toLocaleString('en-US') + ', tradable picks ' + (picksValue == null ? 'unavailable (' + allPicks.length + ' owned, ' + unpricedPicks + ' unpriced)' : picksValue.toLocaleString('en-US')) + ' (budget options, not required spend).');
    else actionItems.push('Trade guardrail: only pay market value or picks when the incoming player enters the legal lineup or improves usable depth; otherwise doing nothing is the lower-cost choice.');
    if (bench.length) {
      actionItems.push('Expendable bench value: ' + benchValue.toLocaleString('en-US') + (benchSharePct == null ? '' : ' (' + benchSharePct.toFixed(1) + '% of player market value)') + ' sits outside the current optimal lineup. The top chip is ' + expendable[0].name + ' (' + expendable[0].value.toLocaleString('en-US') + '); moving him does not reduce the projected starting lineup.');
    } else {
      actionItems.push('No bench player has positive market value outside the projected lineup; depth upgrades must come from picks or a starter reshuffle.');
    }
    if (allPicks.length) {
      actionItems.push('Draft capital: ' + draft.firsts + ' first-round pick' + (draft.firsts === 1 ? '' : 's') + ' and ' + draft.count + ' total tradable pick' + (draft.count === 1 ? '' : 's') + (years.length ? ' across ' + years.join(', ') : '') + (unpricedPicks ? ' (' + unpricedPicks + ' unpriced; pick-value budget unavailable)' : '') + '. Use pick capital on the weak starting slot' + (weaknesses.length ? 's above' : 's only if it upgrades the lineup') + '; check the player added to the lineup before paying a first.');
    } else {
      actionItems.push('No tradable picks are loaded. Fill weak slots with bench assets or later-round rights, or hold the current lineup.');
    }
    if (strategy && strategy.description) actionItems.push('Window: ' + strategy.description);
    if (historical && historical.lineupEfficiencyPct != null && historical.lineupEfficiencyPct < 95) actionItems.push('Historical legal lineup efficiency was ' + historical.lineupEfficiencyPct.toFixed(1) + '%. Check weekly start/sit decisions; a stronger projected lineup alone does not close a lineup-management gap.');
    if (historical && historical.luck != null) actionItems.push('Schedule luck was ' + (historical.luck >= 0 ? '+' : '') + historical.luck.toFixed(2) + ' wins versus expected. Treat record-based buy/sell urgency separately from roster quality.');
    const weaknessText = weaknesses.length ? weaknesses.length + ' weak or empty projected starting slot' + (weaknesses.length === 1 ? '' : 's') : 'No projected starting slot below replacement';
    const evidenceText = unknownVorp > 0 ? 'Replacement evidence unavailable for ' + unknownVorp + ' projected starting slot' + (unknownVorp === 1 ? '' : 's')
      : missingProjections > 0 ? 'Projected starter points unavailable for ' + missingProjections + ' slot' + (missingProjections === 1 ? '' : 's') : '';
    const summary = (evidenceText ? evidenceText + (weaknesses.length ? ' · ' + weaknessText.charAt(0).toLowerCase() + weaknessText.slice(1) : '') : weaknessText)
      + ' · ' + bench.length + ' positive-value bench asset' + (bench.length === 1 ? '' : 's') + ' · ' + draft.count + ' tradable pick' + (draft.count === 1 ? '' : 's') + '.';
    return {
      status: 'actionable', teamName: team.teamName || 'Roster', summary,
      weaknesses: weaknesses.slice(0, 5), strengths: strengths.slice(0, 3),
      expendable, benchValue, benchSharePct, opportunityCost: benchValue,
      doNothing, tradeTargets, unknownVorp, missingProjections,
      draft, strategy, historical, actionItems,
      record: team.record ? { wins: numeric(team.record.wins), losses: numeric(team.record.losses), ties: numeric(team.record.ties) } : null,
      method: 'Calculated from the current roster, existing projected PPG, legal starting slots, current market values and loaded pick inventory. No prospective model is fitted or promoted.',
      limitations: [
        'Projected PPG is the existing saved projection, not a new forecast. Missing projections stay zero or unknown and never prove a player is worthless.',
        'Bench market value is trade-chip pricing, not expected lineup production. Removing one bench player leaves the projected optimal lineup unchanged only if he is outside it.',
        'Draft pick values use the existing pick market. Future rookie outcomes and lineup outcomes are unknown.',
        'This brief is a calculation of current evidence, not a validated predictive recommendation.'
      ]
    };
  }
  function renderAdvisorBriefHtml(brief, opts = {}) {
    if (!brief) return '';
    if (brief.status !== 'actionable') return '<details class="mt-2 rounded-lg border border-white/10 p-2 text-[11px] text-zinc-400" data-advisor-brief="unavailable"><summary class="cursor-pointer text-[12px] text-zinc-300">' + esc(opts.title || 'Actionable roster read') + '</summary><p class="mt-1">' + esc(brief.summary || 'Roster evidence unavailable.') + '</p></details>';
    const item = x => '<li class="leading-snug">' + esc(x) + '</li>';
    const weak = brief.weaknesses.length ? '<details class="mt-1"><summary class="cursor-pointer">Weak projected slots (' + brief.weaknesses.length + ')</summary><ul class="list-disc pl-4 mt-1 space-y-0.5">' + brief.weaknesses.map(w => item(w.text)).join('') + '</ul></details>' : '';
    const bench = brief.expendable.length ? '<details class="mt-1"><summary class="cursor-pointer">Expendable bench assets (' + brief.expendable.length + ')</summary><ul class="list-disc pl-4 mt-1 space-y-0.5">' + brief.expendable.map(p => item(p.text + (finite(p.ppg) ? ' · ' + p.ppg.toFixed(1) + ' projected PPG' : ''))).join('') + '</ul></details>' : '';
    const picks = brief.draft && brief.draft.count ? '<details class="mt-1"><summary class="cursor-pointer">Draft capital (' + brief.draft.count + ' picks, ' + brief.draft.firsts + ' firsts)</summary><ul class="list-disc pl-4 mt-1 space-y-0.5">' + brief.draft.years.map(y => item(y.year + ' · ' + y.count + ' pick' + (y.count === 1 ? '' : 's') + ' · ' + y.firsts + ' first' + (y.firsts === 1 ? '' : 's'))).join('') + (brief.draft.best.length ? '<li>Top values: ' + esc(brief.draft.best.map(p => p.text).join(' · ')) + '</li>' : '') + '</ul></details>' : '';
    const dn = brief.doNothing ? '<p class="text-[11px] text-zinc-300 mt-1.5" data-do-nothing="1"><strong>Doing nothing:</strong> legal lineup ' + (finite(brief.doNothing.legalLineupPpg) ? brief.doNothing.legalLineupPpg.toFixed(1) + ' projected starter PPG' : 'unavailable') + ' · ' + brief.doNothing.weakSlotCount + ' weak/empty starting slot' + (brief.doNothing.weakSlotCount === 1 ? '' : 's') + ' · shortfall ' + (finite(brief.doNothing.shortfallPpg) ? brief.doNothing.shortfallPpg.toFixed(1) + ' PPG' : 'shortfall unavailable') + ' · bench budget ' + (Contracts.nonNegativeNumber(brief.doNothing.benchValue) == null ? 'unavailable' : Contracts.nonNegativeNumber(brief.doNothing.benchValue).toLocaleString('en-US')) + ' · pick budget ' + (Contracts.nonNegativeNumber(brief.doNothing.draftValue) == null ? 'unavailable' : Contracts.nonNegativeNumber(brief.doNothing.draftValue).toLocaleString('en-US')) + '. Costs no players or picks; weaknesses remain.</p>' : '';
    const targets = brief.tradeTargets && brief.tradeTargets.length ? '<details class="mt-1"><summary class="cursor-pointer">Trade targets vs doing nothing (' + brief.tradeTargets.length + ')</summary><ul class="list-disc pl-4 mt-1 space-y-0.5">' + brief.tradeTargets.map(t => item(t.slot + ' · ' + t.action)).join('') + '</ul></details>' : '';
    return '<details class="mt-2 rounded-lg border border-white/10 p-2 text-[12px] text-zinc-200" data-advisor-brief="' + esc(brief.status) + '"' + (opts.open ? ' open' : '') + '><summary class="cursor-pointer text-[12px] text-zinc-100">' + esc(opts.title || (brief.teamName + ' · actionable roster read')) + '</summary>' +
      '<p class="text-[11px] text-zinc-400 mt-1">' + esc(brief.summary) + '</p>' + dn +
      (brief.historical && brief.historical.summary ? '<p class="text-[10px] text-zinc-400 mt-1.5" data-advisor-history="1">' + esc(brief.historical.summary) + '</p>' : '') +
      '<ul class="list-disc pl-4 mt-1.5 space-y-1">' + brief.actionItems.map(item).join('') + '</ul>' + weak + bench + picks + targets +
      '<p class="text-[10px] text-zinc-500 mt-1.5">' + esc(brief.method) + '</p></details>';
  }

  /* ---------- Proposed trade vs doing nothing (Vault 4.2) ----------
     Uses the existing counterfactual rosters (before = doing nothing, after =
     proposed trade), existing legal-lineup/depth/pick deltas and the existing
     verdict level. It never changes official grading weights or scores. */
  function tradeActionBrief(analysis, side = 'A', opts = {}) {
    const unavailable = reason => ({ status: 'unavailable', side, teamName: opts.teamName || null, reason, guardrails: [reason] });
    const bef = analysis?.before?.[side], aft = analysis?.after?.[side], res = analysis?.[side === 'A' ? 'resA' : 'resB'];
    if (!bef || !aft) return unavailable('Before/after rosters are unavailable; cannot compare with doing nothing.');
    const finite = v => typeof v === 'number' && Number.isFinite(v);
    const round = (v, d = 2) => finite(v) ? Math.round(v * 10 ** d) / 10 ** d : null;
    const sumVals = list => list.length && list.every(a => a && Contracts.positiveNumber(a.value) != null) ? list.reduce((n, a) => n + Contracts.positiveNumber(a.value), 0) : null;
    const lineupDelta = finite(bef.opt) && finite(aft.opt) ? aft.opt - bef.opt : null;
    const depthDelta = finite(res?.dDepth) ? res.dDepth : (finite(res?.depth?.perWeek) ? res.depth.perWeek : null);
    // If the analysis explicitly returned an unknown dPicks, keep it unknown.
    // Fall back to listed player values only when the field was not supplied.
    const hasResDPicks = res != null && Object.prototype.hasOwnProperty.call(res, 'dPicks') && res.dPicks !== undefined;
    const picksDelta = finite(res?.dPicks) ? res.dPicks : (hasResDPicks ? null : (finite(bef.picksValue) && finite(aft.picksValue) ? aft.picksValue - bef.picksValue : null));
    const playerValueDelta = finite(bef.total) && finite(aft.total) ? aft.total - bef.total : null;
    const give = Array.isArray(opts.give) ? opts.give : [], get = Array.isArray(opts.get) ? opts.get : [];
    const outgoingValue = sumVals(give), incomingValue = sumVals(get);
    const packageProvided = give.length > 0 || get.length > 0;
    const hasTypedPick = [...give, ...get].some(a => a && a.type === 'pick');
    const grossPicks = (list, isSpent) => {
      const picks = list.filter(a => a && a.type === 'pick');
      if (!packageProvided) return { status: 'unavailable', count: null, pricedCount: null, unpricedCount: null, pricedValue: null, value: null, complete: false };
      if (!picks.length) {
        // Untyped package placeholders cannot distinguish gross sent from gross
        // received. An empty side or a side whose assets are all typed non-picks
        // is a known zero.
        const allTyped = list.every(a => a && typeof a.type === 'string' && a.type.length > 0);
        if (list.length && !allTyped) return { status: 'unavailable', count: null, pricedCount: null, unpricedCount: null, pricedValue: null, value: null, complete: false };
        return { status: 'zero', count: 0, pricedCount: 0, unpricedCount: 0, pricedValue: 0, value: 0, complete: true };
      }
      let sum = 0, priced = 0, unpriced = 0;
      for (const p of picks) { const v = Contracts.positiveNumber(p.value); if (v != null) { sum += v; priced++; } else unpriced++; }
      return { status: unpriced ? 'partial' : 'known', count: picks.length, pricedCount: priced, unpricedCount: unpriced, pricedValue: priced ? sum : null, value: unpriced ? null : sum, complete: unpriced === 0 };
    };
    const grossSpent = grossPicks(give, true), grossReceived = grossPicks(get, false);
    const grossPricedDifference = grossSpent.complete && grossReceived.complete ? grossReceived.value - grossSpent.value : null;
    // Authoritative net change comes only from the analysis picksDelta. Missing
    // picksDelta stays unknown; gross package sums are reported separately and
    // never substituted for the missing analysis result.
    const netDraftChange = finite(picksDelta) ? picksDelta : null;
    const netDraftSource = finite(picksDelta) ? 'analysis-picksDelta' : 'unknown';
    const totalMarketDelta = finite(playerValueDelta) && finite(picksDelta) ? playerValueDelta + picksDelta : null;
    const ageDelta = finite(res?.dAge) ? res.dAge : null;
    const vorpDelta = finite(res?.dVorp) ? res.dVorp : null;
    const imp = opts.improvement || null, level = imp?.level || null, mode = imp?.mode || res?.mode || null;
    const brief = opts.brief || null, weakSlots = Array.isArray(brief?.weaknesses) ? brief.weaknesses.slice(0, 5) : [];
    const lineupGain = finite(lineupDelta) && lineupDelta >= 0.25, lineupLoss = finite(lineupDelta) && lineupDelta <= -0.25;
    const depthGain = finite(depthDelta) && depthDelta >= 0.25, depthLoss = finite(depthDelta) && depthDelta <= -0.25;
    const draftGain = finite(netDraftChange) && netDraftChange >= 250, draftLoss = finite(netDraftChange) && netDraftChange <= -250;
    const youthGain = finite(ageDelta) && ageDelta <= -0.5;
    const pickMovementText = finite(netDraftChange) ? Math.round(Math.abs(netDraftChange)).toLocaleString('en-US') : null;
    let decision, reason;
    if (level === 'bad') {
      decision = 'decline';
      reason = 'The existing verdict reads bad for this team; doing nothing avoids it.' + (lineupLoss ? ' Doing nothing also projects ' + Math.abs(lineupDelta).toFixed(1) + ' more legal-lineup points per week.' : '');
    } else if (mode === 'rebuild' && (draftGain || youthGain)) {
      // Objective-aware: a rebuilding roster may deliberately trade current
      // production for future assets. Evaluate that timeline trade-off before
      // the generic lineup-loss decline branch, and never treat the sacrifice
      // alone as a reason to decline.
      const gains = [];
      if (draftGain) gains.push('+' + pickMovementText + ' net pick value');
      if (youthGain) gains.push(Math.abs(ageDelta).toFixed(2) + ' years younger');
      const cost = lineupLoss ? Math.abs(lineupDelta).toFixed(1) + ' fewer legal-lineup points per week' : depthLoss ? 'lower usable depth' : 'no immediate legal-lineup gain';
      decision = level === 'good' ? 'pursue' : 'conditional';
      reason = 'Rebuilding objective: this roster can accept ' + cost + ' in exchange for future asset growth (' + gains.join(', ') + '). Confirm the return is sufficient for the production sacrificed; the immediate lineup loss is not penalized by itself.';
    } else if (lineupLoss && !depthGain) {
      decision = 'decline';
      reason = 'Doing nothing projects ' + Math.abs(lineupDelta).toFixed(1) + ' more legal-lineup points per week' + (depthLoss ? ' and better usable depth' : '') + '. ' + (mode === 'rebuild' ? 'This rebuilding offer does not add net pick value or youth to justify sacrificing immediate production.' : 'The trade does not beat the unchanged roster on the starting lineup.');
    } else if (lineupGain || depthGain) {
      const gains = [];
      if (lineupGain) gains.push('+' + lineupDelta.toFixed(1) + ' legal-lineup PPG');
      if (depthGain) gains.push('+' + depthDelta.toFixed(1) + ' depth PPG/week');
      decision = level === 'good' ? 'pursue' : 'conditional';
      reason = 'Beats doing nothing on ' + gains.join(' and ') + '.' + (draftLoss ? ' It also spends ' + pickMovementText + ' in pick value; confirm the lineup upgrade is worth that draft capital.' : '') + (weakSlots.length ? ' It still needs the incoming player to enter a weak starting slot (' + weakSlots.slice(0, 2).map(w => w.slot + (w.name ? ' · ' + w.name : '')).join(', ') + ').' : ' Check that the added production enters the legal lineup.');
    } else if (mode === 'contend' && lineupLoss) {
      decision = 'decline';
      reason = 'A contender cannot beat doing nothing if the legal lineup loses ' + Math.abs(lineupDelta).toFixed(1) + ' projected points per week.';
    } else {
      decision = 'no-clear-lineup-gain';
      reason = 'The legal lineup and depth are materially unchanged versus doing nothing. Trade only if it addresses a named weak starting slot or converts expendable bench/picks into a legal starter upgrade.';
    }
    const weakText = weakSlots.length
      ? weakSlots.map(w => w.slot + (w.name ? ' (' + w.name + ')' : '') + (finite(w.vorp) && w.vorp < 0 ? ' ' + w.vorp.toFixed(1) + ' VORP' : w.type === 'empty-slot' ? ' empty' : '')).join(', ')
      : 'No below-replacement or empty projected starting slot in the current roster brief.';
    const budgetText = brief?.doNothing
      ? 'Budget options: expendable bench ' + (Contracts.nonNegativeNumber(brief.doNothing.benchValue) == null ? 'unavailable' : Contracts.nonNegativeNumber(brief.doNothing.benchValue).toLocaleString('en-US')) + ', tradable picks ' + (Contracts.nonNegativeNumber(brief.doNothing.draftValue) == null ? 'unavailable' : Contracts.nonNegativeNumber(brief.doNothing.draftValue).toLocaleString('en-US')) + '. These are not required spend.'
      : 'Budget options need the current roster brief; do not add assets that do not enter the legal lineup.';
    const costs = { outgoingValue, incomingValue, netMarketEdge: finite(incomingValue) && finite(outgoingValue) ? incomingValue - outgoingValue : null };
    // Four separate decision layers built from the existing analysis outputs:
    // fair market price, strategic usefulness, expected competitive impact, and
    // long-term investment consequences. Concentration and the retain-vs-spend
    // guardrail add risk context without inventing acceptance probabilities.
    const pricePct = imp && (finite(imp.pricePct) ? imp.pricePct : finite(imp.valuePct) ? imp.valuePct : null);
    const riskSide = list => {
      if (!Array.isArray(list) || !list.length) return { assets: Array.isArray(list) ? list.length : null, total: null, topSharePct: null, pickSharePct: null, missing: Array.isArray(list) ? 0 : null };
      const vals = list.map(a => a ? Contracts.positiveNumber(a.value) : null);
      const missing = vals.filter(v => v == null).length;
      if (missing) return { assets: list.length, total: null, topSharePct: null, pickSharePct: null, missing };
      const total = vals.reduce((n, v) => n + v, 0);
      const top = Math.max(...vals);
      const pickVal = list.reduce((n, a) => n + (a.type === 'pick' ? Contracts.positiveNumber(a.value) : 0), 0);
      return { assets: list.length, total, topSharePct: total > 0 ? 100 * top / total : null, pickSharePct: total > 0 ? 100 * pickVal / total : null, missing: 0 };
    };
    const incomingRisk = riskSide(get), outgoingRisk = riskSide(give);
    const pickBudget = finite(bef.picksValue) && bef.picksValue >= 0 ? bef.picksValue : null;
    // pickSpent is the net analysis spend, not gross outgoing picks. Unknown
    // stays null; valid zero stays zero.
    const pickSpent = finite(picksDelta) ? (picksDelta < 0 ? -picksDelta : 0) : null;
    const pickSpendSharePct = finite(pickSpent) && pickBudget != null && pickBudget > 0 && pickSpent > 0 ? 100 * pickSpent / pickBudget : null;
    const firstsSpent = give.filter(a => a && a.type === 'pick' && Contracts.positiveInteger(a.round) === 1).length;
    const firstsReceived = get.filter(a => a && a.type === 'pick' && Contracts.positiveInteger(a.round) === 1).length;
    const hasLineupOrDepthGain = lineupGain || depthGain;
    const grossSideText = (label, g) => {
      if (g.status === 'unavailable') return label + ' unavailable';
      if (g.count === 0) return label + ' 0 (0 picks)';
      const pieces = [g.count + ' pick' + (g.count === 1 ? '' : 's')];
      if (g.unpricedCount) pieces.push(g.pricedValue != null ? Math.round(g.pricedValue).toLocaleString('en-US') + ' priced subtotal' : 'no priced picks', g.unpricedCount + ' unpriced');
      else pieces.push(Math.round(g.value).toLocaleString('en-US') + ' value');
      return label + ' ' + pieces.join(', ');
    };
    const grossText = grossSideText('gross sent', grossSpent) + '; ' + grossSideText('gross received', grossReceived) + '.';
    let retainText;
    if (pickSpent == null) {
      const parts = ['Net draft-capital change is unavailable because picksDelta is unknown.'];
      if (hasTypedPick) {
        parts.push(grossText);
        if (grossPricedDifference != null) parts.push('Priced typed packages differ by ' + (grossPricedDifference > 0 ? '+' : '') + Math.round(grossPricedDifference).toLocaleString('en-US') + ' gross (not substituted for missing picksDelta).');
      }
      parts.push('Retain the current picks unless a different deal solves a named starting need.');
      retainText = parts.join(' ');
    } else if (pickSpent === 0) {
      if (finite(picksDelta) && picksDelta > 0) {
        retainText = 'Adds ' + Math.round(picksDelta).toLocaleString('en-US') + ' in pick value; retaining the current core and added picks is the baseline.' + (hasTypedPick ? ' ' + grossText : '');
      } else {
        retainText = 'Net draft capital spent is zero' + (hasTypedPick ? ' (' + grossText.replace(/\.$/, '') + ')' : '') + '; retain the current picks unless a different deal solves a named starting need.';
      }
    } else {
      const budgetTxt = pickSpendSharePct == null ? 'share of current pick budget unavailable' : pickSpendSharePct.toFixed(1) + '% of the ' + pickBudget.toFixed(0) + ' current modeled pick budget';
      retainText = 'Spending ' + Math.round(pickSpent).toLocaleString('en-US') + ' in pick value (' + budgetTxt + (firstsSpent ? '; ' + firstsSpent + ' first-round pick' + (firstsSpent === 1 ? '' : 's') : '') + '). ' + (hasLineupOrDepthGain ? 'Justified only if the measured lineup/depth gain enters the legal lineup and beats the retained alternative.' : 'No material legal-lineup or depth gain is measured, so retaining the picks is the lower-cost alternative.') + (hasTypedPick ? ' ' + grossText : '');
    }
    const priceText = finite(pricePct)
      ? (pricePct > 0 ? 'Receives ' + pricePct.toFixed(1) + '% more listed market value than sent.' : pricePct < 0 ? 'Sends ' + Math.abs(pricePct).toFixed(1) + '% more listed market value than receives.' : 'Even listed market value.')
      : (finite(costs.netMarketEdge) ? 'Net listed package edge ' + (costs.netMarketEdge > 0 ? '+' : '') + Math.round(costs.netMarketEdge).toLocaleString('en-US') + '.' : 'Listed market-price edge unavailable.');
    const strategicText = (lineupGain ? '+' + lineupDelta.toFixed(1) + ' legal-lineup PPG' : lineupLoss ? lineupDelta.toFixed(1) + ' legal-lineup PPG' : 'no material legal-lineup change') + (depthGain ? ', +' + depthDelta.toFixed(1) + ' depth PPG/week' : depthLoss ? ', ' + depthDelta.toFixed(1) + ' depth PPG/week' : ', no material depth change') + (weakSlots.length ? '; weak slots checked: ' + weakSlots.map(w => w.slot + (w.name ? ' (' + w.name + ')' : '')).join(', ') + '.' : '; no below-replacement or empty projected starting slot in the brief.');
    const impactBits = [];
    if (finite(imp?.ptsPerWeek)) impactBits.push((imp.ptsPerWeek > 0 ? '+' : '') + imp.ptsPerWeek.toFixed(1) + ' projected points per week in the existing improvement model');
    if (level) impactBits.push('existing verdict ' + level + (mode ? ' in ' + mode + ' mode' : ''));
    if (finite(imp?.vorp)) impactBits.push((imp.vorp > 0 ? '+' : '') + imp.vorp.toFixed(2) + ' VORP');
    const competitiveText = impactBits.length ? impactBits.join('; ') + '.' : 'Existing competitive-impact verdict unavailable; lineup and depth deltas remain descriptive and no win probability is invented.';
    const longTermText = 'Age change ' + (finite(ageDelta) ? (ageDelta > 0 ? '+' : '') + ageDelta.toFixed(2) : 'unavailable') + '; ' + (finite(picksDelta) ? 'pick value ' + (picksDelta > 0 ? '+' : '') + Math.round(picksDelta).toLocaleString('en-US') : 'net pick value unavailable') + '; ' + grossSideText('gross sent', grossSpent) + '; ' + grossSideText('gross received', grossReceived) + '; player market value ' + (finite(playerValueDelta) ? (playerValueDelta > 0 ? '+' : '') + Math.round(playerValueDelta).toLocaleString('en-US') : 'unavailable') + '; total market ' + (finite(totalMarketDelta) ? (totalMarketDelta > 0 ? '+' : '') + Math.round(totalMarketDelta).toLocaleString('en-US') : 'unavailable') + '. Age and future picks are scenario markers, not a career forecast.';
    const riskText = 'Incoming largest-asset share ' + (incomingRisk.topSharePct == null ? 'unavailable' : incomingRisk.topSharePct.toFixed(1) + '%') + ' and pick share ' + (incomingRisk.pickSharePct == null ? 'unavailable' : incomingRisk.pickSharePct.toFixed(1) + '%') + '; outgoing largest-asset share ' + (outgoingRisk.topSharePct == null ? 'unavailable' : outgoingRisk.topSharePct.toFixed(1) + '%') + ' and pick share ' + (outgoingRisk.pickSharePct == null ? 'unavailable' : outgoingRisk.pickSharePct.toFixed(1) + '%') + '.' + ((incomingRisk.missing || outgoingRisk.missing) ? ' Missing prices keep concentration unavailable for the affected side.' : '');
    const layers = {
      fairMarketPrice: { label: 'Fair market price', pct: round(pricePct, 2), netEdge: round(costs.netMarketEdge, 1), summary: priceText },
      strategicUsefulness: { label: 'Strategic usefulness', lineupDelta: round(lineupDelta), depthDelta: round(depthDelta), vorpDelta: round(vorpDelta, 2), summary: strategicText },
      competitiveImpact: { label: 'Expected competitive impact', ptsPerWeek: finite(imp?.ptsPerWeek) ? round(imp.ptsPerWeek, 2) : null, level, mode, summary: competitiveText },
      longTermInvestment: { label: 'Long-term investment consequences', ageDelta: round(ageDelta), picksDelta: round(picksDelta, 1), totalMarketDelta: round(totalMarketDelta, 1), summary: longTermText }
    };
    const risk = { incoming: incomingRisk, outgoing: outgoingRisk, note: 'Concentration is the share of listed package value in the largest asset or in picks. Unpriced assets keep concentration unavailable; it is a descriptive risk measure, not a forecast.' };
    const publicGross = g => ({ status: g.status, count: g.count, pricedCount: g.pricedCount, unpricedCount: g.unpricedCount, pricedValue: round(g.pricedValue, 1), value: round(g.value, 1), complete: g.complete });
    const draftCapital = {
      netChange: round(picksDelta, 1), netChangeSource: netDraftSource, picksDelta: round(picksDelta, 1), picksDeltaStatus: finite(picksDelta) ? 'known' : 'unknown',
      grossSpent: publicGross(grossSpent), grossReceived: publicGross(grossReceived), grossPricedDifference: round(grossPricedDifference, 1),
      note: 'Gross figures use typed pick assets in the supplied packages; unpriced picks keep gross value unavailable. Net change uses analysis picksDelta only; unknown never becomes zero. grossPricedDifference is a separately labelled gross-package diagnostic, not net change.'
    };
    const retainVsSpend = {
      pickBudget, picksDelta: round(picksDelta, 1), pickSpent: round(pickSpent, 1), pickSpendSharePct: round(pickSpendSharePct, 1), firstsSpent, firstsReceived, hasLineupOrDepthGain,
      grossDraftCapitalSpent: grossSpent.status === 'unavailable' ? null : round(grossSpent.value, 1), grossDraftCapitalReceived: grossReceived.status === 'unavailable' ? null : round(grossReceived.value, 1),
      grossSpentStatus: grossSpent.status, grossReceivedStatus: grossReceived.status, grossSpentPickCount: grossSpent.count, grossReceivedPickCount: grossReceived.count,
      unpricedSpentPickCount: grossSpent.unpricedCount, unpricedReceivedPickCount: grossReceived.unpricedCount,
      grossPricedPackageDifference: round(grossPricedDifference, 1),
      netDraftCapitalChange: round(netDraftChange, 1), netDraftCapitalSource: netDraftSource, netDraftCapitalKnown: finite(netDraftChange), text: retainText
    };
    const retainPicksAlternative = finite(pickSpent) && pickSpent > 0;
    const alternatives = [
      { label: 'Retain current roster', detail: 'Doing nothing keeps the current legal lineup and all players; weak or empty starting slots remain unresolved.' },
      ...(retainPicksAlternative ? [{ label: 'Retain the picks', detail: retainText + ' No alternative package is priced here; evaluate any cheaper configuration with the same shared calculator.' }] : [])
    ];
    const doNothing = {
      legalLineupPpg: finite(bef.opt) ? round(bef.opt) : null,
      playerMarketValue: finite(bef.total) ? round(bef.total) : null,
      draftValue: finite(bef.picksValue) ? round(bef.picksValue) : null,
      weakSlotCount: weakSlots.length,
      shortfallPpg: brief?.doNothing?.shortfallPpg != null ? round(brief.doNothing.shortfallPpg) : null,
      note: 'Keep the current roster: no players or picks move. The legal lineup stays at this projection; weak or empty starting slots remain.'
    };
    const proposed = {
      legalLineupPpg: finite(aft.opt) ? round(aft.opt) : null,
      lineupDelta: round(lineupDelta), depthDelta: round(depthDelta), picksDelta: round(picksDelta, 1),
      playerValueDelta: round(playerValueDelta, 1), totalMarketDelta: round(totalMarketDelta, 1),
      ageDelta: round(ageDelta), vorpDelta: round(vorpDelta, 2)
    };
    const guardrails = [
      'Doing nothing is the baseline: legal lineup ' + (doNothing.legalLineupPpg == null ? 'unavailable' : doNothing.legalLineupPpg.toFixed(1) + ' projected starter PPG') + '; no players or picks move.',
      'Proposed trade versus doing nothing: legal lineup ' + (finite(lineupDelta) ? (lineupDelta > 0 ? '+' : '') + lineupDelta.toFixed(1) + ' PPG' : 'unavailable') + ' · depth ' + (finite(depthDelta) ? (depthDelta > 0 ? '+' : '') + depthDelta.toFixed(1) + ' PPG/week' : 'unavailable') + ' · pick value ' + (finite(picksDelta) ? (picksDelta > 0 ? '+' : '') + Math.round(picksDelta).toLocaleString('en-US') : 'unavailable') + ' · player market value ' + (finite(playerValueDelta) ? (playerValueDelta > 0 ? '+' : '') + Math.round(playerValueDelta).toLocaleString('en-US') : 'unavailable') + '.',
      'Roster need: ' + weakText,
      budgetText,
      'Retain vs spend: ' + retainText,
      'Risk concentration: ' + riskText,
      'Action check: confirm the incoming player enters the legal starting lineup (or improves injury/bye depth) and the package price is acceptable; if not, doing nothing is the lower-cost default. This recommendation does not change the official grading weights.'
    ];
    return {
      status: 'ok', side, teamName: opts.teamName || opts.team?.teamName || brief?.teamName || 'Team ' + side,
      decision, label: ({ pursue: 'Pursue if price is acceptable', decline: 'Decline — doing nothing is better', conditional: 'Conditional — verify the named lineup gain', 'no-clear-lineup-gain': 'No clear lineup gain vs doing nothing' })[decision],
      reason, doNothing, proposed, costs, needs: weakSlots, mode, level, layers, risk, retainVsSpend, draftCapital, alternatives,
      summary: (doNothing.legalLineupPpg == null ? 'Doing nothing lineup unavailable' : 'Doing nothing ' + doNothing.legalLineupPpg.toFixed(1) + ' PPG') + ' → proposed ' + (finite(aft.opt) ? aft.opt.toFixed(1) : '—') + ' PPG; ' + (finite(lineupDelta) ? (lineupDelta > 0 ? '+' : '') + lineupDelta.toFixed(1) + ' lineup PPG' : 'lineup change unavailable') + ', ' + (finite(depthDelta) ? (depthDelta > 0 ? '+' : '') + depthDelta.toFixed(1) + ' depth PPG/week' : 'depth change unavailable') + '.',
      guardrails
    };
  }
  function renderTradeActionComparisonHtml(brief, opts = {}) {
    if (!brief || brief.status !== 'ok') return '';
    const finite = v => typeof v === 'number' && Number.isFinite(v);
    const p = (v, d = 1, signedValue = true) => !finite(v) ? '—' : (signedValue && v > 0 ? '+' : '') + v.toFixed(d);
    const money = v => !finite(v) ? '—' : (v > 0 ? '+' : '') + Math.round(v).toLocaleString('en-US');
    const tone = brief.decision === 'pursue' ? 'text-emerald-300' : brief.decision === 'decline' ? 'text-rose-300' : 'text-amber-200';
    const tile = (label, value, sub = '') => '<div class="rounded-lg bg-white/5 border border-white/10 p-2 min-w-0"><p class="text-[11px] text-zinc-400">' + esc(label) + '</p><p class="mono text-[15px] text-zinc-100">' + esc(value) + '</p>' + (sub ? '<p class="text-[10px] text-zinc-500 mt-0.5">' + esc(sub) + '</p>' : '') + '</div>';
    const d = brief.doNothing || {}, q = brief.proposed || {};
    const tiles = '<div class="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-2">' +
      tile('Doing nothing · legal lineup', finite(d.legalLineupPpg) ? d.legalLineupPpg.toFixed(1) + ' PPG' : '—', 'No players or picks move') +
      tile('Proposed · legal lineup', finite(q.legalLineupPpg) ? q.legalLineupPpg.toFixed(1) + ' PPG' : '—', finite(q.lineupDelta) ? p(q.lineupDelta) + ' PPG vs doing nothing' : 'change unavailable') +
      tile('Depth change', p(q.depthDelta) + ' PPG/wk', 'Injury/bye cover vs doing nothing') +
      tile('Pick capital change', money(q.picksDelta), 'Net change; positive means picks added') +
      tile('Gross draft capital spent', brief.retainVsSpend?.grossDraftCapitalSpent == null ? (brief.retainVsSpend?.grossSpentStatus === 'partial' || brief.retainVsSpend?.grossSpentStatus === 'unavailable' ? '—' : '0') : Math.round(brief.retainVsSpend.grossDraftCapitalSpent).toLocaleString('en-US'), brief.retainVsSpend?.grossSpentPickCount == null ? 'Gross pick value sent' : brief.retainVsSpend.grossSpentPickCount + ' pick(s)' + (brief.retainVsSpend.unpricedSpentPickCount ? ' · ' + brief.retainVsSpend.unpricedSpentPickCount + ' unpriced' : '')) +
      tile('Gross draft capital received', brief.retainVsSpend?.grossDraftCapitalReceived == null ? (brief.retainVsSpend?.grossReceivedStatus === 'partial' || brief.retainVsSpend?.grossReceivedStatus === 'unavailable' ? '—' : '0') : Math.round(brief.retainVsSpend.grossDraftCapitalReceived).toLocaleString('en-US'), brief.retainVsSpend?.grossReceivedPickCount == null ? 'Gross pick value received' : brief.retainVsSpend.grossReceivedPickCount + ' pick(s)' + (brief.retainVsSpend.unpricedReceivedPickCount ? ' · ' + brief.retainVsSpend.unpricedReceivedPickCount + ' unpriced' : '')) +
      tile('Player market value change', money(q.playerValueDelta), finite(q.totalMarketDelta) ? 'With picks: ' + money(q.totalMarketDelta) : 'Additive marks') +
      tile('Net package price edge', money(brief.costs?.netMarketEdge), 'Incoming minus outgoing listed value') +
      tile('Weak / empty slots', String(d.weakSlotCount ?? 0), finite(d.shortfallPpg) ? d.shortfallPpg.toFixed(1) + ' projected PPG shortfall' : 'No shortfall') +
      tile('Replacement-level delta', p(q.vorpDelta, 2) + ' VORP', 'Projected starter VORP vs doing nothing') +
      tile('Age change', p(q.ageDelta, 2, true), 'Positive means older') +
      tile('Incoming concentration', brief.risk?.incoming?.topSharePct != null ? brief.risk.incoming.topSharePct.toFixed(1) + '%' : '—', 'Largest incoming asset share of package') + '</div>';
    const needs = Array.isArray(brief.needs) && brief.needs.length ? '<p class="text-[11px] text-zinc-300 mt-1.5"><strong>Roster needs checked:</strong> ' + brief.needs.map(w => esc(w.slot + (w.name ? ' (' + w.name + ')' : '') + (finite(w.vorp) && w.vorp < 0 ? ' ' + w.vorp.toFixed(1) + ' VORP' : w.type === 'empty-slot' ? ' empty' : ''))).join(' · ') + '.</p>' : '<p class="text-[11px] text-zinc-400 mt-1.5"><strong>Roster needs checked:</strong> no below-replacement or empty projected starting slot in the current brief.</p>';
    const retainLine = brief.retainVsSpend ? '<p class="text-[11px] text-amber-100/90 mt-1.5" data-retain-spend="1"><strong>Retain vs spend picks / alternative:</strong> ' + esc(brief.retainVsSpend.text) + '</p>' : '';
    const layerList = brief.layers ? [brief.layers.fairMarketPrice, brief.layers.strategicUsefulness, brief.layers.competitiveImpact, brief.layers.longTermInvestment].filter(Boolean) : [];
    const layerHtml = layerList.length ? '<details class="mt-1.5 text-[11px] text-zinc-300" data-decision-layers="1"><summary class="cursor-pointer">Four decision layers, risk concentration and alternatives</summary><ol class="list-decimal pl-4 mt-1 space-y-0.5">' + layerList.map((l,i) => '<li><strong>' + esc((i + 1) + '. ' + l.label) + ':</strong> ' + esc(l.summary || '') + '</li>').join('') + '</ol>' +
      (brief.risk ? '<p class="mt-1.5"><strong>Risk concentration:</strong> ' + esc((brief.risk.incoming?.topSharePct == null ? 'Incoming concentration unavailable' : 'Incoming largest-asset share ' + brief.risk.incoming.topSharePct.toFixed(1) + '%') + (brief.risk.incoming?.pickSharePct == null ? '' : ', pick share ' + brief.risk.incoming.pickSharePct.toFixed(1) + '%') + '; ' + (brief.risk.outgoing?.topSharePct == null ? 'outgoing concentration unavailable' : 'outgoing largest-asset share ' + brief.risk.outgoing.topSharePct.toFixed(1) + '%') + (brief.risk.outgoing?.pickSharePct == null ? '' : ', pick share ' + brief.risk.outgoing.pickSharePct.toFixed(1) + '%') + '.') + ' ' + esc(brief.risk.note || '') + '</p>' : '') +
      (Array.isArray(brief.alternatives) && brief.alternatives.length ? '<p class="mt-1.5"><strong>Alternatives:</strong> ' + brief.alternatives.map(a => esc(a.label + ' — ' + a.detail)).join(' ') + '</p>' : '') + '</details>' : '';
    return '<section class="mt-2 rounded-lg border border-white/10 p-2 text-[12px] text-zinc-200" data-action-comparison="' + esc(brief.decision) + '" aria-label="Proposed trade vs doing nothing">' +
      '<div class="flex items-baseline justify-between gap-2 flex-wrap"><strong class="text-[13px] text-zinc-100">' + esc(opts.title || (brief.teamName + ' · proposed trade vs doing nothing')) + '</strong><span class="' + tone + ' text-[12px] font-medium">' + esc(brief.label) + '</span></div>' +
      '<p class="text-[11px] text-zinc-400 mt-1">' + esc(brief.reason) + '</p>' + tiles + needs + retainLine + layerHtml +
      '<details class="mt-1.5 text-[11px] text-zinc-400"><summary class="cursor-pointer">Comparison detail and action guardrails</summary><ul class="list-disc pl-4 mt-1 space-y-0.5">' + brief.guardrails.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul></details></section>';
  }

  /* ---------- Shared advisor guardrails (no predictive model) ---------- */
  function advisorNotes(context = {}) {
    const notes = [
      'Only complete dated market evidence and a complete roster replay qualify as verified. Partial replay, disputed custody and missing dates stay unknown.',
      'Judge traded-away assets by matched horizon cohorts. Never add cumulative 7/30/90/365/730-day returns into one total.',
      'Estimated wins changed by this trade, allocated share and joint portfolio impact answer different questions. They are never summed into total wins caused by trading.',
      'Observed scoring changes include other lineup and roster decisions; they do not prove that one trade caused wins or a championship.',
      'Research results are descriptive. No experimental strategy model is validated for live recommendations.'
    ];
    if (context && context.tier) notes.unshift('Trade evidence tier ' + context.tier + '. ' + (TIER_LABELS[context.tier] || ''));
    return notes;
  }
  function renderAdvisorNotesHtml(context = {}) {
    const notes = advisorNotes(context), title = context.title || 'Evidence guardrails';
    return '<details class="mt-3 rounded-lg border border-white/10 p-2 text-[11px] text-zinc-400"><summary class="cursor-pointer text-[12px] text-zinc-300">' + esc(title) + '</summary><ul class="list-disc pl-4 mt-1 space-y-1">' + notes.map(n => '<li>' + esc(n) + '</li>').join('') + '</ul></details>';
  }

  const api = Object.freeze({
    SCHEMA: 'vault-dynasty-intelligence-v2',
    TIER_LABELS, evidenceTier, verifiedMarketEvidence, verifiedRosterEvidence, verifiedTitleResult,
    reconstructTimeline, rosterValue, buildReconstructionCache, historyQuality, historyEvolution, historyIntelligence, historyForFranchise,
    tradeInvestment, tradeChains, managerScorecard, renderScorecardHtml, rosterConstruction, renderConstructionProfileHtml, syncScrollRegions, advisorBrief, renderAdvisorBriefHtml, tradeActionBrief, renderTradeActionComparisonHtml, advisorNotes, renderAdvisorNotesHtml,
    managerTenureEvidence, inheritedRosterDecomposition, tenureRosterBaseline, lineupSeasonAggregate, luckSeasonAggregate, draftOutcomeSummary,
    outgoingCohorts, acquiredLineupUsage, sideOf, assetKey, assetTitle
  });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.DynastyIntelligence = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
