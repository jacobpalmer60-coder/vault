# Vault development

Start with [the roadmap](docs/ROADMAP.md), [README](README.md), [development workflow](docs/development-workflow.md) and [development standards](docs/development-standards.md). Check git status, branch and recent commits in both relevant checkouts. Compare with current main before building on this snapshot. Preserve unrelated edits, scheduled data updates and the pending Vault 2.0 mobile redesign branch. Resolve discrepancies against current code and dated research decisions before changing behavior.

## Branches and safety

- `main` is the production branch. GitHub Pages publishes from `main`. Verify the remote `main` tip before starting; local refs may be stale.
- Use a new topic or review branch from the verified current `main`. Do not reuse or rewrite another chat's branch.
- Preserve the pending Vault 2.0 mobile redesign on branch `freebuff/81b56f5f147c0af6167efa9c` (remote tip `9773de28`, 5 commits ahead / 7 data-only commits behind `main` at 2027-01-02; unmerged and undeployed). Do not rebase, edit or discard it from another branch.
- Keep secrets, raw records, local databases and local checkpoints out of Git. Never paste credentials into chats, docs or commits.
- No paid services, no plan upgrades and no extra bulk collection. Keep existing storage and API limits.
- No automatic research model promotion. Changes to pricing formulas, grading weights, evidence rules or published receipts need explicit owner approval.

## Working rules

Use a topic branch. Classify each change by risk level in [development workflow](docs/development-workflow.md): Low (small UI, copy, styling, isolated bug fixes), Medium (cross-page features, navigation, shared UI, application behavior) or High (formulas, valuation models, data integrity, crawlers, database contracts, deployment changes). Low gets focused tests and lightweight review; Medium gets relevant regression tests and independent review; High gets full applicable validation, independent review and required owner approval. Do not require seven agent roles or all 135 check scripts for every change. Validated Low/Medium application improvements may use the existing main release path under the deployment gate. High-risk changes, documentation, research, data, crawler and model changes need explicit owner approval before merge or release. Preserve mobile design and zero cost. Run relevant regression, data and browser checks before release, verify deployed behavior and record the rollback revision. Hold failing changes. Treat missing evidence as unknown or unavailable, never as zero or neutral. Record skipped or blocked checks.

At handoff, update the roadmap in the same change. Record the date, source revisions, decisions, checks and results, unresolved risks and the next concrete action. Link related work in the other repo. Distinguish local, validated and deployed states.

## Sources of truth

The authoritative source map is [development standards §1](docs/development-standards.md). Start with the [roadmap](docs/ROADMAP.md), [Vault 4.4 rules](docs/vault-4-4.md), [architecture audit](docs/architecture-roadmap-2026-12.md), [trade evidence](docs/full-completed-trade-study.md), [design standards](docs/design-standards.md), [cloud operations](docs/cloud-operations.md), [defect register](docs/audit/vault50/DEFECT_REGISTER.md) and [technical debt](docs/technical-debt.md).

## Agents and responsibilities

Freebuff is the primary implementation agent. ChatGPT/Codex provide architecture and independent review outside Freebuff. Freebuff supports only these subagents: `freebuff-projects-subagent` for scoped implementation or checks, `researcher-web` for web research and `freebuff-auditor` for read-only review. Roles are optional hats, not a fixed roster. Use parallel subagents only when tasks benefit from independent execution; use read-only scoped subagents for parallel audits or release checks. See [development workflow](docs/development-workflow.md) for risk levels, file ownership and conflict rules.

One writer per file. The lead owns branches, commits, pushes, pull requests and the final roadmap update. Subagents return files changed, checks run, results and uncertainties. The implementer must not be the only reviewer.

## Quality gates

Size validation by the change's risk level in [development workflow §1](docs/development-workflow.md): Low uses focused tests and lightweight review; Medium uses relevant regression tests and independent review; High uses full applicable validation, independent review and required owner approval. Do not require seven agent roles or all 135 check scripts for every change. Every applicable gate in [development standards §6](docs/development-standards.md) must pass or be recorded as blocked and accepted by the owner: functional, mathematical, data integrity and evidence coverage, mobile and desktop regression, browser and visual, backward compatibility, independent code review and deployment approval. Record the evidence in the roadmap. Missing, skipped or blocked evidence is not neutral, a pass or a zero result. Hold failing changes.

## Site

Read [architecture](docs/architecture-roadmap-2026-12.md), [operations](docs/cloud-operations.md) and [trade evidence](docs/full-completed-trade-study.md). The static Pages client uses public Sleeper reads and scheduled JSON. Keep public audits separate from private calculator and registry data. Preserve league and team selection, freshness indicators and missing-data explanations.

Keep shared pricing, simulation and grading in vault-core.js. Preserve recalibrated VBA and provisional contextual-v3. Separate trade-date price, roster impact and hindsight. Completed deals cannot establish acceptance probabilities.

Choose checks by risk level and touched code (see [development workflow §1](docs/development-workflow.md) and [development standards §5.2](docs/development-standards.md)). For math or shared-engine changes run `node scripts/check-core-loads.js` and `node scripts/check-math.js` plus relevant checks from `.github/workflows/check-site.yml`. For UI work verify affected routes locally at mobile and desktop widths with populated and missing evidence. Record any skipped checks. For visible changes, update `patch_notes.html` and keep `how_we_grade.html` true.
