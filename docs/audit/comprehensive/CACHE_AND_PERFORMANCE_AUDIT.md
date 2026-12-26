# Cache and performance audit

Audit step: 4 · Production `main` `986dec069c35aea61ae56ec7e0af5a2ae707fe1b` · Candidate PR #90 `01e3824c7cb5633fae63fec98a3087e74e755a87` · Evidence: `probes/results/step4-architecture-main.json` (Node VM lab + static payload probe, 2026-12-26, Node v24.22.1, audit VM), source read of `vault-core.js`, `market-data.js`, `vault-public-data.js`, `vault-sw.js`, `worker/public-data/index.mjs`, `worker/control-audit/index.mjs`, `worker/roster-audit-verdict.js`, `calculator-research.js`, `docs/audit/vault46/architecture-audit.md`. Browser lab measurements are in `PERFORMANCE_BASELINE.json` (Step 5); **no production field (RUM/CrUX) data was available**.

## 1. Cache layers and keys

| Layer | Key / scope | TTL / freshness | Invalidation | Evidence |
|---|---|---|---|---|
| HTTP fetch of mutable data (`Vault.publicDataResponse`) | URL (`data/grade-values.json`, `data/ktc-values.json`, `data/ktc-trades-*.json`, KTC history, etc.) | `cache:'no-cache'` (browser revalidates with ETag/Last-Modified) + 20 s fetch timeout | ETag/Last-Modified from GitHub Pages/CDN; page reload/new epoch | `vault-core.js:883` |
| Sleeper per-week cache (`Vault.sleeperJson`) | Cache Storage `vault-sleeper-v1`, key = Sleeper URL; in-memory inflight key = `url + "\\n" + keepMinutes` | Per-call `keepMinutes` (supplied by callers; 0 = no-store); entry timestamp header `x-saved`; stale entries ignored and refetched | Cache miss/age expiry; `vault-sleeper-v1` never deleted by app (typed manually by browser), `caches` quota handles; Refresh/league change triggers caller path | `vault-core.js:2201-2236` |
| Public research content cache | Cache Storage `vault-research-content-v1`, key = URL with `?vault-content=<git blob sha1>` from `data/market-history/public-manifest.json` | No TTL; validated by manifest content hash and re-fetched when manifest changes; manifest itself `FRESH=600000` ms (10 min) | Manifest blob hash change; `caches.delete` on corrupt cached parse | `vault-public-data.js:27-56` |
| Public research device fallback | `localStorage` `vault_public_last_good_v2:<key>` for `crawl`, `recovery`, `collection`, `market` only; `sessionStorage` `vault_public_edge_pause_v2` | ≤128 KB entry, max age 24 h; only saved when not stale; `stale:true` + `source:'device fallback'` | 24 h expiry, removed on oversized/failed parse; no cleanup of old prefixes/keys | `vault-public-data.js:7-10` |
| Edge Worker public-data cache | Cloudflare `caches.default`, key = `u.origin + u.pathname` (per colo) | Fresh 600 s current / 3,600 s historical (`year < current`); maximum stale age 86,400 s; backoff cache key `/_internal/origin-backoff/<key>` 60 s; browser `Cache-Control: public, max-age=60`; stale answers `no-store` | Conditional revalidation (`If-None-Match`/`If-Modified-Since`) on expiry; upstream 304 renews timestamp; manifest-independent | `worker/public-data/index.mjs:12-60` |
| Control-audit status cache | Cloudflare `caches.default`, key `/v1/status` | 60 s (`Cache-Control: public, max-age=60`); D1 result sets are also cached per colo | 60 s; scheduled ticks update D1 | `worker/control-audit/index.mjs` |
| Service worker app shell | Cache Storage `vault-app-shell-v4`; only `offline.html`, `icon-192`, `icon-512` | Install-time `addAll`; no runtime data caching | `activate` deletes all older `vault-app-shell-*` keys; message `vault-clear-offline` recreates shell; `vault-activate-update` calls `skipWaiting` | `vault-sw.js` |
| In-memory market data | `Market.data` + `Market.loading` keyed by `league_id / sheet / _tradeEpoch`; stocks `byPlayer` map; `marketAdjCache` (Map by key), `peerCache` (by even), `Vault._sleeperInflight` (cleaned in `finally`) | Session memory; `_tradeEpoch` increments on refresh; no eviction except page lifetime | Epoch/league/sheet change; reload | `market-data.js:25-30,223-274`; `vault-core.js:2201` |
| Other localStorage | league id, user id, my team, watchlist, trade scenarios (`vault_trade_scenarios_v1_<league>`, last 200), trade context (`vault_trade_context_v1_`/session), theme, analytics opt-out | Persistent until cleared/overwritten | Manual refresh/clear; no schema cleanup of old keys | `vault-core.js:472-501,2338-2343,4083-4093`; `trade-context.js` |
| Script/asset caching | `?v=<hash>` query string on all JS/CSS, verified consistent by `check-site-assets.js` | GitHub Pages/CDN HTTP cache per URL; changing hash busts | Commit changes hash; `stamp-assets.js` updates | `check-site-assets.js` pass (23 pages / 316 assets main; 24/331 PR90) |

**Assessment:** cache keys are versioned/namespaced sensibly; public data integrity is anchored to a Git
blob hash manifest; the service worker deliberately avoids caching live/private data; Worker cache has
bounded freshness/staleness and backoff. Weak points: (a) duplicate caches across `market-data.js`,
`player-card.js`, `vault-public-data.js`, `vault-core.js` (no single fetch layer; repeated requests
possible); (b) `sleeperJson` cache key ignores user/league identity beyond URL (URL includes league id, so
fine) but stores unlimited response body size (Cache API quota could evict silently) and old keys never
pruned; (c) `localStorage` public fallback up to 24 h old can be shown as `stale` (marked, but a user may
miss the marker); (d) Worker stale fallback also up to 24 h, marked `X-Vault-Cache: stale` but browser
`Cache-Control: no-store`; page code must surface staleness (Step 5 checks); (e) `ktc-trades.json.gz`
release asset has no weekday versioning (see INF-03).

## 2. Retry, timeout and fallback behavior

- `Vault.publicDataResponse`: 20 s timeout, `no-cache`; consumers (`fetchKtcTrades`, `fetchGradeValues`)
  mostly catch and fall back to empty/prior values. `fetchKtcTrades` tries the slim per-format file and on
  failure logs a warning and returns `{trades: []}` — the comment says it falls back to the full file, but
  the full `ktc-trades.json` is not published (since 2026-11-05), so a slim-file failure silently yields an
  empty trade pool for market read. **Suspected degraded-state issue** (step 5 tests).
- `Vault.sleeperJson`: 20 s timeout; throws `Sleeper <status>` on non-OK; callers catch and show league
  error/placeholder. In-flight dedupe reduces duplicate calls; no automatic retry (user refresh).
- `vault-public-data.js`: fetch timeout 1.8 s for manifest, 12 s? (client uses its own fetch with timeout
  helper); after Worker failure pauses Worker 60 s (sessionStorage), falls back to direct GitHub fetch,
  then verified content cache, then device fallback for 4 keys; errors are caught with empty/null.
- Cloudflare `public-data`: 12 s upstream timeout, no retries; 60 s backoff key stops stampede; streams to
  avoid CPU; 304 revalidation.
- `calculator-research.js`: 2 fetch sites; queues/retries opt-in submissions per docs (bounded local
  retry queue); Turnstile script loaded on demand; 7 catch sites.
- Ingestion retries are covered in `INGESTION_RELIABILITY_AUDIT.md`: Sleeper fetcher retries one 60 s wait
  on 5xx/network, stops on second; 429 immediate stop + cooldown (1 h minimum, 24 h half-rate); reprice
  release download 4 attempts; GitHub push retries 3–5.
- No exponential backoff/jitter for GitHub Pages fetch failures in the browser; no fetch circuit breaker
  for GitHub 429/5xx; users rely on page error handling (Step 5).

## 3. Static payload weights

Per-page JS sum of per-file gzip (separate `<script>` requests, so headers add overhead; not a build
bundle). Raw JS bytes likewise. Probe `step4-architecture-main.json.pageMatrix`:

- Base (core + nav only, 2 scripts): **202–216 KB gzip** (e.g., index 202 KB; how_we_grade 216 KB).
- `trade.html`: **29 scripts, 512 KB gzip / 1,691 KB raw** — 2.5× the base; includes 5 strategy files
  (96.8 KB gzip), lifecycle (72 KB gzip), coach (49 KB gzip), dynasty-intelligence (44 KB gzip), trade
  context, market-data, worker bootstrap, archive/stress/evidence/package modules.
- `team-analyzer.html` 12 scripts/372 KB gzip; `managers.html` 12/364 KB; `trade_grades.html` 11/341 KB;
  `draft.html` 8/305 KB; `today.html` 9/294 KB; `compare.html` 8/291 KB; `market.html` 8/290 KB;
  `player_rankings.html` 7/286 KB; `weekly_recap.html` 6/268 KB; `trade_lab.html` 6/259 KB;
  `trade_database.html` 6/256 KB.
- Data JSON weights (raw / gzip; parse time in Node on audit VM): core feeds total **8.64 MB raw /
  1.38 MB gzip** across 11 files; largest are `recent-oneQB.json` 2.60 MB / 332 KB gz (36.5 ms parse),
  `recent-sf.json` 2.61 MB / 343 KB gz (54.1 ms), `sleeper-players.json` 1.51 MB / 234 KB gz (8.7 ms),
  `ktc-trades-sf.json` 748 KB / 171 KB gz (15.1 ms), `projections.json` 492 KB / 98 KB gz (3.5 ms),
  `player-history.json` 352 KB / 94 KB gz (3.1 ms), `ktc-trades-oneQB.json` 128 KB / 30 KB gz,
  `ktc-values.json` 100 KB / 23 KB gz, `grade-values.json` 41 KB / 9 KB gz, `peer-baseline.json` 40 KB /
  15 KB gz. Total single-threaded parse 123 ms for all 11 sequentially (Node 24, warm FS cache).
  Browser pages load a subset; `trade.html`/market pages pull both recent files (~5.2 MB raw /
  ~675 KB gzip) plus the current-format KTC trades file (~130–750 KB raw) and values/grades.
- CSS/HTML: `vault.css` 863 lines; HTML largest trade.html 4,014 lines; Tailwind CSS generated file
  `tailwind.css` shows 0 lines in line count check (possibly minified/single line or generated empty at
  main? `ls -S` listed tailwind.css with 0 lines; raw bytes not shown in line list; treat as generated
  asset; check-site verifies assets).

**Synthetic Node lab (not field data):** loading `vault-core.js` in the VM via `scripts/lib-market.js`
takes median **2.79 ms** (5 runs: 9.19, 2.64, 2.75, 2.79, 2.86 ms), +~1.54 MiB heap; grade-value lookup
200k iterations = 5.08 ms (~39.4M/s); `fairnessBucket` 200k = 5.01 ms (~39.9M/s). These show core pure
functions are fast; cost is payload/load/network not CPU arithmetic. Parse-all loop discarded objects, so
retained heap delta (1.34 MiB) is **not** a memory-footprint measure; a retained-object measurement and
real browser timings are needed (Step 5).

## 4. Network request behavior and complexity

- **Duplicate/redundant network requests:** Vault 4.6 inventory already flags fetch/cache consolidation
  as unresolved. Sources: every page fetches `grade-values.json`/`ktc-values.json`/`sleeper-players.json`
  separately via different modules; `market-data.js` fetches KTC trades + KTC values + recent file + grade
  values + peer baseline in parallel on market load; `player-card.js` fetches weekly JSON, player-stats,
  Sleeper league and KTC values; `vault-public-data.js` fetches manifest + content. League Overview was
  documented at 91 Sleeper calls before `sleeperJson` caching; with caching repeated weeks are coalesced
  within TTL and across pages via Cache API. A browser request-count benchmark (Step 5) quantifies actual
  requests/bytes per page.
- **Asymptotics:** `marketComps` indexes trades by player at market load (O(trades × pieces)); per lookup
  O(comps for player). `marketPeerGrids` fallback is O(trades × grid) in browser, mitigated by prebuilt
  `peer-baseline.json` (40 KB). Peer/`marketAdjCache` maps are O(players) memory. `Vault` name lookup uses
  maps. Crawler/summarizer sharded by season/format to bound memory (`check-summarizer-sharding.js` pass;
  `--max-old-space-size` up to 6144). Grade build runs in Node once daily, not browser.
- **Memory:** no unbounded arrays identified in hot paths; inflight map cleaned; scenarios capped 200;
  worker memo capped 500 then cleared; D1 capacity triggers; Cache API storage unbounded by app (browser
  quota eviction caught); `localStorage` fallback capped 128 KB/entry. Potential leak: `Market.adjCache`
  and `peerCache` never evict within session; bounded by distinct player keys/league sheets. Step 5 checks
  long-session browser memory growth (synthetic only).
- **Service worker offline:** network-first navigations, offline.html fallback; no stale data cache; no
  performance benefit beyond shell/icons (intentional privacy). Only registered on github.io; on other
  hosts no SW.
- **Computational duplication / repeated processing:** `vault-core.js` rebuilds peer grids only when
  `peer-baseline.json` missing; `sleeperJson` parses JSON per caller (CPU cost for repeated callers, but
  safe); `marketLoad` caches data per epoch. Workers recompute status every scheduled tick and cache 60 s.
- **Rate limiting / API pacing:** ingestion pacing described in Step 3 (795/min ceiling, 67 calls/min
  observed due to single-flight latency); Cloudflare matcher reserves 5/min and is documented ≤384
  Sleeper calls/day; browser Sleeper calls are direct from user browser (no shared quota), mitigated by
  Cache API; no client rate limiting needed.

## 5. Measurements and classification

| Measurement | Value | Kind | Note |
|---|---:|---|---|
| Static JS gzip, base pages | 202–216 KB | Static analysis | per-file gzip sum, 2 scripts |
| Static JS gzip, trade.html | 512 KB (29 scripts; 1,691 KB raw) | Static analysis | heaviest page |
| Core JSON feeds (11 files) | 8.64 MB raw / 1.38 MB gzip | Static + Node lab | 123 ms sequential parse on audit VM |
| vault-core load in Node VM | 2.79 ms median, ~1.54 MiB heap | Synthetic Node lab | not browser/field |
| gradeValue / fairnessBucket lookups | ~39M ops/s each | Synthetic Node lab | 200k iterations |
| Scheduled workflow runs | 1,242/month nominal | Static YAML | worst-case 113,730 min/mo |
| Crawler API rate (last run) | 67.2 calls/min (838/748 s) vs 795 ceiling | Observed committed stats | single-flight latency bound |
| Browser page load/requests/bytes, interaction latency, memory | **See `PERFORMANCE_BASELINE.json`** | Local Playwright lab (synthetic) | Not production field |
| Production field LCP/INP/CLS, CDN cache hit, real devices | **Not measured** | Unavailable | No RUM/CrUX access |

## 6. Findings

| ID | Priority | Class | Finding | Acceptance criteria |
|---|---|---|---|---|
| CP-01 | P2 | confirmed | Duplicate fetch/cache paths across modules persist; no shared request layer; repeated data loads likely (Vault 4.6 inventory acknowledges). | Consolidate or document; measure duplicate requests per page before/after. |
| CP-02 | P2 | confirmed | Heavy page payloads: every page ships 206 KB gzip vault-core; trade.html 512 KB gzip/29 scripts; 10 pages >280 KB gzip JS before JSON. | Reduce/trim optional modules, defer non-critical scripts, measure LCP/INP; keep optimizer-only page scoping. |
| CP-03 | P2 | suspected | `fetchKtcTrades` fallback comment expects full `ktc-trades.json`, which is no longer published; slim-file failure silently returns empty trade pool. | Reproduce with blocked `ktc-trades-*.json` in Step 5; ensure explicit unavailable state, not empty market read. |
| CP-04 | P2 | confirmed risk | Public data caches can serve up to 24 h stale (Worker + device fallback) with `stale` flags; UI disclosure must be tested. | Step 5 checks stale badges/disclaimers on Market/Database/Trade pages; prefer lower max age for mutable files. |
| CP-05 | P3 | confirmed | `sleeperJson` Cache API entries have no size cap/pruning; stale storage may accumulate; localStorage fallback keys not cleaned across versions. | Add size cap/prune old keys; monitor quota. |
| CP-06 | P3 | confirmed | 20 s browser fetch timeout with no client retry/backoff for GitHub Pages failures; Cloudflare cache helps only for 8 files. | Consider one bounded retry with backoff; explicit error state in UI (Step 5). |
| CP-07 | P2 | missing evidence | No production field performance data; all numbers here/Step 5 are synthetic/local lab. | Collect field metrics with consent; run hosted WebKit/physical device tests. |
| CP-08 | P3 | pass | Cache keys include content hash/epoch/version; manifest-verified content cache and SW shell-only design are sound; no unbounded hot-path memory found; worker quotas bounded in code. | Preserve; re-test after Vault 5 modules (PR #90 adds transition page). |

## 7. Deferred performance tests

- Browser lab (Step 5, `PERFORMANCE_BASELINE.json`): request counts, transfer bytes (local unminified,
  not CDN), DOMContentLoaded/load, time-to-first-render, memory after load, interaction latency for key
  tools (trade grading, calculator inputs, tabs), across widths and states; local static server only.
- Production field: CDN-cached vs cold, 3G/4G throttling, real mobile devices, WebKit/Safari, CrUX/RUM
  LCP/INP/CLS; not available here.
- Long-session browser memory (repeated add/undo, tab switches, league reload) in Chromium; synthetic.
- Load/abuse test of `vault-public-data` Worker for streaming 2.5 MB files within free CPU/request limits
  (Cloudflare local Miniflare or staging; not run here).
- Hosted Actions runtime/billing measurement and runner memory headroom (INF-02/INF-09).
