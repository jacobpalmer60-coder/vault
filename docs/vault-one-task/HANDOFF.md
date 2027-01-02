# Vault sitewide phone redesign — handoff

Date: 2027-01-02

- **Branch:** `review/mobile-one-task-per-screen`
- **Starting SHA:** `c0d01859a53890c3cb1972d6d679db94c9080a9f` (production main when the branch started)
- **Scheduled update preserved:** production main advanced to `570be83178ffad36fd524d7555002291c432e327`; the branch was rebased onto it before final validation. Scheduled files changed only under `data/` (projections, injuries, market history).
- **Ending SHA:** the final pushed commit on this branch; the exact SHA is in the delivery message and on PR #93.
- **Push status:** pushed to `origin/review/mobile-one-task-per-screen`; draft PR [#93](https://github.com/jacobpalmer60-coder/vault/pull/93) is open. **Not merged and not deployed.**

## What changed

All phone-only behavior is gated to `@media(max-width:767px)` or phone-only classes. At `>=768px` the production layout, order, sidebar, workspace tabs and workflows are preserved. All 26 public routes keep their existing URLs, query parameters, deep links and Tools reachability.

- **League (`today.html`):** selected team, record, roster value, readable inline chart (Full season with Recent 6 option), then exactly four buttons: Team Overview, Managers, Standings, Draft (highlighted when upcoming). Old dashboard tabs, Trade Desk, roster analysis, opportunity radar and duplicate links are removed from the phone landing; their useful content stays on its own routes or desktop.
- **Scoring labels verified separately (live League of Gold, 2027-01-02):** 2,408 points labeled **172.0 PPG · 14 regular weeks (W1–W14)** = 2,408 ÷ 14. It does **not** divide by 28 head-to-head + median decisions. The chart uses **17 scored weeks (W1–W17)**, season average **164.2**, and excludes Week 18 (no scores). Recent 6 is W12–W17. No pricing, projections, grading weights or Vault Values changed; this is a label/denominator/window correction with a regression check.
- **Trade:** `trade_home.html` opens the chooser (Build a trade, Trade Grades, Trade History, Trade Lineage) with Coach and Strategy Lab secondary. Calculator opens on the empty offer with actions; adding assets opens a focused per-team picker that preserves search, filters and pinned selections. Result stays beside the offer, Why this grade? stays next to it; on phones the Even It Out adjustment sits below the result so the offer, Overall result and Why this grade? fit in the first screen after Back. Strategy Lab is also reachable as a focused phone view (`trade.html#strategy-lab`) with Back; the inline desktop optimizer is unchanged at 1280. Trade Grades/History open to search/filter and a compact list with one plain-English takeaway per trade; full weekly results, price history and calculations are named detail tabs. Rice acquisition → next trade → Back still passes.
- **Managers:** selected manager summary and inline chart when available, then Trades / Results / Roster / Evidence destinations. Evidence is a focused view with Back; trades keep Sent / Received together with View trade and Follow assets.
- **Players:** one searchable/filterable list; profile opens as a summary with paths to Stats, Market information and Asset history; Rankings and Compare stay reachable; Back restores search, filters, selected player and list position.
- **Market:** lookup first, then **Choose a market view** (Value history, Movers, Comparable trades), then Your market overview. Movers, Value history and Comparable trades are focused views; selected asset carries between views; Market overview (all players), By position and Picks remain reachable through More. Chips meet 44px target size.
- **All other routes:** compact overview + named focused views with Back, or left simple where the page is already one task. Full inventory and destination mapping: [ROUTE_INVENTORY.md](ROUTE_INVENTORY.md).

## All-route map

| Route | Opens first on phone | Secondary information / where it moved |
| --- | --- | --- |
| `today.html` | Team, record, roster value, scoring tiles, inline season chart, 4 buttons | Old dashboard/trade/roster reports removed from phone landing; Team Overview, Managers, Standings, Draft open from their buttons; desktop keeps production order |
| `trade_home.html` | Trade chooser: Build a trade, Trade Grades, Trade History, Trade Lineage | Saved-offer resume; Coach and Strategy Lab secondary tools; Trade Database in Tools |
| `trade.html` | Offer + result landing with Add your assets / Choose partner | Focused roster picker (`#add-a`/`#add-b`), Strategy Lab focused view (`#strategy-lab`), evidence/plans detail views; desktop keeps full calculator |
| `trade_grades.html` | Search/filter + compact list with one takeaway per trade | Focused trade detail tabs: Overview, See price history, See weekly results, See full calculation; Evidence focused view; Lineage has its own nav destination and asset Back behavior |
| `trade_database.html` | Search/filter + compact trade list | Long results/details stay in the list or named focused sections |
| `trade_lab.html` | Summary + named research destinations | Long tables stay in named focused sections with Back |
| `players.html` | Searchable/filterable list | Player profile summary → Stats, Market information, Asset history; Rankings/Compare links preserved |
| `market.html` | Lookup + Choose a market view + Your market overview | Movers, Value history and Comparable trades focused views; Market overview, Highs & lows, By position, Picks via More chooser |
| `managers.html` | Selected manager summary + inline chart + Trades/Results/Roster/Evidence | Evidence and full reports in focused view; trades show Sent/Received with View trade and Follow assets |
| `app.html` | Top of standings + table | Focused standings rows/detail; full table scrolls inside the standings destination |
| `team-analyzer.html` | Team summary + named destinations | Tabs/sections (overview detail, trades, picks/capital, roster) open as focused views with Back |
| `draft.html` | Draft summary + named destinations | Order, team capital, picks, Draft intelligence, Rookie lifecycle, Commissioner rules, Format & evidence focused views with Back. Format & evidence opened before load now renders rookie evidence after load |
| `activity.html` | Season activity summary + filters | Long transaction timeline scrolls/paginates in place |
| `playoffs.html` | Standings/scenarios summary + compact race | Scenario/chart/evidence detail in named focused views |
| `weekly_recap.html` | Weekly summary + compact sections | Full recap sections in focused views/accordions |
| `league_history.html` | Compact season overview | Long tables/charts in named views |
| `transition.html` | Short intro + step/task chooser | Long checklists/report in focused views; Back preserves state |
| `player_rankings.html` | Search/filter + compact ranking list | Expanded columns/notes per row or focused view; Back preserves filters/sort |
| `compare.html` | Search/select players + compact comparison | Full metric table/evidence in named focused section |
| `status.html` | Status summary + short health overview | Diagnostics panels in focused views; admin/research pages still reachable through Tools |
| `how_we_grade.html` | Summary/contents + named sections | Long methodology in focused views |
| `patch_notes.html` | Latest notes + year/month chooser | Long archive in focused views |
| `proof.html` | Compact evidence summary + links | Long evidence tables in named views |
| `grade.html` | Short intro + grader form | Results below/in focused result view |
| `offline.html` | Short offline message + links | Simple page; no additions |
| `index.html` | Welcome + league chooser / primary continue action | Existing public tool links preserved |

## Before / after captures and measurements

Method: Chromium 161.0.8219.4 at 390×844 with the deterministic populated fixture. Both before and after were captured on the **same scheduled fixture data** (record 9-4-1, 6,847 points, 489.0 PPG for the fixture team). Before code = `c0d01859` recaptured with the `570be831` data files; after = this branch. Per-route heights, primary action, first useful answer and taps/scroll are in [ROUTE_INVENTORY.md](ROUTE_INVENTORY.md); raw JSON is in `docs/vault-one-task/` (`before/routes-*.json`, `after/routes-390.json`, `routes-320.json`, `routes-430.json`, `routes-1280.json`, `landing-metrics-chromium.json`). All 26 frozen routes had 0 errors and 0 horizontal overflow at 320/390/430/1280.

Selected 390px results (`scrollHeight / 844`):

| Route | Before | After | What opens first / task steps |
| --- | --- | --- | --- |
| `today.html` (League) | 6011px (7.1×) | 1028px (1.2×) | Team + record + value + scoring + chart; 4 buttons; 0 taps / 0px to answer; chart clear above nav |
| `managers.html` | 10913px (12.9×) | 938px (1.1×) | Manager summary + chart; 0 taps; Evidence is one focused view |
| `trade_home.html` | 1048px (1.2×) | 1048px (1.2×) | 4-card chooser; 0 taps; Coach/Strategy Lab secondary |
| `trade.html` | 6380px (7.6×) | 844px (1.0×) | Offer + actions; 0 taps; picker/result/Back flow |
| `trade_grades.html` | 2443px (2.9×) | 1353px (1.6×) | Search + compact list takeaway; 0 taps / 29px scroll to first list answer |
| `market.html` | 4197px (5.0×) | 1512px (1.8×) | Lookup + Choose a market view; 0 taps; focused views |
| `draft.html` | 4790px (5.7×) | 1102px (1.3×) | Draft summary + destinations; 0 taps |
| `team-analyzer.html` | 5229px (6.2×) | 964px (1.1×) | Team summary + destinations; 0 taps |
| `app.html` | 2758px (3.3×) | 862px (1.0×) | Top of standings; 0 taps |
| `playoffs.html` | 2145px (2.5×) | 844px (1.0×) | Race summary; 0 taps |
| `transition.html` | 4459px (5.3×) | 939px (1.1×) | Step chooser; 0 taps |
| `players.html` | 2756px (3.3×) | 2756px (3.3×) | One list; list itself scrolls; 0 taps to answer |

All 26 routes are measured in `ROUTE_INVENTORY.md`; every route shows its primary action and first useful answer in the first 390px viewport (taps = 0), except the first list row in `trade_grades.html` needing 29px scroll. Full-page after captures for all 26 routes at 390: `docs/vault-one-task/after/`; before: `docs/vault-one-task/before/`. Key flow captures at 320/390/430/1280: `docs/vault-phone/screenshots/`.

Walkthrough flows (Chromium, 390, recorded in `docs/vault-phone/walkthrough-chromium.json` and `live-smoke-chromium.json`):
- **Skattebo offer:** Trade chooser → Build a trade → Choose partner → Add assets opens focused picker → search Skattebo → select → inline result stays between search and pinned selection (0px scroll, in view) → Back and browser Back restore offer + result + “Why this grade?”.
- **Waller labels:** live and fixture detail show takeaway “Skat Pack acquired Darren Waller from Scrooge McDucks for a 2027 4th.”, estimated zero separate from exact zero, “Allocated wins unavailable” separate from “Direct reversal 0.0 · est. Estimated zero”, plus tied/caveat text.
- **Rice:** acquisition → next trade → Back keeps lineage chain and returns to the prior view; Follow assets opens the asset view with Back.
- **Evidence reachability:** Trade detail evidence/plans view, Managers Evidence view, Draft Format & evidence, Market view chooser and Player card paths all open and return.

## Desktop unchanged

- Phone changes are gated to `@media(max-width:767px)` or phone-only classes; `>=768px` keeps production DOM order, sidebar (218px), workspace tabs and workflows.
- `trade_home.html` still redirects to `trade.html` at 1280; inline Strategy Lab optimizer still appears at 1280.
- Verified at 1280 (and 768 where applicable): `check-vault-phone-redesign.cjs` desktop assertions; `check-browser-ui.cjs` at 768/1280; `check-vault451-browser.cjs` at 1280; desktop screenshots `after-desktop-league-1280.png`, `after-desktop-managers-1280.png`, `after-desktop-market-1280.png`.
- Desktop heights are unchanged in route measurements (e.g. `today.html` 3234px, `managers.html` 1769px, `trade.html` 2642px, `market.html` 2980px at 1280).

## Checks run

All commands were run locally on the final code (Chromium env used where needed; `VAULT_WIDTHS=320,390,430,1280` for phone redesign):

- `node scripts/check-core-loads.js` — PASS (vault-core loads).
- `node scripts/check-math.js` — PASS (Math unchanged).
- `node scripts/check-data-integrity.js` — PASS 30/30 after refreshing the checked-in asset-lifecycle research, historical research and data-integrity receipts to match the scheduled main data; no pricing or Vault Values changed.
- `node scripts/check-site-assets.js` — PASS (26 pages, 413 assets/links, script cache keys, data status).
- `node scripts/check-html-scripts.js` — PASS (32 inline blocks across 26 pages).
- `node scripts/check-sitewide-quality.js` — PASS.
- `node scripts/check-sitewide-grading.cjs` — PASS.
- `node scripts/check-draft-activity.js` — PASS.
- `node scripts/check-trade-mobile-tabs.js` — PASS.
- `node scripts/check-trade-walkthrough-audit.js` — PASS.
- `node scripts/check-trade-stress-ui.js` — PASS.
- `node scripts/check-product-audit.cjs` — PASS.
- `node scripts/check-simple-dashboard.cjs` — PASS.
- `node scripts/check-long-session-441.cjs chromium` — PASS (118 interactions, p95 80ms, errors 0).
- `node scripts/check-browser-error-filter.cjs --browser` — PASS (14/14; offline 12/12).
- `node scripts/check-vault-phone-redesign.cjs chromium` at 320/390/430/1280 — PASS all four widths (League, Managers, Trade chooser/calculator/picker/Back, Grades, Lineage, Players/Back, Market, desktop regression).
- `node scripts/check-vault-phone-live-smoke.cjs chromium` — PASS on live League of Gold at 390 (tiles 2,408 / 172.0 PPG · W1–W14; note W1–W17 chart average 164.2, W18 excluded; 17 bars, chart bottom 781 vs nav 786; Recent 6 W12–W17; Waller/Rice labels; lineage; Managers 10/10).
- `node scripts/check-trade-back-browser.cjs chromium` — PASS (Rice/Waller Back and Follow assets at 390).
- `node scripts/check-live-manager-browser.cjs` — PASS against live League of Gold at 390 (Managers focused Trades/Evidence views, ledger, Trade Grades evidence and strategy bars).
- `node scripts/smoke-trade-flow.js 1313454100225990656` — PASS desktop 1280, phone 375 and small phone 320 on the live trade calculator (including focused phone picker, tabs, keyboard pricing, Even It Out and Coach).
- `node scripts/check-vault451-browser.cjs chromium` — PASS exit 0 (Strategy Lab phone focused view + desktop, market row → lookup → player card, Coach discover, evidence pages; draft-390 evidence found after late-open fix).
- `node scripts/check-vault46-browser.cjs` — PASS 136/136 checks (re-run after the Draft Format & evidence late-open fix).
- `node scripts/check-browser-ui.cjs` at 320/390/768/1280 — PASS all widths.
- `node scripts/check-published-site.cjs --local` (local server on 5197) — PASS public navigation/search/pagination/release scripts.
- `node scripts/check-phase-two-browser.cjs` — PASS (diagnostics, archive, three calculator loads).
- `VAULT_AUDIT_WIDTHS=390,1280 node scripts/audit-vault50-product-mobile.cjs` — exit 0; defects 0, overflowLoads 0, axeViolationLoads 0, phone small-target loads 0, interaction checks 11/11, page errors 0 (the tracked 8-width audit report/screenshots were restored after recording this run).
- `node scripts/check-vault-phone-redesign.cjs` / `stamp-assets.js` — `node scripts/stamp-assets.js` re-stamped after `draft-center.js` and `vault-ds.css` changes; `stamp-assets.js --check` is run on the staged index before commit.

Scoring fix evidence: live tile text `2,408 172.0 PPG · 14 regular weeks (W1–W14)` and note `PPG: 2,408 pts ÷ 14 regular weeks (W1–W14), not 28 H2H + median decisions. Chart avg: 17 scored weeks (W1–W17); W18 excluded (no scores).`; chart subtitle `Showing Full season (W1–W17) · 17 weeks with scores · Season average 164.2 pts.`; 17 bars, W1–W17 avg 164.2; Recent 6 W12–W17.

## Unverified / limits

- **Hosted WebKit:** local WebKit cannot launch in this VM (missing system libraries). The PR #93 CI workflows exercise hosted WebKit; the status at final push is reported in the delivery message and PR checks. Do not read this handoff as a local WebKit pass.
- **Physical iPhone Safari and VoiceOver:** not tested. Emulated Chromium (and hosted WebKit in CI) is separate from real-device Safari, safe-area, larger-text and screen-reader testing.
- **Preview:** the Freebuff Browser panel/public preview URL displays the public home page (verified via cloud browser snapshot). It starts at the league chooser because a fresh preview has no stored league; it is not a preset League phone view. Enter League of Gold ID `1313454100225990656` (or a Sleeper username) to inspect live league pages. The preview server is session-local; restart it if the runner restarts.
- **Data scope:** deterministic fixture measurements cover all 26 routes; live League of Gold smoke covers League, trade flows, Grades/Lineage, Managers and market regression. Some research/commissioner pages are intentionally simple and were checked for phone landing height/overflow rather than rebuilt into new task flows.
- **No calculation change:** pricing, projections, grading weights, win-allocation math and Vault Values are unchanged. The scheduled main data refresh changed only checked-in market-history files; its stale provenance hash receipts were refreshed so the inherited data-integrity gate passes. The scoring fix is label/window/denominator presentation only; if a future change divides by decisions instead of regular weeks, that is a separate calculation change and is not part of this branch.

## Next action

Review draft PR #93 and the route map/captures. If accepted, merge and deploy through the normal main release path, then verify the deployed phone routes and hosted WebKit on a real iPhone Safari/VoiceOver pass before calling the redesign fully verified.
