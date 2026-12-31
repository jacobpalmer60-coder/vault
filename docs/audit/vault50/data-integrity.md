# Vault 5.0 Stage 6D data-integrity audit

Generated: 2026-12-31T04:15:54.658Z · HEAD `3987807f7a127971899b1fa239e98aa567124e9e` · mode: report drift · checks: 29/29 passed.

## Scope and constraints

Read-only audit of checked-in data/scripts/receipts plus deterministic receipt regeneration (`data/market-history/health-summary.json`, `data/market-history/asset-lifecycle-research.json`) and documentation updates. No network, crawler run, bulk recovery, API ceiling, schedule, official pricing, grading-weight or Vault Values change.

## Check results

- PASS — all checked-in data JSON files parse
- PASS — crawl season trade rows are valid and sum to totals.trades
- PASS — crawl season league rows sum to totals.leagueSeasons
- PASS — crawl run history has valid descending timestamps and fields
- PASS — crawl updated timestamp is at or after newest retained run
- PASS — health-summary.json exactly matches deterministic rebuild
- PASS — health-summary.json stays within its 16 KB budget
- PASS — health-summary has schema 1 and the legacy status keys
- PASS — health-summary crawl section matches crawl-stats
- PASS — health-summary KTC feed count equals observed slim rows
- PASS — health-summary recent counts and observed window match the files
- PASS — health-summary research source is labelled as a dated summary, not the crawler census
- PASS — status.html consumes the observed recent window and does not claim a fixed 45-day sample
- PASS — all six format pricing entries satisfy priced <= crawled
- PASS — crawl totals and trade-lab-current disclose dated snapshot differences without hiding them
- PASS — crawler stores transactions by Sleeper transaction_id (distinct IDs with identical compact content are preserved)
- PASS — transaction summarizer does not delete rows by compact-content identity
- PASS — player identity diagnostics are computed and ambiguous KTC names are disclosed
- PASS — Gold lifecycle receipt checks are all true and 20/20 present
- PASS — Gold verified accounting identity closes to current descendants with zero residual
- PASS — Gold verified + approximate component counts match coverage
- PASS — docs/asset-lifecycle.md matches the current checked-in Gold/Gold8/Montana receipt and research inventory
- PASS — asset-lifecycle-research hash manifest matches every current inventoried file
- PASS — asset-lifecycle-research records zero network/collection/pricing/workflow side effects
- PASS — dynasty-intelligence-audit pick snapshot receipt matches current pick-value-history
- PASS — public research manifest hashes match current checked-in files
- PASS — control-source manifest blob check completed and drift is disclosed
- PASS — archive-lookup indexed + omitted equals source trades in every year
- PASS — checkpoint gate fails closed by default and permits only explicit fresh-start recovery

## Current crawler state

- Totals: 8359282 trades · 435519 league-seasons · 524630 leagues seen · 979330 managers seen.
- Seasons: 2021: 370398 trades/15330 leagues · 2022: 642460 trades/25787 leagues · 2023: 1058744 trades/43789 leagues · 2024: 1863415 trades/91797 leagues · 2025: 2336202 trades/125175 leagues · 2026: 2088008 trades/133633 leagues · 2027: 55 trades/8 leagues.
- Queue: {"leagues":19,"managers":782535,"revisits":34431} · deferred formats: 6908 · settings: {"callsPerMinute":795,"runMinutes":12,"minSeason":2024,"discoveryMode":"current-priority"}.
- Run history: 72 retained runs; newest 2026-12-30T22:48:30.921Z, previous 2026-12-26T12:22:40.435Z (gap 106.4 h); newest run calls 5208, seconds 743, new trades 1619.
- Pricing coverage (per-format buckets): sf 1865717/2610050 (71.5%) · sf_tep 1550946/2179269 (71.2%) · sf_tepp 889327/1243764 (71.5%) · oneQB 1347997/1949557 (69.1%) · oneQB_tep 146400/207217 (70.7%) · oneQB_tepp 42156/64580 (65.3%). Aggregate bucket sum: 5842543/8254437 (70.78% of routed rows); 69.89% of the 8,359,282 crawl archive trades. Missing/unmapped format rows (103226) and the latest run are outside the format-summary snapshot.
- Crawl vs `trade-lab-current.json`: crawl 8359282 vs research crawled 8254437 (delta 104845; unmapped 103226 + latest run new trades 1619; reconciled: true).

## Transaction and identity evidence

- Crawler stores by `transaction_id`; distinct IDs with identical compact payload stay separate (true), one ID stays one entry (true).
- Exact duplicate compact rows are preserved, not deleted: KTC oneQB 36/3437, KTC sf 313/21561; recent oneQB 332/30000, recent sf 700/30000.
- Sleeper player directory: 12229 players, 240 missing position, 9389 missing team, 228 duplicate normalized-name groups (586 players). KTC names after aliases: 15 ambiguous, 0 unmatched.
- Recent files: 30000 / 30000 rows, observed window 2026-11-15 to 2026-12-13 (29 days), capped at 30,000 per format.

## Receipt and publication findings

- Gold lifecycle receipt: 529 components = 491 verified + 38 approximate; verified accounting closes to 1407045 with residual 0; lifetime value withheld (351 complete-lifetime, 140 observed-period-only); approximate reported descendants 58199 excluded from verified totals.
- `asset-lifecycle-research.json` regenerated from checked-in files: 55 inventoried files, 9 eligible, zero hash mismatches, zero network/paid side effects.
- Control-source manifest: 4 paths differ from HEAD blobs; 4 differ from working tree. Public manifest: 0 mismatches.
- Health summary rebuilt: 3302 bytes; feed 24998 observed rows vs declared 25000 (missing 2); recent window disclosed; research source explicitly labelled as dated pricing summary; crawl census exposed separately.

## Findings

- **run-history-gap** (investigation, reported): Retained crawl run history has a 106.4h gap between 2026-12-26T12:22:40.435Z and 2026-12-30T22:48:30.921Z (72 retained runs). The checked-in stats show one catch-up run after the gap (calls, seconds, newTrades as recorded above). The repository does not contain workflow-run logs or cache history, so the cause (failed/blocked runs, cache eviction, runner availability, or a workflow outage) cannot be established from checked-in evidence. No unobserved cause is claimed. The run-history ring holds only 72 entries, so older continuity is not recoverable from this file.
- **player-identity-duplicates** (limitation, disclosed): 228 normalized-name groups cover 586 of 12229 Sleeper players; 15 KTC-ranked names match more than one Sleeper player (0 unmatched after aliases). Name equality is insufficient for unique identity. Vault.findSleeperId disambiguates by position/team, but name-keyed price/history joins outside the owned files can merge same-name players. Do not infer duplicate identity from matching names or compact rows.
- **control-manifest-head-drift** (publication-integrity, reported): 4 of 14 control-source manifest paths do not match their HEAD blob identity (status.html, vault-core.js, trade.html, coach.js). The control-source manifest is a derived receipt published by control-source-receipts.yml. It was not regenerated after code/doc merges on this branch. No silent rewrite was performed here; regenerate it from the same committed tree in the release publication step.
- **control-manifest-worktree-drift** (publication-integrity, reported): 4 control-source manifest paths differ from the working tree (includes uncommitted Stage 6 edits). Expected while changes are uncommitted. Rebuild the manifest after committing the final tree; keep the dated receipt rather than editing blob ids by hand.
- **health-research-flag** (reporting, fixed-in-checked-files): No current source file defines healthResearchCrawled (searched scripts, worker, root JS/HTML). The old misleading comparator is absent in this tree. The remaining reporting ambiguity was in build-health-summary.cjs: research/priced/crawled came from dated trade-lab-current.json while the page labels it current collection. It now tags that source explicitly and exposes the separate crawl census, crawl run gap, feed rows vs declared cap, and the real recent-file window/caps.
- **recent-file-window** (reporting, disclosed-not-resampled): Recent Sleeper trade files are capped at 30,000 rows per format; observed window is 2026-11-15 to 2026-12-13 (29 days), not a full 45-day sample, and the file updated timestamp is newer than the retained rows. The cap is a known selection mechanism (recentSpread hashes trades within days). Do not treat the file as a complete 45-day sample or infer duplicate identity from identical compact rows.
- **private-archive-boundary** (limitation, blocked): Raw Sleeper release archives and sealed league-pull shards are not checked in; full-study raw-input re-derivation, lifecycle approximate-component promotion and independent live crawler checks cannot be completed offline. Only checked-in receipts/aggregates were audited. No bulk recovery, API ceiling increase or new crawler run was performed.

## Blocked / not verified

- No raw Sleeper release archives, sealed league-pull shards or Vault Values repository were accessed; no live crawler, Actions cache or Cloudflare production state was inspected.
- Run-history gap root cause cannot be established from checked-in evidence; only the recorded gap and catch-up run are reported.
- `crawl-sleeper.yml` still invokes the checkpoint gate without a recovery override; hosted recovery needs an owner-approved one-off override.
- `status.html` now consumes `trades.recentWindow` and labels capped recent files; the observed recent window remains a 30,000-row per-format cap, not a complete 45-day sample.
