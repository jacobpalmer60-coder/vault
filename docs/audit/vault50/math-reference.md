# Vault 5.0 independent mathematical reference checks

Generated: 2026-12-31T08:24:38.321Z · Node v24.22.1

Method: independent reference implementations, exhaustive legal-lineup enumeration and hand-derived arithmetic. Expected values do not call the production functions under test.

## Summary

- Checks: **33** · passed **33** · failed **0**
- player: 6/6 passed
- roster: 6/6 passed
- window: 3/3 passed
- draft: 9/9 passed
- manager: 5/5 passed
- simulation: 4/4 passed

## Confirmed defects found by this suite

None.
## Observations (not failed assertions)

- RosterPlan.compute players[].projectedPpg keeps the stored finite ppg even when projected=false (roster-plan.js line 78); role no-projection, pool known filter and lineup/value math correctly exclude the player. Consumers should check projected/role before displaying projectedPpg.
- draft-rules.js pickInventory with the same holder and same pick key but differing values keeps the holder, withholds value (null) and leaves unresolved=0; league-intelligence.js draftCapitalFlows treats a same-key differing value as a conflict and excludes it (unresolved). These are different conventions and should be reconciled or documented.
- Strategy-core playerEvidence uses the average-of-two median for even weekly cohorts, while market-data.js and build-grade-values.js use a lower-middle median for pricing premiums; this is a documented cross-module convention difference (A04/M07), not a failure of the player-evidence reference.

## Checks

### PASS · player: weekly distribution, quantiles, sample SD, starter quality and availability

```json
{
  "games": 12,
  "median": 10,
  "q25": 6.75,
  "q90": 19.8,
  "sampleSd": 6.74,
  "availability": 0.706,
  "independent": {
    "mean": 11.166666666666666,
    "median": 10,
    "q25": 6.75,
    "q90": 19.8,
    "sampleSd": 6.73975091707716
  }
}
```

### PASS · player: zero is a played game; null/NaN/missing are not zero; explicit DNP rows set availability denominator

```json
{
  "played": 4,
  "rowsSupplied": 5,
  "dnpRows": 1,
  "availability": 0.8,
  "availabilityBasis": "games played / weekly rows supplied (bye and injury not separated)"
}
```

### PASS · player: sample SD vs population SD and average-of-two median convention

```json
{
  "sampleSd": 7.07,
  "populationSd": 5,
  "evenMedian": 2.5
}
```

### PASS · player: projected availability, replacement edge and availability-adjusted value; explicit zero remains valid

```json
{
  "projectedAvailability": 83.3,
  "availabilityAdjustedVorp": 6.67,
  "zeroPpgEdge": -5,
  "unpricedStatus": "unavailable"
}
```

### PASS · player: positional scarcity from pool demand, supplied replacement precedence and unknown pool handling

```json
{
  "derivedReplacement": 12,
  "poolSize": 4,
  "suppliedReplacement": 15,
  "suppliedVorp": 3
}
```

### PASS · player: observed weekly replacement edge and team-game denominator

```json
{
  "replacementLevel": 10,
  "aboveReplacementWeeks": 6,
  "meanEdgePerPlayedGame": 1.17,
  "totalEdge": 14,
  "edgePerTeamGame": 0.82
}
```

### PASS · roster: exhaustive flex lineup, depth, flex premium and value/HHI accounting

```json
{
  "rosterPlanMean": 81,
  "exhaustiveBest": 81,
  "flexPremium": 22,
  "flexOpportunityCost": 10,
  "hhi": 0.189,
  "depthMean": 7.5
}
```

### PASS · roster: randomized exhaustive legal-lineup checks across formats, vacancies, negatives and missing projections

```json
{
  "fixtures": 24,
  "playerRowsGenerated": 146,
  "slugFormats": 5
}
```

### PASS · roster: weekly availability scoring and period statistics (18-character availability map)

```json
{
  "periods": [
    55,
    37,
    57
  ],
  "lineup": {
    "mean": 49.666666666666664,
    "median": 55,
    "floor": 37,
    "ceiling": 57,
    "sd": 11.015141094572204
  },
  "qbMarginal": 13.3333,
  "qbStarts": 2,
  "fillRatePct": 91.7
}
```

### PASS · roster: missing projections, unpriced values and duplicate identity rejection semantics

```json
{
  "mixedStatus": "ok",
  "pricedPlayers": 2,
  "unpricedPlayers": 2,
  "noProjectionRole": "no-projection",
  "duplicateRosterStatus": "unavailable",
  "duplicateReason": "Roster player identities are missing or duplicated."
}
```

### PASS · team-impact: before/after pair arithmetic, pick keys and unknown handling

```json
{
  "pairA": {
    "playerValue": -100,
    "pickValue": 300,
    "overall": 200,
    "lineupPpg": -4,
    "playerCount": -1,
    "pickCount": 0
  },
  "pairB": {
    "playerValue": 100,
    "pickValue": -300,
    "overall": -200,
    "lineupPpg": 4,
    "playerCount": 0,
    "pickCount": -1
  },
  "picksAdded": [
    "2027-1-B"
  ],
  "unknownLineup": null,
  "rosterEvidence": {
    "lineupPpg": 19,
    "meanStarterLoss": 1.5,
    "worstStarterLoss": 2
  }
}
```

### PASS · DEFECT duplicate player identity fills multiple starting slots in Vault.bestSlotAssignment

```json
{
  "starters": [
    {
      "slot": "WR",
      "id": "wr1",
      "name": "wr1",
      "pos": "WR",
      "ppg": 10,
      "playerIndex": 0,
      "projectedPoints": 10
    },
    {
      "slot": "WR",
      "id": null,
      "name": null,
      "pos": null,
      "ppg": 0,
      "vorp": null,
      "playerIndex": null,
      "projectedPoints": 0
    }
  ],
  "total": 10,
  "unfilledSlots": 1,
  "marginalBase": 10,
  "source": "vault-core.js bestSlotAssignment (~line 1936); strategy-core.js lineupMarginal (~line 862)"
}
```

### PASS · window: rankBand quarter boundaries across league sizes

```json
{
  "4": [
    "top2",
    "topHalf",
    "bottomHalf",
    "bottom2"
  ],
  "8": [
    "top2",
    "top2",
    "topHalf",
    "topHalf",
    "bottomHalf",
    "bottomHalf",
    "bottom2",
    "bottom2"
  ],
  "10": [
    "top2",
    "top2",
    "topHalf",
    "topHalf",
    "topHalf",
    "bottomHalf",
    "bottomHalf",
    "bottomHalf",
    "bottom2",
    "bottom2"
  ],
  "12": [
    "top2",
    "top2",
    "topHalf",
    "topHalf",
    "topHalf",
    "topHalf",
    "bottomHalf",
    "bottomHalf",
    "bottomHalf",
    "bottomHalf",
    "bottom2",
    "bottom2"
  ]
}
```

### PASS · window: archetype grid completeness, mirror asymmetry and class lookup

```json
{
  "cells": 16,
  "names": 9,
  "top2top2": "Powerhouse",
  "mirror": [
    "Win-Now",
    "Rebuilder"
  ]
}
```

### PASS · window: rebuild direction requires observed evidence plus roster/race support; precedence checks

```json
{
  "weak": "rebuild",
  "strong": "unclear",
  "eliminated": "rebuild",
  "contend": "contend",
  "insufficient": "unclear",
  "override": "Rebuilder"
}
```

### PASS · draft: linear, snake and 3rd-round-reversal order arithmetic

```json
{
  "linear": [
    2,
    2,
    2,
    2,
    2,
    2
  ],
  "snake": [
    2,
    5,
    2,
    5,
    2,
    5
  ],
  "3rr": [
    2,
    5,
    5,
    2,
    5,
    2
  ]
}
```

### PASS · draft: max points for parsing with null and decimal semantics

```json
{
  "ppts": 1000,
  "pptsDecimal": 50,
  "value": 1000.5
}
```

### PASS · draft: pick inventory custody conflicts, malformed rights and slot application

```json
{
  "picks": 5,
  "unresolved": 3,
  "conflictUnresolved": 1,
  "sameHolderValue": null,
  "snakeOverall": [
    [
      1,
      "A",
      1
    ],
    [
      1,
      "B",
      2
    ],
    [
      2,
      "B",
      7
    ],
    [
      2,
      "A",
      8
    ]
  ]
}
```

### PASS · draft: draft order build, qualifiers, placements, elimination band and manual slot collision

```json
{
  "rows": [
    [
      "4",
      1,
      "mpf"
    ],
    [
      "2",
      2,
      "mpf"
    ],
    [
      "3",
      3,
      "sleeper-placement"
    ],
    [
      "1",
      4,
      "sleeper-placement"
    ]
  ],
  "warnings": [],
  "qualifiers": [
    "1",
    "3"
  ],
  "collisionWarnings": [
    "Manual override collision for slot 1.",
    "Manual slot displaces calculated slot for Delta."
  ]
}
```

### PASS · draft: selection outcome denominators (production, market, provenance, descendants)

```json
{
  "production": {
    "coveredWeeks": 21,
    "pairedStarts": 7,
    "starterRatePct": 33.333333333333336,
    "pointsPerStart": 9.714285714285714
  },
  "market": {
    "pricedSelections": 4,
    "change": 200,
    "returnPct": 21.05263157894737
  },
  "provenance": {
    "known": 5,
    "own": 3,
    "acquired": 2
  },
  "descendants": {
    "status": "partial",
    "rowsWithDescendants": 2,
    "uniqueDescendants": 2,
    "sharedDescendants": 1,
    "sharedKeys": [
      "pick:2028-1-A"
    ],
    "uniqueDescendantValue": null,
    "unpricedOrConflicting": 1,
    "valueConflicts": 1,
    "overlapsSelectionAssetRefs": 1,
    "note": "Unique descendant keys are deduplicated across selections; value is not added to currentValue because selections may share or overlap descendants."
  }
}
```

### PASS · draft: capital flows, rights valuation, concentration and team net values

```json
{
  "league": {
    "rights": 5,
    "movedRights": 2,
    "movedValue": 500,
    "pickValueHhi": 0.5006858710562414,
    "topHolder": {
      "rosterId": "B",
      "value": 1400,
      "sharePct": 51.851851851851855
    }
  },
  "teamNet": {
    "A": 100,
    "B": -100,
    "C": null
  }
}
```

### PASS · draft: draft outcome summary normal, zero-start and missing-pair fixtures

```json
{
  "all": {
    "coveredWeeks": 25,
    "starts": 7,
    "starterRatePct": 28,
    "pointsPerStart": 9.666666666666666
  },
  "rounds": [
    {
      "round": 1,
      "rows": 2,
      "coveredWeeks": 16,
      "starts": 6,
      "rowsMissingCoverage": 0,
      "rowsMissingStarts": 0,
      "starterRatePct": 37.5
    },
    {
      "round": 2,
      "rows": 2,
      "coveredWeeks": 4,
      "starts": 0,
      "rowsMissingCoverage": 1,
      "rowsMissingStarts": 1,
      "starterRatePct": 0
    },
    {
      "round": 3,
      "rows": 1,
      "coveredWeeks": 5,
      "starts": 1,
      "rowsMissingCoverage": 0,
      "rowsMissingStarts": 0,
      "starterRatePct": 20
    }
  ]
}
```

### PASS · DEFECT draft outcome starter rate includes starts from rows without coverage

```json
{
  "observed": {
    "rows": 2,
    "coveredRows": 1,
    "startRows": 2,
    "pointRows": 2,
    "coveredWeeks": 10,
    "starts": 4,
    "starterRatePct": 10,
    "starterPointsTotal": 40,
    "pointsPerStart": 10,
    "rowsMissingCoverage": 1,
    "rowsMissingStarts": 0,
    "rowsMissingPoints": 0,
    "rounds": [
      {
        "round": 1,
        "rows": 2,
        "coveredWeeks": 10,
        "starts": 4,
        "rowsMissingCoverage": 1,
        "rowsMissingStarts": 0,
        "starterRatePct": 10
      }
    ]
  },
  "source": "dynasty-intelligence.js draftOutcomeSummary (~line 1244-1270); numerator sums all startRows while denominator sums coveredRows"
}
```

### PASS · DEFECT draft outcome points per start includes points from rows without starts

```json
{
  "observed": {
    "rows": 2,
    "coveredRows": 2,
    "startRows": 1,
    "pointRows": 2,
    "coveredWeeks": 20,
    "starts": 4,
    "starterRatePct": null,
    "starterPointsTotal": 40,
    "pointsPerStart": 2.5,
    "rowsMissingCoverage": 0,
    "rowsMissingStarts": 1,
    "rowsMissingPoints": 0,
    "rounds": [
      {
        "round": 1,
        "rows": 2,
        "coveredWeeks": 20,
        "starts": 4,
        "rowsMissingCoverage": 0,
        "rowsMissingStarts": 1,
        "starterRatePct": null
      }
    ]
  },
  "source": "dynasty-intelligence.js draftOutcomeSummary (~line 1244-1270); pointRows sum all finite points, pointStarts sums starts only for rows with starts>0"
}
```

### PASS · manager: tenure buckets separate verified actor, tenure season, prior and unknown

```json
{
  "currentTenure": {
    "primary": "uC",
    "seasons": [
      2025,
      2026
    ],
    "startSeason": 2025,
    "endSeason": 2026,
    "contiguous": true,
    "observedFromSeason": 2025
  },
  "tradeBuckets": {
    "franchise": 4,
    "currentTenureSeason": 2,
    "currentVerifiedActor": 1,
    "priorTenure": 1,
    "vacantOrUnknown": 1,
    "actorUnconfirmedWithinCurrent": 1
  },
  "waiverBuckets": {
    "franchise": 5,
    "currentTenureSeason": 3,
    "currentVerifiedActor": 1,
    "priorTenure": 1,
    "vacantOrUnknown": 1,
    "actorUnconfirmedWithinCurrent": 2
  },
  "draftBuckets": {
    "franchise": 4,
    "currentTenureSeason": 2,
    "priorTenure": 1,
    "vacantOrUnknown": 1,
    "actorUnconfirmedWithinCurrent": 2
  },
  "identityConflict": null,
  "gap": {
    "primary": "uC",
    "seasons": [
      2026
    ],
    "startSeason": 2026,
    "endSeason": 2026,
    "contiguous": false,
    "observedFromSeason": 2026
  }
}
```

### PASS · manager: inherited vs acquired decomposition identity, missing value and duplicate identity handling

```json
{
  "start": 300,
  "current": 650,
  "change": 350,
  "residual": 0,
  "missingStatus": "incomplete",
  "duplicateStatus": "invalid"
}
```

### PASS · manager: tenure baseline from dated verified snapshots flags misalignment and skips unverified/disputed weeks

```json
{
  "status": "ok",
  "baselineAligned": true,
  "startValue": 300,
  "currentValue": 650,
  "lateAligned": false,
  "lateNote": "History begins after the tenure start season; players added before the first verified snapshot cannot be separated and are counted as inherited membership."
}
```

### PASS · manager: multi-season lineup and luck aggregates with partial and missing seasons

```json
{
  "lineup": {
    "status": "partial",
    "weeks": 24,
    "efficiencyPct": 88.46153846153847,
    "partialSeasons": 1
  },
  "luck": {
    "status": "partial",
    "meanLuck": -0.25,
    "min": -1,
    "max": 0.5,
    "meanActualWins": 7.5,
    "meanExpectedWins": 7.75
  }
}
```

### PASS · manager: report audit text preserves no-composite and unavailable discipline

```json
{
  "lines": 19,
  "firstLine": "Vault | undefined | roster 1 | generated 2026-12-31T08:24:38.224Z",
  "hasCausationCaveat": true,
  "hasCompositeGrade": false
}
```

### PASS · simulation: bracket reference for sizes 2..9, byes, ties and reseeding

```json
{
  "cases": [
    {
      "n": 2,
      "champion": "s1"
    },
    {
      "n": 3,
      "champion": "s3"
    },
    {
      "n": 4,
      "champion": "s1"
    },
    {
      "n": 5,
      "champion": "s4"
    },
    {
      "n": 6,
      "champion": "s3"
    },
    {
      "n": 7,
      "champion": "s1"
    },
    {
      "n": 8,
      "champion": "s5"
    },
    {
      "n": 9,
      "champion": "s3"
    }
  ],
  "tiesChampion": "s1",
  "seededReproducible": true
}
```

### PASS · simulation: deterministic median game, standings and single champion conservation

```json
{
  "median": [
    {
      "id": null,
      "playoff": 100,
      "title": 100,
      "wins": 2
    },
    {
      "id": null,
      "playoff": 100,
      "title": 0,
      "wins": 2
    },
    {
      "id": null,
      "playoff": 0,
      "title": 0,
      "wins": 0
    },
    {
      "id": null,
      "playoff": 0,
      "title": 0,
      "wins": 0
    }
  ],
  "deterministic": [
    {
      "playoff": 100,
      "title": 100
    },
    {
      "playoff": 100,
      "title": 0
    },
    {
      "playoff": 0,
      "title": 0
    },
    {
      "playoff": 0,
      "title": 0
    }
  ]
}
```

### PASS · simulation: probability conservation, coherence, reproducibility and input validation

```json
{
  "rawPlayoffSum": 400,
  "rawTitleSum": 100,
  "calibratedPlayoffSum": 400.000000000001,
  "calibratedTitleSum": 100.00000000000057,
  "seedDifference": true,
  "zeroDeltaIdentity": true,
  "invalidInputsThrow": true
}
```

### PASS · DEFECT probability audit close helper accepts NaN (NaN > eps is false)

```json
{
  "source": "scripts/check-vault50-probability-audit.js:22",
  "helper": "function close(a, b, eps = 1e-9, msg) { if (typeof a !== 'number' || !Number.isFinite(a) || typeof b !== 'number' || !Number.isFinite(b) || Math.abs(a - b) > eps) throw new Error((msg || 'not close') + `: got ${a}, expected ${b}`); }"
}
```

## Limitations

- Fixture-based verification: passing checks do not prove every input, format or real league. They establish the tested identities and edge cases.
- RosterPlan weekly fixture uses 18-character week availability maps indexed by NFL week (Vault contract); missing weekly rows remain unknown, not zero.
- Lineup reference requires unique player IDs; the independent reference skips duplicate IDs by design and the production duplicate-identity gap is reported as a confirmed defect.
- Draft outcome defects reflect starts/points on rows lacking coverage; these are denominated by covered weeks/starts on paired rows only.
- Competitive-window checks verify classification precedence and label policy, not whether any archetype maximizes future utility or predicts contention.
- League simulation checks verify mechanics, conservation, determinism and input validation; they do not calibrate future title probabilities or validate real-league forecasts.
- No paid services, network, private archive or Vault Values repository was accessed.
