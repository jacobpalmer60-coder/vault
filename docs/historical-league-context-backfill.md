# Historical league context backfill (staged)
The public market archive is not the private league dataset. The existing scheduled collector targets the current season. Its known count is neither coverage of 7.4M trades nor proof of successful historical roster replay.

The opt-in historical collector selects a completed season, joins archive league hashes to the private crawler ID cache, and prioritizes league-seasons by number of uncovered archived trades. It reads end-of-season rosters, full transaction and matchup weeks 1–18, traded picks, users, drafts and draft picks, and brackets using the existing sequential rate-limited collector. It requires all archived trade transaction IDs to be present before marking a league collected. State tracks fingerprints of exact archive trade ID sets, not merely league hashes. No raw IDs or team data are added to public reports. Payloads use existing encryption; historical files are distinguished by historical season in their cycle and top-level season.

The public aggregate receipt distinguishes archive trades, matched collected trades, pending resolvable trades and unresolved IDs. A collected trade is **not** yet a verified usable trade grade; decryption/merge, pre-trade roster and draft ownership replay, point-in-time prices/projections, and competitiveness must be audited separately.

Before activating scheduled backfill:
1. Run node scripts/check-historical-league-context.js and node scripts/check-unified-sleeper.js; extend mock fixtures for strict mode.
2. Verify private research-computer merger accepts a historical payload and does not overwrite newer snapshots, and acknowledges receipt.
3. Test a bounded real historical pull and inspect aggregate receipts, replay and cost; missing endpoints and failed/ambiguous joins must remain pending.
4. Allocate a regular part of the shared request budget to historical seasons without starving current deltas. Do not raise the existing rate cap or publish raw private context.
5. Publish full coverage counts per season: archived / collected / decrypted / replayed / completely priced / projection-backed / usable for timeline. If a cache ID is missing, recover only via authorized discovery and report unresolved coverage.

This branch does not enable the new collector on main or start any live backfill. The current-phase behavior stays unchanged when no historical season is selected.
