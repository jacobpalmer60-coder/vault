# Vault 5.0 browser acceptance failure review

Generated: 2026-12-31. Scope: the nine Chromium failures in `scripts/check-vault46-browser.cjs` acceptance mode at HEAD `a29117cf`. Read-only live public Sleeper data plus deterministic checked-in fixtures. No product code or pricing/grading math was changed by this workstream.

## Outcome

- **No current product correctness defect found in those nine checks.** The current Trade Lab correctly returns and discloses **No suitable recommendation** in default balanced mode for the live League of Gold partner when the partner evidence is incomplete. It lists the policy reasons, shows no recommendation action buttons, and does not rank a partial recommendation.
- **Root cause:** live League of Gold Team 3 (`Vacant roster 7` is the selected partner in the live run; `strategyPartner` first non-empty option value `3`) has **34 priced players plus 1 player without positive market value: Joe Flacco (QB, id 19, value 0)**. This makes `market.playerValueComplete=false`, `future.valueComplete=false`, `totalKnownValueComplete=false`, `age.valuePopulationComplete=false`, and `evidenceComplete=false`. Vault 5 default balanced mode (`vault50-recommendation-modes-v1`) requires complete partner evidence and rejects packages with `partner-evidence-incomplete` (alongside `market-price-outside-validated-fair-band` and `two-sided-not-mutual`). Skat Pack (my team) is complete; the partner is not.
- **Classification of the nine failures:**
  - **Changed recommendation policy + missing partner evidence + live-data variation:** 8 failures come from the first Vault 5 recommendation-mode implementation (`7576eec4`), which stopped showing candidates when partner evidence is incomplete. The live roster/data now includes the unpriced Joe Flacco row, so default balanced mode cannot rank a package. No package is shown, so the test's top-5 alternatives and every downstream action (load calculator, shared context, add scenario, save/undo/re-add, Coach resume, reload restore) find no controls.
  - **Changed policy disclosure + stale test assumption:** the ninth failure (`result shows provisional policy sensitivity disclosure — null`) is because current UI correctly emits no sensitivity disclosure when there is no recommendation to stress-test. Original Vault 5 (`7576eec4`) still emitted `unstable` for an unassessable result; a later Vault 5 change made sensitivity null when unassessable, while the test still required `stable|unstable` unconditionally.
  - **Timing instability (separate observation, not one of the current nine):** re-running deployed Vault 4.6 code on current live data produced one failure in `Cancel search button appears...` (`hadCancel:false`) because the cancel control was missed in the fixed 40 ms window; the current candidate and deterministic fixture pass cancellation. This is recorded as timing instability, not a product correctness claim.

## Comparison matrix (acceptance mode)

| Code version | Commit | Test script | Live result | Evidence |
|---|---|---|---|---|
| Deployed Vault 4.6 | `306f4dc5` (release record; merge `f7961f50`) | 4.6 script (89 checks) | Checked-in receipt 2026-12-25: **107/107 all checks** (89 acceptance + 18 sweep). Re-run of 4.6 code on current live data: **88/89**; recommendations render (thorough 297 eval, 5 visible / 15 total, sensitivity stable); only failure is fixed-window Cancel timing (`hadCancel:false`). | `docs/audit/vault46/browser-46.json` (historical); local compare `.scratch/logs/v46-306.log` |
| Original Vault 5 recommendation modes | `7576eec4` | 4.6 script (89 checks) | **81/89**; 8 failures: top-5 alternatives and 7 downstream actions; no-suitable result with visible/all load buttons 0. Sensitivity still `unstable` (unassessable result). | `.scratch/logs/v5-757.log`; compare receipt |
| Previous Vault 5 candidate | `424290b8` | current 89-check script | **80/89**; same 8 failures plus sensitivity `null`. | `.scratch/logs/v46-424.log` |
| Current candidate (before correction) | `a29117cf` | current 89-check script | **80/89** acceptance; same 9 failures. Full all-mode was 98/107 (9 failures). | `docs/audit/vault50/PROGRESS.md` previous run; local reproduction |
| Current candidate with corrected tests + fixture | working tree on `a29117cf` | new script (110 acceptance / 128 all checks) | **110/110 acceptance, 18/18 sweep, 128/128 full**; live no-suitable path passes, deterministic fixture full journey passes. | local runs; output below |

## Root-cause detail from live browser state

`VaultStrategy.assessLeague` on the current live League of Gold data:

- Skat Pack (roster 1): `evidenceComplete=true`, `unpricedPlayers=0`.
- Team 3 (roster 3, live partner): `evidenceComplete=false`, `unpricedPlayers=1`, signals include `1 player without market value`; unpriced player row `Joe Flacco` QB id `19` value `0`.
- Team results also show other live partners with 2 unpriced players each (Bye Week, Team 7, TURBONUTZ), while several teams are complete. Default balanced mode's complete-evidence policy is therefore doing what it says. Changing partner/objective or mode can change the outcome, but the acceptance test must not assume the first live partner yields a recommendation.

## Corrections implemented

- `scripts/check-vault46-browser.cjs` now runs two Trade Lab acceptance paths:
  1. **Live League of Gold**: keeps all non-recommendation acceptance checks (script/module contracts, context, presets, market/utility and two-sided disclosures, limits, no overflow, cancel, partner scan, clear context) and asserts the correct live policy outcome. When no recommendation is eligible, it requires `data-no-suitable="true"`, the no-suitable explanation, at least one named policy reason, no load/add action buttons and no sensitivity attribute. If live data later yields an eligible recommendation, the recommendation-specific assertions run instead.
  2. **Deterministic fixture**: new `scripts/lib-vault-browser-fixture.cjs` builds a populated 10-team Superflex league from checked-in KTC/player/projection data (league `123`, team `1`), mocks Sleeper via Playwright route, aborts all other external requests and runs the complete recommendation-dependent journey: recommendation precondition, sensitivity, 5 visible alternatives with extra collapsed, Load in calculator, shared context, Add to scenario/save/undo/re-add, Coach jump/resume, reload restoration, cancel, partner scan, clear context, no page errors.
- The deterministic fixture's thorough preset yields a balanced recommendation (600 evaluations, 6 alternatives, 5 visible, sensitivity stable) and passes all 28 `trade.fixture` checks. The live path passes 19 `trade` checks including the no-suitable disclosure. Evidence/lifecycle checks remain 63/63 on live League of Gold.
- `scripts/check-vault46-browser.cjs` parse of evaluated work now prefers `section.dataset.evaluations` (avoiding the old text regex ambiguity `v1` + `46 evaluated` -> `146`).
- Historical committed `docs/audit/vault46/browser-46.json` and acceptance receipts were restored after local runs. No assertions were weakened: recommendation-dependent assertions moved to a deterministic complete-evidence path, and live assertions require the correct no-suitable policy disclosure.

## Verification commands run

- `node scripts/check-vault46-browser.cjs chromium --only=acceptance` -> **110/110 passed, exit 0** (groups: live evidence/lifecycle 63, live trade 19, fixture trade 28).
- `node scripts/check-vault46-browser.cjs chromium --only=sweep` -> **18/18 passed, exit 0** (8 pages × 8 widths, 64 screenshots).
- `node scripts/check-vault46-browser.cjs chromium` -> **128/128 passed, exit 0**.
- Final integration probe (deterministic fixture, 1280×900): loaded an optimizer recommendation into the calculator, opened the Trade Calculator pricing details and confirmed the provenance host rendered with `data-provenance-status=runtime-loaded`, all five pricing concepts, comparable population/uncertainty and runtime-vs-published details, with 0 page errors.
- Full local `check-site` workflow command set -> **112/112 steps passed, exit 0** (pre-merge and post-merge).
- Hosted Chromium PR run `52934058074` on `532719e1`: **success** (all Chromium/product/mobile/a11y steps pass); earlier full Chromium dispatch `52931555539` on `32f6b4be` also passed Chromium/product steps.
- Hosted WebKit dispatch run `52934054329` on `532719e1` (`webkit_only=true`): **success** — WebKit 27.2 `check-vault46-browser.cjs webkit` **128/128**, `check-phase-two-browser.cjs webkit` PASS, `check-long-session-441.cjs webkit` 118 interactions/errors 0, `check-vault451-browser.cjs webkit` PASS.
- Initial hosted WebKit dispatch `52931555539` on `32f6b4be`: 127/128. The single failure was WebKit reporting a blocked live Sleeper CORS 403 from localhost as a pageerror while opening the Market player card; the card already used fallback data. `532719e1` records that cross-origin network message separately as `ignoredNetworkErrors` without weakening uncaught-error or app assertions; local Chromium reran 128/128.
- Comparison runs used extracted commit trees under `.scratch/` (not committed); deployed 4.6 checked-in receipt remains the historical 107/107 evidence.

## Remaining notes / limitations

- Live data can change; the live assertions intentionally allow either a valid recommendation path or the policy no-suitable path, while the fixture guarantees coverage of the full recommendation workflow. The fixture is synthetic checked-in data, not population evidence.
- Final integration added `scripts/lib-vault-browser-fixture.cjs`, `scripts/audit-vault50-product-mobile.cjs` and the pricing provenance files to `.github/workflows/browser-smoke.yml` path triggers; hosted Chromium runs the product audit and hosted WebKit dispatch passed 128/128 on `532719e1`.
- Local VM still cannot launch WebKit (no supported EGL display). The public Pages asset check is gated to `push` on `main`, so it did not run on this PR or WebKit dispatch. Live data can block localhost cross-origin requests; those network messages are recorded separately from JS page errors.
