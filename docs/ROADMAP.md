# Vault site roadmap

Baseline at cc61c04d with [vaultvalues](https://github.com/jacobpalmer60-coder/vaultvalues) at 9ae9284. Documentation only. Validated application improvements ship automatically. See [development instructions](../AGENTS.md).

The site already models weekly trade reversals. Distinguish these estimates from observed results and from the independent price study. The [Control Center](VAULT_CONTROL_CENTER.md) audits public evidence only.

## Proposed sequence

1. **Reconcile evidence first.** Compare the latest control source manifest and model priorities in data/market-history/ with the frozen research receipts. Produce a table by season and format showing source timestamp, raw rows, eligible unique trades, priced trades, verified weekly joins and exclusion reasons. Mark unknowns explicitly. Start by checking whether both repositories reference the same snapshot.
2. **Check consistency locally.** Trace Calculator, Coach, Trade Grades and Managers through the shared owners in the architecture audit. Add fixtures for missing prices, mixed ownership weeks and two concurrent leagues. Confirm identical inputs produce consistent prices and each game counts once in joint reversals. Check Coach wording and mobile layouts before proposing UI changes.
3. **Evaluate a candidate offline.** Wait for validated research outputs. Specify as-of date, format, asset and pick identity, model version, coverage and reasons for unavailable estimates. Compare both sides against existing behavior in fixtures. Keep the live default intact.
4. **Release validated improvements automatically.** Present matched results, regressions, browser checks and rollback revision. After deployment verify deployed asset versions and live smoke results.

Update this file when evidence changes. Keep private inputs in the research environment.
