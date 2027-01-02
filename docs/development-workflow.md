# Vault development workflow

Date established: 2027-01-02. Status: repository convention. This document defines roles, ownership, handoffs and review. It changes no runtime code, workflow file, data or deployment. It does not merge or deploy anything.

Companion documents: [AGENTS.md](../AGENTS.md), [development standards](development-standards.md), [design standards](design-standards.md), [technical debt](technical-debt.md).

## 1. Actual Freebuff capabilities and limits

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

There are no built-in agent types named "lead architect", "frontend developer", "backend developer", "data and mathematics specialist", "QA and browser testing specialist", "performance specialist" or "independent code reviewer". Those are proposed role conventions. Fill them with the lead, a scoped `freebuff-projects-subagent`, `researcher-web`, `freebuff-auditor`, ChatGPT/Codex or a human. Only the listed Freebuff subagents are actual automation.

Conventions not enforced by tooling: disjoint file ownership, review sign-off, the handoff format and the deployment gate. Treat them as required process rules, not automatic checks.

## 2. Roles and responsibilities

Use only the roles a change needs. The same agent may hold two roles, except implementer and independent reviewer for the same change.

| Role | Proposed executor | Owns | Must not edit or decide | Required output |
|---|---|---|---|---|
| **Lead architect** | Owner + ChatGPT/Codex for architecture; Freebuff lead coordinates delivery | Baseline choice, scope, acceptance criteria, architecture decisions, task split, branch integration, roadmap update, final report | Does not silently change pricing formulas, grading weights, data or scope | Decision record: baseline revision, scope, acceptance criteria, risks, review mapping, rollback revision |
| **Frontend developer** | `freebuff-projects-subagent`, scoped to named pages and UI scripts | Assigned HTML, CSS, navigation, UI rendering and page glue | Must not edit shared math, `data/`, Workers, workflows or roadmap; must not change `tailwind.css` by hand | Routes changed, phone/desktop evidence, missing-evidence states, accessibility notes, asset-stamp result |
| **Backend developer** | `freebuff-projects-subagent`, scoped to named Workers, ingestion scripts or workflow files | Workers, crawlers, publication scripts, schemas and assigned workflow changes | Must not change schedules, API ceilings, permissions, secrets, paid services or production databases without explicit owner approval | Contract and fixture checks, dry-run evidence, migration/compatibility notes, rollback path |
| **Data and mathematics specialist** | `freebuff-projects-subagent` plus `researcher-web` when a source question is needed | Shared pricing, simulation, grading, analytics engines, contracts, research scripts and receipts | Must not change formulas, weights, published data or model versions without explicit owner approval | `check-core-loads`, `check-math` result, independent reference/parity/property checks, coverage and denominator evidence |
| **QA and browser testing specialist** | `freebuff-projects-subagent` or lead, read-only on application code | Test execution, fixtures, viewport and state coverage, failure reports | Must not weaken assertions, suppress application errors or fix failures silently | Commands, viewports, pass/fail counts, skipped checks, artifacts, unresolved failures |
| **Performance specialist** | `freebuff-projects-subagent`, scoped to benchmark or cache work | Benchmark scripts, cache behavior, measured hot paths | Must not trade correctness or change behavior for speed; no unmeasured speedup claims | Paired before/after numbers on the same fixture, heap/byte/latency evidence, limits |
| **Independent reviewer** | `freebuff-auditor` and/or ChatGPT/Codex, separate from implementer | Review of requirements, diff, math/data, design, tests and risk | Must not implement or approve their own work; findings must not be ignored without record | Review report with confirmed defects, observations, resolved items and sign-off or hold decision |

Architecture decisions from ChatGPT/Codex should be specific: constraints, trade-offs, files affected, tests required, open questions. The roadmap entry is the canonical handoff record. Architecture decisions and independent review evidence either appear there (date, revision reviewed, reviewer/tool, findings, decision or sign-off/hold) or in a linked file committed with the change. Independent review is only independent when the reviewer did not write the change and reviews the actual diff and evidence.

## 3. File ownership and conflict prevention

- Give each subagent a disjoint list of files it owns. State files it must not touch.
- Serialize work on shared files: `vault-core.js`, `vault-contracts.js`, `vault.css`, `tailwind.css`, `vault-nav.js`, `trade.html`, `package.json`, `package-lock.json`, `.github/workflows/*`, `data/**`, `docs/ROADMAP.md` and `AGENTS.md`. One writer at a time; other agents report needed changes to the lead.
- Generate, do not hand-edit: `tailwind.css` (Tailwind build), asset stamps (`scripts/stamp-assets.js`), published data and receipts (their generators). Restore unrelated receipt changes before commit.
- Only the lead changes git state: create or switch branches, fetch, pull, rebase, merge, commit, push and open pull requests. Subagents do not commit, reset or push.
- Do not edit the pending Vault 2.0 branch's files from another branch. Do not reuse another chat's worktree or branch.
- If a subagent is blocked, uncertain or finds a conflicting edit, it stops and reports. It does not invent data or overwrite another change.

## 4. Standard work sequence

1. **Verify baseline.** Fetch/check current `main`, branch and status, recent commits and pending branches. Read the relevant docs and current code. Compare claims with source before changing behavior.
2. **Architecture and scope.** Lead and architect (ChatGPT/Codex when needed) write scope, non-goals, acceptance criteria, risk level, required roles and gates. For a small change, keep this to a short note.
3. **Create a review or topic branch** from the verified current `main` with a descriptive name. Use a new branch for documentation review.
4. **Split work.** Lead writes short briefs with goal, owned files, must-not-touch files, required checks and expected report. Parallelize independent read-only or disjoint-file work.
5. **Implement.** Make the smallest change that satisfies the request. Follow [development standards](development-standards.md). Run focused checks.
6. **Validate.** QA runs functional, math/data, browser/visual and regression checks as applicable. Performance specialist measures if performance is in scope. Failures are fixed at the cause.
7. **Independent review.** `freebuff-auditor` and/or ChatGPT/Codex review the diff and evidence. Record defects; fix and recheck. Hold failing changes.
8. **Handoff.** Update [ROADMAP.md](ROADMAP.md) in the same change. Record date, baseline, files, decisions, checks and results, skipped checks, risks, next action and rollback revision. State clearly whether the work is local only, validated, or deployed.
9. **Push and release.** Push the branch or open a pull request only when the task asks. Merge and deployment follow the deployment gate below.

## 5. Context efficiency

- Point agents to existing docs and exact files; do not paste whole files or repeat rules already in this repository.
- Give each subagent one clear deliverable, a narrow file scope and the checks it must run.
- Do not run the same heavy check in parallel across agents. The lead runs the final integrated check once.
- Subagents return: summary, files changed, commands and results, uncertainties, next action. Keep reports short.
- Reuse existing reference documents: [vault-4-4.md](vault-4-4.md) for architecture/math/testing rules, [math-reference.md](audit/vault50/math-reference.md), [analytical-registry.md](audit/vault50/analytical-registry.md), [full-completed-trade-study.md](full-completed-trade-study.md), [design standards](design-standards.md), [technical debt](technical-debt.md).

## 6. Quality gates

The canonical gate definitions, commands and evidence requirements are the table in [development standards §6](development-standards.md): functional, mathematical, data integrity and evidence coverage, mobile and desktop regression, browser and visual, backward compatibility, independent code review and deployment approval. A change is not ready until every applicable gate passes or the gap is recorded and accepted by the owner. Hold failing changes.

## 7. Deployment gate

The repository has no separate deploy workflow in `.github/workflows`. GitHub Pages publishes from `main`; Cloudflare Workers are deployed outside these workflows. Follow the existing main release path, and do not change deployment configuration, schedules, permissions or secrets as part of unrelated work.

- The owner is the deployment approver. Record the approval line in the roadmap entry: date, approver, revision and basis (standing approval for validated application improvements, or explicit approval for other changes).
- **Validated application improvements** may use the existing main release path when all quality gates pass, independent review is recorded, deployed behavior is verified and the rollback revision is recorded. This is the standing owner approval referenced in [AGENTS.md](../AGENTS.md).
- **Documentation, research, data, crawler, Worker, workflow and model changes** need explicit owner approval before merge or deployment.
- No paid services, plan upgrades, extra bulk collection or automatic research model promotion.
- Record what was verified locally, what hosted CI or Pages reported, and what was not checked. If deployment state is unknown, say so.

## 8. Definition of done

- Requested outcome is complete and nothing extra was changed.
- Files changed are listed; unrelated work, scheduled data and the pending Vault 2.0 branch are preserved.
- Required checks pass and skipped or blocked checks are named.
- Independent review is recorded.
- Roadmap entry records date, revisions, decisions, evidence, risks, rollback revision and next action.
- Local, validated and deployed states are clearly separated.
