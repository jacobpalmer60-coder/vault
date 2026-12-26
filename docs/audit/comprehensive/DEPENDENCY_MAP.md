# Dependency map

## Data movement

1. Scheduled GitHub Actions call fetchers for KTC, Dynasty Daddy, player history, projections and injuries. Sleeper league reads feed the client directly. The crawler and league delta reader separately maintain archive and coverage state. Checkpoints, rate safety and publisher concurrency affect completeness.
2. Market history scripts join dated price books with accepted transactions, partition by format, and publish bounded comparables, archive lookups and aggregate summaries. Node scripts load the same vault-core.js through scripts/lib-market.js and a browser shim. A core regression can affect both batch prices and the UI.
3. Root pages load shared engines plus inline presentation logic. vault-public-data.js checks manifest identities and labels stale cache fallbacks. vault-sw.js and the page data cache have separate lifetimes. A successful deployment alone cannot establish data freshness.
4. Calculator/archive, historical-registry, public-data, control-audit and research-matcher Workers are separate interfaces. Worker source, SQL schema and deployment examples establish intended infrastructure. Binding state, actual traffic and private row counts were outside the checks.
5. Vault Values nightly checks out the site, fits/updates series, verifies the release, stages selected out/ files and pushes them. Independent research scripts produce aggregate evidence; a prototype or shadow receipt does not authorize a price or grading change.
6. Scheduled commits and main publication can move independently of feature PRs. The Pages build receipt in BASELINE.json fixes the observed production revision.

## Literal dependencies

Each group comes from static source at the pinned revision. HTML entries list external script tags in load order. Workflow entries list referenced repo programs and cron expressions. Dynamic fetch keys, optional scripts and runtime callbacks require tracing.

### main

- .github/workflows/browser-smoke.yml — event/manual; see on block → scripts/check-browser-ui.cjs, scripts/check-published-site.cjs, scripts/check-phase-two-browser.cjs, scripts/check-long-session-441.cjs, scripts/check-vault451-browser.cjs, scripts/check-vault46-browser.cjs
- .github/workflows/check-site.yml — event/manual; see on block → scripts/check-core-loads.js, scripts/check-math.js, scripts/check-foundation-contracts.js, scripts/check-foundation-parity.js, scripts/check-foundation-property.js, scripts/check-foundation-research.js, scripts/check-foundation-441.js, scripts/check-strategy-engine.js, scripts/check-vault45-validation.js, scripts/check-vault451-strategy.js, scripts/audit-vault46-architecture.js, scripts/audit-vault46-sensitivity.js, scripts/check-vault46-optimizer.js, scripts/check-vault46-consolidation.cjs, scripts/check-vault46-lifecycle-ui.js, scripts/check-vault46-guardrails.js, scripts/check-production-resilience-441.js, scripts/check-workflow-security-441.js, scripts/check-performance-budget-441.js, scripts/check-provisional-pnd.js, scripts/check-historical-strategy.cjs, scripts/check-competitive-intelligence.cjs, scripts/check-decision-consistency.js, scripts/check-trade-outcomes.js, scripts/check-mixed-package-timing.js, scripts/check-gold-benchmark-timing.js, scripts/check-dynasty-intelligence.js, scripts/check-asset-lifecycle.js, scripts/check-franchise-identity.cjs, scripts/check-sitewide-grading.cjs, scripts/check-coach-reality.cjs, scripts/check-coach-discover.cjs, scripts/check-phase-eleven.cjs, scripts/check-intelligence-integration.cjs, scripts/check-relative-growth.js, scripts/check-prospective-prices.js, scripts/check-valuation-tournament.js, scripts/check-package-tournament.js, scripts/check-confidence-shadow.js, scripts/check-manager-negotiation-evidence.cjs, scripts/check-simple-dashboard.cjs, scripts/check-audit-regressions.js, scripts/check-calculator-deep.js, scripts/check-leaguewide-parity.js, scripts/check-history-roster-evidence.js, scripts/check-historical-price-panel.cjs, scripts/check-league-history.js, scripts/check-manager-record-parity.js, scripts/check-trade-evidence.js, scripts/check-html-scripts.js, scripts/check-sitewide-quality.js, scripts/check-draft-activity.js, scripts/stamp-assets.js, scripts/check-daily-history-recovery.cjs, scripts/check-product-audit.cjs, scripts/check-phase-two.cjs, scripts/check-phase-three.cjs, scripts/check-phase-four.cjs, scripts/check-grade-publication.cjs, scripts/check-season-integrity.cjs, scripts/check-phase-six.cjs, scripts/check-phase-seven.cjs, scripts/check-phase-nine.cjs, scripts/check-phase-nine-grades.cjs, scripts/check-phase-ten.cjs, scripts/check-nested-odds.cjs, scripts/check-crawl-guard.cjs, scripts/check-archive-release.cjs, scripts/check-published-routing.cjs, scripts/check-ktc-refresh.js, scripts/check-unified-sleeper.js, scripts/check-sleeper-paced-reader.cjs, scripts/check-site-assets.js, scripts/check-summarizer-sharding.js, scripts/check-trade-lab-current.js, scripts/check-league-intelligence.js
- .github/workflows/confidence-shadow.yml — UTC 45 13 * * * → scripts/benchmark-confidence-shadow.js, scripts/check-confidence-shadow.js, scripts/market-history/confidence-shadow.js, scripts/benchmark-valuation-tournament.js, scripts/publish-control-research.js
- .github/workflows/control-source-receipts.yml — event/manual; see on block → scripts/build-control-source-manifest.js, scripts/build-health-summary.cjs
- .github/workflows/crawl-sleeper.yml — UTC 5 * * * * → scripts/crawl-sleeper-trades.js, scripts/pull-league-deltas.js, scripts/sleeper-endpoint-cache.js, scripts/sleeper-historical-checkpoint.js, scripts/archive-release.cjs, scripts/crawl-guard.js, scripts/checkpoint-inputs.cjs, scripts/historical-registry-sync.cjs
- .github/workflows/full-completed-trade-study.yml — event/manual; see on block → scripts/market-history/full-completed-trade-study.js, scripts/market-history/trade-timing-evidence.js, scripts/crawl-guard.js
- .github/workflows/historical-archive-lookup.yml — event/manual; see on block → scripts/market-history/build-archive-lookup.js, scripts/crawl-guard.js
- .github/workflows/live-league-smoke.yml — UTC 25 11 * * * → scripts/check-live-manager-browser.cjs, scripts/check-live-trade-parity.js, scripts/smoke-trade-flow.js
- .github/workflows/market-history.yml — UTC 0 10 * * 1 → scripts/market-history/build-comparable-evidence.js, scripts/crawl-guard.js, scripts/market-history/build-seasonal.js, scripts/market-history/build-player-history-if-changed.cjs, scripts/build-trade-lab-current.js, scripts/check-trade-price-separation.js, scripts/check-trade-outcome-independence.js, scripts/market-history/build-archive-lookup.js, scripts/build-control-research-summary.js, scripts/build-control-model-priorities.js, scripts/market-history/build-public-manifest.js
- .github/workflows/market-reprice-shadow.yml — event/manual; see on block → scripts/crawl-guard.js, scripts/summarize-sleeper-trades.js, scripts/build-trade-lab-current.js
- .github/workflows/package-tournament.yml — event/manual; see on block → scripts/market-history/package-tournament.js, scripts/check-package-tournament.js, scripts/benchmark-valuation-tournament.js
- .github/workflows/prospective-prices.yml — UTC 15 12 * * *, 15 14 * * 1 → scripts/capture-prospective-prices.js, scripts/market-history/prospective-prices.js, scripts/benchmark-prospective-prices.js
- .github/workflows/provider-benchmark.yml — UTC 30 10 * * * → scripts/benchmark-provider-values.js, scripts/fetch-roster-audit.mjs
- .github/workflows/refresh-projections.yml — UTC 20 */3 * * * → scripts/fetch-projections.js, scripts/fetch-injury-details.js
- .github/workflows/reprice-market.yml — UTC 20 */6 * * * → scripts/summarize-sleeper-trades.js, scripts/build-trade-lab-current.js, scripts/crawl-guard.js, scripts/check-trade-price-separation.js, scripts/build-control-model-priorities.js
- .github/workflows/research-validation.yml — UTC 35 7 * * 1 → scripts/benchmark-relative-growth.js, scripts/market-history/relative-growth.js, scripts/market-history/premium-validation.js, scripts/market-history/premium-calibration.js, scripts/benchmark-separated-trade-pricing.js, scripts/check-research-report.js
- .github/workflows/update-data.yml — UTC 0 7 * * * → scripts/fetch-ktc.js, scripts/fetch-roster-audit.mjs, scripts/build-slim-data.js, scripts/snapshot-value-history.js, scripts/archive-recorded-market.js, scripts/fetch-projections.js, scripts/fetch-dynasty-daddy.js, scripts/fetch-ktc-trades.js, scripts/slim-ktc-trades.js, scripts/snapshot-market.js, scripts/snapshot-injuries.js, scripts/build-weekly-stats.js, scripts/fetch-injury-details.js, scripts/fetch-player-history.js, scripts/build-grade-values.js, scripts/build-peer-baseline.js
- .github/workflows/valuation-tournament.yml — event/manual; see on block → scripts/benchmark-valuation-tournament.js, scripts/check-valuation-tournament.js, scripts/market-history/valuation-tournament.js
- activity.html → vault-core.js, vault-nav.js, activity-model.js, activity.js
- app.html → vault-core.js, vault-nav.js, market-data.js, player-card.js
- compare.html → vault-core.js, vault-contracts.js, strategy-core.js, strategy-evidence-ui.js, vault-nav.js, market-data.js, player-card.js, stat-catalog.js
- draft.html → vault-core.js, vault-contracts.js, vault-nav.js, dynasty-intelligence.js, strategy-core.js, strategy-evidence-ui.js, draft-rules.js, draft-center.js
- grade.html → vault-core.js, package-pricing.js, vault-nav.js, market-data.js
- how_we_grade.html → vault-core.js, vault-nav.js
- index.html → vault-core.js, vault-analytics.js
- league_history.html → vault-core.js, vault-nav.js, market-data.js, player-card.js
- managers.html → vault-core.js, vault-contracts.js, league-intelligence.js, vault-nav.js, market-data.js, player-card.js, trade-evidence.js, manager-audit.js, trade-outcomes.js, dynasty-intelligence.js, strategy-core.js, strategy-evidence-ui.js
- market.html → vault-core.js, vault-contracts.js, strategy-core.js, strategy-evidence-ui.js, vault-nav.js, vault-public-data.js, market-data.js, player-card.js
- offline.html → no external script tag
- patch_notes.html → vault-core.js, vault-nav.js
- player_rankings.html → vault-core.js, vault-contracts.js, strategy-core.js, strategy-evidence-ui.js, vault-nav.js, market-data.js, player-card.js
- playoffs.html → vault-core.js, vault-nav.js, market-data.js, player-card.js
- proof.html → vault-core.js, vault-nav.js
- status.html → vault-core.js, vault-nav.js, vault-performance.js, vault-public-data.js
- team-analyzer.html → vault-core.js, vault-contracts.js, roster-plan.js, dynasty-intelligence.js, strategy-core.js, league-intelligence.js, vault-nav.js, season-report.js, market-data.js, player-card.js, timeline.js, strategy-evidence-ui.js
- today.html → vault-core.js, vault-contracts.js, strategy-core.js, strategy-evidence-ui.js, activity-model.js, league-intelligence.js, vault-nav.js, market-data.js, player-card.js
- trade.html → vault-core.js, vault-contracts.js, trade-context.js, strategy-core.js, strategy-optimizer.js, strategy-engine.js, vault-public-data.js, vault-comparable-evidence.js, vault-package-evidence.js, trade-archive-client.js, calculator-research.js, vault-performance.js, package-pricing.js, roster-plan.js, league-intelligence.js, vault-nav.js, trade-policy.js, trade-price-audit-ui.js, team-impact.js, trade-stress.js, share-image.js, negotiation.js, market-data.js, player-card.js, market.js, dynasty-intelligence.js, coach.js, strategy-evidence-ui.js, strategy-ui.js
- trade_database.html → vault-core.js, package-pricing.js, vault-nav.js, vault-public-data.js, market-data.js, player-card.js
- trade_grades.html → vault-core.js, vault-contracts.js, package-pricing.js, vault-nav.js, market-data.js, player-card.js, season-report.js, trade-evidence.js, manager-audit.js, trade-outcomes.js, dynasty-intelligence.js
- trade_lab.html → vault-core.js, vault-nav.js, vault-public-data.js, vault-comparable-evidence.js, market-data.js, player-card.js
- weekly_recap.html → vault-core.js, vault-nav.js, market-data.js, player-card.js, share-image.js, season-report.js

### pr90

- .github/workflows/check-site.yml — event/manual; see on block → scripts/check-core-loads.js, scripts/check-math.js, scripts/check-foundation-contracts.js, scripts/check-foundation-parity.js, scripts/check-foundation-property.js, scripts/check-foundation-research.js, scripts/check-foundation-441.js, scripts/check-strategy-engine.js, scripts/check-vault45-validation.js, scripts/check-vault451-strategy.js, scripts/audit-vault46-architecture.js, scripts/audit-vault46-sensitivity.js, scripts/check-vault46-optimizer.js, scripts/check-vault46-consolidation.cjs, scripts/check-vault46-lifecycle-ui.js, scripts/check-vault46-guardrails.js, scripts/check-production-resilience-441.js, scripts/check-workflow-security-441.js, scripts/check-performance-budget-441.js, scripts/check-provisional-pnd.js, scripts/check-historical-strategy.cjs, scripts/check-competitive-intelligence.cjs, scripts/check-decision-consistency.js, scripts/check-trade-outcomes.js, scripts/check-mixed-package-timing.js, scripts/check-gold-benchmark-timing.js, scripts/check-dynasty-intelligence.js, scripts/check-asset-lifecycle.js, scripts/check-franchise-identity.cjs, scripts/check-sitewide-grading.cjs, scripts/check-coach-reality.cjs, scripts/check-coach-discover.cjs, scripts/check-phase-eleven.cjs, scripts/check-intelligence-integration.cjs, scripts/check-relative-growth.js, scripts/check-prospective-prices.js, scripts/check-valuation-tournament.js, scripts/check-package-tournament.js, scripts/check-confidence-shadow.js, scripts/check-manager-negotiation-evidence.cjs, scripts/check-simple-dashboard.cjs, scripts/check-audit-regressions.js, scripts/check-calculator-deep.js, scripts/check-leaguewide-parity.js, scripts/check-history-roster-evidence.js, scripts/check-historical-price-panel.cjs, scripts/check-league-history.js, scripts/check-manager-record-parity.js, scripts/check-trade-evidence.js, scripts/check-html-scripts.js, scripts/check-sitewide-quality.js, scripts/check-draft-activity.js, scripts/stamp-assets.js, scripts/check-daily-history-recovery.cjs, scripts/check-product-audit.cjs, scripts/check-phase-two.cjs, scripts/check-phase-three.cjs, scripts/check-phase-four.cjs, scripts/check-grade-publication.cjs, scripts/check-season-integrity.cjs, scripts/check-phase-six.cjs, scripts/check-phase-seven.cjs, scripts/check-phase-nine.cjs, scripts/check-phase-nine-grades.cjs, scripts/check-phase-ten.cjs, scripts/check-nested-odds.cjs, scripts/check-crawl-guard.cjs, scripts/check-archive-release.cjs, scripts/check-published-routing.cjs, scripts/check-ktc-refresh.js, scripts/check-unified-sleeper.js, scripts/check-sleeper-paced-reader.cjs, scripts/check-site-assets.js, scripts/check-summarizer-sharding.js, scripts/check-trade-lab-current.js, scripts/check-league-intelligence.js, scripts/check-vault50-recommendations.js, scripts/check-vault50-pareto.js, scripts/check-vault50-objectives.js, scripts/audit-vault50-robustness.js, scripts/audit-vault50-policy.js, scripts/audit-vault50-decision-methods.js, scripts/audit-vault50-shapley-nine.js, scripts/check-vault50-player-analytics.js, scripts/check-vault50-roster-analytics.js, scripts/check-vault50-trade-analytics.js, scripts/check-vault50-competitive-impact.js, scripts/check-vault50-lifecycle-universal.js, scripts/check-vault50-manager-effectiveness.js, scripts/check-vault50-draft-league.js, scripts/check-vault50-parity.js, scripts/check-vault50-transition-workspace.js, scripts/check-vault50-probability-audit.js, scripts/check-vault50-research-guardrails.js, scripts/check-vault50-accessibility.js, scripts/check-vault50-cache-resilience.js, scripts/audit-vault50-data-architecture.js, scripts/build-vault50-registry.js
- activity.html → vault-core.js, vault-nav.js, activity-model.js, activity.js
- app.html → vault-core.js, vault-nav.js, market-data.js, player-card.js
- compare.html → vault-core.js, vault-contracts.js, strategy-core.js, strategy-evidence-ui.js, vault-nav.js, market-data.js, player-card.js, stat-catalog.js
- draft.html → vault-core.js, vault-contracts.js, vault-nav.js, dynasty-intelligence.js, league-intelligence.js, strategy-core.js, strategy-evidence-ui.js, draft-rules.js, draft-center.js
- grade.html → vault-core.js, package-pricing.js, vault-nav.js, market-data.js
- how_we_grade.html → vault-core.js, vault-nav.js
- index.html → vault-core.js, vault-analytics.js
- league_history.html → vault-core.js, vault-nav.js, market-data.js, player-card.js
- managers.html → vault-core.js, vault-contracts.js, league-intelligence.js, vault-nav.js, market-data.js, player-card.js, trade-evidence.js, manager-audit.js, trade-outcomes.js, dynasty-intelligence.js, strategy-core.js, strategy-evidence-ui.js
- market.html → vault-core.js, vault-contracts.js, strategy-core.js, strategy-evidence-ui.js, vault-nav.js, vault-public-data.js, market-data.js, player-card.js
- patch_notes.html → vault-core.js, vault-nav.js
- player_rankings.html → vault-core.js, vault-contracts.js, strategy-core.js, strategy-evidence-ui.js, vault-nav.js, market-data.js, player-card.js
- playoffs.html → vault-core.js, vault-nav.js, market-data.js, player-card.js
- proof.html → vault-core.js, vault-nav.js
- status.html → vault-core.js, vault-nav.js, vault-performance.js, vault-public-data.js
- team-analyzer.html → vault-core.js, vault-contracts.js, roster-plan.js, dynasty-intelligence.js, strategy-core.js, league-intelligence.js, vault-nav.js, season-report.js, market-data.js, player-card.js, timeline.js, strategy-evidence-ui.js
- today.html → vault-core.js, vault-contracts.js, roster-plan.js, strategy-core.js, strategy-evidence-ui.js, activity-model.js, league-intelligence.js, vault-nav.js, market-data.js, player-card.js
- trade.html → vault-core.js, vault-contracts.js, trade-context.js, strategy-core.js, strategy-optimizer.js, strategy-engine.js, vault-public-data.js, vault-comparable-evidence.js, vault-package-evidence.js, trade-archive-client.js, calculator-research.js, vault-performance.js, package-pricing.js, roster-plan.js, league-intelligence.js, vault-nav.js, trade-policy.js, trade-price-audit-ui.js, team-impact.js, trade-stress.js, share-image.js, negotiation.js, market-data.js, player-card.js, market.js, dynasty-intelligence.js, coach.js, strategy-evidence-ui.js, strategy-ui.js
- trade_database.html → vault-core.js, package-pricing.js, vault-nav.js, vault-public-data.js, market-data.js, player-card.js
- trade_grades.html → vault-core.js, vault-contracts.js, package-pricing.js, vault-nav.js, market-data.js, player-card.js, season-report.js, trade-evidence.js, manager-audit.js, trade-outcomes.js, dynasty-intelligence.js
- trade_lab.html → vault-core.js, vault-nav.js, vault-public-data.js, vault-comparable-evidence.js, market-data.js, player-card.js
- transition.html → vault-core.js, vault-contracts.js, strategy-core.js, strategy-optimizer.js, strategy-engine.js, vault-nav.js, commissioner-transition.js
- weekly_recap.html → vault-core.js, vault-nav.js, market-data.js, player-card.js, share-image.js, season-report.js

### values

- .github/workflows/calculator-archive.yml — UTC 37 10 * * * → scripts/calculator-archive.cjs
- .github/workflows/inseason.yml — UTC 30 10 * * * → src/inseason.js, scripts/check-observations.cjs, scripts/check-replay-contract.cjs, scripts/vault-control-strategy-audit.cjs, scripts/vault-coach-ranking-validation.cjs
- .github/workflows/nightly.yml — UTC 0 11 * * * → src/nightly.js, scripts/lib-market.js, scripts/check-phase3.cjs, scripts/check-nightly-shards.cjs, scripts/check-observations.cjs, scripts/verify-nightly.cjs
- .github/workflows/pnd-coverage.yml — event/manual; see on block → scripts/check-calibrate-pnd.js, scripts/research-price-need-duration.js
- .github/workflows/strategy-validation.yml — UTC 0 15 * * 2 → src/inseason.js, src/strategy-validation.js, scripts/check-phase7.cjs, scripts/strategy-health.cjs

## Producers, storage and consumers

| Source | Processing and storage | Consumer / interpretation |
|---|---|---|
| KTC and Dynasty Daddy | scripts/fetch-ktc.js, fetch-ktc-trades.js, fetch-dynasty-daddy.js → data/ktc-*.json and data/dynasty-daddy-values.json | market-data.js, vault-core.js, Market, calculator and public player views; external price basis matters. |
| Prior price books, pick sheets and accepted deals | scripts/market-history/ktc-book.js, outcome-values.js, build-comparable-evidence.js → data/market-history/comparables/{season}.json | vault-comparable-evidence.js and public research surfaces. Price availability, maturity and observed outcomes have separate denominators. |
| Sleeper league, rosters, users, picks, matchups, transactions | live public client reads; separate crawl-sleeper-trades.js and pull-league-deltas.js, checkpoints and archive summaries | league context feeds roster plan, coach, simulation, draft order and manager history. Longitudinal analysis requires identities across transfers. |
| Weekly player and team stats, injury and projection feeds | scripts/build-weekly-stats.js, fetch-projections.js, fetch-injury-details.js; data/weekly, data/history and projections.json | player history, availability, expected lineup production and strategy. A missing week can change both sample size and replacement value. |
| Grade premiums | scripts/build-grade-values.js runs market-data.js and vault-core.js in a Node VM, reads checked-in comp and price files, publishes grade-values and history | Same implementation reaches public UI and batch summaries. A shared answer can pass a parity check with the same error on both sides. |
| Checked-in public market-history files | worker/public-data/index.mjs permits a bounded set of Pages-origin paths; vault-public-data.js labels network/device fallback and validates content | Status, history and public evidence. Main and candidate matched all nine public manifest pointers in the sampled revisions. |
| Calculator consent / matcher | worker/calculator-research and historical-registry SQL define storage; research-matcher and calculator-archive read/write through explicit Worker boundaries | Separate from public market fixtures. Deployed binding identity and row counts unavailable to this audit. |
| Vault Values nightly | companion workflow checks out site and Values, loads market inputs and runs src/nightly.js, verifies then saves selected out/ series | Historical research/alternate values; explicit promotion decision required by repository methodology. |

## Overlap and prospective orphan review

trade_grades.html:109 guards Vault.todayGrade with completePrices. vault-core.js:8140 falls back to the original percentage when todayGrade returns null while counting today buckets. Verify the provenance label on each manager surface. The contexts can legitimately differ.

The two repositories carry their own consumer and validation code. Within Vault, scripts/lib-market.js and scripts/build-grade-values.js each construct a browser VM. The latter also injects market-data.js. Test both loader boundaries when a shared engine acquires a new dependency.

A file with no literal caller in the register can still be loaded via a Worker binding, service-worker registration, workflow shell expression, manual research command or dynamic import. No file was certified removable. Historical handoffs and pinned 4.6 tests remain evidence for their recorded revisions.

## External host references

Literal DNS names in executable source or workflow configuration. Examples locate the reference. A reference can implement a fallback, citation or test fixture. Effective production usage must be confirmed separately.

| Repository / revision | Host | Example source |
|---|---|---|
| Vault main | api.dynasty-daddy.com | scripts/fetch-dynasty-daddy.js |
| Vault main | api.github.com | status.html |
| Vault main | api.sleeper.app | activity.js, app.html, draft-center.js |
| Vault main | api.sleeper.com | scripts/build-weekly-stats.js |
| Vault main | challenges.cloudflare.com | calculator-research.js, worker/calculator-research/index.mjs |
| Vault main | dash.cloudflare.com | status.html, worker/calculator-research/setup.ps1 |
| Vault main | dynasty-daddy.com | scripts/fetch-dynasty-daddy.js, trade.html, vault-core.js |
| Vault main | example.invalid | scripts/check-sleeper-paced-reader.cjs |
| Vault main | fonts.googleapis.com | activity.html, app.html, compare.html |
| Vault main | fonts.gstatic.com | player_rankings.html |
| Vault main | github.com | scripts/fetch-nfl-draft-years.js, scripts/run-private-strategy-audit.ps1, status.html |
| Vault main | jacobpalmer60-coder.github.io | activity.html, app.html, compare.html |
| Vault main | keeptradecut.com | app.html, scripts/crawl-sleeper-trades.js, scripts/fetch-ktc-trades.js |
| Vault main | raw.githubusercontent.com | scripts/fetch-nfl-draft-years.js, worker/control-audit/index.mjs |
| Vault main | registry.npmjs.org | scripts/check-workflow-security-441.js |
| Vault main | rosteraudit.com | scripts/fetch-roster-audit.mjs, trade.html, vault-core.js |
| Vault main | site.api.espn.com | scripts/fetch-injury-details.js |
| Vault main | sleeper.com | app.html |
| Vault main | sleepercdn.com | compare.html, player-card.js, playoffs.html |
| Vault main | sports.core.api.espn.com | scripts/fetch-injury-details.js |
| Vault main | static.cloudflareinsights.com | vault-analytics.js, vault-nav.js |
| Vault main | token.actions.githubusercontent.com | worker/calculator-archive/index.mjs, worker/historical-registry/index.mjs |
| Vault main | vault-calculator-research.jacob-palmer60.workers.dev | calculator-research.js, status.html, worker/calculator-research/setup.ps1 |
| Vault main | vault-control-audit.jacob-palmer60.workers.dev | status.html |
| Vault main | vault-historical-registry.jacob-palmer60.workers.dev | scripts/historical-registry-sync.cjs |
| Vault main | vault-public-data.jacob-palmer60.workers.dev | vault-public-data.js |
| Vault main | vault-roster-audit.jacob-palmer60.workers.dev | trade.html, vault-core.js |
| Vault main | vault.test | scripts/check-production-resilience-441.js |
| Vault main | www.w3.org | app.html, player-card.js, scripts/check-workflow-security-441.js |
| PR 90 | api.github.com | status.html |
| PR 90 | api.sleeper.app | app.html, draft-center.js, index.html |
| PR 90 | dash.cloudflare.com | status.html |
| PR 90 | dynasty-daddy.com | trade.html |
| PR 90 | fonts.googleapis.com | activity.html, app.html, compare.html |
| PR 90 | fonts.gstatic.com | player_rankings.html |
| PR 90 | github.com | status.html, trade_database.html, trade_lab.html |
| PR 90 | jacobpalmer60-coder.github.io | activity.html, app.html, compare.html |
| PR 90 | keeptradecut.com | app.html, trade.html |
| PR 90 | rosteraudit.com | trade.html |
| PR 90 | sleeper.com | app.html |
| PR 90 | sleepercdn.com | compare.html, player-card.js, playoffs.html |
| PR 90 | static.cloudflareinsights.com | vault-nav.js |
| PR 90 | vault-calculator-research.jacob-palmer60.workers.dev | status.html |
| PR 90 | vault-control-audit.jacob-palmer60.workers.dev | status.html |
| PR 90 | vault-public-data.jacob-palmer60.workers.dev | vault-public-data.js |
| PR 90 | vault-roster-audit.jacob-palmer60.workers.dev | trade.html |
| PR 90 | www.w3.org | app.html, player-card.js |
| Vault Values | api.github.com | scripts/vault-import-league-pulls.cjs, scripts/vault-stage-market.ps1, scripts/vault-sync-market.ps1 |
| Vault Values | api.sleeper.app | src/inseason.js, src/pull-leagues.js |
| Vault Values | github.com | scripts/vault-import-league-pulls.cjs |
| Vault Values | raw.githubusercontent.com | src/nightly.js |
| Vault Values | vault-calculator-archive.jacob-palmer60.workers.dev | scripts/calculator-archive.cjs |
