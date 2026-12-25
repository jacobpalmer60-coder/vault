/* Vault 4.5 shared dynasty strategy, simulation and optimization engine.
   Browser: VaultStrategy = factory(Vault, VaultContracts).
   Node: const makeStrategy = require('./strategy-engine.js'); const S = makeStrategy(Vault, Contracts, {DynastyIntelligence}). */
(function (root) {
  function factory(Vault, Contracts, deps) {
    if (!Vault) throw new Error('Vault core is required');
    Contracts = Contracts || root.VaultContracts;
    if (!Contracts) throw new Error('Vault contracts are required');
    deps = deps || {};
    const VERSION = 'vault-strategy-4.5.0';
    const isNum = v => typeof v === 'number' && Number.isFinite(v);
    const finite = isNum;
    const numOrNull = v => Contracts.numberOrNull(v);
    const posOrNull = v => Contracts.positiveNumber(v);
    const round = (v, d = 2) => isNum(v) ? Math.round(v * 10 ** d) / 10 ** d : null;
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const mean = xs => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
    const sum = xs => xs.reduce((a, b) => a + b, 0);
    const pct = (a, b) => isNum(a) && isNum(b) && b !== 0 ? a / b : null;
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const clock = () => (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    const SKILL = ['QB', 'RB', 'WR', 'TE'];
    const CLIFF = { QB: 34, RB: 27, WR: 29, TE: 30 };
    const DEPRECIATING_AGE = { QB: 33, RB: 26, WR: 28, TE: 29 };

    /* Provisional policy profiles. Weights are transparent policy choices, not
       calibrated probabilities or fitted projections. */
    const OBJECTIVES = Object.freeze({
      contend: { id: 'contend', label: 'Championship contention', description: 'Improve the legal starting lineup now while keeping the window open.', weights: { lineup: 1.0, depth: 0.45, future: 0.25, capital: 0.25, youth: 0.10, depreciation: 0.10, undervalued: 0.12, consolidationBonus: 0 } },
      retool: { id: 'retool', label: 'Retooling', description: 'Stay competitive while redirecting age and capital toward the next window.', weights: { lineup: 0.55, depth: 0.40, future: 0.65, capital: 0.55, youth: 0.40, depreciation: 0.35, undervalued: 0.25, consolidationBonus: 0.05 } },
      rebuild: { id: 'rebuild', label: 'Rebuilding', description: 'Prioritize young production, draft capital and future projected lineup strength.', weights: { lineup: 0.10, depth: 0.25, future: 0.85, capital: 0.75, youth: 0.65, depreciation: 0.45, undervalued: 0.25, consolidationBonus: 0 } },
      maintain: { id: 'maintain', label: 'Maintaining the current roster', description: 'Require a clear gain before changing a balanced roster; protect depth and flexibility.', weights: { lineup: 0.65, depth: 0.55, future: 0.50, capital: 0.50, youth: 0.30, depreciation: 0.20, undervalued: 0.15, consolidationBonus: 0 } },
      consolidate: { id: 'consolidate', label: 'Consolidating depth', description: 'Convert multiple expendable assets into a productive starter without gutting depth.', weights: { lineup: 0.90, depth: 0.40, future: 0.25, capital: 0.20, youth: 0.10, depreciation: 0.15, undervalued: 0.15, consolidationBonus: 0.28 } },
      accumulate_picks: { id: 'accumulate_picks', label: 'Accumulating draft capital', description: 'Increase draft opportunity and future flexibility, priced separately from current production.', weights: { lineup: 0.20, depth: 0.25, future: 0.60, capital: 1.00, youth: 0.35, depreciation: 0.35, undervalued: 0.15, consolidationBonus: 0 } },
      sell_depreciating: { id: 'sell_depreciating', label: 'Selling depreciating assets', description: 'Move aging or declining assets before further value loss, preferring future capital.', weights: { lineup: 0.30, depth: 0.25, future: 0.45, capital: 0.85, youth: 0.45, depreciation: 0.80, undervalued: 0.10, consolidationBonus: 0.05 } },
      acquire_undervalued: { id: 'acquire_undervalued', label: 'Acquiring productive undervalued assets', description: 'Target current production priced below its positional production rate, without assuming acceptance.', weights: { lineup: 0.85, depth: 0.35, future: 0.35, capital: 0.25, youth: 0.15, depreciation: 0.10, undervalued: 0.75, consolidationBonus: 0.08 } }
    });
    const OBJECTIVE_ALIASES = { accumulate: 'accumulate_picks', picks: 'accumulate_picks', consolidate_depth: 'consolidate', sell: 'sell_depreciating', acquire: 'acquire_undervalued', win_now: 'contend', championship: 'contend' };
    function objectiveId(value, fallback) {
      const key = String(value || '').trim().toLowerCase();
      if (OBJECTIVES[key]) return key;
      if (OBJECTIVE_ALIASES[key]) return OBJECTIVE_ALIASES[key];
      return OBJECTIVES[fallback] ? fallback : 'maintain';
    }

    function defaultStartable(slots) {
      const out = { qb: 0, rb: 0, wr: 0, te: 0 };
      for (const slot of (slots || [])) {
        const allowed = Vault.slotAllows(slot).filter(p => SKILL.includes(p));
        if (!allowed.length) continue;
        if (allowed.length === 1) out[allowed[0].toLowerCase()] += 1;
        else for (const p of allowed) out[p.toLowerCase()] += 1 / allowed.length;
      }
      return out;
    }

    function canonicalPickKey(p) {
      const season = Contracts.seasonOrNull(p && p.season);
      const roundN = Contracts.positiveInteger(p && p.round);
      const original = p && (p.original ?? p.originalRosterId ?? p.original_roster ?? p.originalTeam ?? p.originalHandle ?? p.original_handle);
      return season != null && roundN != null && original != null && String(original).trim() !== '' ? `pick:${season}-${roundN}-${String(original)}` : null;
    }
    function canonicalPlayerKey(p) {
      const id = p && (p.playerId ?? p.id ?? p.player_id);
      return id != null && String(id).trim() !== '' ? `player:${String(id)}` : null;
    }
    function assetKey(a) {
      if (!a) return null;
      if (a.type === 'pick') return a._key || canonicalPickKey(a);
      return a._key || canonicalPlayerKey(a);
    }
    function assetAliases(a) {
      const out = [];
      if (a.key) out.push(String(a.key));
      if (a._key) out.push(String(a._key));
      if (a.type === 'pick') {
        const k = canonicalPickKey(a);
        if (k) out.push(k);
        const season = Contracts.seasonOrNull(a.season), r = Contracts.positiveInteger(a.round);
        const original = a.original ?? a.originalTeam ?? a.originalHandle;
        if (season != null && r != null && original != null) out.push(`k_${season}-${r}-${original}`);
      } else {
        const k = canonicalPlayerKey(a);
        if (k) out.push(k);
        const id = a.playerId ?? a.id;
        if (id != null) out.push(`p_${id}`);
      }
      return [...new Set(out)];
    }

    function normalizePlayer(p) {
      const rawValue = Contracts.positiveNumber(p && p.value);
      const knownZero = p && p.valueKnown === true && p.value === 0;
      const valueKnown = rawValue != null || knownZero;
      const ageRaw = Contracts.numberOrNull(p && p.age);
      const ageKnown = ageRaw != null && ageRaw >= 18 && ageRaw <= 50;
      const rawPpg = Contracts.numberOrNull(p && p.ppg);
      const projected = p && p.projected !== false;
      const ppgKnown = projected && rawPpg != null && rawPpg >= 0;
      const pos = String(p && p.pos || p && p.position || 'UNKNOWN').toUpperCase();
      const id = p && (p.id ?? p.playerId ?? p.player_id);
      const out = {
        ...(p || {}),
        type: 'player',
        id: id == null ? '' : String(id),
        playerId: id == null ? '' : String(id),
        pos,
        name: p && p.name || (p && (p.full_name || `${p.first_name || ''} ${p.last_name || ''}`.trim())) || 'Player',
        _key: canonicalPlayerKey(p),
        value: rawValue != null ? rawValue : 0,
        rawValue,
        valueKnown,
        projected,
        ppg: ppgKnown ? rawPpg : 0,
        ppgKnown,
        age: ageKnown ? ageRaw : 0,
        ageKnown,
        ageRaw: ageRaw,
        vorp: Contracts.numberOrNull(p && p.vorp),
        availability: Contracts.numberOrNull(p && p.availability),
        key: p && p.key || undefined
      };
      out.key = out._key;
      out.aliases = assetAliases(out);
      return out;
    }

    function normalizePick(p, season) {
      const seasonN = Contracts.seasonOrNull(p && p.season);
      const roundN = Contracts.positiveInteger(p && p.round);
      const originalRaw = p && (p.original ?? p.originalRosterId ?? p.original_roster ?? p.originalTeam ?? p.originalHandle ?? p.original_handle);
      const original = originalRaw == null ? '' : String(originalRaw);
      const rawValue = Contracts.positiveNumber(p && p.value);
      const knownZero = p && p.valueKnown === true && p.value === 0;
      const valueKnown = rawValue != null || knownZero;
      const key = seasonN != null && roundN != null && original !== '' ? `pick:${seasonN}-${roundN}-${original}` : (p && p.key ? String(p.key) : null);
      const out = {
        ...(p || {}),
        type: 'pick',
        _key: key,
        season: seasonN,
        round: roundN,
        original,
        originalName: p && (p.originalName || p.originalTeamName || p.original_name) || undefined,
        name: p && p.name || (seasonN != null && roundN != null ? `${seasonN} Round ${roundN} pick · ${original || 'origin unknown'}` : 'Unresolved draft pick'),
        pos: 'PICK',
        value: rawValue != null ? rawValue : 0,
        rawValue,
        valueKnown,
        ktcRound: p && p.ktcRound,
        ktcTier: p && p.ktcTier,
        tier: p && p.tier,
        historicalPickSlot: p && p.historicalPickSlot,
        historicalEvidence: p && p.historicalEvidence
      };
      out.key = out._key;
      out.aliases = assetAliases(out);
      return out;
    }

    function seasonOf(options, league, team) {
      return Contracts.seasonOrNull(options && options.season) ?? Contracts.seasonOrNull(league && league.season) ?? Contracts.seasonOrNull(team && team.strategySeason) ?? Contracts.seasonOrNull(new Date().getFullYear());
    }

    function normalizeTeam(team, slots, league, options) {
      if (!team || typeof team !== 'object') throw new Error('Team unavailable');
      const season = seasonOf(options, league, team);
      const srcPlayers = Array.isArray(team.plist) ? team.plist : (Array.isArray(team.players) ? team.players : []);
      const srcPicks = Array.isArray(team.picks) ? team.picks : [];
      const plist = srcPlayers.filter(Boolean).map(normalizePlayer);
      const picks = srcPicks.filter(Boolean).map(p => normalizePick(p, season));
      const valueSum = list => sum(list.map(p => p.valueKnown && p.value > 0 ? p.value : 0));
      const total = valueSum(plist);
      const qb = valueSum(plist.filter(p => p.pos === 'QB'));
      const rb = valueSum(plist.filter(p => p.pos === 'RB'));
      const wr = valueSum(plist.filter(p => p.pos === 'WR'));
      const te = valueSum(plist.filter(p => p.pos === 'TE'));
      const startable = team.startable && SKILL.every(k => isNum(team.startable[k.toLowerCase()])) ? { ...team.startable } : defaultStartable(slots);
      const posFloor = Math.max(300, total * 0.02);
      const posCount = team.posCount || {
        qb: plist.filter(p => p.pos === 'QB' && p.valueKnown && p.value >= posFloor).length,
        rb: plist.filter(p => p.pos === 'RB' && p.valueKnown && p.value >= posFloor).length,
        wr: plist.filter(p => p.pos === 'WR' && p.valueKnown && p.value >= posFloor).length,
        te: plist.filter(p => p.pos === 'TE' && p.valueKnown && p.value >= posFloor).length
      };
      const topPpg = (pos, n) => plist.filter(p => p.pos === pos && p.ppgKnown).map(p => p.ppg * (isNum(p.availability) ? p.availability : Vault.availShare ? Vault.availShare(p) : 1)).sort((a, b) => b - a).slice(0, Math.max(0, Math.round(n))).reduce((s, v) => s + v, 0);
      const oldPpg = team.posPpg;
      const posPpg = oldPpg && SKILL.every(p => isNum(oldPpg[p.toLowerCase()])) ? { ...oldPpg } : {
        qb: topPpg('QB', startable.qb), rb: topPpg('RB', startable.rb), wr: topPpg('WR', startable.wr), te: topPpg('TE', startable.te)
      };
      const aged = plist.filter(p => p.valueKnown && p.value > 0 && p.ageKnown);
      const ageValue = sum(aged.map(p => p.value));
      const age = ageValue ? sum(aged.map(p => p.value * p.age)) / ageValue : (Contracts.numberOrNull(team.age) ?? 0);
      const picksKnown = picks.filter(p => p.valueKnown).reduce((s, p) => s + p.value, 0);
      const out = {
        ...team,
        _strategyNormalized: VERSION,
        rosterId: team.rosterId ?? team.roster_id ?? team.id,
        teamName: team.teamName || team.team_name || (team.rosterId != null ? `Team ${team.rosterId}` : 'Team'),
        ownerId: team.ownerId ?? team.owner_id ?? null,
        coOwners: Array.isArray(team.coOwners) ? [...team.coOwners] : (Array.isArray(team.co_owners) ? [...team.co_owners] : []),
        plist,
        picks,
        total,
        qb, rb, wr, te,
        startable,
        posCount: { ...posCount },
        posPpg,
        age,
        picksValue: picksKnown,
        overall: total + picksKnown,
        season,
        assets: [...plist, ...picks]
      };
      out.keyOf = null;
      delete out.keyOf;
      if (!Array.isArray(out.lineup) || !out.lineup.length) {
        try {
          const detail = Vault.seasonLineupDetail(plist, slots || [], lineupWeeks(options));
          out.lineup = (detail.starters || []).map(s => ({ slot: s.slot, id: s.id, name: s.name, pos: s.pos, ppg: s.ppg, projectedPoints: s.projectedPoints, starts: s.starts }));
          out.opt = detail.total;
        } catch { out.lineup = Array.isArray(out.lineup) ? out.lineup : []; out.opt = isNum(out.opt) ? out.opt : 0; }
      } else if (!isNum(out.opt)) {
        try { out.opt = Vault.seasonLineupDetail(plist, slots || [], lineupWeeks(options)).total; } catch { out.opt = 0; }
      }
      return out;
    }

    function normalizeTeams(teams, slots, league, options) {
      if (!Array.isArray(teams)) throw new Error('Teams must be an array');
      return teams.map(t => normalizeTeam(t, slots, league, options));
    }

    function teamLabel(team) { return team && (team.teamName || (team.rosterId != null ? `Team ${team.rosterId}` : 'Team')); }
    function findTeam(teams, id) {
      const found = teams.find(t => String(t.rosterId) === String(id));
      if (!found) throw new Error(`Team not found: ${id}`);
      return found;
    }

    function lineupWeeks(options) {
      if (options && Array.isArray(options.weeks)) return options.weeks;
      if (options && options.weekly === false) return [];
      return Array.isArray(Vault._lineupWeeks) ? Vault._lineupWeeks : [];
    }
    function scoreFn(p) { return p && p.projected !== false && p.ppgKnown !== false && isNum(p.ppg) && p.ppg >= 0 ? p.ppg : NaN; }

    function pickOpportunity(p, season) {
      try {
        const r = Vault.draftOpportunity(p, season);
        return r && typeof r === 'object' ? r : { quality: 0, resourceQuality: null, partial: true };
      } catch { return { quality: 0, resourceQuality: null, partial: true }; }
    }

    /* Core measurable team metrics. Uses the shared Vault lineup, depth,
       positional-profile and contention-window math; never adds probability claims. */
    function computeTeamMetrics(team, pool, slots, league, options = {}) {
      const season = seasonOf(options, league, team);
      const weeks = lineupWeeks(options);
      let detail;
      try { detail = Vault.seasonLineupDetail(team.plist, slots, weeks); }
      catch { detail = Vault.optimalLineupDetail(team.plist, slots); }
      let depth;
      try { depth = Vault.productionBreakdown(team.plist, slots, p => scoreFn(p)); }
      catch { depth = { starters: detail.total, loss: null, reserve: null, partial: true }; }
      let window = null;
      try { window = Vault.contentionWindow(team, pool); } catch { window = null; }
      let profile = { posPct: {}, needs: [], surpluses: [] };
      try { profile = Vault.positionalProfile(team, pool) || profile; } catch {}
      let playoffLine = null;
      try { playoffLine = Vault.playoffLine(pool).playoffLine; } catch {}
      const pricedPlayers = team.plist.filter(p => p.valueKnown && p.value > 0);
      const unpricedPlayers = team.plist.filter(p => !(p.valueKnown && p.value > 0));
      const playerValue = sum(pricedPlayers.map(p => p.value));
      const sortedVals = pricedPlayers.map(p => p.value).sort((a, b) => b - a);
      const topSum = n => sum(sortedVals.slice(0, n));
      const pricedPicks = team.picks.filter(p => p.valueKnown && p.value > 0);
      const unpricedPicks = team.picks.filter(p => !p.valueKnown);
      const pickValue = sum(team.picks.filter(p => p.valueKnown).map(p => p.value));
      let draftQuality = 0, draftPartial = 0, draftUnknown = 0;
      const pickRights = [];
      for (const p of team.picks) {
        const o = pickOpportunity(p, season);
        if (o.partial) draftPartial++;
        const known = o.resourceQuality != null && isNum(o.resourceQuality);
        if (!known) draftUnknown++; else draftQuality += o.resourceQuality;
        if (!p.valueKnown || !known || o.partial || p.season == null || p.round == null || p.original === '') {
          pickRights.push({ key: p._key, name: p.name, season: p.season, round: p.round, original: p.original || null, valueKnown: p.valueKnown, value: p.valueKnown ? p.value : null, opportunityKnown: known, partial: !!o.partial, reason: !p.valueKnown ? 'market-value-unavailable' : !known ? 'draft-opportunity-unavailable' : 'partial-opportunity' });
        }
      }
      const ageRows = pricedPlayers.filter(p => p.ageKnown);
      const ageDenom = sum(ageRows.map(p => p.value));
      const ageWeighted = ageDenom > 0 ? sum(ageRows.map(p => p.value * p.age)) / ageDenom : null;
      const youngCoreShare = ageDenom > 0 ? sum(ageRows.filter(p => p.age <= 24).map(p => p.value)) / ageDenom : null;
      const oldValueShare = ageDenom > 0 ? sum(ageRows.filter(p => { const cliff = DEPRECIATING_AGE[p.pos]; return cliff != null && p.age >= cliff; }).map(p => p.value)) / ageDenom : null;
      const positions = {};
      for (const pos of ['QB', 'RB', 'WR', 'TE']) {
        const at = team.plist.filter(p => p.pos === pos);
        const pricedAt = at.filter(p => p.valueKnown && p.value > 0);
        const knownPpg = at.filter(p => p.ppgKnown).map(p => p.ppg).sort((a, b) => b - a);
        positions[pos] = {
          count: at.length,
          pricedCount: pricedAt.length,
          value: sum(pricedAt.map(p => p.value)),
          starterQuality: knownPpg[0] ?? null,
          topTwoPpg: knownPpg.slice(0, 2),
          need: !!(profile.needs || []).includes(pos.toLowerCase()),
          surplus: !!(profile.surpluses || []).includes(pos.toLowerCase())
        };
      }
      const starters = (detail.starters || []).map(s => ({ slot: s.slot, id: s.id == null ? null : String(s.id), name: s.name || null, pos: s.pos || null, projectedPoints: isNum(s.projectedPoints) ? s.projectedPoints : (isNum(s.ppg) ? s.ppg : null), starts: s.starts ?? null }));
      const winProjPpg = window && Array.isArray(window.projPPG) ? window.projPPG : [];
      const winProjVal = window && Array.isArray(window.proj) ? window.proj : [];
      const futureProduction = winProjPpg.length > 1 ? mean(winProjPpg.slice(1)) : null;
      const futureValue = winProjVal.length > 1 ? mean(winProjVal.slice(1)) : null;
      const rec = team.record || {};
      const w = Contracts.nonNegativeNumber(rec.wins), l = Contracts.nonNegativeNumber(rec.losses), t = Contracts.nonNegativeNumber(rec.ties);
      const games = [w, l, t].every(isNum) ? w + l + t : null;
      const record = {
        wins: w, losses: l, ties: t, games,
        winPct: games ? (w + 0.5 * t) / games : null,
        pointsFor: Contracts.numberOrNull(rec.fpts), pointsAgainst: Contracts.numberOrNull(rec.fptsAgainst),
        pointsForPerGame: games && Contracts.numberOrNull(rec.fpts) != null ? rec.fpts / games : null
      };
      const concentration = {
        top1Share: playerValue > 0 && sortedVals.length ? sortedVals[0] / playerValue : null,
        top3Share: playerValue > 0 && sortedVals.length ? topSum(3) / playerValue : null,
        top5Share: playerValue > 0 && sortedVals.length ? topSum(5) / playerValue : null,
        pickShare: playerValue + pickValue > 0 ? pickValue / (playerValue + pickValue) : null,
        hhi: playerValue > 0 ? sum(sortedVals.map(v => (v / playerValue) ** 2)) : null
      };
      const missingProjection = team.plist.filter(p => !p.ppgKnown).length;
      return {
        teamId: team.rosterId, teamName: teamLabel(team),
        lineupPpg: detail.total, replacementAdjusted: isNum(detail.vorpTotal) ? detail.vorpTotal : null,
        unfilledSlots: detail.unfilledSlots ?? null, starters,
        depth: { reserve: depth.reserve, loss: depth.loss, partial: !!depth.partial },
        future: { production: futureProduction, value: futureValue, projPPG: winProjPpg, projValue: winProjVal, inWindowYears: window ? (window.inWindow || []).filter(Boolean).length : null, windowStart: window?.windowStart ?? null, windowEnd: window?.windowEnd ?? null },
        capital: { knownValue: pickValue, pickCount: team.picks.length, pricedPicks: pricedPicks.length, unpricedPicks: unpricedPicks.length, firsts: team.picks.filter(p => p.round === 1).length, draftQuality, draftPartial, draftUnknown, unresolvedRights: pickRights },
        market: { playerValue, knownPlayers: pricedPlayers.length, totalPlayers: team.plist.length, unpricedPlayers: unpricedPlayers.length, totalKnownValue: playerValue + pickValue, top3Share: concentration.top3Share, concentration },
        age: { weighted: ageWeighted, knownPricedAge: ageDenom > 0, missingAge: team.plist.filter(p => !p.ageKnown).length, youngCoreShare, oldValueShare },
        positions, needs: [...(profile.needs || [])].map(x => String(x).toUpperCase()), surpluses: [...(profile.surpluses || [])].map(x => String(x).toUpperCase()), posPct: { ...(profile.posPct || {}) },
        record, playoffLine, missingProjection, partial: !!depth.partial || missingProjection > 0 || unpricedPicks.length > 0
      };
    }

    function compactMetrics(m) {
      return {
        teamId: m.teamId, lineupPpg: round(m.lineupPpg, 3), replacementAdjusted: round(m.replacementAdjusted, 3),
        unfilledSlots: m.unfilledSlots, depth: { reserve: round(m.depth.reserve, 3), loss: round(m.depth.loss, 3) },
        future: { production: round(m.future.production, 3), value: round(m.future.value, 1), inWindowYears: m.future.inWindowYears, windowStart: m.future.windowStart, windowEnd: m.future.windowEnd },
        capital: { knownValue: m.capital.knownValue, pickCount: m.capital.pickCount, unpricedPicks: m.capital.unpricedPicks, firsts: m.capital.firsts, draftQuality: round(m.capital.draftQuality, 3), draftPartial: m.capital.draftPartial },
        market: { playerValue: m.market.playerValue, totalKnownValue: m.market.totalKnownValue, unpricedPlayers: m.market.unpricedPlayers, top3Share: round(m.market.top3Share, 4) },
        age: { weighted: round(m.age.weighted, 3), youngCoreShare: round(m.age.youngCoreShare, 4), oldValueShare: round(m.age.oldValueShare, 4), missingAge: m.age.missingAge },
        needs: m.needs, surpluses: m.surpluses, record: m.record, partial: m.partial
      };
    }

    function assessLeague(teams, options = {}) {
      const slots = options.slots || [];
      const league = options.league || {};
      const norm = normalizeTeams(teams, slots, league, options);
      const metricsMap = new Map();
      for (const t of norm) metricsMap.set(String(t.rosterId), computeTeamMetrics(t, norm, slots, league, options));
      const ordered = [...norm].sort((a, b) => {
        const ma = metricsMap.get(String(a.rosterId)), mb = metricsMap.get(String(b.rosterId));
        return (mb.lineupPpg - ma.lineupPpg) || ((mb.depth.reserve || 0) - (ma.depth.reserve || 0)) || String(a.rosterId).localeCompare(String(b.rosterId));
      });
      const rankOf = new Map(ordered.map((t, i) => [String(t.rosterId), i + 1]));
      const n = ordered.length;
      const maxLineup = n ? Math.max(...ordered.map(t => metricsMap.get(String(t.rosterId)).lineupPpg || 0)) : 0;
      return norm.map(t => {
        const m = metricsMap.get(String(t.rosterId));
        const rank = rankOf.get(String(t.rosterId));
        const percentile = n > 1 ? (n - rank) / (n - 1) * 100 : 50;
        const line = m.playoffLine;
        const aboveLine = isNum(line) && isNum(m.lineupPpg) ? m.lineupPpg >= line * 0.97 : null;
        const signals = [];
        const strongNow = (rank <= Math.max(1, Math.ceil(n * 0.3))) || (aboveLine === true && percentile >= 55);
        const weakNow = rank > Math.max(1, Math.ceil(n * 0.6)) || (aboveLine === false && percentile < 45);
        const windowYears = m.future.inWindowYears;
        const young = m.age.youngCoreShare != null && m.age.youngCoreShare >= 0.35;
        const richPicks = n > 1 ? (() => { const all = norm.map(x => metricsMap.get(String(x.rosterId)).capital.draftQuality); const avg = mean(all) || 0; return m.capital.draftQuality > avg * 1.15; })() : false;
        const poorPicks = n > 1 ? (() => { const all = norm.map(x => metricsMap.get(String(x.rosterId)).capital.draftQuality); const avg = mean(all) || 0; return m.capital.draftQuality < avg * 0.85; })() : false;
        const oldCore = m.age.weighted != null && m.age.weighted >= 27.5 || (m.age.oldValueShare != null && m.age.oldValueShare >= 0.35);
        const thinDepth = isNum(m.depth.reserve) && isNum(m.lineupPpg) && m.lineupPpg > 0 && m.depth.reserve < m.lineupPpg * 0.5;
        let recommended = 'maintain', why = [];
        if (strongNow && (windowYears == null || windowYears >= 2) && !oldCore) { recommended = 'contend'; why.push('current lineup strength is top-of-league and the projection window remains open'); }
        else if (weakNow && (young || richPicks) && (windowYears == null || windowYears === 0 || young)) { recommended = 'rebuild'; why.push('current lineup strength is below the league line while youth or draft capital supports a longer build'); }
        else if (strongNow && (oldCore || (windowYears != null && windowYears <= 1))) { recommended = 'retool'; why.push('the roster is competitive now but age or a short projected window favors redirecting assets'); }
        else if (oldCore && (windowYears != null && windowYears <= 1) && (m.age.oldValueShare != null && m.age.oldValueShare >= 0.45)) { recommended = 'sell_depreciating'; why.push('a large share of priced player value is at or past the position depreciation threshold'); }
        else if (poorPicks && !strongNow) { recommended = 'accumulate_picks'; why.push('draft opportunity is below the league average while the current lineup is not a leading one'); }
        else if (thinDepth && m.needs.length && (m.surpluses.length || m.capital.knownValue > 0)) { recommended = 'consolidate'; why.push('lineup strength exceeds reserve depth and needs can be addressed from surplus assets'); }
        else if (strongNow) { recommended = 'contend'; why.push('the legal lineup grades among the league leaders on current production'); }
        else { why.push('no single direction dominates; keep the roster flexible and require a clear gain before moving assets'); }
        if (m.needs.length) signals.push(`needs ${m.needs.join('/')}`);
        if (m.surpluses.length) signals.push(`surplus ${m.surpluses.join('/')}`);
        if (m.capital.unpricedPicks) signals.push(`${m.capital.unpricedPicks} unresolved priced pick${m.capital.unpricedPicks === 1 ? '' : 's'}`);
        if (m.age.missingAge) signals.push(`${m.age.missingAge} player age${m.age.missingAge === 1 ? '' : 's'} unknown`);
        if (thinDepth) signals.push('thin reserve depth');
        if (oldCore) signals.push('aging priced core');
        if (richPicks) signals.push('above-average draft opportunity');
        return {
          teamId: t.rosterId, teamName: teamLabel(t),
          metrics: compactMetrics(m),
          fullMetrics: m,
          leagueContext: { rank, teamCount: n, strengthPercentile: round(percentile, 1), maxLineupPpg: round(maxLineup, 2), playoffLinePpg: round(line, 2), aboveProjectedPlayoffLine: aboveLine },
          assessment: { recommendedObjective: recommended, selectedObjective: null, selectionNote: 'Engine assessment uses lineup, depth, age, draft opportunity, scarcity and price evidence. It is separate from a manager-selected objective.', rationale: why, signals, criteria: { strongNow, weakNow, aboveLine, windowYears, young, richPicks, poorPicks, oldCore, thinDepth } }
        };
      });
    }

    function assessTeam(team, teams, options = {}) {
      const rows = assessLeague(teams && teams.length ? teams : [team], options);
      const row = rows.find(r => String(r.teamId) === String(team && (team.rosterId ?? team.id))) || rows[0];
      const selected = options.objective ? objectiveId(options.objective, row.assessment.recommendedObjective) : null;
      return { ...row, assessment: { ...row.assessment, selectedObjective: selected, objectiveUsedForEvaluation: selected || row.assessment.recommendedObjective } };
    }

    function resolveAsset(team, ref) {
      if (!team) return null;
      const list = team.assets || [...team.plist, ...team.picks];
      if (ref && typeof ref === 'object') {
        const want = assetAliases(ref);
        const hit = list.find(a => assetAliases(a).some(k => want.includes(k)));
        if (hit) return hit;
        if (ref.type === 'pick') return normalizePick(ref, team.season);
        if (ref.type === 'player' || ref.id != null || ref.playerId != null) return normalizePlayer(ref);
        return null;
      }
      const key = String(ref == null ? '' : ref).trim();
      if (!key) return null;
      const hit = list.find(a => assetAliases(a).includes(key));
      if (hit) return hit;
      const pk = Contracts.parsePlayerKey(key);
      if (pk) return list.find(a => a.type === 'player' && String(a.id) === String(pk.playerId)) || null;
      const qk = Contracts.parsePickKey(key);
      if (qk) return list.find(a => a.type === 'pick' && a.season === qk.season && a.round === qk.round && String(a.original) === String(qk.originalHandle)) || null;
      if (/^p_/.test(key)) return list.find(a => a.type === 'player' && `p_${a.id}` === key) || null;
      if (/^k_/.test(key)) return list.find(a => a.type === 'pick' && `k_${a.season}-${a.round}-${a.original}` === key) || null;
      return null;
    }

    function assetBrief(a) {
      if (!a) return null;
      return { key: assetKey(a), type: a.type, name: a.name, pos: a.pos || 'PICK', id: a.id ?? null, season: a.season ?? null, round: a.round ?? null, original: a.original ?? null, value: a.valueKnown ? a.value : null, valueKnown: !!a.valueKnown, age: a.ageKnown ? a.age : null, ppg: a.ppgKnown ? a.ppg : null };
    }

    function resolveSide(team, refs) {
      const out = [], errors = [];
      for (const ref of (Array.isArray(refs) ? refs : [])) {
        const a = resolveAsset(team, ref);
        if (!a) errors.push({ code: 'asset-not-owned-or-unknown', asset: typeof ref === 'string' ? ref : (ref && (ref.key || ref.name)) || 'asset', message: `Asset is not owned by ${teamLabel(team)} or cannot be resolved.` });
        else out.push(a);
      }
      return { assets: out, errors };
    }

    function rosterCapacity(league) {
      const rp = league && league.roster_positions;
      if (!Array.isArray(rp) || !rp.length) return null;
      const cap = rp.filter(s => s !== 'IR' && s !== 'TAXI').length;
      return cap > 0 ? cap : null;
    }

    /* Validate ownership, duplicates, pick movement and roster construction.
       Unknown values are preserved as unknown; missing picks are never zeroed. */
    function validateTrade(teams, trade, options = {}) {
      const slots = options.slots || [];
      const league = options.league || {};
      const norm = normalizeTeams(teams, slots, league, options);
      const errors = [], warnings = [];
      const aId = trade && (trade.teamAId ?? trade.a ?? trade.myRosterId);
      const bId = trade && (trade.teamBId ?? trade.b ?? trade.partnerRosterId);
      if (aId == null || bId == null) return { valid: false, errors: [{ code: 'missing-team', message: 'Both teams are required.' }], warnings, resolved: null };
      let A, B;
      try { A = findTeam(norm, aId); } catch { errors.push({ code: 'team-a-not-found', message: `Team A not found: ${aId}` }); }
      try { B = findTeam(norm, bId); } catch { errors.push({ code: 'team-b-not-found', message: `Team B not found: ${bId}` }); }
      if (!A || !B) return { valid: false, errors, warnings, resolved: null };
      if (String(A.rosterId) === String(B.rosterId)) return { valid: false, errors: [{ code: 'same-team', message: 'A trade needs two different franchises.' }], warnings, resolved: null };
      if (A.vacant === true || B.vacant === true) return { valid: false, errors: [{ code: 'vacant-franchise', message: 'A vacant franchise cannot execute a trade.' }], warnings, resolved: null };
      const ra = resolveSide(A, trade.giveA ?? trade.give ?? []);
      const rb = resolveSide(B, trade.giveB ?? trade.get ?? []);
      errors.push(...ra.errors, ...rb.errors);
      const giveA = ra.assets, giveB = rb.assets;
      if (!giveA.length && !rb.errors.length) errors.push({ code: 'empty-side-a', message: `${teamLabel(A)} must send at least one owned asset.` });
      if (!giveB.length && !ra.errors.length) errors.push({ code: 'empty-side-b', message: `${teamLabel(B)} must send at least one owned asset.` });
      const keySet = new Set(), allKeys = [];
      for (const [side, list] of [['A', giveA], ['B', giveB]]) {
        for (const a of list) {
          const key = assetKey(a);
          if (!key) { errors.push({ code: 'invalid-asset-identity', side, message: 'Asset identity is invalid.' }); continue; }
          if (keySet.has(key)) errors.push({ code: 'duplicate-asset', side, asset: key, message: `Asset appears more than once in the trade: ${key}` });
          keySet.add(key); allKeys.push(key);
          if (a.type === 'pick') {
            if (a.season == null || a.round == null || a.original === '') errors.push({ code: 'invalid-pick-identity', side, asset: key, message: `Draft pick is missing season, round or original franchise: ${a.name}` });
          } else if (!a.id) errors.push({ code: 'invalid-player-identity', side, message: 'Player identity is invalid.' });
        }
      }
      if (errors.length) return { valid: false, errors, warnings, resolved: null };
      const aOutPlayers = new Set(giveA.filter(x => x.type === 'player').map(x => x.id));
      const bOutPlayers = new Set(giveB.filter(x => x.type === 'player').map(x => x.id));
      const before = { A: A.plist.length, B: B.plist.length }, after = { A: A.plist.length - aOutPlayers.size + bOutPlayers.size, B: B.plist.length - bOutPlayers.size + aOutPlayers.size };
      const cap = options.rosterCap != null ? Contracts.positiveInteger(options.rosterCap) : rosterCapacity(league);
      if (cap != null) {
        for (const [side, team, count] of [['A', A, after.A], ['B', B, after.B]]) {
          if (before[side] <= cap && count > cap) errors.push({ code: 'roster-limit', side, message: `${teamLabel(team)} would exceed roster capacity ${cap} with ${count} players.` });
        }
      }
      if (errors.length) return { valid: false, errors, warnings, resolved: null };
      return { valid: true, errors, warnings, resolved: { A, B, giveA, giveB, afterRosterSizes: after, rosterCap: cap } };
    }

    function applyTrade(teams, trade, options = {}) {
      const slots = options.slots || [];
      const league = options.league || {};
      const norm = normalizeTeams(teams, slots, league, options);
      const check = validateTrade(norm, trade, { ...options, slots, league });
      if (!check.valid) return { ok: false, errors: check.errors, warnings: check.warnings, teams: null, trade: null };
      const { A, B, giveA, giveB } = check.resolved;
      let sim;
      try { sim = Vault.simulateTrade(norm, slots, A.rosterId, B.rosterId, giveA, giveB); }
      catch (e) { return { ok: false, errors: [{ code: 'simulation-error', message: e.message || 'Trade simulation failed.' }], warnings: check.warnings, teams: null, trade: null }; }
      const afterA = normalizeTeam(sim.after.A, slots, league, options);
      const afterB = normalizeTeam(sim.after.B, slots, league, options);
      const nextTeams = norm.map(t => String(t.rosterId) === String(A.rosterId) ? afterA : String(t.rosterId) === String(B.rosterId) ? afterB : t);
      const tradeRecord = {
        teamAId: A.rosterId, teamBId: B.rosterId,
        giveA: giveA.map(assetBrief), giveB: giveB.map(assetBrief),
        giveAKeys: giveA.map(assetKey), giveBKeys: giveB.map(assetKey)
      };
      return { ok: true, errors: [], warnings: check.warnings, teams: nextTeams, trade: tradeRecord, after: { A: afterA, B: afterB }, before: { A, B }, pool: nextTeams };
    }

    function leagueProductionMedians(pool) {
      const out = {};
      for (const pos of SKILL) {
        const ratios = [];
        for (const t of pool) for (const p of t.plist) if (p.pos === pos && p.valueKnown && p.value > 0 && p.ppgKnown && p.ppg > 0) ratios.push(p.ppg / p.value * 1000);
        ratios.sort((a, b) => a - b);
        out[pos] = ratios.length ? ratios[Math.floor(ratios.length / 2)] : null;
      }
      return out;
    }
    function isDepreciatingAsset(a) {
      return a && a.type === 'player' && a.ageKnown && DEPRECIATING_AGE[a.pos] != null && a.age >= DEPRECIATING_AGE[a.pos];
    }
    function isUndervaluedAsset(a, medians) {
      if (!a || a.type !== 'player' || !a.valueKnown || a.value <= 0 || !a.ppgKnown || a.ppg <= 0) return false;
      const med = medians && medians[a.pos];
      return isNum(med) && med > 0 && (a.ppg / a.value * 1000) >= med * 1.15;
    }

    function componentsFor(before, after, giveAssets, getAssets, team, objective, medians) {
      const w = OBJECTIVES[objective].weights;
      const lScale = Math.max(2, Math.abs(before.lineupPpg || 0) * 0.05);
      const totalBase = Math.max(1000, (before.market.totalKnownValue || 0) * 0.05);
      const depBefore = before.age.oldValueShare, depAfter = after.age.oldValueShare;
      const lineup = (after.lineupPpg - before.lineupPpg) / lScale;
      const depth = ((after.depth.reserve || 0) - (after.depth.loss || 0) * 0.5 - ((before.depth.reserve || 0) - (before.depth.loss || 0) * 0.5)) / lScale;
      const future = (isNum(after.future.production) && isNum(before.future.production) ? (after.future.production - before.future.production) / lScale * 0.7 : 0) + (isNum(after.future.value) && isNum(before.future.value) ? (after.future.value - before.future.value) / Math.max(1000, (before.market.totalKnownValue || 0) * 0.1) * 0.3 : 0);
      const capital = (after.capital.knownValue - before.capital.knownValue) / totalBase * 0.7 + (after.capital.draftQuality - before.capital.draftQuality) * 0.3;
      const youthAge = isNum(before.age.weighted) && isNum(after.age.weighted) ? (before.age.weighted - after.age.weighted) / 2 : 0;
      const youth = youthAge + ((isNum(after.age.youngCoreShare) ? after.age.youngCoreShare : 0) - (isNum(before.age.youngCoreShare) ? before.age.youngCoreShare : 0));
      const depGiven = sum(giveAssets.filter(isDepreciatingAsset).map(a => a.valueKnown ? a.value : 0));
      const depGot = sum(getAssets.filter(isDepreciatingAsset).map(a => a.valueKnown ? a.value : 0));
      const depreciation = (depGiven - depGot) / totalBase;
      const underGiven = sum(giveAssets.filter(a => isUndervaluedAsset(a, medians)).map(a => a.valueKnown ? a.value : 0));
      const underGot = sum(getAssets.filter(a => isUndervaluedAsset(a, medians)).map(a => a.valueKnown ? a.value : 0));
      const undervalued = (underGot - underGiven) / totalBase;
      let utility = w.lineup * lineup + w.depth * depth + w.future * future + w.capital * capital + w.youth * youth + w.depreciation * depreciation + w.undervalued * undervalued;
      if (objective === 'consolidate' && giveAssets.length > getAssets.length && lineup > 0.1) utility += (w.consolidationBonus || 0) * Math.min(2, giveAssets.length - getAssets.length);
      let guardrails = [];
      if (after.unfilledSlots > before.unfilledSlots) { utility -= 5; guardrails.push({ code: 'unfilled-lineup-slot', message: 'Trade leaves a starting slot unfilled that was filled before.' }); }
      const depthDropped = isNum(before.depth.loss) && isNum(after.depth.loss) && isNum(before.depth.reserve) && isNum(after.depth.reserve) && after.depth.loss > before.depth.loss + Math.max(1, before.depth.loss * 0.25) && after.depth.reserve < before.depth.reserve * 0.85 && lineup > 0;
      if (depthDropped) { utility -= 0.35; guardrails.push({ code: 'depth-vulnerability', message: 'Trade improves the lineup but raises forecast injury/bye-week vulnerability without enough reserve cover.' }); }
      return { utility, components: { lineup, depth, future, capital, youth, depreciation, undervalued }, weights: w, guardrails, depthProtected: !depthDropped && after.unfilledSlots <= before.unfilledSlots, input: { give: giveAssets.length, get: getAssets.length, depreciatingGiven: depGiven, depreciatingReceived: depGot, undervaluedGiven: underGiven, undervaluedReceived: underGot, oldValueShareBefore: depBefore, oldValueShareAfter: depAfter } };
    }

    function outcomeVector(c) {
      const o = c.outcome;
      return [o.lineupDelta, o.depthDelta, o.futureDelta, o.capitalDelta, o.youthDelta, o.marketValueDelta];
    }
    function dominates(a, b, eps = 1e-9) {
      const va = outcomeVector(a), vb = outcomeVector(b);
      let strict = false;
      for (let i = 0; i < va.length; i++) {
        if (!isNum(va[i]) || !isNum(vb[i])) return false;
        if (va[i] < vb[i] - eps) return false;
        if (va[i] > vb[i] + eps) strict = true;
      }
      return strict;
    }
    function computePareto(candidates) {
      const live = candidates.filter(c => c && c.valid);
      const front = [], dominated = [];
      for (const c of live) {
        const by = live.filter(o => o !== c && dominates(o, c)).map(o => o.id);
        c.paretoEfficient = by.length === 0;
        c.dominatedBy = by;
        if (by.length) dominated.push(c.id); else front.push(c.id);
      }
      return { frontier: front, dominated, dimensions: ['lineupDelta', 'depthDelta', 'futureDelta', 'capitalDelta', 'youthDelta', 'marketValueDelta'] };
    }

    function summaryDoNothing(beforeM) {
      return { id: 'do-nothing', key: 'do-nothing', valid: true, tags: ['do-nothing'], give: [], get: [], utility: 0, objectiveUtility: 0, outcome: null, after: { my: compactMetrics(beforeM) }, improvesOverDoNothing: false, partner: null, acceptanceAssumption: false };
    }

    function evaluateOptimizerCandidate(prepared, A, B, giveA, giveB, ctx) {
      const check = validateTrade(prepared.norm, { teamAId: A.rosterId, teamBId: B.rosterId, giveA, giveB }, { ...ctx.options, slots: ctx.slots, league: ctx.league });
      if (!check.valid) return { valid: false, errors: check.errors };
      let sim;
      try { sim = Vault.simulateTrade(prepared.norm, ctx.slots, A.rosterId, B.rosterId, giveA, giveB); }
      catch (e) { return { valid: false, errors: [{ code: 'simulation-error', message: e.message || 'Trade simulation failed.' }] }; }
      const afterA = normalizeTeam(sim.after.A, ctx.slots, ctx.league, ctx.options);
      const afterB = normalizeTeam(sim.after.B, ctx.slots, ctx.league, ctx.options);
      const afterPool = prepared.norm.map(t => String(t.rosterId) === String(A.rosterId) ? afterA : String(t.rosterId) === String(B.rosterId) ? afterB : t);
      let afterMyM, afterPartnerM;
      try { afterMyM = computeTeamMetrics(afterA, afterPool, ctx.slots, ctx.league, ctx.options); afterPartnerM = computeTeamMetrics(afterB, afterPool, ctx.slots, ctx.league, ctx.options); }
      catch (e) { return { valid: false, errors: [{ code: 'metrics-error', message: e.message || 'Metrics failed.' }] }; }
      const myEval = componentsFor(ctx.beforeMy, afterMyM, giveA, giveB, A, ctx.objective, ctx.medians);
      const partnerEval = componentsFor(ctx.beforePartner, afterPartnerM, giveB, giveA, B, ctx.partnerObjective, ctx.medians);
      const damagesPartner = partnerEval.utility < -0.15;
      const partnerImpact = { classification: partnerEval.utility > 0.01 ? 'improves-partner-measured-outcomes' : partnerEval.utility >= -0.15 ? 'balanced-or-minor-cost' : 'damages-partner-measured-outcomes', damagesPartner, utility: round(partnerEval.utility, 4), components: roundComponents(partnerEval.components), note: 'Measured roster fit only; willingness to trade is unknown.' };
      const depthDelta = ((afterMyM.depth.reserve || 0) - (afterMyM.depth.loss || 0) * 0.5) - ((ctx.beforeMy.depth.reserve || 0) - (ctx.beforeMy.depth.loss || 0) * 0.5);
      const youthDelta = (isNum(ctx.beforeMy.age.weighted) && isNum(afterMyM.age.weighted) ? ctx.beforeMy.age.weighted - afterMyM.age.weighted : 0) + ((isNum(afterMyM.age.youngCoreShare) ? afterMyM.age.youngCoreShare : 0) - (isNum(ctx.beforeMy.age.youngCoreShare) ? ctx.beforeMy.age.youngCoreShare : 0));
      const outcome = {
        lineupDelta: round(afterMyM.lineupPpg - ctx.beforeMy.lineupPpg, 4),
        depthDelta: round(depthDelta, 4),
        futureDelta: round((isNum(afterMyM.future.production) && isNum(ctx.beforeMy.future.production) ? afterMyM.future.production - ctx.beforeMy.future.production : 0) + (isNum(afterMyM.future.value) && isNum(ctx.beforeMy.future.value) ? (afterMyM.future.value - ctx.beforeMy.future.value) / Math.max(1, ctx.beforeMy.market.totalKnownValue || 1000) * 100 : 0), 4),
        capitalDelta: afterMyM.capital.knownValue - ctx.beforeMy.capital.knownValue,
        draftQualityDelta: round(afterMyM.capital.draftQuality - ctx.beforeMy.capital.draftQuality, 4),
        youthDelta: round(youthDelta, 4),
        marketValueDelta: afterMyM.market.totalKnownValue - ctx.beforeMy.market.totalKnownValue,
        replacementAdjustedDelta: isNum(afterMyM.replacementAdjusted) && isNum(ctx.beforeMy.replacementAdjusted) ? round(afterMyM.replacementAdjusted - ctx.beforeMy.replacementAdjusted, 4) : null,
        ageWeightedAfter: round(afterMyM.age.weighted, 3),
        top3ShareAfter: round(afterMyM.market.top3Share, 4),
        futureProductionAfter: round(afterMyM.future.production, 3),
        draftQualityAfter: round(afterMyM.capital.draftQuality, 3),
        unpricedPicksAfter: afterMyM.capital.unpricedPicks,
        needsAfter: afterMyM.needs, surplusesAfter: afterMyM.surpluses
      };
      const partnerOutcome = {
        lineupDelta: round(afterPartnerM.lineupPpg - ctx.beforePartner.lineupPpg, 4),
        depthDelta: round((afterPartnerM.depth.reserve || 0) - (afterPartnerM.depth.loss || 0) * 0.5 - ((ctx.beforePartner.depth.reserve || 0) - (ctx.beforePartner.depth.loss || 0) * 0.5), 4),
        capitalDelta: afterPartnerM.capital.knownValue - ctx.beforePartner.capital.knownValue,
        futureProduction: round(afterPartnerM.future.production, 3),
        needsAfter: afterPartnerM.needs, surplusesAfter: afterPartnerM.surpluses,
        ageWeightedAfter: round(afterPartnerM.age.weighted, 3)
      };
      return {
        valid: true, errors: [],
        give: giveA.map(assetBrief), get: giveB.map(assetBrief),
        giveKeys: giveA.map(assetKey), getKeys: giveB.map(assetKey),
        objectiveUtility: round(myEval.utility, 5), components: roundComponents(myEval.components),
        outcome, partner: { ...partnerImpact, objective: ctx.partnerObjective, outcome: partnerOutcome, components: partnerEval.components },
        guardrails: myEval.guardrails, depthProtected: myEval.depthProtected,
        after: { my: compactMetrics(afterMyM), partner: compactMetrics(afterPartnerM) },
        loss: { vulnerable: myEval.guardrails.some(g => g.code === 'depth-vulnerability') },
        needsAddressed: [...new Set(giveB.filter(a => a.type === 'player' && a.pos).map(a => a.pos))].filter(pos => ctx.needsA.includes(pos)),
        pickRetention: !giveA.some(a => a.type === 'pick')
      };
    }
    function roundComponents(c) {
      const out = {};
      for (const k of Object.keys(c || {})) out[k] = round(c[k], 4);
      return out;
    }

    function* combos(list, k, start = 0, cur = []) {
      if (cur.length === k) { yield cur.slice(); return; }
      for (let i = start; i <= list.length - (k - cur.length); i++) {
        cur.push(list[i]);
        yield* combos(list, k, i + 1, cur);
        cur.pop();
      }
    }
    function valueOf(a) { return a && a.valueKnown && isNum(a.value) ? a.value : 0; }
    function assetValueSum(list) { return sum(list.map(valueOf)); }
    function closestCombos(list, k, target, limit = 2) {
      const rows = [];
      for (const c of combos(list, k)) {
        const total = assetValueSum(c);
        if (!(total > 0) || !(target > 0)) continue;
        rows.push({ combo: c, total, distance: Math.abs(total - target) });
      }
      rows.sort((a, b) => a.distance - b.distance || assetValueSum(a.combo) - assetValueSum(b.combo));
      return rows.slice(0, limit);
    }
    function comboKey(list, k) {
      return [...new Set(list.map(assetKey))].filter(Boolean).sort().join('|') + '#' + k;
    }

    function optimizeTrades(input = {}) {
      const t0 = clock();
      const options = input.options || {};
      const slots = input.slots || options.slots || [];
      const league = input.league || {};
      const rawTeams = input.teams || [];
      if (!Array.isArray(rawTeams) || rawTeams.length < 2) throw new Error('At least two teams are required');
      const preparedNorm = normalizeTeams(rawTeams, slots, league, options);
      const prepared = { norm: preparedNorm };
      const myId = input.myRosterId ?? input.teamAId ?? (input.proposed && input.proposed.teamAId);
      const A = findTeam(preparedNorm, myId);
      const assessments = assessLeague(preparedNorm, { slots, league, ...options });
      const assessmentById = new Map(assessments.map(r => [String(r.teamId), r]));
      const objectiveSource = input.objective ? 'manager-selected' : 'engine-assessment';
      const recommended = assessmentById.get(String(A.rosterId)).assessment;
      const objective = objectiveId(input.objective, recommended.recommendedObjective);
      let B = null;
      let partnerAutoSelected = false;
      if (input.partnerRosterId != null && String(input.partnerRosterId) !== '') B = findTeam(preparedNorm, input.partnerRosterId);
      else if (input.teamBId != null) B = findTeam(preparedNorm, input.teamBId);
      else {
        const choices = preparedNorm.filter(t => String(t.rosterId) !== String(A.rosterId) && !t.vacant);
        if (choices.length) { B = choices[0]; partnerAutoSelected = true; }
      }
      if (!B) throw new Error('No eligible partner franchise available');
      if (String(B.rosterId) === String(A.rosterId)) throw new Error('Partner must be a different franchise');
      if (partnerAutoSelected) {
        let best = B, bestScore = -Infinity;
        const myNeeds = assessmentById.get(String(A.rosterId)).fullMetrics.needs;
        const mySurplus = assessmentById.get(String(A.rosterId)).fullMetrics.surpluses;
        for (const cand of preparedNorm.filter(t => String(t.rosterId) !== String(A.rosterId) && !t.vacant)) {
          const m = assessmentById.get(String(cand.rosterId)).fullMetrics;
          const s = myNeeds.filter(p => m.surpluses.includes(p)).length + mySurplus.filter(p => m.needs.includes(p)).length + (m.capital.knownValue > 0 ? 0.1 : 0);
          if (s > bestScore) { bestScore = s; best = cand; }
        }
        B = best;
      }
      const beforeMy = assessmentById.get(String(A.rosterId)).fullMetrics;
      const beforePartner = assessmentById.get(String(B.rosterId)).fullMetrics;
      const partnerObjective = objectiveId(input.partnerObjective, assessmentById.get(String(B.rosterId)).assessment.recommendedObjective);
      const medians = leagueProductionMedians(preparedNorm);
      const ctx = { slots, league, options, objective, partnerObjective, beforeMy, beforePartner, medians, mediansByPos: medians, needsA: beforeMy.needs, surplusesA: beforeMy.surpluses };
      const maxEvaluations = Number.isInteger(options.maxEvaluations) && options.maxEvaluations > 0 ? options.maxEvaluations : 240;
      const deadlineMs = isNum(options.deadlineMs) && options.deadlineMs > 0 ? options.deadlineMs : 350;
      const maxPerSide = Contracts.positiveInteger(options.maxPerSide) || 3;
      const exhaustive = options.exhaustive === true;
      const wantMax = options.maxPackageSize ?? maxPerSide;
      const startedAt = clock();
      let evaluations = 0, generated = 0, truncated = false, truncationReason = null;
      const candidateMap = new Map();
      const candidates = [];
      const invalidAttempts = [];
      let smallPoolComplete = false;
      const budgetLeft = () => {
        if (evaluations >= maxEvaluations) { truncated = true; truncationReason = truncationReason || 'max-evaluations'; return false; }
        if (clock() - startedAt >= deadlineMs) { truncated = true; truncationReason = truncationReason || 'deadline'; return false; }
        return true;
      };
      function tagsFor(give, get, tags, result) {
        const set = new Set(tags || []);
        if (!give.some(a => a.type === 'pick')) set.add('retain-picks');
        if (give.some(a => a.type === 'player' && isDepreciatingAsset(a))) set.add('sell-depreciating');
        if (get.some(a => isUndervaluedAsset(a, medians))) set.add('acquire-undervalued');
        const starterIds = new Set(beforeMy.starters.filter(s => s.id != null).map(s => String(s.id)));
        if (give.length && give.every(a => a.type === 'pick' || !starterIds.has(String(a.id)) || beforeMy.surpluses.includes(a.pos)) && give.some(a => a.type === 'pick' || (a.type === 'player' && !starterIds.has(String(a.id))))) set.add('substitute-expendable');
        if (result && result.depthProtected && result.outcome && result.outcome.lineupDelta >= 0) set.add('protect-depth');
        return [...set];
      }
      function consider(tag, give, get, extraTags) {
        if (!give.length || !get.length) return null;
        const gk = give.map(assetKey).filter(Boolean).sort().join('|'), rk = get.map(assetKey).filter(Boolean).sort().join('|');
        const key = gk + '=>' + rk;
        if (candidateMap.has(key)) { const old = candidateMap.get(key); for (const x of [...(extraTags || []), tag]) if (x && !old.tags.includes(x)) old.tags.push(x); return old; }
        generated++;
        if (!budgetLeft()) return null;
        const res = evaluateOptimizerCandidate(prepared, A, B, give, get, ctx);
        evaluations++;
        if (!res.valid) { invalidAttempts.push({ tag, errors: res.errors }); return null; }
        const item = { id: 'c' + (candidates.length + 1), key: gk + '=>' + rk, ...res, tags: tagsFor(give, get, [tag, ...(extraTags || [])], res) };
        item.utility = item.objectiveUtility;
        item.improvesOverDoNothing = item.utility > 0.02;
        item.acceptanceAssumption = false;
        candidateMap.set(key, item); candidates.push(item);
        return item;
      }

      const proposedIn = input.proposed || input.trade || null;
      let proposedResolved = null, proposedRecord = null;
      if (proposedIn) {
        const check = validateTrade(preparedNorm, { teamAId: A.rosterId, teamBId: B.rosterId, giveA: proposedIn.giveA ?? proposedIn.give ?? [], giveB: proposedIn.giveB ?? proposedIn.get ?? [] }, { ...options, slots, league });
        if (check.valid) {
          proposedResolved = { give: check.resolved.giveA, get: check.resolved.giveB };
          const p = consider('proposed', proposedResolved.give, proposedResolved.get, ['proposed']);
          proposedRecord = p || null;
        } else {
          proposedRecord = { id: 'proposed', valid: false, tags: ['proposed'], errors: check.errors, give: [], get: [], acceptanceAssumption: false };
        }
      }

      if (exhaustive) {
        const myPool = [...A.assets];
        const theirPool = [...B.assets];
        outer: for (let gs = 1; gs <= Math.min(wantMax, myPool.length); gs++) {
          for (const g of combos(myPool, gs)) {
            for (let rs = 1; rs <= Math.min(wantMax, theirPool.length); rs++) {
              for (const r of combos(theirPool, rs)) {
                consider('exhaustive', g.slice(), r.slice(), ['exhaustive']);
                if (truncated) break outer;
              }
            }
          }
        }
      } else {
        const give = proposedResolved ? proposedResolved.give : [];
        const get = proposedResolved ? proposedResolved.get : [];
        if (proposedResolved) {
          for (let i = 0; i < give.length && !truncated; i++) if (give.length > 1) consider('remove-compensation', give.filter((_, j) => j !== i), get, ['remove-compensation']);
          for (let i = 0; i < get.length && !truncated; i++) if (get.length > 1) consider('remove-compensation', give, get.filter((_, j) => j !== i), ['remove-compensation']);
          for (const g of give) {
            if (truncated) break;
            const subs = A.assets.filter(a => a.type === g.type && (g.type === 'pick' || a.pos === g.pos) && assetKey(a) !== assetKey(g) && valueOf(a) < valueOf(g) * 0.92 && valueOf(a) >= valueOf(g) * 0.35).sort((x, y) => valueOf(y) - valueOf(x)).slice(0, 2);
            for (const sub of subs) { consider('lower-cost', give.map(x => assetKey(x) === assetKey(g) ? sub : x), get, ['lower-cost']); consider('substitute-expendable', give.map(x => assetKey(x) === assetKey(g) ? sub : x), get, ['substitute-expendable']); }
          }
          for (const r of get) {
            if (truncated) break;
            const cheaper = B.assets.filter(a => a.type === 'player' && r.type === 'player' && a.pos === r.pos && assetKey(a) !== assetKey(r) && valueOf(a) > 0 && valueOf(a) <= valueOf(r) * 0.9 && (!r.ppgKnown || !a.ppgKnown || a.ppg >= r.ppg * 0.75)).sort((x, y) => valueOf(x) - valueOf(y)).slice(0, 2);
            for (const sub of cheaper) { consider('lower-cost', give, get.map(x => assetKey(x) === assetKey(r) ? sub : x), ['lower-cost', 'comparable-cheaper']); consider('comparable-cheaper', give, get.map(x => assetKey(x) === assetKey(r) ? sub : x), ['comparable-cheaper']); }
            const subPick = r.type === 'player' ? B.picks.find(pk => pk.valueKnown && pk.value > 0 && pk.value <= valueOf(r) * 0.85 && pk.value >= valueOf(r) * 0.35) : null;
            if (subPick) consider('lower-cost', give, get.map(x => assetKey(x) === assetKey(r) ? subPick : x), ['lower-cost']);
          }
          const starterIds = new Set(beforeMy.starters.filter(s => s.id != null).map(s => String(s.id)));
          for (const g of give) {
            if (truncated) break;
            if (g.type === 'player' && starterIds.has(String(g.id))) {
              const bench = A.assets.filter(a => a.type === 'player' && !starterIds.has(String(a.id)) && assetKey(a) !== assetKey(g) && valueOf(a) >= valueOf(g) * 0.5 && valueOf(a) <= valueOf(g) * 1.15).sort((x, y) => valueOf(y) - valueOf(x)).slice(0, 2);
              for (const sub of bench) consider('substitute-expendable', give.map(x => assetKey(x) === assetKey(g) ? sub : x), get, ['substitute-expendable']);
            }
            if (g.type === 'pick') {
              const players = A.assets.filter(a => a.type === 'player' && assetKey(a) !== assetKey(g) && valueOf(a) >= valueOf(g) * 0.5 && valueOf(a) <= valueOf(g) * 1.2).sort((x, y) => valueOf(x) - valueOf(y)).slice(0, 2);
              for (const sub of players) consider('retain-picks', give.map(x => assetKey(x) === assetKey(g) ? sub : x), get, ['retain-picks']);
            }
            if (g.type === 'player' && !starterIds.has(String(g.id))) {
              const alt = A.assets.find(a => a.type === 'pick' && valueOf(a) >= valueOf(g) * 0.5 && valueOf(a) <= valueOf(g) * 1.2) || A.assets.find(a => a.type === 'player' && a.pos !== g.pos && beforeMy.surpluses.includes(a.pos) && valueOf(a) >= valueOf(g) * 0.5 && valueOf(a) <= valueOf(g) * 1.2);
              if (alt) consider('protect-depth', give.map(x => assetKey(x) === assetKey(g) ? alt : x), get, ['protect-depth']);
            }
          }
        }

        const starterIds = new Set(beforeMy.starters.filter(s => s.id != null).map(s => String(s.id)));
        const benchA = A.assets.filter(a => a.type === 'pick' || !starterIds.has(String(a.id)) || beforeMy.surpluses.includes(a.pos));
        const expendableA = (benchA.length >= 2 ? benchA : A.assets.slice()).sort((a, b) => (a.type === 'pick' ? 0 : 1) - (b.type === 'pick' ? 0 : 1) || valueOf(a) - valueOf(b)).slice(0, 12);
        const theirPlayers = B.assets.filter(a => a.type === 'player').sort((a, b) => (beforeMy.needs.includes(b.pos) ? 1 : 0) - (beforeMy.needs.includes(a.pos) ? 1 : 0) || valueOf(b) - valueOf(a));
        const theirPool = [...theirPlayers.slice(0, 9), ...B.picks.slice(0, 4)];
        const targets = theirPlayers.slice(0, 10);
        const needs = beforeMy.needs.length ? beforeMy.needs : Object.entries(beforeMy.posPct || {}).sort((a, b) => a[1] - b[1]).slice(0, 2).map(([k]) => k.toUpperCase());
        const starterQualityAt = pos => beforeMy.positions[pos]?.starterQuality ?? null;

        for (const t of targets.slice(0, 8)) {
          if (truncated) break;
          const current = starterQualityAt(t.pos);
          const isUpgrade = needs.includes(t.pos) || (t.ppgKnown && (current == null || t.ppg > current + 0.5));
          if (!isUpgrade) continue;
          for (const k of [2, 3]) {
            if (expendableA.length < k) continue;
            for (const c of closestCombos(expendableA, k, valueOf(t) * 0.92, 2)) if (c.total >= valueOf(t) * 0.55) consider('consolidate-depth', c.combo, [t], ['consolidate-depth']);
            if (truncated) break;
          }
        }
        if (needs.length >= 2) {
          const first = theirPlayers.filter(p => p.pos === needs[0]).slice(0, 2);
          const second = theirPlayers.filter(p => p.pos === needs[1]).slice(0, 2);
          for (const a of first) for (const b of second) {
            if (truncated) break;
            const target = valueOf(a) + valueOf(b);
            for (const k of [1, 2]) {
              if (expendableA.length < k) continue;
              for (const c of closestCombos(expendableA, k, target * 0.92, 2)) if (c.total >= target * 0.55) consider('multi-need', c.combo, [a, b], ['multi-need']);
            }
          }
        }
        for (const t of targets.slice(0, 7)) {
          if (truncated) break;
          for (const c of closestCombos(expendableA, 1, valueOf(t) * 0.9, 2)) if (c.total >= valueOf(t) * 0.55) consider('single-upgrade', c.combo, [t], ['single-upgrade']);
          const cheaper = B.assets.filter(a => a.type === 'player' && a.pos === t.pos && assetKey(a) !== assetKey(t) && valueOf(a) > 0 && valueOf(a) <= valueOf(t) * 0.85 && (!t.ppgKnown || !a.ppgKnown || a.ppg >= t.ppg * 0.7)).sort((x, y) => valueOf(y) - valueOf(x)).slice(0, 2);
          for (const alt of cheaper) {
            for (const c of closestCombos(expendableA, 1, valueOf(alt) * 0.9, 1)) if (c.total >= valueOf(alt) * 0.55) consider('comparable-cheaper', c.combo, [alt], ['comparable-cheaper']);
            for (const c of closestCombos(expendableA, 2, valueOf(alt) * 0.9, 1)) if (c.total >= valueOf(alt) * 0.55) consider('lower-cost', c.combo, [alt], ['lower-cost']);
          }
          const playersOnly = A.assets.filter(a => a.type === 'player' && assetKey(a) !== assetKey(t));
          for (const c of closestCombos(playersOnly.slice(0, 10), 1, valueOf(t) * 0.9, 1)) if (c.total >= valueOf(t) * 0.55) consider('retain-picks', c.combo, [t], ['retain-picks']);
          if (!A.picks.length) consider('retain-picks', [A.assets.filter(a => a.type === 'player')[0]].filter(Boolean), [t], ['retain-picks']);
        }
        const myVets = A.assets.filter(a => a.type === 'player' && a.ageKnown && (isDepreciatingAsset(a) || (CLIFF[a.pos] != null && a.age >= CLIFF[a.pos] - 2))).sort((a, b) => b.age - a.age || valueOf(b) - valueOf(a)).slice(0, 5);
        const theirFuture = [...B.picks.filter(p => p.valueKnown && p.value > 0).sort((a, b) => valueOf(b) - valueOf(a)), ...theirPlayers.filter(p => p.ageKnown && p.age <= 24).sort((a, b) => valueOf(b) - valueOf(a))].slice(0, 8);
        for (const v of myVets) {
          if (truncated) break;
          for (const c of closestCombos(theirFuture, 1, valueOf(v) * 0.85, 2)) consider('vet-to-capital', [v], c.combo, ['vet-to-capital', 'sell-depreciating']);
          if (theirFuture.length >= 2) for (const c of closestCombos(theirFuture, 2, valueOf(v) * 0.95, 1)) consider('vet-to-capital', [v], c.combo, ['vet-to-capital', 'sell-depreciating']);
        }
        const undervalued = B.assets.filter(a => isUndervaluedAsset(a, medians)).sort((a, b) => valueOf(b) - valueOf(a)).slice(0, 5);
        for (const u of undervalued) {
          if (truncated) break;
          for (const k of [1, 2]) {
            if (expendableA.length < k) continue;
            for (const c of closestCombos(expendableA, k, valueOf(u) * 0.9, 1)) if (c.total >= valueOf(u) * 0.55) consider('acquire-undervalued', c.combo, [u], ['acquire-undervalued']);
          }
        }
        for (const t of targets.slice(0, 4)) {
          if (truncated) break;
          const cheaper = B.assets.filter(a => a.type === 'player' && a.pos === (t.pos || '') && assetKey(a) !== assetKey(t) && valueOf(a) > 0 && valueOf(a) <= valueOf(t) * 0.92).sort((a, b) => valueOf(b) - valueOf(a))[0];
          if (cheaper) {
            const mine = expendableA.filter(a => valueOf(a) > 0 && valueOf(a) <= valueOf(cheaper) * 0.95).sort((a, b) => valueOf(b) - valueOf(a))[0];
            if (mine) consider('lower-cost', [mine], [cheaper], ['lower-cost']);
          }
        }
        // Generic single-piece and two-for-one coverage: catches legal improvements in
        // small pools or shallow need profiles where the specialised categories find few
        // candidates. Runs last so the bounded deadline still prioritises the categories.
        const genericGets = [...theirPlayers.slice(0, 8), ...B.picks.filter(pk => pk.valueKnown && pk.value > 0).slice(0, 4)];
        for (const g of expendableA.slice(0, 8)) {
          if (truncated) break;
          for (const r of genericGets) {
            if (truncated) break;
            const ratio = valueOf(g) / Math.max(1, valueOf(r));
            if (ratio >= 0.45 && ratio <= 1.65) consider('single-piece', [g], [r], ['lower-cost']);
          }
        }
        for (const r of genericGets.slice(0, 8)) {
          if (truncated) break;
          if (expendableA.length < 2) continue;
          for (const c of closestCombos(expendableA, 2, valueOf(r) * 0.92, 1)) if (c.total >= valueOf(r) * 0.5) consider('consolidate-depth', c.combo, [r], ['consolidate-depth']);
          if (expendableA.length >= 2) {
            const pair = expendableA.slice(0, 2);
            if (valueOf(pair[0]) + valueOf(pair[1]) >= valueOf(r) * 0.45) consider('two-for-one', pair, [r], ['consolidate-depth']);
          }
        }
        // When the legal package space is tiny, finish it completely inside the same
        // bounds and report that the small-pool search was complete.
        const nC = (n, k) => { if (k < 0 || k > n) return 0; let r = 1; for (let i = 1; i <= k; i++) r = r * (n - k + i) / i; return Math.round(r); };
        const myN = A.assets.length, theirN = B.assets.length, cap = Math.min(wantMax, 4);
        let space = 0; for (let gs = 1; gs <= Math.min(cap, myN); gs++) for (let rs = 1; rs <= Math.min(cap, theirN); rs++) space += nC(myN, gs) * nC(theirN, rs);
        if (space > 0 && space <= 400 && !truncated) {
          smallPoolComplete = true; outerSmall: for (let gs = 1; gs <= Math.min(cap, myN); gs++) {
            for (const g of combos(A.assets, gs)) {
              for (let rs = 1; rs <= Math.min(cap, theirN); rs++) {
                for (const r of combos(B.assets, rs)) {
                  consider('small-pool-complete', g.slice(), r.slice(), ['small-pool-complete']);
                  if (truncated) { smallPoolComplete = false; break outerSmall; }
                }
              }
            }
          }
        }
        void theirPool;
      }

      // Pareto efficiency over valid trade candidates plus doing nothing.
      const validCandidates = candidates.filter(c => c.valid);
      const doNothingTemp = { id: 'do-nothing', key: 'do-nothing', valid: true, outcome: { lineupDelta: 0, depthDelta: 0, futureDelta: 0, capitalDelta: 0, youthDelta: 0, marketValueDelta: 0 } };
      const paretoAll = computePareto([...validCandidates, doNothingTemp]);
      const doNothingDominated = paretoAll.dominated.includes('do-nothing');
      const doNothing = summaryDoNothing(beforeMy);
      doNothing.paretoEfficient = !doNothingDominated;
      const candidateById = new Map([...validCandidates, doNothingTemp].map(c => [c.id, c]));
      const keyOfId = id => (candidateById.get(id)?.key) || (id === 'do-nothing' ? 'do-nothing' : null);
      doNothing.pareto = { frontier: paretoAll.frontier.filter(id => id !== 'do-nothing'), dominated: paretoAll.dominated.filter(id => id !== 'do-nothing'), frontierKeys: paretoAll.frontier.map(keyOfId), dominatedKeys: paretoAll.dominated.map(keyOfId), dimensions: paretoAll.dimensions, includesDoNothing: true };
      for (const c of validCandidates) if (c.dominatedBy.includes('do-nothing')) c.improvesOverDoNothing = false;
      const proposedCandidate = validCandidates.find(c => c.tags.includes('proposed')) || null;
      if (proposedCandidate) proposedRecord = proposedCandidate;
      else if (proposedIn && !proposedRecord) proposedRecord = { id: 'proposed', valid: false, errors: [{ code: 'invalid-proposed', message: 'Proposed package is not a legal trade.' }], tags: ['proposed'], acceptanceAssumption: false };
      const safe = validCandidates.filter(c => !c.partner.damagesPartner && !(c.outcome.lineupDelta < 0 && c.utility <= 0));
      const scoreSort = (a, b) => (Number(b.utility) + (b.partner.damagesPartner ? -1 : 0)) - (Number(a.utility) + (a.partner.damagesPartner ? -1 : 0)) || a.id.localeCompare(b.id);
      const ranked = [...validCandidates].sort(scoreSort);
      const bestSafe = [...safe].sort(scoreSort)[0] || null;
      const bestAny = ranked[0] || null;
      const bestRecommended = bestSafe && bestSafe.utility > 0.02 ? bestSafe : null;
      const categoriesDef = [
        ['lower-cost', 'lower-cost'], ['remove-compensation', 'remove-compensation'], ['substitute-expendable', 'substitute-expendable'],
        ['comparable-cheaper', 'comparable-cheaper'], ['consolidate-depth', 'consolidate-depth'], ['multi-need', 'multi-need'],
        ['retain-picks', 'retain-picks'], ['vet-to-capital', 'vet-to-capital'], ['protect-depth', 'protect-depth'],
        ['sell-depreciating', 'sell-depreciating'], ['acquire-undervalued', 'acquire-undervalued']
      ];
      const pickBest = list => [...list].sort(scoreSort)[0] || null;
      const categories = { 'do-nothing': doNothing, proposed: proposedRecord };
      const categoryStatus = {};
      for (const [key, tag] of categoriesDef) {
        const hit = pickBest(validCandidates.filter(c => c.tags.includes(tag) && !c.tags.includes('exhaustive')));
        categories[key] = hit || null;
        categoryStatus[key] = hit ? { status: 'found', candidateId: hit.id, utility: hit.utility } : { status: exhaustive ? 'not-present-in-exhaustive-set' : 'no-valid-candidate-within-bounds', reason: 'No legal package of this type was generated inside the runtime and pool limits.' };
      }
      const alternatives = ranked.slice(0, 15);
      const recommendation = bestRecommended ? {
        action: 'trade', candidateId: bestRecommended.id,
        rationale: `Best measured alternative inside the search bounds (${OBJECTIVES[objective].label}): lineup ${bestRecommended.outcome.lineupDelta >= 0 ? '+' : ''}${bestRecommended.outcome.lineupDelta.toFixed(2)} PPG, depth ${bestRecommended.outcome.depthDelta >= 0 ? '+' : ''}${bestRecommended.outcome.depthDelta.toFixed(2)}, known draft-capital change ${Math.round(bestRecommended.outcome.capitalDelta).toLocaleString('en-US')}.`, acceptanceAssumption: false
      } : {
        action: 'do-nothing', candidateId: 'do-nothing',
        rationale: bestAny ? (bestAny.utility > 0.02 ? 'The measured gain required damaging the partner under the engine objective; no recommended trade.' : 'No valid alternative beat doing nothing by the required margin inside the search bounds.') : 'No valid trade alternative was found inside the search bounds.', acceptanceAssumption: false
      };
      const runtimeMs = Math.max(0, clock() - startedAt);
      return {
        schemaVersion: 'vault-strategy-optimizer-v1', engineVersion: VERSION,
        myRosterId: A.rosterId, partnerRosterId: B.rosterId, partnerAutoSelected,
        objective: { selected: objective, label: OBJECTIVES[objective].label, source: objectiveSource, weights: OBJECTIVES[objective].weights, weightsStatus: 'provisional policy weights, not calibrated probabilities' },
        assessment: { myTeam: { assessment: assessmentById.get(String(A.rosterId)).assessment, leagueContext: assessmentById.get(String(A.rosterId)).leagueContext, metrics: compactMetrics(beforeMy) }, partner: { assessment: assessmentById.get(String(B.rosterId)).assessment, leagueContext: assessmentById.get(String(B.rosterId)).leagueContext, metrics: compactMetrics(beforePartner) } },
        doNothing, proposed: proposedRecord,
        alternatives, categories, categoryStatus,
        pareto: { frontier: paretoAll.frontier.filter(id => id !== 'do-nothing'), dominated: paretoAll.dominated.filter(id => id !== 'do-nothing'), frontierKeys: paretoAll.frontier.map(keyOfId).filter(Boolean), dominatedKeys: paretoAll.dominated.map(keyOfId).filter(Boolean), dominatedCount: paretoAll.dominated.filter(id => id !== 'do-nothing').length, frontierCount: paretoAll.frontier.filter(id => id !== 'do-nothing').length, doNothingParetoEfficient: !doNothingDominated, dimensions: paretoAll.dimensions, dimensionsNote: 'Lineup PPG, depth proxy, future projection, known pick value, youth and known market value; each is a separate dimension, not a composite grade.' },
        recommendation,
        bestAlternative: bestAny ? bestAny.id : null,
        search: { evaluations, validCandidates: validCandidates.length, candidatesGenerated: generated, invalidAttempts: invalidAttempts.length, truncated, truncationReason, runtimeMs: round(runtimeMs, 2), exhaustive, smallPoolComplete, limits: { maxEvaluations, deadlineMs, maxPerSide, maxPackageSize: wantMax, pools: { myAssets: A.assets.length, partnerAssets: B.assets.length } }, method: exhaustive ? 'complete enumeration of all non-empty packages up to maxPackageSize per side' : 'bounded category search: proposed variants, consolidations, multi-need, comparable-cheaper, pick retention, veteran conversion, undervalued acquisition and depth protection' },
        limitations: [
          'Policy weights are transparent provisional preferences, not historically calibrated predictions.',
          'Opposing-manager willingness is unknown; measured partner fit is not acceptance.',
          'The default search is bounded by evaluations and wall-clock time; searchComplete is reported as exhaustive=false and truncation is flagged.',
          'Missing player projections, ages and unpriced picks stay unknown and are not silently converted to zero value.',
          'Future projection years come from the existing Vault contention-window model; no championship probability is produced here.',
          'No official pricing, grading weights or Vault Values are changed.'
        ]
      };
    }

    /* ---------- League-wide measured partner intelligence ---------- */
    function partnerIntelligence(input = {}) {
      const t0 = clock();
      const options = input.options || {};
      const slots = input.slots || options.slots || [];
      const league = input.league || {};
      const preparedNorm = normalizeTeams(input.teams || [], slots, league, options);
      const A = findTeam(preparedNorm, input.myRosterId ?? input.teamAId);
      const assessments = assessLeague(preparedNorm, { slots, league, ...options });
      const byId = new Map(assessments.map(r => [String(r.teamId), r]));
      const mineRow = byId.get(String(A.rosterId));
      const objective = objectiveId(input.objective, mineRow.assessment.recommendedObjective);
      const beforeMy = mineRow.fullMetrics;
      const medians = leagueProductionMedians(preparedNorm);
      const maxEvaluations = Number.isInteger(options.maxPartnerEvaluations) && options.maxPartnerEvaluations > 0 ? options.maxPartnerEvaluations : 48;
      const deadlineMs = isNum(options.deadlineMs) && options.deadlineMs > 0 ? options.deadlineMs : 500;
      let evaluations = 0, truncated = false, truncationReason = null;
      const startedAt = clock();
      const budgetLeft = () => { if (evaluations >= maxEvaluations) { truncated = true; truncationReason = truncationReason || 'max-partner-evaluations'; return false; } if (clock() - startedAt >= deadlineMs) { truncated = true; truncationReason = truncationReason || 'deadline'; return false; } return true; };
      const capDraftAvg = mean(preparedNorm.map(t => byId.get(String(t.rosterId)).fullMetrics.capital.draftQuality)) || 0;
      const capAgeAvg = mean(preparedNorm.map(t => byId.get(String(t.rosterId)).fullMetrics.age.weighted).filter(isNum));
      const myStarterIds = new Set(beforeMy.starters.filter(s => s.id != null).map(s => String(s.id)));
      const excluded = [], partners = [];
      for (const B of preparedNorm) {
        if (String(B.rosterId) === String(A.rosterId)) continue;
        const row = byId.get(String(B.rosterId));
        if (B.vacant === true || B.archived === true) { excluded.push({ teamId: B.rosterId, teamName: teamLabel(B), reason: 'vacant-or-archived-franchise' }); continue; }
        if (!B.assets.length) { excluded.push({ teamId: B.rosterId, teamName: teamLabel(B), reason: 'no-roster-assets' }); continue; }
        const bm = row.fullMetrics;
        const partnerObjective = row.assessment.recommendedObjective;
        const myNeedsPartnerFills = beforeMy.needs.filter(pos => bm.surpluses.includes(pos));
        const partnerNeedsIFill = bm.needs.filter(pos => beforeMy.surpluses.includes(pos));
        const swapDirections = [];
        for (const pos of partnerNeedsIFill) for (const outPos of myNeedsPartnerFills) if (pos !== outPos) swapDirections.push({ iSend: pos, iReceive: outPos });
        const theirBench = B.plist.filter(p => !new Set(bm.starters.filter(s => s.id != null).map(s => String(s.id))).has(String(p.id)) && p.valueKnown && p.value > 0).sort((a, b) => b.value - a.value);
        const myBench = A.plist.filter(p => !myStarterIds.has(String(p.id)) && p.valueKnown && p.value > 0).sort((a, b) => b.value - a.value);
        const theirExpendable = [...theirBench, ...B.picks.filter(p => p.valueKnown && p.value > 0)].sort((a, b) => valueOf(b) - valueOf(a));
        const myExpendable = [...myBench, ...A.picks.filter(p => p.valueKnown && p.value > 0)].sort((a, b) => valueOf(b) - valueOf(a));
        const contenderWithExcessCapital = (row.assessment.criteria.strongNow || ['contend', 'retool'].includes(partnerObjective)) && row.assessment.criteria.richPicks && bm.future.inWindowYears != null && bm.future.inWindowYears >= 2;
        const rebuildingWithVeterans = ['rebuild', 'accumulate_picks', 'sell_depreciating'].includes(partnerObjective) && B.plist.some(p => isDepreciatingAsset(p) || (CLIFF[p.pos] != null && p.ageKnown && p.age >= CLIFF[p.pos] - 2));
        const reasons = [];
        if (myNeedsPartnerFills.length) reasons.push(`partner surplus positions (${bm.surpluses.join('/')}) cover your needs (${myNeedsPartnerFills.join('/')})`);
        if (partnerNeedsIFill.length) reasons.push(`your surplus (${beforeMy.surpluses.join('/')}) covers partner needs (${partnerNeedsIFill.join('/')})`);
        if (swapDirections.length) reasons.push(`${swapDirections.length} two-way positional swap direction${swapDirections.length === 1 ? '' : 's'}`);
        if (contenderWithExcessCapital) reasons.push('contender-profile roster with above-average draft opportunity');
        if (rebuildingWithVeterans) reasons.push('rebuild-profile roster holding productive or aging veterans');
        if (bm.capital.knownValue > 0) reasons.push(`holds ${bm.capital.pickCount} future pick${bm.capital.pickCount === 1 ? '' : 's'} (${bm.capital.unpricedPicks} unpriced)`);
        if (!reasons.length) reasons.push('no measured positional complement found');
        const ageGap = isNum(beforeMy.age.weighted) && isNum(bm.age.weighted) ? Math.abs(beforeMy.age.weighted - bm.age.weighted) : null;
        const capGap = bm.capital.draftQuality - beforeMy.capital.draftQuality;
        let score = 2 * swapDirections.length + myNeedsPartnerFills.length * 0.75 + partnerNeedsIFill.length * 0.75 + (contenderWithExcessCapital ? 1 : 0) + (rebuildingWithVeterans ? 0.75 : 0) + (ageGap != null && ageGap >= 1.5 ? 0.4 : 0) + (isNum(capGap) && Math.abs(capGap) >= 0.35 ? 0.3 : 0);
        score = Math.round(score * 100) / 100;
        const band = score >= 4 ? 'strong-measured-complement' : score >= 1.5 ? 'moderate-measured-complement' : 'limited-measured-complement';
        const compatibility = {
          score, band, measuredOnly: true, willingness: 'unknown',
          components: { myNeedsPartnerFills, partnerNeedsIFill, swapDirections, partnerSurpluses: bm.surpluses, partnerNeeds: bm.needs, contenderWithExcessCapital, rebuildingWithVeterans, ageGap: round(ageGap, 2), draftOpportunityGap: round(capGap, 3), theirBenchValue: theirExpendable.reduce((s, a) => s + (a.valueKnown ? a.value : 0), 0) },
          reasons, note: 'Measured roster compatibility only. Willingness, negotiation stance and acceptance are unobserved.'
        };
        const packages = [];
        const packageSeen = new Set();
        const ctx = { slots, league, options, objective, partnerObjective, beforeMy, beforePartner: bm, medians, mediansByPos: medians, needsA: beforeMy.needs, surplusesA: beforeMy.surpluses };
        const tryPackage = (tag, give, get) => {
          if (truncated || !give.length || !get.length) return;
          const key = give.map(assetKey).sort().join('|') + '=>' + get.map(assetKey).sort().join('|');
          if (packageSeen.has(key)) return;
          packageSeen.add(key);
          if (!budgetLeft()) return;
          const res = evaluateOptimizerCandidate({ norm: preparedNorm }, A, B, give, get, ctx);
          evaluations++;
          if (!res.valid) return;
          const mineU = res.objectiveUtility, theirsU = res.partner.utility == null ? null : res.partner.utility;
          if (res.partner.damagesPartner) return;
          packages.push({ id: 'p' + (packages.length + 1), tag, give: res.give, get: res.get, objectiveUtility: mineU, partnerUtility: res.partner.utility, partnerImpact: res.partner.classification, mutual: mineU > 0.01 && isNum(res.partner.utility) && res.partner.utility > 0.01, outcome: res.outcome, partnerOutcome: res.partner.outcome, guardrails: res.guardrails, acceptanceAssumption: false });
        };
        // Directed 1-for-1 swaps that fit both observable positional profiles.
        for (const dir of swapDirections.slice(0, 4)) {
          // Prefer expendable bench assets first, then the cheapest starters at the surplus position, so a swap does not needlessly strip a core starter.
          const sendPool = A.plist.filter(p => p.pos === dir.iSend && (beforeMy.surpluses.includes(p.pos) || !myStarterIds.has(String(p.id))) && valueOf(p) > 0)
            .sort((a, b) => (myStarterIds.has(String(a.id)) ? 1 : 0) - (myStarterIds.has(String(b.id)) ? 1 : 0) || valueOf(a) - valueOf(b)).slice(0, 4);
          const getPool = B.plist.filter(p => p.pos === dir.iReceive && (bm.surpluses.includes(p.pos) || theirBench.some(x => assetKey(x) === assetKey(p))) && valueOf(p) > 0)
            .sort((a, b) => (theirBench.some(x => assetKey(x) === assetKey(a)) ? 0 : 1) - (theirBench.some(x => assetKey(x) === assetKey(b)) ? 0 : 1) || valueOf(a) - valueOf(b)).slice(0, 4);
          for (const give of sendPool) for (const get of getPool) {
            const ratio = valueOf(give) / Math.max(1, valueOf(get));
            if (ratio >= 0.55 && ratio <= 1.55) tryPackage('positional-swap', [give], [get]);
          }
        }
        // Partner prospect of acquiring a productive veteran for future capital.
        if (contenderWithExcessCapital) {
          const vets = A.plist.filter(p => (p.valueKnown && p.value > 0 && p.ppgKnown && p.ppg >= 8 && !myStarterIds.has(String(p.id))) || isDepreciatingAsset(p)).sort((a, b) => (b.ppg || 0) - (a.ppg || 0)).slice(0, 3);
          const future = B.picks.filter(p => p.valueKnown && p.value > 0).sort((a, b) => valueOf(a) - valueOf(b)).slice(0, 3);
          for (const v of vets) for (const pk of future) { const ratio = valueOf(pk) / Math.max(1, valueOf(v)); if (ratio >= 0.55 && ratio <= 1.35) tryPackage('veteran-to-capital', [v], [pk]); }
        }
        // Rebuilder holding veterans: send young asset or pick for a veteran.
        if (rebuildingWithVeterans) {
          const vets = B.plist.filter(p => isDepreciatingAsset(p) && valueOf(p) > 0).sort((a, b) => valueOf(b) - valueOf(a)).slice(0, 3);
          const future = [...A.picks.filter(p => p.valueKnown && p.value > 0).sort((a, b) => valueOf(a) - valueOf(b)), ...myBench.filter(p => p.ageKnown && p.age <= 24).sort((a, b) => valueOf(a) - valueOf(b))].slice(0, 4);
          for (const v of vets) for (const f of future) { const ratio = valueOf(f) / Math.max(1, valueOf(v)); if (ratio >= 0.5 && ratio <= 1.45) tryPackage('young-for-veteran', [f], [v]); }
        }
        // Consolidation: partner bench or pick plus my depth for one of their starters.
        if (myNeedsPartnerFills.length && myExpendable.length >= 2) {
          const target = B.plist.filter(p => beforeMy.needs.includes(p.pos) && valueOf(p) > 0).sort((a, b) => valueOf(a) - valueOf(b))[0];
          if (target) {
            const mine = myExpendable.filter(a => valueOf(a) > 0).slice(0, 6);
            for (const c of closestCombos(mine, 2, valueOf(target) * 0.85, 1)) if (c.total >= valueOf(target) * 0.5) tryPackage('consolidate-depth', c.combo, [target]);
          }
        }
        packages.sort((a, b) => (b.mutual ? 1 : 0) - (a.mutual ? 1 : 0) || (b.objectiveUtility || 0) - (a.objectiveUtility || 0));
        partners.push({
          teamId: B.rosterId, teamName: teamLabel(B), eligibility: 'eligible', managerStatus: B.ownerId == null && !(B.coOwners && B.coOwners.length) ? 'ownerId-not-recorded' : 'owner-recorded',
          assessment: { recommendedObjective: partnerObjective, rationale: row.assessment.rationale, signals: row.assessment.signals },
          metrics: compactMetrics(bm), compatibility,
          expendable: theirExpendable.slice(0, 5).map(assetBrief),
          mutualNeeds: { iReceive: myNeedsPartnerFills, theyReceive: partnerNeedsIFill },
          packages: packages.slice(0, 3),
          packageSearch: { evaluated: packages.length, truncated: truncated || undefined, willingness: 'unknown' }
        });
      }
      partners.sort((a, b) => b.compatibility.score - a.compatibility.score || b.packages.filter(p => p.mutual).length - a.packages.filter(p => p.mutual).length || String(a.teamName).localeCompare(String(b.teamName)));
      return {
        schemaVersion: 'vault-strategy-partners-v1', engineVersion: VERSION,
        myRosterId: A.rosterId, objective: { selected: objective, source: input.objective ? 'manager-selected' : 'engine-assessment' },
        myAssessment: { assessment: mineRow.assessment, leagueContext: mineRow.leagueContext, metrics: compactMetrics(beforeMy) },
        partners, excluded,
        summary: { eligibleFranchisesEvaluated: partners.length, excluded: excluded.length, withMeasuredComplement: partners.filter(p => p.compatibility.band !== 'limited-measured-complement').length, withMutualPackages: partners.filter(p => p.packages.some(x => x.mutual)).length, willingnessKnown: false },
        search: { evaluations, runtimeMs: round(Math.max(0, clock() - startedAt), 2), truncated, truncationReason, limits: { maxPartnerEvaluations: maxEvaluations, deadlineMs } },
        limitations: ['Compatibility is measured from observable roster shape, lineup, age and draft capital. Willingness to trade is unknown for every franchise.', 'Package suggestions are bounded hypotheticals and do not assume acceptance.', 'Every eligible franchise is assessed; package evaluation may be truncated by the reported budget.']
      };
    }

    /* ---------- Pure franchise scenario workspace ---------- */
    function cloneTeamFresh(team, slots, league, options) {
      const copy = { ...team };
      delete copy._strategyNormalized;
      return normalizeTeam(copy, slots, league, options);
    }
    function cloneTeamsFresh(teams, slots, league, options) { return (teams || []).map(t => cloneTeamFresh(t, slots, league, options)); }
    function createScenario(input = {}) {
      const options = input.options || {};
      const slots = input.slots || options.slots || [];
      const league = input.league || {};
      const baseline = cloneTeamsFresh(input.teams || [], slots, league, options);
      const myId = input.myRosterId ?? input.teamAId ?? (baseline[0] && baseline[0].rosterId);
      return {
        schemaVersion: 'vault-strategy-scenario-v1', engineVersion: VERSION,
        league, slots, options: { ...options }, myRosterId: myId,
        baselineTeams: baseline, teams: cloneTeamsFresh(baseline, slots, league, options), steps: [],
        note: 'Hypothetical copy only. No Sleeper roster or league transaction is modified.'
      };
    }
    function replayScenario(input = {}) {
      const scenario = createScenario(input);
      for (const step of (input.steps || [])) {
        const res = applyScenarioTrade(scenario, step);
        if (!res.ok) { scenario.replayError = { step, errors: res.errors }; break; }
      }
      return scenario;
    }
    function applyScenarioTrade(scenario, trade, options = {}) {
      if (!scenario || !Array.isArray(scenario.teams)) return { ok: false, errors: [{ code: 'invalid-scenario', message: 'Scenario state unavailable.' }] };
      if (scenario.steps.length >= 24) return { ok: false, errors: [{ code: 'scenario-step-limit', message: 'Scenario supports at most 24 sequential trades in one workspace.' }] };
      const aId = trade && (trade.teamAId ?? trade.a ?? scenario.myRosterId);
      const bId = trade && (trade.teamBId ?? trade.b ?? trade.partnerRosterId);
      const clockStart = clock();
      const res = applyTrade(scenario.teams, { teamAId: aId, teamBId: bId, giveA: trade.giveA ?? trade.give ?? [], giveB: trade.giveB ?? trade.get ?? [] }, { ...scenario.options, ...options, slots: scenario.slots, league: scenario.league });
      if (!res.ok) return { ok: false, errors: res.errors, warnings: res.warnings, state: scenario };
      scenario.teams = res.teams;
      scenario.steps.push(res.trade);
      return { ok: true, errors: [], warnings: res.warnings, trade: res.trade, state: scenario, runtimeMs: round(Math.max(0, clock() - clockStart), 2) };
    }
    function undoScenario(scenario) {
      if (!scenario || !scenario.steps.length) return { ok: false, reason: 'nothing-to-undo', state: scenario };
      const steps = scenario.steps.slice(0, -1);
      const replayed = replayScenario({ teams: scenario.baselineTeams, steps, slots: scenario.slots, league: scenario.league, options: scenario.options, myRosterId: scenario.myRosterId });
      scenario.teams = replayed.teams; scenario.steps = replayed.steps; delete scenario.replayError;
      return { ok: true, state: scenario };
    }
    function resetScenario(scenario) {
      if (!scenario) return scenario;
      scenario.teams = cloneTeamsFresh(scenario.baselineTeams, scenario.slots, scenario.league, scenario.options);
      scenario.steps = []; delete scenario.replayError;
      return scenario;
    }
    function lineupChange(beforeM, afterM) {
      const bSlots = new Map((beforeM.starters || []).map(s => [s.slot, s]));
      const aSlots = new Map((afterM.starters || []).map(s => [s.slot, s]));
      const slots = [...new Set([...bSlots.keys(), ...aSlots.keys()])];
      const rows = slots.map(slot => {
        const b = bSlots.get(slot) || null, a = aSlots.get(slot) || null;
        const changed = (b && (b.id ?? b.name)) !== (a && (a.id ?? a.name));
        return { slot, before: b ? { id: b.id, name: b.name, pos: b.pos, projectedPoints: b.projectedPoints } : null, after: a ? { id: a.id, name: a.name, pos: a.pos, projectedPoints: a.projectedPoints } : null, changed };
      });
      return { rows, changedSlots: rows.filter(r => r.changed), unchanged: rows.filter(r => !r.changed).length, legalBefore: (beforeM.unfilledSlots ?? 0) === 0, legalAfter: (afterM.unfilledSlots ?? 0) === 0 };
    }
    function evaluateScenario(scenario) {
      if (!scenario || !Array.isArray(scenario.teams)) return null;
      const slots = scenario.slots, league = scenario.league;
      const baselineAssess = assessLeague(scenario.baselineTeams, { slots, league, ...scenario.options });
      const currentAssess = assessLeague(scenario.teams, { slots, league, ...scenario.options });
      const bById = new Map(baselineAssess.map(r => [String(r.teamId), r])), cById = new Map(currentAssess.map(r => [String(r.teamId), r]));
      const myId = String(scenario.myRosterId);
      const beforeRow = bById.get(myId), afterRow = cById.get(myId);
      if (!beforeRow || !afterRow) return { status: 'unavailable', reason: 'my-franchise-not-found' };
      const bm = beforeRow.fullMetrics, am = afterRow.fullMetrics;
      const delta = {
        lineupPpg: round(am.lineupPpg - bm.lineupPpg, 3), replacementAdjusted: isNum(am.replacementAdjusted) && isNum(bm.replacementAdjusted) ? round(am.replacementAdjusted - bm.replacementAdjusted, 3) : null,
        depthReserve: isNum(am.depth.reserve) && isNum(bm.depth.reserve) ? round(am.depth.reserve - bm.depth.reserve, 3) : null,
        depthLoss: isNum(am.depth.loss) && isNum(bm.depth.loss) ? round(am.depth.loss - bm.depth.loss, 3) : null,
        futureProduction: isNum(am.future.production) && isNum(bm.future.production) ? round(am.future.production - bm.future.production, 3) : null,
        futureValue: isNum(am.future.value) && isNum(bm.future.value) ? round(am.future.value - bm.future.value, 1) : null,
        capitalKnownValue: am.capital.knownValue - bm.capital.knownValue, draftQuality: round(am.capital.draftQuality - bm.capital.draftQuality, 3),
        marketValue: am.market.totalKnownValue - bm.market.totalKnownValue,
        ageWeighted: isNum(am.age.weighted) && isNum(bm.age.weighted) ? round(am.age.weighted - bm.age.weighted, 3) : null,
        top3Share: isNum(am.market.top3Share) && isNum(bm.market.top3Share) ? round(am.market.top3Share - bm.market.top3Share, 4) : null,
        unfilledSlots: (am.unfilledSlots ?? null) != null && (bm.unfilledSlots ?? null) != null ? am.unfilledSlots - bm.unfilledSlots : null
      };
      const otherTeams = scenario.teams.filter(t => String(t.rosterId) !== myId).map(t => {
        const b = bById.get(String(t.rosterId)), a = cById.get(String(t.rosterId));
        return { teamId: t.rosterId, teamName: teamLabel(t), lineupPpgBefore: round(b.fullMetrics.lineupPpg, 3), lineupPpgAfter: round(a.fullMetrics.lineupPpg, 3), lineupDelta: round(a.fullMetrics.lineupPpg - b.fullMetrics.lineupPpg, 3), changed: scenario.steps.some(s => String(s.teamAId) === String(t.rosterId) || String(s.teamBId) === String(t.rosterId)) };
      });
      const limitations = ['Hypothetical scenario only; the live Sleeper roster is not changed and no transaction is executed.', 'Projections and future-window values come from the shared Vault model and remain deterministic estimates, not probabilities.', 'Unpriced picks and missing player evidence stay unknown; unresolved draft rights remain listed.', 'Partner impact is measured roster compatibility; willingness to trade is unknown.'];
      return {
        schemaVersion: 'vault-strategy-scenario-evaluation-v1', engineVersion: VERSION,
        myRosterId: beforeRow.teamId, teamName: beforeRow.teamName, steps: scenario.steps.length, trades: scenario.steps,
        baseline: { metrics: compactMetrics(bm), assessment: beforeRow.assessment, leagueContext: beforeRow.leagueContext },
        current: { metrics: compactMetrics(am), assessment: afterRow.assessment, leagueContext: afterRow.leagueContext },
        delta, lineupChanges: lineupChange(bm, am),
        needs: { before: bm.needs, after: am.needs, resolved: bm.needs.filter(p => !am.needs.includes(p)), created: am.needs.filter(p => !bm.needs.includes(p)) },
        unresolvedFutureDraftRights: am.capital.unresolvedRights,
        allTeams: otherTeams,
        comparedWithKeepingRoster: { lineupPpgDelta: delta.lineupPpg, capitalDelta: delta.capitalKnownValue, futureProductionDelta: delta.futureProduction, marketValueDelta: delta.marketValue },
        limitations
      };
    }
    function compareScenarios(scenarios) {
      return (scenarios || []).map(s => {
        const ev = s && s.evaluation ? s.evaluation : evaluateScenario(s);
        if (!ev) return null;
        return { label: (s && s.label) || ev.teamName, steps: ev.steps, lineupPpg: ev.current.metrics.lineupPpg, lineupDelta: ev.delta.lineupPpg, replacementAdjusted: ev.current.metrics.replacementAdjusted, draftCapital: ev.current.metrics.capital.knownValue, futureProduction: ev.current.metrics.future.production, top3Share: ev.current.metrics.market.top3Share, needs: ev.needs.after };
      }).filter(Boolean);
    }

    /* ---------- Unified player evidence contract ---------- */
    function seasonNumber(key) { const m = String(key || '').match(/^(\d{4})/); return m ? Number(m[1]) : null; }
    function trendFromSeries(series) {
      const rows = (Array.isArray(series) ? series : []).map(p => ({ date: p && p.date, t: Date.parse(p && p.date), value: Contracts.numberOrNull(p && (p.value ?? p.v)), ppg: Contracts.numberOrNull(p && p.ppg), estimated: !!(p && p.estimated) })).filter(p => Number.isFinite(p.t) && p.value != null).sort((a, b) => a.t - b.t);
      if (!rows.length) return { status: 'unavailable', points: 0, windows: {}, latest: null, basis: 'No dated market series supplied.' };
      const latest = rows[rows.length - 1];
      const windows = {};
      for (const days of [30, 90]) {
        const inWindow = rows.filter(r => r.t >= latest.t - days * 86400000);
        if (inWindow.length >= 2) {
          const first = inWindow[0], change = latest.value - first.value;
          windows[days] = { days, from: first.date, to: latest.date, fromValue: first.value, toValue: latest.value, change, pct: first.value > 0 ? change / first.value * 100 : null, observations: inWindow.length };
        } else windows[days] = { days, status: 'insufficient-observations', observations: inWindow.length };
      }
      return { status: 'known', points: rows.length, firstDate: rows[0].date, latestDate: latest.date, latestValue: latest.value, windows, latest, estimatedPoints: rows.filter(r => r.estimated).length, basis: 'Dated market values resolved for the active league format; descriptive change, not a forecast.' };
    }
    function playerEvidence(player, context = {}) {
      const p = player || {};
      const valueRaw = Contracts.positiveNumber(p.value ?? context.value);
      const value = valueRaw ?? null;
      const pos = String(p.pos || context.pos || 'UNKNOWN').toUpperCase();
      const name = p.name || p.player || context.name || 'Player';
      const ageRaw = Contracts.numberOrNull(p.age ?? context.age);
      const ageKnown = ageRaw != null && ageRaw >= 18 && ageRaw <= 50;
      const healthy = Contracts.numberOrNull(p.healthyPpg ?? context.healthyPpg);
      const adjusted = p.projected === false ? null : Contracts.numberOrNull(p.ppg ?? context.ppg);
      const projectedPpg = healthy ?? adjusted;
      const trend = trendFromSeries(context.trendSeries ?? p.trendSeries);
      const sh = context.seasonHistory ?? p.seasonHistory;
      const seasonRows = [];
      if (sh && typeof sh === 'object') for (const [key, s] of Object.entries(sh)) {
        const ppg = Contracts.numberOrNull(s && s.ppg), gp = Contracts.numberOrNull(s && s.gp), pts = Contracts.numberOrNull(s && s.points);
        if (ppg == null && gp == null) continue;
        seasonRows.push({ season: seasonNumber(key) ?? key, ppg, points: pts, games: gp, posRank: Contracts.positiveInteger(s && s.posRank), overallRank: Contracts.positiveInteger(s && s.overallRank) });
      }
      seasonRows.sort((a, b) => (Number(b.season) || 0) - (Number(a.season) || 0));
      const currentSeason = Contracts.seasonOrNull(context.currentSeason ?? p.currentSeason ?? p.season);
      const completed = currentSeason != null ? seasonRows.filter(s => Number(s.season) !== currentSeason) : seasonRows;
      const actualLatest = completed[0] || null;
      const seasonPpgValues = seasonRows.map(s => s.ppg).filter(isNum);
      const weeklyInput = context.weeklyPoints ?? p.weeklyPoints ?? p.weekly ?? null;
      let weekly = { status: 'unavailable', reason: 'Weekly player scoring history not supplied.' };
      if (Array.isArray(weeklyInput) && weeklyInput.length) {
        const vals = weeklyInput.map(w => isNum(w) ? w : (w && w.played === false ? null : Contracts.numberOrNull(w && (w.points ?? w.pts ?? w.ppg)))).filter(isNum);
        if (vals.length) {
          const m = mean(vals), variance = vals.length > 1 ? sum(vals.map(v => (v - m) ** 2)) / (vals.length - 1) : null;
          const threshold = Contracts.numberOrNull(context.starterThreshold);
          weekly = {
            status: 'known', games: vals.length, points: round(sum(vals), 2), ppg: round(m, 2), sd: variance != null ? round(Math.sqrt(variance), 2) : null,
            cv: variance != null && m > 0 ? round(Math.sqrt(variance) / m, 3) : null, starterThreshold: threshold,
            starterQualityWeeks: threshold != null ? vals.filter(v => v >= threshold).length : null,
            starterQualityStatus: threshold != null ? 'known' : 'threshold-not-supplied', basis: 'Supplied weekly scoring rows; no projection.'
          };
        }
      }
      let replacement = Contracts.numberOrNull(p.vorp ?? context.vorp);
      let replacementSource = replacement != null ? 'shared Vorp field' : null;
      const replacementLevel = Contracts.numberOrNull(context.replacementLevel ?? p.replacementLevel);
      if (replacement == null && isNum(projectedPpg) && replacementLevel != null) { replacement = projectedPpg - replacementLevel; replacementSource = 'projected PPG minus supplied replacement level'; }
      const availPct = Contracts.numberOrNull(p.availability ?? context.availability) ?? (Contracts.numberOrNull(p.gamesLeft) != null && Contracts.positiveInteger(p.weeksLeft) ? p.gamesLeft / p.weeksLeft : null);
      const injuryStatus = p.injuryStatus || (typeof p.injury === 'string' ? p.injury : p.injury && p.injury.status) || (p.inj && p.inj.status) || (p.out ? 'out' : p.bench ? 'bench-role' : null);
      const posRank = actualLatest && actualLatest.posRank != null ? actualLatest.posRank : Contracts.positiveInteger(p.posRank ?? context.posRank);
      const scarcity = {
        pos, replacementLevel: replacementLevel ?? null, positionalRank: posRank ?? null, valueRank: Contracts.positiveInteger(p.valueRank ?? context.valueRank), ppgRank: Contracts.positiveInteger(p.ppgRank ?? context.ppgRank),
        status: replacementLevel != null || posRank != null ? 'partial-descriptive' : 'unavailable', basis: 'Positional replacement level and observed rank; no scarcity probability.'
      };
      const tradeSrc = context.tradeStats ?? p.tradeStats ?? null;
      let tradeActivity = { status: 'unavailable', reason: 'Observed trade sample not supplied.' };
      if (tradeSrc && Contracts.nonNegativeNumber(tradeSrc.count) != null) {
        const count = Math.round(Contracts.nonNegativeNumber(tradeSrc.count));
        tradeActivity = { status: 'known', count, windowDays: Contracts.positiveInteger(tradeSrc.windowDays ?? tradeSrc.days), source: tradeSrc.source || 'supplied observed trades', liquidity: count === 0 ? 'no-observed-trades' : count < 5 ? 'thin-observed-activity' : 'active-observed-activity', basis: 'Count in the loaded trade window only; not a market-wide liquidity measure.' };
      }
      let comparables = { status: 'unavailable', peers: [], reason: 'Comparable-player pool not supplied.' };
      const compInput = context.comparables ?? p.comparables;
      if (Array.isArray(compInput)) {
        comparables = { status: 'known', basis: context.comparablesBasis || 'supplied comparable assets', peers: compInput.slice(0, 6).map(x => ({ name: x.name || x.player || null, pos: x.pos || null, age: Contracts.numberOrNull(x.age), value: Contracts.positiveNumber(x.value), seasonPpg: Contracts.numberOrNull(x.seasonPpg ?? x.ppg), why: x.why || null })) };
      } else if (Array.isArray(context.playerPool) && value != null && ageKnown) {
        const peers = context.playerPool.filter(x => x && x.name !== name && String(x.pos || '').toUpperCase() === pos && Contracts.numberOrNull(x.age) != null && Math.abs(x.age - ageRaw) <= 2 && Contracts.positiveNumber(x.value) != null && x.value >= value * 0.75 && x.value <= value * 1.25)
          .map(x => ({ name: x.name, pos, age: x.age, value: x.value, seasonPpg: Contracts.numberOrNull(x.seasonPpg ?? x.ppg), why: `same position, age within 2 years, price within 25% (${Math.abs(x.age - ageRaw).toFixed(1)} yrs, ${Math.round(x.value).toLocaleString('en-US')})`, distance: Math.abs(x.age - ageRaw) / 2 + Math.abs(x.value - value) / Math.max(1, value) }))
          .sort((a, b) => a.distance - b.distance).slice(0, 5).map(({ distance, ...x }) => x);
        comparables = { status: peers.length ? 'known-current-pool' : 'no-close-comparables', basis: 'Current player pool: same position, age ±2 and price ±25%; descriptive peers, not historical outcome matches.', peers };
      }
      const acq = context.acquisition ?? p.acquisition ?? null;
      let acquisition = { status: 'unavailable', reason: 'Acquisition consideration not supplied.' };
      const consideration = acq && Contracts.positiveNumber(acq.consideration ?? acq.price);
      if (consideration != null && value != null) {
        acquisition = { status: 'known', consideration, currentValue: value, absoluteChange: value - consideration, pctChange: (value - consideration) / consideration * 100, date: acq.date || null, source: acq.source || 'supplied acquisition record', basis: 'Current market value minus acquisition consideration; market-mark difference, not cash ROI or a realized outcome.' };
      }
      const limitations = [];
      if (value == null) limitations.push('Current market value unavailable.');
      if (projectedPpg == null) limitations.push('Projected scoring unavailable; no zero substitute.');
      if (!actualLatest) limitations.push('No completed-season actual production supplied.');
      if (weekly.status !== 'known') limitations.push('Weekly consistency and starter-quality weeks unavailable without weekly scoring history.');
      if (!ageKnown) limitations.push('Age unavailable.');
      if (tradeActivity.status !== 'known') limitations.push('Observed trade activity/liquidity unavailable without a trade sample.');
      if (comparables.status === 'unavailable') limitations.push('Historical comparable players unavailable.');
      if (acquisition.status !== 'known') limitations.push('Performance relative to acquisition consideration unavailable.');
      limitations.push('Descriptive evidence only; no future projection is derived from historical production.');
      return {
        schemaVersion: 'vault-player-evidence-v1', engineVersion: VERSION, playerId: p.pid ?? p.id ?? null, name, pos,
        age: ageKnown ? ageRaw : null, ageStatus: ageKnown ? 'known' : 'missing', yearsExp: Contracts.nonNegativeNumber(p.yearsExp ?? context.yearsExp),
        marketValue: { value, status: value != null ? 'known' : 'missing', source: 'current market value supplied by shared value sheet' },
        historicalMarket: trend,
        production: {
          actual: actualLatest ? { status: 'known', season: actualLatest.season, ppg: actualLatest.ppg, points: actualLatest.points, games: actualLatest.games, posRank: actualLatest.posRank, overallRank: actualLatest.overallRank, currentSeasonIncluded: false } : { status: 'unavailable' },
          currentSeasonRows: currentSeason != null ? seasonRows.filter(s => Number(s.season) === currentSeason) : [],
          projected: { ppg: projectedPpg, availabilityAdjustedPpg: adjusted, status: projectedPpg != null ? 'projected' : 'missing', note: 'Existing Vault projection, not historical production.' },
          starterQualityWeeks: weekly.status === 'known' ? weekly.starterQualityWeeks : null,
          replacementAdjusted: replacement != null ? { value: replacement, source: replacementSource, status: 'known' } : { value: null, status: 'unavailable' },
          consistency: weekly.status === 'known' ? { weeklySd: weekly.sd, weeklyCv: weekly.cv, status: 'known', basis: 'supplied weekly scoring rows' } : (seasonPpgValues.length >= 2 ? { seasonPpgMin: Math.min(...seasonPpgValues), seasonPpgMax: Math.max(...seasonPpgValues), seasonCount: seasonPpgValues.length, status: 'descriptive-season-range-only', weeklyStatus: 'unavailable' } : { status: 'unavailable' }),
          availability: { projectedAvailabilityPct: availPct != null ? round(availPct * 100, 1) : null, gamesLeft: Contracts.nonNegativeNumber(p.gamesLeft), weeksLeft: Contracts.positiveInteger(p.weeksLeft), injuryStatus, status: availPct != null || injuryStatus ? 'partial' : 'unavailable' },
          weekly: weekly
        },
        ageAndCareer: { age: ageKnown ? ageRaw : null, seasonsObserved: seasonRows.length, progression: seasonRows.slice().reverse().map(s => ({ season: s.season, ppg: s.ppg, games: s.games, posRank: s.posRank })), status: seasonRows.length ? 'descriptive' : 'unavailable' },
        positionalScarcity: scarcity,
        observedTradeActivity: tradeActivity,
        comparables,
        performanceVsAcquisition: acquisition,
        limitations
      };
    }
    function fmtNum(v, d = 1) { return isNum(v) ? v.toFixed(d) : '—'; }
    function fmtMoney(v) { return isNum(v) ? Math.round(v).toLocaleString('en-US') : '—'; }
    function playerEvidenceSummary(e) {
      if (!e) return '';
      const parts = [`value ${fmtMoney(e.marketValue && e.marketValue.value)}`];
      if (e.production?.actual?.status === 'known') parts.push(`${e.production.actual.season} actual ${fmtNum(e.production.actual.ppg)} PPG`);
      else if (e.production?.projected?.ppg != null) parts.push(`proj. ${fmtNum(e.production.projected.ppg)} PPG`);
      if (e.production?.replacementAdjusted?.value != null) parts.push(`VORP ${fmtNum(e.production.replacementAdjusted.value)}`);
      if (e.observedTradeActivity?.status === 'known') parts.push(`${e.observedTradeActivity.count} trades loaded`);
      return parts.join(' · ');
    }
    function renderPlayerEvidenceHtml(e) {
      if (!e) return '';
      const val = e.marketValue?.value, tr = e.historicalMarket, prod = e.production || {}, act = prod.actual || {}, proj = prod.projected || {}, consistency = prod.consistency || {};
      const trendRows = tr && tr.status === 'known' ? [30, 90].map(d => { const w = tr.windows?.[d]; return w && w.pct != null ? `${d}d ${w.pct >= 0 ? '+' : ''}${w.pct.toFixed(1)}%` : `${d}d —`; }).join(' · ') : '—';
      const seasons = (e.ageAndCareer?.progression || []).slice(-4).map(s => `${s.season}: ${fmtNum(s.ppg)} PPG/${s.games ?? '—'} gp`).join(' · ') || '—';
      const comps = (e.comparables?.peers || []).map(x => esc(x.name || '—')).join(', ') || '—';
      return `<section class="mt-3 rounded-lg border border-white/10 bg-white/[0.02] p-3 text-[12px] text-zinc-300" data-player-evidence="1" aria-label="Shared player evidence">` +
        `<div class="flex flex-wrap items-center gap-x-3 gap-y-1"><strong class="text-[13px] text-zinc-100">Shared player evidence</strong><span class="text-zinc-400">${esc(playerEvidenceSummary(e))}</span></div>` +
        `<div class="grid sm:grid-cols-2 gap-x-4 gap-y-1 mt-2">` +
        `<p><span class="text-zinc-500">Market:</span> ${val != null ? fmtMoney(val) : 'unavailable'}${e.marketValue?.status === 'known' ? '' : ' (missing)'} · 30/90d ${trendRows}</p>` +
        `<p><span class="text-zinc-500">Actual:</span> ${act.status === 'known' ? `${esc(act.season)} · ${fmtNum(act.ppg)} PPG · ${act.games ?? '—'} gp${act.posRank ? ' · pos #' + act.posRank : ''}` : 'no completed-season sample'} · <span class="text-zinc-500">Projected:</span> ${proj.ppg != null ? fmtNum(proj.ppg) + ' PPG' : 'unavailable'}</p>` +
        `<p><span class="text-zinc-500">Replacement-adjusted:</span> ${prod.replacementAdjusted?.value != null ? fmtNum(prod.replacementAdjusted.value) : 'unavailable'} · <span class="text-zinc-500">Starter-quality weeks:</span> ${prod.starterQualityWeeks != null ? prod.starterQualityWeeks : 'unavailable'} · <span class="text-zinc-500">Consistency:</span> ${consistency.weeklySd != null ? 'SD ' + fmtNum(consistency.weeklySd) + ' (CV ' + fmtNum(consistency.weeklyCv, 2) + ')' : consistency.seasonPpgMin != null ? `season range ${fmtNum(consistency.seasonPpgMin)}–${fmtNum(consistency.seasonPpgMax)} PPG` : 'unavailable'}</p>` +
        `<p><span class="text-zinc-500">Availability:</span> ${prod.availability?.projectedAvailabilityPct != null ? fmtNum(prod.availability.projectedAvailabilityPct) + '%' : '—'}${prod.availability?.injuryStatus ? ' · ' + esc(prod.availability.injuryStatus) : ''} · <span class="text-zinc-500">Age:</span> ${e.age != null ? fmtNum(e.age, 1) : 'unavailable'} · <span class="text-zinc-500">Scarcity:</span> ${e.positionalScarcity?.positionalRank ? 'pos rank #' + e.positionalScarcity.positionalRank : '—'}${e.positionalScarcity?.replacementLevel != null ? ' · repl. ' + fmtNum(e.positionalScarcity.replacementLevel) : ''}</p>` +
        `<p><span class="text-zinc-500">Observed trades:</span> ${e.observedTradeActivity?.status === 'known' ? `${e.observedTradeActivity.count} in ${e.observedTradeActivity.windowDays ?? '—'}d (${esc(e.observedTradeActivity.liquidity)})` : 'unavailable'} · <span class="text-zinc-500">Comparables:</span> ${comps}</p>` +
        `<p><span class="text-zinc-500">Vs acquisition:</span> ${e.performanceVsAcquisition?.status === 'known' ? `${e.performanceVsAcquisition.pctChange >= 0 ? '+' : ''}${fmtNum(e.performanceVsAcquisition.pctChange)}% (${fmtMoney(e.performanceVsAcquisition.absoluteChange)}) vs ${fmtMoney(e.performanceVsAcquisition.consideration)}` : 'unavailable'} · <span class="text-zinc-500">Career:</span> ${seasons}</p>` +
        `</div>` +
        `<details class="mt-2"><summary class="cursor-pointer text-[12px] text-zinc-400">Evidence basis and limitations</summary><p class="mt-1 text-[11px] text-zinc-400">${esc((e.limitations || []).join(' '))}</p><p class="mt-1 text-[11px] text-zinc-500">${esc(tr && tr.basis || '')} ${esc(e.comparables?.basis || '')}</p></details>` +
        `</section>`;
    }

    /* ---------- Advanced draft intelligence ---------- */
    function rookieProductionAnalysis(books, options = {}) {
      const list = Array.isArray(books) ? books : (books ? [books] : []);
      const rows = [];
      let totalRows = 0;
      for (const book of list) for (const r of (book && Array.isArray(book.results) ? book.results : [])) {
        totalRows++;
        if (!r || !isNum(r.round) || !isNum(r.year) || !isNum(r.selections) || !isNum(r.covered)) continue;
        if (options.size != null && Number(r.size) !== Number(options.size)) continue;
        if (options.qb != null && Number(r.qb) !== Number(options.qb)) continue;
        if (options.ppr != null && Number(r.ppr) !== Number(options.ppr)) continue;
        if (options.tep != null && Number(r.tep) !== Number(options.tep)) continue;
        if (options.round != null && Number(r.round) !== Number(options.round)) continue;
        if (options.year != null && Number(r.year) !== Number(options.year)) continue;
        rows.push({ ...r, selections: Math.max(0, Math.round(r.selections)), covered: Math.max(0, Math.round(r.covered)), players: Contracts.nonNegativeNumber(r.players) != null ? Math.round(r.players) : null, ppg: Contracts.numberOrNull(r.ppg), useful: Contracts.numberOrNull(r.useful) });
      }
      const byRound = {};
      for (const r of rows) {
        const k = String(r.round);
        if (!byRound[k]) byRound[k] = { round: r.round, seasons: new Set(), formats: new Set(), selections: 0, covered: 0, playersSeen: 0, ppgNumerator: 0, ppgDenominator: 0, usefulNumerator: 0, usefulDenominator: 0, classes: [] };
        const g = byRound[k];
        g.seasons.add(r.year); g.formats.add([r.qb, r.tep, r.ppr, r.size].join('|'));
        g.selections += r.selections; g.covered += r.covered; if (r.players != null) g.playersSeen += r.players;
        if (r.ppg != null && r.covered > 0) { g.ppgNumerator += r.ppg * r.covered; g.ppgDenominator += r.covered; }
        if (r.useful != null && r.covered > 0) { g.usefulNumerator += r.useful * r.covered; g.usefulDenominator += r.covered; }
        g.classes.push({ year: r.year, selections: r.selections, covered: r.covered, players: r.players, coverageRate: r.selections > 0 ? r.covered / r.selections : null, ppg: r.ppg, useful: r.useful, qb: r.qb, ppr: r.ppr, tep: r.tep, size: r.size });
      }
      const rounds = Object.values(byRound).sort((a, b) => a.round - b.round).map(g => ({
        round: g.round, classes: g.classes.sort((a, b) => a.year - b.year), seasonCount: g.seasons.size, formatCount: g.formats.size,
        selections: g.selections, covered: g.covered, uncoveredSelections: Math.max(0, g.selections - g.covered), coverageRate: g.selections > 0 ? round(g.covered / g.selections, 4) : null,
        playersSeen: g.playersSeen || null, weightedPpg: g.ppgDenominator > 0 ? round(g.ppgNumerator / g.ppgDenominator, 2) : null, weightedUsefulWeeksPerCoveredSelection: g.usefulDenominator > 0 ? round(g.usefulNumerator / g.usefulDenominator, 2) : null,
        ppgDenominatorSelections: g.ppgDenominator, usefulDenominatorSelections: g.usefulDenominator
      }));
      const totals = {
        selections: sum(rounds.map(r => r.selections)), covered: sum(rounds.map(r => r.covered)), rows: rows.length, sourceRows: totalRows,
        coverageRate: sum(rounds.map(r => r.selections)) > 0 ? round(sum(rounds.map(r => r.covered)) / sum(rounds.map(r => r.selections)), 4) : null
      };
      const years = [...new Set(rows.map(r => r.year))].sort();
      const formats = [...new Set(rows.map(r => [r.qb, r.tep, r.ppr, r.size].join('|')))].map(x => { const [qb, tep, ppr, size] = x.split('|').map(Number); return { qb, tep, ppr, size }; });
      return {
        schemaVersion: 'vault-draft-intelligence-v1', engineVersion: VERSION,
        filter: { size: options.size ?? null, qb: options.qb ?? null, ppr: options.ppr ?? null, tep: options.tep ?? null, round: options.round ?? null, year: options.year ?? null },
        matched: rows.length > 0, rows, rounds, totals, years, formats,
        availableDimensions: ['round', 'class-year', 'league-size', 'QB-count', 'PPR', 'TE-premium', 'season', 'selections', 'covered', 'players', 'PPG', 'useful-week rate per covered selection'],
        missingness: {
          position: { status: 'unavailable-in-source', reason: 'Published rookie-production rows aggregate all skill positions; no position split exists in data/rookie-production/*.json.' },
          slot: { status: 'unavailable-in-source', reason: 'Rows carry round, not overall or round slot.' },
          uncoveredSelections: totals.selections - totals.covered, coverageRate: totals.coverageRate,
          sampleSize: { selections: totals.selections, covered: totals.covered, cohorts: rows.length, classes: years.length },
          uncertaintyNote: 'Descriptive cohort totals only. Selections within a cohort are dependent (same players and drafts) and rows are not independent samples; no confidence interval or forecast is claimed.'
        },
        limitations: ['Weeks 1–14 only and up to three seasons after each draft, per the published cohort build.', 'A useful week is relative to positional cutoff and format, not a starter decision.', 'Covered selections are the denominator for useful-week rate; uncovered selections are reported, not dropped.', 'Selected league examples are not representative population evidence.']
      };
    }
    function pickInputList(teamOrPicks) {
      const raw = Array.isArray(teamOrPicks) ? teamOrPicks : (teamOrPicks && (teamOrPicks.picks || teamOrPicks.assets) || []);
      return raw.filter(p => p && (p.type === 'pick' || (p.type !== 'player' && (p.round != null || p.season != null || (p._key && String(p._key).indexOf('pick:') === 0)))));
    }
    function unresolvedFutureDraftRights(teamOrPicks, options = {}) {
      const season = Contracts.seasonOrNull(options.season) ?? Contracts.seasonOrNull(new Date().getFullYear());
      const picks = pickInputList(teamOrPicks).map(p => normalizePick(p, season));
      const rows = picks.map(p => {
        const o = p.season != null && p.round != null ? pickOpportunity(p, season) : { partial: true, resourceQuality: null };
        const unresolved = !p.valueKnown || p.season == null || p.round == null || p.original === '' || o.resourceQuality == null || o.partial;
        return { key: p._key, name: p.name, season: p.season, round: p.round, original: p.original || null, valueKnown: p.valueKnown, value: p.valueKnown ? p.value : null, opportunityKnown: o.resourceQuality != null, partialOpportunity: !!o.partial, unresolved, status: unresolved ? 'unresolved-right' : 'priced-right' };
      });
      return { schemaVersion: 'vault-draft-rights-v1', totalPicks: picks.length, unresolvedCount: rows.filter(r => r.unresolved).length, valuedCount: rows.filter(r => r.valueKnown).length, unpricedCount: rows.filter(r => !r.valueKnown).length, rows, note: 'Unresolved picks remain rights with unknown price and/or partial opportunity quality; they are never assigned zero value or guaranteed production.' };
    }
    function draftCapitalConcentration(teamOrPicks, options = {}) {
      const season = Contracts.seasonOrNull(options.season) ?? Contracts.seasonOrNull(new Date().getFullYear());
      const picks = pickInputList(teamOrPicks).map(p => normalizePick(p, season));
      const valued = picks.filter(p => p.valueKnown && p.value > 0).sort((a, b) => b.value - a.value);
      const total = sum(valued.map(p => p.value));
      const byRound = {}, byYear = {};
      for (const p of picks) {
        const rk = p.round == null ? 'unknown' : String(p.round), yk = p.season == null ? 'unknown' : String(p.season);
        byRound[rk] = (byRound[rk] || 0) + 1; byYear[yk] = (byYear[yk] || 0) + 1;
      }
      return {
        schemaVersion: 'vault-draft-concentration-v1', pickCount: picks.length, valuedCount: valued.length, unpricedCount: picks.length - valued.length,
        knownValue: total, topPickShare: total > 0 && valued.length ? round(valued[0].value / total, 4) : null,
        topTwoShare: total > 0 && valued.length ? round(sum(valued.slice(0, 2).map(p => p.value)) / total, 4) : null,
        hhi: total > 0 ? round(sum(valued.map(p => (p.value / total) ** 2)), 4) : null,
        firsts: picks.filter(p => p.round === 1).length, byRound, byYear,
        concentrationStatus: total > 0 ? 'descriptive-priced-picks' : 'unavailable', basis: 'Share and Herfindahl index of known pick market values only; unresolved rights excluded from the price denominator and reported separately.'
      };
    }
    function draftIntelligence(input = {}) {
      const season = Contracts.seasonOrNull(input.season) ?? seasonOf({}, input.league, null);
      const books = input.books || [];
      const format = input.format || input.filter || {};
      const production = rookieProductionAnalysis(books, format);
      const concentration = input.team ? draftCapitalConcentration(input.team, { season }) : (input.picks ? draftCapitalConcentration(input.picks, { season }) : null);
      const rights = input.team ? unresolvedFutureDraftRights(input.team, { season }) : (input.picks ? unresolvedFutureDraftRights(input.picks, { season }) : null);
      const acquired = input.acquiredPickOutcomes || null;
      const supported = [
        { question: 'Rookie production by round, class, league size and scoring format', status: production.matched ? 'supported-descriptive' : 'no-matching-data', result: production.matched ? 'round summaries with selections, coverage, PPG and useful-week rates' : 'No rows match this format filter.' },
        { question: 'Draft capital concentration and unresolved future rights', status: concentration || rights ? 'supported-descriptive' : 'team-or-picks-not-supplied', result: concentration ? `${concentration.pickCount} picks, ${((concentration.unresolvedCount ?? (rights && rights.unresolvedCount)) || 0)} unresolved` : 'Supply a team roster or pick list.' }
      ];
      const unsupported = [
        { question: 'Rookie production by position and exact draft slot', status: 'unavailable-in-current-public-data', reason: 'Published cohort aggregates lack position and slot; do not infer them.' },
        { question: 'Drafting versus trading for established veterans', status: 'offline-research-only', reason: 'Requires transaction-level draft and veteran outcomes with league holdouts that are not in the published cohort books; no recommendation is promoted.' },
        { question: 'Trading up versus trading down expected outcomes', status: 'offline-research-only', reason: 'Requires verified pick-swap packages and realized outcomes; not established by current public aggregates.' },
        { question: 'Championship roster construction recommendation', status: 'not-established', reason: 'No independently validated cross-league evidence in this release; selected benchmark leagues are not population evidence.' }
      ];
      if (acquired) supported.push({ question: 'Acquired-pick outcomes', status: 'supplied-descriptive', result: acquired });
      else unsupported.push({ question: 'Acquired-pick outcomes for this league', status: 'unavailable-without-lifecycle-receipt', reason: 'Supply verified draft/lifecycle evidence; unresolved picks are not treated as zero.' });
      return {
        schemaVersion: 'vault-draft-intelligence-report-v1', engineVersion: VERSION, season,
        production, concentration, unresolvedRights: rights, acquiredPickOutcomes: acquired, supported, unsupported,
        accounting: { rawPicksNeverZero: true, unresolvedReportedSeparately: true, noFutureProjectionFromDescriptiveEvidence: true, noBulkCollection: true },
        limitations: ['Rookie-production cohort rows are descriptive and dependent; small or filtered cohorts should not be generalized.', 'Selected benchmark leagues are not representative population evidence.', 'No pick-value, pricing or grading-weight change is made.']
      };
    }

    /* ---------- Manager effectiveness completion ---------- */
    function managerEffectiveness(state, rosterId, options = {}) {
      const DI = options.DynastyIntelligence || deps.DynastyIntelligence || (root && root.DynastyIntelligence);
      if (!DI || typeof DI.managerScorecard !== 'function') return { status: 'unavailable', reason: 'manager-scorecard-engine-not-loaded', noCompositeGrade: true };
      let card;
      try { card = DI.managerScorecard(state, rosterId, options); } catch (e) { return { status: 'unavailable', reason: e.message || 'scorecard-failed', noCompositeGrade: true }; }
      const team = (state?.teams || []).find(t => String(t.rosterId) === String(rosterId)) || null;
      const portfolio = state?.managerPortfolio?.get?.(String(rosterId)) || null;
      const sideOf = g => String(g?.teamA?.rosterId) === String(rosterId) ? 'A' : String(g?.teamB?.rosterId) === String(rosterId) ? 'B' : null;
      const rows = (state?.allGraded || []).filter(g => !g.tx?._ownerAttributionUncertain && sideOf(g)).map(g => {
        const side = sideOf(g);
        let inv = null;
        try { if (typeof DI.tradeInvestment === 'function') inv = DI.tradeInvestment(g, side, { ...options, outcomes: options.outcomes }); } catch {}
        return { g, side, inv };
      });
      const marketVerified = rows.filter(r => r.inv?.coverage?.marketVerified);
      const edges = marketVerified.map(r => r.inv.market?.edgeAtTrade).filter(isNum);
      const timingRows = rows.filter(r => isNum(r.inv?.timing?.prior30RelativePct));
      const decisionEvidence = {
        scope: 'Decision evidence at the time of each trade; not eventual outcomes.',
        tradesWithMarketVerification: marketVerified.length, tradesWithoutMarketVerification: rows.length - marketVerified.length,
        atTradeEdgeCount: edges.length, positiveEdgeTrades: edges.filter(v => v > 0.000001).length, negativeEdgeTrades: edges.filter(v => v < -0.000001).length, neutralEdgeTrades: edges.filter(v => Math.abs(v) <= 0.000001).length,
        meanAtTradeEdge: edges.length ? round(mean(edges), 2) : null,
        timingEvidenceTrades: timingRows.length, meanPrior30DayRelativeReturn: timingRows.length ? round(mean(timingRows.map(r => r.inv.timing.prior30RelativePct)), 2) : null,
        assetsBoughtInLowerQuarter: sum(timingRows.map(r => Contracts.nonNegativeNumber(r.inv.timing.boughtLowerQuarter) ?? 0)),
        assetsSoldFromUpperQuarter: sum(timingRows.map(r => Contracts.nonNegativeNumber(r.inv.timing.soldUpperQuarter) ?? 0))
      };
      const byTrade = portfolio && portfolio.byTrade ? Object.entries(portfolio.byTrade).filter(([, v]) => v && isNum(v.weeks) && v.weeks > 0 && isNum(v.head) && isNum(v.median)).map(([id, v]) => {
        const g = rows.find(r => String(r.g.tx?.transaction_id) === String(id));
        const total = v.head + v.median;
        return { transactionId: id, date: g ? (g.g.tx?.created || g.g.created || null) : null, opponent: g ? (g.side === 'A' ? g.g.teamB?.teamName : g.g.teamA?.teamName) : null, allocatedRegularWins: round(total, 4), allocatedHeadWins: round(v.head, 4), allocatedMedianWins: round(v.median, 4), allocatedPoints: isNum(v.points) ? round(v.points, 2) : null, weeks: v.weeks, exactWeeks: Contracts.nonNegativeNumber(v.exactWeeks), approxWeeks: Contracts.nonNegativeNumber(v.approxWeeks), classification: total > 0.000001 ? 'positive-contribution' : total < -0.000001 ? 'negative-contribution' : 'neutral-contribution' };
      }).sort((a, b) => b.allocatedRegularWins - a.allocatedRegularWins) : [];
      const standalone = rows.map(r => ({ transactionId: r.g.tx?.transaction_id || null, side: r.side, standaloneReversal: Contracts.numberOrNull(r.inv?.competition?.standaloneDirectWinsNet), realisedProductionDeltaPpg: Contracts.numberOrNull(r.inv?.production?.deltaPpg) })).filter(r => r.standaloneReversal != null);
      const posSum = sum(byTrade.filter(t => t.allocatedRegularWins > 0).map(t => t.allocatedRegularWins));
      const negSum = sum(byTrade.filter(t => t.allocatedRegularWins < 0).map(t => t.allocatedRegularWins));
      const netAllocated = posSum + negSum;
      const portfolioNet = portfolio && isNum(portfolio.head) && isNum(portfolio.median) ? portfolio.head + portfolio.median : null;
      const bridge = {
        scope: 'Observed-period joint portfolio; regular-season allocated win equivalents.',
        positiveTrades: byTrade.filter(t => t.allocatedRegularWins > 0).length, negativeTrades: byTrade.filter(t => t.allocatedRegularWins < 0).length, neutralTrades: byTrade.filter(t => Math.abs(t.allocatedRegularWins) <= 0.000001).length,
        positiveContributionSum: round(posSum, 4), negativeContributionSum: round(negSum, 4), netAllocatedSum: round(netAllocated, 4), portfolioReportedNet: portfolioNet != null ? round(portfolioNet, 4) : null,
        reconciliationDifference: portfolioNet != null ? round(netAllocated - portfolioNet, 4) : null,
        explanation: 'Each individual trade contribution is a joint-portfolio allocated share: overlapping trades in the same week split that week\'s marginal head-to-head and median win change. Positive and negative allocated shares add to the manager\'s overall modeled regular-season improvement. Standalone trade reversals are a separate counterfactual and are never added to this sum. Missing outcomes stay unscored, not neutral.',
        standaloneReversalCount: standalone.length, standaloneReversalsNotSummed: standalone.slice(0, 12), standaloneReversalSumNotUsed: null
      };
      const sections = {};
      for (const s of (card.sections || [])) sections[s.key] = { title: s.title, measures: s.measures, note: s.note };
      const draftReport = Array.isArray(team?.draftReport) ? team.draftReport : null;
      const draft = {
        status: draftReport ? 'descriptive' : 'unavailable', selectionsWithReport: draftReport ? draftReport.length : null,
        coveredSelections: draftReport ? sum(draftReport.map(d => Contracts.nonNegativeNumber(d.covered) ?? 0)) : null,
        starts: draftReport ? sum(draftReport.map(d => Contracts.nonNegativeNumber(d.starts) ?? 0)) : null,
        points: draftReport && draftReport.every(d => Contracts.numberOrNull(d.points) != null) ? round(sum(draftReport.map(d => d.points)), 2) : null,
        decisionQualityStatus: 'not-established', note: draftReport ? 'Selection-season starts on the selecting franchise. These outcomes do not establish who chose the player or whether the pick was good value; no draft grade is assigned.' : 'Published draft report evidence unavailable in this league state.'
      };
      const waiverSource = options.waiverActivity || state?.waiverActivity || null;
      let waivers = { status: 'scorecard-section-only', section: sections.waivers || null, normalChurnPenalized: false, productionDuringOwnership: { status: 'unavailable', reason: 'Weekly scoring during ownership is not present in the manager state.' } };
      if (Array.isArray(waiverSource)) {
        const mine = waiverSource.filter(tx => !tx._ownerAttributionUncertain && (tx.roster_ids || []).some(id => String(id) === String(rosterId)));
        let bids = 0, recorded = 0, recordedBids = 0, adds = 0, drops = 0;
        const addedIds = new Set(), droppedIds = new Set();
        for (const tx of mine) {
          bids++; const bid = Contracts.nonNegativeNumber(tx.settings?.waiver_bid ?? tx.waiver_bid); if (bid != null) { recorded += bid; recordedBids++; }
          for (const [pid, to] of Object.entries(tx.adds || {})) if (String(to) === String(rosterId)) { adds++; addedIds.add(String(pid)); }
          for (const [pid, from] of Object.entries(tx.drops || {})) if (String(from) === String(rosterId)) { drops++; droppedIds.add(String(pid)); }
        }
        const rosterIds = team && Array.isArray(team.rosterPlayers) ? new Set(team.rosterPlayers.map(String)) : (team && Array.isArray(team.plist) ? new Set(team.plist.map(p => String(p.id))) : null);
        const retained = rosterIds ? [...addedIds].filter(id => rosterIds.has(id)) : null;
        waivers = {
          status: 'descriptive', transactions: mine.length, recordedFaabBids: recordedBids > 0 ? recorded : null, faabBidFieldTransactions: recordedBids,
          recordedFaabEfficiency: recordedBids > 0 ? { status: 'descriptive', totalRecordedFaab: recorded, recordedBidCount: recordedBids, transactionsWithMissingBid: mine.length - recordedBids, retainedAddCount: retained ? retained.length : null, recordedFaabPerRetainedAdd: retained && retained.length ? round(recorded / retained.length, 2) : null, basis: 'Recorded FAAB only; missing bid fields are not zero and no causal efficiency grade is assigned.' } : { status: 'unavailable', reason: 'No recorded FAAB bid field; missing FAAB is not zero.' },
          uniquePlayersAdded: addedIds.size, uniquePlayersDropped: droppedIds.size, retainedAddedPlayers: retained ? retained.length : null,
          churn: { transactions: mine.length, adds, drops, churnRatePerAdd: adds > 0 ? round(drops / adds, 3) : null, note: 'Normal waiver churn is reported as activity, not penalized or graded.' },
          productionDuringOwnership: { status: 'unavailable', reason: 'Weekly scoring during ownership is not present in the manager state.' }, normalChurnPenalized: false
        };
      }
      const lifetime = options.completeLifetime || state?.completeLifetime || null;
      return {
        schemaVersion: 'vault-manager-effectiveness-v1', engineVersion: VERSION, rosterId, teamName: team?.teamName || card?.teamName || 'Franchise',
        noCompositeGrade: true, compositeGrade: null,
        accounting: { completeLifetime: lifetime ? { status: 'supplied-separate', value: lifetime } : { status: 'unavailable', reason: 'Complete-lifetime accounting requires verified lifecycle receipts; not inferred from current roster.' }, observedPeriod: { status: 'separate', note: 'Trade decisions, allocated portfolio outcomes, waivers and draft evidence below are observed-period measures only.' }, marketMarkVsConsideration: 'Market-mark changes are not cash proceeds or acquisition consideration.' },
        scorecard: card, sections,
        decisionVsOutcome: { decisions: decisionEvidence, outcomes: { allocatedByTrade: byTrade, standaloneReversals: standalone, note: 'Standalone reversals are individual counterfactuals and are not additive.' }, bridge },
        draft, waivers,
        tenure: { identity: card.identity || null, tenureStartSeason: Contracts.seasonOrNull(team?.tenureStartSeason), observedSeasons: Array.isArray(team?.ownershipHistory) ? team.ownershipHistory.length : null, attribution: card.identity?.attribution || 'Franchise-attributed; manager tenure changes are not assigned personal credit without evidence.' },
        competitiveContribution: sections.competition || null, championshipOutcomes: sections.playoffs || null, assetPreservation: sections.preservation || null, rosterChurn: waivers.churn || null,
        limitations: ['No arbitrary composite manager grade is created.', 'Decision quality at the time of a move and eventual outcomes are reported separately.', 'Allocated joint-portfolio win shares combine positive and negative trade contributions; standalone reversals are never summed into them.', 'Complete-lifetime and observed-period measures stay separate.', 'Normal waiver churn is not penalized.', 'Missing FAAB, weekly waiver scoring and unverified outcomes stay unknown.']
      };
    }
    function renderManagerEffectivenessHtml(ev) {
      if (!ev) return '';
      if (ev.status === 'unavailable') return `<p class="text-[12px] text-zinc-400" data-manager-effectiveness="unavailable">Manager effectiveness detail unavailable: ${esc(ev.reason)}.</p>`;
      const b = ev.decisionVsOutcome.bridge, d = ev.decisionVsOutcome.decisions, o = ev.decisionVsOutcome.outcomes;
      const row = t => `<div class="border-t border-white/10 py-2"><div class="flex justify-between gap-2 flex-wrap"><strong class="text-[13px]">${esc(t.date ? new Date(t.date).toLocaleDateString() : 'Trade')} · ${esc(t.opponent || 'partner')}</strong><span class="mono ${t.allocatedRegularWins > 0 ? 'text-emerald-300' : t.allocatedRegularWins < 0 ? 'text-rose-300' : 'text-zinc-400'}">${t.allocatedRegularWins > 0 ? '+' : ''}${t.allocatedRegularWins.toFixed(2)} allocated wins</span></div><p class="text-[12px] text-zinc-400">${t.weeks} covered weeks · ${t.allocatedPoints != null ? t.allocatedPoints.toFixed(1) + ' lineup pts' : 'points unavailable'} · ${esc(t.classification)}${t.approxWeeks ? ' · approximate split in ' + t.approxWeeks + ' weeks' : ''}</p></div>`;
      return `<section class="mt-3 rounded-lg border border-white/10 p-3 text-[12px] text-zinc-300" data-manager-effectiveness="1" aria-label="Manager effectiveness details">` +
        `<h3 class="text-[14px] font-semibold text-zinc-100">Decision vs outcome · separate measures, no composite grade</h3>` +
        `<p class="mt-1 text-zinc-400">Decision evidence: ${d.tradesWithMarketVerification} of ${ev.decisionVsOutcome.decisions.tradesWithMarketVerification + ev.decisionVsOutcome.decisions.tradesWithoutMarketVerification} attributable trades have market verification; ${d.positiveEdgeTrades} positive / ${d.negativeEdgeTrades} negative at-trade edges. Timing: ${d.assetsBoughtInLowerQuarter} assets bought in the lower quarter, ${d.assetsSoldFromUpperQuarter} sold from the upper quarter.</p>` +
        `<details class="mt-2" open><summary class="cursor-pointer text-[13px] text-zinc-200">How trade contributions combine · ${b.positiveTrades} positive / ${b.negativeTrades} negative / ${b.neutralTrades} neutral</summary>` +
        `<p class="mt-1">Positive contributions +${b.positiveContributionSum.toFixed(2)} and negative contributions ${b.negativeContributionSum.toFixed(2)} sum to <strong>${b.netAllocatedSum.toFixed(2)}</strong> allocated regular-season win equivalents${b.portfolioReportedNet != null ? ` (portfolio total ${b.portfolioReportedNet.toFixed(2)}; difference ${b.reconciliationDifference})` : ''}.</p>` +
        `<p class="text-[11px] text-zinc-400">${esc(b.explanation)}</p>` +
        `${o.allocatedByTrade.slice(0, 12).map(row).join('') || '<p class="text-zinc-500 mt-2">No jointly scoreable trade windows yet.</p>'}` +
        `<p class="text-[11px] text-zinc-400 mt-2">${o.standaloneReversals.length} standalone reversal estimates are shown in the trade report above; they are not added here.</p></details>` +
        `<details class="mt-2"><summary class="cursor-pointer text-[13px] text-zinc-200">Draft, waivers, tenure and preservation</summary>` +
        `<p class="mt-1"><strong>Draft:</strong> ${ev.draft.status === 'descriptive' ? `${ev.draft.selectionsWithReport} selection records, ${ev.draft.coveredSelections} covered weeks, ${ev.draft.starts} starts on selecting franchise. ${esc(ev.draft.note)}` : esc(ev.draft.note)}</p>` +
        `<p class="mt-1"><strong>Waivers/FAAB:</strong> ${ev.waivers.status === 'descriptive' ? `${ev.waivers.transactions} transactions, ${ev.waivers.uniquePlayersAdded} adds / ${ev.waivers.uniquePlayersDropped} drops; ${ev.waivers.recordedFaabEfficiency.status === 'unavailable' ? 'recorded FAAB unavailable (missing bids are not zero)' : ev.waivers.recordedFaabEfficiency.totalRecordedFaab + ' recorded FAAB across ' + (ev.waivers.recordedFaabEfficiency.recordedBidCount ?? '—') + ' transactions with a recorded bid' + (ev.waivers.recordedFaabEfficiency.transactionsWithMissingBid ? ' (' + ev.waivers.recordedFaabEfficiency.transactionsWithMissingBid + ' without a recorded bid)' : '') + '; retained adds ' + (ev.waivers.recordedFaabEfficiency.retainedAddCount != null ? ev.waivers.recordedFaabEfficiency.retainedAddCount : 'unavailable without roster snapshot')}. Normal churn is activity, not a penalty.` : 'Waiver activity not loaded; scorecard section only.'}</p>` +
        `<p class="mt-1"><strong>Tenure:</strong> ${esc(ev.tenure.attribution)} ${esc(ev.accounting.completeLifetime.status === 'unavailable' ? 'Complete-lifetime accounting: unavailable in this view (not inferred).' : 'Complete-lifetime accounting supplied separately.')}</p>` +
        `<p class="mt-1"><strong>Asset preservation:</strong> ${esc(ev.assetPreservation ? 'See matched-horizon cohorts in the scorecard below; horizons are never added together.' : 'Unavailable in this view.')}</p>` +
        `<p class="text-[11px] text-zinc-500 mt-1">${esc(ev.limitations.join(' '))}</p></details></section>`;
    }

    /* ---------- League transitions, contraction, expansion and dispersal ---------- */
    function dispersalBoard(input = {}) {
      const ids = Array.isArray(input.rosterIds) ? input.rosterIds.map(String).filter(Boolean) : [];
      const rounds = Contracts.positiveInteger(input.rounds) || 4;
      const style = input.style === 'linear' ? 'linear' : 'snake';
      if (!ids.length) return { ok: false, error: 'At least one participating franchise is required.', slots: [] };
      if (new Set(ids).size !== ids.length) return { ok: false, error: 'Participating franchises must be unique.', slots: [] };
      if (rounds > 20) return { ok: false, error: 'Dispersal board rounds are bounded to 20.', slots: [] };
      const slots = [];
      let n = 1;
      for (let r = 1; r <= rounds; r++) {
        const order = style === 'snake' && r % 2 === 0 ? [...ids].reverse() : ids;
        for (let i = 0; i < order.length; i++) slots.push({ overall: n++, round: r, pickInRound: i + 1, rosterId: order[i], style });
      }
      return { ok: true, style, rounds, participants: ids.length, slots, note: 'Board order only. Asset assignments or choices remain explicit inputs; no preference or prospect value is inferred.' };
    }
    function historyFingerprint(team) {
      const keep = {};
      for (const k of ['record', 'ownershipHistory', 'history', 'archive', 'managerHistory', 'historicalStats', 'championshipHistory']) if (team && team[k] !== undefined) keep[k] = team[k];
      try { return JSON.stringify(keep); } catch { return null; }
    }
    function transitionPlan(input = {}) {
      const options = input.options || {};
      const slots = input.slots || options.slots || [];
      const league = input.league || {};
      const transition = input.transition || {};
      const errors = [], warnings = [], requiresRules = [];
      const beforeTeams = cloneTeamsFresh(input.teams || [], slots, league, options);
      let teams = cloneTeamsFresh(beforeTeams, slots, league, options);
      const beforeHistory = new Map(beforeTeams.map(t => [String(t.rosterId), historyFingerprint(t)]));
      const continuity = [], appliedRookieSelections = [], explicitAssignments = [], pickActions = [];
      const unresolvedAssets = [], unresolvedFuturePickRights = [], inactiveFranchises = [], unresolvedExpansion = [];
      const teamById = id => teams.find(t => String(t.rosterId) === String(id));
      // 0. Rookie draft selections before a later contraction/dispersal.
      const rookieSelections = Array.isArray(transition.rookieDraftBeforeDispersal) ? transition.rookieDraftBeforeDispersal : (Array.isArray(transition.rookieDraft) ? transition.rookieDraft : []);
      for (const sel of rookieSelections) {
        if (!sel || !sel.player || sel.player.id == null) { errors.push({ code: 'invalid-rookie-selection', message: 'Rookie selection needs a player identity.' }); continue; }
        const pickKey = sel.pickKey ? String(sel.pickKey) : null;
        let owner = null, pick = null;
        if (pickKey) for (const t of teams) { const hit = t.picks.find(p => assetAliases(p).includes(pickKey)); if (hit) { owner = t; pick = hit; break; } }
        if (!owner) { errors.push({ code: 'rookie-draft-pick-not-found', pickKey, message: `Draft pick not owned by an active franchise: ${pickKey || 'missing key'}` }); continue; }
        owner.picks = owner.picks.filter(p => p !== pick);
        const player = normalizePlayer(sel.player);
        owner.plist = [...owner.plist, player];
        owner.assets = [...owner.plist, ...owner.picks];
        appliedRookieSelections.push({ pickKey, rosterId: owner.rosterId, player: assetBrief(player) });
      }
      // 1. Roster-ID changes preserve franchise and historical statistics.
      const rawIdChanges = transition.rosterIdChanges || transition.renameRosterIds || [];
      const idChanges = Array.isArray(rawIdChanges) ? rawIdChanges : Object.entries(rawIdChanges || {}).map(([from, to]) => ({ fromRosterId: from, toRosterId: to }));
      const idMap = new Map();
      for (const ch of idChanges) {
        const from = String(ch.fromRosterId ?? ch.from ?? ch.old ?? ''), to = String(ch.toRosterId ?? ch.to ?? ch.new ?? '');
        if (!from || !to) { errors.push({ code: 'invalid-roster-id-change', message: 'Roster-ID change needs both old and new IDs.' }); continue; }
        if (idMap.has(from)) { errors.push({ code: 'duplicate-roster-id-change', from, message: `Roster ${from} is renamed more than once.` }); continue; }
        const t = teamById(from);
        if (!t) { errors.push({ code: 'roster-id-change-source-missing', from, message: `Roster ${from} does not exist.` }); continue; }
        idMap.set(from, to);
      }
      const targetIds = new Set(teams.map(t => String(t.rosterId)));
      for (const [from, to] of idMap) {
        if (targetIds.has(to) && !idMap.has(to)) { errors.push({ code: 'roster-id-collision', from, to, message: `New roster ID ${to} is already used by another franchise.` }); }
      }
      if (idMap.size) {
        for (const t of teams) {
          const oldId = String(t.rosterId), next = idMap.get(oldId);
          if (!next || errors.some(e => e.code === 'roster-id-collision')) continue;
          const originalFranchise = t.franchiseId ?? t.rosterId;
          t.formerRosterIds = [...(Array.isArray(t.formerRosterIds) ? t.formerRosterIds : []), oldId]; t.rosterId = next; t.franchiseId = originalFranchise;
          continuity.push({ type: 'roster-id-change', franchiseId: t.franchiseId, fromRosterId: oldId, toRosterId: next, managerAttributionPreserved: true, historicalStatsPreserved: true });
        }
        if (transition.pickOriginalMap && typeof transition.pickOriginalMap === 'object') {
          for (const t of teams) { t.picks = t.picks.map(p => { const mapped = transition.pickOriginalMap[String(p.original)]; return mapped != null ? normalizePick({ ...p, original: mapped }, seasonOf(options, league, t)) : p; }); t.assets = [...t.plist, ...t.picks]; }
          warnings.push('Pick original handles were remapped only where transition.pickOriginalMap was explicitly supplied.');
        } else if (teams.some(t => t.picks.some(p => idMap.has(String(p.original))))) {
          warnings.push('Historical pick original handles were preserved; no implicit pick-origin remapping was inferred.');
        }
      }
      // 2. Manager replacements, co-ownership and vacancy.
      const replacements = Array.isArray(transition.managerReplacements) ? transition.managerReplacements : [];
      for (const rep of replacements) {
        const t = teamById(rep.rosterId ?? rep.franchiseId);
        if (!t) { errors.push({ code: 'manager-replacement-roster-missing', message: `Manager replacement targets unknown roster ${rep.rosterId}.` }); continue; }
        if (rep.ownerId == null || String(rep.ownerId).trim() === '') { errors.push({ code: 'manager-replacement-owner-missing', rosterId: t.rosterId, message: 'A replacement primary owner ID is required; do not infer one.' }); continue; }
        const priorOwnerId = t.ownerId ?? null;
        t.ownerId = String(rep.ownerId);
        if (Array.isArray(rep.coOwners)) t.coOwners = rep.coOwners.map(String);
        t.ownershipHistory = Array.isArray(t.ownershipHistory) ? [...t.ownershipHistory, { season: Contracts.seasonOrNull(rep.effectiveSeason ?? rep.season), previousOwnerId: priorOwnerId, ownerId: t.ownerId, effectiveDate: rep.effectiveDate || null, type: 'manager-replacement' }] : t.ownershipHistory;
        continuity.push({ type: 'manager-replacement', franchiseId: t.franchiseId ?? t.rosterId, rosterId: t.rosterId, priorOwnerId, newOwnerId: t.ownerId, effectiveDate: rep.effectiveDate || null, franchiseContinuityPreserved: true, historicalStatsPreserved: true });
      }
      const vacantList = Array.isArray(transition.vacantRosterIds) ? transition.vacantRosterIds : (Array.isArray(transition.vacant) ? transition.vacant : []);
      if (transition.vacant === true) requiresRules.push({ rule: 'vacant-roster-ids', message: 'Specify vacantRosterIds; a generic vacancy flag does not identify a franchise.' });
      for (const id of vacantList) {
        const t = teamById(id);
        if (!t) { errors.push({ code: 'vacant-roster-missing', rosterId: id, message: `Vacant marker targets unknown roster ${id}.` }); continue; }
        t.priorOwnerId = t.ownerId ?? null; t.ownerId = null; t.coOwners = []; t.vacant = true; t.vacantSince = transition.vacantSince || null;
        continuity.push({ type: 'vacancy', rosterId: t.rosterId, franchiseId: t.franchiseId ?? t.rosterId, priorOwnerId: t.priorOwnerId, managerStatus: 'vacant', assetsRetained: true, historicalStatsPreserved: true });
      }
      // 3. Explicit expansion franchises. Count-only expansion requires rules.
      const expansionList = Array.isArray(transition.expansion) ? transition.expansion : (transition.expansion && Array.isArray(transition.expansion.franchises) ? transition.expansion.franchises : []);
      for (const exp of expansionList) {
        if (!exp || exp.rosterId == null) { errors.push({ code: 'invalid-expansion-franchise', message: 'Each expansion franchise needs an explicit rosterId.' }); continue; }
        if (teamById(exp.rosterId)) { errors.push({ code: 'expansion-roster-id-collision', rosterId: exp.rosterId, message: `Expansion roster ID ${exp.rosterId} already exists.` }); continue; }
        const t = normalizeTeam({ ...exp, teamName: exp.teamName || exp.name || `Expansion ${exp.rosterId}`, plist: exp.plist || exp.players || [], picks: exp.picks || [], rosterId: exp.rosterId, vacancyRule: 'explicit-expansion' }, slots, league, options);
        teams.push(t);
        continuity.push({ type: 'expansion', rosterId: t.rosterId, teamName: teamLabel(t), ownerId: t.ownerId ?? null, explicitRosterSupplied: true, historicalStatsPreserved: true });
      }
      if (transition.expansion && !Array.isArray(transition.expansion) && Number.isInteger(transition.expansion.addTeams) && transition.expansion.addTeams > 0 && !expansionList.length) {
        requiresRules.push({ rule: 'expansion-franchise-definition', message: 'Expansion count alone does not define franchise IDs, owners, rosters or an expansion asset rule; no franchises were invented.' });
        unresolvedExpansion.push({ requestedAdditionalTeams: transition.expansion.addTeams, status: 'ownership-and-roster-rules-required' });
      }
      // 4. Contraction / dispersal.
      const dissolveRaw = transition.dissolveRosterIds || transition.contraction && (transition.contraction.dissolveRosterIds || transition.contraction.removeRosterIds) || [];
      let dissolve = (Array.isArray(dissolveRaw) ? dissolveRaw : [dissolveRaw]).filter(x => x != null && String(x) !== '').map(String);
      const contraction = transition.contraction || (dissolve.length ? { dissolveRosterIds: dissolve } : null);
      if (contraction) {
        const keep = Array.isArray(contraction.keepRosterIds) ? contraction.keepRosterIds.map(String) : null;
        if (keep) dissolve = teams.map(t => String(t.rosterId)).filter(id => !keep.includes(id));
        if (!dissolve.length && Number.isInteger(contraction.toTeams)) {
          if (Number.isInteger(contraction.fromTeams) && contraction.fromTeams !== teams.length) warnings.push(`Contraction fromTeams (${contraction.fromTeams}) differs from current active teams (${teams.length}).`);
          if (contraction.toTeams >= teams.length) { errors.push({ code: 'invalid-contraction-size', message: 'Contraction target must be smaller than the current team count.' }); }
          else requiresRules.push({ rule: 'contraction-dissolved-franchises', message: 'A target team count alone does not specify which franchises dissolve or how assets are allocated; supply dissolveRosterIds/keepRosterIds and dispersal rules.' });
        }
        if (dissolve.length) {
          const activeIds = teams.map(t => String(t.rosterId));
          for (const id of dissolve) if (!activeIds.includes(id)) errors.push({ code: 'dissolve-roster-missing', rosterId: id, message: `Cannot dissolve unknown roster ${id}.` });
          const dissolved = teams.filter(t => dissolve.includes(String(t.rosterId)));
          const remaining = teams.filter(t => !dissolve.includes(String(t.rosterId)));
          const recipientIds = new Set(remaining.map(t => String(t.rosterId)));
          if (contraction.toTeams != null && remaining.length !== contraction.toTeams && !errors.length) warnings.push(`Contraction leaves ${remaining.length} active franchises; target was ${contraction.toTeams}.`);
          const board = transition.dispersal && Array.isArray(transition.dispersal.order) ? dispersalBoard({ rosterIds: transition.dispersal.order, rounds: transition.dispersal.rounds || 4, style: transition.dispersal.style || 'snake' }) : null;
          if (transition.dispersal && transition.dispersal.order && board && !board.ok) errors.push({ code: 'invalid-dispersal-board', message: board.error });
          const dispersal = transition.dispersal || null;
          if (!dispersal || !(Array.isArray(dispersal.assignments) || dispersal.auction || dispersal.method)) {
            requiresRules.push({ rule: 'dispersal-method', message: 'Dissolved assets and future pick rights require explicit dispersal assignments or auction records; no allocation was inferred.' });
          }
          const taken = new Set();
          const assignments = dispersal && Array.isArray(dispersal.assignments) ? dispersal.assignments : [];
          const budgets = dispersal && dispersal.budgets && typeof dispersal.budgets === 'object' ? dispersal.budgets : null;
          const spent = {};
          const ownerPool = dissolved.flatMap(t => t.assets.map(a => ({ owner: t, asset: a })));
          for (const asg of assignments) {
            const to = asg && (asg.toRosterId ?? asg.to);
            const key = asg && (asg.assetKey ?? asg.key);
            if (!key || to == null) { errors.push({ code: 'invalid-dispersal-assignment', message: 'Each dispersal assignment needs assetKey and toRosterId.' }); continue; }
            if (!recipientIds.has(String(to))) { errors.push({ code: 'dispersal-recipient-invalid', toRosterId: to, message: 'Dispersal recipient must be an active remaining franchise.' }); continue; }
            const hit = ownerPool.find(x => assetAliases(x.asset).includes(String(key)));
            if (!hit) { errors.push({ code: 'dispersal-asset-not-in-dissolved-pool', assetKey: key, message: 'Assigned asset is not owned by a dissolved franchise.' }); continue; }
            if (taken.has(assetKey(hit.asset))) { errors.push({ code: 'dispersal-duplicate-asset', assetKey: key, message: 'Asset assigned more than once.' }); continue; }
            const price = Contracts.nonNegativeNumber(asg.price ?? asg.bid);
            if (dispersal.auction || budgets) {
              if (price == null) { errors.push({ code: 'dispersal-price-missing', assetKey: key, message: 'Auction dispersal requires an explicit non-negative price/bid.' }); continue; }
              if (budgets && Contracts.numberOrNull(budgets[to]) == null) { errors.push({ code: 'dispersal-budget-missing', toRosterId: to, message: 'Recipient budget is required for auction dispersal.' }); continue; }
              if (budgets && (spent[to] || 0) + price > budgets[to]) { errors.push({ code: 'dispersal-budget-exceeded', toRosterId: to, message: 'Auction assignment exceeds recipient budget.' }); continue; }
              spent[to] = (spent[to] || 0) + price;
            }
            taken.add(assetKey(hit.asset));
            const target = remaining.find(t => String(t.rosterId) === String(to));
            if (hit.asset.type === 'pick') target.picks = [...target.picks, hit.asset]; else target.plist = [...target.plist, hit.asset];
            target.assets = [...target.plist, ...target.picks];
            explicitAssignments.push({ assetKey: assetKey(hit.asset), fromRosterId: hit.owner.rosterId, toRosterId: target.rosterId, price: price ?? null, type: hit.asset.type });
          }
          // Future pick rights: explicit reassignment/void only; otherwise unresolved.
          const pickTreatment = transition.pickTreatment || (dispersal && dispersal.pickTreatment) || null;
          let pickTreatmentApplied = false;
          if (pickTreatment && pickTreatment.assignments && typeof pickTreatment.assignments === 'object') {
            pickTreatmentApplied = true;
            for (const [pk, to] of Object.entries(pickTreatment.assignments)) {
              if (!recipientIds.has(String(to))) { errors.push({ code: 'pick-treatment-recipient-invalid', pickKey: pk, message: 'Pick reassignment target must be active.' }); continue; }
              const owner = remaining.find(t => t.picks.some(p => assetAliases(p).includes(pk)));
              const pick = owner && owner.picks.find(p => assetAliases(p).includes(pk));
              if (!owner || !pick) { errors.push({ code: 'pick-treatment-not-found', pickKey: pk, message: 'Pick treatment references an unowned pick.' }); continue; }
              const target = remaining.find(t => String(t.rosterId) === String(to));
              owner.picks = owner.picks.filter(p => p !== pick); target.picks = [...target.picks, pick]; owner.assets = [...owner.plist, ...owner.picks]; target.assets = [...target.plist, ...target.picks];
              pickActions.push({ pickKey: pk, action: 'explicit-reassignment', fromRosterId: owner.rosterId, toRosterId: target.rosterId });
            }
          } else if (pickTreatment && pickTreatment.mode === 'void' && Array.isArray(pickTreatment.pickKeys)) {
            pickTreatmentApplied = true;
            for (const pk of pickTreatment.pickKeys) {
              const owner = remaining.find(t => t.picks.some(p => assetAliases(p).includes(pk)));
              if (!owner) { errors.push({ code: 'pick-treatment-not-found', pickKey: pk, message: 'Void treatment references an unowned pick.' }); continue; }
              owner.picks = owner.picks.filter(p => !assetAliases(p).includes(pk)); owner.assets = [...owner.plist, ...owner.picks];
              pickActions.push({ pickKey: pk, action: 'explicit-void' });
            }
          }
          // Any remaining active-owned pick whose original franchise dissolved keeps that historical origin and is listed, never zeroed.
          for (const id of dissolve) for (const t of remaining) for (const p of t.picks.filter(pk => String(pk.original) === String(id))) {
            unresolvedFuturePickRights.push({ pickKey: assetKey(p), originalFranchise: id, currentOwnerRosterId: t.rosterId, season: p.season, round: p.round, valueKnown: !!p.valueKnown, value: p.valueKnown ? p.value : null, status: 'original-franchise-dissolved', treatment: pickTreatmentApplied ? 'historical-origin-after-explicit-treatment' : 'ownership-rule-not-inferred' });
          }
          if (dispersal && (Array.isArray(dispersal.assignments) || dispersal.auction) && unresolvedFuturePickRights.length) {
            warnings.push('Remaining future picks whose original franchise dissolved keep their historical origin label and stay listed; ownership/void rules were not inferred for them.');
          }
          for (const h of ownerPool) {
            if (taken.has(assetKey(h.asset))) continue;
            const row = { assetKey: assetKey(h.asset), type: h.asset.type, name: h.asset.name, fromRosterId: h.owner.rosterId, valueKnown: !!h.asset.valueKnown, value: h.asset.valueKnown ? h.asset.value : null, status: 'unresolved-after-dispersal', requiresRule: 'dispersal-assignment' };
            unresolvedAssets.push(row);
          }
          for (const d of dissolved) inactiveFranchises.push({ ...d, inactiveReason: 'contraction', assetsSnapshot: d.assets.map(assetBrief), historyPreserved: true });
          teams = remaining;
          continuity.push({ type: 'contraction', dissolvedRosterIds: dissolve, remainingRosterIds: remaining.map(t => t.rosterId), explicitAssignments: explicitAssignments.length, unresolvedAssets: unresolvedAssets.length, historyPreserved: true });
          if (dissolve.length && !dissolve.every(id => beforeHistory.has(id))) warnings.push('Contraction references a roster not present in the baseline snapshot.');
        }
      }
      // 5. Final validations and preservation checks.
      const rosterIds = teams.map(t => String(t.rosterId));
      if (new Set(rosterIds).size !== rosterIds.length) errors.push({ code: 'duplicate-roster-ids', message: 'Transition produced duplicate roster IDs.' });
      const activeAssetKeys = new Set();
      for (const t of teams) for (const a of [...t.plist, ...t.picks]) { const k = assetKey(a); if (k && activeAssetKeys.has(k)) errors.push({ code: 'duplicate-active-asset', assetKey: k, message: 'Asset appears on more than one active franchise after transition.' }); if (k) activeAssetKeys.add(k); }
      const dissolvedIdsFinal = new Set(inactiveFranchises.map(t => String(t.rosterId)));
      let historyPreserved = true;
      for (const t of beforeTeams) {
        const id = String(t.rosterId);
        if (dissolvedIdsFinal.has(id) || idMap.has(id)) continue;
        const after = teams.find(x => String(x.rosterId) === id);
        if (!after) continue;
        if (beforeHistory.get(id) !== historyFingerprint(after)) { historyPreserved = false; warnings.push(`Historical stats fingerprint changed for roster ${id}.`); }
      }
      if (!historyPreserved) errors.push({ code: 'historical-stats-changed', message: 'Historical statistics were modified by the transition.' });
      const playerCountBefore = beforeTeams.reduce((n, t) => n + t.plist.length, 0) + appliedRookieSelections.length;
      const playerCountAfter = teams.reduce((n, t) => n + t.plist.length, 0) + inactiveFranchises.reduce((n, t) => n + (t._beforePlayerCount || 0), 0) + unresolvedAssets.filter(a => a.type === 'player').length;
      const dissolvedPlayers = inactiveFranchises.reduce((n, t) => n + (t.assetsSnapshot || []).filter(a => a.type === 'player').length, 0);
      const activePlayers = teams.reduce((n, t) => n + t.plist.length, 0);
      const unassignedPlayers = unresolvedAssets.filter(a => a.type === 'player').length;
      const originalDissolvedPlayers = dissolvedIdsFinal.size ? beforeTeams.filter(t => dissolvedIdsFinal.has(String(t.rosterId))).reduce((n, t) => n + t.plist.length, 0) : 0;
      const playersConserved = !dissolvedIdsFinal.size ? activePlayers === beforeTeams.reduce((n, t) => n + t.plist.length, 0) + appliedRookieSelections.length : (activePlayers - (beforeTeams.reduce((n, t) => n + t.plist.length, 0) - originalDissolvedPlayers) + unassignedPlayers) === originalDissolvedPlayers;
      const validation = {
        duplicateRosterIds: new Set(rosterIds).size !== rosterIds.length, duplicateActiveAssets: [...activeAssetKeys].length !== teams.reduce((n, t) => n + t.plist.length + t.picks.length, 0),
        historyPreserved, assetCounts: { beforePlayers: beforeTeams.reduce((n, t) => n + t.plist.length, 0), appliedRookieSelections: appliedRookieSelections.length, afterActivePlayers: activePlayers, dissolvedPlayers: originalDissolvedPlayers, inactiveSnapshotPlayers: dissolvedPlayers, unresolvedDissolvedPlayers: unassignedPlayers, conserved: playersConserved },
        unresolvedFuturePickRights: unresolvedFuturePickRights.length, requiresRules: requiresRules.map(r => r.rule)
      };
      return {
        schemaVersion: 'vault-league-transition-v1', engineVersion: VERSION, ok: errors.length === 0, hypothetical: true, errors, warnings, requiresRules,
        beforeTeamCount: beforeTeams.length, afterTeamCount: teams.length, teams, inactiveFranchises, continuity, appliedRookieSelections, explicitAssignments, pickActions,
        dispersal: { board: transition.dispersal && transition.dispersal.order ? dispersalBoard({ rosterIds: transition.dispersal.order, rounds: transition.dispersal.rounds || 4, style: transition.dispersal.style || 'snake' }) : null, assignments: explicitAssignments, budgetsUsed: explicitAssignments.reduce((m, a) => { if (a.price != null) m[a.toRosterId] = (m[a.toRosterId] || 0) + a.price; return m; }, {}) },
        unresolvedAssets, unresolvedFuturePickRights, unresolvedExpansion, validation,
        preserved: { historicalStats: historyPreserved, sourceTeamsUnmodified: true },
        note: 'Hypothetical transition plan only. Original league objects are not modified; missing ownership, dispersal or expansion rules are never inferred.'
      };
    }
    function applyDispersal(input = {}) {
      return transitionPlan({ ...input, transition: { contraction: { dissolveRosterIds: input.dissolvedRosterIds || (input.contraction && input.contraction.dissolveRosterIds) || [], toTeams: input.toTeams }, dispersal: input.dispersal, pickTreatment: input.pickTreatment, sequence: input.sequence, rookiesBeforeDispersal: input.rookiesBeforeDispersal, rookieDraftBeforeDispersal: input.rookieDraftBeforeDispersal } });
    }

    /* ---------- Competitive simulation audit and deterministic outlook ---------- */
    function probabilityResearch() {
      return {
        schemaVersion: 'vault-probability-research-v1', engineVersion: VERSION, status: 'new-probability-publication-offline',
        audit: {
          existingEngine: 'Vault.simulateSeason / Vault.simulateBracket',
          existingMechanism: 'Monte Carlo draws of team-week scores using blended projected/actual strength, fixed relative dispersion (default sigmaPct 0.22), schedule pairings and league standings, followed by seeded playoff bracket draws and aggregate odds calibration.',
          preservedExistingBehavior: 'Existing live model estimates shown elsewhere are retained unchanged; this release does not add new probability claims or alter official grading.',
          findings: [
            'Team-week draws use one relative dispersion parameter; player-performance uncertainty and schedule uncertainty are not separately estimated or fitted.',
            'The same draw set is reused for head-to-head and median games within a week, preserving that dependence, but larger joint roster correlations and injury-free assumptions are not empirically calibrated.',
            'No chronological league-separated holdout calibration for playoff, seeding or championship probabilities exists in the repository. Aggregate odds calibration only matches league totals; it is not empirical calibration.',
            'Future contention-window outputs are deterministic model projections, not validated probabilities.'
          ],
          unresolved: ['Calibrated playoff/seeding/championship probabilities', 'Remaining-season outcome probabilities with validated dispersion', 'Competitive improvement probabilities from proposed transactions', 'Future contention-window probabilities']
        },
        decision: 'Keep new probability models offline. Publish deterministic scenario projections and measured deltas instead of attractive unvalidated percentages.',
        requirementsBeforePromotion: ['Chronological season holdouts with whole leagues kept together', 'League-clustered uncertainty and realistic correlated scoring distributions', 'Separate schedule and player-performance variance components', 'Independently validated baseline comparison for Brier/log-loss/calibration'],
        deterministicOutlookAvailable: true, publishedNewPercentages: false
      };
    }
    function deterministicOutlook(teams, league, remainingWeeks, options = {}) {
      try {
        if (typeof Vault.simulateSeason !== 'function') return { status: 'unavailable', reason: 'simulateSeason unavailable' };
        const raw = Vault.simulateSeason(teams, league || {}, Array.isArray(remainingWeeks) ? remainingWeeks : [], { trials: 1, sigmaPct: 0, rawResearch: true, seed: Contracts.integerOrNull(options.seed) ?? 20261225 });
        const rows = [...raw.entries()].map(([rosterId, v]) => ({ rosterId, projWins: round(v.projWins, 2), projLosses: round(v.projLosses, 2), projTies: round(v.projTies, 2) }));
        return { schemaVersion: 'vault-deterministic-outlook-v1', status: 'deterministic', sigmaPct: 0, trials: 1, seed: Contracts.integerOrNull(options.seed) ?? 20261225, rows, note: 'Single mean-score deterministic scenario with zero variance. It is not a probability and does not express uncertainty or championship odds.' };
      } catch (e) { return { schemaVersion: 'vault-deterministic-outlook-v1', status: 'unavailable', reason: e.message || 'deterministic-outlook-failed' }; }
    }

    /* ---------- League of Gold / Skat Pack stored-receipt verification ---------- */
    function validateGoldReceipt(receipt) {
      const r = receipt || {};
      const b = r.benchmark || {}, chain = r.investmentChain || {}, counts = chain.counts || {};
      const assets = Array.isArray(chain.assets) ? chain.assets : [];
      const byLabel = new Map(assets.map(a => [a.label, a]));
      const trade2 = b.trade2 || {};
      const t2Picks = trade2.receivedPickAssetKeys || trade2.receivedPicksFromTradeRecord || [];
      const t2Names = trade2.receivedNames || [];
      const charbonnet = byLabel.get('Charbonnet');
      const chSpells = Array.isArray(charbonnet?.spells) ? charbonnet.spells : [];
      const earlier = chSpells.find(s => s.owner === '1' && s.acquisitionType === 'startup-draft' && s.dispositionDate === '2026-04-13');
      const later = chSpells.find(s => s.owner === '1' && s.acquisitionType === 'trade' && s.acquisitionDate === '2026-12-06');
      const holderChecks = b.holderVerification || {};
      const checks = {
        benchmarkVerified: b.verified === true,
        startupGoff: b.startupGoff?.pick === '10.06' && b.startupGoff?.playerId === '3163' && b.startupGoff?.playerName === 'Jared Goff',
        rookieAllen: b.rookieAllen?.pick === '3.03' && b.rookieAllen?.playerId === '13405' && b.rookieAllen?.playerName === 'Kaytron Allen',
        startupGainwell: b.startupGainwell?.pick === '18.06' && b.startupGainwell?.playerId === '7567' && b.startupGainwell?.playerName === 'Kenny Gainwell',
        trade1GoffAllenForRice: Array.isArray(b.trade1?.sentFromSkatPack) && ['13405', '3163'].every(id => b.trade1.sentFromSkatPack.includes(id)) && Array.isArray(b.trade1?.receivedBySkatPack) && b.trade1.receivedBySkatPack.includes('10229'),
        trade2RiceGainwellForCharbonnetAndPicks: Array.isArray(trade2.sentFromSkatPack) && ['10229', '7567'].every(id => trade2.sentFromSkatPack.includes(id)) && (trade2.receivedBySkatPack?.players || []).includes('9753') && ['pick:2027-3-8', 'pick:2028-2-8'].every(k => t2Picks.includes(k)) && t2Names.some(x => /Zach Charbonnet/.test(x)) && t2Names.some(x => /2027/.test(x) && /Round 3/.test(x)) && t2Names.some(x => /2028/.test(x) && /Round 2/.test(x)),
        separateEarlierCharbonnetSpell: chSpells.length === 3 && !!earlier && !!later && earlier.spellId !== later.spellId,
        connectedRoots: counts.assets === 5 && counts.spells === 12 && counts.components === 4 && counts.trades === 3 && assets.length === 5 && sum(assets.map(a => a.spells?.length || 0)) === 12 && (chain.components || []).length === 4 && (chain.trades || []).length === 3,
        chainChecks: Object.values(chain.checks || {}).every(Boolean) && Object.keys(chain.checks || {}).length >= 4,
        holdersAgree: ['Goff', 'Allen', 'Rice', 'Gainwell', 'Charbonnet'].every(k => holderChecks[k]?.agreed === true),
        earlierSpellPreserved: earlier && earlier.status === 'closed' && earlier.dispositionValue === 3667,
        laterSpellOpen: later && later.status === 'open'
      };
      const passed = Object.values(checks).every(Boolean);
      return {
        schemaVersion: 'vault-gold-chain-verification-v1', passed, checks,
        chain: { assets: assets.map(a => ({ label: a.label, name: a.name, spells: a.spells?.length || 0, currentHolder: a.currentHolder })), counts: { assets: counts.assets, spells: counts.spells, components: counts.components, trades: counts.trades }, earlierCharbonnetSpell: earlier ? { spellId: earlier.spellId, acquisitionType: earlier.acquisitionType, acquisitionDate: earlier.acquisitionDate, dispositionDate: earlier.dispositionDate, dispositionValue: earlier.dispositionValue } : null, laterCharbonnetSpell: later ? { spellId: later.spellId, acquisitionType: later.acquisitionType, acquisitionDate: later.acquisitionDate, status: later.status } : null },
        note: 'Verifies the stored validated Gold receipt; no new Sleeper requests and no future information are used.'
      };
    }
    function evaluateSkatPackPortfolio(receipt) {
      const r = receipt || {};
      const chain = validateGoldReceipt(r);
      const trades = Array.isArray(r.skatPack?.allTrades) ? r.skatPack.allTrades : [];
      const jtId = '1394925696073072640';
      const jt = r.jtNicoTrade || null;
      const jtTrade = trades.find(t => String(t.transactionId) === jtId) || null;
      const alloc = trades.filter(t => isNum(t.eventual?.allocatedRegularWins)).map(t => ({ transactionId: t.transactionId, date: t.date, sent: (t.sent || []).map(x => x.name), received: (t.received || []).map(x => x.name), allocatedRegularWins: t.eventual.allocatedRegularWins, marketValueSacrificedAtTrade: t.eventual?.marketValueSacrificedAtTrade ?? null, classification: t.eventual?.classification || null, atTimeGradeBucket: t.atTime?.gradeBucket || null, atTimeFairnessPct: t.atTime?.fairnessPct ?? null, marketVerified: t.atTime?.marketVerified === true }));
      const allocatedPositive = alloc.filter(t => t.allocatedRegularWins > 0.000001);
      const allocatedNegative = alloc.filter(t => t.allocatedRegularWins < -0.000001);
      const jtAlloc = alloc.find(t => String(t.transactionId) === jtId) || null;
      const jtAllocated = jtAlloc ? jtAlloc.allocatedRegularWins : null;
      const offsetting = allocatedNegative.filter(t => String(t.transactionId) !== jtId).sort((a, b) => a.allocatedRegularWins - b.allocatedRegularWins);
      const weekly = Array.isArray(jt?.weekly) ? jt.weekly : [];
      const changedWeeks = weekly.filter(w => w.directReversal && (w.directReversal.headOutcomeChanged || w.directReversal.medianOutcomeChanged)).map(w => ({ week: w.week, year: w.year, headChanged: !!w.directReversal.headOutcomeChanged, medianChanged: !!w.directReversal.medianOutcomeChanged, totalWinChange: w.directReversal.totalWinChange ?? null, allocatedTotalWins: w.jointAllocation?.allocatedTotalWins ?? null, allocatedPoints: w.jointAllocation?.allocatedPoints ?? null, jointTrades: w.jointAllocation?.jointTrades ?? null }));
      const headChanged = weekly.filter(w => w.directReversal?.headOutcomeChanged).length;
      const medianChanged = weekly.filter(w => w.directReversal?.medianOutcomeChanged).length;
      const directChanged = weekly.filter(w => w.directReversal && (w.directReversal.headOutcomeChanged || w.directReversal.medianOutcomeChanged));
      const sacrificeTrades = trades.filter(t => isNum(t.eventual?.marketValueSacrificedAtTrade) && t.eventual.marketValueSacrificedAtTrade > 0);
      const byClass = {};
      for (const t of trades) { const c = t.eventual?.classification || 'unclassified'; byClass[c] = (byClass[c] || 0) + 1; }
      const atTimeBuckets = {};
      for (const t of trades) { const k = t.atTime?.gradeBucket || 'unavailable'; atTimeBuckets[k] = (atTimeBuckets[k] || 0) + 1; }
      const totalAllocated = sum(alloc.map(t => t.allocatedRegularWins));
      const reportedPortfolio = r.skatPack?.summary?.competitive?.regularPortfolio || null;
      const production = r.skatPack?.summary?.production?.all || null;
      return {
        schemaVersion: 'vault-skat-portfolio-evaluation-v1', engineVersion: VERSION, source: 'stored validated Gold receipt; zero new API requests',
        chain,
        portfolio: {
          tradeCount: trades.length, allocatedTradeCount: alloc.length, unallocatedTradeCount: trades.length - alloc.length,
          allocatedNetRegularWinsAllTrades: round(totalAllocated, 4), positiveAllocatedTrades: allocatedPositive.map(t => ({ transactionId: t.transactionId, date: t.date, allocatedRegularWins: t.allocatedRegularWins, sent: t.sent, received: t.received })), negativeAllocatedTrades: alloc.filter(t => t.allocatedRegularWins < -0.000001).map(t => ({ transactionId: t.transactionId, date: t.date, allocatedRegularWins: t.allocatedRegularWins, sent: t.sent, received: t.received })),
          jtNicoJointAllocatedRegularWins: jtAllocated != null ? round(jtAllocated, 4) : null,
          nonJtAllocatedNetRegularWins: round(totalAllocated - (jtAllocated || 0), 4),
          offsettingTrades: offsetting.map(t => ({ transactionId: t.transactionId, date: t.date, allocatedRegularWins: t.allocatedRegularWins, sent: t.sent, received: t.received })),
          reportedPortfolio: reportedPortfolio ? { weeks: reportedPortfolio.weeks, head: reportedPortfolio.head, median: reportedPortfolio.median, totalWins: reportedPortfolio.totalWins, points: reportedPortfolio.points } : null,
          reconciliation: reportedPortfolio && isNum(reportedPortfolio.totalWins) ? round(totalAllocated - reportedPortfolio.totalWins, 4) : null,
          note: 'Allocated trades are joint-portfolio shares across overlapping trades; positive and negative contributions combine to the portfolio estimate. Unallocated outcomes remain unknown, not zero.'
        },
        jtNico: jt ? {
          transactionId: jt.transactionId, date: jt.date, teams: jt.teams, skatSide: jt.skatSide,
          observed: jt.observed || null,
          directReversal: { ...(jt.directReversalEstimate || {}), computedChangedWeeks: directChanged.length, computedHeadChangedWeeks: headChanged, computedMedianChangedWeeks: medianChanged, note: 'Direct reversal removes only this trade from weekly lineups; a counterfactual scenario estimate, not proof of causation.' },
          jointAllocation: jt.jointAllocationEstimate || null,
          weeklyCompetitiveContribution: { weeks: weekly.length, changedOutcomeWeeks: directChanged.length, changedWeeks, note: 'Weekly rows keep direct reversal and joint-allocation shares separate; never add them together.' },
          marketValueSacrificeAtTrade: jtTrade?.eventual?.marketValueSacrificedAtTrade ?? null, atTime: jtTrade?.atTime || null
        } : null,
        marketValueSacrifice: {
          tradesWithPositiveMarketValueSacrifice: sacrificeTrades.length, totalAtTradeMarkSacrifice: sum(sacrificeTrades.map(t => t.eventual.marketValueSacrificedAtTrade)),
          jtNicoSacrifice: jtTrade?.eventual?.marketValueSacrificedAtTrade ?? null,
          classifications: byClass, atTimeGradeBuckets: atTimeBuckets,
          realizedProduction: production ? { starterPointsReported: production.starterPointsReported, benchPointsReported: production.benchPointsReported, replacementAdjusted: production.replacementAdjusted || null, starterPointsComplete: production.starterPointsComplete === true } : null,
          note: 'Market-mark sacrifice at trade time, realized points and allocated wins are separate measures. A mark sacrifice is not a realized cash loss.'
        },
        contemporaneousFit: {
          status: 'partial-unavailable-for-full-roster-needs', futureInfoExcluded: true,
          available: ['at-time grade bucket and fairness from stored receipt', 'market mark sacrifice at trade time', 'annual allocated portfolio and direct reversal scenarios for observed weeks', 'Skat Pack season 2026 span of 23 trades'],
          unavailable: 'The stored public receipt does not contain complete dated pre-trade rosters, legal lineups, available free agents or contemporaneous projections for each Skat Pack trade. End-of-season standings and roster snapshots are deliberately not used to judge earlier moves. Full fresh strategy-engine roster-need assessment requires explicitly supplied dated pre-trade snapshots.',
          independentEngineReview: 'Strategy-engine policy can evaluate trades only when dated roster snapshots are supplied; no synthetic roster is fabricated here. The benchmark chain and portfolio measures were independently recomputed from the validated receipt.'
        },
        limitations: ['League of Gold/Skat Pack are selected cases, not representative population evidence.', 'Allocated win shares and direct reversal are different counterfactual measures and are kept separate.', 'Trade-level outcomes cover observed weeks only.', 'No new API requests, private database access, pricing changes or Vault Values changes.'],
      };
    }
    const api = {
      version: VERSION, schemaVersion: 'vault-strategy-engine-4.5', OBJECTIVES, objectiveProfiles: OBJECTIVES, objectiveId,
      normalizeTeam, normalizeTeams, computeTeamMetrics, compactMetrics, assessLeague, assessTeam,
      validateTrade, applyTrade, optimizeTrades, partnerIntelligence,
      createScenario, replayScenario, applyScenarioTrade, undoScenario, resetScenario, evaluateScenario, compareScenarios,
      playerEvidence, playerEvidenceSummary, renderPlayerEvidenceHtml, trendFromSeries,
      rookieProductionAnalysis, unresolvedFutureDraftRights, draftCapitalConcentration, draftIntelligence,
      managerEffectiveness, renderManagerEffectivenessHtml,
      dispersalBoard, transitionPlan, applyDispersal,
      probabilityResearch, deterministicOutlook, validateGoldReceipt, evaluateSkatPackPortfolio,
      limits: { maxSearchEvaluationsDefault: 240, maxSearchDeadlineMsDefault: 350, maxScenarioSteps: 24 }
    };
    return Object.freeze(api);
  }
  if (typeof module === 'object' && module.exports) module.exports = factory;
  else if (root) {
    // vault-core.js declares Vault as a classic-script lexical binding, so read both
    // the lexical global and the window property for browser and worker embeddings.
    const core = (typeof Vault !== 'undefined' && Vault) || root.Vault;
    const contracts = (typeof VaultContracts !== 'undefined' && VaultContracts) || root.VaultContracts;
    root.VaultStrategy = factory(core, contracts, { DynastyIntelligence: root.DynastyIntelligence });
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
