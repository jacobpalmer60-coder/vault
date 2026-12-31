/* Vault 4.6 strategy optimizer, partner intelligence, hypothetical scenario workspace and
   league transition planning. Depends on strategy-core.js internals (shared Vault math,
   normalization, assessment and validation) so there is one authoritative calculation.
   Browser: VaultStrategyOptimizer = factory(Vault, VaultContracts, deps, VaultStrategyCore).
   Node: require('./strategy-optimizer.js')(Vault, Contracts, deps, coreApi). */
(function (root) {
  function factory(Vault, Contracts, deps, coreApi) {
    if (!Vault) throw new Error('Vault core is required');
    if (!coreApi) throw new Error('Vault strategy core is required');
    Contracts = Contracts || root.VaultContracts;
    if (!Contracts) throw new Error('Vault contracts are required');
    deps = deps || {};
    const core = coreApi._internals || coreApi;
    const { VERSION, isNum, round, mean, sum, diffOrNull, roundOrNull, MAX_SCENARIO_STEPS, SEARCH_PRESETS, clock, SKILL, CLIFF, OBJECTIVES, objectiveId,
      OBJECTIVE_POLICIES, DEFAULT_OBJECTIVE_POLICY, objectivePolicyId,
      assetKey, assetAliases, normalizePlayer, normalizePick, seasonOf, normalizeTeam, normalizeTeams, teamLabel, findTeam, pickOpportunity,
      computeTeamMetrics, compactMetrics, assessLeague, assetBrief, auditLeagueOwnership, validateTrade, buildAfterTeamRaw, applyTrade,
      leagueProductionMedians, isDepreciatingAsset, isUndervaluedAsset, unresolvedFutureDraftRights } = core;

    /* Vault 5.0 recommendation modes, versioned separately from official grading and
       pricing. Balanced is the default. Strategic and maximum-personal-benefit must
       never be presented as balanced or mutual-benefit recommendations. */
    const RECOMMENDATION_POLICY_VERSION = 'vault50-recommendation-modes-v1';
    const RECOMMENDATION_MODES = Object.freeze({
      balanced: Object.freeze({ id: 'balanced', label: 'Balanced opportunities', description: 'Default. Requires complete measured benefit for both sides and a market package inside the validated Fair price band. Returns no suitable opportunity when none exists.' }),
      strategic: Object.freeze({ id: 'strategic', label: 'Strategic opportunities', description: 'Allows measured partner cost, premium or discount inside the validated non-extreme price boundary for objective alignment. Discloses costs and benefits to both managers and cheaper alternatives; willingness stays unknown.' }),
      'max-benefit': Object.freeze({ id: 'max-benefit', label: 'Maximum personal benefit', description: 'Exploration only: ranks legal manager-favorable hypotheticals with explicit partner downside. Never labeled balanced or mutually beneficial.' })
    });
    const RECOMMENDATION_MODE_ALIASES = { balanced: 'balanced', default: 'balanced', balanced_opportunities: 'balanced', strategic: 'strategic', strategic_opportunities: 'strategic', 'max-benefit': 'max-benefit', max_benefit: 'max-benefit', maxbenefit: 'max-benefit', personal: 'max-benefit', exploration: 'max-benefit', 'maximum-personal-benefit': 'max-benefit', 'maximum_personal_benefit': 'max-benefit' };
    function normalizeRecommendationMode(value) {
      const key = String(value == null ? '' : value).trim().toLowerCase().replace(/[\s-]+/g, '_');
      const id = RECOMMENDATION_MODE_ALIASES[key] || 'balanced';
      return RECOMMENDATION_MODES[id];
    }
    function signedSaturate(v) { return isNum(v) ? v / (1 + Math.abs(v)) : v; }
    function priceFairnessBand(pctApart) {
      if (!isNum(pctApart)) return null;
      if (Vault && typeof Vault.fairnessBucket === 'function') return Vault.fairnessBucket(pctApart, 0, 0);
      /* Fallback only when the shared Vault fairness helper is unavailable. */
      return pctApart >= 41 ? 'Unfair' : pctApart >= 14 ? 'Lopsided' : 'Fair';
    }
    function modeEligibilityFor(candidate, mode) {
      const modeInfo = normalizeRecommendationMode(mode);
      const modeId = modeInfo.id;
      const c = candidate || {};
      const d = c.decision || {};
      const p = c.partner || {};
      const mp = d.marketPrice || {};
      const bucket = mp.fairnessBucket || null;
      const pct = isNum(mp.pctApart) ? mp.pctApart : null;
      const cat = d.twoSidedCategory || p.twoSidedCategory || null;
      const partnerComplete = p.evidenceComplete === true;
      const partnerU = isNum(p.utility) ? p.utility : null;
      const partnerDownside = !partnerComplete ? 'partner-evidence-incomplete' : (partnerU != null && partnerU < -0.15 ? 'measured-unfavorable-partner' : (partnerU != null && partnerU <= 0.01 ? 'partner-neutral-or-minor-cost' : null));
      const reasons = [];
      if (modeId === 'max-benefit') {
        return { mode: modeId, eligible: true, reasons, partnerDownsideDisclosed: partnerDownside !== null, partnerDownside, marketFairnessBucket: bucket, marketPctApart: pct,
          note: 'Exploration mode only: legal manager-favorable hypothetical. Partner downside is disclosed; this is never a balanced or mutual-benefit recommendation and willingness is unknown.' };
      }
      if (pct == null) reasons.push('market-price-incomplete');
      if (modeId === 'strategic') {
        if (bucket === 'Unfair' || (bucket == null && pct != null && pct >= 41)) reasons.push('market-imbalance-beyond-validated-lopsided-boundary');
        return { mode: modeId, eligible: reasons.length === 0, reasons, partnerDownsideDisclosed: partnerDownside !== null, partnerDownside, marketFairnessBucket: bucket, marketPctApart: pct,
          note: reasons.length ? 'Not eligible for a strategic opportunity: ' + reasons.join(', ') + '.' : 'Strategic opportunity; partner measured cost/benefit is disclosed and a cheaper alternative is compared when available. Willingness is unknown.' };
      }
      if (!partnerComplete) reasons.push('partner-evidence-incomplete');
      else if (!(partnerU != null && partnerU > 0.01)) reasons.push('no-measured-partner-benefit');
      if (pct != null && bucket !== 'Fair') reasons.push('market-price-outside-validated-fair-band');
      if (cat && !['benefits-both', 'competing-strategic-benefits'].includes(cat)) reasons.push('two-sided-not-mutual');
      return { mode: modeId, eligible: reasons.length === 0, reasons, partnerDownsideDisclosed: false, partnerDownside: null, marketFairnessBucket: bucket, marketPctApart: pct,
        note: reasons.length ? 'Not eligible for a balanced opportunity: ' + reasons.join(', ') + '.' : 'Balanced opportunity: both sides have measured benefit on complete evidence and the market package is inside the validated Fair price band. Willingness is unknown.' };
    }
    function normalizeConstraints(raw) {
      const c = raw && typeof raw === 'object' ? raw : {};
      const keys = v => (Array.isArray(v) ? v : []).map(x => String(x == null ? '' : x).trim()).filter(Boolean);
      const nums = v => (Array.isArray(v) ? v : []).map(x => Contracts.positiveInteger(x)).filter(x => x != null);
      const nonNeg = v => { const n = Contracts.numberOrNull(v); return n != null && n >= 0 ? n : null; };
      const posInt = v => Contracts.positiveInteger(v) || null;
      const counts = {};
      const srcCounts = c.minPositionCounts || c.minPositions || {};
      for (const pos of SKILL) {
        const n = Contracts.nonNegativeNumber(srcCounts[pos] ?? srcCounts[pos.toLowerCase()]);
        if (n != null && n > 0) counts[pos] = Math.ceil(n);
      }
      const targetPositions = (Array.isArray(c.targetPositions) ? c.targetPositions : []).map(x => String(x).toUpperCase()).filter(x => SKILL.includes(x));
      return {
        protectPlayerKeys: keys(c.protectPlayerKeys || c.protectPlayers),
        protectPickKeys: keys(c.protectPickKeys || c.protectPicks),
        protectPickYears: nums(c.protectPickYears || c.protectPickYearsList),
        protectPickRounds: nums(c.protectPickRounds || c.protectPickRoundsList),
        maxMarketValueSacrifice: nonNeg(c.maxMarketValueSacrifice),
        minLineupImprovement: nonNeg(c.minLineupImprovement),
        preserveDepth: c.preserveDepth === true,
        minPositionCounts: counts,
        targetPlayerKeys: keys(c.targetPlayerKeys || c.targetPlayers),
        targetPositions,
        maxTotalAssets: posInt(c.maxTotalAssets || c.maxPackageComplexity),
        requireKnownValuations: c.requireKnownValuations !== false && c.allowUnpricedAssets !== true
      };
    }

    function assetInKeyList(asset, list) {
      if (!asset || !Array.isArray(list) || !list.length) return false;
      const aliases = assetAliases(asset);
      return list.some(k => aliases.includes(k) || aliases.includes(String(k)));
    }

    function isProtectedAsset(asset, constraints) {
      if (!asset) return false;
      if (asset.type === 'player') return assetInKeyList(asset, constraints.protectPlayerKeys);
      if (asset.type === 'pick') {
        if (assetInKeyList(asset, constraints.protectPickKeys)) return true;
        if (constraints.protectPickYears.includes(asset.season)) return true;
        if (constraints.protectPickRounds.includes(asset.round)) return true;
      }
      return false;
    }

    function constraintsForCandidate(giveA, getB, myEval, afterMy, beforeMy, constraints, requireKnownValuations) {
      const errors = [];
      for (const a of giveA) {
        if (isProtectedAsset(a, constraints)) errors.push({ code: 'protected-asset', asset: assetKey(a), message: `${a.name || assetKey(a)} is protected by the manager and cannot be sent.` });
      }
      if (constraints.maxTotalAssets != null && giveA.length + getB.length > constraints.maxTotalAssets) {
        errors.push({ code: 'max-total-assets', message: `Package has ${giveA.length + getB.length} assets; the manager limit is ${constraints.maxTotalAssets}.` });
      }
      if (constraints.targetPlayerKeys.length || constraints.targetPositions.length) {
        const incomingPlayers = getB.filter(a => a.type === 'player');
        const keyHit = constraints.targetPlayerKeys.length ? incomingPlayers.some(a => assetInKeyList(a, constraints.targetPlayerKeys)) : false;
        const posHit = constraints.targetPositions.length ? incomingPlayers.some(a => constraints.targetPositions.includes(a.pos)) : false;
        const hasPlayerTarget = constraints.targetPlayerKeys.length > 0 || constraints.targetPositions.length > 0;
        if (hasPlayerTarget && !keyHit && !posHit) errors.push({ code: 'target-not-included', message: `Package does not acquire a requested target (${[...constraints.targetPlayerKeys, ...constraints.targetPositions].join(', ')}).` });
      }
      if (requireKnownValuations) {
        const unpriced = [...giveA, ...getB].filter(a => !a.valueKnown || !isNum(a.value));
        if (unpriced.length) errors.push({ code: 'unpriced-trade-asset', message: `Package includes assets without known market value: ${unpriced.map(a => a.name).join(', ')}.` });
        if (!beforeMy.evidenceComplete || !afterMy.evidenceComplete) {
          const gaps = [];
          const e = afterMy.evidence || {};
          if (!e.market?.playerValueComplete) gaps.push('market values');
          if (!e.capital?.valueComplete) gaps.push('pick values');
          if (!e.lineup?.complete) gaps.push('lineup projections');
          if (!e.depth?.complete) gaps.push('depth calculator');
          if (!e.future?.complete) gaps.push('future projection');
          if (!e.capital?.complete) gaps.push('draft opportunity');
          if (!e.age?.complete) gaps.push('age evidence');
          if (!beforeMy.evidenceComplete) gaps.push('baseline roster evidence');
          errors.push({ code: 'incomplete-evidence', message: `Package cannot be measured on a complete evidence basis (${[...new Set(gaps)].join(', ') || 'unknown evidence gap'}).` });
        }
      }
      if (isNum(myEval.lineupDelta) && isNum(constraints.minLineupImprovement) && myEval.lineupDelta + 1e-9 < constraints.minLineupImprovement) {
        errors.push({ code: 'min-lineup-improvement', message: `Lineup improvement ${myEval.lineupDelta.toFixed(2)} is below the required minimum ${constraints.minLineupImprovement.toFixed(2)}.` });
      }
      if (constraints.preserveDepth) {
        if (!afterMy.depth.complete || !beforeMy.depth.complete) errors.push({ code: 'preserve-depth-evidence', message: 'Depth cannot be verified with current evidence.' });
        else {
          if (isNum(afterMy.unfilledSlots) && isNum(beforeMy.unfilledSlots) && afterMy.unfilledSlots > beforeMy.unfilledSlots) errors.push({ code: 'preserve-depth', message: 'Package would leave more unfilled starting slots.' });
          if (isNum(afterMy.depth.reserve) && isNum(beforeMy.depth.reserve) && afterMy.depth.reserve < beforeMy.depth.reserve - 1e-6) errors.push({ code: 'preserve-depth', message: `Reserve depth falls from ${beforeMy.depth.reserve.toFixed(2)} to ${afterMy.depth.reserve.toFixed(2)}.` });
        }
      }
      for (const pos of SKILL) {
        const need = constraints.minPositionCounts[pos];
        if (!need) continue;
        const have = afterMy.positions[pos]?.count;
        if (!isNum(have) || have < need) errors.push({ code: 'min-position-count', position: pos, message: `Package leaves ${isNum(have) ? have : 'unknown'} ${pos} players; at least ${need} required.` });
      }
      if (isNum(myEval.marketValueDelta) && isNum(constraints.maxMarketValueSacrifice) && Math.max(0, -myEval.marketValueDelta) > constraints.maxMarketValueSacrifice + 1e-6) {
        errors.push({ code: 'max-market-value-sacrifice', message: `Known market-value sacrifice ${Math.max(0, -myEval.marketValueDelta).toFixed(0)} exceeds the manager limit ${constraints.maxMarketValueSacrifice.toFixed(0)}.` });
      }
      return errors;
    }

    function componentsFor(before, after, giveAssets, getAssets, team, objective, medians, policyId) {
      const policy = OBJECTIVE_POLICIES[objectivePolicyId(policyId)] || OBJECTIVE_POLICIES[DEFAULT_OBJECTIVE_POLICY];
      const w = OBJECTIVES[objective].weights;
      const lScale = Math.max(2, Math.abs(isNum(before.lineupPpg) ? before.lineupPpg : 0) * 0.05);
      const totalBase = Math.max(1000, (isNum(before.market.totalKnownValue) ? before.market.totalKnownValue : 0) * 0.05);
      const missing = [];
      const lineupAvailable = !!(before.lineupComplete && after.lineupComplete && isNum(before.lineupPpg) && isNum(after.lineupPpg));
      const lineup = lineupAvailable ? (after.lineupPpg - before.lineupPpg) / lScale : null;
      if (!lineupAvailable) missing.push('lineup');
      const depthAvailable = !!(before.depth.complete && after.depth.complete && isNum(before.depth.reserve) && isNum(before.depth.loss) && isNum(after.depth.reserve) && isNum(after.depth.loss));
      const depthMeans = t => t.depth.reserve - t.depth.loss * 0.5;
      const depth = depthAvailable ? (depthMeans(after) - depthMeans(before)) / lScale : null;
      if (!depthAvailable) missing.push('depth');
      const futureAvailable = !!(before.future.complete && after.future.complete && isNum(before.future.production) && isNum(after.future.production) && isNum(before.future.value) && isNum(after.future.value));
      const future = futureAvailable ? (after.future.production - before.future.production) / lScale * 0.7 + (after.future.value - before.future.value) / Math.max(1000, before.market.totalKnownValue * 0.1) * 0.3 : null;
      if (!futureAvailable) missing.push('future');
      const capitalAvailable = !!(before.capital.complete && after.capital.complete && isNum(before.capital.knownValue) && isNum(after.capital.knownValue) && isNum(before.capital.draftQuality) && isNum(after.capital.draftQuality));
      const capital = capitalAvailable ? (after.capital.knownValue - before.capital.knownValue) / totalBase * 0.7 + (after.capital.draftQuality - before.capital.draftQuality) * 0.3 : null;
      if (!capitalAvailable) missing.push('capital');
      const ageAvailable = !!(before.age.complete && after.age.complete && isNum(before.age.weighted) && isNum(after.age.weighted) && isNum(before.age.youngCoreShare) && isNum(after.age.youngCoreShare));
      const youth = ageAvailable ? (before.age.weighted - after.age.weighted) / 2 + (after.age.youngCoreShare - before.age.youngCoreShare) : null;
      if (!ageAvailable) missing.push('youth');
      const depAvailable = !!(before.age.complete && after.age.complete && isNum(before.age.oldValueShare) && isNum(after.age.oldValueShare));
      const depGiven = depAvailable ? sum(giveAssets.filter(a => isDepreciatingAsset(a) && a.valueKnown).map(a => a.value)) : null;
      const depGot = depAvailable ? sum(getAssets.filter(a => isDepreciatingAsset(a) && a.valueKnown).map(a => a.value)) : null;
      const depreciation = depAvailable ? (depGiven - depGot) / totalBase : null;
      if (!depAvailable) missing.push('depreciation');
      const allTradePriced = [...giveAssets, ...getAssets].every(a => a.valueKnown && isNum(a.value));
      const underAvailable = allTradePriced && Object.values(medians || {}).some(isNum);
      const underGiven = underAvailable ? sum(giveAssets.filter(a => isUndervaluedAsset(a, medians)).map(a => a.value)) : null;
      const underGot = underAvailable ? sum(getAssets.filter(a => isUndervaluedAsset(a, medians)).map(a => a.value)) : null;
      const undervalued = underAvailable ? (underGot - underGiven) / totalBase : null;
      if (!underAvailable) missing.push('undervalued');
      const rawComps = { lineup, depth, future, capital, youth, depreciation, undervalued };
      const comps = {};
      for (const k of Object.keys(rawComps)) {
        const v = rawComps[k];
        comps[k] = policy.id === 'vault50-bounded-v1' ? signedSaturate(v) : v;
      }
      let utility = null;
      if (!missing.length) {
        utility = w.lineup * comps.lineup + w.depth * comps.depth + w.future * comps.future + w.capital * comps.capital + w.youth * comps.youth + w.depreciation * comps.depreciation + w.undervalued * comps.undervalued;
        if (objective === 'consolidate' && giveAssets.length > getAssets.length && lineup > 0.1) utility += (w.consolidationBonus || 0) * Math.min(2, giveAssets.length - getAssets.length);
      }
      const guardrails = [];
      if (isNum(before.unfilledSlots) && isNum(after.unfilledSlots) && after.unfilledSlots > before.unfilledSlots) {
        if (utility != null) utility -= 5;
        guardrails.push({ code: 'unfilled-lineup-slot', message: 'Trade leaves a starting slot unfilled that was filled before.' });
      }
      const depthDropped = depthAvailable && isNum(before.unfilledSlots) && isNum(after.unfilledSlots)
        ? (after.unfilledSlots === before.unfilledSlots && after.depth.loss > before.depth.loss + Math.max(1, before.depth.loss * 0.25) && after.depth.reserve < before.depth.reserve * 0.85 && isNum(lineup) && lineup > 0)
        : false;
      if (depthDropped) {
        if (utility != null) utility -= 0.35;
        guardrails.push({ code: 'depth-vulnerability', message: 'Trade improves the lineup but raises forecast injury/bye-week vulnerability without enough reserve cover.' });
      }
      const marketValueDelta = before.market.totalKnownValueComplete && after.market.totalKnownValueComplete && isNum(before.market.totalKnownValue) && isNum(after.market.totalKnownValue) ? after.market.totalKnownValue - before.market.totalKnownValue : null;
      const lineupDelta = lineupAvailable ? after.lineupPpg - before.lineupPpg : null;
      return {
        utility, components: comps, rawComponents: rawComps, policyVersion: policy.id, weights: w, guardrails, missingComponents: missing, evidenceComplete: missing.length === 0,
        lineupDelta, marketValueDelta, depthAvailable,
        depthProtected: !depthDropped && isNum(before.unfilledSlots) && isNum(after.unfilledSlots) ? after.unfilledSlots <= before.unfilledSlots : false,
        input: { give: giveAssets.length, get: getAssets.length, depreciatingGiven: depGiven, depreciatingReceived: depGot, undervaluedGiven: underGiven, undervaluedReceived: underGot, oldValueShareBefore: before.age.oldValueShare, oldValueShareAfter: after.age.oldValueShare }
      };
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
      const measured = c => !!(c && c.valid && c.evidenceComplete !== false && c.utility != null && isNum(c.objectiveUtility) && c.outcome && !c.outcomeVectorMissing);
      const live = candidates.filter(measured);
      for (const c of candidates) {
        if (!c || !c.valid) continue;
        if (!measured(c)) { c.paretoEfficient = false; c.dominatedBy = []; c.paretoExcluded = c.evidenceComplete === false ? 'incomplete-evidence' : (c.outcomeVectorMissing ? 'missing-outcome-dimension' : 'not-measured'); }
      }
      /* Pre-extract the six-dimensional outcome vectors once and run scalar dominance
         loops. This is identical to pairwise dominates() (same eps, same order) but
         avoids O(n^2) temporary vector allocations, which repeated beam/finalization
         Pareto passes previously paid on every bounded search. */
      const n = live.length, vecs = new Array(n), usable = new Uint8Array(n), EPS = 1e-9;
      for (let i = 0; i < n; i++) {
        const o = live[i].outcome;
        const v = vecs[i] = [o.lineupDelta, o.depthDelta, o.futureDelta, o.capitalDelta, o.youthDelta, o.marketValueDelta];
        usable[i] = (isNum(v[0]) && isNum(v[1]) && isNum(v[2]) && isNum(v[3]) && isNum(v[4]) && isNum(v[5])) ? 1 : 0;
      }
      const front = [], dominated = [];
      for (let i = 0; i < n; i++) {
        const c = live[i], by = [];
        if (!usable[i]) {
          // A non-finite/missing outcome dimension cannot be a Pareto-efficient
          // frontier point. Exclude it explicitly instead of treating no
          // dominator as efficiency.
          c.paretoEfficient = false;
          c.dominatedBy = [];
          c.paretoExcluded = c.outcomeVectorMissing ? 'missing-outcome-dimension' : 'non-finite-outcome';
          dominated.push(c.id);
          continue;
        }
        {
          const a = vecs[i];
          for (let j = 0; j < n; j++) {
            if (j === i || !usable[j]) continue;
            const b = vecs[j];
            if (a[0] > b[0] + EPS || a[1] > b[1] + EPS || a[2] > b[2] + EPS || a[3] > b[3] + EPS || a[4] > b[4] + EPS || a[5] > b[5] + EPS) continue;
            if (a[0] < b[0] - EPS || a[1] < b[1] - EPS || a[2] < b[2] - EPS || a[3] < b[3] - EPS || a[4] < b[4] - EPS || a[5] < b[5] - EPS) by.push(live[j].id);
          }
        }
        c.paretoEfficient = by.length === 0;
        c.dominatedBy = by;
        if (by.length) dominated.push(c.id); else front.push(c.id);
      }
      return { frontier: front, dominated, dimensions: ['lineupDelta', 'depthDelta', 'futureDelta', 'capitalDelta', 'youthDelta', 'marketValueDelta'] };
    }

    function summaryDoNothing(beforeM) {
      return { id: 'do-nothing', key: 'do-nothing', valid: true, tags: ['do-nothing'], give: [], get: [], utility: 0, objectiveUtility: 0, outcome: null, after: { my: compactMetrics(beforeM) }, improvesOverDoNothing: false, partner: null, evidenceComplete: true, acceptanceAssumption: false };
    }

    function evaluateOptimizerCandidate(prepared, A, B, giveA, giveB, ctx) {
      const check = validateTrade(prepared.norm, { teamAId: A.rosterId, teamBId: B.rosterId, giveA, giveB }, { ...ctx.options, slots: ctx.slots, league: ctx.league, _ownershipAlreadyAudited: prepared.ownershipClean === true });
      if (!check.valid) return { valid: false, errors: check.errors };
      let afterA, afterB, afterPool, afterMyM, afterPartnerM;
      try {
        afterA = normalizeTeam(buildAfterTeamRaw(A, giveA, giveB), ctx.slots, ctx.league, ctx.options);
        afterB = normalizeTeam(buildAfterTeamRaw(B, giveB, giveA), ctx.slots, ctx.league, ctx.options);
        afterPool = prepared.norm.map(t => String(t.rosterId) === String(A.rosterId) ? afterA : String(t.rosterId) === String(B.rosterId) ? afterB : t);
        afterMyM = computeTeamMetrics(afterA, afterPool, ctx.slots, ctx.league, ctx.options);
        afterPartnerM = computeTeamMetrics(afterB, afterPool, ctx.slots, ctx.league, ctx.options);
      } catch (e) { return { valid: false, errors: [{ code: 'metrics-error', message: e.message || 'Metrics failed.' }] }; }
      const myEval = componentsFor(ctx.beforeMy, afterMyM, giveA, giveB, A, ctx.objective, ctx.medians, ctx.objectivePolicy);
      const partnerEval = componentsFor(ctx.beforePartner, afterPartnerM, giveB, giveA, B, ctx.partnerObjective, ctx.medians, ctx.objectivePolicy);
      const requireKnown = ctx.constraints.requireKnownValuations;
      const constraintErrors = constraintsForCandidate(giveA, giveB, myEval, afterMyM, ctx.beforeMy, ctx.constraints, requireKnown);
      if (constraintErrors.length) return { valid: false, errors: constraintErrors, constraintViolation: true };
      /* The manager's own outcome must be measured on complete evidence and every
         traded asset must have a known value. Unrelated incomplete evidence on the
         partner roster does not zero-substitute; it makes the partner utility a
         disclosed known subtotal instead of a complete measured benefit. */
      const evidenceComplete = !!myEval.evidenceComplete;
      const evidenceMissing = [...new Set(myEval.missingComponents.map(x => 'my.' + x))];
      const partnerEvidenceComplete = !!partnerEval.evidenceComplete;
      const myUtility = evidenceComplete ? myEval.utility : null;
      const partnerUtility = partnerEvidenceComplete ? partnerEval.utility : null;
      const damagesPartner = isNum(partnerUtility) && partnerUtility < -0.15;
      const partnerComps = roundComponents(partnerEval.components);
      const benefitComponents = Object.entries(partnerEval.components || {}).filter(([, v]) => isNum(v) && v > 0.001).map(([k, v]) => ({ component: k, value: round(v, 4) })).sort((a, b) => b.value - a.value);
      const costComponents = Object.entries(partnerEval.components || {}).filter(([, v]) => isNum(v) && v < -0.001).map(([k, v]) => ({ component: k, value: round(v, 4) })).sort((a, b) => a.value - b.value);
      const managerBenefitComponents = Object.entries(myEval.components || {}).filter(([, v]) => isNum(v) && v > 0.001).map(([k, v]) => ({ component: k, value: round(v, 4) })).sort((a, b) => b.value - a.value);
      const managerCostComponents = Object.entries(myEval.components || {}).filter(([, v]) => isNum(v) && v < -0.001).map(([k, v]) => ({ component: k, value: round(v, 4) })).sort((a, b) => a.value - b.value);
      const partnerImpact = {
        classification: !isNum(partnerUtility) ? 'partner-fit-not-measured' : partnerUtility > 0.01 ? 'improves-partner-measured-outcomes' : partnerUtility >= -0.15 ? 'balanced-or-minor-cost' : 'damages-partner-measured-outcomes',
        damagesPartner, utility: roundOrNull(partnerUtility, 4), measuredBenefit: roundOrNull(partnerUtility, 4),
        evidenceComplete: partnerEvidenceComplete, knownSubtotal: !partnerEvidenceComplete,
        evidenceMissing: partnerEvidenceComplete ? [] : [...new Set((partnerEval.missingComponents || []).map(x => 'partner.' + x))],
        benefitComponents, costComponents,
        components: partnerComps,
        note: partnerEvidenceComplete ? 'Measured roster fit only; willingness to trade is unknown.' : 'Partner roster evidence is incomplete; benefit and cost list only measured components on known evidence, and full partner fit is not measured. Willingness to trade is unknown.'
      };
      const depthDelta = myEval.depthAvailable ? ((afterMyM.depth.reserve - afterMyM.depth.loss * 0.5) - (ctx.beforeMy.depth.reserve - ctx.beforeMy.depth.loss * 0.5)) : null;
      const ageOk = !!(ctx.beforeMy.age.complete && afterMyM.age.complete && isNum(ctx.beforeMy.age.weighted) && isNum(afterMyM.age.weighted) && isNum(ctx.beforeMy.age.youngCoreShare) && isNum(afterMyM.age.youngCoreShare));
      const youthDelta = ageOk ? (ctx.beforeMy.age.weighted - afterMyM.age.weighted) + (afterMyM.age.youngCoreShare - ctx.beforeMy.age.youngCoreShare) : null;
      const futureOk = !!(ctx.beforeMy.future.complete && afterMyM.future.complete && isNum(ctx.beforeMy.future.production) && isNum(afterMyM.future.production) && isNum(ctx.beforeMy.future.value) && isNum(afterMyM.future.value) && ctx.beforeMy.market.totalKnownValueComplete && afterMyM.market.totalKnownValueComplete);
      const futureDelta = futureOk ? (afterMyM.future.production - ctx.beforeMy.future.production) + (afterMyM.future.value - ctx.beforeMy.future.value) / Math.max(1, ctx.beforeMy.market.totalKnownValue) * 100 : null;
      const capitalValueOk = !!(ctx.beforeMy.capital.valueComplete && afterMyM.capital.valueComplete && isNum(ctx.beforeMy.capital.knownValue) && isNum(afterMyM.capital.knownValue));
      const capitalDelta = capitalValueOk ? afterMyM.capital.knownValue - ctx.beforeMy.capital.knownValue : null;
      const knownCapitalDelta = isNum(afterMyM.capital.knownValue) && isNum(ctx.beforeMy.capital.knownValue) ? afterMyM.capital.knownValue - ctx.beforeMy.capital.knownValue : null;
      const draftQualityOk = !!(ctx.beforeMy.capital.draftQualityComplete && afterMyM.capital.draftQualityComplete && isNum(ctx.beforeMy.capital.draftQuality) && isNum(afterMyM.capital.draftQuality));
      const marketValueDelta = myEval.marketValueDelta;
      const knownMarketValueDelta = isNum(afterMyM.market.totalKnownValue) && isNum(ctx.beforeMy.market.totalKnownValue) ? afterMyM.market.totalKnownValue - ctx.beforeMy.market.totalKnownValue : null;
      const outcome = {
        lineupDelta: roundOrNull(myEval.lineupDelta, 4),
        depthDelta: roundOrNull(depthDelta, 4),
        futureDelta: roundOrNull(futureDelta, 4),
        capitalDelta: capitalDelta,
        draftQualityDelta: draftQualityOk ? round(afterMyM.capital.draftQuality - ctx.beforeMy.capital.draftQuality, 4) : null,
        youthDelta: roundOrNull(youthDelta, 4),
        marketValueDelta: marketValueDelta,
        knownMarketValueDelta,
        knownCapitalDelta,
        replacementAdjustedDelta: diffOrNull(afterMyM.replacementAdjusted, ctx.beforeMy.replacementAdjusted),
        ageWeightedAfter: roundOrNull(afterMyM.age.weighted, 3),
        top3ShareAfter: roundOrNull(afterMyM.market.top3Share, 4),
        futureProductionAfter: roundOrNull(afterMyM.future.production, 3),
        draftQualityAfter: afterMyM.capital.draftQualityComplete ? roundOrNull(afterMyM.capital.draftQuality, 3) : null,
        unpricedPicksAfter: afterMyM.capital.unpricedPicks,
        unpricedPlayersAfter: afterMyM.market.unpricedPlayers,
        unfilledSlotsBefore: ctx.beforeMy.unfilledSlots, unfilledSlotsAfter: afterMyM.unfilledSlots,
        unfilledSlotsDelta: diffOrNull(afterMyM.unfilledSlots, ctx.beforeMy.unfilledSlots),
        depthReserveDelta: diffOrNull(afterMyM.depth.reserve, ctx.beforeMy.depth.reserve),
        evidenceComplete,
        needsAfter: afterMyM.needs, surplusesAfter: afterMyM.surpluses
      };
      const partnerValueOk = !!(ctx.beforePartner.capital.valueComplete && afterPartnerM.capital.valueComplete && isNum(ctx.beforePartner.capital.knownValue) && isNum(afterPartnerM.capital.knownValue));
      const partnerDepthOk = !!(ctx.beforePartner.depth.complete && afterPartnerM.depth.complete && isNum(ctx.beforePartner.depth.reserve) && isNum(ctx.beforePartner.depth.loss) && isNum(afterPartnerM.depth.reserve) && isNum(afterPartnerM.depth.loss));
      const partnerOutcome = {
        lineupDelta: ctx.beforePartner.lineupComplete && afterPartnerM.lineupComplete ? roundOrNull(diffOrNull(afterPartnerM.lineupPpg, ctx.beforePartner.lineupPpg), 4) : null,
        depthDelta: partnerDepthOk ? round(((afterPartnerM.depth.reserve - afterPartnerM.depth.loss * 0.5) - (ctx.beforePartner.depth.reserve - ctx.beforePartner.depth.loss * 0.5)), 4) : null,
        capitalDelta: partnerValueOk ? afterPartnerM.capital.knownValue - ctx.beforePartner.capital.knownValue : null,
        knownCapitalDelta: diffOrNull(afterPartnerM.capital.knownValue, ctx.beforePartner.capital.knownValue),
        marketValueDelta: ctx.beforePartner.market.totalKnownValueComplete && afterPartnerM.market.totalKnownValueComplete ? diffOrNull(afterPartnerM.market.totalKnownValue, ctx.beforePartner.market.totalKnownValue) : null,
        knownMarketValueDelta: diffOrNull(afterPartnerM.market.totalKnownValue, ctx.beforePartner.market.totalKnownValue),
        futureProduction: roundOrNull(afterPartnerM.future.production, 3),
        needsAfter: afterPartnerM.needs, surplusesAfter: afterPartnerM.surpluses,
        ageWeightedAfter: roundOrNull(afterPartnerM.age.weighted, 3)
      };
      const outcomeVectorMissing = outcomeVector({ outcome }).some(v => !isNum(v));
      const twoSided = classifyTwoSidedDecision(myUtility, partnerUtility, partnerEvidenceComplete, benefitComponents, costComponents);
      const marketPrice = marketPriceFor(giveA, giveB);
      const decision = {
        twoSidedCategory: twoSided.category,
        twoSidedLabel: twoSided.label,
        twoSidedNote: twoSided.note,
        managerBenefitMeasured: evidenceComplete,
        partnerBenefitMeasured: partnerEvidenceComplete,
        partnerKnownSubtotal: !partnerEvidenceComplete,
        managerUtility: roundOrNull(myUtility, 4),
        partnerUtility: roundOrNull(partnerUtility, 4),
        managerBenefitComponents,
        managerCostComponents,
        marketPrice,
        strategicUsefulness: { objective: ctx.objective, objectiveLabel: OBJECTIVES[ctx.objective].label, utility: roundOrNull(myUtility, 4), provisionalPolicyWeights: true, objectivePolicy: ctx.objectivePolicy, recommendationPolicy: RECOMMENDATION_POLICY_VERSION },
        competitiveImprovement: { lineupDelta: outcome.lineupDelta, depthDelta: outcome.depthDelta, futureDelta: outcome.futureDelta, capitalDelta: outcome.capitalDelta, youthDelta: outcome.youthDelta, marketValueDelta: outcome.marketValueDelta, replacementAdjustedDelta: outcome.replacementAdjustedDelta },
        acceptanceProbability: null,
        willingness: 'unknown',
        note: 'Market price, provisional strategic usefulness and measured competitive improvement are separate. No acceptance probability is inferred.'
      };
      decision.recommendationEligibility = modeEligibilityFor({ utility: myUtility, evidenceComplete, partner: { evidenceComplete: partnerEvidenceComplete, utility: partnerUtility }, decision }, ctx.modeId);
      return {
        valid: true, errors: [],
        give: giveA.map(assetBrief), get: giveB.map(assetBrief),
        giveKeys: giveA.map(assetKey), getKeys: giveB.map(assetKey),
        objectiveUtility: isNum(myUtility) ? round(myUtility, 5) : null, objectivePolicy: ctx.objectivePolicy, components: roundComponents(myEval.components), rawComponents: roundComponents(myEval.rawComponents),
        missingComponents: myEval.missingComponents, evidenceComplete, evidenceMissing, outcomeVectorMissing,
        outcome, partner: { ...partnerImpact, objective: ctx.partnerObjective, outcome: partnerOutcome, rawComponents: partnerEval.rawComponents, components: partnerEval.components, twoSidedCategory: twoSided.category, twoSidedLabel: twoSided.label, managerUtility: roundOrNull(myUtility, 4) },
        decision,
        guardrails: myEval.guardrails, depthProtected: myEval.depthProtected,
        after: { my: compactMetrics(afterMyM), partner: compactMetrics(afterPartnerM) },
        loss: { vulnerable: myEval.guardrails.some(g => g.code === 'depth-vulnerability') },
        coveragePreserved: !myEval.guardrails.some(g => g.code === 'unfilled-lineup-slot'),
        needsAddressed: [...new Set(giveB.filter(a => a.type === 'player' && a.pos).map(a => a.pos))].filter(pos => ctx.needsA.includes(pos)),
        positionsAddressed: [...new Set(giveB.filter(a => a.type === 'player' && a.pos).map(a => a.pos))],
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

    function optimizerWeightSensitivity(objective, candidates, baselineCandidate, policyVersion) {
      const baseWeights = OBJECTIVES[objective].weights;
      const components = ['lineup', 'depth', 'future', 'capital', 'youth', 'depreciation', 'undervalued'];
      const baselineKey = baselineCandidate ? baselineCandidate.key : null;
      const changes = [];
      const rankingUtility = c => c.utility - (c.partner?.damagesPartner ? 0.05 : 0);
      const cmpRank = (a, b) => (rankingUtility(b) - rankingUtility(a)) || String(a.key || '').localeCompare(String(b.key || '')) || String(a.id).localeCompare(String(b.id));
      /* Single-pass top-two margin (the original sort's order is utility descending,
         then key ascending, then id ascending). */
      const margin = (() => {
        if (!baselineCandidate || candidates.length < 2) return null;
        let first = null, second = null;
        for (const c of candidates) {
          if (!first) { first = c; continue; }
          if (cmpRank(c, first) < 0) { second = first; first = c; }
          else if (!second || cmpRank(c, second) < 0) second = c;
        }
        return first && second && isNum(first.utility) && isNum(second.utility) ? round(rankingUtility(first) - rankingUtility(second), 5) : null;
      })();
      if (baselineCandidate) for (const comp of components) {
        const w = baseWeights[comp];
        if (!isNum(w) || w === 0) continue;
        for (const factor of [0.75, 1.25]) {
          const deltaW = w * (factor - 1);
          /* Linear maximum with the same deterministic tie-break as the original
             full sort. Only the top key is needed per single-weight perturbation. */
          let top = null, topU = -Infinity;
          for (const c of candidates) {
            const u = rankingUtility(c) + deltaW * (isNum(c.components && c.components[comp]) ? c.components[comp] : 0);
            if (!top || u > topU || (u === topU && (String(c.key || '').localeCompare(String(top.key || '')) < 0 || (String(c.key || '') === String(top.key || '') && String(c.id).localeCompare(String(top.id)) < 0)))) { top = c; topU = u; }
          }
          const topKey = top ? top.key : null;
          if (topKey !== baselineKey) changes.push({ component: comp, factor, alternativeKey: topKey, alternativeId: top ? top.id : null });
        }
      }
      return {
        status: 'provisional-policy-sensitivity',
        objectivePolicy: policyVersion || DEFAULT_OBJECTIVE_POLICY,
        perturbation: 0.25,
        baselineKey,
        evaluated: baselineCandidate != null,
        recommendationStable: baselineCandidate ? changes.length === 0 : null,
        nearTie: margin == null ? null : margin <= 0.01,
        nearTieThreshold: 0.01,
        changedWeights: [...new Set(changes.map(x => x.component))],
        changes: changes.slice(0, 12),
        baselineMargin: margin,
        note: 'Sensitivity re-scores the same measured, eligible non-dominated candidates after changing one provisional policy weight by ±25%, retaining the partner-cost ranking adjustment. Near ties use the ranking-score margin of 0.01; no recommendation means sensitivity is not evaluated. This is not a probability or confidence estimate.'
      };
    }

    function classifyTwoSidedDecision(managerUtility, partnerUtility, partnerEvidenceComplete, benefitComponents, costComponents) {
      const managerMeasured = isNum(managerUtility) && managerUtility > 0.02;
      if (!partnerEvidenceComplete) {
        return {
          category: 'partner-impact-incomplete',
          label: 'Partner impact not fully measured',
          note: 'Your measured gain is ranked only on complete manager evidence; partner benefit and cost list measured components only. Willingness is unknown.'
        };
      }
      if (!managerMeasured) {
        return { category: 'not-a-measured-manager-improvement', label: 'Not a measured improvement for your team', note: 'No recommendation is based on this package.' };
      }
      if (isNum(partnerUtility) && partnerUtility > 0.01) {
        if ((benefitComponents || []).length > 0 && (costComponents || []).length > 0) {
          return { category: 'competing-strategic-benefits', label: 'Competing strategic benefits (both gain, with measured trade-offs)', note: 'Both sides have positive measured roster utility, and each side gains some dimensions while paying others.' };
        }
        return { category: 'benefits-both', label: 'Benefits both teams on complete evidence', note: 'Both sides have positive measured roster utility on complete evidence. Willingness to trade is still unknown.' };
      }
      if (isNum(partnerUtility) && partnerUtility < -0.15) {
        return { category: 'benefits-you-partner-unfavorable', label: 'Benefits you; measured unfavorable to partner', note: 'Your measured gain is ranked, but the partner measured roster utility is unfavorable. This is not a mutual-benefit claim.' };
      }
      return { category: 'benefits-your-team-only', label: 'Benefits your team; partner neutral or minor measured cost', note: 'Your measured gain is ranked; partner measured utility is neutral or a minor cost. This is not a mutual-benefit claim.' };
    }

    function marketPriceFor(giveAssets, getAssets) {
      const known = list => list.every(a => a.valueKnown && isNum(a.value));
      const sumKnown = list => sum(list.filter(a => a.valueKnown && isNum(a.value)).map(a => a.value));
      const giveValue = sumKnown(giveAssets), getValue = sumKnown(getAssets);
      const complete = known(giveAssets) && known(getAssets);
      const total = giveValue + getValue;
      const pctApart = complete ? (total > 0 ? round(Math.abs(getValue - giveValue) * 200 / total, 4) : 0) : null;
      const fairnessBucket = pctApart != null ? priceFairnessBand(pctApart) : null;
      return {
        basis: 'additive current market values of the package assets; separate from strategic usefulness and competitive improvement',
        complete,
        giveValue: giveAssets.some(a => a.valueKnown && isNum(a.value)) ? giveValue : null,
        getValue: getAssets.some(a => a.valueKnown && isNum(a.value)) ? getValue : null,
        netValue: complete ? getValue - giveValue : null,
        ratio: complete && giveValue > 0 ? round(getValue / giveValue, 4) : null,
        pctApart,
        fairnessBucket,
        priceWord: fairnessBucket && Vault && typeof Vault.priceWord === 'function' ? Vault.priceWord(fairnessBucket) : fairnessBucket,
        fairnessBandSource: 'Vault.fairnessBucket(pctApart, 0, 0) on the additive market-value percentage gap; the same validated Fair/Lopsided/Unfair boundaries as official pricing grades, used separately by the strategy recommendation policy and never a grading change',
        note: 'Market price is not a fairness verdict or acceptance probability; an unknown price is never treated as a free asset.'
      };
    }

    /* Shared optimizer preparation, deterministic candidate source, evaluation and
       finalization. optimizeTrades() and createOptimizerJob() are thin wrappers so
       synchronous and incremental searches cannot drift in ordering or scoring. */
    function createOptimizerSearch(input = {}) {
      const options = input.options || {};
      const slots = input.slots || options.slots || [];
      const league = input.league || {};
      const rawTeams = input.teams || [];
      if (!Array.isArray(rawTeams) || rawTeams.length < 2) throw new Error('At least two teams are required');
      const searchPresetName = String(input.searchPreset || input.search || options.searchPreset || options.search || 'balanced').toLowerCase();
      const searchPreset = SEARCH_PRESETS[searchPresetName] || SEARCH_PRESETS.balanced;
      const modeInfo = normalizeRecommendationMode(input.recommendationMode ?? input.mode ?? options.recommendationMode ?? options.mode);
      const modeId = modeInfo.id;
      const objectivePolicy = objectivePolicyId(input.objectivePolicy ?? input.policyVersion ?? options.objectivePolicy ?? options.policyVersion);
      const policyInfo = OBJECTIVE_POLICIES[objectivePolicy];
      const rawConstraints = { ...((options && options.constraints) || {}), ...((input && input.constraints) || {}) };
      const constraints = normalizeConstraints(rawConstraints);
      const preparedNorm = normalizeTeams(rawTeams, slots, league, options);
      const prepared = { norm: preparedNorm, ownershipErrors: auditLeagueOwnership(preparedNorm) };
      prepared.ownershipClean = prepared.ownershipErrors.length === 0;
      const myId = input.myRosterId ?? input.teamAId ?? (input.proposed && input.proposed.teamAId);
      const A = findTeam(preparedNorm, myId);
      const assessments = assessLeague(preparedNorm, { slots, league, ...options });
      const assessmentById = new Map(assessments.map(r => [String(r.teamId), r]));
      const objectiveSource = input.objective ? 'manager-selected' : 'engine-assessment';
      const recommended = assessmentById.get(String(A.rosterId)).assessment;
      const objective = objectiveId(input.objective, recommended.recommendedObjective);
      let B = null, partnerAutoSelected = false;
      if (input.partnerRosterId != null && String(input.partnerRosterId) !== '') B = findTeam(preparedNorm, input.partnerRosterId);
      else if (input.teamBId != null) B = findTeam(preparedNorm, input.teamBId);
      else {
        const choices = preparedNorm.filter(t => String(t.rosterId) !== String(A.rosterId) && !t.vacant).sort((a, b) => String(a.rosterId).localeCompare(String(b.rosterId)));
        if (choices.length) { B = choices[0]; partnerAutoSelected = true; }
      }
      if (!B) throw new Error('No eligible partner franchise available');
      if (String(B.rosterId) === String(A.rosterId)) throw new Error('Partner must be a different franchise');
      if (partnerAutoSelected) {
        let best = B, bestScore = -Infinity;
        const myNeeds = assessmentById.get(String(A.rosterId)).fullMetrics.needs;
        const mySurplus = assessmentById.get(String(A.rosterId)).fullMetrics.surpluses;
        for (const cand of preparedNorm.filter(t => String(t.rosterId) !== String(A.rosterId) && !t.vacant).sort((a, b) => String(a.rosterId).localeCompare(String(b.rosterId)))) {
          const m = assessmentById.get(String(cand.rosterId)).fullMetrics;
          const s = myNeeds.filter(p => m.surpluses.includes(p)).length + mySurplus.filter(p => m.needs.includes(p)).length + (m.capital.knownValue > 0 ? 0.1 : 0) + (m.evidenceComplete ? 0.15 : 0);
          if (s > bestScore) { bestScore = s; best = cand; }
        }
        B = best;
      }
      const beforeMy = assessmentById.get(String(A.rosterId)).fullMetrics;
      const beforePartner = assessmentById.get(String(B.rosterId)).fullMetrics;
      const partnerObjective = objectiveId(input.partnerObjective, assessmentById.get(String(B.rosterId)).assessment.recommendedObjective);
      const medians = leagueProductionMedians(preparedNorm);
      const season = seasonOf(options, league, A);
      const maxEvaluations = Number.isInteger(options.maxEvaluations) && options.maxEvaluations > 0 ? options.maxEvaluations : searchPreset.maxEvaluations;
      const fastSeedSplit = searchPreset.id === 'fast' && maxEvaluations < 180;
      const deadlineMs = isNum(options.deadlineMs) && options.deadlineMs > 0 ? options.deadlineMs : searchPreset.deadlineMs;
      const maxPerSide = Contracts.positiveInteger(options.maxPerSide) || 3;
      const exhaustive = options.exhaustive === true;
      const wantMax = Contracts.positiveInteger(options.maxPackageSize) || maxPerSide;
      const smallLimit = Number.isInteger(options.smallPoolLimit) && options.smallPoolLimit > 0 ? options.smallPoolLimit : 400;
      const nC = (n, k) => { if (k < 0 || k > n) return 0; let r = 1; for (let i = 1; i <= k; i++) r = r * (n - k + i) / i; return Math.round(r); };
      const packageSpace = (aN, bN) => { let total = 0; for (let gs = 1; gs <= Math.min(wantMax, aN); gs++) for (let rs = 1; rs <= Math.min(wantMax, bN); rs++) total += nC(aN, gs) * nC(bN, rs); return total; };
      const poolSpace = packageSpace(A.assets.length, B.assets.length);
      const allowedA = A.assets.filter(a => !isProtectedAsset(a, constraints) && (!constraints.requireKnownValuations || (a.valueKnown && isNum(a.value))));
      const allowedB = B.assets.filter(a => !constraints.requireKnownValuations || (a.valueKnown && isNum(a.value)));
      const targetConstrained = constraints.targetPlayerKeys.length > 0 || constraints.targetPositions.length > 0;
      const isTargetAsset = a => a && a.type === 'player' && ((constraints.targetPlayerKeys.length && assetInKeyList(a, constraints.targetPlayerKeys)) || (constraints.targetPositions.length && constraints.targetPositions.includes(a.pos)));
      const allowedBForPackages = targetConstrained ? allowedB.filter(isTargetAsset) : allowedB;
      const eligiblePoolSpace = packageSpace(allowedA.length, allowedBForPackages.length);
      const smallPoolEligible = eligiblePoolSpace > 0 && eligiblePoolSpace <= smallLimit;
      const completeMode = exhaustive || (smallPoolEligible && eligiblePoolSpace <= maxEvaluations);
      /* Reserve a small deterministic slice for a final dominance audit around the
         provisional top measured packages. Complete enumerations need no audit. */
      /* Dominance audit reserve is 20 evaluations for bounded searches with at least
           80 evaluations (the maximum of the 12-20 reserve range). A 12-evaluation
           fast reserve missed a sixth-ranked receive-swap dominator on two-trade
           chains; 20 covers two waves of receive-focused swaps plus send swaps. */
      const auditReserve = completeMode || maxEvaluations < 80 ? 0 : Math.min(20, Math.max(20, Math.round(maxEvaluations * 0.15)));
      const mainEvaluationBudget = Math.max(1, maxEvaluations - auditReserve);
      const ctx = { slots, league, options, constraints, objective, partnerObjective, beforeMy, beforePartner, medians, mediansByPos: medians, needsA: beforeMy.needs, surplusesA: beforeMy.surpluses, objectivePolicy, modeId, modeInfo };
      const proposedIn = input.proposed || input.trade || null;
      let proposedResolved = null, proposedRecord = null;
      if (proposedIn) {
        const check = validateTrade(preparedNorm, { teamAId: A.rosterId, teamBId: B.rosterId, giveA: proposedIn.giveA ?? proposedIn.give ?? [], giveB: proposedIn.giveB ?? proposedIn.get ?? [] }, { ...options, slots, league, _ownershipAlreadyAudited: prepared.ownershipClean === true });
        if (check.valid) proposedResolved = { give: check.resolved.giveA, get: check.resolved.giveB };
        else proposedRecord = { id: 'proposed', valid: false, tags: ['proposed'], errors: check.errors, give: [], get: [], acceptanceAssumption: false };
      }
      const keySort = (a, b) => String(assetKey(a)).localeCompare(String(assetKey(b)));
      const state = { evaluations: 0, generated: 0, pruned: 0, evidenceBlocked: 0, invalidCount: 0, candidates: [], invalidSamples: [], phaseCounts: {} };
      const rawAssetsByItem = new WeakMap();
      const evaluatedKeys = new Set();
      let startedAt = null, done = false, cancelled = false, truncated = false, truncationReason = null, sourceDone = false;
      const elapsedMs = () => round(Math.max(0, clock() - (startedAt == null ? clock() : startedAt)), 2);

      const weights = OBJECTIVES[objective].weights;
      const lScaleProxy = Math.max(2, Math.abs(isNum(beforeMy.lineupPpg) ? beforeMy.lineupPpg : 0) * 0.05);
      const totalProxyBase = Math.max(1000, (isNum(beforeMy.market.totalKnownValue) ? beforeMy.market.totalKnownValue : 0) * 0.05);
      const proxyTotal = Math.max(1000, beforeMy.market.totalKnownValue || 0);
      const incomingAssetProxy = a => {
        const val = valueOf(a);
        const vn = val / totalProxyBase;
        let s = weights.future * 0.24 * (val / Math.max(1000, proxyTotal * 0.1)) + weights.depth * 0.18 * vn + weights.lineup * 0.12 * vn;
        if (a.type === 'pick') {
          const o = pickOpportunity(a, season);
          s += weights.capital * (0.7 * vn + 0.3 * (isNum(o.resourceQuality) ? o.resourceQuality : 0));
        } else {
          if (a.ageKnown) s += weights.youth * ((25.5 - a.age) / 3.5) * 0.35 - (isDepreciatingAsset(a) ? weights.depreciation * 1.1 : 0) * vn;
          if (isUndervaluedAsset(a, medians)) s += weights.undervalued * 0.7;
          if (a.ppgKnown) {
            const need = beforeMy.needs.includes(a.pos);
            const curQ = beforeMy.positions[a.pos] && beforeMy.positions[a.pos].starterQuality;
            const gain = need ? Math.max(0.5, a.ppg - (curQ != null ? curQ * 0.8 : 0)) : Math.max(0, a.ppg - (curQ != null ? curQ : 0));
            s += weights.lineup * (gain / lScaleProxy) * 0.75 + weights.depth * (Math.max(0, a.ppg) / (lScaleProxy * 5)) * 0.45;
          }
        }
        return s;
      };
      const proxyPairScore = (give, get) => sum(get.map(incomingAssetProxy)) - sum(give.map(incomingAssetProxy));
      const proxyKey = (give, get) => [...give.map(assetKey)].sort().join('|') + '=>' + [...get.map(assetKey)].sort().join('|');

      function tagsFor(give, get, tags, result) {
        const set = new Set(tags || []);
        if (!give.some(a => a.type === 'pick')) set.add('retain-picks');
        if (give.some(a => a.type === 'player' && isDepreciatingAsset(a))) set.add('sell-depreciating');
        if (get.some(a => isUndervaluedAsset(a, medians))) set.add('acquire-undervalued');
        const starterIds = new Set(beforeMy.starters.filter(s => s.id != null).map(s => String(s.id)));
        if (give.length && give.every(a => a.type === 'pick' || !starterIds.has(String(a.id)) || beforeMy.surpluses.includes(a.pos)) && give.some(a => a.type === 'pick' || (a.type === 'player' && !starterIds.has(String(a.id))))) set.add('substitute-expendable');
        if (result && result.depthProtected && result.outcome && isNum(result.outcome.lineupDelta) && result.outcome.lineupDelta >= 0) set.add('protect-depth');
        if (get.length > give.length) set.add('consolidate-depth');
        if (get.some(a => a.type === 'player' && beforeMy.needs.includes(a.pos))) set.add('multi-need');
        if (get.length === 1 && give.length === 1) set.add('single-piece');
        if (give.length === 2 && get.length === 1) set.add('two-for-one');
        return [...set];
      }

      function createSource() {
        const emitted = new Set();
        const wrap = (tag, give, get, extraTags) => {
          if (!give.length || !get.length) return null;
          const g = [...give].sort(keySort), r = [...get].sort(keySort);
          const gKeys = g.map(assetKey), rKeys = r.map(assetKey);
          if (gKeys.some(k => !k) || rKeys.some(k => !k)) return null;
          if (new Set(gKeys).size !== gKeys.length || new Set(rKeys).size !== rKeys.length) return null;
          const key = [...gKeys].sort().join('|') + '=>' + [...rKeys].sort().join('|');
          if (emitted.has(key)) return null;
          emitted.add(key);
          return { tag, give: g, get: r, extraTags: extraTags || [], key };
        };
        const expand = list => list.map(x => wrap(x.tag, x.give, x.get, x.extraTags)).filter(Boolean);
        const closest = (list, k, target, limit = 2) => closestCombos(list, k, target, limit);
        const starterIds = new Set(beforeMy.starters.filter(s => s.id != null).map(s => String(s.id)));
        const benchA = allowedA.filter(a => a.type === 'pick' || !starterIds.has(String(a.id)) || beforeMy.surpluses.includes(a.pos));
        const expendableA = (benchA.length >= 2 ? benchA : allowedA.slice()).sort((a, b) => (a.type === 'pick' ? 0 : 1) - (b.type === 'pick' ? 0 : 1) || valueOf(a) - valueOf(b) || keySort(a, b)).slice(0, 12);
        const theirPlayersAll = allowedB.filter(a => a.type === 'player').sort((a, b) => (isTargetAsset(b) ? 1 : 0) - (isTargetAsset(a) ? 1 : 0) || (beforeMy.needs.includes(b.pos) ? 1 : 0) - (beforeMy.needs.includes(a.pos) ? 1 : 0) || valueOf(b) - valueOf(a) || keySort(a, b));
        const theirPicks = B.picks.filter(p => !isProtectedAsset(p, constraints) && p.valueKnown && p.value > 0).sort((a, b) => valueOf(b) - valueOf(a) || keySort(a, b));
        const needs = beforeMy.needs.length ? beforeMy.needs : Object.entries(beforeMy.posPct || {}).sort((a, b) => a[1] - b[1]).slice(0, 2).map(([k]) => k.toUpperCase());

        function proposedCandidates() {
          const out = [];
          if (proposedResolved) {
            const give = proposedResolved.give, get = proposedResolved.get;
            out.push({ tag: 'proposed', give, get, extraTags: ['proposed'] });
            for (let i = 0; i < give.length; i++) if (give.length > 1) out.push({ tag: 'remove-compensation', give: give.filter((_, j) => j !== i), get, extraTags: ['remove-compensation'] });
            for (let i = 0; i < get.length; i++) if (get.length > 1) out.push({ tag: 'remove-compensation', give, get: get.filter((_, j) => j !== i), extraTags: ['remove-compensation'] });
            for (const g of give) {
              const subs = allowedA.filter(a => a.type === g.type && (g.type === 'pick' || a.pos === g.pos) && assetKey(a) !== assetKey(g) && valueOf(a) < valueOf(g) * 0.92 && valueOf(a) >= valueOf(g) * 0.35).sort((x, y) => valueOf(y) - valueOf(x) || keySort(x, y)).slice(0, 2);
              for (const sub of subs) {
                const next = give.map(x => assetKey(x) === assetKey(g) ? sub : x);
                out.push({ tag: 'lower-cost', give: next, get, extraTags: ['lower-cost'] });
                out.push({ tag: 'substitute-expendable', give: next, get, extraTags: ['substitute-expendable'] });
              }
            }
            for (const r of get) {
              const cheaper = allowedB.filter(a => a.type === 'player' && r.type === 'player' && a.pos === r.pos && assetKey(a) !== assetKey(r) && valueOf(a) > 0 && valueOf(a) <= valueOf(r) * 0.9 && (!r.ppgKnown || !a.ppgKnown || a.ppg >= r.ppg * 0.72)).sort((x, y) => valueOf(x) - valueOf(y) || keySort(x, y)).slice(0, 2);
              for (const sub of cheaper) {
                const next = get.map(x => assetKey(x) === assetKey(r) ? sub : x);
                out.push({ tag: 'lower-cost', give, get: next, extraTags: ['lower-cost', 'comparable-cheaper'] });
                out.push({ tag: 'comparable-cheaper', give, get: next, extraTags: ['comparable-cheaper'] });
              }
              const subPick = r.type === 'player' ? allowedB.find(pk => pk.type === 'pick' && pk.valueKnown && pk.value > 0 && pk.value <= valueOf(r) * 0.85 && pk.value >= valueOf(r) * 0.35) : null;
              if (subPick) out.push({ tag: 'lower-cost', give, get: get.map(x => assetKey(x) === assetKey(r) ? subPick : x), extraTags: ['lower-cost'] });
            }
            for (const g of give) {
              if (g.type === 'player' && starterIds.has(String(g.id))) {
                const bench = allowedA.filter(a => a.type === 'player' && !starterIds.has(String(a.id)) && assetKey(a) !== assetKey(g) && valueOf(a) >= valueOf(g) * 0.5 && valueOf(a) <= valueOf(g) * 1.15).sort((x, y) => valueOf(y) - valueOf(x) || keySort(x, y)).slice(0, 2);
                for (const sub of bench) out.push({ tag: 'substitute-expendable', give: give.map(x => assetKey(x) === assetKey(g) ? sub : x), get, extraTags: ['substitute-expendable'] });
              }
              if (g.type === 'pick') {
                const players = allowedA.filter(a => a.type === 'player' && assetKey(a) !== assetKey(g) && valueOf(a) >= valueOf(g) * 0.5 && valueOf(a) <= valueOf(g) * 1.2).sort((x, y) => valueOf(x) - valueOf(y) || keySort(x, y)).slice(0, 2);
                for (const sub of players) out.push({ tag: 'retain-picks', give: give.map(x => assetKey(x) === assetKey(g) ? sub : x), get, extraTags: ['retain-picks'] });
              }
              if (g.type === 'player' && !starterIds.has(String(g.id))) {
                const alt = allowedA.find(a => a.type === 'pick' && valueOf(a) >= valueOf(g) * 0.5 && valueOf(a) <= valueOf(g) * 1.2) || allowedA.find(a => a.type === 'player' && a.pos !== g.pos && beforeMy.surpluses.includes(a.pos) && valueOf(a) >= valueOf(g) * 0.5 && valueOf(a) <= valueOf(g) * 1.2);
                if (alt) out.push({ tag: 'protect-depth', give: give.map(x => assetKey(x) === assetKey(g) ? alt : x), get, extraTags: ['protect-depth'] });
              }
            }
          }
          return expand(out);
        }

        function completeCandidates() {
          const out = [];
          const aPool = [...allowedA].sort(keySort), bPool = targetConstrained ? allowedBForPackages.slice().sort(keySort) : [...allowedB].sort(keySort);
          for (let gs = 1; gs <= Math.min(wantMax, aPool.length); gs++) for (const g of combos(aPool, gs)) {
            for (let rs = 1; rs <= Math.min(wantMax, bPool.length); rs++) for (const r of combos(bPool, rs)) out.push({ tag: exhaustive ? 'exhaustive' : 'small-pool-complete', give: g.slice(), get: r.slice(), extraTags: exhaustive ? ['exhaustive'] : ['small-pool-complete'] });
          }
          return expand(out);
        }

        let singleRowsCache = null;
        function singleRows() {
          if (singleRowsCache) return singleRowsCache;
          const bPool = targetConstrained ? allowedBForPackages : allowedB;
          const rows = [];
          for (const g of allowedA) for (const r of bPool) {
            if (g.type === 'player' && r.type === 'player' && g.id === r.id) continue;
            rows.push({ give: [g], get: [r], score: proxyPairScore([g], [r]), key: proxyKey([g], [r]) });
          }
          rows.sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
          singleRowsCache = rows;
          return rows;
        }
        function singleLimit() {
          const product = singleRows().length;
          /* Leave room for adaptive beam expansion in the fast preset while
             keeping the complete single-asset matrix in balanced/thorough and
             every small/complete enumeration path. */
          return product <= 96 && maxEvaluations >= 180 ? product : Math.min(product, Math.max(36, Math.round(maxEvaluations * 0.45)));
        }
        function singleMatrix(firstOnly = false) {
          const rows = singleRows();
          const limit = singleLimit();
          /* The 24-pair seed slice runs first in every bounded preset. The rest of
             the single matrix then follows, so balanced/thorough keep every fast
             seed result while extending coverage instead of crowding out seed
             beam parents with later high-proxy singles. */
          const seedCount = Math.min(24, limit);
          const slice = firstOnly ? rows.slice(0, seedCount) : rows.slice(seedCount, limit);
          return expand(slice.map(x => ({ tag: 'single-piece', give: x.give, get: x.get, extraTags: ['lower-cost'] })));
        }

        function targetedCandidates() {
          const out = [];
          const requested = B.assets.filter(isTargetAsset).sort((a, b) => valueOf(b) - valueOf(a) || keySort(a, b));
          for (const t of requested.slice(0, 8)) {
            const maxK = Math.min(wantMax, expendableA.length);
            for (let k = 1; k <= maxK; k++) for (const c of closest(expendableA, k, valueOf(t) * 0.95, 3)) if (c.total >= valueOf(t) * 0.4) out.push({ tag: 'target-player', give: c.combo, get: [t], extraTags: ['target-player'] });
          }
          const targets = theirPlayersAll.slice(0, 10);
          const starterQualityAt = pos => beforeMy.positions[pos] && isNum(beforeMy.positions[pos].starterQuality) ? beforeMy.positions[pos].starterQuality : null;
          for (const t of targets.slice(0, 8)) {
            const current = starterQualityAt(t.pos);
            const isUpgrade = needs.includes(t.pos) || (t.ppgKnown && (current == null || t.ppg > current + 0.5));
            if (!isUpgrade) continue;
            for (const k of [2, 3]) {
              if (expendableA.length < k || k > wantMax) continue;
              for (const c of closest(expendableA, k, valueOf(t) * 0.92, 2)) if (c.total >= valueOf(t) * 0.55) out.push({ tag: 'consolidate-depth', give: c.combo, get: [t], extraTags: ['consolidate-depth'] });
            }
          }
          for (const t of targets.slice(0, 7)) {
            for (let k = 1; k <= Math.min(wantMax, expendableA.length); k++) for (const c of closest(expendableA, k, valueOf(t) * 0.92, 2)) if (c.total >= valueOf(t) * 0.55) out.push({ tag: k === 1 ? 'single-upgrade' : 'consolidate-depth', give: c.combo, get: [t], extraTags: [k === 1 ? 'single-upgrade' : 'consolidate-depth'] });
            const cheaper = allowedB.filter(a => a.type === 'player' && a.pos === t.pos && assetKey(a) !== assetKey(t) && valueOf(a) > 0 && valueOf(a) <= valueOf(t) * 0.85 && (!t.ppgKnown || !a.ppgKnown || a.ppg >= t.ppg * 0.7)).sort((x, y) => valueOf(y) - valueOf(x) || keySort(x, y)).slice(0, 2);
            for (const alt of cheaper) {
              for (const c of closest(expendableA, 1, valueOf(alt) * 0.9, 1)) if (c.total >= valueOf(alt) * 0.55) out.push({ tag: 'comparable-cheaper', give: c.combo, get: [alt], extraTags: ['comparable-cheaper'] });
              if (expendableA.length >= 2 && wantMax >= 2) for (const c of closest(expendableA, 2, valueOf(alt) * 0.9, 1)) if (c.total >= valueOf(alt) * 0.55) out.push({ tag: 'lower-cost', give: c.combo, get: [alt], extraTags: ['lower-cost'] });
            }
            const playersOnly = allowedA.filter(a => a.type === 'player' && assetKey(a) !== assetKey(t));
            for (const c of closest(playersOnly.slice(0, 10), 1, valueOf(t) * 0.9, 1)) if (c.total >= valueOf(t) * 0.55) out.push({ tag: 'retain-picks', give: c.combo, get: [t], extraTags: ['retain-picks'] });
            if (!A.picks.length) { const firstPlayer = allowedA.find(a => a.type === 'player'); if (firstPlayer) out.push({ tag: 'retain-picks', give: [firstPlayer], get: [t], extraTags: ['retain-picks'] }); }
          }
          if (needs.length >= 2) {
            const first = theirPlayersAll.filter(p => p.pos === needs[0]).slice(0, 2), second = theirPlayersAll.filter(p => p.pos === needs[1]).slice(0, 2);
            for (const a of first) for (const b of second) {
              const target = valueOf(a) + valueOf(b);
              for (let k = 1; k <= Math.min(2, wantMax, expendableA.length); k++) for (const c of closest(expendableA, k, target * 0.92, 2)) if (c.total >= target * 0.55) out.push({ tag: 'multi-need', give: c.combo, get: [a, b], extraTags: ['multi-need'] });
            }
          }
          return expand(out);
        }

        function categoryCandidates() {
          const out = [];
          const myVets = allowedA.filter(a => a.type === 'player' && a.ageKnown && (isDepreciatingAsset(a) || (CLIFF[a.pos] != null && a.age >= CLIFF[a.pos] - 2))).sort((a, b) => b.age - a.age || valueOf(b) - valueOf(a) || keySort(a, b)).slice(0, 5);
          const theirFuture = [...theirPicks, ...theirPlayersAll.filter(p => p.ageKnown && p.age <= 24).sort((a, b) => valueOf(b) - valueOf(a) || keySort(a, b))].slice(0, 8);
          for (const v of myVets) {
            for (const c of closest(theirFuture, 1, valueOf(v) * 0.85, 2)) out.push({ tag: 'vet-to-capital', give: [v], get: c.combo, extraTags: ['vet-to-capital', 'sell-depreciating'] });
            if (theirFuture.length >= 2 && wantMax >= 2) for (const c of closest(theirFuture, 2, valueOf(v) * 0.95, 1)) out.push({ tag: 'vet-to-capital', give: [v], get: c.combo, extraTags: ['vet-to-capital', 'sell-depreciating'] });
          }
          const undervalued = allowedB.filter(a => isUndervaluedAsset(a, medians)).sort((a, b) => valueOf(b) - valueOf(a) || keySort(a, b)).slice(0, 5);
          for (const u of undervalued) for (let k = 1; k <= Math.min(2, wantMax, expendableA.length); k++) for (const c of closest(expendableA, k, valueOf(u) * 0.9, 1)) if (c.total >= valueOf(u) * 0.55) out.push({ tag: 'acquire-undervalued', give: c.combo, get: [u], extraTags: ['acquire-undervalued'] });
          const genericGets = [...theirPlayersAll.slice(0, 8), ...theirPicks.slice(0, 4)];
          for (const g of expendableA.slice(0, 8)) for (const r of genericGets) {
            const ratio = valueOf(g) / Math.max(1, valueOf(r));
            if (ratio >= 0.45 && ratio <= 1.65) out.push({ tag: 'single-piece', give: [g], get: [r], extraTags: ['lower-cost'] });
          }
          for (const r of genericGets.slice(0, 8)) {
            if (expendableA.length >= 2 && wantMax >= 2) for (const c of closest(expendableA, 2, valueOf(r) * 0.92, 1)) if (c.total >= valueOf(r) * 0.5) out.push({ tag: 'consolidate-depth', give: c.combo, get: [r], extraTags: ['consolidate-depth'] });
            if (expendableA.length >= 2 && wantMax >= 2) { const pair = expendableA.slice(0, 2); if (valueOf(pair[0]) + valueOf(pair[1]) >= valueOf(r) * 0.45) out.push({ tag: 'two-for-one', give: pair, get: [r], extraTags: ['consolidate-depth'] }); }
          }
          return expand(out);
        }

        function bundleFeatures(list) {
          const value = sum(list.map(valueOf));
          const players = list.filter(a => a.type === 'player');
          const picks = list.filter(a => a.type === 'pick');
          return { value, players, picks };
        }
        function bundleSideScore(list, outgoing) {
          // Rank bundles on the outgoing side by low cost / bench usefulness, and on the incoming side by need, youth and pick value.
          let s = 0;
          for (const a of list) {
            const p = incomingAssetProxy(a);
            s += outgoing ? -p + (a.type === 'pick' ? 0.02 : 0) - (a.type === 'player' && starterIds.has(String(a.id)) ? 0.15 : 0) : p;
          }
          return s;
        }
        function pairPortfolio() {
          const shapeBuckets = new Map();
          const addPair = (g, r) => {
            if (targetConstrained && !r.some(isTargetAsset)) return;
            const shape = g.length + 'v' + r.length;
            if (!shapeBuckets.has(shape)) shapeBuckets.set(shape, []);
            shapeBuckets.get(shape).push({ give: g, get: r, score: proxyPairScore(g, r), key: proxyKey(g, r) });
          };
          const fullEnumerationFits = allowedA.length <= 10 && allowedB.length <= 10 && poolSpace <= 4000;
          if (fullEnumerationFits) {
            const aPool = [...allowedA].sort(keySort), bPool = targetConstrained ? allowedBForPackages.slice().sort(keySort) : [...allowedB].sort(keySort);
            for (let gs = 1; gs <= Math.min(wantMax, aPool.length); gs++) for (const g of combos(aPool, gs)) {
              for (let rs = 1; rs <= Math.min(wantMax, bPool.length); rs++) for (const r of combos(bPool, rs)) {
                if (gs === 1 && rs === 1) continue;
                addPair(g.slice(), r.slice());
              }
            }
          } else {
            const topA = [...allowedA].sort((a, b) => bundleSideScore([a], true) - bundleSideScore([b], true) || keySort(a, b)).slice(0, 10);
            const topB = [...allowedBForPackages].sort((a, b) => bundleSideScore([a], false) - bundleSideScore([b], false) || keySort(a, b)).slice(0, 12);
            const bundlesOf = (pool, outgoing) => {
              const rows = [];
              for (let k = 1; k <= Math.min(wantMax, pool.length); k++) for (const c of combos(pool, k)) rows.push({ combo: c, value: assetValueSum(c), side: bundleSideScore(c, outgoing), key: [...c.map(assetKey)].sort().join('|') });
              rows.sort((a, b) => b.side - a.side || a.key.localeCompare(b.key));
              return rows.slice(0, 70);
            };
            const aB = bundlesOf(topA, true), bB = bundlesOf(topB, false);
            const seenPairs = new Set();
            const sampled = [];
            const addSampled = (aRow, bRow) => {
              if (aRow.combo.length === 1 && bRow.combo.length === 1) return;
              const k = aRow.key + '=>' + bRow.key;
              if (seenPairs.has(k)) return; seenPairs.add(k);
              if (targetConstrained && !bRow.combo.some(isTargetAsset)) return;
              sampled.push({ aRow, bRow, score: proxyPairScore(aRow.combo, bRow.combo), key: k });
            };
            for (const aRow of aB) {
              const target = aRow.value * 0.95;
              const closestB = bB.slice().sort((x, y) => Math.abs(x.value - target) - Math.abs(y.value - target) || x.key.localeCompare(y.key)).slice(0, 5);
              const gainB = bB.slice(0, 5);
              for (const bRow of [...closestB, ...gainB]) addSampled(aRow, bRow);
            }
            sampled.sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
            for (const x of sampled.slice(0, 2400)) addPair(x.aRow.combo, x.bRow.combo);
          }
          const shapes = [...shapeBuckets.keys()].sort();
          for (const shape of shapes) {
            const arr = shapeBuckets.get(shape).sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
            /* Stratified seeds: guarantee every outgoing asset (1vN) or incoming
               asset (Nv1) is represented among the first pairs, and every pair
               signature at least once for 2v2. Then fill by proxy score. This
               prevents one high-proxy shape family or asset from crowding out
               complementary packages before the evaluation budget ends. */
            const seeds = [], rest = [], seenSeed = new Set();
            const giveOneCount = new Map(), getOneCount = new Map(), pairSigSeen = new Set();
            for (const row of arr) {
              const gk = row.give.map(assetKey).join('|'), rk = row.get.map(assetKey).join('|');
              let seed = false;
              if (row.give.length === 1) {
                const n = giveOneCount.get(gk) || 0;
                if (n < 4) { giveOneCount.set(gk, n + 1); seed = true; }
              } else if (row.get.length === 1) {
                const n = getOneCount.get(rk) || 0;
                if (n < 4) { getOneCount.set(rk, n + 1); seed = true; }
              } else {
                const sig = gk + '=>' + rk;
                if (!pairSigSeen.has(gk) && !pairSigSeen.has(rk)) { pairSigSeen.add(gk); pairSigSeen.add(rk); seed = true; }
                else if (!pairSigSeen.has(sig) && pairSigSeen.size < 60) { pairSigSeen.add(sig); seed = true; }
              }
              if (seed && !seenSeed.has(row.key)) { seenSeed.add(row.key); seeds.push(row); }
              else rest.push(row);
            }
            shapeBuckets.set(shape, [...seeds, ...rest]);
          }
          const out = [];
          const shapeWeights = Object.fromEntries(shapes.map(shape => {
            const [g, r] = shape.split('v').map(Number);
            /* Smaller asymmetric shapes carry the majority of frontier endpoints
               in measured fixtures; still sample larger 2v2 combos each cycle. */
            return [shape, (g === 1 && r === 2) || (g === 2 && r === 1) ? 2 : 1];
          }));
          const shapeCursors = new Map(shapes.map(shape => [shape, 0]));
          let added = true;
          while (added) {
            added = false;
            for (const shape of shapes) {
              const arr = shapeBuckets.get(shape);
              let cursor = shapeCursors.get(shape);
              const weight = shapeWeights[shape] || 1;
              for (let q = 0; q < weight && cursor < arr.length; q++) {
                const row = arr[cursor++];
                out.push({ tag: row.give.length === 2 && row.get.length === 1 ? 'consolidate-depth' : 'portfolio-pair', give: row.give, get: row.get, extraTags: [shape === '2v1' ? 'consolidate-depth' : 'portfolio-pair'] });
                added = true;
              }
              shapeCursors.set(shape, cursor);
            }
          }
          return expand(out);
        }

        /* Adaptive beam: expands the best measured packages (and the best candidates
           on each measured component) by adding or swapping one asset at a time. */
        const beamExpanded = new Set();
        let beamParentsUsed = 0;
        function beamCandidates(seedWave = false) {
          /* Receive-add neighborhood is not artificially clipped below the full
             small-partner inventory: an omitted 9th-12th receive option was a
             demonstrated source of higher-budget presets missing fast results.
             The seed wave uses the same widths in every preset so higher budgets
             are a superset of fast work, not a different beam path. */
          const fastWidths = { parents: 3, addB: 12, addA: 5, replaceA: 2, replaceB: 2, cap: 30 };
          const beamWidths = seedWave ? fastWidths
            : maxEvaluations >= 500 ? { parents: 8, addB: 12, addA: 8, replaceA: 3, replaceB: 3, cap: 48 }
              : maxEvaluations >= 180 ? { parents: 6, addB: 12, addA: 6, replaceA: 2, replaceB: 2, cap: 42 }
                : fastWidths;
          const measured = state.candidates.filter(c => c.valid && c.evidenceComplete === true && isNum(c.utility) && c.utility > 0.02);
          if (!measured.length) return [];
          const sortCand = (a, b) => Number(b.utility) - Number(a.utility) || String(a.key || '').localeCompare(String(b.key || ''));
          /* Beam parents are chosen from the measured Pareto frontier first, so a
             high-utility but dominated local optimum cannot crowd out packages that
             lead to a non-dominated recommendation. */
          const probe = computePareto([...measured, { id: '__do-nothing-probe', key: 'do-nothing', valid: true, evidenceComplete: true, utility: 0, objectiveUtility: 0, outcome: { lineupDelta: 0, depthDelta: 0, futureDelta: 0, capitalDelta: 0, youthDelta: 0, marketValueDelta: 0 } }]);
          const frontierIds = new Set(probe.frontier.filter(id => id !== '__do-nothing-probe'));
          const frontierCandidates = measured.filter(c => frontierIds.has(c.id));
          const parents = [];
          const pushed = new Set();
          const pushParent = c => { if (c && !beamExpanded.has(c.key) && !pushed.has(c.key)) { pushed.add(c.key); parents.push(c); } };
          for (const c of [...frontierCandidates].sort(sortCand).slice(0, beamWidths.parents)) pushParent(c);
          for (const c of [...measured].sort(sortCand).slice(0, Math.max(1, Math.ceil(beamWidths.parents / 2)))) pushParent(c);
          for (const comp of ['lineup', 'depth', 'future', 'capital', 'youth', 'depreciation', 'undervalued']) {
            const pool = frontierCandidates.length ? frontierCandidates : measured;
            const topComp = [...pool].filter(c => c.components && isNum(c.components[comp])).sort((a, b) => b.components[comp] - a.components[comp] || sortCand(a, b))[0];
            if (topComp && parents.length < beamWidths.parents + 4) pushParent(topComp);
          }
          const parentQueues = [];
          for (const parent of parents) {
            beamExpanded.add(parent.key); beamParentsUsed++;
            const rawParent = rawAssetsByItem.get(parent);
            const give = rawParent ? rawParent.give : parent.give, get = rawParent ? rawParent.get : parent.get;
            const giveKeys = new Set(give.map(a => a.key)), getKeys = new Set(get.map(a => a.key));
            const local = [];
            const addMoves = (nextGive, nextGet, tag) => {
              if (nextGive.length > wantMax || nextGet.length > wantMax || !nextGive.length || !nextGet.length) return;
              if (constraints.maxTotalAssets != null && nextGive.length + nextGet.length > constraints.maxTotalAssets) return;
              local.push({ tag, give: nextGive, get: nextGet, extraTags: [tag], score: proxyPairScore(nextGive, nextGet), key: proxyKey(nextGive, nextGet), parent: parent.key });
            };
            if (get.length < wantMax) {
              const adds = allowedB.filter(a => !getKeys.has(assetKey(a)) && (!targetConstrained || get.some(isTargetAsset) || isTargetAsset(a)))
                .map(a => ({ a, score: proxyPairScore(give, [...get, a]) })).sort((x, y) => y.score - x.score || assetKey(x.a).localeCompare(assetKey(y.a))).slice(0, beamWidths.addB);
              for (const x of adds) addMoves(give, [...get, x.a], isTargetAsset(x.a) ? 'target-player' : 'beam-add-receive');
            }
            if (give.length < wantMax) {
              const adds = allowedA.filter(a => !giveKeys.has(assetKey(a)))
                .map(a => ({ a, score: proxyPairScore([...give, a], get) })).sort((x, y) => y.score - x.score || assetKey(x.a).localeCompare(assetKey(y.a))).slice(0, beamWidths.addA);
              for (const x of adds) addMoves([...give, x.a], get, 'beam-add-send');
            }
            const replaceGive = [];
            for (const old of give) {
              const alts = allowedA.filter(a => !giveKeys.has(assetKey(a)))
                .map(a => ({ a, score: proxyPairScore(give.map(x => x === old ? a : x), get) })).sort((x, y) => y.score - x.score || assetKey(x.a).localeCompare(assetKey(y.a))).slice(0, beamWidths.replaceA);
              for (const x of alts) replaceGive.push({ old, a: x.a, score: x.score });
            }
            replaceGive.sort((x, y) => y.score - x.score).slice(0, beamWidths.replaceA * Math.max(1, give.length)).forEach(x => addMoves(give.map(a => a === x.old ? x.a : a), get, 'beam-swap-send'));
            const replaceGet = [];
            for (const old of get) {
              const alts = allowedB.filter(a => !getKeys.has(assetKey(a)) && (!targetConstrained || isTargetAsset(a)))
                .map(a => ({ a, score: proxyPairScore(give, get.map(x => x === old ? a : x)) })).sort((x, y) => y.score - x.score || assetKey(x.a).localeCompare(assetKey(y.a))).slice(0, beamWidths.replaceB);
              for (const x of alts) replaceGet.push({ old, a: x.a, score: x.score });
            }
            replaceGet.sort((x, y) => y.score - x.score).slice(0, beamWidths.replaceB * Math.max(1, get.length)).forEach(x => addMoves(give, get.map(a => a === x.old ? x.a : a), 'beam-swap-receive'));
            /* Order each parent's neighborhood with every one-asset receive add
               first (the complementary additions that produce 1v2/2v2 packages),
               then send adds, swaps and remaining moves. Tier-one parents get all
               receive adds evaluated before the shared beam cap is divided. */
            const byScore = (a, b) => b.score - a.score || a.key.localeCompare(b.key);
            const recvMoves = local.filter(m => m.tag === 'beam-add-receive' || m.tag === 'target-player').sort(byScore);
            const sendMoves = local.filter(m => m.tag === 'beam-add-send').sort(byScore);
            const swapMoves = local.filter(m => m.tag === 'beam-swap-send' || m.tag === 'beam-swap-receive').sort(byScore);
            const usedMove = new Set();
            const orderedLocal = [];
            const take = m => { if (m && !usedMove.has(m.key)) { usedMove.add(m.key); orderedLocal.push(m); } };
            recvMoves.forEach(take);
            sendMoves.slice(0, 1).forEach(take);
            swapMoves.slice(0, 1).forEach(take);
            let ri = recvMoves.length, si = 1, wi = 1;
            while (orderedLocal.length < local.length && (si < sendMoves.length || wi < swapMoves.length)) {
              if (si < sendMoves.length) take(sendMoves[si++]);
              if (wi < swapMoves.length) take(swapMoves[wi++]);
            }
            for (const m of [...recvMoves, ...sendMoves, ...swapMoves]) take(m);
            if (orderedLocal.length) parentQueues.push(orderedLocal);
          }
          /* Interleave within priority tiers: the top frontier parents each get
             their full one-asset neighborhood evaluated before lower-priority
             component parents consume the beam cap. Duplicate moves are removed
             before slicing so they do not waste budget slots. */
          const interleaved = [];
          const queuedKeys = new Set();
          const pushMove = m => { if (m && !queuedKeys.has(m.key)) { queuedKeys.add(m.key); interleaved.push(m); } };
          const tier1Count = Math.min(beamWidths.parents, Math.max(1, Math.floor(beamWidths.cap / 7)));
          const tier1 = parentQueues.slice(0, tier1Count);
          const tier2 = parentQueues.slice(tier1Count);
          const tier1Target = Math.min(beamWidths.cap, Math.max(0, tier1.length * 7));
          const addTier = (tier, target) => {
            const maxLen = tier.reduce((m, q) => Math.max(m, q.length), 0);
            for (let i = 0; i < maxLen && interleaved.length < target; i++) for (const q of tier) { if (interleaved.length >= target) break; if (i < q.length) pushMove(q[i]); }
          };
          addTier(tier1, tier1Target);
          if (interleaved.length < beamWidths.cap) addTier(tier2, beamWidths.cap);
          return expand(interleaved.slice(0, beamWidths.cap));
        }

        /* Final dominance audit: generate same-shape one-asset swaps and adds
           around the provisional top measured frontier packages. It protects the
           recommendation from locally Pareto-efficient packages that a nearby,
           cheaper or more balanced package dominates. */
        function auditCandidates(waveIndex) {
          const waveLimit = Math.max(1, Math.ceil(auditReserve / 2));
          const measured = state.candidates.filter(c => c.valid && c.evidenceComplete === true && isNum(c.utility) && c.utility > 0.02 && c.outcome && !c.outcomeVectorMissing);
          if (!measured.length) return [];
          const probe = computePareto([...measured, { id: '__audit-do-nothing', key: 'do-nothing', valid: true, evidenceComplete: true, utility: 0, objectiveUtility: 0, outcome: { lineupDelta: 0, depthDelta: 0, futureDelta: 0, capitalDelta: 0, youthDelta: 0, marketValueDelta: 0 } }]);
          const frontierIds = new Set(probe.frontier.filter(id => id !== '__audit-do-nothing'));
          const rank = c => Number(c.utility) - (c.partner && c.partner.damagesPartner ? 0.05 : 0);
          /* Wave 2 re-audits the current top's next-best unevaluated neighbors
             instead of moving to a different package. The first wave may not have
             reached a dominating swap; evaluatedKeys dedupe makes regeneration
             advance through the neighborhood deterministically. If wave 1 found a
             dominator, the former top is no longer on the frontier and wave 2
             naturally audits the new top. */
          const tops = measured.filter(c => frontierIds.has(c.id)).sort((a, b) => rank(b) - rank(a) || String(a.key || '').localeCompare(String(b.key || '')) || a.id.localeCompare(b.id)).slice(0, 1);
          if (!tops.length) return [];
          const out = [];
          const seenNeighbor = new Set();
          const addNeighbor = (give, get, kindRank, closeness) => {
            if (!give.length || !get.length || give.length > wantMax || get.length > wantMax) return;
            if (targetConstrained && !get.some(isTargetAsset)) return;
            const pk = proxyKey(give, get);
            if (evaluatedKeys.has(pk) || seenNeighbor.has(pk)) return;
            seenNeighbor.add(pk);
            out.push({ tag: 'dominance-audit', give: give.slice(), get: get.slice(), extraTags: [['audit-receive-swap', 'audit-send-swap', 'audit-receive-add', 'audit-send-add'][kindRank] || 'dominance-audit'], kindRank, closeness, score: proxyPairScore(give, get), key: pk });
          };
          tops.forEach(top => {
            const rawTop = rawAssetsByItem.get(top);
            if (!rawTop) return;
            const give = rawTop.give, get = rawTop.get;
            const giveKeys = new Set(give.map(assetKey)), getKeys = new Set(get.map(assetKey));
            /* Closest-value receive swaps first: swapping an incoming asset for a
               similarly priced alternative is the cheapest way to find a package
               that dominates the provisional choice on the measured outcomes. */
            for (const old of get) {
              for (const alt of allowedB) {
                const k = assetKey(alt);
                if (getKeys.has(k) || (targetConstrained && !get.some(x => x !== old && isTargetAsset(x)) && !isTargetAsset(alt))) continue;
                const delta = valueOf(alt) - valueOf(old);
                addNeighbor(give, get.map(x => x === old ? alt : x), 0, delta >= 0 ? delta : 100000 + (-delta));
              }
            }
            for (const old of give) {
              for (const alt of allowedA) {
                const k = assetKey(alt);
                if (giveKeys.has(k)) continue;
                const delta = valueOf(alt) - valueOf(old);
                addNeighbor(give.map(x => x === old ? alt : x), get, 1, delta >= 0 ? delta : 100000 + (-delta));
              }
            }
            if (get.length < wantMax) {
              const adds = allowedB.filter(a => !getKeys.has(assetKey(a)) && (!targetConstrained || get.some(isTargetAsset) || isTargetAsset(a)))
                .map(a => ({ a, score: proxyPairScore(give, [...get, a]) })).sort((x, y) => y.score - x.score || assetKey(x.a).localeCompare(assetKey(y.a))).slice(0, 8);
              for (const x of adds) addNeighbor(give, [...get, x.a], 2, -x.score);
            }
            if (give.length < wantMax) {
              const adds = allowedA.filter(a => !giveKeys.has(assetKey(a)))
                .map(a => ({ a, score: proxyPairScore([...give, a], get) })).sort((x, y) => y.score - x.score || assetKey(x.a).localeCompare(assetKey(y.a))).slice(0, 4);
              for (const x of adds) addNeighbor([...give, x.a], get, 3, -x.score);
            }
          });
          out.sort((a, b) => a.kindRank - b.kindRank || b.score - a.score || a.closeness - b.closeness || a.key.localeCompare(b.key));
          /* Reserve most of each audit wave for receive/send swaps, while still
             sampling adds. Receive swaps alone once consumed an entire wave and
             missed a send swap dominator on a 12x12 fixture; balanced quotas plus
             a second wave on the same top also reach the 6th-closest receive swap
             dominator seen on an 8x8 acquire_undervalued fixture. Within each
             kind, higher proxy quality comes first (closest value breaks ties). */
          const kindQueues = [0, 1, 2, 3].map(k => out.filter(x => x.kindRank === k));
          const interleaved = [];
          const addChoice = waveIndex % 2 === 0 ? 2 : 3;
          const quota = waveLimit >= 8
            ? { 0: 6, 1: 3, [addChoice]: 1 }
            : { 0: 3, 1: 2, [addChoice]: 1 };
          const cursor = [0, 0, 0, 0];
          const takeKind = k => { const q = kindQueues[k]; if (q && cursor[k] < q.length) { interleaved.push(q[cursor[k]++]); return true; } return false; };
          for (const k of [0, 1, 2, 3]) {
            const want = quota[k] || 0;
            for (let n = 0; n < want && interleaved.length < waveLimit; n++) takeKind(Number(k));
          }
          /* Fill any unused quota from remaining queues in priority order. */
          for (const k of [0, 1, 2, 3]) {
            while (interleaved.length < waveLimit && takeKind(k)) { /* fill */ }
          }
          /* Return raw audit items directly: a stage that was cut mid-array may
             have marked unevaluated neighbors as generated, and those still
             deserve evaluation by the audit. */
          return interleaved.map(x => ({ tag: x.tag, give: x.give, get: x.get, extraTags: x.extraTags, key: x.key }));
        }

        const stageDefs = [];
        stageDefs.push(() => proposedCandidates());
        if (completeMode) {
          stageDefs.push(() => completeCandidates());
        } else {
          /* Fast search runs a 24-pair seed slice, one beam wave, then the rest
             of the single matrix. Balanced/thorough evaluate the full single
             matrix first. The ordering is deterministic and identical between
             synchronous and incremental jobs. */
          stageDefs.push(() => singleMatrix(true));
          stageDefs.push(() => beamCandidates(true));
          stageDefs.push(() => singleMatrix(false));
          if (!fastSeedSplit) stageDefs.push(() => beamCandidates(false));
          stageDefs.push(() => targetedCandidates());
          stageDefs.push(() => pairPortfolio());
          stageDefs.push(() => beamCandidates());
          stageDefs.push(() => categoryCandidates());
          stageDefs.push(() => pairPortfolio());
          stageDefs.push(() => beamCandidates());
          if (auditReserve > 0) { stageDefs.push(() => auditCandidates(0)); stageDefs.push(() => auditCandidates(1)); }
        }
        const auditBlockStart = auditReserve > 0 ? stageDefs.length - 2 : -1;
        let stageIndex = 0, current = null, currentIndex = 0, currentIsAudit = false;
        return {
          next() {
            while (true) {
              /* Stop optional main stages at the reserved budget even mid-stage,
                 so both dominance-audit waves always run on bounded searches.
                 Complete enumeration never jumps because auditBlockStart is -1. */
              if (auditBlockStart >= 0 && state.evaluations >= mainEvaluationBudget && !currentIsAudit && stageIndex < auditBlockStart) {
                current = null; currentIndex = 0;
                stageIndex = auditBlockStart;
                truncated = true;
                truncationReason = truncationReason || 'max-evaluations';
              }
              if (current && currentIndex < current.length) return current[currentIndex++];
              current = null; currentIndex = 0;
              if (stageIndex >= stageDefs.length) return null;
              currentIsAudit = stageIndex >= auditBlockStart && auditBlockStart >= 0;
              current = stageDefs[stageIndex]();
              stageIndex++;
              if (!current || !current.length) continue;
            }
          }
        };
      }

      const source = createSource();
      function pruneReason(c) {
        if (constraints.maxTotalAssets != null && c.give.length + c.get.length > constraints.maxTotalAssets) return 'max-total-assets';
        if (c.give.some(a => isProtectedAsset(a, constraints))) return 'protected-asset';
        if (targetConstrained) {
          const incomingPlayers = c.get.filter(a => a.type === 'player');
          const keyHit = constraints.targetPlayerKeys.length && incomingPlayers.some(a => assetInKeyList(a, constraints.targetPlayerKeys));
          const posHit = constraints.targetPositions.length && incomingPlayers.some(a => constraints.targetPositions.includes(a.pos));
          if (!keyHit && !posHit) return 'target-not-included';
        }
        if (constraints.requireKnownValuations && [...c.give, ...c.get].some(a => !a.valueKnown || !isNum(a.value))) return 'unpriced-trade-asset';
        return null;
      }
      function evaluateRaw(raw) {
        state.generated++;
        evaluatedKeys.add(raw.key);
        const pr = pruneReason(raw);
        if (pr) { state.pruned++; return 'pruned'; }
        const res = evaluateOptimizerCandidate(prepared, A, B, raw.give, raw.get, ctx);
        state.evaluations++;
        state.phaseCounts[raw.tag] = (state.phaseCounts[raw.tag] || 0) + 1;
        if (!res.valid) {
          state.invalidCount++;
          if (res.errors.some(e => ['incomplete-evidence', 'unpriced-trade-asset', 'incomplete-partner-evidence'].includes(e.code))) state.evidenceBlocked++;
          if (state.invalidSamples.length < 25) state.invalidSamples.push({ tag: raw.tag, errors: res.errors });
          return 'invalid';
        }
        const item = { id: 'c' + (state.candidates.length + 1), key: raw.key, ...res, tags: tagsFor(raw.give, raw.get, [raw.tag, ...(raw.extraTags || [])], res) };
        item.utility = item.objectiveUtility;
        item.acceptanceAssumption = false;
        item.improvesOverDoNothing = isNum(item.utility) && item.utility > 0.02;
        /* Keep full normalized assets in a WeakMap for beam/search expansion;
           public give/get stay compact briefs and candidate object shapes stay stable.
           Using the briefs for expansion dropped pick tier/opportunity evidence. */
        rawAssetsByItem.set(item, { give: raw.give, get: raw.get });
        state.candidates.push(item);
        return 'evaluated';
      }
      function pullNext() {
        if (done) return 'done';
        let pulled = 0;
        while (pulled < 2500) {
          if (state.evaluations >= maxEvaluations) {
            const nxt = source.next();
            if (!nxt) { sourceDone = true; return 'done'; }
            truncated = true; truncationReason = truncationReason || 'max-evaluations'; return 'budget';
          }
          if (startedAt != null && (clock() - startedAt) >= deadlineMs) {
            truncated = true; truncationReason = truncationReason || 'deadline'; return 'budget';
          }
          const raw = source.next();
          if (!raw) { sourceDone = true; return 'done'; }
          pulled++;
          /* A candidate generator stage can build and sort a neighborhood before
             returning its first item. Re-check the deadline after generation so a
             stage that starts past the deadline does not evaluate an extra package. */
          if (startedAt != null && (clock() - startedAt) >= deadlineMs) {
            truncated = true; truncationReason = truncationReason || 'deadline'; return 'budget';
          }
          const status = evaluateRaw(raw);
          if (status === 'evaluated') return 'evaluated';
        }
        return 'pruned';
      }
      function start() { if (startedAt == null) startedAt = clock(); }
      function markDoneFrom(status) { if (status === 'budget' || status === 'done') done = true; }
      function step(stepOptions = {}) {
        start();
        if (done) return { done: true, cancelled, evaluations: state.evaluations, validCandidates: state.candidates.filter(c => c.evidenceComplete === true && c.utility != null).length, elapsedMs: elapsedMs(), truncated, truncationReason };
        if (cancelled) { done = true; return { done: true, cancelled: true, evaluations: state.evaluations, validCandidates: state.candidates.length, elapsedMs: elapsedMs(), truncated, truncationReason }; }
        const maxMs = isNum(stepOptions.maxMs) ? stepOptions.maxMs : (isNum(stepOptions) ? stepOptions : 8);
        const maxStepEvals = Number.isInteger(stepOptions.maxEvaluations) && stepOptions.maxEvaluations > 0 ? stepOptions.maxEvaluations : 10;
        const stepStart = clock();
        let stepEvals = 0, res = 'pruned';
        while (!done && !cancelled && stepEvals < maxStepEvals && (clock() - stepStart) < maxMs) {
          res = pullNext();
          if (res === 'evaluated') stepEvals++;
          else if (res === 'budget' || res === 'done') { done = true; break; }
          else if ((clock() - stepStart) >= maxMs) break;
        }
        if (sourceDone && !done) done = true;
        return { done, cancelled, evaluations: state.evaluations, validCandidates: state.candidates.filter(c => c.evidenceComplete === true && c.utility != null).length, generated: state.generated, pruned: state.pruned, elapsedMs: elapsedMs(), truncated, truncationReason, searchComplete: !cancelled && !truncated && (exhaustive || smallPoolEligible) && sourceDone };

      }
      function runAll() {
        start();
        while (!done && !cancelled) { const r = pullNext(); if (r === 'budget' || r === 'done') break; }
        done = true;
        return finalize();
      }
      function cancel() { cancelled = true; done = true; return { cancelled: true, evaluations: state.evaluations }; }

      function finalize() {
        const allValidCandidates = state.candidates.filter(c => c.valid);
        const validCandidates = allValidCandidates.filter(c => c.evidenceComplete === true && c.utility != null && isNum(c.objectiveUtility));
        const doNothingTemp = { id: 'do-nothing', key: 'do-nothing', valid: true, evidenceComplete: true, utility: 0, objectiveUtility: 0, outcome: { lineupDelta: 0, depthDelta: 0, futureDelta: 0, capitalDelta: 0, youthDelta: 0, marketValueDelta: 0 } };
        /* Vault 5.0 Pareto ordering fix: the unrestricted diagnostic frontier is
           computed over every measured valid package before recommendation-mode
           eligibility or hard guardrails. Recommendations later use the separate
           feasible frontier computed only over eligible, safety-passing packages. */
        const paretoAll = computePareto([...validCandidates, doNothingTemp]);
        const doNothingDominated = paretoAll.dominated.includes('do-nothing');
        for (const c of validCandidates) {
          c.diagnosticParetoEfficient = c.paretoEfficient === true;
          c.diagnosticDominatedBy = (c.dominatedBy || []).slice();
          c.diagnosticParetoScope = 'unrestricted-diagnostic';
        }
        const doNothing = summaryDoNothing(beforeMy); doNothing.paretoEfficient = !doNothingDominated;
        const candidateById = new Map([...validCandidates, doNothingTemp].map(c => [c.id, c]));
        const keyOfId = id => (candidateById.get(id) && candidateById.get(id).key) || (id === 'do-nothing' ? 'do-nothing' : null);
        for (const c of validCandidates) c.diagnosticDominatedByKeys = (c.diagnosticDominatedBy || []).map(keyOfId).filter(Boolean);
        const diagnosticPareto = { scope: 'unrestricted-diagnostic', frontier: paretoAll.frontier.filter(id => id !== 'do-nothing'), dominated: paretoAll.dominated.filter(id => id !== 'do-nothing'), frontierKeys: paretoAll.frontier.map(keyOfId), dominatedKeys: paretoAll.dominated.map(keyOfId), frontierCount: paretoAll.frontier.filter(id => id !== 'do-nothing').length, dominatedCount: paretoAll.dominated.filter(id => id !== 'do-nothing').length, doNothingParetoEfficient: !doNothingDominated, dimensions: paretoAll.dimensions, includesDoNothing: true };
        const proposedCandidate = allValidCandidates.find(c => c.tags.includes('proposed')) || null;
        if (proposedCandidate) proposedRecord = proposedCandidate;
        else if (proposedIn && !proposedRecord) proposedRecord = { id: 'proposed', valid: false, errors: [{ code: 'invalid-proposed', message: 'Proposed package is invalid, violates an explicit constraint, or cannot be measured on complete evidence.' }], tags: ['proposed'], acceptanceAssumption: false };
        const hardGuardrail = c => !!(c && ((c.guardrails && c.guardrails.length) || c.coveragePreserved === false || (c.loss && c.loss.vulnerable)));
        const partnerSafe = c => !!(c && c.partner && !c.partner.damagesPartner);
        /* Eligibility is computed before any recommendation frontier so a package
           rejected by the selected mode cannot dominate or remove a feasible one. */
        for (const c of allValidCandidates) c.recommendationEligibility = (c.decision && c.decision.recommendationEligibility) || modeEligibilityFor(c, modeId);
        const feasibilityOk = c => !!(c && c.recommendationEligibility && c.recommendationEligibility.eligible === true && !hardGuardrail(c));
        const feasiblePool = validCandidates.filter(feasibilityOk);
        const paretoFeasible = computePareto([...feasiblePool, doNothingTemp]);
        const feasibleIds = new Set(feasiblePool.map(c => c.id));
        for (const c of validCandidates) {
          if (feasibleIds.has(c.id)) {
            c.paretoScope = 'feasible-recommendation';
            c.recommendationParetoExcluded = null;
          } else {
            c.paretoEfficient = false;
            c.dominatedBy = [];
            c.paretoScope = 'excluded-from-feasible-frontier';
            c.recommendationParetoExcluded = !(c.recommendationEligibility && c.recommendationEligibility.eligible === true) ? 'recommendation-mode-ineligible' : 'hard-guardrail';
          }
        }
        const feasibleDoNothingDominated = paretoFeasible.dominated.includes('do-nothing');
        const feasibleFrontierIds = paretoFeasible.frontier.filter(id => id !== 'do-nothing');
        const feasibleDominatedIds = paretoFeasible.dominated.filter(id => id !== 'do-nothing');
        const feasiblePareto = { scope: 'feasible-recommendation', mode: modeId, recommendationPolicyVersion: RECOMMENDATION_POLICY_VERSION, criteria: 'complete manager evidence, measured objective utility, recommendation-mode eligibility, no hard guardrail, compared with do-nothing', frontier: feasibleFrontierIds, dominated: feasibleDominatedIds, frontierKeys: feasibleFrontierIds.map(keyOfId).filter(Boolean), dominatedKeys: feasibleDominatedIds.map(keyOfId).filter(Boolean), frontierCount: feasibleFrontierIds.length, dominatedCount: feasibleDominatedIds.length, doNothingParetoEfficient: !feasibleDoNothingDominated, dimensions: paretoFeasible.dimensions, includesDoNothing: true };
        doNothing.pareto = { ...diagnosticPareto, feasible: feasiblePareto };
        doNothing.recommendationParetoEfficient = !feasibleDoNothingDominated;
        const rescuedFromDiagnosticDomination = feasiblePool.filter(c => c.paretoEfficient === true && c.diagnosticParetoEfficient !== true).length;
        for (const c of allValidCandidates) c.improvesOverDoNothing = validCandidates.includes(c) && isNum(c.utility) && c.utility > 0.02 && !(c.diagnosticDominatedBy || []).includes('do-nothing');
        /* Measured objective utility is the primary ranking. Partner damage is a
           disclosed two-sided classification, not an arbitrary one-point penalty
           that could lift a much weaker package above a stronger measured one. */
        const partnerTiebreak = c => (c.partner && c.partner.damagesPartner ? 0.05 : 0);
        const scoreSort = (a, b) => (Number(b.utility) - partnerTiebreak(b)) - (Number(a.utility) - partnerTiebreak(a)) || String(a.key || '').localeCompare(String(b.key || '')) || a.id.localeCompare(b.id);
        const ranked = [...validCandidates].sort(scoreSort);
        const measuredAndNonDominatedDiagnostic = c => !!(c && c.evidenceComplete === true && isNum(c.utility) && c.utility > 0.02 && c.diagnosticParetoEfficient === true && !(c.diagnosticDominatedBy && c.diagnosticDominatedBy.length));
        const measuredAndNonDominated = c => !!(c && c.evidenceComplete === true && isNum(c.utility) && c.utility > 0.02 && c.paretoEfficient === true && !(c.dominatedBy && c.dominatedBy.length));
        /* Diagnostic set for mode-exclusion reporting (unrestricted, pre-eligibility). */
        const diagnosticRecommendable = ranked.filter(c => measuredAndNonDominatedDiagnostic(c) && !hardGuardrail(c));
        /* Feasible recommendations: mode-eligible, on the feasible frontier, safety-passing. */
        const eligible = ranked.filter(c => measuredAndNonDominated(c) && !hardGuardrail(c) && c.recommendationEligibility && c.recommendationEligibility.eligible === true);
        const excludedReasons = {};
        for (const c of diagnosticRecommendable) if (!(c.recommendationEligibility && c.recommendationEligibility.eligible === true)) for (const r of (c.recommendationEligibility && c.recommendationEligibility.reasons) || ['not-eligible']) excludedReasons[r] = (excludedReasons[r] || 0) + 1;
        const modeEligibilityExcludedCount = diagnosticRecommendable.filter(c => !(c.recommendationEligibility && c.recommendationEligibility.eligible === true)).length;
        const bestRecommended = cancelled ? null : eligible[0] || null;
        const alternatives = cancelled ? [] : eligible.slice(0, 15);
        const modeFilter = { mode: modeId, modeLabel: modeInfo.label, recommendationPolicyVersion: RECOMMENDATION_POLICY_VERSION, baseRecommendable: diagnosticRecommendable.length, eligibleRecommendable: eligible.length, excludedRecommendable: modeEligibilityExcludedCount, excludedReasonCounts: excludedReasons, diagnosticFrontierCount: diagnosticPareto.frontierCount, feasibleFrontierCount: feasiblePareto.frontierCount, feasiblePoolCandidates: feasiblePool.length, modeEligibleCandidates: validCandidates.filter(c => c.recommendationEligibility && c.recommendationEligibility.eligible === true).length, feasibleFrontierRescuedFromDiagnosticDomination: rescuedFromDiagnosticDomination };
        const sensitivity = optimizerWeightSensitivity(objective, eligible, bestRecommended, objectivePolicy);
        const o = bestRecommended ? bestRecommended.outcome : null;
        const runtimeMs = startedAt == null ? 0 : Math.max(0, clock() - startedAt);
        const searchComplete = !cancelled && !truncated && (exhaustive || smallPoolEligible) && sourceDone;
        const hasExplicitConstraint = !!(constraints.protectPlayerKeys.length || constraints.protectPickYears.length || constraints.protectPickRounds.length || constraints.protectPickKeys.length || constraints.targetPlayerKeys.length || constraints.targetPositions.length || constraints.maxTotalAssets != null || constraints.preserveDepth || constraints.minLineupImprovement != null || constraints.maxMarketValueSacrifice != null);
        const noSuitableOpportunity = !cancelled && !bestRecommended && diagnosticRecommendable.length > 0 && eligible.length === 0;
        const excludedSummary = Object.entries(excludedReasons).map(([k, v]) => `${k} (${v})`).join(', ');
        let doNothingReason;
        if (cancelled) doNothingReason = 'Search was cancelled before completion; no recommendation is made from partial search results.';
        else if (validCandidates.length === 0 && state.evidenceBlocked > 0) doNothingReason = 'No package could be measured on a complete evidence basis, so no unknown improvement is ranked as a recommendation.';
        else if (prepared.ownershipClean === false) doNothingReason = 'The league ownership snapshot has conflicting or duplicate rights; no trade is recommended until ownership is repaired.';
        else if (allValidCandidates.length === 0 && hasExplicitConstraint) doNothingReason = 'No legal package satisfied every explicit constraint and evidence requirement inside the search bounds.';
        else if (noSuitableOpportunity) doNothingReason = excludedSummary
          ? `No suitable opportunity was found in ${modeInfo.label} mode inside the search bounds. ${diagnosticRecommendable.length} measured non-dominated package${diagnosticRecommendable.length === 1 ? '' : 's'} failed the ${modeId} recommendation policy: ${excludedSummary}. Doing nothing remains valid.`
          : `No suitable opportunity was found in ${modeInfo.label} mode inside the search bounds. ${feasiblePool.length} measured package${feasiblePool.length === 1 ? '' : 's'} passed ${modeId} eligibility, but none beat doing nothing on the feasible recommendation frontier. Doing nothing remains valid.`;
        else if (eligible.length === 0 && diagnosticRecommendable.length === 0 && ranked[0]) doNothingReason = (hardGuardrail(ranked[0]) || !partnerSafe(ranked[0])) ? 'The highest-utility measured package was depth/coverage-unsafe or damaged the partner; no recommended trade.' : 'No non-dominated measured alternative beat doing nothing by the required margin inside the search bounds.';
        else doNothingReason = 'No valid trade alternative was found inside the search bounds.';
        if (!searchComplete && !cancelled) doNothingReason += ` Search was ${truncated ? `truncated (${truncationReason || 'limit'})` : 'incomplete'}: this result covers only the evaluated slice and does not prove that no suitable or better package exists in the full pool.`;
        const bestDecision = bestRecommended ? bestRecommended.decision : null;
        const bestMp = bestDecision && bestDecision.marketPrice ? bestDecision.marketPrice : null;
        const cheaperAlternatives = bestRecommended ? eligible.slice(1).filter(c => {
          const mp = c.decision && c.decision.marketPrice;
          return !!(mp && isNum(mp.giveValue) && bestMp && isNum(bestMp.giveValue) && mp.giveValue < bestMp.giveValue - 1e-9);
        }).slice(0, 3).map(c => ({ key: c.key, candidateId: c.id, utility: roundOrNull(c.utility, 4), giveValue: c.decision.marketPrice.giveValue, getValue: c.decision.marketPrice.getValue, give: c.give, get: c.get, twoSidedCategory: c.decision.twoSidedCategory, twoSidedLabel: c.decision.twoSidedLabel })) : [];
        const modeRationalePrefix = modeId === 'balanced'
          ? 'Balanced opportunity (complete measured benefit for both sides, market inside the validated Fair price band)'
          : modeId === 'strategic'
            ? `Strategic opportunity (${bestDecision && bestDecision.twoSidedLabel ? bestDecision.twoSidedLabel : 'partner cost/benefit disclosed'})`
            : `Maximum personal benefit exploration (${bestDecision && bestDecision.twoSidedLabel ? bestDecision.twoSidedLabel : 'partner downside disclosed'})`;
        const recommendation = bestRecommended ? {
          action: 'trade', candidateId: bestRecommended.id,
          mode: modeId, modeLabel: modeInfo.label, recommendationPolicyVersion: RECOMMENDATION_POLICY_VERSION, objectivePolicy,
          rationale: `${modeRationalePrefix}: best measured non-dominated alternative inside the ${searchComplete ? 'completed' : 'bounded'} search slice (${OBJECTIVES[objective].label}): lineup ${isNum(o.lineupDelta) ? `${o.lineupDelta >= 0 ? '+' : ''}${o.lineupDelta.toFixed(2)} PPG` : 'unknown'}, depth ${isNum(o.depthDelta) ? `${o.depthDelta >= 0 ? '+' : ''}${o.depthDelta.toFixed(2)}` : 'unknown'}, known draft-capital change ${isNum(o.capitalDelta) ? Math.round(o.capitalDelta).toLocaleString('en-US') : 'unknown'}.${sensitivity.recommendationStable ? '' : ' Provisional policy sensitivity: shifting one policy weight by 25% changes the top choice.'}`, acceptanceAssumption: false,
          evidenceComplete: true, dominatedBy: [],
          twoSidedCategory: bestDecision && bestDecision.twoSidedCategory,
          twoSidedLabel: bestDecision && bestDecision.twoSidedLabel,
          managerUtility: bestDecision ? bestDecision.managerUtility : null,
          partnerUtility: bestDecision ? bestDecision.partnerUtility : null,
          managerBenefitComponents: bestDecision ? bestDecision.managerBenefitComponents : [],
          managerCostComponents: bestDecision ? bestDecision.managerCostComponents : [],
          marketFairness: bestMp ? { pctApart: bestMp.pctApart, fairnessBucket: bestMp.fairnessBucket, priceWord: bestMp.priceWord, giveValue: bestMp.giveValue, getValue: bestMp.getValue, netValue: bestMp.netValue, fairnessBandSource: bestMp.fairnessBandSource } : null,
          cheaperComparable: cheaperAlternatives[0] || null,
          cheaperAlternatives,
          partnerDownsideDisclosed: modeId === 'max-benefit' || (bestRecommended.recommendationEligibility && bestRecommended.recommendationEligibility.partnerDownsideDisclosed === true),
          partnerDisclosure: { measuredBenefit: bestRecommended.partner.measuredBenefit, partnerUtility: bestRecommended.partner.utility, benefitComponents: bestRecommended.partner.benefitComponents, costComponents: bestRecommended.partner.costComponents, evidenceComplete: bestRecommended.partner.evidenceComplete, knownSubtotal: bestRecommended.partner.knownSubtotal, twoSidedCategory: bestDecision && bestDecision.twoSidedCategory, twoSidedLabel: bestDecision && bestDecision.twoSidedLabel, partnerDownsideDisclosed: modeId === 'max-benefit' || (bestRecommended.recommendationEligibility && bestRecommended.recommendationEligibility.partnerDownsideDisclosed === true), mode: modeId, note: bestRecommended.partner.note }
        } : { action: 'do-nothing', candidateId: 'do-nothing', mode: modeId, modeLabel: modeInfo.label, recommendationPolicyVersion: RECOMMENDATION_POLICY_VERSION, objectivePolicy, noSuitableOpportunity, rationale: doNothingReason, acceptanceAssumption: false };
        const categoriesDef = [
          ['lower-cost', 'lower-cost'], ['remove-compensation', 'remove-compensation'], ['substitute-expendable', 'substitute-expendable'],
          ['comparable-cheaper', 'comparable-cheaper'], ['consolidate-depth', 'consolidate-depth'], ['multi-need', 'multi-need'],
          ['retain-picks', 'retain-picks'], ['vet-to-capital', 'vet-to-capital'], ['protect-depth', 'protect-depth'],
          ['sell-depreciating', 'sell-depreciating'], ['acquire-undervalued', 'acquire-undervalued'], ['target-player', 'target-player'],
          ['single-upgrade', 'single-upgrade'], ['single-piece', 'single-piece'], ['portfolio-pair', 'portfolio-pair'], ['beam-add-receive', 'beam-add-receive'], ['beam-swap-receive', 'beam-swap-receive']
        ];
        const pickBest = list => [...list].sort(scoreSort)[0] || null;
        const categories = { 'do-nothing': doNothing, proposed: proposedRecord };
        const categoryStatus = {};
        for (const [key, tag] of categoriesDef) {
          const matching = validCandidates.filter(c => c.tags.includes(tag) && !c.tags.includes('exhaustive') && !c.tags.includes('small-pool-complete'));
          let eligibleMatching = matching.filter(c => !hardGuardrail(c) && c.paretoEfficient === true && !(c.dominatedBy && c.dominatedBy.length));
          const strictlyRecommendableCount = eligibleMatching.length;
          if (!eligibleMatching.length) eligibleMatching = matching.filter(c => !hardGuardrail(c));
          if (!eligibleMatching.length) eligibleMatching = matching;
          const hit = pickBest(eligibleMatching);
          categories[key] = hit || null;
          categoryStatus[key] = hit ? {
            status: 'found', candidateId: hit.id, utility: hit.utility,
            modeEligible: !!(modeEligibilityFor(hit, modeId).eligible),
            recommendable: strictlyRecommendableCount > 0 && eligibleMatching.includes(hit) && modeEligibilityFor(hit, modeId).eligible,
            dominatedBy: hit.dominatedBy || [], partnerDamagesPartner: !!(hit.partner && hit.partner.damagesPartner),
            guardrails: (hit.guardrails || []).map(g => g.code),
            dominatedExcluded: matching.length - strictlyRecommendableCount
          } : { status: exhaustive ? 'not-present-in-exhaustive-set' : 'no-valid-candidate-within-bounds', reason: matching.length ? 'Packages of this type were generated but none passed safety checks.' : 'No legal package of this type was generated inside the runtime and pool limits.' };
        }
        const diversity = (() => {
          const outAssets = new Set(), inAssets = new Set(), shapes = {}; let picksInvolved = 0, multiPlayer = 0;
          for (const c of validCandidates) {
            for (const a of c.give) outAssets.add(a.key); for (const a of c.get) inAssets.add(a.key);
            const shape = c.give.length + 'v' + c.get.length; shapes[shape] = (shapes[shape] || 0) + 1;
            if ([...c.give, ...c.get].some(a => a.type === 'pick')) picksInvolved++;
            if ((c.give.length + c.get.length) >= 3) multiPlayer++;
          }
          return { distinctOutgoingAssets: outAssets.size, distinctIncomingAssets: inAssets.size, packageShapes: shapes, packagesWithPicks: picksInvolved, packagesWithThreeOrMoreAssets: multiPlayer, alternativesOnFrontier: alternatives.length };
        })();
        const planComplete = exhaustive || smallPoolEligible;
        return {
          schemaVersion: 'vault-strategy-optimizer-v1', engineVersion: VERSION,
          myRosterId: A.rosterId, partnerRosterId: B.rosterId, partnerAutoSelected,
          recommendationMode: { id: modeId, label: modeInfo.label, description: modeInfo.description, policyVersion: RECOMMENDATION_POLICY_VERSION },
          objectivePolicy: { id: objectivePolicy, label: policyInfo.label, status: policyInfo.status, transform: policyInfo.transform, normalization: policyInfo.normalization, knownLimitation: policyInfo.knownLimitation, utilityComparableWith: policyInfo.utilityComparableWith, note: policyInfo.note },
          modeFilter,
          objective: { selected: objective, label: OBJECTIVES[objective].label, source: objectiveSource, weights: OBJECTIVES[objective].weights, objectivePolicy, policyStatus: policyInfo.status, weightsStatus: 'provisional policy weights, not calibrated probabilities' },
          assessment: { myTeam: { assessment: assessmentById.get(String(A.rosterId)).assessment, leagueContext: assessmentById.get(String(A.rosterId)).leagueContext, metrics: compactMetrics(beforeMy) }, partner: { assessment: assessmentById.get(String(B.rosterId)).assessment, leagueContext: assessmentById.get(String(B.rosterId)).leagueContext, metrics: compactMetrics(beforePartner) } },
          constraints: { ...constraints, applied: true, note: 'Explicit manager constraints are applied before a package can be recommended; protected assets are never sent.' },
          doNothing, proposed: proposedRecord, alternatives, categories, categoryStatus,
          // Explicit local research opt-in: a complete record of evaluated valid packages,
          // not just the top 15. Never included in ordinary interactive responses.
          ...(options.auditCandidates === true ? { auditCandidates: allValidCandidates.map(c => ({
            key: c.key, valid: c.valid, evidenceComplete: c.evidenceComplete, outcomeVectorMissing: c.outcomeVectorMissing,
            objectiveUtility: c.objectiveUtility, utility: c.utility, rawComponents: c.rawComponents,
            outcome: c.outcome, afterMy: c.after?.my ?? null, partner: { utility: c.partner?.utility ?? null, evidenceComplete: c.partner?.evidenceComplete === true, damagesPartner: c.partner?.damagesPartner === true, rawComponents: c.partner?.rawComponents ?? null, objective: c.partner?.objective ?? null, outcome: c.partner?.outcome ?? null },
            market: c.decision?.marketPrice ?? null, modeEligible: c.recommendationEligibility?.eligible === true,
            hardGuardrail: hardGuardrail(c), feasiblePareto: c.paretoEfficient === true, diagnosticPareto: c.diagnosticParetoEfficient === true
          })) } : {}),
          pareto: { ...diagnosticPareto, frontierKeys: paretoAll.frontier.map(keyOfId).filter(Boolean), dominatedKeys: paretoAll.dominated.map(keyOfId).filter(Boolean), dimensionsNote: 'Lineup PPG, depth proxy, future projection, known pick value, youth and known market value; each is a separate dimension, not a composite grade.', note: 'Unrestricted diagnostic frontier over every measured valid package plus do-nothing before recommendation-mode eligibility or hard guardrails. Recommendation eligibility and alternatives use pareto.feasible.', feasible: feasiblePareto },
          sensitivity,
          recommendation,
          bestAlternative: bestRecommended ? bestRecommended.id : null,
          bestRankedAny: ranked[0] ? ranked[0].id : null,
          bestMeasuredAny: (ranked.find(c => measuredAndNonDominated(c)) || {}).id || null,
          bestDiagnosticMeasuredAny: (ranked.find(c => measuredAndNonDominatedDiagnostic(c)) || {}).id || null,
          cancelled,
          search: {
            evaluations: state.evaluations, validCandidates: validCandidates.length, unmeasuredValidCandidates: allValidCandidates.length - validCandidates.length,
            candidatesGenerated: state.generated, pruned: state.pruned, invalidAttempts: state.invalidCount, invalidAttemptSamples: state.invalidSamples.length, evidenceBlockedAttempts: state.evidenceBlocked,
            truncated, truncationReason, cancelled, runtimeMs: round(runtimeMs, 2), exhaustive, smallPoolComplete: !exhaustive && smallPoolEligible && searchComplete, smallPoolSpace: eligiblePoolSpace,
            searchPreset: searchPreset.id, searchPresetLabel: searchPreset.label, searchComplete, globalOptimalityClaimed: false,
            searchScope: exhaustive ? `all non-empty packages up to ${wantMax} assets per side` : (smallPoolEligible && searchComplete ? `all non-empty packages up to ${wantMax} assets per side (small-pool complete enumeration)` : `bounded ${searchPreset.label.toLowerCase()} stratified portfolio and adaptive beam coverage (not exhaustive)`),
            limits: { maxEvaluations, deadlineMs, maxPerSide, maxPackageSize: wantMax, smallPoolLimit: smallLimit, pools: { myAssets: A.assets.length, partnerAssets: B.assets.length } },
            coverage: {
              poolSpace, eligiblePoolSpace, evaluated: state.evaluations,
              evaluatedPctOfPool: poolSpace > 0 && !planComplete ? round(Math.min(100, state.evaluations / poolSpace * 100), 3) : (searchComplete ? 100 : null),
              phaseCounts: { ...state.phaseCounts },
              feasibleFrontierEvaluatedCount: feasiblePareto.frontierCount,
              diagnosticFrontierEvaluatedCount: diagnosticPareto.frontierCount,
              eligibleRecommendableCount: eligible.length,
              returnedAlternativesCount: alternatives.length,
              returnedAlternativeCap: 15,
              feasibleFrontierShapeCounts: feasiblePareto.frontierKeys.reduce((m, k) => {
                if (!k || k === 'do-nothing') return m;
                const [g, r] = String(k).split('=>');
                const shape = (g ? g.split('|').length : 0) + 'v' + (r ? r.split('|').length : 0);
                m[shape] = (m[shape] || 0) + 1;
                return m;
              }, {}),
              note: 'poolSpace is the number of non-empty asset combinations up to maxPackageSize from the owned inventories before constraints; evaluated counts completed package evaluations, including invalid/evidence-blocked attempts. feasibleFrontierEvaluatedCount counts all non-dominated feasible packages inside the evaluated slice; returnedAlternativesCount is the display list capped at 15. Bounded coverage is not a quality guarantee.'
            },
            diversity,
            method: 'one shared deterministic search core: single-asset matrix, need/value/low-cost seeds, proxy-ranked stratified two-sided bundle portfolio and adaptive beam expansion from the best measured packages and best measured components; synchronous and incremental searches use the same ordering and scoring',
            globalOptimalityNote: planComplete && searchComplete ? 'The eligible owned-package space was fully enumerated; no claim is made about packages outside the stated limits or opponent willingness.' : 'Bounded search; no global optimality is claimed for any unevaluated package.'
          },
          limitations: [
            `Recommendation mode: ${modeInfo.label} (${RECOMMENDATION_POLICY_VERSION}). ${modeInfo.description}`,
            `Objective policy: ${objectivePolicy} (${policyInfo.transform}). ${policyInfo.knownLimitation}`,
            'Policy weights are transparent provisional preferences, not historically calibrated predictions; sensitivity reports whether a ±25% single-weight change alters the top choice.',
            'Opposing-manager willingness is unknown; measured partner fit is not acceptance. No acceptance probability is produced.',
            'The default search is bounded by evaluations and wall-clock time; searchComplete is false whenever search is truncated, and no global optimality is claimed for an incomplete search.',
            'Missing player projections, ages, market values and unpriced picks stay unknown and are never silently converted to zero or ranked as measured improvement.',
            'Candidates with incomplete evidence or a missing outcome dimension are excluded from utility, Pareto and recommendation ranking.',
            'Pareto dominance is computed twice: an unrestricted diagnostic frontier over all measured valid packages and a separate feasible recommendation frontier over mode-eligible, safety-passing packages compared with doing nothing. Recommendation eligibility is applied before the feasible frontier, so an ineligible package cannot remove a feasible one.',
            'Recommended packages exclude Pareto-dominated and depth/coverage-unsafe alternatives. Partner benefit and cost components are always disclosed; measured partner cost, incomplete partner evidence and competing strategic benefits are labeled separately.',
            'Balanced mode requires complete measured benefit for both sides and a market package inside the validated Fair price band; strategic mode allows measured partner cost or premium inside the validated non-extreme boundary; maximum personal benefit is exploration only and is never labeled balanced or mutually beneficial.',
            'Market price, strategic usefulness and measured competitive improvement are separate; market price is not fair value or acceptance evidence.',
            'No official pricing, grading weights or Vault Values are changed.'
          ]
        };
      }
      function result() { return done ? finalize() : null; }
      return {
        step, runAll, cancel, result, start,
        get progress() { return { done, cancelled, evaluations: state.evaluations, validCandidates: state.candidates.length, truncated, truncationReason, elapsedMs: elapsedMs(), searchPreset: searchPreset.id, limits: { maxEvaluations, deadlineMs } }; }
      };
    }

    function optimizeTrades(input = {}) {
      return createOptimizerSearch(input).runAll();
    }

    function createOptimizerJob(input = {}) {
      return createOptimizerSearch(input);
    }

    /* ---------- League-wide measured partner intelligence ---------- */
    function partnerIntelligence(input = {}) {
      const t0 = clock();
      const options = input.options || {};
      const slots = input.slots || options.slots || [];
      const league = input.league || {};
      const searchPresetName = String(input.searchPreset || input.search || options.searchPreset || options.search || 'balanced').toLowerCase();
      const partnerPreset = ({ fast: { id: 'fast', max: 16, ms: 200 }, balanced: { id: 'balanced', max: 48, ms: 500 }, thorough: { id: 'thorough', max: 120, ms: 1200 } })[searchPresetName] || { id: 'balanced', max: 48, ms: 500 };
      const modeInfo = normalizeRecommendationMode(input.recommendationMode ?? input.mode ?? options.recommendationMode ?? options.mode);
      const modeId = modeInfo.id;
      const objectivePolicy = objectivePolicyId(input.objectivePolicy ?? input.policyVersion ?? options.objectivePolicy ?? options.policyVersion);
      const policyInfo = OBJECTIVE_POLICIES[objectivePolicy];
      const constraints = normalizeConstraints({ ...((options && options.constraints) || {}), ...((input && input.constraints) || {}) });
      const preparedNorm = normalizeTeams(input.teams || [], slots, league, options);
      const prepared = { norm: preparedNorm, ownershipErrors: auditLeagueOwnership(preparedNorm) };
      prepared.ownershipClean = prepared.ownershipErrors.length === 0;
      const A = findTeam(preparedNorm, input.myRosterId ?? input.teamAId);
      const assessments = assessLeague(preparedNorm, { slots, league, ...options });
      const byId = new Map(assessments.map(r => [String(r.teamId), r]));
      const mineRow = byId.get(String(A.rosterId));
      const objective = objectiveId(input.objective, mineRow.assessment.recommendedObjective);
      const beforeMy = mineRow.fullMetrics;
      const medians = leagueProductionMedians(preparedNorm);
      const maxEvaluations = Number.isInteger(options.maxPartnerEvaluations) && options.maxPartnerEvaluations > 0 ? options.maxPartnerEvaluations : partnerPreset.max;
      const deadlineMs = isNum(options.deadlineMs) && options.deadlineMs > 0 ? options.deadlineMs : partnerPreset.ms;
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
        const partnerEvidenceComplete = !!(beforeMy.evidenceComplete && bm.evidenceComplete);
        if (!beforeMy.evidenceComplete) reasons.push('your roster evidence is incomplete; package recommendations are withheld');
        if (!bm.evidenceComplete) reasons.push('partner roster evidence is incomplete; partner fit is disclosed only as a known measured subtotal');
        if (!reasons.length) reasons.push('no measured positional complement found');
        const ageGap = isNum(beforeMy.age.weighted) && isNum(bm.age.weighted) ? Math.abs(beforeMy.age.weighted - bm.age.weighted) : null;
        const capGap = isNum(bm.capital.draftQuality) && isNum(beforeMy.capital.draftQuality) ? bm.capital.draftQuality - beforeMy.capital.draftQuality : null;
        let score = 2 * swapDirections.length + myNeedsPartnerFills.length * 0.75 + partnerNeedsIFill.length * 0.75 + (contenderWithExcessCapital ? 1 : 0) + (rebuildingWithVeterans ? 0.75 : 0) + (ageGap != null && ageGap >= 1.5 ? 0.4 : 0) + (isNum(capGap) && Math.abs(capGap) >= 0.35 ? 0.3 : 0);
        score = Math.round(score * 100) / 100;
        const band = score >= 4 ? 'strong-measured-complement' : score >= 1.5 ? 'moderate-measured-complement' : 'limited-measured-complement';
        const compatibility = {
          score, band, measuredOnly: true, willingness: 'unknown', evidenceComplete: partnerEvidenceComplete,
          components: { myNeedsPartnerFills, partnerNeedsIFill, swapDirections, partnerSurpluses: bm.surpluses, partnerNeeds: bm.needs, contenderWithExcessCapital, rebuildingWithVeterans, ageGap: roundOrNull(ageGap, 2), draftOpportunityGap: roundOrNull(capGap, 3), theirBenchValue: theirExpendable.reduce((s, a) => s + (a.valueKnown ? a.value : 0), 0) },
          reasons, note: 'Measured roster compatibility only. Willingness, negotiation stance and acceptance are unobserved.'
        };
        const packages = [];
        const packageSeen = new Set();
        const ctx = { slots, league, options, constraints, objective, partnerObjective, beforeMy, beforePartner: bm, medians, mediansByPos: medians, needsA: beforeMy.needs, surplusesA: beforeMy.surpluses, objectivePolicy, modeId, modeInfo };
        /* Manager-side complete evidence is required. Incomplete partner evidence
           no longer withholds every package: measured manager gain can be ranked
           with partner benefit/cost shown as a known subtotal and an explicit
           partner-impact-incomplete category, never as measured zero benefit. */
        const evidenceBlockedPartner = prepared.ownershipClean === false || (constraints.requireKnownValuations && !beforeMy.evidenceComplete);
        const pkgAttempts = { attempted: 0, invalid: 0, evidenceRejected: 0, partnerDamaging: 0, guardrail: 0, measuredAccepted: 0, paretoRemoved: 0, doNothingDominated: 0, lowUtility: 0, modeExcluded: 0 };
        const tryPackage = (tag, give, get) => {
          if (truncated || !give.length || !get.length || evidenceBlockedPartner) return;
          const g = [...give].sort((a, b) => String(assetKey(a)).localeCompare(String(assetKey(b))));
          const r = [...get].sort((a, b) => String(assetKey(a)).localeCompare(String(assetKey(b))));
          const key = g.map(assetKey).sort().join('|') + '=>' + r.map(assetKey).sort().join('|');
          if (packageSeen.has(key)) return;
          packageSeen.add(key);
          if (!budgetLeft()) return;
          pkgAttempts.attempted++;
          const res = evaluateOptimizerCandidate(prepared, A, B, g, r, ctx);
          evaluations++;
          if (!res.valid) { pkgAttempts.invalid++; return; }
          if (res.evidenceComplete !== true) { pkgAttempts.evidenceRejected++; return; }
          if (res.partner.damagesPartner && modeId !== 'max-benefit') { pkgAttempts.partnerDamaging++; return; }
          if (res.guardrails && res.guardrails.length) { pkgAttempts.guardrail++; for (const g of res.guardrails) pkgAttempts[g.code] = (pkgAttempts[g.code] || 0) + 1; return; }
          const mineU = res.objectiveUtility;
          if (!isNum(mineU)) { pkgAttempts.evidenceRejected++; return; }
          pkgAttempts.measuredAccepted++;
          const partnerComplete = res.partner.evidenceComplete === true;
          if (!partnerComplete) pkgAttempts.partnerKnownSubtotal = (pkgAttempts.partnerKnownSubtotal || 0) + 1;
          const eligibility = res.decision && res.decision.recommendationEligibility ? res.decision.recommendationEligibility : modeEligibilityFor({ utility: mineU, evidenceComplete: true, partner: res.partner, decision: res.decision }, modeId);
          if (!eligibility.eligible) { pkgAttempts.modeExcluded++; pkgAttempts['modeExcluded:' + (eligibility.reasons[0] || 'not-eligible')] = (pkgAttempts['modeExcluded:' + (eligibility.reasons[0] || 'not-eligible')] || 0) + 1; }
          packages.push({ id: 'p' + (packages.length + 1), key, tag, give: res.give, get: res.get, objectiveUtility: mineU, utility: mineU, evidenceComplete: true, partnerEvidenceComplete: partnerComplete, partnerKnownSubtotal: !partnerComplete, partnerUtility: res.partner.utility, partnerImpact: res.partner.classification, measuredPartnerBenefit: res.partner.measuredBenefit, partnerBenefitComponents: res.partner.benefitComponents, partnerCostComponents: res.partner.costComponents, mutual: partnerComplete && mineU > 0.01 && isNum(res.partner.utility) && res.partner.utility > 0.01, twoSidedCategory: res.decision && res.decision.twoSidedCategory, twoSidedLabel: res.decision && res.decision.twoSidedLabel, decision: res.decision, outcome: res.outcome, partnerOutcome: res.partner.outcome, guardrails: res.guardrails, acceptanceAssumption: false, modeEligible: eligibility.eligible === true, modeExclusionReasons: eligibility.reasons || [] });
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
        for (const pkg of packages) { pkg.valid = true; pkg.outcomeVectorMissing = outcomeVector(pkg).some(v => !isNum(v)); }
        const doNothingPkg = { id: 'do-nothing-pkg', valid: true, evidenceComplete: true, utility: 0, objectiveUtility: 0, outcome: { lineupDelta: 0, depthDelta: 0, futureDelta: 0, capitalDelta: 0, youthDelta: 0, marketValueDelta: 0 } };
        /* Unrestricted diagnostic frontier first, then mode eligibility, then the
           feasible recommendation frontier. A mode-ineligible package must never
           dominate and remove a feasible recommendation. */
        const paretoDiagPkg = computePareto([...packages, doNothingPkg]);
        const diagPkgDoNothingDominated = paretoDiagPkg.dominated.includes('do-nothing-pkg');
        const diagFrontierIds = paretoDiagPkg.frontier.filter(id => id !== 'do-nothing-pkg');
        const diagDominatedIds = paretoDiagPkg.dominated.filter(id => id !== 'do-nothing-pkg');
        for (const p of packages) {
          p.diagnosticParetoEfficient = p.paretoEfficient === true;
          p.diagnosticDominatedBy = (p.dominatedBy || []).slice();
          p.diagnosticParetoScope = 'unrestricted-diagnostic';
        }
        const feasiblePkgPool = packages.filter(p => p.modeEligible === true);
        const paretoFeasPkg = computePareto([...feasiblePkgPool, doNothingPkg]);
        const feasiblePkgIds = new Set(feasiblePkgPool.map(p => p.id));
        for (const p of packages) {
          if (feasiblePkgIds.has(p.id)) { p.paretoScope = 'feasible-recommendation'; p.recommendationParetoExcluded = null; }
          else { p.paretoEfficient = false; p.dominatedBy = []; p.paretoScope = 'excluded-from-feasible-frontier'; p.recommendationParetoExcluded = 'recommendation-mode-ineligible'; }
        }
        const feasiblePkgDoNothingDominated = paretoFeasPkg.dominated.includes('do-nothing-pkg');
        const feasiblePkgFrontierIds = paretoFeasPkg.frontier.filter(id => id !== 'do-nothing-pkg');
        const feasiblePkgDominatedIds = paretoFeasPkg.dominated.filter(id => id !== 'do-nothing-pkg');
        const pkgById = new Map([...packages, doNothingPkg].map(p => [p.id, p]));
        const pkgKeyOfId = id => (pkgById.get(id) && pkgById.get(id).key) || null;
        for (const p of packages) p.diagnosticDominatedByKeys = (p.diagnosticDominatedBy || []).map(pkgKeyOfId).filter(Boolean);
        const diagnosticPkgPareto = { scope: 'unrestricted-diagnostic', frontier: diagFrontierIds, dominated: diagDominatedIds, frontierKeys: diagFrontierIds.map(pkgKeyOfId).filter(Boolean), dominatedKeys: diagDominatedIds.map(pkgKeyOfId).filter(Boolean), frontierCount: diagFrontierIds.length, dominatedCount: diagDominatedIds.length, doNothingParetoEfficient: !diagPkgDoNothingDominated, includesDoNothing: true };
        const feasiblePkgPareto = { scope: 'feasible-recommendation', mode: modeId, recommendationPolicyVersion: RECOMMENDATION_POLICY_VERSION, criteria: 'complete manager evidence, measured objective utility, recommendation-mode eligibility, no hard guardrail, compared with do-nothing', frontier: feasiblePkgFrontierIds, dominated: feasiblePkgDominatedIds, frontierKeys: feasiblePkgFrontierIds.map(pkgKeyOfId).filter(Boolean), dominatedKeys: feasiblePkgDominatedIds.map(pkgKeyOfId).filter(Boolean), frontierCount: feasiblePkgFrontierIds.length, dominatedCount: feasiblePkgDominatedIds.length, doNothingParetoEfficient: !feasiblePkgDoNothingDominated, includesDoNothing: true };
        const rescuedPkgFromDiagnosticDomination = feasiblePkgPool.filter(p => p.paretoEfficient === true && p.diagnosticParetoEfficient !== true).length;
        /* Diagnostic pre-eligibility count for reporting; recommendations use the feasible frontier. */
        const diagnosticMeasuredBeforeMode = packages.filter(p => {
          if (p.diagnosticParetoEfficient !== true) { pkgAttempts.paretoRemoved++; return false; }
          if (p.outcomeVectorMissing) { pkgAttempts.paretoRemoved++; return false; }
          if (!isNum(p.objectiveUtility) || p.objectiveUtility <= 0.02) { pkgAttempts.lowUtility++; return false; }
          if ((p.diagnosticDominatedBy || []).includes('do-nothing-pkg')) { pkgAttempts.doNothingDominated++; return false; }
          return true;
        });
        const modeExcludedPkgCount = diagnosticMeasuredBeforeMode.filter(p => p.modeEligible !== true).length;
        const measuredBeforeMode = packages.filter(p => {
          if (p.paretoEfficient !== true) return false;
          if (p.outcomeVectorMissing) return false;
          if (!isNum(p.objectiveUtility) || p.objectiveUtility <= 0.02) return false;
          if ((p.dominatedBy || []).includes('do-nothing-pkg')) return false;
          return true;
        });
        const measuredPackages = measuredBeforeMode.filter(p => p.modeEligible === true);
        measuredPackages.sort((a, b) => (b.mutual ? 1 : 0) - (a.mutual ? 1 : 0) || b.objectiveUtility - a.objectiveUtility || Number(b.partnerUtility ?? -Infinity) - Number(a.partnerUtility ?? -Infinity) || String(a.key).localeCompare(String(b.key)));
        partners.push({
          teamId: B.rosterId, teamName: teamLabel(B), eligibility: 'eligible', managerStatus: B.ownerId == null && !(B.coOwners && B.coOwners.length) ? 'ownerId-not-recorded' : 'owner-recorded',
          assessment: { recommendedObjective: partnerObjective, rationale: row.assessment.rationale, signals: row.assessment.signals },
          metrics: compactMetrics(bm), compatibility,
          expendable: theirExpendable.slice(0, 5).map(assetBrief),
          mutualNeeds: { iReceive: myNeedsPartnerFills, theyReceive: partnerNeedsIFill },
          packages: measuredPackages.slice(0, 3),
          packageSearch: { evaluated: packages.length, recommendable: measuredPackages.length, measuredBeforeMode: diagnosticMeasuredBeforeMode.length, modeExcluded: modeExcludedPkgCount, mode: modeId, recommendationPolicyVersion: RECOMMENDATION_POLICY_VERSION, diagnosticPareto: diagnosticPkgPareto, feasiblePareto: feasiblePkgPareto, feasiblePoolCandidates: feasiblePkgPool.length, feasibleFrontierRescuedFromDiagnosticDomination: rescuedPkgFromDiagnosticDomination, evidenceBlocked: evidenceBlockedPartner, reason: evidenceBlockedPartner ? (prepared.ownershipClean === false ? 'league-ownership-conflict' : 'incomplete-evidence') : null, partnerEvidenceIncompletePackages: measuredPackages.filter(p => p.partnerEvidenceComplete === false).length, attempts: pkgAttempts, truncated: truncated || undefined, willingness: 'unknown', note: `Packages are non-dominated alternatives on the ${modeId} feasible recommendation frontier (mode eligibility applied before Pareto dominance), with partner benefit and cost components disclosed and the unrestricted diagnostic frontier kept separately. Balanced requires complete measured partner benefit and a Fair market band; strategic allows measured partner cost inside the non-extreme band; maximum personal benefit requires an exploration-mode label. Acceptance is not assumed.` }
        });
      }
      partners.sort((a, b) => b.compatibility.score - a.compatibility.score || b.packages.filter(p => p.mutual).length - a.packages.filter(p => p.mutual).length || String(a.teamName).localeCompare(String(b.teamName)));
      return {
        schemaVersion: 'vault-strategy-partners-v1', engineVersion: VERSION,
        myRosterId: A.rosterId, recommendationMode: { id: modeId, label: modeInfo.label, description: modeInfo.description, policyVersion: RECOMMENDATION_POLICY_VERSION },
        objectivePolicy: { id: objectivePolicy, label: policyInfo.label, status: policyInfo.status, transform: policyInfo.transform, normalization: policyInfo.normalization, knownLimitation: policyInfo.knownLimitation, note: policyInfo.note },
        objective: { selected: objective, source: input.objective ? 'manager-selected' : 'engine-assessment', objectivePolicy },
        constraints: { ...constraints, applied: true },
        myAssessment: { assessment: mineRow.assessment, leagueContext: mineRow.leagueContext, metrics: compactMetrics(beforeMy) },
        partners, excluded,
        summary: { eligibleFranchisesEvaluated: partners.length, excluded: excluded.length, withMeasuredComplement: partners.filter(p => p.compatibility.band !== 'limited-measured-complement').length, withMutualPackages: partners.filter(p => p.packages.some(x => x.mutual)).length, withIncompleteEvidence: partners.filter(p => p.compatibility.evidenceComplete !== true).length, willingnessKnown: false },
        search: { evaluations, runtimeMs: round(Math.max(0, clock() - startedAt), 2), truncated, truncationReason, searchPreset: partnerPreset.id, searchPresetLabel: partnerPreset.id === 'fast' ? 'Fast bounded partner scan' : partnerPreset.id === 'thorough' ? 'Thorough bounded partner scan' : 'Balanced bounded partner scan', searchComplete: !truncated, globalOptimalityClaimed: false, limits: { maxPartnerEvaluations: maxEvaluations, deadlineMs }, ownershipClean: prepared.ownershipClean },
        limitations: [`Recommendation mode: ${modeInfo.label} (${RECOMMENDATION_POLICY_VERSION}). ${modeInfo.description}`, `Objective policy: ${objectivePolicy} (${policyInfo.transform}). ${policyInfo.knownLimitation}`, 'Compatibility is measured from observable roster shape, lineup, age and draft capital. Willingness to trade is unknown for every franchise.', 'Package suggestions are bounded hypotheticals and do not assume acceptance; no global optimality is claimed when partner search is truncated.', 'Managers with incomplete roster/pick/value/age/projection evidence have package recommendations withheld. Balanced mode excludes incomplete partner evidence; strategic mode may disclose a known measured partner subtotal labeled partner-impact-incomplete, never measured zero benefit or confirmed mutual benefit.', 'Partner benefit and cost components are measured roster fit only, not acceptance probabilities.', 'Every eligible franchise is assessed; package evaluation may be truncated by the reported budget.']
      };
    }

    /* ---------- Pure franchise scenario workspace ---------- */
    const SCENARIO_SCHEMA = 'vault-strategy-scenario-v1';
    const SAVED_SCENARIO_SCHEMA = 'vault-strategy-saved-scenario-v1';
    function fnv1aHex(str) {
      let h = 2166136261;
      for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
      return ('00000000' + (h >>> 0).toString(16)).slice(-8);
    }
    /* Team signature rows are pure functions of a normalized team object. Cache the
       serialized row per team object and validate that the roster/pick arrays and
       totals still point at the same elements, so repeated scenario revision checks
       avoid re-sorting and re-serializing every asset of every team. The returned
       JSON string (and therefore the fnv1a32 revision hash) is byte-identical to
       JSON.stringify(canonicalRosterSignature(...)). */
    const teamSigCache = new WeakMap();
    function sameRefs(prev, list) {
      if (prev.length !== list.length) return false;
      for (let i = 0; i < prev.length; i++) if (prev[i] !== list[i]) return false;
      return true;
    }
    function teamSignatureEntry(t) {
      const plist = t.plist || [], picks = t.picks || [];
      const cached = teamSigCache.get(t);
      if (cached && cached.plistLen === plist.length && cached.picksLen === picks.length && sameRefs(cached.plistRefs, plist) && sameRefs(cached.pickRefs, picks) && cached.total === t.total && cached.opt === t.opt) return cached;
      const row = {
        rosterId: String(t.rosterId), rosterKnown: t.rosterKnown !== false, pickInventoryKnown: t.pickInventoryKnown !== false,
        vacant: t.vacant === true, ownerId: t.ownerId == null ? null : String(t.ownerId),
        plist: plist.map(p => ({ id: String(p.id), pos: p.pos || 'UNKNOWN', name: p.name || null, valueKnown: !!p.valueKnown, value: p.valueKnown ? p.value : null, ppgKnown: !!p.ppgKnown, ppg: p.ppgKnown ? p.ppg : null, ageKnown: !!p.ageKnown, age: p.ageKnown ? p.age : null, projected: p.projected !== false })).sort((a, b) => String(a.id).localeCompare(String(b.id)) || String(a.name || '').localeCompare(String(b.name || ''))),
        picks: picks.map(p => ({ key: assetKey(p), identityComplete: !!p.identityComplete, season: p.season ?? null, round: p.round ?? null, original: p.original == null ? '' : String(p.original), valueKnown: !!p.valueKnown, value: p.valueKnown ? p.value : null })).sort((a, b) => String(a.key || '').localeCompare(String(b.key || '')))
      };
      const entry = { row, str: JSON.stringify(row), plistLen: plist.length, picksLen: picks.length, plistRefs: plist.slice(), pickRefs: picks.slice(), total: t.total, opt: t.opt };
      teamSigCache.set(t, entry);
      return entry;
    }
    function signatureEntries(teams, slots, league, options) {
      const norm = normalizeTeams(teams || [], slots, league, options || {});
      const entries = norm.map(teamSignatureEntry).sort((a, b) => String(a.row.rosterId).localeCompare(String(b.row.rosterId)));
      return { entries, slots: (slots || []).slice(), season: league && league.season != null ? league.season : null };
    }
    function canonicalRosterSignature(teams, slots, league, options) {
      const sig = signatureEntries(teams, slots, league, options);
      return { slots: sig.slots, season: sig.season, teams: sig.entries.map(e => e.row) };
    }
    function signatureJson(sig) {
      /* Property order matches JSON.stringify({slots, season, teams}). */
      return '{"slots":' + JSON.stringify(sig.slots) + ',"season":' + JSON.stringify(sig.season) + ',"teams":[' + sig.entries.map(e => e.str).join(',') + ']}';
    }
    function teamsRevision(teams, slots, league, options = {}) {
      return fnv1aHex(signatureJson(signatureEntries(teams, slots, league, options)));
    }
    function scenarioRevisionInfo(teams, slots, league, options = {}) {
      const sig = signatureEntries(teams, slots, league, options);
      return { algorithm: 'fnv1a32', hash: fnv1aHex(signatureJson(sig)), teamCount: sig.entries.length, assetCount: sig.entries.reduce((n, e) => n + e.row.plist.length + e.row.picks.length, 0) };
    }
    function revisionHashOf(value) {
      if (!value) return null;
      if (typeof value === 'string') return value;
      if (typeof value === 'object' && typeof value.hash === 'string') return value.hash;
      return null;
    }
    function validateScenarioStepShape(step, index, opts = {}) {
      const errors = [];
      if (!step || typeof step !== 'object' || Array.isArray(step)) return [{ code: 'malformed-scenario-step', stepIndex: index, message: `Scenario step ${index + 1} must be an object.` }];
      const aId = step.teamAId ?? step.a ?? (opts.allowDefaultTeams ? opts.myRosterId : undefined);
      const bId = step.teamBId ?? step.b ?? step.partnerRosterId;
      if (aId == null || bId == null) errors.push({ code: 'malformed-scenario-step', stepIndex: index, message: `Scenario step ${index + 1} is missing a team identifier.` });
      const give = step.giveA !== undefined ? step.giveA : step.give;
      const get = step.giveB !== undefined ? step.giveB : step.get;
      if (!Array.isArray(give) || !Array.isArray(get)) errors.push({ code: 'malformed-scenario-step', stepIndex: index, message: `Scenario step ${index + 1} must carry give and get asset arrays.` });
      if (step.give !== undefined && step.giveA !== undefined && Array.isArray(step.give) && Array.isArray(step.giveA) && step.give.length !== step.giveA.length) errors.push({ code: 'conflicting-step-fields', stepIndex: index, message: `Scenario step ${index + 1} has contradictory give/giveA arrays.` });
      if (step.get !== undefined && step.giveB !== undefined && Array.isArray(step.get) && Array.isArray(step.giveB) && step.get.length !== step.giveB.length) errors.push({ code: 'conflicting-step-fields', stepIndex: index, message: `Scenario step ${index + 1} has contradictory get/giveB arrays.` });
      const badRef = ref => !(typeof ref === 'string' ? ref.trim() : (ref && typeof ref === 'object' && !Array.isArray(ref)));
      for (const list of [give, get]) if (Array.isArray(list) && list.some(badRef)) { errors.push({ code: 'malformed-asset-reference', stepIndex: index, message: `Scenario step ${index + 1} contains an invalid asset reference.` }); break; }
      return errors;
    }
    function validateScenarioSteps(steps) {
      const errors = [];
      if (!Array.isArray(steps)) return { valid: false, errors: [{ code: 'malformed-saved-scenario', message: 'Saved scenario steps must be an array.' }] };
      if (steps.length > MAX_SCENARIO_STEPS) errors.push({ code: 'scenario-step-limit', message: `Scenario supports at most ${MAX_SCENARIO_STEPS} sequential trades.` });
      steps.forEach((step, i) => { const e = validateScenarioStepShape(step, i); if (e.length) errors.push(...e); });
      return { valid: errors.length === 0, errors };
    }
    function validateSavedScenario(record, context = {}) {
      const errors = [];
      if (!record || typeof record !== 'object' || Array.isArray(record)) return { valid: false, errors: [{ code: 'malformed-saved-scenario', message: 'Saved scenario record is not an object.' }], currentRevision: null, savedRevision: null };
      if (record.schemaVersion !== SAVED_SCENARIO_SCHEMA) errors.push({ code: 'unsupported-saved-scenario-schema', message: `Saved scenario schema must be ${SAVED_SCENARIO_SCHEMA}.` });
      if (record.label != null && typeof record.label !== 'string') errors.push({ code: 'malformed-saved-scenario', message: 'Saved scenario label must be text.' });
      const stepCheck = validateScenarioSteps(record.steps);
      if (!stepCheck.valid) errors.push(...stepCheck.errors);
      const savedRevision = revisionHashOf(record.sourceRevision);
      if (!savedRevision) errors.push({ code: 'missing-source-revision', message: 'Saved scenario has no source roster revision.' });
      let currentRevision = null;
      if (context.teams && context.slots) {
        currentRevision = teamsRevision(context.teams, context.slots, context.league || {}, context.options || {});
        if (savedRevision && currentRevision !== savedRevision) errors.push({ code: 'stale-source-revision', message: `Saved scenario was recorded for roster revision ${savedRevision}, but the current source is ${currentRevision}. Replay from the current roster to create a fresh scenario.` });
      }
      return { valid: errors.length === 0, errors, savedRevision, currentRevision };
    }
    function cloneTeamFresh(team, slots, league, options) {
      const copy = { ...team };
      delete copy._strategyNormalized;
      delete copy._strategyCacheKey;
      return normalizeTeam(copy, slots, league, options);
    }
    function cloneTeamsFresh(teams, slots, league, options) { return (teams || []).map(t => cloneTeamFresh(t, slots, league, options)); }
    function createScenario(input = {}) {
      const options = input.options || {};
      const slots = input.slots || options.slots || [];
      const league = input.league || {};
      const baseline = cloneTeamsFresh(input.teams || [], slots, league, options);
      const myId = input.myRosterId ?? input.teamAId ?? (baseline[0] && baseline[0].rosterId);
      const sourceRevision = scenarioRevisionInfo(baseline, slots, league, options);
      const ownershipErrors = auditLeagueOwnership(baseline);
      return {
        schemaVersion: SCENARIO_SCHEMA, engineVersion: VERSION,
        league, slots, options: { ...options }, myRosterId: myId,
        sourceRevision, revision: sourceRevision.hash, currentRevision: sourceRevision.hash,
        ownershipValid: ownershipErrors.length === 0, ownershipErrors,
        baselineTeams: baseline, teams: cloneTeamsFresh(baseline, slots, league, options), steps: [],
        ok: true, replayComplete: true,
        note: 'Hypothetical copy only. No Sleeper roster or league transaction is modified. Every step is replayed from the actual hypothetical roster.'
      };
    }
    function replayScenario(input = {}) {
      const scenario = createScenario(input);
      const sourceObj = input.sourceRevision ?? (input.saved && input.saved.sourceRevision) ?? input.baselineRevision ?? null;
      const expectedHash = revisionHashOf(sourceObj);
      if (sourceObj != null && !expectedHash) {
        scenario.ok = false; scenario.replayComplete = false;
        scenario.replayError = { code: 'invalid-source-revision', errors: [{ code: 'invalid-source-revision', message: 'Source revision must be a hash string or revision object.' }] };
        return scenario;
      }
      if (expectedHash && expectedHash !== scenario.sourceRevision.hash) {
        scenario.ok = false; scenario.replayComplete = false;
        scenario.replayError = { code: 'stale-source-revision', expected: expectedHash, actual: scenario.sourceRevision.hash, errors: [{ code: 'stale-source-revision', message: `Scenario source revision ${expectedHash} does not match the current roster revision ${scenario.sourceRevision.hash}.` }] };
        return scenario;
      }
      if (input.requireSourceRevision === true && !expectedHash) {
        scenario.ok = false; scenario.replayComplete = false;
        scenario.replayError = { code: 'missing-source-revision', errors: [{ code: 'missing-source-revision', message: 'A source revision is required to replay a saved scenario.' }] };
        return scenario;
      }
      const stepCheck = validateScenarioSteps(input.steps);
      if (!stepCheck.valid) {
        scenario.ok = false; scenario.replayComplete = false;
        scenario.replayError = { code: stepCheck.errors[0].code, stepIndex: stepCheck.errors[0].stepIndex, errors: stepCheck.errors };
        return scenario;
      }
      if ((input.steps || []).length > MAX_SCENARIO_STEPS) {
        scenario.ok = false; scenario.replayComplete = false;
        scenario.replayError = { code: 'scenario-step-limit', errors: [{ code: 'scenario-step-limit', message: `Scenario supports at most ${MAX_SCENARIO_STEPS} sequential trades.` }] };
        return scenario;
      }
      scenario.replayed = true;
      for (let i = 0; i < (input.steps || []).length; i++) {
        const res = applyScenarioTrade(scenario, input.steps[i]);
        if (!res.ok) {
          scenario.ok = false; scenario.replayComplete = false;
          scenario.replayError = { stepIndex: i, step: input.steps[i], code: res.errors[0] && res.errors[0].code, errors: res.errors };
          break;
        }
      }
      scenario.replayComplete = scenario.ok;
      scenario.revision = teamsRevision(scenario.teams, scenario.slots, scenario.league, scenario.options);
      scenario.currentRevision = scenario.revision;
      return scenario;
    }
    function applyScenarioTrade(scenario, trade, options = {}) {
      if (!scenario || typeof scenario !== 'object' || !Array.isArray(scenario.teams) || !Array.isArray(scenario.steps)) return { ok: false, errors: [{ code: 'invalid-scenario', message: 'Scenario state unavailable.' }] };
      if (scenario.schemaVersion != null && scenario.schemaVersion !== SCENARIO_SCHEMA) return { ok: false, errors: [{ code: 'unsupported-scenario-schema', message: `Unsupported scenario schema: ${scenario.schemaVersion}` }] };
      if (!Array.isArray(scenario.baselineTeams) || !scenario.slots || !Array.isArray(scenario.slots)) return { ok: false, errors: [{ code: 'malformed-scenario', message: 'Scenario is missing its baseline roster or slot definition.' }] };
      if (scenario.steps.length >= MAX_SCENARIO_STEPS) return { ok: false, errors: [{ code: 'scenario-step-limit', message: `Scenario supports at most ${MAX_SCENARIO_STEPS} sequential trades in one workspace.` }] };
      if (scenario.sourceRevision && scenario.sourceRevision.hash) {
        const baseHash = teamsRevision(scenario.baselineTeams, scenario.slots, scenario.league, scenario.options);
        if (baseHash !== scenario.sourceRevision.hash) return { ok: false, errors: [{ code: 'stale-source-revision', expected: scenario.sourceRevision.hash, actual: baseHash, message: 'Scenario baseline no longer matches its recorded source revision.' }] };
      }
      if (scenario.revision && teamsRevision(scenario.teams, scenario.slots, scenario.league, scenario.options) !== scenario.revision) return { ok: false, errors: [{ code: 'scenario-revision-mismatch', message: 'Scenario hypothetical roster does not match its recorded revision; reload the saved scenario or reset it.' }] };
      if (scenario.ownershipValid === false) return { ok: false, errors: scenario.ownershipErrors && scenario.ownershipErrors.length ? scenario.ownershipErrors : [{ code: 'conflicting-pick-rights', message: 'Scenario source snapshot has conflicting or duplicate asset ownership.' }] };
      const shapeErrors = validateScenarioStepShape(trade, scenario.steps.length, { allowDefaultTeams: true, myRosterId: scenario.myRosterId });
      if (shapeErrors.length) return { ok: false, errors: shapeErrors, state: scenario };
      const aId = trade.teamAId ?? trade.a ?? scenario.myRosterId;
      const bId = trade.teamBId ?? trade.b ?? trade.partnerRosterId;
      const clockStart = clock();
      const res = applyTrade(scenario.teams, { teamAId: aId, teamBId: bId, giveA: trade.giveA ?? trade.give ?? [], giveB: trade.giveB ?? trade.get ?? [] }, { ...scenario.options, ...options, slots: scenario.slots, league: scenario.league });
      if (!res.ok) return { ok: false, errors: res.errors, warnings: res.warnings, state: scenario };
      scenario.teams = res.teams;
      scenario.steps.push(res.trade);
      scenario.revision = teamsRevision(scenario.teams, scenario.slots, scenario.league, scenario.options);
      scenario.currentRevision = scenario.revision;
      delete scenario.replayError; scenario.ok = true;
      return { ok: true, errors: [], warnings: res.warnings, trade: res.trade, state: scenario, recalculatedFromRoster: true, revision: scenario.revision, runtimeMs: round(Math.max(0, clock() - clockStart), 2) };
    }
    function undoScenario(scenario) {
      if (!scenario || !Array.isArray(scenario.steps) || !scenario.steps.length) return { ok: false, reason: 'nothing-to-undo', state: scenario };
      const steps = scenario.steps.slice(0, -1);
      const replayed = replayScenario({ teams: scenario.baselineTeams, steps, slots: scenario.slots, league: scenario.league, options: scenario.options, myRosterId: scenario.myRosterId, sourceRevision: scenario.sourceRevision });
      if (replayed.replayError || replayed.steps.length !== steps.length) return { ok: false, errors: (replayed.replayError && replayed.replayError.errors) || [{ code: 'undo-replay-failed', message: 'Undo replay failed; scenario state was left unchanged.' }], state: scenario };
      scenario.teams = replayed.teams; scenario.steps = replayed.steps; scenario.revision = replayed.revision; scenario.currentRevision = replayed.revision;
      delete scenario.replayError; scenario.ok = true;
      return { ok: true, state: scenario, recalculatedFromRoster: true, revision: scenario.revision };
    }
    function resetScenario(scenario) {
      if (!scenario) return scenario;
      scenario.teams = cloneTeamsFresh(scenario.baselineTeams, scenario.slots, scenario.league, scenario.options);
      scenario.steps = []; delete scenario.replayError; scenario.ok = true;
      scenario.revision = teamsRevision(scenario.teams, scenario.slots, scenario.league, scenario.options);
      scenario.currentRevision = scenario.revision;
      return scenario;
    }
    function lineupChange(beforeM, afterM) {
      const slotMap = list => {
        const counts = {}, map = new Map(), keys = [];
        for (const s of (list || [])) {
          const base = s && s.slot != null ? String(s.slot) : 'SLOT';
          const idx = (counts[base] || 0) + 1; counts[base] = idx;
          const key = `${base}#${idx}`;
          map.set(key, s); keys.push(key);
        }
        return { map, keys };
      };
      const bm = slotMap(beforeM.starters), am = slotMap(afterM.starters);
      const keys = [...new Set([...bm.keys, ...am.keys])];
      const rows = keys.map(key => {
        const b = bm.map.get(key) || null, a = am.map.get(key) || null;
        const slot = (b && b.slot) || (a && a.slot) || key.split('#')[0];
        const changed = (b ? (b.id ?? b.name) : null) !== (a ? (a.id ?? a.name) : null);
        return { slot, slotKey: key, before: b ? { id: b.id, name: b.name, pos: b.pos, projectedPoints: b.projectedPoints } : null, after: a ? { id: a.id, name: a.name, pos: a.pos, projectedPoints: a.projectedPoints } : null, changed };
      });
      return {
        rows, changedSlots: rows.filter(r => r.changed), unchanged: rows.filter(r => !r.changed).length,
        legalBefore: beforeM.lineupCoverageKnown === true ? beforeM.unfilledSlots === 0 : null,
        legalAfter: afterM.lineupCoverageKnown === true ? afterM.unfilledSlots === 0 : null,
        coverageKnown: { before: beforeM.lineupCoverageKnown === true, after: afterM.lineupCoverageKnown === true },
        duplicateSlotRowsPreserved: rows.length > new Set(rows.map(r => r.slot)).size
      };
    }
    const scenarioAssessCache = new WeakMap();
    function evaluateScenario(scenario) {
      if (!scenario || !Array.isArray(scenario.teams)) return null;
      if (scenario.ownershipValid === false) return { status: 'unavailable', reason: 'conflicting-or-duplicate-asset-ownership', errors: scenario.ownershipErrors || [], ownershipValid: false };
      const slots = scenario.slots, league = scenario.league;
      /* Every scenario assessment is recalculated from the actual hypothetical roster
         content, keyed by that content revision. Cached entries exist only for an
         unchanged roster array+revision, so re-rendering an unchanged scenario does
         not repeat the full league assessment while a changed roster always misses. */
      const assessFor = (teams, rev) => {
        const hit = scenarioAssessCache.get(teams);
        if (hit && hit.rev === rev) return hit.rows;
        const fresh = cloneTeamsFresh(teams, slots, league, scenario.options);
        const rows = assessLeague(fresh, { slots, league, ...scenario.options });
        scenarioAssessCache.set(teams, { rev, rows });
        return rows;
      };
      const baselineRev = (scenario.sourceRevision && scenario.sourceRevision.hash) || teamsRevision(scenario.baselineTeams, slots, league, scenario.options);
      const currentActualRev = teamsRevision(scenario.teams, slots, league, scenario.options);
      const baselineAssess = assessFor(scenario.baselineTeams, baselineRev);
      const currentAssess = assessFor(scenario.teams, currentActualRev);
      const bById = new Map(baselineAssess.map(r => [String(r.teamId), r])), cById = new Map(currentAssess.map(r => [String(r.teamId), r]));
      const myId = String(scenario.myRosterId);
      const beforeRow = bById.get(myId), afterRow = cById.get(myId);
      if (!beforeRow || !afterRow) return { status: 'unavailable', reason: 'my-franchise-not-found' };
      const bm = beforeRow.fullMetrics, am = afterRow.fullMetrics;
      const lineupEvidenceComplete = !!(bm.lineupComplete && am.lineupComplete);
      const capitalValueComplete = !!(bm.capital.valueComplete && am.capital.valueComplete);
      const draftQualityComplete = !!(bm.capital.draftQualityComplete && am.capital.draftQualityComplete);
      const marketValueComplete = !!(bm.market.totalKnownValueComplete && am.market.totalKnownValueComplete);
      const lineupKnownDelta = roundOrNull(diffOrNull(am.lineupPpg, bm.lineupPpg), 3);
      const capitalKnownDelta = diffOrNull(am.capital.knownValue, bm.capital.knownValue);
      const draftQualityKnownDelta = roundOrNull(diffOrNull(am.capital.draftQuality, bm.capital.draftQuality), 3);
      const marketKnownDelta = diffOrNull(am.market.totalKnownValue, bm.market.totalKnownValue);
      const delta = {
        lineupPpg: lineupEvidenceComplete ? lineupKnownDelta : null, lineupKnownDelta, lineupEvidenceComplete,
        replacementAdjusted: bm.lineupComplete && am.lineupComplete ? roundOrNull(diffOrNull(am.replacementAdjusted, bm.replacementAdjusted), 3) : null,
        depthReserve: bm.depth.complete && am.depth.complete ? roundOrNull(diffOrNull(am.depth.reserve, bm.depth.reserve), 3) : null,
        depthLoss: bm.depth.complete && am.depth.complete ? roundOrNull(diffOrNull(am.depth.loss, bm.depth.loss), 3) : null,
        futureProduction: bm.future.productionComplete && am.future.productionComplete ? roundOrNull(diffOrNull(am.future.production, bm.future.production), 3) : null,
        futureValue: bm.future.valueComplete && am.future.valueComplete ? roundOrNull(diffOrNull(am.future.value, bm.future.value), 1) : null,
        capitalKnownValue: capitalKnownDelta, capitalKnownValueComplete: capitalValueComplete,
        draftQuality: draftQualityComplete ? draftQualityKnownDelta : null, draftQualityKnownDelta, draftQualityComplete,
        marketValue: marketValueComplete ? marketKnownDelta : null, marketValueKnownDelta: marketKnownDelta, marketValueComplete,
        ageWeighted: bm.age.complete && am.age.complete ? roundOrNull(diffOrNull(am.age.weighted, bm.age.weighted), 3) : null,
        top3Share: bm.age.complete && am.age.complete && bm.market.playerValueComplete && am.market.playerValueComplete ? roundOrNull(diffOrNull(am.market.top3Share, bm.market.top3Share), 4) : null,
        unfilledSlots: bm.lineupCoverageKnown && am.lineupCoverageKnown ? diffOrNull(am.unfilledSlots, bm.unfilledSlots) : null
      };
      const otherTeams = scenario.teams.filter(t => String(t.rosterId) !== myId).map(t => {
        const b = bById.get(String(t.rosterId)), a = cById.get(String(t.rosterId));
        if (!b || !a) return { teamId: t.rosterId, teamName: teamLabel(t), lineupPpgBefore: null, lineupPpgAfter: null, lineupDelta: null, changed: scenario.steps.some(s => String(s.teamAId) === String(t.rosterId) || String(s.teamBId) === String(t.rosterId)), evidenceComplete: false };
        const bLineup = b.fullMetrics.lineupComplete ? b.fullMetrics.lineupPpg : null, aLineup = a.fullMetrics.lineupComplete ? a.fullMetrics.lineupPpg : null;
        return { teamId: t.rosterId, teamName: teamLabel(t), lineupPpgBefore: roundOrNull(bLineup, 3), lineupPpgAfter: roundOrNull(aLineup, 3), lineupDelta: bLineup != null && aLineup != null ? round(aLineup - bLineup, 3) : null, changed: scenario.steps.some(s => String(s.teamAId) === String(t.rosterId) || String(s.teamBId) === String(t.rosterId)), evidenceComplete: b.fullMetrics.evidenceComplete === true && a.fullMetrics.evidenceComplete === true };
      });
      const limitations = ['Hypothetical scenario only; the live Sleeper roster is not changed and no transaction is executed.', 'Every scenario assessment is recalculated from its actual hypothetical roster, not from stale cached derived fields.', 'Projections and future-window values come from the shared Vault model and remain deterministic estimates, not probabilities.', 'Unpriced picks and missing player evidence stay unknown; unresolved draft rights remain listed; unknown deltas stay null rather than zero.', 'Partner impact is measured roster compatibility; willingness to trade is unknown.'];
      return {
        schemaVersion: 'vault-strategy-scenario-evaluation-v1', engineVersion: VERSION,
        myRosterId: beforeRow.teamId, teamName: beforeRow.teamName, steps: scenario.steps.length, trades: scenario.steps,
        sourceRevision: scenario.sourceRevision || null, revision: scenario.revision || null,
        recalculatedFromRoster: true,
        baseline: { metrics: compactMetrics(bm), assessment: beforeRow.assessment, leagueContext: beforeRow.leagueContext },
        current: { metrics: compactMetrics(am), assessment: afterRow.assessment, leagueContext: afterRow.leagueContext },
        delta, lineupChanges: lineupChange(bm, am),
        needs: { before: bm.needs, after: am.needs, resolved: bm.needs.filter(p => !am.needs.includes(p)), created: am.needs.filter(p => !bm.needs.includes(p)) },
        unresolvedFutureDraftRights: am.capital.unresolvedRights,
        allTeams: otherTeams,
        comparedWithKeepingRoster: { lineupPpgDelta: delta.lineupPpg, capitalDelta: delta.capitalKnownValue, capitalComplete: capitalValueComplete, futureProductionDelta: delta.futureProduction, marketValueDelta: delta.marketValue, marketValueComplete },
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
      /* Canonical asset-set accounting. Baseline ownership is recorded once;
         inactive snapshots are historical evidence and never enter active counts. */
      const baselinePlayerKeys = new Set(), baselinePickKeys = new Set();
      for (const t of beforeTeams) {
        for (const p of t.plist) {
          const k = assetKey(p);
          if (!k) errors.push({ code: 'invalid-player-identity', rosterId: t.rosterId, message: `Player identity is missing on roster ${t.rosterId}.` });
          else if (baselinePlayerKeys.has(k)) errors.push({ code: 'duplicate-baseline-asset', assetKey: k, message: `Player appears more than once in the baseline asset set: ${k}` });
          else baselinePlayerKeys.add(k);
        }
        for (const p of t.picks) {
          const k = assetKey(p);
          if (!k || !p.identityComplete) errors.push({ code: 'invalid-pick-identity', rosterId: t.rosterId, assetKey: k, message: 'Baseline pick is missing canonical season/round/origin identity.' });
          else if (baselinePickKeys.has(k)) errors.push({ code: 'conflicting-pick-rights', assetKey: k, message: `Pick right appears more than once in the baseline asset set: ${k}` });
          else baselinePickKeys.add(k);
        }
      }
      for (const e of auditLeagueOwnership(beforeTeams)) errors.push({ ...e, baselineAudit: true });
      const expectedPlayers = new Set(baselinePlayerKeys), expectedPicks = new Set(baselinePickKeys);
      const rookieAddedPlayers = new Set(), rookieConvertedPicks = new Set(), voidedPicks = new Set();
      const expansionPlayers = new Set(), expansionPicks = new Set();
      // 0. Rookie draft selections before a later contraction/dispersal.
      const rookieRaw = transition.rookieDraftBeforeDispersal ?? transition.rookiesBeforeDispersal ?? transition.rookieDraft;
      const rookieSelections = Array.isArray(rookieRaw) ? rookieRaw : [];
      for (const sel of rookieSelections) {
        if (!sel || !sel.player || sel.player.id == null) { errors.push({ code: 'invalid-rookie-selection', message: 'Rookie selection needs a player identity.' }); continue; }
        const pickKey = sel.pickKey != null && String(sel.pickKey).trim() !== '' ? String(sel.pickKey).trim() : null;
        let owner = null, pick = null;
        if (pickKey) for (const t of teams) { const hit = t.picks.find(p => assetAliases(p).includes(pickKey)); if (hit) { owner = t; pick = hit; break; } }
        if (!owner) { errors.push({ code: 'rookie-draft-pick-not-found', pickKey, message: `Draft pick not owned by an active franchise: ${pickKey || 'missing key'}` }); continue; }
        const canonicalPick = assetKey(pick);
        if (!canonicalPick || !pick.identityComplete) { errors.push({ code: 'invalid-pick-identity', pickKey, message: 'Rookie draft pick is missing canonical identity.' }); continue; }
        if (rookieConvertedPicks.has(canonicalPick)) { errors.push({ code: 'duplicate-rookie-pick-conversion', pickKey: canonicalPick, message: 'The same draft pick cannot be converted twice.' }); continue; }
        if (!expectedPicks.has(canonicalPick)) { errors.push({ code: 'rookie-draft-pick-not-found', pickKey: canonicalPick, message: 'Rookie draft pick is not in the active pick universe.' }); continue; }
        const player = normalizePlayer(sel.player);
        const playerKey = assetKey(player);
        if (!playerKey) { errors.push({ code: 'invalid-rookie-selection', message: 'Rookie player identity is missing.' }); continue; }
        if (expectedPlayers.has(playerKey)) { errors.push({ code: 'duplicate-rookie-player', playerKey, message: `Rookie player identity already exists in the asset universe: ${playerKey}` }); continue; }
        owner.picks = owner.picks.filter(p => p !== pick);
        owner.plist = [...owner.plist, player];
        owner.assets = [...owner.plist, ...owner.picks];
        rookieConvertedPicks.add(canonicalPick); expectedPicks.delete(canonicalPick);
        expectedPlayers.add(playerKey); rookieAddedPlayers.add(playerKey);
        appliedRookieSelections.push({ pickKey: canonicalPick, inputPickKey: pickKey, rosterId: owner.rosterId, player: assetBrief(player) });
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
        for (const p of t.plist) {
          const k = assetKey(p);
          if (!k) errors.push({ code: 'invalid-expansion-asset', rosterId: t.rosterId, message: 'Expansion player is missing identity.' });
          else if (expectedPlayers.has(k)) errors.push({ code: 'conflicting-asset-ownership', assetKey: k, rosterId: t.rosterId, message: `Expansion player duplicates an existing asset identity: ${k}` });
          else { expectedPlayers.add(k); expansionPlayers.add(k); }
        }
        for (const p of t.picks) {
          const k = assetKey(p);
          if (!k || !p.identityComplete) errors.push({ code: 'invalid-pick-identity', rosterId: t.rosterId, assetKey: k, message: 'Expansion pick is missing canonical identity.' });
          else if (expectedPicks.has(k)) errors.push({ code: 'conflicting-pick-rights', assetKey: k, rosterId: t.rosterId, message: `Expansion pick duplicates an existing pick right: ${k}` });
          else { expectedPicks.add(k); expansionPicks.add(k); }
        }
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
          const dissolveSet = new Set(dissolve.map(String));
          const dissolved = teams.filter(t => dissolveSet.has(String(t.rosterId)));
          const remaining = teams.filter(t => !dissolveSet.has(String(t.rosterId)));
          const recipientIds = new Set(remaining.map(t => String(t.rosterId)));
          if (contraction.toTeams != null && remaining.length !== contraction.toTeams && !errors.length) warnings.push(`Contraction leaves ${remaining.length} active franchises; target was ${contraction.toTeams}.`);
          const board = transition.dispersal && Array.isArray(transition.dispersal.order) ? dispersalBoard({ rosterIds: transition.dispersal.order, rounds: transition.dispersal.rounds || 4, style: transition.dispersal.style || 'snake' }) : null;
          if (transition.dispersal && transition.dispersal.order && board && !board.ok) errors.push({ code: 'invalid-dispersal-board', message: board.error });
          const dispersal = transition.dispersal || null;
          const assignmentsRaw = dispersal && dispersal.assignments;
          if (assignmentsRaw != null && !Array.isArray(assignmentsRaw)) errors.push({ code: 'invalid-dispersal-assignments', message: 'Dispersal assignments must be an explicit array.' });
          if (!dispersal || !(Array.isArray(assignmentsRaw) || dispersal.auction || dispersal.method)) {
            requiresRules.push({ rule: 'dispersal-method', message: 'Dissolved assets and future pick rights require explicit dispersal assignments or auction records; no allocation was inferred.' });
          }
          const taken = new Set(), disposition = new Map(), dispersalPickTarget = new Map();
          const assignments = Array.isArray(assignmentsRaw) ? assignmentsRaw : [];
          const budgets = dispersal && dispersal.budgets && typeof dispersal.budgets === 'object' ? dispersal.budgets : null;
          const spent = {};
          const ownerPool = dissolved.flatMap(t => [...t.plist, ...t.picks].map(a => ({ owner: t, asset: a, key: assetKey(a) })));
          for (const h of ownerPool) if (!h.key) errors.push({ code: 'invalid-dissolved-asset-identity', fromRosterId: h.owner.rosterId, assetType: h.asset && h.asset.type, message: 'Dissolved asset is missing canonical identity for conservation.' });
          for (const asg of assignments) {
            const to = asg && (asg.toRosterId ?? asg.to);
            const keyRaw = asg && (asg.assetKey ?? asg.key);
            const key = keyRaw == null ? '' : String(keyRaw).trim();
            if (!key || to == null) { errors.push({ code: 'invalid-dispersal-assignment', message: 'Each dispersal assignment needs assetKey and toRosterId.' }); continue; }
            if (!recipientIds.has(String(to))) { errors.push({ code: 'dispersal-recipient-invalid', toRosterId: to, message: 'Dispersal recipient must be an active remaining franchise.' }); continue; }
            const hits = ownerPool.filter(x => x.key && assetAliases(x.asset).includes(key));
            if (!hits.length) { errors.push({ code: 'dispersal-asset-not-in-dissolved-pool', assetKey: key, message: 'Assigned asset is not owned by a dissolved franchise.' }); continue; }
            if (hits.length > 1) { errors.push({ code: 'conflicting-pick-rights', assetKey: key, message: 'Assigned asset alias matches more than one dissolved asset.' }); continue; }
            const hit = hits[0];
            const canonical = hit.key;
            if (!canonical) { errors.push({ code: 'invalid-dissolved-asset-identity', assetKey: key, message: 'Assigned asset has no canonical identity.' }); continue; }
            if (taken.has(canonical)) { errors.push({ code: 'dispersal-duplicate-asset', assetKey: key, message: 'Asset assigned more than once.' }); continue; }
            const price = Contracts.nonNegativeNumber(asg.price ?? asg.bid);
            const auctionMode = !!(dispersal.auction === true || dispersal.method === 'auction' || budgets);
            if (auctionMode) {
              if (price == null) { errors.push({ code: 'dispersal-price-missing', assetKey: key, message: 'Auction dispersal requires an explicit non-negative price/bid.' }); continue; }
              if (budgets) {
                const budget = Contracts.nonNegativeNumber(budgets[String(to)] ?? budgets[to]);
                if (budget == null) { errors.push({ code: 'dispersal-budget-missing', toRosterId: to, message: 'Recipient budget is required for auction dispersal.' }); continue; }
                if ((spent[String(to)] || 0) + price > budget) { errors.push({ code: 'dispersal-budget-exceeded', toRosterId: to, message: 'Auction assignment exceeds recipient budget.' }); continue; }
                spent[String(to)] = (spent[String(to)] || 0) + price;
              }
            }
            taken.add(canonical); disposition.set(canonical, 'assigned');
            if (hit.asset.type === 'pick') dispersalPickTarget.set(canonical, String(to));
            const target = remaining.find(t => String(t.rosterId) === String(to));
            if (hit.asset.type === 'pick') target.picks = [...target.picks, hit.asset]; else target.plist = [...target.plist, hit.asset];
            target.assets = [...target.plist, ...target.picks];
            explicitAssignments.push({ assetKey: canonical, fromRosterId: hit.owner.rosterId, toRosterId: target.rosterId, price: price ?? null, type: hit.asset.type });
          }
          // Future pick rights: explicit reassignment/void only, including rights
          // still sitting in the dissolved pool; otherwise they remain unresolved.
          const pickTreatment = transition.pickTreatment || (dispersal && dispersal.pickTreatment) || null;
          let pickTreatmentApplied = false;
          const pickTreatmentReassigned = new Set(), pickTreatmentVoided = new Set(), voidedAliases = new Set();
          const findPickAnywhere = keyRaw => {
            const key = String(keyRaw == null ? '' : keyRaw).trim();
            if (!key) return null;
            for (const t of remaining) {
              const p = t.picks.find(pk => assetAliases(pk).includes(key));
              if (p) return { owner: t, pick: p, active: true, key: assetKey(p) };
            }
            for (const h of ownerPool) {
              if (h.asset.type !== 'pick' || !h.key || taken.has(h.key)) continue;
              if (assetAliases(h.asset).includes(key)) return { owner: null, dissolvedOwner: h.owner, pick: h.asset, active: false, key: h.key };
            }
            return null;
          };
          if (pickTreatment) {
            const hasAssign = !!(pickTreatment.assignments && typeof pickTreatment.assignments === 'object' && !Array.isArray(pickTreatment.assignments));
            const hasVoid = !!(pickTreatment.mode === 'void' && Array.isArray(pickTreatment.pickKeys));
            if (pickTreatment.assignments != null && !hasAssign) errors.push({ code: 'invalid-pick-treatment', message: 'pickTreatment.assignments must be an explicit object map of pick keys to active recipients.' });
            if (pickTreatment.mode === 'void' && !Array.isArray(pickTreatment.pickKeys)) errors.push({ code: 'invalid-pick-treatment', message: 'Void pick treatment needs an explicit pickKeys array.' });
            if (!hasAssign && !hasVoid) errors.push({ code: 'invalid-pick-treatment', message: 'Pick treatment is incomplete or unsupported; supply explicit assignments or void pickKeys.' });
            if (hasAssign) {
              pickTreatmentApplied = true;
              for (const [pkRaw, to] of Object.entries(pickTreatment.assignments)) {
                const pk = String(pkRaw == null ? '' : pkRaw).trim();
                if (!pk || to == null) { errors.push({ code: 'invalid-pick-treatment', pickKey: pk, message: 'Pick reassignment needs a pick key and active recipient.' }); continue; }
                if (!recipientIds.has(String(to))) { errors.push({ code: 'pick-treatment-recipient-invalid', pickKey: pk, message: 'Pick reassignment target must be active.' }); continue; }
                const hit = findPickAnywhere(pk);
                if (!hit) { errors.push({ code: 'pick-treatment-not-found', pickKey: pk, message: 'Pick treatment references an unowned or unavailable pick.' }); continue; }
                const canonical = hit.key;
                if (dispersalPickTarget.has(canonical)) { errors.push({ code: 'conflicting-pick-rights', pickKey: canonical, message: 'Pick was already allocated by dispersal; pickTreatment cannot reassign it again.' }); continue; }
                if (pickTreatmentReassigned.has(canonical)) { errors.push({ code: 'duplicate-pick-treatment', pickKey: canonical, message: 'Pick reassignment appears more than once.' }); continue; }
                if (hit.active && String(hit.owner.rosterId) === String(to)) { errors.push({ code: 'pick-treatment-no-op', pickKey: canonical, message: 'Pick reassignment targets its current owner.' }); continue; }
                const target = remaining.find(t => String(t.rosterId) === String(to));
                if (hit.active) {
                  hit.owner.picks = hit.owner.picks.filter(p => p !== hit.pick); hit.owner.assets = [...hit.owner.plist, ...hit.owner.picks];
                } else {
                  taken.add(canonical); disposition.set(canonical, 'reassigned');
                }
                target.picks = [...target.picks, hit.pick]; target.assets = [...target.plist, ...target.picks];
                pickTreatmentReassigned.add(canonical);
                pickActions.push({ pickKey: canonical, action: 'explicit-reassignment', fromRosterId: hit.active ? hit.owner.rosterId : hit.dissolvedOwner.rosterId, toRosterId: target.rosterId });
              }
            }
            if (hasVoid) {
              pickTreatmentApplied = true;
              const seenVoidInput = new Set();
              for (const pkRaw of pickTreatment.pickKeys) {
                const pk = String(pkRaw == null ? '' : pkRaw).trim();
                if (!pk) { errors.push({ code: 'invalid-pick-treatment', message: 'Void treatment contains an empty pick key.' }); continue; }
                if (seenVoidInput.has(pk)) { errors.push({ code: 'duplicate-pick-treatment', pickKey: pk, message: 'Void treatment repeats a pick key.' }); continue; }
                seenVoidInput.add(pk);
                const hit = findPickAnywhere(pk);
                if (!hit) {
                  if (voidedAliases.has(pk)) errors.push({ code: 'duplicate-pick-treatment', pickKey: pk, message: 'Pick was already voided.' });
                  else errors.push({ code: 'pick-treatment-not-found', pickKey: pk, message: 'Void treatment references an unowned or unavailable pick.' });
                  continue;
                }
                const canonical = hit.key;
                if (pickTreatmentReassigned.has(canonical)) { errors.push({ code: 'contradictory-pick-treatment', pickKey: canonical, message: 'The same pick cannot be explicitly reassigned and voided.' }); continue; }
                if (pickTreatmentVoided.has(canonical)) { errors.push({ code: 'duplicate-pick-treatment', pickKey: canonical, message: 'Pick was already voided.' }); continue; }
                if (hit.active) {
                  hit.owner.picks = hit.owner.picks.filter(p => p !== hit.pick); hit.owner.assets = [...hit.owner.plist, ...hit.owner.picks];
                } else {
                  taken.add(canonical); disposition.set(canonical, 'voided');
                }
                pickTreatmentVoided.add(canonical); voidedPicks.add(canonical);
                for (const al of assetAliases(hit.pick)) voidedAliases.add(al);
                pickActions.push({ pickKey: canonical, action: 'explicit-void', fromRosterId: hit.active ? hit.owner.rosterId : hit.dissolvedOwner.rosterId });
              }
            }
          }
          // Any remaining active-owned pick whose original franchise dissolved keeps that historical origin and is listed, never zeroed.
          for (const id of dissolve) for (const t of remaining) for (const p of t.picks.filter(pk => String(pk.original) === String(id) && !dispersalPickTarget.has(assetKey(pk)))) {
            unresolvedFuturePickRights.push({ pickKey: assetKey(p), originalFranchise: id, currentOwnerRosterId: t.rosterId, season: p.season, round: p.round, valueKnown: !!p.valueKnown, value: p.valueKnown ? p.value : null, status: 'original-franchise-dissolved', treatment: pickTreatmentApplied ? 'historical-origin-after-explicit-treatment' : 'ownership-rule-not-inferred' });
          }
          if (dispersal && (Array.isArray(dispersal.assignments) || dispersal.auction) && unresolvedFuturePickRights.length) {
            warnings.push('Remaining future picks whose original franchise dissolved keep their historical origin label and stay listed; ownership/void rules were not inferred for them.');
          }
          if (unresolvedFuturePickRights.some(r => r.treatment === 'ownership-rule-not-inferred')) {
            requiresRules.push({ rule: 'future-pick-right-treatment', message: 'Future draft rights whose original franchise dissolved need explicit pickTreatment (reassign or void) before the plan is ready; ownership was not inferred.' });
          }
          for (const h of ownerPool) {
            if (h.key && taken.has(h.key)) continue;
            const row = { assetKey: h.key || null, type: h.asset.type, name: h.asset.name, fromRosterId: h.owner.rosterId, valueKnown: !!h.asset.valueKnown, value: h.asset.valueKnown ? h.asset.value : null, status: 'unresolved-after-dispersal', requiresRule: 'dispersal-assignment' };
            unresolvedAssets.push(row);
          }
          /* Inactive snapshots preserve history only. They intentionally do not
             carry live plist/picks/assets fields, so they cannot be mistaken for
             active ownership or double-counted in conservation checks. */
          for (const d of dissolved) {
            const snap = { rosterId: d.rosterId, franchiseId: d.franchiseId ?? d.rosterId, formerRosterIds: Array.isArray(d.formerRosterIds) ? [...d.formerRosterIds] : [], teamName: teamLabel(d), lastOwnerId: d.ownerId ?? null };
            for (const k of ['record', 'ownershipHistory', 'history', 'archive', 'managerHistory', 'historicalStats', 'championshipHistory']) if (d[k] !== undefined) snap[k] = d[k];
            Object.assign(snap, { inactiveReason: 'contraction', historicalSnapshot: true, activeOwnership: false, assetsSnapshot: d.assets.map(assetBrief), historyPreserved: true });
            inactiveFranchises.push(snap);
          }
          teams = remaining;
          continuity.push({ type: 'contraction', dissolvedRosterIds: dissolve, remainingRosterIds: remaining.map(t => t.rosterId), explicitAssignments: explicitAssignments.length, unresolvedAssets: unresolvedAssets.length, historyPreserved: true });
          const dissolvedInBaseline = dissolved.every(d => beforeHistory.has(String(d.rosterId)) || (Array.isArray(d.formerRosterIds) && d.formerRosterIds.some(x => beforeHistory.has(String(x)))));
          if (dissolve.length && !dissolvedInBaseline) warnings.push('Contraction references a roster not present in the baseline snapshot.');
        }
      }
      // 5. Final validations and canonical-set conservation.
      const rosterIds = teams.map(t => String(t.rosterId));
      if (new Set(rosterIds).size !== rosterIds.length) errors.push({ code: 'duplicate-roster-ids', message: 'Transition produced duplicate roster IDs.' });
      /* Re-audit active ownership after all moves; conflicts remain failures. */
      for (const e of auditLeagueOwnership(teams)) if (!errors.some(x => x.code === e.code && x.asset === e.asset)) errors.push({ ...e, afterTransition: true });
      const activeAssetKeys = new Set(), activePlayerOwners = new Map(), activePickOwners = new Map();
      let duplicateActivePlayers = false, duplicateActivePicks = false;
      for (const t of teams) {
        for (const p of t.plist) {
          const k = assetKey(p);
          if (!k) { errors.push({ code: 'invalid-player-identity', rosterId: t.rosterId, message: `Active player on roster ${t.rosterId} lacks canonical identity.` }); continue; }
          if (activeAssetKeys.has(k)) { duplicateActivePlayers = true; errors.push({ code: 'duplicate-active-asset', assetKey: k, message: 'Player appears on more than one active franchise after transition.' }); }
          else { activeAssetKeys.add(k); activePlayerOwners.set(k, String(t.rosterId)); }
        }
        for (const p of t.picks) {
          const k = assetKey(p);
          if (!k || !p.identityComplete) { errors.push({ code: 'invalid-pick-identity', rosterId: t.rosterId, assetKey: k, message: `Active pick on roster ${t.rosterId} lacks canonical identity.` }); continue; }
          if (activeAssetKeys.has(k)) {
            duplicateActivePicks = true;
            errors.push({ code: 'duplicate-active-asset', assetKey: k, message: 'Pick right appears more than once in active ownership after transition.' });
            errors.push({ code: 'conflicting-pick-rights', assetKey: k, message: 'Conflicting active pick rights after transition.' });
          } else { activeAssetKeys.add(k); activePickOwners.set(k, String(t.rosterId)); }
        }
      }
      const unresolvedPlayerKeys = new Map(), unresolvedPickKeys = new Map();
      for (const row of unresolvedAssets) {
        const k = row.assetKey;
        if (!k) continue;
        if (activeAssetKeys.has(k)) errors.push({ code: 'unresolved-also-active', assetKey: k, message: 'Unresolved asset is also counted as active ownership.' });
        if (row.type === 'player') {
          if (unresolvedPlayerKeys.has(k)) errors.push({ code: 'duplicate-unresolved-asset', assetKey: k, message: 'Unresolved player appears more than once.' });
          else unresolvedPlayerKeys.set(k, row);
        } else if (row.type === 'pick') {
          if (unresolvedPickKeys.has(k)) errors.push({ code: 'duplicate-unresolved-asset', assetKey: k, message: 'Unresolved pick right appears more than once.' });
          else unresolvedPickKeys.set(k, row);
        }
      }
      const briefKey = a => a && (a.key || a._key || (a.type === 'pick' ? (a.season != null && a.round != null && a.original ? `pick:${a.season}-${a.round}-${a.original}` : null) : (a.id != null ? `player:${a.id}` : null)));
      let inactiveSnapshotAssets = 0, inactiveSnapshotPlayers = 0, inactiveSnapshotPicks = 0;
      let inactiveSnapshotsProper = true;
      for (const snap of inactiveFranchises) {
        if (snap.activeOwnership !== false || snap.historicalSnapshot !== true || Array.isArray(snap.plist) || Array.isArray(snap.picks) || snap.assets !== undefined) { inactiveSnapshotsProper = false; errors.push({ code: 'inactive-snapshot-active-ownership', rosterId: snap.rosterId, message: 'Inactive franchise snapshot must be historical-only and must not carry live ownership arrays.' }); }
        const list = Array.isArray(snap.assetsSnapshot) ? snap.assetsSnapshot : [];
        inactiveSnapshotAssets += list.length;
        inactiveSnapshotPlayers += list.filter(a => a.type === 'player').length;
        inactiveSnapshotPicks += list.filter(a => a.type === 'pick').length;
        for (const a of list) if (!briefKey(a)) errors.push({ code: 'invalid-snapshot-asset-identity', rosterId: snap.rosterId, message: 'Inactive snapshot asset lacks canonical identity.' });
      }
      const setEq = (a, b) => a.size === b.size && [...a].every(k => b.has(k));
      const activePlayerSet = new Set(activePlayerOwners.keys()), activePickSet = new Set(activePickOwners.keys());
      const unresolvedPlayerSet = new Set(unresolvedPlayerKeys.keys()), unresolvedPickSet = new Set(unresolvedPickKeys.keys());
      const playerUnion = new Set([...activePlayerSet, ...unresolvedPlayerSet]);
      const playerDisjoint = [...activePlayerSet].every(k => !unresolvedPlayerSet.has(k));
      const playersConserved = playerDisjoint && !duplicateActivePlayers && setEq(playerUnion, expectedPlayers);
      const pickDisjoint = [...activePickSet].every(k => !unresolvedPickSet.has(k) && !voidedPicks.has(k)) && [...unresolvedPickSet].every(k => !voidedPicks.has(k));
      const pickUnion = new Set([...activePickSet, ...unresolvedPickSet, ...voidedPicks]);
      const picksConserved = pickDisjoint && !duplicateActivePicks && setEq(pickUnion, expectedPicks) && [...voidedPicks].every(k => expectedPicks.has(k));
      const conserved = playersConserved && picksConserved;
      if (!playersConserved) errors.push({ code: 'player-conservation-failed', missing: [...expectedPlayers].filter(k => !playerUnion.has(k)), extra: [...playerUnion].filter(k => !expectedPlayers.has(k)), message: 'Player conservation failed: active plus unresolved players do not exactly partition the expected canonical player universe.' });
      if (!picksConserved) errors.push({ code: 'pick-conservation-failed', missing: [...expectedPicks].filter(k => !pickUnion.has(k)), extra: [...pickUnion].filter(k => !expectedPicks.has(k)), message: 'Pick conservation failed: active, unresolved and explicitly voided picks do not exactly partition the expected canonical pick universe.' });
      let historyPreserved = true;
      for (const t of beforeTeams) {
        const originalId = String(t.rosterId);
        const activeMatch = teams.find(x => String(x.rosterId) === originalId || (Array.isArray(x.formerRosterIds) && x.formerRosterIds.map(String).includes(originalId)));
        const inactiveMatch = inactiveFranchises.find(x => String(x.rosterId) === originalId || (Array.isArray(x.formerRosterIds) && x.formerRosterIds.map(String).includes(originalId)));
        const after = activeMatch || inactiveMatch;
        if (!after) { historyPreserved = false; warnings.push(`Franchise ${originalId} missing from active teams and inactive history.`); errors.push({ code: 'franchise-missing-after-transition', rosterId: originalId, message: `Franchise ${originalId} is missing after transition.` }); continue; }
        if (beforeHistory.get(originalId) !== historyFingerprint(after)) { historyPreserved = false; warnings.push(`Historical stats fingerprint changed for roster ${originalId}.`); errors.push({ code: 'historical-stats-changed', rosterId: originalId, message: 'Historical statistics were modified by the transition.' }); }
      }
      const validation = {
        duplicateRosterIds: new Set(rosterIds).size !== rosterIds.length,
        duplicateActiveAssets: errors.some(e => e.code === 'duplicate-active-asset'),
        historyPreserved,
        assetCounts: {
          beforePlayers: baselinePlayerKeys.size, appliedRookieSelections: appliedRookieSelections.length,
          rookiesAdded: rookieAddedPlayers.size, convertedRookiePicks: rookieConvertedPicks.size,
          expansionPlayers: expansionPlayers.size, expansionPicks: expansionPicks.size,
          expectedPlayers: expectedPlayers.size, expectedPicks: expectedPicks.size,
          afterActivePlayers: activePlayerSet.size, activePlayers: activePlayerSet.size, afterActivePicks: activePickSet.size, activePicks: activePickSet.size,
          dissolvedPlayers: inactiveSnapshotPlayers, inactiveSnapshotPlayers, unresolvedDissolvedPlayers: unresolvedPlayerSet.size, unresolvedPlayers: unresolvedPlayerSet.size,
          unresolvedPicks: unresolvedPickSet.size, voidedPicks: voidedPicks.size, beforePicks: baselinePickKeys.size,
          inactiveSnapshotAssets, conserved,
          playersConserved, picksConserved
        },
        conservation: {
          playersConserved, picksConserved, conserved,
          activePlayerCount: activePlayerSet.size, unresolvedPlayerCount: unresolvedPlayerSet.size,
          activePickCount: activePickSet.size, unresolvedPickCount: unresolvedPickSet.size, voidedPickCount: voidedPicks.size, convertedRookiePickCount: rookieConvertedPicks.size,
          expectedPlayerCount: expectedPlayers.size, expectedPickCount: expectedPicks.size,
          inactiveSnapshotsHistoricalOnly: inactiveSnapshotsProper, inactiveSnapshotAssetsExcludedFromActive: true
        },
        inactiveSnapshot: { count: inactiveFranchises.length, assetsListed: inactiveSnapshotAssets, players: inactiveSnapshotPlayers, picks: inactiveSnapshotPicks, historicalOnly: inactiveSnapshotsProper, excludedFromActiveCounts: true },
        unresolvedFuturePickRights: unresolvedFuturePickRights.length, requiresRules: requiresRules.map(r => r.rule),
        structurallyValid: null, rulesComplete: requiresRules.length === 0, readyForHypotheticalExecution: null, status: null, completeness: null
      };
      /* Explicit completion states replace the ambiguous Vault 4.6 ok flag. ok now
         means ready for hypothetical execution only: no validation or conservation
         errors and no unresolved rules, assignments or expansion definitions. */
      const structurallyValid = errors.length === 0 && conserved && historyPreserved && inactiveSnapshotsProper;
      const conservationFailure = !conserved || !historyPreserved || !inactiveSnapshotsProper || errors.some(e => /conservation|duplicate-active|conflicting|unresolved-also-active|inactive-snapshot-active-ownership/.test(e.code || ''));
      const changedSomething = teams.length !== beforeTeams.length || continuity.length > 0 || appliedRookieSelections.length > 0 || explicitAssignments.length > 0 || pickActions.length > 0;
      const rulesIncomplete = requiresRules.length > 0;
      const assignmentsIncomplete = unresolvedAssets.length > 0 || unresolvedExpansion.length > 0;
      const readyForHypotheticalExecution = structurallyValid && !rulesIncomplete && !assignmentsIncomplete;
      const status = !structurallyValid
        ? (conservationFailure ? 'conservation-failure' : 'invalid-plan')
        : rulesIncomplete ? 'rules-incomplete'
          : assignmentsIncomplete ? 'assignments-incomplete'
            : changedSomething ? 'ready-for-hypothetical-execution' : 'structurally-valid';
      const completeness = { errors: errors.length, requiresRules: requiresRules.length, unresolvedAssets: unresolvedAssets.length, unresolvedExpansion: unresolvedExpansion.length, unresolvedFuturePickRights: unresolvedFuturePickRights.length };
      validation.structurallyValid = structurallyValid;
      validation.readyForHypotheticalExecution = readyForHypotheticalExecution;
      validation.status = status;
      validation.completeness = completeness;
      return {
        schemaVersion: 'vault-league-transition-v2', engineVersion: VERSION, ok: readyForHypotheticalExecution, structurallyValid, readyForHypotheticalExecution, status, completeness, hypothetical: true, errors, warnings, requiresRules,
        beforeTeamCount: beforeTeams.length, afterTeamCount: teams.length, teams, inactiveFranchises, continuity, appliedRookieSelections, explicitAssignments, pickActions,
        dispersal: { board: transition.dispersal && transition.dispersal.order ? dispersalBoard({ rosterIds: transition.dispersal.order, rounds: transition.dispersal.rounds || 4, style: transition.dispersal.style || 'snake' }) : null, assignments: explicitAssignments, budgetsUsed: explicitAssignments.reduce((m, a) => { if (a.price != null) m[a.toRosterId] = (m[a.toRosterId] || 0) + a.price; return m; }, {}) },
        unresolvedAssets, unresolvedFuturePickRights, unresolvedExpansion, validation,
        preserved: { historicalStats: historyPreserved, sourceTeamsUnmodified: true },
        note: 'Hypothetical transition plan only. Original league objects are not modified; missing ownership, dispersal or expansion rules are never inferred. ok is true only when status is ready-for-hypothetical-execution (or structurally-valid with no requested change); rules-incomplete, assignments-incomplete, invalid-plan and conservation-failure are never ready.'
      };
    }
    function applyDispersal(input = {}) {
      const prev = input.transition || {};
      const contraction = { ...(prev.contraction || {}), ...(input.contraction || {}) };
      const dissolveIds = input.dissolvedRosterIds ?? input.dissolveRosterIds ?? contraction.dissolveRosterIds;
      if (dissolveIds != null) contraction.dissolveRosterIds = dissolveIds;
      const toTeams = input.toTeams ?? contraction.toTeams;
      if (toTeams != null) contraction.toTeams = toTeams;
      const rookieSelections = input.rookieDraftBeforeDispersal ?? input.rookiesBeforeDispersal ?? prev.rookieDraftBeforeDispersal ?? prev.rookiesBeforeDispersal;
      return transitionPlan({
        ...input,
        transition: {
          ...prev, contraction,
          dispersal: input.dispersal ?? prev.dispersal,
          pickTreatment: input.pickTreatment ?? prev.pickTreatment,
          sequence: input.sequence ?? prev.sequence,
          rosterIdChanges: input.rosterIdChanges ?? prev.rosterIdChanges,
          managerReplacements: input.managerReplacements ?? prev.managerReplacements,
          vacantRosterIds: input.vacantRosterIds ?? prev.vacantRosterIds,
          rookieDraftBeforeDispersal: rookieSelections
        }
      });
    }


    const api = {
      SEARCH_PRESETS, normalizeConstraints, optimizeTrades, createOptimizerJob, partnerIntelligence,
      RECOMMENDATION_MODES, RECOMMENDATION_POLICY_VERSION, normalizeRecommendationMode, modeEligibilityFor,
      createScenario, replayScenario, applyScenarioTrade, undoScenario, resetScenario, evaluateScenario, compareScenarios, validateSavedScenario, teamsRevision, scenarioRevisionInfo,
      dispersalBoard, transitionPlan, applyDispersal,
      scenarioSchema: SCENARIO_SCHEMA, savedScenarioSchema: SAVED_SCENARIO_SCHEMA
    };
    return Object.freeze(api);
  }
  if (typeof module === 'object' && module.exports) module.exports = factory;
  else if (root) {
    const coreApi = root.VaultStrategyCore;
    if (!coreApi) throw new Error('VaultStrategyCore must load before vault strategy optimizer');
    const vaultCore = (typeof Vault !== 'undefined' && Vault) || root.Vault;
    const contracts = (typeof VaultContracts !== 'undefined' && VaultContracts) || root.VaultContracts;
    root.VaultStrategyOptimizer = factory(vaultCore, contracts, { DynastyIntelligence: root.DynastyIntelligence }, coreApi);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
