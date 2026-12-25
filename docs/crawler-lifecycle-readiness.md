# Crawler lifecycle readiness audit

Checkpoint date: 2026-12-24 UTC. Branch `feature/asset-lifecycle-intelligence`. The previous four lifecycle commits remain `1909095e`, `9953ae17`, `459dab50`, `307b237e`. This audit changes the crawler, one existing test, CI wiring and documentation locally. It is not merged to `main` and not deployed.

## Scope and evidence used

Audited files: `scripts/pull-league-deltas.js`, `scripts/crawl-sleeper-trades.js`, `.github/workflows/crawl-sleeper.yml`, `scripts/sleeper-endpoint-cache.js`, `scripts/sleeper-historical-checkpoint.js`, `scripts/checkpoint-inputs.cjs`, `scripts/crawl-guard.js`, `scripts/archive-release.cjs`, `scripts/historical-registry-sync.cjs`, `worker/historical-registry/**`, and the existing receipts `data/market-history/crawl-stats.json`, `data/market-history/league-pull-coverage.json`, `data/market-history/historical-recovery-coverage.json` and `data/market-history/asset-lifecycle-gold.json`.

Existing collected records were read first. No sealed archive was decrypted and no private key is in this workspace. The only new Sleeper requests were six bounded read-only audit calls: `/state/nfl`, one league lookup and week 0/1 transaction endpoints for two existing leagues. No backfill, crawler, schedule, rate limit or paid service was added.

### Week 0 verification

The independent review flagged that full collection and historical repair masks start at Week 1. Direct checks found that Sleeper puts offseason transactions in **Week 1**, not Week 0:

| Existing league | Week 0 rows | Week 1 rows | Week 1 date range | Week 1 types |
| --- | ---: | ---: | --- | --- |
| League of Gold, 2026 | 0 | 96 (93 complete) | 2026-02-10 to 2026-09-16 | 22 trade, 19 waiver, 53 free agent, 2 commissioner |
| Gold 8-team, 2025 | 0 | 31 (31 complete) | 2024-07-12 to 2024-09-11 | 2 trade, 2 waiver, 27 free agent |

The existing Gold lifecycle receipt (`asset-lifecycle-gold.json`) has 198 transactions starting 2026-02-05 and no Week 0 evidence. The browser loader already reads weeks 0 through 18, but that extra Week 0 call is not proven to add rows. The public `ffscrapr` documentation also records that Sleeper week 1 returns all offseason transactions.

**Decision:** do not add a Week 0 request to full pulls, repair masks, or the public trade crawler. Adding one Week 0 call to every league in the frozen 2024–2025 repair plan would add about 116,956 requests (`50,934 + 66,022`) with no demonstrated rows. Week 1 remains the first bucket in both collectors and in the repair mask (`bit 0 = week 1`). The collectors now preserve a reported `leg` value exactly, including `0`; the old `x.leg || w` fallback replaced `0` with the requested week.

## Lifecycle field coverage

“Private sealed collector” means `scripts/pull-league-deltas.js` outputs sealed with AES-256-GCM and an RSA-OAEP wrapped key. “Public trade archive” means the compact gzip file written by `scripts/crawl-sleeper-trades.js`.

| Requirement | Private sealed collector | Public trade archive | Verification and limit |
| --- | --- | --- | --- |
| Startup and rookie draft selections | Full pulls read `/league/{id}/drafts` and every `/draft/{draft_id}/picks`. Current leagues with incomplete drafts are flagged and refreshed on later passes. | Completed drafts of at most six rounds only; startup drafts are skipped by design. Compact rows hold pick number, round and player id only. | Mocked sealed round-trip covers startup and rookie picks and post-draft refresh. Public archive is a pricing input, not lifecycle evidence. |
| Exact acquisition and completion timestamps | Raw transaction `created` and `status_updated` epoch milliseconds and raw draft pick `picked_at` are retained. | UTC date from `status_updated || created` only. | Mocked round-trip checks exact milliseconds. Sleeper may update `status_updated` after completion, so it is a collected status time, not proof of first completion. |
| Draft slot and selecting franchise | Raw picks retain `draft_slot`, `pick_no`, `round`, `roster_id`, `original_owner`, `owner_id`, `picked_by` and `picked_at`. | Pick bucket `p<season>-<round>` only. | Mocked round-trip checks draft slot and selecting fields. |
| All transaction types, including offseason moves | Raw rows for every type in weeks 1–18, with all original fields and exact `leg`. | Completed two-team trades only. | Mocked round-trip checks trade, waiver, free agent, commissioner and offseason Week 1 rows. |
| Original, previous and current pick owners | Raw `traded_picks` and transaction `draft_picks` retain `roster_id` (original), `previous_owner_id` and `owner_id` (current). | Season and round bucket only. | Mocked round-trip checks all three owner ids. |
| Weekly roster membership and player scoring | Raw `matchups` for weeks 1–17 retain `players`, `starters`, `points` and `players_points`; raw `rosters` retain current membership and owners. | Not retained. | Mocked round-trip checks membership, starters and scoring. Week 18 matchups are not fetched; see limits. |
| Manager turnover and league renewal evidence | League object retains `league_id`, `season`, `status`, `previous_league_id` and `draft_id`; rosters retain `owner_id`; full pulls retain a minimal users map (`user_id`, `is_owner`). | League format and hash only. | Mocked round-trip checks renewal fields and owner links. Historical mid-season owner change dates are only known where a snapshot exists. |
| Playoff outcomes | Raw `winners_bracket` and `losers_bracket` when full, `post_season` or `complete`. | Not retained. | Mocked round-trip checks both bracket arrays. |
| Endpoint completeness and capture timestamps | `captured_at` (ISO), additive `endpoint_coverage`, and `endpoint_captured_at` (epoch milliseconds per request). Repair payloads add `endpoint_coverage` and keep the existing checkpoint `endpoint_captured_at`. | Not retained. | Mocked round-trip checks coverage ranges, flags and numeric timestamps. Existing fields keep their names and shapes. |
| Archive compatibility | Sealed JSON keeps all existing keys; new keys are additive. Existing repair plan schema, masks and digest stay valid. | Record array and draft shape are unchanged so `crawl-guard` and the summarizer keep working. | Old checkpoint state loads; legacy `known` hash is retained; existing 2024 archive bytes stay identical in the fixture. |

## Confirmed gaps and corrections

1. **Offseason current collection returned early.** `pull-league-deltas.js` used to exit as soon as NFL state reported week 0 or `season_type: "off"`. New season league ids, drafts, pick ledgers, rosters and renewal evidence waited until Week 1, or longer while repair had ready work. Removed that early exit. Offseason current passes now use a daily pass key so rosters, drafts and pick ledgers refresh during the long week-0 state. When a repair batch has just run, the next run gives current collection a turn (same existing time budget, no new collector or rate ceiling).
2. **A draft that happened after the first full snapshot could be missed.** Drafts and picks were read only when `full` was true, and the collector then marked the league known. Added `readDrafts` plus additive flags `drafts_complete` and `draft_refresh_required`. A league with a `pre_draft`/`drafting` draft, or no draft yet while `pre_draft`/`drafting`, is stored in `pendingDrafts` by league hash. Later current passes refetch `/league/{id}/drafts` and its picks for that league until all drafts are complete. Completed leagues make no extra draft calls. Existing archive layout is kept; `drafts`, `draft_picks` and all raw pick fields are the same.
3. **Week 0 state broke the cursor math.** `resumeFrom` rejected a stored week 0 cursor and `state.from` could fall back to `FIRST_WEEK` (6) after week 0 or on a season change. Cursors now remain in 1–18, a week-0 pass starts at week 1, and a new season starts at week 1. No Week 0 endpoint call is made.
4. **Reported `leg: 0` was overwritten.** `x.leg || w` became `x.leg ?? w` in both full and repair collection so raw reported values survive.
5. **Current payloads lacked per-request capture times.** Added `endpoint_captured_at` with numeric epoch milliseconds during full and delta pulls, matching the repair checkpoint map. Added additive `endpoint_coverage` flags (`drafts`, `draft_picks`, `users`, `rosters`, `traded_picks`, `brackets`) and kept the existing transaction/matchup range fields. Repair payloads now include a requested-endpoint coverage object alongside existing field and week masks.
6. **Public trade archive format deliberately unchanged.** `crawl-sleeper-trades.js` still keeps only completed two-team trades and limited rookie drafts. Adding all lifecycle fields there would break its guard, storage size and pricing consumers. It now documents that boundary and that Week 1 is the offseason bucket. Comments-only change; its behavior is covered by the mocked offseason test.
7. **Workflow logic needed no new branch.** `.github/workflows/crawl-sleeper.yml` already calls `pull-league-deltas.js` in every season state and uploads the sealed `.bin` only after a successful run, then saves the checkpoint cache after upload. Added a comment recording Week 1 and offseason behavior. Added `scripts/check-crawler-lifecycle.cjs` to `.github/workflows/check-site.yml`.

## Collected data is not verified reconstruction

Collected data means raw Sleeper responses or compact archive rows that were actually captured. Verified reconstruction means the asset lifecycle model has enough reconciled evidence to prove ownership, value and production. They are separate states.

| Example | Collected? | Verified reconstructable? |
| --- | --- | --- |
| Week 1 offseason trade with raw picks | Yes, in a full or repaired sealed pull | Only after custody and draft-owner reconciliation; missing pick provenance stays unknown. |
| Draft picks from a draft after first full pull | Yes, after the new pending-draft refresh | Yes when the selected player and franchise links are consistent; owner labels can still disagree. |
| Weekly lineup points in weeks 1–17 | Yes, raw `players_points` | Yes for observed weeks with complete matchups; missing weeks stay unknown. |
| Historical mid-season manager change date | Only if a roster snapshot exists from that time | No if snapshots are missing; Sleeper has no dated historical owner endpoint. |
| Week 18 weekly membership/scoring | No, matchups are capped at week 17 | No from current collection; brackets still give playoff outcomes. |
| Pick provenance for an unobserved prior transfer | Raw later rows can exist | No; never invent an initial pick or assign it to a final player. |

Existing receipts show the difference. The repair receipt (`league-pull-coverage.json`, generated 2026-12-23T23:06:39Z) reports collected responses, not verified reconstruction: 2024 has 50,934 planned, 50,625 completed, 300 deferred and 309 remaining target; 2025 has 66,022 planned, 65,661 completed, 359 deferred and 361 remaining target. The public `crawl-stats.json` snapshot (2026-12-23T23:20:46Z) counts 8,278,054 compact trades, 428,030 league-seasons, 515,933 leagues seen and 959,877 managers seen for 2024–2027; it counts compact public rows, not full transaction coverage. The Gold lifecycle receipt (198 transactions, 2 drafts, 340 selections: 300 startup and 40 rookie) passed 13/13 validation checks, but other chains still have draft-owner, custody and open-owner warnings.

## Archive export, encryption, import and ingestion

**Verified in this repository:**

- The sealed format is 4-byte big-endian wrapped-key length, RSA-OAEP/SHA-256 wrapped 32-byte AES key, 12-byte IV, 16-byte GCM tag, then gzip ciphertext. The new test generates a temporary RSA key pair, replaces the public key only in a temporary copy, runs collection, decrypts the output with the temporary private key, and checks that every lifecycle field above survives unchanged. Ciphertext contains no plaintext trade ids.
- `.github/workflows/crawl-sleeper.yml` writes the sealed `.bin` as a release asset and keeps the state cache separate. It does not transform or strip payload fields.
- Repair payloads keep the existing `targeted-repair-v1` envelope, plan digest, field masks and week masks. Existing archives are not rewritten. Old state files load and retain prior known hashes.
- The compact public archive path and its guard contract are unchanged.

**Not verified here:** the private `VaultValues/apply-league-pulls.js` importer, archive export and historical SQLite ingestion are not in this checkout or workspace. A live sealed archive cannot be decrypted without the private key. Therefore field survival through the private importer and database columns is **not proven**. Additive fields (`endpoint_captured_at`, `draft_refresh_required`, `drafts_complete`, extra `endpoint_coverage` keys) must be checked against that importer before recovery work. Raw `drafts`/`draft_picks`, `transactions`, `rosters`, `traded_picks`, `matchups`, users and brackets use the existing keys and types.

## Limits that remain

- Matchups are requested for weeks 1–17 only. Leagues that score week 18 are not covered. Playoff brackets are still collected.
- The minimal users map drops display names and team names; it keeps only `user_id` and `is_owner`. Manager identity links rely on roster `owner_id`.
- Sleeper may edit a transaction's `status_updated` long after completion. Raw timestamps are retained, but they do not prove the original completion instant.
- Offseason current collection still shares the existing 48-minute league window with repair. When repair has ready work, runs alternate current and repair; repair throughput can drop during the offseason. No rate ceiling was raised.
- The public trade archive cannot reconstruct lifecycle events. It stores only compact completed two-team trades and limited rookie drafts.
- No physical archive, live GitHub Actions run or private database ingestion was run for this audit.

## Targeted missing-evidence recovery plan for review

This plan is **not started**. It reuses existing archives, checkpoint format, repair plan and workflow. It adds no crawler, no schedule, no API limit increase and no paid service. Do not overwrite or delete old shards; write new shards and keep old archives immutable.

1. **Private inventory and importer contract check (local, 0 Sleeper calls).**
   - Copy or read-only mount the existing sealed shards. Inventory by season, league hash and endpoint presence. Confirm how `apply-league-pulls.js` and the historical SQLite ingestion handle the additive fields and whether drafts, exact timestamps, draft slots, pick owners, matchups, brackets and renewal fields reach durable columns.
   - Run the importer against one synthetic sealed fixture from `check-crawler-lifecycle.cjs` and one existing shard. Any missing columns need an additive migration only. Exit criterion: every required field either lands in a column or is explicitly listed as not stored, with no change to old rows.
   - Estimate: local work, about 1–2 hours, 0 API calls.

2. **Draft-selection recovery for old snapshots (existing repair fields, no schema change).**
   - From the decrypted inventory, list archived league-seasons whose first full snapshot has `pre_draft`/`drafting` drafts or no selections after the draft year. Build repair tasks with `fields = F.drafts | F.draft_picks` (24); the existing `pullRepair` task shape already supports this, and `F.draft_picks` alone or with drafts reads `/league/{id}/drafts` then each `/draft/{id}/picks`.
   - Cost is `1 + number_of_drafts` calls per league. A typical league with one startup and one rookie draft costs about 3 calls. A 100-league pilot costs about 200–300 calls; at the existing 795/minute ceiling that is under one minute of request time, plus pacing and validation. It must run through the existing repair plan, not a new job.
   - Run only after step 1. Start with a reviewed pilot, not the full set. No Week 0 request is needed.

3. **Other missing endpoints for archived league-seasons (existing masks).**
   - Use existing repair fields for league, rosters, traded picks, drafts, draft picks and brackets, plus `txMask` for transaction weeks 1–18 and `matchMask` for matchup weeks 1–17. Transaction week 1 already includes offseason moves. Each set bit costs one call. A full task uses 42 fixed endpoint calls plus one picks call per draft (about 44 calls for two drafts).
   - The tracked 2024–2025 plan still lists 670 target rows (309 for 2024, 361 for 2025) in the current receipt; they stay under the existing repair queue and retry policy. Do not add Week 0: it would add about 116,956 calls across the frozen plan for no demonstrated rows.
   - For past seasons, matchups can recover weekly player membership and player scoring for weeks 1–17. Drafts, pick ledgers, brackets and raw transactions can likewise be reread from their endpoints. Keep old shards and add targeted shards.

4. **Evidence that cannot be recovered from Sleeper.**
   - Past mid-season manager-turnover dates and missing offseason roster-owner snapshots have no dated Sleeper endpoint. Use only observed snapshots and transaction/drop evidence; mark the rest unknown. Do not infer an owner from a later roster.
   - Week 18 weekly scoring is not in the current mask. Before adding a bit, decrypt a sample and count leagues with week 18 scoring or `playoff_week_start` 18. If required, extend only the matchup mask by one reviewed bit and budget one call per targeted league; do not collect it now.
   - If no private archive exists for a league, full raw endpoint recovery is possible only for leagues with a raw id in the existing queue and a reviewed plan task. It cannot recreate missing historical owner snapshots.

5. **Public archive boundary.**
   - The compact public trade archive does not hold enough fields for lifecycle reconstruction. Do not expand or rewrite it for this milestone. Use the private sealed archive; if a private archive is missing, recover only via the reviewed repair plan above and keep public pricing inputs compatible.

6. **Review gates before any recovery run.**
   - Approve the private inventory counts and importer/DB field mapping.
   - Approve a small pilot with exact call and storage estimates from the inventory.
   - Confirm old archives remain readable and no rollback needs a data deletion.
   - Keep the existing 795/minute ceiling (395 during cooldown), no new crawler, no schedule change, no paid service.

## Checks

- `node scripts/check-crawler-lifecycle.cjs` passes. It covers offseason Week 1 collection, Week 0 avoidance, draft refresh, sealed-field round-trip with a temporary RSA key, exact timestamps, draft slot/franchise, all transaction types, pick owners, weekly membership/scoring, renewal fields, brackets, capture metadata, repair envelope/digest/masks, old state compatibility and untouched existing archive bytes.
- Existing `check-unified-sleeper.js`, `check-sleeper-paced-reader.cjs` (with added Week 0 cursor checks) and `check-crawl-guard.cjs` pass.
- The new test is wired into `.github/workflows/check-site.yml`.

## Vault 4.4.1 main reconciliation (2026-12-25)

Branch `feature/crawler-lifecycle-readiness` was merged with main `436b2f8f` (containing deployed Vault 4.4.1) on 2026-12-25. This branch remains unmerged and undeployed. The conflict in `docs/ROADMAP.md` was resolved by retaining both the crawler-readiness section and the Vault 4.4 section. All crawler corrections are preserved. No crawler run, archive recovery, bulk collection, API-limit increase, scheduled-workflow change or private database access was performed during reconciliation. The private importer/database checks in the recovery plan above remain the required first tests when the research computer is available:

1. Local synthetic sealed fixture from `scripts/check-crawler-lifecycle.cjs` -> private `VaultValues/apply-league-pulls.js` importer -> database columns; assert all additive fields (`endpoint_captured_at`, `draft_refresh_required`, `drafts_complete`, extra `endpoint_coverage` keys) survive or are explicitly documented as not stored with no change to old rows.
2. One existing sealed shard -> same importer/database path; inventory season/league/endpoint presence, verify old rows remain readable and immutable, and confirm whether drafts, exact timestamps, draft slots, pick owners, matchups, brackets and renewal fields reach durable columns (additive migration only if missing).
3. Confirm archive export/read-back compatibility and rollback without data deletion.
4. Before any recovery pilot: approve private inventory counts and importer/DB field mapping, exact call/storage estimates, and preserve the existing 795/minute ceiling (395 during cooldown). Start with a small reviewed pilot; no Week 0 requests.
