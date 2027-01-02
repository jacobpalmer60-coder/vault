# Vault design standards — desktop and mobile

Date: 2027-01-02. Scope: current `main` baseline (`34f6ad0f`) and the pending Vault 2.0 mobile redesign branch. This document sets design and verification rules. It changes no UI.

Related: [development standards](development-standards.md), [development workflow](development-workflow.md), [vault-4-4.md §9](vault-4-4.md), [PRODUCT_AUDIT_2026-12-19.md](PRODUCT_AUDIT_2026-12-19.md).

## 1. Current design system

- **Product:** 24 static HTML pages. 23 load shared `vault.css`; 22 also load `vault-nav.js`. `index.html` loads `vault.css` without `vault-nav.js`; `offline.html` is standalone and loads neither. There is no build step for HTML/JS. `tailwind.css` is compiled from `tailwind.src.css` with Tailwind 3; runtime class names are not generated.
- **Brand and tokens:** dark graphite surfaces with one warm gold accent and semantic green/red/blue. Canonical tokens live only in `vault.css` under "VAULT 4.0 — ONE DESIGN SYSTEM" (`--v-bg`, `--v-surface*`, `--v-text*`, `--v-gold*`, semantic color tokens, spacing/radius/shadow tokens, and control/header/nav size tokens). Use the token names; do not copy values into page styles or docs. Control height is 40px on desktop and 44px on touch via tokens.
- **Shell and navigation:** `vault-nav.js` defines five navigation groups: Home, League, Trade, Market and More. The 22 tool pages using it include the shared shell; `index.html` and `offline.html` have their own entry/standalone flows. Legacy page URLs remain addressable. Do not create a parallel navigation or fork shared CSS per page.
- **Typography:** Inter with system fallbacks. Headings use `clamp()` sizing on the app shell. Keep tabular numerals for metrics and avoid text below 10px.
- **Responsive breakpoints in use:** 639/640px (phone/tablet boundary, phones below 640px), 767/768px, 980/981px, 1200px, 1280px and a 380px narrow-phone edge. Treat 320px as the minimum supported width.

## 2. Desktop standards

- **Widths to verify:** 1280px and 1366px for standard laptop; 1920px for wide screens. Broad redesigns also sweep 1024px.
- **Layout:** persistent shared navigation and readable dense tables; use the shared card/panel/table styles. Avoid wasted full-width single columns on wide screens, but keep line length and evidence readable.
- **Data density:** desktop tables may stay compact, but headers must wrap, cells must wrap long values and interactive sort/filter headers must be real buttons. Do not enforce 44px rows on desktop tables.
- **Controls:** 40px desktop control height by default; 44px on coarse pointers. Keep clear hover, focus-visible and disabled states.
- **Evidence:** advanced pricing, calculations, methodology and secondary comparisons stay behind native disclosure (`details`/`summary`) or explicit actions; the main verdict, price and missing-evidence explanation stay visible without hunting.
- **Keyboard:** full keyboard access for navigation, tabs, disclosures, tables, popovers and charts. Provide visible focus, Escape close where applicable and logical DOM order.

## 3. Mobile standards

- **Widths to verify:** 320, 375, 390 and 430px for primary phone work; 768px for tablet. Check both populated and missing/no-league/error states.
- **Layout:** single-column content, no horizontal page overflow. Tables that cannot fit must transform into labeled cards or scroll within a clearly bounded region; never clip important values or actions.
- **Touch targets:** standalone buttons, tabs, inputs, selects, disclosure summaries and primary links should be at least 44px tall at phone widths and coarse pointers. Inline text mentions and dense table links are classified separately; disclose any remaining small targets instead of claiming all pass. The 2026-12-31 product audit still lists candidate rows (for example small chips, date inputs and dense links), so measure before claiming a fix.
- **Navigation:** keep the shared five-group navigation usable at 320px; keep league/team switching and search discoverable; do not hide essential destinations behind hover or mouse-only controls.
- **Density and scrolling:** use progressive disclosure for long evidence lists; keep the main answer and verdict near the top; avoid modal traps and body-scroll bleed; test long lists, pagination and persistent bars.
- **Errors and loading:** visible busy states, current-request guards for async races, accessible error announcements, and persistent missing-league errors that late callbacks cannot overwrite.
- **Missing evidence:** show "unavailable", "unknown", "partial", stale or missing explanations in plain language. Never display missing as 0, "0%", a neutral verdict or an empty list that looks computed. Preserve freshness indicators and source identities.
- **Zero semantics:** distinguish exact zero, rounded non-zero (keep `≈` or disclosure), missing evidence and offsetting components. Do not show `+0.0` for a rounded non-zero.
- **Accessibility:** axe-core WCAG A/AA scans must report zero violations on tested views; every control needs an accessible name; images need alt text; status dots need screen-reader text; skip link present; respect `prefers-reduced-motion`.
- **Offline/standalone:** `offline.html` is standalone and must stay usable at 320px; do not present cached data as live.

## 4. Shared content and evidence rules

- One word, one meaning. Add new terms to `Vault.GLOSSARY` and render with `Vault.term`/`Vault.info`.
- Use `Vault.playerLink`, `Vault.teamLink`, `Vault.teamLabel` and `Vault.findSleeperId`. Team names go through `Vault.teamLabel` (escaping).
- Keep market price, each team's benefit, simulated willingness and hindsight distinct in labels and layout. Never show totals of relative trade values as if absolute prices; never imply acceptance probability from completed trades.
- Keep selected assets, league/team selection and journey context intact across filters, refresh and back navigation.
- Every visible change gets a plain-language entry in `patch_notes.html`; `how_we_grade.html` must stay accurate.
- Keep public research separate from private calculator/registry data. Do not render private evaluations or credentials.

## 5. Implementation and asset rules

- Edit source files, not built output. Change `tailwind.src.css` or page classes, then build:
  `npx -y tailwindcss@3 -i tailwind.src.css -o tailwind.css --minify`
- Run `node scripts/stamp-assets.js` after changing page assets, then `node scripts/stamp-assets.js --check`.
- Load `vault-core.js` then `vault-contracts.js` before engines that require contracts. Do not add top-level browser code to `vault-core.js`.
- Do not add runtime CSS-in-JS or dynamic Tailwind class names. Reuse existing tokens and components.
- Keep page payloads and requests bounded; reuse shared public-data caching (`vault-data-cache.js`, `market-data.js`) instead of adding duplicate fetches. Measure before claiming a performance gain.
- Keep scripts ordered and syntactic; `node scripts/check-html-scripts.js` and `check-site-assets.js` guard wiring.

## 6. Required design verification

For UI changes, record:

1. Routes and states changed (populated, missing evidence, no league, error/loading as relevant).
2. Viewports checked: at minimum 320/390/768/1280px; broad redesigns use 320, 375, 390, 430, 768, 1024, 1280, 1920px.
3. Browser checks run: `check-browser-ui.cjs`, `check-vault46-browser.cjs chromium`, `audit-vault50-product-mobile.cjs` or focused checks as applicable; note Chromium version and WebKit status. `check-product-audit.cjs` covers synthetic league/content regressions in Node; it is not a visual browser test.
4. Zero horizontal overflow, zero uncaught page errors, zero unnamed controls, zero duplicate IDs; axe violations if run.
5. Keyboard and touch review; screenshots or artifact paths.
6. Asset stamp check and any skipped checks.

Headless Chromium covers fixture and public-league flows. It does not prove physical iOS/Safari, real screen readers, zoom/reflow beyond 200%, network throttling or field performance; state these limits rather than implying they passed.

## 7. Pending Vault 2.0 mobile redesign (not merged)

Verified remote facts on 2027-01-02: branch `freebuff/81b56f5f147c0af6167efa9c` is at `9773de2846288db5cefec01376777f28f10cbc5f`. It is **5 commits ahead and 7 data-only commits behind** `main` (`34f6ad0f`); merge-base is `ffee0e08`, not `ecfa7d35`. Mobile-only commits (oldest first):

- `951acc57` Vault 2.0: redesign app shell, Home, Trade, Grades, Managers and player lineage
- `4edbc38c` Fix Vault 2.0 trade Back, shorten Trade Grades why and clarify win labels
- `17ed69ec` Merge Vault 2.0 review branch into current main snapshot (merges `ffee0e08`)
- `8623944d` Redesign Vault phone navigation and task-first flows
- `9773de28` Default League to full season and restore desktop layout

Diff `ffee0e08..9773de28`: 127 files changed, 92 added and 35 modified (+6,285 / −577), including 26 HTML pages (new `players.html` and `trade_home.html`; all existing pages modified), new `vault-ds.css`, `vault-nav.js` rewrite to five destinations (Home, Trade, Grades, Managers, League), new and updated browser/test scripts, docs and 80 screenshots. `browser-smoke.yml` adds the branch-only trade-back browser check (`check-trade-back-browser.cjs`; not on `main`) and its path filters; `trade-outcomes.js` and new tests are included.

**Calculation vs presentation classification.** No shared pricing, valuation, grading or projection engine changed: `vault-core.js`, `vault-contracts.js`, `strategy-*`, `market-data.js`, `coach.js`, `team-impact.js`, `dynasty-intelligence.js`, `asset-lifecycle.js`, `roster-plan.js`, `pricing-provenance.js`, `package-pricing.js` and `trade-policy.js` are untouched. Runtime changes are presentation/semantics: `trade-outcomes.js` adds display-only helpers (`signed()`, `measureNote()`, `regularAllocation()`, brief HTML labels) while `sideResult` and stored `allocatedOutcome` calculations are unchanged (new test asserts the stored rounded value `0.0384615`); `trade_grades.html` and `managers.html` add display-only helpers/aggregates over existing `allocatedOutcome`/season fields; `today.html` adds a recorded weekly-points chart; `player-card.js` adds read-only Sleeper transaction fetching and asset-lineage rendering; `vault-nav.js` changes navigation/shell; `how_we_grade.html` adds a methodology paragraph. These page-local aggregates and labels need display-correctness review against the underlying outcome fields; they are not a core valuation-model change.

**Stale branch records:** `docs/vault-2.0-completion-report.md` on the branch still describes base `ecfa7d35` and the first two commits only. It omits the merge `17ed69ec`, `8623944d`, `9773de28`, `players.html`, `trade_home.html`, new scripts/docs and the later page counts, and says `how_we_grade.html` was not modified although a paragraph was added. Update it when the branch is reviewed.

Rules until it is reviewed and released:

- Do not edit, rebase, cherry-pick from or discard this branch as part of unrelated work. Preserve it; fetch/read-only audit is allowed.
- Treat `vault-ds.css`, the new five-tab shell and the report as a **proposal**, not the current baseline. Current `main` still uses `vault.css` and the Home/League/Trade/Market/More navigation groups.
- Review it as one coherent UI change on a fresh branch from current `main`: rebase the 5 commits, update the stale report/roadmap/patch notes, confirm no data/math/policy changes and verify the new display helpers and aggregates, rerun the full local Chromium suite plus new trade-back browser check, hosted WebKit, verify 320–430px and desktop, check missing-evidence and no-league states, review screenshots, then run independent review.
- Reconcile its `docs/ROADMAP.md` entry, `patch_notes.html`, `how_we_grade.html` and this design document when it merges. Do not let design tokens diverge silently between `vault.css` and `vault-ds.css`.
