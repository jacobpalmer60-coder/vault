/* Vault 5.0 hypothetical commissioner transition workspace connector.
 * Pure state -> transitionPlan request builder and explicit auction rule checks.
 * No league or Sleeper writes. Missing rules and assignments are never inferred.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CommissionerTransition = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  // Unknown stays unknown: only a finite number or a non-empty numeric string
  // counts. null, undefined, booleans, arrays and empty strings become null
  // (never 0); a real 0 or '0' stays 0.
  const num = x => {
    if (typeof x === 'number') return Number.isFinite(x) ? x : null;
    if (typeof x === 'string' && x.trim() !== '') { const n = +x; return Number.isFinite(n) ? n : null; }
    return null;
  };
  const text = x => x == null ? '' : String(x).trim();
  const finiteNonNeg = x => typeof x === 'number' && Number.isFinite(x) && x >= 0;

  function emptyState() {
    return {
      dissolve: [], vacant: [], replacements: [], idChanges: [], expansion: [],
      rookies: [], assignments: {}, pickTreatment: {},
      method: 'allocation',
      auction: { budget: 200, minBid: 0, order: '', rounds: 4, style: 'snake', showBoard: true }
    };
  }

  function cloneState(state) {
    const s = state || {};
    return {
      dissolve: [...(s.dissolve || [])].map(String),
      vacant: [...(s.vacant || [])].map(String),
      replacements: (s.replacements || []).map(r => ({ ...r })),
      idChanges: (s.idChanges || []).map(r => ({ ...r })),
      expansion: (s.expansion || []).map(r => ({ ...r })),
      rookies: (s.rookies || []).map(r => ({ ...r })),
      assignments: Object.fromEntries(Object.entries(s.assignments || {}).map(([k, v]) => [k, { ...(v || {}) }])),
      pickTreatment: Object.fromEntries(Object.entries(s.pickTreatment || {}).map(([k, v]) => [k, { ...(v || {}) }])),
      method: s.method === 'auction' ? 'auction' : 'allocation',
      auction: {
        budget: s.auction?.budget ?? 200,
        minBid: s.auction?.minBid ?? 0,
        order: s.auction?.order ?? '',
        rounds: s.auction?.rounds ?? 4,
        style: s.auction?.style === 'linear' ? 'linear' : 'snake',
        showBoard: s.auction?.showBoard !== false
      }
    };
  }

  function serializeState(state) {
    return JSON.stringify({ schema: 'vault-transition-workspace-v1', state: cloneState(state) });
  }

  function parseState(raw) {
    try {
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      const body = parsed && parsed.schema === 'vault-transition-workspace-v1' ? parsed.state : parsed;
      if (!body || typeof body !== 'object') return { ok: false, error: 'Saved workspace is not a transition workspace.' };
      return { ok: true, state: cloneState(body) };
    } catch (e) {
      return { ok: false, error: 'Saved workspace could not be read as JSON.' };
    }
  }

  function teamId(t) { return text(t?.rosterId); }
  function assetKey(a) {
    if (!a) return null;
    if (a.type === 'pick') {
      if (a._key) return String(a._key);
      if (a.key) return String(a.key);
      const season = text(a.season), round = text(a.round), original = text(a.original);
      return season && round && original ? `pick:${season}-${round}-${original}` : null;
    }
    const id = a.playerId ?? a.id;
    return id != null && text(id) !== '' ? `player:${text(id)}` : null;
  }
  function basename(a) {
    if (a.type === 'pick') return `${a.season || '?'} R${a.round || '?'} · original ${a.original ?? '?'}`;
    return a.name || `Player ${a.id ?? '?'}`;
  }

  function recipientIds(baseline, state) {
    const dissolve = new Set((state.dissolve || []).map(String));
    const ids = (baseline.teams || []).map(teamId).filter(id => id && !dissolve.has(id));
    for (const exp of state.expansion || []) {
      const id = text(exp?.rosterId);
      if (id && !ids.includes(id)) ids.push(id);
    }
    return ids;
  }

  function dissolvedAssets(baseline, state) {
    const dissolve = new Set((state.dissolve || []).map(String));
    const out = [];
    for (const t of baseline.teams || []) {
      if (!dissolve.has(teamId(t))) continue;
      const rosterId = teamId(t);
      for (const p of t.plist || []) {
        const key = assetKey({ ...p, type: 'player' });
        if (key) out.push({ key, type: 'player', name: basename({ ...p, type: 'player' }), pos: p.pos || '', ownerRosterId: rosterId, value: num(p.value) });
      }
      for (const p of t.picks || []) {
        const key = assetKey({ ...p, type: 'pick' });
        if (key) out.push({ key, type: 'pick', name: basename({ ...p, type: 'pick' }), pos: 'PICK', ownerRosterId: rosterId, value: num(p.value) });
      }
    }
    return out;
  }

  // Future picks still owned by active franchises whose original franchise dissolves.
  // Picks physically in the dissolved pool are handled by dispersal assignments.
  function pickRightsAtRisk(baseline, state) {
    const dissolve = new Set((state.dissolve || []).map(String));
    const out = [];
    for (const t of baseline.teams || []) {
      if (dissolve.has(teamId(t))) continue;
      for (const p of t.picks || []) {
        if (!dissolve.has(text(p.original))) continue;
        const key = assetKey({ ...p, type: 'pick' });
        if (key) out.push({ key, name: basename({ ...p, type: 'pick' }), ownerRosterId: teamId(t), season: p.season, round: p.round, original: p.original });
      }
    }
    return out;
  }

  function auctionBudgets(recipientIdsList, budget) {
    const out = {};
    for (const id of recipientIdsList) out[String(id)] = budget;
    return out;
  }

  // Explicit rule validation for hypothetical auction dispersal. The engine
  // enforces per-recipient budgets; this connector additionally rejects unequal
  // initial budgets and bids below the configured minimum before submission.
  function validateAuctionRules({ recipientIds = [], budgets = null, minBid = 0, assignments = [] } = {}) {
    const errors = [];
    const ids = (recipientIds || []).map(String);
    if (new Set(ids).size !== ids.length || ids.some(id => !id)) errors.push({ code: 'invalid-recipient-set', message: 'Auction recipients must be unique, non-empty roster IDs.' });
    if (!finiteNonNeg(minBid)) errors.push({ code: 'invalid-min-bid', message: 'Minimum bid must be a non-negative number.' });
    if (budgets == null || typeof budgets !== 'object') {
      errors.push({ code: 'auction-budgets-missing', message: 'Auction dispersal needs explicit initial budgets for every recipient.' });
    } else {
      const values = ids.map(id => budgets[id] ?? budgets[String(id)]);
      if (values.some(v => !finiteNonNeg(v))) errors.push({ code: 'auction-budget-invalid', message: 'Every recipient needs an explicit non-negative initial budget.' });
      else if (values.length && values.some(v => v !== values[0])) errors.push({ code: 'auction-budgets-unequal', message: 'Initial auction budgets must be equal for all recipients.' });
      if (values.length && finiteNonNeg(minBid) && values[0] < minBid) errors.push({ code: 'auction-budget-below-min-bid', message: 'Initial budget cannot be below the minimum bid.' });
    }
    const spent = {};
    const seen = new Set();
    for (const a of assignments || []) {
      const key = text(a?.assetKey ?? a?.key), to = text(a?.toRosterId ?? a?.to);
      const price = num(a?.price ?? a?.bid);
      if (!key || !to) { errors.push({ code: 'invalid-assignment', message: 'Every assignment needs an asset and a recipient.' }); continue; }
      if (seen.has(key)) errors.push({ code: 'duplicate-asset-assignment', assetKey: key, message: 'Asset is assigned more than once.' });
      seen.add(key);
      if (!ids.includes(to)) errors.push({ code: 'invalid-recipient', assetKey: key, message: `Recipient ${to} is not an active remaining franchise.` });
      if (price == null) { errors.push({ code: 'price-missing', assetKey: key, message: 'Auction assignment needs an explicit price/bid.' }); continue; }
      if (price < 0) errors.push({ code: 'price-negative', assetKey: key, message: 'Auction price cannot be negative.' });
      if (finiteNonNeg(minBid) && price < minBid) errors.push({ code: 'below-min-bid', assetKey: key, message: `Bid ${price} is below the minimum bid ${minBid}.` });
      const b = budgets && finiteNonNeg(budgets[to] ?? budgets[String(to)]) ? budgets[to] ?? budgets[String(to)] : null;
      if (b != null) {
        spent[to] = (spent[to] || 0) + (Number.isFinite(price) ? price : 0);
        if (spent[to] > b) errors.push({ code: 'budget-exceeded', toRosterId: to, message: `Assigned prices exceed recipient ${to} budget.` });
      }
    }
    return { ok: errors.length === 0, errors, budgets: budgets ? { ...budgets } : null, spent };
  }

  function buildTransition(state, baseline) {
    const s = cloneState(state);
    const teams = baseline?.teams || [];
    const league = baseline?.league || {};
    const slots = baseline?.slots || (league.roster_positions || []).filter(x => !['BN', 'IR', 'TAXI'].includes(String(x)));
    const recipients = recipientIds({ teams }, s);
    const dissolved = dissolvedAssets({ teams }, s);
    const transition = {};

    const dissolve = s.dissolve.filter(id => teams.some(t => teamId(t) === id));
    if (dissolve.length) transition.contraction = { dissolveRosterIds: dissolve, toTeams: recipients.length };
    if (s.vacant.length) transition.vacantRosterIds = s.vacant.filter(Boolean);
    const replacements = s.replacements.filter(r => text(r?.rosterId) || text(r?.ownerId));
    if (replacements.length) transition.managerReplacements = replacements.map(r => {
      const out = { rosterId: text(r.rosterId), ownerId: text(r.ownerId) };
      if (text(r.effectiveDate)) out.effectiveDate = text(r.effectiveDate);
      if (text(r.effectiveSeason)) { const n = num(r.effectiveSeason); if (n != null) out.effectiveSeason = n; }
      if (text(r.coOwners)) out.coOwners = text(r.coOwners).split(',').map(x => x.trim()).filter(Boolean);
      return out;
    });
    const idChanges = s.idChanges.filter(r => text(r?.from) || text(r?.to));
    if (idChanges.length) transition.rosterIdChanges = idChanges.map(r => ({ fromRosterId: text(r.from), toRosterId: text(r.to) }));

    const expansion = s.expansion.filter(r => text(r?.rosterId) || text(r?.teamName) || text(r?.ownerId));
    if (expansion.length) transition.expansion = expansion.map(r => ({
      rosterId: text(r.rosterId), teamName: text(r.teamName) || undefined, ownerId: text(r.ownerId) || null, plist: [], picks: []
    }));

    const rookies = s.rookies.filter(r => text(r?.pickKey) || text(r?.name) || text(r?.id));
    if (rookies.length) transition.rookieDraftBeforeDispersal = rookies.map(r => {
      const player = { id: text(r.id) || undefined, name: text(r.name) || undefined, pos: text(r.pos) || undefined };
      const age = num(r.age); if (age != null) player.age = age;
      const value = num(r.value); if (value != null) player.value = value;
      const ppg = num(r.ppg); if (ppg != null) player.ppg = ppg;
      return { pickKey: text(r.pickKey), player };
    });

    const assignments = [];
    for (const a of dissolved) {
      const pick = s.assignments[a.key];
      if (!pick || !text(pick.to)) continue;
      const row = { assetKey: a.key, toRosterId: text(pick.to) };
      if (s.method === 'auction') {
        const p = num(pick.price);
        row.price = p == null ? null : p;
      } else if (text(pick.price) !== '' && num(pick.price) != null) {
        row.price = num(pick.price);
      }
      assignments.push(row);
    }
    const budgets = s.method === 'auction' ? auctionBudgets(recipients, num(s.auction.budget) ?? NaN) : null;
    const auctionPrecheck = s.method === 'auction'
      ? validateAuctionRules({ recipientIds: recipients, budgets, minBid: num(s.auction.minBid), assignments })
      : { ok: true, errors: [], budgets: null, spent: {} };

    if (dissolve.length) {
      const dispersal = { method: s.method === 'auction' ? 'auction' : 'allocation' };
      if (assignments.length) dispersal.assignments = assignments;
      if (s.method === 'auction') {
        dispersal.auction = true;
        dispersal.minBid = num(s.auction.minBid);
        dispersal.budgets = budgets;
      }
      if (s.auction.showBoard) {
        const order = text(s.auction.order) ? text(s.auction.order).split(',').map(x => x.trim()).filter(Boolean) : recipients;
        if (order.length) {
          dispersal.order = order;
          const rounds = num(s.auction.rounds);
          if (rounds != null && rounds > 0) dispersal.rounds = Math.floor(rounds);
          dispersal.style = s.auction.style === 'linear' ? 'linear' : 'snake';
        }
      }
      transition.dispersal = dispersal;
    }

    const pickAssignments = {}, voidKeys = [];
    for (const [key, action] of Object.entries(s.pickTreatment || {})) {
      if (action?.mode === 'void') voidKeys.push(key);
      else if (action?.mode === 'assign' && text(action.to)) pickAssignments[key] = text(action.to);
    }
    if (voidKeys.length || Object.keys(pickAssignments).length) {
      const pickTreatment = {};
      if (Object.keys(pickAssignments).length) pickTreatment.assignments = pickAssignments;
      if (voidKeys.length) { pickTreatment.mode = 'void'; pickTreatment.pickKeys = voidKeys; }
      transition.pickTreatment = pickTreatment;
    }

    return {
      input: { teams, slots, league, transition },
      recipients,
      dissolvedAssets: dissolved,
      pickRightsAtRisk: pickRightsAtRisk({ teams }, s),
      auctionPrecheck,
      transition
    };
  }

  function summarize(baseline, state, result) {
    const s = cloneState(state);
    const recipients = recipientIds(baseline, s);
    const budgets = s.method === 'auction' ? auctionBudgets(recipients, num(s.auction.budget) ?? NaN) : null;
    const used = result?.dispersal?.budgetsUsed || {};
    const budgetRows = recipients.map(id => {
      const b = budgets ? budgets[id] : null;
      const spent = num(used[id]) ?? 0;
      return { rosterId: id, budget: b, spent, remaining: b == null ? null : b - spent };
    });
    return {
      schemaVersion: result?.schemaVersion || null,
      status: result?.status || 'unavailable',
      readyForHypotheticalExecution: result?.readyForHypotheticalExecution === true,
      structurallyValid: result?.structurallyValid === true,
      beforeTeamCount: result?.beforeTeamCount ?? null,
      afterTeamCount: result?.afterTeamCount ?? null,
      conservation: result?.validation?.conservation || null,
      assetCounts: result?.validation?.assetCounts || null,
      requiresRules: result?.requiresRules || [],
      errors: result?.errors || [],
      warnings: result?.warnings || [],
      unresolvedAssets: result?.unresolvedAssets || [],
      unresolvedFuturePickRights: result?.unresolvedFuturePickRights || [],
      unresolvedExpansion: result?.unresolvedExpansion || [],
      continuity: result?.continuity || [],
      appliedRookieSelections: result?.appliedRookieSelections || [],
      pickActions: result?.pickActions || [],
      inactiveFranchises: result?.inactiveFranchises || [],
      dispersalBoard: result?.dispersal?.board || null,
      budgets: budgetRows,
      beforeTeams: (baseline.teams || []).map(t => ({ rosterId: teamId(t), name: t.teamName || `Roster ${teamId(t)}`, players: (t.plist || []).length, picks: (t.picks || []).length })),
      afterTeams: (result?.teams || []).map(t => ({ rosterId: teamId(t), name: t.teamName || `Roster ${teamId(t)}`, ownerId: t.ownerId ?? null, players: (t.plist || []).length, picks: (t.picks || []).length }))
    };
  }

  return Object.freeze({
    emptyState, cloneState, serializeState, parseState, assetKey,
    recipientIds, dissolvedAssets, pickRightsAtRisk, auctionBudgets,
    validateAuctionRules, buildTransition, summarize
  });
});
