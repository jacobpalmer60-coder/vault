# Vault free-tier cloud operations

As of 2026-12-08, the owner confirmed Workers Free is active, with no payment method. No paid products are needed or enabled by this rollout. Do not upgrade the account or attach a payment method to expand capacity.

## Architecture

- GitHub Pages remains the website; GitHub Actions remains the historical crawler and data publication pipeline. Existing local SQLite, research archives, and valuation formulas are unchanged.
- `vault-roster-audit` is the existing independent integration; do not delete it.
- `vault-calculator-research`: deployed public write-only endpoint with opt-in consent, Turnstile validation, bounded local retry queue, private D1 storage, deletion receipts, and expanded decision snapshots. Public origin: https://vault-calculator-research.jacob-palmer60.workers.dev . No public reads.
- `vault-public-data`: deployed public read-only allowlisted GitHub research feed proxy. Ten-minute data-center-local cache; up to 24-hour cached fallback if upstream fails and the entry remains available. Browser tries GitHub directly if edge fails or reports stale. Cached data is used only for descriptive research, never as a substitute for fresh roster or official live valuation inputs.
- `vault-research-matcher`: deployed private scheduled Worker, workers.dev disabled, one queued evaluation per 15-minute invocation, up to four bounded Sleeper transaction legs and three attempts. No new full league crawler. At most 96 records/384 Sleeper calls in a normal 24-hour day; existing quota/CPU limits can lower throughput. Uses exact two-sided received asset keys, league, roster IDs, and a completion timestamp within seven days. A non-match is not rejection or proof no trade occurred; checked legs are stored. Multiple exact completions are ambiguous. An evaluation deletion removes its matching record too. No win/PPG effect inferred from matching alone.
- Cloudflare Web Analytics site registered; shared nav and landing page load the beacon on clean URLs only, excluding query/hash pages and sensitive referrers; browser privacy signals and the local analytics-off preference are respected. No calculator inputs sent to analytics. Optional research consent is separate. This deliberately undercounts some visits.
- D1 database `vault-calculator-research` has research ingestion, bounded match queue, audit views. The existing 250 MB payload/100k record guard remains. Other overhead and provider quotas can stop writes sooner. No R2, paid Worker, new account system, or public research data export.

## Where features live

- Trade Calculator: optional research sharing and deletion controls.
- Trade Search: recent individual published Sleeper archive search by asset(s), QB format, team count; historical monthly player aggregate search by name/year. Individual raw records from every historical release are NOT indexed. Published aggregates have their own coverage dates.
- Player Market: latest fully elapsed calendar-month activity, prior-month change when adjacent data exist, headliner share, historical premium, source freshness.
- Managers: trade ownership/paired weekly outcome evidence; missing/ended windows and pick exclusions stay explicit. Existing joint manager win allocation is separate. No fabricated later-season outcomes.
- Data Status: Health Center, service status and published-feed timestamps, links to authenticated owner Cloudflare and GitHub dashboards, site analytics preference. Private quota and research records are not exposed to visitors.

## Owner-only research audit

Use the Cloudflare dashboard's D1 console (no visitor sign-in). Run bounded queries as needed, not every page view:

```sql
SELECT records, bytes FROM capacity;
SELECT * FROM research_match_summary;
SELECT engine, price_model, mode, COUNT(*) AS sides,
 SUM(CASE WHEN score IS NOT NULL THEN 1 ELSE 0 END) AS scored,
 SUM(decision_inputs_present) AS replay_inputs_present,
 SUM(CASE WHEN price_only_direction IS NOT NULL
     AND strategic_direction IS NOT NULL
     AND price_only_direction != strategic_direction THEN 1 ELSE 0 END) AS disagreements
FROM research_comparison
WHERE received_at >= (unixepoch()-7*86400)*1000
GROUP BY engine, price_model, mode;
```

The optional offline script `node scripts/calculator-research-audit.cjs <private-evaluations.jsonl> [--core candidate-vault-core.js] [--completed private-sleeper-transactions.jsonl]` compares saved decisions with a candidate core against frozen decision inputs. It supports exact package linkage against completed transaction exports containing league_id, transaction_id, adds, roster_ids, draft_picks, status, type and status_updated. It reports aggregate disagreements and coverage, not proof of superior accuracy. Keep private input files outside the public repository. The current audit snapshot saves strategic decision context, displayed grades, price model and market update; it is not a frozen copy of every projection/price feed. No model is promoted automatically. Outcome-calibrated holdouts still require sufficient verified observations and existing historical research.

## Constraints and shutdown

Workers, D1 and analytics share the account's relevant free limits. Keep browser calculations and GitHub direct reads independent of optional cloud services. If limits are reached, collection can pause, cached data may be unavailable, and scheduled matching may fall behind. Do not enable paid upgrades. Disable ingestion by setting COLLECTION_ENABLED=false on the dedicated research Worker (preserve Turnstile and deletion route); disable the matcher by removing only its cron schedule or setting MATCHING_ENABLED=false. Public read-only cache can be removed independently without changing the crawler or valuations.

Automated private GitHub exports, erasure propagation across archived copies, a full raw multi-million-trade index, and full deterministic historical replay are not implemented. Do not publish private evaluation data or purge D1 without a deletion-aware backup design.

Deployment API acknowledgements were received; the owner's request to avoid repeated live testing was honored. Browser behavior and first live research/matching records are not independently verified by this rollout.
