# Vault 5.0 product, mobile and accessibility audit

Generated: 2026-12-31T06:22:35.538Z · Chromium 161.0.8219.4 · 24 pages × 8 widths = 192 populated loads

## Scope and method

- Local static server on port 5292; deterministic populated 10-team Superflex fixture built from checked-in KTC, Sleeper player and projection data; Sleeper API mocked; all external requests aborted.
- All 24 tracked pages audited at 320, 375, 390, 430, 768, 1024, 1280 and 1920 px unless the run was narrowed. Missing-league 404 state at 390px and delayed-loading probes on six key pages.
- axe-core WCAG A/AA + best-practice at 390/1280; first 10 Tab stops and computed focus ring; standalone touch targets <44px; table scroll containment; horizontal overflow; unnamed controls; duplicate IDs; headings; progressive-disclosure `<details>`; primary action above fold.

## Summary

{
  "loads": 192,
  "pagesAtAllWidths": 24,
  "overflowLoads": 0,
  "overflowPages": [],
  "unnamedControlPages": [],
  "smallTargetLoads": 192,
  "axeViolationLoads": 0,
  "axeViolations": [],
  "pageErrorLoads": 0,
  "missingProblemShown": 16,
  "missingTotal": 18,
  "loadingProbes": 6,
  "timings": {
    "domMsMedian": 154,
    "domMsMax": 522,
    "bytesMedianKB": 3184.2
  }
}

## Key findings

- **Populated-page errors:** 0 runtime page errors across all populated loads; the previous Playoffs `weekPossibilities` undefined `pf` ReferenceError is absent at all widths.
- **Duplicate DOM IDs:** none detected on the audited populated pages at any width; Managers lifecycle `lc-branch-*` tokens are unique across rendered instances.
- **Managers lifecycle density:** the 390px Managers page is 9230px tall and exposes 34 standalone controls under 44px. Remaining compact links and dense lifecycle rows are candidates for further progressive disclosure.
- **Mobile lengths:** longest 390px pages: patch_notes (9287px), managers (9230px), player_rankings (7858px), trade (6532px), team-analyzer (6055px), activity (6028px), today (5440px), trade_database (5427px). Put the conclusion/action first and keep detailed evidence collapsed.
- **Touch targets:** 24 pages still contain at least one standalone control under 44px at phone widths (commonly inline-style text links, dense checkbox/picker rows, and compact filters). Summaries, primary buttons, selects and inputs are raised to 44px at <=639px; remaining inline links are reported as candidates, not automatic failures.
- **Positive verification:** 0 horizontal-overflow loads, 0 runtime page errors, 0 unnamed controls, 0 axe violations at 390/1280, all wide tables contained in scroll regions, focus rings present in the first 10 Tab stops, and missing-league states show an explanation on 16/18 probes (remaining pages are pages without a league error requirement or still on loading text).

## Prioritized defects and observations

- **medium** · small standalone touch target · managers @ 320,375,390,430px: a "9/15/2026 · Mike Washington Jr., 2028 2nd" 236x39px Fix: Increase target padding or use a full-row/≥44px button (keep inline text links exempt).
- **medium** · small standalone touch target · managers @ 320,375,390,430px: a "11/10/2026 · Jacory Croskey-Merritt, 2027 2nd" 236x39px Fix: Increase target padding or use a full-row/≥44px button (keep inline text links exempt).
- **medium** · small standalone touch target · offline @ 320,375,390,430px: button "Retry connection" 171x43px Fix: Increase target padding or use a full-row/≥44px button (keep inline text links exempt).
- **medium** · small standalone touch target · compare @ 320,375,390,430px: input#dateFrom "From" 146x36px Fix: Increase target padding or use a full-row/≥44px button (keep inline text links exempt).
- **medium** · small standalone touch target · compare @ 320,375,390,430px: input#dateTo "To" 146x36px Fix: Increase target padding or use a full-row/≥44px button (keep inline text links exempt).
- **medium** · small standalone touch target · draft @ 320,375,390,430px: a "Scrooge McDucks" 158x32px Fix: Increase target padding or use a full-row/≥44px button (keep inline text links exempt).
- **medium** · small standalone touch target · draft @ 320,375,390,430px: a "Super bo or bust" 152x32px Fix: Increase target padding or use a full-row/≥44px button (keep inline text links exempt).
- **medium** · small standalone touch target · draft @ 320,375,390,430px: a "Vacant roster 7" 140x32px Fix: Increase target padding or use a full-row/≥44px button (keep inline text links exempt).
- **medium** · small standalone touch target · status @ 320,375,390,430px: a "Cloudflare account & quota usage" 219x20px Fix: Increase target padding or use a full-row/≥44px button (keep inline text links exempt).
- **medium** · small standalone touch target · activity @ 320,375,390,430px: a "Open this team in the 2026 Sleeper season" 130x32px Fix: Increase target padding or use a full-row/≥44px button (keep inline text links exempt).
- **medium** · small standalone touch target · draft @ 320,375,390,430px: a "Big Nix Energy" 130x32px Fix: Increase target padding or use a full-row/≥44px button (keep inline text links exempt).
- **medium** · small standalone touch target · activity @ 320,375,390,430px: a "Open in Trade Grades" 129x32px Fix: Increase target padding or use a full-row/≥44px button (keep inline text links exempt).
- **medium** · small standalone touch target · draft @ 320,375,390,430px: a "Mean Machine" 129x32px Fix: Increase target padding or use a full-row/≥44px button (keep inline text links exempt).
- **medium** · small standalone touch target · compare @ 320,375,390,430px: span "Bijan Robinson" 168x24px Fix: Increase target padding or use a full-row/≥44px button (keep inline text links exempt).
- **medium** · small standalone touch target · draft @ 320,375,390,430px: a "The Gambler" 115x32px Fix: Increase target padding or use a full-row/≥44px button (keep inline text links exempt).
- **medium** · small standalone touch target · offline @ 320,375,390,430px: a "Home" 84x43px Fix: Increase target padding or use a full-row/≥44px button (keep inline text links exempt).
- **medium** · small standalone touch target · compare @ 320,375,390,430px: span "Jahmyr Gibbs" 149x24px Fix: Increase target padding or use a full-row/≥44px button (keep inline text links exempt).
- **medium** · small standalone touch target · draft @ 320,375,390,430px: a "TURBONUTZ" 111x32px Fix: Increase target padding or use a full-row/≥44px button (keep inline text links exempt).
- **medium** · small standalone touch target · draft @ 320,375,390,430px: a "Salt Factory" 109x32px Fix: Increase target padding or use a full-row/≥44px button (keep inline text links exempt).
- **medium** · small standalone touch target · app @ 320,375,390,430px: a "What do these numbers mean?" 190x18px Fix: Increase target padding or use a full-row/≥44px button (keep inline text links exempt).
- **medium** · small standalone touch targets (page summary) · trade @ 320,375,390,430px: up to 96 controls under 44px; tags {"input":95,"button":1}; examples: button#vnMore "More pages" 40x40 | input "Your team" 50x26 | input#cPreserveDepth "Preserve positional depth" 13x13 | button#vnMore "More pages" 40x40 | input "Your team" 50x26 Fix: Enlarge standalone buttons/selects or rely on full-row controls; keep inline text links exempt and review dense picker/checkbox lists.
- **medium** · small standalone touch targets (page summary) · draft @ 320,375,390,430px: up to 54 controls under 44px; tags {"input":11,"button":1,"a":42}; examples: a "Scrooge McDucks" 158x32 | a "Super bo or bust" 152x32 | a "Vacant roster 7" 140x32 | a "Scrooge McDucks" 158x32 | a "Super bo or bust" 152x32 Fix: Enlarge standalone buttons/selects or rely on full-row controls; keep inline text links exempt and review dense picker/checkbox lists.
- **medium** · small standalone touch targets (page summary) · player_rankings @ 320,375,390,430px: up to 36 controls under 44px; tags {"input":1,"button":35}; examples: button "All" 42x44 | button "TE" 42x44 | button "All" 42x44 | button "All" 42x44 | button "TE" 42x44 Fix: Enlarge standalone buttons/selects or rely on full-row controls; keep inline text links exempt and review dense picker/checkbox lists.
- **medium** · small standalone touch targets (page summary) · managers @ 320,375,390,430px: up to 34 controls under 44px; tags {"input":1,"button":29,"a":4}; examples: a "9/15/2026 · Mike Washington " 236x39 | a "11/10/2026 · Jacory Croskey-" 236x39 | a "How grading works" 125x20 | a "11/10/2026 · Jacory Croskey-" 291x39 | a "9/15/2026 · Mike Washington " 271x20 Fix: Enlarge standalone buttons/selects or rely on full-row controls; keep inline text links exempt and review dense picker/checkbox lists.
- **medium** · small standalone touch targets (page summary) · market @ 320,375,390,430px: up to 30 controls under 44px; tags {"input":1,"button":3,"a":1,"span":25}; examples: button "All" 43x44 | button "TE" 42x44 | a "How it works" 85x20 | button "All" 43x44 | button "TE" 42x44 Fix: Enlarge standalone buttons/selects or rely on full-row controls; keep inline text links exempt and review dense picker/checkbox lists.
- **medium** · small standalone touch targets (page summary) · compare @ 320,375,390,430px: up to 25 controls under 44px; tags {"input":3,"button":20,"span":2}; examples: input#dateFrom "From" 146x36 | input#dateTo "To" 146x36 | span "Bijan Robinson" 168x24 | input#dateFrom "From" 146x36 | input#dateTo "To" 146x36 Fix: Enlarge standalone buttons/selects or rely on full-row controls; keep inline text links exempt and review dense picker/checkbox lists.
- **medium** · small standalone touch targets (page summary) · activity @ 320,375,390,430px: up to 23 controls under 44px; tags {"input":1,"button":1,"a":21}; examples: a "Open this team in the 2026 S" 130x32 | a "Open this team in the 2026 S" 130x32 | a "Open in Trade Grades" 129x32 | a "Open this team in the 2026 S" 130x32 | a "Open this team in the 2026 S" 130x32 Fix: Enlarge standalone buttons/selects or rely on full-row controls; keep inline text links exempt and review dense picker/checkbox lists.
- **medium** · small standalone touch targets (page summary) · transition @ 320,375,390,430px: up to 23 controls under 44px; tags {"input":22,"button":1}; examples: button#vnMore "More pages" 40x40 | input "Your team" 50x26 | input "Dissolve this franchise" 18x18 | button#vnMore "More pages" 40x40 | input "Your team" 50x26 Fix: Enlarge standalone buttons/selects or rely on full-row controls; keep inline text links exempt and review dense picker/checkbox lists.
- **medium** · small standalone touch targets (page summary) · trade_lab @ 320,375,390,430px: up to 15 controls under 44px; tags {"input":1,"button":1,"a":13}; examples: a "How we use it" 92x20 | a "See it" 40x44 | a "See it" 40x44 | a "How we use it" 92x20 | a "See it" 40x44 Fix: Enlarge standalone buttons/selects or rely on full-row controls; keep inline text links exempt and review dense picker/checkbox lists.
- **medium** · small standalone touch targets (page summary) · trade_database @ 320,375,390,430px: up to 14 controls under 44px; tags {"input":2,"button":8,"a":4}; examples: a "2024 archive (46 MB)" 138x20 | a "2025 archive (60 MB)" 138x20 | a "2026 archive (54 MB)" 138x20 | a "2024 archive (46 MB)" 138x20 | a "2025 archive (60 MB)" 138x20 Fix: Enlarge standalone buttons/selects or rely on full-row controls; keep inline text links exempt and review dense picker/checkbox lists.
- **medium** · small standalone touch targets (page summary) · today @ 320,375,390,430px: up to 12 controls under 44px; tags {"input":1,"button":1,"a":3,"span":7}; examples: a "Team Analyzer ↗" 100x28 | span "Wan'Dale Robinson" 68x37 | a "Trade Coach ↗" 87x28 | a "Team Analyzer ↗" 100x28 | span "Wan'Dale Robinson" 68x37 Fix: Enlarge standalone buttons/selects or rely on full-row controls; keep inline text links exempt and review dense picker/checkbox lists.
- **medium** · small standalone touch targets (page summary) · app @ 320,375,390,430px: up to 9 controls under 44px; tags {"input":1,"button":2,"a":6}; examples: a "What do these numbers mean?" 190x18 | a "Bye Week" 118x23 | a "Skat Pack" 118x17 | a "What do these numbers mean?" 190x18 | a "Bye Week" 146x23 Fix: Enlarge standalone buttons/selects or rely on full-row controls; keep inline text links exempt and review dense picker/checkbox lists.
- **medium** · small standalone touch targets (page summary) · trade_grades @ 320,375,390,430px: up to 5 controls under 44px; tags {"input":1,"button":2,"a":2}; examples: a#methodLink "How grading works" 125x20 | button "Every completed trade, any v" 39x44 | a "View all activity" 93x18 | a#methodLink "How grading works" 125x20 | button "Every completed trade, any v" 39x44 Fix: Enlarge standalone buttons/selects or rely on full-row controls; keep inline text links exempt and review dense picker/checkbox lists.
- **medium** · small standalone touch targets (page summary) · status @ 320,375,390,430px: up to 4 controls under 44px; tags {"input":1,"button":1,"a":2}; examples: a "Cloudflare account & quota u" 219x20 | button#vnMore "More pages" 40x40 | a "GitHub jobs" 76x20 | a "Cloudflare account & quota u" 219x20 | button#vnMore "More pages" 40x40 Fix: Enlarge standalone buttons/selects or rely on full-row controls; keep inline text links exempt and review dense picker/checkbox lists.
- **medium** · small standalone touch targets (page summary) · index @ 320,375,390,430px: up to 3 controls under 44px; tags {"a":3}; examples: a "Research & limitations" 133x18 | a "Quick trade check" 110x18 | a "How we grade" 86x18 | a "Research & limitations" 133x18 | a "Quick trade check" 110x18 Fix: Enlarge standalone buttons/selects or rely on full-row controls; keep inline text links exempt and review dense picker/checkbox lists.
- **medium** · small standalone touch targets (page summary) · how_we_grade @ 320,375,390,430px: up to 3 controls under 44px; tags {"input":1,"button":1,"a":1}; examples: button#vnMore "More pages" 40x40 | a "VORP" 36x44 | input "Your team" 50x26 | button#vnMore "More pages" 40x40 | a "VORP" 36x44 Fix: Enlarge standalone buttons/selects or rely on full-row controls; keep inline text links exempt and review dense picker/checkbox lists.

## Page overview (390px / 1280px)

| Page | 390 load ms | 390 req / KB | 390 doc height | 390 overflow | 390 small targets | 1280 load ms | 1280 overflow | axe violations (390/1280) | first 390 action | details |
|---|---:|---|---:|---:|---:|---:|---:|---|---|---|
| index | 451 | 7 / 804.4 | 1133 | 0 | 3 | 411 | 0 | 0 / 0 | Open league → | 1/0 open |
| offline | 370 | 1 / 2.5 | 844 | 0 | 2 | 324 | 0 | 0 / 0 | Retry connection | 0/0 open |
| patch_notes | 668 | 11 / 1071.6 | 9287 | 0 | 2 | 432 | 0 | 0 / 0 | Show older changes (below fold) | 0/0 open |
| how_we_grade | 487 | 10 / 894.4 | 5166 | 0 | 3 | 428 | 0 | 0 / 0 | Open all sections | 13/0 open |
| proof | 534 | 11 / 844.1 | 1126 | 0 | 2 | 433 | 0 | 0 / 0 | Skip to main content | 1/0 open |
| status | 4688 | 13 / 903.3 | 2295 | 0 | 4 | 4616 | 0 | 0 / 0 | Refresh counts | 13/0 open |
| today | 1143 | 54 / 3390.4 | 5440 | 0 | 12 | 858 | 0 | 0 / 0 | Overview | 8/0 open |
| app | 1437 | 23 / 3155.2 | 2909 | 0 | 9 | 805 | 0 | 0 / 0 | Refresh | 1/0 open |
| team-analyzer | 2781 | 48 / 7062.8 | 6055 | 0 | 2 | 2080 | 0 | 0 / 0 | Overview | 8/0 open |
| league_history | 496 | 31 / 998.9 | 1900 | 0 | 2 | 463 | 0 | 0 / 0 | Skip to main content | 0/0 open |
| playoffs | 493 | 23 / 3098 | 2271 | 0 | 2 | 445 | 0 | 0 / 0 | 1B Bye WeekNeeds 14 more wins to c | 0/0 open |
| weekly_recap | 970 | 40 / 3184.2 | 1212 | 0 | 2 | 814 | 0 | 0 / 0 | Share image | 0/0 open |
| activity | 814 | 35 / 2349.4 | 6028 | 0 | 23 | 572 | 0 | 0 / 0 | Refresh feed | 16/0 open |
| draft | 778 | 24 / 3406.4 | 5203 | 0 | 54 | 812 | 0 | 0 / 0 | Refresh data | 18/0 open |
| managers | 1748 | 52 / 7837.3 | 9230 | 0 | 34 | 1542 | 0 | 0 / 0 | Refresh Sleeper trades | 33/2 open |
| trade_grades | 1436 | 68 / 7991.7 | 1953 | 0 | 5 | 1130 | 0 | 0 / 0 | All trades | 0/0 open |
| market | 709 | 39 / 11327.2 | 3190 | 0 | 30 | 623 | 0 | 0 / 0 | Look up a player | 1/0 open |
| player_rankings | 2029 | 30 / 13319.5 | 7858 | 0 | 36 | 1592 | 0 | 0 / 0 | All | 0/0 open |
| compare | 1891 | 34 / 13902 | 4717 | 0 | 25 | 1848 | 0 | 0 / 0 | Share | 0/0 open |
| trade | 806 | 67 / 8255 | 6532 | 0 | 96 | 582 | 0 | 0 / 0 | Paste a trade | 7/1 open |
| grade | 420 | 11 / 1037.2 | 844 | 0 | 1 | 424 | 0 | 0 / 0 | Superflex | 0/0 open |
| trade_database | 715 | 18 / 2070.2 | 5427 | 0 | 13 | 709 | 0 | 0 / 0 | Trades | 5/1 open |
| trade_lab | 602 | 31 / 3446.8 | 2810 | 0 | 15 | 651 | 0 | 0 / 0 | Summary (below fold) | 5/0 open |
| transition | 953 | 22 / 3370.6 | 4400 | 0 | 23 | 775 | 0 | 0 / 0 | Reload active league | 1/0 open |

## Missing-evidence and loading probes

| Page | 404 problem shown | 404 overflow | visible error text | loading snapshot |
|---|---:|---:|---|---|
| today | yes | 0 | Skip to main content Skip to content Your league Dashboard Dashboard Weekly recap Home League Trade  | — |
| app | yes | 0 | Skip to main content Skip to content Your league Team rankings Teams Managers Transactions Seasons D | Syncing league... |
| team-analyzer | yes | 0 | Skip to main content Skip to content Your league Team rankings Teams Managers Transactions Seasons D | Loading league… |
| league_history | yes | 0 | Skip to main content Skip to content Your league Seasons Teams Managers Transactions Seasons Draft C | — |
| playoffs | yes | 0 | Skip to main content Skip to content Your league Seasons Teams Managers Transactions Seasons Draft C | — |
| weekly_recap | yes | 0 | Skip to main content Skip to content Your league Dashboard Dashboard Weekly recap Home League Trade  | — |
| activity | yes | 0 | Skip to main content Skip to content Your league Transactions Teams Managers Transactions Seasons Dr | — |
| draft | yes | 0 | Skip to main content Skip to content Your league Draft Teams Managers Transactions Seasons Draft Com | Skip to main content Skip to content Your league Draft Teams Managers Transactions Seasons Draft Commissioner  |
| managers | yes | 0 | Couldn't reach Sleeper or The Vault's data just now. Check your connection and refresh the page. | Loading player database and trade history… |
| trade_grades | yes | 0 | Couldn't reach Sleeper or The Vault's data just now. Check your connection and refresh the page. | — |
| market | yes | 0 | Skip to content Your league Player Market Player Market Trade Database Trade Lab Market & profiles R | Loading… |
| player_rankings | yes | 0 | Skip to content Your league Player Market Player Market Trade Database Trade Lab Market & profiles R | — |
| compare | yes | 0 | Skip to content Your league Player Market Player Market Trade Database Trade Lab Market & profiles R | — |
| trade | yes | 0 | Skip to content Your league Trade Calculator Home League Trade Market More Trade Calculator Couldn't | Skip to content Your league Trade Calculator Home League Trade Market More Trade Calculator Connecting... Trad |
| grade | no | 0 | Skip to main content The Vault Grade a Trade No league needed. Pick your format and add both sides.  | — |
| trade_database | yes | 0 | Skip to content Your league Trade Database Player Market Trade Database Trade Lab Home League Trade  | — |
| trade_lab | no | 0 | Skip to main content Skip to content Your league Trade Lab Player Market Trade Database Trade Lab Ho | — |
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
- Keyboard probe records first 10 Tab stops per page at 390/1280, not every widget or modal state.
- Touch-target classification treats inline text anchors separately; some compact desktop controls remain below 44px by design and are reported as candidates, not automatic failures.
- State probes cover a 404 league response at 390px and a delayed-loading snapshot on six key pages; error handling after mid-session failures, offline mode and auth-like states are not exhaustive.

