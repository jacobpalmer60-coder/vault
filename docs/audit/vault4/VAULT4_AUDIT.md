# Vault 4.0 product design and UX audit

Date: 2026-12-24 UTC. Release code: `main` merge `89d5fd32` (feature commits `1a87b7e5`, `fe8e06db`), deployed and live-verified on descendant `a1ded8be` (scheduled data only). Pre-change code revision: `f7f2c56b`. Rollback: revert `1a87b7e5` and `fe8e06db`; keep scheduled data commits.

Artifacts: 45 before screenshots and 48 after screenshots in `docs/audit/vault4/before/` and `docs/audit/vault4/after/` (includes two live receipts: `live-today-390.png`, `live-managers-1280.png`). Companion copyable report: `docs/audit/vault4/VAULT4_HANDOFF.txt`.

## 1. Scope, constraints and team lenses

We reviewed all 23 public HTML pages with product design, UX research, UI design, information architecture, frontend engineering, accessibility, performance, data visualization, dynasty analyst and QA lenses. We preserved the dark/graphite and gold identity, zero-cost static architecture, league/team selection, freshness and missing-evidence rules. We did not change Vault Values, prices, grading weights, validated math, collection, paid services or add a crawler/API ceiling. The unreviewed lifecycle/crawler branch stayed out of this release.

The local work was validated and deployed through the existing `main` Pages path. Simulated browser checks are Chromium checks in a cloud browser, not physical-device testing.

## 2. Research and principles applied

Desk research was translated into specific changes, not a checklist:

- **Nielsen's 10 usability heuristics** (https://www.nngroup.com/articles/ten-usability-heuristics/): visible state (active workspace tabs, sort indicators, Show next counts), match to real language ("Team rankings", "Team Analyzer", "Player Market", "Open in Trade Grades"), user control (collapsed methodology and recorded trades, Show next, Back/Close), consistency (tokens/components), and error/empty-state treatment. Example: ambiguous "Team profile" naming and repeated "Graded view (if priced)" became plain destinations.
- **Progressive disclosure** (https://www.nngroup.com/articles/progressive-disclosure/): 30-row initial Rankings, 25 mobile/50 desktop Market rows, closed Managers recorded trades, expandable Market methodology, Trade Lab archive/package notes, and 6-row mobile Draft pick pages. Evidence stays one action away instead of being cut.
- **Hick's Law and cognitive load**: secondary tools moved to the searchable More/Alt+K directory; the first-visit banner became a short Quick tips block there; the mobile workspace shows one scrollable tool row and one local-view row; single-link shortcut rows are no longer full-width bars.
- **Fitts's Law and WCAG 2.2 target size**: 40px desktop / 44px coarse-pointer primary controls; 56px compact header; touch-sized tab chips, quick actions, pickers and dialog targets. Inline text-link exceptions remain (see limitations). Reference: https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html.
- **Jakob's Law and mobile patterns** (https://www.nngroup.com/articles/mobile-navigation-patterns/): phone bottom bar (Home, League, Trade, Market, More), bottom-sheet More directory with safe-area padding, desktop persistent sidebar, league name and team picker always visible.
- **Recognition over recall / information scent**: full league name wraps in the header, "You" pills stay visible, active tab and pressed sort state use gold, labels match destinations, counts show what remains.
- **Gestalt proximity and visual hierarchy**: consistent card/panel radii, 8px spacing rhythm, gold reserved for action/focus/selection, one type family (Inter) after removing the Barlow Condensed display mismatches, 11px minimum mobile fine print (up from 10px).
- **Responsive data density**: mobile tables became compact rows/cards with labels; desktop uses columns for Activity (two columns at >=1200px), Compare side-by-side, and a sticky Managers inspector. Breakpoints touched: 380, 640, 768, 1200, 1280, 1500.
- **Data visualization integrity**: charts, axes, price histories, odds, projections and trade math were not modified. We improved containers, clipping, table fit, empty labels and chart/text spacing only, and kept the existing "estimates, not guarantees" and missing-evidence language. `check-math.js` reports "Math unchanged".
- **Competitive product patterns** (desk review, no copying):
  - Dynasty Nerds (https://www.dynastynerds.com/) leads with a compact phone bottom bar and trade/ranking tools; we kept a five-item thumb bar and moved secondary destinations to More.
  - FantasyPros (https://www.fantasypros.com/) groups tools behind a persistent nav and dashboard modules; we kept categorized workspaces on desktop and a searchable workspace directory on phones.
  - KeepTradeCut (https://keeptradecut.com/) makes calculators/rankings/trade database first-class destinations; we reduced ornament and named Vault's equivalent destinations more directly while keeping Vault's league-relative evidence as the differentiator.
  - Sports/analytics dashboards use an inverted pyramid, progressive rows and explicit missing data; Vault now does the same on Rankings, Market, Managers and Draft.

## 3. Rubric and before/after scores

Ten criteria, each scored 0-4 (0 absent/broken, 1 major failures, 2 partial with notable friction, 3 solid with some gaps, 4 strong and verified). Total is out of 40; percentages are total/40. Scores explain observed findings, not aesthetic taste. Math and data credibility stay 4 for pages whose pricing/grading/evidence behavior is unchanged and verified.

Criteria: VQ visual quality; UX ease of use/task flow; NAV navigation/IA; DISC discoverability/scent; A11Y accessibility; HIE information hierarchy; CON design consistency; FUN functionality; PERF density/performance; DATA math accuracy and data credibility.

| Page (file) | Before | After | Concrete evidence for the change |
|---|---:|---:|---|
| Landing / Index (`index.html`) | 28 | 33 | Resume card wraps and shows full league name/season; CTA is full-width on phones; error text uses the error component; consistent header/nav and touch sizing. Still depends on Sleeper public reads for league discovery. |
| Today Dashboard (`today.html`) | 22 | 32 | Removed banner and duplicate guidance; quick actions are a 2x2 grid; header shows "The League of Gold" fully at 390; h1 top 143px; 390 height 5,136 -> 4,791; tokens unify KPIs and cards. Desktop 2,796 tall remains dense. |
| Team Rankings (`app.html`) | 22 | 31 | League table no longer clips Archetype (breakpoint 1500px hides it earlier and it renders cleanly when space exists); consistent headings; 390 height 2,879; 0 page overflow at 320-1920. |
| Team Analyzer (`team-analyzer.html`) | 25 | 32 | Six-digit stat 156,355 no longer clips: mobile tile padding 8px and value font 16-23px clamps (measured 82px content = 82px box at 390); roster controls and drop-downs follow tokens/touch sizes; 390 height 2,953. |
| Player Rankings (`player_rankings.html`) | 20 | 31 | Removed the 70vh inner scroll trap; 30 initial players + "Show next 30"; mobile rows show Value/Market/PPG with a More player stats toggle; local sort row; full ARIA table roles kept. 390 height 13,707 -> 5,955; 1280 1,281 -> 2,820 because rows are shown, not hidden in a scroll box. |
| Compare (`compare.html`) | 20 | 32 | All four comparison tables fit 309px content width at 390 for two players (was horizontal clipping); short last names in headers; opponent/finish/gp hidden only in compact meta; keyboard-scroll region and hint appear only for 3+ players; empty first header now has a screen-reader "Measure" label. |
| Player Market (`market.html`) | 24 | 33 | Fixed all-players table: fixed 3-column mobile grid shows market rank, player, market value and paid-vs-similar line without clipping (previously the Market value column was off-screen). 25 mobile / 50 desktop initial rows; long method note is expandable; tabs scroll in one row. 390 height 6,650 -> 3,736; 1280 final 3,071. |
| Trade Calculator (`trade.html`) | 28 | 32 | Shared tokens/tabs/surfaces; custom searchable team/player pickers get 44px touch wrappers; header controls wrap cleanly; preserved calculator flow verified with Team 3 partner selection and URL state `a=1&b=3`. Desktop partner pane stays empty until a partner is chosen by design. |
| Trade Grades (`trade_grades.html`) | 25 | 31 | Cards use the design system, filters and sort chips wrap, touch targets enlarge, nothing overflows at 320-1920; 390 height 3,706. The 1280 single-column list is still long (6,273). |
| Managers (`managers.html`) | 21 | 32 | Mobile becomes labelled metric cards instead of a 16k-pixel table: 390 height 16,298 -> 6,871; first recorded-trades detail starts closed; desktop 1.2fr/1fr grid fits the comparison table beside the sticky inspector (535px client = 535px scroll width at 1280); search filters 10 -> 1; inspector opens "The Gambler". 1280 height 8,375 -> 3,949. |
| League Activity (`activity.html`) | 21 | 29 | Removed duplicate tag/title lines on trade, waiver and free-agent cards; desktop two-column feed at >=1200px cuts 1280 height 6,790 -> 4,288; "Open in Trade Grades" replaces "Graded view (if priced)"; mobile still long at 9,030 with 30 cards. |
| League History (`league_history.html`) | 22 | 31 | Mobile shows all 6 record columns and 5 head-to-head columns as compact labelled cards, so no column or PPG value is clipped; champion rows wrap; 22 franchise rows and 9 H2H rows render; 390 height 2,026 -> 4,298 (deliberate completeness tradeoff); desktop 1,647. |
| Draft Center (`draft.html`) | 23 | 29 | Tables wrap instead of clipping on desktop; class/team filters work; phones show 6 pick-ownership rows then "Show next 6". 390 height is still 8,586 after showing 6 picks because three 10-row boards become tall cards; desktop board columns still have unused whitespace. |
| Trade Database (`trade_database.html`) | 25 | 31 | Trade cards wrap full asset lists instead of ellipsis; tabs scroll in one row on phones; archive search methods and filters remain visible; 390 height 5,460; 0 overflow 320-1920. |
| Trade Lab (`trade_lab.html`) | 23 | 30 | Archive note and package-pricing research are now expandable; Observed team wins & PPG card no longer has an empty gap (50px box, 15px padding); tabs scroll in one row; 390 height 3,158 -> 2,600, 1280 1,425 -> 1,400. Still a dense research page for power users. |
| Playoffs (`playoffs.html`) | 25 | 31 | Long team names wrap on phones instead of truncating; row expansion works (aria-expanded true, detail panel appears); consistent tokens/nav; 390 height 1,819. |
| Weekly Recap (`weekly_recap.html`) | 24 | 29 | Related League Activity link moved inside main landmark; axe region violation cleared; shared nav/tokens. |
| Control Center (`status.html`) | 25 | 30 | Shared design tokens/table sizes/header; no API, collection or freshness logic changed. |
| How We Grade (`how_we_grade.html`) | 26 | 31 | Section navigation/tabs and accordions follow the system and touch sizing; methodology content preserved; no formula text changed. |
| Patch Notes (`patch_notes.html`) | 25 | 31 | Mobile search/filter controls now stack full-width instead of squeezing the search field; added the 2026-12-24 Vault 4.0 entry; tabs/tokens aligned. |
| Does It Work? (`proof.html`) | 27 | 31 | Shared shell, tokens and type scale; no claims/data changed. |
| Grade a Trade (`grade.html`) | 25 | 29 | Shared shell/tokens/touch sizing; legacy entry retained. |
| Offline (`offline.html`) | 28 | 31 | Shared header/type scale; offline guidance unchanged. |

All-page average: 24.1/40 before -> 31.0/40 after (+6.9 points, +17.2 percentage points).

## 4. Design system, IA and code changes

- **Tokens and components** (`vault.css`): graphite/gold surfaces, borders, radii (8px controls, 14px panels), shadows, Inter type scale, 11px minimum mobile fine print, buttons, inputs/selects, skeleton shimmer, empty/error treatments, `.vault-table` wrapping, badges/tabs, focus-visible ring, reduced-motion overrides. A late "VAULT 4.0 — ONE DESIGN SYSTEM" layer normalizes legacy pages without replacing validated logic.
- **Navigation and IA** (`vault-nav.js`): renamed destinations ("Team rankings", "Team Analyzer", "Player Market"), category tab "Teams", removed the first-visit tip banner and placed Quick tips inside `#v2Directory`, compact phone header, auto-scroll active workspace tab, More dialog with search and Alt+K, unique navigation labels. Workspace rows are wrapped in a labelled navigation landmark after axe found desktop uncontained content.
- **Page-level UX**: Ranking progressive list and mobile rows; Compare fit/hints/labels; Market table and methodology; Managers cards/closed details/grid; League History cards; Activity dedupe/two columns; Draft wrapping/mobile paging; Trade Database wrapping/tabs; Trade Lab details/cards; Playoffs wrapping; Patch Notes filter stack; Weekly Recap landmark; App link target; index resume/error styling.
- **Content and wording**: "Open in Trade Grades"; "Archive notes and grading history"; "How these market numbers work"; "Show next N picks · 6 of 40 shown"; "Team rankings" / "Team Analyzer" / "Player Market"; "Clinched a playoff spot" style status lines; no misleading new metric labels.
- **Test-only and documentation artifacts**: `docs/audit/vault4/` screenshots, this report, handoff text, roadmap entry and patch-note entry.

## 5. Visual and responsive testing

- Captured actual rendered full-page before/after screenshots for every major page at 390 and 1280; supporting pages at 390/1280 as listed in the folder. Baseline screenshots came from the pre-Vault-4 worktree (some had been refreshed on main for Managers, Grades, Draft and Trade).
- Chromium cloud-browser matrix measured document overflow for Today, Rankings, Compare, Managers, Market, Team Analyzer, History, Database, Draft and Trade at 320, 430, 768, 1024, 1920 (and 390/1280 elsewhere). Result: 0px horizontal overflow everywhere tested.
- Landscape 844x390 for Today, Market, Compare and Draft: 0px horizontal overflow; bottom navigation remains available.
- Header league title wraps in full at 320/390/430/1280/1920; compact picker is 112px (86px under 380) so the title is not squeezed to 63px.
- Known screenshot artifact: the fixed bottom bar appears mid-image in full-page captures; it is not an in-page overlap.
- Final heights at 390: Today 4,791; Team Rankings 2,879; Player Rankings 5,955; Compare 4,433; Managers 6,871; Market 3,736; Team 2,953; History 4,298; Database 5,460; Draft 8,586; Grades 3,706; Activity 9,030; Trade Lab 2,600; Playoffs 1,819. At 1280: Today 2,796; Player Rankings 2,820; Managers 3,949; Market 3,071; Activity 4,288; Trade Lab 1,400; History 1,647; Grades 6,273.

## 6. Accessibility checks

Automated: axe-core 4.10.2 injected into the rendered pages, rules `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`, `best-practice`. Final result: 0 violations on all 23 pages at 390, and on Today, Compare, Market, Managers, Trade, Database, Rankings, Team, History, Draft at 1280 where tested; production Today and Market at 390 also returned 0. Violations found and fixed during the pass:

- Today: duplicate navigation label (`landmark-unique`) -> Today toolbar renamed "Dashboard sections".
- Player Rankings: `<header>`/`<footer>` inside `role=main` (`landmark-banner`/`contentinfo`) -> changed to neutral containers.
- Compare: empty first table header -> visually hidden "Measure".
- App: Sleeper footer link target too small -> 24px minimum inline-flex target.
- Weekly Recap: callout outside landmarks (`region`) -> moved inside `<main>`.
- Today/Compare/Market at 1280: uncontained content outside landmarks -> workspace rows wrapped in a labelled navigation landmark.

Manual keyboard and motion checks in the cloud Chromium browser:

- Skip link "Skip to content" points to `#main`.
- More dialog (`#vnAllTools`): focus moves to the dialog title, 40 consecutive Tab presses stay inside the modal, Escape closes it and restores focus to the opener.
- Search "trade grades" inside More shows "Transactions · Trade Grades"; Enter navigates to `trade_grades.html`.
- Reduced-motion emulation (`prefers-reduced-motion: reduce`): computed animation duration 0.00001s, transition 0s, scroll behavior auto; skeleton shimmer animation disabled.
- Tap-target audit at 390: primary controls meet 40px (44px coarse-pointer) sizing; header picker input is 26px inside a 38px picker; searchable picker wrappers get 44px on coarse pointers. Remaining under-24px items are inline text links/player-name links in sentences and compact tables (WCAG 2.2 inline-link exception); this is recorded as a limitation, not claimed as fully resolved.

Semantics: one `main` landmark per page, labelled navigation landmarks, table scopes/headers, button `aria-expanded`/`aria-controls` for detail toggles, dialog `aria-labelledby`, live regions retained. No physical screen reader (VoiceOver/TalkBack/NVDA) was run.

## 7. Functional and journey checks

Unscripted-in-browser path checks on the preview hostname (Chromium, League of Gold `1313454100225990656`, Skat Pack team 1):

- Landing resumed saved league with full "The League of Gold • 2026" and Open league CTA.
- Trade Calculator: opened partner picker, picked "Team 3" from the searchable list, clicked category affordances, analysis text appeared, URL updated to `a=1&b=3`.
- Player Rankings: initial table rendered; "Show next 30 players" grew rendered rows (36 -> 67 including group rows); mobile Value sort reordered the first row.
- Player Market: All players tab showed 25 rows, "Show next 25 players (451 left)" grew to 50; Rising & cooling tab became selected.
- Compare: 3mo range button and Add a player control present; Head-to-head table rendered 13 rows and the first header's accessible label is "Measure".
- Managers at 390: search "Skat" reduced the table to 1 of 10 managers; toggle opened one inline detail panel with `aria-expanded=true`. At 1280: selecting the second manager updated the inspector heading to "The Gambler".
- League History: changing the franchise select changed the first head-to-head row; 22 record rows and 9 head-to-head rows rendered.
- Draft Center at 390: 6 pick rows initially, "Show next 6 picks · 6 of 40 shown" grew to 12; team filter reduced to 4 rows.
- Playoffs: clicking a row expanded details (aria-expanded true, detail count 1).
- More dialog search navigated to Trade Grades by Enter.
- No page errors occurred during these runs.

Regression checks run locally and passed: `check-core-loads.js`, `check-math.js`, `check-html-scripts.js`, `check-site-assets.js`, `check-sitewide-quality.js`, `check-product-audit.cjs`, `check-trade-outcomes.js`, `check-provisional-pnd.js`, `check-historical-strategy.cjs`, `check-competitive-intelligence.cjs`, `check-mixed-package-timing.js`, `check-gold-benchmark-timing.js`, `check-franchise-identity.cjs`, `check-sitewide-grading.cjs`, `check-coach-reality.cjs`, `check-coach-discover.cjs`, `check-phase-eleven.cjs`, `check-intelligence-integration.cjs`, `check-relative-growth.js`, `check-prospective-prices.js`, `check-valuation-tournament.js`, `check-package-tournament.js`, `check-confidence-shadow.js`, `check-manager-negotiation-evidence.cjs`, `check-simple-dashboard.cjs`, `check-audit-regressions.js`, `check-calculator-deep.js`, `check-leaguewide-parity.js`, `check-history-roster-evidence.js`, `check-historical-price-panel.cjs`, `check-league-history.js`, `check-manager-record-parity.js`, `check-trade-evidence.js`, `check-draft-activity.js`, `check-daily-history-recovery.cjs`, `check-product-audit.cjs`, `check-phase-two.cjs`, `check-phase-three.cjs`, `check-phase-four.cjs`, `check-grade-publication.cjs`, `check-season-integrity.cjs`, `check-phase-six.cjs`, `check-phase-seven.cjs`, `check-phase-nine.cjs`, `check-phase-nine-grades.cjs`, `check-phase-ten.cjs`, `check-nested-odds.cjs`, `check-crawl-guard.cjs`, `check-archive-release.cjs`, `check-published-routing.cjs`, `check-ktc-refresh.js`, `check-unified-sleeper.js`, `check-sleeper-paced-reader.cjs`, `stamp-assets.js --check`, and syntax checks for shared scripts. GitHub Actions `Check site code` run `51521682841` succeeded on `89d5fd32`, covering the remaining workflow steps including the 20-script trade regression group and refresh publish. `Browser UI smoke — Vault` run `51521682850` succeeded on `89d5fd32` (Chromium fixture suite `check-browser-ui.cjs` and `check-phase-two-browser.cjs`). Local Playwright Node tests were not run because the `playwright` module is not installed; the cloud Chromium browser was used instead.

## 8. Performance measurements

Lab single-run browser metrics after render (cloud Chromium, preview proxy). Cache state varied; timings are indicative only, not field data. Node counts and heights are deterministic in these runs.

| Page/view | DOM nodes | DCL ms | Load ms | Resources | Height px |
|---|---:|---:|---:|---:|---:|
| Today 390 | 549 | 290 | 293 | 25 | 4,791 |
| Today 1280 | 549 | 1,266 | 1,271 | 26 | 2,796 |
| Player Rankings 390 | 1,039 | 947 | 950 | 31 | 5,955 |
| Player Rankings 1280 | 1,042 | 495 | 497 | 29 | 2,820 |
| Compare 390 | 988 | 266 | 273 | 36 | 4,433 |
| Managers 390 | 1,637 | 259 | 265 | 52 | 6,871 |
| Player Market 390 | 2,288 | 260 | 264 | 39 | 3,736 |
| Player Market 1280 | 2,863 | 50 | 55 | 39 | 3,071 |
| Team Rankings 390 | 1,517 | 259 | 271 | 23 | 2,879 |

No before performance baseline exists; comparisons are page-height/density measures, not speed claims. No new dependencies, fonts, analytics or paid services were added. Production uses the existing static Pages cache-busted stamps (`vault.css?v=2a16fb67`, `vault-nav.js?v=a555b5f3`).

## 9. Release, deployment and live verification

- Feature branch `feature/vault-4-design` at `fe8e06db` pushed to origin.
- Fast-forward merged into local `main` at `89d5fd32`; `origin/main` had scheduled data commits, so merged `FETCH_HEAD` into `main` at `89d5fd32` and pushed. Scheduled data commits `6f21fd54`, `68686a7b` and `a1ded8be` contain no Vault 4.0 code edits.
- GitHub Actions on `89d5fd32`: Check site code run `51521682841` success; Browser UI smoke run `51521682850` success; Control source receipts run `51521682832` success. Pages builds for `89d5fd32` (run 4607) and `68686a7b` (run 4608) were cancelled when newer scheduled commits superseded them. Pages build and deployment run `51521817044` (run 4609) completed successfully on descendant `a1ded8be`.
- Live verification against `https://jacobpalmer60-coder.github.io/vault/` on 2026-12-24 (Chromium, League of Gold, Skat Pack):
  - Today 390: title "Your Team Today — The Vault", full header "The League of Gold", h1 "Skat Pack", 0 horizontal overflow, height 4,791, assets `vault.css?v=2a16fb67` and `vault-nav.js?v=a555b5f3`, axe 0 violations.
  - Market 390: 25 all-player rows, height 3,736, 0 overflow, axe 0 violations.
  - League History 390: 9 head-to-head rows, height 4,298, 0 overflow.
  - Managers 1280: comparison table fits (scroll width <= client width), height 3,949, 0 overflow.
  - No page errors; screenshots saved as `docs/audit/vault4/after/live-today-390.png` and `live-managers-1280.png`.
- Documentation/patch-notes commit `100fc139` was merged into `main` at `acbc6f3c` and pushed. Check site code run `51523027878` and Browser UI smoke run `51523027952` succeeded on `acbc6f3c`. Pages build and deployment run 4613 (id `51523171992`) completed successfully on descendant `a0b24c9c`; live `patch_notes.html` contains the 2026-12-24 Vault 4.0 entry and `docs/audit/vault4/VAULT4_AUDIT.md` returns HTTP 200. A short docs-only receipt commit follows this line; no code edits are included.

## 10. Remaining limitations

1. Browser coverage is Chromium-only in a cloud browser. No physical iOS/Android devices, Safari/Firefox, VoiceOver/TalkBack/NVDA, or real notch/safe-area hardware checks.
2. No moderated usability sessions or quantitative task metrics; before/after scores are expert rubric judgments with concrete evidence.
3. Draft Center (8,586px at 390) and League Activity (9,030px at 390) remain long pages. Desktop Trade Grades is a long single column (6,273px) and Draft Center desktop columns still have unused whitespace.
4. Many inline player/team links remain under 24px tall; WCAG 2.2 inline-link exception applies, but larger hit areas would help touch users.
5. Performance numbers are single-run lab samples with cache variance; no Lighthouse/field-data baseline; production data JSON parse/render cost not isolated.
6. No independent review of the excluded lifecycle/crawler work; it stays off this release branch.
7. Screenshot baseline for a few pages came from the pre-Vault-4 worktree with refreshed main captures for Managers, Grades, Draft and Trade; not every supporting page had a unique before capture at 320-1920.

## 11. Exact recommended next steps

1. Run real-device QA on iOS Safari and Android Chrome: bottom bar reach, sheet scroll with keyboard open, safe-area insets, landscape, picker focus and tap latency. Run VoiceOver/TalkBack/NVDA passes on Rankings, Compare, Trade Calculator and More.
2. Shorten the two longest phone pages: add a mobile summary + collapsed 10-row board sections on Draft Center, and a "Show 15" first page on Activity. Consider a two-column desktop Trade Grades feed and a balanced Draft desktop grid.
3. Increase hit areas for dense player/team links and table rows (24px minimum, 44px preferred) without adding visual weight.
4. Measure production with Lighthouse/WebPageTest at 390 and 1280 and record LCP/INP/CLS for Today, Rankings, Market and Trade Calculator; track data JSON transfer separately.
5. Add automated axe-core and screenshot checks for the 23 pages and key widths to CI; add regression assertions for header wrapping, Market column fit, Managers table fit and mobile card tables.
6. Run 5-8 moderated task tests (new manager, contender, rebuilder, commissioner) and replace rubric estimates with observed completion time/success findings; investigate whether Trade Lab should split its archive notes from live tools.
7. Keep the lifecycle/crawler branch separate until independent review; do not change Vault Values, grading weights or collection from this design release.
