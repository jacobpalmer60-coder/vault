# Vault phone redesign — all-route inventory (2027-01-02)

Branch: `review/mobile-one-task-per-screen`, started from production `main` at `c0d01859a53890c3cb1972d6d679db94c9080a9f`.
Rule: phones (`<=767px`) open with where you are, the answer/task, and labeled next buttons. Secondary tasks open as focused views with Back and preserved state. Desktop (`>=768px`) keeps the production layout and workflows. Every route keeps its existing URL, query parameters, deep links and bookmarks; Tools keeps every research/commissioner page reachable.

## Public routes (26)

| Route | Phone user came to do | Opens first on phone | Secondary information / focused views |
| --- | --- | --- | --- |
| `today.html` (League tab) | Check my team today and pick the next task | Team, record, roster value, points/scoring labels, full-season weekly chart with Recent 6 option, then exactly four buttons: Team Overview, Managers, Standings, Draft (Draft highlighted when `pre_draft`) | Old dashboard tabs, Trade Desk, roster analysis, opportunity radar, transaction feed and duplicated directory links are removed from the phone landing. They stay on desktop; trade tools live under Trade; Team Overview/Standings/Draft/Managers keep their own pages. |
| `trade_home.html` (Trade tab, phone) | Choose a trade task | Four primary cards: Build a trade, Trade Grades, Trade History, Trade Lineage; saved offer resume when present | Trade Coach and Strategy Lab remain secondary tools; Trade Database is in Tools. Desktop redirects to `trade.html`. |
| `trade.html` | Build or check an offer and see the result | Offer package + result/grade together with **Why this grade?** beside the result and primary **Add assets** actions | Focused asset picker/roster view per side (search, filters, pinned selections, live result); analysis views (Roster & timeline, What-if, Season, Price & evidence) stay named; Coach/Strategy Lab stay secondary tools. |
| `trade_grades.html` (Trade Grades tab; `?section=history` Trade History) | Search/filter graded trades and read a takeaway | Search, team/grade filters, compact trade list with one plain-English takeaway per deal | Tap opens Sent/Received, takeaway and short **Why this grade?**; named views for Price history, Weekly results, Timing, Competition and Full calculation; Follow assets beside package. League evidence/performance moves to a named Evidence view. Trade Lineage remains its own destination (`?section=lineage`). |
| `trade_lab.html` | Research trade markets, picks and rookie drafts | Compact overview + named research destinations | Long tables stay in their named focused sections with Back. |
| `trade_database.html` | Search comparable trades | Search + short intro + compact results | Long trade list paginates/scrolls in place; filters and query preserved. |
| `app.html` (Standings) | See league standings and value over time | League summary + compact standings list; Value over time chart inline where available | Full standings metrics/legend/trend detail in named focused views with Back; sort/filter state preserved. |
| `team-analyzer.html` (Team Overview) | Understand my roster's strengths, needs and plan | Team summary (record, value, lineup, needs) + named destinations | Tabs/sections (Overview detail, Trades, Picks/Capital, Roster, etc.) open as focused views with Back; selected team preserved. |
| `managers.html` (Managers) | Read one manager's summary and choose next task | Selected manager summary + useful inline chart when available + four destinations: Trades, Results, Roster, Evidence | Trades: Sent/Received with View trade and Follow assets. Results: trade impact/outcomes. Roster: Team Overview for that team. Evidence: manager report card, full league evidence, franchise comparison and methodology. One tap never dumps the whole report. |
| `players.html` (Players tab) | Search one player list and open a profile | One searchable, filterable player list with Rankings/Compare links | Player card opens a compact summary with paths to Stats, Market information and Asset history (plus Compare/Build a trade/Watch); long charts/tables live in the named views; Back restores search, filters, list page and position. |
| `market.html` (Market tab) | Look up an asset and see what it is worth | Lookup first, then **Choose a market view** (Value history, Movers, Comparable trades), then Your market overview | Movers (rising/cooling, highs/lows), Value history (chart/evidence) and Comparable trades open as focused views; the selected asset stays selected between views; Market overview (all players), By position and Picks are reachable from the More chooser. |
| `draft.html` (Draft) | See draft order, picks and capital | Draft summary + named destinations | Order, team capital, owned picks, draft intelligence, lifecycle and commissioner tools open as focused views with Back. |
| `activity.html` (History) | Find a transaction | Search/filter + compact recent activity list | Filters and long history scroll/paginate in place; transaction detail links preserved. |
| `playoffs.html` | See playoff race/odds | Compact summary + race list | Scenario/chart/evidence detail in named focused views. |
| `weekly_recap.html` (Recaps) | Read this week's recap | Weekly summary + compact sections | Full recap sections in focused views/accordions without long stacked reports. |
| `league_history.html` (History) | Review past seasons | Compact season overview/list | Long historical tables/charts in named views. |
| `transition.html` (Commissioner) | Plan league transition/ownership changes | Short intro + step/task chooser | Long checklists/report in focused views; state preserved on Back. |
| `player_rankings.html` | Rank/filter players | Search/filter + compact ranking list | Expanded columns/notes open per row or in a focused view; Back preserves filters/sort. |
| `compare.html` | Compare players | Search/select players + compact comparison | Full metric table/evidence in named focused section. |
| `status.html` (Control Center) | Check data/refresh status | Status summary + short health overview | Diagnostics/panels in named focused views; existing admin tools reachable through Tools. |
| `how_we_grade.html` | Read grading methods | Summary/contents + named sections | Long methodology in focused views. |
| `patch_notes.html` | Read release notes | Latest summary + year/month chooser | Long archive in focused views. |
| `proof.html` | Check evidence/backtests | Compact summary + links | Long evidence tables in named views. |
| `index.html` | Choose league / enter Vault | Welcome + league chooser / primary continue action | Existing public tool links preserved. |
| `grade.html` | Grade a trade without league context | Short intro + grader form | Results below/in focused result view. |
| `offline.html` | Understand offline access | Short offline message + links | Simple page; no additions. |

## Destination mapping

| Existing feature/report | Mobile destination |
| --- | --- |
| Old League Trade Desk / Find a trade / Check a trade | Trade tab (`trade_home.html`) and its Trade Coach/Calculator |
| Old League quick roster review / team ratings / opportunity radar | Team Overview (`team-analyzer.html`), or Trade for trade tools |
| Old League front-office links (Manager report, Trade Grades, Standings, Draft, Asset history) | Four League buttons plus Trade tab and Tools; Asset history through Trade Lineage and player cards |
| League standings table / value over time | Standings (`app.html`) focused views |
| Manager report card / research appendix | Managers → Evidence |
| Trade performance / league evidence strip | Trade Grades → Evidence view |
| Trade weekly results / price history / full calculations | Trade detail named views |
| Market highs/lows / position tables / picks | Market → Movers / More chooser (Market overview, By position, Picks) |
| Player full stats/history/market/trade charts | Player card → Stats / Market information / Asset history |
| Commissioner/research/status pages | Tools directory (unchanged reachability) |

## Landing measurement method and results

Chromium at 390×844 CSS px with the deterministic fixture. `scrollHeight / 844` = screens. Before = production starting commit `c0d01859` code recaptured with the scheduled data from `570be831`; after = this review branch on the same fixture (both show record 9-4-1, 6,847 points, 489.0 PPG for the synthetic fixture team). Before/after full-page captures for all 26 routes at 390px are in `docs/vault-one-task/before/` and `docs/vault-one-task/after/`. Raw after heights at 320/430/1280 are in `routes-320.json`, `routes-430.json`, `routes-1280.json` and before heights in `before/routes-*.json`; per-route primary action and first-answer positions are in `landing-metrics-chromium.json`. All 26 routes had 0 runtime errors and 0 horizontal overflow at 320/390/430/1280.

Taps = actions beyond opening the route needed to see the first useful answer (0 means it is visible on arrival). Scroll = px needed to bring the first answer clear of the fixed bottom navigation (viewport bottom minus 80px). Focused lists/reports are measured only after intentionally opening them; focused-flow steps are recorded in `docs/vault-phone/walkthrough-chromium.json`.

| Route | Before 390 height (screens) | After 390 height (screens) | After 320 / 430 / 1280 px | Primary action on arrival (390) | First useful answer (390) | Taps / scroll to answer |
| --- | --- | --- | --- | --- | --- | --- |
| `activity.html` | 3351px (4×) | 2578px (3.1×) | 2880 / 2426 / 1721 px | Refresh feed | Season activity (top 304px) | 0 taps / 0px |
| `app.html` | 2758px (3.3×) | 862px (1×) | 944 / 847 / 1935 px | Refresh | Top of the standings (top 397px) | 0 taps / 0px |
| `compare.html` | 4402px (5.2×) | 1423px (1.7×) | 1555 / 1388 / 3191 px | Share | JG RB DET Jahmyr Gibbs On Skat Pack You … (top 452px) | 0 taps / 0px |
| `draft.html` | 4790px (5.7×) | 1102px (1.3×) | 1202 / 1067 / 3066 px | Refresh data | Skat Pack · 2027 picks Selected manager … (top 272px) | 0 taps / 0px |
| `grade.html` | 844px (1×) | 844px (1×) | 844 / 844 / 844 px | Superflex | You send (top 266px) | 0 taps / 0px |
| `how_we_grade.html` | 4288px (5.1×) | 1099px (1.3×) | 1268 / 1081 / 2886 px | Where the numbers come from KTC values, Sl… | Choose a topic to open its explanation a… (top 228px) | 0 taps / 0px |
| `index.html` | 1096px (1.3×) | 1096px (1.3×) | 1189 / 1069 / 844 px | Open league → | Welcome back Vault Audit Fixture Dynasty… (top 424px) | 0 taps / 0px |
| `league_history.html` | 1736px (2.1×) | 844px (1×) | 844 / 844 / 964 px | All-time records Wins, titles, playoffs an… | No finished season yet. (top 205px) | 0 taps / 0px |
| `managers.html` | 10913px (12.9×) | 938px (1.1×) | 1065 / 907 / 1769 px | Refresh Sleeper trades | MANAGER OVERVIEW SKAT PACK Record 9-4-1 … (top 321px) | 0 taps / 0px |
| `market.html` | 4197px (5×) | 1512px (1.8×) | 1639 / 1411 / 2980 px | Look up a player or pick | Choose a market view Look up a player or… (top 476px) | 0 taps / 0px |
| `offline.html` | 844px (1×) | 844px (1×) | 844 / 844 / 844 px | Retry connection | Offline access When offline, reconnect t… (top 134px) | 0 taps / 0px |
| `patch_notes.html` | 5748px (6.8×) | 1289px (1.5×) | 1584 / 1198 / 2278 px | Search patch notes | Fri, Jan 1, 2027 Fixed Trade Grades · Fi… (top 382px) | 0 taps / 0px |
| `player_rankings.html` | 7705px (9.1×) | 2118px (2.5×) | 2169 / 2118 / 3237 px | Search players or NFL teams | Player Value ↓ Market price Proj. PPG 1.… (top 753px) | 0 taps / 0px |
| `players.html` | 2756px (3.3×) | 2756px (3.3×) | 2721 / 2756 / 2680 px | Search players | RB Jahmyr Gibbs DET · 24 yrs 9,621 Value… (top 377px) | 0 taps / 0px |
| `playoffs.html` | 2145px (2.5×) | 844px (1×) | 844 / 844 / 1940 px | Standings & scenarios What every team need… | You're 5th, outside the playoff line. 0.… (top 177px) | 0 taps / 0px |
| `proof.html` | 900px (1.1×) | 900px (1.1×) | 1023 / 844 / 844 px | How We Grade | Current pricing: what we actually know S… (top 187px) | 0 taps / 0px |
| `status.html` | 2058px (2.4×) | 1098px (1.3×) | 1203 / 1026 / 1818 px | Refresh counts | CHECK PASSED. PLAYER PRICES 464 16 hours… (top 218px) | 0 taps / 0px |
| `team-analyzer.html` | 5229px (6.2×) | 964px (1.1×) | 1086 / 966 / 3401 px | Team | Skat Pack @Skat Pack · #1 of 10 in value… (top 252px) | 0 taps / 0px |
| `today.html` | 6011px (7.1×) | 1045px (1.2×) | 1080 / 1014 / 3234 px | Full season | TEAM RECORD 9-4-1 5th place · 489.0 PPG … (top 170px) | 0 taps / 0px |
| `trade.html` | 6380px (7.6×) | 844px (1×) | 844 / 844 / 2642 px | Paste a trade | Add your assets Choose a trade partner C… (top 291px) | 0 taps / 0px |
| `trade_database.html` | 5286px (6.3×) | 1655px (2×) | 1790 / 1655 / 3830 px | Trades | Has Any QB RB WR TE Pick Best piece Any … (top 354px) | 0 taps / 0px |
| `trade_grades.html` | 2443px (2.9×) | 1353px (1.6×) | 1533 / 1334 / 1407 px | All trades | Nov 10, 2026 Unfair 62% off › Skat Pack … (top 793px) | — taps / 29px |
| `trade_home.html` | 1048px (1.2×) | 1048px (1.2×) | 1066 / 1048 / 2642 px | BUILD A TRADE Build a trade Pick both team… | BUILD A TRADE Build a trade Pick both te… (top 164px) | 0 taps / 0px |
| `trade_lab.html` | 2540px (3×) | 1359px (1.6×) | 1435 / 1247 / 1329 px | Summary What the archive adds up to | 2.15M Trades 4,307,722 team-sides (top 194px) | 0 taps / 0px |
| `transition.html` | 4459px (5.3×) | 939px (1.1×) | 1132 / 899 / 2640 px | 1 · Baseline snapshot Loaded rosters, pick… | 1 · Baseline snapshot Loaded rosters, pi… (top 303px) | 0 taps / 0px |
| `weekly_recap.html` | 1152px (1.4×) | 1064px (1.3×) | 1137 / 1064 / 844 px | Open League Activity | Odds swings Biggest playoff-odds moves L… (top 440px) | 0 taps / 0px |
Notes:
- `players.html` and other searchable lists (Activity, Player Rankings, Trade Database) keep long lists inside their own scrollable destination; their landing height is the list itself, not appended reports.
- At 1280px `trade_home.html` performs the existing production redirect to `trade.html`, so both show the desktop Trade Calculator height.
- Before captures at 390: `before/`; after captures at 390: `after/`. Both were recaptured on the same scheduled fixture data; before code does not include the phone redesign. Key 320/390/430/1280 flow captures remain in `docs/vault-phone/screenshots/`.
- `market.html` phone order: lookup, then `#marketPhoneOverview` (“Choose a market view”), then your market overview (`#marketNudge`) and secondary links. The measured first answer is `#marketPhoneOverview` at 390px.
- Hosted WebKit results and real iPhone Safari/VoiceOver are reported separately in the handoff; physical iPhone Safari and VoiceOver were not tested.
