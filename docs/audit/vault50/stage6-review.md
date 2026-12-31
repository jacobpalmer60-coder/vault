# Vault 5.0 Stage 6A–6D independent review and realistic Shapley benchmark

Generated: 2026-12-31T20:27:15.326Z · HEAD `40750053f2af030c5127379d20c0256e5b9d57d0` · branch `freebuff/bf10c33fb34da02ba28b54ce` · Node v24.22.1

Method: independent fixtures and hand/permutation references, not only existing Stage 6 checks. Asset stamps checked against committed HEAD objects. Dated receipt digests independently recomputed. Realistic Shapley scenarios use `Vault.bestSlotAssignment` on populated real-player rosters with per-team subset caching; each timed run uses a fresh evaluator.

## Summary

- Checks: **15** · passed **15** · failed **0**
- Confirmed defects: **0**
- Observations/risks: **0**
- Benchmark fixtures: **2** · rows: **10**

## Confirmed defects

None.
## Observations (not failed assertions)

None.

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
  "head": "40750053f2af030c5127379d20c0256e5b9d57d0",
  "pages": 24,
  "refs": 226,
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
  "unprojectedPpgKnown": false,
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
| 9 | exact | 512 | 154 | 29.769 (21.519–41.461) | 1.75 | exact | 512 | 18.424 | 0.000e+0 | 74 | 0.000 / 0.000 / 0.342 | 3.553e-15 | 5.929e-12 |
| 10 | exact | 1024 | 158 | 22.994 (17.970–28.425) | 2.92 | exact | 1024 | 68.035 | 0.000e+0 | 92 | 0.000 / 0.000 / 0.356 | 1.066e-14 | — |
| 11 | exact | 2048 | 164 | 66.612 (51.382–113.881) | -0.56 | exact | 2048 | 41.840 | 0.000e+0 | 112 | 0.000 / 0.000 / 0.368 | 2.132e-14 | — |
| 12 | exact | 4096 | 300 | 74.108 (56.453–84.617) | -1.38 | exact | 4096 | 103.857 | 0.000e+0 | 134 | 0.000 / 0.000 / 0.380 | 8.438e-15 | — |
| 13 | exact | 8192 | 305 | 194.374 (177.722–621.198) | 16.08 | balanced-order approximation | 158 | 26.635 | 3.879e-1 | 158 | 0.000 / 0.000 / 0.388 | 4.929e-14 | — |

At n=13 the default is balanced-order approximation; it uses 158 scenarios versus 8192 for exactLimit 14. Default approximation error vs exact is head 0, median 0, points 0.3879418040293512.

Dummy-trade checks: n=9: dummy share {"head":0,"median":0,"points":0}, max real share diff 3.730e-14; n=12: dummy share {"head":0,"median":0,"points":0}, max real share diff 4.743e-13.

### 12-team 1QB PPR populated fixture (`oneqb12_sf`)

- League: Synthetic 12-team 1QB fixture · 12 teams × 25 players = 300 players · 9 legal starters (QB, RB, RB, WR, WR, WR, TE, FLEX, FLEX)
- Source: synthetic populated 12-team rosters and 13 bilateral swaps involving the target team using real player metadata and projections from data/projections.json/data/sleeper-players.json
- Classification: synthetic fixture (real player metadata/projections, synthetic rosters and trades)
- Target game: team 0 vs opponent 1; median vs full league.
- Trades used: 13 disjoint player swaps (9–13 prefixes); first trade id synthetic-12-01; last trade id synthetic-12-13.
- Note: Fully synthetic populated 12-team fixture using real Sleeper player metadata/projections; trades are synthetic bilateral swaps, not real transactions.

| n | Exact method | Exact calls | Exact solves | Exact median ms (min–max) | Exact heap Δ MiB | Default method | Default calls | Default median ms | Default max abs err vs exact | Approx calls | Approx max abs err (head/median/points) | Exact permutation max diff | Independent orders diff (n=9) |
|---:|---|---:|---:|---|---:|---|---:|---:|---|---:|---|---|---|
| 9 | exact | 512 | 532 | 45.484 (40.437–53.007) | -14.70 | exact | 512 | 19.750 | 0.000e+0 | 74 | 0.114 / 0.000 / 0.162 | 4.441e-16 | 2.302e-12 |
| 10 | exact | 1024 | 1045 | 93.039 (38.254–168.686) | -1.58 | exact | 1024 | 49.337 | 0.000e+0 | 92 | 0.119 / 0.000 / 0.113 | 1.110e-15 | — |
| 11 | exact | 2048 | 2070 | 161.182 (137.727–180.115) | -2.84 | exact | 2048 | 141.742 | 0.000e+0 | 112 | 0.104 / 0.000 / 0.147 | 1.332e-15 | — |
| 12 | exact | 4096 | 4120 | 362.595 (325.294–460.947) | -4.92 | exact | 4096 | 261.018 | 0.000e+0 | 134 | 0.119 / 0.000 / 0.221 | 1.332e-15 | — |
| 13 | exact | 8192 | 8218 | 716.208 (390.707–1104.912) | -8.93 | balanced-order approximation | 158 | 5.250 | 1.981e-1 | 158 | 0.130 / 0.000 / 0.198 | 1.776e-15 | — |

At n=13 the default is balanced-order approximation; it uses 158 scenarios versus 8192 for exactLimit 14. Default approximation error vs exact is head 0.12952325452325464, median 0, points 0.19811602564103237.

Dummy-trade checks: n=9: dummy share {"head":0,"median":0,"points":0}, max real share diff 1.110e-15; n=12: dummy share {"head":0,"median":0,"points":0}, max real share diff 1.199e-14.

## Limitations

- Fixture-based review, not proof for every input, league or production workload.
- Gold 10-team fixture uses checked-in Gold team names, roster IDs and 13 real two-sided player trades, but actual Gold week-by-week rosters are not checked in; baseline rosters are populated synthetic rosters built from real Sleeper players and 2026 projections. It is not a replay of actual Gold weekly matchups.
- 12-team fixture is fully synthetic (real player metadata/projections, synthetic rosters and trades).
- Scenario callbacks use per-team local subset caching; runtime is local Node wall time, not CDN/field performance. Heap deltas are coarse process.memoryUsage measurements without forced GC.
- Asset stamps were checked against the current working-tree pages and asset bytes after the final stamp pass; the release commit must retain these stamps.
- Independent order enumeration was run at n=9 (362,880 orders); larger n used exact Shapley implementation consistency, reconciliation, permutation and dummy-trade checks rather than full order enumeration.
- Expected values for player/roster/draft/manager engines use independent fixtures; production lineup scoring is used as a component of the realistic Shapley scenario callback.
