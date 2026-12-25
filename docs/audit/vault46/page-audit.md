# Vault 4.6 page audit and product consolidation

Date: 2026-12-25. Scope: all 23 public HTML pages. Full structured record: `page-audit.json`.

## Strategy payload after the 4.6 split

| Route group | Pages | Loads | Never loads |
| --- | ---: | --- | --- |
| Evidence-only | 7 (`compare`, `draft`, `managers`, `market`, `player_rankings`, `team-analyzer`, `today`) | `strategy-core.js`, `strategy-evidence-ui.js` | optimizer, partner search, scenario workspace, transitions, Trade Lab UI |
| Trading journey hub | 1 (`trade.html`) | `trade-context.js`, core + optimizer + facade, evidence UI, Trade Lab UI | — |
| No strategy modules | 15 | page-specific scripts only | any strategy module |

Evidence-only payload is about 34.6 KB gzip (down from about 91.7 KB gzip before 4.6, a 62% reduction) and no optimizer work is initialized. `trade.html` remains the only route that loads the optimizer/scenario/transition modules.

## Pages

| Page | Primary purpose | Overlap | 4.6 decision |
| --- | --- | --- | --- |
| activity.html | Chronological league transactions | trade_database, weekly_recap, managers | Retained (event timeline) |
| app.html | League overview and team rankings | team-analyzer, today, playoffs | Retained (league entry) |
| compare.html | Compare players side by side | player_rankings, market | Evidence-only split; shared evidence line |
| draft.html | Draft order, picks, draft intelligence | team-analyzer, trade, trade_grades | Evidence-only split; details collapsed |
| grade.html | Free no-league trade grader | trade, trade_grades | Retained as low-friction entry |
| how_we_grade.html | Grading methodology | proof | Retained (static) |
| index.html | Landing | — | Retained (static) |
| league_history.html | Champions, records, head-to-head | app, playoffs, weekly_recap | Retained (historical record) |
| managers.html | Manager behavior and effectiveness | trade_grades, trade_database | Evidence-only split; lifecycle lazy |
| market.html | Observed trade prices vs KTC | player_rankings, compare, trade_database | Evidence-only split; player-card details |
| offline.html | Offline fallback | — | Retained (static) |
| patch_notes.html | Release history | — | Retained (static) |
| player_rankings.html | League-scored player rankings | market, compare, team-analyzer | Evidence-only split; evidence in player card |
| playoffs.html | Playoff odds and weekly games | app, league_history, weekly_recap | Retained (odds model) |
| proof.html | Pricing evidence and limitations | how_we_grade, trade_lab | Retained (evidence hub) |
| status.html | Data freshness/control center | — | Retained (status) |
| team-analyzer.html | One team in depth | today, app, trade, draft | Evidence-only split; assessment footer; deep dive to trade |
| today.html | Daily team dashboard | team-analyzer, playoffs | Evidence-only split; compact strategy glance |
| **trade.html** | **Calculator + Coach + Strategy Lab journey hub** | grade, trade_grades, team-analyzer, trade_database | **Consolidated in 4.6: shared journey context, context bar, jumps, Clear context; advanced/scenario/method areas progressively disclosed** |
| trade_database.html | Searchable completed-trade archive | trade_lab, market, activity | Retained (search archive); merge deferred |
| trade_grades.html | Trade-date grades for league trades | trade, managers, activity, grade | Retained (completed-trade grading) |
| trade_lab.html | Archival trade research findings | trade_database, market, proof | Retained (research; distinct from Strategy Lab optimizer) |
| weekly_recap.html | One-week league digest | activity, playoffs, league_history | Retained (weekly digest) |

## Consolidation added in 4.6

- **One shared trading journey context** (`trade-context.js`): per-league versioned context for selected team, objective, partner roster id, canonical `player:`/`pick:` asset keys and scenario label. `localStorage` with `sessionStorage` mirror/fallback; corrupt or unavailable storage falls back safely; unknown or malformed keys are dropped, never invented. URL query keys are namespaced `vctx_*` so existing share parameters (`a`, `b`, `give_a`, `give_b`, `by`, `coach`, `coach_for`, `with`, `player`) continue to work.
- **trade.html context bar** (`data-trade-context`): compact, wrapping bar showing team, objective, partner, sent/received asset counts and optional scenario label, with Calculator / Coach / Strategy Lab jump buttons and Clear context (`data-context-clear`). Hidden until the workspace is open; responsive down to 320px; keyboard-accessible native buttons.
- **Calculator ↔ Strategy Lab**: Calculator team/partner/selection changes update the shared context. Strategy Lab persists objective, partner, scenario-builder assets, loaded candidate and saved/loaded scenario label. On load, strategy objective/partner/selections are restored when the ids/assets exist on the current rosters; Calculator restores partner/assets from context only when no explicit shared trade URL is present. Calculator partner changes sync into Strategy Lab without disturbing saved scenario steps.
- **Coach**: reads the preserved partner/assets when no explicit URL override (`coach_for`, `with`, `player`) exists, resumes that trade or partner in the Coach work view when valid, and updates context when the Coach work trade changes or loads into the builder. Coach's independent grading logic and verdicts are not changed, and the provisional Strategy Lab objective is preserved/displayed in the bar rather than injected into Coach pricing.
- **Evidence-only pages**: player/team/manager/draft evidence helpers are shared from `strategy-evidence-ui.js`; evidence pages no longer initialize the optimizer or Trade Lab UI.

## Retained and deferred

- No verified page, evidence table or research receipt was deleted. Overlapping pages answer different questions (for example, Trade Lab research vs Strategy Lab hypothetical optimizer; Trade Database search vs Trade Grades completed-trade grading).
- Deferred: merging Trade Lab research and Trade Database into one route; consolidating repeated market/player fetches across `market-data.js`, `player-card.js` and `vault-public-data.js`; translating the provisional Strategy Lab objective into Coach's separate verdict model.
