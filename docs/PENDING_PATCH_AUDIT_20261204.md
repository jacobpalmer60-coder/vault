# Vault pending-patch audit — 2026-12-04

Scope: GitHub website repository at main `fecb0dc76222a192a0040413e2ae91a18b328b13`, before this release branch. 72 remote branches including main; 71 development branches. All 59 branches with merged pull requests match the recorded merged PR head exactly. Eight branches have nine open PRs (63 and 64 share a branch); four branches have no PR. This is a remote inventory, not a scan of uncommitted files or local-only branches on the owner's PC. A merged head is evidence of integration, not proof every feature remained unchanged or is deployed.

| Branch / PR | Audit disposition |
| --- | --- |
| app-first-workspace-20261203 / #61 | Recovered navigation, league cards/table toggle, dashboard actions. Three source files were identical to their merge base on main after cache-token normalization; recover design and retain current dependency tokens. |
| desktop-front-office-20261203 / #63, #64 | Reuse sidebar and inspector patterns on current code. Prior CI failed; do not merge whole branch. Six-dimensional new scouting and revised attribution still require independent regression; existing observed evidence remains. |
| trade-detail-repair-20261203 / #62 | Restore team trade-results tab using current fetchAndGradeAllTrades and manager portfolios. Price-independent outcome records, shared league-wide attribution and verified archive recovery are not in current core; keep isolated for validation. |
| vault-player-market-chart-enhancements-20261125 / #35 | Outstanding player-card/profile/watchlist/chart work; rebase and test separately; not in this release. |
| vault-consolidation-disagreement-20261126 / #39 | Superseded in objective by merged #65 and #66; retain new shared bounded price and warning; old branch not merged. |
| vault-contextual-package-pricing-20261126 / #40 | Older comparable-package analysis and Coach guard; no wholesale merge. Current package evidence exists; need per-feature parity audit before selecting any missing pieces. |
| package-production-20261126 / #41 | Superseded pricing proposal (power-2 vs current bounded VBA). Hold. |
| vba-strategic-integration-20261128 / #42 | Superseded by subsequent live pricing and contextual decisions (#46, #59, #66). Hold old formula. |
| dynamic-trade-grade-research-20261128 | Research-only methods/calibration, no PR; not a production change. Keep for comparison; expanded private research underway. |
| full-league-context-backfill-20261128 | Older crawler proposal; current collector has later targeted recovery. Do not replace current rate limit, encrypted recovery or checkpoint logic. Need parity audit before resurrecting any endpoint repair. |
| historical-standings-v5 | Unmerged V6–V8 candidate; local combined checks passed previously but full frozen calibration still pending. Keep isolated. |
| fix/trade-calculator-lineup-and-parity-20261117 | Older parity branch, predates merged #6. Confirm remaining unique behavior against current tests before closing; no wholesale merge. |

Release scope: app shell, league layout, dashboard, team results, manager inspector and mobile disclosure stability. No valuation changes, no new outcome model or data ingestion. Pending PRs remain open until intentionally reconciled. Record CI and deployment status separately from branch existence.
