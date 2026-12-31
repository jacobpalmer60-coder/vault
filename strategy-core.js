/* Vault 4.6 strategy core: shared normalization, Vault lineup metrics, league/team
   assessment, trade validation/application and player/team/manager/draft evidence.
   This module has no optimizer, partner search, scenario workspace or transition code,
   so evidence-only pages can load it without initializing the full trade optimizer.
   Browser: VaultStrategyCore = factory(Vault, VaultContracts); on evidence-only pages it
   is also exposed as VaultStrategy until the full facade (strategy-engine.js) loads.
   Node: const core = require('./strategy-core.js')(Vault, Contracts, {DynastyIntelligence}). */
(function (root) {
  function factory(Vault, Contracts, deps) {
    const VERSION = 'vault-strategy-5.0.0';
    const isNum = v => typeof v === 'number' && Number.isFinite(v);
    const finite = isNum;
    const numOrNull = v => Contracts.numberOrNull(v);
    const posOrNull = v => Contracts.positiveNumber(v);
    const round = (v, d = 2) => isNum(v) ? Math.round(v * 10 ** d) / 10 ** d : null;
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const mean = xs => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
    const sum = xs => xs.reduce((a, b) => a + b, 0);
    const pct = (a, b) => isNum(a) && isNum(b) && b !== 0 ? a / b : null;
    const diffOrNull = (a, b) => isNum(a) && isNum(b) ? a - b : null;
    const roundOrNull = (v, d = 2) => isNum(v) ? round(v, d) : null;
    const MAX_SCENARIO_STEPS = 24;
    /* Bounded search presets. Explicit maxEvaluations/deadlineMs options override these. */
    const SEARCH_PRESETS = Object.freeze({
      fast: { id: 'fast', label: 'Fast bounded search', maxEvaluations: 80, deadlineMs: 250 },
      balanced: { id: 'balanced', label: 'Balanced bounded search', maxEvaluations: 240, deadlineMs: 700 },
      thorough: { id: 'thorough', label: 'Thorough bounded search', maxEvaluations: 600, deadlineMs: 1600 }
    });
    const DEFAULT_CONSTRAINTS = Object.freeze({
      protectPlayerKeys: [], protectPickYears: [], protectPickRounds: [], protectPickKeys: [],
      maxMarketValueSacrifice: null, minLineupImprovement: null, preserveDepth: false,
      minPositionCounts: {}, targetPlayerKeys: [], targetPositions: [], maxTotalAssets: null,
      requireKnownValuations: true
    });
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
    /* Versioned provisional strategy objective utility policies. These are strategy
       recommendation policies only: they never change official trade grades, official
       pricing or Vault Values. Utilities from different policy versions are not on
       the same numerical scale and must not be compared directly. */
    const OBJECTIVE_POLICIES = Object.freeze({
      'vault46-provisional': Object.freeze({
        id: 'vault46-provisional', label: 'Vault 4.6 provisional linear policy', status: 'legacy-provisional-policy-not-calibrated',
        transform: 'identity (raw components)',
        normalization: 'Lineup and depth divide by 5% of pre-trade legal-lineup PPG; future adds 5%-lineup-production and 10%-team-value terms; capital, depreciation and undervalued divide value by 5% of known team value; youth adds weighted-age years (divided by 2) plus young-core share.',
        knownLimitation: 'Component ranges differ materially (depreciation reached about 2.17x lineup on the 4.6 audit fixture), so declared weights are not equal units of influence.',
        utilityComparableWith: ['vault46-provisional'],
        note: 'Preserved so Vault 4.6 receipts remain reproducible. Not used as the Vault 5.0 default.'
      }),
      'vault50-bounded-v1': Object.freeze({
        id: 'vault50-bounded-v1', label: 'Vault 5.0 bounded provisional policy', status: 'provisional-policy-not-calibrated',
        transform: 'signed saturation c / (1 + |c|) applied to each dimensioned raw component',
        normalization: 'Each raw component keeps its dimensioned definition, then maps monotonically into (-1, 1) by c / (1 + |c|). Zero stays zero, signs are preserved and extreme packages have diminishing marginal utility.',
        knownLimitation: 'Bounded saturation compresses extreme components and changes utility scale; utilities are not comparable with the legacy linear policy. Weights remain provisional policy choices, not calibrated probabilities.',
        utilityComparableWith: ['vault50-bounded-v1'],
        note: 'Default Vault 5.0 provisional strategy policy. Validated on the 8x8 audit fixture by scripts/audit-vault50-policy.js.'
      })
    });
    const DEFAULT_OBJECTIVE_POLICY = 'vault50-bounded-v1';
    const OBJECTIVE_POLICY_ALIASES = { vault46: 'vault46-provisional', legacy: 'vault46-provisional', vault50: 'vault50-bounded-v1', bounded: 'vault50-bounded-v1', 'vault50-bounded': 'vault50-bounded-v1' };
    function objectivePolicyId(value) {
      const key = String(value == null ? '' : value).trim().toLowerCase();
      if (OBJECTIVE_POLICIES[key]) return key;
      if (OBJECTIVE_POLICY_ALIASES[key]) return OBJECTIVE_POLICY_ALIASES[key];
      return DEFAULT_OBJECTIVE_POLICY;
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
      return season != null && roundN != null && original != null && String(original).trim() !== '' ? `pick:${season}-${roundN}-${String(original).trim()}` : null;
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
      const value = rawValue != null ? rawValue : (knownZero ? 0 : null);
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
        value,
        rawValue,
        valueKnown,
        valueStatus: valueKnown ? 'known' : 'missing',
        projected,
        ppg: ppgKnown ? rawPpg : null,
        ppgKnown,
        ppgStatus: ppgKnown ? 'known' : 'missing',
        age: ageKnown ? ageRaw : null,
        ageKnown,
        ageStatus: ageKnown ? 'known' : 'missing',
        ageRaw,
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
      const canonicalKey = seasonN != null && roundN != null && original !== '' ? `pick:${seasonN}-${roundN}-${original}` : null;
      const rawValue = Contracts.positiveNumber(p && p.value);
      const knownZero = p && p.valueKnown === true && p.value === 0;
      const valueKnown = rawValue != null || knownZero;
      const value = rawValue != null ? rawValue : (knownZero ? 0 : null);
      const key = canonicalKey || (p && p.key ? String(p.key) : null);
      const out = {
        ...(p || {}),
        type: 'pick',
        _key: key,
        canonicalKey,
        identityComplete: canonicalKey != null,
        season: seasonN,
        round: roundN,
        original,
        originalName: p && (p.originalName || p.originalTeamName || p.original_name) || undefined,
        name: p && p.name || (seasonN != null && roundN != null ? `${seasonN} Round ${roundN} pick · ${original || 'origin unknown'}` : 'Unresolved draft pick'),
        pos: 'PICK',
        value,
        rawValue,
        valueKnown,
        valueStatus: valueKnown ? 'known' : 'missing',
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

    function projectionKnown(p) {
      return !!(p && p.ppgKnown !== false && p.projected !== false && isNum(p.ppg) && p.ppg >= 0);
    }

    /* Shared Vault lineup math with missing projections excluded rather than
       counted as 0. Returns both the known subtotal and completeness metadata. */
    function safeLineupData(plist, slots, weeks) {
      const slotList = Array.isArray(slots) ? slots : [];
      const playable = plist.filter(projectionKnown);
      const missingProjections = plist.length - playable.length;
      if (!slotList.length) {
        return { total: null, vorpTotal: null, vorpComplete: false, starters: [], unfilledSlots: null, missingProjections, weeks: Array.isArray(weeks) ? weeks.length : 0, byWeek: null, projectionsComplete: missingProjections === 0, complete: false, coverageKnown: false };
      }
      let detail = null, unfilledSlots = null;
      try {
        if (Array.isArray(weeks) && weeks.length) {
          detail = Vault.seasonLineupDetail(playable, slotList, weeks);
          if (Array.isArray(detail.starters) && detail.starters.length === slotList.length) {
            unfilledSlots = detail.starters.filter(s => !s || s.id == null).length;
          } else {
            try { unfilledSlots = Vault.optimalLineupDetail(Vault.typicalPool ? Vault.typicalPool(playable, weeks) : playable, slotList).unfilledSlots; } catch { unfilledSlots = null; }
          }
        } else {
          detail = Vault.seasonLineupDetail(playable, slotList, []);
          if (isNum(detail.unfilledSlots)) unfilledSlots = detail.unfilledSlots;
          else { try { unfilledSlots = Vault.optimalLineupDetail(playable, slotList).unfilledSlots; } catch { unfilledSlots = null; } }
        }
      } catch {
        try {
          const fallback = Vault.optimalLineupDetail(playable, slotList);
          detail = fallback; unfilledSlots = fallback.unfilledSlots;
        } catch { detail = null; unfilledSlots = null; }
      }
      const total = detail && isNum(detail.total) ? detail.total : null;
      const starters = detail && Array.isArray(detail.starters) ? detail.starters.map(s => ({
        slot: s.slot, id: s.id == null ? null : s.id, name: s.name || null, pos: s.pos || null,
        ppg: s.id == null ? null : (isNum(s.ppg) ? s.ppg : null),
        projectedPoints: s.id == null ? 0 : (isNum(s.projectedPoints) ? s.projectedPoints : null),
        starts: s.starts ?? null
      })) : [];
      const coverageKnown = isNum(unfilledSlots);
      const projectionsComplete = missingProjections === 0;
      return {
        total, vorpTotal: detail && isNum(detail.vorpTotal) ? detail.vorpTotal : null,
        vorpComplete: !!(detail && detail.vorpComplete), starters,
        unfilledSlots: coverageKnown ? unfilledSlots : null, missingProjections,
        weeks: Array.isArray(weeks) ? weeks.length : 0, byWeek: detail && detail.byWeek ? detail.byWeek : null,
        projectionsComplete, complete: projectionsComplete && total != null && coverageKnown, coverageKnown
      };
    }

    function normalizeTeam(team, slots, league, options) {
      if (!team || typeof team !== 'object') throw new Error('Team unavailable');
      const season = seasonOf(options, league, team);
      const rosterUnknownFlag = team.rosterKnown === false || team.rosterMembershipKnown === false || team.rosterUnknown === true || team.plistUnknown === true;
      const rosterKnown = !rosterUnknownFlag && (Array.isArray(team.plist) || Array.isArray(team.players) || team.vacant === true);
      const srcPlayers = Array.isArray(team.plist) ? team.plist : (Array.isArray(team.players) ? team.players : []);
      const pickUnknownFlag = team.pickInventoryKnown === false || team.picksKnown === false || team.picksUnknown === true;
      const picksInventoryKnown = !pickUnknownFlag && (Array.isArray(team.picks) || team.vacant === true);
      const srcPicks = Array.isArray(team.picks) ? team.picks : [];
      const plist = srcPlayers.filter(Boolean).map(normalizePlayer);
      const picks = srcPicks.filter(Boolean).map(p => normalizePick(p, season));
      const knownValue = list => sum(list.filter(p => p.valueKnown && isNum(p.value)).map(p => p.value));
      const pricedPlayers = plist.filter(p => p.valueKnown && p.value > 0);
      const unpricedPlayers = plist.filter(p => !p.valueKnown);
      const total = knownValue(plist);
      const qb = knownValue(plist.filter(p => p.pos === 'QB'));
      const rb = knownValue(plist.filter(p => p.pos === 'RB'));
      const wr = knownValue(plist.filter(p => p.pos === 'WR'));
      const te = knownValue(plist.filter(p => p.pos === 'TE'));
      const startable = team.startable && SKILL.every(k => isNum(team.startable[k.toLowerCase()])) ? { ...team.startable } : defaultStartable(slots);
      const posFloor = Math.max(300, total * 0.02);
      /* Recompute roster-derived fields; never trust stale posCount/posPpg/age/lineup. */
      const posCount = {
        qb: plist.filter(p => p.pos === 'QB' && p.valueKnown && p.value >= posFloor).length,
        rb: plist.filter(p => p.pos === 'RB' && p.valueKnown && p.value >= posFloor).length,
        wr: plist.filter(p => p.pos === 'WR' && p.valueKnown && p.value >= posFloor).length,
        te: plist.filter(p => p.pos === 'TE' && p.valueKnown && p.value >= posFloor).length
      };
      const topPpg = (pos, n) => plist.filter(p => p.pos === pos && p.ppgKnown).map(p => p.ppg * (isNum(p.availability) ? p.availability : Vault.availShare ? Vault.availShare(p) : 1)).sort((a, b) => b - a).slice(0, Math.max(0, Math.round(n))).reduce((s, v) => s + v, 0);
      const posPpg = {
        qb: topPpg('QB', startable.qb), rb: topPpg('RB', startable.rb), wr: topPpg('WR', startable.wr), te: topPpg('TE', startable.te)
      };
      const aged = pricedPlayers.filter(p => p.ageKnown);
      const ageValue = sum(aged.map(p => p.value));
      const ageWeighted = ageValue > 0 ? sum(aged.map(p => p.value * p.age)) / ageValue : null;
      const missingAge = plist.filter(p => !p.ageKnown).length;
      const missingAgePriced = pricedPlayers.filter(p => !p.ageKnown).length;
      const ageComplete = rosterKnown && missingAge === 0 && ageValue > 0;
      const youngCoreShare = ageValue > 0 ? sum(aged.filter(p => p.age <= 24).map(p => p.value)) / ageValue : null;
      const oldValueShare = ageValue > 0 ? sum(aged.filter(p => { const cliff = DEPRECIATING_AGE[p.pos]; return cliff != null && p.age >= cliff; }).map(p => p.value)) / ageValue : null;
      const unpricedPicks = picks.filter(p => !p.valueKnown);
      const picksKnownValue = knownValue(picks);
      const picksValueComplete = picksInventoryKnown && unpricedPicks.length === 0;
      const lineup = safeLineupData(plist, slots, lineupWeeks(options));
      const out = {
        ...team,
        _strategyNormalized: VERSION,
        _strategyCacheKey: teamCacheKey(slots, options),
        rosterId: team.rosterId ?? team.roster_id ?? team.id,
        teamName: team.teamName || team.team_name || (team.rosterId != null ? `Team ${team.rosterId}` : 'Team'),
        ownerId: team.ownerId ?? team.owner_id ?? null,
        coOwners: Array.isArray(team.coOwners) ? [...team.coOwners] : (Array.isArray(team.co_owners) ? [...team.co_owners] : []),
        plist,
        picks,
        rosterKnown,
        pickInventoryKnown: picksInventoryKnown,
        total,
        qb, rb, wr, te,
        startable,
        posCount: { ...posCount },
        posPpg,
        age: ageWeighted,
        ageComplete,
        missingAge,
        missingAgePriced,
        youngCoreShare,
        oldValueShare,
        ageValueKnown: ageValue,
        picksValue: picksKnownValue,
        picksValueComplete,
        unpricedPicks: unpricedPicks.length,
        unpricedPlayers: unpricedPlayers.length,
        playerValueComplete: rosterKnown && unpricedPlayers.length === 0,
        overall: total + picksKnownValue,
        overallComplete: rosterKnown && picksInventoryKnown && unpricedPlayers.length === 0 && unpricedPicks.length === 0,
        lineup: rosterKnown ? lineup.starters : [],
        opt: rosterKnown ? lineup.total : null,
        optByWeek: rosterKnown ? lineup.byWeek : null,
        vorpTotal: rosterKnown ? lineup.vorpTotal : null,
        vorpComplete: rosterKnown ? lineup.vorpComplete : false,
        unfilledSlots: rosterKnown ? lineup.unfilledSlots : null,
        lineupComplete: rosterKnown ? lineup.complete : false,
        lineupProjectionsComplete: rosterKnown ? lineup.projectionsComplete : false,
        lineupCoverageKnown: rosterKnown ? lineup.coverageKnown : false,
        missingProjections: rosterKnown ? lineup.missingProjections : null,
        season,
        assets: [...plist, ...picks]
      };
      out.keyOf = null;
      delete out.keyOf;
      return out;
    }

    function teamCacheKey(slots, options) {
      const w = lineupWeeks(options || {});
      return JSON.stringify(slots || []) + '|' + (w || []).map(x => (x && typeof x === 'object' ? (x.week ?? x[0] ?? '') : x)).join(',');
    }

    function normalizeTeams(teams, slots, league, options) {
      if (!Array.isArray(teams)) throw new Error('Teams must be an array');
      const key = teamCacheKey(slots, options);
      return teams.map(t => (t && t._strategyNormalized === VERSION && t._strategyCacheKey === key) ? t : normalizeTeam(t, slots, league, options));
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
      const t = team && team._strategyNormalized === VERSION ? team : normalizeTeam(team, slots, league, options);
      const rawPool = Array.isArray(pool) && pool.length ? pool : [t];
      const poolNorm = rawPool.map(x => x && x._strategyNormalized === VERSION ? x : normalizeTeam(x, slots, league, options));
      const season = seasonOf(options, league, t);
      const lineupPpg = t.rosterKnown === true && isNum(t.opt) ? t.opt : null;
      const lineupComplete = t.rosterKnown === true && !!t.lineupComplete && isNum(lineupPpg);
      const lineupCoverageKnown = t.rosterKnown === true && !!t.lineupCoverageKnown && isNum(t.unfilledSlots);
      let depth = { reserve: null, loss: null, partial: true, complete: false };
      if (t.rosterKnown === true) try {
        const d = Vault.productionBreakdown(t.plist, slots, p => scoreFn(p));
        if (d && isNum(d.reserve) && isNum(d.loss)) {
          const complete = !d.partial && t.missingProjections === 0 && lineupCoverageKnown;
          depth = { reserve: complete ? d.reserve : null, loss: complete ? d.loss : null, partial: !!d.partial || !complete, complete };
        }
      } catch { depth = { reserve: null, loss: null, partial: true, complete: false }; }
      let window = null;
      try { window = Vault.contentionWindow(t, poolNorm); } catch { window = null; }
      let profile = { posPct: {}, needs: [], surpluses: [] };
      try { profile = Vault.positionalProfile(t, poolNorm) || profile; } catch {}
      let playoffLine = null;
      try { const pl = Vault.playoffLine(poolNorm); if (pl && isNum(pl.playoffLine)) playoffLine = pl.playoffLine; } catch {}
      const pricedPlayers = t.plist.filter(p => p.valueKnown && p.value > 0);
      const unpricedPlayers = t.plist.filter(p => !p.valueKnown);
      const playerValue = sum(pricedPlayers.map(p => p.value));
      const playerValueComplete = t.rosterKnown === true && unpricedPlayers.length === 0;
      const sortedVals = pricedPlayers.map(p => p.value).sort((a, b) => b - a);
      const topSum = n => sum(sortedVals.slice(0, n));
      const pricedPicks = t.picks.filter(p => p.valueKnown && p.value > 0);
      const unpricedPicks = t.picks.filter(p => !p.valueKnown);
      const pickValue = sum(t.picks.filter(p => p.valueKnown && isNum(p.value)).map(p => p.value));
      const picksValueComplete = t.pickInventoryKnown === true && unpricedPicks.length === 0;
      let draftQuality = 0, draftPartial = 0, draftUnknown = 0, draftQualityComplete = t.pickInventoryKnown === true;
      const pickRights = [];
      for (const p of t.picks) {
        const o = pickOpportunity(p, season);
        if (o.partial) draftPartial++;
        const known = o.resourceQuality != null && isNum(o.resourceQuality);
        if (!known) draftUnknown++; else draftQuality += o.resourceQuality;
        if (!known || o.partial || !p.identityComplete || p.season == null || p.round == null || p.original === '') draftQualityComplete = false;
        if (!p.valueKnown || !known || o.partial || p.season == null || p.round == null || p.original === '') {
          pickRights.push({ key: p._key, name: p.name, season: p.season, round: p.round, original: p.original || null, valueKnown: p.valueKnown, value: p.valueKnown ? p.value : null, opportunityKnown: known, partial: !!o.partial, reason: !p.valueKnown ? 'market-value-unavailable' : !known ? 'draft-opportunity-unavailable' : 'partial-opportunity' });
        }
      }
      const capitalComplete = t.pickInventoryKnown === true && picksValueComplete && draftQualityComplete;
      const ageRows = pricedPlayers.filter(p => p.ageKnown);
      const ageDenom = sum(ageRows.map(p => p.value));
      const ageWeighted = ageDenom > 0 ? sum(ageRows.map(p => p.value * p.age)) / ageDenom : null;
      const missingAge = t.plist.filter(p => !p.ageKnown).length;
      const missingAgePriced = pricedPlayers.filter(p => !p.ageKnown).length;
      const ageComplete = t.rosterKnown === true && missingAge === 0 && ageDenom > 0 && isNum(ageWeighted);
      const youngCoreShare = ageDenom > 0 ? sum(ageRows.filter(p => p.age <= 24).map(p => p.value)) / ageDenom : null;
      const oldValueShare = ageDenom > 0 ? sum(ageRows.filter(p => { const cliff = DEPRECIATING_AGE[p.pos]; return cliff != null && p.age >= cliff; }).map(p => p.value)) / ageDenom : null;
      const positions = {};
      for (const pos of SKILL) {
        const at = t.plist.filter(p => p.pos === pos);
        const pricedAt = at.filter(p => p.valueKnown && p.value > 0);
        const knownPpg = at.filter(p => p.ppgKnown).map(p => p.ppg).sort((a, b) => b - a);
        positions[pos] = {
          count: at.length,
          countComplete: t.rosterKnown === true,
          pricedCount: pricedAt.length,
          value: sum(pricedAt.map(p => p.value)),
          starterQuality: knownPpg.length ? knownPpg[0] : null,
          topTwoPpg: knownPpg.slice(0, 2),
          need: !!(profile.needs || []).includes(pos.toLowerCase()),
          surplus: !!(profile.surpluses || []).includes(pos.toLowerCase())
        };
      }
      const starters = (t.lineup || []).map(s => ({ slot: s.slot, id: s.id == null ? null : String(s.id), name: s.name || null, pos: s.pos || null, projectedPoints: isNum(s.projectedPoints) ? s.projectedPoints : null, starts: s.starts ?? null }));
      const winProjPpg = window && Array.isArray(window.projPPG) ? window.projPPG : [];
      const winProjVal = window && Array.isArray(window.proj) ? window.proj : [];
      const futureYears = winProjPpg.length > 1 ? winProjPpg.slice(1) : [];
      const futureValYears = winProjVal.length > 1 ? winProjVal.slice(1) : [];
      const futureProdKnown = futureYears.length && futureYears.every(isNum) ? futureYears : null;
      const futureValKnown = futureValYears.length && futureValYears.every(isNum) ? futureValYears : null;
      const futureProductionComplete = !!(futureProdKnown && t.lineupProjectionsComplete === true && t.missingAge === 0 && t.rosterKnown === true);
      const futureValueComplete = !!(futureValKnown && playerValueComplete && picksValueComplete && t.missingAge === 0);
      const futureProduction = futureProductionComplete ? mean(futureProdKnown) : null;
      const futureValueKnownSubtotal = futureValKnown ? mean(futureValKnown) : null;
      const futureValue = t.rosterKnown === true ? futureValueKnownSubtotal : null;
      const rec = t.record || {};
      const w = Contracts.nonNegativeNumber(rec.wins), l = Contracts.nonNegativeNumber(rec.losses), ties = Contracts.nonNegativeNumber(rec.ties);
      const games = [w, l, ties].every(isNum) ? w + l + ties : null;
      const record = {
        wins: w, losses: l, ties, games,
        winPct: games ? (w + 0.5 * ties) / games : null,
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
      const missingProjection = t.missingProjections ?? t.plist.filter(p => !p.ppgKnown).length;
      const totalKnownValue = playerValue + pickValue;
      const totalKnownValueComplete = playerValueComplete && picksValueComplete;
      const futureComplete = futureProductionComplete && futureValueComplete;
      const evidence = {
        rosterMembership: { known: t.rosterKnown === true },
        pickInventory: { known: t.pickInventoryKnown === true },
        lineup: { complete: lineupComplete, coverageKnown: lineupCoverageKnown, totalKnown: isNum(lineupPpg), missingProjections: missingProjection },
        depth: { complete: depth.complete, partial: !!depth.partial },
        future: { productionComplete: futureProductionComplete, valueComplete: futureValueComplete, complete: futureComplete },
        capital: { complete: capitalComplete, valueComplete: picksValueComplete, draftQualityComplete },
        age: { complete: ageComplete, missingAge, missingAgePriced, valuePopulationComplete: playerValueComplete },
        market: { playerValueComplete, totalKnownValueComplete }
      };
      evidence.complete = !!(evidence.rosterMembership.known && evidence.pickInventory.known && lineupComplete && lineupCoverageKnown && depth.complete && futureComplete && capitalComplete && ageComplete && playerValueComplete);
      return {
        teamId: t.rosterId, teamName: teamLabel(t),
        lineupPpg, replacementAdjusted: isNum(t.vorpTotal) ? t.vorpTotal : null,
        unfilledSlots: lineupCoverageKnown ? t.unfilledSlots : null, starters,
        lineupComplete, lineupCoverageKnown,
        depth,
        future: { production: futureProduction, productionKnownSubtotal: futureProdKnown ? mean(futureProdKnown) : null, value: futureValue, valueKnownSubtotal: futureValueKnownSubtotal, valueComplete: futureValueComplete, productionComplete: futureProductionComplete, complete: futureComplete, projPPG: winProjPpg, projValue: winProjVal, inWindowYears: window ? (window.inWindow || []).filter(Boolean).length : null, windowStart: window?.windowStart ?? null, windowEnd: window?.windowEnd ?? null },
        capital: { knownValue: pickValue, valueComplete: picksValueComplete, complete: capitalComplete, draftQualityComplete, pickCount: t.picks.length, picksKnown: t.pickInventoryKnown === true, pricedPicks: pricedPicks.length, unpricedPicks: unpricedPicks.length, firsts: t.picks.filter(p => p.round === 1).length, draftQuality, draftPartial, draftUnknown, unresolvedRights: pickRights },
        market: { playerValue, playerValueComplete, knownPlayers: pricedPlayers.length, totalPlayers: t.plist.length, unpricedPlayers: unpricedPlayers.length, totalKnownValue, totalKnownValueComplete, top3Share: concentration.top3Share, concentration },
        age: { weighted: ageWeighted, knownPricedAge: ageDenom > 0, knownValue: ageDenom, missingAge, missingAgePriced, complete: ageComplete, valuePopulationComplete: playerValueComplete, youngCoreShare, oldValueShare },
        positions, needs: [...(profile.needs || [])].map(x => String(x).toUpperCase()), surpluses: [...(profile.surpluses || [])].map(x => String(x).toUpperCase()), posPct: { ...(profile.posPct || {}) },
        record, playoffLine, missingProjection, evidence, evidenceComplete: evidence.complete, partial: !evidence.complete
      };
    }

    function compactMetrics(m) {
      return {
        teamId: m.teamId, lineupPpg: round(m.lineupPpg, 3), replacementAdjusted: round(m.replacementAdjusted, 3),
        lineupComplete: m.lineupComplete, lineupCoverageKnown: m.lineupCoverageKnown, unfilledSlots: m.unfilledSlots, depth: { reserve: round(m.depth.reserve, 3), loss: round(m.depth.loss, 3), complete: !!m.depth.complete },
        future: { production: round(m.future.production, 3), productionComplete: !!m.future.productionComplete, value: round(m.future.value, 1), valueComplete: !!m.future.valueComplete, inWindowYears: m.future.inWindowYears, windowStart: m.future.windowStart, windowEnd: m.future.windowEnd },
        capital: { knownValue: m.capital.knownValue, valueComplete: !!m.capital.valueComplete, complete: !!m.capital.complete, pickCount: m.capital.pickCount, unpricedPicks: m.capital.unpricedPicks, firsts: m.capital.firsts, draftQuality: round(m.capital.draftQuality, 3), draftPartial: m.capital.draftPartial, draftQualityComplete: !!m.capital.draftQualityComplete },
        market: { playerValue: m.market.playerValue, playerValueComplete: !!m.market.playerValueComplete, totalKnownValue: m.market.totalKnownValue, totalKnownValueComplete: !!m.market.totalKnownValueComplete, unpricedPlayers: m.market.unpricedPlayers, top3Share: round(m.market.top3Share, 4) },
        age: { weighted: round(m.age.weighted, 3), complete: !!m.age.complete, youngCoreShare: round(m.age.youngCoreShare, 4), oldValueShare: round(m.age.oldValueShare, 4), missingAge: m.age.missingAge },
        needs: m.needs, surpluses: m.surpluses, record: m.record, evidenceComplete: !!m.evidenceComplete, partial: m.partial
      };
    }

    function assessLeague(teams, options = {}) {
      const slots = options.slots || [];
      const league = options.league || {};
      const norm = normalizeTeams(teams, slots, league, options);
      const metricsMap = new Map();
      for (const t of norm) metricsMap.set(String(t.rosterId), computeTeamMetrics(t, norm, slots, league, options));
      const rankLineup = t => { const m = metricsMap.get(String(t.rosterId)); return m.lineupComplete && isNum(m.lineupPpg) ? m.lineupPpg : -Infinity; };
      const rankReserve = t => { const m = metricsMap.get(String(t.rosterId)); return m.depth.complete && isNum(m.depth.reserve) ? m.depth.reserve : -Infinity; };
      const ordered = [...norm].sort((a, b) => {
        const d = (rankLineup(b) - rankLineup(a)) || (rankReserve(b) - rankReserve(a));
        return d || String(a.rosterId).localeCompare(String(b.rosterId));
      });
      const rankOf = new Map(ordered.map((t, i) => [String(t.rosterId), i + 1]));
      const n = ordered.length;
      const knownLineups = norm.map(t => metricsMap.get(String(t.rosterId)).lineupPpg).filter((v, i) => isNum(v) && metricsMap.get(String(norm[i].rosterId)).lineupComplete);
      const maxLineup = knownLineups.length ? Math.max(...knownLineups) : null;
      const draftQualities = norm.map(t => metricsMap.get(String(t.rosterId)).capital.draftQuality).filter(isNum);
      const avgDraftQuality = draftQualities.length ? mean(draftQualities) : 0;
      return norm.map(t => {
        const m = metricsMap.get(String(t.rosterId));
        const rank = rankOf.get(String(t.rosterId));
        const percentile = n > 1 ? (n - rank) / (n - 1) * 100 : 50;
        const line = m.playoffLine;
        const lineupKnown = m.lineupComplete && isNum(m.lineupPpg);
        const aboveLine = isNum(line) && lineupKnown ? m.lineupPpg >= line * 0.97 : null;
        const signals = [];
        const strongNow = lineupKnown && ((rank <= Math.max(1, Math.ceil(n * 0.3))) || (aboveLine === true && percentile >= 55));
        const weakNow = lineupKnown && ((rank > Math.max(1, Math.ceil(n * 0.6))) || (aboveLine === false && percentile < 45));
        const windowKnown = !!m.future.productionComplete && Array.isArray(m.future.projPPG) && m.future.projPPG.length > 1 && m.future.projPPG.slice(1).every(isNum);
        const windowYears = windowKnown ? m.future.inWindowYears : null;
        const ageKnown = m.age.complete;
        const young = ageKnown && m.age.youngCoreShare != null && m.age.youngCoreShare >= 0.35;
        const richPicks = n > 1 && m.capital.draftQuality > avgDraftQuality * 1.15;
        const poorPicks = n > 1 && m.capital.draftQuality < avgDraftQuality * 0.85;
        const oldCore = ageKnown && ((m.age.weighted != null && m.age.weighted >= 27.5) || (m.age.oldValueShare != null && m.age.oldValueShare >= 0.35));
        const thinDepth = m.depth.complete && isNum(m.depth.reserve) && isNum(m.lineupPpg) && m.lineupPpg > 0 && m.depth.reserve < m.lineupPpg * 0.5;
        let recommended = 'maintain', why = [];
        if (strongNow && (windowYears == null || windowYears >= 2) && !oldCore) { recommended = 'contend'; why.push('current lineup strength is top-of-league and the projection window remains open'); }
        else if (weakNow && (young || richPicks) && (windowYears == null || windowYears === 0 || young)) { recommended = 'rebuild'; why.push('current lineup strength is below the league line while youth or draft capital supports a longer build'); }
        else if (strongNow && (oldCore || (windowYears != null && windowYears <= 1))) { recommended = 'retool'; why.push('the roster is competitive now but age or a short projected window favors redirecting assets'); }
        else if (oldCore && (windowYears != null && windowYears <= 1) && (m.age.oldValueShare != null && m.age.oldValueShare >= 0.45)) { recommended = 'sell_depreciating'; why.push('a large share of priced player value is at or past the position depreciation threshold'); }
        else if (poorPicks && !strongNow) { recommended = 'accumulate_picks'; why.push('draft opportunity is below the league average while the current lineup is not a leading one'); }
        else if (thinDepth && m.needs.length && (m.surpluses.length || m.capital.knownValue > 0)) { recommended = 'consolidate'; why.push('lineup strength exceeds reserve depth and needs can be addressed from surplus assets'); }
        else if (strongNow) { recommended = 'contend'; why.push('the legal lineup grades among the league leaders on current production'); }
        else if (!lineupKnown) { why.push('lineup evidence is incomplete or unavailable; no strong direction is inferred from unknown production'); }
        else { why.push('no single direction dominates; keep the roster flexible and require a clear gain before moving assets'); }
        if (m.needs.length) signals.push(`needs ${m.needs.join('/')}`);
        if (m.surpluses.length) signals.push(`surplus ${m.surpluses.join('/')}`);
        if (m.capital.unpricedPicks) signals.push(`${m.capital.unpricedPicks} unresolved priced pick${m.capital.unpricedPicks === 1 ? '' : 's'}`);
        if (m.market.unpricedPlayers) signals.push(`${m.market.unpricedPlayers} player${m.market.unpricedPlayers === 1 ? '' : 's'} without market value`);
        if (m.age.missingAge) signals.push(`${m.age.missingAge} player age${m.age.missingAge === 1 ? '' : 's'} unknown`);
        if (m.missingProjection) signals.push(`${m.missingProjection} missing projection${m.missingProjection === 1 ? '' : 's'}`);
        if (!m.depth.complete) signals.push('depth evidence incomplete');
        if (thinDepth) signals.push('thin reserve depth');
        if (oldCore) signals.push('aging priced core');
        if (richPicks) signals.push('above-average draft opportunity');
        return {
          teamId: t.rosterId, teamName: teamLabel(t),
          metrics: compactMetrics(m),
          fullMetrics: m,
          leagueContext: { rank, teamCount: n, strengthPercentile: round(percentile, 1), maxLineupPpg: round(maxLineup, 2), playoffLinePpg: round(line, 2), aboveProjectedPlayoffLine: aboveLine },
          assessment: { recommendedObjective: recommended, selectedObjective: null, selectionNote: 'Engine assessment uses lineup, depth, age, draft opportunity, scarcity and price evidence. It is separate from a manager-selected objective.', rationale: why, signals, criteria: { strongNow, weakNow, aboveLine, lineupKnown, ageKnown, windowKnown, windowYears, young, richPicks, poorPicks, oldCore, thinDepth } }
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
        /* Object references must resolve to an asset actually owned by this
           franchise. Never fabricate ownership from an arbitrary asset-shaped
           object (a stale saved step or a foreign asset payload). */
        const want = assetAliases(ref);
        const hit = list.find(a => assetAliases(a).some(k => want.includes(k)));
        return hit || null;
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

    /* Detect corrupt league ownership snapshots before any trade is applied:
       duplicate/conflicting pick rights or duplicate player ownership across
       teams, or duplicate inventory within one team. */
    function auditLeagueOwnership(norm) {
      const errors = [], owners = new Map();
      for (const t of norm) {
        const tid = String(t.rosterId);
        for (const a of (t.assets || [])) {
          const key = assetKey(a);
          if (!key) continue;
          if (!owners.has(key)) owners.set(key, { teamId: tid, type: a.type });
          else {
            const prev = owners.get(key);
            if (prev.teamId === tid) errors.push({ code: 'duplicate-inventory-asset', side: 'inventory', asset: key, message: `Asset appears more than once on ${teamLabel(t)}: ${key}` });
            else errors.push({ code: a.type === 'pick' || prev.type === 'pick' ? 'conflicting-pick-rights' : 'conflicting-asset-ownership', asset: key, message: `Asset is owned by more than one franchise: ${key} (${prev.teamId} and ${tid})` });
          }
        }
      }
      return errors;
    }

    /* Validate ownership, duplicates, pick movement and roster construction.
       Unknown roster membership, pick inventories and values stay explicitly
       unknown; missing values are never treated as known zero. */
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
      for (const [side, team] of [['A', A], ['B', B]]) {
        if (team.rosterKnown !== true) errors.push({ code: 'roster-membership-unknown', side, teamId: team.rosterId, message: `${teamLabel(team)} has unknown roster membership; ownership cannot be verified.` });
        if (team.pickInventoryKnown !== true) errors.push({ code: 'pick-inventory-unknown', side, teamId: team.rosterId, message: `${teamLabel(team)} has an unknown pick inventory; pick ownership cannot be verified.` });
      }
      if (!options._ownershipAlreadyAudited) errors.push(...auditLeagueOwnership(norm));
      if (errors.length) return { valid: false, errors, warnings, resolved: null };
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
            if (!a.identityComplete || a.season == null || a.round == null || a.original === '') errors.push({ code: 'invalid-pick-identity', side, asset: key, message: `Draft pick is missing season, round or original franchise: ${a.name}` });
          } else if (!a.id) errors.push({ code: 'invalid-player-identity', side, message: 'Player identity is invalid.' });
          if (!a.valueKnown) warnings.push({ code: 'unknown-valuation', side, asset: key, message: `Market value is unknown for ${a.name}; the package is not a fully priced trade.` });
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

    /* Apply an exact asset-identity roster change and let normalizeTeam
       recompute every roster-derived field from the hypothetical roster. */
    function buildAfterTeamRaw(team, outgoing, incoming) {
      const outPlayerIds = new Set(outgoing.filter(a => a.type === 'player').map(a => String(a.id)));
      const outPickKeys = new Set(outgoing.filter(a => a.type === 'pick').map(a => assetKey(a)).filter(Boolean));
      const incomingPlayers = incoming.filter(a => a.type === 'player').map(a => {
        const avail = Vault._availById && Vault._availById.get(String(a.id));
        return { ...(avail || {}), ...a };
      });
      const incomingPicks = incoming.filter(a => a.type === 'pick').map(a => ({ ...a }));
      const plist = [...team.plist.filter(p => !outPlayerIds.has(String(p.id))), ...incomingPlayers];
      const picks = [...team.picks.filter(p => !outPickKeys.has(assetKey(p))), ...incomingPicks];
      return { ...team, plist, picks };
    }

    function applyTrade(teams, trade, options = {}) {
      const slots = options.slots || [];
      const league = options.league || {};
      const norm = normalizeTeams(teams, slots, league, options);
      const check = validateTrade(norm, trade, { ...options, slots, league });
      if (!check.valid) return { ok: false, errors: check.errors, warnings: check.warnings, teams: null, trade: null };
      const { A, B, giveA, giveB } = check.resolved;
      try {
        const afterA = normalizeTeam(buildAfterTeamRaw(A, giveA, giveB), slots, league, options);
        const afterB = normalizeTeam(buildAfterTeamRaw(B, giveB, giveA), slots, league, options);
        const nextTeams = norm.map(t => String(t.rosterId) === String(A.rosterId) ? afterA : String(t.rosterId) === String(B.rosterId) ? afterB : t);
        const tradeRecord = {
          teamAId: A.rosterId, teamBId: B.rosterId,
          giveA: giveA.map(assetBrief), giveB: giveB.map(assetBrief),
          giveAKeys: giveA.map(assetKey), giveBKeys: giveB.map(assetKey)
        };
        return { ok: true, errors: [], warnings: check.warnings, teams: nextTeams, trade: tradeRecord, after: { A: afterA, B: afterB }, before: { A, B }, pool: nextTeams, recalculatedFromRoster: true };
      } catch (e) {
        return { ok: false, errors: [{ code: 'simulation-error', message: e.message || 'Trade simulation failed.' }], warnings: check.warnings, teams: null, trade: null };
      }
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

    /* ---------- Unified player evidence contract ---------- */
    function seasonNumber(key) { const m = String(key || '').match(/^(\d{4})/); return m ? Number(m[1]) : null; }
    function medianSorted(sorted) {
      const n = sorted.length;
      if (!n) return null;
      return n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
    }
    // Linear-interpolation empirical quantile, identical to stat-catalog.js.
    function quantileSorted(sorted, q) {
      if (!sorted.length) return null;
      const i = (sorted.length - 1) * Math.max(0, Math.min(1, q)), lo = Math.floor(i), hi = Math.ceil(i);
      return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
    }
    // Sample standard deviation (n-1), null with fewer than two observations.
    function sampleSd(vals) {
      if (!Array.isArray(vals) || vals.length < 2) return null;
      const m = mean(vals), v = sum(vals.map(x => (x - m) ** 2)) / (vals.length - 1);
      return Math.sqrt(Math.max(0, v));
    }
    function parseWeeklyInput(weeklyInput) {
      const played = [], rows = [];
      if (!Array.isArray(weeklyInput)) return { played, rows };
      for (const w of weeklyInput) {
        if (isNum(w)) { played.push(w); rows.push({ pts: w, played: true }); continue; }
        if (!w || typeof w !== 'object') continue;
        if (w.played === false) { rows.push({ pts: null, played: false }); continue; }
        const v = Contracts.numberOrNull(w.points ?? w.pts ?? w.ppg);
        if (v == null) continue;
        played.push(v); rows.push({ pts: v, played: true });
      }
      return { played, rows };
    }
    function trendFromSeries(series) {
      const rows = (Array.isArray(series) ? series : []).map(p => ({ date: p && p.date, t: Date.parse(p && p.date), value: Contracts.numberOrNull(p && (p.value ?? p.v)), ppg: Contracts.numberOrNull(p && p.ppg), estimated: !!(p && p.estimated) })).filter(p => Number.isFinite(p.t) && p.value != null).sort((a, b) => a.t - b.t);
      if (!rows.length) return { status: 'unavailable', points: 0, windows: {}, latest: null, volatility: { status: 'unavailable' }, basis: 'No dated market series supplied.' };
      const latest = rows[rows.length - 1], first = rows[0];
      const windows = {};
      for (const days of [30, 90]) {
        const inWindow = rows.filter(r => r.t >= latest.t - days * 86400000);
        if (inWindow.length >= 2) {
          const from = inWindow[0], change = latest.value - from.value;
          windows[days] = { days, from: from.date, to: latest.date, fromValue: from.value, toValue: latest.value, change, pct: from.value > 0 ? change / from.value * 100 : null, observations: inWindow.length };
        } else windows[days] = { days, status: 'insufficient-observations', observations: inWindow.length };
      }
      // Volatility uses observed (non-estimated) marks so interpolated outage guesses
      // never manufacture variance. Irregular observation gaps are not annualized.
      const observed = rows.filter(r => !r.estimated);
      const returns = [];
      for (let i = 1; i < observed.length; i++) if (observed[i - 1].value > 0 && observed[i].value > 0) returns.push(observed[i].value / observed[i - 1].value - 1);
      let peak = null, maxDrawdown = 0;
      for (const r of observed) { if (peak == null || r.value > peak) peak = r.value; if (peak > 0) maxDrawdown = Math.max(maxDrawdown, (peak - r.value) / peak); }
      const volSd = sampleSd(returns);
      const observedValues = observed.map(r => r.value);
      const maxObs = observedValues.length ? Math.max(...observedValues) : null;
      const minObs = observedValues.length ? Math.min(...observedValues) : null;
      const volatility = returns.length >= 2 ? {
        status: 'known', basis: 'Sample SD of consecutive non-estimated observation returns; irregular intervals are not annualized.',
        pairs: returns.length, observedPoints: observed.length, estimatedExcluded: rows.length - observed.length,
        returnSdPct: round(volSd * 100, 2), meanAbsReturnPct: round(mean(returns.map(Math.abs)) * 100, 2),
        maxUpPct: round(Math.max(...returns) * 100, 2), maxDownPct: round(Math.min(...returns) * 100, 2),
        maxDrawdownPct: round(maxDrawdown * 100, 2), rangePct: first.value > 0 ? round((maxObs - minObs) / first.value * 100, 1) : null
      } : {
        status: 'insufficient-observations', pairs: returns.length, observedPoints: observed.length, estimatedExcluded: rows.length - observed.length,
        maxDrawdownPct: observed.length >= 2 ? round(maxDrawdown * 100, 2) : null, rangePct: observed.length >= 2 && first.value > 0 ? round((maxObs - minObs) / first.value * 100, 1) : null,
        basis: 'At least three non-estimated observations are required for return dispersion.'
      };
      const totalChange = latest.value - first.value;
      return { status: 'known', points: rows.length, firstDate: first.date, latestDate: latest.date, latestValue: latest.value, windows, latest, estimatedPoints: rows.filter(r => r.estimated).length,
        totalChange, totalPct: first.value > 0 ? round(totalChange / first.value * 100, 2) : null, observedPoints: observed.length, volatility,
        basis: 'Dated market values resolved for the active league format; descriptive change and observed volatility, not a forecast.' };
    }
    // Exact roster-specific marginal legal lineup contribution. Quality (intrinsic
    // production) and usefulness (points added to a particular legal lineup) are
    // deliberately separate measurements.
    function lineupMarginal(roster, target, context = {}) {
      const V = Vault, slots = Array.isArray(context.slots) ? context.slots : [];
      if (!Array.isArray(roster) || !roster.length || !slots.length || !target || !V || typeof V.bestSlotAssignment !== 'function')
        return { status: 'unavailable', reason: 'Roster, legal slots and the lineup optimizer are required.' };
      const idOf = p => p && (p.id != null ? String(p.id) : p.pid != null ? String(p.pid) : null);
      const tid = idOf(target);
      const targetEntry = tid != null ? roster.find(p => idOf(p) === tid) : null;
      const entry = targetEntry || (target.name ? roster.find(p => p && p.name === target.name) : null);
      if (!entry) return { status: 'unavailable', reason: 'Player is not on the supplied roster.' };
      const weeks = Array.isArray(context.weeks) ? context.weeks.filter(w => Number.isInteger(w) && w >= 1 && w <= 18) : (Array.isArray(V._lineupWeeks) ? V._lineupWeeks : []);
      const weekly = !!(weeks.length && roster.some(p => p && p.avail));
      const total = list => {
        if (weekly) {
          let t = 0;
          weeks.forEach((w, i) => {
            const lineup = V.bestSlotAssignment(list, slots, (_p, k) => {
              const v = V.weekPpgs(_p, weeks)[i];
              return v == null ? NaN : v;
            });
            t += lineup.total;
          });
          return t / weeks.length;
        }
        return V.bestSlotAssignment(list, slots, p => p && p.projected !== false && isNum(p.ppg) ? p.ppg : NaN).total;
      };
      const base = total(roster), without = total(roster.filter(p => p !== entry && !(tid != null && idOf(p) === tid)));
      const marginal = Math.max(0, base - without);
      return { status: 'known', marginalLineupPpg: round(marginal, 3), baseLineupPpg: round(base, 3), withoutPlayerLineupPpg: round(without, 3),
        basis: weekly ? 'legal optimal lineup loss across supplied weeks (availability-aware)' : 'legal optimal lineup loss on supplied projections',
        weeks: weekly ? weeks.length : null, weekly, slots: slots.length };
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
      const completedChronological = completed.filter(s => isNum(s.ppg)).sort((a, b) => (Number(a.season) || 0) - (Number(b.season) || 0));
      const actualLatest = completed[0] || null;
      const seasonPpgValues = seasonRows.map(s => s.ppg).filter(isNum);
      const pool = Array.isArray(context.playerPool) ? context.playerPool : null;
      const poolPosPpg = pool ? pool.filter(x => x && String(x.pos || '').toUpperCase() === pos && Contracts.numberOrNull(x.ppg ?? x.seasonPpg) != null).map(x => Contracts.numberOrNull(x.ppg ?? x.seasonPpg)) : [];
      const demand = Contracts.positiveInteger(context.starterDemand);
      let replacementLevel = Contracts.numberOrNull(context.replacementLevel ?? p.replacementLevel);
      let scarcitySource = replacementLevel != null ? 'supplied replacement level' : null;
      if (replacementLevel == null && demand != null && poolPosPpg.length > demand) {
        const desc = [...poolPosPpg].sort((a, b) => b - a);
        replacementLevel = desc[demand];
        scarcitySource = 'derived from supplied pool: best player outside starter demand';
      }
      const thresholdSupplied = Contracts.numberOrNull(context.starterThreshold);
      const weeklyInput = context.weeklyPoints ?? p.weeklyPoints ?? p.weekly ?? null;
      const parsedWeekly = parseWeeklyInput(weeklyInput);
      const vals = parsedWeekly.played, nGames = vals.length;
      let weekly = { status: 'unavailable', reason: 'Weekly player scoring history not supplied.' };
      if (nGames) {
        const sorted = [...vals].sort((a, b) => a - b);
        const m = mean(vals), sd = sampleSd(vals), med = medianSorted(sorted);
        const q25 = quantileSorted(sorted, 0.25), q75 = quantileSorted(sorted, 0.75), q90 = quantileSorted(sorted, 0.9);
        const threshold = thresholdSupplied != null ? thresholdSupplied : (replacementLevel != null ? replacementLevel : null);
        const thresholdBasis = thresholdSupplied != null ? 'supplied starter threshold' : replacementLevel != null ? 'replacement level' : 'threshold-not-supplied';
        const teamGamesRaw = Contracts.positiveInteger(context.teamGames ?? p.teamGames);
        const teamGames = teamGamesRaw != null && teamGamesRaw >= nGames ? teamGamesRaw : null;
        const explicitRows = parsedWeekly.rows.length, dnpRows = parsedWeekly.rows.filter(r => r.played === false).length;
        const availabilityDenom = teamGames != null ? teamGames : (dnpRows > 0 && explicitRows >= nGames ? explicitRows : null);
        const observedAvailability = availabilityDenom != null ? nGames / availabilityDenom : null;
        const availabilityBasis = teamGames != null ? 'games played / player team games' : availabilityDenom != null ? 'games played / weekly rows supplied (bye and injury not separated)' : null;
        const starterCount = threshold != null ? vals.filter(v => v >= threshold).length : null;
        weekly = {
          status: 'known', games: nGames, entriesSupplied: explicitRows, dnpRows,
          points: round(sum(vals), 2), ppg: round(m, 2), median: round(med, 2),
          floorQ25: round(q25, 2), ceilingQ90: round(q90, 2), min: round(sorted[0], 2), max: round(sorted[nGames - 1], 2),
          sd: sd != null ? round(sd, 2) : null, cv: sd != null && m > 0 ? round(sd / m, 3) : null,
          mad: round(medianSorted(sorted.map(v => Math.abs(v - med)).sort((a, b) => a - b)), 2), iqr: round(q75 - q25, 2),
          aboveMedianWeeks: vals.filter(v => v > med).length, aboveMedianRate: round(vals.filter(v => v > med).length / nGames, 3),
          starterThreshold: threshold, starterThresholdBasis: thresholdBasis,
          starterQualityWeeks: starterCount, starterQualityRate: starterCount != null ? round(starterCount / nGames, 3) : null,
          starterQualityStatus: threshold != null ? 'known' : 'threshold-not-supplied',
          teamGames, missedGames: teamGames != null ? teamGames - nGames : null,
          observedAvailabilityShare: observedAvailability != null ? round(observedAvailability, 3) : null,
          availabilityBasis,
          availabilityAdjustedPoints: availabilityDenom != null ? round(sum(vals), 2) : null,
          availabilityAdjustedPpg: availabilityDenom != null ? round(sum(vals) / availabilityDenom, 2) : null,
          basis: 'Supplied weekly scoring rows; no projection.'
        };
      }
      let replacement = Contracts.numberOrNull(p.vorp ?? context.vorp);
      let replacementSource = replacement != null ? 'shared Vorp field' : null;
      if (replacement == null && isNum(projectedPpg) && replacementLevel != null) { replacement = projectedPpg - replacementLevel; replacementSource = 'projected PPG minus supplied replacement level'; }
      const healthyEdge = isNum(projectedPpg) && replacementLevel != null ? projectedPpg - replacementLevel : null;
      const gamesLeftVal = Contracts.nonNegativeNumber(p.gamesLeft ?? context.gamesLeft);
      const weeksLeftVal = Contracts.positiveInteger(p.weeksLeft ?? context.weeksLeft);
      const availPct = Contracts.numberOrNull(p.availability ?? context.availability) ?? (gamesLeftVal != null && weeksLeftVal != null ? gamesLeftVal / weeksLeftVal : null);
      const projectedShare = availPct != null ? Math.max(0, Math.min(1, availPct)) : null;
      const expectedPpg = isNum(projectedPpg) && projectedShare != null ? projectedPpg * projectedShare : null;
      const availabilityAdjustedVorp = healthyEdge != null && projectedShare != null ? healthyEdge * projectedShare : null;
      const weeklyReplacement = weekly.status === 'known' && replacementLevel != null ? {
        replacementLevel,
        aboveReplacementWeeks: vals.filter(v => v >= replacementLevel).length,
        meanEdgePerPlayedGame: round(weekly.ppg - replacementLevel, 2),
        totalEdge: round(sum(vals.map(v => v - replacementLevel)), 2),
        edgePerTeamGame: weekly.availabilityBasis && weekly.missedGames != null ? round(sum(vals.map(v => v - replacementLevel)) / weekly.teamGames, 2) : null
      } : null;
      const injuryStatus = p.injuryStatus || (typeof p.injury === 'string' ? p.injury : p.injury && p.injury.status) || (p.inj && p.inj.status) || (p.out ? 'out' : p.bench ? 'bench-role' : null);
      const posRank = actualLatest && actualLatest.posRank != null ? actualLatest.posRank : Contracts.positiveInteger(p.posRank ?? context.posRank);
      const rateBasis = isNum(projectedPpg) ? { ppg: projectedPpg, basis: 'projected PPG' }
        : actualLatest && isNum(actualLatest.ppg) ? { ppg: actualLatest.ppg, basis: `${actualLatest.season} completed-season actual PPG` }
        : weekly.status === 'known' ? { ppg: weekly.ppg, basis: 'observed weekly PPG' } : null;
      let productionRelativeToPrice = { status: 'unavailable', reason: 'Market value and a production rate are both required.' };
      if (value != null && value > 0 && rateBasis) {
        productionRelativeToPrice = {
          status: 'known', basis: rateBasis.basis, ppg: round(rateBasis.ppg, 2), marketValue: value,
          pointsPer1000Value: round(rateBasis.ppg / value * 1000, 3),
          valuePerPpg: rateBasis.ppg > 0 ? round(value / rateBasis.ppg, 1) : null,
          replacementEdgePer1000Value: replacementLevel != null ? round((rateBasis.ppg - replacementLevel) / value * 1000, 3) : null,
          projectedPointsPer1000Value: isNum(projectedPpg) ? round(projectedPpg / value * 1000, 3) : null,
          actualPointsPer1000Value: actualLatest && isNum(actualLatest.ppg) ? round(actualLatest.ppg / value * 1000, 3) : null,
          note: 'Descriptive production per 1,000 of current market value; not expected return, efficiency or a forecast.'
        };
      }
      const sortedPool = [...poolPosPpg].sort((a, b) => b - a);
      const positionTop = sortedPool.length ? sortedPool[0] : null;
      const positionMedian = sortedPool.length ? medianSorted([...sortedPool].sort((a, b) => a - b)) : null;
      const scarcity = {
        pos, replacementLevel: replacementLevel ?? null, replacementLevelSource: scarcitySource,
        starterDemand: demand ?? null, positionPoolSize: sortedPool.length || null,
        positionTopPpg: positionTop != null ? round(positionTop, 2) : null,
        positionMedianPpg: positionMedian != null ? round(positionMedian, 2) : null,
        positionalRank: posRank ?? null, valueRank: Contracts.positiveInteger(p.valueRank ?? context.valueRank), ppgRank: Contracts.positiveInteger(p.ppgRank ?? context.ppgRank),
        vorp: replacementLevel != null && rateBasis ? round(rateBasis.ppg - replacementLevel, 2) : null,
        replacementPctOfTop: positionTop && positionTop > 0 && replacementLevel != null ? round(replacementLevel / positionTop, 3) : null,
        replacementEdgePctOfTop: positionTop && positionTop > 0 && replacementLevel != null ? round((positionTop - replacementLevel) / positionTop, 3) : null,
        status: replacementLevel != null && rateBasis ? 'known' : (replacementLevel != null || posRank != null ? 'partial-descriptive' : 'unavailable'),
        basis: 'Positional replacement level, pool supply and observed rank; no scarcity probability.'
      };
      let productionTrajectory = { status: 'insufficient-seasons', seasons: completedChronological.length, note: 'At least two completed seasons with PPG are required.' };
      if (completedChronological.length >= 2) {
        const xs = completedChronological.map(s => Number(s.season) || 0), ys = completedChronological.map(s => s.ppg);
        const mx = mean(xs), my = mean(ys);
        let num = 0, den = 0;
        xs.forEach((x, i) => { num += (x - mx) * (ys[i] - my); den += (x - mx) ** 2; });
        const first = completedChronological[0], last = completedChronological[completedChronological.length - 1], delta = last.ppg - first.ppg, peak = Math.max(...ys);
        productionTrajectory = {
          status: 'known', basis: 'OLS slope on completed-season PPG; descriptive, not a forecast or age adjustment.',
          seasons: ys.length, firstSeason: first.season, latestSeason: last.season,
          firstPpg: round(first.ppg, 2), latestPpg: round(last.ppg, 2), deltaPpg: round(delta, 2),
          pctChange: first.ppg > 0 ? round(delta / first.ppg * 100, 1) : null,
          slopePpgPerSeason: den > 0 ? round(num / den, 2) : null,
          peakPpg: round(peak, 2), peakSeason: completedChronological[ys.indexOf(peak)].season,
          posRankFirst: first.posRank ?? null, posRankLatest: last.posRank ?? null,
          posRankChange: first.posRank != null && last.posRank != null ? last.posRank - first.posRank : null,
          gamesTotal: completedChronological.every(s => isNum(s.games)) ? sum(completedChronological.map(s => s.games)) : null
        };
      }
      let rosterUsefulness = { status: 'unavailable', reason: 'Roster, legal slots and lineup context not supplied.' };
      if (Array.isArray(context.roster) && context.roster.length && Array.isArray(context.slots) && context.slots.length) {
        const lm = lineupMarginal(context.roster, p, { slots: context.slots, weeks: context.weeks });
        if (lm.status === 'known') {
          const qualityEdge = replacement != null ? replacement : healthyEdge;
          const stranded = lm.marginalLineupPpg <= 0.05 && isNum(qualityEdge) && qualityEdge > 0.05 ? round(qualityEdge, 2) : null;
          rosterUsefulness = {
            status: 'known', marginalLineupPpg: lm.marginalLineupPpg, baseLineupPpg: lm.baseLineupPpg, withoutPlayerLineupPpg: lm.withoutPlayerLineupPpg,
            basis: lm.basis, weeks: lm.weeks, qualityPpg: rateBasis ? round(rateBasis.ppg, 2) : null,
            qualityReplacementEdge: isNum(qualityEdge) ? round(qualityEdge, 2) : null,
            roleSignal: lm.marginalLineupPpg > 0.05 ? 'adds-starting-lineup-value' : isNum(qualityEdge) && qualityEdge > 0.05 ? 'quality-without-marginal-starting-value' : 'no-measured-marginal-value',
            strandedQualityEdge: stranded,
            note: 'Roster-specific marginal legal lineup contribution; separate from intrinsic player quality.'
          };
        } else rosterUsefulness = lm;
      }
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
      if (weekly.status !== 'known') limitations.push('Weekly scoring distribution and starter-quality weeks unavailable without weekly scoring history.');
      if (!ageKnown) limitations.push('Age unavailable.');
      if (tradeActivity.status !== 'known') limitations.push('Observed trade activity/liquidity unavailable without a trade sample.');
      if (comparables.status === 'unavailable') limitations.push('Historical comparable players unavailable.');
      if (acquisition.status !== 'known') limitations.push('Performance relative to acquisition consideration unavailable.');
      if (productionRelativeToPrice.status !== 'known') limitations.push('Production relative to market price unavailable without both a production rate and market value.');
      if (productionTrajectory.status !== 'known') limitations.push('Historical production trajectory requires at least two completed seasons.');
      if (rosterUsefulness.status !== 'known') limitations.push('Roster-specific marginal usefulness unavailable without roster, legal slots and lineup context.');
      limitations.push('Descriptive evidence only; no future projection is derived from historical production.');
      const consistency = weekly.status === 'known' ? {
        weeklySd: weekly.sd, weeklyCv: weekly.cv, median: weekly.median, floorQ25: weekly.floorQ25, ceilingQ90: weekly.ceilingQ90, mad: weekly.mad, iqr: weekly.iqr, games: weekly.games,
        status: 'known', basis: 'supplied weekly scoring rows; sample SD (n-1)'
      } : (seasonPpgValues.length >= 2 ? { seasonPpgMin: Math.min(...seasonPpgValues), seasonPpgMax: Math.max(...seasonPpgValues), seasonCount: seasonPpgValues.length, status: 'descriptive-season-range-only', weeklyStatus: 'unavailable' } : { status: 'unavailable' });
      return {
        schemaVersion: 'vault-player-evidence-v1', engineVersion: VERSION, playerId: p.pid ?? p.id ?? null, name, pos,
        age: ageKnown ? ageRaw : null, ageStatus: ageKnown ? 'known' : 'missing', yearsExp: Contracts.nonNegativeNumber(p.yearsExp ?? context.yearsExp),
        marketValue: { value, status: value != null ? 'known' : 'missing', source: 'current market value supplied by shared value sheet' },
        historicalMarket: trend,
        production: {
          actual: actualLatest ? { status: 'known', season: actualLatest.season, ppg: actualLatest.ppg, points: actualLatest.points, games: actualLatest.games, posRank: actualLatest.posRank, overallRank: actualLatest.overallRank, currentSeasonIncluded: false } : { status: 'unavailable' },
          currentSeasonRows: currentSeason != null ? seasonRows.filter(s => Number(s.season) === currentSeason) : [],
          projected: { ppg: projectedPpg, availabilityAdjustedPpg: expectedPpg != null ? round(expectedPpg, 2) : null, healthyPpg: healthy, availabilityShare: projectedShare != null ? round(projectedShare, 3) : null, status: projectedPpg != null ? 'projected' : 'missing', note: 'Existing Vault projection, not historical production; availabilityAdjustedPpg = PPG when available * projected availability share.' },
          starterQualityWeeks: weekly.status === 'known' ? weekly.starterQualityWeeks : null,
          starterQualityRate: weekly.status === 'known' ? weekly.starterQualityRate : null,
          replacementAdjusted: replacement != null ? {
            value: replacement, source: replacementSource, status: 'known',
            healthyValue: healthyEdge, healthyStatus: isNum(projectedPpg) ? (replacementLevel != null ? 'known' : 'replacement-level-unavailable') : 'projected-scoring-unavailable',
            availabilityAdjustedValue: availabilityAdjustedVorp != null ? round(availabilityAdjustedVorp, 2) : null,
            availabilityShareUsed: projectedShare != null ? round(projectedShare, 3) : null,
            availabilityBasis: projectedShare != null ? 'projected availability share * healthy replacement edge' : 'availability-share-unavailable',
            observedWeekly: weeklyReplacement
          } : { value: null, status: weeklyReplacement ? 'partial-observed-only' : 'unavailable', healthyValue: healthyEdge, availabilityAdjustedValue: availabilityAdjustedVorp != null ? round(availabilityAdjustedVorp, 2) : null, observedWeekly: weeklyReplacement },
          consistency,
          availability: {
            projectedAvailabilityPct: availPct != null ? round(availPct * 100, 1) : null,
            availabilityShareProjected: projectedShare != null ? round(projectedShare, 3) : null,
            expectedPpgPerTeamWeek: expectedPpg != null ? round(expectedPpg, 2) : null,
            gamesLeft: gamesLeftVal, weeksLeft: weeksLeftVal, injuryStatus,
            observedGames: weekly.status === 'known' ? weekly.games : null,
            observedTeamGames: weekly.status === 'known' ? weekly.teamGames : null,
            observedMissedGames: weekly.status === 'known' ? weekly.missedGames : null,
            observedAvailabilityPct: weekly.status === 'known' && weekly.observedAvailabilityShare != null ? round(weekly.observedAvailabilityShare * 100, 1) : null,
            observedAvailabilityAdjustedPpg: weekly.status === 'known' ? weekly.availabilityAdjustedPpg : null,
            observedAvailabilityBasis: weekly.status === 'known' ? weekly.availabilityBasis : null,
            status: availPct != null || injuryStatus ? 'partial' : (weekly.status === 'known' && weekly.observedAvailabilityShare != null ? 'known-observed' : 'unavailable')
          },
          weekly
        },
        productionRelativeToPrice,
        productionTrajectory,
        ageAndCareer: { age: ageKnown ? ageRaw : null, seasonsObserved: seasonRows.length, progression: seasonRows.slice().reverse().map(s => ({ season: s.season, ppg: s.ppg, games: s.games, posRank: s.posRank })), trajectoryStatus: productionTrajectory.status, status: seasonRows.length ? 'descriptive' : 'unavailable' },
        positionalScarcity: scarcity,
        rosterUsefulness,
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
      if (e.production?.weekly?.median != null) parts.push(`median ${fmtNum(e.production.weekly.median)}`);
      if (e.productionRelativeToPrice?.status === 'known') parts.push(`${fmtNum(e.productionRelativeToPrice.pointsPer1000Value, 2)} pts/$1k`);
      if (e.observedTradeActivity?.status === 'known') parts.push(`${e.observedTradeActivity.count} trades loaded`);
      return parts.join(' · ');
    }
    function renderPlayerEvidenceHtml(e) {
      if (!e) return '';
      const val = e.marketValue?.value, tr = e.historicalMarket || {}, prod = e.production || {}, act = prod.actual || {}, proj = prod.projected || {}, consistency = prod.consistency || {}, wk = prod.weekly || {};
      const av = prod.availability || {}, rep = prod.replacementAdjusted || {}, price = e.productionRelativeToPrice || {}, sc = e.positionalScarcity || {}, ru = e.rosterUsefulness || {}, traj = e.productionTrajectory || {}, vol = tr.volatility || {};
      const trendRows = tr.status === 'known' ? [30, 90].map(d => { const w = tr.windows?.[d]; return w && w.pct != null ? `${d}d ${w.pct >= 0 ? '+' : ''}${w.pct.toFixed(1)}%` : `${d}d —`; }).join(' · ') : '—';
      const volatilityTxt = vol.status === 'known' ? ` · vol SD ${fmtNum(vol.returnSdPct, 2)}% · max DD ${fmtNum(vol.maxDrawdownPct, 1)}%` : '';
      const seasons = (e.ageAndCareer?.progression || []).slice(-4).map(s => `${s.season}: ${fmtNum(s.ppg)} PPG/${s.games ?? '—'} gp`).join(' · ') || '—';
      const comps = (e.comparables?.peers || []).map(x => esc(x.name || '—')).join(', ') || '—';
      const distTxt = wk.status === 'known' ? `${wk.games} gp · median ${fmtNum(wk.median)} · floor ${fmtNum(wk.floorQ25)} · ceiling ${fmtNum(wk.ceilingQ90)} · SD ${fmtNum(wk.sd)}${wk.cv != null ? ' (CV ' + fmtNum(wk.cv, 2) + ')' : ''}${wk.mad != null ? ' · MAD ' + fmtNum(wk.mad) : ''} · range ${fmtNum(wk.min)}–${fmtNum(wk.max)}` : (consistency.seasonPpgMin != null ? `season range ${fmtNum(consistency.seasonPpgMin)}–${fmtNum(consistency.seasonPpgMax)} PPG` : 'unavailable');
      const starterTxt = wk.status === 'known' && wk.starterQualityWeeks != null ? `${wk.starterQualityWeeks} of ${wk.games} (${fmtNum(wk.starterQualityRate * 100, 0)}%) at ≥ ${fmtNum(wk.starterThreshold)} (${esc(wk.starterThresholdBasis || '')})` : 'unavailable';
      const repTxt = rep.value != null ? `${fmtNum(rep.value)}${rep.healthyValue != null ? ' · healthy ' + fmtNum(rep.healthyValue) : ''}${rep.availabilityAdjustedValue != null ? ' · availability-adj. ' + fmtNum(rep.availabilityAdjustedValue) : ''}${rep.observedWeekly?.edgePerTeamGame != null ? ' · observed ' + fmtNum(rep.observedWeekly.edgePerTeamGame) + '/team game' : ''}` : 'unavailable';
      const availTxt = `${av.projectedAvailabilityPct != null ? fmtNum(av.projectedAvailabilityPct) + '% projected' : 'projection —'}${av.expectedPpgPerTeamWeek != null ? ' · expected ' + fmtNum(av.expectedPpgPerTeamWeek) + ' PPG/team week' : ''}${av.observedAvailabilityPct != null ? ' · observed ' + fmtNum(av.observedAvailabilityPct) + '% (' + (av.observedGames ?? '—') + '/' + (av.observedTeamGames ?? '—') + ', missed ' + (av.observedMissedGames ?? '—') + ')' : ''}${av.injuryStatus ? ' · ' + esc(av.injuryStatus) : ''}`;
      const priceTxt = price.status === 'known' ? `${fmtNum(price.pointsPer1000Value, 2)} PPG per 1,000 value (${esc(price.basis || '')})${price.valuePerPpg != null ? ' · ' + fmtMoney(price.valuePerPpg) + ' per PPG' : ''}${price.replacementEdgePer1000Value != null ? ' · replacement edge ' + fmtNum(price.replacementEdgePer1000Value, 2) + '/$1k' : ''}` : 'unavailable';
      const scarcityTxt = `${sc.positionalRank ? 'pos rank #' + sc.positionalRank : 'rank —'}${sc.replacementLevel != null ? ' · replacement ' + fmtNum(sc.replacementLevel) : ''}${sc.vorp != null ? ' · VORP ' + fmtNum(sc.vorp) : ''}${sc.replacementPctOfTop != null ? ' · replacement is ' + fmtNum(sc.replacementPctOfTop * 100, 0) + '% of position top' : ''}${sc.positionPoolSize ? ' · pool ' + sc.positionPoolSize : ''}`;
      const roleTxt = { 'adds-starting-lineup-value': 'starts', 'quality-without-marginal-starting-value': 'quality without starting-lineup value', 'no-measured-marginal-value': 'no measured marginal value' }[ru.roleSignal] || '';
      const rosterTxt = ru.status === 'known' ? `adds ${fmtNum(ru.marginalLineupPpg)} lineup PPG${ru.qualityReplacementEdge != null ? ' · quality edge ' + fmtNum(ru.qualityReplacementEdge) : ''}${ru.strandedQualityEdge != null ? ' · stranded quality ' + fmtNum(ru.strandedQualityEdge) : ''} (${esc(roleTxt)}) · ${esc(ru.basis || '')}` : 'unavailable';
      const trajTxt = traj.status === 'known' ? `${traj.seasons} seasons · ${traj.firstSeason} ${fmtNum(traj.firstPpg)} → ${traj.latestSeason} ${fmtNum(traj.latestPpg)} (${traj.deltaPpg >= 0 ? '+' : ''}${fmtNum(traj.deltaPpg)})${traj.slopePpgPerSeason != null ? ' · slope ' + fmtNum(traj.slopePpgPerSeason) + '/season' : ''}${traj.peakSeason ? ' · peak ' + fmtNum(traj.peakPpg) + ' (' + traj.peakSeason + ')' : ''}${traj.posRankChange != null ? ' · pos-rank change ' + (traj.posRankChange > 0 ? '+' : '') + traj.posRankChange : ''}` : 'insufficient completed seasons';
      return `<section class="mt-3 rounded-lg border border-white/10 bg-white/[0.02] p-3 text-[12px] text-zinc-300" data-player-evidence="1" aria-label="Shared player evidence">` +
        `<div class="flex flex-wrap items-center gap-x-3 gap-y-1"><strong class="text-[13px] text-zinc-100">Shared player evidence</strong><span class="text-zinc-400">${esc(playerEvidenceSummary(e))}</span></div>` +
        `<div class="grid sm:grid-cols-2 gap-x-4 gap-y-1 mt-2">` +
        `<p><span class="text-zinc-500">Market:</span> ${val != null ? fmtMoney(val) : 'unavailable'}${e.marketValue?.status === 'known' ? '' : ' (missing)'} · 30/90d ${trendRows}${tr.totalPct != null ? ' · total ' + (tr.totalPct >= 0 ? '+' : '') + fmtNum(tr.totalPct) + '%' : ''}${volatilityTxt}</p>` +
        `<p><span class="text-zinc-500">Actual:</span> ${act.status === 'known' ? `${esc(act.season)} · ${fmtNum(act.ppg)} PPG · ${act.games ?? '—'} gp${act.posRank ? ' · pos #' + act.posRank : ''}` : 'no completed-season sample'} · <span class="text-zinc-500">Projected:</span> ${proj.ppg != null ? fmtNum(proj.ppg) + ' PPG' : 'unavailable'}</p>` +
        `<p><span class="text-zinc-500">Weekly distribution:</span> ${distTxt}</p>` +
        `<p><span class="text-zinc-500">Starter-quality:</span> ${starterTxt} · <span class="text-zinc-500">Replacement-adjusted:</span> ${repTxt}</p>` +
        `<p><span class="text-zinc-500">Availability:</span> ${availTxt} · <span class="text-zinc-500">Age:</span> ${e.age != null ? fmtNum(e.age, 1) : 'unavailable'}</p>` +
        `<p><span class="text-zinc-500">Production vs price:</span> ${priceTxt} · <span class="text-zinc-500">Scarcity:</span> ${scarcityTxt}</p>` +
        `<p><span class="text-zinc-500">Roster usefulness:</span> ${rosterTxt}</p>` +
        `<p><span class="text-zinc-500">Trajectory:</span> ${trajTxt} · <span class="text-zinc-500">Career:</span> ${seasons}</p>` +
        `<p><span class="text-zinc-500">Observed trades:</span> ${e.observedTradeActivity?.status === 'known' ? `${e.observedTradeActivity.count} in ${e.observedTradeActivity.windowDays ?? '—'}d (${esc(e.observedTradeActivity.liquidity)})` : 'unavailable'} · <span class="text-zinc-500">Comparables:</span> ${comps}</p>` +
        `<p><span class="text-zinc-500">Vs acquisition:</span> ${e.performanceVsAcquisition?.status === 'known' ? `${e.performanceVsAcquisition.pctChange >= 0 ? '+' : ''}${fmtNum(e.performanceVsAcquisition.pctChange)}% (${fmtMoney(e.performanceVsAcquisition.absoluteChange)}) vs ${fmtMoney(e.performanceVsAcquisition.consideration)}` : 'unavailable'}</p>` +
        `</div>` +
        `<details class="mt-2"><summary class="cursor-pointer text-[12px] text-zinc-400">Evidence basis and limitations</summary><p class="mt-1 text-[11px] text-zinc-400">${esc((e.limitations || []).join(' '))}</p><p class="mt-1 text-[11px] text-zinc-500">${esc(tr.basis || '')} ${esc(e.comparables?.basis || '')}</p></details>` +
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

    const internals = Object.freeze({
      VERSION, isNum, finite, numOrNull, posOrNull, round, clamp, mean, sum, pct, diffOrNull, roundOrNull,
      MAX_SCENARIO_STEPS, SEARCH_PRESETS, DEFAULT_CONSTRAINTS, esc, clock, SKILL, CLIFF, DEPRECIATING_AGE,
      OBJECTIVES, OBJECTIVE_ALIASES, objectiveId, OBJECTIVE_POLICIES, DEFAULT_OBJECTIVE_POLICY, objectivePolicyId, defaultStartable, canonicalPickKey, canonicalPlayerKey, assetKey, assetAliases,
      normalizePlayer, normalizePick, seasonOf, projectionKnown, safeLineupData, normalizeTeam, teamCacheKey, normalizeTeams, teamLabel, findTeam,
      lineupWeeks, scoreFn, pickOpportunity, computeTeamMetrics, compactMetrics, assessLeague, assessTeam, resolveAsset, assetBrief, resolveSide,
      rosterCapacity, auditLeagueOwnership, validateTrade, buildAfterTeamRaw, applyTrade, leagueProductionMedians, isDepreciatingAsset, isUndervaluedAsset,
      unresolvedFutureDraftRights
    });
    const api = {
      version: VERSION, schemaVersion: 'vault-strategy-engine-5.0', OBJECTIVES, objectiveProfiles: OBJECTIVES, objectiveId, OBJECTIVE_POLICIES, DEFAULT_OBJECTIVE_POLICY, objectivePolicyId, SEARCH_PRESETS, DEFAULT_CONSTRAINTS,
      normalizeTeam, normalizeTeams, computeTeamMetrics, compactMetrics, assessLeague, assessTeam,
      validateTrade, applyTrade, auditLeagueOwnership,
      playerEvidence, playerEvidenceSummary, renderPlayerEvidenceHtml, trendFromSeries, lineupMarginal,
      rookieProductionAnalysis, unresolvedFutureDraftRights, draftCapitalConcentration, draftIntelligence,
      managerEffectiveness, renderManagerEffectivenessHtml,
      probabilityResearch, deterministicOutlook, validateGoldReceipt, evaluateSkatPackPortfolio
    };
    // Shared read-only internals for strategy-optimizer.js; non-enumerable so public APIs stay unchanged.
    Object.defineProperty(api, '_internals', { value: internals, enumerable: false });
    return Object.freeze(api);
  }
  if (typeof module === 'object' && module.exports) module.exports = factory;
  else if (root) {
    const core = (typeof Vault !== 'undefined' && Vault) || root.Vault;
    const contracts = (typeof VaultContracts !== 'undefined' && VaultContracts) || root.VaultContracts;
    const api = factory(core, contracts, { DynastyIntelligence: root.DynastyIntelligence });
    root.VaultStrategyCore = api;
    if (!root.VaultStrategy) root.VaultStrategy = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
