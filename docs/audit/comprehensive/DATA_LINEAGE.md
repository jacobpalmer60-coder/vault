# Data lineage — Vault ecosystem

Audit step: 3 · Production `main` `986dec069c35aea61ae56ec7e0af5a2ae707fe1b` (2026-12-26T17:41:50Z) · Candidate PR #90 `01e3824c7cb5633fae63fec98a3087e74e755a87` · Evidence: source read of `.github/workflows/*`, `scripts/*`, `worker/*`; `docs/audit/comprehensive/probes/results/step3-integrity-main.json`; `probes/results/lifecycle-main.json`.

Lineage is described from upstream provider to checked-in artifact to consumer. Unless noted, all paths are
in the repository at `main`; PR #90 adds `transition.html` and Vault 5 modules but uses the same data feeds.
`data/sleeper-trades/*.json.gz` are **not** in git (release assets); private sealed league pulls are **not**
available in this environment.

```
Sleeper API v1 ──┬─► crawl-sleeper-trades.js ──► release sleeper-trades/*.json.gz ──┬─► summarize-sleeper-trades.js ─┐
                 │        │ (crawl-stats.json)                                      ├─► market-history/build-*.js     │
                 │        └─► crawl-guard / archive-release (backup release)       ├─► build-archive-lookup.js       │
                 │                                                                  └─► full-completed-trade-study   │
                 ├─► pull-league-deltas.js ──► sealed weekly *.bin (private key) ──► research computer / VaultValues DB │
                 ├─► build-slim-data.js --players-only ──► data/sleeper-players.json                                       │
                 ├─► fetch-projections.js ──► data/projections.json                                                     │
                 ├─► snapshot-injuries.js + fetch-injury-details.js (ESPN) ──► injuries*.jsonl, injury-details.json       │
                 ├─► build-weekly-stats.js / fetch-player-history.js ──► data/weekly/*, data/player-history.json          │
                 └─► search/team-state helpers (league pulls, history)                                                      │
KTC rankings ──► fetch-ktc.js ──► data/ktc-values.json ──► snapshot-value-history.js ──► release player-value-history.json.gz
                 │                                              └─► build-slim-data.js --history-only ──► data/history/*
                 │                                                              └─► pick-value-history.json
KTC trade db ──► fetch-ktc-trades.js ──► release ktc-trades.json.gz ──► slim-ktc-trades.js ──► data/ktc-trades-{sf,oneQB}.json
                 │                                    └─► snapshot-market.js ──► data/market/{daily,monthly,recent,glance,seasonal,...}
                 │                                    └─► VaultValues daily site snapshot (external)
KTC + recent Sleeper trades ──► market-data.js (browser) + build-grade-values.js ──► data/grade-values.json
                 │                                    └─► archive-recorded-market.js ──► data/grade-values-history/recorded-*
                 └─► build-peer-baseline.js ──► data/market-history/peer-baseline.json
Dynasty Daddy ──► fetch-dynasty-daddy.js ──► data/dynasty-daddy-values.json
Roster Audit ──► fetch-roster-audit.mjs ──► data/roster-audit-values.json
All data files ──► build-control-source-manifest.js / build-public-manifest.js / build-health-summary.cjs ──► receipts
```

## Source-to-consumer table

| # | Source | Collector / cadence | Normalized / committed artifacts | Downstream consumers | Freshness on `main` | Key integrity / lineage facts |
|---:|---|---|---|---|---|---|
| 1 | Sleeper public API `/state/nfl`, `/league/{id}` (+users, rosters, traded_picks, transactions w1–18, matchups w1–17, drafts, picks, brackets) | `crawl-sleeper-trades.js` (hourly chained, 29/48+12 min); `pull-league-deltas.js` (private sealed) | Raw trades `data/sleeper-trades/{season}.json.gz` as release `sleeper-trades` (not in git); `data/market-history/crawl-stats.json`; private weekly `*.bin` release shards | `summarize-sleeper-trades.js`, `market-history/*` builders, full study, Vault Values | `crawl-stats` updated 2026-12-26; 8,357,663 trades / 435,425 league-seasons total; last run 838 calls / 748 s / 353 new trades | Crawl queue: 2 leagues, 782,302 managers, 34,396 revisits; deferredFormats 6,908; 72 runs kept; seeded from KTC trade links and expansion (selection bias); 2021–2023 files preserved from pre-MIN_SEASON runs |
| 2 | Sleeper player master (`/players/nfl`) | `build-slim-data.js --players-only` (daily 07:00 UTC + on crawl chain) | `data/sleeper-players.json` | Player names/positions, ID resolution, pages | 2026-12-26 | 12,229 players; 240 missing position, 9,411 missing team, 335 duplicate names; KTC crosswalk 31/464 unmatched, 12 ambiguous |
| 3 | Sleeper weekly projections | `fetch-projections.js` (hourly via crawl trigger; 3-hour backup) | `data/projections.json` | Lineups, projected records, Today/League pages | 2026-12-26T17:41Z | 3,119 rows, season 2026 week 16; all IDs in `sleeper-players.json`; no non-finite; single season/week |
| 4 | Sleeper injuries (status) + ESPN injury details | `snapshot-injuries.js` daily, `fetch-injury-details.js` daily and game days | `data/history/injuries-2026.jsonl` (append), `data/injury-details.json` (overwrite, no history) | Player cards, lineups, Today | 2026-12-26T17:41Z | 158 injury players (11 unknown type); 65 JSONL lines; only 2026 season indexed; overwrite loses prior ESPN details |
| 5 | Sleeper weekly stats and season totals | `build-weekly-stats.js` (daily for current season; past seasons static); `fetch-player-history.js` (Tuesdays) | `data/weekly/{season}.json` (2018–2026); `data/player-history.json` (22 seasons) | Compare, player cards, availability/production views | weekly files updated 2026-09-25 (static past) and current season; player-history 2026-12-22 | 32 teams; weeks 17 (2018–2020), 18 (2021+), 16 (2026 in progress); rows only for recorded player-weeks; byes/inactive/missing are indistinguishable |
| 6 | KTC rankings / values | `fetch-ktc.js` (daily 07:00 UTC) → `snapshot-value-history.js` → `build-slim-data.js --history-only` | `data/ktc-values.json`; release `player-value-history.json.gz` + weekday copies; `data/history/{format}.json`; `data/pick-value-history.json` | All valuation surfaces, `build-grade-values.js`, KTC comparisons | updated 2026-12-26T13:58Z | 464 players + 36 picks; 0 duplicate names/IDs, 0 invalid/negative; `valueSource: blend`; `sourceVersion 2612261350-54f1ce6798973be1`; history 2,458 dates 2020-04-01..2026-12-26, 546 players, pick history 1,202 dates from 2023-09-08 |
| 7 | KTC completed-trade database | `fetch-ktc-trades.js` (daily) + `slim-ktc-trades.js`; `snapshot-market.js` | release `ktc-trades.json.gz`; `data/ktc-trades-sf.json` (21,332 rows), `data/ktc-trades-oneQB.json` (3,667 rows); `data/market/*` | `market-data.js` (with Sleeper recent trades), `build-grade-values.js`, Market research pages, Vault Values | updated 2026-12-26T13:58Z | Declared total 25,000; dates 2026-12-13..12-26 (14 days); duplicate rows 45 (oneQB) / 320 (sf); no league/tx IDs; 232/703 non-numeric piece IDs; rolling window |
| 8 | Sleeper recent completed trades (45-day window) | `snapshot-market.js` in daily update | `data/market-history/recent-{sf,oneQB}.json` | `market-data.js`, grade build | 2026-12-26T13:50Z | 30,000 capped per format (capReached true), dates 2026-11-11..2026-12-11 (31 days), exact duplicate rows 313 oneQB / 776 sf, 0 malformed, 0 missing name refs; no league/tx IDs |
| 9 | Sleeper market history aggregates | `summarize-sleeper-trades.js` (reprice-market every 6 h, 90-min cap) → `build-trade-lab-current.js`, `build-control-model-priorities.js`; `market-history/build-*.js` (Mondays); `full-completed-trade-study.yml` (push/dispatch) | `data/market-history/{sf,oneQB,...}.json`, `player-history.json`, `seasonal.json`, `trade-lab-current.json`, `trade-lab.json`, `comparables/{2024..2027}.json`, `archive-lookup/*`, `team-outcomes.json`, `dynasty-intelligence-full-study.json`, `relative-timing-summary.json`, `asset-lifecycle-*.json`, `findings.json`, `control-*.json`, `public-manifest.json`, `health-summary.json` | Research pages, Control Center, lifecycle, coach, market pages | trade-lab-current 2026-12-26T13:33Z (8,254,437 crawled / 5,842,543 priced); trade-lab.json 2026-10-27 (2,153,861) stale; comparables built 2026-12-25T02:00Z; full study generated 2026-12-24T00:22Z | See `HISTORICAL_RESEARCH_AUDIT.md`; raw release unavailable in git so most aggregates cannot be recomputed end-to-end; 8 full-study input fingerprints differ from current files |
| 10 | Private sealed league pulls (Sleeper whole-league context) | `pull-league-deltas.js` (unified crawl, 48+12 min policy) → sealed weekly release `league-pull-YYYY-wWW` | Opaque `*.bin` encrypted to research key (not readable here); `league-pull-known.txt.gz` (46,990 hashed IDs); coverage JSONs | Private research computer; VaultValues DB; lifecycle Gold receipts derived earlier | coverage 2026-12-25/26 | Private key not in workspace; cannot verify archived contents; 670 repair-plan target rows (309 for 2024, 361 for 2025) per crawler-readiness branch docs |
| 11 | Dynasty Daddy values | `fetch-dynasty-daddy.js` (daily) | `data/dynasty-daddy-values.json` | External benchmark displays | 2026-12-26 file | 608 players; schema differs from KTC/grade files; not used in official pricing (needs consumer check in Step 5) |
| 12 | Roster Audit benchmark + optional authenticated calculator | `fetch-roster-audit.mjs` (daily; `--check-auth` uses secret `ROSTER_AUDIT_API`) | `data/roster-audit-values.json` | Team Analyzer benchmark / roster audit | fetched 2026-12-26 | 4 formats, 6 picks; authenticated check status only in Actions summary; unavailable without secret |
| 13 | Audit receipts and manifests | `build-control-source-manifest.js`, `build-health-summary.cjs` (on push to data files or `workflow_run`), `build-public-manifest.js` (Mondays), `archive-recorded-market.js` (daily update, before refresh) | `control-source-manifest.json`, `health-summary.json`, `public-manifest.json`, `grade-values-history/recorded-*` | Control Center/status, audit | 2026-12-26 | Control 14 entries: 0 mismatches on main; public 9 entries: 0 mismatches on main; recorded snapshots end 2026-12-25T14:32Z (source commit `720a48a5`, 325/328/330/... entries) vs current grade file 12-26 (lag = one build cycle; expected by workflow ordering) |
| 14 | Vault Values repository | External scheduled jobs | Not in this repository | Companion research/models | — | Inaccessible (credentials); see `VAULT_VALUES_DATA_AUDIT.md` |

## Transformation contracts and temporal rules

1. **KTC value snapshots.** Daily KTC extraction replaces `data/ktc-values.json`; `snapshot-value-history.js`
   appends today's values to the release archive; only per-format slim files in `data/history` are committed.
   The release history contains the only full copy; a missing release asset falls back to the git copy at
   first, then fails the job if both absent (no silent restart).
2. **Trade dating.** Sleeper trades are dated by UTC date of `status_updated || created` in the compact feed;
   KTC trades are dated by the KTC feed's date index. Prices are applied at the trade's own date for
   Sleeper recent trades ("each priced at KTC values from its own day"), while KTC-feed trades are priced at
   today's KTC values for the format (`market-data.js` header, `ktc-trades-*`). The two feeds are then
   pooled for the market premium — a **mixed temporal/valuation basis** (see `MARKET_PREMIUM_AUDIT.md`).
3. **Comparables.** `market-history/build-comparable-evidence.js` selects bottom-k (≤2,000 per format,
   max 12 pieces) per season/horizon from the raw archive and writes bounded files. Built 2026-12-25.
   2026 horizon-365 cells are empty/immature; 2027 is entirely empty. Built with a "date" selector that
   resolves the prior-day mark.
4. **Full study.** `full-completed-trade-study.yml` downloads the release, runs a script with
   `--source-sha`/exact-date revisions, uploads an artifact; the checked-in JSON is a copy. Its
   `generatedAt` 2026-12-24T00:22Z is **after** the exact-date commits and the source script contains the
   exact-date lookup, so the "relative timing predates exact dates" caveat in older docs no longer applies
   to this artifact; the separate `relative-timing-summary.json` (player-only) is older and labelled
   player-only.
5. **Grade values.** Built daily after KTC values and trade feeds; `premium` per format from the market
   pool (see premium audit), `gradeValue = KTC × (1 + premium/100)`; recorded snapshots archived the next
   morning from the last committed `grade-values.json` (one-day lag, by workflow step order).
6. **Receipts.** `control-source-manifest.json` hashes Git blobs of key source files at the main commit;
   `public-manifest.json` hashes public research files; `health-summary.json` supplies Control Center
   status. On `main` both manifests match the working tree (0/14 and 0/9); at `base27` 2/14 mismatch
   (`crawl-stats.json`, `historical-recovery-coverage.json`); on PR #90 7/14 mismatch (adds
   `trade-lab-current.json`, `status.html`, `trade.html`, `coach.js`, `control-model-priorities.json`) —
   consistent with Step 1 A02 and now also fixed on main for the source paths.

## Known lineage breaks, stale artifacts and unverified links

- **Raw Sleeper trade archive** (`sleeper-trades` release) is not present locally; `sourceSha256` values in
  archive-lookup cannot be verified. 54 files were inventoried by `asset-lifecycle-research.json` but
  `data/market-history` now has 56 files; 34/54 recorded sha256_16 values mismatch current files.
- **Sealed league pulls** are opaque; lifecycle receipts (Gold, Gold8, Montana) are checked-in prior outputs,
  not reproducible from current files (see `lifecycle-main.json`).
- **Running `data/grade-values-history/recorded-*` lags** the current grade file by one build; the 562.5
  snapshot is not yet archived (next update-data run should archive 2026-12-26).
- **Docs drift**: `docs/asset-lifecycle.md` states 529 = 490 verified + 39 approximate, original 1,431,037,
  current 1,407,249, lifetime −148,923 (−9.5698%), 26 missing dated marks, receipt 1,216,554 bytes; stored
  receipt has 491 + 38, original 1,430,758, current 1,407,045, missing marks 25 (12 post-draft + 1
  unobserved pick + 25), receipt 1,362,638 bytes. `docs/ROADMAP.md` says 336 assertions vs check now 677.
- **KTC trade feed identity** lacks transaction and league IDs; duplicate rows (45/320 in concise files,
  313/776 in recent) cannot be deduplicated by key without content hashing.
- **KTC player crosswalk** uses normalized display name; 31/464 KTC names have no exact Sleeper match and 12
  are ambiguous duplicate names; recent feed references 16 Sleeper IDs not in `sleeper-players.json`.
- **Vault Values boundary**: only public Vault artifacts are visible here; all companion inputs/outputs are
  unverified in this environment.

## Deferred lineage verification (requires private inputs)

| Input needed | Test |
|---|---|
| `sleeper-trades` release assets for all seasons (or raw JSON.gz with SHA-256) | Recompute `trade-lab-current`, comparables, full study, archive lookup, `recent-*`; compare fingerprints and counts to checked-in files |
| Sealed league-pull `.bin` + private RSA key + Vault Values DB | Re-derive Gold/Gold8/Montana lifecycle receipts; verify transaction/draft/bracket/owner fields; reconcile with crawler-readiness branch expectations |
| Vault Values checkout at `dcaba1c4`/`fad80a33` + datasets | Run `VAULT_VALUES_DATA_AUDIT.md` deferred tests VV-01..VV-11 |
| Daily release history of `ktc-trades.json.gz` and `player-value-history.json.gz` (≥ 30 days) | Audit window duplication, KTC revision history, publication rollback and exact source-date reconstruction |
| Production Cloudflare/Pages deployment + live logs | Confirm deployed assets/data versions match git; field cache/performance measurements |
