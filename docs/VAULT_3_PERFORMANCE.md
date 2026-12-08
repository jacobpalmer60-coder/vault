# Vault 3.0 performance foundation

The December 8 rollout preserves the valuation formulas, encrypted collection
pipeline, and existing free Cloudflare infrastructure.

- Start league and pricing requests in parallel. Reuse overlapping reads and
  per-page sheet promises. Public mutable data uses browser HTTP revalidation;
  active roster/pick ownership requests remain fresh. Sleeper's large player
  metadata fallback can be cached for one day. Failed optional reads can retry.
- Roster section expansion and asset selection avoid unnecessary grade and
  header work. Paired renders batch the trade recomputation. Per-analysis
  strategic results are memoized. Local scenario persistence is deferred.
- Optional lineup and what-if panels load on opening. The what-if computation
  uses a dedicated browser Worker with the same lineup optimizer; newer
  requests cancel the previous worker, and unsupported/error cases fall back
  locally. Official grading remains synchronous; no alternate grade model.
- The calculator supports 50 in-memory undo/redo states, local per-league
  offer resume (30 days), and an explicit fresh-data refresh. Saved assets
  are checked against current rosters. Shared links are not automatically
  replaced with a saved workspace. Ctrl/Cmd-Z and Ctrl/Cmd-Shift-Z/Y work
  outside text controls.
- Workspace directory (Alt-K) also searches known league teams, KTC player
  names and pick-year/round shortcuts. It does not search every individual
  historical transaction.
- Device performance metrics on Data status record bounded local samples
  (up to 60 per metric), median/p95, and a clear control. No identifiers
  or network telemetry are sent by this feature.
- The existing public market-history job fingerprints all relevant raw
  archives, pricing sheets, builder dependencies and output. Identical
  inputs/output skip the heavy player-history build. Historical lookup
  also invalidates when its builder changes. Changes still trigger a
  full player-history rebuild, not a per-player incremental update.

Pending: complete content-addressed public data manifest, cross-page parsed
league session/IndexedDB, SPA navigation, moving the main grading/Coach
pipeline to a Worker with verified parity, incremental per-transaction
research aggregation, full transaction search, measured performance baselines.
Existing automatic repository checks may run on pushes. No additional manual
live test or performance benchmark was initiated. No new cloud resources,
paid plan, or crawler interruption.
## December 8 application and research completion pass

A public research manifest records Git blob content identities for historical
lookup files, future comparable samples and aggregate team outcomes. The
browser revalidates the manifest and reuses up to eight verified public research
responses across pages. Cache misses retain edge-first delivery, and mismatches
fall back to normal delivery. Current grade prices, league ownership, submissions
and private identifiers are not cached by this path. Cache identity is not a
cryptographic authenticity claim. The offline shell presents only clearly stale
selected public summaries, never live grading. Clearing device research does not
delete saved trades. App updates require user action.

Historical search compares archive seasons separately, and a full raw transaction
search is available as an owner-local script, not a public unbounded download.
Existing ownership attribution remains in place. Long historical builders show
phase, throughput and ETA. Existing unchanged-season/sample guards remain; this
is not full per-transaction incremental recomputation. Main grade/Coach worker
parity, true SPA routing and measured speedups remain unverified. Active league
inputs retain their fresh-read policy.
