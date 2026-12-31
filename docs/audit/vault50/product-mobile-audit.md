# Vault 5.0 product, mobile and accessibility audit

Generated: 2026-12-31T07:58:21.777Z · Chromium 161.0.8219.4 · 24 pages × 8 widths = 192 populated loads

## Scope and method

- Local static server on port 5292; deterministic populated 10-team Superflex fixture built from checked-in KTC, Sleeper player and projection data; Sleeper API mocked; all external requests aborted.
- All 24 tracked pages audited at 320, 375, 390, 430, 768, 1024, 1280 and 1920 px unless the run was narrowed. Missing-league 404 state at 390px and delayed-loading probes on six key pages.
- Screenshots are captured in the default state before axe or keyboard interaction, at 390 (full page) and 1280 (viewport). axe-core WCAG A/AA + best-practice runs at 390/1280; the first 10 Tab stops and computed focus rings are recorded, and the interaction suite adds keyboard activation, Escape dialog, checkbox label, watchlist Space and bounded long-session checks.
- Standalone touch targets are measured at 44px; inline text anchors and inline player-name mentions are counted separately. Searchable-picker wrappers and wrapping/associated checkbox labels are measured as their effective pointer target. Also checked: table scroll containment, horizontal overflow, unnamed controls, duplicate IDs, headings, progressive-disclosure `<details>`, primary action above fold.

## Summary

{
  "loads": 192,
  "pagesAtAllWidths": 24,
  "overflowLoads": 0,
  "overflowPages": [],
  "unnamedControlPages": [],
  "smallTargetLoads": 92,
  "smallTargetLoadsAllWidths": 92,
  "smallTargetLoadsPhone": 0,
  "axeViolationLoads": 0,
  "axeViolations": [],
  "pageErrorLoads": 0,
  "missingProblemShown": 16,
  "missingTotal": 18,
  "loadingProbes": 6,
  "interactionChecksPassed": 11,
  "interactionChecksFailed": 0,
  "keyboardNoVisibleRingLoads": 0,
  "timings": {
    "domMsMedian": 141,
    "domMsMax": 389,
    "bytesMedianKB": 3191
  }
}

## Key findings

- **Populated-page errors:** 0 runtime page errors across all populated loads; the previous Playoffs `weekPossibilities` undefined `pf` ReferenceError is absent at all widths.
- **Duplicate DOM IDs:** none detected on the audited populated pages at any width; Managers lifecycle `lc-branch-*` tokens are unique across rendered instances.
- **Managers lifecycle density:** the 390px Managers page is 9270px tall and exposes 0 standalone controls under 44px. All counted standalone controls meet 44px at 390px; page length and progressive disclosure remain density observations.
- **Mobile lengths:** longest 390px pages: patch_notes (9287px), managers (9270px), player_rankings (7858px), trade (7222px), activity (6172px), team-analyzer (5989px), today (5728px), trade_database (5442px). Put the conclusion/action first and keep detailed evidence collapsed.
- **Touch targets:** No standalone control under 44px remains at phone widths (320-430) in the populated fixture (previous pass: 24 pages / 36 medium candidate rows). Summaries, primary buttons, selects, date inputs, nav More, action links and wrapping/associated checkbox labels meet the 44px target at <=639px; inline text mentions are counted separately and compact desktop controls above phone widths are not phone-width failures.
- **Positive verification:** 0 horizontal-overflow loads, 0 runtime page errors, 0 unnamed controls, 0 axe violations at 390/1280, all wide tables contained in scroll regions, focus rings present in the first 10 Tab stops, and missing-league states show an explanation on 16/18 probes (remaining pages are pages without a league error requirement or still on loading text).

## Prioritized defects and observations

No automated defect rows were identified in the sampled fixture; manual subjective review still required.

## Interaction resilience: keyboard, focus and long session

Checks: **11/11** passed. Fixed 390x844 viewport, deterministic Sleeper fixture, bounded multi-page session; Chromium only.

- PASS — home first Tab focuses the visible skip link
- PASS — home skip link moves focus to main content
- PASS — shared nav pages expose exactly one skip link
- PASS — today first 12 Tab stops have visible focus rings
- PASS — details summary toggles with Enter
- PASS — market player card opens and Escape closes it
- PASS — transition checkbox label is a >=44px target that toggles on tap
- PASS — watchlist button activates with Space and toggles aria-pressed
- PASS — long-session navigation has no runtime page errors
- PASS — long-session navigation has no duplicate DOM IDs
- PASS — long-session DOM and localStorage stay bounded

```json
{
  "cycles": 4,
  "routes": 4,
  "loads": 32,
  "interactions": 4,
  "durationMs": 23125,
  "maxDomNodes": 767,
  "maxStorageKeys": 6,
  "maxStorageBytes": 286,
  "storageGrowthBytes": 0,
  "duplicateIdRuns": [],
  "pageErrors": [],
  "heapMB": 202.18
}
```

## Manual screenshot review (48 pre-fix images)

- All 48 existing 390/1280 screenshots were inspected. The previous captures were taken after keyboard testing, so the focused skip link, open team combobox and shifted fixed header obscured content (most visibly index, league_history, playoffs, weekly_recap, status, today, team-analyzer, trade_lab and transition). Capture order is now screenshot-first; duplicate skip links were removed.
- Real fixes from visual review: duplicate skip link removed and shared skip link now resolves div#main/role=main pages; team picker/skip-link capture pollution removed; nav More target enlarged to 44px; standalone links/buttons/dates/checkbox labels enlarged; lifecycle and table links raised to 44px; offline Retry/Home buttons, status and trade-database archive links, grade home link, and index footer links now meet 44px height.
- Additional responsive fixes from re-review of regenerated screenshots: Team Rankings footer no longer appears above standings on phones (mobile flex order); 320px historical-player input no longer collapses to 9px; Weekly Recap stat-tile names wrap instead of truncating.
- Remaining dense table player-card icons, inline player-name mentions and compact lifecycle rows are measured after the fixes; truly inline text links remain separately classified/non-failing, while any remaining standalone control under 44px stays listed in defect rows.

## Page overview (390px / 1280px)

| Page | 390 load ms | 390 req / KB | 390 doc height | 390 overflow | 390 small targets | 1280 load ms | 1280 overflow | axe violations (390/1280) | first 390 action | details |
|---|---:|---|---:|---:|---:|---:|---:|---|---|---|
| index | 423 | 8 / 861.8 | 1159 | 0 | 0 | 398 | 0 | 0 / 0 | Open league → | 1/0 open |
| offline | 326 | 1 / 2.6 | 844 | 0 | 0 | 330 | 0 | 0 / 0 | Retry connection | 0/0 open |
| patch_notes | 476 | 10 / 1073.2 | 9287 | 0 | 0 | 439 | 0 | 0 / 0 | Show older changes (below fold) | 0/0 open |
| how_we_grade | 494 | 10 / 895.9 | 5166 | 0 | 0 | 430 | 0 | 0 / 0 | Open all sections | 13/0 open |
| proof | 435 | 11 / 845.7 | 1150 | 0 | 0 | 441 | 0 | 0 / 0 | Skip to main content | 1/0 open |
| status | 4621 | 13 / 904.9 | 2295 | 0 | 0 | 4616 | 0 | 0 / 0 | Refresh counts | 13/0 open |
| today | 983 | 53 / 3397.2 | 5728 | 0 | 0 | 884 | 0 | 0 / 0 | Overview | 8/0 open |
| app | 957 | 23 / 3162.2 | 2992 | 0 | 0 | 857 | 0 | 0 / 0 | Refresh | 1/0 open |
| team-analyzer | 1697 | 48 / 7069.7 | 5989 | 0 | 0 | 1738 | 0 | 0 / 0 | Overview | 7/0 open |
| league_history | 572 | 31 / 1005.6 | 1900 | 0 | 0 | 471 | 0 | 0 / 0 | Skip to main content | 0/0 open |
| playoffs | 473 | 23 / 3104.8 | 2496 | 0 | 0 | 555 | 0 | 0 / 0 | 1B Bye WeekNeeds 14 more wins to c | 0/0 open |
| weekly_recap | 839 | 40 / 3191 | 1250 | 0 | 0 | 742 | 0 | 0 / 0 | Share image | 0/0 open |
| activity | 550 | 35 / 2351 | 6172 | 0 | 0 | 578 | 0 | 0 / 0 | Refresh feed | 16/0 open |
| draft | 808 | 24 / 3408 | 5251 | 0 | 0 | 780 | 0 | 0 / 0 | Refresh data | 18/0 open |
| managers | 1932 | 52 / 7844.1 | 9270 | 0 | 0 | 1536 | 0 | 0 / 0 | Refresh Sleeper trades | 33/2 open |
| trade_grades | 1221 | 68 / 7998.5 | 1993 | 0 | 0 | 1192 | 0 | 0 / 0 | All trades | 0/0 open |
| market | 657 | 39 / 11334 | 3925 | 0 | 0 | 604 | 0 | 0 / 0 | Look up a player | 1/0 open |
| player_rankings | 1727 | 29 / 13326.3 | 7858 | 0 | 0 | 1591 | 0 | 0 / 0 | All | 0/0 open |
| compare | 2194 | 34 / 13908.8 | 4742 | 0 | 0 | 1879 | 0 | 0 / 0 | Share | 0/0 open |
| trade | 808 | 68 / 8283 | 7222 | 0 | 0 | 567 | 0 | 0 / 0 | Paste a trade | 7/1 open |
| grade | 433 | 11 / 1042.1 | 844 | 0 | 0 | 443 | 0 | 0 / 0 | Superflex | 0/0 open |
| trade_database | 723 | 18 / 2077.1 | 5442 | 0 | 0 | 712 | 0 | 0 / 0 | Trades | 5/1 open |
| trade_lab | 576 | 31 / 3453.6 | 2825 | 0 | 0 | 571 | 0 | 0 / 0 | Summary (below fold) | 5/0 open |
| transition | 758 | 22 / 3372.3 | 4720 | 0 | 0 | 779 | 0 | 0 / 0 | Reload active league | 1/0 open |

## Missing-evidence and loading probes

| Page | 404 problem shown | 404 overflow | visible error text | loading snapshot |
|---|---:|---:|---|---|
| today | yes | 0 | Skip to main content Your league Dashboard Dashboard Weekly recap Home League Trade Market More FRON | — |
| app | yes | 0 | Skip to main content Your league Team rankings Teams Managers Transactions Seasons Draft Commissione | Syncing league... |
| team-analyzer | yes | 0 | Skip to main content Your league Team rankings Teams Managers Transactions Seasons Draft Commissione | Loading league… |
| league_history | yes | 0 | Skip to main content Your league Seasons Teams Managers Transactions Seasons Draft Commissioner tran | — |
| playoffs | yes | 0 | Skip to main content Your league Seasons Teams Managers Transactions Seasons Draft Commissioner tran | — |
| weekly_recap | yes | 0 | Skip to main content Your league Dashboard Dashboard Weekly recap Home League Trade Market More Want | — |
| activity | yes | 0 | Skip to main content Your league Transactions Teams Managers Transactions Seasons Draft Commissioner | — |
| draft | yes | 0 | Skip to main content Your league Draft Teams Managers Transactions Seasons Draft Commissioner transi | Skip to main content Your league Draft Teams Managers Transactions Seasons Draft Commissioner transition Home  |
| managers | yes | 0 | Couldn't reach Sleeper or The Vault's data just now. Check your connection and refresh the page. | Loading player database and trade history… |
| trade_grades | yes | 0 | Couldn't reach Sleeper or The Vault's data just now. Check your connection and refresh the page. | — |
| market | yes | 0 | Skip to main content Your league Player Market Player Market Trade Database Trade Lab Market & profi | Loading… |
| player_rankings | yes | 0 | Skip to main content Your league Player Market Player Market Trade Database Trade Lab Market & profi | — |
| compare | yes | 0 | Skip to main content Your league Player Market Player Market Trade Database Trade Lab Market & profi | — |
| trade | yes | 0 | Skip to main content Your league Trade Calculator Home League Trade Market More Trade Calculator Cou | Skip to main content Your league Trade Calculator Home League Trade Market More Trade Calculator Connecting... |
| grade | no | 0 | Skip to main content The Vault Grade a Trade No league needed. Pick your format and add both sides.  | — |
| trade_database | yes | 0 | Skip to main content Your league Trade Database Player Market Trade Database Trade Lab Home League T | — |
| trade_lab | no | 0 | Skip to main content Your league Trade Lab Player Market Trade Database Trade Lab Home League Trade  | — |
| transition | yes | 0 | Active league snapshot unavailable: Sleeper 404. You can still import a hypothetical snapshot JSON b | — |

## Product and hierarchy observations

- Trade workspace overlap: `trade_lab.html` and `trade_database.html` remain separate destinations with different headings and data scopes; both retain deep links and shared nav. A merge was not attempted because owner docs previously chose separate routes; navigation copy should make the distinction explicit.
- Simple-first hierarchy: each page was measured for visible H1, primary action above the fold and disclosure count. Populated pages that render dynamic headings may show empty static H1 until data arrives; confirm the first screen says what the page is for before detailed tables.
- Overlapping analytics pages (`today`, `team-analyzer`, `app`, `managers`, `trade_grades`, `trade`, `trade_lab`, `trade_database`, `market`, `player_rankings`, `compare`) share the same graphite/gold shell and nav; this audit checks clarity and target sizes, not subjective visual polish.

## Limitations

- Local static server and mocked Sleeper API; this is fixture verification, not a live Sleeper league or production CDN measurement.
- Chromium only in this run; WebKit/Safari, physical devices, screen readers, zoom/reflow beyond 200%, and real network throttling were not tested.
- Screenshots use local fallback fonts because external font requests are blocked.
- Axe-core automated checks do not prove usability or complete WCAG conformance; human review remains required.
- Per-load keyboard probe records first 10 Tab stops at 390/1280; the interaction suite adds targeted activation, Escape and modal checks, not every widget state.
- Touch-target classification treats inline text anchors and inline player-name mentions separately; compact desktop controls above phone widths remain below 44px by design and are reported as counts, not phone-width failures.
- State probes cover a 404 league response at 390px and a delayed-loading snapshot on six key pages; error handling after mid-session failures, offline mode and auth-like states are not exhaustive.

