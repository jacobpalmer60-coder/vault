# Phase 4 progress ledger

2026-12-19 UTC · M0. Reconciled clean main heads Vault 3ead63e9 and Vault Values 6fab44f. Preserve the Phase 3 snapshot and published scoring. The private research protocol freezes the former test as diagnostic only. No new collection or promotion. Next compare preserved releases, then exercise publication and forecast controls. Keep private inputs outside source control.

## M1 · Archive protection and recovery

2026-12-19 UTC. [Individual key and canonical payload reconciliation](reconciliation.jsonl) across digest-pinned public primary (01:05 UTC snapshot) and midnight backup. Compare each file in the private companion using node --expose-gc --max-old-space-size=4608 scripts/compare-archives.cjs OLD NEW YYYY sha256:OLD sha256:NEW. Identical archive bytes reused locally. Peak local comparison RSS 2,708 MiB. No private registry, owner records or new Sleeper calls.

| Season | Trades in backup | Added | Leagues added | Drafts added | Missing format trades |
|---|---:|---:|---:|---:|---:|
| 2021 |370398|0|0|0|0|
| 2022 |642460|0|0|0|0|
| 2023 |1058744|0|0|0|0|
| 2024 |1799583|343|30|24|0|
| 2025 |2259297|476|42|35|0|
| 2026 |1999439|730|55|36|103226|
| 2027 |8|0|0|0|0|

Zero backup-only, reordered or changed shared records across trades, drafts and leagues. The 1,549 additional trades establish growth only. The 2026 gap spans Oct 27–Dec 17 across 26,593 league keys and neither dictionary fills any. Revisit could append transactions without their season settings. That path is now deferred with its cursor intact. The original cause for each league is unknown. Match exact season and 12-character league key to preserved evidence locally. Check collisions and settings history before approval. Never transfer settings across renewals.

[Six downward steps](history.txt) in 555 crawl-stats commits from September through Nov 6. Oct 28 erased the majority of 2023, Oct 30 hit 2021 and 2023, Nov 4 hit 2021, 2022 and 2026. For 2026 the count fell from 1,429,615 to 3,126, leagues 81,878 to 137, drafts 67,800 to 112. The later 995,630 and eventual two million do not establish which original keys returned. Git stats have counts only. No contemporaneous full pre-loss key manifest located among the releases, restore refs and recent artifacts reviewed. Sealed league pulls require the owner's local evidence. **No recovered records claimed.**

### Protection and recovery procedure

Same-key changes formerly passed the count and key checks. Mark now records SHA-256 per payload, normalizing only within-side ordering. Validate section types and value shapes, dates and season headers. Enforce prior counts including tiny years and protect backup rotation with an independent comparison. Runner-only receipts contain keys. Keep them out of logs. Corrections require a private reviewed JSON array passed as the final argument of crawl-guard.js same after the receipt path. Each entry needs year as string, section, key, before and after lowercase SHA-256 of canonical JSON, reviewer, reason and evidence. Unused entries fail. Record the logged manifest digest with the review. No unattended exceptions. Keep private correction provenance locally.

Local full replay on 8 GiB / two CPUs with concurrent work took 221.1 s to mark and 204.8 s to verify. Peak RSS 2,331,056 KiB and scratch 450 MiB. The largest process fits the tested 4,608 MiB Node heap. Hosted capacity and worst-case 105-minute job headroom still require telemetry. Tests cover missing files, compressed truncation, corrupt state, collisions, lost keys, unauthorized changes, approved corrections, interrupted rename, stale writers and retry. Run node scripts/check-crawl-guard.cjs and node scripts/check-archive-release.cjs.

Publication stages changed bytes, verifies the release digest, retains the old asset as .previous and checks final canonical names before checkpointing. Recovery restores an absent canonical name from its prior asset before collection. An orphan .pending with different bytes blocks replacement. Inspect and preserve all copies, compare with the last accepted receipt and resolve manually before retrying. No all-season atomic commit on GitHub Releases. Single-writer concurrency and digest checks reduce risk but cannot exclude an independent external writer between calls. Keep the scheduled chain and cooldown. No live destructive drill. Roll back code by reverting the change on latest main, keeping newer data and all recovery files.

### Price coverage

[Full independent scan](price-evidence.json) matched 8,028,252 routed, 5,637,255 priced and 2,390,997 excluded. Exact mutually exclusive reason combinations and per-format counts in JSON. Of unquoted pieces, 2,661,115 picks predate snapshots, 1,600,400 player appearances have no mapped series, 48,767 lack a usable window and 4,419 have zero marks. No replacement quotes inserted. Another 2,391,132 pieces are deliberately omitted (late picks, kicker or defense). Among priced exchanges, 2,037,461 use at least one other-year proxy and 1,230,111 a same-year plain-format proxy. 409,118 include a normalized name shared by multiple catalog entries. These risks overlap and do not prove incorrect identity. This is descriptive inclusive-day pricing. Require strict prior evidence for forecasts. Next verify inactive IDs against vintage catalogs and local crosswalks.

## M2 · Release candidate

2026-12-19 UTC. League of Gold saved calculator initial local response bytes fell from 14,164,128 to 10,737,103 by deferring six reads including optional provider sheets and completed market comparables. This shifts work to a two-sided offer or explicit tool use. Grade evidence and roster loads remain intact. Fixed market format reuse, delayed history overwrite, stale comparison cache and apparently perpetual external-source loading. Trade details mark uncertain joint splits. Control Center reports interrupted transfers, deferred settings and missing release files. Added checkpoint preflight after observing 1,844 public Actions caches totaling 10,733,391,778 bytes near 10 GiB. Cache loss must fail closed. Never purge the only useful checkpoint.

Passed local site suite, core, math, stamp and Phase 4 race and failure tests. Chromium passed at 320, 390, 768 and 1280, progressive diagnostics and interrupted archive scenarios, repeated calculator loads, and saved desktop, phone and small phone trade flows. No mobile League layout change. Review hosted CI, public stamps and the next natural ingestion before declaring end-to-end recovery.

## M3 · Probabilities and cross-tool evidence

[Contracts, defect example and analytical boundaries](contracts.md) · [Workflow scorecard](workflows.csv). The scorecard covers every configured workflow and a rolling 100-run repository window at 02:24 UTC. Unobserved jobs have no inferred status. Latest failures for projections, WebKit and pacing were on older revisions. See Phase 2 and Phase 3 for the respective repairs. Cloudflare read access confirmed seven Workers, nine recorded observability events on December 18 UTC, and no access to account billable usage (403). Event count cannot establish invocation headroom. Avoid changing billing or cache retention based on this observation.

First release ab973f53 after eb137e87. [Site CI](https://github.com/jacobpalmer60-coder/vault/actions/runs/50431097034) and [browser and hosted public asset verification](https://github.com/jacobpalmer60-coder/vault/actions/runs/50431097258) passed. Pages deployment 8679871928 succeeded on descendant 6323379f with only generated data changes. Direct cloud egress to Pages was blocked, hosted browser verification is the independent live check.

Next release adds nested postseason constraints after reproducing the impossible title probability. Passed full local site suite again, 500 randomized fields, desktop and mobile Chromium, archive interruption and repeated calculator interactions. Revert just the odds and stamped-asset change for rollback. Preserve concurrent receipts. No experiment or grading change shipped.

## M4 · Release receipts and archive hardening · 2026-12-19 UTC

9fabb23d passed [site CI](https://github.com/jacobpalmer60-coder/vault/actions/runs/50431832098) and [browser and public asset verification](https://github.com/jacobpalmer60-coder/vault/actions/runs/50431832111). [Pages](https://github.com/jacobpalmer60-coder/vault/actions/runs/50431945029) deployed 2a3be20e, deployment 8679959652 at 02:30 UTC. [Subsequent build](https://github.com/jacobpalmer60-coder/vault/actions/runs/50433242001) of 6dce32e2 preserved the application and added scheduled data. Targeted rollback of odds alone uses parent 6323379f as reference. Preserve newer data when reverting code.

The extra archive pass found that matching the number of orphaned records could hide a new orphan after another was repaired. Count the retained unknown keys directly and require that they explain every missing mapping. Validate restored payloads before republishing a missing season. Verify league identity, format structure and deadlines on new reads. On the frozen census the full guard rechecked every retained payload. A calendar-only rule rejected genuine archived evidence. Keep season identity from the source, reject records more than one year before the league year and flag very late dates for review. There are 9, 9, 7 and 16 trades dated more than one year after 2021, 2022, 2023 and 2024 respectively, plus one 2022 draft. Possible status timestamp edits remain unverified. No date reassignment, deletion or retraining. One year either side can reflect an offseason.

The ordinary [ingestion run](https://github.com/jacobpalmer60-coder/vault/actions/runs/50433203153) on 1fe09bd1 passed input and checkpoint verification, reached market collection. Check its completion before trusting the new publication path. It predates the last orphan and recovery refinements. The hosted daily step can exit early when today's backup already exists. Verify primary and backup separately at the next actual rotation, inspect pending and previous names, then check the latest Control Center asset and receipt times. Never infer recovery from a growing total.

[Private research release ff7cbbc](https://github.com/jacobpalmer60-coder/vaultvalues/commit/ff7cbbc) contains the PC campaign, research workflow gates and analytical tests. No independent valuation or strategy changes promoted. Next use exact provenance to review chronology anomalies, old keys, provider identity and disputed pick custody. Keep assisted corrections out of unattended ingestion. Check correctness on future untouched observations before recalibrating.
