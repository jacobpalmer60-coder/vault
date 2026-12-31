/* Vault 4.6 strategy facade. Composes strategy-core.js (shared Vault math, assessment,
   validation and evidence) with strategy-optimizer.js (bounded optimizer, partner search,
   scenario workspace and league transitions) into the single VaultStrategy API.
   Evidence-only pages should load strategy-core.js + strategy-evidence-ui.js directly
   and skip this facade and strategy-optimizer.js. Node callers keep using this file. */
(function (root) {
  function compose(core, opt) {
    if (!core || !opt) throw new Error('Vault strategy core and optimizer modules are required');
    const api = {
      version: core.version, schemaVersion: core.schemaVersion, OBJECTIVES: core.OBJECTIVES, objectiveProfiles: core.OBJECTIVES, objectiveId: core.objectiveId,
      OBJECTIVE_POLICIES: core.OBJECTIVE_POLICIES, DEFAULT_OBJECTIVE_POLICY: core.DEFAULT_OBJECTIVE_POLICY, objectivePolicyId: core.objectivePolicyId,
      RECOMMENDATION_MODES: opt.RECOMMENDATION_MODES, RECOMMENDATION_POLICY_VERSION: opt.RECOMMENDATION_POLICY_VERSION, normalizeRecommendationMode: opt.normalizeRecommendationMode, modeEligibilityFor: opt.modeEligibilityFor,
      normalizeTeam: core.normalizeTeam, normalizeTeams: core.normalizeTeams, computeTeamMetrics: core.computeTeamMetrics, compactMetrics: core.compactMetrics, assessLeague: core.assessLeague, assessTeam: core.assessTeam,
      validateTrade: core.validateTrade, applyTrade: core.applyTrade, optimizeTrades: opt.optimizeTrades, createOptimizerJob: opt.createOptimizerJob, normalizeConstraints: opt.normalizeConstraints, SEARCH_PRESETS: opt.SEARCH_PRESETS, DEFAULT_CONSTRAINTS: core.DEFAULT_CONSTRAINTS, partnerIntelligence: opt.partnerIntelligence,
      auditLeagueOwnership: core.auditLeagueOwnership,
      createScenario: opt.createScenario, replayScenario: opt.replayScenario, applyScenarioTrade: opt.applyScenarioTrade, undoScenario: opt.undoScenario, resetScenario: opt.resetScenario, evaluateScenario: opt.evaluateScenario, compareScenarios: opt.compareScenarios, validateSavedScenario: opt.validateSavedScenario, teamsRevision: opt.teamsRevision, scenarioRevisionInfo: opt.scenarioRevisionInfo,
      playerEvidence: core.playerEvidence, playerEvidenceSummary: core.playerEvidenceSummary, renderPlayerEvidenceHtml: core.renderPlayerEvidenceHtml, trendFromSeries: core.trendFromSeries,
      rookieProductionAnalysis: core.rookieProductionAnalysis, unresolvedFutureDraftRights: core.unresolvedFutureDraftRights, draftCapitalConcentration: core.draftCapitalConcentration, draftIntelligence: core.draftIntelligence,
      managerEffectiveness: core.managerEffectiveness, renderManagerEffectivenessHtml: core.renderManagerEffectivenessHtml,
      dispersalBoard: opt.dispersalBoard, transitionPlan: opt.transitionPlan, applyDispersal: opt.applyDispersal,
      probabilityResearch: core.probabilityResearch, deterministicOutlook: core.deterministicOutlook, validateGoldReceipt: core.validateGoldReceipt, evaluateSkatPackPortfolio: core.evaluateSkatPackPortfolio,
      limits: { maxSearchEvaluationsDefault: 240, maxSearchDeadlineMsDefault: 350, maxScenarioSteps: 24, maxSavedScenarioSteps: 24, savedScenarioSchema: opt.savedScenarioSchema }
    };
    return Object.freeze(api);
  }
  if (typeof module === 'object' && module.exports) {
    const coreFactory = require('./strategy-core.js');
    const optFactory = require('./strategy-optimizer.js');
    module.exports = function factory(Vault, Contracts, deps) {
      if (!Vault) throw new Error('Vault core is required');
      Contracts = Contracts || root.VaultContracts;
      if (!Contracts) throw new Error('Vault contracts are required');
      deps = deps || {};
      const coreApi = coreFactory(Vault, Contracts, deps);
      const optApi = optFactory(Vault, Contracts, deps, coreApi);
      return compose(coreApi, optApi);
    };
  } else if (root) {
    root.VaultStrategy = compose(root.VaultStrategyCore, root.VaultStrategyOptimizer);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
