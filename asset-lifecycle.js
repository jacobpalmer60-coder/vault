/* ============================================================
   VAULT ASSET LIFECYCLE
   Universal dynasty asset history and manager investment intelligence.
   Shared by Managers, Trade Grades and Draft Center.

   The engine consumes the normalized lifecycle projection produced by
   Vault.fetchAndGradeAllTrades (state.lifecycle) plus the existing graded
   trades, manager portfolio, season metrics and dated price series. It reuses
   Vault.ownershipProduction, Vault.tradeTimingIndex marks, Vault.managerTradePortfolio
   and Vault.seasonMetrics outputs instead of grading trades or setting prices
   again. No Sleeper request is made here.
   ============================================================ */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.AssetLifecycle = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  let branchRenderSeq = 0;
  const SCHEMA = 'vault-asset-lifecycle-model-v1';
  const INPUT_SCHEMA = 'vault-asset-lifecycle-input-v1';
  const DAY = 86400000;
  const HORIZONS = [7, 30, 90, 365, 730];

  const Contracts = (typeof module === 'object' && module.exports) ? require('./vault-contracts.js') : root.VaultContracts;
  if (!Contracts) throw Error('vault-contracts.js must load before asset-lifecycle.js');
  const finite = v => typeof v === 'number' && Number.isFinite(v);
  const numOrNull = v => Contracts.numberOrNull(v);
  const round = (v, d = 2) => finite(v) ? Math.round(v * 10 ** d) / 10 ** d : null;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (v, d = 0) => {
    if (!finite(v)) return '—';
    const neg = v < 0, s = Math.abs(v).toFixed(d), [a, b] = s.split('.');
    const withCommas = a.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg ? '-' : '') + withCommas + (b ? '.' + b : '');
  };
  const signed = (v, d = 0) => !finite(v) ? '—' : (v > 0 ? '+' : '') + fmt(v, d);
  const pct = v => !finite(v) ? '—' : (v > 0 ? '+' : '') + fmt(v, 1) + '%';
  const isoDate = ms => finite(ms) ? new Date(ms).toISOString().slice(0, 10) : '—';
  const dateMs = ms => finite(ms) ? new Date(ms).toISOString() : null;
  const uid = () => 'x';

  function summarizeList(items, limit = 5) {
    return Array.isArray(items) ? items.slice(0, limit) : [];
  }

  function stableStringify(value) {
    if (value == null || typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) return '[' + value.map(stableStringify).join(',') + ']';
    return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + stableStringify(value[k])).join(',') + '}';
  }

  function txSignature(tx) {
    const adds = Object.entries(tx.adds || {}).map(([pid, rid]) => [String(pid), rid == null ? null : String(rid)]).sort();
    const drops = Object.entries(tx.drops || {}).map(([pid, rid]) => [String(pid), rid == null ? null : String(rid)]).sort();
    const picks = (tx.draftPicks || []).map(p => [p.season, p.round, p.originalHandle, p.previousOwnerHandle, p.ownerHandle]).sort();
    return stableStringify({
      transactionId: tx.transactionId, type: tx.type, at: tx.at, rosterIds: [...(tx.rosterIds || [])].sort(),
      adds, drops, picks, waiverBudget: tx.waiverBudget ?? null
    });
  }

  /* ---------- Quote helpers ----------
     Every price comes from the dated Vault price series already loaded for the
     league. A quote is usable only when dated at or before the event and no
     older than the configured freshness window. Missing/stale/future quotes are
     disclosed and never turned into zero. */
  function classifyQuote(q, ms, freshDays, extra) {
    const value = q ? Contracts.positiveNumber(q.value) : null;
    if (!q || value == null) {
      return { status: 'unavailable', value: null, date: null, quoteAt: null, ageDays: null, ...extra };
    }
    // Missing/empty timestamps stay undated instead of becoming epoch zero.
    const quoteAt = Contracts.timestampOrNull(q.at);
    const ageDays = quoteAt != null && finite(ms) ? (ms - quoteAt) / DAY : null;
    let status = 'dated';
    if (ageDays == null) status = 'undated';
    else if (ageDays < -1e-9) status = 'future-quote';
    else if (ageDays > freshDays) status = 'stale';
    return {
      status, value, date: Contracts.validIsoDate(q.date) ? q.date : (quoteAt != null ? isoDate(quoteAt) : null),
      quoteAt: quoteAt != null ? Math.round(quoteAt) : null,
      ageDays: ageDays != null ? Math.round(ageDays * 100) / 100 : null,
      basis: q.basis || null, ...extra
    };
  }
  function quoteAt(lc, assetKey, ms, slotMeta, freshDays) {
    if (!finite(ms)) return { status: 'unavailable', value: null, date: null, quoteAt: null, ageDays: null, reason: 'no dated event time' };
    const pm = Contracts.parsePlayerKey(assetKey);
    if (pm) {
      const q = typeof lc.playerQuote === 'function' ? lc.playerQuote(pm.playerId, ms) : null;
      return classifyQuote(q, ms, freshDays, {});
    }
    const parsedPick = Contracts.parsePickKey(assetKey);
    if (parsedPick) {
      const q = typeof lc.pickQuote === 'function' ? lc.pickQuote(parsedPick.season, parsedPick.round, parsedPick.originalHandle, ms, slotMeta || null) : null;
      return classifyQuote(q, ms, freshDays, { ktcRound: q?.ktcRound ?? null, ktcTier: q?.tier ?? null, slotBasis: q?.basis ?? null });
    }
    return { status: 'unavailable', value: null, date: null, quoteAt: null, ageDays: null, reason: 'unknown asset type' };
  }
  const usableQuote = q => !!q && q.status === 'dated' && finite(q.value) && q.value > 0;
  /* A quote's observation date is the actual dated mark time. Display dates are
     used only when no timestamp exists (for example snapshot-only values). */
  const quoteObservationDate = q => {
    if (!q) return null;
    const at = Contracts.timestampOrNull(q.quoteAt ?? q.at);
    if (at != null) return isoDate(at);
    return Contracts.validIsoDate(q.date) ? q.date : null;
  };
  const quoteTimestamp = q => q ? Contracts.timestampOrNull(q.quoteAt ?? q.at) : null;

  function marketChangeOf(acq, end, realized) {
    const acqOk = usableQuote(acq), endOk = usableQuote(end);
    const out = {
      status: acqOk && endOk ? 'known' : 'unavailable', realized: !!realized,
      acquisitionValue: acq?.value ?? null, acquisitionStatus: acq?.status || 'unavailable', acquisitionDate: acq?.date || null,
      endValue: end?.value ?? null, endStatus: end?.status || 'unavailable', endDate: end?.date || null,
      change: null, changePct: null,
      missing: [...(!acqOk ? ['acquisition-' + (acq?.status || 'unavailable')] : []), ...(!endOk ? [(realized ? 'disposition-' : 'current-') + (end?.status || 'unavailable')] : [])]
    };
    if (acqOk && endOk) {
      out.change = end.value - acq.value;
      out.changePct = acq.value > 0 ? 100 * out.change / acq.value : null;
    }
    return out;
  }

  function horizonRow(days, base, targetQuote, baseMs, asOf, extra = {}) {
    if (!usableQuote(base)) return { days, mature: false, status: 'unavailable-base', value: null, quoteDate: null, quoteAt: null, change: null, changePct: null, avoidedDepreciation: null, missedAppreciation: null, ...extra };
    const targetMs = finite(baseMs) ? baseMs + days * DAY : null;
    if (targetMs == null) return { days, mature: false, status: 'unavailable-event-time', value: null, change: null, changePct: null, avoidedDepreciation: null, missedAppreciation: null, ...extra };
    if (targetMs > asOf) return { days, mature: false, status: 'immature', targetDate: isoDate(targetMs), value: null, change: null, changePct: null, avoidedDepreciation: null, missedAppreciation: null, ...extra };
    if (targetQuote && targetQuote.usable === false) {
      return { days, mature: false, status: targetQuote.reason || 'not-applicable', targetDate: isoDate(targetMs), value: null, change: null, changePct: null, avoidedDepreciation: null, missedAppreciation: null, ...extra };
    }
    const q = targetQuote || { status: 'unavailable' };
    if (!usableQuote(q)) return { days, mature: true, status: q.status || 'unavailable', targetDate: isoDate(targetMs), quoteDate: q.date || null, quoteAt: q.quoteAt ?? null, ageDays: q.ageDays ?? null, value: q.status === 'stale' ? q.value : null, change: null, changePct: null, avoidedDepreciation: null, missedAppreciation: null, ...extra };
    const change = q.value - base.value;
    const cp = base.value > 0 ? 100 * change / base.value : null;
    return {
      days, mature: true, status: 'dated', targetDate: isoDate(targetMs), quoteDate: q.date, quoteAt: q.quoteAt ?? null, ageDays: q.ageDays ?? null,
      value: q.value, change, changePct: round(cp, 2),
      avoidedDepreciation: change < 0 ? -change : 0, missedAppreciation: change > 0 ? change : 0, ...extra
    };
  }

  function computeHorizonSet(lc, assetKey, baseQuote, baseMs, asOf, freshDays, slotMeta, opts = {}) {
    const pick = Contracts.parsePickKey(assetKey);
    const expiry = pick ? Date.UTC(pick.season, 0, 1) : Infinity;
    const convertedAt = finite(opts.convertedAt) ? opts.convertedAt : null;
    const rows = HORIZONS.map(days => {
      const target = finite(baseMs) ? baseMs + days * DAY : null;
      if (pick && target != null && target >= expiry) return horizonRow(days, baseQuote, { usable: false, reason: 'pick-expired-before-horizon' }, baseMs, asOf);
      if (convertedAt != null && target != null && target >= convertedAt) return horizonRow(days, baseQuote, { usable: false, reason: 'pick-converted-before-horizon' }, baseMs, asOf);
      const q = target != null ? quoteAt(lc, assetKey, target, slotMeta, freshDays) : null;
      return horizonRow(days, baseQuote, q, baseMs, asOf);
    });
    return {
      status: usableQuote(baseQuote) ? 'known' : 'unavailable', source: 'lifecycle dated Vault price series',
      baseValue: usableQuote(baseQuote) ? baseQuote.value : null, baseQuoteDate: baseQuote?.date || null, baseMs: finite(baseMs) ? baseMs : null,
      horizons: rows
    };
  }

  function normalizeExistingTiming(mark) {
    if (!mark || !mark.base) return null;
    const baseValue = Contracts.positiveNumber(mark.base.value);
    if (baseValue == null) return null;
    const baseMs = Contracts.timestampOrNull(mark.base.at);
    const rows = HORIZONS.map(days => {
      const h = (mark.horizons || []).find(x => Number(x.days) === days);
      if (!h) return { days, mature: false, status: 'unavailable', value: null, change: null, changePct: null, avoidedDepreciation: null, missedAppreciation: null };
      const valObj = h.mature && h.value && Contracts.positiveNumber(h.value.value) != null ? h.value : null;
      if (!valObj) return { days, mature: !!h.mature, status: h.mature ? 'missing-quote' : 'immature', value: null, change: null, changePct: null, avoidedDepreciation: null, missedAppreciation: null };
      const val = Contracts.positiveNumber(valObj.value), change = val - baseValue;
      return {
        days, mature: true, status: 'dated', value: val, quoteDate: valObj.date || null, quoteAt: valObj.at ?? null,
        change, changePct: Contracts.numberOrNull(h.change) != null ? round(Contracts.numberOrNull(h.change), 2) : (baseValue > 0 ? round(100 * change / baseValue, 2) : null),
        avoidedDepreciation: change < 0 ? -change : 0, missedAppreciation: change > 0 ? change : 0
      };
    });
    return {
      status: 'known', source: 'existing trade timing mark (Vault.tradeTimingIndex)', baseValue, baseMs,
      baseQuoteDate: mark.base.date || null, prior30: numOrNull(mark.prior30), priorDate: mark.priorDate || null,
      range: mark.range && Contracts.numberOrNull(mark.range.low) != null && Contracts.numberOrNull(mark.range.high) != null ? { low: Contracts.numberOrNull(mark.range.low), high: Contracts.numberOrNull(mark.range.high), days: mark.range.days ?? null, position: numOrNull(mark.range.position) } : null,
      horizons: rows
    };
  }

  function horizonsByDay(set, days) {
    return set && Array.isArray(set.horizons) ? set.horizons.find(h => Number(h.days) === days) || null : null;
  }

  function managerAtSeason(lc, handle, season) {
    if (handle == null || season == null) return null;
    const s = (lc.seasons || []).find(x => Number(x.season) === Number(season));
    const row = s && s.owners && s.owners[String(handle)];
    return row && row.primary ? String(row.primary) : null;
  }

  function availableModel(state, opts = {}) {
    const asOf = finite(opts.asOf) ? opts.asOf : Date.now();
    return {
      schema: SCHEMA, status: 'unavailable', leagueId: state?.lifecycle?.leagueId || state?.leagueId || null,
      currentSeason: state?.lifecycle?.currentSeason ?? null, asOf, builtAt: asOf,
      coverage: { seasons: [], transactions: 0, events: 0, playersTracked: 0, picksTracked: 0, unresolvedPicks: 0 },
      integrity: { issues: [{ code: 'lifecycle-input-unavailable', severity: 'warning', message: 'No normalized lifecycle input was loaded.' }], counts: { 'lifecycle-input-unavailable': 1 } },
      events: [], assets: {}, franchises: {}, tradeIndex: {},
      limitations: ['Asset lifecycle history needs the league transaction, draft, roster and lineup evidence from Vault.fetchAndGradeAllTrades with includeOutcomes enabled.']
    };
  }

  /* ============================================================
     BUILD
     ============================================================ */
  function buildLifecycle(state, opts = {}) {
    const lc = state && state.lifecycle && state.lifecycle.schema === INPUT_SCHEMA ? state.lifecycle
      : (state && state.schema === INPUT_SCHEMA ? state : null);
    if (!lc) return availableModel(state, opts);
    const Vault = opts.vault || root?.Vault || null;
    const asOf = finite(opts.asOf) ? opts.asOf : (finite(lc.builtAt) ? lc.builtAt : Date.now());
    const freshDays = finite(opts.quoteFreshnessDays) ? opts.quoteFreshnessDays : (Number(lc.pricingMeta?.quoteFreshnessDays) || 7);
    const seasons = (lc.seasons || []).slice().sort((a, b) => Number(a.season) - Number(b.season));
    const franchiseNames = { ...(lc.franchiseNames || {}) };
    const teamName = h => franchiseNames[String(h)] || `Team ${h}`;
    const playerInfo = lc.playerInfo || {};
    const playerName = pid => playerInfo[String(pid)]?.name || `Player ${pid}`;
    const draftRounds = Number(lc.draftRounds) || 4;
    const replacementLevels = lc.replacementLevels || state?.replacementLevels || null;

    const issues = [], issueCounts = {};
    const issueKeys = new Set();
    let errorCount = 0;
    function addIssue(code, severity = 'warning', detail = {}, dedupeKey = null) {
      issueCounts[code] = (issueCounts[code] || 0) + 1;
      if (severity === 'error') errorCount++;
      const key = dedupeKey || (code + '|' + stableStringify(detail));
      if (issues.length < 250 && !issueKeys.has(key)) { issueKeys.add(key); issues.push({ code, severity, ...detail }); }
    }

    const assets = new Map(), spells = new Map();
    let spellSeq = 0, eventSeq = 0;
    const openByAsset = new Map();
    const edges = [], edgeKeys = new Set();

    function ensureAsset(assetKey, meta = {}) {
      let a = assets.get(assetKey);
      if (a) { if (meta.slotMeta && !a.meta.lastSlotMeta) a.meta.lastSlotMeta = meta.slotMeta; return a; }
      let type = 'player', name = null, position = null, pick = null;
      const pm = Contracts.parsePlayerKey(assetKey);
      const parsedPick = !pm ? Contracts.parsePickKey(assetKey) : null;
      if (pm) {
        const pid = pm.playerId, info = playerInfo[pid] || {};
        type = 'player'; name = meta.name || info.name || `Player ${pid}`; position = info.fantasyPos || info.position || null;
      } else if (parsedPick) {
        type = 'pick'; pick = { season: parsedPick.season, round: parsedPick.round, originalHandle: parsedPick.originalHandle };
        name = `Round ${pick.round} pick (${pick.season}, ${teamName(pick.originalHandle)})`; position = 'PICK';
      } else {
        // Malformed keys are never coerced into a player asset.
        return null;
      }
      a = { assetKey, type, name, position, pick, spells: [], spellIds: [], timeline: [], meta: { ...(meta.slotMeta ? { lastSlotMeta: meta.slotMeta } : {}) }, origin: null };
      assets.set(assetKey, a);
      return a;
    }

    function addEventMove(ev, owner, dir, spell) {
      if (!ev || owner == null || !spell) return;
      const key = String(owner);
      if (!ev.sides[key]) ev.sides[key] = { sent: [], received: [], sentSpells: [], receivedSpells: [] };
      const side = ev.sides[key];
      const arr = dir === 'sent' ? side.sent : side.received, ids = dir === 'sent' ? side.sentSpells : side.receivedSpells;
      if (!arr.includes(spell.assetKey)) arr.push(spell.assetKey);
      if (!ids.includes(spell.spellId)) ids.push(spell.spellId);
    }
    function addEdge(fromSpell, toSpell, eventId, owner, kind, shared) {
      if (!fromSpell || !toSpell || fromSpell.spellId === toSpell.spellId) return;
      const key = fromSpell.spellId + '>' + toSpell.spellId + '|' + eventId + '|' + kind;
      if (edgeKeys.has(key)) return; edgeKeys.add(key);
      edges.push({ from: fromSpell.spellId, to: toSpell.spellId, eventId, owner: String(owner), kind, shared: !!shared });
    }
    function createSpell(asset, owner, ev, info = {}) {
      const own = owner != null ? String(owner) : null;
      const seq = ++spellSeq;
      const acqSeason = info.acquisitionSeason !== undefined ? info.acquisitionSeason : (ev ? Number(ev.season) : null);
      const s = {
        spellId: `spell:${asset.assetKey}:${own || 'unknown'}:${seq}`, seq, assetKey: asset.assetKey, assetType: asset.type,
        assetName: asset.name, position: asset.position, owner: own, ownerName: own != null ? teamName(own) : 'Unknown team',
        acquiredAt: info.acquiredAt !== undefined ? info.acquiredAt : (ev && finite(ev.at) ? ev.at : null),
        acquisitionEventId: info.acquisitionEventId !== undefined ? info.acquisitionEventId : (ev ? ev.id : null),
        acquisitionTxId: info.acquisitionTxId !== undefined ? info.acquisitionTxId : (ev && ev.transactionId ? ev.transactionId : null),
        acquisitionType: info.acquisitionType || 'unknown', acquisitionSeason: acqSeason,
        acquisitionManagerId: info.acquisitionManagerId !== undefined ? info.acquisitionManagerId : managerAtSeason(lc, own, acqSeason),
        acquisitionFromHandle: info.acquisitionFromHandle != null ? String(info.acquisitionFromHandle) : null,
        acquisitionCost: info.acquisitionCost || null, acquisitionBasis: info.acquisitionBasis || null,
        viaDraft: info.viaDraft || null, viaPickRightSpellId: info.viaPickRightSpellId || null,
        previousSpellId: info.previousSpellId || null, continuity: info.continuity || null,
        provenanceIncomplete: !!info.provenanceIncomplete, originUnobserved: !!info.originUnobserved,
        originHeldAtObservationStart: !!info.originHeldAtObservationStart,
        slotMeta: info.slotMeta || null, dispositionSlotMeta: null,
        acquisitionQuote: info.acquisitionQuote,
        acquisitionMarketValue: null, dispositionMarketValue: null, currentMarketValue: null, displayCurrentValue: null,
        status: 'open', departedAt: null, dispositionEventId: null, dispositionTxId: null, dispositionType: null,
        dispositionToHandle: null, dispositionQuote: undefined, closureInferred: false,
        custodyUnverifiedAtCutoff: false, custodyMismatch: false, snapshotVerified: null,
        production: null, acquisitionHorizons: null, dispositionHorizons: null, prior30: null, acquisitionRange: null, salePrior30: null, saleRange: null,
        market: null, classifications: { acquisition: null, disposition: null }, linkedTiming: {},
        managerCategory: null
      };
      spells.set(s.spellId, s);
      asset.spellIds.push(s.spellId); asset.spells.push(s);
      if (ev) addEventMove(ev, own, 'received', s);
      if (own != null) openByAsset.set(asset.assetKey, s);
      return s;
    }
    function lastSpell(asset) { return asset.spells.length ? asset.spells[asset.spells.length - 1] : null; }
    function closeSpell(spell, ev, info = {}) {
      if (!spell || spell.status !== 'open') return false;
      spell.status = 'closed';
      spell.departedAt = ev && finite(ev.at) ? ev.at : null;
      spell.dispositionEventId = ev ? ev.id : null;
      spell.dispositionTxId = ev && ev.transactionId ? ev.transactionId : null;
      spell.dispositionType = info.dispositionType || ev?.eventType || 'unknown';
      spell.dispositionToHandle = info.toHandle != null ? String(info.toHandle) : null;
      spell.closureInferred = !!info.inferred;
      if (info.dispositionSlotMeta) spell.dispositionSlotMeta = info.dispositionSlotMeta;
      if (info.dispositionQuote !== undefined) spell.dispositionQuote = info.dispositionQuote;
      if (info.note) { spell.issues = spell.issues || []; spell.issues.push(info.note); }
      if (openByAsset.get(spell.assetKey) === spell) openByAsset.delete(spell.assetKey);
      if (ev && spell.owner != null) addEventMove(ev, spell.owner, 'sent', spell);
      return true;
    }
    function openSpellOfAsset(assetKey) { return openByAsset.get(assetKey) || null; }

    function acquisitionCostFor(ev, kind) {
      const tx = ev.tx || {};
      if (ev.eventType === 'trade') return { type: 'trade-package', known: false, transactionId: ev.transactionId, eventId: ev.id, basis: 'Joint trade package: cost is not allocated to individual incoming assets' };
      if (ev.eventType === 'waiver') {
        const bid = tx.waiverBudget;
        return { type: 'waiver-faab', known: finite(bid), faab: finite(bid) ? bid : null, eventLevel: true, sharedAcrossAdds: (tx.adds || []).length > 1, transactionId: ev.transactionId, basis: 'FAAB bid is transaction-level; never split across multiple adds' };
      }
      if (ev.eventType === 'free_agent') return { type: 'free-agent', known: true, faab: 0, draftCapital: 0, transactionId: ev.transactionId, basis: 'No FAAB or draft capital recorded for a free-agent add' };
      if (ev.eventType === 'commissioner') return { type: 'commissioner', known: false, transactionId: ev.transactionId, basis: 'Commissioner roster move; no market cost recorded' };
      return { type: ev.eventType || 'other', known: false, transactionId: ev.transactionId };
    }
    function draftCost(sel) {
      return {
        type: sel.draftKind === 'startup' ? 'startup-draft-slot' : 'rookie-draft-slot', known: true,
        draftId: sel.draftId, draftKind: sel.draftKind, season: sel.season, round: sel.round, slot: sel.slot, overall: sel.overall,
        originalHandle: sel.originalHandle, selectingHandle: sel.selectingHandle,
        pickKey: sel.draftKind === 'rookie' && sel.originalHandle ? `pick:${sel.season}-${sel.round}-${sel.originalHandle}` : null,
        basis: 'Draft slot used to select the player. Draft capital is recorded as provenance, not converted into a market cost.'
      };
    }
    function acquisitionCostForPickTransfer(ev) { return acquisitionCostFor(ev, 'pick'); }

    /* Acquire or transfer a player/pick into an owner's record at an event. */
    function acquireAsset(assetKey, owner, ev, info = {}) {
      if (owner == null) { addIssue('missing-owner-for-add', 'warning', { assetKey, eventId: ev?.id || null }); return null; }
      const own = String(owner);
      const asset = ensureAsset(assetKey, { slotMeta: info.slotMeta || null });
      if (!asset) {
        addIssue('invalid-asset-key', 'error', { assetKey: assetKey == null ? null : String(assetKey), eventId: ev?.id || null });
        if (ev) { ev.issues.push('invalid-asset-key'); (ev.ignored ||= []).push({ assetKey: assetKey == null ? null : String(assetKey), reason: 'invalid asset key' }); }
        return null;
      }
      const existing = openByAsset.get(assetKey);
      let forcedIncomplete = !!info.provenanceIncomplete, impliedExit = false;
      if (existing) {
        if (existing.owner === own) {
          addIssue('duplicate-add-same-owner', 'warning', { assetKey, eventId: ev?.id || null, owner: own });
          if (ev) { ev.issues.push('duplicate-add-same-owner'); (ev.ignored ||= []).push({ assetKey, owner: own, reason: 'asset already open on this owner' }); }
          return existing;
        }
        closeSpell(existing, ev, {
          dispositionType: info.impliedExitType || 'implied-exit-missing-drop', toHandle: own, inferred: true,
          note: 'add-while-open-elsewhere', dispositionSlotMeta: existing.slotMeta || asset.meta.lastSlotMeta || null
        });
        addIssue('add-while-open-elsewhere', 'warning', { assetKey, eventId: ev?.id || null, from: existing.owner, to: own });
        if (ev) ev.issues.push('add-while-open-elsewhere');
        forcedIncomplete = true; impliedExit = true;
      }
      const prev = lastSpell(asset);
      const sp = createSpell(asset, own, ev, {
        ...info,
        acquisitionFromHandle: info.acquisitionFromHandle != null ? info.acquisitionFromHandle : (impliedExit ? existing.owner : null),
        acquisitionCost: info.acquisitionCost || acquisitionCostFor(ev || {}, info.acquisitionType),
        provenanceIncomplete: forcedIncomplete,
        previousSpellId: info.previousSpellId !== undefined ? info.previousSpellId : (prev ? prev.spellId : null),
        continuity: info.continuity || (prev ? (impliedExit ? 'asset-continuity-after-implied-exit' : 'asset-continuity') : null)
      });
      return sp;
    }

    /* ---------- Event normalization ---------- */
    const rawTx = [], rawSelections = [];
    const draftsById = new Map((lc.drafts || []).map(d => [String(d.draftId), d]));
    const draftWindows = (lc.drafts || []).filter(d => Contracts.timestampOrNull(d.startTime) != null && Contracts.timestampOrNull(d.lastPicked) != null).map(d => ({ draftId: String(d.draftId), kind: d.kind, season: Contracts.seasonOrNull(d.season), startTime: Contracts.timestampOrNull(d.startTime), lastPicked: Contracts.timestampOrNull(d.lastPicked) }));
    for (const s of seasons) {
      const seasonNum = Number(s.season);
      for (const tx of s.transactions || []) rawTx.push({ season: seasonNum, leagueId: String(s.leagueId), tx });
      for (const sel of s.selections || []) rawSelections.push({ season: seasonNum, leagueId: String(s.leagueId), sel });
    }
    // Deduplicate complete transactions across seasons before applying.
    const txGroups = new Map();
    for (const row of rawTx) {
      const id = String(row.tx.transactionId);
      if (!id || id === 'undefined' || id === 'null') { addIssue('transaction-missing-id', 'error', { season: row.season, leagueId: row.leagueId }); continue; }
      if (!txGroups.has(id)) txGroups.set(id, []);
      txGroups.get(id).push(row);
    }
    const conflictingTx = new Set(), dedupedTxIds = new Set();
    let exactDuplicateTransactions = 0, conflictingDuplicateTransactions = 0;
    for (const [id, rows] of txGroups) {
      if (rows.length === 1) continue;
      const sigs = new Set(rows.map(r => txSignature(r.tx)));
      if (sigs.size === 1) { exactDuplicateTransactions += rows.length - 1; dedupedTxIds.add(id); }
      else {
        conflictingTx.add(id); conflictingDuplicateTransactions++;
        addIssue('conflicting-duplicate-transaction', 'error', { transactionId: id, seasons: rows.map(r => r.season), copies: rows.length });
      }
    }
    const events = [];
    const txEventsById = new Map();
    for (const row of rawTx) {
      const tx = row.tx, id = String(tx.transactionId);
      if (!id || conflictingTx.has(id)) continue;
      if (txEventsById.has(id)) continue; // exact duplicate already represented once
      const type = String(tx.type || 'other');
      const rosterIds = Array.isArray(tx.rosterIds) ? tx.rosterIds.map(x => x == null ? null : String(x)) : [];
      const supportedType = ['trade', 'waiver', 'free_agent', 'commissioner'].includes(type) || (tx.adds && tx.adds.length) || (tx.drops && tx.drops.length) || (tx.draftPicks && tx.draftPicks.length);
      if (!supportedType) { addIssue('unsupported-transaction-type', 'info', { transactionId: id, type }); continue; }
      const ev = {
        id: 'tx:' + id, eventId: 'tx:' + id, kind: 'transaction', eventType: type, transactionId: id,
        label: null, at: finite(tx.at) ? tx.at : null, season: Number(row.season), leagueId: row.leagueId,
        sides: {}, issues: [], ignored: [], applied: false, skipped: false,
        tx, txSummary: {
          transactionId: id, type, rosterIds, rosterCount: rosterIds.length, multiTeam: type === 'trade' && rosterIds.length > 2,
          waiverBudget: tx.waiverBudget ?? null, faab: tx.waiverBudget ?? null, creator: tx.creator || null, commissioner: !!tx.commissioner,
          attribution: tx.attribution || null, uncertain: !!tx.uncertain, addsCount: (tx.adds || []).length, dropsCount: (tx.drops || []).length, draftPicksCount: (tx.draftPicks || []).length
        },
        insideDraftWindow: draftWindows.some(w => evAtInWindow(tx.at, w)), draftWindow: draftWindows.filter(w => evAtInWindow(tx.at, w)).map(w => ({ draftId: w.draftId, kind: w.kind, season: w.season })).slice(0, 4) || []
      };
      ev.label = type === 'trade' ? 'Trade' : type === 'waiver' ? 'Waiver claim' : type === 'free_agent' ? 'Free-agent add' : type === 'commissioner' ? 'Commissioner move' : 'Transaction';
      if (ev.at == null) { addIssue('undated-transaction', 'error', { transactionId: id, season: row.season }); ev.skipped = true; ev.issues.push('undated-transaction'); }
      if (ev.insideDraftWindow) addIssue('transaction-inside-draft-window', 'info', { transactionId: id, season: row.season, draftWindow: ev.draftWindow });
      events.push(ev); txEventsById.set(id, ev);
    }
    function evAtInWindow(at, w) { return finite(at) && finite(w.startTime) && finite(w.lastPicked) && at >= w.startTime && at <= w.lastPicked; }

    // Draft selections become first-class events. Duplicate selections never
    // create duplicate player spells; conflicting picks are withheld.
    const seenSel = new Map();
    for (const row of rawSelections) {
      const sel = row.sel;
      if (!sel || !sel.playerId) { addIssue('incomplete-draft-selection', 'warning', { season: row.season, leagueId: row.leagueId, reason: 'missing player' }); continue; }
      const idKey = `${sel.draftId || 'draft'}:${sel.overall ?? sel.round + '-' + sel.slot}:${sel.playerId}`;
      if (seenSel.has(idKey)) { addIssue('duplicate-draft-selection', 'info', { selectionKey: idKey }); continue; }
      seenSel.set(idKey, sel);
      const at = finite(sel.at) ? sel.at : null;
      const evId = `draft:${sel.draftId || 'unknown'}:${sel.overall ?? '?'}:${sel.playerId}`;
      if (at == null || sel.selectingHandle == null) { addIssue('incomplete-draft-selection', 'warning', { eventId: evId, season: row.season, leagueId: row.leagueId, hasTime: at != null, hasSelectingOwner: sel.selectingHandle != null }); continue; }
      const ev = {
        id: evId, eventId: evId, kind: 'draft', eventType: sel.draftKind === 'startup' ? 'startup_draft' : 'rookie_draft',
        label: sel.draftKind === 'startup' ? 'Startup draft selection' : 'Rookie draft selection',
        at, season: Number(row.season), leagueId: row.leagueId, draftId: sel.draftId, draftKind: sel.draftKind,
        transactionId: null, sides: {}, issues: [], ignored: [], applied: false, skipped: false, sel,
        approximateTiming: !sel.pickedAt, atBasis: sel.atBasis || (sel.pickedAt ? 'pick timestamp' : 'draft end timestamp used because pick timestamp is missing'),
        draftWindow: { draftId: sel.draftId, kind: sel.draftKind, season: Number(row.season), startTime: sel.draftStart ?? null, lastPicked: sel.draftLastPicked ?? null },
        txSummary: { draftId: sel.draftId, draftKind: sel.draftKind, round: sel.round, slot: sel.slot, overall: sel.overall, playerId: sel.playerId, originalHandle: sel.originalHandle, selectingHandle: sel.selectingHandle, approximateTiming: !sel.pickedAt, atBasis: sel.atBasis || null }
      };
      if (ev.approximateTiming) addIssue('draft-pick-timestamp-approximate', 'info', { draftId: sel.draftId, draftKind: sel.draftKind, selectionKey: sel.overall ?? null, atBasis: ev.atBasis }, 'draft-approx|' + sel.draftId);
      events.push(ev);
    }
    // Chronological order: transactions before drafts at the same timestamp so
    // an observed pick-right trade is applied before the conversion event; ties
    // remain flagged when they touch the same asset at the same instant.
    events.sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity) || ((a.kind === 'transaction' ? 0 : 1) - (b.kind === 'transaction' ? 0 : 1)) || String(a.id).localeCompare(String(b.id)));
    events.forEach((ev, i) => { ev.order = i; eventSeq = i + 1; });

    /* ---------- Existing grade / timing index (reuse, never re-grade) ---------- */
    const gradedByTx = new Map();
    for (const g of state?.allGraded || []) if (g?.tx?.transaction_id != null) gradedByTx.set(String(g.tx.transaction_id), g);
    const existingTimingIndex = new Map();
    for (const g of state?.allGraded || []) {
      const txid = String(g?.tx?.transaction_id ?? ''); if (!txid) continue;
      const sides = { A: g.teamA, B: g.teamB };
      const marksBySide = {
        A: { players: g.marketTiming?.A || [], picks: g.pickTiming?.A || [] },
        B: { players: g.marketTiming?.B || [], picks: g.pickTiming?.B || [] }
      };
      for (const [letter, team] of Object.entries(sides)) {
        const handle = team?.rosterId; if (handle == null) continue;
        const other = letter === 'A' ? 'B' : 'A';
        for (const m of marksBySide[letter].players) {
          const assetKey = 'player:' + m.id;
          existingTimingIndex.set(`${txid}|${handle}|buy|${assetKey}`, m);
        }
        for (const m of marksBySide[letter].picks) {
          const assetKey = 'pick:' + m.id;
          existingTimingIndex.set(`${txid}|${handle}|buy|${assetKey}`, m);
        }
        // What this manager sent is what the other side received.
        for (const m of marksBySide[other].players) existingTimingIndex.set(`${txid}|${handle}|sale|player:${m.id}`, m);
        for (const m of marksBySide[other].picks) existingTimingIndex.set(`${txid}|${handle}|sale|pick:${m.id}`, m);
      }
    }
    function gradeContextFor(txid) {
      const g = gradedByTx.get(String(txid)); if (!g) return null;
      return {
        exists: true, transactionId: String(txid), bucket: g.bucket ?? null, grade: g.grade ?? null,
        fairness: g.fairness || null, valuedAt: g.valuedAt || null, anyMissingValue: !!g.anyMissingValue,
        marketReturn: g.marketReturn || null,
        strategy: g.historicalStrategy ? { A: summarizeStrategy(g.historicalStrategy.A), B: summarizeStrategy(g.historicalStrategy.B) } : null,
        competitiveContext: g.competitiveContext ? { A: summarizeContext(g.competitiveContext.A), B: summarizeContext(g.competitiveContext.B) } : null,
        realizedImprovement: g.realizedImprovement || null,
        allocatedOutcome: g.allocatedOutcome || null,
        sides: { A: g.teamA ? { handle: String(g.teamA.rosterId), teamName: g.teamA.teamName || null } : null, B: g.teamB ? { handle: String(g.teamB.rosterId), teamName: g.teamB.teamName || null } : null }
      };
    }

    /* ---------- Apply events ---------- */
    let appliedEvents = 0, skippedEvents = 0, draftEventsApplied = 0, txEventsApplied = 0;
    const txTouchAt = new Map(); // assetKey -> [{at, transactionId}] for same-instant ambiguity detection
    function noteTouch(assetKey, ev) {
      if (!finite(ev.at)) return;
      const key = assetKey;
      const prev = txTouchAt.get(key);
      if (prev && prev.at === ev.at && prev.eventId !== ev.id) {
        addIssue('ambiguous-same-time-transfer', 'warning', { assetKey, firstEventId: prev.eventId, secondEventId: ev.id, at: ev.at });
        ev.issues.push('ambiguous-same-time-transfer');
      }
      txTouchAt.set(key, { at: ev.at, eventId: ev.id });
    }

    function applyDraft(ev) {
      const sel = ev.sel;
      const selecting = String(sel.selectingHandle);
      let pickSpell = null, pickAsset = null;
      if (sel.draftKind === 'rookie' && sel.originalHandle != null) {
        const pickKey = `pick:${sel.season}-${sel.round}-${sel.originalHandle}`;
        pickAsset = ensureAsset(pickKey);
        if (!pickAsset) {
          addIssue('invalid-pick-key', 'error', { assetKey: pickKey, eventId: ev.id, season: sel.season, round: sel.round, originalHandle: sel.originalHandle });
          ev.issues.push('invalid-pick-key');
        } else {
          let open = openSpellOfAsset(pickKey);
          if (!open) {
            if (pickAsset.spells.length === 0) {
              const own = String(sel.originalHandle) === selecting;
              open = createSpell(pickAsset, selecting, null, {
                acquiredAt: null, acquisitionType: own ? 'original-own-pick' : 'prior-transfer-unobserved', acquisitionSeason: null,
                acquisitionCost: own ? { type: 'own-draft-capital', draftSeason: pickAsset.pick?.season, draftRound: pickAsset.pick?.round, known: true, basis: 'Original own future pick right held before observed events' } : { type: 'unobserved-prior-acquisition', known: false },
                provenanceIncomplete: !own, slotMeta: pickAsset.meta.lastSlotMeta || null, originHeldAtObservationStart: true
              });
              if (!own) addIssue('draft-pick-right-transfer-unobserved', 'warning', { assetKey: pickKey, eventId: ev.id, selectingHandle: selecting, originalHandle: String(sel.originalHandle) });
            } else {
              addIssue('draft-pick-custody-reopened', 'warning', { assetKey: pickKey, eventId: ev.id, selectingHandle: selecting });
              ev.issues.push('draft-pick-custody-reopened');
              open = createSpell(pickAsset, selecting, null, {
                acquiredAt: null, acquisitionType: 'custody-reopened-unverified', acquisitionSeason: null, acquisitionCost: { type: 'unknown', known: false },
                provenanceIncomplete: true, slotMeta: pickAsset.meta.lastSlotMeta || null, originHeldAtObservationStart: true
              });
            }
          }
          if (open && open.owner !== selecting) {
            addIssue('draft-pick-custody-mismatch', 'warning', { assetKey: pickKey, eventId: ev.id, holder: open.owner, selectingHandle: selecting });
            ev.issues.push('draft-pick-custody-mismatch');
            closeSpell(open, ev, { dispositionType: 'draft-conversion', toHandle: selecting, inferred: true, note: 'draft-custody-mismatch', dispositionSlotMeta: open.slotMeta || pickAsset.meta.lastSlotMeta || null });
          } else if (open) {
            closeSpell(open, ev, { dispositionType: 'draft-conversion', toHandle: selecting, inferred: false, dispositionSlotMeta: open.slotMeta || pickAsset.meta.lastSlotMeta || null });
          }
          pickSpell = open;
          noteTouch(pickKey, ev);
        }
      }
      const playerKey = 'player:' + sel.playerId;
      const sp = acquireAsset(playerKey, selecting, ev, {
        acquisitionType: sel.draftKind === 'startup' ? 'startup-draft' : 'rookie-draft',
        acquisitionCost: draftCost(sel), acquisitionFromHandle: null,
        viaDraft: { draftId: sel.draftId, draftKind: sel.draftKind, season: sel.season, round: sel.round, slot: sel.slot, overall: sel.overall, originalHandle: sel.originalHandle, selectingHandle: selecting, atBasis: sel.atBasis || null },
        provenanceIncomplete: false, continuity: null, slotMeta: null,
        previousSpellId: pickSpell ? undefined : undefined
      });
      if (pickSpell && sp) addEdge(pickSpell, sp, ev.id, selecting, 'draft-conversion', false);
      if (sp && pickSpell) { sp.viaPickRightSpellId = pickSpell.spellId; sp.previousSpellId = null; sp.continuity = null; }
      if (pickAsset) {
        pickAsset.meta.convertedToPlayerId = sel.playerId; pickAsset.meta.convertedAt = ev.at; pickAsset.meta.conversionEventId = ev.id; pickAsset.meta.conversionPickSpellId = pickSpell?.spellId || null;
        if (pickSpell) pickSpell.convertedToPlayerId = sel.playerId;
      }
      noteTouch(playerKey, ev);
      draftEventsApplied++;
    }

    function applyTransaction(ev) {
      const tx = ev.tx, type = ev.eventType;
      // 1. Player drops close existing spells. Drops and adds are never paired.
      for (const d of tx.drops || []) {
        const assetKey = 'player:' + d.playerId, from = d.fromHandle != null ? String(d.fromHandle) : null;
        if (from == null) { addIssue('drop-missing-owner', 'warning', { assetKey, eventId: ev.id }); ev.issues.push('drop-missing-owner'); continue; }
        const open = openSpellOfAsset(assetKey);
        if (!open) { addIssue('drop-no-open-spell', 'warning', { assetKey, eventId: ev.id, owner: from, dispositionType: type }); ev.issues.push('drop-no-open-spell'); continue; }
        const mismatched = open.owner !== from;
        if (mismatched) {
          addIssue('drop-owner-mismatch', 'warning', { assetKey, eventId: ev.id, recordedFrom: from, openOwner: open.owner });
          ev.issues.push('drop-owner-mismatch');
        }
        const dispositionType = type === 'trade' ? 'trade' : type === 'waiver' ? 'waiver-drop' : type === 'free_agent' ? 'free-agent-drop' : type === 'commissioner' ? 'commissioner' : 'drop';
        const addFor = type === 'trade' ? (tx.adds || []).find(a => String(a.playerId) === String(d.playerId)) : null;
        const dest = addFor && addFor.toHandle != null ? String(addFor.toHandle) : null;
        closeSpell(open, ev, { dispositionType, toHandle: dest && dest !== from ? dest : null, inferred: mismatched, note: mismatched ? 'drop-owner-mismatch' : null, dispositionSlotMeta: open.slotMeta || null });
        noteTouch(assetKey, ev);
      }
      // 2. Player adds open new ownership periods. A trade package is shared;
      // no outgoing asset is assigned to a specific incoming asset.
      for (const a of tx.adds || []) {
        const assetKey = 'player:' + a.playerId, to = a.toHandle != null ? String(a.toHandle) : null;
        if (to == null) { addIssue('add-missing-owner', 'warning', { assetKey, eventId: ev.id }); ev.issues.push('add-missing-owner'); continue; }
        if (type === 'trade' && a.fromHandle == null) { addIssue('trade-add-missing-from-owner', 'warning', { assetKey, eventId: ev.id, to }); ev.issues.push('trade-add-missing-from-owner'); }
        const open = openSpellOfAsset(assetKey);
        let priorClosedThisEvent = null;
        if (open) {
          if (open.owner === to) {
            addIssue('duplicate-add-same-owner', 'warning', { assetKey, eventId: ev.id, owner: to }); ev.issues.push('duplicate-add-same-owner');
            continue;
          }
          priorClosedThisEvent = open;
          closeSpell(open, ev, { dispositionType: 'implied-exit-missing-drop', toHandle: to, inferred: true, note: 'add-while-open-elsewhere', dispositionSlotMeta: open.slotMeta || null });
          addIssue('add-while-open-elsewhere', 'warning', { assetKey, eventId: ev.id, from: open.owner, to }); ev.issues.push('add-while-open-elsewhere');
        } else {
          const asset = ensureAsset(assetKey);
          priorClosedThisEvent = [...asset.spells].reverse().find(sp => sp.status === 'closed' && sp.dispositionEventId === ev.id) || null;
        }
        const sp = acquireAsset(assetKey, to, ev, {
          acquisitionType: type === 'trade' ? 'trade' : type === 'waiver' ? 'waiver' : type === 'free_agent' ? 'free_agent' : type === 'commissioner' ? 'commissioner' : type,
          acquisitionFromHandle: a.fromHandle, acquisitionCost: acquisitionCostFor(ev, 'player'),
          provenanceIncomplete: type === 'trade' && !priorClosedThisEvent, continuity: 'asset-continuity'
        });
        if (type === 'trade' && !priorClosedThisEvent) {
          addIssue('trade-add-without-open-spell', 'warning', { assetKey, eventId: ev.id, to });
          ev.issues.push('trade-add-without-open-spell');
        }
        noteTouch(assetKey, ev);
      }
      // 3. Pick rights move as their own assets. Their original owner is fixed;
      // only observed custody changes hands.
      for (const pk of tx.draftPicks || []) {
        if (!pk.key) { addIssue('incomplete-pick-transfer', 'error', { transactionId: ev.transactionId, pick: { season: pk.season, round: pk.round, original: pk.originalHandle, previous: pk.previousOwnerHandle, owner: pk.ownerHandle } }); ev.issues.push('incomplete-pick-transfer'); continue; }
        const assetKey = pk.key, receiver = pk.ownerHandle != null ? String(pk.ownerHandle) : null, sender = pk.previousOwnerHandle != null ? String(pk.previousOwnerHandle) : null;
        if (receiver == null) { addIssue('pick-transfer-missing-receiver', 'warning', { assetKey, eventId: ev.id }); ev.issues.push('pick-transfer-missing-receiver'); continue; }
        if (sender != null && sender === receiver) { addIssue('self-pick-transfer', 'info', { assetKey, eventId: ev.id, owner: sender }); continue; }
        const asset = ensureAsset(assetKey, { slotMeta: pk.slot || null });
        if (!asset) { addIssue('invalid-pick-key', 'error', { assetKey, eventId: ev.id, source: 'transaction-draft-pick' }); ev.issues.push('invalid-pick-key'); continue; }
        const slotMeta = pk.slot || asset.meta.lastSlotMeta || null;
        let open = openSpellOfAsset(assetKey);
        if (!open) {
          const original = asset.pick?.originalHandle != null ? String(asset.pick.originalHandle) : null;
          if (asset.spells.length === 0) {
            const startsOwn = sender != null && sender === original;
            open = createSpell(asset, sender || receiver, null, {
              acquiredAt: null, acquisitionType: startsOwn ? 'original-own-pick' : 'prior-transfer-unobserved', acquisitionSeason: null,
              acquisitionCost: startsOwn ? { type: 'own-draft-capital', draftSeason: asset.pick?.season, draftRound: asset.pick?.round, known: true, basis: 'Original own future pick right held before observed events' } : { type: 'unobserved-prior-acquisition', known: false },
              provenanceIncomplete: !startsOwn, slotMeta, originHeldAtObservationStart: true
            });
            if (!startsOwn) addIssue('pick-right-prior-transfer-unobserved', 'info', { assetKey, eventId: ev.id, holder: open.owner });
          } else {
            const holder = sender || receiver;
            open = createSpell(asset, holder, null, {
              acquiredAt: null, acquisitionType: 'custody-reopened-unverified', acquisitionSeason: null, acquisitionCost: { type: 'unknown', known: false },
              provenanceIncomplete: true, slotMeta, originHeldAtObservationStart: true
            });
            addIssue('pick-transfer-without-open-spell', 'warning', { assetKey, eventId: ev.id, holder });
          }
        }
        if (!open) { addIssue('pick-transfer-no-holder', 'error', { assetKey, eventId: ev.id }); ev.issues.push('pick-transfer-no-holder'); continue; }
        const mismatch = sender != null && open.owner !== sender;
        if (mismatch) {
          addIssue('pick-transfer-sender-mismatch', 'warning', { assetKey, eventId: ev.id, recordedSender: sender, openOwner: open.owner });
          ev.issues.push('pick-transfer-sender-mismatch');
        }
        const actualSender = open.owner;
        closeSpell(open, ev, { dispositionType: type === 'trade' ? 'trade' : 'pick-transfer', toHandle: receiver, inferred: mismatch, note: mismatch ? 'pick-transfer-sender-mismatch' : null, dispositionSlotMeta: slotMeta });
        const recvSpell = acquireAsset(assetKey, receiver, ev, {
          acquisitionType: type === 'trade' ? 'trade' : type,
          acquisitionFromHandle: actualSender, acquisitionCost: acquisitionCostForPickTransfer(ev), provenanceIncomplete: mismatch || !sender, slotMeta, continuity: 'asset-continuity'
        });
        if (recvSpell && slotMeta) { recvSpell.slotMeta = slotMeta; }
        asset.meta.lastSlotMeta = slotMeta || asset.meta.lastSlotMeta || null;
        if (recvSpell) recvSpell.acquisitionFromHandle = actualSender;
        noteTouch(assetKey, ev);
      }
      // 4. Trade consideration edges: every outgoing asset of a manager in the
      // event shares the whole incoming package of that manager. This is a
      // many-to-many relation, never a one-to-one pairing.
      if (type === 'trade') {
        for (const [owner, side] of Object.entries(ev.sides)) {
          const sent = side.sentSpells || [], recv = side.receivedSpells || [];
          if (!sent.length || !recv.length) continue;
          const shared = sent.length > 1 || recv.length > 1;
          for (const a of sent) for (const b of recv) {
            const sa = spells.get(a), sb = spells.get(b);
            if (sa && sb) addEdge(sa, sb, ev.id, owner, 'trade-consideration', shared);
          }
        }
      }
      txEventsApplied++;
    }

    for (const ev of events) {
      if (ev.skipped) { skippedEvents++; continue; }
      if (ev.kind === 'draft') applyDraft(ev); else applyTransaction(ev);
      ev.applied = true; appliedEvents++;
    }

    /* ---------- Cutoff roster and current-pick verification / placeholders ---------- */
    const currentTeams = Array.isArray(lc.currentTeams) ? lc.currentTeams : [];
    const currentRosterByTeam = new Map();
    for (const t of currentTeams) if (t?.handle != null) currentRosterByTeam.set(String(t.handle), new Set((t.rosterPlayers || []).map(String)));
    const latestSeason = seasons.length ? seasons[seasons.length - 1] : null;
    const latestSeasonNum = latestSeason ? Number(latestSeason.season) : Number(lc.currentSeason) || null;
    // Verify open player spells against the current roster snapshot (latest league).
    for (const sp of [...spells.values()]) {
      if (sp.assetType !== 'player' || sp.status !== 'open') continue;
      const pid = sp.assetKey.slice(7);
      if (sp.owner == null) continue;
      if (currentRosterByTeam.size === 0) { sp.custodyUnverifiedAtCutoff = true; continue; }
      const roster = currentRosterByTeam.get(sp.owner);
      if (!roster) { sp.custodyUnverifiedAtCutoff = true; addIssue('open-spell-owner-not-in-current-league', 'info', { spellId: sp.spellId, assetKey: sp.assetKey, owner: sp.owner }); }
      else if (!roster.has(pid)) { sp.custodyUnverifiedAtCutoff = true; addIssue('open-spell-not-on-current-roster', 'warning', { spellId: sp.spellId, assetKey: sp.assetKey, owner: sp.owner }); }
      else sp.snapshotVerified = true;
    }
    // Current roster players whose acquisition transaction was not observed get
    // an explicitly marked unobserved-origin holding. No acquisition time,
    // cost or pre-observation production is invented.
    if (currentTeams.length) {
      for (const t of currentTeams) {
        const handle = String(t.handle);
        for (const pid of t.rosterPlayers || []) {
          const key = 'player:' + pid;
          const open = openSpellOfAsset(key);
          if (open) {
            if (open.owner !== handle && !open.custodyMismatch) {
              open.custodyMismatch = true; open.custodyUnverifiedAtCutoff = true;
              addIssue('current-roster-mismatch', 'warning', { assetKey: key, openOwner: open.owner, rosterOwner: handle });
            }
            continue;
          }
          const asset = ensureAsset(key);
          const prev = lastSpell(asset);
          if (prev && prev.status === 'closed') addIssue('current-roster-reacquisition-unobserved', 'warning', { assetKey: key, owner: handle, previousDisposition: prev.dispositionType });
          const sp = createSpell(asset, handle, null, {
            acquiredAt: null, acquisitionType: 'unobserved-origin', acquisitionSeason: null,
            acquisitionCost: { type: 'unobserved-origin', known: false, basis: 'Player is on the current roster but no acquisition event was observed in the loaded history' },
            provenanceIncomplete: true, originUnobserved: true, previousSpellId: prev ? prev.spellId : null, continuity: prev ? 'asset-continuity-reacquisition' : null
          });
          sp.originHeldAtObservationStart = true; sp.snapshotVerified = true;
          addIssue('current-player-origin-unobserved', 'info', { assetKey: key, owner: handle });
        }
      }
    }
    // Current/future picks from the league pick ledger cross-check custody and
    // seed own or prior-transfer rights that never appeared in a trade event.
    let pickSnapshotMissing = 0;
    const snapshotPickKeys = new Set();
    for (const cp of lc.currentPicks || []) {
      const key = cp.assetKey || `pick:${cp.season}-${cp.round}-${cp.originalHandle}`;
      const asset = ensureAsset(key);
      if (!asset) { addIssue('invalid-pick-key', 'error', { assetKey: key, source: 'currentPicks' }); continue; }
      snapshotPickKeys.add(key);
      const owner = String(cp.ownerHandle), original = String(cp.originalHandle);
      asset.meta.currentSnapshotValue = finite(cp.value) ? cp.value : null;
      asset.meta.currentSnapshotOwner = owner;
      asset.meta.currentSnapshotOriginal = original;
      let open = openSpellOfAsset(key);
      if (open) {
        if (open.owner !== owner) { open.custodyMismatch = true; addIssue('pick-custody-mismatch', 'warning', { assetKey: key, openOwner: open.owner, snapshotOwner: owner }); }
        else open.snapshotVerified = true;
      } else if (asset.spells.length === 0) {
        const own = owner === original;
        const sp = createSpell(asset, owner, null, {
          acquiredAt: null, acquisitionType: own ? 'original-own-pick' : 'prior-transfer-unobserved', acquisitionSeason: null,
          acquisitionCost: own ? { type: 'own-draft-capital', draftSeason: asset.pick?.season, draftRound: asset.pick?.round, known: true, basis: 'Original own future pick right held before observed events' } : { type: 'unobserved-prior-acquisition', known: false },
          provenanceIncomplete: !own, originHeldAtObservationStart: true
        });
        sp.snapshotVerified = true;
        if (!own) addIssue('unobserved-prior-pick-transfer', 'info', { assetKey: key, owner, original });
      } else {
        addIssue('current-pick-not-open', 'warning', { assetKey: key, owner, snapshotStatus: 'converted/closed in events' });
      }
    }
    for (const asset of assets.values()) {
      if (asset.type !== 'pick') continue;
      const open = openSpellOfAsset(asset.assetKey);
      if (open && !snapshotPickKeys.has(asset.assetKey) && asset.pick && asset.pick.season >= (Number(lc.currentSeason) || Number(latestSeasonNum) || 0)) pickSnapshotMissing++;
    }
    if (pickSnapshotMissing > 0) addIssue('open-picks-missing-from-snapshot', 'info', { count: pickSnapshotMissing });

    /* ---------- Price, production, horizons and spell classification ---------- */
    const evidence = seasons.map(s => s.evidence).filter(Boolean).map(ev => ({
      ...ev, through: Math.max(Number(ev.through) || 0, Number(ev.playoffThrough) || 0)
    }));
    const allSpells = [...spells.values()].sort((a, b) => (a.acquiredAt ?? Infinity) - (b.acquiredAt ?? Infinity) || a.seq - b.seq);

    function existingMarkFor(txId, owner, role, assetKey) {
      if (!txId || owner == null) return null;
      const mark = existingTimingIndex.get(`${txId}|${owner}|${role}|${assetKey}`);
      return mark ? { mark, normalized: normalizeExistingTiming(mark) } : null;
    }

    function computePrior30FromQuotes(assetKey, baseQuote, baseMs, slotMeta, asset) {
      if (!usableQuote(baseQuote) || !finite(baseMs)) return null;
      const priorAt = baseMs - 30 * DAY;
      const pq = quoteAt(lc, assetKey, priorAt, slotMeta, freshDays);
      if (!usableQuote(pq)) return { prior30ChangePct: null, priorDate: pq.date || null, source: 'lifecycle dated quotes (prior quote unavailable)' };
      return { prior30ChangePct: round(100 * (baseQuote.value - pq.value) / pq.value, 2), priorValue: pq.value, priorDate: pq.date, source: 'lifecycle dated quotes' };
    }

    function productionForSpell(sp) {
      if (sp.assetType !== 'player') return { status: 'not-applicable', reason: 'Draft picks do not score fantasy points; player production starts after conversion', starts: 0, bench: 0, points: 0, benchPoints: 0, pointWeeks: 0, benchPointWeeks: 0, covered: 0, missing: 0, excluded: 0, partial: false, benchPartial: false, bySeason: [], usage: [], replacementAdjusted: null, from: null, until: null };
      if (sp.originUnobserved || sp.acquiredAt == null) return { status: 'unavailable', reason: 'Acquisition time was not observed; production is not attributed to any manager', starts: null, bench: null, points: null, benchPoints: null, pointWeeks: null, benchPointWeeks: null, covered: null, missing: null, excluded: null, partial: true, benchPartial: true, bySeason: [], usage: [], replacementAdjusted: null, from: null, until: null };
      if (!Vault || typeof Vault.ownershipProduction !== 'function' || !evidence.length) return { status: 'unavailable', reason: 'Ownership production evidence is unavailable', starts: null, bench: null, points: null, benchPoints: null, pointWeeks: null, benchPointWeeks: null, covered: null, missing: null, excluded: null, partial: true, benchPartial: true, bySeason: [], usage: [], replacementAdjusted: null, from: null, until: null };
      const node = { asset: sp.assetKey, acquiredAt: sp.acquiredAt, departedAt: sp.status === 'closed' ? sp.departedAt : undefined, status: sp.closureInferred ? 'uncertain-transfer' : undefined };
      const p = Vault.ownershipProduction(node, sp.owner, evidence, asOf, {
        replacementLevels, playersDb: playerInfo,
        posOf: pid => playerInfo[String(pid)]?.fantasyPos || playerInfo[String(pid)]?.position || null
      });
      if (!p) return { status: 'unavailable', reason: 'Ownership production returned unavailable', starts: null, bench: null, points: null, benchPoints: null, pointWeeks: null, benchPointWeeks: null, covered: null, missing: null, excluded: null, partial: true, benchPartial: true, bySeason: [], usage: [], replacementAdjusted: null, from: null, until: null };
      const status = p.covered === 0 ? 'no-observed-weeks' : p.partial ? 'partial' : 'known';
      const ra = p.covered === 0 ? null : p.replacementAdjusted ? {
        status: p.replacementAdjusted.status, starter: p.replacementAdjusted.starter, bench: p.replacementAdjusted.bench, total: p.replacementAdjusted.total,
        eligibleStarts: p.replacementAdjusted.eligibleStarts, eligibleBench: p.replacementAdjusted.eligibleBench, missing: p.replacementAdjusted.missing,
        partial: !!p.replacementAdjusted.partial, position: p.replacementAdjusted.position, replacementLevel: p.replacementAdjusted.replacementLevel,
        basis: p.replacementAdjusted.basis
      } : null;
      return {
        status, starts: p.starts, bench: p.bench, points: p.points, starterPoints: p.points, benchPoints: p.benchPoints,
        pointWeeks: p.pointWeeks, benchPointWeeks: p.benchPointWeeks, covered: p.covered, missing: p.missing, excluded: p.excluded,
        partial: !!p.partial, benchPartial: !!p.benchPartial, bySeason: p.bySeason || [], usage: p.usage || [],
        replacementAdjusted: ra, from: p.from, until: p.until ?? (sp.status === 'closed' ? sp.departedAt : asOf),
        note: p.partial ? 'Missing or mixed weeks are withheld; starter points are null when any starter scoring week is unknown.' : null
      };
    }

    function postSaleScoringFor(sp) {
      if (sp.assetType !== 'player' || sp.status !== 'closed' || !finite(sp.departedAt)) return null;
      const pid = sp.assetKey.slice(7);
      const ownedUsage = sp.production?.usage || [];
      let ownedPts = 0, ownedWeeks = 0;
      for (const u of ownedUsage) if (finite(u.points)) { ownedPts += u.points; ownedWeeks++; }
      let postPts = 0, postWeeks = 0;
      for (const ev of evidence) {
        const season = Number(ev.season); if (!Number.isFinite(season)) continue;
        const sep1 = new Date(Date.UTC(season, 8, 1));
        const kickoff = Date.UTC(season, 8, 1 + (8 - sep1.getUTCDay()) % 7 + 3);
        let completedAtSale = 0;
        if (sp.departedAt >= kickoff) {
          const days = Math.floor((sp.departedAt - kickoff) / DAY);
          // Approximate completed Sleeper scoring weeks at the transfer date.
          completedAtSale = Math.max(0, Math.min(Number(ev.through) || 0, Math.floor(days / 7) + 1));
        }
        const through = Number(ev.through) || 0;
        for (let w = completedAtSale + 1; w <= through; w++) {
          const rows = ev.matchups?.get?.(w) || (ev.matchups && ev.matchups[w]);
          if (!Array.isArray(rows)) continue;
          const rowsWith = rows.filter(r => Array.isArray(r?.players) && r.players.map(String).includes(pid) && finite(r.players_points?.[pid]));
          if (rowsWith.length !== 1) continue;
          postPts += Number(rowsWith[0].players_points[pid]); postWeeks++;
        }
      }
      if (postWeeks < 2 || ownedWeeks < 2) return { status: 'insufficient', ownedWeeks, postWeeks, ownedAvg: ownedWeeks ? round(ownedPts / ownedWeeks, 2) : null, postAvg: postWeeks ? round(postPts / postWeeks, 2) : null, declinePct: null };
      const ownedAvg = ownedPts / ownedWeeks, postAvg = postPts / postWeeks;
      return { status: 'known', ownedWeeks, postWeeks, ownedAvg: round(ownedAvg, 2), postAvg: round(postAvg, 2), declinePct: ownedAvg > 0 ? round(100 * (postAvg - ownedAvg) / ownedAvg, 2) : null, basis: 'observed weekly scoring in loaded matchups after the sale; not a projection' };
    }

    function classifyAcquisition(sp) {
      const hz = sp.acquisitionHorizons;
      const h90 = horizonsByDay(hz, 90), h30 = horizonsByDay(hz, 30);
      const mature90 = h90 && h90.mature && h90.status === 'dated' && finite(h90.changePct);
      const mature30 = h30 && h30.mature && h30.status === 'dated' && finite(h30.changePct);
      let boughtBeforeAppreciation = false, appHorizon = null;
      if (mature90 && h90.changePct >= 10) { boughtBeforeAppreciation = true; appHorizon = 90; }
      else if (mature30 && h30.changePct >= 10) { boughtBeforeAppreciation = true; appHorizon = 30; }
      const prior30 = sp.prior30?.prior30ChangePct;
      const rangePos = sp.acquisitionRange?.position ?? hz?.range?.position ?? null;
      const boughtAtDiscount = (finite(prior30) && prior30 <= -5) || (finite(rangePos) && rangePos < 40);
      const prod = sp.production;
      const productive = sp.assetType === 'player' && prod && ['known', 'partial'].includes(prod.status) && (
        (finite(prod.starts) && prod.starts > 0 && (finite(prod.starterPoints) && prod.starterPoints > 0 || finite(prod.replacementAdjusted?.starter) && prod.replacementAdjusted.starter > 0))
      );
      return {
        boughtBeforeAppreciation, appreciationHorizonDays: appHorizon,
        boughtAtDiscount, discountBasis: finite(prior30) && prior30 <= -5 ? 'prior-30-day price decline' : (finite(rangePos) && rangePos < 40 ? 'below prior 90-day range' : null),
        productiveAssetAtDiscount: !!(boughtAtDiscount && productive),
        prior30ChangePct: numOrNull(prior30), rangePosition: numOrNull(rangePos),
        horizonChangePct: Object.fromEntries(HORIZONS.map(d => { const h = horizonsByDay(hz, d); return [d, h && h.mature && h.status === 'dated' && finite(h.changePct) ? h.changePct : null]; })),
        status: hz?.status || 'unavailable', source: hz?.source || null
      };
    }

    function classifyDisposition(sp) {
      if (sp.status !== 'closed') return null;
      const hz = sp.dispositionHorizons;
      const byDay = d => horizonsByDay(hz, d);
      const isDown = d => { const h = byDay(d); return h && h.mature && h.status === 'dated' && finite(h.changePct) && h.changePct <= -5; };
      const h90 = byDay(90), h30 = byDay(30), h7 = byDay(7);
      const saleBase = sp.dispositionMarketValue, acq = sp.acquisitionMarketValue;
      const saleAtLoss = usableQuote(saleBase) && usableQuote(acq) && saleBase.value < acq.value;
      const prior30 = sp.salePrior30?.prior30ChangePct;
      const rangePos = sp.saleRange?.position ?? null;
      const saleHigh = (finite(rangePos) && rangePos >= 70) || (finite(prior30) && prior30 >= 5) || (usableQuote(saleBase) && usableQuote(acq) && saleBase.value >= acq.value * 1.2);
      const saleLow = (finite(rangePos) && rangePos < 50) || (finite(prior30) && prior30 < 0) || saleAtLoss;
      const post = postSaleScoringFor(sp);
      const soldBeforeDepreciation = isDown(90) || isDown(30);
      const avoidedHorizons = {}, missedHorizons = {}, evaluations = {};
      for (const d of HORIZONS) {
        const h = byDay(d);
        if (h && h.mature && h.status === 'dated' && finite(h.value) && usableQuote(saleBase)) {
          avoidedHorizons[d] = h.change < 0 ? -h.change : 0;
          missedHorizons[d] = h.change > 0 ? h.change : 0;
          evaluations[d] = { value: h.value, change: h.change, changePct: h.changePct, quoteDate: h.quoteDate };
        } else { avoidedHorizons[d] = null; missedHorizons[d] = null; evaluations[d] = null; }
      }
      const anyDown = isDown(90) || isDown(30) || isDown(7);
      return {
        soldBeforeDepreciation, soldBeforeDeclineHorizons: Object.fromEntries(HORIZONS.map(d => [d, isDown(d)])),
        soldAtLoss: saleAtLoss, saleBelowPrior30: finite(prior30) && prior30 < 0, saleRangePosition: numOrNull(rangePos),
        soldLowButAvoidedLoss: !!(saleLow && (isDown(90) || isDown(30) || isDown(7))),
        soldHighBeforeDecline: !!(saleHigh && (anyDown || (post?.status === 'known' && finite(post.declinePct) && post.declinePct <= -15))),
        soldHighBeforeDecliningProduction: !!(saleHigh && post?.status === 'known' && finite(post.declinePct) && post.declinePct <= -15),
        avoidedDepreciationByHorizon: avoidedHorizons, missedAppreciationByHorizon: missedHorizons,
        horizonEvaluations: evaluations, postSaleScoring: post, horizonSource: hz?.source || null,
        horizonStatus: hz?.status || 'unavailable'
      };
    }

    for (const sp of allSpells) {
      const asset = assets.get(sp.assetKey);
      const slotMeta = sp.slotMeta || asset.meta.lastSlotMeta || null;
      if (sp.acquisitionSeason == null && sp.acquiredAt != null) {
        const ev = events.find(e => e.id === sp.acquisitionEventId);
        if (ev) sp.acquisitionSeason = Number(ev.season);
      }
      if (sp.acquisitionManagerId == null) sp.acquisitionManagerId = managerAtSeason(lc, sp.owner, sp.acquisitionSeason);
      // Acquisition quote and market value.
      if (sp.acquisitionQuote === undefined) {
        sp.acquisitionMarketValue = sp.acquiredAt == null
          ? { status: 'unavailable', value: null, date: null, quoteAt: null, ageDays: null, reason: sp.acquisitionType === 'original-own-pick' ? 'Original own pick right existed before observed events; acquisition market value is not dated' : 'Acquisition time is not observed' }
          : quoteAt(lc, sp.assetKey, sp.acquiredAt, slotMeta, freshDays);
      } else {
        sp.acquisitionMarketValue = sp.acquisitionQuote;
      }
      // Disposition or current quote.
      if (sp.status === 'closed') {
        if (sp.dispositionQuote === undefined) sp.dispositionMarketValue = sp.departedAt == null ? { status: 'unavailable', value: null, date: null, quoteAt: null, ageDays: null, reason: 'disposition time unavailable' } : quoteAt(lc, sp.assetKey, sp.departedAt, sp.dispositionSlotMeta || slotMeta, freshDays);
        else sp.dispositionMarketValue = sp.dispositionQuote;
        sp.currentMarketValue = null;
      } else {
        const q = quoteAt(lc, sp.assetKey, asOf, slotMeta, freshDays);
        if (sp.assetType === 'pick' && !usableQuote(q) && finite(asset.meta.currentSnapshotValue)) {
          const snap = asset.meta.currentSnapshotValue;
          sp.displayCurrentValue = { value: snap, status: 'snapshot-only', date: isoDate(asOf), basis: 'Vault current team pick value (not a dated history quote)', quoteAt: null, ageDays: null, reason: q?.status || 'dated quote unavailable' };
        } else sp.displayCurrentValue = q;
        sp.currentMarketValue = q;
      }
      sp.market = marketChangeOf(sp.acquisitionMarketValue, sp.status === 'closed' ? sp.dispositionMarketValue : sp.currentMarketValue, sp.status === 'closed');
      // Production and replacement-adjusted contribution.
      sp.production = productionForSpell(sp);

      // Acquisition timing: reuse existing trade timing marks when present.
      const buyExisting = existingMarkFor(sp.acquisitionTxId, sp.owner, 'buy', sp.assetKey);
      const assetConvertedAt = asset.type === 'pick' ? (asset.meta.convertedAt ?? null) : null;
      if (buyExisting?.normalized) {
        sp.acquisitionHorizons = { ...buyExisting.normalized, prior30: buyExisting.normalized.prior30, range: buyExisting.normalized.range };
        sp.linkedTiming.buy = { source: 'existing Vault trade timing mark', transactionId: sp.acquisitionTxId, baseDate: buyExisting.mark.base?.date || null };
        sp.prior30 = { prior30ChangePct: numOrNull(buyExisting.mark.prior30), priorDate: buyExisting.mark.priorDate || null, source: 'existing trade timing mark' };
        sp.acquisitionRange = buyExisting.normalized.range || null;
      } else {
        sp.acquisitionHorizons = computeHorizonSet(lc, sp.assetKey, sp.acquisitionMarketValue, sp.acquiredAt, asOf, freshDays, slotMeta, { convertedAt: assetConvertedAt });
        sp.prior30 = computePrior30FromQuotes(sp.assetKey, sp.acquisitionMarketValue, sp.acquiredAt, slotMeta, asset);
        sp.acquisitionRange = null;
      }
      // Disposition timing: reuse existing sale timing mark when present.
      if (sp.status === 'closed') {
        const saleExisting = existingMarkFor(sp.dispositionTxId, sp.owner, 'sale', sp.assetKey);
        if (saleExisting?.normalized) {
          sp.dispositionHorizons = saleExisting.normalized;
          sp.linkedTiming.sale = { source: 'existing Vault trade timing mark', transactionId: sp.dispositionTxId, baseDate: saleExisting.mark.base?.date || null };
          sp.salePrior30 = { prior30ChangePct: numOrNull(saleExisting.mark.prior30), priorDate: saleExisting.mark.priorDate || null, source: 'existing sale timing mark' };
          sp.saleRange = saleExisting.normalized.range || null;
        } else {
          sp.dispositionHorizons = computeHorizonSet(lc, sp.assetKey, sp.dispositionMarketValue, sp.departedAt, asOf, freshDays, sp.dispositionSlotMeta || slotMeta, { convertedAt: asset.type === 'pick' && asset.meta.conversionPickSpellId === sp.spellId ? asset.meta.convertedAt : null });
          sp.salePrior30 = computePrior30FromQuotes(sp.assetKey, sp.dispositionMarketValue, sp.departedAt, sp.dispositionSlotMeta || slotMeta, asset);
          sp.saleRange = null;
        }
      }
      sp.classifications.acquisition = classifyAcquisition(sp);
      sp.classifications.disposition = classifyDisposition(sp);
    }

    /* ---------- Graph indices, descendant sets, asset histories ---------- */
    const edgesByFrom = new Map(), edgesByTo = new Map();
    for (const e of edges) {
      if (!edgesByFrom.has(e.from)) edgesByFrom.set(e.from, []);
      if (!edgesByTo.has(e.to)) edgesByTo.set(e.to, []);
      edgesByFrom.get(e.from).push(e); edgesByTo.get(e.to).push(e);
    }
    const spellDescCache = new Map();
    function reachableOpenSpells(spellId, stack = new Set()) {
      if (spellDescCache.has(spellId)) return spellDescCache.get(spellId);
      const sp = spells.get(spellId); if (!sp) return new Set();
      if (stack.has(spellId)) return new Set();
      stack.add(spellId);
      const out = new Set();
      const outEdges = edgesByFrom.get(spellId) || [];
      if (!outEdges.length) {
        if (sp.status === 'open') out.add(spellId);
      } else {
        for (const e of outEdges) {
          if (!spells.has(e.to)) continue;
          for (const id of reachableOpenSpells(e.to, stack)) out.add(id);
        }
      }
      stack.delete(spellId);
      spellDescCache.set(spellId, out);
      return out;
    }
    /* ---------- Reconciled lifetime investment ledger (Vault 4.2) ----------
       Ownership spells are partitioned into connected investment components by
       the same-owner trade-consideration and draft-conversion edges only. Asset
       continuity (reacquisition) never merges components. Every root is counted
       once as capital introduced; additional roots merged into a connected trade
       package are separated from the founding root. Releases have zero proceeds.
       The accounting identity is: total capital introduced + holding-period
       appreciation + trade execution gains/losses + draft conversion impact +
       release write-offs = current descendants value (residual must be zero). */
    const UNVERIFIED_ACQUISITION_TYPES = new Set(['prior-transfer-unobserved', 'custody-reopened-unverified', 'unobserved-origin', 'unobserved-prior-acquisition']);
    const WAIVER_ACQUISITION_TYPES = new Set(['waiver', 'free_agent']);
    const WAIVER_RELEASE_TYPES = new Set(['waiver-drop', 'free-agent-drop', 'drop', 'waiver', 'free_agent']);
    const isPositiveValue = v => finite(v) && v > 0;
    function spellEndInfo(sp) {
      if (sp.status === 'open') {
        if (usableQuote(sp.currentMarketValue)) return { value: sp.currentMarketValue.value, status: 'dated', date: sp.currentMarketValue.date || null, quoteAt: sp.currentMarketValue.quoteAt ?? null };
        if (sp.displayCurrentValue && sp.displayCurrentValue.status === 'snapshot-only' && isPositiveValue(sp.displayCurrentValue.value)) return { value: sp.displayCurrentValue.value, status: 'snapshot-only', date: sp.displayCurrentValue.date || null, quoteAt: null };
        return { value: null, status: sp.currentMarketValue?.status || sp.displayCurrentValue?.status || 'unavailable', date: null, quoteAt: null };
      }
      if (usableQuote(sp.dispositionMarketValue)) return { value: sp.dispositionMarketValue.value, status: 'dated', date: sp.dispositionMarketValue.date || null, quoteAt: sp.dispositionMarketValue.quoteAt ?? null };
      return { value: null, status: sp.dispositionMarketValue?.status || 'unavailable', date: null, quoteAt: null };
    }
    const invRawIssueCache = new Map();
    function rawSpellVerificationIssues(sp) {
      if (invRawIssueCache.has(sp.spellId)) return invRawIssueCache.get(sp.spellId);
      const out = [];
      if (sp.originUnobserved || UNVERIFIED_ACQUISITION_TYPES.has(sp.acquisitionType)) out.push('unresolved-origin');
      if (sp.provenanceIncomplete) out.push('provenance-incomplete');
      if (sp.closureInferred) out.push('inferred-transfer');
      if (sp.custodyMismatch) out.push('custody-mismatch');
      if (sp.custodyUnverifiedAtCutoff) out.push('custody-unverified');
      if (sp.status === 'open' && (currentTeams.length > 0 || (lc.currentPicks || []).length > 0) && sp.snapshotVerified !== true) out.push('current-custody-unverified');
      if (sp.acquisitionType === 'rookie-draft' && sp.viaPickRightSpellId) {
        const pk = spells.get(sp.viaPickRightSpellId);
        if (pk && (pk.closureInferred || pk.provenanceIncomplete || String(pk.owner) !== String(sp.owner))) out.push('draft-custody-mismatch');
      }
      const result = [...new Set(out)];
      invRawIssueCache.set(sp.spellId, result);
      return result;
    }
    // Union-find over same-owner graph edges (trade consideration + draft conversion).
    const invParent = new Map();
    function invFind(x) { let p = invParent.get(x); if (p === undefined) { invParent.set(x, x); return x; } while (p !== invParent.get(p)) { invParent.set(p, invParent.get(invParent.get(p))); p = invParent.get(p); } return p; }
    function invUnion(a, b) { const ra = invFind(a), rb = invFind(b); if (ra !== rb) invParent.set(rb, ra); }
    for (const sp of allSpells) invFind(sp.spellId);
    const invEdges = edges.filter(e => { const a = spells.get(e.from), b = spells.get(e.to); return a && b && String(a.owner) === String(b.owner); });
    for (const e of invEdges) invUnion(e.from, e.to);
    const invRootOf = new Map(); for (const sp of allSpells) invRootOf.set(sp.spellId, invFind(sp.spellId));
    const invGroups = new Map(); for (const sp of allSpells) { const k = invRootOf.get(sp.spellId); if (!invGroups.has(k)) invGroups.set(k, []); invGroups.get(k).push(sp); }
    const invEventById = new Map(); for (const ev of events) if (ev.id != null) invEventById.set(ev.id, ev);
    const invConvEdgesByGroup = new Map();
    for (const e of invEdges) if (e.kind === 'draft-conversion') { const k = invRootOf.get(e.from); if (!invConvEdgesByGroup.has(k)) invConvEdgesByGroup.set(k, []); invConvEdgesByGroup.get(k).push(e); }
    const invIncoming = new Map(), invOutgoing = new Map();
    for (const e of invEdges) {
      if (!invIncoming.has(e.to)) invIncoming.set(e.to, []); invIncoming.get(e.to).push(e);
      if (!invOutgoing.has(e.from)) invOutgoing.set(e.from, []); invOutgoing.get(e.from).push(e);
    }
    const invTradeSides = new Map(); // group key -> [{ev, owner, sentIds, recvIds}]
    for (const ev of events) {
      if (ev.kind !== 'transaction' || ev.eventType !== 'trade' || !ev.applied) continue;
      for (const [owner, side] of Object.entries(ev.sides || {})) {
        const sentIds = (side.sentSpells || []).filter(id => spells.has(id));
        const recvIds = (side.receivedSpells || []).filter(id => spells.has(id));
        if (!sentIds.length && !recvIds.length) continue;
        const keys = new Set([...sentIds, ...recvIds].map(id => invRootOf.get(id)));
        for (const k of keys) { if (!invTradeSides.has(k)) invTradeSides.set(k, []); invTradeSides.get(k).push({ ev, owner: String(owner), sentIds, recvIds }); }
      }
    }
    const invComponents = [], invComponentBySpell = new Map(), invComponentsByOwner = new Map();
    for (const [groupKey, groupSpells] of invGroups) {
      const ownerRaw = groupSpells[0]?.owner ?? null;
      const owner = ownerRaw != null ? String(ownerRaw) : null;
      const issues = [];
      const addIssue = (code, detail = {}) => { if (!issues.some(x => x.code === code && x.spellId === (detail.spellId ?? null) && x.eventId === (detail.eventId ?? null))) issues.push({ code, spellId: detail.spellId ?? null, assetKey: detail.assetKey ?? null, eventId: detail.eventId ?? null, ...detail }); };
      const perSpellIssues = new Map();
      for (const sp of groupSpells) {
        const list = rawSpellVerificationIssues(sp); perSpellIssues.set(sp.spellId, list);
        for (const code of list) addIssue(code, { spellId: sp.spellId, assetKey: sp.assetKey });
      }
      const rootsRaw = groupSpells.filter(sp => !(invIncoming.get(sp.spellId) || []).length);
      const datedQuote = q => usableQuote(q) && quoteObservationDate(q) != null;
      const rootOpeningMs = sp => finite(sp.acquiredAt) ? sp.acquiredAt : (finite(quoteTimestamp(sp.dispositionMarketValue)) ? quoteTimestamp(sp.dispositionMarketValue) : (finite(quoteTimestamp(sp.currentMarketValue)) ? quoteTimestamp(sp.currentMarketValue) : null));
      const rootsSorted = rootsRaw.slice().sort((a, b) => (rootOpeningMs(a) ?? Infinity) - (rootOpeningMs(b) ?? Infinity) || a.seq - b.seq);
      const rootSet = new Set(rootsRaw.map(s => s.spellId));
      if (!rootsSorted.length) addIssue('missing-investment-root', { spellId: groupSpells[0]?.spellId || null });
      const start = new Map(), end = new Map();
      for (const sp of groupSpells) {
        const isRoot = rootSet.has(sp.spellId);
        let startVal = null, startBasis = null, startStatus = null, startDate = null, startQuoteAt = null, openingObserved = false;
        if (isRoot) {
          if (sp.acquisitionType === 'original-own-pick') {
            const acq = sp.acquisitionMarketValue;
            if (datedQuote(acq)) {
              // An explicit dated acquisition quote is a genuine observed opening.
              startVal = acq.value; startStatus = acq.status; startDate = quoteObservationDate(acq); startQuoteAt = quoteTimestamp(acq);
              startBasis = 'observed-original-own-pick-opening'; openingObserved = true;
            } else {
              // Original own pick rights existed before loaded events. If no
              // acquisition mark exists, use the first later dated mark ONLY as
              // an observed-period baseline; never claim a complete lifetime.
              startBasis = 'first-observed-post-acquisition-pick-value';
              const fallback = sp.status === 'closed' && datedQuote(sp.dispositionMarketValue) ? sp.dispositionMarketValue : (sp.status === 'open' && datedQuote(sp.currentMarketValue) ? sp.currentMarketValue : null);
              if (fallback) { startVal = fallback.value; startStatus = fallback.status; startDate = quoteObservationDate(fallback); startQuoteAt = quoteTimestamp(fallback); }
              else startStatus = sp.status === 'open' ? (sp.currentMarketValue?.status || 'unavailable') : (sp.dispositionMarketValue?.status || 'unavailable');
              openingObserved = false;
            }
          } else {
            const acq = sp.acquisitionMarketValue;
            startBasis = ['startup-draft', 'rookie-draft'].includes(sp.acquisitionType) ? 'draft-day-value' : (WAIVER_ACQUISITION_TYPES.has(sp.acquisitionType) ? 'waiver-acquisition-value' : 'acquisition-quote');
            if (datedQuote(acq)) { startVal = acq.value; startStatus = acq.status; startDate = quoteObservationDate(acq); startQuoteAt = quoteTimestamp(acq); openingObserved = true; }
            else startStatus = acq?.status || 'unavailable';
          }
        } else {
          const incoming = invIncoming.get(sp.spellId) || [];
          const viaDraft = incoming.some(e => e.kind === 'draft-conversion');
          startBasis = viaDraft ? 'draft-day-value' : 'trade-acquisition-value';
          const acq = sp.acquisitionMarketValue;
          if (datedQuote(acq)) { startVal = acq.value; startStatus = acq.status; startDate = quoteObservationDate(acq); startQuoteAt = quoteTimestamp(acq); openingObserved = true; }
          else startStatus = acq?.status || 'unavailable';
        }
        if (!isPositiveValue(startVal)) addIssue('missing-opening-value', { spellId: sp.spellId, assetKey: sp.assetKey, status: startStatus, basis: startBasis });
        start.set(sp.spellId, { value: startVal, basis: startBasis, status: startStatus, isRoot, date: startDate, quoteAt: startQuoteAt, openingObserved });
        const e = spellEndInfo(sp);
        if (!isPositiveValue(e.value)) addIssue(sp.status === 'open' ? 'missing-current-value' : 'missing-disposition-value', { spellId: sp.spellId, assetKey: sp.assetKey, status: e.status });
        else if (sp.status === 'open' && e.status !== 'dated') addIssue('snapshot-only-current-value', { spellId: sp.spellId, assetKey: sp.assetKey, status: e.status });
        end.set(sp.spellId, e);
      }
      // Holding-period appreciation: every spell from its opening value to its end mark.
      let holding = 0, holdingMissing = false;
      for (const sp of groupSpells) { const s = start.get(sp.spellId).value, e = end.get(sp.spellId).value; if (isPositiveValue(s) && isPositiveValue(e)) holding += e - s; else holdingMissing = true; }
      holding = holdingMissing ? null : holding;
      // Trade execution gains/losses: incoming package market value minus outgoing package market value at execution.
      let tradeExecution = 0, tradeMissing = false;
      const eventRows = [];
      const sidesForGroup = invTradeSides.get(groupKey) || [];
      for (const row of sidesForGroup) {
        const { ev, owner: sideOwner, sentIds, recvIds } = row;
        const markVal = (id, info) => {
          const sp = spells.get(id), value = info?.value ?? null, status = info?.status || 'unavailable';
          const obsDate = info && finite(info.quoteAt) ? isoDate(info.quoteAt) : (info && Contracts.validIsoDate(info.date) ? info.date : null);
          return { spellId: id, sp, value, status, quoteAt: finite(info?.quoteAt) ? info.quoteAt : null, observationDate: obsDate };
        };
        const sentVals = sentIds.map(id => markVal(id, end.get(id)));
        const recvVals = recvIds.map(id => markVal(id, start.get(id)));
        const sentSum = sentVals.length && sentVals.every(x => isPositiveValue(x.value)) ? sentVals.reduce((n, x) => n + x.value, 0) : null;
        const recvSum = recvVals.length && recvVals.every(x => isPositiveValue(x.value)) ? recvVals.reduce((n, x) => n + x.value, 0) : null;
        const priceMatched = sentSum != null && recvSum != null && sentVals.length > 0 && recvVals.length > 0;
        const allMarks = [...sentVals, ...recvVals];
        const observationDates = [...new Set(allMarks.map(x => x.observationDate).filter(Boolean))].sort();
        const missingDate = allMarks.some(x => isPositiveValue(x.value) && !x.observationDate);
        const commonDate = observationDates.length === 1 && !missingDate ? observationDates[0] : null;
        const dateConsistent = priceMatched && commonDate != null;
        const matched = priceMatched && dateConsistent;
        if (matched) tradeExecution += recvSum - sentSum; else {
          tradeMissing = true;
          if (!priceMatched) addIssue('unmatched-trade-side', { eventId: ev.id, transactionId: ev.transactionId || null, owner: sideOwner, sent: sentVals.length, received: recvVals.length, spellId: sentIds[0] || recvIds[0] || null });
          else if (missingDate) addIssue('trade-execution-observation-date-missing', { eventId: ev.id, transactionId: ev.transactionId || null, owner: sideOwner, dates: observationDates, missing: allMarks.filter(x => !x.observationDate).map(x => x.spellId) });
          else addIssue('trade-execution-observation-date-mismatch', { eventId: ev.id, transactionId: ev.transactionId || null, owner: sideOwner, dates: observationDates });
        }
        eventRows.push({ kind: 'trade', at: ev.at, date: isoDate(ev.at), eventId: ev.id, transactionId: ev.transactionId || null, label: ev.label || 'Trade', multiTeam: !!ev.txSummary?.multiTeam, owner: sideOwner, partnerHandles: Object.keys(ev.sides || {}).filter(h => String(h) !== sideOwner), observationDates, executionObservationDate: matched ? commonDate : null, sent: sentVals.map(x => ({ spellId: x.spellId, assetKey: x.sp?.assetKey || null, name: x.sp?.assetName || null, type: x.sp?.assetType || null, value: x.value, status: x.status, observationDate: x.observationDate })), received: recvVals.map(x => ({ spellId: x.spellId, assetKey: x.sp?.assetKey || null, name: x.sp?.assetName || null, type: x.sp?.assetType || null, value: x.value, status: x.status, observationDate: x.observationDate })), tradeExecutionGain: matched ? recvSum - sentSum : null });
      }
      tradeExecution = tradeMissing ? null : tradeExecution;
      // Draft conversion impact: drafted player value at draft minus pick-right value at conversion.
      let conversion = 0, conversionMissing = false;
      const convEdges = invConvEdgesByGroup.get(groupKey) || [];
      for (const e of convEdges) {
        const pickSpell = spells.get(e.from), playerSpell = spells.get(e.to);
        const pickEndInfo = end.get(e.from) || { value: null, status: 'unavailable' }, playerStartInfo = start.get(e.to) || { value: null, basis: null, status: 'unavailable' };
        const pickEnd = pickEndInfo.value, playerStart = playerStartInfo.value;
        if (isPositiveValue(pickEnd) && isPositiveValue(playerStart)) conversion += playerStart - pickEnd; else { conversionMissing = true; addIssue('missing-draft-conversion-value', { eventId: e.eventId, spellId: e.from, playerSpellId: e.to }); }
        const ev = invEventById.get(e.eventId);
        const at = ev?.at ?? playerSpell?.acquiredAt ?? pickSpell?.departedAt ?? null;
        eventRows.push({ kind: 'draft-conversion', at, date: isoDate(at), eventId: e.eventId, draftId: ev?.draftId || playerSpell?.viaDraft?.draftId || null, draftKind: ev?.draftKind || playerSpell?.viaDraft?.draftKind || null, from: { spellId: pickSpell.spellId, assetKey: pickSpell.assetKey, name: pickSpell.assetName, type: pickSpell.assetType, value: pickEnd, status: pickEndInfo.status }, to: { spellId: playerSpell.spellId, assetKey: playerSpell.assetKey, name: playerSpell.assetName, type: playerSpell.assetType, value: playerStart, status: playerStartInfo.status }, conversionImpact: isPositiveValue(pickEnd) && isPositiveValue(playerStart) ? playerStart - pickEnd : null });
      }
      for (const sp of groupSpells) if (sp.status === 'closed' && sp.dispositionType === 'draft-conversion' && !convEdges.some(e => e.from === sp.spellId)) addIssue('unmatched-draft-conversion', { spellId: sp.spellId, assetKey: sp.assetKey, eventId: sp.dispositionEventId || null });
      conversion = conversionMissing ? null : conversion;
      // Releases (waiver/free-agent/commissioner/other drops): zero proceeds; market mark written off, never treated as proceeds.
      let releaseWriteOffs = 0, waiverReleases = 0, otherReleases = 0, releaseMissing = false;
      const tradeDisposedSpellIds = new Set(sidesForGroup.flatMap(r => r.sentIds));
      for (const sp of groupSpells) {
        if (sp.status !== 'closed') continue;
        if (sp.dispositionType === 'trade') { if (!tradeDisposedSpellIds.has(sp.spellId)) addIssue('unmatched-trade-disposition', { spellId: sp.spellId, eventId: sp.dispositionEventId || null }); continue; }
        if (sp.dispositionType === 'draft-conversion') continue;
        const mark = end.get(sp.spellId)?.value;
        if (isPositiveValue(mark)) {
          const wo = -mark; releaseWriteOffs += wo;
          if (WAIVER_RELEASE_TYPES.has(sp.dispositionType)) waiverReleases += wo; else otherReleases += wo;
          eventRows.push({ kind: 'release', at: sp.departedAt, date: isoDate(sp.departedAt), eventId: sp.dispositionEventId || null, dispositionType: sp.dispositionType || 'unknown', spellId: sp.spellId, assetKey: sp.assetKey, name: sp.assetName, marketMark: mark, writeOff: wo, proceeds: 0, inferred: !!sp.closureInferred });
        } else { releaseMissing = true; addIssue('missing-release-value', { spellId: sp.spellId, assetKey: sp.assetKey, dispositionType: sp.dispositionType || 'unknown' }); }
      }
      if (releaseMissing) { releaseWriteOffs = null; waiverReleases = null; otherReleases = null; }
      // Root capital partition: founding root = original capital; other independent roots merged by packages = additional capital.
      const roots = rootsSorted.map((sp, idx) => {
        const s = start.get(sp.spellId);
        const rawOk = !(perSpellIssues.get(sp.spellId) || []).length;
        return { spellId: sp.spellId, assetKey: sp.assetKey, name: sp.assetName, type: sp.assetType, acquisitionType: sp.acquisitionType, acquiredAt: sp.acquiredAt, acquisitionDate: isoDate(sp.acquiredAt), openingValue: s.value, openingBasis: s.basis, openingStatus: s.status, openingObserved: !!s.openingObserved, openingDate: s.date || null, observedFrom: s.openingObserved ? null : (s.date || null), isFounding: idx === 0, isWaiverOrFreeAgent: WAIVER_ACQUISITION_TYPES.has(sp.acquisitionType), isOpeningOwnPick: sp.acquisitionType === 'original-own-pick', verified: rawOk && isPositiveValue(s.value) };
      });
      const openingComplete = roots.length > 0 && roots.every(r => r.openingObserved === true);
      const observedFromDate = roots.filter(r => !r.openingObserved && r.observedFrom).map(r => r.observedFrom).sort()[0] || null;
      const foundingRoot = roots.find(r => r.isFounding) || null;
      const originalCapital = foundingRoot ? foundingRoot.openingValue : null;
      const additionalRoots = roots.filter(r => !r.isFounding);
      const addMissing = additionalRoots.some(r => !isPositiveValue(r.openingValue));
      const additionalCapital = additionalRoots.length === 0 ? 0 : (addMissing ? null : additionalRoots.reduce((n, r) => n + r.openingValue, 0));
      const totalCapital = isPositiveValue(originalCapital) && additionalCapital != null ? originalCapital + additionalCapital : null;
      const waiverRoots = roots.filter(r => r.isWaiverOrFreeAgent);
      const waiverAcqMissing = waiverRoots.some(r => !isPositiveValue(r.openingValue));
      const waiverAcquisitions = waiverRoots.length === 0 ? 0 : (waiverAcqMissing ? null : waiverRoots.reduce((n, r) => n + r.openingValue, 0));
      const openingPickRoots = roots.filter(r => r.isOpeningOwnPick);
      const openingPickMissing = openingPickRoots.some(r => !isPositiveValue(r.openingValue));
      const openingInventoryCapital = openingPickRoots.length === 0 ? 0 : (openingPickMissing ? null : openingPickRoots.reduce((n, r) => n + r.openingValue, 0));
      // Current terminals: open spells in this component (same-owner graph; reacquisitions are separate).
      const terminalEntries = groupSpells.filter(sp => sp.status === 'open').map(sp => {
        const e = end.get(sp.spellId);
        const rawIssues = perSpellIssues.get(sp.spellId) || [];
        return { spellId: sp.spellId, assetKey: sp.assetKey, name: sp.assetName, type: sp.assetType, position: sp.position, owner: sp.owner, ownerName: sp.ownerName, value: e.value, valueStatus: e.status, quoteDate: e.date, verified: rawIssues.length === 0 && e.status === 'dated' && isPositiveValue(e.value), issues: rawIssues, isOpeningOwnPick: sp.acquisitionType === 'original-own-pick', acquisitionType: sp.acquisitionType };
      });
      const terminalReported = terminalEntries.length === 0 ? 0 : (terminalEntries.every(t => isPositiveValue(t.value)) ? terminalEntries.reduce((n, t) => n + t.value, 0) : null);
      const terminalVerifiedValue = terminalEntries.filter(t => t.verified).reduce((n, t) => n + t.value, 0);
      const allTerminalsVerified = terminalEntries.every(t => t.verified);
      const allLinesFinite = [originalCapital, additionalCapital, holding, tradeExecution, conversion, releaseWriteOffs].every(finite) && finite(terminalReported) && roots.length > 0;
      const computedEndingValue = allLinesFinite ? totalCapital + holding + tradeExecution + conversion + releaseWriteOffs : null;
      const residual = allLinesFinite ? computedEndingValue - terminalReported : null;
      const reconciled = finite(residual) && Math.abs(residual) <= 0.01;
      if (allLinesFinite && !reconciled) addIssue('reconciliation-residual', { spellId: groupSpells[0]?.spellId || null, residual: round(residual, 4) });
      const verified = issues.length === 0 && allLinesFinite && reconciled && allTerminalsVerified;
      // Accounting return measured from the observed opening marks. For an
      // original-own pick with no dated acquisition mark, the opening is the
      // first later dated value: this supports verified observed-period returns
      // only, never a complete lifetime return or lifetime percentage.
      const observedPeriodNominalReturn = allLinesFinite ? terminalReported - totalCapital : null;
      const observedPeriodFlowReturn = [holding, tradeExecution, conversion, releaseWriteOffs].every(finite) ? holding + tradeExecution + conversion + releaseWriteOffs : null;
      const observedPeriodReturnPct = finite(observedPeriodNominalReturn) && isPositiveValue(totalCapital) ? round(100 * observedPeriodNominalReturn / totalCapital, 4) : null;
      const lifetimeNominalReturn = openingComplete && finite(observedPeriodNominalReturn) ? observedPeriodNominalReturn : null;
      const lifetimeFlowReturn = openingComplete && finite(observedPeriodFlowReturn) ? observedPeriodFlowReturn : null;
      const lifetimeNominalReturnPct = openingComplete && finite(lifetimeNominalReturn) && isPositiveValue(totalCapital) ? round(100 * lifetimeNominalReturn / totalCapital, 4) : null;
      const returnScope = openingComplete ? 'complete-lifetime' : 'observed-period';
      const componentId = `inv:${owner || 'unknown'}:${foundingRoot?.spellId || groupSpells[0].spellId}`;
      const allSpellsSorted = groupSpells.slice().sort((a, b) => (a.acquiredAt ?? Infinity) - (b.acquiredAt ?? Infinity) || a.seq - b.seq);
      const openingRows = roots.map(r => ({ kind: 'opening', at: r.acquiredAt, date: r.acquisitionDate, eventId: null, acquisitionType: r.acquisitionType, spellId: r.spellId, assetKey: r.assetKey, name: r.name, openingValue: r.openingValue, basis: r.openingBasis, isFounding: r.isFounding, isWaiverOrFreeAgent: r.isWaiverOrFreeAgent, isOpeningOwnPick: r.isOpeningOwnPick }));
      const eventsSorted = [...openingRows, ...eventRows].sort((a, b) => (a.at ?? -Infinity) - (b.at ?? -Infinity) || String(a.kind).localeCompare(String(b.kind)));
      const issueCounts = {}; for (const i of issues) issueCounts[i.code] = (issueCounts[i.code] || 0) + 1;
      const comp = {
        componentId, owner, ownerName: groupSpells[0]?.ownerName || (owner != null ? teamName(owner) : 'Unknown team'),
        verificationStatus: verified ? 'verified' : 'approximate', verified, completeness: verified ? (openingComplete ? 'complete-lifetime' : 'verified-observed-period') : 'incomplete-or-unverified', issues, issueCounts,
        returnScope, openingComplete, lifetimeComplete: openingComplete, observedFrom: observedFromDate,
        foundingRootSpellId: foundingRoot?.spellId || null, roots, rootCount: roots.length, spellIds: allSpellsSorted.map(s => s.spellId), spellCount: groupSpells.length,
        assetKeys: [...new Set(groupSpells.map(s => s.assetKey))].sort(),
        originalCapitalIntroduced: originalCapital, additionalCapitalIntroduced: additionalCapital, totalCapitalIntroduced: totalCapital,
        waiverAcquisitions, openingInventoryCapital,
        holdingPeriodAppreciation: holding, tradeExecutionGainsLosses: tradeExecution, draftConversionImpact: conversion,
        releaseWriteOffs, waiverReleases, otherReleaseWriteOffs: otherReleases,
        observedPeriodNominalReturn, observedPeriodFlowReturn, observedPeriodReturnPct,
        lifetimeNominalReturn, lifetimeFlowReturn, lifetimeNominalReturnPct,
        returns: { scope: returnScope, openingComplete, observedFrom: observedFromDate, observedPeriodNominalReturn, observedPeriodFlowReturn, observedPeriodReturnPct, lifetimeNominalReturn, lifetimeFlowReturn, lifetimeNominalReturnPct },
        currentDescendantValue: terminalReported, currentVerifiedDescendantValue: allTerminalsVerified ? terminalReported : terminalVerifiedValue,
        currentDescendantVerified: allTerminalsVerified, terminals: terminalEntries,
        reconciliation: { computedEndingValue, endingValue: terminalReported, residual, reconciled: finite(residual) && reconciled, identity: 'original + additional capital + holding appreciation + trade execution + draft conversion + release write-offs = current descendants value', complete: allLinesFinite && reconciled && allTerminalsVerified },
        production: sumProductionSpells(groupSpells),
        events: eventsSorted,
        intermediateTransactions: eventRows.slice().sort((a, b) => (a.at ?? -Infinity) - (b.at ?? -Infinity) || String(a.kind).localeCompare(String(b.kind))),
        basisNotes: [
          'Trade packages and draft conversions are shared consideration graphs; root capital is counted once per component.',
          'Reacquisitions use asset continuity only and never merge into a previous investment component.',
          'Opening original-own pick rights with no dated acquisition use the first later dated market value as an observed-period baseline. Holding appreciation before that date is not observed, so complete-lifetime return and lifetime percentage are withheld for that component.',
          'Trade execution values require one common observation date across every outgoing and incoming mark; differing or undated marks withhold execution gain/loss.',
          'Releases have zero proceeds; the release market mark is a negative write-off, not a sale proceed.'
        ]
      };
      invComponents.push(comp);
      for (const id of comp.spellIds) invComponentBySpell.set(id, comp);
      if (!invComponentsByOwner.has(comp.owner)) invComponentsByOwner.set(comp.owner, []);
      invComponentsByOwner.get(comp.owner).push(comp);
    }
    function lineAgg(comps, getter) {
      let sum = 0, known = 0, missing = 0;
      for (const c of comps) { const v = getter(c); if (finite(v)) { sum += v; known++; } else missing++; }
      return { value: missing === 0 && known > 0 ? sum : null, reportedValue: known > 0 ? sum : null, complete: missing === 0, known, missing };
    }
    function matchedReturnPct(comps, returnGetter, capitalGetter) {
      let ret = 0, cap = 0, matched = 0, unmatched = 0;
      for (const c of comps) {
        const r = returnGetter(c), k = capitalGetter(c);
        if (finite(r) && isPositiveValue(k)) { ret += r; cap += k; matched++; } else unmatched++;
      }
      return { pct: matched > 0 && unmatched === 0 && cap > 0 ? round(100 * ret / cap, 4) : null, matchedComponents: matched, unmatchedComponents: unmatched, matchedReturn: matched ? round(ret, 4) : null, matchedCapital: matched ? round(cap, 4) : null };
    }
    function aggregateProduction(list) {
      const out = { playerSpells: 0, starts: 0, bench: 0, starterPointsReported: 0, benchPointsReported: 0, starterPointsComplete: true, benchPointsComplete: true, coveredWeeks: 0, missingWeeks: 0, replacementAdjusted: { status: 'unavailable', starter: 0, bench: 0, total: 0, knownSpells: 0, partialSpells: 0, unavailableSpells: 0 } };
      if (!list.length) { out.starterPointsComplete = true; out.benchPointsComplete = true; return out; }
      let raKnown = 0, raPartial = 0, raMissing = 0, raStarter = 0, raBench = 0, raTotal = 0;
      for (const c of list) {
        const p = c.production || {};
        out.playerSpells += p.playerSpells || 0;
        if (finite(p.starts)) out.starts += p.starts;
        if (finite(p.bench)) out.bench += p.bench;
        if (finite(p.starterPointsReported)) out.starterPointsReported += p.starterPointsReported; else if ((p.playerSpells || 0) > 0) out.starterPointsComplete = false;
        if (finite(p.benchPointsReported)) out.benchPointsReported += p.benchPointsReported; else if ((p.playerSpells || 0) > 0) out.benchPointsComplete = false;
        if (p.starterPointsComplete === false) out.starterPointsComplete = false;
        if (p.benchPointsComplete === false) out.benchPointsComplete = false;
        if (finite(p.covered)) out.coveredWeeks += p.covered;
        if (finite(p.missingWeeks)) out.missingWeeks += p.missingWeeks;
        const ra = p.replacementAdjusted || {};
        if (ra.status === 'known') { raKnown++; raStarter += ra.starter || 0; raBench += ra.bench || 0; raTotal += ra.total || 0; }
        else if (ra.status === 'partial') { raPartial++; raStarter += ra.starter || 0; raBench += ra.bench || 0; raTotal += ra.total || 0; }
        else { raMissing++; }
      }
      out.replacementAdjusted = { status: raKnown || raPartial ? ((raMissing || raPartial) ? 'partial' : 'known') : 'unavailable', starter: raKnown || raPartial ? raStarter : null, bench: raKnown || raPartial ? raBench : null, total: raKnown || raPartial ? raTotal : null, knownSpells: raKnown, partialSpells: raPartial, unavailableSpells: raMissing };
      return out;
    }
    function summarizeInvestmentComponents(comps, label) {
      const verifiedComps = comps.filter(c => c.verified), approxComps = comps.filter(c => !c.verified);
      const list = label === 'verified' ? verifiedComps : label === 'approximate' ? approxComps : comps;
      const line = getter => lineAgg(list, getter);
      const original = line(c => c.originalCapitalIntroduced), additional = line(c => c.additionalCapitalIntroduced), totalCap = line(c => c.totalCapitalIntroduced);
      const holding = line(c => c.holdingPeriodAppreciation), execution = line(c => c.tradeExecutionGainsLosses), conversion = line(c => c.draftConversionImpact), releases = line(c => c.releaseWriteOffs);
      const waiverAcq = line(c => c.waiverAcquisitions), waiverRel = line(c => c.waiverReleases), otherRel = line(c => c.otherReleaseWriteOffs), openingPicks = line(c => c.openingInventoryCapital);
      const terminalReported = line(c => c.currentDescendantValue), terminalVerified = line(c => c.currentVerifiedDescendantValue);
      const computed = line(c => c.reconciliation.computedEndingValue);
      const residual = line(c => c.reconciliation.residual);
      const lifetime = line(c => c.lifetimeNominalReturn), flowReturn = line(c => c.lifetimeFlowReturn);
      const observedReturn = line(c => c.observedPeriodNominalReturn), observedFlow = line(c => c.observedPeriodFlowReturn);
      const issueCounts = {}; for (const c of list) for (const [k, v] of Object.entries(c.issueCounts || {})) issueCounts[k] = (issueCounts[k] || 0) + v;
      const complete = list.length > 0 ? list.every(c => c.reconciliation.complete && c.verified === (label === 'verified' ? true : c.verified)) : true;
      const allLinesComplete = [original, additional, totalCap, holding, execution, conversion, releases, terminalReported, computed, residual].every(x => x.complete);
      const reconciled = label === 'verified' ? allLinesComplete && finite(totalCap.reportedValue) && Math.abs(totalCap.reportedValue + holding.reportedValue + execution.reportedValue + conversion.reportedValue + releases.reportedValue - terminalReported.reportedValue) <= 0.01 && residual.reportedValue != null && Math.abs(residual.reportedValue) <= 0.01 : (allLinesComplete && residual.reportedValue != null && Math.abs(residual.reportedValue) <= 0.01);
      // Percentages use matched components only. If any selected component lacks
      // a finite return or positive capital for that scope, withhold the ratio.
      const lifetimePct = matchedReturnPct(list, c => c.lifetimeNominalReturn, c => c.totalCapitalIntroduced);
      const observedPct = matchedReturnPct(list, c => c.observedPeriodNominalReturn, c => c.totalCapitalIntroduced);
      const lifetimeCompleteCount = list.filter(c => c.openingComplete === true).length;
      const observedPeriodOnlyCount = list.filter(c => c.openingComplete === false).length;
      const returnScope = list.length === 0 ? 'empty' : (observedPeriodOnlyCount === 0 ? 'complete-lifetime' : lifetimeCompleteCount === 0 ? 'observed-period' : 'mixed-observed-period');
      return {
        label: label || 'all', componentCount: list.length, verifiedComponentCount: verifiedComps.length, approximateComponentCount: approxComps.length,
        roots: list.reduce((n, c) => n + c.rootCount, 0), spells: list.reduce((n, c) => n + c.spellCount, 0), assets: new Set(list.flatMap(c => c.assetKeys)).size,
        currentDescendantCount: list.reduce((n, c) => n + c.terminals.length, 0), currentUnverifiedDescendantCount: list.reduce((n, c) => n + c.terminals.filter(t => !t.verified).length, 0),
        capital: { originalCapitalIntroduced: original, additionalCapitalIntroduced: additional, totalCapitalIntroduced: totalCap, waiverAcquisitions: waiverAcq, openingInventoryCapital: openingPicks },
        flows: { holdingPeriodAppreciation: holding, tradeExecutionGainsLosses: execution, draftConversionImpact: conversion, releaseWriteOffs: releases, waiverReleases: waiverRel, otherReleaseWriteOffs: otherRel },
        terminal: { currentDescendantValue: terminalReported, currentVerifiedDescendantValue: terminalVerified, complete: terminalReported.complete },
        observedPeriodNominalReturn: observedReturn, observedPeriodFlowReturn: observedFlow, observedPeriodReturnPct: observedPct.pct, observedPeriodPctPopulation: observedPct,
        lifetimeNominalReturn: lifetime, lifetimeFlowReturn: flowReturn, lifetimeNominalReturnPct: lifetimePct.pct, lifetimePctPopulation: lifetimePct,
        lifetimeCompleteComponentCount: lifetimeCompleteCount, observedPeriodOnlyComponentCount: observedPeriodOnlyCount, returnScope,
        reconciliation: { computedEndingValue: computed, endingValue: terminalReported, residual, reconciled, complete: complete && allLinesComplete && reconciled, lifetimeComplete: complete && allLinesComplete && reconciled && observedPeriodOnlyCount === 0, identity: 'original + additional capital + holding appreciation + trade execution + draft conversion + release write-offs = current descendants value' },
        production: aggregateProduction(list), issueCounts, issues: list.flatMap(c => c.issues),
        componentIds: list.map(c => c.componentId),
        note: label === 'verified' ? 'Verified ownership and dated valuation only: excludes disputed custody, inferred transfers, unresolved origin/provenance and incomplete price marks. Trading packages and draft conversions are connected once; reacquisitions stay separate.' : label === 'approximate' ? 'Approximate/excluded segment: contains disputed custody, inferred transfers, unresolved provenance or incomplete price marks. Values are reported separately and are never added to verified totals.' : 'All investment components.'
      };
    }
    function assetDescendantSummary(assetKey, originSpellId = null) {
      const asset = assets.get(assetKey); if (!asset) return { assetKeys: [], spellIds: [], count: 0, totalCurrentValue: null, pricedValue: null, partial: false, complete: false, pricedCount: 0, unpricedCount: 0, verifiedAssetKeys: [], verifiedValue: null, verifiedComplete: false, verifiedCount: 0, unverifiedCount: 0, note: null };
      const keys = new Set(), spellIds = new Set();
      const origins = originSpellId != null ? [originSpellId] : asset.spells.map(sp => sp.spellId);
      for (const id0 of origins) for (const id of reachableOpenSpells(id0)) { keys.add(spells.get(id).assetKey); spellIds.add(id); }
      let total = 0, priced = 0, unpriced = 0, verifiedValue = 0, verifiedPriced = 0, verifiedUnpriced = 0;
      const verifiedKeys = new Set();
      for (const id of spellIds) {
        const sp = spells.get(id); const q = sp.currentMarketValue; const comp = invComponentBySpell.get(id);
        if (usableQuote(q)) { total += q.value; priced++; } else unpriced++;
        const ownOk = !(rawSpellVerificationIssues(sp) || []).length && q && q.status === 'dated' && usableQuote(q);
        if (comp && comp.verified && ownOk) { verifiedValue += q.value; verifiedPriced++; verifiedKeys.add(sp.assetKey); } else verifiedUnpriced++;
      }
      return {
        assetKeys: [...keys].sort(), spellIds: [...spellIds], count: keys.size,
        totalCurrentValue: priced && unpriced === 0 ? total : null,
        pricedValue: priced ? total : null,
        partial: unpriced > 0, complete: priced > 0 && unpriced === 0,
        pricedCount: priced, unpricedCount: unpriced,
        verifiedAssetKeys: [...verifiedKeys].sort(), verifiedCount: verifiedKeys.size, verifiedValue: verifiedPriced ? verifiedValue : null,
        verifiedComplete: verifiedPriced > 0 && verifiedUnpriced === 0, verifiedPartial: verifiedUnpriced > 0, unverifiedCount: verifiedUnpriced,
        note: 'Current assets reachable through shared trade packages and draft conversions. Shared/converged assets are counted once here; verifiedValue only sums descendants in verified investment components with dated current quotes. These values are never added to another counterfactual or portfolio total.'
      };
    }

    function assetCurrentState(asset) {
      const open = openSpellOfAsset(asset.assetKey);
      const last = lastSpell(asset);
      const latestSpell = open || last;
      if (asset.type === 'pick') {
        let currentStatus = 'unobserved', currentOwner = null;
        if (asset.meta.convertedAt != null) { currentStatus = 'converted'; currentOwner = null; }
        else if (open) {
          currentStatus = open.custodyMismatch ? 'custody-mismatch' : (open.custodyUnverifiedAtCutoff ? 'open-unverified' : 'unresolved-pick');
          currentOwner = open.owner;
        } else if (asset.spells.length) currentStatus = 'closed-unverified';
        return {
          currentStatus, currentOwner, currentSpellId: open?.spellId || null, lastSpellId: latestSpell?.spellId || null,
          unresolvedFuture: asset.meta.convertedAt == null && !!open && asset.pick != null && Number(asset.pick.season) >= Number(lc.currentSeason || 0),
          convertedToPlayerId: asset.meta.convertedToPlayerId || null, convertedAt: asset.meta.convertedAt ?? null,
          custodyMismatch: !!open?.custodyMismatch, snapshotVerified: open?.snapshotVerified ?? null,
          currentValue: open ? (usableQuote(open.currentMarketValue) ? open.currentMarketValue : open.displayCurrentValue) : null
        };
      }
      let currentStatus = 'unobserved', currentOwner = null;
      if (open) {
        if (open.originUnobserved) currentStatus = 'active-owned-unobserved-origin';
        else if (open.custodyMismatch) currentStatus = 'custody-mismatch';
        else if (open.custodyUnverifiedAtCutoff) currentStatus = 'open-unverified';
        else currentStatus = 'active-owned';
        currentOwner = open.owner;
      } else if (asset.spells.length) currentStatus = last && last.dispositionType ? 'not-rostered' : 'closed';
      return {
        currentStatus, currentOwner, currentSpellId: open?.spellId || null, lastSpellId: latestSpell?.spellId || null,
        unresolvedFuture: false, convertedToPlayerId: null, convertedAt: null,
        custodyMismatch: !!open?.custodyMismatch, snapshotVerified: open?.snapshotVerified ?? null,
        originUnobserved: !!open?.originUnobserved, currentValue: open ? (usableQuote(open.currentMarketValue) ? open.currentMarketValue : open.displayCurrentValue) : null
      };
    }

    function eventLabelForSpell(sp, dir) {
      const ev = events.find(e => e.id === sp.dispositionEventId || e.id === sp.acquisitionEventId);
      return ev?.label || (sp.acquisitionType || 'event');
    }

    const legacyOwnerLabel = h => franchiseNames[String(h)] || `Team ${h}`;
    const model = {
      schema: SCHEMA, status: 'ok', leagueId: String(lc.leagueId || ''), leagueName: lc.leagueName || null, currentSeason: Number(lc.currentSeason) || latestSeasonNum,
      isSF: !!lc.isSF, superflex: !!lc.superflex, teamCount: Number(lc.teamCount) || currentTeams.length || null,
      asOf, builtAt: asOf, builtFrom: lc.builtAt ?? null, quoteFreshnessDays: freshDays,
      seasons: seasons.map(s => ({ season: Number(s.season), leagueId: String(s.leagueId), previousLeagueId: s.previousLeagueId ?? null, owners: s.owners || {}, draftRounds: s.draftRounds ?? draftRounds, transactionCount: (s.transactions || []).length, draftCount: (s.drafts || []).length, selectionCount: (s.selections || []).length, integrity: s.integrity || null })),
      drafts: lc.drafts || [], excludedDrafts: lc.excludedDrafts || [], selections: lc.selections || [],
      events, assets: {}, franchises: {}, tradeIndex: {},
      graph: { edges, edgesByFrom: Object.fromEntries([...edgesByFrom].map(([k, v]) => [k, v.map(e => e.to)])), edgesByTo: Object.fromEntries([...edgesByTo].map(([k, v]) => [k, v.map(e => e.from)])) },
      coverage: null, integrity: null, methodology: null, limitations: null,
      pricingMeta: lc.pricingMeta || null, replacementLevels: replacementLevels || null, franchiseNames
    };

    // Asset histories
    for (const asset of assets.values()) {
      const stateInfo = assetCurrentState(asset);
      const timeline = [];
      asset.spells.forEach((sp, i) => {
        timeline.push({
          at: sp.acquiredAt, eventId: sp.acquisitionEventId, kind: sp.acquisitionEventId?.startsWith('draft:') ? 'draft' : 'transaction', type: sp.acquisitionType,
          dir: 'acquired', owner: sp.owner, ownerName: sp.ownerName, from: sp.acquisitionFromHandle, to: sp.owner,
          marketValue: sp.acquisitionMarketValue, quote: sp.acquisitionMarketValue, spellId: sp.spellId, note: sp.provenanceIncomplete ? 'acquisition provenance incomplete' : null
        });
        if (sp.status === 'closed') timeline.push({
          at: sp.departedAt, eventId: sp.dispositionEventId, kind: sp.dispositionEventId?.startsWith('draft:') ? 'draft' : 'transaction', type: sp.dispositionType,
          dir: 'disposed', owner: sp.owner, ownerName: sp.ownerName, from: sp.owner, to: sp.dispositionToHandle,
          marketValue: sp.dispositionMarketValue, quote: sp.dispositionMarketValue, spellId: sp.spellId, inferred: sp.closureInferred, note: sp.closureInferred ? 'exit inferred from a later acquisition without a recorded drop' : null
        });
      });
      timeline.sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity) || (a.dir === 'acquired' ? 0 : 1) - (b.dir === 'acquired' ? 0 : 1));
      asset.origin = asset.spells.length ? {
        type: asset.spells[0].acquisitionType, eventId: asset.spells[0].acquisitionEventId, at: asset.spells[0].acquiredAt,
        owner: asset.spells[0].owner, viaDraft: asset.spells[0].viaDraft || null, pickRight: asset.spells[0].viaPickRightSpellId || null
      } : null;
      asset.currentStatus = stateInfo.currentStatus; asset.currentOwner = stateInfo.currentOwner; asset.currentOwnerName = stateInfo.currentOwner != null ? legacyOwnerLabel(stateInfo.currentOwner) : null;
      asset.currentSpellId = stateInfo.currentSpellId; asset.lastSpellId = stateInfo.lastSpellId; asset.unresolvedFuture = stateInfo.unresolvedFuture;
      asset.convertedToPlayerId = stateInfo.convertedToPlayerId; asset.convertedAt = stateInfo.convertedAt; asset.custodyMismatch = stateInfo.custodyMismatch;
      asset.snapshotVerified = stateInfo.snapshotVerified; asset.currentValue = stateInfo.currentValue; asset.timeline = timeline;
      asset.ownershipPeriods = asset.spells.map(sp => ({
        spellId: sp.spellId, owner: sp.owner, ownerName: sp.ownerName, acquiredAt: sp.acquiredAt, acquisitionType: sp.acquisitionType,
        acquisitionEventId: sp.acquisitionEventId, acquisitionManagerId: sp.acquisitionManagerId, acquisitionSeason: sp.acquisitionSeason,
        status: sp.status, departedAt: sp.departedAt, dispositionType: sp.dispositionType, dispositionEventId: sp.dispositionEventId,
        dispositionToHandle: sp.dispositionToHandle, dispositionToName: sp.dispositionToHandle != null ? legacyOwnerLabel(sp.dispositionToHandle) : null,
        closureInferred: sp.closureInferred, provenanceIncomplete: sp.provenanceIncomplete
      }));
      if (asset.type === 'player') asset.currentDescendants = assetDescendantSummary(asset.assetKey);
      else asset.currentDescendants = assetDescendantSummary(asset.assetKey);
      model.assets[asset.assetKey] = asset;
    }
    model.assetList = [...assets.keys()].sort();

    /* ---------- Trade timing evaluation (at-time vs eventual kept separate) ---------- */
    function summarizeStrategy(strategy) {
      if (!strategy || typeof strategy !== 'object') return null;
      if (strategy.mode === undefined && strategy.healthyDelta === undefined && strategy.description === undefined) return null;
      return {
        mode: strategy.mode ?? null, out: strategy.out ?? null, healthyDelta: numOrNull(strategy.healthyDelta),
        description: strategy.description || null, competitiveYears: strategy.competitiveYears || null,
        source: strategy.basis || strategy.source || 'existing historical strategy estimate'
      };
    }
    function summarizeContext(ctx) {
      if (!ctx || typeof ctx !== 'object') return null;
      return {
        season: ctx.season ?? null, prior: ctx.prior ? { place: ctx.prior.place ?? null, wins: ctx.prior.wins ?? null, ties: ctx.prior.ties ?? null, weeks: ctx.prior.weeks ?? null, eliminated: !!ctx.prior.eliminated } : null,
        finalPlace: ctx.finalPlace ?? null, bracket: ctx.bracket ?? null, title: ctx.title ?? null, spots: ctx.spots ?? null
      };
    }
    function packageSum(quotes) {
      let sum = 0, dated = 0, missing = 0;
      for (const q of quotes) { if (usableQuote(q)) { sum += q.value; dated++; } else missing++; }
      return { value: dated && missing === 0 ? sum : null, partialValue: dated ? sum : null, dated, missing, complete: missing === 0 };
    }
    for (const ev of events) {
      if (ev.kind !== 'transaction' || ev.eventType !== 'trade' || !ev.applied) continue;
      const g = gradedByTx.get(ev.transactionId);
      ev.gradeContext = g ? gradeContextFor(ev.transactionId) : null;
      const sideLetters = g ? { A: String(g.teamA?.rosterId), B: String(g.teamB?.rosterId) } : {};
      const timingSides = {};
      for (const [owner, sideData] of Object.entries(ev.sides)) {
        const sent = (sideData.sentSpells || []).map(id => spells.get(id)).filter(Boolean);
        const recv = (sideData.receivedSpells || []).map(id => spells.get(id)).filter(Boolean);
        const letter = Object.keys(sideLetters).find(k => sideLetters[k] === String(owner)) || null;
        const mret = letter && g?.marketReturn ? g.marketReturn[letter] : null;
        const strategy = letter && g?.historicalStrategy ? summarizeStrategy(g.historicalStrategy[letter]) : null;
        const allocReg = letter && g?.allocatedOutcome?.[letter]?.regular ? g.allocatedOutcome[letter].regular : null;
        const allocPlay = letter && g?.allocatedOutcome?.[letter]?.playoff ? g.allocatedOutcome[letter].playoff : null;
        const sentQuotes = sent.map(sp => sp.status === 'closed' ? sp.dispositionMarketValue : null);
        const recvQuotes = recv.map(sp => sp.acquisitionMarketValue);
        const sentSum = packageSum(sentQuotes), recvSum = packageSum(recvQuotes);
        const lifecycleEdge = sentSum.value != null && recvSum.value != null ? recvSum.value - sentSum.value : null;
        const atEdge = mret && finite(mret.edge) ? mret.edge : lifecycleEdge;
        const receivedBase = mret ? (finite(mret.then) ? Math.abs(mret.then) : null) : (recvSum.value != null ? Math.abs(recvSum.value) : null);
        const benefit = allocReg && finite(allocReg.head) && finite(allocReg.median) ? allocReg.head + allocReg.median : null;
        const sacrifice = finite(atEdge) && atEdge < 0;
        const classification = !sacrifice ? 'no-market-value-sacrifice' : benefit == null ? 'value-sacrificed-outcome-unknown' : benefit > 0 ? 'value-sacrificed-for-competitive-gain' : 'value-sacrificed-without-competitive-benefit';
        const atTime = {
          packageMarket: mret && finite(mret.then) ? { thenValue: mret.then, edge: mret.edge, basis: 'existing trade-date grade package values (Vault.marketReturn)' } : { receivedValue: recvSum.value, sentValue: sentSum.value, edge: lifecycleEdge, status: sentSum.value != null && recvSum.value != null ? 'dated' : 'partial', datedAssets: { sent: sentSum.dated, received: recvSum.dated }, missingAssets: { sent: sentSum.missing, received: recvSum.missing }, basis: 'lifecycle dated quote sums at the transaction; no existing two-team grade is available' },
          existingGrade: g ? { bucket: g.bucket ?? null, grade: g.grade ?? null, fairness: g.fairness || null, valuedAt: g.valuedAt || null, anyMissingValue: !!g.anyMissingValue } : null,
          strategyEstimate: strategy,
          competitiveContext: letter && g?.competitiveContext ? summarizeContext(g.competitiveContext[letter]) : null,
          atTimeReasonableness: g && g.valuedAt === 'trade' && !g.anyMissingValue ? { gradeBucket: g.bucket ?? null, fairnessPct: numOrNull(g.fairness?.overallPct), marketVerified: true, note: 'At-time grade only; excludes later outcomes.' } : { gradeBucket: null, fairnessPct: null, marketVerified: false, note: g ? 'Existing grade is not fully priced at trade date.' : 'No existing two-team grade for this transaction (multi-team or ungraded).' }
        };
        const eventual = {
          existingMarketReturn: mret && finite(mret.now) ? { nowValue: mret.now, edgeNow: numOrNull(mret.edgeNow), swing: numOrNull(mret.swing), basis: 'existing Vault package return, not added to lifecycle spell changes' } : null,
          allocatedRegular: allocReg ? { head: numOrNull(allocReg.head), median: numOrNull(allocReg.median), points: numOrNull(allocReg.points), weeks: numOrNull(allocReg.weeks) } : null,
          allocatedPlayoff: allocPlay ? { head: numOrNull(allocPlay.head), median: numOrNull(allocPlay.median), points: numOrNull(allocPlay.points), weeks: numOrNull(allocPlay.weeks) } : null,
          realizedImprovement: letter && g?.realizedImprovement ? summarizeRealized(g.realizedImprovement[letter]) : null,
          allocatedRegularWins: benefit, competitiveBenefitKnown: benefit != null,
          marketValueSacrificedAtTrade: sacrifice ? Math.abs(atEdge) : 0, relativeSacrificePct: sacrifice && receivedBase > 0 ? round(100 * Math.abs(atEdge) / receivedBase, 2) : null, relativeSacrificeBasis: 'received package value',
          classification, basis: 'Eventual outcomes come from existing joint portfolio allocation and market returns. Portfolio allocation is for the whole package; it is not split per asset.'
        };
        timingSides[owner] = {
          owner: String(owner), ownerName: teamName(owner), letter,
          sent: sent.map(sideAssetRef), received: recv.map(sideAssetRef),
          atTime, eventual,
          acquisitionClassifications: recv.map(sp => ({ spellId: sp.spellId, assetKey: sp.assetKey, ...sp.classifications.acquisition })),
          saleClassifications: sent.map(sp => ({ spellId: sp.spellId, assetKey: sp.assetKey, ...(sp.classifications.disposition || {}) }))
        };
      }
      ev.timing = {
        evaluated: true, existingGrade: !!g, multiTeam: ev.txSummary.multiTeam, horizons: HORIZONS.slice(),
        sides: timingSides,
        atTimeDefinition: 'At-time fields use only trade-date prices, the existing grade bucket and pre-trade strategy estimates available when the deal was made.',
        eventualDefinition: 'Eventual fields use later market moves and existing joint portfolio allocations. They are not used in at-time reasonableness and overlapping counterfactuals are never added.'
      };
      ev.gradeContext = ev.gradeContext;
    }
    function sideAssetRef(sp) {
      return {
        spellId: sp.spellId, assetKey: sp.assetKey, name: sp.assetName, type: sp.assetType, owner: sp.owner, ownerName: sp.ownerName,
        acquisitionType: sp.acquisitionType, acquiredAt: sp.acquiredAt, departedAt: sp.departedAt, status: sp.status,
        acquisitionMarketValue: sp.acquisitionMarketValue, dispositionMarketValue: sp.dispositionMarketValue, currentMarketValue: sp.currentMarketValue,
        market: sp.market, production: sp.production ? { status: sp.production.status, starts: sp.production.starts, bench: sp.production.bench, starterPoints: sp.production.points, benchPoints: sp.production.benchPoints, replacementAdjusted: sp.production.replacementAdjusted } : null,
        classifications: sp.classifications
      };
    }
    function summarizeRealized(r) {
      if (!r || typeof r !== 'object') return null;
      if (r.weekly) return { weeks: r.weeks ?? r.recordWeeks ?? null, through: r.through ?? null, basis: 'existing Vault realizedTradeImprovement output' };
      return null;
    }

    // Attach tradeIndex and event applied/issue summaries.
    for (const ev of events) {
      if (ev.kind === 'transaction' && ev.eventType === 'trade') {
        model.tradeIndex[ev.transactionId] = {
          transactionId: ev.transactionId, eventId: ev.id, at: ev.at, season: ev.season, leagueId: ev.leagueId,
          multiTeam: ev.txSummary.multiTeam, applied: ev.applied, skipped: ev.skipped, sides: Object.keys(ev.sides), issues: [...new Set(ev.issues)],
          existingGrade: !!ev.gradeContext, timing: ev.timing || null
        };
      }
    }

    /* ---------- Production/manager helpers for reports ---------- */
    function sumProductionSpells(list) {
      const out = {
        playerSpells: 0, knownSpells: 0, partialSpells: 0, unavailableSpells: 0, pickSpells: 0,
        starts: 0, bench: 0, starterPointsReported: 0, benchPointsReported: 0, starterPointsComplete: true, benchPointsComplete: true,
        pointWeeks: 0, benchPointWeeks: 0, covered: 0, missingWeeks: 0,
        replacementAdjusted: { status: 'unavailable', starter: 0, bench: 0, total: 0, knownSpells: 0, partialSpells: 0, unavailableSpells: 0 }
      };
      let raKnown = 0, raMissing = 0, raPartial = 0;
      for (const sp of list) {
        if (sp.assetType !== 'player') { out.pickSpells++; continue; }
        out.playerSpells++;
        const p = sp.production;
        if (!p || p.status === 'unavailable' || p.status === 'not-applicable') { out.unavailableSpells++; out.starterPointsComplete = false; out.benchPointsComplete = false; continue; }
        if (p.status === 'no-observed-weeks') { out.unavailableSpells++; out.starterPointsComplete = false; out.benchPointsComplete = false; continue; }
        if (p.status === 'partial') { out.partialSpells++; out.starterPointsComplete = false; if (p.benchPartial) out.benchPointsComplete = false; }
        else out.knownSpells++;
        if (finite(p.starts)) out.starts += p.starts;
        if (finite(p.bench)) out.bench += p.bench;
        if (finite(p.points)) out.starterPointsReported += p.points; else out.starterPointsComplete = false;
        if (finite(p.benchPoints)) out.benchPointsReported += p.benchPoints; else out.benchPointsComplete = false;
        if (finite(p.pointWeeks)) out.pointWeeks += p.pointWeeks;
        if (finite(p.benchPointWeeks)) out.benchPointWeeks += p.benchPointWeeks;
        if (finite(p.covered)) out.covered += p.covered;
        if (finite(p.missing)) out.missingWeeks += p.missing;
        const ra = p.replacementAdjusted;
        if (ra && ra.status === 'known' && !ra.partial && p.status !== 'partial' && !p.partial) { raKnown++; out.replacementAdjusted.starter += ra.starter; out.replacementAdjusted.bench += ra.bench; out.replacementAdjusted.total += ra.total; }
        else if (ra && (ra.status === 'known' || ra.status === 'partial')) { raPartial++; out.replacementAdjusted.starter += ra.starter || 0; out.replacementAdjusted.bench += ra.bench || 0; out.replacementAdjusted.total += ra.total || 0; }
        else { raMissing++; }
      }
      out.replacementAdjusted.knownSpells = raKnown; out.replacementAdjusted.partialSpells = raPartial; out.replacementAdjusted.unavailableSpells = raMissing;
      out.replacementAdjusted.status = raKnown || raPartial ? ((raMissing || raPartial) ? 'partial' : 'known') : 'unavailable';
      if (!out.replacementAdjusted.status || out.replacementAdjusted.status === 'unavailable') { out.replacementAdjusted.starter = null; out.replacementAdjusted.bench = null; out.replacementAdjusted.total = null; }
      return out;
    }

    function productionForManager(handle, list, managerId, category = null, fromSeason = null) {
      // Slice usage rows to seasons in which this primary manager ran the
      // franchise during the current continuous tenure. Inherited assets are
      // included only when category allows; earlier tenures of a returning
      // manager are not folded into the current tenure.
      const out = { managerId: managerId ?? null, category: category || 'all', fromSeason: fromSeason == null ? null : Number(fromSeason), playerSpells: 0, spellsWithUsage: 0, unavailableSpells: 0, starts: 0, bench: 0, starterPointsReported: 0, benchPointsReported: 0, starterPointsComplete: true, benchPointsComplete: true, pointWeeks: 0, benchPointWeeks: 0, coveredWeeks: 0, replacementAdjusted: { status: 'unavailable', starter: 0, bench: 0, total: 0, eligibleStarts: 0, eligibleBench: 0, missing: 0 } };
      if (managerId == null) return out;
      let raOk = 0, raMissing = 0, raPartial = 0;
      for (const sp of list) {
        if (sp.assetType !== 'player') continue;
        if (category && sp.managerCategory !== category) continue;
        out.playerSpells++;
        const p = sp.production;
        if (!p || !Array.isArray(p.usage) || p.status === 'unavailable' || p.status === 'no-observed-weeks') { out.unavailableSpells++; out.starterPointsComplete = false; out.benchPointsComplete = false; raMissing++; continue; }
        if (p.status === 'partial' || p.partial) { out.starterPointsComplete = false; out.benchPointsComplete = false; }
        const usage = p.usage.filter(u => managerAtSeason(lc, handle, u.season) === String(managerId) && (fromSeason == null || Number(u.season) >= Number(fromSeason)));
        if (!usage.length) { if (p.status === 'unavailable') { out.unavailableSpells++; out.starterPointsComplete = false; out.benchPointsComplete = false; raMissing++; } continue; }
        out.spellsWithUsage++;
        const info = playerInfo[sp.assetKey.slice(7)] || {};
        const pos = info.fantasyPos || info.position || null;
        const rawLevel = pos && replacementLevels ? replacementLevels[pos] : null;
        const level = rawLevel != null && rawLevel !== '' && Number.isFinite(Number(rawLevel)) ? Number(rawLevel) : NaN;
        let fStarts = 0, fBench = 0, fPts = 0, fPen = 0, fPw = 0, fBw = 0, fCovered = 0, fPointMissing = false, fBenchMissing = false;
        let fStarterSurplus = 0, fBenchSurplus = 0, fEligibleStarts = 0, fEligibleBench = 0, fRaMissing = 0, fRaPartial = !!(p.status === 'partial' || p.partial || (finite(p.missing) && p.missing > 0));
        for (const u of usage) {
          fCovered++;
          if (u.started) { fStarts++; if (finite(u.points)) { fPts += u.points; fPw++; } else { fPointMissing = true; } }
          else { fBench++; if (finite(u.points)) { fPen += u.points; fBw++; } else { fBenchMissing = true; } }
          if (!finite(level)) { fRaMissing++; continue; }
          if (!finite(u.points)) { fRaMissing++; fRaPartial = true; continue; }
          if (u.started) { fEligibleStarts++; fStarterSurplus += u.points - level; } else { fEligibleBench++; fBenchSurplus += u.points - level; }
        }
        out.starts += fStarts; out.bench += fBench; out.coveredWeeks += fCovered;
        if (fPointMissing) out.starterPointsComplete = false; else { out.starterPointsReported += fPts; out.pointWeeks += fPw; }
        if (fBenchMissing) out.benchPointsComplete = false; else { out.benchPointsReported += fPen; out.benchPointWeeks += fBw; }
        if (fRaMissing === 0 && !fRaPartial) { raOk++; out.replacementAdjusted.starter += fStarterSurplus; out.replacementAdjusted.bench += fBenchSurplus; out.replacementAdjusted.total += fStarterSurplus + fBenchSurplus; out.replacementAdjusted.eligibleStarts += fEligibleStarts; out.replacementAdjusted.eligibleBench += fEligibleBench; }
        else if (fEligibleStarts + fEligibleBench > 0) { raPartial++; out.replacementAdjusted.starter += fStarterSurplus; out.replacementAdjusted.bench += fBenchSurplus; out.replacementAdjusted.total += fStarterSurplus + fBenchSurplus; out.replacementAdjusted.eligibleStarts += fEligibleStarts; out.replacementAdjusted.eligibleBench += fEligibleBench; out.replacementAdjusted.missing += fRaMissing; }
        else { raMissing++; out.replacementAdjusted.missing += fRaMissing; }
      }
      out.replacementAdjusted.status = raOk || raPartial ? ((raMissing || raPartial) ? 'partial' : 'known') : 'unavailable';
      if (out.replacementAdjusted.status === 'unavailable') { out.replacementAdjusted.starter = null; out.replacementAdjusted.bench = null; out.replacementAdjusted.total = null; }
      return out;
    }

    function sumMarketSpells(list) {
      const out = { spells: list.length, pricedSpells: 0, unpricedSpells: 0, acquisitionValue: 0, totalChange: 0, realizedChange: 0, unrealizedChange: 0, realizedSpells: 0, unrealizedSpells: 0, currentValue: 0, currentPricedSpells: 0, currentUnpricedSpells: 0 };
      for (const sp of list) {
        if (sp.market && sp.market.status === 'known') {
          out.pricedSpells++; out.acquisitionValue += sp.market.acquisitionValue; out.totalChange += sp.market.change;
          if (sp.market.realized) { out.realizedChange += sp.market.change; out.realizedSpells++; } else { out.unrealizedChange += sp.market.change; out.unrealizedSpells++; }
        } else out.unpricedSpells++;
        if (sp.status === 'open') {
          if (usableQuote(sp.currentMarketValue)) { out.currentValue += sp.currentMarketValue.value; out.currentPricedSpells++; } else out.currentUnpricedSpells++;
        }
      }
      if (!out.pricedSpells) { out.acquisitionValue = null; out.totalChange = null; out.realizedChange = null; out.unrealizedChange = null; out.preservationPct = null; }
      else out.preservationPct = out.acquisitionValue > 0 ? round(100 * out.totalChange / out.acquisitionValue, 2) : null;
      out.currentValue = out.currentPricedSpells ? out.currentValue : null;
      return out;
    }

    function spellInvestmentItem(sp) {
      const asset = assets.get(sp.assetKey);
      return {
        spellId: sp.spellId, assetKey: sp.assetKey, name: sp.assetName, type: sp.assetType, position: sp.position,
        category: sp.managerCategory, owner: sp.owner, ownerName: sp.ownerName,
        acquisitionType: sp.acquisitionType, acquiredAt: sp.acquiredAt, acquisitionDate: dateMs(sp.acquiredAt), acquisitionSeason: sp.acquisitionSeason, acquisitionManagerId: sp.acquisitionManagerId,
        status: sp.status, departedAt: sp.departedAt, dispositionType: sp.dispositionType, dispositionToHandle: sp.dispositionToHandle,
        realized: sp.status === 'closed', acquisitionCost: sp.acquisitionCost, provenanceIncomplete: sp.provenanceIncomplete,
        market: sp.market, production: sp.production ? { status: sp.production.status, starts: sp.production.starts, bench: sp.production.bench, starterPoints: sp.production.points, benchPoints: sp.production.benchPoints, replacementAdjusted: sp.production.replacementAdjusted, covered: sp.production.covered, partial: sp.production.partial } : null,
        classifications: sp.classifications, viaDraft: sp.viaDraft, currentStatus: asset?.currentStatus || null, currentOwner: asset?.currentOwner ?? null
      };
    }

    /* ---------- Franchise / manager career reports ---------- */
    const allHandles = new Set([
      ...Object.keys(lc.franchiseNames || {}),
      ...currentTeams.map(t => String(t.handle)),
      ...seasons.flatMap(s => Object.keys(s.owners || {})),
      ...allSpells.map(sp => sp.owner).filter(x => x != null)
    ]);
    const portfolioMap = state?.managerPortfolio instanceof Map ? state.managerPortfolio : null;
    const playoffPortfolioMap = state?.managerPlayoffPortfolio instanceof Map ? state.managerPlayoffPortfolio : null;
    const metricMap = state?.seasonMetricsByFranchise instanceof Map ? state.seasonMetricsByFranchise : null;
    const allGraded = state?.allGraded || [];

    function titleContextFor(handle, season) {
      const out = { title: null, bracket: null, season: Number(season), source: 'existing trade competitive context (verified playoff bracket)' };
      for (const g of allGraded) {
        if (Number(g?.tx?.season) !== Number(season)) continue;
        for (const letter of ['A', 'B']) {
          if (String(g['team' + letter]?.rosterId) === String(handle)) {
            const ctx = g.competitiveContext?.[letter];
            if (ctx) { if (ctx.title != null) out.title = ctx.title; if (ctx.bracket != null) out.bracket = ctx.bracket; }
          }
        }
      }
      return out;
    }

    for (const handleRaw of [...allHandles].sort((a, b) => String(a).localeCompare(String(b), undefined, { numeric: true }))) {
      const handle = String(handleRaw);
      const ownerRows = seasons.map(s => {
        const o = s.owners?.[handle] || null;
        return { season: Number(s.season), leagueId: String(s.leagueId), primary: o?.primary ? String(o.primary) : null, coOwners: (o?.coOwners || []).map(String), teamName: o?.teamName || teamName(handle), localRosterId: o?.localRosterId ?? null, linked: !!o };
      });
      const ascOwners = [...ownerRows].sort((a, b) => a.season - b.season);
      const latestOwnerRow = ascOwners[ascOwners.length - 1] || null;
      const currentManagerId = latestOwnerRow?.primary || null;
      let tenureStartSeason = null;
      if (currentManagerId) {
        for (let i = ascOwners.length - 1; i >= 0; i--) { if (ascOwners[i].primary === currentManagerId) tenureStartSeason = ascOwners[i].season; else break; }
      }
      const ownerSpells = allSpells.filter(sp => sp.owner === handle);
      for (const sp of ownerSpells) {
        let cat;
        if (sp.originUnobserved || ['unobserved-origin', 'prior-transfer-unobserved', 'custody-reopened-unverified'].includes(sp.acquisitionType)) cat = 'origin-uncertain';
        else if (!currentManagerId) cat = 'no-current-manager';
        else if (sp.acquisitionManagerId && sp.acquisitionManagerId !== currentManagerId) cat = 'inherited';
        else if (sp.acquisitionSeason != null && tenureStartSeason != null && sp.acquisitionSeason < tenureStartSeason) cat = 'inherited';
        else if (sp.acquisitionManagerId === currentManagerId) cat = 'current-manager';
        else if (sp.assetType === 'pick' && sp.acquisitionType === 'original-own-pick' && sp.acquiredAt == null) {
          // Own future picks seeded from the cutoff ledger have no acquisition event. When their
          // draft season is after the loaded season they are current franchise capital, not
          // an asset acquired by a prior manager.
          const pkSeason = Number(assets.get(sp.assetKey)?.pick?.season);
          const curSeason = Number(lc.currentSeason) || (ascOwners.length ? ascOwners[ascOwners.length - 1].season : null);
          cat = finite(pkSeason) && finite(curSeason) && pkSeason > curSeason ? 'current-manager' : 'inherited';
        }
        else if ((sp.acquisitionType === 'original-own-pick' || sp.acquisitionEventId == null) && sp.acquiredAt == null) {
          const firstOwner = ascOwners[0];
          cat = firstOwner && firstOwner.primary === currentManagerId ? 'current-manager' : 'inherited';
        } else if (sp.acquisitionSeason != null && tenureStartSeason != null && sp.acquisitionSeason >= tenureStartSeason) cat = 'current-manager';
        else cat = 'inherited';
        sp.managerCategory = cat;
      }
      const byCategory = cat => ownerSpells.filter(sp => sp.managerCategory === cat);
      const openSpells = ownerSpells.filter(sp => sp.status === 'open');
      const currentManagerSpells = byCategory('current-manager');
      const inheritedSpells = byCategory('inherited');
      const uncertainSpells = byCategory('origin-uncertain');
      const franchiseComponents = invComponentsByOwner.get(handle) || [];
      const verifiedComponentIds = new Set(franchiseComponents.filter(c => c.verified).map(c => c.componentId));

      // Current holdings (one open spell per asset, so no asset is counted twice).
      const currentHoldings = openSpells.map(sp => {
        const asset = assets.get(sp.assetKey);
        const comp = invComponentBySpell.get(sp.spellId);
        const custodyVerified = sp.assetType === 'player' ? !!sp.snapshotVerified && !sp.custodyUnverifiedAtCutoff && !sp.custodyMismatch : (sp.assetType === 'pick' && !sp.custodyMismatch && sp.snapshotVerified === true);
        const verified = custodyVerified && !sp.originUnobserved && !sp.provenanceIncomplete;
        const investmentVerified = !!(verified && comp && comp.verified && usableQuote(sp.currentMarketValue));
        const displayQ = sp.assetType === 'pick' && !usableQuote(sp.currentMarketValue) ? sp.displayCurrentValue : sp.currentMarketValue;
        return {
          spellId: sp.spellId, assetKey: sp.assetKey, name: sp.assetName, type: sp.assetType, position: sp.position, category: sp.managerCategory,
          acquisitionType: sp.acquisitionType, acquiredAt: sp.acquiredAt, acquisitionEventId: sp.acquisitionEventId,
          verified, custodyVerified, investmentVerified, componentId: comp?.componentId || null, componentVerificationStatus: comp?.verificationStatus || 'approximate',
          custodyUnverifiedAtCutoff: sp.custodyUnverifiedAtCutoff, custodyMismatch: sp.custodyMismatch, originUnobserved: sp.originUnobserved,
          value: usableQuote(sp.currentMarketValue) ? sp.currentMarketValue.value : null,
          displayValue: displayQ?.value ?? null, displayStatus: displayQ?.status || 'unavailable', displayBasis: displayQ?.basis || displayQ?.slotBasis || null,
          quoteDate: usableQuote(sp.currentMarketValue) ? sp.currentMarketValue.date : null,
          unresolvedFuture: asset?.type === 'pick' && asset.meta.convertedAt == null,
          overdueConversion: asset?.type === 'pick' && asset.meta.convertedAt == null && asset.pick && Number(asset.pick.season) < Number(latestSeasonNum || lc.currentSeason || 0)
        };
      });
      const currentVerified = currentHoldings.filter(h => h.verified && finite(h.value));
      const currentHeldValue = currentVerified.reduce((n, h) => n + h.value, 0);
      const currentInvestmentVerifiedValue = currentHoldings.filter(h => h.investmentVerified && finite(h.value)).reduce((n, h) => n + h.value, 0);
      const unresolvedPicks = currentHoldings.filter(h => h.type === 'pick' && h.unresolvedFuture !== false && h.type === 'pick' && assets.get(h.assetKey)?.meta?.convertedAt == null).map(h => ({
        ...h, season: assets.get(h.assetKey)?.pick?.season ?? null, round: assets.get(h.assetKey)?.pick?.round ?? null, originalHandle: assets.get(h.assetKey)?.pick?.originalHandle ?? null
      }));
      const heldFromEarlier = currentHoldings.filter(h => !h.originUnobserved && h.acquiredAt != null && h.acquisitionEventId != null);

      // Production summaries.
      const productionAll = sumProductionSpells(ownerSpells);
      const productionByCategory = {
        currentManager: sumProductionSpells(currentManagerSpells),
        inherited: sumProductionSpells(inheritedSpells),
        originUncertain: sumProductionSpells(uncertainSpells)
      };
      const productionByAcquisitionType = {};
      for (const sp of ownerSpells) {
        const key = sp.acquisitionType || 'unknown';
        if (!productionByAcquisitionType[key]) productionByAcquisitionType[key] = [];
        productionByAcquisitionType[key].push(sp);
      }
      for (const k of Object.keys(productionByAcquisitionType)) productionByAcquisitionType[k] = sumProductionSpells(productionByAcquisitionType[k]);
      const currentManagerProduction = productionForManager(handle, ownerSpells, currentManagerId, null, tenureStartSeason);
      const currentManagerAcquisitionsProduction = productionForManager(handle, ownerSpells, currentManagerId, 'current-manager', tenureStartSeason);

      // Market summaries. sumMarketSpells measures ownership-period market
      // change only; complete lifetime investment accounting is separate below.
      const marketAll = sumMarketSpells(ownerSpells);
      const marketCurrentManager = sumMarketSpells(currentManagerSpells);
      const marketInherited = sumMarketSpells(inheritedSpells);
      const marketVerified = sumMarketSpells(ownerSpells.filter(sp => { const c = invComponentBySpell.get(sp.spellId); return !!(c && c.verified); }));
      const marketApproximate = sumMarketSpells(ownerSpells.filter(sp => { const c = invComponentBySpell.get(sp.spellId); return !(c && c.verified); }));
      const investmentLedgerVerified = summarizeInvestmentComponents(franchiseComponents, 'verified');
      const investmentLedgerApproximate = summarizeInvestmentComponents(franchiseComponents, 'approximate');
      const investmentLedgerAll = summarizeInvestmentComponents(franchiseComponents, 'all');
      const rankedMarket = ownerSpells.filter(sp => sp.assetType === 'player' && sp.market?.status === 'known').slice().sort((a, b) => b.market.change - a.market.change);
      const rankedProduction = ownerSpells.filter(sp => sp.assetType === 'player' && sp.production && sp.production.replacementAdjusted && sp.production.replacementAdjusted.status === 'known' && finite(sp.production.replacementAdjusted.total)).slice().sort((a, b) => b.production.replacementAdjusted.total - a.production.replacementAdjusted.total);
      const bestMarket = rankedMarket.slice(0, 5).map(spellInvestmentItem);
      const worstMarket = rankedMarket.slice(-5).reverse().map(spellInvestmentItem);
      const bestProduction = rankedProduction.slice(0, 5).map(spellInvestmentItem);
      const currentManagerBest = rankedMarket.filter(sp => sp.managerCategory === 'current-manager').slice(0, 3).map(spellInvestmentItem);
      const currentManagerWorst = rankedMarket.filter(sp => sp.managerCategory === 'current-manager').slice(-3).reverse().map(spellInvestmentItem);
      const inheritedOpen = openSpells.filter(sp => sp.managerCategory === 'inherited').map(spellInvestmentItem);
      const inheritedHoldingsValue = inheritedOpen.reduce((n, it) => n + (usableQuote(spells.get(it.spellId).currentMarketValue) ? spells.get(it.spellId).currentMarketValue.value : 0), 0);

      // Draft capital transformed through trades and drafts.
      const mySelections = (lc.selections || []).filter(sel => String(sel.selectingHandle) === handle);
      const draftEventMap = new Map();
      for (const ev of events) if (ev.kind === 'draft') draftEventMap.set(`${ev.sel.draftId}:${ev.sel.overall}:${ev.sel.playerId}`, ev);
      const pickSpellsByAsset = new Map();
      for (const sp of allSpells) if (sp.assetType === 'pick') {
        if (!pickSpellsByAsset.has(sp.assetKey)) pickSpellsByAsset.set(sp.assetKey, []);
        pickSpellsByAsset.get(sp.assetKey).push(sp);
      }
      const selectionRows = mySelections.map(sel => {
        const ev = draftEventMap.get(`${sel.draftId}:${sel.overall}:${sel.playerId}`);
        const pickKey = sel.draftKind === 'rookie' && sel.originalHandle != null ? `pick:${sel.season}-${sel.round}-${sel.originalHandle}` : null;
        const convSpell = pickKey ? (pickSpellsByAsset.get(pickKey) || []).find(sp => sp.dispositionEventId === ev?.id) || null : null;
        const usedAcquiredPick = !!(convSpell && convSpell.acquisitionType !== 'original-own-pick' && !convSpell.originHeldAtObservationStart);
        const selManager = managerAtSeason(lc, handle, sel.season);
        const playerSpell = ev ? events.find(e => e.id === ev.id) && [...spells.values()].find(sp => sp.acquisitionEventId === ev.id && sp.assetKey === 'player:' + sel.playerId) : null;
        return {
          selectionKey: `${sel.draftId}:${sel.overall}:${sel.playerId}`, season: Number(sel.season), draftId: sel.draftId, draftKind: sel.draftKind,
          round: sel.round, slot: sel.slot, overall: sel.overall, playerId: sel.playerId, playerName: sel.playerName, position: sel.position,
          originalHandle: sel.originalHandle, selectingHandle: sel.selectingHandle, pickKey, usedAcquiredPick,
          pickAcquisitionType: convSpell?.acquisitionType || null, pickAcquisitionCost: convSpell?.acquisitionCost || null,
          draftEventId: ev?.id || null, at: sel.at, atBasis: ev?.atBasis || sel.atBasis || null, approximateTiming: !sel.pickedAt,
          managerCategory: selManager === currentManagerId && currentManagerId ? 'current-manager' : 'inherited',
          playerSpellId: playerSpell?.spellId || null, currentAsset: playerSpell ? 'player:' + sel.playerId : null,
          currentValue: playerSpell && assets.get('player:' + sel.playerId)?.currentValue ? assets.get('player:' + sel.playerId).currentValue.value : null,
          currentStatus: playerSpell ? assets.get('player:' + sel.playerId)?.currentStatus || null : null
        };
      });
      let pickRightsIn = 0, pickRightsOut = 0, round1In = 0, round1Out = 0;
      for (const ev of events) {
        if (ev.kind !== 'transaction' || ev.eventType !== 'trade' || !ev.applied || !ev.tx) continue;
        for (const pk of ev.tx.draftPicks || []) {
          if (String(pk.ownerHandle) === handle) { pickRightsIn++; if (Number(pk.round) === 1) round1In++; }
          if (String(pk.previousOwnerHandle) === handle) { pickRightsOut++; if (Number(pk.round) === 1) round1Out++; }
        }
      }
      const descendantAssetKeys = new Set();
      for (const row of selectionRows) {
        if (!row.currentAsset) continue;
        const ad = assetDescendantSummary(row.currentAsset, row.playerSpellId);
        for (const k of ad.assetKeys || []) descendantAssetKeys.add(k);
      }
      // Also include selections whose player spell was not linked by event id.
      // Descendants start from that selection's spell, never from a later
      // reacquisition of the same player.
      for (const sp of ownerSpells) {
        if (!['startup-draft', 'rookie-draft'].includes(sp.acquisitionType)) continue;
        const ad = assetDescendantSummary(sp.assetKey, sp.spellId);
        for (const k of ad.assetKeys || []) descendantAssetKeys.add(k);
      }
      let descendantValueAll = 0, descendantValueHeld = 0, descendantPriced = 0, descendantUnpriced = 0;
      for (const k of descendantAssetKeys) {
        const openSp = openSpellOfAsset(k);
        if (!openSp) continue;
        if (usableQuote(openSp.currentMarketValue)) {
          descendantValueAll += openSp.currentMarketValue.value; descendantPriced++;
          if (openSp.owner === handle) descendantValueHeld += openSp.currentMarketValue.value;
        } else descendantUnpriced++;
      }
      const draftCapital = {
        selections: selectionRows.length,
        startupSelections: selectionRows.filter(r => r.draftKind === 'startup').length,
        rookieSelections: selectionRows.filter(r => r.draftKind === 'rookie').length,
        rookieSelectionsUsingAcquiredPick: selectionRows.filter(r => r.usedAcquiredPick).length,
        acquiredPickSelections: selectionRows.filter(r => r.usedAcquiredPick).map(r => ({ season: r.season, round: r.round, playerName: r.playerName, pickKey: r.pickKey, acquisitionType: r.pickAcquisitionType })),
        pickRightsAcquiredInTrades: pickRightsIn, pickRightsTradedAway: pickRightsOut, firstRoundPicksIn: round1In, firstRoundPicksOut: round1Out, netPickRights: pickRightsIn - pickRightsOut,
        selectionRows,
        currentDescendantsFromSelections: {
          assetKeys: [...descendantAssetKeys].sort(), count: descendantAssetKeys.size,
          totalCurrentValueAllOwners: descendantPriced && descendantUnpriced === 0 ? descendantValueAll : null,
          pricedValueAllOwners: descendantPriced ? descendantValueAll : null,
          totalCurrentValueHeldByFranchise: descendantValueHeld,
          partial: descendantUnpriced > 0, complete: descendantPriced > 0 && descendantUnpriced === 0,
          pricedCount: descendantPriced, unpricedCount: descendantUnpriced,
          note: 'Union of current assets reachable from every selection made by this franchise through shared trade packages and draft conversions. Shared/converged assets are included once; never added to another counterfactual.'
        },
        approximateTimingCount: selectionRows.filter(r => r.approximateTiming).length
      };

      // Seasonal rows, manager turnover and franchise renewals.
      const metricsRows = metricMap ? (metricMap.get(handle) || metricMap.get(Number(handle)) || []) : [];
      const metricBySeason = new Map(metricsRows.map(r => [Number(r.season), r]));
      const seasonsRows = ascOwners.map((o, idx) => {
        const m = metricBySeason.get(o.season) || null;
        const prev = idx > 0 ? ascOwners[idx - 1] : null;
        const tctx = titleContextFor(handle, o.season);
        const owner = seasons.find(s => Number(s.season) === o.season)?.owners?.[handle];
        let allocatedWins = null, allocatedWeeks = 0, tradeCount = 0, realizedTrades = 0;
        for (const ev of events) {
          if (ev.kind !== 'transaction' || ev.eventType !== 'trade' || !ev.applied || Number(ev.season) !== o.season) continue;
          const ts = ev.timing?.sides?.[handle]; if (!ts) continue;
          tradeCount++;
          const ar = ts.eventual?.allocatedRegular;
          if (ar && finite(ar.head) && finite(ar.median)) { allocatedWins = (allocatedWins || 0) + ar.head + ar.median; allocatedWeeks += Number(ar.weeks) || 0; realizedTrades++; }
        }
        return {
          season: o.season, leagueId: o.leagueId, managerId: o.primary, managerLabel: o.primary ? `Manager ${o.primary}` : 'Vacant / no primary', coOwners: o.coOwners,
          managerChangedFromPriorSeason: idx > 0 && (ascOwners[idx - 1].primary !== o.primary), rosterLinkedAcrossRenewal: o.linked,
          record: m?.record || null, h2h: m?.h2h || null, med: m?.med || null, allPlay: m?.allPlay || null,
          expectedWins: numOrNull(m?.expectedWins), luck: numOrNull(m?.luck), pf: numOrNull(m?.pf), pa: numOrNull(m?.pa),
          lineupEfficiencyPct: numOrNull(m?.lineup?.efficiencyPct), lineupStatus: m?.lineup?.status || null, lineupWeeks: m?.lineup?.weeks ?? null,
          replacement: m?.replacement || null, complete: m?.complete ?? null,
          tradeCount, allocatedRegularWins: allocatedWins, allocatedRegularWeeks: allocatedWeeks || null, modeledRegularTrades: realizedTrades,
          title: tctx.title, bracket: tctx.bracket, competitiveContextSource: tctx.source
        };
      });

      // Buying and selling effectiveness (separate).
      const tradeEvents = events.filter(ev => ev.kind === 'transaction' && ev.eventType === 'trade' && ev.applied && ev.timing?.sides?.[handle]);
      const buying = {
        trades: tradeEvents.length, tradesWithExistingGrade: 0, multiTeamTrades: 0, existingAtTradeEdgeSum: 0, existingAtTradeEdgeCount: 0, existingAtTradeEdgeMean: null,
        lifecycleQuoteEdgeSum: 0, lifecycleQuoteEdgeCount: 0, lifecycleQuoteEdgeMean: null,
        boughtBeforeAppreciationCount: 0, boughtAtDiscountCount: 0, productiveAssetAtDiscountCount: 0,
        acquisitionHorizonStats: Object.fromEntries(HORIZONS.map(d => [d, { count: 0, sumChangePct: 0, meanChangePct: null }])),
        acquisitionCountByType: {}
      };
      const selling = {
        saleEvents: tradeEvents.filter(ev => (ev.sides[handle]?.sentSpells || []).length > 0).length,
        soldSpells: 0, salesAtLoss: 0, salesAtGain: 0, soldBeforeDepreciationCount: 0, soldLowButAvoidedLossCount: 0, soldHighBeforeDeclineCount: 0, soldHighBeforeDecliningProductionCount: 0,
        avoidedDepreciationByHorizon: Object.fromEntries(HORIZONS.map(d => [d, { count: 0, sum: 0 }])),
        missedAppreciationByHorizon: Object.fromEntries(HORIZONS.map(d => [d, { count: 0, sum: 0 }])),
        existingMarketReturnSwingSum: 0, existingMarketReturnCount: 0, existingMarketReturnMeanSwing: null
      };
      const sacrifice = { tradesWithMarketValueSacrifice: 0, valueSacrificedForCompetitiveGain: 0, valueSacrificedWithoutCompetitiveBenefit: 0, valueSacrificedOutcomeUnknown: 0, list: [] };
      for (const ev of tradeEvents) {
        const ts = ev.timing.sides[handle];
        if (ts.atTime.packageMarket?.basis?.startsWith('existing')) {
          buying.tradesWithExistingGrade++;
          if (finite(ts.atTime.packageMarket.edge)) { buying.existingAtTradeEdgeSum += ts.atTime.packageMarket.edge; buying.existingAtTradeEdgeCount++; }
        } else if (finite(ts.atTime.packageMarket?.edge)) {
          buying.lifecycleQuoteEdgeSum += ts.atTime.packageMarket.edge; buying.lifecycleQuoteEdgeCount++;
        }
        if (ev.txSummary.multiTeam) buying.multiTeamTrades++;
        if (finite(ts.eventual.existingMarketReturn?.swing)) { selling.existingMarketReturnSwingSum += ts.eventual.existingMarketReturn.swing; selling.existingMarketReturnCount++; }
        const cls = ts.eventual.classification;
        if (cls === 'value-sacrificed-for-competitive-gain') sacrifice.valueSacrificedForCompetitiveGain++;
        else if (cls === 'value-sacrificed-without-competitive-benefit') sacrifice.valueSacrificedWithoutCompetitiveBenefit++;
        else if (cls === 'value-sacrificed-outcome-unknown') sacrifice.valueSacrificedOutcomeUnknown++;
        if (cls && cls !== 'no-market-value-sacrifice') {
          sacrifice.tradesWithMarketValueSacrifice++;
          sacrifice.list.push({ transactionId: ev.transactionId, season: ev.season, at: ev.at, classification: cls, atTimeEdge: ts.atTime.packageMarket?.edge ?? null, allocatedRegularWins: ts.eventual.allocatedRegularWins, relativeSacrificePct: ts.eventual.relativeSacrificePct, atTimeGradeBucket: ts.atTime.existingGrade?.bucket ?? null, eventualAllocatedUnknown: ts.eventual.allocatedRegularWins == null });
        }
        for (const r of ts.received) {
          const sp = spells.get(r.spellId); if (!sp) continue;
          buying.acquisitionCountByType[sp.acquisitionType] = (buying.acquisitionCountByType[sp.acquisitionType] || 0) + 1;
          const ac = sp.classifications.acquisition;
          if (ac?.boughtBeforeAppreciation) buying.boughtBeforeAppreciationCount++;
          if (ac?.boughtAtDiscount) buying.boughtAtDiscountCount++;
          if (ac?.productiveAssetAtDiscount) buying.productiveAssetAtDiscountCount++;
          for (const d of HORIZONS) { const v = ac?.horizonChangePct?.[d]; if (finite(v)) { buying.acquisitionHorizonStats[d].count++; buying.acquisitionHorizonStats[d].sumChangePct += v; } }
        }
        for (const sref of ts.sent) {
          const sp = spells.get(sref.spellId); if (!sp || sp.assetType !== 'player') continue;
          selling.soldSpells++;
          const dc = sp.classifications.disposition; if (!dc) continue;
          if (dc.soldAtLoss) selling.salesAtLoss++;
          if (!dc.soldAtLoss && usableQuote(sp.dispositionMarketValue) && usableQuote(sp.acquisitionMarketValue)) selling.salesAtGain++;
          if (dc.soldBeforeDepreciation) selling.soldBeforeDepreciationCount++;
          if (dc.soldLowButAvoidedLoss) selling.soldLowButAvoidedLossCount++;
          if (dc.soldHighBeforeDecline) selling.soldHighBeforeDeclineCount++;
          if (dc.soldHighBeforeDecliningProduction) selling.soldHighBeforeDecliningProductionCount++;
          for (const d of HORIZONS) {
            if (finite(dc.avoidedDepreciationByHorizon?.[d])) { selling.avoidedDepreciationByHorizon[d].count++; selling.avoidedDepreciationByHorizon[d].sum += dc.avoidedDepreciationByHorizon[d]; }
            if (finite(dc.missedAppreciationByHorizon?.[d])) { selling.missedAppreciationByHorizon[d].count++; selling.missedAppreciationByHorizon[d].sum += dc.missedAppreciationByHorizon[d]; }
          }
        }
      }
      buying.existingAtTradeEdgeMean = buying.existingAtTradeEdgeCount ? round(buying.existingAtTradeEdgeSum / buying.existingAtTradeEdgeCount, 2) : null;
      buying.lifecycleQuoteEdgeMean = buying.lifecycleQuoteEdgeCount ? round(buying.lifecycleQuoteEdgeSum / buying.lifecycleQuoteEdgeCount, 2) : null;
      for (const d of HORIZONS) buying.acquisitionHorizonStats[d].meanChangePct = buying.acquisitionHorizonStats[d].count ? round(buying.acquisitionHorizonStats[d].sumChangePct / buying.acquisitionHorizonStats[d].count, 2) : null;
      selling.existingMarketReturnMeanSwing = selling.existingMarketReturnCount ? round(selling.existingMarketReturnSwingSum / selling.existingMarketReturnCount, 2) : null;
      for (const d of HORIZONS) {
        selling.avoidedDepreciationByHorizon[d].mean = selling.avoidedDepreciationByHorizon[d].count ? round(selling.avoidedDepreciationByHorizon[d].sum / selling.avoidedDepreciationByHorizon[d].count, 2) : null;
        selling.missedAppreciationByHorizon[d].mean = selling.missedAppreciationByHorizon[d].count ? round(selling.missedAppreciationByHorizon[d].sum / selling.missedAppreciationByHorizon[d].count, 2) : null;
      }

      // Competitive portfolio reuse.
      const regularPortfolio = portfolioMap ? (portfolioMap.get(handle) || portfolioMap.get(handleRaw) || null) : null;
      const playoffPortfolio = playoffPortfolioMap ? (playoffPortfolioMap.get(handle) || playoffPortfolioMap.get(handleRaw) || null) : null;
      const summarizePortfolio = p => p ? {
        weeks: p.weeks ?? null, head: p.head ?? null, median: p.median ?? null, totalWins: finite(p.head) && finite(p.median) ? p.head + p.median : null,
        points: p.points ?? null, withHead: p.withHead ?? null, withMedian: p.withMedian ?? null, withoutHead: p.withoutHead ?? null, withoutMedian: p.withoutMedian ?? null,
        byTradeCount: Object.keys(p.byTrade || {}).length, exactWeeks: p.exactWeeks ?? null, approxWeeks: p.approxWeeks ?? null, skipped: p.skipped ?? null,
        championshipWeeks: p.championshipWeeks ?? null, championshipImpact: p.championshipImpact ?? null
      } : null;
      let objectiveRows = [], seasonStrategyRows = [];
      if (Vault && typeof Vault.managerObjectiveResults === 'function' && state?.allGraded) {
        try { objectiveRows = Vault.managerObjectiveResults(state.allGraded, handle, regularPortfolio) || []; } catch (e) { objectiveRows = []; }
      }
      if (Vault && typeof Vault.managerSeasonStrategy === 'function' && state?.allGraded) {
        try { seasonStrategyRows = Vault.managerSeasonStrategy(state.allGraded, handle) || []; } catch (e) { seasonStrategyRows = []; }
      }
      const seasonsPlayed = seasonsRows.filter(r => r.managerId != null);
      const titles = seasonsRows.filter(r => r.title === 'champion').map(r => r.season);
      const runnerUps = seasonsRows.filter(r => r.title === 'runner-up').map(r => r.season);
      const aggregateMetrics = seasonsPlayed.length ? {
        seasons: seasonsPlayed.length, titles, runnerUps,
        actualWins: seasonsPlayed.every(r => finite(Number(r.record?.w))) ? seasonsPlayed.reduce((n, r) => n + Number(r.record.w), 0) : null,
        expectedWins: seasonsPlayed.some(r => finite(r.expectedWins)) ? round(seasonsPlayed.reduce((n, r) => n + (finite(r.expectedWins) ? r.expectedWins : 0), 0), 2) : null,
        scheduleLuck: seasonsPlayed.some(r => finite(r.luck)) ? round(seasonsPlayed.reduce((n, r) => n + (finite(r.luck) ? r.luck : 0), 0), 2) : null,
        lineupEfficiencyMeanPct: (() => { const vals = seasonsPlayed.map(r => r.lineupEfficiencyPct).filter(finite); return vals.length ? round(vals.reduce((a, b) => a + b, 0) / vals.length, 2) : null; })(),
        lineupEfficiencySeasons: seasonsPlayed.filter(r => finite(r.lineupEfficiencyPct)).length
      } : { seasons: 0, titles: [], runnerUps: [], actualWins: null, expectedWins: null, scheduleLuck: null, lineupEfficiencyMeanPct: null, lineupEfficiencySeasons: 0 };

      const report = {
        franchiseId: handle, handle, name: teamName(handle),
        currentManagerId, currentManagerRole: currentManagerId ? 'primary' : (latestOwnerRow?.coOwners?.length ? 'co-owner only / no primary' : 'vacant / no primary'),
        latestSeason: latestOwnerRow?.season ?? null, tenureStartSeason,
        seasonsObserved: ownerRows.length, managerRows: ownerRows,
        managerChangedAcrossLoadedHistory: ascOwners.some((r, i) => i > 0 && r.primary !== ascOwners[i - 1].primary),
        managerChanges: ascOwners.map((r, i) => i > 0 && r.primary !== ascOwners[i - 1].primary ? { season: r.season, from: ascOwners[i - 1].primary, to: r.primary } : null).filter(Boolean),
        inherited: {
          spellsCount: inheritedSpells.length, openCount: inheritedOpen.length, openValue: round(inheritedHoldingsValue, 0),
          market: marketInherited, production: productionByCategory.inherited, heldAssets: inheritedOpen,
          note: 'Inherited = acquired in an earlier manager tenure (or before the current manager\'s continuous run). Kept separate from the current manager\'s own acquisitions.'
        },
        currentManagerInvestments: {
          managerId: currentManagerId, spellsCount: currentManagerSpells.length, market: marketCurrentManager,
          productionByAcquisitions: currentManagerAcquisitionsProduction, bestMarket: currentManagerBest, worstMarket: currentManagerWorst,
          note: 'Only acquisitions made under the current manager. Market change is the sum of per-ownership-period dated value changes, not a compounded return.'
        },
        originUncertain: { spellsCount: uncertainSpells.length, openCount: uncertainSpells.filter(s => s.status === 'open').length, note: 'Athlete acquisitions whose origin was not observed (for example, players on the roster before loaded events) are excluded from manager investment cost and change totals.' },
        production: {
          all: productionAll, byCategory: productionByCategory, byAcquisitionType: productionByAcquisitionType,
          currentManagerTenure: currentManagerProduction, currentManagerAcquisitionsOnly: currentManagerAcquisitionsProduction,
          verified: investmentLedgerVerified.production, approximate: investmentLedgerApproximate.production,
          note: 'Starter and bench production are counted only in fully observed weeks while the franchise owned the asset (never before acquisition or after departure). Replacement-adjusted totals use the existing Vault positional replacement levels; missing weeks make totals partial/null.'
        },
        market: {
          all: marketAll, currentManager: marketCurrentManager, inherited: marketInherited, verified: marketVerified, approximate: marketApproximate,
          scope: 'ownership-period market change (not complete lifetime investment return)',
          bestInvestments: bestMarket, worstInvestments: worstMarket, bestProductionInvestments: bestProduction,
          currentHoldingsValue: currentVerified.length ? round(currentHeldValue, 0) : null,
          currentInvestmentVerifiedValue: investmentLedgerVerified.terminal.currentDescendantValue.value != null ? round(investmentLedgerVerified.terminal.currentDescendantValue.value, 2) : null,
          currentHoldingsPricedCount: currentVerified.length, currentHoldingsUnpricedCount: currentHoldings.length - currentVerified.length,
          realizedVsUnrealized: { realized: marketAll.realizedChange, unrealized: marketAll.unrealizedChange, basis: 'Ownership-period market change only: each ownership period contributes its acquisition-to-disposition or acquisition-to-current change once. Closed releases are market marks, not sale proceeds. Complete lifetime return is in investmentLedger.' }
        },
        investmentLedger: {
          verified: investmentLedgerVerified, approximate: investmentLedgerApproximate, all: investmentLedgerAll,
          componentCount: franchiseComponents.length,
          note: 'Reconciled investment ledger. Verified accounting components have dated marks and verified custody (no disputed custody, inferred transfers or unresolved provenance); components using a first-observed original-own-pick baseline are verified for observed-period accounting only and withhold complete-lifetime return and lifetime percentage. Approximate components are reported separately and never added to verified totals. Additional capital in connected packages is the opening value of extra independent roots merged into the same trade/conversion component; original plus additional capital equals total root capital and is counted once. Releases have zero proceeds.'
        },
        draftCapital,
        buying, selling, valueSacrifice: sacrifice,
        currentHoldings, heldFromEarlierTransactions: heldFromEarlier, unresolvedFutureInvestments: unresolvedPicks,
        seasons: seasonsRows,
        performanceAcrossRenewals: { seasons: seasonsRows, managerChanges: ascOwners.map((r, i) => i > 0 && r.primary !== ascOwners[i - 1].primary ? { season: r.season, from: ascOwners[i - 1].primary, to: r.primary } : null).filter(Boolean), leagueIds: [...new Set(seasonsRows.map(r => r.leagueId))] },
        competitive: {
          regularPortfolio: summarizePortfolio(regularPortfolio), playoffPortfolio: summarizePortfolio(playoffPortfolio),
          objectiveResults: objectiveRows.map(r => ({ year: r.year, objective: r.objective, trades: r.trades, modeled: r.modeled, wins: round(r.wins, 2), points: round(r.points, 2), marked: r.marked, swing: round(r.swing, 2), bracket: r.bracket || null, title: r.title || null })),
          seasonStrategy: seasonStrategyRows.map(r => ({ year: r.year, trades: r.trades, windows: r.windows, starterTrades: r.starterTrades, starterDelta: round(r.starterDelta, 2), pickTrades: r.pickTrades, netPicks: r.netPicks, earlyPicks: r.earlyPicks, priced: r.priced, priceEdge: round(r.priceEdge, 2) })),
          aggregateMetrics, titles,
          tradingSkillEvidence: { atTradeExistingGradeMeanEdge: buying.existingAtTradeEdgeMean, atTradeExistingGradeTrades: buying.existingAtTradeEdgeCount, valueSacrifice: { forGain: sacrifice.valueSacrificedForCompetitiveGain, withoutBenefit: sacrifice.valueSacrificedWithoutCompetitiveBenefit, unknown: sacrifice.valueSacrificedOutcomeUnknown }, note: 'Separate from competitive recognition. A title or playoff berth does not by itself show trading or market skill.' },
          lineupManagementEvidence: { meanEfficiencyPct: aggregateMetrics.lineupEfficiencyMeanPct, seasons: aggregateMetrics.lineupEfficiencySeasons, scheduleLuck: aggregateMetrics.scheduleLuck, note: 'Lineup efficiency and schedule luck come from the existing season metrics engine; they are separate from trading and drafting.' },
          draftingSkillEvidence: { selections: draftCapital.selections, rookieSelectionsUsingAcquiredPick: draftCapital.rookieSelectionsUsingAcquiredPick, currentDescendantsFromSelections: draftCapital.currentDescendantsFromSelections, note: 'Descriptive draft-capital outcomes only. Rookie scouting skill is not isolated from inherited picks, trade returns or later outcomes.' },
          competitiveRecognition: { titles, runnerUps, brackets: seasonsRows.filter(r => r.bracket).map(r => ({ season: r.season, bracket: r.bracket, title: r.title })), note: 'Championship and playoff results are credited in recognition; they do not automatically classify a manager as a good market trader.' }
        },
        timeline: ownerSpells.slice().sort((a, b) => (b.acquiredAt ?? -Infinity) - (a.acquiredAt ?? -Infinity)).map(spellInvestmentItem)
      };
      model.franchises[handle] = report;
    }

    // Coverage / integrity / methodology / limits.
    const allTxs = seasons.flatMap(s => s.transactions || []);
    const typeCounts = allTxs.reduce((m, t) => { m[t.type] = (m[t.type] || 0) + 1; return m; }, {});
    const tradeEvents = events.filter(e => e.kind === 'transaction' && e.eventType === 'trade');
    const multiTeamTrades = tradeEvents.filter(e => e.txSummary.multiTeam).length;
    let marketCoverage = { acquisitionDated: 0, acquisitionUnavailable: 0, acquisitionStale: 0, acquisitionFuture: 0, dispositionDated: 0, dispositionUnavailable: 0, currentDated: 0, currentUnavailable: 0, currentStale: 0, currentSnapshotOnly: 0, marketChangeKnown: 0, marketChangeUnavailable: 0 };
    let productionCoverage = { playerSpells: 0, known: 0, partial: 0, unavailable: 0, noObservedWeeks: 0, notApplicable: 0 };
    for (const sp of allSpells) {
      const a = sp.acquisitionMarketValue?.status;
      if (a === 'dated') marketCoverage.acquisitionDated++; else if (a === 'stale') marketCoverage.acquisitionStale++; else if (a === 'future-quote') marketCoverage.acquisitionFuture++; else marketCoverage.acquisitionUnavailable++;
      if (sp.status === 'closed') { if (sp.dispositionMarketValue?.status === 'dated') marketCoverage.dispositionDated++; else marketCoverage.dispositionUnavailable++; }
      else { if (sp.currentMarketValue?.status === 'dated') marketCoverage.currentDated++; else if (sp.currentMarketValue?.status === 'stale') marketCoverage.currentStale++; else marketCoverage.currentUnavailable++; if (sp.displayCurrentValue?.status === 'snapshot-only') marketCoverage.currentSnapshotOnly++; }
      if (sp.market?.status === 'known') marketCoverage.marketChangeKnown++; else marketCoverage.marketChangeUnavailable++;
      if (sp.assetType === 'player') {
        productionCoverage.playerSpells++;
        const ps = sp.production?.status;
        if (ps === 'known') productionCoverage.known++; else if (ps === 'partial') productionCoverage.partial++; else if (ps === 'no-observed-weeks') productionCoverage.noObservedWeeks++; else if (ps === 'not-applicable') productionCoverage.notApplicable++; else productionCoverage.unavailable++;
      }
    }
    const openPlayer = [...spells.values()].filter(sp => sp.assetType === 'player' && sp.status === 'open').length;
    const openPick = [...spells.values()].filter(sp => sp.assetType === 'pick' && sp.status === 'open').length;
    const convertedPick = [...assets.values()].filter(a => a.type === 'pick' && a.meta.convertedAt != null).length;
    const invVerifiedComponents = invComponents.filter(c => c.verified);
    const invVerifiedCount = invVerifiedComponents.length;
    const invCompleteLifetimeCount = invVerifiedComponents.filter(c => c.openingComplete).length;
    const invObservedPeriodOnlyCount = invVerifiedComponents.length - invCompleteLifetimeCount;
    const invRootsObservedOpening = invComponents.reduce((n, c) => n + c.roots.filter(r => r.openingObserved).length, 0);
    const invIssueCounts = {}; for (const c of invComponents) for (const [k, v] of Object.entries(c.issueCounts || {})) invIssueCounts[k] = (invIssueCounts[k] || 0) + v;
    model.coverage = {
      seasons: seasons.map(s => ({ season: Number(s.season), leagueId: String(s.leagueId) })),
      seasonCount: seasons.length,
      transactions: allTxs.length, translatedTransactions: allTxs.filter(t => finite(t.at)).length, transactionTypes: typeCounts,
      trades: tradeEvents.length, multiTeamTrades, waivers: typeCounts.waiver || 0, freeAgents: typeCounts.free_agent || 0, commissioners: typeCounts.commissioner || 0,
      drafts: (lc.drafts || []).length, startupDrafts: (lc.drafts || []).filter(d => d.kind === 'startup').length, rookieDrafts: (lc.drafts || []).filter(d => d.kind === 'rookie').length,
      selections: (lc.selections || []).length, startupSelections: (lc.selections || []).filter(s => s.draftKind === 'startup').length, rookieSelections: (lc.selections || []).filter(s => s.draftKind === 'rookie').length,
      excludedEmptyDrafts: (lc.excludedDrafts || []).filter(d => /no picks/.test(d.reason || '')).length,
      events: events.length, appliedEvents, skippedEvents, draftEventsApplied, transactionEventsApplied: txEventsApplied,
      playersTracked: [...assets.values()].filter(a => a.type === 'player').length, picksTracked: [...assets.values()].filter(a => a.type === 'pick').length,
      spells: allSpells.length, openPlayerSpells: openPlayer, openPickSpells: openPick, convertedPicks: convertedPick,
      market: marketCoverage, production: productionCoverage,
      currentPicksSnapshot: (lc.currentPicks || []).length, openPicksMissingFromSnapshot: pickSnapshotMissing,
      exactDuplicateTransactions, conflictingDuplicateTransactions,
      currentRosterPlaceholders: [...spells.values()].filter(sp => sp.originUnobserved).length,
      investmentLedger: { components: invComponents.length, verifiedComponents: invVerifiedCount, approximateComponents: invComponents.length - invVerifiedCount, verifiedCompleteLifetimeComponents: invCompleteLifetimeCount, verifiedObservedPeriodOnlyComponents: invObservedPeriodOnlyCount, roots: invComponents.reduce((n, c) => n + c.rootCount, 0), rootsWithObservedOpening: invRootsObservedOpening, rootsWithFirstObservedOpeningOnly: invComponents.reduce((n, c) => n + c.rootCount, 0) - invRootsObservedOpening, openingInventoryPickRoots: invComponents.reduce((n, c) => n + c.roots.filter(r => r.isOpeningOwnPick).length, 0), issueCounts: invIssueCounts }
    };
    model.integrity = {
      status: errorCount > 0 ? 'issues' : (Object.keys(issueCounts).length ? 'warnings-or-notes' : 'clean'),
      counts: issueCounts, issues,
      duplicateTransactions: exactDuplicateTransactions, conflictingDuplicates: conflictingDuplicateTransactions,
      skippedEvents, undatedTransactions: events.filter(e => e.issues.includes('undated-transaction')).length,
      conflictTransactionIds: [...conflictingTx],
      note: 'Integrity notes list observed source gaps without inventing missing provenance. Error severity means an event or selection could not be applied; warning means an inference (such as an implied exit) was needed; info documents normal unobserved-origin holdings or approximate draft timestamps.'
    };
    model.methodology = {
      graph: 'Many-to-many event graph: ownership spells are nodes; a trade links every outgoing spell of a manager in the event to the whole incoming package of that manager. Specific outgoing assets are never paired one-to-one with incoming assets. Draft conversions link a pick-right spell to the selected player spell only.',
      ownership: 'Spells open on acquisition and close on drop, trade, waiver/free-agent departure or draft conversion. A later acquisition of a player whose exit was not recorded closes the prior spell as an inferred exit and marks provenance partial.',
      cost: 'Trade packages have joint cost only; no individual asset cost is allocated. Draft slots are recorded as draft capital, not converted into a market cost. Waiver FAAB is transaction-level and never split across multiple adds. Free-agent adds record zero draft/FAAB cost.',
      market: 'Market values reuse the existing dated Vault player/pick price series (Vault.buildHistoricalPricer) and existing trade timing marks. A quote counts as dated only at or before the event and within the freshness window; missing/stale/future quotes are disclosed, never zero.',
      production: 'Player production calls Vault.ownershipProduction with the existing weekly lineup evidence. Only fully observed weeks during ownership count; mixed acquisition/departure weeks are withheld. Bench points and replacement-adjusted starter/bench totals use observed points minus existing positional replacement levels.',
      timing: 'Existing trade timing marks (Vault.tradeTimingIndex) are reused when available. Otherwise the same dated Vault price series is sampled at 7/30/90/365/730 days. Horizons are evaluated separately, never summed. At-time reasonableness uses only trade-date grade/price/strategy data; eventual outcomes are separate fields.',
      counterfactuals: 'Joint portfolio wins and playoff outcomes reuse Vault.managerTradePortfolio allocations. They are event-level, never split per asset, and never added to another overlapping counterfactual. Current descendant values are deduplicated unions and are never added into portfolio totals.',
      investmentLedger: 'Ownership spells are partitioned into connected components using same-owner trade-consideration and draft-conversion edges only; asset continuity (reacquisition) never merges components. Each component counts its founding root opening value as original capital and the opening value of extra independent roots merged into the same packages as additional capital in connected packages. Total capital introduced is counted once. Holding-period appreciation is each spell end mark minus opening mark. Trade execution gain/loss requires one common observation date across every outgoing and incoming mark; differing or undated marks withhold execution gain/loss and keep the component approximate. Draft conversion impact is drafted-player value at draft minus pick-right value at conversion. Releases have zero proceeds and are a negative write-off of the release market mark. Current verified descendant value is the sum of open terminal dated marks in the component. Identity: original + additional capital + holding appreciation + trade execution + draft conversion + release write-offs = current descendants value. Verified components exclude disputed custody, inferred transfers, unresolved origin/provenance and incomplete price marks; approximate components are reported separately. Original-own pick roots without a dated acquisition mark use the first later dated value as an observed-period baseline; those components are verified for observed-period accounting only and withhold complete-lifetime return and lifetime percentage. Aggregate percentages use matched components only and are withheld if any selected component lacks a matching return and positive capital. sumMarketSpells remains ownership-period market change only, never complete lifetime return.',
      manager: 'Manager tenure and inherited status use the season-level primary owner snapshot from the existing franchise index plus acquisition season. Mid-season owner changes are therefore approximate at the season boundary.',
      evidence: 'Descriptive accounting only. Small league samples do not establish causal or predictive claims.'
    };
    model.limitations = [
      'Sleeper pick results carry no per-pick timestamp: draft selections use the draft last_picked timestamp (or start time) and are marked approximate. Trades inside a draft window are flagged.',
      'Trade packages and waiver transactions do not identify asset-to-asset consideration; individual cost is never allocated within a package.',
      'Draft slot capital is tracked as provenance, not as a dollar-equivalent original cost. An original own pick that existed before loaded events has no dated acquisition market value.',
      'Dated quotes are bounded by Vault player/pick history coverage and the freshness rule; missing or stale prices leave market change unavailable and are counted in coverage.',
      'Manager attribution uses season-level primary owners; a mid-season manager change can be approximate. Created/lineup actions are not a substitute for ownership evidence.',
      'Current descendant values are accounting unions of reachable assets, not additive portfolio totals; overlapping branches are counted once per union.',
      'Original-own future pick rights existed before observed events and have no dated acquisition quote. Their first later dated market value is an observed-period baseline, not a complete-lifetime opening: holding appreciation before that date is unobserved and complete-lifetime return and lifetime percentage are withheld for those components. Unresolved prior-transfer or custody-reopened rights are excluded from verified totals.',
      'A released/dropped player contributes zero proceeds; the release market mark is a negative write-off. Inferred exits and disputed drop-owner matches are approximate and excluded from verified investment totals.',
      'Verified investment totals include components with dated marks and verified custody. Components whose only opening is an original-own pick first-observed baseline are verified for observed-period accounting only. Complete-lifetime return and lifetime percentage are withheld for them; aggregate percentages are computed only when every selected component matches the same return scope and positive capital. Approximate components are disclosed separately and are never added to verified totals.',
      'Trade execution gain/loss requires every outgoing and incoming mark to share one observation date. Differing or undated marks withhold execution gain/loss and make the component approximate; values are never treated as if struck on the transaction date.',
      'Historical league samples are small and heterogeneous; findings are descriptive and do not establish causal or predictive relationships.'
    ];
    delete model.builtFrom;
    Object.defineProperty(model, '__spells', { value: spells, enumerable: false, configurable: true });
    Object.defineProperty(model, '__investmentLedger', { value: { components: invComponents, bySpell: invComponentBySpell, byOwner: invComponentsByOwner, componentsById: new Map(invComponents.map(c => [c.componentId, c])) }, enumerable: false, configurable: true });
    return model;
  }

  /* ============================================================
     CACHE
     ============================================================ */
  function stableSignature(value) {
    let h1 = 0x811c9dc5, h2 = 0x9e3779b9, count = 0;
    const mix = s => {
      const str = String(s);
      for (let i = 0; i < str.length; i++) {
        const c = str.charCodeAt(i);
        h1 = Math.imul(h1 ^ c, 16777619);
        h2 = Math.imul(h2 ^ c, 2246822519) ^ (h2 >>> 13);
      }
      count += str.length;
    };
    const seen = new WeakSet();
    const walk = (v, depth) => {
      if (v === null || v === undefined) { mix(v === null ? 'n' : 'u'); return; }
      const t = typeof v;
      if (t === 'number') { mix('d' + (Number.isFinite(v) ? v : String(v))); return; }
      if (t === 'string') { mix('s' + v.length + ':'); mix(v); return; }
      if (t === 'boolean') { mix(v ? 'b1' : 'b0'); return; }
      if (t === 'bigint') { mix('i' + String(v)); return; }
      if (t === 'function' || t === 'symbol') { mix(t); return; }
      if (depth > 8) { mix('deep'); return; }
      if (seen.has(v)) { mix('cycle'); return; }
      seen.add(v);
      if (v instanceof Date) mix('t' + v.getTime());
      else if (v instanceof Map) {
        const rows = [...v.entries()].map(([k, val]) => [String(k), val]).sort((a, b) => a[0].localeCompare(b[0]));
        mix('M' + rows.length + '{');
        for (const [k, val] of rows) { mix('k' + k + ':'); walk(val, depth + 1); }
        mix('}');
      } else if (v instanceof Set) {
        const rows = [...v].map(x => JSON.stringify(x)).sort();
        mix('S' + rows.length + '{');
        for (const x of rows) mix(x);
        mix('}');
      } else if (Array.isArray(v)) {
        mix('A' + v.length + '[');
        for (let i = 0; i < v.length; i++) walk(v[i], depth + 1);
        mix(']');
      } else {
        const keys = Object.keys(v).sort();
        mix('O' + keys.length + '{');
        for (const k of keys) { if (typeof v[k] === 'function') continue; mix('k' + k + ':'); walk(v[k], depth + 1); }
        mix('}');
      }
      seen.delete(v);
    };
    walk(value, 0);
    return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0') + ':' + count;
  }
  // Hash the complete structural input (including transaction owners, evidence
  // maps and timestamps), not just row counts. Editing a transaction owner or a
  // weekly evidence row without changing counts must never reuse a stale model.
  function lifecycleRevision(lc) {
    return [String(lc.leagueId || ''), String(lc.currentSeason || ''), stableSignature(lc)].join('||');
  }
  function cacheKeyFor(state, opts = {}) {
    const lc = state?.lifecycle?.schema === INPUT_SCHEMA ? state.lifecycle : (state?.schema === INPUT_SCHEMA ? state : null);
    if (!lc) return 'unavailable';
    return [String(lc.leagueId || ''), String(lc.currentSeason || ''), lifecycleRevision(lc), String(opts.asOf ?? lc.builtAt ?? ''), String(opts.quoteFreshnessDays ?? lc.pricingMeta?.quoteFreshnessDays ?? '')].join('#');
  }
  function createLifecycleCache() {
    const store = new Map(); let builds = 0, hits = 0;
    return {
      get(state, opts = {}) {
        const key = cacheKeyFor(state, opts);
        if (store.has(key)) { hits++; return store.get(key); }
        const model = buildLifecycle(state, opts); builds++; store.set(key, model); return model;
      },
      clear() { store.clear(); builds = 0; hits = 0; },
      stats() { return { builds, hits, size: store.size }; }
    };
  }
  function buildCached(cache, state, opts = {}) {
    if (!cache || typeof cache.get !== 'function') return buildLifecycle(state, opts);
    return cache.get(state, opts);
  }

  /* ============================================================
     QUERY HELPERS
     ============================================================ */
  function resolveModel(model, opts = {}) {
    if (model && model.schema === SCHEMA) return model;
    if (model && model.lifecycle) return buildLifecycle(model, opts);
    if (root?._assetLifecycleModel) return root._assetLifecycleModel;
    return null;
  }
  function setActiveModel(model) {
    if (model && root) root._assetLifecycleModel = model;
    return model;
  }
  // Build stores the full spell map privately for query/render helpers.
  function forwardTree(model, targetId, opts = {}) {
    model = resolveModel(model);
    if (!model) return null;
    const index = ensureInternalSpellIndex(model);
    let spellId = targetId;
    if (!index.has(spellId)) {
      const asset = model.assets?.[targetId];
      if (!asset) return null;
      spellId = opts.spellId || asset.currentSpellId || asset.lastSpellId || asset.spellIds[asset.spellIds.length - 1];
    }
    const rootSpell = index.get(spellId); if (!rootSpell) return null;
    const maxDepth = Number.isInteger(opts.maxDepth) ? opts.maxDepth : 8;
    const seen = new Set();
    function nodeFor(id, depth) {
      const sp = index.get(id); if (!sp) return null;
      const outEdges = (model.graph?.edges || []).filter(e => e.from === id);
      const repeated = seen.has(id);
      seen.add(id);
      const base = {
        spellId: sp.spellId, assetKey: sp.assetKey, name: sp.assetName, type: sp.assetType, owner: sp.owner, ownerName: sp.ownerName,
        acquisitionType: sp.acquisitionType, acquiredAt: sp.acquiredAt, status: sp.status, departedAt: sp.departedAt,
        dispositionType: sp.dispositionType, dispositionToHandle: sp.dispositionToHandle, dispositionToName: sp.dispositionToHandle != null ? (model.franchiseNames?.[String(sp.dispositionToHandle)] || 'Team ' + sp.dispositionToHandle) : null,
        currentValue: sp.status === 'open' ? (usableQuote(sp.currentMarketValue) ? sp.currentMarketValue.value : (sp.displayCurrentValue?.value ?? null)) : null,
        market: sp.market, production: sp.production ? { status: sp.production.status, starts: sp.production.starts, bench: sp.production.bench, starterPoints: sp.production.points, benchPoints: sp.production.benchPoints, replacementAdjusted: sp.production.replacementAdjusted } : null,
        repeated, sharedPackage: outEdges.some(e => e.shared), children: []
      };
      if (repeated || depth >= maxDepth) { if (outEdges.length && depth >= maxDepth) base.truncated = true; return base; }
      // De-duplicate child spell ids reached by multiple shared paths.
      const childIds = [...new Set(outEdges.map(e => e.to))];
      base.children = childIds.map(cid => nodeFor(cid, depth + 1)).filter(Boolean);
      return base;
    }
    return nodeFor(spellId, 0);
  }
  function backwardTree(model, targetId, opts = {}) {
    model = resolveModel(model);
    if (!model) return null;
    const index = ensureInternalSpellIndex(model);
    let spellId = targetId;
    if (!index.has(spellId)) {
      const asset = model.assets?.[targetId]; if (!asset) return null;
      spellId = opts.spellId || asset.currentSpellId || asset.lastSpellId || asset.spellIds[asset.spellIds.length - 1];
    }
    const rootSpell = index.get(spellId); if (!rootSpell) return null;
    const maxDepth = Number.isInteger(opts.maxDepth) ? opts.maxDepth : 6;
    const edgesByTo = new Map();
    for (const e of model.graph?.edges || []) {
      if (!edgesByTo.has(e.to)) edgesByTo.set(e.to, []);
      edgesByTo.get(e.to).push(e);
    }
    const seen = new Set();
    function nodeFor(id, depth) {
      const sp = index.get(id); if (!sp) return null;
      const incoming = edgesByTo.get(id) || [];
      const repeated = seen.has(id); seen.add(id);
      const base = {
        spellId: sp.spellId, assetKey: sp.assetKey, name: sp.assetName, type: sp.assetType, owner: sp.owner, ownerName: sp.ownerName,
        acquisitionType: sp.acquisitionType, acquiredAt: sp.acquiredAt, status: sp.status, sharedPackage: incoming.some(e => e.shared),
        repeated, parents: []
      };
      if (repeated || depth >= maxDepth) return base;
      base.parents = [...new Set(incoming.map(e => e.from))].map(pid => nodeFor(pid, depth + 1)).filter(Boolean);
      return base;
    }
    return nodeFor(spellId, 0);
  }
  function ensureInternalSpellIndex(model) {
    if (!model) return new Map();
    // buildLifecycle attaches the full spell map non-enumerably.
    // Duck-typed collection check also supports models built in another realm (worker/vm/test harness).
    if (model.__spells instanceof Map || (model.__spells && typeof model.__spells.get === 'function' && typeof model.__spells.has === 'function')) return model.__spells;
    return new Map();
  }
  function currentDescendantSpells(model, targetId) {
    model = resolveModel(model);
    if (!model) return { assetKeys: [], spells: [], totalCurrentValue: null };
    const index = ensureInternalSpellIndex(model);
    let startIds;
    if (index.has(targetId)) startIds = [targetId];
    else {
      const asset = model.assets?.[targetId]; if (!asset) return { assetKeys: [], spells: [], totalCurrentValue: null };
      // Union across all spells of the asset.
      const results = (asset.spellIds || []).map(id => forwardTree(model, id, { maxDepth: 20 })).filter(Boolean);
      const open = new Map();
      for (const tree of results) collectOpenTerminals(tree, open, new Set());
      const out = [...open.values()];
      return summarizingOpenSpells(out);
    }
    const tree = forwardTree(model, startIds[0], { maxDepth: 20 });
    const open = new Map();
    if (tree) collectOpenTerminals(tree, open, new Set());
    return summarizingOpenSpells([...open.values()]);
  }
  function collectOpenTerminals(node, map, seenIds) {
    if (!node) return;
    if (seenIds.has(node.spellId) && !node.repeated) return;
    if (!node.children || !node.children.length) {
      if (node.status === 'open' && !map.has(node.spellId)) map.set(node.spellId, node);
      return;
    }
    for (const c of node.children) collectOpenTerminals(c, map, seenIds);
  }
  function summarizingOpenSpells(list) {
    let total = 0, priced = 0, unpriced = 0;
    for (const n of list) { if (finite(n.currentValue)) { total += n.currentValue; priced++; } else unpriced++; }
    return { assetKeys: [...new Set(list.map(n => n.assetKey))].sort(), spells: list, count: list.length, totalCurrentValue: priced && unpriced === 0 ? total : (priced ? total : null), pricedCount: priced, unpricedCount: unpriced };
  }
  function relatedSpells(model, targetId) {
    model = resolveModel(model); if (!model) return [];
    const index = ensureInternalSpellIndex(model);
    const asset = model.assets?.[targetId];
    const startId = index.has(targetId) ? targetId : (asset?.currentSpellId || asset?.lastSpellId || asset?.spellIds?.[asset.spellIds.length - 1]);
    if (!startId) return [];
    // Navigation order: ancestors earliest -> current chain -> descendants earliest.
    const out = new Map();
    const back = backwardTree(model, startId, { maxDepth: 6 });
    const fwd = forwardTree(model, startId, { maxDepth: 8 });
    function walkBack(n) { if (!n) return; for (const p of n.parents || []) { out.set(p.spellId, p); walkBack(p); } out.set(n.spellId, n); }
    function walkFwd(n) { if (!n) return; out.set(n.spellId, n); for (const c of n.children || []) walkFwd(c); }
    walkBack(back); walkFwd(fwd);
    if (asset) for (const sp of asset.ownershipPeriods || []) if (!out.has(sp.spellId)) {
      out.set(sp.spellId, { spellId: sp.spellId, assetKey: asset.assetKey, name: asset.name, type: asset.type, owner: sp.owner, ownerName: sp.ownerName, acquisitionType: sp.acquisitionType, acquiredAt: sp.acquiredAt, status: sp.status });
    }
    // Also asset continuity spells (previousSpellId) so reacquisition periods are navigable.
    for (const id of asset?.spellIds || []) {
      const sp = index.get(id);
      if (sp && !out.has(id)) out.set(id, { spellId: sp.spellId, assetKey: sp.assetKey, name: sp.assetName, type: sp.assetType, owner: sp.owner, ownerName: sp.ownerName, acquisitionType: sp.acquisitionType, acquiredAt: sp.acquiredAt, status: sp.status, departedAt: sp.departedAt });
    }
    return [...out.values()].sort((a, b) => (a.acquiredAt ?? Infinity) - (b.acquiredAt ?? Infinity) || String(a.spellId).localeCompare(String(b.spellId)));
  }
  function getSpellById(model, spellId) {
    model = resolveModel(model); if (!model) return null;
    const sp = ensureInternalSpellIndex(model).get(spellId);
    if (!sp) return null;
    const asset = model.assets?.[sp.assetKey];
    return {
      spellId: sp.spellId, assetKey: sp.assetKey, name: sp.assetName, type: sp.assetType, position: sp.position,
      owner: sp.owner, ownerName: sp.ownerName, acquisitionType: sp.acquisitionType, acquisitionEventId: sp.acquisitionEventId,
      acquisitionTxId: sp.acquisitionTxId, acquisitionSeason: sp.acquisitionSeason, acquisitionManagerId: sp.acquisitionManagerId,
      acquisitionFromHandle: sp.acquisitionFromHandle, acquisitionCost: sp.acquisitionCost, acquiredAt: sp.acquiredAt,
      acquisitionMarketValue: sp.acquisitionMarketValue, status: sp.status, departedAt: sp.departedAt,
      dispositionType: sp.dispositionType, dispositionEventId: sp.dispositionEventId, dispositionTxId: sp.dispositionTxId,
      dispositionToHandle: sp.dispositionToHandle, closureInferred: sp.closureInferred, dispositionMarketValue: sp.dispositionMarketValue,
      currentMarketValue: sp.currentMarketValue, displayCurrentValue: sp.displayCurrentValue, market: sp.market, production: sp.production,
      classifications: sp.classifications, acquisitionHorizons: sp.acquisitionHorizons, dispositionHorizons: sp.dispositionHorizons,
      prior30: sp.prior30, acquisitionRange: sp.acquisitionRange, salePrior30: sp.salePrior30, saleRange: sp.saleRange, provenanceIncomplete: sp.provenanceIncomplete, originUnobserved: sp.originUnobserved,
      managerCategory: sp.managerCategory, viaDraft: sp.viaDraft, viaPickRightSpellId: sp.viaPickRightSpellId, previousSpellId: sp.previousSpellId, continuity: sp.continuity ?? null,
      snapshotVerified: sp.snapshotVerified, custodyUnverifiedAtCutoff: sp.custodyUnverifiedAtCutoff, custodyMismatch: sp.custodyMismatch,
      assetCurrentStatus: asset?.currentStatus || null, assetCurrentOwner: asset?.currentOwner ?? null
    };
  }
  function tradeTimingReport(model, transactionId = null) {
    model = resolveModel(model); if (!model) return { status: 'unavailable', trades: [] };
    const rows = Object.values(model.tradeIndex || {}).filter(t => transactionId == null || String(t.transactionId) === String(transactionId)).map(t => {
      const ev = (model.events || []).find(e => e.id === t.eventId);
      return { ...t, timing: ev?.timing || null, gradeContext: ev?.gradeContext || null, sidesData: ev?.sides || {} };
    });
    if (transactionId != null) return rows[0] || null;
    return { status: 'ok', horizons: HORIZONS.slice(), trades: rows, atTimeDefinition: 'At-time evidence only uses trade-date prices, existing grades and pre-trade strategy estimates.', eventualDefinition: 'Eventual outcomes are separate; existing joint portfolio allocation is event-level and never summed across overlapping counterfactuals.' };
  }

  /* ============================================================
     RENDERING / UI HELPERS
     ============================================================ */
  function inspectBtn(spellId, label = 'Inspect') {
    if (!spellId) return '';
    const id = esc(String(spellId));
    return `<button type="button" class="vault-link text-[11px] py-0.5" data-spell="${id}" onclick="AssetLifecycle.openInspector(window._assetLifecycleModel, this.getAttribute('data-spell'))">${esc(label)}</button>`;
  }
  function liveSpellId(model, assetKey) {
    const a = model?.assets?.[String(assetKey)];
    return a?.currentSpellId || a?.lastSpellId || (a?.spellIds || [])[(a?.spellIds || []).length - 1] || null;
  }
  function quoteText(q) {
    if (!q) return 'unavailable';
    if (q.status === 'dated') return `${fmt(q.value)} · ${q.date || isoDate(q.quoteAt)}`;
    return `${q.status || 'unavailable'}${q.date ? ' · ' + q.date : ''}`;
  }
  function prodText(p) {
    if (!p) return 'unavailable';
    if (p.status === 'no-observed-weeks') return '0 observed weeks';
    if (p.status === 'not-applicable') return 'n/a';
    if (!['known', 'partial'].includes(p.status)) return p.status || 'unavailable';
    const bits = [];
    if (finite(p.starts)) bits.push(`${p.starts} starts`);
    if (finite(p.bench)) bits.push(`${p.bench} bench`);
    if (finite(p.points)) bits.push(`${fmt(p.points, 1)} starter pts`);
    else if (finite(p.starts) && p.starts > 0) bits.push('starter pts incomplete');
    if (finite(p.benchPoints)) bits.push(`${fmt(p.benchPoints, 1)} bench pts`);
    return bits.join(' · ') || (p.status === 'partial' ? 'partial evidence' : 'known');
  }
  function classificationChips(sp) {
    const chips = [];
    const a = sp.classifications?.acquisition, d = sp.classifications?.disposition;
    if (a?.boughtBeforeAppreciation) chips.push('bought before appreciation');
    if (a?.boughtAtDiscount) chips.push('bought at discount');
    if (a?.productiveAssetAtDiscount) chips.push('productive asset at discount');
    if (d?.soldBeforeDepreciation) chips.push('sold before depreciation');
    if (d?.soldLowButAvoidedLoss) chips.push('sold low, avoided more loss');
    if (d?.soldHighBeforeDecline) chips.push('sold high before decline');
    if (d?.soldHighBeforeDecliningProduction) chips.push('sold high before production decline');
    return chips;
  }
  const liveTone = v => finite(v) ? (v > 0 ? 'text-emerald-400' : v < 0 ? 'text-rose-400' : 'text-zinc-200') : 'text-zinc-400';
  function valueTile(label, value, tone = '') {
    return `<div class="rounded-lg border border-white/10 p-2 min-w-0"><p class="text-[11px] text-zinc-400">${esc(label)}</p><p class="num text-[20px] ${tone}">${value}</p></div>`;
  }
  const INVESTMENT_ISSUE_LABELS = {
    'unresolved-origin': 'origin not observed', 'provenance-incomplete': 'provenance incomplete', 'inferred-transfer': 'inferred transfer/exit',
    'custody-mismatch': 'custody mismatch', 'custody-unverified': 'custody unverified at cutoff', 'current-custody-unverified': 'current custody unverified',
    'draft-custody-mismatch': 'draft pick custody mismatch', 'missing-opening-value': 'opening value unavailable', 'missing-disposition-value': 'disposition value unavailable',
    'missing-current-value': 'current value unavailable', 'snapshot-only-current-value': 'snapshot-only current value', 'unmatched-trade-side': 'trade side unmatched/incomplete',
    'unmatched-draft-conversion': 'draft conversion unmatched', 'missing-draft-conversion-value': 'draft conversion value unavailable', 'missing-release-value': 'release value unavailable',
    'unmatched-trade-disposition': 'trade disposition unmatched', 'missing-investment-root': 'investment root missing', 'reconciliation-residual': 'reconciliation residual',
    'missing-opening-draft-value': 'opening draft value unavailable',
    'trade-execution-observation-date-mismatch': 'trade marks dated on different observations',
    'trade-execution-observation-date-missing': 'trade mark observation date missing'
  };
  function investmentIssueText(code) { return INVESTMENT_ISSUE_LABELS[code] || String(code || 'issue').replace(/-/g, ' '); }
  function invLineValue(line) { return line ? (finite(line.value) ? line.value : (finite(line.reportedValue) ? line.reportedValue : null)) : null; }
  function invLinePartial(line) { return !!(line && !line.complete && finite(line.reportedValue)); }
  function invValText(line, signedValue = false, digits = 0) {
    const v = invLineValue(line); if (!finite(v)) return '—';
    return (signedValue ? signed(v, digits) : fmt(v, digits)) + (invLinePartial(line) ? '*' : '');
  }
  function investmentIssueSummary(issueCounts) {
    const entries = Object.entries(issueCounts || {}).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
    return entries.length ? entries.map(([k, v]) => `${investmentIssueText(k)} (${v})`).join(' · ') : 'none';
  }
  function investmentSegmentsHtml(ledger, opts = {}) {
    if (!ledger) return '';
    const v = ledger.verified || null, a = ledger.approximate || null;
    if (!v) return '';
    const cap = v.capital || {}, flows = v.flows || {}, prod = v.production || {};
    const rec = v.reconciliation || {};
    const productionLine = `Fantasy production earned in verified components: ${fmt(prod.starts || 0)} starts / ${fmt(prod.bench || 0)} bench weeks · ${prod.starterPointsComplete === false ? fmt(prod.starterPointsReported || 0, 1) + '*' : fmt(prod.starterPointsReported || 0, 1)} starter points · ${prod.benchPointsComplete === false ? fmt(prod.benchPointsReported || 0, 1) + '*' : fmt(prod.benchPointsReported || 0, 1)} bench points · replacement-adjusted ${prod.replacementAdjusted?.total == null ? 'unavailable' : signed(prod.replacementAdjusted.total, 1) + (prod.replacementAdjusted.status === 'partial' ? ' (partial)' : '')}${prod.starterPointsComplete === false || prod.benchPointsComplete === false ? ' (* contains incomplete observed weeks; missing points are never zero)' : ''}.`;
    const approxHtml = a && a.componentCount > 0 ? `<details class="mt-2 text-[12px]"><summary class="cursor-pointer font-medium">Approximate / excluded investments · ${a.componentCount} component(s), never added to verified totals</summary>
      <p class="text-zinc-400 mt-1">Excluded because of disputed custody, inferred transfers, unresolved origin/provenance or incomplete price marks. Reported subtotal: original capital ${invValText(a.capital.originalCapitalIntroduced)} · additional capital ${invValText(a.capital.additionalCapitalIntroduced)} · holding change ${invValText(a.flows.holdingPeriodAppreciation, true)} · trade execution ${invValText(a.flows.tradeExecutionGainsLosses, true)} · draft conversion ${invValText(a.flows.draftConversionImpact, true)} · releases ${invValText(a.flows.releaseWriteOffs, true)} · current value reported ${invValText(a.terminal.currentDescendantValue)} (verified descendants inside this segment ${invValText(a.terminal.currentVerifiedDescendantValue)}). Reconciliation ${a.reconciliation.reconciled ? 'reconciles' : 'does not reconcile — incomplete/approximate'}; residual ${invValText(a.reconciliation.residual, true, 2)}. Issue counts: ${esc(investmentIssueSummary(a.issueCounts))}.</p>
      <ul class="mt-1 text-zinc-400">${(a.componentIds || []).slice(0, 8).map(id => { const c = ledger.componentsById && ledger.componentsById.get ? ledger.componentsById.get(id) : null; return `<li class="py-0.5 border-t border-white/5">${esc(c ? c.roots.map(r => r.name).slice(0, 3).join(' + ') || id : id)} — ${esc(c ? investmentIssueSummary(c.issueCounts) : 'approximate')}</li>`; }).join('')}</ul>
      ${a.componentCount > 8 ? `<p class="text-[11px] text-zinc-500">Showing 8 of ${a.componentCount} approximate components in the manager summary; open an asset inspector for its full component detail.</p>` : ''}
    </details>` : '';
    return `<div data-investment-ledger="verified">
      <div class="flex items-baseline justify-between gap-2 flex-wrap"><h4 class="text-[13px] font-semibold text-zinc-100">Investment ledger · verified accounting${v.returnScope === 'complete-lifetime' ? ' · lifetime' : ' · observed period'}</h4><span class="text-[11px] text-zinc-500">${esc(String(v.componentCount ?? 0))} component(s) · ${esc(String(v.roots ?? 0))} root(s) · ${esc(String(v.spells ?? 0))} ownership spell(s)${v.observedPeriodOnlyComponentCount > 0 ? ' · ' + esc(String(v.observedPeriodOnlyComponentCount)) + ' observed-period only' : ''}</span></div>
      <div class="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2">
        ${valueTile('Original capital introduced', invValText(cap.originalCapitalIntroduced))}
        ${valueTile('Additional capital in connected packages', invValText(cap.additionalCapitalIntroduced))}
        ${valueTile('Total capital introduced', invValText(cap.totalCapitalIntroduced))}
        ${valueTile('Holding-period appreciation', invValText(flows.holdingPeriodAppreciation, true), liveTone(invLineValue(flows.holdingPeriodAppreciation)))}
        ${valueTile('Trade execution gain / loss', invValText(flows.tradeExecutionGainsLosses, true), liveTone(invLineValue(flows.tradeExecutionGainsLosses)))}
        ${valueTile('Draft conversion impact', invValText(flows.draftConversionImpact, true), liveTone(invLineValue(flows.draftConversionImpact)))}
        ${valueTile('Waiver acquisitions (in capital above)', invValText(cap.waiverAcquisitions))}
        ${valueTile('Waiver / release write-offs', invValText(flows.releaseWriteOffs, true), liveTone(invLineValue(flows.releaseWriteOffs)))}
        ${valueTile('Current verified descendants', invValText(v.terminal?.currentDescendantValue), liveTone(invLineValue(v.terminal?.currentDescendantValue)))}
        ${valueTile('Net observed-period nominal return', invValText(v.observedPeriodNominalReturn, true) + (v.observedPeriodReturnPct == null ? '' : ' · ' + pct(v.observedPeriodReturnPct)), liveTone(invLineValue(v.observedPeriodNominalReturn)))}
        ${valueTile('Net lifetime nominal return', v.lifetimeNominalReturn?.value == null ? '— · withheld' : invValText(v.lifetimeNominalReturn, true) + (v.lifetimeNominalReturnPct == null ? '' : ' · ' + pct(v.lifetimeNominalReturnPct)), liveTone(invLineValue(v.lifetimeNominalReturn)))}
      </div>
      <p class="text-[11px] text-zinc-400 mt-1">Reconciled identity: original capital ${invValText(cap.originalCapitalIntroduced)} + additional capital ${invValText(cap.additionalCapitalIntroduced)} + holding appreciation ${invValText(flows.holdingPeriodAppreciation, true)} + trade execution ${invValText(flows.tradeExecutionGainsLosses, true)} + draft conversion ${invValText(flows.draftConversionImpact, true)} + release write-offs ${invValText(flows.releaseWriteOffs, true)} = current descendants ${invValText(v.terminal?.currentDescendantValue)} · residual ${invValText(rec.residual, true, 2)} · ${rec.reconciled && rec.complete ? 'reconciled and complete for observed-period accounting' : 'not complete'}${v.observedPeriodOnlyComponentCount > 0 ? ' · complete-lifetime return is withheld for ' + esc(String(v.observedPeriodOnlyComponentCount)) + ' component(s) with a first-observed original-own-pick baseline' : ''}. Verified excludes disputed custody, inferred transfers, unresolved origin/provenance and incomplete price marks.</p>
      <p class="text-[11px] text-zinc-500 mt-1">Original capital is the founding root's draft-day/acquisition value; for pre-existing original-own pick rights with no dated acquisition quote, it is the first later dated value and serves as an observed-period baseline only. Additional capital is the opening value of extra independent roots merged into the same trade/conversion component; it is counted once, never added on top of original capital twice. Waiver/free-agent acquisitions are included in capital introduced (shown separately, not added again). Releases have zero proceeds: the release market mark is a negative write-off. Reacquisitions stay in separate components via asset continuity only. Trade execution gain/loss is counted only when all marks share one observation date. Percentages are withheld unless every selected component matches the return scope with positive capital.${finite(invLineValue(cap.openingInventoryCapital)) ? ' Opening own draft capital ' + invValText(cap.openingInventoryCapital) + ' uses first-observed dated values; pre-observation appreciation is not claimed.' : ''}</p>
      <p class="text-[11px] text-zinc-400 mt-1">${esc(productionLine)}${opts && opts.includeMarketNote ? ' Ownership-period market change below is not lifetime return.' : ''}</p>
      ${opts && opts.includeMarketNote ? '<p class="text-[11px] text-zinc-500 mt-1">Approximate segment: ' + (a ? a.componentCount + ' component(s) excluded; reported current value ' + invValText(a.terminal.currentDescendantValue) + '; verified descendants inside it ' + invValText(a.terminal.currentVerifiedDescendantValue) + '.' : 'none') + '</p>' : ''}
      ${approxHtml}
    </div>`;
  }
  function renderComponentInvestmentDetailHtml(comp, opts = {}) {
    if (!comp) return '';
    const verified = comp.verified;
    const capText = `Original capital ${fmt(comp.originalCapitalIntroduced)} (${esc(comp.roots.find(r => r.isFounding)?.openingBasis || 'opening value')}) + additional capital ${fmt(comp.additionalCapitalIntroduced)} = total capital ${fmt(comp.totalCapitalIntroduced)}.`;
    const rootsHtml = comp.roots.map(r => `<li class="py-0.5 border-t border-white/5 first:border-t-0">${esc(r.name)} <span class="text-zinc-500">· ${esc(r.isFounding ? 'founding root' : 'additional capital in connected package')} · ${esc(r.acquisitionType || '')}${r.acquisitionDate ? ' · ' + esc(r.acquisitionDate) : ''} · opening ${fmt(r.openingValue)} (${esc(r.openingBasis || '')})${r.isWaiverOrFreeAgent ? ' · waiver/free-agent acquisition' : ''}${r.isOpeningOwnPick ? ' · opening own pick first-observed value' : ''}</span></li>`).join('');
    const terminalsHtml = (comp.terminals || []).map(t => `<li class="py-0.5 border-t border-white/5 first:border-t-0">${esc(t.name || t.assetKey)} <span class="text-zinc-500">· ${esc(t.type || '')} · ${fmt(t.value)}${t.quoteDate ? ' · ' + esc(t.quoteDate) : ''} · ${t.verified ? 'verified custody and dated value' : 'unverified (' + esc((t.issues || []).map(investmentIssueText).join(', ') || t.valueStatus || 'unavailable') + ')'}</span> ${inspectBtn(t.spellId, 'Open')}</li>`).join('');
    const txHtml = (comp.intermediateTransactions || []).map(e => {
      if (e.kind === 'trade') {
        const sent = (e.sent || []).map(x => esc(x.name || x.assetKey) + ' ' + fmt(x.value)).join(', ');
        const recv = (e.received || []).map(x => esc(x.name || x.assetKey) + ' ' + fmt(x.value)).join(', ');
        return `<li class="py-1 border-t border-white/5 first:border-t-0"><span class="font-medium text-zinc-200">${esc(e.date || '—')} · trade${e.multiTeam ? ' (multi-team)' : ''}</span> <span class="text-zinc-500">${esc(e.transactionId || e.eventId || '')}</span><span class="block text-zinc-400">Sent ${sent || '—'} → Received ${recv || '—'} · execution ${e.tradeExecutionGain == null ? 'unavailable' : signed(e.tradeExecutionGain)}</span></li>`;
      }
      if (e.kind === 'draft-conversion') return `<li class="py-1 border-t border-white/5 first:border-t-0"><span class="font-medium text-zinc-200">${esc(e.date || '—')} · ${esc(e.draftKind || 'draft')} conversion</span><span class="block text-zinc-400">${esc(e.from?.name || 'Pick')} ${fmt(e.from?.value)} → ${esc(e.to?.name || 'Player')} ${fmt(e.to?.value)} · conversion impact ${e.conversionImpact == null ? 'unavailable' : signed(e.conversionImpact)}</span></li>`;
      if (e.kind === 'release') return `<li class="py-1 border-t border-white/5 first:border-t-0"><span class="font-medium text-zinc-200">${esc(e.date || '—')} · release (${esc(String(e.dispositionType || '').replace(/-/g, ' '))})</span><span class="block text-zinc-400">${esc(e.name || e.assetKey)} · market mark ${fmt(e.marketMark)} · proceeds 0 · write-off ${signed(e.writeOff)}${e.inferred ? ' · inferred exit' : ''}</span></li>`;
      return '';
    }).join('');
    const p = comp.production || {};
    const prodLine = p.playerSpells ? `${fmt(p.starts || 0)} starts / ${fmt(p.bench || 0)} bench weeks · ${p.starterPointsComplete === false ? fmt(p.starterPointsReported || 0, 1) + '*' : fmt(p.starterPointsReported || 0, 1)} starter points · ${fmt(p.benchPointsReported || 0, 1)} bench points · replacement-adjusted ${p.replacementAdjusted?.total == null ? 'unavailable' : signed(p.replacementAdjusted.total, 1) + (p.replacementAdjusted.status === 'partial' ? ' (partial)' : '')}.` : 'No player production in this component (picks only or no observed usage).';
    return `<section class="mt-2 rounded-lg border ${verified ? 'border-emerald-500/25' : 'border-amber-500/30'} p-2" data-investment-component="${esc(comp.componentId)}" data-investment-status="${esc(comp.verificationStatus)}">
      <div class="flex items-baseline justify-between gap-2 flex-wrap"><h4 class="text-[13px] font-semibold text-zinc-100">${comp.returnScope === 'complete-lifetime' ? 'Complete lifetime investment summary' : 'Observed-period investment summary'} · ${verified ? 'verified' : 'approximate / excluded'}</h4><span class="text-[11px] text-zinc-500">${esc(comp.componentId)}</span></div>
      <div class="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2">
        ${valueTile('Original draft-day / acquisition value', fmt(comp.originalCapitalIntroduced))}
        ${valueTile('Additional capital (connected packages)', fmt(comp.additionalCapitalIntroduced))}
        ${valueTile('Holding-period appreciation', signed(comp.holdingPeriodAppreciation), liveTone(comp.holdingPeriodAppreciation))}
        ${valueTile('Trade execution gain / loss', signed(comp.tradeExecutionGainsLosses), liveTone(comp.tradeExecutionGainsLosses))}
        ${valueTile('Draft conversion impact', signed(comp.draftConversionImpact), liveTone(comp.draftConversionImpact))}
        ${valueTile('Waiver acquisitions / releases', fmt(comp.waiverAcquisitions) + ' / ' + signed(comp.releaseWriteOffs), liveTone(comp.releaseWriteOffs))}
        ${valueTile('Current descendants', fmt(comp.currentVerifiedDescendantValue), liveTone(comp.currentVerifiedDescendantValue))}
        ${valueTile('Net observed-period investment return', signed(comp.observedPeriodNominalReturn) + (comp.observedPeriodReturnPct == null ? '' : ' · ' + pct(comp.observedPeriodReturnPct)), liveTone(comp.observedPeriodNominalReturn))}
        ${valueTile('Net lifetime investment return', comp.lifetimeNominalReturn == null ? '— · withheld' : signed(comp.lifetimeNominalReturn) + (comp.lifetimeNominalReturnPct == null ? '' : ' · ' + pct(comp.lifetimeNominalReturnPct)), liveTone(comp.lifetimeNominalReturn))}
      </div>
      <p class="text-[11px] text-zinc-400 mt-1">${capText} Waiver/free-agent acquisitions ${fmt(comp.waiverAcquisitions)} are included in capital introduced, not added again. Releases have zero proceeds; the release market mark is a negative write-off. Reconciliation: original ${fmt(comp.originalCapitalIntroduced)} + additional ${fmt(comp.additionalCapitalIntroduced)} + appreciation ${signed(comp.holdingPeriodAppreciation)} + execution ${signed(comp.tradeExecutionGainsLosses)} + conversion ${signed(comp.draftConversionImpact)} + releases ${signed(comp.releaseWriteOffs)} = ${fmt(comp.reconciliation?.computedEndingValue)} vs current descendants ${fmt(comp.currentDescendantValue)} · residual ${fmt(comp.reconciliation?.residual, 2)} · ${comp.reconciliation?.reconciled && comp.reconciliation?.complete ? 'reconciled' : 'not fully reconciled'}. ${verified ? 'Ownership and dated valuation verified.' : 'Excluded from verified totals: ' + esc(investmentIssueSummary(comp.issueCounts)) + '.'}${comp.returnScope === 'observed-period' ? ' Return scope: observed period from ' + esc(comp.observedFrom || 'first dated marks') + '; complete-lifetime return and percentage are withheld because an original-own-pick root has no dated acquisition opening.' : ' Return scope: complete lifetime from dated acquisition openings.'}</p>
      <p class="text-[11px] text-zinc-400 mt-1">Fantasy production earned: ${esc(prodLine)}</p>
      <details class="mt-1 text-[12px]" ${opts.open === true ? 'open' : ''}><summary class="cursor-pointer font-medium">Capital roots · ${comp.roots.length}</summary><ul class="mt-1">${rootsHtml}</ul></details>
      <details class="mt-1 text-[12px]" open><summary class="cursor-pointer font-medium">Intermediate transactions · ${comp.intermediateTransactions.length}</summary><ul class="mt-1">${txHtml || '<li class="text-zinc-500">No intermediate transactions; the root was held through the cutoff or released without a trade/conversion.</li>'}</ul></details>
      <details class="mt-1 text-[12px]" open><summary class="cursor-pointer font-medium">Current descendants · ${comp.terminals.length}</summary><ul class="mt-1">${terminalsHtml || '<li class="text-zinc-500">No open descendants; every position in this component was traded, converted or released.</li>'}</ul></details>
      <p class="text-[11px] text-zinc-500 mt-1">Shared trade packages and draft conversions connect once; reacquisitions of the same player never merge into this component. Intermediate values use dated Vault marks at each event; missing marks make the component approximate rather than zero.</p>
    </section>`;
  }
  function investmentItemHtml(item, model) {
    if (!item) return '';
    const change = item.market?.change;
    const tone = finite(change) ? (change > 0 ? 'text-emerald-400' : change < 0 ? 'text-rose-400' : 'text-zinc-200') : 'text-zinc-400';
    const sid = item.spellId || liveSpellId(model, item.assetKey);
    const prod = item.production;
    return `<li class="py-1.5 border-t border-white/5 first:border-t-0 text-[12px]"><span class="font-medium text-zinc-200">${esc(item.name || item.assetKey || 'Asset')}</span> <span class="text-zinc-500">${esc(item.acquisitionType || item.category || '')}</span> ${inspectBtn(sid, 'History')}<span class="block text-zinc-400">Acquired ${fmt(item.acquisitionMarketValue?.value)} → ${item.status === 'open' ? 'held ' + fmt(item.currentMarketValue?.value ?? item.currentValue) : 'disposed ' + fmt(item.dispositionMarketValue?.value)} · <span class="${tone}">${signed(change)}</span> market change${prod ? ' · ' + esc(prodText(prod)) : ''}</span></li>`;
  }
  function renderManagerLifecycleHtml(modelInput, handle, opts = {}) {
    const model = resolveModel(modelInput, opts);
    if (!model) return '';
    const f = model.franchises?.[String(handle)];
    if (!f) return '';
    const pc = esc(opts.prefix || 'lc-' + String(handle).replace(/[^a-zA-Z0-9_-]/g, ''));
    const prod = f.production?.all || {}, market = f.market?.all || {}, cur = f.currentManagerInvestments || {}, inh = f.inherited || {};
    const starterLabel = finite(prod.starterPointsReported) ? fmt(prod.starterPointsReported, 1) + (prod.starterPointsComplete === false ? '*' : '') : '—';
    const benchLabel = finite(prod.benchPointsReported) ? fmt(prod.benchPointsReported, 1) + (prod.benchPointsComplete === false ? '*' : '') : '—';
    const best = (f.market?.bestInvestments || []).slice(0, 3);
    const worst = (f.market?.worstInvestments || []).slice(0, 3);
    const topProd = (f.market?.bestProductionInvestments || []).slice(0, 3);
    const holdings = (f.currentHoldings || []).slice().sort((a, b) => (b.currentValue ?? -Infinity) - (a.currentValue ?? -Infinity));
    const earlier = f.heldFromEarlierTransactions || [];
    const unresolved = f.unresolvedFutureInvestments || [];
    const dc = f.draftCapital || {}, buy = f.buying || {}, sell = f.selling || {}, comp = f.competitive || {};
    const seasons = f.seasons || [];
    const horizonRow = (label, stats) => '<tr><td class="pr-2 text-zinc-400">' + esc(label) + '</td>' + HORIZONS.map(d => '<td class="px-1 text-right">' + (stats?.[d]?.meanChangePct == null ? '—' : pct(stats[d].meanChangePct)) + '</td>').join('') + '</tr>';
    const selected = (dc.selectionRows || []).filter(r => r.usedAcquiredPick).slice(0, 6);
    const seasonHtml = seasons.map(s => {
      const rec = s.record ? `${s.record.w}–${s.record.l}${s.record.t ? '–' + s.record.t : ''}` : 'record unavailable';
      return `<li class="py-1.5 border-t border-white/5 text-[12px]"><span class="font-medium text-zinc-200">${esc(String(s.season))}</span> · ${esc(rec)} · ${s.expectedWins == null ? 'expected wins —' : 'expected ' + fmt(s.expectedWins, 1)} · luck ${signed(s.luck, 1)} · lineup eff ${s.lineupEfficiencyPct == null ? '—' : fmt(s.lineupEfficiencyPct, 1) + '%'} · trades ${s.tradeCount}${s.allocatedRegularWins == null ? '' : ' · allocated reg. wins ' + signed(s.allocatedRegularWins, 2)}${s.title ? ' · ' + esc(s.title) : ''}${s.bracket ? ' · ' + esc(s.bracket) : ''}${s.managerChangedFromPriorSeason ? ' · manager changed' : ''}${s.rosterLinkedAcrossRenewal === false ? ' · renewal link unverified' : ''}</li>`;
    }).join('');
    const heldHtml = holdings.slice(0, 8).map(h => investmentItemHtml(h, model)).join('');
    const earlierHtml = earlier.slice(0, 6).map(h => investmentItemHtml(h, model)).join('');
    const unresolvedHtml = unresolved.slice(0, 8).map(h => `<li class="py-1.5 border-t border-white/5 first:border-t-0 text-[12px]"><span class="font-medium text-zinc-200">${esc(h.name || h.assetKey)}</span> ${inspectBtn(h.spellId || liveSpellId(model, h.assetKey), 'History')}<span class="block text-zinc-400">Current value ${fmt(h.currentValue ?? h.currentMarketValue?.value)} · ${esc(h.category || '')} · ${h.verified === false ? 'custody unverified' : 'custody verified'}</span></li>`).join('');
    return `<section class="mt-3 pt-3 border-t border-white/10" aria-label="Asset lifecycle investment summary" data-lc-manager="${esc(String(handle))}">
      <div class="flex items-baseline justify-between gap-2 flex-wrap"><h3 class="text-[15px] font-semibold">Asset lifecycle · long-term investments</h3><span class="text-[11px] text-zinc-500">${f.managerChangedAcrossLoadedHistory ? 'manager turnover observed' : 'current manager tenure'} · ${esc(String(f.seasonsObserved ?? 0))} season(s)</span></div>
      <p class="text-[12px] text-zinc-400 mt-1">Manager: ${esc(f.currentManagerId || 'vacant / no primary')} · tenure start ${esc(String(f.tenureStartSeason ?? '—'))} · ${esc(String(inh.spellsCount ?? 0))} inherited spell(s) kept separate from ${esc(String(cur.spellsCount ?? 0))} current-manager spell(s). Dates use transaction/draft evidence; values reuse existing Vault dated pricing.</p>
      <p class="text-[11px] text-zinc-400 mt-1">Competitive recognition: ${comp.titles?.length ? 'titles ' + comp.titles.map(esc).join(', ') : 'no verified title'}${comp.aggregateMetrics?.runnerUps?.length ? ' · runner-up ' + comp.aggregateMetrics.runnerUps.map(esc).join(', ') : ''}. Value sacrificed for competitive gain: ${esc(String(f.valueSacrifice?.valueSacrificedForCompetitiveGain ?? 0))}; without benefit: ${esc(String(f.valueSacrifice?.valueSacrificedWithoutCompetitiveBenefit ?? 0))}; outcome unknown: ${esc(String(f.valueSacrifice?.valueSacrificedOutcomeUnknown ?? 0))}. Trading and lineup/drafting evidence stay separate: at-trade mean edge ${f.buying?.existingAtTradeEdgeMean == null ? '—' : signed(f.buying.existingAtTradeEdgeMean, 0)} · lineup efficiency ${comp.aggregateMetrics?.lineupEfficiencyMeanPct == null ? '—' : fmt(comp.aggregateMetrics.lineupEfficiencyMeanPct, 1) + '%'} · schedule luck ${signed(comp.aggregateMetrics?.scheduleLuck, 1)}.</p>
      <div class="mt-2 pt-2 border-t border-white/10">${investmentSegmentsHtml({ ...(f.investmentLedger || {}), componentsById: new Map((model.__investmentLedger?.byOwner?.get(String(handle)) || []).map(c => [c.componentId, c])) }, { includeMarketNote: true })}</div>
      <details class="mt-2 text-[12px]" ${opts.open === true ? 'open' : ''}><summary class="cursor-pointer font-medium">Ownership-period market change (not complete lifetime return)</summary>
        <div class="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2">
          ${valueTile('Acquired market value (ownership spells)', fmt(market.acquisitionValue))}
          ${valueTile('Current holdings value', fmt(f.market?.currentHoldingsValue))}
          ${valueTile('Realized ownership-period change', signed(market.realizedChange), liveTone(market.realizedChange))}
          ${valueTile('Unrealized ownership-period change', signed(market.unrealizedChange), liveTone(market.unrealizedChange))}
          ${valueTile('Starter points while owned', starterLabel)}
          ${valueTile('Bench points while owned', benchLabel)}
        </div>
        <p class="text-[11px] text-zinc-400 mt-1">Ownership-period market change only (not lifetime investment return): preservation ${pct(market.preservationPct)} · ${esc(String(market.pricedSpells ?? 0))} priced spell(s), ${esc(String(market.unpricedSpells ?? 0))} unpriced · verified segment ${esc(String(f.market?.verified?.pricedSpells ?? 0))} priced / approximate segment ${esc(String(f.market?.approximate?.pricedSpells ?? 0))} priced · ${esc(String(prod.starts ?? 0))} starts / ${esc(String(prod.bench ?? 0))} bench weeks · replacement-adjusted ${f.production?.all?.replacementAdjusted?.total == null ? 'unavailable' : signed(f.production.all.replacementAdjusted.total, 1) + (f.production.all.replacementAdjusted.status === 'partial' ? ' (partial)' : '')}. ${prod.starterPointsComplete === false || prod.benchPointsComplete === false ? '* contains incomplete observed weeks; missing points are never zero.' : ''} Realized/unrealized here are ownership-period changes only; points never include time before acquisition or after departure.</p>
      </details>
      <details class="mt-2 text-[12px]" ${opts.open === true ? 'open' : ''}><summary class="cursor-pointer font-medium">Best, worst and current holdings</summary>
        <div class="grid sm:grid-cols-2 gap-2 mt-2"><div><p class="text-[11px] uppercase text-zinc-400">Best market investments</p><ul>${best.map(x => investmentItemHtml(x, model)).join('') || '<li class="text-zinc-500">None priced yet</li>'}</ul></div><div><p class="text-[11px] uppercase text-zinc-400">Worst market investments</p><ul>${worst.map(x => investmentItemHtml(x, model)).join('') || '<li class="text-zinc-500">None priced yet</li>'}</ul></div></div>
        <p class="text-[11px] uppercase text-zinc-400 mt-2">Best production investments</p><ul>${topProd.map(x => investmentItemHtml(x, model)).join('') || '<li class="text-zinc-500">Production unavailable</li>'}</ul>
        <p class="text-[11px] uppercase text-zinc-400 mt-2">Current holdings</p><ul>${heldHtml || '<li class="text-zinc-500">No priced/verified open spells</li>'}</ul>
        <p class="text-[11px] text-zinc-500">Showing up to 8 current holdings; current descendant values are deduplicated unions and never added to portfolio win totals.</p>
      </details>
      <details class="mt-2 text-[12px]"><summary class="cursor-pointer font-medium">Draft capital transformed and unresolved future investments</summary>
        <p class="mt-1 text-zinc-400">${esc(String(dc.selections ?? 0))} selections (${esc(String(dc.startupSelections ?? 0))} startup, ${esc(String(dc.rookieSelections ?? 0))} rookie) · ${esc(String(dc.rookieSelectionsUsingAcquiredPick ?? 0))} rookie selections using acquired picks · pick rights in ${esc(String(dc.pickRightsAcquiredInTrades ?? 0))}, out ${esc(String(dc.pickRightsTradedAway ?? 0))}, net ${signed(dc.netPickRights)} · ${esc(String(dc.firstRoundPicksIn ?? 0))} first(s) in, ${esc(String(dc.firstRoundPicksOut ?? 0))} out. Current descendants from selections: ${dc.currentDescendantsFromSelections?.totalCurrentValueAllOwners != null ? fmt(dc.currentDescendantsFromSelections.totalCurrentValueAllOwners) : (dc.currentDescendantsFromSelections?.partial ? 'incomplete — ' + esc(String(dc.currentDescendantsFromSelections.unpricedCount ?? 0)) + ' unpriced, priced subtotal ' + fmt(dc.currentDescendantsFromSelections.pricedValueAllOwners) : '—')} (${esc(String(dc.currentDescendantsFromSelections?.count ?? 0))} assets, union; held by this franchise ${fmt(dc.currentDescendantsFromSelections?.totalCurrentValueHeldByFranchise)}).</p>
        ${selected.length ? '<p class="text-[11px] uppercase text-zinc-400 mt-2">Selections made with acquired picks</p><ul>' + selected.map(r => `<li class="py-1 border-t border-white/5">${esc(String(r.season))} R${esc(String(r.round))} · ${esc(r.playerName || r.playerId || 'Player')} · ${esc(r.pickAcquisitionType || 'acquired')} pick${r.approximateTiming ? ' · approximate draft time' : ''} ${inspectBtn(r.spellId, 'History')}</li>`).join('') + '</ul>' : ''}
        <p class="text-[11px] uppercase text-zinc-400 mt-2">Unresolved future investments</p><ul>${unresolvedHtml || '<li class="text-zinc-500">No unresolved future picks</li>'}</ul>
      </details>
      <details class="mt-2 text-[12px]"><summary class="cursor-pointer font-medium">Buying, selling and timing by horizon</summary>
        <p class="mt-1 text-zinc-400">Buying: ${esc(String(buy.trades ?? 0))} trade(s), ${esc(String(buy.tradesWithExistingGrade ?? 0))} with existing at-trade grade, mean edge ${buy.existingAtTradeEdgeMean == null ? '—' : signed(buy.existingAtTradeEdgeMean, 0)}; bought before appreciation ${esc(String(buy.boughtBeforeAppreciationCount ?? 0))}, at discount ${esc(String(buy.boughtAtDiscountCount ?? 0))}, productive at discount ${esc(String(buy.productiveAssetAtDiscountCount ?? 0))}.</p>
        <p class="text-zinc-400 mt-1">Selling: ${esc(String(sell.saleEvents ?? 0))} sale event(s), ${esc(String(sell.soldSpells ?? 0))} player sale spell(s); sales at loss ${esc(String(sell.salesAtLoss ?? 0))}, at gain ${esc(String(sell.salesAtGain ?? 0))}; sold before depreciation ${esc(String(sell.soldBeforeDepreciationCount ?? 0))}, sold low but avoided loss ${esc(String(sell.soldLowButAvoidedLossCount ?? 0))}, sold high before decline ${esc(String(sell.soldHighBeforeDeclineCount ?? 0))}, before production decline ${esc(String(sell.soldHighBeforeDecliningProductionCount ?? 0))}.</p>
        <table class="mt-2 w-full text-[11px]"><thead><tr><th class="text-left text-zinc-500">Acquisition horizon mean change</th>${HORIZONS.map(d => '<th class="text-right text-zinc-500">' + d + 'd</th>').join('')}</tr></thead><tbody>${horizonRow('All acquired spells', buy.acquisitionHorizonStats)}</tbody></table>
        <p class="text-[11px] text-zinc-500 mt-1">Horizons are separate, matched windows; at-time reasonableness excludes later outcomes and eventual results are shown separately. Closed/unpriced values are never zero.</p>
      </details>
      <details class="mt-2 text-[12px]"><summary class="cursor-pointer font-medium">Held from earlier transactions, seasons and manager continuity</summary>
        <p class="mt-1 text-zinc-400">Inherited open value ${fmt(inh.openValue)} across ${esc(String(inh.openCount ?? 0))} open spell(s). Assets held from earlier transactions: ${earlier.length ? '' : 'none'}</p><ul>${earlierHtml}</ul>
        <p class="text-[11px] uppercase text-zinc-400 mt-2">Performance by season</p><ul>${seasonHtml || '<li class="text-zinc-500">No season metrics</li>'}</ul>
        <p class="text-[11px] text-zinc-500">Inherited assets are those acquired before the current manager's continuous tenure; season-level ownership can approximate mid-season changes. Titles/playoff recognition is not a market-trading classification.</p>
      </details>
      ${(() => { try { return opts.embeddedBranching === false ? '' : renderBranchingHtml(model, { handle: String(handle), embedded: true, assetLimit: 5 }); } catch (e) { return ''; } })()}
    </section>`;
  }

  function sideAssetHtml(model, spellId, list, dir) {
    const sp = ensureInternalSpellIndex(model).get(spellId);
    if (!sp) return '';
    return `<li class="py-1.5 border-t border-white/5 first:border-t-0"><span class="font-medium text-zinc-200">${esc(sp.assetName || sp.assetKey)}</span> <span class="text-zinc-500">${esc(sp.assetType)}</span> ${inspectBtn(sp.spellId, 'Tree & history')}<span class="block text-[11px] text-zinc-400">${dir === 'sent' ? 'Sent' : 'Received'} · ${esc(sp.acquisitionType || '')} → ${sp.status === 'open' ? 'held ' + fmt(usableQuote(sp.currentMarketValue) ? sp.currentMarketValue.value : sp.displayCurrentValue?.value) : 'disposed ' + fmt(sp.dispositionMarketValue?.value)} · acquired ${esc(isoDate(sp.acquiredAt))} · market ${sp.market?.status === 'known' ? signed(sp.market.change) : (sp.market?.status || 'unavailable')} · ${esc(prodText(sp.production))}${sp.production?.replacementAdjusted?.status && sp.production.replacementAdjusted.status !== 'unavailable' ? ' · RA ' + signed(sp.production.replacementAdjusted.total, 1) : ''}${sp.provenanceIncomplete ? ' · provenance incomplete' : ''}</span></li>`;
  }
  function renderTradeLifecycleHtml(modelInput, transactionId, opts = {}) {
    const model = resolveModel(modelInput, opts);
    if (!model) return '';
    const rep = model.tradeIndex?.[String(transactionId)];
    if (!rep) return '';
    const ev = (model.events || []).find(e => e.id === rep.eventId);
    const timing = rep.timing || ev?.timing || null;
    const sides = Array.isArray(rep.sides) ? rep.sides.map(String) : Object.keys(rep.sides || ev?.sides || {});
    const sideSpellIds = list => (list || []).map(x => typeof x === 'string' ? x : (x && x.spellId ? x.spellId : null)).filter(Boolean);
    const sideHtml = sides.map(h => {
      const side = timing?.sides?.[h];
      const sent = sideSpellIds(side?.sent || side?.sentSpells || ev?.sides?.[h]?.sentSpells);
      const recv = sideSpellIds(side?.received || side?.receivedSpells || ev?.sides?.[h]?.receivedSpells);
      const at = side?.atTime, eventual = side?.eventual;
      const cls = eventual?.classification ? String(eventual.classification).replace(/-/g, ' ') : null;
      const grade = at?.existingGrade?.bucket || null;
      const sideLabel = side?.ownerName || (typeof rep.sides?.[h] === 'object' ? rep.sides[h]?.teamName : null) || model.franchiseNames?.[h] || model.franchises?.[h]?.teamName || ('Team ' + h);
      return `<div class="rounded-lg border border-white/10 p-2 min-w-0"><p class="font-medium text-[13px] text-zinc-100">${esc(sideLabel)}</p>
        <p class="text-[11px] uppercase text-zinc-400 mt-1">Sent</p><ul class="text-[12px]">${sent.map(id => sideAssetHtml(model, id, sent, 'sent')).join('') || '<li class="text-zinc-500 text-[12px]">No players or picks sent</li>'}</ul>
        <p class="text-[11px] uppercase text-zinc-400 mt-2">Received</p><ul class="text-[12px]">${recv.map(id => sideAssetHtml(model, id, recv, 'received')).join('') || '<li class="text-zinc-500 text-[12px]">No players or picks received</li>'}</ul>
        <details class="mt-2 text-[11px] text-zinc-400"><summary class="cursor-pointer">At-time vs eventual assessment</summary>
          <p class="mt-1">At time: ${grade ? esc(String(grade)) + ' at-trade grade' : 'no existing at-trade grade'}${finite(at?.packageMarket?.edge) ? ' · package market edge ' + signed(at.packageMarket.edge, 0) : ''}${at?.atTimeReasonableness?.fairnessPct == null ? '' : ' · fairness ' + fmt(at.atTimeReasonableness.fairnessPct, 1) + '%'}. Future outcomes are excluded from this assessment.</p>
          <p>Eventual: ${cls ? esc(cls) : 'value-sacrifice classification unavailable'}${eventual?.allocatedRegularWins == null ? '' : ' · allocated regular win equivalents ' + signed(eventual.allocatedRegularWins, 2)}${eventual?.existingMarketReturn?.swing == null ? '' : ' · existing package swing ' + signed(eventual.existingMarketReturn.swing, 0)}.</p>
          <p>Per-asset acquisition and sale classifications are evaluated separately above. Joint portfolio outcomes are event-level and never allocated to one asset or added to overlapping counterfactuals.</p>
        </details></div>`;
    }).join('');
    return `<section class="mt-3 rounded-xl border border-white/10 p-3" aria-label="Asset lifecycle for this trade"><div class="flex items-baseline justify-between gap-2 flex-wrap"><h3 class="font-semibold text-[16px]">Asset lifecycle · investment history</h3><span class="text-[11px] text-zinc-500">${esc(isoDate(rep.at))} · ${esc(String(rep.eventType || 'trade'))}${rep.txSummary?.multiTeam ? ' · multi-team' : ''}</span></div><p class="text-[12px] text-zinc-400 mt-1">Package consideration is joint: no outgoing asset is paired to a specific incoming asset. Click any asset for its full ownership spells, forward branches and backward provenance.</p><div class="grid sm:grid-cols-2 gap-2 mt-2">${sideHtml}</div></section>`;
  }

  function renderDraftLifecycleHtml(modelInput, opts = {}) {
    const model = resolveModel(modelInput, opts);
    if (!model) return '';
    const rows = (model.selections || []).filter(s => {
      if (opts.handle != null && String(s.selectingHandle) !== String(opts.handle)) return false;
      if (opts.draftKind && s.draftKind !== opts.draftKind) return false;
      if (opts.draftId && String(s.draftId) !== String(opts.draftId)) return false;
      return true;
    });
    const limit = Number.isInteger(opts.limit) ? opts.limit : 80;
    const rowHtml = r => {
      const key = `player:${r.playerId}`;
      const a = model.assets?.[key], sp = ensureInternalSpellIndex(model).get(liveSpellId(model, key));
      const pickKey = r.draftKind === 'rookie' && r.originalHandle != null ? `pick:${r.season}-${r.round}-${r.originalHandle}` : null;
      const usedPick = pickKey ? model.assets?.[pickKey]?.spells?.some(spell => spell.dispositionEventId === `draft:${r.draftId}:${r.overall}:${r.playerId}` && spell.acquisitionType !== 'original-own-pick') : false;
      return `<li class="py-1.5 border-t border-white/5 first:border-t-0 text-[12px]"><span class="font-medium text-zinc-200">${esc(r.playerName || r.playerId || 'Player')}</span> <span class="text-zinc-500">${esc(String(r.season))} ${esc(r.draftKind || 'draft')} R${esc(String(r.round ?? '—'))}.${esc(String(r.slot ?? '—'))} · ${esc(r.position || '')}</span> ${inspectBtn(sp?.spellId, 'History')}<span class="block text-zinc-400">Selected by ${esc(model.franchiseNames?.[String(r.selectingHandle)] || 'Team ' + r.selectingHandle)}${r.ownerReconciliation ? ' (reconciled from reported team ' + esc(r.ownerReconciliation.reportedHandle || '—') + ' by ' + esc(r.ownerReconciliation.basis) + ')' : ''}${pickKey ? ' · pick right ' + esc(pickKey) + (usedPick ? ' (acquired in trade)' : '') : ''} · now ${a ? esc(a.currentOwner != null ? (model.franchiseNames?.[String(a.currentOwner)] || 'Team ' + a.currentOwner) : 'unowned') + (a.currentDescendants?.count ? ' · descendants ' + a.currentDescendants.count + ' / ' + (a.currentDescendants.totalCurrentValue != null ? fmt(a.currentDescendants.totalCurrentValue) : (a.currentDescendants.partial ? 'incomplete value' : '—')) : '') : 'not tracked'}${r.atBasis && /approximate/.test(r.atBasis) ? ' · draft timestamp approximate' : ''}</span></li>`;
    };
    const sorted = rows.slice().sort((a, b) => (Number(a.season) - Number(b.season)) || ((a.draftKind === 'startup' ? 0 : 1) - (b.draftKind === 'startup' ? 0 : 1)) || ((a.overall ?? 0) - (b.overall ?? 0)));
    const shown = sorted.slice(0, limit).map(rowHtml).join('');
    const pickCount = sorted.filter(r => r.draftKind === 'rookie').length, startupCount = sorted.filter(r => r.draftKind === 'startup').length;
    const dcFor = h => model.franchises?.[String(h)]?.draftCapital || null;
    let decisionsHtml = '';
    const franchiseDecisions = h => {
      const dc = dcFor(h);
      if (!dc) return '';
      const desc = dc.currentDescendantsFromSelections || {}, acquired = dc.acquiredPickSelections || [];
      const descText = desc.totalCurrentValueAllOwners != null ? fmt(desc.totalCurrentValueAllOwners) : desc.partial ? 'incomplete (' + esc(String(desc.unpricedCount ?? 0)) + ' unpriced)' : '—';
      return `<section class="mt-3 rounded-xl border border-white/10 p-3" aria-label="Draft capital decisions" data-draft-decisions="franchise"><h3 class="font-semibold text-[16px]">Draft capital decisions</h3><p class="text-[12px] text-zinc-300 mt-1">${esc(String(dc.rookieSelections ?? 0))} rookie selection(s) · ${esc(String(dc.rookieSelectionsUsingAcquiredPick ?? 0))} used an acquired pick · ${esc(String(dc.pickRightsAcquiredInTrades ?? 0))} pick right(s) acquired and ${esc(String(dc.pickRightsTradedAway ?? 0))} traded away in observed trades (${esc(String(dc.firstRoundPicksIn ?? 0))} first(s) in, ${esc(String(dc.firstRoundPicksOut ?? 0))} out).</p><p class="text-[12px] text-zinc-400 mt-1">Current descendants of this franchise's selections: ${esc(String(desc.count ?? 0))} asset(s), union value ${descText}. Shared or converged descendants are counted once across all current owners.</p>${acquired.length ? `<details class="mt-2 text-[12px]"><summary class="cursor-pointer">Acquired picks used (${acquired.length})</summary><ul class="list-disc pl-4 mt-1">${acquired.map(x => `<li>${esc(String(x.season))} R${esc(String(x.round))} · ${esc(x.playerName || 'Player')} · ${esc(x.pickKey || '')} · ${esc(x.acquisitionType || 'acquired')}</li>`).join('')}</ul></details>` : '<p class="text-[12px] text-zinc-400 mt-2">No acquired picks were used in observed selections.</p>'}<p class="text-[11px] text-zinc-500 mt-2">Draft-slot provenance, not invented market cost. Market pick prices are separate from realized selection outcomes. This does not isolate scouting skill from inherited picks or later trades.</p></section>`;
    };
    if (opts.handle != null) decisionsHtml = franchiseDecisions(opts.handle);
    else {
      const fr = Object.keys(model.franchises || {}).map(h => ({ h, name: model.franchiseNames?.[h] || ('Team ' + h), dc: dcFor(h) })).filter(x => x.dc);
      if (fr.length) {
        const topBy = key => fr.slice().sort((a, b) => (Number(b.dc[key]) || 0) - (Number(a.dc[key]) || 0)).filter(x => (Number(x.dc[key]) || 0) > 0).slice(0, 3);
        const line = (label, key) => { const list = topBy(key); return list.length ? `<p class="text-[12px] mt-1"><strong>${esc(label)}:</strong> ${list.map(x => esc(x.name) + ' (' + esc(String(x.dc[key])) + ')').join(' · ')}</p>` : ''; };
        decisionsHtml = `<details class="mt-3 rounded-xl border border-white/10 p-3 text-[12px]" data-draft-decisions="league"><summary class="cursor-pointer font-semibold text-[15px]">League draft-capital flow</summary>${line('Most pick rights acquired in trades', 'pickRightsAcquiredInTrades')}${line('Most pick rights traded away', 'pickRightsTradedAway')}${line('Most rookie selections using acquired picks', 'rookieSelectionsUsingAcquiredPick')}<p class="text-[11px] text-zinc-500 mt-2">Observed trade and draft custody counts only. Market pick prices are separate from actual draft outcomes; no scouting-skill grade is produced.</p></details>`;
      }
    }
    return `<section class="mt-3 rounded-xl border border-white/10 p-3" aria-label="Draft asset lifecycle"><h3 class="font-semibold text-[16px]">Draft asset lifecycle</h3><p class="text-[12px] text-zinc-400 mt-1">${sorted.length} selection(s): ${startupCount} startup, ${pickCount} rookie. Draft-to-player conversion links the pick right spell to the selected player. Reported draft-team labels that conflict with observed custody are reconciled and disclosed. Costs stay as draft-slot provenance, not invented market costs.</p><details class="mt-2 text-[12px]"><summary class="cursor-pointer font-medium">Selections and resulting asset history</summary><ul class="mt-2">${shown || '<li class="text-zinc-500">No draft selections match.</li>'}</ul>${sorted.length > limit ? `<p class="text-[11px] text-zinc-500 mt-1">Showing ${limit} of ${sorted.length} selections.</p>` : ''}</details></section>${decisionsHtml}`;
  }

  function forwardTreeHtml(nodes, model, depth = 0) {
    if (!Array.isArray(nodes) || !nodes.length) return '';
    return '<ul class="' + (depth ? 'ml-2 pl-2 border-l border-white/15' : '') + ' text-[12px]">' + nodes.map(n => {
      const label = `${esc(n.name || n.assetKey)} <span class="text-zinc-500">· ${esc(n.ownerName || 'Team ' + n.owner)} · ${esc(n.acquisitionType || '')} ${n.acquiredAt ? '· ' + esc(isoDate(n.acquiredAt)) : ''}${n.status === 'open' ? ' · held' : n.dispositionType ? ' → ' + esc(String(n.dispositionType).replace(/-/g, ' ')) + (n.dispositionToName ? ' · ' + esc(n.dispositionToName) : '') : ''}${n.currentValue != null ? ' · value ' + fmt(n.currentValue) : ''}${n.sharedPackage ? ' · <span class="text-amber-300">shared package</span>' : ''}${n.repeated ? ' · <span class="text-zinc-500">shown above</span>' : ''}</span> ${n.spellId ? inspectBtn(n.spellId, 'Open') : ''}`;
      const kids = n.children || [];
      if (!kids.length) return '<li class="py-1">' + label + (n.truncated ? ' <span class="text-zinc-500">(depth limit)</span>' : '') + '</li>';
      return `<li class="py-1"><details ${depth === 0 ? 'open' : ''}><summary class="cursor-pointer">${label}</summary>${forwardTreeHtml(kids, model, depth + 1)}</details></li>`;
    }).join('') + '</ul>';
  }
  function backwardTreeHtml(nodes, model, depth = 0) {
    if (!Array.isArray(nodes) || !nodes.length) return '';
    return '<ul class="' + (depth ? 'ml-2 pl-2 border-l border-white/15' : '') + ' text-[12px]">' + nodes.map(n => {
      const label = `${esc(n.name || n.assetKey)} <span class="text-zinc-500">· ${esc(n.ownerName || 'Team ' + n.owner)} · ${esc(n.acquisitionType || '')} ${n.acquiredAt ? '· ' + esc(isoDate(n.acquiredAt)) : ''}${n.status === 'open' ? ' · held' : n.dispositionType ? ' → ' + esc(String(n.dispositionType).replace(/-/g, ' ')) : ''}${n.sharedPackage ? ' · <span class="text-amber-300">shared package</span>' : ''}${n.repeated ? ' · <span class="text-zinc-500">shown above</span>' : ''}</span> ${n.spellId ? inspectBtn(n.spellId, 'Open') : ''}`;
      const parents = n.parents || [];
      if (!parents.length) return '<li class="py-1">' + label + '</li>';
      return `<li class="py-1"><details ${depth === 0 ? 'open' : ''}><summary class="cursor-pointer">${label}</summary>${backwardTreeHtml(parents, model, depth + 1)}</details></li>`;
    }).join('') + '</ul>';
  }
  function horizonTable(sp) {
    const rows = HORIZONS.map(d => {
      const a = sp.acquisitionHorizons?.[d], s = sp.dispositionHorizons?.[d];
      const cell = h => h ? (h.quoteStatus ? esc(h.quoteStatus) : (finite(h.changePct) ? pct(h.changePct) : (h.status === 'not-yet-reached' ? 'not yet reached' : (h.status || '—')))) : '—';
      return `<tr><td class="pr-2 text-zinc-400">${d}d</td><td class="px-1 text-right">${cell(a)}</td><td class="px-1 text-right">${cell(s)}</td></tr>`;
    }).join('');
    return `<table class="w-full text-[11px] mt-1"><thead><tr><th class="text-left text-zinc-500">Horizon</th><th class="text-right text-zinc-500">Acquisition change</th><th class="text-right text-zinc-500">Sale change</th></tr></thead><tbody>${rows}</tbody></table>`;
  }
  function renderInspectorHtml(modelInput, spellId, opts = {}) {
    const model = resolveModel(modelInput, opts);
    if (!model) return '<div class="p-4 text-[13px]">Asset lifecycle model unavailable.</div>';
    const index = ensureInternalSpellIndex(model);
    let id = spellId;
    if (id && !index.has(id)) { const a = model.assets?.[String(id)]; id = a?.currentSpellId || a?.lastSpellId || (a?.spellIds || [])[(a?.spellIds || []).length - 1] || null; }
    const sp = id ? index.get(id) : null;
    if (!sp) return '<div class="p-4 text-[13px] text-zinc-400">Select an asset spell to inspect its lifecycle.</div>';
    const rel = relatedSpells(model, sp.spellId);
    const pos = rel.findIndex(x => x.spellId === sp.spellId);
    const prev = pos > 0 ? rel[pos - 1] : null, next = pos >= 0 && pos < rel.length - 1 ? rel[pos + 1] : null;
    const fwd = forwardTree(model, sp.spellId, { maxDepth: 8 }), back = backwardTree(model, sp.spellId, { maxDepth: 6 });
    const chips = classificationChips(sp);
    const asset = model.assets?.[sp.assetKey];
    const value = sp.status === 'open' ? (usableQuote(sp.currentMarketValue) ? sp.currentMarketValue.value : (sp.displayCurrentValue?.value ?? null)) : sp.dispositionMarketValue?.value;
    const costText = sp.acquisitionCost?.type === 'trade-package' ? 'joint trade package (not split per asset)' : sp.acquisitionCost?.type === 'startup-draft-slot' ? 'startup draft slot' : sp.acquisitionCost?.type === 'rookie-draft-slot' ? 'rookie draft slot' : sp.acquisitionCost?.known === false ? 'unknown / unobserved' : (sp.acquisitionCost?.type || '—');
    const timelineHtml = rel.map(x => `<li class="py-1 border-t border-white/5 first:border-t-0 flex justify-between gap-2 items-baseline ${x.spellId === sp.spellId ? 'text-zinc-100' : 'text-zinc-400'}"><span><a class="vault-link" href="#" data-spell="${esc(String(x.spellId))}" onclick="event.preventDefault();AssetLifecycle.openInspector(window._assetLifecycleModel, this.getAttribute('data-spell'))">${esc(isoDate(x.acquiredAt))} · ${esc(x.ownerName || 'Team ' + x.owner)} · ${esc(x.name || x.assetKey)}</a>${x.departedAt ? ' → ' + esc(isoDate(x.departedAt)) : ' · current'}</span><span class="text-[11px] text-zinc-500">${esc(x.acquisitionType || '')}</span></li>`).join('');
    const investmentComp = model.__investmentLedger?.bySpell?.get(sp.spellId) || null;
    return `<div class="p-3">
      <div class="flex items-start justify-between gap-2"><div><p class="text-[11px] uppercase tracking-wider text-zinc-400">Asset lifecycle inspector</p><h3 class="text-[18px] font-semibold text-zinc-100">${esc(sp.assetName || sp.assetKey)}</h3><p class="text-[12px] text-zinc-400">${esc(sp.assetType)} · ${esc(sp.position || '')} · ${sp.status === 'open' ? 'currently held by ' + esc(sp.ownerName || 'Team ' + sp.owner) : 'closed · departed ' + esc(isoDate(sp.departedAt))}${sp.managerCategory ? ' · ' + esc(sp.managerCategory) : ''}</p></div><button type="button" class="text-zinc-400 hover:text-zinc-100 text-[20px] leading-none px-2" onclick="AssetLifecycle.closeInspector()" aria-label="Close asset lifecycle inspector">×</button></div>
      ${renderComponentInvestmentDetailHtml(investmentComp, { open: opts.open === true })}
      <h4 class="text-[13px] font-semibold text-zinc-100 mt-3">This ownership period</h4>
      <div class="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2">
        ${valueTile('Acquired', esc(sp.acquisitionType || '—') + '<span class="block text-[11px] text-zinc-400 font-normal">' + esc(isoDate(sp.acquiredAt)) + '</span>')}
        ${valueTile('Acquisition value (this spell)', fmt(sp.acquisitionMarketValue?.value))}
        ${valueTile(sp.status === 'open' ? 'Current value' : 'Sale value', fmt(value), liveTone(sp.market?.change))}
        ${valueTile('Market change (ownership period)', sp.market?.status === 'known' ? signed(sp.market.change) : esc(sp.market?.status || 'unavailable'), liveTone(sp.market?.change))}
        ${valueTile('Production while owned', esc(prodText(sp.production)))}
        ${valueTile('Replacement-adjusted', sp.production?.replacementAdjusted?.total == null ? '—' : signed(sp.production.replacementAdjusted.total, 1), liveTone(sp.production?.replacementAdjusted?.total))}
      </div>
      <p class="text-[12px] text-zinc-300 mt-2">Acquired via ${esc(sp.acquisitionType || 'unknown')}${sp.acquisitionFromHandle != null ? ' from ' + esc(sp.acquisitionFromHandle) : ''} → ${sp.dispositionType ? esc(String(sp.dispositionType).replace(/-/g, ' ')) + (sp.dispositionToHandle != null ? ' to ' + esc(sp.dispositionToHandle) : '') : 'still open'}. Cost: ${esc(costText)}. Ownership-period market preservation: ${sp.market?.status === 'known' ? (finite(sp.market.changePct) ? pct(sp.market.changePct) : signed(sp.market.change)) : 'unavailable'}. ${sp.closureInferred ? 'Exit was inferred from a later acquisition without a recorded drop; provenance is flagged.' : ''}${sp.provenanceIncomplete ? ' Acquisition provenance is incomplete.' : ''}</p>
      ${chips.length ? '<p class="mt-1 flex flex-wrap gap-1">' + chips.map(c => '<span class="rounded border border-white/10 px-1.5 py-0.5 text-[10px] text-zinc-300">' + esc(c) + '</span>').join('') + '</p>' : ''}
      <div class="mt-2 flex flex-wrap gap-2 items-center">${prev ? `<button type="button" class="vault-link text-[12px]" data-spell="${esc(String(prev.spellId))}" onclick="AssetLifecycle.openInspector(window._assetLifecycleModel, this.getAttribute('data-spell'))">← Previous: ${esc(prev.name || prev.assetKey)}</button>` : ''}${next ? `<button type="button" class="vault-link text-[12px]" data-spell="${esc(String(next.spellId))}" onclick="AssetLifecycle.openInspector(window._assetLifecycleModel, this.getAttribute('data-spell'))">Next: ${esc(next.name || next.assetKey)} →</button>` : ''}</div>
      <details class="mt-2 text-[12px]" open><summary class="cursor-pointer font-medium">Timeline · ${rel.length} related spell(s)</summary><ul class="mt-2">${timelineHtml}</ul></details>
      <details class="mt-2 text-[12px]"><summary class="cursor-pointer font-medium">Forward branches · what this position became</summary><p class="text-[11px] text-zinc-500 mt-1">Every edge is a shared package link or draft conversion, never a one-to-one allocation. Repeated nodes show convergence without double counting.</p>${forwardTreeHtml([fwd], model) || '<p class="text-zinc-500">No forward branches.</p>'}</details>
      <details class="mt-2 text-[12px]"><summary class="cursor-pointer font-medium">Backward provenance · how this position was acquired</summary>${backwardTreeHtml([back], model) || '<p class="text-zinc-500">No traced prior branch.</p>'}</details>
      <details class="mt-2 text-[12px]"><summary class="cursor-pointer font-medium">Detailed evidence and 7/30/90/365/730-day horizons</summary><p class="mt-1 text-zinc-400">Acquisition market quote: ${esc(quoteText(sp.acquisitionMarketValue))}. ${sp.status === 'open' ? 'Current' : 'Disposition'} market quote: ${esc(quoteText(sp.status === 'open' ? sp.currentMarketValue : sp.dispositionMarketValue))}. ${sp.displayCurrentValue && sp.displayCurrentValue.status === 'snapshot-only' ? 'Current value is a latest-snapshot fallback, not a dated event quote.' : ''}</p>${horizonTable(sp)}<p class="text-[11px] text-zinc-400 mt-1">Acquisition at-time reasonableness: ${esc(sp.classifications?.acquisition?.note || (sp.classifications?.acquisition ? 'classified from trade-date evidence only' : 'unavailable'))}. Sale at-time reasonableness: ${esc(sp.classifications?.disposition?.note || (sp.classifications?.disposition ? 'classified from sale-date evidence only' : 'unavailable'))}.</p><p class="text-[11px] text-zinc-500 mt-1">Source event ${esc(sp.acquisitionEventId || '—')} / disposition ${esc(sp.dispositionEventId || '—')} · spell ${esc(sp.spellId)}${sp.viaPickRightSpellId ? ' · converted from pick spell ' + esc(sp.viaPickRightSpellId) : ''}${sp.previousSpellId ? ' · continuity from ' + esc(sp.previousSpellId) : ''}.</p>${sp.production?.bySeason?.length ? '<p class="text-[11px] text-zinc-400 mt-1">' + sp.production.bySeason.map(y => esc(String(y.season)) + ': ' + y.starts + ' starts / ' + y.bench + ' bench · ' + fmt(y.points, 1) + ' starter pts').join(' · ') + '</p>' : ''}</details>
      ${asset ? `<p class="text-[11px] text-zinc-500 mt-2">Asset status: ${esc(asset.currentStatus || 'unknown')}${asset.currentOwner != null ? ' · current owner ' + esc(asset.currentOwner) : ''} · current descendants ${esc(String(asset.currentDescendants?.count ?? 0))} · union value ${asset.currentDescendants?.totalCurrentValue != null ? fmt(asset.currentDescendants.totalCurrentValue) : (asset.currentDescendants?.partial ? 'incomplete (' + esc(String(asset.currentDescendants.unpricedCount ?? 0)) + ' unpriced)' : '—')}</p>` : ''}
    </div>`;
  }
  function investmentLedgerFor(modelInput, opts = {}) {
    const model = resolveModel(modelInput);
    const inv = model?.__investmentLedger || null;
    if (!inv) return { status: 'unavailable', components: [], verified: null, approximate: null, all: null };
    if (opts.spellId != null) {
      const index = ensureInternalSpellIndex(model);
      let id = String(opts.spellId);
      if (!index.has(id)) { const a = model.assets?.[id]; id = a?.currentSpellId || a?.lastSpellId || (a?.spellIds || [])[(a?.spellIds || []).length - 1] || id; }
      return inv.bySpell.get(id) || null;
    }
    if (opts.componentId != null) return inv.componentsById.get(String(opts.componentId)) || null;
    if (opts.handle != null) {
      const f = model.franchises?.[String(opts.handle)];
      return { handle: String(opts.handle), ...(f?.investmentLedger || {}), components: inv.byOwner.get(String(opts.handle)) || [], note: 'Components include verification status, capital roots, intermediate transactions, production and reconciliation residual.' };
    }
    return { status: 'ok', coverage: model.coverage?.investmentLedger || null, components: inv.components, bySpell: inv.bySpell, byOwner: inv.byOwner };
  }
  function investmentComponentForSpell(modelInput, spellId) {
    const model = resolveModel(modelInput);
    const inv = model?.__investmentLedger;
    if (!inv) return null;
    const index = ensureInternalSpellIndex(model);
    let id = String(spellId);
    if (!index.has(id)) { const a = model.assets?.[id]; id = a?.currentSpellId || a?.lastSpellId || (a?.spellIds || [])[(a?.spellIds || []).length - 1] || id; }
    return inv.bySpell.get(id) || null;
  }
  function closeInspector() {
    if (typeof document === 'undefined') return;
    const el = document.getElementById('assetLifecycleInspectorOverlay');
    if (el) el.remove();
  }
  function openInspector(modelInput, spellId, opts = {}) {
    if (typeof document === 'undefined') return null;
    const model = resolveModel(modelInput, opts);
    if (!model) return null;
    let overlay = document.getElementById('assetLifecycleInspectorOverlay');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'assetLifecycleInspectorOverlay';
      overlay.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.68);display:flex;align-items:flex-start;justify-content:center;padding:16px 10px;overflow:auto;';
      overlay.addEventListener('click', e => { if (e.target === overlay) closeInspector(); });
      document.body.appendChild(overlay);
    }
    overlay.innerHTML = `<div role="dialog" aria-modal="true" aria-label="Asset lifecycle inspector" style="width:min(760px,100%);max-height:88vh;overflow:auto;background:#111216;border:1px solid rgba(255,255,255,.12);border-radius:14px;color:#e5e7eb;box-shadow:0 20px 60px rgba(0,0,0,.5);">${renderInspectorHtml(model, spellId, opts)}</div>`;
    if (!root.__assetLifecycleInspectorKeybound) {
      root.__assetLifecycleInspectorKeybound = true;
      root.addEventListener('keydown', e => { if (e.key === 'Escape') closeInspector(); });
    }
    return overlay;
  }

  /* ============================================================
     UNIVERSAL ASSET-LIFECYCLE BRANCHING VISUALIZATION
     Renders origin -> shared trade package -> current holder lanes for any
     built lifecycle model or stored Gold validation receipt. Joint package
     attribution is never split into invented asset-to-asset pairings; unknown
     or unpriced values are shown as unavailable, never zero.
     ============================================================ */
  const BRANCH_EVIDENCE_LABELS = {
    dated: 'dated', known: 'known', verified: 'verified', 'component-verified': 'component verified',
    'component-approximate': 'component approximate', 'component-unavailable': 'component unavailable',
    'snapshot-only': 'snapshot-only', partial: 'partial', approximate: 'approximate',
    unavailable: 'unavailable', unpriced: 'unpriced', 'no-observed-weeks': 'no observed weeks',
    'not-applicable': 'not applicable', 'unresolved-pick': 'unresolved pick', 'not-converted': 'not converted',
    'origin-unobserved': 'origin unobserved', 'custody-unverified': 'custody unverified'
  };
  function branchBadge(token) {
    const t = String(token || 'unavailable');
    const label = BRANCH_EVIDENCE_LABELS[t] || t.replace(/-/g, ' ');
    const tone = /^(dated|known|verified|component-verified)$/.test(t) ? 'text-emerald-300'
      : /^(snapshot-only|partial|approximate|component-approximate|unresolved-pick|custody-unverified)$/.test(t) ? 'text-amber-300'
      : 'text-zinc-400';
    return `<span class="inline-block rounded border border-white/10 px-1.5 py-0.5 text-[10px] ${tone}" data-evidence-chip="${esc(t)}">${esc(label)}</span>`;
  }
  function branchQuoteStatus(q) {
    if (!q) return 'unavailable';
    if (q.status) return String(q.status);
    return finite(q.value) ? 'known' : 'unavailable';
  }
  function branchQuoteHtml(q, unknownLabel = '— (unavailable)') {
    const st = branchQuoteStatus(q);
    const valued = q && finite(q.value) && ['dated', 'known', 'snapshot-only'].includes(st);
    if (!valued) {
      return `<span class="text-zinc-400">${esc(unknownLabel)}</span> <span class="text-[10px] text-zinc-500">(${esc(st)})</span>`;
    }
    const dateBit = q.date ? ' · ' + esc(String(q.date)) : '';
    return `${fmt(q.value)} <span class="text-[10px] text-zinc-500">(${esc(st)}${dateBit})</span>`;
  }
  function branchSafeDate(dateText, ms) {
    if (dateText && String(dateText) !== '—' && String(dateText) !== 'null') return String(dateText);
    if (finite(ms)) return isoDate(ms);
    return null;
  }
  function branchTypeLabel(t) { return String(t || 'unknown').replace(/-/g, ' '); }
  function branchIsReceipt(input) {
    return !!(input && typeof input === 'object' && input.investmentChain && (input.skatPack || input.benchmark) && input.schema !== SCHEMA);
  }
  function branchSpellEvidence(sp) {
    const out = [];
    const add = t => { if (t && !out.includes(t)) out.push(t); };
    const aq = branchQuoteStatus(sp.acquisitionQuote), dq = branchQuoteStatus(sp.dispositionQuote), cq = branchQuoteStatus(sp.currentQuote);
    if (sp.acquisitionQuote) add(aq);
    if (sp.dispositionQuote) add(dq);
    if (sp.status === 'open' && sp.currentQuote) add(cq);
    if (sp.production) add(String(sp.production.status || (finite(sp.production.starts) ? 'known' : 'unavailable')));
    if (sp.componentVerified === true) add('component-verified');
    else if (sp.componentVerified === false) add('component-approximate');
    else add('component-unavailable');
    if (sp.status === 'open' && !sp.currentQuote) add('unpriced');
    return out;
  }
  function branchPackageKind(p) {
    const nSent = (p.sent || []).length, nRecv = (p.received || []).length;
    if (nSent > 1 && nRecv === 1) return 'join';
    if (nSent === 1 && nRecv > 1) return 'split';
    if (nSent > 1 && nRecv > 1) return 'bundle';
    return 'swap';
  }
  function branchPackageKindLabel(p) {
    const kind = branchPackageKind(p), nSent = (p.sent || []).length, nRecv = (p.received || []).length;
    const names = { join: 'branch join', split: 'branch split', bundle: 'multi-asset bundle', swap: 'direct swap' };
    return `${names[kind] || kind} (${nSent} sent → ${nRecv} received)`;
  }
  function branchAssetFromSpell(sp, assetKey) {
    const q = (rich, chainVal, statusWhenKnown) => {
      if (rich) return rich;
      if (chainVal !== undefined && chainVal !== null) return finite(chainVal) ? { status: statusWhenKnown, value: chainVal } : { status: 'unavailable', value: null };
      return null;
    };
    const comp = sp.componentVerified;
    return {
      spellId: sp.spellId || sp.acquisitionEventId || sp.acquisitionTxId || null,
      assetKey: assetKey || sp.assetKey || null,
      owner: sp.owner != null ? String(sp.owner) : null,
      ownerName: sp.ownerName || (sp.owner != null ? 'Team ' + sp.owner : 'Unknown team'),
      acquisitionType: sp.acquisitionType || 'unknown',
      acquisitionDate: sp.acquiredDate || sp.acquisitionDate || branchSafeDate(null, sp.acquiredAt),
      acquisitionQuote: q(sp.acquisitionMarketValue, sp.acquisitionValue, 'dated'),
      status: sp.status || (sp.departedAt || sp.dispositionDate ? 'closed' : 'open'),
      dispositionType: sp.dispositionType || null,
      dispositionDate: sp.dispositionDate || sp.departedDate || branchSafeDate(null, sp.departedAt),
      dispositionToHandle: sp.dispositionToHandle != null ? String(sp.dispositionToHandle) : null,
      dispositionQuote: q(sp.dispositionMarketValue, sp.dispositionValue, 'dated'),
      currentQuote: (sp.status === 'open' || (!sp.status && !sp.departedAt && !sp.dispositionDate)) ? (sp.currentMarketValue || q(null, sp.currentValue, 'dated')) : (sp.currentMarketValue || null),
      production: sp.production || null,
      market: sp.market || null,
      classifications: sp.classifications || null,
      componentId: sp.componentId || null,
      componentVerified: typeof comp === 'boolean' ? comp : (typeof sp.componentVerified === 'boolean' ? sp.componentVerified : null),
      componentOwner: sp.componentOwner || null
    };
  }
  function receiptBranchGraph(receipt, opts = {}) {
    const chain = receipt.investmentChain || {};
    const chainAssets = Array.isArray(chain.assets) ? chain.assets : [];
    const benchAssets = Array.isArray(receipt.skatPack?.benchmarkAssets) ? receipt.skatPack.benchmarkAssets : [];
    const chainByKey = new Map();
    for (const c of chainAssets) if (c && c.assetKey) chainByKey.set(String(c.assetKey), c);
    const focalHandle = receipt.skatPack?.summary?.handle != null ? String(receipt.skatPack.summary.handle) : null;
    const handleNames = new Map();
    const rememberName = (h, n) => { if (h != null && n && !handleNames.has(String(h))) handleNames.set(String(h), String(n)); };
    for (const c of chainAssets) for (const s of (c.spells || [])) rememberName(s.owner, s.ownerName);
    for (const a of benchAssets) for (const s of (a.spells || [])) rememberName(s.owner, s.ownerName);
    for (const h of Object.keys(receipt.franchises || {})) rememberName(h, receipt.franchises[h]?.teamName || receipt.franchises[h]?.name);
    const focalName = opts.focalName || (focalHandle && handleNames.get(focalHandle)) || receipt.skatPack?.summary?.teamName || 'Skat Pack';
    const assets = [];
    const seen = new Set();
    const mergeSpells = (richList, chainList, assetKey) => {
      if (richList && richList.length) {
        return richList.map((r, i) => {
          const c = (chainList && chainList.find(x => x.spellId && r.spellId && x.spellId === r.spellId)) || (chainList && chainList[i]) || null;
          const merged = branchAssetFromSpell({ ...(c || {}), ...(r || {}) }, assetKey);
          merged.componentId = c?.componentId || r.componentId || null;
          merged.componentVerified = typeof c?.componentVerified === 'boolean' ? c.componentVerified : (typeof r.componentVerified === 'boolean' ? r.componentVerified : null);
          merged.componentOwner = c?.componentOwner || r.componentOwner || null;
          return merged;
        });
      }
      return (chainList || []).map(c => branchAssetFromSpell(c, assetKey));
    };
    for (const b of benchAssets) {
      const key = String(b.assetKey || b.label || b.name || 'asset-' + assets.length);
      const c = chainByKey.get(key) || null;
      const label = b.label || (b.name || key).split(' ').slice(-1)[0] || key;
      assets.push({ label, name: b.name || c?.name || label, assetKey: key, type: 'player', currentHolder: b.currentHolder ?? c?.currentHolder ?? null, spells: mergeSpells(b.spells || [], c?.spells || [], key) });
      seen.add(key);
    }
    for (const c of chainAssets) {
      if (!c) continue;
      const key = String(c.assetKey || c.label || c.name || 'asset-' + assets.length);
      if (seen.has(key)) continue;
      const label = c.label || (c.name || key).split(' ').slice(-1)[0] || key;
      assets.push({ label, name: c.name || label, assetKey: key, type: /^pick:/.test(key) ? 'pick' : 'player', currentHolder: c.currentHolder ?? c.owner ?? null, spells: mergeSpells([], c.spells || [], key) });
      seen.add(key);
    }
    const labelByName = new Map();
    for (const a of assets) { labelByName.set(String(a.name).toLowerCase(), a.label); labelByName.set(String(a.label).toLowerCase(), a.label); }
    const packages = [];
    const usedIds = new Set();
    const benchTrades = [receipt.benchmark?.trade1, receipt.benchmark?.trade2].filter(Boolean);
    const addPackage = (t, bt) => {
      if (!t && !bt) return;
      const rawId = t?.transactionId ?? bt?.transactionId ?? null;
      const id = String(rawId || ('package-' + (packages.length + 1)));
      if (usedIds.has(id)) return; usedIds.add(id);
      const sent = Array.isArray(t?.sent) ? t.sent.map(String) : (Array.isArray(bt?.sentNames) ? bt.sentNames.map(String) : []);
      const received = Array.isArray(t?.received) ? t.received.map(String) : (Array.isArray(bt?.receivedNames) ? bt.receivedNames.map(String) : []);
      const pickKeys = Array.isArray(bt?.receivedPickAssetKeys) ? bt.receivedPickAssetKeys.map(String) : [];
      const sentPickKeys = Array.isArray(bt?.sentPickAssetKeys) ? bt.sentPickAssetKeys.map(String) : [];
      const p = {
        id, transactionId: rawId != null ? String(rawId) : null,
        date: t?.date || bt?.date || (finite(t?.at) ? isoDate(t.at) : (finite(bt?.at) ? isoDate(bt.at) : null)),
        partners: Array.isArray(t?.partners) ? t.partners.map(String) : (bt?.partners ? [].concat(bt.partners).map(String) : []),
        sent: sent.map(name => ({ name, kind: /pick/i.test(name) || /^pick:/.test(name) ? 'pick' : 'asset', label: labelByName.get(String(name).toLowerCase()) || null })),
        received: received.map(name => ({ name, kind: /pick/i.test(name) || /^pick:/.test(name) ? 'pick' : 'asset', label: labelByName.get(String(name).toLowerCase()) || null })),
        pickKeys, sentPickKeys, sharedPackage: true, perspective: focalName
      };
      p.kind = branchPackageKind(p);
      packages.push(p);
    };
    for (const t of (Array.isArray(chain.trades) ? chain.trades : [])) {
      const bt = benchTrades.find(b => t.transactionId != null && String(b.transactionId) === String(t.transactionId)) || null;
      addPackage(t, bt);
    }
    for (const bt of benchTrades) addPackage(null, bt);
    const futurePicks = Array.isArray(receipt.benchmark?.futurePicks) ? receipt.benchmark.futurePicks : [];
    const unresolved = futurePicks.map(p => {
      const key = String(p.key || p.assetKey || 'pick');
      const val = finite(p.value) ? { value: p.value, status: p.valueStatus || 'known' } : null;
      const pkg = packages.find(pk => pk.pickKeys.includes(key)) || null;
      return {
        key, label: opts.pickLabel ? opts.pickLabel(p) : key,
        status: p.status || 'unresolved-pick', converted: !!p.converted,
        ownerHandle: p.ownerHandle != null ? String(p.ownerHandle) : null,
        ownerName: p.ownerHandle != null ? (handleNames.get(String(p.ownerHandle)) || null) : null,
        valueQuote: val, provenanceNote: p.provenanceNote || null,
        fromPackage: pkg ? pkg.id : null,
        evidence: [p.valueStatus || (val ? 'known' : 'unavailable'), p.status === 'unresolved-pick' || !p.converted ? 'unresolved-pick' : 'known']
      };
    });
    if (!unresolved.length) {
      // Universal fallback: pick names received in packages are unresolved rights, even when no future-pick ledger exists.
      for (const p of packages) {
        for (const item of p.received) {
          if (item.kind !== 'pick') continue;
          unresolved.push({ key: 'pick:' + item.name, label: item.name, status: 'unresolved-pick', converted: false, ownerHandle: focalHandle, ownerName: focalName, valueQuote: null, provenanceNote: 'Pick name recorded in the trade package; no dated pick value is available in this input.', fromPackage: p.id, evidence: ['unavailable', 'unresolved-pick'] });
        }
        for (const key of p.pickKeys) {
          if (unresolved.some(u => u.key === key)) continue;
          unresolved.push({ key, label: key, status: 'unresolved-pick', converted: false, ownerHandle: focalHandle, ownerName: focalName, valueQuote: null, provenanceNote: 'Pick right referenced in a package; no dated value is available in this input.', fromPackage: p.id, evidence: ['unavailable', 'unresolved-pick'] });
        }
      }
    }
    const evidenceCounts = {};
    const bump = t => { if (!t) return; evidenceCounts[t] = (evidenceCounts[t] || 0) + 1; };
    for (const a of assets) for (const s of a.spells) for (const t of branchSpellEvidence(s)) bump(t);
    for (const u of unresolved) for (const t of u.evidence) bump(t);
    const comps = chain.components || [];
    const verifiedComponents = Array.isArray(comps) ? comps.filter(c => c && (c.verified === true || c.verificationStatus === 'verified')).length : 0;
    const approxComponents = Array.isArray(comps) ? comps.length - verifiedComponents : 0;
    const limitations = [];
    for (const lim of (Array.isArray(receipt.limitations) ? receipt.limitations : []).slice(0, 2)) limitations.push(String(lim));
    limitations.push('Stored receipt only: draft-day and trade-day marks are dated Vault prices from the receipt; unpriced or unavailable marks are displayed as unavailable, never zero.');
    limitations.push('Joint trade packages are shared consideration and are not divided into asset-to-asset prices. Ownership production covers observed weeks while each owner held the asset, not before acquisition or after departure.');
    return {
      source: 'receipt', title: opts.title || `${focalName} investment chain · asset lifecycle branching`,
      subtitle: [receipt.leagueName || 'Stored receipt', receipt.asOfIso || (finite(receipt.asOf) ? isoDate(receipt.asOf) : null)].filter(Boolean).join(' · '),
      focalName, focalHandle, assets, packages, unresolved, evidenceCounts,
      components: { total: Array.isArray(comps) ? comps.length : 0, verified: verifiedComponents, approximate: approxComponents },
      counts: { assets: assets.length, spells: assets.reduce((n, a) => n + a.spells.length, 0), packages: packages.length, unresolved: unresolved.length, sharedPackageSpells: 0 },
      limitations,
      integrityIssues: Array.isArray(receipt.integrity?.issues) ? receipt.integrity.issues.length : null,
      open: opts.open === true
    };
  }
  function branchSpellFromModel(model, sp) {
    const ledger = model.__investmentLedger?.bySpell?.get(sp.spellId) || null;
    const base = branchAssetFromSpell(sp, sp.assetKey);
    base.componentId = ledger?.componentId || sp.investmentComponentId || null;
    base.componentVerified = typeof ledger?.verified === 'boolean' ? ledger.verified : (typeof sp.componentVerified === 'boolean' ? sp.componentVerified : null);
    if (sp.status === 'open') {
      if (usableQuote(sp.currentMarketValue)) base.currentQuote = sp.currentMarketValue;
      else if (finite(sp.displayCurrentValue?.value)) base.currentQuote = { status: sp.displayCurrentValue.status || 'snapshot-only', value: sp.displayCurrentValue.value, date: sp.displayCurrentValue.date || null };
      else base.currentQuote = sp.currentMarketValue || null;
    } else base.currentQuote = null;
    return base;
  }
  function withModelPackageRefs(sp, asset, packages) {
    const spellId = sp.spellId || null;
    const assetKey = asset.assetKey || sp.assetKey || null;
    // Models have unique spell ids. Match package sides by spell id first so
    // two different assets with the same display name never share a package
    // reference. Name matching remains only as a legacy fallback for an input
    // that has no spell ids at all.
    const match = direction => packages.filter(p => (direction === 'in' ? p.received : p.sent).some(item => {
      if (spellId && item.spellId) return String(item.spellId) === String(spellId);
      if (!spellId && !item.spellId && assetKey && item.assetKey) return String(item.assetKey) === String(assetKey);
      if (!spellId && !item.spellId && !item.assetKey) return String(item.name) === String(asset.name) || String(item.name) === String(asset.label);
      return false;
    })).map(p => p.id);
    return { ...sp, acquiredPackages: match('in'), disposedPackages: match('out') };
  }
  function modelBranchGraph(model, opts = {}) {
    const index = ensureInternalSpellIndex(model);
    const assetsMap = model.assets || {};
    const handle = opts.handle != null && opts.handle !== '' ? String(opts.handle) : null;
    const focusAssetKey = opts.focusAssetKey != null && opts.focusAssetKey !== '' ? String(opts.focusAssetKey) : null;
    const events = Array.isArray(model.events) ? model.events : [];
    const baseAssets = Object.values(assetsMap).map(a => {
      const rawSpells = (a.spellIds || []).map(id => index.get(id)).filter(Boolean);
      const spells = rawSpells.map(sp => branchSpellFromModel(model, sp));
      return { raw: a, assetKey: String(a.assetKey || ''), label: (a.name || a.assetKey || 'Asset'), name: a.name || a.assetKey || 'Asset', type: a.type || 'asset', currentHolder: a.currentOwner ?? null, spells };
    }).filter(a => a.assetKey && a.spells.length);
    let list = baseAssets;
    let lineage = null;
    if (focusAssetKey) {
      const target = baseAssets.find(a => a.assetKey === focusAssetKey) || null;
      const byKey = new Map(baseAssets.map(a => [a.assetKey, a]));
      const family = new Set();
      if (target) {
        // Connected family: follow shared trade and draft-conversion edges in
        // either direction, keep every spell of every reached asset (so a
        // reacquisition or prior spell stays visible), and allow the walk to
        // continue through those spells. Converging branches meet at the same
        // asset/spell and are deduplicated by key.
        const adj = new Map();
        const connect = (x, y) => { if (!x || !y || x === y) return; if (!adj.has(x)) adj.set(x, new Set()); if (!adj.has(y)) adj.set(y, new Set()); adj.get(x).add(y); adj.get(y).add(x); };
        for (const e of (model.graph?.edges || [])) {
          const a = index.get(e.from), b = index.get(e.to);
          if (a && b) connect(a.assetKey, b.assetKey);
        }
        const queue = [target.assetKey]; family.add(target.assetKey);
        while (queue.length) {
          const key = queue.shift();
          for (const n of (adj.get(key) || [])) if (!family.has(n) && byKey.has(n)) { family.add(n); queue.push(n); }
        }
        list = [...family].map(k => byKey.get(k)).filter(Boolean);
        const owns = a => handle ? a.spells.some(s => s.owner === handle && s.status === 'open') : false;
        list.sort((x, y) => (owns(y) ? 1 : 0) - (owns(x) ? 1 : 0) || x.name.localeCompare(y.name) || x.assetKey.localeCompare(y.assetKey));
      } else list = [];
      lineage = { focusAssetKey, familyAssetKeys: list.map(a => a.assetKey), familyAssetCount: list.length };
    } else if (handle) {
      list = baseAssets.filter(a => String(a.currentHolder ?? '') === handle || a.spells.some(s => s.owner === handle));
      const owns = a => a.spells.some(s => s.owner === handle && s.status === 'open');
      list = list.slice().sort((x, y) => (owns(y) ? 1 : 0) - (owns(x) ? 1 : 0));
    }
    const totalCandidateAssets = list.length;
    const unlimited = opts.all === true || opts.assetLimit === 'all' || opts.assetLimit === Infinity || focusAssetKey != null;
    const limit = unlimited ? list.length : (Number.isInteger(opts.assetLimit) ? opts.assetLimit : (opts.embedded ? 5 : 8));
    const shown = list.slice(0, limit);
    const indexPath = id => index.get(id);
    const shownSpellIds = new Set(shown.flatMap(a => a.spells.map(s => s.spellId).filter(Boolean)));
    const shownAssetKeys = new Set(shown.map(a => a.assetKey));
    const packages = [];
    for (const ev of events) {
      if (!ev || ev.kind !== 'transaction' || ev.eventType !== 'trade') continue;
      const sides = ev.sides || {};
      const sideKeys = Object.keys(sides);
      if (!sideKeys.length) continue;
      const sideSpellIds = sa => (sa?.sentSpells || []).concat(sa?.receivedSpells || []);
      const touchesShown = sideKeys.some(h => sideSpellIds(sides[h]).some(id => shownSpellIds.has(id)));
      const involvesHandle = handle ? sideKeys.includes(handle) : false;
      if (focusAssetKey) { if (!touchesShown) continue; }
      else if (handle && !involvesHandle && !touchesShown) continue;
      const focus = handle && sides[handle] ? handle : sideKeys[0];
      const side = sides[focus] || {};
      const items = ids => (ids || []).map(id => {
        const sp = indexPath(id);
        return sp ? { name: sp.assetName || sp.assetKey, kind: sp.assetType === 'pick' ? 'pick' : 'asset', label: null, spellId: id, assetKey: sp.assetKey || null }
          : { name: String(id), kind: 'asset', label: null, spellId: id, assetKey: null };
      });
      const sent = items(side.sentSpells || side.sent || []);
      const received = items(side.receivedSpells || side.received || []);
      if (!sent.length && !received.length) continue;
      const pickKeys = [...new Set(received.filter(x => x.kind === 'pick' && x.assetKey).map(x => x.assetKey))];
      const sentPickKeys = [...new Set(sent.filter(x => x.kind === 'pick' && x.assetKey).map(x => x.assetKey))];
      const p = { id: String(ev.transactionId || ev.id || ev.eventId || 'event-' + packages.length), transactionId: ev.transactionId != null ? String(ev.transactionId) : null, date: finite(ev.at) ? isoDate(ev.at) : null,
        partners: sideKeys.filter(h => h !== focus), sent, received, pickKeys, sentPickKeys,
        sentSpellIds: sent.map(x => x.spellId), receivedSpellIds: received.map(x => x.spellId), handles: sideKeys.slice(), focusHandle: focus,
        sharedPackage: true, perspective: (model.franchiseNames?.[focus] || (model.franchises?.[focus]?.teamName) || 'Team ' + focus) };
      p.kind = branchPackageKind(p);
      packages.push(p);
    }
    let packagesForRender = packages;
    if (focusAssetKey) {
      packagesForRender = packages.filter(p => (p.sentSpellIds || []).concat(p.receivedSpellIds || []).some(id => shownSpellIds.has(id)));
    } else if (handle && !(opts.packageLimit === 'all' || opts.packageLimit === Infinity || opts.all === true)) {
      packagesForRender = packages.filter(p => (p.sentSpellIds || []).concat(p.receivedSpellIds || []).some(id => shownSpellIds.has(id)));
    }
    const packageLimit = focusAssetKey != null ? Infinity : (opts.packageLimit === 'all' || opts.packageLimit === Infinity || opts.all === true ? Infinity : (Number.isInteger(opts.packageLimit) ? opts.packageLimit : 8));
    if (packageLimit !== Infinity) packagesForRender = packagesForRender.slice(0, packageLimit);
    const unresolved = [];
    const pushUnresolved = u => {
      if (!u) return;
      const k = String(u.key) + '|' + String(u.ownerHandle ?? '');
      if (unresolved.some(x => (String(x.key) + '|' + String(x.ownerHandle ?? '')) === k)) return;
      unresolved.push(u);
    };
    for (const [fh, fr] of Object.entries(model.franchises || {})) {
      if (handle && fh !== handle) continue;
      for (const u of (fr?.unresolvedFutureInvestments || [])) {
        const key = String(u.assetKey || u.spellId || u.name || 'unresolved-' + unresolved.length);
        if (focusAssetKey && !shownAssetKeys.has(key) && !(u.spellId && shownSpellIds.has(u.spellId))) continue;
        pushUnresolved({ key, label: u.name || u.assetKey || 'Unresolved future pick', status: 'unresolved-pick', converted: false, ownerHandle: fh, ownerName: u.ownerName || fr?.teamName || null, valueQuote: finite(u.currentValue) ? { value: u.currentValue, status: 'known' } : (u.currentMarketValue || null), provenanceNote: u.verified === false ? 'custody unverified' : null, fromPackage: null, evidence: [u.verified === false ? 'custody-unverified' : (finite(u.currentValue) ? 'known' : 'unavailable'), 'unresolved-pick'], fromFranchiseLedger: true });
      }
    }
    // Add every open pick right in the displayed branches, not only when the
    // manager ledger is empty. Previously one manager-level unresolved right
    // suppressed all open pick rights in the viewed branches.
    for (const a of shown) if (a.type === 'pick') {
      const last = a.spells[a.spells.length - 1];
      if (last && last.status === 'open') pushUnresolved({ key: a.assetKey, label: a.name, status: 'unresolved-pick', converted: false, ownerHandle: last.owner, ownerName: last.ownerName, valueQuote: last.currentQuote, provenanceNote: null, fromPackage: null, evidence: ['unresolved-pick'].concat(last.currentQuote ? [branchQuoteStatus(last.currentQuote)] : ['unavailable']) });
    }
    const evidenceCounts = {};
    const bump = t => { if (t) evidenceCounts[t] = (evidenceCounts[t] || 0) + 1; };
    for (const a of shown) for (const s of a.spells) for (const t of branchSpellEvidence(s)) bump(t);
    for (const u of unresolved) for (const t of u.evidence) bump(t);
    const ledger = model.__investmentLedger || {};
    let evs = [];
    if (focusAssetKey) evs = (ledger.components || []).filter(c => (c.assetKeys || []).some(k => shownAssetKeys.has(k)));
    else if (handle) evs = ledger.byOwner?.get(handle) || [];
    else evs = ledger.components || [];
    const verifiedComponents = evs.filter(c => c && c.verified === true).length;
    const returnScopes = { completeLifetime: 0, observedPeriod: 0, mixed: 0 };
    for (const c of evs) { if (c.returnScope === 'complete-lifetime') returnScopes.completeLifetime++; else if (c.returnScope === 'observed-period') returnScopes.observedPeriod++; else returnScopes.mixed++; }
    const fr = handle ? model.franchises?.[handle] : null;
    const focalAsset = focusAssetKey ? baseAssets.find(a => a.assetKey === focusAssetKey) : null;
    const limitations = [
      'Live lifecycle model: values reuse existing Vault dated pricing and ownership spells; missing or unpriced marks are displayed as unavailable, never zero.',
      'Joint trade packages are shared consideration and are not divided into asset-to-asset prices. Production covers observed weeks while each owner held the asset.',
      'Reacquisition spells stay in the same asset lane but belong to separate investment components via asset continuity only. Converged descendants are counted once per union.'
    ];
    return {
      source: 'model', title: opts.title || (focusAssetKey ? `Asset lifecycle family · ${focalAsset?.name || focusAssetKey}` : 'Asset lifecycle branching · origin → packages → current'),
      subtitle: focusAssetKey ? `${focalAsset?.name || focusAssetKey} · ${totalCandidateAssets} connected asset${totalCandidateAssets === 1 ? '' : 's'} · all spells and shared packages` : (handle ? `${model.franchiseNames?.[handle] || fr?.teamName || 'Manager ' + handle}${totalCandidateAssets > shown.length ? ' · showing ' + shown.length + ' of ' + totalCandidateAssets + ' assets with lifecycle spells' : ''}` : `${shown.length} asset${shown.length === 1 ? '' : 's'}`),
      focalName: focusAssetKey ? (focalAsset?.name || focusAssetKey) : (handle ? (model.franchiseNames?.[handle] || fr?.teamName || 'Team ' + handle) : null),
      focalHandle: focusAssetKey ? (focalAsset?.currentHolder ?? null) : handle, focusAssetKey, lineage,
      assets: shown.map(a => ({ ...a, spells: a.spells.map(s => withModelPackageRefs(s, a, packagesForRender)) })),
      packages: packagesForRender, packagesTotal: packages.length, unresolved, evidenceCounts,
      components: { total: evs.length, verified: verifiedComponents, approximate: Math.max(0, evs.length - verifiedComponents), returnScopes },
      counts: { assets: shown.length, spells: shown.reduce((n, a) => n + a.spells.length, 0), packages: packagesForRender.length, packagesTotal: packages.length, unresolved: unresolved.length, sharedPackageSpells: 0, candidateAssets: totalCandidateAssets },
      limitations, integrityIssues: null, open: opts.open === true || opts.embedded !== true
    };
  }
  function buildBranchGraph(input, opts = {}) {
    if (branchIsReceipt(input)) return receiptBranchGraph(input, opts);
    if (input && typeof input === 'object' && input.investmentChain) return receiptBranchGraph(input, opts);
    const model = resolveModel(input, opts);
    if (!model) return null;
    return modelBranchGraph(model, opts);
  }
  function renderBranchingHtml(input, opts = {}) {
    let graph = null;
    try { graph = buildBranchGraph(input, opts); } catch (e) { graph = null; }
    if (!graph || (!graph.assets.length && !graph.packages.length && !graph.unresolved.length)) {
      if (opts.embedded === true) return '';
      return `<section class="mt-3 rounded-xl border border-white/10 p-3 text-[12px] text-zinc-400" data-lifecycle-branching="unavailable" role="status"><h3 class="text-[14px] font-semibold text-zinc-100">Asset lifecycle branching</h3><p class="mt-1">Branching history is unavailable for this input: no asset-lifecycle model or stored receipt was supplied, or no ownership spells could be resolved. Missing values stay unavailable and are never shown as zero.</p></section>`;
    }
    const packageById = new Map((graph.packages || []).map(p => [p.id, p]));
    const packageRefs = (a, sp) => {
      const refs = [];
      if (Array.isArray(sp.acquiredPackages)) for (const id of sp.acquiredPackages) refs.push({ dir: 'in', p: packageById.get(id) });
      if (Array.isArray(sp.disposedPackages)) for (const id of sp.disposedPackages) refs.push({ dir: 'out', p: packageById.get(id) });
      if (graph.source === 'receipt') {
        const name = String(a.name || '').toLowerCase(), label = String(a.label || '').toLowerCase();
        for (const p of graph.packages || []) {
          const matches = item => { const n = String(item.name || '').toLowerCase(); return n === name || n === label || (item.label && String(item.label).toLowerCase() === label); };
          if (sp.acquisitionDate && p.date === sp.acquisitionDate && (p.received || []).some(matches) && !refs.some(r => r.p.id === p.id)) refs.push({ dir: 'in', p });
          if (sp.dispositionDate && p.date === sp.dispositionDate && (p.sent || []).some(matches) && !refs.some(r => r.p.id === p.id)) refs.push({ dir: 'out', p });
        }
      }
      return refs;
    };
    const token = String(opts.prefix || ('lc-branch-' + (++branchRenderSeq))).replace(/[^a-zA-Z0-9_-]/g, '');
    const holderName = (a) => {
      if (a.currentHolder == null) return 'holder unavailable';
      const h = String(a.currentHolder);
      const openSpell = (a.spells || []).slice().reverse().find(s => s.status === 'open' || !s.dispositionType);
      if (openSpell && openSpell.owner === h && openSpell.ownerName) return openSpell.ownerName;
      const sp = (a.spells || []).find(s => s.owner === h && s.ownerName);
      return sp ? sp.ownerName : (h === '1' && a.spells?.some(s => s.ownerName === 'Skat Pack') ? 'Skat Pack' : 'Team ' + h);
    };
    const statusLabel = sp => sp.status === 'open' ? 'open' : (sp.status === 'closed' ? 'closed' : (sp.status || 'unknown'));
    const evidenceSummaryHtml = Object.keys(graph.evidenceCounts || {}).sort().map(t => branchBadge(t) + `<span class="text-[10px] text-zinc-500">×${graph.evidenceCounts[t]}</span>`).join(' ');
    const laneHtml = a => `<article id="${esc(token)}-${esc(String(a.assetKey).replace(/[^a-zA-Z0-9_-]/g, '-'))}" data-branch-asset="${esc(a.assetKey)}" data-branch-label="${esc(a.label || a.name || '')}" style="flex:0 0 272px;min-width:248px;display:flex;flex-direction:column;gap:6px;border:1px solid rgba(255,255,255,.10);border-radius:12px;padding:10px;background:rgba(0,0,0,.18);min-width:0">
      <div class="flex items-baseline justify-between gap-2 flex-wrap"><h4 class="text-[13px] font-semibold text-zinc-100">${esc(a.label || a.name || a.assetKey)} <span class="text-[11px] font-normal text-zinc-400">${esc(a.name || a.assetKey)}</span></h4><span class="text-[10px] uppercase tracking-wide text-zinc-500">${esc(a.type || 'asset')}</span></div>
      <p class="text-[11px] text-zinc-400">Current holder: <span class="text-zinc-200">${esc(holderName(a))}</span>${a.currentHolder != null ? ' · <span class="text-zinc-500">handle ' + esc(String(a.currentHolder)) + '</span>' : ''}</p>
      <p class="text-[10px] text-zinc-500">Origin → transitions → current holder</p>
      <ol style="list-style:none;margin:0;padding:0;display:flex;flex-direction:column">
        ${(a.spells || []).map((sp, i) => {
          const ev = branchSpellEvidence(sp);
          const refs = packageRefs(a, sp);
          const isOrigin = i === 0;
          const isDraft = /draft/.test(String(sp.acquisitionType || ''));
          const prod = sp.production ? prodText(sp.production) : 'unavailable';
          const transition = isOrigin ? '' : `<li aria-hidden="true" data-branch-edge="${esc(String(sp.spellId || (a.assetKey + ':edge:' + i)))}" style="margin-left:10px;padding:2px 0 2px 9px;border-left:1px solid rgba(255,255,255,.22);font-size:10px;color:#a1a1aa">↓ ${esc(branchTypeLabel(sp.acquisitionType))}${sp.acquisitionDate ? ' · ' + esc(sp.acquisitionDate) : ' · date unavailable'}</li>`;
          const currentOrExit = sp.status === 'open'
            ? `<div class="text-[11px] text-zinc-300"><span class="text-zinc-500 text-[10px]">Current value</span> ${branchQuoteHtml(sp.currentQuote, '— (current value unavailable)')}</div>`
            : `<div class="text-[11px] text-zinc-300"><span class="text-zinc-500 text-[10px]">Trade-day price (${esc(branchTypeLabel(sp.dispositionType || 'disposition'))})</span> ${branchQuoteHtml(sp.dispositionQuote, '— (trade-day price unavailable)')}</div>`;
          const acquireLine = `<div class="text-[11px] text-zinc-300"><span class="text-zinc-500 text-[10px]">${isDraft ? 'Draft-day price' : (isOrigin ? 'Acquisition price' : 'Acquired (trade-day) price')}</span> ${branchQuoteHtml(sp.acquisitionQuote, isDraft ? '— (draft-day price unavailable)' : '— (acquisition price unavailable)')}</div>`;
          const pkgLine = refs.length ? refs.map(r => `<p class="text-[10px] text-amber-300/90 mt-1" data-package-ref="${esc(r.p.id)}">${r.dir === 'in' ? 'Branch in' : 'Branch out'}: shared package ${esc(r.p.date || 'date unavailable')} · ${esc(branchPackageKindLabel(r.p))}${r.p.perspective ? ' · ' + esc(r.p.perspective) : ''}</p>`).join('') : '';
          const compLine = sp.componentVerified === true ? `<p class="text-[10px] text-emerald-300/90 mt-1">Component verified${sp.componentId ? ' · ' + esc(sp.componentId) : ''}</p>` : sp.componentVerified === false ? `<p class="text-[10px] text-amber-300/90 mt-1">Component approximate / excluded${sp.componentId ? ' · ' + esc(sp.componentId) : ''}</p>` : '';
          const chipList = sp.classifications ? classificationChips({ classifications: sp.classifications }) : [];
          const extraClass = chipList.length ? `<p class="text-[10px] text-zinc-500 mt-1">${esc(chipList.join(' · '))}</p>` : '';
          return `${transition}<li data-branch-node="${esc(String(sp.spellId || (a.assetKey + ':' + i)))}" data-evidence-class="${esc(ev.join(','))}" data-spell-status="${esc(statusLabel(sp))}" style="border:1px solid ${sp.status === 'open' ? 'rgba(52,211,153,.25)' : 'rgba(255,255,255,.10)'};border-radius:10px;padding:8px;background:rgba(9,9,11,.45);margin-top:2px">
            <div class="flex justify-between gap-2 items-baseline"><span class="text-[12px] font-medium text-zinc-100">${esc(sp.ownerName || 'Unknown team')}</span><span class="text-[10px] uppercase tracking-wide text-zinc-500">${esc(branchTypeLabel(sp.acquisitionType))}</span></div>
            <p class="text-[10px] text-zinc-500">${esc(sp.acquisitionDate || 'date unavailable')}${sp.status === 'open' ? ' → current' : (sp.dispositionDate ? ' → ' + esc(sp.dispositionDate) : '')} · ${esc(statusLabel(sp))}</p>
            <div class="mt-1 flex flex-col gap-0.5">${acquireLine}${currentOrExit}<div class="text-[11px] text-zinc-300"><span class="text-zinc-500 text-[10px]">Production while owned</span> ${esc(prod)}</div></div>
            <div class="mt-1 flex flex-wrap gap-1">${ev.map(branchBadge).join(' ')}</div>
            ${pkgLine}${compLine}${extraClass}
          </li>`;
        }).join('')}
      </ol>
    </article>`;
    const pkgCard = p => {
      const side = (title, items, dir) => `<div data-package-side="${esc(dir)}"><p class="text-[10px] uppercase tracking-wide text-zinc-500">${esc(title)} (${items.length})</p><ul class="mt-0.5">${items.map(it => `<li class="text-[11px] text-zinc-200">${esc(it.label ? it.label + ' — ' : '')}${esc(it.name)}${it.kind === 'pick' ? ' <span class="text-[10px] text-amber-300">pick right</span>' : ''}</li>`).join('') || '<li class="text-[11px] text-zinc-500">none recorded</li>'}</ul></div>`;
      const pickBits = (p.pickKeys || []).map(key => {
        const u = (graph.unresolved || []).find(x => x.key === key);
        return u ? `<li>${esc(u.label)} · ${esc(u.status)} · ${branchQuoteHtml(u.valueQuote, '— (unpriced / unavailable)')}</li>` : `<li>${esc(key)} · unresolved right · — (unpriced / unavailable)</li>`;
      }).join('');
      return `<article data-branch-package="${esc(p.id)}" data-package-kind="${esc(p.kind)}" data-package-perspective="${esc(p.perspective || '')}" style="border:1px solid rgba(255,255,255,.10);border-radius:10px;padding:8px;background:rgba(0,0,0,.18);min-width:0">
        <div class="flex items-baseline justify-between gap-2 flex-wrap"><h4 class="text-[12px] font-semibold text-zinc-100">${esc(p.date || 'date unavailable')} · ${esc(branchPackageKindLabel(p))}</h4><span class="text-[10px] text-zinc-500">${esc(p.id)}${p.partners && p.partners.length ? ' · partners ' + esc(p.partners.join(', ')) : ''}</span></div>
        <div style="display:flex;flex-direction:column;gap:4px;margin-top:6px">${side(p.perspective ? 'Sent by ' + p.perspective : 'Sent in package', p.sent || [], 'sent')}<div aria-hidden="true" class="text-[10px] text-zinc-500" style="padding-left:6px;border-left:1px solid rgba(255,255,255,.2)">↓ shared package ↓</div>${side(p.perspective ? 'Received by ' + p.perspective : 'Received in package', p.received || [], 'received')}</div>
        ${pickBits ? `<p class="text-[10px] uppercase tracking-wide text-zinc-500 mt-1">Pick rights in this package</p><ul class="mt-0.5">${pickBits}</ul>` : ''}
        <p class="text-[10px] text-zinc-500 mt-1">Joint package attribution: consideration is shared across the package; no outgoing asset is paired to one incoming asset.${p.transactionId ? ' Transaction ' + esc(p.transactionId) + '.' : ''}</p>
      </article>`;
    };
    const unresolvedHtml = (graph.unresolved || []).map(u => `<li data-unresolved-rights="${esc(u.key)}" data-evidence-class="${esc((u.evidence || []).join(','))}" class="py-1 border-t border-white/5 first:border-t-0 text-[12px]"><span class="font-medium text-zinc-200">${esc(u.label)}</span> <span class="text-zinc-500">· ${esc(u.status)} · owner ${esc(u.ownerName || (u.ownerHandle != null ? 'Team ' + u.ownerHandle : 'unavailable'))} · ${u.converted ? 'converted' : 'not converted'}</span><span class="block text-[11px] text-zinc-400">Value: ${branchQuoteHtml(u.valueQuote, '— (unpriced / unavailable)')}${u.fromPackage ? ' · received in shared package ' + esc(u.fromPackage) : ''}${u.provenanceNote ? ' · ' + esc(u.provenanceNote) : ''}</span></li>`).join('');
    const detailsOpen = graph.open === true ? 'open' : '';
    const inner = `
      <div class="flex items-baseline justify-between gap-2 flex-wrap"><h3 class="text-[15px] font-semibold text-zinc-100">${esc(graph.title)}</h3><span class="text-[11px] text-zinc-500">${esc(graph.subtitle || '')}</span></div>
      <p class="text-[12px] text-zinc-400 mt-1">Branching view of origins, shared trade packages and current holders. Draft-day, trade-day and current prices use dated Vault marks; empty or unpriced marks are shown as unavailable, never zero.</p>
      <p class="mt-2 flex flex-wrap items-center gap-1.5 text-[10px] text-zinc-500" data-branch-summary="1" data-branch-counts="assets:${graph.counts.assets},spells:${graph.counts.spells},packages:${graph.counts.packages},unresolved:${graph.counts.unresolved}"><span>${esc(String(graph.counts.assets))} assets</span> · <span>${esc(String(graph.counts.spells))} ownership spells</span> · <span>${esc(String(graph.counts.packages))} shared packages</span> · <span>${esc(String(graph.counts.unresolved))} unresolved rights</span> · <span>${esc(String(graph.components?.verified ?? 0))} verified / ${esc(String(graph.components?.approximate ?? 0))} approximate components</span>${graph.counts.candidateAssets != null && graph.counts.candidateAssets > graph.counts.assets ? ' · <span>showing ' + esc(String(graph.counts.assets)) + ' of ' + esc(String(graph.counts.candidateAssets)) + ' assets</span>' : ''}</p>
      <div role="region" aria-label="Asset lifecycle branches; scroll horizontally on narrow screens" tabindex="0" style="overflow-x:auto;max-width:100%;padding:2px 0 6px;margin-top:6px">
        <div style="display:flex;gap:10px;align-items:stretch;min-width:min-content">
          ${(graph.assets || []).map(laneHtml).join('')}
        </div>
      </div>
      <h4 class="text-[13px] font-semibold text-zinc-100 mt-2">Shared trade packages <span class="text-[11px] font-normal text-zinc-400">· branch joins and splits, not asset-to-asset pairings</span></h4>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:8px;margin-top:6px" data-branch-packages="1">
        ${(graph.packages || []).map(pkgCard).join('') || '<p class="text-[12px] text-zinc-500">No shared packages were recorded for these branches.</p>'}
      </div>
      <details class="mt-2 text-[12px]" data-branch-unresolved="1" ${detailsOpen}>
        <summary class="cursor-pointer font-medium">Unresolved rights and future picks · ${esc(String((graph.unresolved || []).length))}</summary>
        <p class="text-[11px] text-zinc-400 mt-1">Unconverted pick rights stay separate from current player values. Unpriced or unavailable marks are never valued as zero; ownership and conversion status are shown separately.</p>
        <ul class="mt-1">${unresolvedHtml || '<li class="text-zinc-500">No unresolved rights were recorded for this input.</li>'}</ul>
      </details>
      <details class="mt-2 text-[12px]" data-branch-evidence="1">
        <summary class="cursor-pointer font-medium">Evidence classifications and limitations</summary>
        <p class="mt-1 flex flex-wrap gap-1 items-center">${evidenceSummaryHtml || '<span class="text-zinc-500">No evidence classes recorded.</span>'}</p>
        <p class="text-[11px] text-zinc-400 mt-1">Evidence classes describe the source of each mark separately: acquisition (including draft-day), trade-day disposition, current value, ownership production and component verification. A class is not a probability or a grade.</p>
        <ul class="list-disc pl-4 mt-1 text-[11px] text-zinc-400">${(graph.limitations || []).map(x => `<li>${esc(String(x))}</li>`).join('')}${graph.integrityIssues ? `<li>Receipt integrity issues recorded: ${esc(String(graph.integrityIssues))}.</li>` : ''}</ul>
      </details>`;
    if (opts.embedded === true) {
      return `<details class="mt-2 text-[12px]" data-lifecycle-branching="1" data-branch-source="${esc(graph.source)}"><summary class="cursor-pointer font-medium">Asset lifecycle branching · origin → shared packages → current holder</summary><div class="mt-2 min-w-0">${inner}</div></details>`;
    }
    return `<section class="mt-3 rounded-xl border border-white/10 p-3 min-w-0" data-lifecycle-branching="1" data-branch-source="${esc(graph.source)}" aria-label="Asset lifecycle branching visualization">${inner}</section>`;
  }
  function renderManagerBranchingHtml(modelInput, handle, opts = {}) {
    return renderBranchingHtml(modelInput, { ...opts, handle: handle != null ? String(handle) : opts.handle, embedded: opts.embedded !== false });
  }

  /* ============================================================
     UNIVERSAL LIFECYCLE CATALOG AND EXPLORER
     Every loaded manager and every available asset (players, draft picks,
     picks converted to players, waiver/free-agent adds, reacquisitions and
     multi-trade chains) in one inspectable live-model catalog. All values
     reuse dated lifecycle marks; missing or unpriced marks stay unavailable.
     ============================================================ */
  const LIFECYCLE_CATEGORY_LABELS = Object.freeze({
    'drafted-player': 'Drafted player',
    'traded-player': 'Traded player',
    'future-pick': 'Future / unconverted pick',
    'converted-pick': 'Converted pick',
    'waiver-acquisition': 'Waiver / free-agent add',
    'reacquisition': 'Reacquired asset',
    'trade-chain': 'Multi-trade chain',
    'unresolved-right': 'Unresolved right',
    'verified': 'Verified component',
    'approximate': 'Approximate component'
  });
  const LIFECYCLE_CATEGORY_ORDER = ['drafted-player', 'traded-player', 'future-pick', 'converted-pick', 'waiver-acquisition', 'reacquisition', 'trade-chain', 'unresolved-right', 'verified', 'approximate'];

  function lifecycleQuoteSummary(q) {
    if (!q) return { status: 'unavailable', value: null, date: null };
    return { status: branchQuoteStatus(q), value: finite(q.value) ? q.value : null, date: q.date || null };
  }

  function lifecycleComponentSummary(c) {
    if (!c) return null;
    return {
      componentId: c.componentId || null,
      owner: c.owner != null ? String(c.owner) : null,
      ownerName: c.ownerName || (c.owner != null ? 'Team ' + c.owner : null),
      verified: c.verified === true,
      verificationStatus: c.verificationStatus || (c.verified === true ? 'verified' : 'approximate'),
      returnScope: c.returnScope || null,
      openingComplete: c.openingComplete === true,
      observedFrom: c.observedFrom || null,
      originalCapitalIntroduced: finite(c.originalCapitalIntroduced) ? c.originalCapitalIntroduced : null,
      additionalCapitalIntroduced: finite(c.additionalCapitalIntroduced) ? c.additionalCapitalIntroduced : null,
      totalCapitalIntroduced: finite(c.totalCapitalIntroduced) ? c.totalCapitalIntroduced : null,
      waiverAcquisitions: finite(c.waiverAcquisitions) ? c.waiverAcquisitions : null,
      holdingPeriodAppreciation: finite(c.holdingPeriodAppreciation) ? c.holdingPeriodAppreciation : null,
      tradeExecutionGainsLosses: finite(c.tradeExecutionGainsLosses) ? c.tradeExecutionGainsLosses : null,
      draftConversionImpact: finite(c.draftConversionImpact) ? c.draftConversionImpact : null,
      releaseWriteOffs: finite(c.releaseWriteOffs) ? c.releaseWriteOffs : null,
      currentDescendantValue: finite(c.currentDescendantValue) ? c.currentDescendantValue : null,
      currentVerifiedDescendantValue: finite(c.currentVerifiedDescendantValue) ? c.currentVerifiedDescendantValue : null,
      observedPeriodNominalReturn: finite(c.observedPeriodNominalReturn) ? c.observedPeriodNominalReturn : null,
      observedPeriodReturnPct: finite(c.observedPeriodReturnPct) ? c.observedPeriodReturnPct : null,
      lifetimeNominalReturn: finite(c.lifetimeNominalReturn) ? c.lifetimeNominalReturn : null,
      lifetimeNominalReturnPct: finite(c.lifetimeNominalReturnPct) ? c.lifetimeNominalReturnPct : null,
      residual: finite(c.reconciliation?.residual) ? c.reconciliation.residual : null,
      reconciled: !!(c.reconciliation?.reconciled && c.reconciliation?.complete),
      rootCount: finite(c.rootCount) ? c.rootCount : (Array.isArray(c.roots) ? c.roots.length : null),
      spellCount: finite(c.spellCount) ? c.spellCount : (Array.isArray(c.spellIds) ? c.spellIds.length : null),
      terminalCount: Array.isArray(c.terminals) ? c.terminals.length : null,
      issueCount: Array.isArray(c.issues) ? c.issues.length : null,
      issues: Array.isArray(c.issues) ? c.issues.slice(0, 8) : []
    };
  }

  function lifecycleProductionSummary(rawSpells) {
    const players = rawSpells.filter(sp => sp.assetType === 'player');
    if (!players.length) return { status: 'not-applicable', spells: 0, starts: null, bench: null, starterPoints: null, benchPoints: null, replacementAdjusted: null, replacementAdjustedStatus: 'not-applicable', complete: false, starterPointsComplete: false, benchPointsComplete: false, missingSpells: 0, partialSpells: 0 };
    let starts = 0, bench = 0, starterPoints = 0, benchPoints = 0, ra = 0;
    let anyStarts = false, anyBench = false, anyStarter = false, anyBenchPts = false, anyRa = false;
    let known = 0, partial = 0, unavailable = 0;
    let starterComplete = true, benchComplete = true, raComplete = true;
    for (const sp of players) {
      const p = sp.production;
      if (!p || !['known', 'partial'].includes(p.status)) { unavailable++; starterComplete = false; benchComplete = false; raComplete = false; continue; }
      if (p.status === 'partial') partial++; else known++;
      if (finite(p.starts)) { starts += p.starts; anyStarts = true; } else starterComplete = false;
      if (finite(p.bench)) { bench += p.bench; anyBench = true; } else benchComplete = false;
      if (finite(p.points)) { starterPoints += p.points; anyStarter = true; } else starterComplete = false;
      if (finite(p.benchPoints)) { benchPoints += p.benchPoints; anyBenchPts = true; } else benchComplete = false;
      const r = p.replacementAdjusted;
      if (r && finite(r.total) && (r.status === 'known' || r.status === 'partial')) {
        ra += r.total; anyRa = true;
        if (r.status !== 'known') raComplete = false;
      } else if (!(r && r.status === 'not-applicable')) raComplete = false;
    }
    const anyObserved = known + partial > 0;
    const complete = anyObserved && partial === 0 && unavailable === 0 && starterComplete && benchComplete;
    return {
      status: !anyObserved ? 'unavailable' : complete ? 'known' : 'partial',
      spells: players.length, starts: anyStarts ? starts : null, bench: anyBench ? bench : null,
      starterPoints: anyStarter ? starterPoints : null, benchPoints: anyBenchPts ? benchPoints : null,
      replacementAdjusted: anyRa && raComplete ? ra : (anyRa ? ra : null),
      replacementAdjustedStatus: anyRa ? (raComplete ? 'known' : 'partial') : 'unavailable',
      complete, starterPointsComplete: starterComplete && anyObserved, benchPointsComplete: benchComplete && anyObserved,
      missingSpells: unavailable, partialSpells: partial
    };
  }

  function lifecycleProductionText(prod) {
    if (!prod || prod.status === 'not-applicable') return 'not applicable (pick right)';
    if (prod.status === 'unavailable') return 'production unavailable';
    const parts = [];
    if (finite(prod.starts)) parts.push(String(prod.starts) + ' starts');
    if (finite(prod.bench)) parts.push(String(prod.bench) + ' bench');
    if (finite(prod.starterPoints)) parts.push(fmt(prod.starterPoints, 1) + ' starter pts');
    if (!prod.complete) parts.push('incomplete');
    return parts.join(' · ') || 'production unavailable';
  }

  function lifecycleReturnScopeLabel(s) {
    if (s === 'complete-lifetime') return 'complete lifetime';
    if (s === 'observed-period') return 'observed period';
    if (s === 'mixed-observed-period') return 'mixed (observed period)';
    return 'scope unavailable';
  }

  function lifecycleCategoryLabel(c) { return LIFECYCLE_CATEGORY_LABELS[c] || String(c || '').replace(/-/g, ' '); }

  function lifecycleCatalog(modelInput, opts = {}) {
    const model = resolveModel(modelInput, opts);
    if (!model || model.schema !== SCHEMA) {
      return { status: 'unavailable', reason: 'No live asset-lifecycle model is available.', managers: [], assets: [], counts: { managers: 0, assets: 0, players: 0, picks: 0, spells: 0, unresolvedRights: 0, verifiedComponents: 0, approximateComponents: 0 }, categories: LIFECYCLE_CATEGORY_ORDER.map(key => ({ key, label: LIFECYCLE_CATEGORY_LABELS[key] })) };
    }
    const index = ensureInternalSpellIndex(model);
    const ledger = model.__investmentLedger || {};
    const bySpell = ledger.bySpell || new Map();
    const components = Array.isArray(ledger.components) ? ledger.components : [];
    const names = model.franchiseNames || {};
    const ownerName = h => h == null ? null : (names[String(h)] || model.franchises?.[String(h)]?.teamName || 'Team ' + h);
    const managerHandles = new Set([...Object.keys(names), ...Object.keys(model.franchises || {})]);
    const assets = [];
    for (const [key, asset] of Object.entries(model.assets || {})) {
      if (!asset || !asset.assetKey) continue;
      const rawSpells = (asset.spellIds || []).map(id => index.get(id)).filter(Boolean);
      if (!rawSpells.length) continue;
      const assetKey = String(asset.assetKey);
      for (const sp of rawSpells) if (sp.owner != null) managerHandles.add(String(sp.owner));
      if (asset.currentOwner != null) managerHandles.add(String(asset.currentOwner));
      const lastSpell = rawSpells[rawSpells.length - 1];
      const openSpell = rawSpells.slice().reverse().find(sp => sp.status === 'open') || null;
      const currentSpell = (asset.currentSpellId && index.get(asset.currentSpellId)) || openSpell || lastSpell;
      const comp = (currentSpell && bySpell.get(currentSpell.spellId)) || bySpell.get(lastSpell.spellId) || null;
      const converted = asset.type === 'pick' && (asset.convertedToPlayerId != null || asset.convertedAt != null || rawSpells.some(sp => sp.dispositionType === 'draft-conversion'));
      const draftedPlayer = asset.type === 'player' && rawSpells.some(sp => !!sp.viaDraft || /draft/i.test(String(sp.acquisitionType || '')));
      const tradedPlayer = asset.type === 'player' && rawSpells.some(sp => sp.acquisitionType === 'trade' || sp.dispositionType === 'trade');
      const futurePick = asset.type === 'pick' && !converted;
      const convertedPick = converted;
      const waiverAcquisition = rawSpells.some(sp => /waiver|free.?agent|faab/i.test(String(sp.acquisitionType || '')) || /waiver|free.?agent/i.test(String(sp.acquisitionCost?.type || '')));
      // Count distinct trade events, not spell sides: one trade creates two
      // trade-typed spell records (the seller's disposition and the buyer's
      // acquisition), so counting trade-typed spells would misclassify every
      // single-trade player as a multi-trade chain.
      const tradeEventKeys = new Set();
      for (const sp of rawSpells) {
        if (sp.acquisitionType === 'trade') { const k = sp.acquisitionTxId || sp.acquisitionEventId; if (k != null) tradeEventKeys.add(String(k)); }
        if (sp.dispositionType === 'trade') { const k = sp.dispositionTxId || sp.dispositionEventId; if (k != null) tradeEventKeys.add(String(k)); }
      }
      const tradeChain = tradeEventKeys.size >= 2;
      const unresolvedRight = asset.type === 'pick' && !converted && (asset.unresolvedFuture === true || /unresolved/i.test(String(asset.currentStatus || '')) || rawSpells.some(sp => sp.status === 'open'));
      const firstSpell = rawSpells[0];
      const seenOwners = new Set();
      const ownershipSpells = rawSpells.map((sp, i) => {
        const own = sp.owner != null ? String(sp.owner) : null;
        const isReacquisitionSpell = own != null && seenOwners.has(own);
        if (own != null) seenOwners.add(own);
        const cSp = bySpell.get(sp.spellId) || null;
        const p = sp.production || null;
        const pLive = p ? lifecycleProductionSummary([sp]) : null;
        return {
          spellId: sp.spellId, seq: i + 1, owner: own, ownerName: sp.ownerName || ownerName(own),
          acquiredAt: finite(sp.acquiredAt) ? sp.acquiredAt : null, acquisitionDate: finite(sp.acquiredAt) ? isoDate(sp.acquiredAt) : null,
          acquisitionType: sp.acquisitionType || 'unknown', acquisitionSeason: sp.acquisitionSeason ?? null, viaDraft: !!sp.viaDraft,
          status: sp.status || 'unknown', departedAt: finite(sp.departedAt) ? sp.departedAt : null, departureDate: finite(sp.departedAt) ? isoDate(sp.departedAt) : null,
          dispositionType: sp.dispositionType || null, dispositionToHandle: sp.dispositionToHandle != null ? String(sp.dispositionToHandle) : null,
          dispositionToName: sp.dispositionToHandle != null ? ownerName(sp.dispositionToHandle) : null,
          acquisitionQuote: lifecycleQuoteSummary(sp.acquisitionMarketValue || sp.acquisitionQuote),
          dispositionQuote: lifecycleQuoteSummary(sp.dispositionMarketValue || sp.dispositionQuote),
          currentQuote: lifecycleQuoteSummary(sp.currentMarketValue || (sp.status === 'open' ? sp.displayCurrentValue : null)),
          marketStatus: sp.market?.status || 'unavailable',
          holdingChange: finite(sp.market?.change) ? sp.market.change : null,
          holdingChangePct: finite(sp.market?.changePct) ? sp.market.changePct : null,
          realized: sp.market?.realized === true,
          production: p ? { status: p.status || 'unknown', starts: finite(p.starts) ? p.starts : null, bench: finite(p.bench) ? p.bench : null,
            starterPoints: finite(p.points) ? p.points : null, benchPoints: finite(p.benchPoints) ? p.benchPoints : null,
            replacementAdjusted: p.replacementAdjusted && finite(p.replacementAdjusted.total) ? p.replacementAdjusted.total : null,
            complete: pLive?.complete === true } : null,
          productionSummary: pLive,
          componentId: cSp?.componentId || null,
          componentVerified: typeof cSp?.verified === 'boolean' ? cSp.verified : null,
          provenanceIncomplete: !!sp.provenanceIncomplete, originUnobserved: !!sp.originUnobserved,
          custodyUnverified: !!(sp.custodyUnverifiedAtCutoff || sp.custodyMismatch), closureInferred: sp.closureInferred === true,
          continuity: sp.continuity || null, isReacquisitionSpell
        };
      });
      const reacquired = ownershipSpells.some(s => s.isReacquisitionSpell) || rawSpells.some(sp => /reacquir/i.test(String(sp.continuity || sp.acquisitionType || '')));
      const investment = lifecycleComponentSummary(comp);
      const verification = comp ? (comp.verified === true ? 'verified' : 'approximate') : 'unavailable';
      const returnScope = comp?.returnScope || 'unavailable';
      const categories = [];
      if (draftedPlayer) categories.push('drafted-player');
      if (tradedPlayer) categories.push('traded-player');
      if (futurePick) categories.push('future-pick');
      if (convertedPick) categories.push('converted-pick');
      if (waiverAcquisition) categories.push('waiver-acquisition');
      if (reacquired) categories.push('reacquisition');
      if (tradeChain) categories.push('trade-chain');
      if (unresolvedRight) categories.push('unresolved-right');
      if (verification === 'verified') categories.push('verified');
      else if (verification === 'approximate') categories.push('approximate');
      const currentQuoteRaw = asset.currentValue || (openSpell ? (usableQuote(openSpell.currentMarketValue) ? openSpell.currentMarketValue : openSpell.displayCurrentValue) : null);
      const currentQuote = lifecycleQuoteSummary(currentQuoteRaw);
      const acquisitionQuote = lifecycleQuoteSummary(firstSpell.acquisitionMarketValue || firstSpell.acquisitionQuote);
      const spellChanges = ownershipSpells.map(s => s.holdingChange);
      const holdingGainsComplete = spellChanges.length > 0 && spellChanges.every(finite);
      const holdingGains = holdingGainsComplete ? spellChanges.reduce((a, b) => a + b, 0) : null;
      const currentHoldingChange = openSpell && finite(openSpell.market?.change) ? openSpell.market.change : null;
      const currentHoldingChangePct = openSpell && finite(openSpell.market?.changePct) ? openSpell.market.changePct : null;
      const production = lifecycleProductionSummary(rawSpells);
      const descendants = asset.currentDescendants || currentDescendantSpells(model, currentSpell?.spellId || asset.assetKey);
      const assetComponents = components.filter(c => (c.assetKeys || []).includes(assetKey)).map(lifecycleComponentSummary);
      const convertedToPlayerName = asset.convertedToPlayerId != null ? (model.assets?.['player:' + asset.convertedToPlayerId]?.name || null) : null;
      const managers = [...new Set([...ownershipSpells.map(s => s.owner), asset.currentOwner != null ? String(asset.currentOwner) : null].filter(v => v != null))];
      assets.push({
        assetKey, name: asset.name || assetKey, label: asset.name || assetKey, type: asset.type || 'asset', position: asset.position || null,
        currentOwner: asset.currentOwner != null ? String(asset.currentOwner) : null, currentOwnerName: asset.currentOwnerName || ownerName(asset.currentOwner),
        currentStatus: asset.currentStatus || (openSpell ? 'open' : lastSpell?.status || 'unknown'), isOpen: !!openSpell,
        currentSpellId: currentSpell?.spellId || null, lastSpellId: lastSpell?.spellId || null, spellIds: ownershipSpells.map(s => s.spellId), managers,
        categoryFlags: { draftedPlayer, tradedPlayer, futurePick, convertedPick, waiverAcquisition, reacquired, tradeChain, unresolvedRight },
        categories,
        acquisition: {
          date: finite(firstSpell.acquiredAt) ? isoDate(firstSpell.acquiredAt) : null, acquiredAt: finite(firstSpell.acquiredAt) ? firstSpell.acquiredAt : null,
          type: firstSpell.acquisitionType || 'unknown', owner: firstSpell.owner != null ? String(firstSpell.owner) : null, ownerName: firstSpell.ownerName || ownerName(firstSpell.owner),
          viaDraft: firstSpell.viaDraft || null, quote: acquisitionQuote
        },
        currentQuote, acquisitionQuote,
        holdingGains, holdingGainsComplete, currentHoldingChange, currentHoldingChangePct,
        convertedToPlayerId: asset.convertedToPlayerId ?? null, convertedToPlayerName, convertedAt: finite(asset.convertedAt) ? isoDate(asset.convertedAt) : null,
        unresolvedRight, unresolved: unresolvedRight ? { key: assetKey, ownerHandle: asset.currentOwner != null ? String(asset.currentOwner) : null, ownerName: asset.currentOwnerName || ownerName(asset.currentOwner), status: asset.currentStatus || 'unresolved-pick', converted: false, quote: currentQuote } : null,
        descendants: { count: finite(descendants?.count) ? descendants.count : (descendants?.assetKeys || []).length, assetKeys: Array.isArray(descendants?.assetKeys) ? descendants.assetKeys : [], spellIds: Array.isArray(descendants?.spellIds) ? descendants.spellIds : [], totalCurrentValue: finite(descendants?.totalCurrentValue) ? descendants.totalCurrentValue : null, complete: descendants?.complete === true, partial: descendants?.partial === true, pricedCount: descendants?.pricedCount ?? null, unpricedCount: descendants?.unpricedCount ?? null },
        production, verification, returnScope, componentId: comp?.componentId || null,
        investment, assetComponents, ownershipSpells
      });
    }
    const managers = [...managerHandles].map(handle => {
      const assetsFor = assets.filter(a => (a.managers || []).includes(handle));
      const ownedCurrent = assetsFor.filter(a => a.currentOwner === handle && (a.isOpen || a.unresolvedRight));
      const spellsFor = assetsFor.reduce((n, a) => n + a.ownershipSpells.filter(s => s.owner === handle).length, 0);
      const cats = {};
      for (const a of assetsFor) for (const c of a.categories) if (!['verified', 'approximate'].includes(c)) cats[c] = (cats[c] || 0) + 1;
      const comps = ((ledger.byOwner && ledger.byOwner.get(handle)) || []).filter(Boolean);
      const verifiedComps = comps.filter(c => c.verified === true).length;
      const unresolvedKeys = new Set();
      for (const a of assetsFor) if (a.unresolvedRight) unresolvedKeys.add(a.assetKey);
      for (const u of (model.franchises?.[handle]?.unresolvedFutureInvestments || [])) unresolvedKeys.add(String(u.assetKey || u.spellId || u.name || ''));
      return {
        handle: String(handle), name: ownerName(handle) || 'Team ' + handle,
        assetCount: assetsFor.length, currentAssetCount: ownedCurrent.length, playerCount: assetsFor.filter(a => a.type === 'player').length, pickCount: assetsFor.filter(a => a.type === 'pick').length,
        spellCount: spellsFor, categoryCounts: cats, unresolvedCount: unresolvedKeys.size,
        verifiedComponents: verifiedComps, approximateComponents: comps.length - verifiedComps,
        observedPeriodComponents: comps.filter(c => c.returnScope === 'observed-period').length,
        completeLifetimeComponents: comps.filter(c => c.returnScope === 'complete-lifetime').length,
        currentAssetKeys: ownedCurrent.map(a => a.assetKey), categoryLabels: Object.keys(cats).sort()
      };
    }).sort((a, b) => String(a.name).localeCompare(String(b.name)) || a.handle.localeCompare(b.handle));
    const categoryCounts = {};
    for (const key of LIFECYCLE_CATEGORY_ORDER) categoryCounts[key] = assets.filter(a => a.categories.includes(key)).length;
    const counts = {
      managers: managers.length, assets: assets.length, players: assets.filter(a => a.type === 'player').length, picks: assets.filter(a => a.type === 'pick').length,
      spells: assets.reduce((n, a) => n + a.ownershipSpells.length, 0),
      unresolvedRights: assets.filter(a => a.unresolvedRight).length,
      verifiedAssets: assets.filter(a => a.verification === 'verified').length,
      approximateAssets: assets.filter(a => a.verification === 'approximate').length,
      verifiedComponents: components.filter(c => c && c.verified === true).length,
      approximateComponents: components.filter(c => c && c.verified !== true).length,
      observedPeriodComponents: components.filter(c => c && c.returnScope === 'observed-period').length,
      completeLifetimeComponents: components.filter(c => c && c.returnScope === 'complete-lifetime').length,
      categoryCounts, coverage: { assets: assets.length, managers: managers.length }
    };
    return { status: 'ok', leagueId: model.leagueId || null, leagueName: model.leagueName || null, currentSeason: model.currentSeason ?? null, asOf: finite(model.asOf) ? model.asOf : null, managers, assets, counts, categories: LIFECYCLE_CATEGORY_ORDER.map(key => ({ key, label: LIFECYCLE_CATEGORY_LABELS[key], count: categoryCounts[key] || 0 })) };
  }

  function filterLifecycleCatalog(catalog, filters = {}) {
    if (!catalog || catalog.status !== 'ok') return [];
    const handle = filters.handle != null && String(filters.handle) !== '' && String(filters.handle) !== '__all' ? String(filters.handle) : '';
    const type = filters.type === 'player' || filters.type === 'pick' ? filters.type : '';
    const category = filters.category && LIFECYCLE_CATEGORY_LABELS[filters.category] ? String(filters.category) : '';
    const q = filters.query != null ? String(filters.query).trim().toLowerCase() : '';
    return (catalog.assets || []).filter(a => {
      if (handle && !(a.managers || []).includes(handle)) return false;
      if (type && a.type !== type) return false;
      if (category && !(a.categories || []).includes(category)) return false;
      if (q) {
        const hay = [a.name, a.assetKey, a.type, a.currentStatus, a.currentOwnerName, a.acquisition?.type, a.verification, a.returnScope, ...(a.managers || []), ...(a.categories || []).map(lifecycleCategoryLabel), ...(a.ownershipSpells || []).map(s => [s.ownerName, s.acquisitionType, s.dispositionType].filter(Boolean).join(' '))].filter(Boolean).join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function lifecycleAssetDetailHtml(modelInput, assetKey, opts = {}) {
    const model = resolveModel(modelInput, opts);
    if (!model || model.schema !== SCHEMA) return '<p class="text-[12px] text-zinc-400" data-lifecycle-asset-detail="unavailable">Asset lifecycle detail is unavailable: no live lifecycle model was supplied. Unknown values are never shown as zero.</p>';
    const key = String(assetKey || '');
    const catalog = opts.catalog || lifecycleCatalog(model);
    const entry = opts.entry || (catalog.assets || []).find(a => a.assetKey === key) || null;
    if (!entry) return `<p class="text-[12px] text-zinc-400" data-lifecycle-asset-detail="missing">Asset ${esc(key || '—')} is not present in this live lifecycle model. Unknown values are never shown as zero.</p>`;
    const compId = entry.currentSpellId || entry.lastSpellId;
    const rawComp = compId && model.__investmentLedger?.bySpell?.get(compId) || null;
    const inv = rawComp ? lifecycleComponentSummary(rawComp) : entry.investment;
    const badge = entry.verification === 'verified' ? branchBadge('verified') : entry.verification === 'approximate' ? branchBadge('approximate') : branchBadge('component-unavailable');
    const metric = (label, value) => `<div class="min-w-0"><div class="text-[10px] text-zinc-500">${esc(label)}</div><div class="text-[12px] text-zinc-100" style="overflow-wrap:anywhere">${value}</div></div>`;
    const numText = (v, signedValue = false) => finite(v) ? (signedValue ? signed(v) : fmt(v)) : '—';
    const spellRows = entry.ownershipSpells.map(sp => {
      const prod = lifecycleProductionText(sp.productionSummary || sp.production);
      const hold = finite(sp.holdingChange) ? signed(sp.holdingChange) + (finite(sp.holdingChangePct) ? ' (' + pct(sp.holdingChangePct) + ')' : '') : '—';
      const compBadge = sp.componentVerified === true ? branchBadge('verified') : sp.componentVerified === false ? branchBadge('approximate') : branchBadge('component-unavailable');
      return `<li class="py-1.5 border-t border-white/5 first:border-t-0" data-ownership-spell="${esc(String(sp.spellId))}"><div class="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-[11px]"><span class="text-zinc-100 font-medium">${esc(sp.acquisitionDate || 'date unavailable')}</span><span class="text-zinc-300">${esc(sp.ownerName || 'Unknown team')}</span><span class="text-[10px] text-zinc-500">${esc(branchTypeLabel(sp.acquisitionType))}${sp.isReacquisitionSpell ? ' · reacquisition' : ''}${sp.provenanceIncomplete ? ' · provenance incomplete' : ''}</span>${compBadge}</div><div class="text-[10px] text-zinc-400 mt-0.5 break-words">Acquired ${branchQuoteHtml(sp.acquisitionQuote, '— (unavailable)')}${sp.status === 'closed' ? ' → ' + esc(sp.departureDate || 'date unavailable') + ' ' + esc(branchTypeLabel(sp.dispositionType || 'closed')) + (sp.dispositionToName ? ' to ' + esc(sp.dispositionToName) : '') + ' · ' + branchQuoteHtml(sp.dispositionQuote, '— (unavailable)') : ' · current ' + branchQuoteHtml(sp.currentQuote, '— (unavailable)')} · holding change ${esc(hold)} · ${esc(prod)}</div></li>`;
    }).join('');
    const descNames = (entry.descendants?.assetKeys || []).map(k => model.assets?.[k]?.name || k);
    const descValue = finite(entry.descendants?.totalCurrentValue) ? fmt(entry.descendants.totalCurrentValue) : (entry.descendants?.partial ? 'incomplete (unpriced branches)' : '— (unavailable)');
    const invHtml = inv ? `<div class="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2" data-component-accounting="${esc(inv.componentId || '')}">
      ${metric('Component verification', inv.verified ? branchBadge('verified') : branchBadge('approximate'))}
      ${metric('Return scope', esc(lifecycleReturnScopeLabel(inv.returnScope)))}
      ${metric('Observed from', esc(inv.observedFrom || '—'))}
      ${metric('Original capital introduced', numText(inv.originalCapitalIntroduced))}
      ${metric('Additional capital in connected packages', numText(inv.additionalCapitalIntroduced))}
      ${metric('Waiver acquisitions (in capital above)', numText(inv.waiverAcquisitions))}
      ${metric('Holding-period appreciation', numText(inv.holdingPeriodAppreciation, true))}
      ${metric('Trade execution gain / loss', numText(inv.tradeExecutionGainsLosses, true))}
      ${metric('Draft conversion impact', numText(inv.draftConversionImpact, true))}
      ${metric('Release write-offs', numText(inv.releaseWriteOffs, true))}
      ${metric('Current verified descendants', numText(inv.currentDescendantValue))}
      ${metric('Observed-period nominal return', inv.observedPeriodNominalReturn == null ? '—' : signed(inv.observedPeriodNominalReturn) + (finite(inv.observedPeriodReturnPct) ? ' · ' + pct(inv.observedPeriodReturnPct) : ''))}
      ${metric('Lifetime nominal return', inv.lifetimeNominalReturn == null ? '— · withheld' : signed(inv.lifetimeNominalReturn) + (finite(inv.lifetimeNominalReturnPct) ? ' · ' + pct(inv.lifetimeNominalReturnPct) : ''))}
      ${metric('Reconciliation residual', inv.residual == null ? '—' : signed(inv.residual, 2) + (inv.reconciled ? ' · reconciled' : ' · incomplete'))}
    </div>
    <p class="text-[10px] text-zinc-500 mt-1.5">Component ${esc(inv.componentId || 'unknown')} · ${esc(String(inv.rootCount ?? '—'))} root(s) · ${esc(String(inv.spellCount ?? '—'))} spell(s). Complete-lifetime return and percentage are withheld for observed-period components (an original-own pick has no dated acquisition opening). Approximate components are excluded from verified totals and never added to verified values; unpriced marks stay unavailable. Reacquisitions use asset continuity only and stay in separate components.</p>` : `<p class="text-[11px] text-zinc-400 mt-2" data-component-accounting="unavailable">Investment component accounting is unavailable for this asset. Unknown capital or value is never shown as zero.</p>`;
    const otherComps = (entry.assetComponents || []).length > 1 ? `<details class="mt-2 text-[11px]"><summary class="cursor-pointer text-zinc-300">All components for this asset · ${esc(String((entry.assetComponents || []).length))} (reacquisitions stay separate)</summary><ul class="mt-1">${entry.assetComponents.map(c => `<li class="py-0.5 border-t border-white/5 first:border-t-0">${esc(c.componentId || 'component')} · ${esc(lifecycleReturnScopeLabel(c.returnScope))} · ${c.verified ? 'verified' : 'approximate'} · current descendants ${finite(c.currentDescendantValue) ? fmt(c.currentDescendantValue) : '— (unavailable)'}</li>`).join('')}</ul></details>` : '';
    return `<article class="mt-3 rounded-xl border border-white/10 p-3 min-w-0" data-lifecycle-asset-detail="${esc(entry.assetKey)}" data-verification="${esc(entry.verification)}" data-return-scope="${esc(entry.returnScope || 'unavailable')}">
      <div class="flex flex-wrap items-baseline justify-between gap-2"><h4 class="text-[14px] font-semibold text-zinc-100 break-words">${esc(entry.name)} <span class="text-[11px] font-normal text-zinc-500">${esc(entry.assetKey)}</span></h4><span class="flex flex-wrap gap-1 items-center">${badge}<span class="text-[10px] text-zinc-500">${esc(lifecycleReturnScopeLabel(entry.returnScope))}</span></span></div>
      <p class="text-[11px] text-zinc-400 mt-1">${esc(String(entry.type === 'pick' ? 'Draft pick' : 'Player'))} · current ${esc(entry.currentOwnerName || 'no current owner')} · status ${esc(String(entry.currentStatus || 'unknown'))}${entry.convertedToPlayerId != null ? ' · converted to ' + esc(entry.convertedToPlayerName || ('player ' + entry.convertedToPlayerId)) : ''}${entry.unresolvedRight ? ' · unresolved right' : ''}</p>
      <p class="text-[11px] text-zinc-400 mt-1">Categories: ${entry.categories.length ? entry.categories.map(c => `<span class="inline-block rounded border border-white/10 px-1.5 py-0.5 text-[10px] text-zinc-300 mr-1 mb-0.5" data-category="${esc(c)}">${esc(lifecycleCategoryLabel(c))}</span>`).join('') : '<span class="text-zinc-500">none</span>'}</p>
      <div class="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2">
        ${metric('Acquisition date', esc(entry.acquisition.date || 'unavailable'))}
        ${metric('Acquisition route', esc(branchTypeLabel(entry.acquisition.type)))}
        ${metric('Acquisition quote', branchQuoteHtml(entry.acquisition.quote, '— (unavailable)'))}
        ${metric('Current value', branchQuoteHtml(entry.currentQuote, '— (unavailable)'))}
        ${metric('Current holding change', finite(entry.currentHoldingChange) ? esc(signed(entry.currentHoldingChange) + (finite(entry.currentHoldingChangePct) ? ' (' + pct(entry.currentHoldingChangePct) + ')' : '')) : esc(finite(entry.holdingGains) ? signed(entry.holdingGains) + ' observed total' : '—'))}
        ${metric('Ownership production', esc(lifecycleProductionText(entry.production)))}
        ${metric('Current descendants', esc(String(entry.descendants.count)) + ' · union value ' + esc(descValue))}
        ${metric('Descendant assets', descNames.length ? esc(descNames.slice(0, 6).join(', ') + (descNames.length > 6 ? `, +${descNames.length - 6} more` : '')) : '—')}
        ${metric('Spells / owners', esc(String(entry.ownershipSpells.length)) + ' · ' + esc(String(entry.managers.length)) + ' manager(s)')}
      </div>
      ${entry.unresolvedRight ? `<p class="text-[11px] text-amber-300 mt-2">Unresolved right: ownership or conversion is not settled. It is not counted as a current player value. ${branchQuoteHtml(entry.currentQuote, '— (unpriced / unavailable)')}</p>` : ''}
      <h5 class="text-[12px] font-semibold text-zinc-100 mt-3">Ownership spells · ${esc(String(entry.ownershipSpells.length))}</h5>
      <ul class="mt-1">${spellRows}</ul>
      <h5 class="text-[12px] font-semibold text-zinc-100 mt-3">Investment component accounting</h5>
      ${invHtml}${otherComps}
      <div class="mt-2 flex flex-wrap items-center gap-2">
        ${compId ? `<button type="button" class="vault-btn vault-btn-muted text-[11px]" data-inspect-spell="${esc(compId)}" onclick="AssetLifecycle.openInspector(window._assetLifecycleModel, this.getAttribute('data-inspect-spell'))">Open full spell inspector</button>` : ''}
        <span class="text-[10px] text-zinc-500">Observed-period accounting covers loaded events and dated marks only; complete-lifetime return is withheld where an opening mark is unobserved.</span>
      </div>
    </article>`;
  }

  function renderLifecycleExplorerHtml(modelInput, opts = {}) {
    const model = resolveModel(modelInput, opts);
    if (!model || model.schema !== SCHEMA) {
      return `<section class="mt-3 rounded-xl border border-white/10 p-3 text-[12px] text-zinc-400" data-lifecycle-explorer="unavailable" role="status"><h3 class="text-[14px] font-semibold text-zinc-100">Universal asset lifecycle</h3><p class="mt-1">The live lifecycle model is unavailable, so no universal asset directory can be shown. Unknown values are never shown as zero.</p></section>`;
    }
    const catalog = opts.catalog || lifecycleCatalog(model);
    if (!catalog || catalog.status !== 'ok') {
      return `<section class="mt-3 rounded-xl border border-white/10 p-3 text-[12px] text-zinc-400" data-lifecycle-explorer="unavailable" role="status"><h3 class="text-[14px] font-semibold text-zinc-100">Universal asset lifecycle</h3><p class="mt-1">No available lifecycle assets could be resolved from the live model. Unknown values are never shown as zero.</p></section>`;
    }
    const raw = opts.filters || {};
    const validHandle = raw.handle != null && String(raw.handle) !== '__all' && catalog.managers.some(m => m.handle === String(raw.handle)) ? String(raw.handle) : '';
    const filters = {
      handle: validHandle,
      type: raw.type === 'player' || raw.type === 'pick' ? raw.type : '',
      category: raw.category && LIFECYCLE_CATEGORY_LABELS[raw.category] ? String(raw.category) : '',
      query: raw.query != null ? String(raw.query) : '',
      focus: raw.focus != null ? String(raw.focus) : (raw.focusAssetKey != null ? String(raw.focusAssetKey) : '')
    };
    const focusEntry = filters.focus ? (catalog.assets.find(a => a.assetKey === filters.focus) || null) : null;
    if (!focusEntry) filters.focus = '';
    const matching = filterLifecycleCatalog(catalog, { handle: filters.handle, type: filters.type, category: filters.category, query: filters.query });
    const option = (value, label, selected) => `<option value="${esc(String(value))}"${selected ? ' selected' : ''}>${esc(String(label))}</option>`;
    const handleOptions = option('', 'All managers (' + catalog.managers.length + ')', !filters.handle) +
      catalog.managers.map(m => option(m.handle, m.name + ' · ' + m.currentAssetCount + ' current / ' + m.assetCount + ' total', filters.handle === m.handle)).join('');
    const typeOptions = option('', 'All asset types', !filters.type) + option('player', 'Players (' + catalog.counts.players + ')', filters.type === 'player') + option('pick', 'Draft picks (' + catalog.counts.picks + ')', filters.type === 'pick');
    const categoryOptions = option('', 'All lifecycle categories', !filters.category) + catalog.categories.map(c => option(c.key, c.label + ' (' + c.count + ')', filters.category === c.key)).join('');
    const focusList = matching.slice();
    if (focusEntry && !focusList.some(a => a.assetKey === focusEntry.assetKey)) focusList.unshift(focusEntry);
    const focusOptions = option('', 'No focus · league-wide / manager view', !filters.focus) + focusList.map(a => option(a.assetKey, a.name + ' · ' + a.type + ' · ' + (a.currentOwnerName || a.currentStatus || 'unknown'), filters.focus === a.assetKey)).join('');
    const managerSelected = filters.handle ? catalog.managers.find(m => m.handle === filters.handle) : null;
    let focusHtml = '';
    if (focusEntry) {
      focusHtml = `<div data-lifecycle-focus="asset" data-focus-key="${esc(focusEntry.assetKey)}">${lifecycleAssetDetailHtml(model, focusEntry.assetKey, { entry: focusEntry, catalog })}${renderBranchingHtml(model, { focusAssetKey: focusEntry.assetKey, embedded: false, title: 'Branching family · ' + focusEntry.name })}</div>`;
    } else if (filters.handle) {
      focusHtml = `<div data-lifecycle-focus="manager" data-focus-handle="${esc(filters.handle)}">${renderManagerLifecycleHtml(model, filters.handle, { open: false, embeddedBranching: false })}${renderBranchingHtml(model, { handle: filters.handle, assetLimit: 'all', packageLimit: 'all', embedded: false, title: 'All branches · ' + (managerSelected?.name || 'manager') })}</div>`;
    } else {
      focusHtml = `<div data-lifecycle-focus="league"><p class="text-[12px] text-zinc-400 mt-2">League-wide sample. Choose a manager or an asset above to focus its complete connected family; the directory below lists every available asset.</p>${renderBranchingHtml(model, { assetLimit: opts.assetLimit || 12, packageLimit: opts.packageLimit || 12, embedded: false, title: 'League-wide lifecycle sample' })}</div>`;
    }
    const directoryAssets = opts.directoryLimit && Number.isInteger(opts.directoryLimit) ? matching.slice(0, opts.directoryLimit) : matching;
    const row = a => {
      const spellId = a.currentSpellId || a.lastSpellId;
      const badge = a.verification === 'verified' ? branchBadge('verified') : a.verification === 'approximate' ? branchBadge('approximate') : branchBadge('component-unavailable');
      const cats = a.categories.filter(c => !['verified', 'approximate'].includes(c)).map(c => `<span class="inline-block rounded border border-white/10 px-1.5 py-0.5 text-[10px] text-zinc-300 mr-1 mb-0.5" data-category="${esc(c)}">${esc(lifecycleCategoryLabel(c))}</span>`).join('');
      const owned = a.currentOwnerName || (a.currentStatus === 'converted' ? 'Converted pick' : 'No current owner');
      const currentVal = a.type === 'pick' && a.convertedToPlayerId != null ? `converted${a.convertedToPlayerName ? ' → ' + esc(a.convertedToPlayerName) : ''}` : branchQuoteHtml(a.currentQuote, '— (unavailable)');
      const hold = finite(a.currentHoldingChange) ? signed(a.currentHoldingChange) + (finite(a.currentHoldingChangePct) ? ' (' + pct(a.currentHoldingChangePct) + ')' : '') : (finite(a.holdingGains) ? signed(a.holdingGains) + ' observed total' : '—');
      const desc = `${a.descendants.count} descendant${a.descendants.count === 1 ? '' : 's'}` + (finite(a.descendants.totalCurrentValue) ? ' · ' + fmt(a.descendants.totalCurrentValue) : (a.descendants.partial ? ' · value incomplete' : ''));
      return `<article class="rounded-lg border border-white/10 p-2.5 min-w-0" data-lifecycle-asset-row="${esc(a.assetKey)}" data-asset-key="${esc(a.assetKey)}" data-owner="${esc(a.currentOwner || '')}" data-managers="${esc(a.managers.join(' '))}" data-asset-type="${esc(a.type)}" data-categories="${esc(a.categories.join(' '))}" data-verification="${esc(a.verification)}" data-return-scope="${esc(a.returnScope || 'unavailable')}">
        <div class="flex flex-wrap items-baseline justify-between gap-2"><div class="min-w-0"><div class="text-[12px] font-semibold text-zinc-100 break-words">${esc(a.name)} <span class="text-[10px] font-normal text-zinc-500">${esc(a.assetKey)}</span></div><div class="text-[10px] text-zinc-400">${esc(owned)} · ${esc(String(a.currentStatus || 'unknown'))}${a.acquisition.date ? ' · acquired ' + esc(a.acquisition.date) : ' · acquisition date unavailable'} · ${esc(branchTypeLabel(a.acquisition.type))}</div></div><div class="flex flex-wrap items-center gap-1">${badge}<span class="text-[10px] text-zinc-500">${esc(lifecycleReturnScopeLabel(a.returnScope))}</span></div></div>
        <div class="text-[10px] text-zinc-400 mt-1 break-words">Current ${currentVal} · acquisition ${branchQuoteHtml(a.acquisitionQuote, '— (unavailable)')} · holding change ${esc(hold)} · ${esc(lifecycleProductionText(a.production))} · ${esc(desc)}</div>
        <div class="mt-1">${cats || '<span class="text-[10px] text-zinc-500">No lifecycle category</span>'}</div>
        <div class="mt-1.5 flex flex-wrap gap-1.5">
          ${spellId ? `<button type="button" class="vault-btn vault-btn-muted text-[10px]" data-inspect-spell="${esc(spellId)}" onclick="AssetLifecycle.openInspector(window._assetLifecycleModel, this.getAttribute('data-inspect-spell'))">Inspect spells</button>` : ''}
          <button type="button" class="vault-btn vault-btn-muted text-[10px]" data-focus-key="${esc(a.assetKey)}" onclick="window.VaultLifecycleExplorer&&VaultLifecycleExplorer.focusAsset(this.getAttribute('data-focus-key'))">Focus family</button>
        </div>
      </article>`;
    };
    const directoryHtml = directoryAssets.length ? directoryAssets.map(row).join('') : '<p class="text-[12px] text-zinc-400" data-lifecycle-empty="1">No assets match these filters. Clear or change the filters to inspect every available asset; unknown values are never shown as zero.</p>';
    const filtersHtml = `<div class="mt-3 rounded-xl border border-white/10 p-3 min-w-0" data-lifecycle-filters="1">
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
        <label class="text-[11px] text-zinc-400 flex flex-col gap-1">Manager<select class="vault-input text-[12px]" data-lifecycle-filter="handle" aria-label="Filter lifecycle assets by manager" onchange="window.VaultLifecycleExplorer&&VaultLifecycleExplorer.refresh()">${handleOptions}</select></label>
        <label class="text-[11px] text-zinc-400 flex flex-col gap-1">Asset type<select class="vault-input text-[12px]" data-lifecycle-filter="type" aria-label="Filter lifecycle assets by type" onchange="window.VaultLifecycleExplorer&&VaultLifecycleExplorer.refresh()">${typeOptions}</select></label>
        <label class="text-[11px] text-zinc-400 flex flex-col gap-1">Category<select class="vault-input text-[12px]" data-lifecycle-filter="category" aria-label="Filter lifecycle assets by category" onchange="window.VaultLifecycleExplorer&&VaultLifecycleExplorer.refresh()">${categoryOptions}</select></label>
        <label class="text-[11px] text-zinc-400 flex flex-col gap-1">Focus asset<select class="vault-input text-[12px]" data-lifecycle-filter="focus" aria-label="Focus lifecycle explorer on an asset" onchange="window.VaultLifecycleExplorer&&VaultLifecycleExplorer.focusAsset(this.value)">${focusOptions}</select></label>
        <label class="text-[11px] text-zinc-400 flex flex-col gap-1">Search<input type="search" class="vault-input text-[12px]" data-lifecycle-filter="query" aria-label="Search lifecycle assets" placeholder="Player, pick, manager, route" value="${esc(filters.query)}" oninput="window.VaultLifecycleExplorer&&VaultLifecycleExplorer.onQueryInput(this.value)" autocomplete="off"></label>
      </div>
      <div class="mt-2 flex flex-wrap items-center justify-between gap-2"><span class="text-[11px] text-zinc-400" data-lifecycle-visible-count="${matching.length}" role="status">Showing ${matching.length} of ${catalog.assets.length} assets · ${catalog.managers.length} managers</span><button type="button" class="vault-btn vault-btn-muted text-[11px]" onclick="window.VaultLifecycleExplorer&&VaultLifecycleExplorer.reset()">Reset filters</button></div>
    </div>`;
    return `<section class="mt-3 rounded-xl border border-white/10 p-3 min-w-0" data-lifecycle-explorer="1" data-explorer-managers="${catalog.managers.length}" data-explorer-assets="${catalog.assets.length}" data-explorer-visible="${matching.length}" data-explorer-focus="${esc(filters.focus || filters.handle || 'league')}" aria-label="Universal asset lifecycle explorer">
      <div class="flex flex-wrap items-baseline justify-between gap-2"><h3 class="text-[15px] font-semibold text-zinc-100">Universal asset lifecycle · every manager and asset</h3><span class="text-[10px] text-zinc-500">${esc(catalog.leagueName || 'Live league')}${catalog.leagueId ? ' · ' + esc(String(catalog.leagueId)) : ''}${catalog.asOf ? ' · as of ' + esc(isoDate(catalog.asOf)) : ''}</span></div>
      <p class="text-[12px] text-zinc-400 mt-1">Live lifecycle model for all ${catalog.managers.length} managers: ${catalog.counts.assets} assets, ${catalog.counts.players} players, ${catalog.counts.picks} draft picks, ${catalog.counts.spells} ownership spells. Covers drafted players, traded players, future and converted picks, waiver/free-agent additions, reacquisitions and multi-trade chains with dated marks, ownership production, holding changes, additional capital, trade execution, releases and current descendants. Branching and converging families use shared packages without inventing asset-to-asset pairings.</p>
      <p class="mt-2 flex flex-wrap items-center gap-1.5 text-[10px] text-zinc-500" data-explorer-summary="1"><span>${catalog.managers.length} managers</span> · <span>${catalog.counts.assets} assets</span> · <span>${catalog.counts.picks} picks</span> · <span>${catalog.counts.unresolvedRights} unresolved right(s)</span> · <span>${catalog.counts.verifiedComponents} verified / ${catalog.counts.approximateComponents} approximate components</span> · <span>${catalog.counts.completeLifetimeComponents} complete-lifetime / ${catalog.counts.observedPeriodComponents} observed-period component(s)</span></p>
      ${filtersHtml}
      ${focusHtml}
      <div class="mt-4" data-lifecycle-directory="1" data-directory-total="${matching.length}"><div class="flex flex-wrap items-baseline justify-between gap-2"><h4 class="text-[13px] font-semibold text-zinc-100">Asset directory · every available asset matching filters</h4><span class="text-[10px] text-zinc-500">${directoryAssets.length} shown of ${matching.length} matching · every row opens its spells and family</span></div><div class="grid grid-cols-1 md:grid-cols-2 gap-2 mt-2" style="max-height:32rem;overflow:auto;overscroll-behavior:contain" role="region" aria-label="All matching lifecycle assets">${directoryHtml}</div></div>
      <p class="text-[10px] text-zinc-500 mt-2">Dated marks come from the existing Vault price history and freshness rules; missing, stale or unpriced marks are displayed as unavailable, never zero. Verified components require dated marks and verified custody; approximate components stay excluded from verified totals. Complete-lifetime return is withheld where an original-own pick has no dated acquisition opening; observed-period accounting starts at the first dated mark. Inheritance and mid-season manager changes use the loaded ownership evidence. Select an asset row or Focus family to inspect branching, convergence, reacquisition, pick conversion and current descendants.</p>
    </section>`;
  }

  return {
    SCHEMA, INPUT_SCHEMA, HORIZONS,
    buildLifecycle, buildCached, createLifecycleCache, cacheKeyFor, lifecycleRevision, setActiveModel,
    forwardTree, backwardTree, currentDescendantSpells, relatedSpells, getSpellById, tradeTimingReport,
    investmentLedgerFor, investmentComponentForSpell,
    renderManagerLifecycleHtml, renderTradeLifecycleHtml, renderDraftLifecycleHtml, renderInspectorHtml,
    renderBranchingHtml, renderManagerBranchingHtml, buildBranchGraph,
    lifecycleCatalog, filterLifecycleCatalog, lifecycleAssetDetailHtml, renderLifecycleExplorerHtml,
    LIFECYCLE_CATEGORY_LABELS,
    openInspector, closeInspector,
    _internal: { classifyQuote, marketChangeOf, horizonRow, normalizeExistingTiming, HORIZONS, esc }
  };
});
