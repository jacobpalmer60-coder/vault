# Accessibility audit

Audit step: 5 · Main `986dec06` (23 pages) · PR #90 `01e3824c` (24 pages) · Evidence: axe-core 4.14.1 automated scans at 390 and 1280 px in `probes/results/step5-*-populated.json` (aggregated in `PAGE_FUNCTIONALITY_MATRIX.json`), keyboard probe (22 Tab presses from top on 9 key pages at 1280), manual DOM metrics (touch targets, text size, headings, landmarks, alt text, skip links), and 15 inspected screenshots.

**Limits:** Chromium lab only; no screen reader (NVDA/JAWS/VoiceOver), no real touch devices, no 200%/400% zoom or text-spacing tests, no dark/light/high-contrast mode matrix, and axe "incomplete" results are *not* confirmations of failure — they require manual review. Automated "0 violations" does not mean accessible.

## 1. Axe-core automated results (wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22a, wcag22aa)

**Confirmed violations (main):**

| Rule | Impact | Page / viewport | Nodes | Detail |
|---|---|---|---|---|
| `scrollable-region-focusable` | serious | `team-analyzer.html` @ 390 | 1 | `.vault-table-wrap` is scrollable but not keyboard-focusable (no tabindex / focusable content). Fails WCAG 2.1.1 Keyboard. |

**Confirmed violations (PR #90):**

| Rule | Impact | Page / viewport | Nodes | Detail |
|---|---|---|---|---|
| `scrollable-region-focusable` | serious | `team-analyzer.html` @ 390 | 1 | `.vault-table-wrap` (same as main) |
| `scrollable-region-focusable` | serious | `transition.html` @ 390 | 1 | `#ctBaselineTable` scroll container not keyboard-focusable (the 390 screenshot also shows the table clipped at the right edge) |
| `target-size` | serious | `team-analyzer.html` @ 1280 | 4 | `details:nth-child(7..9) > summary` (and one more summary) fail the WCAG 2.2 AA 24×24 px target-size rule (size/spacing insufficient). New on PR #90. |

No other axe rule produced a confirmed violation on any page in either branch. All pages had `html lang="en"`, exactly one visible `<h1>`, zero visible images missing `alt`, and a `main` landmark (23/23 main, 24/24 PR #90). `grade.html` and `offline.html` have no `nav` landmark (expected for minimal/static pages).

**Incomplete / needs manual review (counts across both viewports, main; PR #90 similar or slightly higher):**

| Rule | Nodes / pages (main) | Examples / interpretation |
|---|---|---|
| `color-contrast` | **259 nodes / 18 pages** (PR #90: 284 / 19) | Muted text on gradients/translucent cards (e.g., nav labels `a[aria-label="Home"] > span`, `.text-amber-300[aria-label="League"]`, `text-zinc-400` captions, compare page 34 nodes at 390, player_rankings 32, managers 19, market 12, team-analyzer 11). axe cannot resolve computed background → manual contrast measurement required (VIS-06). |
| `aria-prohibited-attr` | 16 nodes / 7 pages | `div[aria-label="League trade views"]` (trade_grades), `#tiles` (today), and similar `aria-label` on generic `div`s without an appropriate role. Review and add role/landmark or remove aria-label. |
| `label-content-name-mismatch` | 61 nodes / 2 pages | player_rankings (30 nodes at 390) and one other page; visible label text does not match accessible name order/content. Review button/link labels. |

Pages with no contrast incomplete at 390: draft? (draft had 5), none listed = offline, grade, patch? list shows 18 pages; not flagged: offline, grade (and status? status wasn't in the 390 list, likely contrast passed or hidden). Treat the 18 flagged pages as needing manual contrast checks.

## 2. Keyboard navigation and focus

Tested pages at 1280 (main, 22 Tab presses from top): index, today, app, trade, trade_grades, managers, draft, team-analyzer. PR #90 adds transition. Results:

- **Skip link:** first Tab stop on league pages is "Skip to content"; PR #90 adds/exposes "Skip to main content" on more pages (today, managers, weekly_recap, team-analyzer, transition). Present and first in order. Index starts with its three informational links (no persistent header before content). No focus trap or off-screen focus stop in the first 22 stops on any page (`offscreenStops: 0` on all).
- **Focus order is logical in the sample:** skip link → header controls (More / search / team switcher) → main content tabs/controls. Example (app/today/managers): `Skip to content` → `More` → `Find a player or team` → `Your team` team-switcher input → `div#vs1` team option → header `More pages` → …; managers page continues into manager career `<summary>` etc.
- **Focus indicator heuristic:** on every tested league page (8/8 main, 9/9 PR #90) exactly **one stop** had no detectable outline/box-shadow: the custom team-switcher text input (`input[aria-label="Your team"]`). This may rely on a border-color change rather than outline/shadow; our heuristic did not detect it, so it is **suspected** rather than confirmed. The search and nav buttons showed indicators. Custom combobox/listbox keyboard semantics (arrow keys, Enter/Escape, typeahead) were **not** exercised; the focusable option `div#vs1` needs a role/state check (axe did not flag it, but manual combobox testing is required).
- **Scrollable regions:** `.vault-table-wrap` (team-analyzer) and `#ctBaselineTable` (PR #90 transition) cannot be scrolled with the keyboard (confirmed axe serious). Affects table access on mobile widths.
- **Only first 22 stops tested**; longer pages (managers, trade, patch_notes) have more controls; no reverse Tab/Shift+Tab test, no focus-trap test for modals/popups/player card/glossary popups, no Escape-to-close test, no keyboard test of the trade calculator asset selectors, scenario save/undo, or tabs' arrow-key behavior.

## 3. Touch targets and sizing

- **WCAG 2.2 AA target-size (24×24 minimum) confirmed failure:** PR #90 `team-analyzer.html` @ 1280 — 4 summary nodes (`target-size`, serious). Main had none at 1280.
- **Manual scan of visible controls** (`button, summary, select, textarea, input:not(hidden), [role=button], [role=tab], [role=switch]`; excludes inline text links):
  - **390 px (main, 23 pages):** 220+ control instances under 24 px, concentrated in `trade.html` (169 — mostly 13×13 asset checkboxes and compact chips), `managers.html` (32 — "History" buttons 42×22, Refresh link 147×20), `draft.html` (10 checkboxes 13×13), `today.html` (6 player-name spans 79–134×16 px), `team-analyzer.html` (3), `market/weekly_recap/index` (1 each). 702 control instances under 44 px.
  - **1280 px (main):** under-24 instances include `trade.html` (176), `managers.html` (77), `activity.html` (36 — filter chips), `draft.html` (18), `today.html` (13), `team-analyzer.html` (6), `trade_lab.html` (6), `market.html` (7), `app/playoffs/weekly_recap` (2 each), others 1 each. 772 under 44 px (e.g., header nav buttons 36–40 px, inputs 18–38 px high, share buttons 61–63×32–34 px, team-switcher rows 24 px).
  - **Combined both viewports:** 579 instances under 24 px, 1,474 under 44 px (each viewport counted separately). Some may qualify for WCAG exceptions (e.g., checkbox with a larger label hit area, sufficient spacing), but the volume and examples (13×13 checkboxes, 42×22 History buttons, 20 px high links) indicate a real mobile usability issue. **Needs verification with real touch devices.**
- **Small text (<12 px):** 2,189 leaf text elements under 12 px across both viewports; common sizes 9.5–11.5 px (Tailwind `text-[10px]`, `text-[11px]`, `text-[11.5px]`). Largest counts: managers 271 @390 / 688 @1280 (evidence tables), app 163 @390, player_rankings 35/140, market 28/107, trade 12/53, trade_grades 10/62, compare 52/36, patch_notes 5/32, today 19/40, playoffs 30/33, activity 22/45. Not a WCAG AA failure by itself, but a readability/zoom concern (VIS-02).

## 4. Contrast

No automated contrast pass can be claimed: axe returned `color-contrast` as **incomplete** for 259 nodes across 18 pages at main (284/19 on PR #90), mostly muted `text-zinc-400`/`text-zinc-500` labels, nav labels, captions and gold accents on dark translucent cards/gradients. Visual inspection of screenshots shows generally legible primary text (white/near-white on navy) and gold headings, while muted gray helper text and 10–11 px uppercase labels are the main risk. Manual contrast measurement (computed foreground vs composited background, all states) is required before a compliance statement (VIS-06).

## 5. Semantics, ARIA and content

- **Good:** `lang="en"` everywhere; single visible `h1` per page; all visible images have `alt`; skip links on league pages; `aria-live` regions exist on status/evidence areas (counts in matrix; e.g., `role="status" aria-live="polite"` on managers explorer/loading, trade evidence); headings/landmarks present; form inputs have aria-labels in sampled trade controls; no layout tables of images; no missing button names surfaced by axe (`button-name`/`link-name`/`label` rules had 0 violations).
- **Needs review:** `aria-prohibited-attr` incomplete nodes (16/7 pages): `aria-label` on generic `div`s such as `#tiles` (today) and `div[aria-label="League trade views"]` (trade_grades) — add an appropriate role (e.g., `role="region"`/`group`) or remove; verify the live status/explorer regions announce properly. `label-content-name-mismatch` (61 nodes/2 pages at main, likely player_rankings value/sort controls and compare) — accessible name must contain visible label text.
- **Dialogs/popovers:** glossary popup, player card, share image, modal close buttons and focus return were not tested with keyboard/screen reader in this pass.
- **Progressive disclosure:** many `<details>` disclosures are native and keyboard-operable; PR #90 transition table and PR #90 managers nested details require attention for focusability and discoverability.

## 6. Findings

| ID | Priority | Class | Finding | Acceptance criteria |
|---|---|---|---|---|
| ACC-01 | P2 | confirmed (axe serious) | Keyboard-inaccessible scroll regions: `.vault-table-wrap` (team-analyzer, main + PR #90) and `#ctBaselineTable` (PR #90 transition) cannot be scrolled/focused by keyboard. | Add `tabindex="0"` + `role="region"` + accessible label to scroll wrappers (or make inner content focusable), visible scroll affordance; axe violation clears; manual keyboard scroll test passes. |
| ACC-02 | P2 | confirmed (PR90, axe serious) | PR #90 introduces `target-size` failures on 4 team-analyzer `<summary>` nodes at 1280; manual scan also finds 579 controls <24 px and 1,474 <44 px across both viewports (13×13 checkboxes on trade/draft, 42×22 History buttons, filter chips, header/nav 36–40 px). | Fix PR #90 summaries to ≥24×24 (WCAG 2.2 AA) and spacing; raise primary touch targets to ≥44 px; enlarge checkbox hit areas via labels; retest at 390/1280 with touch emulation. |
| ACC-03 | P2 | unverified/manual | Contrast unconfirmed: 259 nodes/18 pages (main) flagged `color-contrast` incomplete (284/19 PR #90); muted gray captions and 10–11.5 px labels are the main risk. | Manually compute contrast for all text/background pairs in default/hover/disabled/stale states; bring text to ≥4.5:1 (≥3:1 large); document exceptions; re-run axe. |
| ACC-04 | P3 | confirmed (incomplete items) | ARIA misuse risk: 16 nodes/7 pages with `aria-label` on generic divs (`#tiles`, `div[aria-label="League trade views"]`, …); 61 nodes/2 pages `label-content-name-mismatch` (player_rankings, other). | Add roles or remove prohibited attributes; align accessible names with visible text; clear axe incomplete items manually. |
| ACC-05 | P3 | suspected | Team-switcher combobox input had no detectable outline/box-shadow focus style on 8/8 league pages main (9/9 PR #90); custom listbox keyboard interaction (arrow keys, Enter/Escape, active descendant) untested. | Verify visible focus (outline/border) and implement/test WAI-ARIA combobox keyboard behavior with synthetic keyboard tests. |
| ACC-06 | P3 | confirmed readability | 2,189 leaf text elements <12 px across both viewports (managers 688 at 1280, app 163 at 390, player_rankings 140, market 107, trade_grades 62 …). | Increase essential caption/label sizes; test at 200% zoom and 320 px reflow; keep dense evidence behind disclosures. |
| ACC-07 | P3 | pass | All pages have lang, one visible h1, all images alt, main landmark; skip links present on league pages; Tab order logical with no traps/off-screen stops in first 22 stops; no missing accessible names for buttons/links/inputs surfaced by axe. | Preserve; add keyboard modal/popup tests and screen-reader spot checks. |
| ACC-08 | P3 | untested | Screen readers, modal/popup keyboard behavior, zoom/reflow 200–400%, text spacing, reduced motion, high contrast, WebKit/Firefox accessibility differences, real touch devices not tested. | Run NVDA/VoiceOver + browser matrix; add automated axe run to CI and keyboard regression tests. |

## 7. Recommended verification steps

1. Add `axe-core` scan (390 and 1280, populated + empty fixtures) to `check-site.yml` or `browser-smoke.yml`; fail on `critical`/`serious` violations; import incomplete items as a review list.
2. Add automated keyboard tests: tab order, focus visibility (computed style), scroll-region keyboard scroll, combobox arrow/Enter/Escape, dialog focus trap/return, details/summary toggling (including PR #90 nested receipt).
3. Manual: contrast audit for all color tokens against composited backgrounds; screen-reader passes on Today, Trade Calculator, Trade Grades, Managers, Transition; 200% zoom and 320 CSS px reflow; touch target audit on device.
