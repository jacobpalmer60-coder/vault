# Vault 5.0 Stage 6A–6D independent review and realistic Shapley benchmark

Generated: 2026-12-31T06:32:38.712Z · HEAD `424290b8434deafaf951dc23ee44b7b211cb84be` · branch `freebuff/a0e9064de147fab3ad3f4292` · Node v24.22.1

Method: independent fixtures and hand/permutation references, not only existing Stage 6 checks. Asset stamps checked against committed HEAD objects. Dated receipt digests independently recomputed. Realistic Shapley scenarios use `Vault.bestSlotAssignment` on populated real-player rosters with per-team subset caching; each timed run uses a fresh evaluator.

## Summary

- Checks: **15** · passed **15** · failed **0**
- Confirmed defects: **0**
- Observations/risks: **1**
- Benchmark fixtures: **2** · rows: **10**

## Confirmed defects

None.
## Observations (not failed assertions)

- **roster-plan-projected-ppg-observation** (low, observation, `roster-plan.js:78`): RosterPlan.analyze exposes the stored finite projectedPpg for a projected:false player, while role/lineup/value calculations correctly exclude that player. Fixture player p2 has projected:false, stored ppg 99, role=no-projection, starts=0, exposed projectedPpg=99. No direct production consumer of projectedPpg without a projected filter was found in the repository.

## Checks

### PASS · strict contract conversions reject non-numeric/unknown inputs and preserve known zero

```json
{
  "badInputsRejected": 19,
  "knownZeroPreserved": true,
  "decimalStringsAccepted": true
}
```

### PASS · strict date, timestamp, identifier and key contracts

```json
{
  "validIso": true,
  "timestampSafe": true,
  "keysRejected": 8,
  "frozen": true
}
```

### PASS · field-specific grade/todayGrade/fairnessBucket unknown and known-zero behavior

```json
{
  "fairnessCases": 19,
  "todayRejected": 12,
  "priceWordUnknown": true,
  "unpricedFieldsNull": 7,
  "partialFieldsNull": 4,
  "pricedFinite": true
}
```

### PASS · comparables digest guard is present and keep dated receipt separate from refreshed files

```json
{
  "currentDigests": [
    "b9d558ee7c79edd1",
    "ca2c51c76f6bdef1",
    "9bb228559b838bc6"
  ],
  "receiptDigests": [
    "5afb48442d3df5a7",
    "65b4a0728d1c64b9",
    "7bc10bdd63167a0f"
  ],
  "matches": false,
  "guardRunsRecount": false,
  "guardBlockHasAllFourH90Closes": true,
  "existingCheckExit": 0,
  "note": "Comparables have refreshed since receipt; guard correctly skips count equality and existing check still passes."
}
```

### PASS · historical-research source digest manifest is current and gated

```json
{
  "sources": 34,
  "mismatches": 0
}
```

### PASS · unique identity: duplicate rows cannot fill two slots, including cross-slot and id/pid cases

```json
{
  "wrDuplicate": 10,
  "higherWins": 12,
  "tieEarliest": 0,
  "crossId": 9,
  "distinctTotal": 18,
  "unknownIdentityRowsStart": 2
}
```

### PASS · unique identity: lineupMarginal removes all rows with the target id

```json
{
  "singleIdBase": 10,
  "singleIdMarginal": 10,
  "withOtherBase": 18,
  "withOtherWithout": 8,
  "withOtherMarginal": 10
}
```

### PASS · draft outcome top-level denominators use matched covered/start/point rows

```json
{
  "normalRate": 33.333333333333336,
  "zeroStartRate": 20,
  "zeroStartPPS": 5,
  "missingCoverageRate": 20,
  "missingStartRate": null
}
```

### PASS · draft outcome round-level rates apply the same coverage/start validity rules as top level

```json
{
  "mixedMissingStartRound": {
    "round": 1,
    "rows": 2,
    "coveredWeeks": 20,
    "starts": 5,
    "rowsMissingCoverage": 0,
    "rowsMissingStarts": 1,
    "starterRatePct": null
  },
  "negativeCoveredRound": {
    "round": 2,
    "rows": 2,
    "coveredWeeks": 10,
    "starts": 6,
    "rowsMissingCoverage": 1,
    "rowsMissingStarts": 0,
    "starterRatePct": 20
  }
}
```

### PASS · confirmed draft round defect is absent

```json
{
  "roundCounts": 1
}
```

### PASS · allocation rejects missing/non-finite scenario outcomes and invalid n

```json
{
  "invalidScenarioReturnsNull": true,
  "invalidNReturnsNull": true,
  "exactLimitCappedAt14": "balanced-order approximation"
}
```

### PASS · closed-form symmetry: equal contributors and dummy trade have exact shares

```json
{
  "symmetric9": 0.3333333333333333,
  "dummyShare": 0,
  "symmetric12": 0.08333333333333333
}
```

### PASS · all current page asset and worker stamps match current asset bytes

```json
{
  "workingTree": true,
  "head": "424290b8434deafaf951dc23ee44b7b211cb84be",
  "pages": 24,
  "refs": 224,
  "workerRefs": 2,
  "mismatches": 0,
  "missing": 0,
  "existingSiteAssetsExit": 0
}
```

### PASS · unknown-value handling: explicit absence is excluded from lineup/value math, known zero stays zero

```json
{
  "unpricedPlayers": 1,
  "unprojectedRole": "no-projection",
  "unprojectedPpgKnown": true,
  "zeroPpg": 0,
  "evidenceProjectedNull": null,
  "pairUnknownLineupNull": true
}
```

### PASS · priceAudit withholds unknown price reads instead of coercing missing values to zero

```json
{
  "knownPriced": true,
  "missingPriced": false,
  "missingA": 1,
  "knownZeroWithheld": true,
  "missingSignedPct": null
}
```

## Realistic populated-league Shapley benchmark

Allocations are in win-equivalent units for `head`, `median` and target-team `points`. `default` uses the production default exactLimit (exact through 12; 13 uses labeled balanced-order approximation). `exact` uses explicit exactLimit 14 (up to 8,192 scenarios at n=13). `approx` uses explicit exactLimit 8. Each run creates a fresh evaluator and fresh allocator cache; median of five cold runs. Heap delta is coarse `process.memoryUsage().heapUsed` change without forced GC.

### 10-team Superflex/TE+ Gold-format league (populated baseline rosters) (`gold10_sf`)

- League: The League of Gold · 10 teams × 30 players = 300 players · 11 legal starters (QB, RB, RB, WR, WR, WR, TE, FLEX, FLEX, FLEX, SUPER_FLEX)
- Source: data/market-history/dynasty-intelligence-gold.json (team names, roster IDs, 13 real Gold 2026 two-sided player trades; player components only) + data/projections.json/data/sleeper-players.json (real player metadata and projections)
- Classification: checked-in real league identifiers/trades on synthetic populated baseline rosters; actual week-by-week Gold rosters are not checked in
- Target game: team 1 vs opponent 10; median vs full league.
- Trades used: 13 disjoint player swaps (9–13 prefixes); first trade id 1327100247960215552; last trade id 1430027146935406592.
- Note: Gold league names, roster IDs and 13 real two-sided player trades come from checked-in dynasty-intelligence-gold.json. Actual Gold season rosters/weekly lineups are not checked in; baseline rosters are populated synthetic rosters using real Sleeper players and projections.

| n | Exact method | Exact calls | Exact solves | Exact median ms (min–max) | Exact heap Δ MiB | Default method | Default calls | Default median ms | Default max abs err vs exact | Approx calls | Approx max abs err (head/median/points) | Exact permutation max diff | Independent orders diff (n=9) |
|---:|---|---:|---:|---|---:|---|---:|---:|---|---:|---|---|---|
| 9 | exact | 512 | 154 | 18.642 (15.883–39.363) | 1.76 | exact | 512 | 24.602 | 0.000e+0 | 74 | 0.000 / 0.000 / 0.280 | 1.776e-15 | 6.995e-12 |
| 10 | exact | 1024 | 158 | 23.731 (21.166–33.036) | 2.81 | exact | 1024 | 26.163 | 0.000e+0 | 92 | 0.000 / 0.000 / 0.294 | 4.885e-15 | — |
| 11 | exact | 2048 | 164 | 43.490 (29.125–60.043) | -0.28 | exact | 2048 | 26.572 | 0.000e+0 | 112 | 0.000 / 0.000 / 0.306 | 1.243e-14 | — |
| 12 | exact | 4096 | 300 | 61.965 (59.201–79.387) | -1.38 | exact | 4096 | 79.600 | 0.000e+0 | 134 | 0.000 / 0.000 / 0.351 | 2.309e-14 | — |
| 13 | exact | 8192 | 305 | 132.058 (123.442–139.989) | 15.81 | balanced-order approximation | 158 | 8.467 | 3.596e-1 | 158 | 0.000 / 0.000 / 0.360 | 5.684e-14 | — |

At n=13 the default is balanced-order approximation; it uses 158 scenarios versus 8192 for exactLimit 14. Default approximation error vs exact is head 0, median 0, points 0.3595708333333354.

Dummy-trade checks: n=9: dummy share {"head":0,"median":0,"points":0}, max real share diff 7.994e-14; n=12: dummy share {"head":0,"median":0,"points":0}, max real share diff 1.381e-13.

### 12-team 1QB PPR populated fixture (`oneqb12_sf`)

- League: Synthetic 12-team 1QB fixture · 12 teams × 25 players = 300 players · 9 legal starters (QB, RB, RB, WR, WR, WR, TE, FLEX, FLEX)
- Source: synthetic populated 12-team rosters and 13 bilateral swaps involving the target team using real player metadata and projections from data/projections.json/data/sleeper-players.json
- Classification: synthetic fixture (real player metadata/projections, synthetic rosters and trades)
- Target game: team 0 vs opponent 1; median vs full league.
- Trades used: 13 disjoint player swaps (9–13 prefixes); first trade id synthetic-12-01; last trade id synthetic-12-13.
- Note: Fully synthetic populated 12-team fixture using real Sleeper player metadata/projections; trades are synthetic bilateral swaps, not real transactions.

| n | Exact method | Exact calls | Exact solves | Exact median ms (min–max) | Exact heap Δ MiB | Default method | Default calls | Default median ms | Default max abs err vs exact | Approx calls | Approx max abs err (head/median/points) | Exact permutation max diff | Independent orders diff (n=9) |
|---:|---|---:|---:|---|---:|---|---:|---:|---|---:|---|---|---|
| 9 | exact | 512 | 532 | 23.393 (17.530–48.694) | 15.21 | exact | 512 | 22.992 | 0.000e+0 | 74 | 0.122 / 0.000 / 0.162 | 2.220e-16 | 2.939e-12 |
| 10 | exact | 1024 | 1045 | 39.875 (35.549–44.846) | -1.64 | exact | 1024 | 38.707 | 0.000e+0 | 92 | 0.133 / 0.000 / 0.122 | 2.220e-15 | — |
| 11 | exact | 2048 | 2070 | 92.069 (80.698–97.673) | -2.77 | exact | 2048 | 81.564 | 0.000e+0 | 112 | 0.111 / 0.000 / 0.147 | 1.776e-15 | — |
| 12 | exact | 4096 | 4120 | 175.280 (171.032–213.001) | -4.89 | exact | 4096 | 161.974 | 0.000e+0 | 134 | 0.120 / 0.000 / 0.209 | 7.105e-15 | — |
| 13 | exact | 8192 | 8218 | 383.412 (335.375–408.821) | -8.90 | balanced-order approximation | 158 | 5.859 | 1.990e-1 | 158 | 0.132 / 0.000 / 0.199 | 6.661e-15 | — |

At n=13 the default is balanced-order approximation; it uses 158 scenarios versus 8192 for exactLimit 14. Default approximation error vs exact is head 0.13168775668775676, median 0, points 0.19896833333333275.

Dummy-trade checks: n=9: dummy share {"head":0,"median":0,"points":0}, max real share diff 1.332e-15; n=12: dummy share {"head":0,"median":0,"points":0}, max real share diff 2.398e-14.

## Limitations

- Fixture-based review, not proof for every input, league or production workload.
- Gold 10-team fixture uses checked-in Gold team names, roster IDs and 13 real two-sided player trades, but actual Gold week-by-week rosters are not checked in; baseline rosters are populated synthetic rosters built from real Sleeper players and 2026 projections. It is not a replay of actual Gold weekly matchups.
- 12-team fixture is fully synthetic (real player metadata/projections, synthetic rosters and trades).
- Scenario callbacks use per-team local subset caching; runtime is local Node wall time, not CDN/field performance. Heap deltas are coarse process.memoryUsage measurements without forced GC.
- Asset stamps were checked against the current working-tree pages and asset bytes after the final stamp pass; the release commit must retain these stamps.
- Independent order enumeration was run at n=9 (362,880 orders); larger n used exact Shapley implementation consistency, reconciliation, permutation and dummy-trade checks rather than full order enumeration.
- Expected values for player/roster/draft/manager engines use independent fixtures; production lineup scoring is used as a component of the realistic Shapley scenario callback.
