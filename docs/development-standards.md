# Vault development standards

Date: 2027-01-02. Status: repository convention. This is the entry map for engineering standards. It links to the detailed sources of truth and states the rules that apply to every change. It changes no application code, formula, data, crawler, workflow or deployment.

Related: [AGENTS.md](../AGENTS.md), [development workflow](development-workflow.md), [design standards](design-standards.md), [technical debt](technical-debt.md).

Use the three risk levels in [development workflow §1](development-workflow.md) to size validation. Do not run all 135 check scripts or require every role for every change.

## 1. Sources of truth

| Area | Authoritative source | Notes |
|---|---|---|
| Architecture, ownership and dependency direction | [vault-4-4.md §1](vault-4-4.md), [architecture audit](architecture-roadmap-2026-12.md), [README](../README.md) | Entry rules and page map |
| Value/date/season/pick contracts | `vault-contracts.js` | Loaded after `vault-core.js` and before engines on pages that use them |
| Pricing, simulation, grading, history | `vault-core.js` (`Vault`) | Also runs in Node/VM; must stay free of browser-only top-level code |
| Strategy and optimization | `strategy-core.js`, `strategy-optimizer.js`, `strategy-engine.js`, `strategy-ui.js` | Versioned policies; optimizer is initialized only on `trade.html` |
| Supports and evidence | `team-impact.js`, `league-intelligence.js`, `dynasty-intelligence.js`, `asset-lifecycle.js`, `roster-plan.js`, `trade-outcomes.js`, `trade-policy.js`, `pricing-provenance.js` | Pure engines own math; pages own DOM and presentation |
| Mathematics and metric definitions | [vault-4-4.md §2](vault-4-4.md), [math-reference.md](audit/vault50/math-reference.md), [analytical-registry.md](audit/vault50/analytical-registry.md) | Registry has 93 entries and 15 live reference checks at the 2026-12-31 receipt |
| Evidence, coverage and research rules | [vault-4-4.md §3–§8](vault-4-4.md), [full-completed-trade-study.md](full-completed-trade-study.md), [historical-research.md](audit/vault50/historical-research.md), [LEGACY_RUNTIME_AUDIT_2026-11-30.md](LEGACY_RUNTIME_AUDIT_2026-11-30.md) | Includes zero/unknown/unavailable/incomplete/approximate/disputed/verified definitions |
| Cloud, crawler and Worker limits | [cloud-operations.md](cloud-operations.md), [CLOUD_OPERATIONS.md](CLOUD_OPERATIONS.md) | Both files exist and differ; keep both constraints in view |
| Data integrity and receipts | [data-integrity.md](audit/vault50/data-integrity.md), [infrastructure.md](audit/vault50/infrastructure.md), `scripts/check-data-integrity.js` | Checked-in audit receipts |
| Design | [design standards](design-standards.md) | Current main baseline plus pending Vault 2.0 branch |
| Tests and CI | [vault-4-4.md §9](vault-4-4.md), `.github/workflows/check-site.yml`, `browser-smoke.yml`, `live-league-smoke.yml` | Commands below |
| Debt and priorities | [technical debt](technical-debt.md), [DEFECT_REGISTER.md](audit/vault50/DEFECT_REGISTER.md), [ROADMAP.md](ROADMAP.md) | Roadmap is the live handoff record |

Audit documents are dated receipts. When a receipt and current code disagree, the current code and a fresh check decide; record the discrepancy instead of hiding it.

## 2. Application architecture rules

- **Static site.** 24 public HTML pages on GitHub Pages, no server rendering. Pages read Sleeper's public API in the browser and scheduled JSON in `data/`. Shared modules are classic scripts; pages hold inline glue for DOM, fetch orchestration and presentation.
- **No runtime npm dependencies.** `package.json` pins browser-test dependencies only: `axe-core` 4.14.1, `playwright` 1.66.1, `puppeteer-core` 26.3.0. Keep runtime code dependency-free.
- **Shared math has one owner.** Pricing, simulation, lineups, grading and shared helpers belong in `vault-core.js`. Do not duplicate formulas in pages. Do not add browser-only top-level code to `vault-core.js`.
- **Contracts first.** Validate external values with `vault-contracts.js` (`VaultContracts`) where engines require strict contracts. `vault-core.js` keeps local helpers so VM/Node loading stays valid.
- **Node/VM loadability.** The ingest pipeline and market scripts load `vault-core.js` outside a browser. Guard browser APIs with `globalThis.x?.()`. Run `node scripts/check-core-loads.js`.
- **Data layout.** Checked-in public data lives under `data/`: `history/`, `market/`, `market-history/` (pricing, research receipts, audit outputs), `grade-values-history/`, `rookie-production/`, `weekly/` and root JSON feeds. Raw trades, `.crawl/`, local databases and private archives stay out of Git (see `.gitignore`).
- **Ingestion.** GitHub Actions is the single bulk Sleeper collector. Main scripts: `scripts/crawl-sleeper-trades.js`, `scripts/pull-league-deltas.js`, `scripts/checkpoint-inputs.cjs`, `scripts/crawl-guard.js`, `scripts/sleeper-endpoint-cache.js`, `scripts/sleeper-historical-checkpoint.js`, `scripts/archive-release.cjs`. Do not add another crawler or change rate ceilings/schedules as side work.
- **Workers and D1.** `worker/public-data` is a read-only allowlisted cache. `worker/calculator-research` (opt-in private D1), `worker/calculator-archive`, `worker/historical-registry`, `worker/control-audit` and `worker/research-matcher` have separate privacy and retention rules. Only `worker/calculator-research/wrangler.example.toml` is a configuration example; there is no Worker deployment workflow in this repository. Keep free-tier limits; do not expose private data.
- **Data freshness and public/private separation.** Public audits and research summaries are separate from private calculator evaluations, registry data and raw archives. Preserve league/team selection, freshness indicators, source identities and missing-data explanations.
- **Do not hand-edit generated files.** `data/` publications, receipts, asset stamps and `tailwind.css` come from their scripts. If a check rewrites unrelated receipts (some strategy/data checks do), restore them before commit.

## 3. Mathematical definitions and evidence standards

The equations and metric contracts live in [math-reference.md](audit/vault50/math-reference.md), [analytical-registry.md](audit/vault50/analytical-registry.md) and [vault-4-4.md §2](vault-4-4.md). The rules below are the acceptance contract.

### 3.1 Production model boundaries

- Primary package price is the additive market price (`Vault.marketSideValues`) over format-specific values and available trade premiums. The nonlinear package curve (`Vault.tradeSideValues` / VBA) is retained for comparison and research; it has active callers and must not be deleted wholesale.
- Preserve recalibrated VBA and provisional contextual-v3. Do not invent acceptance probabilities. Simulated manager willingness is not observed willingness or an acceptance rate. A completed trade proves exchange, not fairness or acceptance.
- Keep separate: trade-date price evidence, present-day roster fit/impact, simulated willingness, and hindsight outcomes. Historical grades use dated as-of evidence; current live values cannot substitute for them without a hindsight label.
- Unknown, missing, unpriced or incomplete values must stay unknown/unavailable or be explicitly disclosed as partial. Missing evidence is never zero, neutral, or a success. Zero is a measured value only.
- Keep distinct concepts in pricing provenance: reference market value, observed acquisition cost, market premium, package consolidation adjustment and roster-specific utility.
- No formula, weight, model version or published research result changes without explicit owner approval and independent review. Policy questions awaiting a decision (for example the market-premium engine vs publisher difference in `DEFECT_REGISTER` R-01) stay disclosed and unresolved until decided.

### 3.2 Evidence classifications and temporal rules

- Use the seven classifications from [vault-4-4.md §3](vault-4-4.md): zero, unknown, unavailable, incomplete, approximate, disputed, verified, plus not-applicable where relevant. Expose completeness/availability flags instead of inventing values.
- Validate external input strictly. Reject empty strings, booleans, objects, arrays, NaN and non-finite numbers where a finite value is required. Pick keys use `pick:YYYY-R-<original>`.
- Keep event clocks separate: transaction `created` vs `status_updated`; draft `picked_at` vs bounded window; roster snapshot boundaries; valuation quote date; capture/build time; decision `asOf`. No future information in a historical decision.
- Exact-date studies do not borrow another day's quote. Lifecycle marks accept dated marks within the disclosed freshness window and disclose stale/future/missing status.
- Duplicate transaction IDs are applied once when exact; conflicting duplicates are rejected and produce no ownership edge. Undated events are not silently ordered.
- Snapshots and inputs are not mutated asynchronously after a result is cached. Memo caches must validate every input that affects the result.

### 3.3 Research and evidence standards

- Pre-register population, unit of observation, inclusion/exclusion rules, denominators and filter order. Report scanned, valid, priced, qualified and observed counts separately. Never describe a filtered subset as complete coverage.
- Freeze features and prices at the decision timestamp. Use chronological holdouts by season; keep leagues together in train/test splits; never tune on the holdout. Use league-clustered uncertainty where league-level data exist; disclose repeated players, picks and leagues.
- Separate descriptive findings, predictive evidence and causal claims. Use a real baseline only when computed (matched non-trading or contemporaneous comparable teams). Do not combine arbitrary endpoints into a success score.
- Record sample size, coverage, missingness, selection, survivorship bias, seeds, source fingerprints/digests and run provenance. Reject zero-row, empty, inconsistent or unprovenanced reports. Publish atomically (write then rename) and keep the last good file on failure.
- No automatic model promotion. Raw archives, sealed league pulls, Vault Values and private databases are not in this repository; do not invent missing private evidence.
- Treat checked-in aggregate receipts as dated evidence, not proof about current production data. Recompute on frozen inputs before making a new claim.

## 4. Desktop and mobile design standards

See [design standards](design-standards.md) for the current tokens, widths, component rules, accessibility requirements and the pending Vault 2.0 redesign. Summary:

- Keep the shared graphite/gold design system in `vault.css`; keep `tailwind.css` prebuilt and asset URLs stamped.
- Mobile minimum width is 320px; test 320, 375, 390, 430, 768, 1024, 1280 and 1920px for broad UI work. No horizontal overflow, no unnamed controls, no duplicate IDs, no uncaught page errors, no text below 10px.
- Phone standalone controls aim for at least 44px touch targets; dense tables become labeled cards at narrow widths where implemented. Inline links and compact desktop controls are classified separately and disclosed.
- Preserve league/team selection, freshness indicators, missing-evidence disclosures, keyboard behavior and error states. A visible UI change needs `patch_notes.html` and a truthful `how_we_grade.html`.
- The pending Vault 2.0 mobile redesign (remote tip `9773de28`, 5 commits ahead / 7 data-only commits behind `main`, see [design standards §7](design-standards.md)) is a separate unmerged branch; do not mix it into unrelated UI changes.

## 5. Testing and regression requirements

### 5.1 Environment

- Node 22.12 or newer (`package.json` engines). CI browser and check jobs use Node 22. The cloud workspace had Node 24.22.1 on 2027-01-02. Some older scheduled data workflows still use Node 20; do not add new Node 20-only code.
- Install test dependencies only when needed: `npm ci --ignore-scripts`, then `npx playwright install --with-deps chromium` for Playwright browser checks. There is no runtime install step for the site.
- `check-site.yml` is pure Node, read-only and secret-free. Browser jobs install the pinned lockfile. Scheduled data workflows have job-level write permissions where they publish; check workflows stay read-only.

### 5.2 Test layers and commands

| Layer | Commands (run from repository root) |
|---|---|
| Core load and math snapshot | `node scripts/check-core-loads.js`; `node scripts/check-math.js` |
| Contracts, parity and properties | `node scripts/check-foundation-contracts.js`; `node scripts/check-foundation-parity.js`; `node scripts/check-foundation-property.js`; `node scripts/check-foundation-research.js`; `node scripts/check-foundation-441.js` |
| Shared engines and grading | `node scripts/check-strategy-engine.js --json`; `node scripts/check-vault45-validation.js`; `node scripts/check-vault451-strategy.js --json`; `node scripts/check-vault46-optimizer.js`; `node scripts/check-calculator-deep.js`; `node scripts/check-sitewide-grading.cjs`; `node scripts/check-trade-outcomes.js`; `node scripts/check-dynasty-intelligence.js`; `node scripts/check-asset-lifecycle.js`; `node scripts/check-vault50-parity.js` |
| Vault 5.0 analytics and policy | Run the commands in the `vault50-analysis` job of `.github/workflows/check-site.yml` (registry, references, recommendations, Pareto, analytics, allocation symmetry, provenance, data integrity, workers, stage review) |
| Pages, assets and content | `node scripts/check-html-scripts.js`; `node scripts/check-site-assets.js`; `node scripts/check-sitewide-quality.js`; `node scripts/check-product-audit.cjs`; `node scripts/stamp-assets.js --check`; relevant checks in the `check` job |
| Data, workflows and archives | `node scripts/check-data-integrity.js`; `node scripts/check-workflow-security-441.js`; `node scripts/check-production-resilience-441.js`; `node scripts/check-atomic-publication.cjs`; `node scripts/check-worker-validation.cjs`; `node scripts/check-archive-release.cjs`; `node scripts/check-crawl-guard.cjs`; `node scripts/check-published-routing.cjs`; `bash scripts/check-refresh-publish.sh` |
| Browser and visual (Chromium) | `node scripts/check-browser-ui.cjs`; `node scripts/check-phase-two-browser.cjs`; `node scripts/check-long-session-441.cjs chromium`; `node scripts/check-browser-error-filter.cjs --browser`; `node scripts/check-vault451-browser.cjs chromium`; `node scripts/check-vault46-browser.cjs chromium`; `node scripts/audit-vault50-product-mobile.cjs` |
| Live league (read-only) | `node scripts/check-live-trade-parity.js`; `node scripts/check-live-manager-browser.cjs`; `node scripts/smoke-trade-flow.js <leagueId>` with a local server and Chromium path |
| WebKit (hosted dispatch) | `browser-smoke.yml` workflow dispatch with `webkit_only=true`; local WebKit was not supported in the cloud VM |

**Risk-based selection.** Match checks to touched code and risk level; the list above is a menu, not a per-change checklist. **Low:** `node --check` on changed JS, focused module test, affected local viewport check for UI, `stamp-assets.js --check` when assets/CSS changed. **Medium:** relevant Node regression checks for affected pages/modules, relevant Chromium browser suites and routes, local phone/tablet/desktop evidence, independent review. **High:** full applicable set (core/math, affected contracts/engines, applicable `check-site.yml` jobs, data integrity/workflow/worker/archive checks where affected, relevant Chromium/WebKit/live checks, independent review, owner approval). Record skipped or blocked checks.

Notes:

- Browser checks write screenshots/receipts under `browser-smoke-artifacts/` (gitignored) and some `docs/audit/` files. Review and restore unrelated generated files before commit.
- `check-browser-ui.cjs` covers 320, 390, 768 and 1280px with axe-core and navigation; `check-vault46-browser.cjs` sweeps 320–1920px with acceptance, sweep and screenshots. It uses public League of Gold data read-only and the deterministic fixture.
- Live Sleeper failure messages are filtered only by the anchored external-network classifier in `scripts/lib-browser-error-filter.cjs`, and only with a recorded external request failure. Never suppress arbitrary console errors, application exceptions or local failures.
- `scripts/smoke.js` and `smoke-trade-flow.js` are optional local probes; they are not a substitute for CI. Physical iOS/Android, real screen readers, 200% zoom/reflow, throttled networks and production RUM/web-vitals are manual/unverified unless a task runs them.

### 5.3 CI map

| Workflow | Trigger | Scope |
|---|---|---|
| `check-site.yml` | Push/PR to `main` on listed app/test paths | 2 jobs (`check`, `vault50-analysis`), 114 steps/commands, read-only, Node 22, no secrets. Path filters omit docs-only changes and some files; run relevant checks locally. |
| `browser-smoke.yml` | PR/push to `main` on listed app/test paths; dispatch | Chromium fixture, long-session, strategy, Vault 4.6/5.0 product/mobile/a11y; WebKit on dispatch; Pages asset check on push to `main`; screenshot artifact |
| `live-league-smoke.yml` | Daily, dispatch, PR/push on listed paths | Read-only real Sleeper league parity and browser flows |
| Other 15 workflows | Schedules, dispatch or path pushes | Data refresh, crawler, market repricing, projections, shadow/research studies and publication. Do not change schedules, limits or permissions as side work. |

Some checks rewrite receipts or manifest files. Run them from a clean tree and inspect `git status` afterward. Record every skipped or failed check in the handoff; a missing check is not a pass.

## 6. Quality gates

| Gate | Pass requirement | Evidence to record |
|---|---|---|
| Functional | Requested behavior works; relevant tests pass or a manual reproduction is documented | Commands, results, any manual steps |
| Mathematical | Formulas/weights unchanged, or explicitly approved with reviewed snapshot and independent reference | `check-core-loads`, `check-math`, reference/parity/property results, snapshot diff explanation |
| Data integrity and evidence coverage | Missing/partial evidence disclosed; counts/denominators reconcile; manifests/digests/stamps valid; no zero-fabrication | `check-data-integrity`, asset stamp check, receipt paths, findings |
| Mobile and desktop regression | Affected routes work at phone, tablet and desktop widths with populated and missing-evidence states | Viewports, routes, results, screenshots/artifacts |
| Browser and visual | Relevant browser suites pass without suppressed app errors; layout/accessibility reviewed | Browser commands, pass counts, axe results, screenshots, known limits |
| Backward compatibility | Existing routes/deep links/storage/public JSON/worker contracts/workflow limits preserved or migrated; no unapproved model or schedule change | Compatibility notes, migration notes, rollback revision |
| Independent code review | Medium/High: non-implementer reviews diff and evidence; Low: lightweight review; defects resolved or explicitly accepted | Reviewer name/tool, findings, resolution, sign-off or hold |
| Deployment approval | All applicable gates pass; rollback revision recorded; approved release path and owner rule allow deployment | Approval basis, revision, hosted CI/Pages or deployment result, what remains unverified |

Missing, skipped or blocked evidence is recorded as missing; it must never be treated as neutral, a pass or a zero result. Hold failing changes.

Risk mapping: Low applies the functional gate plus affected UI and backward-compatibility gates with focused tests and lightweight review; Medium adds relevant regression checks and independent review; High requires full applicable validation and required owner approval. All gates apply whenever relevant.

## 7. Backward compatibility and change control

- Preserve public page paths, query parameters and deep links (`?league_id=`, team/asset/trade parameters, `vctx_*`), browser storage keys and saved trade workspaces, or provide a compatible migration.
- Keep public JSON field names and meanings; additive fields are preferred. Do not repurpose existing fields or change units silently.
- Keep Worker routes, input validation, retention and free-tier limits. Keep crawler checkpoint gates fail-closed and publication atomic.
- Do not remove legacy wrappers that still have active callers (`tradeSideValues` is the documented example). Research/diagnostic scripts are not automatically dead code.
- Do not change `.github/workflows` triggers, schedules, permissions or secrets unless the task explicitly requires it and the owner approves.
- Update visible behavior notes in `patch_notes.html` and keep `how_we_grade.html` accurate. New labels go in `Vault.GLOSSARY` and use `Vault.term`/`Vault.info`.
- Never commit credentials, private evaluation records, raw trade archives, local databases or keys. Workflows reference secrets only; check and browser workflows have no secrets.

## 8. Verification status and open limits

Reconciled 2027-01-02 from hosted GitHub Actions evidence; historical local receipts remain dated evidence and do not prove the current tree.

- **Merged:** PR #91 final head `5ed9e5f5` was merged into `main` as `c7da7481` on 2026-12-31T21:04:51Z (base `72289746`; 55 PR commits; 244 files; merge tree equals final head tree). Current `main` tip `34f6ad0f` contains the merge plus 24 data-only commits (all under `data/`).
- **Tested (hosted):** on final PR head `5ed9e5f5`, Check site `53036560013`, Browser UI smoke `53036560050`, Live Sleeper league acceptance `53036560080` and WebKit dispatch `53036564388` passed. On merge `c7da7481`, Check site `53038131406`, Browser UI smoke `53038131437` (Chromium, including "Verify public Pages assets and mobile navigation"), Update data `53038131447`, provider benchmark `53038131438` and control source receipts `53038131409` / `53038390643` passed. Unified Sleeper ingestion `53038131410` failed.
- **Deployed (hosted workflow evidence):** `pages build and deployment` succeeded on merge `c7da7481` (`53038125677`) and on current `main` `34f6ad0f` (`53217843563`), with build and deploy jobs successful. The public asset/mobile-navigation step passed in `53038131437`. Pages API metadata and an independent public page fetch were not checked.
- **Unverified / open:** `34f6ad0f` has Pages deployment only; push/PR Check site and Browser UI smoke did not run on the 24 data-only commits. Scheduled Live Sleeper league acceptance last succeeded on `ffee0e08` (`53184118788`, 2027-01-01T18:57Z) and had not run on `34f6ad0f` at verification. Recent `Unified Sleeper ingestion` runs failed (`53038131410`, `53067760575`, `53119208976`, `53176891052`, `53215598921`); older sampled failures: `53026675033`, `52960492799`, `52894139063`. Root cause not investigated here. Cloudflare/D1/Worker state, physical devices, screen readers, RUM and independent public site fetch remain unverified. Latest checked-in local receipts (data integrity 30/30 with 5 findings, Stage 6 15/15, Chromium 128/128 on `40750053`) are historical pre-merge evidence.
- **Rollback revision:** previous `main` before merge `72289746`. If a regression appears, revert application/merge changes while preserving scheduled data refreshes; never force-push. See [vault-5-0.md](vault-5-0.md) and [technical debt](technical-debt.md).
