# Vault site roadmap

Baseline at cc61c04d with [vaultvalues](https://github.com/jacobpalmer60-coder/vaultvalues) at 9ae9284. Documentation only. Validated application improvements ship automatically. See [development instructions](../AGENTS.md).

The site already models weekly trade reversals. Distinguish these estimates from observed results and from the independent price study. The [Control Center](VAULT_CONTROL_CENTER.md) audits public evidence only.

## Proposed sequence

1. **Reconcile evidence first.** Compare the latest control source manifest and model priorities in data/market-history/ with the frozen research receipts. Produce a table by season and format showing source timestamp, raw rows, eligible unique trades, priced trades, verified weekly joins and exclusion reasons. Mark unknowns explicitly. Start by checking whether both repositories reference the same snapshot.
2. **Check consistency locally.** Trace Calculator, Coach, Trade Grades and Managers through the shared owners in the architecture audit. Add fixtures for missing prices, mixed ownership weeks and two concurrent leagues. Confirm identical inputs produce consistent prices and each game counts once in joint reversals. Check Coach wording and mobile layouts before proposing UI changes.
3. **Evaluate a candidate offline.** Wait for validated research outputs. Specify as-of date, format, asset and pick identity, model version, coverage and reasons for unavailable estimates. Compare both sides against existing behavior in fixtures. Keep the live default intact.
4. **Release validated improvements automatically.** Present matched results, regressions, browser checks and rollback revision. After deployment verify deployed asset versions and live smoke results.

Update this file when evidence changes. Keep private inputs in the research environment.

## 2026-12-18 · Manager comparison and audit

Release base and rollback reference d1ba0325. Vault Values research baseline 39498ed. Revert the application commit only if necessary to preserve intervening refreshes.

- Mobile sort retains focus on the selected visible control. Won then and Won now rank displayed wins. Managers now uses the same reliable count as Trade Grades. In the reference league 32 completed trades previously appeared as displayed grades, including five that failed ownership or price checks. No production grade weights changed.
- Open Managers, choose a team and select Download trade audit. The local text export joins the existing manager history to regular and playoff portfolios, prices, player horizons and connected transfers. Keep private reports outside public Git. Use the linked transaction IDs for reconciliation. Audit late picks and mixed chains separately before interpreting retained value.
- Reference replay used all 19 transaction buckets, 2025–26 weekly books, league scoring, player and pick history, draft results and matchups. Of 23 roster trades, 22 had supported attribution, 12 strategic reconstructions and 14 joint allocations. Six attributed trades preceded the draft and four lacked prior production. All 14 regular weeks matched actual points and both decision types. Joint change was +1 head-to-head, +1 median and −4.28 points. All weekly allocations used balanced-order approximation. No completed playoff result was available. This single league cannot validate a model.
- Chromium verified both directions of all mobile sorts and the local download. Layout checked at 320, 390 and 1280 px. Updated stale test fixtures for roster utility, historical bars, chart markers and dashboard navigation. Site regression checks passed across runs. The separate mocked pacing check intermittently fails at the 75 ms boundary and passed on rerun. Investigate gate-to-request timing separately before collector changes.
- Next compare reconstructed grades against saved calculator evaluations on matching timestamps. Keep missing strategy separate from neutral judgment. Test additional formats, replacement owners, missing matchup weeks and leagues without median games. Recheck playoffs after completed matchups. Private frozen research databases were absent from this workspace, so no independent fit or promotion was attempted.

### Release verification

GitHub Pages deployed 983fb3e2 including manager release a0a83f27 after a scheduled manifest update superseded the first build. The live grading audit flagged all 32 reconstructed sides because it expected roster-window-v2. The shared scorer and actual outputs use roster-utility-v5. Updated the revision assertion, keeping evidence, window and price safeguards. The other 22 sides had price only. No grade formula changed.

The browser fixture targeted hidden desktop sort buttons on phones. It now exercises visible controls and checks focus. The Trade Grades sort group overflowed by 50 px at 320 px. Allow its existing chips to wrap. Full local Chromium acceptance passed at 320, 390, 768 and 1280 px. Check the Pages run for this follow-up or a descendant if the manifest refresh supersedes it.

GitHub Pages deployed 37fcba55. Hosted browser tests and live Managers and Trade Grades passed. The broader calculator smoke test read the What-if panel while its worker was still calculating. Exercise the real input events and wait for both completed scenarios before comparing them and verifying the official grade remains unchanged. Also require the roster decomposition for finite strategic roster scores. CI still flagged the independent historical reader timing threshold. Changes to that collector start a bulk workflow, so leave it separate from UI work.
