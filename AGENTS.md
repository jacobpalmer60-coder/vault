# Vault development

Start with [the roadmap](docs/ROADMAP.md) and README.md. Check git status, branch and recent commits in both relevant checkouts. Compare with current main before building on this snapshot. Preserve unrelated edits and scheduled data updates. Resolve discrepancies against current code and dated research decisions before changing behavior.

Use a topic branch. Automatically deploy validated application improvements via the existing main release path without repeated approval. Preserve mobile design and zero cost. Run relevant regression and browser checks before release, verify deployed behavior and record rollback revision. Hold failing changes. This does not authorize paid services, extra bulk collection or automatic research model promotion. Keep secrets, raw records and local databases out of Git.

At handoff, update the roadmap in the same change. Record the date, source revisions, decisions, checks and results, unresolved risks and the next concrete action. Link related work in the other repo. Distinguish local, validated and deployed states.

## Site

Read [architecture](docs/architecture-roadmap-2026-12.md), [operations](docs/cloud-operations.md) and [trade evidence](docs/full-completed-trade-study.md). The static Pages client uses public Sleeper reads and scheduled JSON. Keep public audits separate from private calculator and registry data. Preserve league and team selection, freshness indicators and missing-data explanations.

Keep shared pricing, simulation and grading in vault-core.js. Preserve recalibrated VBA and provisional contextual-v3. Separate trade-date price, roster impact and hindsight. Completed deals cannot establish acceptance probabilities.

For logic changes run node scripts/check-core-loads.js and node scripts/check-math.js plus relevant checks from .github/workflows/check-site.yml. For UI work verify affected routes locally at mobile and desktop widths with populated and missing evidence. Record any skipped checks.
