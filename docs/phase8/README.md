# Phase 8 · Vault navigation and dashboard

Baseline 9852f696 includes the [Phase 7 release receipts](../phase7/README.md). This release changes the application only. It uses the existing static Pages build, classic scripts and real document links. No changes to vaultvalues, ingestion, grading weights, projections, research promotion, analytics or paid services.

## Inventory and decisions

| Area | Existing entry points | Result and reason |
| --- | --- | --- |
| Home | today, weekly_recap | Today remains the personalized landing document. Weekly recap moves from League into Home. The dashboard shows three recent completed transactions, with links to available trade grades and the full activity log. Partial weeks are flagged. Roster needs, recommendations, visit changes and partner discovery stay on Home. |
| League | app, team-analyzer | Rankings and team profile share Teams. The profile retains roster plans, season report and trade results. The mobile cards, table and layout preference remain intact. |
| League | managers, activity, trade_grades | Manager outcomes and strategy move from Trade. Activity and Trade Grades share Transactions. The former includes non-trades and unpriced events. The latter provides historical grades, outcomes and lineage. |
| League | playoffs, league_history, draft | Seasons connects playoff scenarios and historical records. Draft remains distinct for capital, order and selection history. |
| Trade | trade, coach.js, negotiation.js | Calculator opens first. Coach discovers players and constructs offers. Two-sided offers expose negotiation in the builder. Keep the manager evidence, simulated replies, editable counters and revision state. There was no standalone negotiation document to retire. |
| Market | market, player_rankings, compare | Players groups profile history, rankings and side-by-side comparisons. League-adjusted rankings and multiple player series have distinct inputs. |
| Market | trade_database, trade_lab | The archive and Trade Lab move alongside player research. Individual comparable exchanges, archive filters and aggregate market coverage answer different questions. |
| More | status, patch_notes, how_we_grade, proof, offline | Health and patch notes share Control Center. Methodology and validation share How we grade. Settings opens existing density and sidebar preferences. Offline access links to local public summaries and retains a self-contained fallback. Shell cache v4 refreshes that document. |
| Public | index, grade | League selection and the no-league calculator retain their independent entry paths. |

No page was deleted or newly redirected. All 23 HTML files retain their addresses. The 20 shared navigation pages use ordinary browser history and load their specialized code on entry. Existing onboarding return links, shared offer exceptions, query strings and historical anchors stay in place. Local links carry league context and selected team or player where supported. No page-wide transfer of offer parameters. Do not count the 20 documents as 20 independent full journey tests.

## Engineering and measurement

* Replaced two competing navigation groupings with one category map feeding primary links, sidebar, More, search and local views. Kept a separate route allowlist for gating and safe prefetch. Removed obsolete labels, special Trade navigation and the optional document transition that produced invalid-state errors on rapid Back and reload. Kept navigation loading feedback.
* Removed one duplicate partner list and its offer URL builder. The radar retains positive-fit offers and reasons. The roster panel keeps weaknesses. One ranked list feeds recommendations and radar, down from three calls to the same calculation. No independent pricing or outcome formula was removed. No dependency removal was justified by the route review.
* Reused the direction model's existing transaction weeks and the Activity normalizer. Zero extra Sleeper requests for the feed. Changes use the existing format-specific value history only on expansion, with retry on failure. Full player cards still request their own data on demand.
* Signed-in primary slots remain 5 → 5. Directory destinations remain 12 → 12, with revised groupings and search aliases. The fifth slot now reads More. On mobile, from Home, weekly recap takes 1 tap instead of 3 via League and League Performance. Trade Database takes 2 via Market instead of 2 via Trade. A listed recent trade takes 1 tap to its grade instead of entering Grades and finding the trade. Review my roster and Find a trade remain 1 tap. Weekly movement costs one expansion.
* Cold Home file accounting at 9852f696 versus this release, counting HTML, linked local CSS and JS, and the successful standard Superflex history response. 9 → 9 resources, 3,256,008 → 872,740 uncompressed bytes. One 2,388,376-byte history request is deferred and one 4,975-byte activity script added. These are repository file sizes, excluding fonts, images, variable API responses, cache behavior and transport compression. No latency or usage inference.
* Market prices, historical pricing, manager outcomes, lineup estimates and simulated negotiation responses retain their separate evidence models. No bulk league collection was used.

## Validation

All shell steps from check-site.yml passed locally, including site asset links, calculation, manager, grade, historical parity, archive, market and syntax checks. Chromium passed at 320, 390, 768 and 1280 CSS pixels. The new isolated shell checks cover all 20 destinations at each width, URL preservation, active category and overflow, plus Market → Compare and Activity → Grades with reload and Back. Dashboard fixtures check partial activity, trade anchors, one partner calculation, lazy history failure and settings focus. Existing tests cover onboarding, draft, transactions, keyboard manager disclosures and grades. Separate Chromium tests passed for diagnostics, archive recovery and calculator isolation. These use deterministic data and viewport emulation. Physical devices and private live leagues were not exercised.

A release check found an obsolete hardcoded asset version in the dashboard's league power-shift history. The follow-up reads the version from the actual core script and tests that a complete four-team fixture stores that version. The same-season, same-roster and same-engine guards still apply. Incomplete data still cannot create a baseline.

[Site CI for 55112628](https://github.com/jacobpalmer60-coder/vault/actions/runs/50453468434) passed. The scheduled Control Center metadata commit superseded its Pages job. See the [release workflow history](https://github.com/jacobpalmer60-coder/vault/actions) for the final deployment and public browser verification.
