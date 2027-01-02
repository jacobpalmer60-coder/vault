# Vault development workflow

Date established: 2027-01-02. Updated: 2027-01-02 (Phase 1 follow-up: three risk levels replace the mandatory seven-role table; roles and subagents are optional helpers). Status: repository convention. This document defines risk levels, ownership, handoffs and review. It changes no runtime code, workflow file, data or deployment. It does not merge or deploy anything.

Companion documents: [AGENTS.md](../AGENTS.md), [development standards](development-standards.md), [design standards](design-standards.md), [technical debt](technical-debt.md).

## 1. Risk levels (start here)

Classify every change before starting. If unsure or the change mixes levels, use the higher level.

| Level | Typical changes | Required validation | Review and approval |
|---|---|---|---|
| **Low** | Small UI, copy, styling and isolated bug fixes | Focused tests for the changed behavior; affected page check at phone and desktop widths for UI work; `stamp-assets.js --check` if assets or CSS references changed | Lightweight review (second reader or quick `freebuff-auditor` pass); fix findings. No owner approval unless another rule requires it. |
| **Medium** | Cross-page features, navigation, shared UI and application behavior | Relevant regression tests for affected pages, shared modules and engines; relevant browser checks at phone/tablet/desktop widths; math/data checks when shared display semantics touch calculations or outcome fields | Independent review by someone who did not implement the change (for example `freebuff-auditor` or ChatGPT/Codex); defects fixed or recorded. Validated application changes may use the existing main release path. |
| **High** | Formulas, valuation models, data integrity, crawlers, database contracts and deployment changes | Full applicable validation: applicable `check-site.yml` jobs, math/core/reference checks, data integrity and contract checks, relevant Chromium/WebKit and live checks, and a rollback path | Independent review and required owner approval before merge or deployment. No automatic model promotion. |

Rules that do not change with level:

- Do not require seven agent roles or all 135 check scripts for every change. Run the checks that cover the changed behavior and risk. Record skipped or blocked checks; never treat missing evidence as a pass, neutral or zero.
- Preserve the safety and evidence standards in [development standards](development-standards.md): no secrets in Git or workflows, no unapproved schedule/permission/API-ceiling/paid-service changes, no hand-edited generated files, no closed or invented missing evidence.
- Low risk does not permit skipping focused tests or a review. Medium and High risk never bypass owner approval when a High-risk area or production release rule applies.
- High-risk changes do not ship by default or on a schedule; only explicit owner approval permits release.

This table is the sizing rule. Commands and detailed gate definitions are in [development standards](development-standards.md).

## 2. Actual Freebuff capabilities and limits

Verified against the Freebuff environment on 2027-01-02:

| Capability | What it is | What it is not |
|---|---|---|
| Lead agent | One coding agent owns the chat workspace: reads, edits, runs commands, uses browser preview tools and `cloud_git` to fetch or push. | It cannot approve its own independent review. |
| `freebuff-projects-subagent` | Full coding agent in the same workspace for one independent part of the task. Up to 6 per call and 20 running at once. It can read, edit and run checks, and returns a final report. | It cannot spawn subagents. It edits the shared workspace, so two subagents given the same file will conflict. |
| `researcher-web` | Answers one research question using web search. | It does not edit the repository. |
| `freebuff-auditor` | Read-only demanding reviewer. One at a time. It can read and run things, but changes nothing. | It is not a test runner replacement or an implementer. |
| ChatGPT / Codex | External architecture and independent review participants chosen by the owner. | Freebuff cannot call them automatically. The owner or lead must copy their findings into the work record. |
| GitHub Actions | Hosted CI and scheduled data jobs run after push. | Checks do not run on push for an uncommitted local change. |
| Browser preview | Local server preview and Playwright-based checks for UI work. | It does not prove WebKit, physical-device, screen-reader or production performance behavior. |

Only the listed Freebuff subagents are actual automation. There are no built-in agent types named after specialist roles. Roles below are optional hats filled by the lead, a scoped `freebuff-projects-subagent`, `researcher-web`, `freebuff-auditor`, ChatGPT/Codex or a human. For parallel read-only audits, use scoped `freebuff-projects-subagent` tasks with explicit read-only instructions, or run `freebuff-auditor` separately. Only use parallel subagents when tasks benefit from independent execution, such as separate branch and release-state audits or disjoint-file work.

Conventions not enforced by tooling: disjoint file ownership, review sign-off, the handoff format and the deployment gate. Treat them as required process rules, not automatic checks.

## 3. Roles are optional helpers

Use only the hats a change needs. One agent may hold several, except implementer and independent reviewer for the same change. Do not create a seven-agent roster.

| Hat | Executor | Owns | Required output |
|---|---|---|---|
| **Implementer / lead** | Lead or a scoped `freebuff-projects-subagent` | Baseline choice, branch, smallest change, file scope, focused checks, roadmap update, final report | Scope, files changed, commands and results, uncertainties, next action |
| **Specialist helper (as needed)** | Scoped `freebuff-projects-subagent`, with `researcher-web` for a source question | Assigned UI, math/data, Worker, workflow, browser/QA or performance work only | Contract, fixture, benchmark or browser evidence; skipped checks; limits |
| **Independent reviewer** | `freebuff-auditor` and/or ChatGPT/Codex, separate from implementer | Review of requirements, diff, math/data, design, tests and risk | Confirmed defects, observations, resolved items and sign-off or hold decision |
| **Owner / deployment approver** | Repository owner | Required owner approval for High-risk changes and explicit approval for docs, research, data, crawler, Worker, workflow and model changes; release decision | Approval line: date, approver, revision and basis |

Architecture decisions from ChatGPT/Codex should be specific: constraints, trade-offs, files affected, tests required, open questions. Record architecture decisions and review evidence in the roadmap entry or a linked file committed with the change. Independent review is only independent when the reviewer did not write the change and reviews the actual diff and evidence.

## 4. File ownership and conflict prevention

- Give each subagent a disjoint list of files it owns. State files it must not touch.
- Serialize work on shared files: `vault-core.js`, `vault-contracts.js`, `vault.css`, `tailwind.css`, `vault-nav.js`, `trade.html`, `package.json`, `package-lock.json`, `.github/workflows/*`, `data/**`, `docs/ROADMAP.md` and `AGENTS.md`. One writer at a time; other agents report needed changes to the lead.
- Generate, do not hand-edit: `tailwind.css` (Tailwind build), asset stamps (`scripts/stamp-assets.js`), published data and receipts (their generators). Restore unrelated receipt changes before commit.
- Only the lead changes git state: create or switch branches, fetch, pull, rebase, merge, commit, push and open pull requests. Subagents do not commit, reset or push.
- Do not edit the pending Vault 2.0 branch's files from another branch. Preserve `freebuff/81b56f5f147c0af6167efa9c` (remote tip `9773de28`; 5 commits ahead / 7 data-only commits behind `main` at 2027-01-02; unmerged and undeployed). Do not reuse another chat's worktree or branch.
- If a subagent is blocked, uncertain or finds a conflicting edit, it stops and reports. It does not invent data or overwrite another change.

## 5. Standard work sequence

1. **Verify baseline.** Fetch/check current `main`, branch and status, recent commits and pending branches. Read the relevant docs and current code. Compare claims with source before changing behavior.
2. **Classify and scope.** Assign Low, Medium or High risk from §1. For a small change, keep the scope note short: goal, non-goals, files, checks, rollback revision.
3. **Create a review or topic branch** from the verified current `main` with a descriptive name. Use a new branch for documentation review.
4. **Split work only when useful.** Parallelize independent read-only audits or disjoint-file work. Do not add extra agents just to fill roles.
5. **Implement.** Make the smallest change that satisfies the request. Follow [development standards](development-standards.md). Run focused checks.
6. **Validate by risk level.** Run the checks required by §1. Fix failures at the cause; never weaken assertions or suppress application errors. Record skipped or blocked checks.
7. **Review.** Low: lightweight review. Medium: independent review. High: independent review and required owner approval. Record findings and resolution.
8. **Handoff.** Update [ROADMAP.md](ROADMAP.md) in the same change. Record date, baseline, risk level, files, decisions, checks and results, skipped checks, risks, next action and rollback revision. State clearly whether the work is local only, validated or deployed.
9. **Push and release.** Push the branch or open a pull request only when the task asks. Merge and deployment follow the deployment gate below.

## 6. Parallel subagents and context efficiency

- Use parallel subagents only when independent execution adds value: separate audits, independent branch facts vs release evidence, or disjoint files with one writer per file.
- Read-only audit tasks must say "read-only: do not edit, commit or push" and name the exact scope and questions.
- Point agents to existing docs and exact files; do not paste whole files or repeat rules already in this repository.
- Do not run the same heavy check in parallel across agents. The lead runs the final integrated check once.
- Subagents return: summary, files changed (or "none"), commands and results, uncertainties, next action. Keep reports short.
- Reuse existing reference documents: [vault-4-4.md](vault-4-4.md) for architecture/math/testing rules, [math-reference.md](audit/vault50/math-reference.md), [analytical-registry.md](audit/vault50/analytical-registry.md), [full-completed-trade-study.md](full-completed-trade-study.md), [design standards](design-standards.md), [technical debt](technical-debt.md).

## 7. Quality gates

The canonical gate definitions, commands and evidence requirements are the table in [development standards §6](development-standards.md). Apply the gates that cover the changed behavior at the depth required by the risk level in §1. Hold failing changes. A missing, skipped or blocked gate is recorded and never treated as a pass.

## 8. Deployment gate

The repository has no separate deploy workflow in `.github/workflows`. GitHub Pages publishes from `main`; Cloudflare Workers are deployed outside these workflows. Follow the existing main release path, and do not change deployment configuration, schedules, permissions or secrets as part of unrelated work.

- The owner is the deployment approver. Record the approval line in the roadmap entry: date, approver, revision and basis (standing approval for validated application improvements, or explicit approval for other changes).
- **Validated Low/Medium application improvements** may use the existing main release path under standing approval when the checks and review required by §1 pass, deployed behavior is verified and the rollback revision is recorded.
- **High-risk changes, and documentation, research, data, crawler, Worker, workflow and model changes**, need explicit owner approval before merge or deployment.
- No paid services, plan upgrades, extra bulk collection or automatic research model promotion.
- Record what was verified locally, what hosted CI or Pages reported, and what was not checked. If deployment state is unknown, say so.

## 9. Definition of done

- Requested outcome is complete and nothing extra was changed.
- Risk level and scope are recorded; files changed are listed; unrelated work, scheduled data and the pending Vault 2.0 branch are preserved.
- Required checks and review for the risk level pass, and skipped or blocked checks are named.
- High-risk changes have the required owner approval recorded.
- Roadmap entry records date, revisions, risk level, decisions, evidence, risks, rollback revision and next action.
- Local, validated and deployed states are clearly separated.
