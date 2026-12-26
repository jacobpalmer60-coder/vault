# Ingestion reliability audit

Audit step: 3 · Production `main` `986dec069c35aea61ae56ec7e0af5a2ae707fe1b` · Candidate `01e3824c7cb5633fae63fec98a3087e74e755a87` · Evidence: `.github/workflows/crawl-sleeper.yml`, `update-data.yml`, `reprice-market.yml`, `market-history.yml`, `refresh-projections.yml`, `control-source-receipts.yml`; `scripts/crawl-sleeper-trades.js`, `pull-league-deltas.js`, `crawl-guard.js`, `archive-release.cjs`, `sleeper-rate-safety.js`, `sleeper-historical-checkpoint.js`, `sleeper-endpoint-cache.js`, `checkpoint-inputs.cjs`, `lib-atomic-write.cjs`, `publish-refresh.sh`; branch `origin/feature/crawler-lifecycle-readiness` at `3d06c9f5`; results `probes/results/step3-integrity-main.json`.

## 1. Current observed state (`data/market-history/crawl-stats.json`, 2026-12-26)

| Field | Value |
|---|---:|
| Total trades / league-seasons | 8,357,663 / 435,425 |
| Seasons present | 2021, 2022, 2023, 2024, 2025, 2026, 2027 (pre-2024 preserved by policy; `MIN_SEASON=2024`) |
| Last run | 838 calls, 748 s, 353 new trades, 0 retries, no stop reason |
| Runs stored | 72 |
| Queue | 2 leagues, 782,302 managers, 34,396 revisits |
| Settings recorded | callsPerMinute 795, runMinutes 12, minSeason 2024, discoveryMode current-priority |
| Deferred formats | 6,908 |
| KTC seeding | daily from KTC's public trade feed (URL regex on `sleeper.app/leagues/<id>`) |

Throughput: 838 calls / 748 s = **67.2 calls/min**, an order of magnitude below the 795/min ceiling; the
limit is single-flight sequential latency (one request at a time, ~0.9 s average), not the pacing token.
For a 29-minute discovery run the call budget (29 × 795 = 23,055) is never the binding constraint; time
is. With ~2–3 calls per league and ~15–18 transaction weeks per new league-season, one run covers only tens
to low hundreds of leagues. Reaching the 782k manager queue at this rate would take years; the archive is a
selected convenience sample, not a near-census. The comment in `crawl-sleeper-trades.js` ("at most
CALLS_PER_MIN (500)") is stale versus the workflow value 795; the header also says "a run every hour" while
historical runs are 48 min + 12 min discovery and chained.

## 2. Pacing, rate limits and retries

- **Pacing:** `get()` sleeps `lastCall + 60000/CALLS_PER_MIN − now`, one request at a time; 30 s timeout per
  request (`AbortSignal.timeout(30000)`). Workflow sets `CALLS_PER_MIN=795`, reserving 5 calls/min for the
  bounded cloud matcher; on cooldown (`reduceUntil`) it drops to **395/min**. These are below Sleeper's
  stated 1,000/min term guidance (cited in script header).
- **429 handling:** immediate stop (`sleeper-rate-safety.js` writes `.sleeper-cooldown/sleeper-cooldown.json`
  with `until = now + max(1 h, Retry-After)`, `reduceUntil = until + 24 h`). Workflow skips collection and
  chaining during cooldown; the hourly schedule is the backup. Correct and conservative.
- **5xx/network:** one retry after 60 s, then stop the run (not the workflow; `main` catches the stop). The
  workflow "Try once more after a failure" only fires on job failure, waits 5 min, and skips if the prior
  run also failed. Retry counter recorded in crawl-stats. Abort of a request is not retried when budget is
  spent or stopped.
- **Synthetic validation:** `check-sleeper-paced-reader.cjs` passes ("adaptive rolling reads, ordered
  results, paced requests, drain on failure, immediate 429 stop"); `check-unified-sleeper.js` passes;
  `check-crawl-guard.cjs` passes; `check-production-resilience-441.js` passes (83 assertions);
  `check-workflow-security-441.js` passes (639 assertions, 57 pinned action uses, 18 workflows).
  `sleeper-historical-checkpoint.js` AES-256-GCM VHC1 format rejects tampered/expired (>7 days) checkpoints
  (code review; covered by the crawler-readiness test on the feature branch, not on main).

## 3. Checkpointing, atomicity and recovery

| Mechanism | Implementation | Evidence / risk |
|---|---|---|
| Crawl to-do state | `.crawl/sleeper-state.json` restored/saved via Actions cache (key `sleeper-crawl-<run_id>`, restore prefix); saved after trade release publication | If cache is empty (first run, eviction, manual deletion), `checkpoint-inputs.cjs` throws because it requires non-empty `seenLeagues` and arrays — **the workflow aborts before collection and has no bootstrap path**. Synthetic test: valid state exit 0; `{}` state exit 1. Locally without state files it also exits 1 (expected, but shows the gate). |
| League-pull state | `.league-pull/state.json` restored/saved via cache; `checkpoint-inputs.cjs` requires `done`/`known` arrays | Saved only after encrypted upload step (if upload fails, cached state not saved) — good ordering. Same empty-cache gate. |
| Trade season files | `writeSeason`: gzip to `<season>.json.gz.tmp`, fsync-less write + rename; only 2 seasons open (LRU flush) to bound V8 heap | Good atomic rename; fsync not called (lib-atomic-write is fsynced, `writeSeason` is not). Crash could leave old or new complete file, not partial. |
| State save | `save()` flushes season docs first, then writes state temp + rename | Correct ordering (trades before progress). No fsync. |
| Crawl stats | `writeStats` writes `crawl-stats.json` directly (not temp+rename) | Low risk (regenerated next run); but a reader during write can see partial JSON. |
| Release uploads | `archive-release.cjs pin/check/publish`, `crawl-guard.js same/check/merge`; daily backup release; restore branch merge preserves union | Workflow downloads all `*.json.gz`, pins, checks digest (no "|| true"); missing seasons recovered from backup; guard checks prevent shrinking seasons. 2026-11-04 loss (1.4M trades) is documented history. |
| Cooldown persistence | `.sleeper-cooldown` restored/saved separately (`if: always()`) after both phases | Correct: a failed market upload cannot advance crawl checkpoint via cooldown save. |
| Endpoint cache | Runner-local `SLEEPER_ENDPOINT_CACHE` with regex allow-list, 1 h TTL, mode 0600, removed at job end | Raw responses never enter persistent Actions cache (privacy claim consistent with code). |
| Sealed checkpoints | VHC1 AES-256-GCM, max age 7 days, digest/season/id binding; forbidden raw endpoint data in cache | Code reviewed; tamper test lives in branch checker (passed there). |
| Private registry sync | Optional, HMAC + OIDC short-lived token, failure non-fatal (`continue-on-error`), `.registry-sync` cache only opaque pending metadata | `id-token: write` at job level is justified by `historical-registry-sync.cjs` OIDC use. |
| Atomic generated data | `lib-atomic-write.cjs` temp+fsync+rename; `publish-refresh.sh` single-file commit with upstream-diff check before rebase and push | Correct for concurrent refresh; uses `git rebase --onto` carefully. `update-data.yml` uses direct `git add` + rebase loop without per-file conflict handling, refusing on conflict (safer than overwrite). |

### Cold-start and cache-expiry finding (confirmed operational risk)
`checkpoint-inputs.cjs` is executed on every run after cache restore. Because the cache is keyed per run
and GitHub Actions caches can be evicted after 7 days of no access (or lost on repository migration/manual
clear), a cold start cannot succeed: the job fails with "Missing or invalid collection checkpoint.
Restore the previous known good state before collecting." There is no documented/manual bootstrap workflow
in the repo; a fresh clone/runner cannot restart collection without reconstructing state. The gate protects
against resetting progress, but the failure mode is a hard stop, not a guided recovery. Severity P2
(availability), not data corruption.

### Race conditions / concurrent scheduled commits
- Six workflows push to `main` (update-data, crawl-sleeper stats, reprice-market, market-history,
  control-source-receipts, refresh-projections). All use rebase/retry loops (3–5 attempts) and refuse
  conflicted rebases; `control-source-receipts` does `git fetch --depth=1` + `git reset --hard origin/main`
  each attempt and rebuilds derived manifests, so it converges; `refresh-projections` uses
  `publish-refresh.sh` with an upstream-target-diff check; `crawl-sleeper` publish-stats deliberately
  discards all `data/market-history` changes (`git checkout -- data/market-history/`) before pull and then
  copies only crawl-stats/coverage files — this means **any other tracked `data/market-history` file changed
  by the run is silently discarded** (intentional scope control now, but brittle if a future step writes
  there). `update-data.yml` archives the prior published grade-values via the GitHub API (`commits?path=
  data/grade-values.json`) at the start, then adds/commits its own changes; the newly published file is
  archived only on the next run (one-day lag, see DI-11/28).
- `crawl-sleeper.yml` self-chains (`gh workflow run crawl-sleeper.yml --ref main`) on success; the hourly
  cron is only a backup. With `concurrency: group: crawl-sleeper, cancel-in-progress: false`, GitHub keeps
  one running + one pending; when a new trigger arrives while a pending run exists, the pending run is
  replaced. Because a successful run starts the next at the end, and the hourly schedule also fires, runs
  are queued behind each other and not concurrent — intended. Job timeout 105 min; historical steps can use
  48 + 12 min plus publish; a timeout during publish could leave release uploaded but cache not saved (the
  next run re-crawls; no duplicate trade keys because transactions are keyed by `transaction_id`).
- `update-data.yml` pushes one commit with many data files daily at 07:00 UTC; if KTC step fails it still
  commits projections/injuries/etc. then exits 1 at the end ("Fail visibly if KTC prices were not
  refreshed"). `build-grade-values.js` is skipped if KTC values or KTC trades failed (so stale values are
  preserved rather than overwritten with partial data) — good. `snapshot-market` only runs when both KTC
  values and trades succeeded. KTC trades failure does not block `build-slim-data` history or other feeds.
- `reprice-market.yml` retries release download 4×60 s with crawl-guard check before running; 90-min
  timeout; node 22; memory `--expose-gc --max-old-space-size=6144` on a 7 GB runner (risk of OOM close to
  runner limit; documented prior 4 GB V8 failure on 2026-11-24). `summarize-sleeper-trades.js` shards by
  season/format (`check-summarizer-sharding.js` passes). `market-history.yml` timeout 120 min, runs
  weekly/on push to builder path; some "Publish" steps run even on push events (only guard skipped steps),
  so a push to the builder can republish comparable evidence — benign but grants push workflow write
  scope more often than needed.
- `refresh-projections.yml` avoids empty commits by comparing content sans timestamp; publishes only on
  change; triggers on crawl chain via `gh workflow run` every ~50 min plus 3-hour backup; potential for
  duplicate runs is handled by concurrency group `refresh-projections`. However the crawl workflow triggers
  it after success regardless of whether the last run was < 3 h old, so in practice up to hourly runs;
  each hits Sleeper projections once (and injuries on game days) — bounded single calls, low risk.

## 4. Crawler coverage and selection bias

- The public trade crawl is a **discovery sample**: seed league `1313454100225990656` plus ~16k KTC-linked
  leagues fed to the front daily, then BFS through managers' other dynasty leagues and previous seasons.
  The queue (782k managers) shows discovery is far from exhausted; `seenLeagues` totals 524,533 league
  ids seen, `leagueSeasons` 435,425 across 2021–2027. The raw archive therefore over-represents leagues
  connected to KTC-sharing managers and early seed networks. Research using the archive (full study,
  comparables, team outcomes, player-history) inherits this selection. No weighting by league size/format
  is applied in the published aggregates.
- Coverage skews to active 2024–2026 seasons by `MIN_SEASON=2024`; 2021–2023 files are preserved legacy.
  `crawl-stats` per-season counts are sums of keys in each file; 2027 exists? (season key 2027 — future
  league season files with 0 or small counts; see `step3-integrity-main.json.crawlStats.seasons`).
- Deduplication is by `transaction_id` (Sleeper), not by content; raw files gzip keyed dict. KTC files
  have no IDs and duplicate rows (DI-07/08).
- Sealed league pulls: unified job collects 48 min historical repair + 12 min current discovery when
  historical work is ready, otherwise 16 min current context + 29 min discovery; coverage JSONs
  (`league-pull-coverage.json`, `historical-recovery-coverage.json`) are committed. The
  `feature/crawler-lifecycle-readiness` branch (unmerged) documents that the existing Gold lifecycle
  receipt has 198 transactions from 2026-02-05 and no Week 0; Sleeper puts offseason moves in Week 1
  (verified on two leagues in that branch: Gold 2026 week 1 = 96 rows; Gold 8-team 2025 week 1 = 31 rows;
  week 0 = 0 rows), so current collectors fetch weeks 1–18 and must not add week 0. Main still has
  `x.leg || w` (leg 0 bug) in `pull-league-deltas.js`; the unmerged branch fixes to `x.leg ?? w` and adds
  draft refresh, exact `picked_at`, endpoint capture timestamps, and startup draft collection. **These are
  potentially useful unmerged fixes**; no merge performed.

## 5. Branch crawler-readiness validation (no merge, synthetic only)

Worktree `.audit-tmp/crawler` at `origin/feature/crawler-lifecycle-readiness` (`3d06c9f5`, 3 commits ahead of
main: `f0abe645`, `f99602c8` merge, `3d06c9f5` reconcile). Files unique vs main: `scripts/check-crawler-lifecycle.cjs`
(289 lines), `docs/crawler-lifecycle-readiness.md` (132 lines), changes to `pull-league-deltas.js` (+125/−...),
`crawl-sleeper-trades.js` (+6), workflow (+6/−2), `check-sleeper-paced-reader.cjs` (+3), `check-site.yml` (+2),
`ROADMAP.md` (+9). Running `node scripts/check-crawler-lifecycle.cjs` on that worktree: **PASS** ("offseason
week-1 collection, draft refresh, sealed-field round-trip, repair metadata and legacy archive compatibility").
It uses a temporary RSA key and synthetic payloads; no network. Branch docs state no crawler run, no schedule
change, no API-limit change; repair plan has 670 target rows (309 for 2024, 361 for 2025) and estimates
~116,956 week-0 calls avoided. Verdict: **validated synthetic readiness for review; unfinished/not merged**
(no live or private-importer validation; its private DB tests remain deferred).

## 6. Other ingestion findings

- **KTC trade feed** (`fetch-ktc-trades.js`): rolling ~25k trade window sampled daily; files keep only per-QB
  split and TEP code, no IDs; `slim-ktc-trades.js` produces 24,999 rows (3,667 + 21,332) with 365 duplicate
  rows total; dates 12-13..12-26. `snapshot-market.js` builds 90-day daily summary (655,439 priced trades
  since 2026-09-28) and caps recent files at 30,000. Need exact KTC `recent`/daily window definitions in
  Step 4.
- **KTC value history release** is the only complete copy of 46 MB history; daily update downloads it from
  the `data-history` release, checks snapshot count never shrinks, uploads weekday copy first, then primary
  (comment notes a replaced asset is deleted before upload so a drop could lose it; weekday copies give 7
  days fallback). If the release asset is missing and git copy absent → fail. Fine but release asset
  replacement is still a single point of loss per weekday.
- **Player projections/injuries** fetched from third parties with `continue-on-error` or `|| echo`: a
  failed feed preserves last-known-good copy; projections don't publish unchanged timestamp-only changes.
  ESPN injury details overwrite `injury-details.json` (no history) and keep yesterday on failure; no alert
  beyond job summary (injury details failure is swallowed with `|| echo`).
- **Dynasty Daddy / Roster Audit** failures are swallowed with `continue-on-error` and reported only in the
  job summary; not blocking prices. No staleness threshold or UI freshness check for those two feeds was
  found in ingestion (Step 5 checks how pages show as-of dates).
- **Data status honesty**: `check-site-assets.js` passes "honest data status" on main; `health-summary.json`
  all checks true except `healthResearchCrawled` (misleading comparator, DI-12).
- **Free-tier/cost risk**: the repository is crawled by a scheduled workflow up to hourly (105-min timeout,
  typical ~15–60 min), plus 4×6-hour 90-min repricing, hourly projections, weekly market history (120 min),
  daily update, daily research workflows. If the repository is private, GitHub-hosted minutes can exceed
  the free 2,000 min/month by an order of magnitude; if public (as the audit mission's GitHub access
  suggests), Actions minutes are not billed for standard runners, but Release asset storage (raw trade
  archive + weekly sealed league pulls + history backups) and runner OOM risk remain. Repository visibility
  was not verifiable from this environment; cost assumption should be confirmed in Settings.
- **Tests executed here:** passed `check-sleeper-paced-reader.cjs`, `check-crawl-guard.cjs`,
  `check-daily-history-recovery.cjs`, `check-unified-sleeper.js`, `check-summarizer-sharding.js`,
  `check-production-resilience-441.js`, `check-workflow-security-441.js`, crawler-branch
  `check-crawler-lifecycle.cjs`; synthetic checkpoint-inputs valid=0/invalid=1; `revisitRange`/`canRevisit`/
  `validateLeagueSource` fixtures passed. Live crawler, API pacing, release download/upload, Actions cache
  behavior, Cloudflare registry and sealed-archive decryption were **not run** (no live calls/credentials).

## 7. Required fixes (audit opinion, not implemented)

1. Provide a documented cold-start/recovery procedure (or allow empty caches with a safe fresh state seed
   and explicit warning) so cache eviction does not halt ingestion.
2. Add a stable trade identity to KTC files (hash of pieces/date/settings if no ID) and deduplicate; add
   page/hash receipt for recent files so the 30k cap is not silently stale.
3. Make `writeStats` atomic; fsync `writeSeason`/`save`; consider removing the broad `git checkout --
   data/market-history/` in publish-stats in favour of restoring only known transient files.
4. Wire the stale-receipt failure (`check-dynasty-intelligence.js`) into a scheduled refresh of
   `dynasty-intelligence-audit.json` or regenerate it after daily data updates; don't let a descriptive
   receipt gate fail CI on normal data growth.
5. Review and decide on `feature/crawler-lifecycle-readiness` (unmerged fixes for `leg=0`, draft refresh,
   exact timestamps) before further lifecycle claims; keep no Week 0 requests.
6. Correct stale header docs (500 vs 795 calls/min; "45 days" vs 31-day capped recent files) and the
   misleading health-status flag.
