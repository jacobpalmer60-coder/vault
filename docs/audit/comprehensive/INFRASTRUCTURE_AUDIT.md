# Infrastructure audit

Audit step: 4 · Production `main` `986dec069c35aea61ae56ec7e0af5a2ae707fe1b` · Candidate PR #90 `01e3824c7cb5633fae63fec98a3087e74e755a87` · Evidence: `.github/workflows/*.yml` (18 workflows), `probes/results/step4-architecture-main.json.workflows`, `scripts/publish-refresh.sh`, `scripts/lib-atomic-write.cjs`, `scripts/archive-release.cjs`, `scripts/crawl-guard.js`, `docs/CLOUD_OPERATIONS.md`, `docs/ROADMAP.md`, `DATA_LINEAGE.md`/`INGESTION_RELIABILITY_AUDIT.md`; live GitHub/Cloudflare accounts and production logs were not accessible.

## 1. Hosting and deployment map

| Component | Where it runs | Deployment mechanism found in repo | Rollback mechanism | Status |
|---|---|---|---|---|
| Website (23 pages main; 24 PR #90) | GitHub Pages (`https://jacobpalmer60-coder.github.io/vault/`) | No `pages.yml` deploy workflow; standard Pages build from `main` (docs/CLOUD_OPERATIONS.md: "GitHub Pages remains the website"; ROADMAP references hosted "Pages build" runs). Asset cache-busting via `?v=<hash>` verified by `check-site-assets.js`. | Git revert of the offending commit (Pages rebuilds); GitHub Pages deployment UI rollback. No data migration. | Deployment behavior/history not independently observable here; no live URL check. |
| Data / research publication | GitHub Actions + git commits to `main` + GitHub Releases | 6 workflows push data commits (`update-data`, `crawl-sleeper` stats, `reprice-market`, `market-history`, `control-source-receipts`, `refresh-projections`, plus `confidence-shadow`, `historical-archive-lookup`, `prospective-prices` write specific files) via rebase/retry helpers; release assets via `gh release upload --clobber` with weekday backup for value history. | Git history; release backup `sleeper-trades-backup` (daily) and weekday value-history copies (7 days); `data-history` full history can fail if both release asset and git copy are missing; raw archive can be recovered from backup release; sealed archive backup not automated. | No production deploy check. |
| Crawler + sealed league pull | GitHub Actions `crawl-sleeper.yml` on schedule/hourly self-chain | Node scripts run directly; encrypted shards uploaded to weekly release `league-pull-YYYY-wWW`; repair plan sealed release; optional D1 registry mirror via OIDC. | GitHub Actions cache retains `.crawl`/`.league-pull` state; restore branch `crawl-restore` merge path; daily backup release; checkpoint gate refuses to start with missing state. | Synthetic checks passed; no live run. |
| Cloudflare Workers + D1 | Cloudflare Workers Free (7 workers) + D1 database(s) + Web Analytics | **No deploy workflow or wrangler config in repo** except `worker/calculator-research/wrangler.example.toml` and SQL files; docs state deployment API acknowledgements earlier. Manual/out-of-band deploys. | Cloudflare dashboard/version rollback (not documented in repo); D1 erasure propagation/backup not automated (docs). | Live code parity, cron triggers, quotas unverified (A11/SEC-05/06). |
| Research computer | Owner's private machine/DB | Out of repo; sealed archives decrypted with private key; Vault Values repo (inaccessible to audit). | Not applicable. | Private; deferred. |

## 2. Scheduled workflow inventory (18)

`runs/mo` = nominal scheduled runs/month from cron expressions only (probe; does not count self-dispatch
or push-triggered runs). `Max` = largest job `timeout-minutes` declared (null = GitHub default 360).
All top-level permissions are `contents: read`; `Write` lists job-level write scopes actually used.

| Workflow | Triggers | Cron(s) | Runs/mo | Max | Concurrency group | Write scopes | Notes |
|---|---|---|---:|---:|---|---|---|
| crawl-sleeper.yml | push (crawler paths) main, schedule, dispatch | `5 * * * *` (hourly) | 720 | 105 | crawl-sleeper (no cancel) | contents, actions, id-token | Self-chains next run on success; triggers reprice-market if >6 h old and refresh-projections; secret LEAGUE_REPAIR_PLAN_KEY; `if` skips `[scheduled-ingestion]` bot pushes. |
| reprice-market.yml | push (2 paths) main, schedule, dispatch | `20 */6 * * *` | 120 | 90 | vault-market-reprice | contents | Retries release download 4×60 s; sharded pricing; node 22; 6,144 MB heap. |
| refresh-projections.yml | schedule, dispatch (also dispatched hourly by crawl) | `20 */3 * * *` | 240 + up to 720 dispatches | 10 | refresh-projections | contents | Content comparison skips timestamp-only commits; game-day injury details; atomic single-file publish. |
| update-data.yml | push (data-script paths) main, schedule, dispatch | `0 7 * * *` (daily) | 30 | **null (360 default)** | vault-daily-data | contents | Archives prior grade-values via API first; KTC/projections/daddy/roster-audit `continue-on-error`; KTC failure fails job at end; grade build skipped on feed failure; one data commit; rebase loop 5. Secret ROSTER_AUDIT_API. |
| market-history.yml | push (builder path) main, schedule, dispatch | `0 10 * * 1` (Mon) | 4 | 120 | market-history | contents | Weekly player-history/seasonal; comparable publish step runs even on push; 5 retry loops per publish; 5,632 MB heap. |
| control-source-receipts.yml | push (data paths), workflow_run (7 workflows), dispatch | none | workflow runs count only | 5 | control-source-receipts | contents | Rebuilds manifests/health after listed workflows; `workflow_run` guarded to own repo/main/non-PR; `git fetch --depth=1` + `reset --hard` each attempt. |
| historical-archive-lookup.yml | push (1 path) main, dispatch | none | push only | 45 | market-history | contents | Shares concurrency with market-history. |
| prospective-prices.yml | push (2 paths) main, schedule, dispatch | `15 12 * * *`, `15 14 * * 1` | 34 | 30 | vault-prospective-prices | contents | Two jobs (capture daily, evaluate Monday); writes control-price-shadow via publish-refresh. |
| confidence-shadow.yml | push (paths) main, schedule, dispatch | `45 13 * * *` | 30 | 25 | vault-confidence-shadow | contents | Writes control-price-shadow (same file as prospective? both via publish-refresh; per-file conflict refusal). |
| research-validation.yml | push (paths) main, schedule, dispatch | `35 7 * * 1` | 4 | 45 | vault-price-research | none | Read-only benchmarks/validation artifacts. |
| package-tournament.yml | push (paths) main, dispatch | none | push only | 35 | vault-package-tournament | none | Read-only. |
| valuation-tournament.yml | push (paths) main, dispatch | none | push only | 35 | vault-valuation-tournament | none | Read-only. |
| provider-benchmark.yml | push (paths) main, schedule, dispatch | `30 10 * * *` | 30 | **null (360 default)** | vault-provider-benchmark | none | Missing job timeout. |
| full-completed-trade-study.yml | push (paths) main, dispatch | none | push only | 45 | full-completed-trade-study | none | Uploads artifact; checked-in JSON copied manually. |
| market-reprice-shadow.yml | push **on `chatgpt/vault-market-pipeline-recovery-20261124`**, dispatch | none | — | 90 | market-full-shadow (cancel true) | none | Dead/stale branch trigger. |
| live-league-smoke.yml | push (paths) main, pull_request (paths), schedule, dispatch | `25 11 * * *` | 30 | 30 | vault-live-league-<PR|daily> (cancel true) | none | Issues live Sleeper public API reads; PR job reads only workflow-owned paths. |
| browser-smoke.yml | push (paths) main, pull_request (all), dispatch | none | PR/push | 20 | none | none | Playwright Chromium (and optional WebKit via input) tests. |
| check-site.yml | push (all) main, pull_request (paths) main | none | PR/push | 5 | none | none | 70 run steps / 76 `node scripts/...` invocations (see §4). |

Probe totals: **1,242 nominal scheduled runs/month**, **113,730 worst-case minutes/month if every
scheduled run hits its timeout** (with 360-minute default for the two workflows with no timeout). This is
an upper bound, not an observed bill. Self-chained crawler/projection runs add up to ~720 crawler and
~720 projection dispatches per month depending on runtime. Concurrency groups: 12 workflows; four
workflows (browser-smoke, check-site, full study via own group, update-data etc. — see list) have no
overlap risk because they are read-only or single-purpose; the 6 push-to-main data workflows use retry
loops rather than shared locks, relying on git rebase and conflict refusal.

## 3. Concurrency, atomicity and race findings

1. **Git push races:** multiple scheduled workflows commit to `main`. Mitigations verified: `publish-refresh.sh`
   refuses when upstream changed the same target file and rebases otherwise; `update-data.yml`,
   `market-history.yml`, `reprice-market.yml`, `control-source-receipts.yml` retry pull-rebase 3–5 times
   and abort on conflict; `control-source-receipts` resets hard and rebuilds derived manifests each try.
   No lost-update path was found in these scripts, but **cross-file consistency is not atomic**: a data
   commit and its derived manifest/receipt can be separated by one workflow cycle (S3-07), and a Pages
   build can serve a data file from a commit before its receipt exists. Pages builds were also cancelled
   by incoming automation commits in past ROADMAP entries (observed in release notes, not rechecked).
2. **Crawler publish-stats** discards *all* tracked `data/market-history` changes with `git checkout --`
   before pulling, then restores only crawl-stats/coverage files. Safe today, brittle if future scripts
   write there during the job.
3. **Release asset replacement:** `gh release upload --clobber` deletes/replaces an asset in place.
   `update-data.yml` uploads weekday value-history copies before the primary; `ktc-trades.json.gz` has
   **no weekday copy** (only primary; single-copy risk if upload is interrupted; comment says VaultValues
   reads it). `sleeper-trades` keeps a daily backup release with digest checks and a restore branch.
4. **Cold-start gate:** `checkpoint-inputs.cjs` requires non-empty `.crawl` and `.league-pull` state; if
   Actions caches are evicted (7 days unused) or lost, the workflow aborts (S3-10) and needs manual state
   restoration. No documented recovery recipe in repo.
5. **Crawl chaining/timeout:** crawler job timeout 105 min; if a run hangs past publish, the release may
   have been updated but the cache checkpoint not saved (re-crawl next run; transaction keys dedupe).
   Historical step 48 min + current 12 min + publishing fit inside 105 normally.
6. **Manifest/receipt amplification:** `control-source-receipts.yml` triggers on every push touching
   manifest-listed paths and on 7 workflow completions; each run reboots a 5-minute job that rebuilds two
   JSON files and commits if changed. With daily data + hourly stats commits, it runs frequently but is
   bounded and cheap; it can lag under rapid concurrent commits (5 retries).
7. **`refresh-projections` + crawl trigger:** crawl dispatches projections every successful run (~hourly)
   in addition to the 3-hour cron; concurrency group queues/dedupes overflow (`cancel-in-progress:false`),
   so at most one running + one pending; content comparison prevents empty commits. Low risk.

## 4. CI/check coverage and deployment gates

- `check-site.yml` runs on every push to `main` (including data-only commits) and on PRs touching paths;
  70 run steps / 76 node invocations; current main **fails** `check-dynasty-intelligence.js` due to the
  stale descriptive receipt (S3-03) — reproduced locally; whether the hosted check is red at this exact
  SHA was not observable, but the workflow invokes that script on push.
- 44 of 136 `check-*`/`audit-*`/`validate-*`/`benchmark-*` scripts are not referenced by any workflow
  (AR-04); valuable checks are manual-only. Browser smoke runs on all PRs and pushes touching HTML/core
  paths; live-league smoke reads real Sleeper public data on schedule/paths (no secrets).
- No workflow runs `scripts/check-vault46-browser.cjs` (the known failing lifecycle browser test in Step 1
  A01) or the Vault 5 candidate checks (PR #90 branch workflows may add them; not audited in main).
- No workflow lints shell/YAML beyond `check-workflow-security-441.js` (which is itself wired in
  check-site? verify: check-site references it — probe lists workflow security test passed in Step 3; it
  is not listed among unwired scripts).

## 5. Cloudflare free-tier and cost/resource limits

- **Docs state** Workers Free is active with no payment method; D1 `vault-calculator-research` guard is
  250 MB / 100k records; matcher bounded to at most 96 records / 384 Sleeper calls per normal day; public
  data cache is per-colo with 10-min fresh (1 h historical) and 24 h stale fallback, 60 s browser max-age;
  control-audit budget says 288 scheduled invocations/day, 4 checks/tick, 2 retries, ≤10 origin requests per
  invocation, 30-day daily-row retention, 480 retained daily rows; "accountUsage: not measured".
- **Workers Free limits** (platform-level, not measured here): 100,000 requests/day and 10 ms CPU/invocation
  on the free plan; D1 row read/write/storage free allowances; >1,000 scheduled cron triggers/month limits
  in older plans. The code is written defensively for the 10 ms CPU budget (streams without parsing,
  fixed queries, bounded batches). Risks: `control-audit`'s scheduled tick every 5 minutes = 288
  invocations/day if Cloudflare triggers are configured (fine within 100k/day); `public-data` serving
  multi-MB `recent-*.json` through a Worker counts requests but not CPU-heavy parsing (streams); egress
  from Workers/D1 is free but `public-data` streaming 2.5–6 MB per uncached request could hit Cloudflare
  limits/abuse if hotlinked, since origin is `*`-absent allowed (no Origin check for curl) — no rate
  limiting beyond colo cache. **Risk: public cache endpoint is an open proxy for 8 fixed files; abuse
  would still be within Cloudflare free quotas but could cause 429/overage stop, then browsers fall back
  to GitHub direct (code handles).**
- **GitHub Actions cost:** public repositories consume no Actions minutes for standard runners; the
  mission accesses the repo via GitHub integration, suggesting a public repo, but repository visibility
  was not verifiable. **If private**, nominal scheduled runs (1,242/month) with real runtimes would very
  likely exceed the 2,000-minute/month free allowance: worst-case upper bound 113,730 min/month;
  illustrative realistic: crawler ~30–60 min × 720 ≈ 21,600–43,200; reprice ~30–90 × 120 ≈ 3,600–10,800;
  projections ~1–3 × 960 ≈ 1,000–2,900; update-data ~5–15 × 30; market-history ~30–120 × 4 — tens of
  thousands of minutes/month. Confirm repo visibility and Actions usage in GitHub settings.
- **Runner memory:** repricing uses `--max-old-space-size=6144` plus `--expose-gc` on a standard
  `ubuntu-latest` (~7 GB RAM): documented prior OOM at 4 GB (2026-11-24); 6,144 MB heap + buffers/OS is
  close to the runner ceiling and may OOM on larger archives. Crawler uses 5,632 MB; `crawl-guard` uses
  4,608 MB. Risk of job failure near limit (recoverable; last published data kept).
- **Storage:** raw trade archive multi-MB gz × 7 seasons; value-history release ~46 MB per weekday copy×7 +
  primary; weekly sealed league pulls and repair plan add assets; GitHub Release asset limits (2 GiB per
  asset; unlimited total for public repos, 1 GiB recommended) not near limits based on checked sizes
  except full history gz unknown (~tens of MB). Actions cache 10 GB/repo with 7-day eviction.
- **Unexpected operating costs:** no paid services enabled per docs; Roster Audit API quota external
  (100 trades/hour per key noted in worker comment); Google Fonts/Cloudflare Turnstile free; GitHub Pages
  free; if repository is private, Actions minutes and release storage are the main cost exposure; if
  Cloudflare limits are hit, docs say pause/rely on GitHub direct (no paid upgrade). No billing telemetry
  available.

## 6. Observability, failure handling, backup and rollback

- **Health/status:** `health-summary.json`, `crawl-stats.json`, coverage JSONs, Control Center
  (`control-audit` Worker), `status.html`, workflow step summaries. Some indicators are misleading
  (`healthResearchCrawled`, S3-09). No page/email alerting/pager found; failures surface as red Actions
  runs (GitHub default notifications to owner) and stale filenames.
- **Backups:** sleeper-trades daily backup release (digest verified, one generation); value-history weekday
  copies (7 days, same release, rotated by `--clobber`); no backup for `ktc-trades.json.gz`, sealed weekly
  shards (WORM-ish weekly release tags), repair plans, or D1 (docs: exports not implemented). Restoration
  paths: `crawl-restore` branch merge, backup release, git history for small data, regenerate derived
  aggregates from raw release (when available).
- **Rollback:** static pages via git revert/Pages rollback; data via git revert or re-running the pipeline
  from older release assets; worker rollback not documented; D1 schema migrations are additive SQL but no
  down/rollback scripts (calculator-archive `archive-migration.sql` exists; read-only inspection shows
  additive). No automated canary/smoke gate before main publication; checks run after push/PR.
- **Error handling:** ingestion failure modes documented in `INGESTION_RELIABILITY_AUDIT.md`; core
  publication helpers fsync+rename; GitHub release upload is the weakest link (in-place clobber).

## 7. Infrastructure findings

| ID | Priority | Class | Finding | Acceptance |
|---|---|---|---|---|
| INF-01 | P2 | confirmed | `update-data.yml` and `provider-benchmark.yml` have no `timeout-minutes`; default GitHub job limit is 360 min. A hung daily update blocks its concurrency group and can burn hours; provider benchmark likewise. | Add explicit timeouts; test workflow-security check includes new assertions. |
| INF-02 | P2 | confirmed risk | 18 workflows / 1,242 nominal scheduled runs per month; worst-case 113,730 job-minutes/month; if repo is private this vastly exceeds free Actions allowance. Repo visibility/Actions usage not verifiable here. | Confirm repo visibility and billing; consolidate schedules/chain runs; document cost model. |
| INF-03 | P2 | confirmed | `ktc-trades.json.gz` release asset is single-copy (clobbered daily, no weekday copies), while Vault Values consumes it; interrupted upload could lose the snapshot until next KTC fetch. | Add weekday/versioned copies like value history; verify release upload recovery. |
| INF-04 | P2 | missing evidence | No worker deploy configuration/workflow in repo (only an example wrangler); Cron triggers, bindings, D1 migrations, deployed SHA and rollback not versioned or verifiable (A11). | Commit wrangler configs, cron definitions, migrations and deploy receipts; document rollback. |
| INF-05 | P2 | confirmed | Cold-start gate for crawler caches (`checkpoint-inputs.cjs`) aborts on missing/empty caches; no bootstrap/compat procedure documented; Actions cache expires after 7 days unused. | Add documented recovery/bootstrap path and test. |
| INF-06 | P2 | confirmed | Stale receipt breaks `check-dynasty-intelligence.js` on main and `check-site.yml` runs it on every push (S3-03); CI gate integrity at risk on normal data refresh. | Regenerate descriptive receipts after data updates or decouple from hard gate; confirm hosted check state. |
| INF-07 | P3 | confirmed | `market-reprice-shadow.yml` push trigger points to an archived branch; dead automation config. | Remove/repoint trigger. |
| INF-08 | P2 | known gap | Docs state automated private exports, erasure propagation to archives, full raw index and deterministic historical replay are not implemented; no D1 backup. | Implement/backup or document accepted risk with owner. |
| INF-09 | P2 | confirmed risk | Runner heap 6,144 MB (reprice) / 5,632 MB (crawl) on ~7 GB runner; documented prior OOM at 4 GB; near-limit OOM risk on data growth. | Monitor memory; chunk/shard further or use larger runner (cost decision); add headroom test. |
| INF-10 | P3 | confirmed | No pre-publication deploy gate/canary; checks run on push after data commit; Pages builds can be cancelled by rapid automation commits; release upload clobber is not atomic across assets/tag. | Add post-publish verification job and batching of automation commits; use immutable backup tags. |

### Deferred production checks (need owner/GitHub/Cloudflare access)

- Pages deployment status/logs per SHA, response headers, served asset hashes vs git (`control-audit`
  deploy checks exist but live state unread).
- Actions billing/visibility, run history/failure rate, cache usage, artifact/release inventory sizes.
- Cloudflare Worker versions, cron triggers, D1 sizes/rows, free-tier quota consumption, Turnstile keys,
  D1 backup/restore drill.
- A real rollback drill (revert + Pages rebuild + worker rollback + D1 restore) with receipts.
