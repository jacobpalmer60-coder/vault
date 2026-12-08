# Historical registry and archive lookup

## Free-only architecture

GitHub's unified Sleeper ingestion remains the only bulk collector. It already
owns the encrypted reconciliation plan, raw-ID resolution, endpoint checkpoint,
retry/cooldown, and release publication. Cloudflare is a **private, incremental
mirror and archive catalog**, not a second source of truth for completeness.

The new D1 database `vault-historical-registry` and Worker
`vault-historical-registry` are separate from calculator research. The Worker
accepts only GitHub OIDC tokens signed by GitHub's issuer, with the fixed
audience, repository ID, main branch, and unified ingestion workflow claims.
No permanent Cloudflare API token or user accounts are required. All endpoints
require that authentication. No raw league IDs, original league hashes, roster
data, manager identities, or encryption keys are sent to the registry. League
and plan keys use domain-separated HMACs of the existing private identifiers.
Archive filenames are already public release metadata.

## Collection and synchronization

- The existing crawler continues to execute its own validated missing-endpoint
  plan. Its checkpoint, partial endpoint responses and successful encrypted
  release upload are authoritative. Registry failure never marks work complete
  or causes new Sleeper requests.
- After publication and checkpoint save, the workflow mirrors coverage counts,
  new exact archive links and a rotating portion of plan records. The mirror
  stores requested field masks, transaction and matchup week masks, state,
  retries and provenance. "Collected" means requested responses collected,
  not verified reconstruction or manager reliability. "Planned" does not
  establish that a raw ID is available or a task is otherwise eligible.
- Exact archive links are attached only when a before/after checkpoint
  comparison and successful release upload establish that association.
  Earlier records may have only season-level archive pointers. Unsent links
  are retained in an independent opaque metadata cache; a lost Actions cache
  can lose those pending associations, not the underlying encrypted evidence.
- Primary keys deduplicate plan/season/league and archive asset records.
  A cursor rotates through the existing repair plan, at most 400 backfill rows
  per run. At most 1,000 newly linked rows are sent per run; excess waits.
  Publication sync is optional, bounded to five minutes, and continues on
  error. It does not replace the existing crawler or repair checkpoints.
- D1 reserves at most 15,000 input rows per UTC day and 2,500 per workflow run.
  Indexes, budget bookkeeping and statements consume additional actual D1
  operations; this is a conservative input cap, not an exact billing meter.
  Provider Free limits remain authoritative, and a quota or CPU failure
  pauses the optional mirror instead of upgrading a service.
- The existing crawler reserves five calls/minute for the separate bounded
  calculator matcher: bulk ceiling 795/minute, or 395/minute during cooldown.
  This covers these scheduled services, not arbitrary public/browser requests.
  No new Sleeper collector or independent bulk schedule is added.
- Pending endpoint checkpoint first, then partial repair before full pulls;
  within that class prioritize evidence recovered per estimated request.
  Full-pull cost estimate is provisional, especially where draft counts vary.
  The D1 repair candidates view is an owner planning aid, not a remote queue
  overriding the live collector. Cloud-only lease scheduling is not enabled.

## Archive inventory and search

The catalog was initially seeded on 2026-12-08 from 768 listed GitHub release
assets (16,770,035,151 bytes), plus the published 2024/2025 recovery counts.
It indexes metadata only, not the contents. Subsequent successful workflow
sync refreshes the release catalog once per UTC day when capacity is available.
Older removed/replaced assets are marked inactive only after a complete
manifest was acknowledged; the raw archives are not removed. If inventory
exceeds the manifest cap or too many assets have disappeared, owner
reconciliation is required.

The market-history workflow and initial lookup build generate public
`data/market-history/archive-lookup/YYYY.json` from existing trade archives
for 2024 onward. These are rebuildable derivatives, with exact per-asset,
per-QB-format counts of valid archived trades and at most eight recent
examples for each asset/format (fewer if needed to stay under 8 MiB/season).
No league hashes, transaction IDs, or manager details appear in them. Invalid
rows and missing formats are counted as omissions. Samples are not exhaustive
package/pair searches, and no historical prices are fabricated. Source digest
and date coverage are published; unchanged input is not rebuilt. The existing
public-data Worker caches these fixed year routes with direct GitHub fallback.
Trade Search exposes the new historical examples section. The initial
production build must complete before its data is available.

## Historical counterparty intelligence

The existing weekly lookup builder now also ranks assets by observed trade
count per season and indexes the top 160. Within that fixed universe, it
counts each distinct valid archived transaction once per unordered pair of
distinct assets on opposite sides, separately for 1QB and Superflex.
Straight swaps are a separate subset requiring exactly one asset on each side.
Picks are year-and-round buckets, not unique draft slots. Multi-asset packages
can contribute to multiple pair totals. Counts are not price or outcome
estimates. Zero means no observed pair only when both distinct assets are
in the tracked universe; an untracked asset is explicitly unavailable.

The compact pair table is embedded in the existing year-specific public
lookup. Its maximum universe is 12,720 distinct pairs per season; the existing
8 MiB publication cap and atomic last-good behavior remain. No additional
Cloudflare routes, database writes, schedules or Sleeper requests are needed.
The builder's content fingerprint invalidates earlier outputs. The next
successful existing Market history job publishes the expanded data; older
files continue to support single-asset counts and samples. Trade Search
shows exact pair counts, straight swaps and up to ten common counterparties.
Pair examples are filtered from the original bounded asset sample and are
explicitly incomplete, including when there are zero sampled examples.

No manual live test or bulk historical job was initiated. Published
coverage and actual runtime remain to be established on the normal build.

## Historical package evidence

The same season lookup now also contains a bounded `packages` object.
Every valid archived transaction increments exactly one unordered package
structure count for its QB format. Each side is classified as 1, 2, 3, or
4+ assets, and player-only, pick-only, or mixed. This is a structural cohort,
not an exact asset, price, league-size, roster-state or timeline match.
`formatTotals` supplies the denominator for that format.

For each top-160 tracked asset, solo-asset sends are separately grouped by
the return-side structure. These counts refer to trade sides (not unique
managers or acceptance attempts), and picks are year/round buckets.
The calculator's optional Historical package evidence disclosure loads only
when opened, uses the selected trade's package composition and QB format,
and permits a season selection. It requests only a fixed public archive year,
not the current trade, league, roster or manager identifiers. It cancels
stale displays when the selected offer changes and handles old or unavailable
data without changing the grade. The panel shows source coverage and labels
stale data. The new aggregates are rebuilt only for changed source archives
or a changed builder, on the existing schedule; no new collection or
Cloudflare resources are required.

The first successful scheduled build must publish the data before the panel
can populate. Exact complete package matches, historically matched trade-day
prices, observed wins/PPG and value outcomes, Coach ranking changes and
continuous model audits are not implemented by this change. They require
separate versioned evidence and appropriate comparable-cohort validation.
No inference of success or probability of acceptance is made from frequency.

## Comparable packages, historical prices and outcome audit

The weekly Market history job now also publishes
`data/market-history/comparables/YYYY.json` under a separate 4 MiB
per-season cap. The existing public-data Worker serves fixed
`comparable-YYYY` routes and the browser retains direct GitHub fallback.

For each of the six QB/TE-premium formats the builder keeps at most 2,000
eligible completed trades by deterministic SHA-256 bottom-k sampling,
independent of subsequent price availability. Deals larger than 12 assets
on either side and invalid archive rows are counted as exclusions. Raw
transaction IDs, league identifiers, manager identities and rosters are
not published. Repricing an unchanged archive reuses the sampled assets
and dates instead of decompressing the raw trade archive again. A full
input fingerprint skips unchanged outputs; changing eligibility or sample
selection requires changing the explicit selector version.

Trade-day market evidence uses raw additive KTC prices known by the prior
calendar day, with a maximum seven-calendar-day lookback, unique normalized
offensive player names, and same-format, same-year mid-round pick prices
where available. Missing assets leave the package unpriced. These are not
historical official Vault grades, and the prior-day snapshot is not an
intraday quote. Pick slots and ownership are not identifiable from public
round/year buckets. Later market-value outcomes are measured at 90 and 365
days for fully priced player-only packages with mature and observed data.
A missing later observation is not a zero. The change in the price gap
and direction persistence are descriptive, not causal or predictive.

The calculator and Coach request the year feed on opening an optional
disclosure. They compare exact asset multisets (pick buckets), structural
matches and overlapping assets within the same QB/TE-premium format, with
individual examples and their prior prices. Exact matches are only within
the sample, not exhaustive archive results. League size and PPR appear on
examples but are not exact cohort filters. The Trade Lab audit shows sample
coverage, pricing completeness, horizon maturation and large descriptive
price-gap changes. Rates are withheld below 30 observed cases. Existing
held-out and prospective package research remains independent.

The first normal successful publication is required for numeric results.
Current production grading and Coach rankings are unchanged. This release
does not reconstruct wins, lineup PPG, actual roster state, actual drafted
rookie outcomes, or causal team impact from public transaction records.
Those require the existing private league evidence and verified historical
roster reconstruction; manager-specific completed-trade outcomes remain
separate in the existing league tools. No automatic model promotion or
additional Sleeper collection is initiated. No paid resource or manual
live-test cycle was added.

## Observed team performance and Coach evidence ordering

The private VaultValues repository now contains
`scripts/vault-trade-team-outcomes.cjs`, a read-only exporter from a
completed frozen league-history SQLite database and its matching integrated
roster index. It checks database completion and source fingerprints,
requires nonconflicting standings and two corroborating postdraft roster
anchors, and uses canonical unordered package structures. For each eligible
trade both teams must have complete equal pre/post windows of 2, 4, 6 or
8 regular-season weeks, skipping the potentially overlapping trade week.
Actual points, wins and ties are differenced from cumulative standings;
median games count when configured and ties receive half credit for win rate.
Longer windows may have little or no eligible regular-season coverage.

The exporter emits aggregate season/format/window/package rows only,
with a minimum of 100 trade sides and 30 distinct league-seasons per row.
No raw IDs, trade records or roster details appear in the report. Both
participant sides are pooled; overlapping trades and team histories can
be correlated. This is observed change, not causal trade benefit or a
directional estimate for a specific offer.

Run locally against the existing matching frozen databases using Node with
node:sqlite support; review the resulting aggregate JSON before publishing
only that file to `data/market-history/team-outcomes.json` in this repository.
The public-data Worker serves the fixed route and the browser validates
the minimum-size cohort schema. Calculator, Coach and Trade Lab display
the results on demand and report unpublished or unavailable evidence.
The private databases are not uploaded or exposed. No local job or
publication has been run remotely.

Discover offers also have an optional historical evidence order within the
already eligible shortlist. It preserves the existing review tier, uses
exact sampled bucket matches and counts of shared assets, requires at least
100 format sample trades plus 30 structural and five shared-asset matches
for a supported offer, and preserves original order for ties and sparse
evidence. It is not an acceptance or success ranking. Default Coach order,
prices and eligibility remain unchanged. Stale or unavailable evidence does
not alter the list.

The separate private `scripts/vault-coach-ranking-validation.cjs` evaluates
a fixed set of scoring-ranking challengers using strict-v1 judged completed
trades, early training outcomes and disjoint late held-out league keys.
A candidate needs at least 100 pairs and 50 league keys in each partition,
a positive held-out clustered interval and at least three percentage points
of improvement to qualify for prospective shadow evaluation only. It does
not evaluate unaccepted alternative offers or authorize automatic ranking
promotion. The actual gate result remains unknown until private input is run.

## Owner queries

Use the authenticated Cloudflare D1 console, not a browser-public endpoint:

```sql
SELECT season, generated, payload FROM coverage_seasons ORDER BY season;
SELECT * FROM archive_inventory ORDER BY kind, season;
SELECT * FROM registry_coverage ORDER BY season, state;
SELECT season, state, COUNT(*) AS tasks
FROM registry_repair_candidates
WHERE plan_tag = 'CURRENT_OPAQUE_PLAN_TAG'
GROUP BY season, state;
SELECT day, rows_reserved FROM write_budget ORDER BY day DESC LIMIT 7;
SELECT * FROM registry_cursor;
```

A coverage mirror can lag several runs or days, particularly during initial
backfill. Do not treat the number of mirrored rows as the full collection
census. Published cohort counts remain a separate source. Archive inventory
includes backups and derivatives and is not a measure of unique evidence.

## Release limitations

No new paid products, local database deletion, new accounts, full trade table
in D1, or direct Cloudflare bulk crawling. Existing running jobs are not
cancelled. Changes are committed to main and dedicated Workers deployed; the
first GitHub OIDC sync and historical lookup build must complete on their
normal production paths. No repeated live testing was initiated.
