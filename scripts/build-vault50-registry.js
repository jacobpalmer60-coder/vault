#!/usr/bin/env node
/* Vault 5.0 analytical registry builder.
   Inventories major analytical functions with machine-readable metadata, verifies
   existence in source and runs a small set of independent reference checks.
   Writes docs/audit/vault50/analytical-registry.json and .md.
   Registry entries describe existing behavior; they do not change pricing, grading
   weights or any formula. */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const C = require(path.join(ROOT, 'vault-contracts.js'));
const { loadVault } = require(path.join(ROOT, 'scripts', 'lib-market.js'));
const V = loadVault();
const DI = require(path.join(ROOT, 'dynasty-intelligence.js'));
const S = require(path.join(ROOT, 'strategy-engine.js'))(V, C, { DynastyIntelligence: DI });
const TeamImpact = require(path.join(ROOT, 'team-impact.js'));
const LeagueIntel = require(path.join(ROOT, 'league-intelligence.js'));
const TradeOutcomes = require(path.join(ROOT, 'trade-outcomes.js'));
const PackagePricing = require(path.join(ROOT, 'package-pricing.js'));
const managerAudit = require(path.join(ROOT, 'manager-audit.js'));
const AssetLifecycle = require(path.join(ROOT, 'asset-lifecycle.js'));

const entries = [
  {
    id: 'vault.fairnessBucket', file: 'vault-core.js', symbol: 'fairnessBucket', match: /fairnessBucket\s*\(pctDiff\s*,\s*fitA\s*,\s*fitB\)/,
    name: 'Vault fairness band and fit bucket', category: 'formula',
    definition: 'Converts an absolute market-value percentage gap into the validated Fair/Lopsided/Unfair band and, inside Fair, upgrades by roster fit.',
    formula: 'pctDiff >= 41 -> Unfair; pctDiff >= 14 -> Lopsided; fitA <= -2 or fitB <= -2 -> Fair; both fit >= 2 -> Great; one fit >= 2 -> Good; else Fair (thresholds VAULT_CONFIG.FAIR_PCT=14, LOPSIDED_PCT=41, GOOD_FIT_THRESHOLD=2).',
    inputs: ['pctDiff (absolute % gap)', 'fitA (roster fit points side A)', 'fitB (roster fit points side B)'], units: '% gap and fit points', denominator: 'Additive asset values in the percentage gap; fit is separate point scale',
    coverage: 'Complete for any finite percentage and fit inputs', unknownSemantics: 'Non-finite pctDiff falls through threshold checks; callers are responsible for supplying known values. Missing grade-side fit is passed as 0 by strategy market pricing.',
    assumptions: ['Thresholds are provisional validated legacy cutoffs retained for continuity, not re-fitted to every new price model.'], outputs: ['Fair', 'Lopsided', 'Unfair', 'Good', 'Great'],
    consumers: ['Vault.priceWord', 'strategy-optimizer market fairness band (policy side only)', 'official trade verdict UI'], limitations: ['Band is descriptive, not a probability or acceptance prediction.', 'Reuse by strategy policy does not alter official grading.'],
    independentReference: { script: 'scripts/audit-vault50-policy.js + live check in this builder', method: 'Direct threshold implementation compared for pct values 0, 13.9, 14, 40.9, 41, 100.' },
    epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'vault.gradeMarketPct', file: 'vault-core.js', symbol: 'gradeMarketPct', match: /gradeMarketPct\s*\(a\s*,\s*table\s*=\s*Vault\._gradeMarket\)/,
    name: 'Grade market adjustment percentage', category: 'formula',
    definition: 'Returns the per-asset market adjustment percentage from the active grade market table, or 0 when no key/table exists.',
    formula: "(table && table.get(Vault.gradeKey(a))) || 0; key is 'n:'+normalized player name or 'k:<season>-<round>' for picks.",
    inputs: ['asset a (player or pick)', 'optional grade market Map'], units: '% adjustment to value', denominator: 'None (lookup)',
    coverage: 'Known keys in active market table; every other asset returns 0', unknownSemantics: 'Missing key or table returns 0, meaning no grade-market adjustment. This is a no-adjustment default, not a claim the asset is fairly priced.',
    assumptions: ['Grade market table is populated from the approved historical/current grade data source before use.'], outputs: ['number (percentage)'],
    consumers: ['Vault.gradeValue', 'trade verdict and historical grade calculations'], limitations: ['0 conflates "no adjustment known" with "zero adjustment"; callers needing explicit unknown must check table presence separately.'],
    independentReference: { script: 'scripts/check-math.js', method: 'Existing math/grade regression checks.' },
    epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'vault.gradeValue', file: 'vault-core.js', symbol: 'gradeValue', match: /gradeValue\s*\(a\s*,\s*table\s*=\s*Vault\._gradeMarket\)/,
    name: 'Grade-adjusted asset value', category: 'formula',
    definition: 'Applies the grade market adjustment to an asset value.',
    formula: 'a.value * (1 + gradeMarketPct(a, table) / 100)',
    inputs: ['asset with value', 'optional grade market Map'], units: 'market value units', denominator: 'None',
    coverage: 'Assets with a known positive base value; behavior depends on gradeMarketPct', unknownSemantics: 'Base value is expected known by callers; missing grade key contributes 0 adjustment.',
    assumptions: ['a.value is the approved asset value and is not modified in place.'], outputs: ['number'],
    consumers: ['verdictPieceValue', 'package-pricing adjusted comparison', 'trade verdicts'], limitations: ['Not the live individual player price itself; it is an adjustment view used by grading research.'],
    independentReference: { script: 'scripts/check-math.js', method: 'Existing grade/math parity checks.' },
    epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'vault.priceWord', file: 'vault-core.js', symbol: 'priceWord', match: /priceWord\s*\(bucket\)/,
    name: 'Price word mapping', category: 'formula',
    definition: 'Maps Good/Great fit buckets to the plain price word Fair so a price never says Good or Great.',
    formula: "(bucket === 'Great' || bucket === 'Good') ? 'Fair' : bucket",
    inputs: ['bucket string'], units: 'label', denominator: 'None', coverage: 'All fairnessBucket outputs',
    unknownSemantics: 'Unknown strings pass through unchanged; caller controls input.', assumptions: ['Used only for price wording, not fit labels.'],
    outputs: ['Fair', 'Lopsided', 'Unfair'], consumers: ['price displays', 'strategy marketPrice.priceWord'], limitations: ['Presentation mapping only.'],
    independentReference: { script: 'live check in this builder', method: 'Table check for Fair/Lopsided/Unfair/Good/Great.' },
    epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'vault.tradeImprovement', file: 'vault-core.js', symbol: 'tradeImprovement', match: /tradeImprovement\s*\(\{\s*valuePct/,
    name: 'Trade verdict improvement score', category: 'model',
    definition: 'Combines value view, roster/timeline fit and points-per-week into a trade verdict score and tier, with mode-specific weights.',
    formula: 'provisional override when supplied; otherwise own = ownTradeRead(valuePct + valueTilt, rosterFit, timelineFit, weights); contend [wOwn=0.5, wPts=2], rebuild [1, 0], default [0.75, 1]; score = wOwn*own + wPts*ptsPerWeek; tier = verdictTier(score).',
    inputs: ['valuePct', 'rosterFit', 'timelineFit', 'mode (contend/rebuild/other)', 'ptsPerWeek', 'optional valueTilt and provisional'], units: 'score in value-% and points-per-week blended units', denominator: 'Weights are policy coefficients; no probabilistic denominator',
    coverage: 'Requires finite inputs for meaningful score; missing points default 0 by caller contract', unknownSemantics: 'ptsPerWeek falsy defaults to 0 (documented existing behavior); provisional path returns separate provisional fields when present.',
    assumptions: ['Mode weights are provisional policy choices from historical research; they are not calibrated probabilities.'], outputs: ['score', 'own', 'level', 'tier', 'label', 'mode', 'valuePct', 'rosterFit', 'timelineFit', 'ptsPerWeek', 'wOwn', 'wPts', 'valueTilt'],
    consumers: ['trade verdict UI', 'historical grading research'], limitations: ['Decision aid, not a forecast or acceptance probability.', 'Historical calibration does not guarantee future accuracy.'],
    independentReference: { script: 'scripts/check-math.js + scripts/check-decision-consistency.js', method: 'Existing trade verdict and math checks.' },
    epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'vault.verdictPieceValue', file: 'vault-core.js', symbol: 'verdictPieceValue', match: /verdictPieceValue\s*\(a\)/,
    name: 'Verdict piece value adjustment', category: 'formula',
    definition: 'Derives a stretch-and-age/position-adjusted piece value used by the trade verdict.',
    formula: 'base = gradeValue(a); adjusted by VERDICT_STRETCH, position adjustment, per-year-over-25 age term clamped [-4, +8], veteran 27+ term for non-QB, QB 32+ term, pick adjustment for picks.',
    inputs: ['asset a with gradeable value and optional age/pos'], units: 'market value units', denominator: 'None',
    coverage: 'Assets with base > 0; age missing/0 treated as 25 (explicit fallback)', unknownSemantics: 'Age missing or 0 counts as 25 in this verdict adjustment; this is a documented approximation, not a claim of known age.',
    assumptions: ['Approved grade market table is loaded.'], outputs: ['number'], consumers: ['tradeImprovement own score', 'trade verdicts'], limitations: ['Age fallback 25 can bias unknown-age assets; research-only adjustment, not live individual price.'],
    independentReference: { script: 'scripts/check-math.js', method: 'Existing verdict value checks.' },
    epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'vault.contentionWindow', file: 'vault-core.js', symbol: 'contentionWindow', match: /contentionWindow\s*\(t\s*,\s*all\)/,
    name: 'Five-year contention window projection', category: 'model',
    definition: 'Projects roster value and lineup PPG over a five-year horizon from current roster, age decay and draft picks.',
    formula: 'Five yearly rows (startYear .. startYear+4): each player value multiplied by POSITION_DECAY[position]^(years past threshold), arrived picks added at face value, lineup re-solved each year with availability-aware slots.',
    inputs: ['team t (roster, picks, lineup, opt, strategySeason)', 'league pool all'], units: 'roster value units and points per game by year', denominator: 'None (deterministic projection)',
    coverage: 'Requires team projection inputs; invalid/absent lineup is handled as illegal/unknown by callers', unknownSemantics: 'Missing projection inputs are not silently replaced with a fabricated outcome; memo keys compare known inputs.',
    assumptions: ['Positional decay thresholds/rates are provisional research parameters; future picks arrive on schedule; no trades or injuries beyond provided availability.'], outputs: ['yearly projected value', 'yearly lineup PPG', 'five-year window rows'],
    consumers: ['team assessment', 'trade timeline fit', 'league intelligence context'], limitations: ['Deterministic scenario, not a probability distribution or promise of future performance.'],
    independentReference: { script: 'scripts/check-math.js + scripts/check-strategy-engine.js', method: 'Existing contention-window and strategy assessment checks.' },
    epistemicType: 'predictive', status: 'active'
  },
  {
    id: 'vault.simulateSeason', file: 'vault-core.js', symbol: 'simulateSeason', match: /simulateSeason\s*\(teams\s*,\s*league\s*,\s*remainingWeeks\s*,\s*opts\s*=\s*\{\}\)/,
    name: 'Remaining-season Monte Carlo simulation', category: 'model',
    definition: 'Simulates remaining weekly matchups with seeded random draws and returns playoff/title/record frequency estimates.',
    formula: 'Team strength = blend of best-lineup projection and actual PPG relative to league average with weight w = weeksPlayed/(weeksPlayed+ACTUAL_POINTS_WEEKS); weekly game outcomes drawn with default sigmaPct 0.22, trials default 2000; strengthDelta can shift remaining weeks; schedule validated before simulation.',
    inputs: ['teams with records/opt', 'league settings', 'remainingWeeks schedule pairs', 'opts trials/sigmaPct/seed/strengthDelta'], units: 'wins, points, probability frequencies', denominator: 'Number of simulation trials',
    coverage: 'Valid remaining schedule and roster IDs required; invalid inputs throw explicit errors', unknownSemantics: 'Missing actual points use projection-only rating; invalid schedule throws instead of silently guessing.',
    assumptions: ['Default strength dispersion sigmaPct=0.22; independent seeded draws; no mid-season trades except supplied strengthDelta; league rules/tiebreakers as provided.'], outputs: ['per-team simulated win/title/playoff frequencies', 'record distributions'],
    consumers: ['playoff race odds', 'title outlook', 'trade future outlook'], limitations: ['Model-dependent estimate, not a fabricated certainty; seed fixes reproducibility but not real-world accuracy.'],
    independentReference: { script: 'scripts/check-math.js + scripts/check-nested-odds.cjs', method: 'Existing deterministic simulation/math checks.' },
    epistemicType: 'predictive', status: 'active'
  },
  {
    id: 'strategy.normalizeTeam', file: 'strategy-core.js', symbol: 'normalizeTeam', match: /function normalizeTeam\s*\(team\s*,\s*slots\s*,\s*league\s*,\s*options\)/,
    name: 'Strategy team normalization with explicit unknown evidence', category: 'aggregate',
    definition: 'Normalizes roster players and picks into strategy assets, marking missing values/ages/PPG/pick prices as unknown rather than zero.',
    formula: 'valueKnown = explicit finite value (including known 0) when supplied; otherwise value=null, valueKnown=false; same pattern for age (0 treated as unknown), ppg, projected flag and pick price/valueKnown.',
    inputs: ['raw team roster/picks', 'slots', 'league', 'options'], units: 'players/picks with value, age, PPG and key fields', denominator: 'None',
    coverage: 'All team assets; unknown fields retained with known=false flags', unknownSemantics: 'Missing values stay null and known=false; explicit known zero is preserved as valueKnown=true.',
    assumptions: ['Upstream data is the approved roster snapshot; this layer never invents prices or projections.'], outputs: ['normalized team with plist, picks, assets, evidence flags'],
    consumers: ['computeTeamMetrics', 'validateTrade', 'optimizer', 'scenario workspace', 'trade evidence UI'], limitations: ['Does not repair bad upstream evidence; downstream handlers decide whether evidence is complete enough to rank.'],
    independentReference: { script: 'scripts/check-vault451-strategy.js + scripts/check-strategy-engine.js', method: 'Missing/known-zero fixtures assert null versus 0 semantics.' },
    epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'strategy.computeTeamMetrics', file: 'strategy-core.js', symbol: 'computeTeamMetrics', match: /function computeTeamMetrics\s*\(team\s*,\s*pool\s*,\s*slots\s*,\s*league\s*,\s*options/,
    name: 'Shared team metrics', category: 'aggregate',
    definition: 'Computes the shared deterministic roster metrics used by assessment, optimizer, scenarios and team impact.',
    formula: 'Best legal lineup PPG from slot assignment; depth reserve minus 0.5*loss; future production/value; capital known value and draft quality; age weighted/young-core/old-value shares; market known value; needs/surpluses by positional scarcity.',
    inputs: ['normalized team', 'league pool', 'slots', 'league settings', 'options'], units: 'PPG, market value units, age years, dimensionless shares', denominator: 'Best legal starting lineup; known-market base scales for value terms',
    coverage: 'Complete when relevant inputs are known; partial flags and missing lists otherwise', unknownSemantics: 'Unknown evidence reduces completeness and withholds affected components; unknown is never treated as zero.',
    assumptions: ['Lineup legality and replacement levels use league slots/scoring; normalized team evidence is trusted as supplied.'], outputs: ['lineupPpg', 'depth', 'future', 'capital', 'market', 'age', 'needs', 'surpluses', 'evidenceComplete', 'partial'],
    consumers: ['assessTeam', 'optimizer evaluation', 'partner intelligence', 'evaluateScenario', 'TeamImpact'], limitations: ['Descriptive roster model, not a win/loss forecast or calibrated probability.'],
    independentReference: { script: 'scripts/check-strategy-engine.js + scripts/check-vault451-strategy.js', method: 'Independent lineup/metrics fixture assertions.' },
    epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'strategy.assessTeam', file: 'strategy-core.js', symbol: 'assessTeam', match: /function assessTeam\s*\(team\s*,\s*teams\s*,\s*options/,
    name: 'Team objective assessment', category: 'model',
    definition: 'Assesses roster strengths against the actual league and recommends an objective while keeping manager-selected objective separate.',
    formula: 'Criteria from lineup/league context, depth, age, capital, scarcity and price signals; recommendedObjective selected by rules; selectedObjective recorded separately; league rank via peer lineup comparison.',
    inputs: ['team', 'league teams', 'slots', 'league', 'optional manager objective', 'options'], units: 'label, criteria booleans, rank', denominator: 'League peer lineup context',
    coverage: 'Works for vacant and incomplete teams with explicit unknown/limited context', unknownSemantics: 'Missing evidence is reported in metrics/evidence flags; assessment is not zero-filled.',
    assumptions: ['Relative to actual league teams; record alone does not determine classification.'], outputs: ['assessment', 'leagueContext', 'metrics'],
    consumers: ['objective selection UI', 'optimizer objective source', 'partner intelligence'], limitations: ['Rules are descriptive guidance, not a prediction of manager behavior.'],
    independentReference: { script: 'scripts/check-strategy-engine.js', method: 'Same-record different-roster fixtures.' },
    epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'strategy.validateTrade', file: 'strategy-core.js', symbol: 'validateTrade', match: /function validateTrade\s*\(teams\s*,\s*trade\s*,\s*options/,
    name: 'Trade legality and constraint validation', category: 'validation',
    definition: 'Validates ownership, duplicates, picks, vacant franchises, roster limits and explicit manager constraints before a package can be evaluated or applied.',
    formula: 'Resolve asset keys against active owners; reject duplicates, unknown/unowned, vacant partner, conflicting pick rights and roster-cap violations; protected assets and explicit constraints produce coded errors.',
    inputs: ['normalized teams', 'trade {teamAId, teamBId, giveA/giveB or give/get}', 'slots/league/constraints'], units: 'valid flag + coded errors', denominator: 'None',
    coverage: 'All asset keys supplied by UI/optimizer; unsupported or unknown keys rejected', unknownSemantics: 'Unknown assets/owners are errors, never silently dropped; evidence requirements can block candidate evaluation separately.',
    assumptions: ['League ownership audit is clean or explicitly passed via internal options.'], outputs: ['valid', 'errors', 'resolved give/get'],
    consumers: ['optimizer candidate evaluation', 'scenario apply/replay', 'transition applyDispersal'], limitations: ['Legality only; does not judge fairness or willingness.'],
    independentReference: { script: 'scripts/check-strategy-engine.js + scripts/check-vault451-strategy.js', method: 'Duplicate, unowned, vacant, pick-conflict fixtures.' },
    epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'strategy.signedSaturate', file: 'strategy-optimizer.js', symbol: 'signedSaturate', match: /function signedSaturate\s*\(v\)/,
    name: 'Bounded objective component saturation (vault50-bounded-v1)', category: 'formula',
    definition: 'Normalizes each raw objective component with a signed saturating transform before weighted utility.',
    formula: 'normalized = raw / (1 + |raw|); utility = Σ weight_k * normalized_k (weights unchanged from Vault 4.6 provisional weights).',
    inputs: ['raw component value'], units: 'dimensionless normalized component (-1..1)', denominator: '1 + |raw|',
    coverage: 'All seven objective components when finite; null stays null', unknownSemantics: 'Non-numeric stays as-is; missing component prevents complete utility as before, never treated as zero.',
    assumptions: ['Policy-only transform; separate from official pricing and grading; applied only when objectivePolicy is vault50-bounded-v1.'], outputs: ['normalized component in (-1, 1)'],
    consumers: ['componentsFor', 'evaluateOptimizerCandidate', 'partnerIntelligence packages'], limitations: ['Reduces extreme component leverage but redistributes relative leverage; not calibrated and not a probability.'],
    independentReference: { script: 'scripts/audit-vault50-policy.js + scripts/check-vault50-recommendations.js', method: 'Recomputed raw/(1+|raw|) per candidate component and engine utility parity < 1e-3.' },
    epistemicType: 'descriptive', status: 'active (provisional strategy policy)'
  },
  {
    id: 'strategy.optimizeTrades', file: 'strategy-optimizer.js', symbol: 'optimizeTrades', match: /function optimizeTrades\s*\(input\s*=\s*\{\}\)/,
    name: 'Trade package optimizer with recommendation modes', category: 'model',
    definition: 'Bounded deterministic search for legal, measured, non-dominated trade packages under a selected management objective and recommendation mode.',
    formula: 'Single shared deterministic core: single-asset matrix, need/value/low-cost seeds, proxy-ranked stratified bundles and adaptive beam expansion; two Pareto frontiers over six manager outcome dimensions: unrestricted diagnostic frontier over all measured valid packages before mode eligibility, and feasible recommendation frontier computed after recommendation-mode eligibility and hard guardrails (balanced: complete both sides, measured partner benefit > 0.01, Fair market band <14%, mutual/competing category, no hard guardrails; strategic: complete manager, known market, market not Unfair <41%, disclosed partner cost/incomplete subtotal; max-benefit: exploration only with partner downside).',
    inputs: ['teams', 'slots', 'league', 'myRosterId/partnerRosterId', 'objective', 'recommendationMode', 'objectivePolicy', 'options constraints/budget/preset/proposed'], units: 'objective utility (normalized or legacy), market values, PPG deltas', denominator: 'Bounded evaluation budget and candidate pool limits; no probabilistic denominator',
    coverage: 'Reported evaluations, pool space, evaluated percentage, truncation and searchComplete; complete only when exhaustive or small-pool complete', unknownSemantics: 'Unknown values block measurement and never become zero; incomplete partner evidence is excluded in balanced and disclosed as known subtotal (not measured zero) in strategic; dominance ignores unmeasured candidates.',
    assumptions: ['Provisional weights and policy; acceptance/willingness is unknown; market price is additive current values separate from utility.'], outputs: ['recommendation', 'alternatives', 'modeFilter', 'categories', 'pareto (unrestricted diagnostic plus feasible)', 'sensitivity', 'search coverage', 'limitations'],
    consumers: ['Strategy Lab Trade optimizer UI', 'partnerInfo output', 'receipts/audits'], limitations: ['Bounded search never claims global optimality when truncated; no acceptance probability; policy rankings can change with policy version. Diagnostic and feasible frontiers are separate; alternatives and recommendation come from the feasible frontier.'],
    independentReference: { script: 'scripts/check-vault50-pareto.js + scripts/check-vault50-recommendations.js + scripts/check-vault46-optimizer.js + scripts/check-vault451-strategy.js', method: 'Independent exhaustive dominance reference, mode-ineligible dominator exclusion, legacy pinned policy reproducibility, package-size bound enforcement, mode boundaries, fairness, incomplete evidence, sync/job parity and determinism.' },
    epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'strategy.partnerIntelligence', file: 'strategy-optimizer.js', symbol: 'partnerIntelligence', match: /function partnerIntelligence\s*\(input\s*=\s*\{\}\)/,
    name: 'League-wide partner intelligence', category: 'model',
    definition: 'Assesses each eligible franchise and searches mode-filtered hypothetical packages with disclosed partner benefit/cost components.',
    formula: 'For each eligible partner: compatibility from observable roster shape/needs; bounded package search; recommendation-mode eligibility applied before the feasible Pareto frontier while an unrestricted diagnostic frontier is kept separately; mutual flag only for complete evidence with both utilities > 0.01 (never in max-benefit).',
    inputs: ['teams', 'slots', 'league', 'myRosterId', 'objective', 'recommendationMode', 'objectivePolicy', 'options deadline/budget'], units: 'compatibility score (0-100 descriptive), utilities, package counts', denominator: 'Eligible franchises evaluated; package evaluation budget',
    coverage: 'Every eligible franchise assessed; package evaluation may truncate and reports measuredBeforeMode, modeExcluded and truncation', unknownSemantics: 'Incomplete partner evidence cannot be mutual; known-subtotal packages allowed only in strategic with disclosure; unknown never measured zero.',
    assumptions: ['Compatibility is roster shape only; willingness is unknown for every manager.'], outputs: ['partners[]', 'summary', 'packageSearch metadata', 'recommendationMode', 'objectivePolicy', 'limitations'],
    consumers: ['Strategy Lab partner scan UI', 'audits'], limitations: ['Truncated or excluded search is not evidence of no fit; no acceptance probability.'],
    independentReference: { script: 'scripts/check-vault50-pareto.js + scripts/check-vault46-optimizer.js + scripts/check-vault50-recommendations.js', method: 'Vacant-team exclusion, incomplete-partner controls, mode-filtered package counts, separate diagnostic/feasible partner frontiers and rescued-package check.' },
    epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'strategy.evaluateScenario', file: 'strategy-optimizer.js', symbol: 'evaluateScenario', match: /function evaluateScenario\s*\(scenario\)/,
    name: 'Hypothetical scenario evaluation', category: 'descriptive',
    definition: 'Recomputes baseline and post-step metrics on the actual hypothetical roster state rather than cached fields.',
    formula: 'Re-run shared computeTeamMetrics on scenario.teams and baseline source state; report lineup/needs/unresolved rights/trade log and delta; uses shared deterministic contention-window projection where applicable (no new probability).',
    inputs: ['scenario workspace with teams and applied trade steps'], units: 'PPG, market value, pick capital, deltas', denominator: 'Shared metric denominators',
    coverage: 'Evaluable while scenario state valid; unavailable/partial reported explicitly', unknownSemantics: 'Unknown evidence stays unknown; lineup coverage legality null/unknown reported explicitly, never assumed legal.',
    assumptions: ['Scenario state is hypothetical copy; real Sleeper rosters unchanged.'], outputs: ['status', 'baseline', 'current', 'delta', 'lineupChanges', 'needs', 'unresolvedFutureDraftRights', 'allTeams', 'trades', 'limitations'],
    consumers: ['Scenario workspace UI', 'saved scenario comparison'], limitations: ['Hypothetical sequential application; no execution or Sleeper writes.'],
    independentReference: { script: 'scripts/check-vault451-strategy.js + scripts/check-vault46-lifecycle-ui.js', method: 'Sequential ownership, undo/reset/replay and recalculation checks.' },
    epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'strategy.transitionPlan', file: 'strategy-optimizer.js', symbol: 'transitionPlan', match: /function transitionPlan\s*\(input\s*=\s*\{\}\)/,
    name: 'League transition plan with explicit completion statuses (v2)', category: 'validation',
    definition: 'Plans commissioner vacancy/contraction/expansion/dispersal transitions with conserved asset accounting and explicit readiness statuses.',
    formula: 'Conservation counts before/after (players, rookies, picks, voided, historical snapshots); v2 status = conservation-failure | invalid-plan | rules-incomplete | assignments-incomplete | structurally-valid | ready-for-hypothetical-execution; ok/readyForHypotheticalExecution true only when no errors, rules or unresolved assets/expansion remain. Unresolved future picks whose original franchise dissolved require future-pick-right-treatment unless explicitly treated; dispersal-assigned picks are excluded from unresolved future rights.',
    inputs: ['teams', 'slots', 'league', 'transition {contraction/expansion/dispersal/pickTreatment}'], units: 'asset counts, team counts, draft capital prices when supplied', denominator: 'Baseline active asset inventory',
    coverage: 'All dissolved/expansion assets accounted; partial assignments, missing rules and unresolved future rights reported', unknownSemantics: 'Missing rules or assignments are listed, never invented; future pick ownership rules are not inferred; unassigned assets stay listed.',
    assumptions: ['Hypothetical planning only; explicit assignments/budgets/pick treatment come from commissioner input.'], outputs: ['schemaVersion vault-league-transition-v2', 'structurallyValid', 'readyForHypotheticalExecution', 'status', 'completeness', 'ok', 'requiresRules', 'validation', 'teams'],
    consumers: ['commissioner transition UI', 'applyDispersal', 'audit receipts'], limitations: ['No real league writes; readiness is structural/hypothetical, not Sleeper execution.'],
    independentReference: { script: 'scripts/check-vault50-recommendations.js + scripts/check-strategy-engine.js + scripts/check-vault46-guardrails.js', method: 'Ready/partial/rules/conflict/invalid fixtures assert each status.' },
    epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'lifecycle.buildLifecycle', file: 'asset-lifecycle.js', symbol: 'buildLifecycle', match: /function buildLifecycle\s*\(state\s*,\s*opts\s*=\s*\{\}\)/,
    name: 'Asset lifecycle reconstruction', category: 'ledger',
    definition: 'Reconstructs each asset event timeline and ownership/investment spells from supplied state and transition history.',
    formula: 'Walks supplied transactions/snapshots in order to create spells and events; applies marketChangeOf/classifyQuote for evidence classes; merges spells; records integrity issues when inputs conflict.',
    inputs: ['state with transactions/snapshots/history', 'opts as-of/scope'], units: 'events, spells, market values', denominator: 'Not applicable (event ledger)',
    coverage: 'Only supplied observed history; unobserved periods/components remain unresolved and are listed', unknownSemantics: 'Unclassified or missing quote/value evidence stays explicit; no quote is invented or zero-substituted.',
    assumptions: ['State input is the approved league history; dates and asset keys are valid.'], outputs: ['spells', 'events', 'limitations', 'integrityIssues'], consumers: ['investmentLedgerFor', 'buildBranchGraph', 'lifecycle UI', 'DynastyIntelligence'],
    limitations: ['Retrospective reconstruction depends on history completeness; not causal proof.'], independentReference: { script: 'scripts/check-asset-lifecycle.js', method: 'Stored-chain and branching fixtures.' }, epistemicType: 'retrospective', status: 'active'
  },
  {
    id: 'lifecycle.tradeTimingReport', file: 'asset-lifecycle.js', symbol: 'tradeTimingReport', match: /function tradeTimingReport\s*\(model\s*,\s*transactionId/,
    name: 'Trade timing report', category: 'ledger',
    definition: 'Reports market value timing of assets disposed and acquired at each transaction relative to then/now values.',
    formula: 'Joins lifecycle spells to transaction events and marketChangeOf snapshots; reports timing classification/deltas per transaction and asset.',
    inputs: ['lifecycle model', 'optional transactionId'], units: 'market value units and % change', denominator: 'Value at transaction or normalized prior window where available',
    coverage: 'Transactions and assets with recorded pricing history; unverified market evidence is classified rather than assumed', unknownSemantics: 'Unverified/absent market marks stay missing/explicit evidence classes; no interpolation or zero substitution.',
    assumptions: ['Historical prices are the approved stored values.'], outputs: ['per-transaction timing rows', 'evidence classes'], consumers: ['trade timing UI', 'investment ledger'], limitations: ['Retrospective market timing, not a forecast or causal return attribution.'],
    independentReference: { script: 'scripts/check-asset-lifecycle.js', method: 'Lifecycle timing fixtures.' }, epistemicType: 'retrospective', status: 'active'
  },
  {
    id: 'lifecycle.investmentLedgerFor', file: 'asset-lifecycle.js', symbol: 'investmentLedgerFor', match: /function investmentLedgerFor\s*\(modelInput\s*,\s*opts/,
    name: 'Investment ledger allocation', category: 'ledger',
    definition: 'Allocates transaction costs/proceeds across asset spells for a manager, with component coverage classifications.',
    formula: 'Builds lifecycle model from modelInput, traverses manager spells, allocates ledger components per spell and reconciles coverage tier; component verification/integrity tracked separately.',
    inputs: ['modelInput state/history', 'opts handle/scope'], units: 'market value units, allocated net, component counts', denominator: 'Allocated components/spells in selected scope',
    coverage: 'Coverage tiers report marketVerified/complete/partial components; unresolved components stay listed', unknownSemantics: 'Unpriced or unverified components are excluded from verified totals and reported as missing, never silently zero.',
    assumptions: ['Supplied history is the complete available record; allocation rules documented in lifecycle module.'], outputs: ['ledger rows', 'coverage', 'allocatedNet', 'limitations'], consumers: ['League of Gold stored-chain verification', 'lifecycle UI', 'manager history'], limitations: ['Historical allocation depends on history evidence; not predictive and not a claim of causation.'],
    independentReference: { script: 'scripts/check-asset-lifecycle.js + scripts/check-strategy-engine.js', method: 'League of Gold stored chain and Skat Pack portfolio recomputation.' }, epistemicType: 'retrospective', status: 'active'
  },
  {
    id: 'lifecycle.buildBranchGraph', file: 'asset-lifecycle.js', symbol: 'buildBranchGraph', match: /function buildBranchGraph\s*\(input\s*,\s*opts/,
    name: 'Asset lifecycle branch graph', category: 'ledger',
    definition: 'Builds origin-to-shared-packages-to-current-holder graph data and evidence summary for lifecycle branching.',
    formula: 'Aggregates spells by shared package/trade and current holder, assigns evidence classes, records integrity issues, exposes limitation lines.',
    inputs: ['modelInput/history', 'opts handle/source'], units: 'nodes, branches, asset counts', denominator: 'Not applicable (graph aggregation)',
    coverage: 'Graph includes only recorded spells; integrity issues surfaced', unknownSemantics: 'Unrecorded paths are not invented; evidence classes distinguish acquisition, disposition, current value and ownership production.',
    assumptions: ['Lifecycle model inputs validated by buildLifecycle.'], outputs: ['graph nodes/edges', 'evidence classes', 'limitations', 'integrityIssues'], consumers: ['branching visualizations', 'lifecycle inspector'], limitations: ['Visualization/reconstruction of recorded history only.'],
    independentReference: { script: 'scripts/check-vault46-lifecycle-ui.js + scripts/check-asset-lifecycle.js', method: 'Branching receipt and UI data-shape checks.' }, epistemicType: 'retrospective', status: 'active'
  },
  {
    id: 'dynasty.rosterValue', file: 'dynasty-intelligence.js', symbol: 'rosterValue', match: /function rosterValue\s*\(snapshot\s*,\s*priceFn\)/,
    name: 'Verified roster value totals', category: 'aggregate',
    definition: 'Sums verified snapshot roster player values, distinguishing known, partial, disputed and unknown states.',
    formula: 'Require verified snapshot and non-disputed rosters; for each player priced by priceFn (finite >=0), add value; any unpriced player returns status partial, total null, missing list; absent/unverified returns unknown; disputed returns disputed.',
    inputs: ['snapshot {verified, disputed, rosters}', 'priceFn(playerId, rosterId)'], units: 'market value units', denominator: 'All listed players in snapshot rosters',
    coverage: 'Only verified snapshots; partial/unverified/disputed not coerced to totals', unknownSemantics: 'Missing price or non-verified snapshot returns null total with status unknown/partial and missing list; never zero-substitutes.',
    assumptions: ['priceFn uses approved prices at the snapshot date; snapshot roster lists are valid arrays.'], outputs: ['status', 'total', 'missing', 'priced'], consumers: ['dynasty timeline/value history', 'reconstruction cache'], limitations: ['Total only as verified as the snapshot and price source.'],
    independentReference: { script: 'scripts/check-dynasty-intelligence.js', method: 'Snapshot verification and missing price fixtures.' }, epistemicType: 'retrospective', status: 'active'
  },
  {
    id: 'dynasty.managerScorecard', file: 'dynasty-intelligence.js', symbol: 'managerScorecard', match: /function managerScorecard\s*\(state\s*,\s*rosterId\s*,\s*opts/,
    name: 'Manager effectiveness scorecard', category: 'aggregate',
    definition: 'Aggregates a manager\'s trade investment coverage, market edges/swings, timing, production, lineup usage and season/playoff evidence into a scorecard.',
    formula: 'Grade rows for roster (excluding owner-attribution-uncertain); per row tradeInvestment -> coverage tiers, edgeAtTrade, relativeSwing, prior30RelativePct, production deltaPpg, outgoing cohorts; season rows/history/tenure from state; no single composite grade.',
    inputs: ['state teams/graded trades/allGraded/portfolios/lineup evidence', 'rosterId', 'opts outcomes/evidence'], units: 'mixed counts, value delta, relative %, PPG; tiers A-D counts', denominator: 'Per-trade/per-season available evidence; varying rows filtered by finite evidence',
    coverage: 'Only rows with valid attribution and available metrics contribute; evidence gaps shown in counts/limitations', unknownSemantics: 'Finite filters exclude missing metrics rather than converting to 0; attribution-uncertain trades excluded from scorecard.',
    assumptions: ['State graded history and outcomes are the approved research sources; no hidden inference of manager skill.'], outputs: ['tiers', 'market edge/swing summaries', 'timing counts', 'production/usage rows', 'season/playoff context', 'limitations'],
    consumers: ['Dynasty Intelligence scorecard UI', 'manager effectiveness checks'], limitations: ['Descriptive efficiency evidence, not a causal model of manager ability or future prediction.'],
    independentReference: { script: 'scripts/check-dynasty-intelligence.js + scripts/check-manager-record-parity.js', method: 'Scorecard wrap/contribution bridge fixtures.' }, epistemicType: 'retrospective', status: 'active'
  },
  {
    id: 'dynasty.tradeInvestment', file: 'dynasty-intelligence.js', symbol: 'tradeInvestment', match: /function tradeInvestment\s*\(g\s*,\s*side\s*,\s*opts/,
    name: 'Trade investment analysis', category: 'ledger',
    definition: 'Computes a side\'s trade investment return components, market edge/swing, timing and coverage tier from a graded trade.',
    formula: 'Uses side assets/prices and market history at/after trade; combines market edgeAtTrade, relativeSwing, timing prior30 relative %, production deltaPpg, acquired lineup usage; coverage tier A-D reflects verified evidence completeness.',
    inputs: ['graded trade g', 'side A/B', 'opts outcomes/market evidence'], units: 'market value units, relative %, PPG', denominator: 'Trade-date values for edge; available verified components for coverage',
    coverage: 'Coverage tiers and verified flags expose partial evidence; missing components not included in verified totals', unknownSemantics: 'Unverified market evidence is not treated as verified; missing metrics return null rather than fabricated zero.',
    assumptions: ['Approved historical market/price records; ownership attribution is valid.'], outputs: ['market edge/swing', 'timing', 'production', 'outgoing cohorts', 'coverage'],
    consumers: ['managerScorecard', 'asset lifecycle investment', 'trade outcomes UI'], limitations: ['Retrospective investment accounting, not causal attribution of wins.'],
    independentReference: { script: 'scripts/check-trade-outcome-independence.js + scripts/check-dynasty-intelligence.js', method: 'Historical outcome and independence fixtures.' }, epistemicType: 'retrospective', status: 'active'
  },
  {
    id: 'teamimpact.assessment', file: 'team-impact.js', symbol: 'assessment', match: /function assessment\s*\(analysis\s*,\s*giveA\s*,\s*giveB/,
    name: 'Team-impact trade assessment', category: 'model',
    definition: 'Combines need, duration sensitivity, market availability and optional optimization into a roster-impact assessment per side.',
    formula: 'Fit threshold default 2, overpay threshold default 40; evaluates marginal trade need, positional need and price/duration sensitivity; legacyGrades optional; optimize callback optional; returns structured assessment with reasons/caveats.',
    inputs: ['analysis', 'giveA', 'giveB', 'options fitThreshold/marketAvailable/overpayThreshold/legacyGrades/remainingWeeks/optimize'], units: 'need fit points, market value, duration weeks', denominator: 'Varies by component; no combined probability',
    coverage: 'Depends on available analysis and market evidence; missing evidence flagged in explanation', unknownSemantics: 'Optional market/legacy inputs disable related claims rather than inventing values.',
    assumptions: ['Analysis inputs come from shared Vault/strategy evaluation; thresholds are provisional presentation/evidence heuristics.'], outputs: ['assessment object', 'reasons', 'trade-offs'], consumers: ['Trade Impact UI', 'explanation panels'], limitations: ['Descriptive roster fit analysis, not acceptance or outcome probability.'],
    independentReference: { script: 'scripts/check-team-impact.js', method: 'Team-impact fixture parity checks.' }, epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'teamimpact.priceNeedDuration', file: 'team-impact.js', symbol: 'priceNeedDuration', match: /function priceNeedDuration\s*\(analysis\s*,\s*giveA/,
    name: 'Price of need over duration', category: 'model',
    definition: 'Prices a side\'s positional need across a horizon of seasons.',
    formula: 'Evaluates marginal/positional need across duration years [0,1,2,3] with exchangeRate parameter; returns per-duration need/value rows.',
    inputs: ['analysis', 'giveA', 'giveB', 'side', 'duration array', 'exchangeRate'], units: 'need points and market value', denominator: 'Exchange rate and duration years',
    coverage: 'Available analysis inputs; duration sensitivity handles remainingWeeks season length', unknownSemantics: 'Missing analysis inputs produce unavailable rows rather than fabricated values.',
    assumptions: ['Duration years are horizons for need sensitivity, not forecasts of wins.'], outputs: ['need rows by duration', 'sensitivity'], consumers: ['team-impact assessment', 'explanation panels'], limitations: ['Need pricing is a descriptive heuristic; not a market-clearing price or probability.'],
    independentReference: { script: 'scripts/check-team-impact.js', method: 'Duration/need fixtures.' }, epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'league.profileLeague', file: 'league-intelligence.js', symbol: 'profileLeague', match: /function profileLeague\s*\(teams\s*,\s*asOf\)/,
    name: 'League profile as-of summary', category: 'aggregate',
    definition: 'Builds a descriptive peer-relative profile of league rosters at an explicit as-of date.',
    formula: 'Validates unique roster IDs and as-of date; computes finite peer percentiles pct(v,peers) = (count below + 0.5*(count equal - 1))/(n-1) when at least 4 finite peers; missing values return null; summarizes strengths/needs.',
    inputs: ['teams normalized with complete flags', 'asOf ISO date'], units: 'percentiles 0-1, roster summaries', denominator: 'n-1 finite peers (minimum 4 peers)',
    coverage: 'Valid complete teams included; incomplete teams flagged', unknownSemantics: 'Missing or non-finite values are null, not zero; fewer than 4 peers returns null percentile.',
    assumptions: ['Input normalized as-of snapshot is valid and deduplicated by roster ID.'], outputs: ['league profile rows', 'peer percentiles', 'manager evidence inputs'], consumers: ['league intelligence UI', 'managerEvidence'], limitations: ['Descriptive peer context only, not a trade grade or forecast.'],
    independentReference: { script: 'scripts/check-league-intelligence.js + scripts/check-competitive-intelligence.cjs', method: 'As-of validation and peer-percentile fixtures.' }, epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'league.managerEvidence', file: 'league-intelligence.js', symbol: 'managerEvidence', match: /function managerEvidence\s*\(teams\s*,\s*grades\s*,\s*activity/,
    name: 'Manager evidence summary', category: 'aggregate',
    definition: 'Summarizes observed manager activity/trade evidence for league context without claiming willingness or intent.',
    formula: 'Aggregates observed activity/grades by manager as-of date with week error reporting; outputs evidence lines and roster actions; no fabricated behavior probabilities.',
    inputs: ['teams', 'grades', 'activity', 'asOf', 'weekErrors'], units: 'counts and descriptive evidence text', denominator: 'Observed recorded events in scope',
    coverage: 'Only observed activity/grades in scope; missing weeks reported', unknownSemantics: 'Missing activity is not converted to inactivity or intent; week errors surfaced separately.',
    assumptions: ['Supplied activity/grades are accurate as-of snapshots.'], outputs: ['manager evidence', 'evidence lines', 'roster actions'], consumers: ['league intelligence UI'], limitations: ['Observed behavior summary, not manager preference prediction or causal model.'],
    independentReference: { script: 'scripts/check-league-intelligence.js', method: 'Manager evidence/as-of checks.' }, epistemicType: 'retrospective', status: 'active'
  },
  {
    id: 'outcomes.careerReports', file: 'trade-outcomes.js', symbol: 'careerReports', match: /function careerReports\s*\(grades\)/,
    name: 'Realized trade career reports', category: 'aggregate',
    definition: 'Builds realized career/asset outcome reports from graded trades for retrospective evaluation.',
    formula: 'Aggregates realized post-trade outcomes by asset/manager from graded trades; separates direct/allocated outcomes and reports coverage; no counterfactual fabrication.',
    inputs: ['graded trades array'], units: 'counts, wins, production/value outcome totals', denominator: 'Observed graded trades/outcomes in scope',
    coverage: 'Only observed outcomes in grades; missing outcome fields excluded/flagged', unknownSemantics: 'Unobserved outcomes are not estimated or zero-filled; reports keep observed scope explicit.',
    assumptions: ['Grades include realized outcomes on approved data; attribution is valid.'], outputs: ['career reports', 'realized outcome rows'], consumers: ['trade outcomes UI', 'dynasty manager history'], limitations: ['Realized outcomes are retrospective and not causal proof of trade quality.'],
    independentReference: { script: 'scripts/check-trade-outcomes.js + scripts/check-trade-outcome-independence.js', method: 'Outcome independence and report fixtures.' }, epistemicType: 'retrospective', status: 'active'
  },
  {
    id: 'outcomes.managerHistory', file: 'trade-outcomes.js', symbol: 'managerHistory', match: /function managerHistory\s*\(grades\s*,\s*activity/,
    name: 'Manager history outcomes', category: 'aggregate',
    definition: 'Summarizes a manager\'s historical trade/activity outcomes over regular season and playoffs.',
    formula: 'Filters grades/activity by owner and evaluates regular/playoff outcomes; aggregates realized gains and records without forecasting.',
    inputs: ['grades', 'activity', 'owner', 'regular', 'playoffs'], units: 'records, wins, outcome totals', denominator: 'Observed games/trades in supplied scope',
    coverage: 'Only events supplied in grades/activity; missing periods excluded', unknownSemantics: 'Missing outcomes not imputed as zero or average.',
    assumptions: ['Owner attribution and outcomes come from approved history records.'], outputs: ['manager history summary', 'outcome rows'], consumers: ['manager history UI', 'manager audit'], limitations: ['Retrospective summary; sample size and context limit inference.'],
    independentReference: { script: 'scripts/check-trade-outcomes.js + scripts/check-manager-record-parity.js', method: 'Manager record parity fixtures.' }, epistemicType: 'retrospective', status: 'active'
  },
  {
    id: 'audit.managerAudit', file: 'manager-audit.js', symbol: 'managerAudit', match: /function managerAudit\s*\(state\s*,\s*rosterId\s*,\s*outcomes/,
    name: 'Manager strategic audit', category: 'aggregate',
    definition: 'Audits a manager\'s trade and strategic record from state and realized outcomes as-of a date.',
    formula: 'Combines state grades/outcomes for rosterId with as-of filtering; strategicSide classifies each side\'s strategic stance with odds; returns record and evidence lines without composite probability.',
    inputs: ['state', 'rosterId', 'outcomes', 'asOf'], units: 'records, counts, strategic labels', denominator: 'Observed graded trades in as-of scope',
    coverage: 'As-of scope and supplied outcomes only; missing evidence stays explicit', unknownSemantics: 'No fabricated odds or missing-outcome zero fills; strategicSide requires valid odds input.',
    assumptions: ['Supplied state/outcomes are authoritative and as-of-filtered.'], outputs: ['record', 'strategic sides', 'evidence lines'], consumers: ['manager audit UI', 'trade outcomes'], limitations: ['Retrospective audit, not causal evaluation of manager skill.'],
    independentReference: { script: 'scripts/check-manager-negotiation-evidence.cjs + scripts/check-manager-record-parity.js', method: 'Manager evidence and record parity checks.' }, epistemicType: 'retrospective', status: 'active'
  },
  {
    id: 'pricing.packageCompare', file: 'package-pricing.js', symbol: 'compare', match: /function compare\s*\(a\s*,\s*b\s*,\s*p\s*=\s*2\)/,
    name: 'Research package power-curve comparison', category: 'model',
    definition: 'Research-only comparison of two asset-value groups using an Lp power curve and equivalent totals.',
    formula: 'power(xs,p)=m*(Σ(v/m)^p)^(1/p) with m=max(xs); ratio=va/vb; valueA=ratio>=ra/rb ? rb*ratio : ra; valueB=ratio>=ra/rb ? rb : ra/ratio; bonus=max(0,value-raw); signedPct=200*(va-vb)/(va+vb); additivePct=200*(ra-rb)/(ra+rb).',
    inputs: ['arrays a,b of positive finite values', 'p >= 1 (default 2)'], units: 'market value units and %', denominator: 'va+vb for signedPct; ra+rb for additivePct',
    coverage: 'Only valid non-empty positive finite arrays; otherwise returns null', unknownSemantics: 'Invalid/missing price arrays return null, never a fabricated comparison.',
    assumptions: ['Research preview only; p=2 default; not an individual price or official grade.'], outputs: ['valueA/valueB', 'rawA/rawB', 'bonusA/bonusB', 'signedPct', 'additivePct', 'p'],
    consumers: ['research package preview UI'], limitations: ['Not live grading or official KTC result; curve premiums are experimental.'],
    independentReference: { script: 'live check in this builder', method: 'Independent Lp recomputation for a=[100,200], b=[150,150], p=2.' }, epistemicType: 'descriptive', status: 'research-only'
  }
];

function findLine(source, match) {
  const m = match.exec(source);
  if (!m) return null;
  return source.slice(0, m.index).split('\n').length;
}
for (const e of entries) {
  const srcPath = path.join(ROOT, e.file);
  const source = fs.existsSync(srcPath) ? fs.readFileSync(srcPath, 'utf8') : '';
  const line = findLine(source, e.match);
  e.line = line;
  e.exists = line != null;
  e.existenceCheck = { file: e.file, pattern: String(e.match), found: e.exists, line };
  const refScripts = (e.independentReference && e.independentReference.script || '').split('+').map(s => s.trim()).filter(s => /^scripts\//.test(s));
  e.referenceScriptsChecked = refScripts.map(s => ({ script: s, exists: fs.existsSync(path.join(ROOT, s)) }));
  if (!e.exists) e.status = 'missing-confirmed';
}

/* Independent live reference checks (no engine shortcut). */
const liveChecks = [];
function live(name, fn) {
  try { const detail = fn(); liveChecks.push({ name, ok: true, detail: detail === undefined ? null : detail }); }
  catch (e) { liveChecks.push({ name, ok: false, error: String(e && e.message || e) }); }
}
live('fairnessBucket threshold reference', () => {
  const indep = pct => pct >= 41 ? 'Unfair' : pct >= 14 ? 'Lopsided' : 'Fair';
  const samples = [0, 13.9, 14, 40.9, 41, 100];
  for (const p of samples) {
    const got = V.fairnessBucket(p, 0, 0), exp = indep(p);
    if (got !== exp) throw new Error(`pct ${p}: got ${got}, expected ${exp}`);
  }
  return { samples: samples.length, thresholds: { FAIR_PCT: 14, LOPSIDED_PCT: 41 } };
});
live('priceWord mapping', () => {
  if (V.priceWord('Great') !== 'Fair' || V.priceWord('Good') !== 'Fair' || V.priceWord('Lopsided') !== 'Lopsided' || V.priceWord('Unfair') !== 'Unfair') throw new Error('priceWord mapping mismatch');
  return { Great: V.priceWord('Great'), Good: V.priceWord('Good'), Lopsided: V.priceWord('Lopsided'), Unfair: V.priceWord('Unfair') };
});
live('bounded saturation parity on measured fixture candidate', () => {
  const P = (id, name, pos, age, ppg, value) => ({ id, name, pos, age, ppg, value, projected: true });
  const K = (season, round, original, value) => ({ season, round, original, value, ktcRound: round, ktcTier: 'mid' });
  const SLOTS = ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX'];
  const league = { season: 2026, league_id: 'registry-parity', roster_positions: SLOTS.concat(Array(8).fill('BN')), scoring_settings: { rec: 1, pass_td: 4, rush_td: 6, rec_td: 6, bonus_rec_te: 0 } };
  const teams = [
    { rosterId: 1, teamName: 'A', ownerId: 'u1', strategySeason: 2026, record: { wins: 7, losses: 5, ties: 0, fpts: 1480, fptsAgainst: 1450 }, plist: [P('a-qb', 'A QB', 'QB', 27, 20, 5000), P('a-rb', 'A RB', 'RB', 28, 8, 1800), P('a-wr', 'A WR', 'WR', 24, 16, 6000)], picks: [K(2027, 1, 1, 3000)] },
    { rosterId: 2, teamName: 'B', ownerId: 'u2', strategySeason: 2026, record: { wins: 7, losses: 5, ties: 0, fpts: 1480, fptsAgainst: 1450 }, plist: [P('b-qb', 'B QB', 'QB', 27, 20, 5000), P('b-rb', 'B RB', 'RB', 24, 16, 5900), P('b-wr', 'B WR', 'WR', 28, 8, 1900)], picks: [K(2027, 1, 2, 3000)] }
  ];
  const out = S.optimizeTrades({ teams, slots: SLOTS, league, myRosterId: 1, partnerRosterId: 2, objective: 'contend', recommendationMode: 'max-benefit', objectivePolicy: 'vault50-bounded-v1', options: { maxPerSide: 1, maxPackageSize: 1, weekly: false } });
  const c = out.alternatives[0] || out.proposed;
  if (!c || !c.rawComponents || !c.components) throw new Error('no measured candidate');
  let n = 0;
  for (const k of Object.keys(c.rawComponents)) {
    if (typeof c.rawComponents[k] === 'number' && typeof c.components[k] === 'number') {
      const exp = c.rawComponents[k] / (1 + Math.abs(c.rawComponents[k]));
      if (Math.abs(exp - c.components[k]) > 5e-3) throw new Error(`${k}: got ${c.components[k]}, expected ${exp}`);
      n++;
    }
  }
  return { componentsChecked: n, candidate: c.key || c.id };
});
live('package pricing Lp reference', () => {
  const a = [100, 200], b = [150, 150], p = 2;
  const sum = xs => xs.reduce((s, x) => s + x, 0);
  const pow = xs => { const m = Math.max(...xs); return m * Math.pow(sum(xs.map(v => Math.pow(v / m, p))), 1 / p); };
  const va = pow(a), vb = pow(b), ra = sum(a), rb = sum(b), ratio = va / vb;
  const exp = { valueA: ratio >= ra / rb ? rb * ratio : ra, valueB: ratio >= ra / rb ? rb : ra / ratio, signedPct: 200 * (va - vb) / (va + vb), additivePct: 200 * (ra - rb) / (ra + rb) };
  const got = PackagePricing.compare(a, b, p);
  for (const k of Object.keys(exp)) if (Math.abs(got[k] - exp[k]) > 1e-9) throw new Error(`${k}: got ${got[k]}, expected ${exp[k]}`);
  if (PackagePricing.compare([], b) !== null) throw new Error('invalid input should return null');
  return { got: { valueA: got.valueA, valueB: got.valueB, signedPct: got.signedPct }, nullOnInvalid: true };
});
live('rosterValue unknown/partial/known semantics', () => {
  const unknown = DI.rosterValue(null, () => 1);
  if (unknown.status !== 'unknown' || unknown.total !== null) throw new Error('null snapshot must be unknown with null total');
  const partial = DI.rosterValue({ verified: true, rosters: { 1: ['p1', 'p2'] } }, id => id === 'p1' ? 100 : null);
  if (partial.status !== 'partial' || partial.total !== null || partial.missing.join(',') !== 'p2') throw new Error('missing price must stay partial with missing list');
  const known = DI.rosterValue({ verified: true, rosters: { 1: ['p1', 'p2'] } }, () => 100);
  if (known.status !== 'known' || known.total !== 200) throw new Error('known total mismatch');
  return { unknown: unknown.status, partial: { status: partial.status, total: partial.total, missing: partial.missing }, knownTotal: known.total };
});
live('transitionPlan readiness status reference', () => {
  const p = (id) => ({ id, name: id, pos: 'QB', age: 27, ppg: 20, value: 5000, projected: true });
  const k = (season, round, original) => ({ season, round, original, value: 3000, ktcRound: round, ktcTier: 'mid' });
  const teams = [
    { rosterId: 1, teamName: 'A', ownerId: 'u1', record: { wins: 5, losses: 5, ties: 0 }, strategySeason: 2026, plist: [p('a1')], picks: [k(2027, 1, 1)] },
    { rosterId: 2, teamName: 'B', ownerId: 'u2', record: { wins: 5, losses: 5, ties: 0 }, strategySeason: 2026, plist: [p('b1')], picks: [k(2027, 1, 2)] }
  ];
  const empty = S.transitionPlan({ teams, slots: ['QB', 'RB', 'WR', 'TE', 'FLEX'], league: { season: 2026 }, transition: {} });
  if (empty.status !== 'structurally-valid' || empty.ok !== true || empty.schemaVersion !== 'vault-league-transition-v2') throw new Error('empty transition status mismatch: ' + empty.status);
  return { status: empty.status, ok: empty.ok, schema: empty.schemaVersion };
});

const defects = [
  { id: 'transition-ok-incomplete', status: 'fixed-in-vault50', severity: 'medium', area: 'strategy.transitionPlan', description: 'Vault 4.6 returned ok:true for plans with non-empty requiresRules or unresolved assignments/expansion.', fix: 'Vault 5.0 adds structurallyValid, readyForHypotheticalExecution, status and completeness; ok is true only when ready (or structurally valid with no requested change).', evidence: ['scripts/check-vault50-recommendations.js', 'scripts/check-strategy-engine.js', 'scripts/check-vault46-guardrails.js'] },
  { id: 'future-pick-rights-assigned-pick', status: 'fixed-in-vault50', severity: 'low', area: 'strategy.transitionPlan', description: 'A dissolved-franchise pick explicitly assigned in dispersal could still appear in unresolvedFuturePickRights and trigger future-pick-right-treatment.', fix: 'dispersal-assigned pick keys are excluded from unresolvedFuturePickRights; unresolved rights owned by other teams remain listed unless treated.', evidence: ['scripts/check-strategy-engine.js', 'scripts/check-vault50-recommendations.js'] },
  { id: 'objective-depreciation-leverage', status: 'policy-risk-addressed-provisional', severity: 'medium', area: 'strategy.optimizeTrades objective policy', description: 'Under the Vault 4.6 linear objective score, depreciation component magnitude had high leverage relative to lineup (4.6 audit measured 2.17x on its fixture).', fix: 'Vault 5.0 default vault50-bounded-v1 applies signed saturation c/(1+|c|) to every component with unchanged weights; leverage falls but is redistributed, so policy version is reported.', evidence: ['docs/audit/vault50/objective-normalization.json', 'scripts/audit-vault50-policy.js'] },
  { id: 'pareto-before-mode-eligibility', status: 'fixed-in-vault50-milestone-1', severity: 'high', area: 'strategy.optimizeTrades + strategy.partnerIntelligence Pareto frontiers', description: 'Pareto dominance was computed over all measured packages before recommendation-mode eligibility filtering, so a package excluded by the selected mode (Unfair market, partner-negative, incomplete partner evidence) could dominate and remove a feasible recommendation and its alternatives.', fix: 'Eligibility is computed before the feasible recommendation frontier; the unrestricted diagnostic frontier remains separately reported at result.pareto (frontier/dominated/frontierKeys/dominatedKeys) with candidate diagnosticParetoEfficient/diagnosticDominatedBy fields, while result.pareto.feasible and candidate paretoEfficient/dominatedBy represent the feasible frontier. partnerIntelligence reports packageSearch.diagnosticPareto and packageSearch.feasiblePareto. Regression checks plus legacy pinned scripts validate the change.', evidence: ['scripts/check-vault50-pareto.js', 'docs/audit/vault50/pareto-frontiers.json', 'scripts/check-vault50-recommendations.js', 'scripts/check-vault46-optimizer.js', 'scripts/check-vault451-strategy.js'] },
  { id: 'generated-package-size-bound', status: 'fixed-in-vault50-milestone-1', severity: 'medium', area: 'strategy.optimizeTrades candidate generation', description: 'The category two-for-one generator emitted a two-asset outgoing package even when maxPackageSize/maxPerSide were set to 1; the out-of-bounds package could become feasible-recommendable once mode eligibility was applied before Pareto.', fix: 'The two-for-one generator now requires wantMax >= 2; generated packages in bounded mode respect the requested package-size bound, verified by check-vault50-pareto.js.', evidence: ['scripts/check-vault50-pareto.js', 'docs/audit/vault50/pareto-frontiers.json'] }
];

const outDir = path.join(ROOT, 'docs', 'audit', 'vault50');
fs.mkdirSync(outDir, { recursive: true });
const missing = entries.filter(e => !e.exists);
const refMissing = entries.flatMap(e => (e.referenceScriptsChecked || []).filter(c => !c.exists).map(c => ({ entry: e.id, script: c.script })));
const summary = {
  totalEntries: entries.length,
  existing: entries.length - missing.length,
  missing: missing.map(e => e.id),
  liveChecksPassed: liveChecks.filter(c => c.ok).length,
  liveChecksFailed: liveChecks.filter(c => !c.ok),
  referenceScriptsMissing: refMissing
};
const report = {
  schemaVersion: 'vault50-analytical-registry-v1',
  generatedAt: new Date().toISOString(),
  status: missing.length === 0 && liveChecks.every(c => c.ok) && refMissing.length === 0 ? 'pass' : 'review',
  summary,
  entryFields: ['id', 'name', 'file', 'symbol', 'line', 'exists', 'category', 'definition', 'formula', 'inputs', 'units', 'denominator', 'coverage', 'unknownSemantics', 'assumptions', 'outputs', 'consumers', 'limitations', 'independentReference', 'epistemicType', 'status', 'existenceCheck'],
  entries,
  liveReferenceChecks: liveChecks,
  confirmedDefects: defects,
  notes: [
    'Existence checks search the named source file for the actual function pattern and record its line.',
    'Independent reference checks are small live recomputations/semantic fixtures; they are not a claim that every analytical function is validated.',
    'No official pricing, grading weight, crawler, paid service or Sleeper write is changed by this registry.'
  ]
};
fs.writeFileSync(path.join(outDir, 'analytical-registry.json'), JSON.stringify(report, null, 2) + '\n');
const md = [
  '# Vault 5.0 analytical registry',
  '',
  `Generated: ${report.generatedAt} · status: **${report.status}**`,
  '',
  `Entries: ${summary.totalEntries} · existing: ${summary.existing} · missing: ${summary.missing.length} · live reference checks: ${summary.liveChecksPassed}/${liveChecks.length} passed`,
  '',
  '## Entries',
  '',
  '| ID | File:line | Type | Category | Status |',
  '| --- | --- | --- | --- | --- |',
  ...entries.map(e => `| \`${e.id}\` | \`${e.file}:${e.line == null ? 'missing' : e.line}\` | ${e.epistemicType} | ${e.category} | ${e.exists ? e.status : 'MISSING'} |`),
  '',
  '## Live independent reference checks',
  '',
  ...liveChecks.map(c => `- ${c.ok ? 'PASS' : 'FAIL'} — ${c.name}${c.error ? ': ' + c.error : ''}`),
  '',
  '## Confirmed defects',
  '',
  ...defects.map(d => `- \`${d.id}\` (${d.status}, ${d.severity}): ${d.description} Fix: ${d.fix} Evidence: ${d.evidence.join(', ')}`),
  '',
  '## Notes',
  '',
  ...report.notes.map(n => '- ' + n),
  ''
].join('\n');
fs.writeFileSync(path.join(outDir, 'analytical-registry.md'), md);
console.log(JSON.stringify(summary));
if (report.status !== 'pass') process.exit(1);
