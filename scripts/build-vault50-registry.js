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
const VaultTradePolicy = require(path.join(ROOT, 'trade-policy.js'));

const entries = [
  {
    id: 'vault.fairnessBucket', file: 'vault-core.js', symbol: 'fairnessBucket', match: /fairnessBucket\s*\(pctDiff\s*,\s*fitA\s*,\s*fitB\)/,
    name: 'Vault fairness band and fit bucket', category: 'formula',
    definition: 'Converts an absolute market-value percentage gap into the validated Fair/Lopsided/Unfair band and, inside Fair, upgrades by roster fit.',
    formula: 'pctDiff >= 41 -> Unfair; pctDiff >= 14 -> Lopsided; fitA <= -2 or fitB <= -2 -> Fair; both fit >= 2 -> Great; one fit >= 2 -> Good; else Fair (thresholds VAULT_CONFIG.FAIR_PCT=14, LOPSIDED_PCT=41, GOOD_FIT_THRESHOLD=2).',
    inputs: ['pctDiff (absolute % gap)', 'fitA (roster fit points side A)', 'fitB (roster fit points side B)'], units: '% gap and fit points', denominator: 'Additive asset values in the percentage gap; fit is separate point scale',
    coverage: 'Complete for any finite percentage and fit inputs; returns null when pctDiff or either fit input is missing/non-finite', unknownSemantics: 'Non-finite pctDiff or fit inputs return null (never a Fair default); callers must pass known values. Timeline push-path even-price filtering passes explicit 0,0 fit.',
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

entries.push(...[
  {
    id: 'player.weeklyMedian', file: 'strategy-core.js', symbol: 'medianSorted', match: /function medianSorted\s*\(sorted\)/,
    name: 'Weekly median scoring', category: 'formula',
    definition: 'Median of observed weekly scoring values; even counts average the two middle values.',
    formula: 'sort ascending; n odd -> s[(n-1)/2]; n even -> (s[n/2-1]+s[n/2])/2; empty -> null.',
    inputs: ['array of finite weekly points'], units: 'fantasy points per game', denominator: 'Observed scoring games (null for zero rows)',
    coverage: 'Any supplied finite weekly point set; DNP rows excluded', observationPeriod: 'Supplied weekly scoring history for the relevant season/window',
    unknownSemantics: 'Empty input returns null; never zero-filled.', assumptions: ['Weekly points use actual league scoring.'],
    outputs: ['number|null'], consumers: ['playerEvidence weekly distribution', 'player card', 'rankings', 'compare'],
    limitations: ['Descriptive center; no opponent or game-script adjustment.'],
    independentReference: { script: 'scripts/check-vault50-player-analytics.js', method: 'Independent median/quantile implementation on fixture and real-data recomputation.' },
    epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'player.quantileSorted', file: 'strategy-core.js', symbol: 'quantileSorted', match: /function quantileSorted\s*\(sorted,\s*q\)/,
    name: 'Linear empirical quantile', category: 'formula',
    definition: 'Linear-interpolation empirical quantile used for floor (q=.25), ceiling (q=.90), IQR and median parity.',
    formula: 'clamp q to [0,1]; i=(n-1)q; lo=floor(i), hi=ceil(i); s[lo]+(s[hi]-s[lo])*(i-lo); empty -> null.',
    inputs: ['ascending sorted numeric array', 'q in [0,1]'], units: 'same units as input (points)', denominator: 'n-1 interpolation index over n observations',
    coverage: 'Any non-empty sorted numeric array', observationPeriod: 'Supplied weekly scoring history',
    unknownSemantics: 'Empty array returns null.', assumptions: ['Caller passes ascending values; playerEvidence sorts before calling.'],
    outputs: ['number|null'], consumers: ['playerEvidence', 'stat-catalog floor/ceiling/median parity'],
    limitations: ['Convention-dependent interpolation; no tail extrapolation.'],
    independentReference: { script: 'scripts/check-vault50-player-analytics.js', method: 'Independent quantile formula and stat-catalog parity fixture.' },
    epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'player.sampleSd', file: 'strategy-core.js', symbol: 'sampleSd', match: /function sampleSd\s*\(vals\)/,
    name: 'Sample standard deviation (n-1)', category: 'formula',
    definition: 'Sample standard deviation for weekly scoring dispersion and observed return volatility; requires at least two observations.',
    formula: 'm=mean(vals); sqrt(Σ(v-m)^2/(n-1)); n<2 -> null.',
    inputs: ['array of finite numbers'], units: 'same units as input (points or decimal returns)', denominator: 'n-1',
    coverage: 'n>=2; otherwise null', observationPeriod: 'Supplied weekly scoring or consecutive observed market returns',
    unknownSemantics: 'Fewer than two observations return null; negative roundoff clamped at zero.', assumptions: ['Observations treated as a sample, not a population.'],
    outputs: ['number|null'], consumers: ['playerEvidence weekly.sd', 'trendFromSeries volatility', 'stat-catalog swing parity'],
    limitations: ['Sensitive to outliers; irregular return intervals are not annualized.'],
    independentReference: { script: 'scripts/check-vault50-player-analytics.js', method: 'Independent n-1 SD formula and stat-catalog swing parity.' },
    epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'player.weeklyDistribution', file: 'strategy-core.js', symbol: 'playerEvidence', match: /mad:\s*round\(medianSorted/,
    name: 'Weekly scoring distribution summary', category: 'distribution',
    definition: 'Weekly distribution summary: mean, median, min/max, floor Q25, ceiling Q90, sample SD, CV, MAD, IQR and above-median rate.',
    formula: 'ppg=Σx/n; median/quantiles by linear interpolation; sd=sampleSd; cv=sd/ppg if ppg>0; MAD=median(|x-median|); IQR=Q75-Q25; aboveMedianRate=count(x>median)/n.',
    inputs: ['weeklyPoints as numbers or {points|pts|ppg, played:false} rows'], units: 'points, ratios and counts', denominator: 'n played scoring games (DNP rows excluded)',
    coverage: 'Supplied scoring rows; explicit played:false recorded as DNP', observationPeriod: 'Loaded season weekly games supplied by caller',
    unknownSemantics: 'No weekly rows -> status unavailable; valueless rows ignored not zeroed.', assumptions: ['Weekly rows are final league-scored points.'],
    outputs: ['weekly.ppg/median/floorQ25/ceilingQ90/sd/mad/iqr', 'weekly.games/dnpRows'], consumers: ['player card', 'player_rankings.html', 'compare.html', 'strategy-evidence-ui'],
    limitations: ['Small samples noisy; raw scoring, not opponent-adjusted.'],
    independentReference: { script: 'scripts/check-vault50-player-analytics.js', method: 'Independent recomputation on fixture and static weekly data.' },
    epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'player.starterQuality', file: 'strategy-core.js', symbol: 'playerEvidence', match: /starterQualityStatus:/,
    name: 'Starter-quality week count and rate', category: 'distribution',
    definition: 'Counts weekly performances at or above a starter-quality threshold with threshold basis; rate divides by observed games.',
    formula: 'threshold=supplied starterThreshold, else replacementLevel, else null; count=games x>=threshold; rate=count/n when known; basis labels supplied/replacement/threshold-not-supplied.',
    inputs: ['observed weekly points', 'starterThreshold or replacementLevel'], units: 'weeks and proportion', denominator: 'n played scoring games',
    coverage: 'Known only when threshold/replacement supplied or derivable', observationPeriod: 'Supplied weekly scoring history',
    unknownSemantics: 'No threshold -> count/rate null and threshold-not-supplied status.', assumptions: ['Threshold is absolute season scoring, not opponent-adjusted.'],
    outputs: ['weekly.starterThreshold/Basis', 'starterQualityWeeks/Rate'], consumers: ['strategy-evidence-ui', 'player card', 'compare.html', 'team-analyzer.html'],
    limitations: ['Single-level count; not playoff or matchup specific.'],
    independentReference: { script: 'scripts/check-vault50-player-analytics.js', method: 'Independent threshold count with supplied and derived thresholds.' },
    epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'player.observedAvailability', file: 'strategy-core.js', symbol: 'playerEvidence', match: /observedAvailabilityShare:/,
    name: 'Observed availability and availability-adjusted PPG', category: 'formula',
    definition: 'Availability share is games played divided by team games (or explicit weekly rows when DNP-inclusive rows are supplied); adjusted PPG spreads total points across those opportunities.',
    formula: 'teamGames positive integer >= n else null; denom=teamGames, else explicitRows when dnpRows>0 and explicitRows>=n; share=n/denom; missed=denom-n; adjustedPpg=Σx/denom.',
    inputs: ['played weekly rows', 'teamGames or explicit DNP rows'], units: 'proportion and points per team game', denominator: 'player team games (or explicit row count fallback)',
    coverage: 'Requires teamGames or explicit DNP rows; bye/injury separation unavailable in fallback', observationPeriod: 'Supplied weekly history and team schedule window',
    unknownSemantics: 'Denominator unknown -> share/missed/adjusted null; played:false is missed opportunity not zero game.', assumptions: ['Missing team weeks represent non-scoring opportunities under disclosed denominator.'],
    outputs: ['weekly.observedAvailabilityShare', 'missedGames', 'availabilityAdjustedPpg', 'availability.observedAvailabilityPct'], consumers: ['player card', 'compare.html', 'team usefulness', 'strategy evidence UI'],
    limitations: ['Byes/injuries not separated in row-count fallback; historical not projected.'],
    independentReference: { script: 'scripts/check-vault50-player-analytics.js', method: 'Independent 12/17 availability fixture and explicit DNP rows.' },
    epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'player.replacementAdjusted', file: 'strategy-core.js', symbol: 'playerEvidence', match: /availabilityAdjustedValue:/,
    name: 'Replacement-adjusted production (healthy and availability-adjusted)', category: 'formula',
    definition: 'Separates healthy replacement edge, availability-adjusted value and observed weekly edges above replacement.',
    formula: 'healthyEdge=projectedPpg-replacementLevel; share=clamp(gamesLeft/weeksLeft or availability,0,1); availabilityAdjustedValue=healthyEdge*share; observed: aboveReplacementWeeks=count(x>=replacementLevel), totalEdge=Σ(x-replacementLevel), edgePerTeamGame=totalEdge/teamGames.',
    inputs: ['projected or healthy PPG', 'replacementLevel', 'availability or gamesLeft/weeksLeft', 'observed weekly points'], units: 'points per game and total points', denominator: 'Replacement level per game; team games for edgePerTeamGame',
    coverage: 'Projected metric requires PPG and replacement; observed requires weekly points and replacement', observationPeriod: 'Current projection/remaining schedule; observed weekly history',
    unknownSemantics: 'Missing replacement or availability leaves value null with status partial/unavailable.', assumptions: ['Replacement level is approved positional baseline; availability scales edge linearly.'],
    outputs: ['production.replacementAdjusted.value', 'availabilityAdjustedValue', 'healthyValue', 'observedWeekly.totalEdge/edgePerTeamGame'], consumers: ['playerEvidence', 'player card', 'compare', 'team analyzer'],
    limitations: ['Linear availability scaling is an assumption; replacement varies by league rules.'],
    independentReference: { script: 'scripts/check-vault50-player-analytics.js', method: 'Independent healthy, availability-adjusted and observed replacement-edge calculations.' },
    epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'player.priceRelativeProduction', file: 'strategy-core.js', symbol: 'playerEvidence', match: /pointsPer1000Value:/,
    name: 'Production relative to market price', category: 'rate',
    definition: 'Descriptive production per 1,000 of current market value with optional replacement-edge variant; not a return or efficiency forecast.',
    formula: 'pointsPer1000Value=ppg/marketValue*1000; valuePerPpg=marketValue/ppg; replacementEdgePer1000Value=(ppg-replacementLevel)/marketValue*1000; rate basis prefers projected PPG, else latest completed actual PPG, else observed weekly PPG.',
    inputs: ['market value >0', 'projected/actual/weekly PPG', 'optional replacementLevel'], units: 'points per 1,000 value; value per point', denominator: 'Current market value (per 1,000)',
    coverage: 'Positive market value and production rate; basis disclosed', observationPeriod: 'Current market price paired with projection or latest completed-season/observed PPG',
    unknownSemantics: 'Missing value or production -> unavailable; no zero fill.', assumptions: ['Market value is approved current model price, not salary.'],
    outputs: ['productionRelativeToPrice.pointsPer1000Value', 'valuePerPpg', 'replacementEdgePer1000Value', 'basis'], consumers: ['player_rankings.html Pts/$1k', 'market.html', 'player card', 'compare'],
    limitations: ['Mixes current price with historical/projected production by availability; descriptive only.'],
    independentReference: { script: 'scripts/check-vault50-player-analytics.js', method: 'Independent PPG/value*1000 and edge reference; missingness fixtures.' },
    epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'player.positionalScarcity', file: 'strategy-core.js', symbol: 'playerEvidence', match: /replacementPctOfTop:/,
    name: 'Positional scarcity and replacement level', category: 'formula',
    definition: 'Derives positional replacement from supplied replacement level or pool supply and starter demand; reports top/median positional production and replacement ratios.',
    formula: 'if demand d and pool has >d same-pos PPG: sort desc, replacement=desc[d]; positionTop=desc[0]; positionMedian=median(pool); replacementPctOfTop=replacement/top; replacementEdgePctOfTop=(top-replacement)/top; VORP=rate-replacement.',
    inputs: ['playerPool with pos and ppg/seasonPpg', 'starterDemand', 'optional replacementLevel', 'production rate'], units: 'PPG, ratio and counts', denominator: 'Position top PPG for ratios; pool size/demand disclosed',
    coverage: 'Derived when pool count exceeds demand; else supplied replacement or partial descriptive', observationPeriod: 'Current supplied player pool and starter demand',
    unknownSemantics: 'Insufficient pool or missing replacement/rate -> partial/unavailable nulls.', assumptions: ['Pool represents relevant league universe; starter demand is league starting requirement.'],
    outputs: ['positionalScarcity.replacementLevel', 'replacementPctOfTop', 'replacementEdgePctOfTop', 'vorp', 'positionTopPpg/positionMedianPpg'], consumers: ['playerEvidence', 'player card', 'market.html', 'compare'],
    limitations: ['Static pool; flex/superflex allocation and taxi squads not modeled here.'],
    independentReference: { script: 'scripts/check-vault50-player-analytics.js', method: 'Independent pool derivation of the (d+1)th highest PPG and ratios.' },
    epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'player.trajectory', file: 'strategy-core.js', symbol: 'playerEvidence', match: /slopePpgPerSeason:/,
    name: 'Historical production trajectory', category: 'model',
    definition: 'OLS slope of completed-season PPG against season year, excluding current season; reports first/latest/peak/rank changes without forecasting.',
    formula: 'completed seasons finite PPG sorted by year x and PPG y; slope=Σ(x-mx)(y-my)/Σ(x-mx)^2; delta=latest-first; pctChange=delta/first*100; peak=max(y); >=2 completed seasons.',
    inputs: ['seasonHistory keyed by season with ppg, optional games/posRank', 'currentSeason to exclude'], units: 'PPG per season, PPG and % change', denominator: 'Σ(x-mx)^2 for slope; first PPG for percent change',
    coverage: 'At least two completed seasons with finite PPG; current season excluded', observationPeriod: 'Completed seasons prior to currentSeason',
    unknownSemantics: 'Fewer than two seasons -> insufficient-seasons; no current-season leakage.', assumptions: ['Season PPG values are final and comparable as supplied.'],
    outputs: ['productionTrajectory.slopePpgPerSeason', 'deltaPpg', 'pctChange', 'peakPpg/peakSeason', 'posRankChange'], consumers: ['playerEvidence', 'player card', 'compare', 'team analyzer'],
    limitations: ['Unweighted OLS sensitive to endpoints/small n; no age adjustment or forecast.'],
    independentReference: { script: 'scripts/check-vault50-player-analytics.js', method: 'Independent OLS slope on completed-season PPG and exclusion of current season.' },
    epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'player.marketWindows', file: 'strategy-core.js', symbol: 'trendFromSeries', match: /function trendFromSeries\s*\(series\)/,
    name: 'Dated market value change windows', category: 'formula',
    definition: 'Returns latest dated mark, trailing 30/90-day change and %, total change/pct, and observed volatility/drawdown.',
    formula: 'sort valid dated rows; for days in [30,90]: inWindow = rows with t>=latest.t-days*86400000; need >=2; change=latest.value-first.value; pct=change/first.value*100; totalChange=latest-first.',
    inputs: ['dated series [{date,value,estimated?}]'], units: 'value units and % change', denominator: 'Window start value; window >=2 marks',
    coverage: 'Finite dates and values; windows independently insufficient if <2 marks', observationPeriod: 'Trailing 30 and 90 days ending at latest dated mark',
    unknownSemantics: 'No rows -> unavailable; insufficient window -> status with count; no interpolation.', assumptions: ['Dated marks are approved historical market values for active format.'],
    outputs: ['latestValue', 'windows[30/90]', 'totalChange/totalPct', 'volatility'], consumers: ['player-card chart/evidence', 'market.html', 'strategy-evidence-ui'],
    limitations: ['Descriptive trailing change, not forecast; stale/irregular marks reduce comparability.'],
    independentReference: { script: 'scripts/check-vault50-player-analytics.js', method: 'Independent dated-series windows and observed-return fixture.' },
    epistemicType: 'retrospective', status: 'active'
  },
  {
    id: 'player.observedVolatility', file: 'strategy-core.js', symbol: 'trendFromSeries', match: /returnSdPct:/,
    name: 'Observed market return volatility and drawdown', category: 'distribution',
    definition: 'Dispersion of consecutive non-estimated market-value returns plus max drawdown and range; irregular intervals are not annualized.',
    formula: 'observed=non-estimated rows; r_i=v_i/v_{i-1}-1 for positive consecutive values; sample SD*100; meanAbsReturnPct=mean(|r|)*100; maxUp/Down=max/min r*100; maxDrawdown=max_t((peak_t-v_t)/peak_t)*100; requires >=2 returns (>=3 observed points).',
    inputs: ['dated series with estimated flag'], units: 'percent return, drawdown/range', denominator: 'Consecutive observed pairs; running peak for drawdown',
    coverage: 'Estimated marks excluded; insufficient data returns status and partial drawdown/range where >=2 observed points', observationPeriod: 'Observed dated marks; interval irregularity retained',
    unknownSemantics: 'Fewer than 3 observed points -> insufficient-observations; never substitutes estimated marks or zero.', assumptions: ['Non-estimated marks are actual; irregular gaps not annualized.'],
    outputs: ['volatility.status', 'returnSdPct', 'meanAbsReturnPct', 'maxDrawdownPct', 'observedPoints/estimatedExcluded'], consumers: ['player-card', 'player_rankings.html', 'compare.html', 'market.html'],
    limitations: ['Depends on mark frequency; not a risk model or annualized volatility.'],
    independentReference: { script: 'scripts/check-vault50-player-analytics.js', method: 'Independent return SD/drawdown and estimated-mark exclusion check.' },
    epistemicType: 'retrospective', status: 'active'
  },
  {
    id: 'player.rosterMarginal', file: 'strategy-core.js', symbol: 'lineupMarginal', match: /function lineupMarginal\s*\(roster,\s*target/,
    name: 'Roster-specific marginal lineup usefulness', category: 'formula',
    definition: 'Exact points added by a player to a particular legal optimal lineup: base optimal total minus optimal total without that player, floored at zero.',
    formula: 'base=optimal over roster; without=optimal excluding target; marginalLineupPpg=max(0,base-without); weekly mode averages independent optimal lineups over weeks when availability rows exist, else static projections.',
    inputs: ['roster with ids/positions/projections', 'target player/id', 'legal slots', 'optional weeks'], units: 'projected points per week', denominator: 'Mean across modeled periods',
    coverage: 'Target on roster, non-empty legal slots and optimizer; missing projections NaN (slots unfilled)', observationPeriod: 'Current projections or supplied weekly weeks',
    unknownSemantics: 'Missing roster/slots/target -> unavailable with reason; unprojected players not zero.', assumptions: ['Shared Vault lineup optimizer defines legality; other players fixed.'],
    outputs: ['status', 'marginalLineupPpg', 'baseLineupPpg', 'withoutPlayerLineupPpg', 'basis'], consumers: ['playerEvidence rosterUsefulness', 'compare', 'team-analyzer', 'team-impact'],
    limitations: ['Roster/projection-specific; not intrinsic quality and not additive across shared slots.'],
    independentReference: { script: 'scripts/check-vault50-player-analytics.js', method: 'Independent optimal-lineup removal fixture (base 67, without 66, marginal 1; stranded edge 7).' },
    epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'player.qualityVsUsefulness', file: 'strategy-core.js', symbol: 'playerEvidence', match: /rosterUsefulness = \{/,
    name: 'Player quality versus roster-specific usefulness', category: 'formula',
    definition: 'Separates intrinsic replacement-edge quality from roster-specific marginal lineup contribution and flags quality stranded behind a stronger roster.',
    formula: 'qualityEdge=replacement or healthyEdge; marginal=lineupMarginal().marginalLineupPpg; roleSignal=adds-starting-lineup-value if marginal>0.05; quality-without-marginal-starting-value if marginal<=0.05 and qualityEdge>0.05; else no-measured-marginal-value; strandedQualityEdge=qualityEdge when stranded.',
    inputs: ['production rate and replacement level', 'roster, legal slots, optional weeks'], units: 'PPG', denominator: 'Not applicable (role classification); margins in PPG',
    coverage: 'Known only with roster/slots/optimizer context; quality edge may be known without roster', observationPeriod: 'Current roster and current projections/weeks',
    unknownSemantics: 'No roster context -> rosterUsefulness unavailable; no implied zero usefulness.', assumptions: ['0.05 PPG is a display threshold, not a probability.'],
    outputs: ['rosterUsefulness.roleSignal', 'marginalLineupPpg', 'qualityReplacementEdge', 'strandedQualityEdge'], consumers: ['player card roster contexts', 'team-analyzer stranded quality list', 'compare'],
    limitations: ['Stranded quality player can still have trade value; usefulness is specific to tested roster/slots.'],
    independentReference: { script: 'scripts/check-vault50-player-analytics.js', method: 'Fixture with 7-point quality edge and 1-point marginal; stranded classification verified.' },
    epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'player.statCatalogConsistency', file: 'stat-catalog.js', symbol: 'median', match: /id:\s*'median',\s*label:\s*'Median week'/,
    name: 'Compare catalog consistency stats (median, floor, ceiling, swing)', category: 'distribution',
    definition: 'Compare catalog weekly consistency stats matching shared player evidence conventions.',
    formula: 'median=quantile(wk.pts,.5); floor=.25; ceiling=.90 using linear (n-1)q interpolation; swing=sqrt(Σ(x-mean)^2/(n-1)) for n>=2.',
    inputs: ['A.wk weekly {pts,finish} array', 'A.gp games'], units: 'fantasy points', denominator: 'Per-game display; sample SD n-1; quantile index n-1',
    coverage: 'Weekly rows for selected games; swing null for fewer than 2 games', observationPeriod: 'Selected games/season in Compare weekly data',
    unknownSemantics: 'Empty weekly array gives null quantile; n<2 null swing.', assumptions: ['Weekly points are league-scored from static weekly data.'],
    outputs: ['median', 'floor', 'ceiling', 'swing'], consumers: ['compare.html stats panel'],
    limitations: ['Same small-sample/interpolation conventions; no availability/opponent adjustment.'],
    independentReference: { script: 'scripts/check-vault50-player-analytics.js', method: 'Cross-engine parity: stat-catalog swing/quantiles match shared playerEvidence engine.' },
    epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'roster.analyze', file: 'roster-plan.js', symbol: 'analyze', match: /function analyze\s*\(t\s*,\s*slots\)/,
    name: 'Roster construction analytics (vault-roster-analytics-v1)', category: 'aggregate',
    definition: 'Comprehensive read-only roster analytics: legal lineup distribution, marginal contributions, value roles, position depth, flex opportunity cost, availability, concentration, age exposure, draft capital and flexibility components.',
    formula: 'Shared compute(t,slots,full=true) over weekly/static periods; per-period legal optimal lineup with player removal, slot removal, dedicated-only lineup, position-group removal and single-starter absence stress; aggregates by periods and priced value.',
    inputs: ['team t with plist, picks, reserveIds, taxiIds', 'legal slots', 'optional Vault._lineupWeeks weekly projections'], units: 'points/week, market value, %, counts', denominator: 'Modeled periods n, priced player market value, legal slot count',
    coverage: 'Unique player ids, legal slots, usable projections and season match; else unavailable with reason', observationPeriod: 'Current roster/projections and loaded weekly projection weeks',
    unknownSemantics: 'Unprojected players leave slots unfilled (not zero); unpriced assets excluded from value denominators; missing picks withhold value totals.', assumptions: ['Other players/projections fixed; reserve/taxi follow shared pool and are flagged.'],
    outputs: ['lineup', 'players', 'value', 'depth', 'construction', 'flex', 'availability', 'concentration', 'ageExposure', 'capital', 'flexibility'], consumers: ['team-analyzer.html', 'coach.js', 'team-impact.js', 'today.html line cover'],
    limitations: ['Absence stress is not injury probability; market value not trade value; no future-season projection beyond existing outlook.'],
    independentReference: { script: 'scripts/check-vault50-roster-analytics.js', method: 'Exhaustive independent lineup backtracking and hand-checkable weekly fixture (678 assertions).' },
    epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'roster.lineupDistribution', file: 'roster-plan.js', symbol: 'compute', match: /medianPointsPpg:round\(median\(periodTotals\)/,
    name: 'Legal lineup distribution and fill', category: 'distribution',
    definition: 'Distribution of optimal legal lineup totals across modeled periods plus fill rate and unfilled slots.',
    formula: 'per-period optimal total; mean=Σ/n; median=median(totals); floor=min; ceiling=max; sd=sqrt(Σ(t-mean)^2/(n-1)); fillRatePct=100*filledSlots/(slots*n).',
    inputs: ['roster projections or weekly rows', 'legal slots'], units: 'points/week and %', denominator: 'n modeled periods; slot count*n for fill rate',
    coverage: 'Known when analyze status ok; missing projections leave slots unfilled', observationPeriod: 'Weekly projection weeks if availability loaded, else one static period',
    unknownSemantics: 'Unprojected players NaN and excluded; fewer than two periods -> SD null.', assumptions: ['Vault bestSlotAssignment maximizes legal points and reports unfilled slots.'],
    outputs: ['lineup.mean/median/floor/ceiling/sdPointsPpg', 'fillRatePct'], consumers: ['Team Analyzer roster analytics', 'Coach', 'Today lineup cover', 'team-impact positional need'],
    limitations: ['Weekly variance can reflect byes/injuries; static mode has no week distribution.'],
    independentReference: { script: 'scripts/check-vault50-roster-analytics.js', method: 'Independent exhaustive lineup totals matched to engine.' },
    epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'roster.valueAccounting', file: 'roster-plan.js', symbol: 'compute', match: /accountingOk:Math\.abs\(accounting-out\.market\)/,
    name: 'Lineup usefulness of market value', category: 'formula',
    definition: 'Partitions priced player market value by modeled lineup role into starter value, useful cover value and no-lineup-path value with identity check.',
    formula: 'roles starter (starts>0), cover (not starter, single-starter absence cover weeks>0), else no-lineup-path/no-projection/not-lineup-eligible; starter+usefulBench+nonContributing must equal priced market value; nonContributingSharePct=100*nonContributing/market.',
    inputs: ['player values >0', 'analyze roles'], units: 'market value units and %', denominator: 'Total priced player market value',
    coverage: 'Priced players only; unpriced count disclosed; reserve/taxi subset reported', observationPeriod: 'Current prices and current modeled lineup roles',
    unknownSemantics: 'Unpriced players excluded from buckets never zero; zero market -> share null; accountingOk flag.', assumptions: ['Role classification uses current projections and single-starter absence stress.'],
    outputs: ['value.starterValue/usefulBenchValue/nonContributingValue/nonContributingSharePct/accountingOk'], consumers: ['Team Analyzer roster analytics', 'Coach'],
    limitations: ['Non-contributing market value can still have trade value; not lineup strength or trade pricing.'],
    independentReference: { script: 'scripts/check-vault50-roster-analytics.js', method: 'Fixture priced value 26,800 = 23,500 starter + 2,500 cover + 800 non-contributing.' },
    epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'roster.marginalStarter', file: 'roster-plan.js', symbol: 'compute', match: /marginalPpg:round\(st\.removalLossSum\/n,\s*4\)/,
    name: 'Per-player marginal lineup contribution', category: 'formula',
    definition: 'Each player\'s mean loss in optimal legal lineup points when removed, plus starts, points per start and distinct cover weeks.',
    formula: 'per period loss_p=baseOptimal-optimal(without p); marginalPpg=Σloss/n; absenceLossMeanPpg=Σloss/starts; absenceLossWorstPpg=max loss; coverWeeks=distinct periods where player enters after another starter removed.',
    inputs: ['player projections/availability', 'legal slots'], units: 'points/week and counts', denominator: 'n periods for marginalPpg; starts for absenceLossMeanPpg',
    coverage: 'All roster players including ineligible/unprojected (role labels, marginal 0)', observationPeriod: 'Modeled periods (weekly or static)',
    unknownSemantics: 'Unprojected players cannot be removed as starters; roles disclosed; no zero projection substitution.', assumptions: ['Other players fixed; shared legal optimizer.'],
    outputs: ['players[].marginalPpg', 'absenceLossMeanPpg', 'absenceLossWorstPpg', 'starts', 'coverWeeks', 'role'], consumers: ['Team Analyzer', 'Coach', 'team-impact marginalTradeNeed'],
    limitations: ['Marginal contributions not additive when players compete for same slot or cover each other.'],
    independentReference: { script: 'scripts/check-vault50-roster-analytics.js', method: 'Independent removal-loss calculations against exhaustive lineup reference.' },
    epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'roster.replacementDepth', file: 'roster-plan.js', symbol: 'compute', match: /positionDepth\[c\.pos\]/,
    name: 'Replacement depth and absent-starter stress', category: 'formula',
    definition: 'Mean single-starter absence loss and per-position group absence loss (removing all base starters at a position) using best legal refill.',
    formula: 'single-starter loss per period=base optimal-optimal without starter, averaged per starter; position absence loss=base-optimal with all players at position removed, averaged over periods where that position has starter; bestReservePpg=max projected PPG among non-starting projected players at position.',
    inputs: ['roster projections/availability', 'legal slots'], units: 'points/week, counts', denominator: 'Periods with filled lineup / periods with starter at position',
    coverage: 'Position entries for roster/lineup positions; tests only where projections/modeled rows exist', observationPeriod: 'Modeled periods (weekly if availability loaded)',
    unknownSemantics: 'No periods with starter -> absenceLoss null; no projections -> bestReservePpg null; absences are stress not probability.', assumptions: ['Other positions fixed; refill may use flex legally.'],
    outputs: ['depth.meanStarterLossPpg', 'worstStarterLossPpg', 'position[pos].absenceLossPpg', 'bestReservePpg', 'usefulBenchCount'], consumers: ['Team Analyzer', 'Coach', 'Today line cover ranking'],
    limitations: ['Not injury probability or additive across absences; one position group tested at a time.'],
    independentReference: { script: 'scripts/check-vault50-roster-analytics.js', method: 'Independent exhaustive lineup removal and position-group absence checks.' },
    epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'roster.flexOpportunity', file: 'roster-plan.js', symbol: 'flexPremiumPpg', match: /const flexPremiumPpg=round/,
    name: 'Flex-slot premium and opportunity cost', category: 'formula',
    definition: 'Assignment-invariant value of flex eligibility: premium of optimal lineup with flex over dedicated slots only, and mean points lost removing one flex slot.',
    formula: 'dedicatedOnlyOptimal=optimal using non-flex slots only; flexPremiumPpg=max(0,mean(optimal)-mean(dedicatedOnlyOptimal)); slot marginal=mean(base-optimal without slot); flexOpportunityCostPpg=mean flex slot marginal; per-slot marginals reported.',
    inputs: ['player projections/availability', 'legal slots with flex definitions'], units: 'points/week', denominator: 'Modeled periods n; flex slot count for opportunity cost',
    coverage: 'Flex slots detected by shared slotAllows length>1; null opportunity if no flex slots', observationPeriod: 'Modeled periods (weekly or static)',
    unknownSemantics: 'No flex slots -> opportunity cost null; tie-break assignment to flex slots deliberately not reported.', assumptions: ['Flex meaning follows Vault.slotAllows; overlapping flex slots not additive.'],
    outputs: ['flex.premiumPpg', 'opportunityCostPpg', 'slotMarginalPpg', 'allSlotMarginalPpg'], consumers: ['Team Analyzer roster analytics', 'Coach', 'team-impact comparison'],
    limitations: ['Removing flex changes legality; values are local opportunity costs, not market prices.'],
    independentReference: { script: 'scripts/check-vault50-roster-analytics.js', method: 'Exhaustive independent flex premium/opportunity fixture (11.75) and invariance checks.' },
    epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'roster.availabilityResilience', file: 'roster-plan.js', symbol: 'availability', match: /fillRatePct:slotList\.length\*n>0/,
    name: 'Lineup availability and resilience', category: 'aggregate',
    definition: 'Measures lineup fill, full-lineup periods, reduced-availability starters, exposed market value and projected missed starter periods.',
    formula: 'fillRatePct=100*filledSlots/(slots*n); fullLineupPeriods=periods with zero unfilled; reducedAvailabilityStarters=players starting >=1 period with availabilityShare<1; exposedStarterValue=Σ priced values of those starters; projectedMissedStarterPeriods=Σ missedProjectedPeriods for started players.',
    inputs: ['weekly availability/projection rows', 'player values', 'legal slots'], units: '%, counts, market value', denominator: 'slots*periods for fill; priced values for exposed value',
    coverage: 'Modeled weekly when weekly rows exist else not-modeled; reduced includes byes per Sleeper weeks', observationPeriod: 'Loaded weekly projection weeks; current prices',
    unknownSemantics: 'No weekly data -> not modeled; unpriced exposed excluded from value sum; missing rows unknown not healthy.', assumptions: ['Sleeper weekly projections provide availabilityShare.'],
    outputs: ['availability.fillRatePct', 'fullLineupPeriods', 'reducedAvailabilityStarters', 'exposedStarterValue', 'projectedMissedStarterPeriods'], consumers: ['Team Analyzer', 'Coach', 'Today'],
    limitations: ['Byes/injuries not separated; projected availability not guarantee; reserve/taxi remain in pool.'],
    independentReference: { script: 'scripts/check-vault50-roster-analytics.js', method: 'Weekly fixture comparing fill, reduced-availability starters and exposed value.' },
    epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'roster.concentration', file: 'roster-plan.js', symbol: 'compute', match: /top1SharePct:share\(1\)/,
    name: 'Roster value concentration', category: 'aggregate',
    definition: 'Concentration of priced player market value: top 1/3/5 shares, HHI and value-weighted age.',
    formula: 'sort values desc; topKSharePct=100*Σ(topK)/market; HHI=Σ(value_i/market)^2; weightedAge=Σ(value*age)/Σ(value) over known-age priced players.',
    inputs: ['priced player values', 'optional ages'], units: 'percent shares and HHI (0..1)', denominator: 'Total priced player market value; known-age priced value for weighted age',
    coverage: 'Priced subset only; known age subset disclosed', observationPeriod: 'Current market values and ages',
    unknownSemantics: 'Zero priced value -> shares/HHI null; missing age excluded with count disclosed.', assumptions: ['Market value approximates roster asset concentration; picks separate.'],
    outputs: ['concentration.top1/3/5SharePct', 'hhi', 'weightedAge'], consumers: ['Team Analyzer roster analytics'],
    limitations: ['Player value concentration is not competitive concentration or future risk; picks excluded.'],
    independentReference: { script: 'scripts/check-vault50-roster-analytics.js', method: 'Independent shares and HHI fixture checks.' },
    epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'roster.ageExposure', file: 'roster-plan.js', symbol: 'compute', match: /agingStarterCount:/,
    name: 'Age-threshold exposure', category: 'aggregate',
    definition: 'Flags projected starters at or above shared position decay thresholds and reports count and market value.',
    formula: 'atRisk=players starting >=1 period with known age and age>=VAULT_CONFIG.POSITION_DECAY[pos][0]; agingStarterCount=count; agingStarterValue=Σ priced values; unknownAgePlayers=age==null count.',
    inputs: ['player ages', 'position decay thresholds', 'lineup starts', 'values'], units: 'counts, market value, years', denominator: 'Priced starter values for agingStarterValue',
    coverage: 'Known age with position threshold; unknown ages disclosed', observationPeriod: 'Current ages and modeled starter usage',
    unknownSemantics: 'Missing age excluded and counted unknown; no assumed age.', assumptions: ['Shared thresholds identify exposure, not projected decline.'],
    outputs: ['ageExposure.agingStarterCount', 'agingStarterValue', 'thresholds', 'players', 'unknownAgePlayers'], consumers: ['Team Analyzer', 'RosterPlan outlook', 'opening/declining trend'],
    limitations: ['Threshold flags ignore position production curves and are not forecasts.'],
    independentReference: { script: 'scripts/check-vault50-roster-analytics.js', method: 'Fixture checks of threshold flags, counts and unknown ages.' },
    epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'roster.capital', file: 'roster-plan.js', symbol: 'compute', match: /firstRoundSharePct:/,
    name: 'Roster draft capital composition', category: 'aggregate',
    definition: 'Reports modeled pick inventory and priced pick value relative to player plus pick value; all-or-null valuation when any pick unpriced.',
    formula: 'pickValue=0 if no picks; Σ values if every pick positive finite else null; firstRoundValue similarly; pickSharePct=100*pickValue/(playerMarket+pickValue); firstRoundSharePct=100*firstRoundValue/pickValue.',
    inputs: ['team.picks with value/round', 'priced player market value'], units: 'value units, %, counts', denominator: 'Total priced player+pick value; pickValue for first-round share',
    coverage: 'picksKnown flag; unpriced picks disclosed; total withheld if any pick lacks price', observationPeriod: 'Current pick inventory and prices',
    unknownSemantics: 'Missing picks -> picksKnown false, values null; unpriced pick -> pickValue/total/share null, priced subtotal disclosed.', assumptions: ['Pick values are current modeled prices, not rookie outcomes.'],
    outputs: ['capital.picksKnown', 'pickCount', 'pickValue', 'pricedPickSubtotal', 'firstRoundCount', 'firstRoundSharePct', 'pickSharePct'], consumers: ['Team Analyzer', 'Coach', 'RosterPlan compare/render'],
    limitations: ['Current pick inventory only; no slot change/rookie projection.'],
    independentReference: { script: 'scripts/check-vault50-roster-analytics.js', method: 'Fixture pick value 4,200 = 13.5% of total value and all-or-null unpriced checks.' },
    epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'roster.flexibility', file: 'roster-plan.js', symbol: 'flexibility', match: /status:'components-only'/,
    name: 'Competitive flexibility components', category: 'aggregate',
    definition: 'Reports separate flexibility components (draft capital, useful cover, stranded value, flex opportunity cost, aging starters, fill rate) without a composite score.',
    formula: 'component bundle: draftCapitalValue, pickCount, firstRoundPicks, usefulBenchPlayers, nonContributingMarketValue/share, flexOpportunityCostPpg, agingStarters, availabilityFillRatePct.',
    inputs: ['outputs of capital, value, flex, ageExposure, availability'], units: 'mixed disclosed units', denominator: 'Not applicable (component bundle)',
    coverage: 'Same as underlying components; unavailable fields stay null', observationPeriod: 'Current roster state and modeled weeks',
    unknownSemantics: 'Never collapses components into weighted index; unavailable components null.', assumptions: ['Separate components avoid unsupported composite weighting.'],
    outputs: ['flexibility.*'], consumers: ['Team Analyzer', 'Coach', 'trade context'],
    limitations: ['No single rank; components must be interpreted separately.'],
    independentReference: { script: 'scripts/check-vault50-roster-analytics.js', method: 'Component presence and identity checks.' },
    epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'teamimpact.jointMarginalNeed', file: 'team-impact.js', symbol: 'marginalTradeNeed', match: /jointIncomingLoss,jointOutgoingLoss/,
    name: 'Joint and individual trade package marginal need', category: 'formula',
    definition: 'Measures projected lineup PPG lost if each traded player is removed separately and if the entire incoming/outgoing package is removed together, exposing overlap excess.',
    formula: 'individual loss_i=max(0,optimize(roster)-optimize(without i)); joint loss=max(0,optimize(roster)-optimize(without all package players)); jointExcess=max(0,jointLoss-Σ individual losses); returned for incoming and outgoing.',
    inputs: ['before/after team snapshots', 'given trade assets', 'optimize(roster) callback'], units: 'projected lineup PPG', denominator: 'Single projection basis per optimizer',
    coverage: 'Complete before/after plist and opt, <=8 traded players, valid optimizer', observationPeriod: 'Current projections',
    unknownSemantics: 'Invalid optimizer or missing fields -> null; no partial addition of stress cases.', assumptions: ['Individual cases not additive; joint package counterfactual measures shared-slot overlap.'],
    outputs: ['incoming[]', 'outgoing[]', 'jointIncomingLoss', 'jointOutgoingLoss', 'incomingJointExcess', 'outgoingJointExcess'], consumers: ['team-impact assessmentHtml', 'Coach trade analysis', 'Calculator'],
    limitations: ['Stress cases not expected injury outcomes; other roster moves/future development ignored.'],
    independentReference: { script: 'scripts/check-vault50-roster-analytics.js', method: 'Fixture individual sum 1 vs joint loss 8 (excess 7); independent optimizer.' },
    epistemicType: 'descriptive', status: 'active'
  }
]);

entries.push(...[
  {
    id: 'pricing.packageMix', file: 'package-pricing.js', symbol: 'mix', match: /function mix\s*\(assets\)/,
    name: 'Package mix, concentration and draft share', category: 'distribution',
    definition: 'Package composition: counts, player/pick values, pick share, top-asset share, HHI and largest asset; value fields withheld when any price missing.',
    formula: 'counts by type; valueKnown iff non-empty and every value positive finite; total=Σvalue; pickSharePct=100*pickValue/total; topSharePct=100*max(value/total); hhi=Σ(value/total)^2; largest=max.',
    inputs: ['assets with type and value'], units: 'counts, value, %, HHI', denominator: 'Total package valued at current listed prices',
    coverage: 'Counts always; value metrics only with complete positive pricing', observationPeriod: 'Trade-date or current prices depending on caller',
    unknownSemantics: 'Missing/zero/non-finite value -> valueKnown false and value fields null; counts retained.', assumptions: ['Not a price/grade input; additive listed values used for concentration only.'],
    outputs: ['valueKnown', 'count', 'playerCount', 'pickCount', 'total', 'pickSharePct', 'topSharePct', 'hhi', 'largest'], consumers: ['package-pricing compare/html', 'trade-policy priceAudit', 'trade-outcomes tradeAudit/riskHorizon'],
    limitations: ['Traded package only; does not measure whole-roster concentration.'],
    independentReference: { script: 'scripts/check-vault50-trade-analytics.js', method: 'Independent HHI 0.5138889 for 40/15/5 package and cross-engine parity with trade-policy/trade-outcomes.' },
    epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'pricing.signedGap', file: 'package-pricing.js', symbol: 'signedGap', match: /function signedGap\s*\(a\s*,\s*b\)/,
    name: 'Symmetric percentage gap', category: 'formula',
    definition: 'Signed percentage gap on mean of two totals; positive favors A. Shared convention for official package price and timing.',
    formula: '200*(a-b)/(a+b) for finite non-negative a,b with a+b>0; else null.',
    inputs: ['non-negative finite a and b'], units: '% gap', denominator: 'a+b',
    coverage: 'Both totals finite non-negative and sum positive', observationPeriod: 'Evaluation horizon of supplied totals',
    unknownSemantics: 'Invalid inputs return null.', assumptions: ['Symmetric gap convention used consistently for additive and package bases.'],
    outputs: ['number|null'], consumers: ['package-pricing.compare', 'trade-policy priceAudit', 'trade-outcomes priceHorizons/todayPackage'],
    limitations: ['Bounded ±200%; not absolute value difference.'],
    independentReference: { script: 'scripts/check-vault50-trade-analytics.js', method: 'Independent 200*(a-b)/(a+b) reference across additive and package bases.' },
    epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'outcomes.packageMix', file: 'trade-outcomes.js', symbol: 'packageMix', match: /function packageMix\s*\(list\)/,
    name: 'Trade outcome package mix (parity implementation)', category: 'distribution',
    definition: 'Shared package mix/concentration calculation for completed-trade horizons; same contract as package-pricing.mix and trade-policy.mix.',
    formula: 'counts; valueKnown iff non-empty and all values positive finite; total/pickValue/pickSharePct/topSharePct/hhi=Σ(value/total)^2; largest; missing prices withhold values.',
    inputs: ['asset list with type/value'], units: 'counts, value, %, HHI', denominator: 'Package total value',
    coverage: 'Counts always; values only with complete positive pricing', observationPeriod: 'Trade-date or today asset arrays supplied to tradeAudit',
    unknownSemantics: 'Unpriced asset -> value fields null, counts retained.', assumptions: ['Parity with package-pricing.mix verified on identical packages.'],
    outputs: ['same fields as package-pricing.mix'], consumers: ['trade-outcomes riskHorizon/tradeRisk/tradeAudit', 'managerHistory interactions'],
    limitations: ['Package only; not whole-roster risk.'],
    independentReference: { script: 'scripts/check-vault50-trade-analytics.js', method: 'Parity diff with package-pricing.mix and trade-policy.mix on identical packages.' },
    epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'outcomes.priceHorizons', file: 'trade-outcomes.js', symbol: 'priceHorizons', match: /function priceHorizons\s*\(g,\s*side/,
    name: 'Three-horizon trade price separation', category: 'formula',
    definition: 'Separates decision-time additive sums and official package curve from today marks and their change; flags basis direction disagreement.',
    formula: 'decision-time additive only when valuedAt=trade and no missing values; package from stored signedPctDiff/dValueAdjA oriented to side; today additive from toAToday/toBToday sums, package from todaySignedPctDiff/dValueAdjAToday; agreement via basisAgreement; change=today-decision.',
    inputs: ['graded trade with toA/toB, toAToday/toBToday, signed package fields, valuedAt, anyMissingValue'], units: 'value units and %', denominator: 'Additive pct 200*(rec-sent)/(rec+sent); stored package pct official basis',
    coverage: 'Each horizon independently available; today available even if decision-time missing', observationPeriod: 'Decision time vs current marks; no post-trade data in decision-time',
    unknownSemantics: 'Missing/incomplete trade-date -> decision-time unavailable null; today still computed; change null if either missing.', assumptions: ['Official package fields stored from Vault package curve; additive sums separate basis.'],
    outputs: ['atTrade.additive/package/agreement', 'today.additive/package/agreement', 'change.*'], consumers: ['tradeAudit', 'comparisonHtml', 'trade-analytics UI'],
    limitations: ['Official package values not recomputed here; yesterday/today mark differences unrealized.'],
    independentReference: { script: 'scripts/check-vault50-trade-analytics.js', method: 'Synthetic 2-for-1 where additive +9.52% and package -16.75% disagree; mutation of today leaves decision-time unchanged.' },
    epistemicType: 'retrospective', status: 'active'
  },
  {
    id: 'outcomes.todayPackage', file: 'trade-outcomes.js', symbol: 'todayPackage', match: /function todayPackage\s*\(g,\s*side/,
    name: 'Today package marks independent of trade-date valuation', category: 'formula',
    definition: 'Computes current received/sent additive sums and edge from today arrays plus stored today official package fields without requiring trade-date prices.',
    formula: 'received=Σvalue(toAToday), sent=Σvalue(toBToday) requiring all positive finite; edge=received-sent; pct=200*(received-sent)/(received+sent); packagePct/edge from stored today fields oriented to side.',
    inputs: ['trade with toAToday/toBToday and stored today package fields'], units: 'value units, %', denominator: 'received+sent for additive pct',
    coverage: 'Additive needs complete today arrays; package availability independent', observationPeriod: 'Current/today market marks',
    unknownSemantics: 'Incomplete today array -> additive unavailable null; package fields retained if present.', assumptions: ['Today marks are current model prices; no trade-date value inferred.'],
    outputs: ['available', 'received', 'sent', 'edge', 'pct', 'packageAvailable', 'packagePct', 'packageEdge'], consumers: ['priceHorizons', 'sideResult', 'tradeAudit'],
    limitations: ['Unrealized marks; today package fields depend on stored official today valuation.'],
    independentReference: { script: 'scripts/check-vault50-trade-analytics.js', method: 'Missing trade-date fixture: decision-time null, today received 5100/sent 5200/edge -100.' },
    epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'outcomes.riskHorizon', file: 'trade-outcomes.js', symbol: 'riskHorizon', match: /function riskHorizon\s*\(receivedList,\s*sentList\)/,
    name: 'Trade draft-capital and concentration risk snapshot', category: 'aggregate',
    definition: 'At one horizon summarizes pick counts/value exchange and package concentration HHI/top-share for received and sent packages.',
    formula: 'packageMix both packages; draftCapital: picksReceived/Sent, netPicks difference, pickValueReceived/Sent and netPickValue only if both fully priced; concentration HHI/top share only when both priced.',
    inputs: ['received asset list', 'sent asset list'], units: 'counts, value, HHI', denominator: 'Package total values for concentration',
    coverage: 'Counts always; values only when both packages complete positive prices', observationPeriod: 'Horizon supplied by caller (trade date or today)',
    unknownSemantics: 'Unpriced package -> value fields null; counts preserved.', assumptions: ['Concentration is package-specific, not roster-wide.'],
    outputs: ['available', 'received', 'sent', 'draftCapital.*', 'concentration.*'], consumers: ['tradeRisk', 'tradeAudit decision-time/today risk'],
    limitations: ['Does not model future pick slot risk or roster interaction.'],
    independentReference: { script: 'scripts/check-vault50-trade-analytics.js', method: 'Package mix/concentration parity and missing-price handling fixtures.' },
    epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'outcomes.tradeAudit', file: 'trade-outcomes.js', symbol: 'tradeAudit', match: /function tradeAudit\s*\(g\)/,
    name: 'Three-horizon completed-trade audit', category: 'aggregate',
    definition: 'For each side of a completed trade separates decision-time evidence, post-trade observed/counterfactual results and today unrealized marks with separation flags.',
    formula: 'combines sideResult, priceHorizons and tradeRisk: decisionTime (bases, official fairness/bucket, reconstructed strategy, roster construction, lineup/depth, draft capital, concentration, opportunity cost), observed (lineup delta, direct reversal, joint allocation, unresolved/converted picks), today (bases, changes, swing, capital, concentration); separation flags record no lookahead.',
    inputs: ['stored graded trade g'], units: 'mixed disclosed units', denominator: 'Each metric uses its own horizon denominator; no blending',
    coverage: 'Fields independently available/missing per horizon; historical strategy is reconstructed', observationPeriod: 'Decision time at trade, observed post-trade period, today current marks',
    unknownSemantics: 'Missing horizon fields stay null with availability flags; today computed even if decision-time missing; never overwrites decision-time with later data.', assumptions: ['Stored official grades/package fields authoritative; reconstructed strategy not archived forecast.'],
    outputs: ['sides.A/B.decisionTime', 'observed', 'today', 'change', 'separation'], consumers: ['trade_grades.html', 'trade outcomes UI', 'manager history'],
    limitations: ['Reconstructed pre-trade strategy approximate; observed outcomes retrospective not causal.'],
    independentReference: { script: 'scripts/check-vault50-trade-analytics.js', method: 'Independent three-horizon fixture, no-lookahead mutation check and missing-price separation (8/8).' },
    epistemicType: 'retrospective', status: 'active'
  },
  {
    id: 'outcomes.overlapInteraction', file: 'trade-outcomes.js', symbol: 'overlapInteraction', match: /function overlapInteraction\s*\(rows,\s*regular/,
    name: 'Joint trade overlap and reconciliation diagnostic', category: 'aggregate',
    definition: 'Compares summed standalone trade reversals with summed joint portfolio shares on overlapping weeks and verifies per-trade joint shares reconcile to the manager weekly delta.',
    formula: 'pair allocated trade-week rows with direct-net rows by year/week/phase; standaloneSum=Σ direct net, jointSum=Σ totalWins, overlapAdjustment=joint-standalone; reconcile each covered week: Σ trade shares equals head+median manager delta (or with-without delta) within 1e-8.',
    inputs: ['grades with allocatedOutcome', 'managerHistory direct weeks', 'regular and playoff portfolios with weekly tradeIds/deltas'], units: 'win equivalents (head/median), points', denominator: 'Paired trade-weeks; per-week reconciliation over fully covered weeks',
    coverage: 'Only weeks with paired direct and allocated rows; unmatched/partial weeks counted and excluded', observationPeriod: 'Observed manager weeks in supplied regular/playoff portfolios',
    unknownSemantics: 'Missing direct/allocated row -> unmatched count; unpaired weeks disclosed; no imputation.', assumptions: ['Joint allocations count each game once; standalone sums separate counterfactual.'],
    outputs: ['pairedTradeWeeks', 'standaloneSum', 'jointSum', 'overlapAdjustment', 'reconciliation'], consumers: ['managerHistory interactions diagnostic', 'manager audit/UI'],
    limitations: ['Difference is overlap diagnostic, not causal proof; must not be added to either measure.'],
    independentReference: { script: 'scripts/check-vault50-competitive-impact.js', method: 'Independent 4-team two-trade overlap fixture and permutation/reconciliation reference.' },
    epistemicType: 'retrospective', status: 'active'
  },
  {
    id: 'outcomes.sideResult', file: 'trade-outcomes.js', symbol: 'sideResult', match: /function sideResult\s*\(g\s*,\s*s\)/,
    name: 'Completed-trade side outcome with today fallback', category: 'aggregate',
    definition: 'Per-side realized/counterfactual outcomes; today\'s package marks and changes remain available even when decision-time valuation is missing; decision-time swing stays null when unavailable.',
    formula: 'today additive/package values from toAToday/toBToday (and stored today fields) independent of valuedAt; trade-date values only when valuedAt=trade and no missing; receivedChangePct only from complete trade-date to today values; swing=trade-date relative change when complete; direct/joint outcomes separate.',
    inputs: ['graded trade g', 'side A/B'], units: 'value units, %, wins, points', denominator: 'Trade-date base for changes; per-side horizon denominators',
    coverage: 'Today available from today arrays; decision-time/changes limited by completeness flags', observationPeriod: 'Decision time, observed post-trade weeks, today',
    unknownSemantics: 'Missing base -> change/return null; missing trade-date -> swing null; no lookahead fill.', assumptions: ['No future data used for decision-time fields.'],
    outputs: ['today', 'receivedChange', 'receivedChangePct', 'swing', 'direct', 'share', 'unresolvedPicks'], consumers: ['tradeAudit', 'comparisonHtml', 'managerHistory', 'trade_grades.html'],
    limitations: ['Direct reversal and joint share are counterfactual, not causal returns.'],
    independentReference: { script: 'scripts/check-vault50-trade-analytics.js', method: 'Missing trade-date fixture verifying today fallback and null decision-time swing.' },
    epistemicType: 'retrospective', status: 'active'
  },
  {
    id: 'policy.priceAudit', file: 'trade-policy.js', symbol: 'priceAudit', match: /function priceAudit\s*\(Vault,\s*sendA/,
    name: 'Proposed-trade multi-basis price audit', category: 'aggregate',
    definition: 'Compares listed, additive and official package price bases for a proposed trade with KTC fallback, concentration mix, marginal second piece and basis agreement flags.',
    formula: 'listed sum ktcPrice??value; additive market vs raw package sums via shared helpers; package signedPct from package values; divergencePct=|packagePct-additivePct|; materialDisagreement when divergence>=15; directionAgrees sign equality; concentration A/B via shared mix; marginal second-piece equivalent via Vault.tradeValueRatio.',
    inputs: ['Vault helper', 'asset arrays sendA/sendB with values and grade keys'], units: 'value units, %, HHI, flags', denominator: 'Symmetric 200*(A-B)/(A+B) for signed gaps',
    coverage: 'Non-empty asset groups; fields depend on price/grade helpers and market table', observationPeriod: 'Current listed prices and grade adjustments at proposal time',
    unknownSemantics: 'Unavailable KTC/packaged fields null; divergence/material flags null if either basis missing; missing price not zero-filled.', assumptions: ['Official grading weights and pricing unchanged; audit descriptive, not new price.'],
    outputs: ['listed', 'market', 'additive', 'package', 'ktc', 'marginal', 'concentration', 'divergencePct', 'directionAgrees', 'materialDisagreement'], consumers: ['trade-price-audit-ui', 'Calculator proposed trade audit', 'trade.html'],
    limitations: ['Additive and package curves answer different questions; package curve fitted on selected trades; KTC fallback differs.'],
    independentReference: { script: 'scripts/check-vault50-trade-analytics.js', method: 'Parity of proposed priceAudit with completed tradeAudit bases and mix parity checks.' },
    epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'competitive.allocateTradeMarginals', file: 'vault-core.js', symbol: 'allocateTradeMarginals', match: /allocateTradeMarginals\(n,evaluate,\{exactLimit=12\}/,
    name: 'Joint trade portfolio marginal allocation (Shapley / balanced-order)', category: 'model',
    definition: 'Allocates joint portfolio wins/points among trades: exact Shapley values for small n, deterministic balanced forward/reverse rotation approximation for larger n, with telescoping reconciliation.',
    formula: 'evaluate(mask) returns {head,median,points}; actual=evaluate(0), without=evaluate(all removed); exact n<=min(14,exactLimit): alloc_i=Σ_{S not containing i} |S|!(n-|S|-1)!/n!*(v(S∪i)-v(S)); else 2n forward/reverse rotation paths weight 1/(2n); delta=actual-without.',
    inputs: ['n trades (1..30)', 'evaluate(mask) callback returning outcomes or null'], units: 'win equivalents (head/median) and points', denominator: 'Shapley coalition weights; 2n rotation paths in approximation',
    coverage: 'Exact only up to exactLimit (default 12, capped 14); larger portfolios labeled approximation; null if callback missing values', observationPeriod: 'Portfolio evaluation week(s) supplied by callback',
    unknownSemantics: 'Callback null/missing outcome -> null allocation; never substitutes zero.', assumptions: ['Outcomes evaluated under defined counterfactual subsets; allocations sum to portfolio delta.'],
    outputs: ['method', 'actual', 'without', 'alloc[]', 'delta'], consumers: ['Vault.managerTradePortfolio', 'manager history/audit joint trade attribution', 'trade-outcomes overlap diagnostics'],
    limitations: ['Balanced-order approximation not exact Shapley for n>limit on non-symmetric higher-order interactions; labeled method; not causal.'],
    independentReference: { script: 'scripts/check-vault50-competitive-impact.js', method: 'Exact Shapley n=1..5 vs full permutation reference; n=9 approximation error measured; Taylor/Nico receipt match.' },
    epistemicType: 'model', status: 'active'
  },
  {
    id: 'competitive.managerTradePortfolio', file: 'vault-core.js', symbol: 'managerTradePortfolio', match: /managerTradePortfolio\(grades,seasons,slotMap/,
    name: 'Manager multi-trade portfolio counterfactual', category: 'aggregate',
    definition: 'Evaluates manager season/week outcomes with and without sets of attributed trades and allocates joint results across trades.',
    formula: 'builds weekly portfolios for regular/playoff seasons using slotMap/playersDb; evaluates outcome with/without trade subsets; calls allocateTradeMarginals(n,evaluate,{exactLimit}); constrained to on-site scenario budget with optional offline exactLimit up to 14.',
    inputs: ['grade rows', 'season roster maps', 'slotMap', 'playersDb', 'phase options'], units: 'wins (head/median), points', denominator: 'Evaluated manager weeks in covered seasons; trade allocation shares',
    coverage: 'Only covered/verified weeks and attributed trades; partial coverage disclosed by caller/managerHistory', observationPeriod: 'Historical covered regular seasons/playoffs',
    unknownSemantics: 'Missing week/grade evidence excluded or null per shared weekly helpers; no imputed games.', assumptions: ['Observed lineup inefficiency held fixed; attribution excludes owner-uncertain trades.'],
    outputs: ['portfolio with/without outcomes', 'per-trade allocations', 'method/disclosure'], consumers: ['managerHistory', 'manager-audit replay', 'trade-outcomes comparison'],
    limitations: ['Counterfactual not causal; approximation for larger trade sets; no forecast.'],
    independentReference: { script: 'scripts/check-vault50-competitive-impact.js', method: 'Taylor/Nico and offsetting Skat Pack portfolio receipt: allocated sum -5.392773892773893, remaining 14 sum +5.392773892773892.' },
    epistemicType: 'retrospective', status: 'active'
  },
  {
    id: 'lifecycle.modelPackageLinks', file: 'asset-lifecycle.js', symbol: 'withModelPackageRefs', match: /function withModelPackageRefs\s*\(sp,\s*asset/,
    name: 'Lifecycle package linkage by canonical spell/asset key', category: 'ledger',
    definition: 'Links ownership spells to trade package ids by spellId first, then assetKey for legacy models, with name matching only when no ids exist.',
    formula: 'for direction in/out: packages where item.spellId==sp.spellId (preferred); if no spell ids, assetKey match; if neither ids, exact display name fallback; returns acquiredPackages/disposedPackages ids.',
    inputs: ['spell/sp with spellId/assetKey', 'asset', 'packages with received/sent items'], units: 'package ids', denominator: 'Not applicable (linkage)',
    coverage: 'Only packages present in model events; legacy fallback disclosed by absence of ids', observationPeriod: 'Lifecycle model event history',
    unknownSemantics: 'Missing ids use legacy fallback only when both sides lack ids; no name conflation when spell ids exist.', assumptions: ['Model spellIds unique; package items carry the same spellId.'],
    outputs: ['acquiredPackages', 'disposedPackages'], consumers: ['modelBranchGraph', 'lifecycle catalog/family view'],
    limitations: ['Legacy display-name fallback can conflate duplicate names only in id-less legacy inputs.'],
    independentReference: { script: 'scripts/check-vault50-lifecycle-universal.js', method: 'Duplicate-name protection fixture and package ref linkage checks.' },
    epistemicType: 'retrospective', status: 'active'
  },
  {
    id: 'lifecycle.modelBranchGraph', file: 'asset-lifecycle.js', symbol: 'modelBranchGraph', match: /function modelBranchGraph\s*\(model,\s*opts/,
    name: 'Universal lifecycle branching and converging family graph', category: 'ledger',
    definition: 'Builds asset family closure across trade and draft-conversion edges in both directions, retaining every spell of reached assets and deduplicating converging branches.',
    formula: 'focusAssetKey: BFS over model.graph edges connecting asset keys; include all spells of reached assets; packages touch shown spells; handle filter includes any asset held/owned by handle; unresolved rights collected without manager-level suppression.',
    inputs: ['lifecycle model', 'opts.handle/focusAssetKey/assetLimit/packageLimit/all'], units: 'asset nodes, packages, spells, counts', denominator: 'Not applicable (graph traversal)',
    coverage: 'Assets/spells present in model; focus missing -> empty family; limits default 5 embedded/8 normal unless all/focus', observationPeriod: 'Recorded model history; current ownership and dated spells',
    unknownSemantics: 'Unresolved rights reported per asset/branch; no invented pairings beyond shared trade/conversion edges.', assumptions: ['Graph edges represent verified shared transaction/conversion links.'],
    outputs: ['assets[]', 'packages[]', 'births[]', 'lineage', 'family', 'summary', 'unresolvedRights', 'evidence'], consumers: ['managers.html lifecycle explorer', 'renderBranchingHtml', 'asset detail'],
    limitations: ['Recorded history only; shared package edges do not claim direct asset-for-asset pairing.'],
    independentReference: { script: 'scripts/check-vault50-lifecycle-universal.js', method: 'Synthetic 4-manager fixture: exact family closures and converging branches.' },
    epistemicType: 'retrospective', status: 'active'
  },
  {
    id: 'lifecycle.catalog', file: 'asset-lifecycle.js', symbol: 'lifecycleCatalog', match: /function lifecycleCatalog\s*\(modelInput/,
    name: 'Universal lifecycle catalog', category: 'aggregate',
    definition: 'League-wide catalog of every live lifecycle asset across all managers with ownership spells, categories, dated marks, holding change, production, descendants, verification and return scope.',
    formula: 'resolve model; iterate assets/spells; derive acquisition/disposition/ownership/production summary, categories (drafted/traded/future-pick/converted-pick/waiver/reacquired/multi-trade-chain), verification and return scope from verified components; counts by manager/type/category/components; unknown marks null.',
    inputs: ['modelInput state or lifecycle model', 'opts'], units: 'asset rows, counts, value units', denominator: 'All assets/spells in resolved model (or unavailable status)',
    coverage: 'Assets with spell records; unavailable model explicit; unresolved pick rights counted', observationPeriod: 'Recorded history with observed-period vs complete-lifetime scopes retained',
    unknownSemantics: 'Missing model -> unavailable; unverified/unpriced fields null with verification labels; no zero or benchmark substitution.', assumptions: ['Model built from approved league history; ledger verification rules.'],
    outputs: ['status', 'managers', 'assets', 'counts', 'categories'], consumers: ['managers.html assetLifecycleExplorer', 'filterLifecycleCatalog', 'lifecycleAssetDetailHtml'],
    limitations: ['Large leagues produce large catalogs; interpretation governed by verified/approximate and scope labels.'],
    independentReference: { script: 'scripts/check-vault50-lifecycle-universal.js', method: 'Independent raw-event replay across 4 managers/13 assets/25 spells matched counts and categories (279 checks).' },
    epistemicType: 'retrospective', status: 'active'
  },
  {
    id: 'lifecycle.filterCatalog', file: 'asset-lifecycle.js', symbol: 'filterLifecycleCatalog', match: /function filterLifecycleCatalog\s*\(catalog,\s*filters/,
    name: 'Lifecycle catalog filter', category: 'aggregate',
    definition: 'Filters universal catalog by manager, asset type, category and free-text search over names, keys, owners, categories, types and labels.',
    formula: 'handle requires manager in asset.managers; type exact; category in asset.categories; query lowercased substring across configured fields; non-ok catalog -> empty array.',
    inputs: ['catalog', 'filters {handle,type,category,query}'], units: 'asset rows', denominator: 'Catalog assets in scope',
    coverage: 'Only catalog assets; unknown handle/category yields no match', observationPeriod: 'Catalog snapshot',
    unknownSemantics: 'Unavailable catalog -> []; missing fields skipped; lowercase comparisons.', assumptions: ['Filters conjunctive.'],
    outputs: ['asset[]'], consumers: ['managers.html explorer', 'renderLifecycleExplorerHtml'],
    limitations: ['Simple substring matching, not fuzzy/semantic.'],
    independentReference: { script: 'scripts/check-vault50-lifecycle-universal.js', method: 'Filter matrix across manager/type/category/query and unavailable catalog.' },
    epistemicType: 'retrospective', status: 'active'
  },
  {
    id: 'lifecycle.productionSummary', file: 'asset-lifecycle.js', symbol: 'lifecycleProductionSummary', match: /function lifecycleProductionSummary\s*\(rawSpells\)/,
    name: 'Lifecycle spell production aggregation', category: 'aggregate',
    definition: 'Aggregates player-spell production (starts, bench games, starter/bench points, replacement-adjusted total) and reports completeness and partial/unavailable counts.',
    formula: 'for player spells with production status known/partial: sum finite starts/bench/points/benchPoints; sum replacementAdjusted.total when known/partial; complete only if any observed, no partial/unavailable spells, and all starter/bench fields finite; status known/partial/unavailable/not-applicable.',
    inputs: ['raw lifecycle spell rows with production summaries'], units: 'counts and fantasy points', denominator: 'Supplied player spells; completed only where required fields finite',
    coverage: 'Player spells only; pick-right spells not applicable; partial/unavailable flagged', observationPeriod: 'Spell observed-period production; no complete-lifetime extension without evidence',
    unknownSemantics: 'Missing production flags completeness false; partial/unavailable never coerced to zero/complete.', assumptions: ['Spell production rows carry observed starter/bench points from lifecycle model.'],
    outputs: ['status', 'spells', 'starts', 'bench', 'starterPoints', 'benchPoints', 'replacementAdjusted', 'complete', 'missingSpells', 'partialSpells'], consumers: ['lifecycleAssetDetailHtml', 'managers.html asset detail', 'lifecycle returns'],
    limitations: ['Only as complete as observed weekly lineup evidence; replacement baseline depends on loaded context.'],
    independentReference: { script: 'scripts/check-vault50-lifecycle-universal.js', method: 'Independent P6 production: 2 starts, 15 starter points, 2 bench games, 20 bench points; completeness fixture.' },
    epistemicType: 'retrospective', status: 'active'
  },
  {
    id: 'manager.tenureEvidence', file: 'dynasty-intelligence.js', symbol: 'managerTenureEvidence', match: /function managerTenureEvidence\s*\(team,\s*opts/,
    name: 'Manager ownership-tenure evidence and attribution buckets', category: 'aggregate',
    definition: 'Identifies latest uninterrupted consecutive primary-ownership tenure and classifies trades, waivers and draft rows into current-tenure-season, actor-verified, prior-tenure and vacant/unknown buckets.',
    formula: 'ownership rows latest-first; current primary tenure walks consecutive years with same primary until gap/change; identityConflict if ownerId differs latest primary; trades bucket by transaction season: currentTenureSeason in tenure, verifiedActor only if tx.attribution primary evidence managerId==primary; waivers require creator==primary and not is_commish; others prior/unknown.',
    inputs: ['team ownershipHistory/ownerId', 'opts tradeRows/activity/draftReport/rosterId'], units: 'counts, seasons, buckets', denominator: 'Franchise rows total; tenure-season separate from actor-verified',
    coverage: 'Only supplied ownership/activity/trade/draft rows; missing actor evidence leaves actor-unconfirmed', observationPeriod: 'Ownership history seasons vs transaction/draft years',
    unknownSemantics: 'Missing season -> unknown; conflict/no continuous tenure -> currentTenure null; no personal credit without supported actor evidence.', assumptions: ['ownershipHistory authoritative; tx.attribution/creator are supported actor evidence.'],
    outputs: ['ownership', 'currentTenure', 'identityConflict', 'attribution.trades/waivers/draft', 'tradeBuckets/waiverBuckets/draftBuckets'], consumers: ['managerScorecard', 'auditTenureSummary', 'managers.html scorecard'],
    limitations: ['Franchise transactions not automatically personal credit; accepting manager may be unprovable; latest block only.'],
    independentReference: { script: 'scripts/check-vault50-manager-effectiveness.js', method: 'Fixture tenures, identity conflict, actor-verified vs tenure-season, commish waiver exclusion (204 assertions).' },
    epistemicType: 'retrospective', status: 'active'
  },
  {
    id: 'manager.inheritedDecomposition', file: 'dynasty-intelligence.js', symbol: 'inheritedRosterDecomposition', match: /function inheritedRosterDecomposition\s*\(input = \{\}\)/,
    name: 'Inherited versus acquired roster value decomposition', category: 'formula',
    definition: 'Decomposes start-to-current roster value change into retained inherited holding change, inherited departure attrition and newly acquired value with identity residual.',
    formula: 'retainedIds=start∩current; departed=start-current; acquired=current-start; holdingChange=Σcurrent(retained)-Σstart(retained); attrition=-Σstart(departed); acquiredValue=Σcurrent(acquired); change=current-start; identityResidual=current-(start+holdingChange+attrition+acquiredValue); missing/duplicate/unpriced -> incomplete/invalid totals withheld.',
    inputs: ['startAssets/currentAssets arrays {id,value}'], units: 'market value units; % shares of current value', denominator: 'Current value for shares; complete start/current valuations required',
    coverage: 'Membership always; totals only if all start/current assets unique and non-negative finite', observationPeriod: 'Two dated roster snapshots (tenure start/baseline and latest verified)',
    unknownSemantics: 'Missing/unpriced -> status incomplete totals null; duplicate/absent id -> invalid; identity residual reported.', assumptions: ['Membership/dated values verified; holding change includes market movement and roster moves, not causal credit.'],
    outputs: ['status', 'startValue', 'currentValue', 'inheritedHoldingChange', 'inheritedAttrition', 'acquiredValue', 'inheritedSharePct', 'acquiredSharePct', 'identityResidual'], consumers: ['tenureRosterBaseline', 'managerScorecard tenure report', 'managers.html'],
    limitations: ['Picks excluded from weekly membership; additions not proof of skill; late baseline counts pre-existing as inherited.'],
    independentReference: { script: 'scripts/check-vault50-manager-effectiveness.js', method: 'Identity and missing-price fixtures; independent arithmetic checks.' },
    epistemicType: 'retrospective', status: 'active'
  },
  {
    id: 'manager.tenureBaseline', file: 'dynasty-intelligence.js', symbol: 'tenureRosterBaseline', match: /function tenureRosterBaseline\s*\(state,\s*rosterId/,
    name: 'Verified start-of-tenure roster baseline', category: 'archive',
    definition: 'Builds first and latest verified priced weekly roster snapshots within current primary tenure and applies inheritedRosterDecomposition.',
    formula: 'collect verified non-disputed weekly roster snapshots with dated week ends within tenure.seasons; sort by year/week; require >=2 distinct dates; price start/current rosters via historyPricer.playerValue(playerId,date); decompose; baselineAligned=first.year==tenure.startSeason.',
    inputs: ['state with history snapshots/historyPricer', 'rosterId', 'tenure from managerTenureEvidence'], units: 'market value units and snapshot dates', denominator: 'Verified priced roster membership at baseline/latest week',
    coverage: 'Requires continuous tenure, dated history intelligence, priceFn and >=2 distinct verified snapshots', observationPeriod: 'Verified weekly roster snapshots from tenure start era to latest; baseline alignment disclosed',
    unknownSemantics: 'Missing history/pricer/<2 snapshots -> unavailable/insufficient; late baseline flagged; unpriced player -> decomposition incomplete.', assumptions: ['Weekly verified matchup rosters and dated prices are accurate history.'],
    outputs: ['decomposition fields', 'baselineSeason/week/date', 'latestSeason/week/date', 'baselineAligned', 'alignmentNote', 'limitations'], consumers: ['managerScorecard tenure report', 'managers.html'],
    limitations: ['Weekly membership excludes picks; late history cannot separate pre-baseline additions; historical prices may carry evidence limits.'],
    independentReference: { script: 'scripts/check-vault50-manager-effectiveness.js', method: 'Baseline alignment and insufficient-observation fixtures.' },
    epistemicType: 'retrospective', status: 'active'
  },
  {
    id: 'manager.lineupSeasonAggregate', file: 'dynasty-intelligence.js', symbol: 'lineupSeasonAggregate', match: /function lineupSeasonAggregate\s*\(rows\)/,
    name: 'Pooled multi-season lineup efficiency', category: 'aggregate',
    definition: 'Pools started and legal optimal points across covered seasons (summing before dividing) and reports total weeks, bench-usable points, efficiency and partial season count.',
    formula: 'valid rows: lineup.status known/partial with finite started, optimal, weeks>0; started=Σ, optimal=Σ, weeks=Σ; benchUsable=Σ if all finite else null; efficiencyPct=100*started/optimal if optimal>0; partialSeasons=count(partial or complete==false).',
    inputs: ['season rows with lineup {status,started,optimal,weeks,benchUsable}'], units: 'fantasy points, weeks, %', denominator: 'Summed legal optimal points across covered weeks (not average of season percentages)',
    coverage: 'Covered seasons/weeks with finite lineup fields; partial disclosed', observationPeriod: 'Covered seasons in supplied manager history',
    unknownSemantics: 'No valid rows -> unavailable; partial seasons never marked complete.', assumptions: ['Started/optimal points additive across weeks even if league rules differ (noted).'],
    outputs: ['status', 'seasons', 'weeks', 'started', 'optimal', 'benchUsable', 'efficiencyPct', 'partialSeasons'], consumers: ['managerScorecard lineup section', 'managers.html'],
    limitations: ['Comparable only within same scoring/rules or with disclosed differences; excludes waiver/draft decisions.'],
    independentReference: { script: 'scripts/check-vault50-manager-effectiveness.js', method: 'Pooled vs average-of-percentages fixture and partial-season checks.' },
    epistemicType: 'retrospective', status: 'active'
  },
  {
    id: 'manager.luckSeasonAggregate', file: 'dynasty-intelligence.js', symbol: 'luckSeasonAggregate', match: /function luckSeasonAggregate\s*\(rows\)/,
    name: 'Multi-season schedule luck aggregate', category: 'aggregate',
    definition: 'Summarizes actual-minus-expected wins across observed seasons preserving season-level denominators and partial status.',
    formula: 'valid rows with finite luck, actualWins, expectedWins; meanLuck=Σluck/n; min/max; meanActualWins/meanExpectedWins; status partial if any complete==false; season years sorted.',
    inputs: ['rows with luck, actualWins, expectedWins, season, optional complete'], units: 'wins per season', denominator: 'Valid seasons (mean, not total)',
    coverage: 'Seasons with computed expected wins; partial marked; no imputation', observationPeriod: 'Covered regular seasons in manager history',
    unknownSemantics: 'No valid rows -> unavailable; missing/partial excluded or flagged.', assumptions: ['Expected wins from existing league-week schedule calculation.'],
    outputs: ['status', 'seasons', 'meanLuck', 'minLuck', 'maxLuck', 'meanActualWins', 'meanExpectedWins', 'seasonYears'], consumers: ['managerScorecard luck section', 'managers.html'],
    limitations: ['Descriptive; seasons can differ in games/league size; not a skill measure.'],
    independentReference: { script: 'scripts/check-vault50-manager-effectiveness.js', method: 'Independent mean/min/max luck and partial-season reference.' },
    epistemicType: 'retrospective', status: 'active'
  },
  {
    id: 'manager.draftOutcomeSummary', file: 'dynasty-intelligence.js', symbol: 'draftOutcomeSummary', match: /function draftOutcomeSummary\s*\(rows\)/,
    name: 'Draft outcome summary by evidence denominator', category: 'aggregate',
    definition: 'Summarizes startup/rookie/unspecified selections: coverage, starts, starter rate, starter points, points per scored start and round breakdowns with separate denominators.',
    formula: 'starterRatePct=100*Σstarts/ΣcoveredWeeks only when every covered row has starts; pointsPerStart=Σpoints/Σstarts over rows with finite points and starts>0; point row totals separate from start denominators; rounds group with same denominators.',
    inputs: ['draft rows {draftKind,round,covered,starts,points}'], units: 'counts, weeks, points, %', denominator: 'Covered player-weeks for starter rate; scored starts for points per start',
    coverage: 'Missing coverage/starts/points counted in missingRow fields', observationPeriod: 'Selections with observed career/covered weeks in supplied draft report',
    unknownSemantics: 'Missing fields excluded from denominators and counted; zero denominators null; no zero fill.', assumptions: ['Draft provenance rows and observed weeks accurate; unspecified kind separate.'],
    outputs: ['rows counts', 'coveredWeeks', 'starts', 'starterRatePct', 'starterPointsTotal', 'pointsPerStart', 'rounds', 'rowsMissing*'], consumers: ['managerScorecard drafting section', 'league intelligence draftSelectionAnalysis'],
    limitations: ['Observed seasons only; no future projection; zero-start verified points included in point totals.'],
    independentReference: { script: 'scripts/check-vault50-manager-effectiveness.js', method: 'Defect regression for zero-start point rows and denominator separation.' },
    epistemicType: 'retrospective', status: 'active'
  },
  {
    id: 'league.draftCapitalFlows', file: 'league-intelligence.js', symbol: 'draftCapitalFlows', match: /function draftCapitalFlows\s*\(teams\)/,
    name: 'League draft capital ownership flows', category: 'aggregate',
    definition: 'Maps current future pick rights across teams: held/original/acquired/sent counts and values, moved-right flows, HHI concentration and by-season totals, excluding conflicts/malformed records.',
    formula: 'key=season|round|original; duplicate keys conflicting in holder/value marked unresolved and excluded; held=clean rights held, originalRights=clean rights originated, acquired=held-original, sent=original-held; value sums only if all required picks priced; HHI over team counts/values; movedRights=original!=holder.',
    inputs: ['teams with rosterId and picks {season,round,original,value}'], units: 'pick counts, value units, HHI, %', denominator: 'Known pick inventory; priced subset for value HHI/moved value',
    coverage: 'Current tradable pick inventory only; missing inventory/conflicts/unpriced disclosed', observationPeriod: 'Current future pick ownership snapshot',
    unknownSemantics: 'Missing inventory -> null team counts/values; unpriced picks -> value totals/HHI/moved value withheld; no zero substitution.', assumptions: ['Pick key uniquely identifies right; values current modeled prices.'],
    outputs: ['teams[]', 'flows[]', 'league.{rights,unresolved,movedRights,HHI,topHolder,movedValue,bySeason}'], consumers: ['Draft Center draft intelligence panel', 'league intelligence UI'],
    limitations: ['Not cumulative historical capital movement; excludes prior seasons/converted picks; value totals depend on complete pricing.'],
    independentReference: { script: 'scripts/check-vault50-draft-league.js', method: '154-assertion fixture for conflicts, unpriced picks, net counts, HHI and season totals.' },
    epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'league.rosterPositionSupply', file: 'league-intelligence.js', symbol: 'rosterPositionSupply', match: /function rosterPositionSupply\s*\(teams,\s*rosterPositions\)/,
    name: 'League-relative positional supply', category: 'aggregate',
    definition: 'Counts base-position player supply versus league base starting demand, bodies per slot, per-team distribution and priced value shares; flex/superflex and unknown positions disclosed separately.',
    formula: 'demand counts base slots QB/RB/WR/TE/K/DEF; flex/inactive not assigned; totals counts/pricedValue by position; bodiesPerBaseStarterSlot=rosteredCount/demand; team counts min/max/median; pricedValueSharePct=100*posPricedValue/Σbase priced values; unknown positions counted separately.',
    inputs: ['teams with plist {pos,value}', 'league roster_positions'], units: 'counts, bodies per slot, value and %', denominator: 'Base starter demand for bodies per slot; total priced base-position value for value share',
    coverage: 'Supplied rosters with known positions in base list; unpriced/unknown positions disclosed', observationPeriod: 'Current roster snapshot and league roster settings',
    unknownSemantics: 'Missing plist -> null team counts; unpriced players excluded from values and counted; unknown positions counted separately.', assumptions: ['Flex/superflex not allocated to position; counts describe bodies not quality.'],
    outputs: ['demand', 'flexSlots', 'positions[].{rosteredCount,demand,bodiesPerBaseStarterSlot,min/max/medianPerTeam,pricedValueSharePct}', 'teams[]'], consumers: ['Draft Center draft intelligence panel', 'league intelligence'],
    limitations: ['Bodies per slot is not replacement production or quality; current snapshot only.'],
    independentReference: { script: 'scripts/check-vault50-draft-league.js', method: 'Fixture supply/demand, flex disclosure and unknown/unpriced handling.' },
    epistemicType: 'descriptive', status: 'active'
  },
  {
    id: 'league.draftSelectionAnalysis', file: 'league-intelligence.js', symbol: 'draftSelectionAnalysis', match: /function draftSelectionAnalysis\s*\(rows,\s*opts/,
    name: 'Draft selection production, market and provenance analysis', category: 'aggregate',
    definition: 'Analyzes startup/rookie selections: observed production rates and points per start, paired selection-day to current value changes, own vs acquired-right utilization/retention, descendant unions and within-cohort market-vs-production medians.',
    formula: 'production: starterRate=Σmatched starts/Σmatched coveredWeeks, pointsPerStart=ΣstarterPoints/ΣscoredStarts; market: paired selection/current values -> change and returnPct, positive/negative/unchanged counts; provenance own vs acquired with retention counts; descendants deduplicated with shared-key/value conflict handling; cohort medians when >=4 paired rows; unsupported questions listed.',
    inputs: ['selection rows {draftKind,round,coveredWeeks,starts,starterPoints,selectionValue,currentValue,originalRosterId,selectingRosterId,currentOnRoster,descendants...}'], units: 'counts, points, value units, %, medians', denominator: 'Covered weeks, scored starts, priced selections per metric',
    coverage: 'Only supplied observed fields; missing values flagged and excluded; descendants only if supplied', observationPeriod: 'Selection day to current observed period (no annualization or hindsight projection)',
    unknownSemantics: 'Missing coverage/starts/points/values excluded and counted; unsupported questions disclosed; no zero fill.', assumptions: ['Selection-day and current values dated observed prices; scoring league-consistent.'],
    outputs: ['byDraftKind', 'production', 'market', 'provenance', 'descendants', 'marketVsProduction', 'unsupported', 'limitations'], consumers: ['Draft Center draft intelligence panel (on-demand lifecycle adapter)', 'league intelligence'],
    limitations: ['Normal Draft Center snapshot lacks history until lifecycle loaded; historical missingness is disclosed; descriptive no causality.'],
    independentReference: { script: 'scripts/check-vault50-draft-league.js', method: 'Selection fixtures for production denominators, paired market values, own vs acquired and descendant conflicts.' },
    epistemicType: 'retrospective', status: 'active'
  },
  {
    id: 'audit.tenureSummary', file: 'manager-audit.js', symbol: 'auditTenureSummary', match: /function auditTenureSummary\s*\(/,
    name: 'Manager audit tenure summary text', category: 'aggregate',
    definition: 'Offline text export summarizing current continuous primary tenure, actor-verified vs tenure-season trades, prior tenure and vacant/unknown counts with conflict disclosure.',
    formula: 'from ownershipHistory latest continuous primary block; count trades by season in tenure; actor-verified requires supported tx attribution managerId==primary; prior/vacant/unknown otherwise; conflict when ownerId differs; returns plain text lines.',
    inputs: ['team ownershipHistory/ownerId', 'trade activity rows'], units: 'seasons, counts, text', denominator: 'Franchise trade rows; tenure-season and actor-verified counts separate',
    coverage: 'Only supplied ownership/trade rows; missing actor evidence not personal', observationPeriod: 'Ownership history seasons vs trade seasons',
    unknownSemantics: 'Conflict/no continuous tenure -> unavailable line with prior/vacant counts; no fabricated attribution.', assumptions: ['Same evidence basis as managerTenureEvidence.'],
    outputs: ['text summary lines'], consumers: ['managerAudit offline export', 'manager-audit replay checks'],
    limitations: ['Text export only; does not verify trade acceptance actor; prior managers separate.'],
    independentReference: { script: 'scripts/check-vault50-manager-effectiveness.js', method: 'Tenure text export assertions on conflict/verified fixture.' },
    epistemicType: 'retrospective', status: 'active'
  },
  {
    id: 'pricing.provenance', file: 'pricing-provenance.js', symbol: 'VaultPricingProvenance', match: /VERSION\s*=\s*'vault50-pricing-provenance-v1'/,
    name: 'Pricing provenance and five-concept separation', category: 'formula',
    definition: 'Additive disclosure layer separating reference market value, observed acquisition cost, market premium, package consolidation adjustment and roster-specific utility, with comparable population, sample, date window, format fallback, estimator version, empirical uncertainty and runtime-vs-published differences.',
    formula: 'No price arithmetic is changed. conceptValues derives premium adjustment = additive - listed, package adjustment = official package - additive, and component percentages from those existing audit values; readSummary exposes market-data read metadata and separates published applied premium from runtime comparable premium.',
    inputs: ['priceAudit output', 'asset list per side', 'marketValue runtime read metadata (when loaded)', 'optional observed acquisition cost from completed trades'], units: 'value units, %, percentage points, counts, dates', denominator: 'Listed reference value for premium percent; additive value for package-adjustment percent; priced assets for compared counts',
    coverage: 'Any priced Trade Calculator audit; missing runtime/published/observed data is explicitly described, not invented', observationPeriod: 'Published grade timestamp and runtime comparable date window per asset; hypothetical trades have no observed acquisition cost',
    unknownSemantics: 'Unpriced sides withhold numeric values with status notes; hypothetical acquisition cost is not-observed; roster utility is separate and not-a-price; below-threshold runtime reads are marked unavailable.', assumptions: ['KTC listed value is the reference scale; published grade is applied where loaded; runtime read is diagnostic; package adjustment is side-level, not individual player value.'],
    outputs: ['provenance.version', 'provenance.concepts', 'provenance.sides', 'provenance.assets', 'provenance.runtimeVsPublished'], consumers: ['trade-policy.js priceAudit.provenance', 'Trade Calculator pricing disclosure', 'player-card.js market disclosure', 'pricing methods research'],
    limitations: ['Transparency/disclosure only; does not validate predictive accuracy or alter official pricing, grading weights or Vault Values.', 'Runtime metadata depends on marketLoad; observed acquisition cost is absent for hypothetical proposals.'],
    independentReference: { script: 'scripts/check-vault50-pricing-provenance.js', method: 'Independent pool recomputation, five-concept fixture, missing-data and UI disclosure assertions.' },
    epistemicType: 'descriptive', status: 'active'
  }
]);
const legacyObservationPeriods = {
  'vault.fairnessBucket': 'Evaluation time (market gap and roster fit inputs)',
  'vault.gradeMarketPct': 'Active grade market table lookup',
  'vault.gradeValue': 'Asset valuation at evaluation time',
  'vault.priceWord': 'Not applicable (label mapping)',
  'vault.tradeImprovement': 'Trade evaluation window supplied by caller',
  'vault.verdictPieceValue': 'Trade verdict evaluation time',
  'vault.contentionWindow': 'Current league standings and remaining season',
  'vault.simulateSeason': 'Remaining scheduled weeks from current standings',
  'strategy.normalizeTeam': 'Current team/league evaluation snapshot',
  'strategy.computeTeamMetrics': 'Current projections and league settings',
  'strategy.assessTeam': 'Current league snapshot and projections',
  'strategy.validateTrade': 'Proposed trade evaluation time',
  'strategy.signedSaturate': 'Not applicable (bounded transform)',
  'strategy.optimizeTrades': 'Current projections, values and league state at search time',
  'strategy.partnerIntelligence': 'Current projections, values and league state at search time',
  'strategy.evaluateScenario': 'Supplied scenario evaluation state',
  'strategy.transitionPlan': 'Hypothetical commissioner transition plan',
  'lifecycle.buildLifecycle': 'Recorded league history up to supplied state/as-of',
  'lifecycle.tradeTimingReport': 'Recorded transactions vs then/now market marks',
  'lifecycle.investmentLedgerFor': 'Recorded ownership history up to model/as-of',
  'lifecycle.buildBranchGraph': 'Recorded lifecycle history up to model/as-of',
  'dynasty.rosterValue': 'Snapshot verification date',
  'dynasty.managerScorecard': 'Observed manager history up to supplied state/as-of',
  'dynasty.tradeInvestment': 'Trade date to then/current observed horizon',
  'teamimpact.assessment': 'Proposed trade evaluation time (current prices/projections)',
  'teamimpact.priceNeedDuration': 'Proposed trade evaluation time with illustrative future seasons',
  'league.profileLeague': 'Current league snapshot as-of supplied date',
  'league.managerEvidence': 'Observed league history up to as-of date',
  'outcomes.careerReports': 'Observed graded trades/outcomes in supplied grades',
  'outcomes.managerHistory': 'Observed supplied grades/activity up to coverage',
  'audit.managerAudit': 'Observed history up to supplied as-of date',
  'pricing.packageCompare': 'Evaluation time of supplied package prices'
};
entries.push(
  {
    id:'league.lifecycleDraftSelections',file:'league-intelligence.js',symbol:'lifecycleDraftSelections',match:/function lifecycleDraftSelections\s*\(/,name:'Historical draft selection evidence adapter',category:'aggregate',
    definition:'Links each unique selection to its original ownership spell and rookie right conversion; resolves current same-player value and open graph descendants without conflating reacquisition.',
    formula:'One row per selectionKey, production from original spell, market marks only dated and known; acquired vs own determined by observed conversion spell; walk canonical descendant edges to open terminals.',
    inputs:['Lifecycle model','AssetLifecycle.getSpellById'],units:'selection rows, points, value units',denominator:'Observed selection spells; verified scored starts for points rates',
    coverage:'Loaded selections, not all historical drafts',observationPeriod:'Selection through loaded lifecycle cutoff',unknownSemantics:'Unknown provenance, time, price and custody remain null; startup pick provenance not applicable.',
    assumptions:['Canonical lifecycle spell and graph IDs are consistent'],outputs:['selection rows'],consumers:['Draft Center'],limitations:['No missing historical acquisitions inferred','Not a return on draft capital or causal effect'],
    independentReference:{script:'scripts/check-vault50-draft-league.js + scripts/check-vault50-lifecycle-universal.js',method:'Signed points, matched denominator and full lifecycle synthetic selection conversion.'},epistemicType:'retrospective',status:'active'
  },
  {
    id:'league.historicalPickTransfers',file:'league-intelligence.js',symbol:'historicalPickTransfers',match:/function historicalPickTransfers\s*\(/,name:'Observed historical pick-transfer ledger',category:'aggregate',
    definition:'Counts each dated applied trade movement only when sender/receiver evidence matches both canonical ownership periods.',
    formula:'gross=number of matched event-right pairs; unique=distinct pick keys; net per franchise=in-out; sum(net)=0.',
    inputs:['Lifecycle transaction events and pick ownership periods'],units:'rights, transfers and first-round counts',denominator:'Matched recorded movements only',coverage:'Only observed applied transactions; rejected observations explicit',observationPeriod:'Loaded historical events',
    unknownSemantics:'Uncertain, duplicate-conflicting, inferred or missing evidence excluded; no inferred opening balance or price.',
    assumptions:['Transfer IDs and canonical pick keys identify observations'],outputs:['rows','rejected','grossTransfers','uniqueRights','teams','byTradeSeason'],consumers:['Draft Center'],limitations:['Repeat movements are gross turnover, not extra rights','No acquisition/disposition price inference'],
    independentReference:{script:'scripts/check-vault50-draft-league.js + scripts/check-vault50-lifecycle-universal.js',method:'Reacquisition and disputed custody fixtures, actual synthetic lifecycle two transfers and conserved net.'},epistemicType:'retrospective',status:'active'
  },
  {
    id:'roster.bestSlotAssignment',file:'vault-core.js',symbol:'bestSlotAssignment',match:/bestSlotAssignment\s*\(plist,\s*slots,\s*scoreOf/,name:'Exact legal lineup slot assignment',category:'model',
    definition:'Assigns each eligible player identity to at most one starting slot, maximizing finite scoring subject to slot eligibility.',
    formula:'Enumerate constrained flex assignments after sorting positional candidates; each player identity (id or pid) is retained once at its best finite score, and duplicate roster rows for the same identity cannot fill two slots.',
    inputs:['player pool with pos, id/pid and scoring input','slot list','optional scorer(p,index)'],units:'lineup score in player points or values',denominator:'Starting slots requested',coverage:'All finite scorer inputs with valid positions; malformed duplicate identities are reduced to one occurrence',observationPeriod:'Evaluation time of supplied pool and slots',
    unknownSemantics:'Non-finite scorer results are skipped; players without a legal position are not assigned; missing slots remain explicitly unfilled.',assumptions:['Slot eligibility is defined by Vault.slotAllows and flex slots are interchangeable among eligible positions.'],outputs:['starters with slot, id, pos, ppg and playerIndex','total','unfilledSlots','reserve'],consumers:['strategy-core lineup evaluation','roster-plan','team-impact','market simulation'],limitations:['Exact assignment is a lineup construction step, not a predictive model of future points.'],
    independentReference:{script:'scripts/check-vault50-math-reference.js',method:'Exhaustive legal-lineup enumeration plus duplicate-identity fixture.'},epistemicType:'formula',status:'active'
  },
  {
    id:'player.lineupMarginal',file:'strategy-core.js',symbol:'lineupMarginal',match:/function lineupMarginal\s*\(roster,\s*target,\s*context/,name:'Player legal-lineup marginal contribution',category:'formula',
    definition:'Measures the legal lineup points lost when a target player is removed from the supplied roster, with all rows sharing that player identity removed.',
    formula:'marginalLineupPpg = max(0, total(roster) - total(roster without target and all same-id rows)); weekly mode averages bestSlotAssignment(weekPpgs) over supplied weeks.',
    inputs:['roster rows with id/pid, pos, ppg or availability map','target player','context slots and optional weeks'],units:'lineup points per week (or supplied scoring)',denominator:'Supplied weeks when weekly mode is active, otherwise one static lineup',coverage:'Known only when roster, legal slots, target and at least one usable scorer are present',observationPeriod:'Supplied player projections or weekly availability weeks',
    unknownSemantics:'Unavailable when target is absent or optimizer/slots are missing; missing weekly values are excluded as NaN for that week, not treated as zero.',assumptions:['Available players are startable at any allowed slot and no external pick value is included.'],outputs:['status','marginalLineupPpg','baseLineupPpg','withoutPlayerLineupPpg','basis','weeks'],consumers:['strategy-core playerEvidence','Player Cards','Compare','team-impact'],limitations:['Lineup marginal is scenario-specific and non-additive across packages; it is not a trade price or causal effect.'],
    independentReference:{script:'scripts/check-vault50-math-reference.js',method:'Removal marginal fixture with duplicate identity rows removed.'},epistemicType:'descriptive',status:'active'
  },
  {
    id:'optimizer.paretoFrontier',file:'strategy-optimizer.js',symbol:'computePareto',match:/function computePareto\s*\(candidates\)/,name:'Optimizer multi-objective Pareto frontier',category:'model',
    definition:'Identifies dominance relations across measured trade outcomes for the separate unrestricted diagnostic and feasible recommendation frontiers.',
    formula:'A dominates B when A is >= B on all six outcome dimensions and > B on at least one beyond EPS; candidates with non-finite or missing outcome dimensions are excluded with paretoExcluded reason and never reported Pareto-efficient.',
    inputs:['measured candidate rows with outcome vector and evidence status'],units:'six directional outcome dimensions',denominator:'Measured candidate set supplied by optimizer',coverage:'Candidates with complete finite outcomes only; excluded candidates are reported',observationPeriod:'Evaluation time of bounded optimizer search',
    unknownSemantics:'Missing or non-finite outcome dimensions are not frontier points; no replacement value is imputed.',assumptions:['Directional utility for each outcome dimension is encoded by the optimizer weights and outcome definitions.'],outputs:['frontier ids','dominated ids','dominatedBy lists','paretoEfficient flags','paretoExcluded reasons'],consumers:['strategy-optimizer optimizeTrades','partnerIntelligence','Trade Strategy Lab UI'],limitations:['Pareto efficiency is relative to the measured candidate subset and is not a claim of global optimality or acceptance.'],
    independentReference:{script:'scripts/audit-vault50-pricing-optimizer.js',method:'Exhaustive grid frontier comparison and malformed non-finite vector probe.'},epistemicType:'descriptive',status:'active'
  },
  {
    id:'market.premiumMedian',file:'market-data.js',symbol:'marketValue',match:/function marketValue\s*\(league,\s*name/,name:'Completed-trade market premium estimate',category:'model',
    definition:'Estimates an asset market premium over KTC from completed traded-player comparisons in the closest league-format pool.',
    formula:'premium per comp = (value sent / value received side - 1) * 100 using consolidation-adjusted KTC sides; headline = marketQuantile(sorted premiums, 0.5) with nearest-rank upper-middle convention; low/high/p10/p90 quantiles use the same selector.',
    inputs:['league format','asset name','completed KTC/Sleeper comparable rows','minimum comparable thresholds'],units:'percent premium or unavailable',denominator:'Pool of main comparable trades; output includes pool n, tier label and date span',coverage:'Requires a matching format tier reaching minimum pool size; otherwise returns n and like=null; fallback pools use broader tiers',observationPeriod:'Mixed KTC feed current values and Sleeper trade-date KTC marks over the comparable date span',
    unknownSemantics:'Missing or below-threshold pools yield no read; no unsupported premium is fabricated.',assumptions:['Comparable trade rows are representative of the asset and league format; consolidation adjustment approximates package context.'],outputs:['n','like tier','premium','low','high','p10','p90','vsPeers','days'],consumers:['market-data pricing display','Trade Lab','grade-value publication'],limitations:['Offline challengers show material sensitivity to median convention, pool composition and caps; official formula was not changed without approval.'],
    independentReference:{script:'scripts/audit-vault50-pricing-optimizer.js',method:'Offline estimator comparison, engine parity sample, threshold sensitivity and publisher disagreement analysis.'},epistemicType:'descriptive',status:'active'
  }
);

for (const e of entries) {
  if (!e.observationPeriod) e.observationPeriod = legacyObservationPeriods[e.id] || 'Evaluation time of supplied evidence';
  if (!e.missingDataHandling) e.missingDataHandling = e.unknownSemantics;
}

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

live('player weekly distribution independent median/quantile/SD reference', () => {
  const vals = [4, 9, 11, 14, 18, 22, 27];
  const sorted = [...vals].sort((a, b) => a - b);
  const q = p => { const i = (sorted.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i); return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo); };
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
  const sd = Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / (vals.length - 1));
  const ev = S.playerEvidence({ id: 'p', name: 'P', pos: 'WR', age: 25, value: 3000, ppg: 15 }, { weeklyPoints: vals, teamGames: 8, starterThreshold: 14 });
  const w = ev.production.weekly;
  if (w.median !== q(0.5) || w.floorQ25 !== q(0.25) || w.ceilingQ90 !== q(0.9)) throw new Error('quantile mismatch');
  if (w.sd !== +sd.toFixed(2) || w.starterQualityWeeks !== 4) throw new Error('SD or starter-quality mismatch');
  if (w.observedAvailabilityShare !== +(vals.length / 8).toFixed(3) || w.availabilityAdjustedPpg !== +(vals.reduce((a, b) => a + b, 0) / 8).toFixed(2)) throw new Error('availability mismatch');
  return { median: w.median, floorQ25: w.floorQ25, ceilingQ90: w.ceilingQ90, sd: w.sd, starterQualityWeeks: w.starterQualityWeeks };
});
live('package mix HHI parity across three engines', () => {
  const assets = [{ type: 'player', value: 40, name: 'A' }, { type: 'player', value: 15, name: 'B' }, { type: 'pick', value: 5, name: 'C' }];
  const refHhi = assets.reduce((n, a) => n + (a.value / 60) ** 2, 0);
  const a = PackagePricing.mix(assets), b = TradeOutcomes.packageMix(assets), c = VaultTradePolicy.mix(assets);
  for (const [name, m] of [['package-pricing', a], ['trade-outcomes', b], ['trade-policy', c]]) {
    if (Math.abs(m.hhi - refHhi) > 1e-12 || Math.abs(m.pickSharePct - 100 * 5 / 60) > 1e-9) throw new Error(name + ' mix mismatch');
  }
  const missing = PackagePricing.mix([{ type: 'player', value: 40 }, { type: 'pick', value: null }]);
  if (missing.valueKnown !== false || missing.hhi !== null || missing.pickCount !== 1) throw new Error('missing-value mix semantics mismatch');
  return { hhi: +refHhi.toFixed(33), pickSharePct: a.pickSharePct, parity: true };
});
live('inherited roster decomposition identity reference', () => {
  const d = DI.inheritedRosterDecomposition({ startAssets: [{ id: 'a', value: 10 }, { id: 'b', value: 20 }], currentAssets: [{ id: 'a', value: 12 }, { id: 'c', value: 30 }] });
  if (d.status !== 'ok' || d.startValue !== 30 || d.currentValue !== 42 || d.inheritedHoldingChange !== 2 || d.inheritedAttrition !== -20 || d.acquiredValue !== 30 || Math.abs(d.identityResidual) > 1e-9) throw new Error('decomposition identity mismatch');
  if (Math.abs(d.inheritedSharePct - 100 * 12 / 42) > 1e-9 || Math.abs(d.acquiredSharePct - 100 * 30 / 42) > 1e-9) throw new Error('share mismatch');
  const incomplete = DI.inheritedRosterDecomposition({ startAssets: [{ id: 'a', value: null }], currentAssets: [{ id: 'a', value: 5 }] });
  if (incomplete.status !== 'incomplete' || incomplete.currentValue !== null) throw new Error('missing value must withhold totals');
  return { startValue: d.startValue, currentValue: d.currentValue, holding: d.inheritedHoldingChange, attrition: d.inheritedAttrition, acquired: d.acquiredValue, residual: d.identityResidual };
});
live('draft capital flows reference and conflict exclusion', () => {
  const teams = [
    { rosterId: '1', teamName: 'A', picks: [{ season: 2027, round: 1, original: '1', value: 3000 }, { season: 2027, round: 1, original: '2', value: 2800 }] },
    { rosterId: '2', teamName: 'B', picks: [{ season: 2027, round: 2, original: '2', value: 1000 }] }
  ];
  const r = LeagueIntel.draftCapitalFlows(teams);
  if (r.league.rights !== 3 || r.league.movedRights !== 1 || r.flows[0].from !== '2' || r.flows[0].to !== '1') throw new Error('flows mismatch');
  const a = r.teams.find(t => t.rosterId === '1'), b = r.teams.find(t => t.rosterId === '2');
  if (a.heldPicks !== 2 || a.originalRights !== 1 || a.acquiredPicks !== 1 || a.netPicksVsOriginal !== 1 || b.heldPicks !== 1 || b.originalRights !== 2 || b.netPicksVsOriginal !== -1) throw new Error('net rights mismatch');
  const conflict = LeagueIntel.draftCapitalFlows([
    { rosterId: '1', picks: [{ season: 2027, round: 1, original: '1', value: 3000 }] },
    { rosterId: '2', picks: [{ season: 2027, round: 1, original: '1', value: 3000 }] }
  ]);
  if (conflict.league.unresolved !== 1 || conflict.league.rights !== 0) throw new Error('conflict not excluded');
  return { rights: r.league.rights, moved: r.league.movedRights, conflictUnresolved: conflict.league.unresolved };
});
live('allocateTradeMarginals exact Shapley additive reference', () => {
  const out = V.allocateTradeMarginals(2, mask => ({ head: (mask & 1 ? 0 : 1) + (mask & 2 ? 0 : 2), median: 0, points: 0 }), { exactLimit: 12 });
  if (out.method !== 'exact' || Math.abs(out.alloc[0].head - 1) > 1e-12 || Math.abs(out.alloc[1].head - 2) > 1e-12 || Math.abs(out.delta.head - 3) > 1e-12) throw new Error('Shapley additive mismatch');
  return { method: out.method, alloc: out.alloc.map(x => x.head), delta: out.delta.head };
});
live('bestSlotAssignment duplicate identity cannot fill two slots', () => {
  const out = V.bestSlotAssignment([{ id: 'dup', pos: 'WR', ppg: 10 }, { id: 'dup', pos: 'WR', ppg: 10 }], ['WR', 'WR']);
  if (out.total !== 10 || out.unfilledSlots !== 1) throw new Error('duplicate identity filled two slots: ' + JSON.stringify(out));
  return { total: out.total, unfilledSlots: out.unfilledSlots, starters: out.starters.filter(s => s.id === 'dup').length };
});
{ const n = 9; const r = V.allocateTradeMarginals(n, m => ({ head: (m & 1 ? 0 : 1) + (m & 2 ? 0 : 2) + (m & 4 ? 0 : 3) + (m & 8 ? 0 : 4) + (m & 16 ? 0 : 5) + (m & 32 ? 0 : 6) + (m & 64 ? 0 : 7) + (m & 128 ? 0 : 8) + (m & 256 ? 0 : 9), median: 0, points: 0 }));
  if (r.method !== 'exact' || r.alloc.length !== 9 || Math.abs(r.alloc[0].head - 1) > 1e-9) throw new Error('default 9-trade allocation is not exact');
  live('default exactLimit covers nine active trades symmetrically', () => ({ method: r.method, scenarios: 512, firstShare: r.alloc[0].head }));
}

const defects = [
  { id: 'registry-legacy-schema-gap', status: 'fixed-in-vault50-milestone-9', severity: 'low', area: 'analytical registry schema', description: 'The original 32-entry registry documented formula/coverage/unknownSemantics but omitted observationPeriod and an explicit missingDataHandling field, and did not cover the Milestone 2-8 engines.', fix: 'All 86 entries now carry observationPeriod and missingDataHandling; 54 entries cover player, roster, trade/competitive, universal lifecycle, manager, draft/league analytical functions with source existence and independent reference script checks.', evidence: ['scripts/build-vault50-registry.js', 'docs/audit/vault50/analytical-registry.json', 'scripts/check-vault50-parity.js', 'docs/audit/vault50/parity.json'] },
  { id: 'stat-catalog-population-sd', status: 'fixed-in-vault50-milestone-2', severity: 'medium', area: 'stat-catalog.js compare consistency vs strategy-core playerEvidence', description: 'Compare weekly swing used a population standard deviation denominator (n) while shared player evidence used sample SD (n-1) on the identical weekly game set, so the same concept disagreed across engines.', fix: 'Compare swing now uses sample SD (n-1) matching playerEvidence; cross-engine parity is asserted in check-vault50-parity.js alongside median/floor/ceiling agreement.', evidence: ['scripts/check-vault50-player-analytics.js', 'docs/audit/vault50/player-analytics.json', 'scripts/check-vault50-parity.js'] },
  { id: 'trade-horizon-suppression-and-basis', status: 'fixed-in-vault50-milestone-4', severity: 'medium', area: 'trade-outcomes.js completed trade sides', description: 'Completed-trade outcome reporting suppressed today package marks/edge and received changes when trade-date valuation was incomplete, and reported a single additive price basis without separating the official package curve or flagging direction disagreement.', fix: 'sideResult/todayPackage/priceHorizons/tradeAudit now compute today additive/package marks independently of trade-date completeness, expose decision-time vs observed vs today separately, and report additive vs official package agreement/divergence with shared package mix concentration.', evidence: ['scripts/check-vault50-trade-analytics.js', 'docs/audit/vault50/trade-analytics.json', 'scripts/check-vault50-parity.js'] },
  { id: 'draft-zero-start-point-rows', status: 'fixed-in-vault50-milestone-7-8', severity: 'low', area: 'dynasty-intelligence draftOutcomeSummary / league-intelligence draftSelectionAnalysis', description: 'A verified draft row with zero starts but finite points was excluded from point-row coverage, mixing point totals with a start denominator that did not include it.', fix: 'Point rows and start rows are counted separately: starter rate uses covered weeks with complete starts, while points per start uses scored starts only and missing-row counts are disclosed. Cross-engine parity with league draftSelectionAnalysis is asserted.', evidence: ['scripts/check-vault50-manager-effectiveness.js', 'docs/audit/vault50/manager-effectiveness.json', 'scripts/check-vault50-draft-league.js', 'scripts/check-vault50-parity.js'] },
  { id: 'transition-ok-incomplete', status: 'fixed-in-vault50', severity: 'medium', area: 'strategy.transitionPlan', description: 'Vault 4.6 returned ok:true for plans with non-empty requiresRules or unresolved assignments/expansion.', fix: 'Vault 5.0 adds structurallyValid, readyForHypotheticalExecution, status and completeness; ok is true only when ready (or structurally valid with no requested change).', evidence: ['scripts/check-vault50-recommendations.js', 'scripts/check-strategy-engine.js', 'scripts/check-vault46-guardrails.js'] },
  { id: 'future-pick-rights-assigned-pick', status: 'fixed-in-vault50', severity: 'low', area: 'strategy.transitionPlan', description: 'A dissolved-franchise pick explicitly assigned in dispersal could still appear in unresolvedFuturePickRights and trigger future-pick-right-treatment.', fix: 'dispersal-assigned pick keys are excluded from unresolvedFuturePickRights; unresolved rights owned by other teams remain listed unless treated.', evidence: ['scripts/check-strategy-engine.js', 'scripts/check-vault50-recommendations.js'] },
  { id: 'objective-depreciation-leverage', status: 'policy-risk-addressed-provisional', severity: 'medium', area: 'strategy.optimizeTrades objective policy', description: 'Under the Vault 4.6 linear objective score, depreciation component magnitude had high leverage relative to lineup (4.6 audit measured 2.17x on its fixture).', fix: 'Vault 5.0 default vault50-bounded-v1 applies signed saturation c/(1+|c|) to every component with unchanged weights; leverage falls but is redistributed, so policy version is reported.', evidence: ['docs/audit/vault50/objective-normalization.json', 'scripts/audit-vault50-policy.js'] },
  { id: 'pareto-before-mode-eligibility', status: 'fixed-in-vault50-milestone-1', severity: 'high', area: 'strategy.optimizeTrades + strategy.partnerIntelligence Pareto frontiers', description: 'Pareto dominance was computed over all measured packages before recommendation-mode eligibility filtering, so a package excluded by the selected mode (Unfair market, partner-negative, incomplete partner evidence) could dominate and remove a feasible recommendation and its alternatives.', fix: 'Eligibility is computed before the feasible recommendation frontier; the unrestricted diagnostic frontier remains separately reported at result.pareto (frontier/dominated/frontierKeys/dominatedKeys) with candidate diagnosticParetoEfficient/diagnosticDominatedBy fields, while result.pareto.feasible and candidate paretoEfficient/dominatedBy represent the feasible frontier. partnerIntelligence reports packageSearch.diagnosticPareto and packageSearch.feasiblePareto. Regression checks plus legacy pinned scripts validate the change.', evidence: ['scripts/check-vault50-pareto.js', 'docs/audit/vault50/pareto-frontiers.json', 'scripts/check-vault50-recommendations.js', 'scripts/check-vault46-optimizer.js', 'scripts/check-vault451-strategy.js'] },
  { id: 'generated-package-size-bound', status: 'fixed-in-vault50-milestone-1', severity: 'medium', area: 'strategy.optimizeTrades candidate generation', description: 'The category two-for-one generator emitted a two-asset outgoing package even when maxPackageSize/maxPerSide were set to 1; the out-of-bounds package could become feasible-recommendable once mode eligibility was applied before Pareto.', fix: 'The two-for-one generator now requires wantMax >= 2; generated packages in bounded mode respect the requested package-size bound, verified by check-vault50-pareto.js.', evidence: ['scripts/check-vault50-pareto.js', 'docs/audit/vault50/pareto-frontiers.json'] },
  { id: 'duplicate-player-identity-slots', status: 'fixed-in-vault50-stage-6a', severity: 'high', area: 'vault-core.bestSlotAssignment and strategy-core.lineupMarginal', description: 'Duplicate roster rows with the same player identity could fill two starting slots; lineupMarginal also left duplicate same-id rows on the roster when computing the without-player lineup.', fix: 'bestSlotAssignment retains one occurrence per explicit id/pid (highest finite score, earliest tie); lineupMarginal removes all rows matching the target identity. Math-reference regression fixture passes.', evidence: ['scripts/check-vault50-math-reference.js', 'docs/audit/vault50/math-reference.json', 'scripts/check-vault50-allocation-symmetry.js'] },
  { id: 'draft-outcome-unmatched-denominators', status: 'fixed-in-vault50-stage-6a', severity: 'medium', area: 'dynasty-intelligence.draftOutcomeSummary', description: 'Starter rate summed starts across all start rows while dividing by covered weeks, and points per start summed all finite points while dividing by starts on positive-start rows; rows lacking coverage or starts leaked into rates.', fix: 'Starter rate numerator and denominator now use the same covered rows; points per start uses only point rows with starts > 0; missing row counts stay disclosed and existing zero-start parity is preserved.', evidence: ['scripts/check-vault50-math-reference.js', 'docs/audit/vault50/math-reference.json', 'scripts/check-dynasty-intelligence.js'] },
  { id: 'pareto-nonfinite-efficiency', status: 'fixed-in-vault50-stage-6a', severity: 'medium', area: 'strategy-optimizer.computePareto', description: 'Candidates with non-finite or missing outcome dimensions were marked Pareto-efficient because an empty usable dominator list was treated as frontier membership.', fix: 'Non-finite/missing candidates are explicitly set paretoEfficient=false with a paretoExcluded reason and added to dominated; malformed-vector probe in optimizer audit now asserts exclusion.', evidence: ['scripts/audit-vault50-pricing-optimizer.js', 'docs/audit/vault50/optimizer-quality-v2.json'] },
  { id: 'allocation-nine-trade-asymmetry', status: 'fixed-in-vault50-stage-6a', severity: 'medium', area: 'vault-core.allocateTradeMarginals and managerTradePortfolio defaults', description: 'The default 8-trade exact limit sent 9-12 active trade weeks to the order-dependent balanced approximation, producing asymmetric shares for symmetric contributors.', fix: 'Default exactLimit raised to 12 in both allocator and manager portfolio (4,096 subsets at n=12, measured ~36 ms synthetic); labelled approximation remains above 12 and explicit exactLimit overrides still work. UI disclosure and historical receipts note the prior limit.', evidence: ['scripts/check-vault50-allocation-symmetry.js', 'scripts/check-vault50-competitive-impact.js', 'docs/audit/vault50/optimizer-quality-v2.json'] },
  { id: 'probability-audit-nan-close', status: 'fixed-in-vault50-stage-6a', severity: 'low', area: 'scripts/check-vault50-probability-audit.js close helper', description: 'The audit close helper used Math.abs(a-b)>eps, which is false for NaN, so NaN outputs could pass tolerance assertions.', fix: 'close now requires both arguments to be finite numbers before comparing distance; math-reference executes the helper with NaN inputs to verify throws.', evidence: ['scripts/check-vault50-probability-audit.js', 'scripts/check-vault50-math-reference.js'] },
  { id: 'fairnessbucket-timeline-strict-contract', status: 'fixed-in-vault50-stage-6a', severity: 'high', area: 'timeline.js push-path offer filter', description: 'After Phase 0 made fairnessBucket return null for missing fit inputs, timeline.js still called it with only the price gap; every Push now offer failed the Fair check and the path reported no moves.', fix: 'Timeline passes explicit 0,0 fit values for the even-price filter, preserving its price-only intent under the strict numeric contract; check-phase-nine.cjs succeeds through the two-sided path fixture.', evidence: ['timeline.js', 'scripts/check-phase-nine.cjs', 'scripts/check-phase0-corrections.js'] },
  { id: 'market-premium-publisher-disagreement', status: 'reported-awaiting-policy-decision', severity: 'medium', area: 'market-data premium selector vs build-grade-values publication', description: 'Offline challengers confirm the engine upper-middle median/format-tier ladder differs from the publisher lower-middle/TE-only convention (198/325 sf assets differ >1pp; DeVito oneQB reads 758% vs published 562.5%; 3 oneQB_tepp assets exceed 300% uncapped).', fix: 'Not changed: official pricing formula and grading weights require explicit approval. Receipts expose estimator, pool size, tier/fallback, source mix, date span and outlier counts for a future policy decision.', evidence: ['scripts/audit-vault50-pricing-optimizer.js', 'docs/audit/vault50/pricing-challengers.json', 'docs/audit/vault50/pricing-challengers.md', 'docs/audit/vault50/pricing-methods.json'] },
  { id: 'draft-round-outcome-denominators', status: 'fixed-in-vault50-final-review', severity: 'medium', area: 'dynasty-intelligence.draftOutcomeSummary round rates', description: 'Round-level starterRatePct divided by all matched covered rows while the numerator used only rows with complete starts, allowing missing or negative-start rows to leak into round rates.', fix: 'Round rates now use the same matched non-negative covered/complete-start rows as the top level and expose rowsMissingCoverage/rowsMissingStarts. Stage 6 review and draft checks pass.', evidence: ['scripts/audit-vault50-stage6-review.cjs', 'scripts/check-vault50-draft-league.js', 'docs/audit/vault50/stage6-review.json'] },
  { id: 'historical-research-digest-gate', status: 'fixed-in-vault50-final-review', severity: 'medium', area: 'scripts/check-data-integrity.js historical receipt gate', description: 'Historical-research receipt source digests were recorded but not gated, so stale source digests could pass validation.', fix: 'check-data-integrity verifies all 34 source file digests against current checked-in files; historical-research receipt regenerated. Stage 6 review reports the gate present and passing.', evidence: ['scripts/check-data-integrity.js', 'docs/audit/vault50/historical-research.json', 'docs/audit/vault50/stage6-review.json'] },
  { id: 'price-audit-unknown-coercion', status: 'fixed-in-vault50-final-review', severity: 'high', area: 'trade-policy.js Policy.priceAudit missing/zero assets', description: 'Policy.priceAudit coerced missing or unknown asset values to zero and returned a signed percentage (-200%) without a priced flag when inputs were unknown.', fix: 'priceAudit exposes priced/pricedA/pricedB/additivePriced/missing counts, returns null signed/value fields when any asset lacks a positive finite value, avoids zero coercion, and withholds materialDisagreement/ktc when unknown. Trade analytics and competitive benchmark confirm priced:false.', evidence: ['scripts/check-vault50-trade-analytics.js', 'docs/audit/vault50/stage6-review.json', 'docs/audit/vault50/competitive-benchmark.json'] },
  { id: 'playoff-race-week-possibilities-pf', status: 'fixed-in-vault50-final-review', severity: 'high', area: 'playoffs.html weekPossibilities', description: 'Week-by-week playoff possibilities referenced an undefined pf array, throwing ReferenceError and replacing the populated Playoff Race with a Sleeper load error at every width.', fix: 'Uses teams[j].pf/teams[i].pf with points-against tie-break; populated 24-page Chromium audit reports zero page errors and Playoff Race renders at all eight widths.', evidence: ['scripts/audit-vault50-product-mobile.cjs', 'docs/audit/vault50/product-mobile-audit.json'] },
  { id: 'managers-duplicate-lifecycle-ids', status: 'fixed-in-vault50-final-review', severity: 'medium', area: 'asset-lifecycle.js branching DOM ids', description: 'Multiple rendered lifecycle branch instances reused ids such as lc-branch-player-1 and lc-branch-player-34, creating duplicate DOM IDs on populated Managers pages.', fix: 'Each rendered branch set gets a unique branchRenderSeq token; populated Chromium audit reports no duplicate IDs on any audited page.', evidence: ['scripts/check-vault50-lifecycle-universal.js', 'docs/audit/vault50/product-mobile-audit.json'] },
  { id: 'missing-league-progress-overwrite', status: 'fixed-in-vault50-final-review', severity: 'medium', area: 'managers.html / trade_grades.html / transition.html error states', description: 'Late progress callbacks could overwrite a missing-league error status with loading text, and transition errors were not announced.', fix: 'Load handlers stop progress updates after failure and use role=alert; the missing-league probe now shows an error on all 16 league-error pages (2 non-league pages correctly show their own interface).', evidence: ['scripts/audit-vault50-product-mobile.cjs', 'docs/audit/vault50/product-mobile-audit.json'] },
  { id: 'index-skip-link-and-mobile-touch-targets', status: 'fixed-in-vault50-final-review', severity: 'low', area: 'index.html and vault.css accessibility/mobile', description: 'The home page lacked a skip-to-content link and several phone-width primary controls (summaries, selects, buttons) were 38–42px tall.', fix: 'Added shared skip link/main-content target on index and mobile CSS raising primary summaries/buttons/selects/inputs/tabs to 44px; remaining compact inline links and dense checker rows are disclosed as candidates, not claimed fully eliminated.', evidence: ['scripts/check-vault50-accessibility.js', 'docs/audit/vault50/product-mobile-audit.json'] },
  { id: 'optimizer-frontier-recall-display-cap', status: 'addressed-diagnostic-in-final-review', severity: 'medium', area: 'strategy-optimizer.js candidate interleaving and diagnostics', description: 'Low displayed optimizer frontier recall (15/83 on 8x8) was mostly the 15-alternative display cap, while internal thorough recall was high; candidate ordering under-covered 2v2/2v1 package shapes.', fix: 'Balanced 2:2:1 shape interleaving and coverage diagnostics added without changing objective weights; thorough internal recall rose to 70–75/83 on the eight objectives, exhaustive best retained with zero regret, and small balanced regressions are documented. Display cap unchanged at 15.', evidence: ['scripts/check-vault50-optimizer-recall.js', 'docs/audit/vault50/optimizer-recall.json'] },
  { id: 'public-json-duplicate-fetch', status: 'fixed-in-vault50-final-review', severity: 'medium', area: 'market-data.js / player-card.js / vault-data-cache.js', description: 'Pages loading market data fetched the same KTC trades and peer-baseline JSON repeatedly, and a failed KTC trade feed could appear as an empty list.', fix: 'Shared public-JSON cache wired into all 15 market-data pages; duplicate URL kinds across four audited pages dropped 8→0, requests 114→106, encoded bytes 24.79M→21.43M, probe requests 21→9; unavailable KTC trades now throw/report explicitly. Mathematical output parity checks pass.', evidence: ['scripts/audit-vault50-arch-perf-v2.cjs', 'docs/audit/vault50/arch-perf-v2.json', 'scripts/check-vault50-cache-resilience.js', 'scripts/check-vault50-parity.js'] }
];

live('draft matched coverage reference', () => {
  const r = LeagueIntel.draftSelectionAnalysis([{starts:10},{starts:1,coveredWeeks:2,starterPoints:-3}]).production;
  if(r.starterRatePct!==50||r.pairedStarts!==1||r.pairedWeeks!==2||r.pointsPerStart!==-3)throw new Error('unmatched starts or signed points');
  return {starterRatePct:r.starterRatePct,starts:r.starts,pairedStarts:r.pairedStarts,pairedWeeks:r.pairedWeeks,pointsPerStart:r.pointsPerStart};
});

live('pricing provenance five-concept separation and metadata reference', () => {
  const P = require(path.join(ROOT, 'pricing-provenance.js'));
  if (!P || typeof P.attach !== 'function' || !Array.isArray(P.CONCEPTS) || P.CONCEPTS.length !== 5) throw new Error('provenance module incomplete');
  const audit = { listed: { valueA: 1000, valueB: 900, priced: true }, additive: { valueA: 1200, valueB: 900, priced: true }, package: { valueA: 1150, valueB: 900, priced: true }, market: { valueA: 1150, valueB: 900, priced: true } };
  P.attach(audit, { sendA: [{ type: 'player', name: 'A', value: 1000, ktcPrice: 1000 }], sendB: [{ type: 'player', name: 'B', value: 900, ktcPrice: 900 }], marketReady: false });
  const a = audit.provenance && audit.provenance.sides && audit.provenance.sides.A;
  if (!a || !a.referenceMarketValue || a.observedAcquisitionCost.value !== null || a.marketPremium.valueAdjustment !== 200 || a.packageConsolidationAdjustment.valueAdjustment !== -50 || !a.rosterSpecificUtility) throw new Error('five-concept separation mismatch');
  return { concepts: P.CONCEPTS.length, premiumAdjustment: a.marketPremium.valueAdjustment, packageAdjustment: a.packageConsolidationAdjustment.valueAdjustment, acquisitionStatus: a.observedAcquisitionCost.status };
});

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
  entryFields: ['id', 'name', 'file', 'symbol', 'line', 'exists', 'category', 'definition', 'formula', 'inputs', 'units', 'denominator', 'coverage', 'observationPeriod', 'unknownSemantics', 'missingDataHandling', 'assumptions', 'outputs', 'consumers', 'limitations', 'independentReference', 'epistemicType', 'status', 'existenceCheck'],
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
