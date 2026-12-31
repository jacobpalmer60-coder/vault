# Vault 5.0 architecture/cache/performance audit v2

Generated: 2026-12-31T08:17:06.732Z. Baseline revision: `424290b8`. Local synthetic Node + Chromium static-server lab; external hosts aborted. Not production field data.

## Changes

- Updated `index.html` to route its home-page KTC/peer-baseline reads through `market-data.js` and in-flight dedupe, eliminating its duplicate URL kinds (12 → 10 docs, 2 → 0 duplicates).
- Added `vault-data-cache.js`: shared UMD public-JSON response cache contract with one in-flight request per URL, bounded text LRU (8 entries, 8 MiB total, 6 MiB per entry), 60 s TTL, explicit non-OK/error behavior, fresh Response body per caller, epoch invalidation and stats.
- `market-data.js`: installs the shared cache for `Vault.publicDataResponse`, wraps `Vault.fetchKtcTrades` with per-format/epoch dedupe while preserving caller/test overrides, routes `recent-*` and `peer-baseline` through the parsed cache, and throws an explicit `KTC trades unavailable` error instead of returning a silent empty trade pool. `Market.data` records `unavailable:true` and the error message on failure and retries clear the cache.
- `player-card.js`: card stats use `Vault.publicDataResponse` (shared cache) and league metadata uses `Vault.sleeperJson` instead of raw fetch.
- Wired `<script src="vault-data-cache.js">` before `market-data.js` on all 15 pages that load `market-data.js`, then restamped page asset URLs.
- `vault-public-data.js`: audited, unchanged; its manifest/content-hash and device/edge fallback caches remain intact.
- Added `scripts/audit-vault50-arch-perf-v2.cjs`; 12/12 contract/integration checks pass. The receipt was produced by separate before (`--baseline=424290b8`) and current runs; the script serves every baseline asset/page from the selected ref.

## Before/after browser measurements (1280×900, external hosts aborted)

| Page | Local docs | Encoded bytes | Duplicate URL kinds | DOMContentLoaded ms (single run) | JS heap MB |
|---|---:|---:|---:|---:|---:|
| index | 12 → 10 | 2,570,908 → 1,773,826 | 2 → 0 | 103 → 57 | 15.35 → 9.54 |
| market | 22 → 20 | 3,264,853 → 2,422,398 | 2 → 0 | 181 → 112 | 17.36 → 11.35 |
| player_rankings | 23 → 21 | 10,322,203 → 9,479,748 | 2 → 0 | 192 → 93 | 103.95 → 124.93 |
| trade | 43 → 41 | 5,885,864 → 5,047,408 | 2 → 0 | 326 → 193 | 20.69 → 17.36 |
| managers | 26 → 24 | 5,321,115 → 4,479,315 | 2 → 0 | 103 → 127 | 19.55 → 15.35 |

Across the four pages that load `market-data.js` (market, player_rankings, trade, managers): local document requests 114 → 106 (8 fewer); encoded resource bytes 24,794,035 → 21,428,869 (3,365,166 fewer); duplicate URL kinds 8 → 0. The duplicate requests removed were `/data/ktc-trades-sf.json` (2 → 1) and `/data/market-history/peer-baseline.json` (3 → 1) per loaded page; the extra shared-cache script request (+1 per page) is included in the totals. Probe calls (repeating KTC values ×2, KTC trades ×2, public response ×3): added local requests 21 → 9 across the four pages; required unique responses remain identical because the probe deliberately drains the cache. Local wall times and heap samples vary with shared-runner CPU and are not speedup claims.

`index.html` now loads `market-data.js` and uses the shared cache for its KTC trades and peer baseline reads; its duplicate URL kinds fall 2 → 0 and its local documents fall 12 → 10. Its encoded bytes are lower mainly because two duplicate JSON responses are no longer fetched; its remaining +1,682-byte delta against baseline comes from the shared cache script and CSS touch-target rules.

## Node measures

- `loadVault()` median (current): 3.747 ms, heap delta 1.9 MiB. Baseline/cache checks pass 12/12.
- Module sizes: `market-data.js` 52,752 raw / 18,017 gzip; `player-card.js` 69,167 raw / 21,921 gzip; `vault-public-data.js` 9,692 raw / 3,686 gzip; new `vault-data-cache.js` 6,378 raw / 2,132 gzip. Its script request is now included in the after totals above.
- Parsed feed checks: `data/ktc-values.json`, `data/sleeper-players.json`, `data/market-history/recent-sf.json`, `data/market-history/peer-baseline.json`, `data/history/player-stats.json` sizes/parse timings recorded in the JSON receipt; JSON parsing unchanged.

## Checks

- 12/12 contract/integration checks pass: concurrent dedupe, independent response bodies, TTL expiry, bounded LRU eviction, non-OK uncached, network failure retry, wrapped KTC trades dedupe/row parity, explicit unavailable error, failed call retry, epoch refresh refetch, public response dedupe, epoch refresh invalidation.
- Legacy checks pass (see final validation receipt in `PROGRESS.md`); historical receipts rewritten by tests were restored.

## Limitations

- Local static server with Sleeper/fonts/Worker aborted; no live league, network latency or CDN measurement.
- Single-run browser wall/time/heap samples are noisy, not production field metrics or speedup claims.
- The index browser sample is a single-run local measurement; exact byte/request totals depend on which pages and responses are aborted in the local lab.
- `marketLoad` now fails explicitly when KTC trades are unavailable instead of showing an empty market.
