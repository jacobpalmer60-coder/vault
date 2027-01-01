# Vault phone redesign — handoff (2027-01-01)

**Status:** local validation passed; committed and pushed to the review branch only. **Not merged and not deployed; production and `main` are untouched.** The review branch is not a deployed preview.

## Revisions, branch, and push

- **Branch:** `freebuff/81b56f5f147c0af6167efa9c`
- **Starting SHA:** `17ed69ec` (merge of main `ffee0e08` and review `4edbc38c`; checkpoint `951acc57` remains an ancestor). Remote review branch before this handoff: `4edbc38c`.
- **Ending SHA:** the commit that adds this report is the branch tip. Its exact SHA is in the handoff message and at `git rev-parse HEAD`; source/validation changes sit directly on `17ed69ec`.
- **Push status:** pushed to `origin` as `refs/heads/freebuff/81b56f5f147c0af6167efa9c` (fast-forward, no force). No merge, PR, or deployment was performed.
- **Starting worktree:** contained uncommitted phone-redesign edits from the previous direction on top of `17ed69ec`. They were preserved and committed together; nothing was reset, discarded, or overwritten. A detached `/tmp/vault-before` worktree at `17ed69ec` was used only for baseline measurements and removed after the run.
- **Untouched:** pricing, projections, grading weights, win-allocation math, Vault Values, crawlers, scheduled workflows, and production data. Old routes and links still work.

## Final mobile navigation map

Bottom navigation has four labeled tabs with icons and a text+shape active marker (not color alone):

| Tab | Opens | First thing seen | Destinations inside |
| --- | --- | --- | --- |
| **League** (home) | `today.html` | League + selected team (Skat Pack), four KPI tiles (Team record, Roster value, Points scored, Playoff odds), then the inline **Weekly production** chart with range toggle, legend and tap readout; destination cards follow | Team Overview, Managers, Standings, Draft (Draft moves first and gets a prominent accent only when fixture evidence is `pre_draft`); existing dashboard sections below include trade desk, opportunities and league intelligence |
| **Trade** | `trade_home.html` | “Choose a trade task” with four primary cards and saved-offer resume when one exists | **Build a trade** (`trade.html`), **Trade Grades** (`trade_grades.html`), **Trade History** (`trade_grades.html?section=history`), **Trade Lineage** (`trade_grades.html?section=lineage`); secondary **Trade Coach** (`trade.html?coach=discover`) and **Strategy Lab** (`trade_lab.html`) |
| **Players** | `players.html` | Searchable player list with Rankings / Compare paths, search, position chips, selected-player status and rows | Rankings, Compare, player card with **Market information** and **Asset history** links |
| **Market** | `market.html` | Purpose statement (“what assets are worth, how prices have moved, what comparable trades show”), lookup hero, “Your market” highlight, then Market overview | Player/pick lookup, value history, comparable trades and pricing evidence one step deeper in labeled tabs |

A **Tools** directory in the header keeps every existing destination reachable (26 targets, including Trade Database, Trade Lab, Team Analyzer, Activity, Playoff Odds, Research, Settings/status pages). League and selected team travel through links; the current player (`p`) is preserved when useful.

## What changed by section

- **Shell/navigation (`vault-nav.js`, shared CSS, stamped pages):** five old tabs replaced by League, Trade, Players, Market; active state uses label, icon, underline/indicator shape and `aria-current`; 44px primary phone controls, safe-area padding, reduced-motion support, focus styles; desktop sidebar updated to the same four primary destinations plus directory. All 26 pages are stamped consistently.
- **League (`today.html`):** compact phone spacing puts league/team, four tiles and the whole chart above the bottom nav at 320/390/430. Weekly chart remains the existing production metric; subtitle now names the displayed range (“Last 6 of 14 recorded weeks against your 420.8 season average.”), compact legend and “Tap a bar for week details.” Destination cards come immediately after the chart; Draft is promoted first only for reliable upcoming-draft evidence. Missing points-against/chart data keeps explicit unavailable copy.
- **Trade chooser (`trade_home.html`, new):** short task menu; if an offer is saved, a **Resume saved offer** card shows the teams/asset count and restores asset ids and context (`a`, `b`, `give_*`, `vctx_*`) in the calculator.
- **Trade calculator (`trade.html`):** sticky team headers; selected assets stay pinned below search/filters, including after replacement; adding, removing and replacing are labeled and distinct; live phone verdict strip (`.rv-*`) sits within the viewport after the last change with a direct **Verdict & why** link and descriptive `aria-label`; dock collision checks cover add/remove controls, bottom nav, focused controls and readable content. Desktop keeps the existing verdict tiles; the compact strip is phone-only.
- **Trade Grades / Trade History (`trade_grades.html`):** tasks subnav; scannable cards with Sent/Received together, one-line plain takeaway (for example the live Waller line), follow links beside assets; “Why this grade?” is directly under the summary with win measures kept together; deeper tabs renamed to specific controls — **See price history**, **See weekly results**, **See full calculation** (keys unchanged, all six tabs wrap visibly on phones at 44px). On phones the evidence panel follows the list; on desktop it remains before the overview (`order:-2`). Waller keeps **Allocated wins unavailable** separate from **Direct reversal 0.0 · est.**; December Rice keeps `≈+0.0 allocated wins` and **Rounded nonzero**. Lineage view reuses the existing asset-lifecycle explorer, adds a Trade Lineage destination, auto-scrolls to the focused chain, and keeps package/unknown-right disclosures.
- **Managers (`managers.html`):** manager brief (record, takeaway, KPI tiles, inline chart when covered weeks exist) comes before the full evidence report and scorecard; “Unavailable” styling avoids mid-word wrapping and missing values stay visibly unavailable; recent trades show Sent and Received together with **View trade** and **Follow assets**. Live Gold has a chart; the deterministic fixture has no covered weeks and shows the in-place explanation instead.
- **Players (`players.html`, new) and player card (`player-card.js`):** searchable/filterable list; selection saved before opening the card; Back from Market or Asset history restores search, filter, selected player, list position and scroll (dialog dismissed); card action links are 44px.
- **Market (`market.html`):** clear purpose intro, top lookup hero, and “Market overview” tab rename; existing value-history and comparable-trade evidence stays one step deeper with precise labels.
- **Shared fixes:** `scripts/lib-vault-browser-fixture.cjs` marks fixture responses `Cache-Control: no-store`; `scripts/check-browser-ui.cjs`, `scripts/check-simple-dashboard.cjs` updated for the new shell/structure. New checks: `scripts/check-vault-phone-redesign.cjs`, `scripts/check-vault-phone-live-smoke.cjs`, `scripts/measure-baseline-phone.cjs`.

### Desktop (1280px) differences and reasons

- Desktop sidebar now carries the same four primary destinations + Tools directory; all old destinations remain in the directory.
- League home shows the overview tiles, chart and destination cards above the existing dashboard; the chart is no longer below the first screen (chart 309–622px, links 652px in a 900px viewport). This is the requested summary-first flow, not a metric change.
- Trade chooser is a new intermediate route at both widths; Trade Grades gets subnav, takeaways and follow links; Managers moves its brief and chart ahead of the long evidence; Market gets its purpose block and lookup hero above the tabs; Players is a new route. Desktop Trade Grades evidence order and calculator desktop verdict tiles are preserved.
- No pricing, grading weights, win-allocation math, projections or Vault Values were changed.

## Before/after walkthrough results

Baseline JSON: [`walkthrough-before.json`](walkthrough-before.json) (detached `17ed69ec` worktree, same fixtures). After JSON: [`walkthrough-chromium.json`](walkthrough-chromium.json). Live gold JSON: [`live-smoke-chromium.json`](live-smoke-chromium.json).

| Task | Before (`17ed69ec`) | After (`17ed69ec` + this change) |
| --- | --- | --- |
| **A. League first screen (fixture, 390)** | 5 bottom tabs; chart document top 673/bottom 1085, nav top 786 → **299px scroll** to show chart; Draft link at document top 6328 | 4 tabs; league/team, record, roster value and tiles at scroll 0; chart 401–734 with nav at 786 → **0px scroll**, all 12 bars visible; Team Overview/Managers cards at 764 (52px to clear nav), Standings/Draft at 846; when fixture is `pre_draft`, Draft is the first, accented card with “Upcoming Rookie draft is open — review picks and order ›” |
| **A/B at 320 and 430** | Chart not in first screen | 320: chart 428–761, nav 786, 0px; 430: 401–734, nav 786, 0px; 320 links 791/891, 430 links 764/846 |
| **A at 1280** | — | Chart 309–622, all four destination cards at 652, all inside the 900px viewport |
| **B. Trade chooser (390)** | `trade_home.html` absent; Trade tab went straight to the dense calculator (1 tap) | 1 tap opens chooser; four destinations visible; **Build a trade** opens calculator in 1 more tap; resume saved offer appears after saving; changing tab and returning keeps offer |
| **B. Skattebo offer under active `2027` search (390)** | 6 actions; after last action scrollY 6041, verdict tiles at document top 4278 → **1763px scroll up** to result; no inline verdict; selected replacement shown in results but not pinned under the filter | 6 actions; scrollY 5970; inline verdict visible at viewport 169–223 (**0px scrollDistanceToResult**); copy “For Skat Pack Slight loss / For Salt Factory Slight edge / Verdict & why ↑”; search stays `2027`; **1 pinned selected asset** remains under filters; 320/430 same check; 6 scroll/focus anchor positions have no dock collision |
| **B. Players visit then Back** | — | Draft/offer state restored in place, saved offer identical (`a=1&b=4`, `give_*`, `vctx_*`); chooser before/after state matches |
| **C. Waller trade (live League of Gold, 390)** | List card height 391px; takeaway count 0; follow links 0; tabs old labels, `scrollWidth 520` vs `clientWidth 356` (controls clipped); Why already separated allocated-unavailable from direct reversal | List shows the one-line takeaway “Skat Pack acquired Darren Waller from Scrooge McDucks for a 2027 4th.” before expanding Why; Follow assets beside asset; Why shows **Allocated wins unavailable** separately from **Direct reversal 0.0 · est.**; all six tabs visible and wrapped, no overflow; weekly evidence behind **See weekly results**; expanded screen captured |
| **C. Rice (live, 390)** | — | December takeaway names both sides’ full package: “Salt Factory acquired Kenny Gainwell and Rashee Rice from Skat Pack for Zach Charbonnet, a 2027 3rd and a 2028 2nd.”; Why shows `≈+0.0 allocated wins` with **Rounded nonzero · +0.038**, keeping direct reversal separate |
| **D. Rice June → December → Back (live, 390)** | Baseline flow passed: list scroll 3719, 8 cards, team 1, Lopsided; June Evidence restored at scroll 80; December Overview at scroll 0; `moreTaps` 0 | Still passes: after layout change list scroll 3333 and restored exactly; 8 cards, team 1, Lopsided, empty search; Back1 restores June trade, Evidence tab and scroll 80; Back2 restores list scroll 3333; `moreTaps` 0; **Follow assets** on June opens dedicated **Lineage chain for Rashee Rice** directly (no need to open full evidence first) |
| **E. All first-level explanations (fixture all widths; live Waller + Rice at 390)** | Old evidence labels; first-level explanations partly mixed with deeper ledgers | All six tabs open on fixture trade; Waller and Rice live: Overview, **See price history**, Timing, **See weekly results**, Competition, **See full calculation**; takeaway and next action remain visible; expanded screenshots captured; zero horizontal overflow |
| **F. Players → Market info → Back (fixture, 390)** | No Players destination / no direct Market link from list | Search `WR` filter, 80 rows; selected Chris Bell; selected row document top 436 before and **436 after Back**; search/filter/selection kept; player card closed; Market information URL carries league/team/player; Asset history URL carries `asset=player:13311` |
| **Managers (fixture/live)** | Full report/evidence came first | Brief at document top 368, evidence at 7251 (fixture 390) / 11211 (live 390); KPI tiles, inline chart when data exists (live true; fixture shows “chart unavailable” explanation, never zeros); recent Sent/Received 10/10 live, View trade + Follow assets; unavailable KPI no longer splits mid-word (13px class at ≤480) |
| **Market (fixture, 390)** | Lookup below intro/tabs | Purpose intro + lookup hero at top 326, “Your market” card visible first screen; Market overview tab at 1088; lookup opens the selected player’s valuation detail; 44px+ controls |

**Residual observed gap:** the first Trade Grades card begins at document top 812 at 390 (nav top 786, so ~26px scroll clears the fixed nav; 943 vs 786 → ~157px at 320). The card itself has the takeaway and Why immediately, and trade detail is fully readable, but Trade Grades could gain a little more top compaction later. This was captured rather than hidden.

## Checks run

Environment: Linux VM, Node, Playwright **Chromium 161.0.8219.4** with extracted system libraries; local static server; read-only public Sleeper reads for live spots. Fixture runs use the checked-in deterministic browser fixture (`scripts/lib-vault-browser-fixture.cjs`); live runs used League of Gold `1313454100225990656`, team `1`, June Rice `1376499959444049920`, December Rice `1435045049179045888`. **No Sleeper writes.**

| Command | Result |
| --- | --- |
| `node scripts/check-vault-phone-redesign.cjs chromium` | **PASS Chromium 320, 390, 430, 1280** — 4-tab nav/active marker, League chart/links/upcoming Draft, Managers, chooser/resume, calculator offer/replacement/pinning/dock safety/Back, Grades tabs/follow/lineage, Players/Back, Market lookup, reduced motion, no overflow/errors; writes `walkthrough-chromium.json` and `after-*.png` |
| `node scripts/measure-baseline-phone.cjs` (against detached `/tmp/vault-before` at `17ed69ec`) | **PASS** — writes `walkthrough-before.json` and `before-*.png` |
| `node scripts/check-vault-phone-live-smoke.cjs chromium` | **PASS Chromium 390 live League of Gold** — chart first screen, Draft shortcut, Waller/Rice takeaways and labels, tab wrapping, Follow assets → Rice lineage, Managers brief/chart; writes `live-smoke-chromium.json` and `live-*-390.png` |
| `node scripts/check-trade-back-browser.cjs chromium` | **PASS Chromium 390 live** after final edits (list 3333→3333, June Evidence scroll 80, Dec Overview scroll 0); same script also passed on baseline `/tmp/vault-before` (list 3719→3719) |
| `VAULT_WIDTHS=320,390,430,768,1280 node scripts/check-browser-ui.cjs` | **PASS** at all five widths (shell routes, context, reload/Back, keyboard/focus, no overflow, axe accessibility checks on Draft/Activity/Managers/Trade Grades and others) |
| `node scripts/check-vault46-browser.cjs chromium --only=acceptance` | **PASS 118/118** acceptance checks |
| `node scripts/check-vault46-browser.cjs chromium --only=sweep` | **PASS** width sweep (output JSON was generated and removed from the commit to keep the diff focused) |
| `node scripts/check-vault451-browser.cjs chromium` | **PASS** live read-only 390 checks incl. Draft/Managers sections |
| `node scripts/check-vault46-lifecycle-ui.js` | **PASS 97/97** |
| `node scripts/check-sitewide-quality.js` | **PASS** |
| `node scripts/check-trade-outcomes.js` | **PASS** (weekly joint allocation / Sent-Received separation) |
| `node scripts/check-manager-record-parity.js`, `check-manager-trade-freshness.js` | **PASS** |
| `node scripts/check-asset-lifecycle.js` | **PASS 677 assertions** |
| `node scripts/check-trade-mobile-tabs.js`, `check-calculator-deep.js` | **PASS** |
| `node scripts/check-simple-dashboard.cjs` | **PASS** |
| `node scripts/check-core-loads.js`, `node scripts/check-math.js` | **PASS** / “Math unchanged” |
| `node scripts/check-html-scripts.js`, `node scripts/check-site-assets.js` | **PASS** 27 blocks/26 pages; **PASS** 26 pages/410 assets, consistent cache keys |
| `node scripts/stamp-assets.js --check` | **PASS** “Asset stamps up to date.” |
| Earlier in this pass: `check-vault46-browser.cjs chromium --only=acceptance`; `check-browser-ui.cjs`; static checks listed above | All passing on the final tree (see JSON receipts in `docs/vault-phone/`) |

### Not run / verification gaps

- **WebKit:** unavailable in this VM. Playwright WebKit dependencies were installed under `/tmp/webkitdeps`; with `PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS=1`, software GL/EGL and compositing toggles, the WPE MiniBrowser still aborted with `Could not create EGL display: no supported platform available` / `Target page, browser has been closed`. **No WebKit layout or behavior result.**
- **Hosted WebKit / hosted CI:** not run; push-to-main-only public Pages checks do not apply to this review branch. No merge or deploy.
- **Physical iPhone Safari and VoiceOver:** not tested. Results are Chromium device emulation (320/390/430 CSS px, touch/mobile viewport) only; no real touch hardware, iOS Safari chrome, or screen-reader speech.
- **Preview:** no existing external phone preview path was verified to open outside the Freebuff session; only local static-server checks ran. Treat the branch as unpublished until deployed by the normal path. No preview URL is claimed.
- **Checks not rerun in this pass:** full `check-site.yml`, `check-vault45-browser.cjs` (superseded here by 4.5.1 + 4.6 acceptance), long-session performance, and `check-live-manager-browser.cjs` (requires `VAULT_LIVE_LEAGUE_ID`/`VAULT_EXPECT_TRADE_ID`). Deterministic fixture Managers has no covered weeks, so its chart-unavailable branch is exercised there; the live smoke covers the populated chart.
- **Minor residual:** Trade Grades first card sits just under the fixed nav at 390 (~26px scroll) and at 320 (~157px); see above.

## Next concrete action

Review this branch commit and the screenshots/JSON below. Run hosted Chromium + hosted WebKit browser smoke (or a WebKit-capable environment), then a physical iPhone Safari + VoiceOver pass; if those pass, review and merge through the normal release path (separate decision). No calculations, scheduled data, or production were changed here.

## Screenshots (committed, not gitignored)

All paths are under `docs/vault-phone/screenshots/`. Fixture captures are labeled `after-*`; baseline captures `before-*`; live read-only Gold captures `live-*-390`.

- **A — League:** `before-league-390.png`, `after-league-320.png`, `after-league-390.png`, `after-league-430.png`, `after-league-1280.png`, `after-league-draft-upcoming-390.png`
- **B — Trade chooser/calculator:** `after-trade-menu-320.png`, `after-trade-menu-390.png`, `after-trade-menu-430.png`, `after-trade-menu-1280.png`, `before-trade-calculator-390.png`, `after-trade-calculator-320.png`, `after-trade-calculator-390.png`, `after-trade-calculator-430.png`, `after-trade-calculator-1280.png`
- **C/E — Grades and expanded evidence:** `after-grades-320.png`, `after-grades-390.png`, `after-grades-430.png`, `after-grades-1280.png`, `after-trade-detail-overview-390.png`, `after-trade-detail-competition-390.png`, `after-trade-detail-expanded-320.png`, `after-trade-detail-expanded-390.png`, `after-trade-detail-expanded-430.png`, `after-trade-detail-expanded-1280.png`, `before-waller-list-390.png`, `live-waller-list-390.png`, `before-waller-overview-390.png`, `live-waller-overview-390.png`, `live-waller-competition-expanded-390.png`, `live-rice-overview-390.png`, `live-rice-competition-390.png`
- **D — Lineage/Back:** `after-lineage-320.png`, `after-lineage-390.png`, `after-lineage-430.png`, `after-lineage-1280.png`, `live-lineage-rice-390.png`
- **Managers:** `live-managers-390.png`, `after-managers-320.png`, `after-managers-390.png`, `after-managers-430.png`, `after-managers-1280.png`
- **F — Players/Market:** `after-players-320.png`, `after-players-390.png`, `after-players-430.png`, `after-players-1280.png`, `after-player-card-390.png`, `after-market-overview-320.png`, `after-market-overview-390.png`, `after-market-overview-430.png`, `after-market-overview-1280.png`, `after-market-lookup-320.png`, `after-market-lookup-390.png`, `after-market-lookup-430.png`, `after-market-lookup-1280.png`
- **Live first screens:** `live-league-390.png`, `live-trade-menu-390.png`
