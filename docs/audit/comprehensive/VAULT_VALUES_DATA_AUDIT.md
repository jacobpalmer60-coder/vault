# Vault Values data audit (external companion repository)

Audit step: 3 · Date: 2026-12-26 · Vault revision audited: `main` `986dec069c35aea61ae56ec7e0af5a2ae707fe1b`, candidate `01e3824c7cb5633fae63fec98a3087e74e755a87` · Pins recorded in Step 2: Vault Values `dcaba1c4e2053238bb23485df8ac265b25505e18` (baseline) and `fad80a33` (later replay, per Step 1–2 register).

## 1. Access status and boundary

Vault Values is a separate repository, referenced in Vault docs as
`jacobpalmer60-coder/vaultvalues` (for example `docs/ROADMAP.md` links `docs/phase3` and
`docs/dynasty-research-program.md` on that repo; `docs/strategic-effectiveness.md:31` says the "frozen
private Vault Values databases were unavailable here"). In this audit environment:

- `git ls-remote` against the Vault Values remote requires credentials that are not available.
- No checkout, sibling directory, dataset, model artifact or environment variable for Vault Values exists
  in the workspace. Only the Vault repository and read-only worktrees under `.audit-tmp/` are present.
- No private database, research computer, sealed league archive, training split, holdout set, odds file or
  model output was accessed. This is consistent with the restrictions of the audit mission.

Therefore **no Vault Values input, training, validation, test, calibration, leakage or publication check
was executed**. Findings about Vault Values from the Codex Step 1–2 work are preserved in
`AUDIT_REGISTER.md` (A08, A09, M03, M06, M09, M10 and related rows) and are **not** independently
re-verified by this step. This document records what can be established from the Vault side, the data
boundary between the repositories, and the exact deferred tests and inputs.

## 2. What is established from the Vault repository

| Interface / fact | Evidence | Audit status |
|---|---|---|
| Vault Values consumes the daily KTC trade archive `ktc-trades.json.gz` from the `data-history` GitHub release | `scripts/fetch-ktc-trades.js` / `update-data.yml` comment: "ktc-trades.json is read by VaultValues' daily site snapshot" | Confirmed from workflow comment; actual consumption in Vault Values not visible |
| Vault publishes its own daily release files `player-value-history.json.gz` (full history) and `ktc-trades.json.gz`; weekday copies of value history retained 7 days | `.github/workflows/update-data.yml` "Save the full value history" step | Confirmed in workflow |
| Vault prices/grades are generated in this repository (`scripts/build-grade-values.js`, `vault-core.js`, `market-data.js`) and are **not** Vault Values outputs | Source read; `data/grade-values.json` provenance | Confirmed |
| Vault Values runs separate "nightly", "inseason" and "phase" research workflows/scripts (e.g. `src/nightly.js`, `src/nightly-shards.cjs`, `src/odds-calibration.js`, `src/market-backtest.js`, `src/market-blend-test.js`) | Source inventory listed in `AUDIT_REGISTER.md` component table; Step 2 pins | Not independently executed; scripts are not in this repository |
| `market-blend-test.js` CAP= ±25% was referenced as evidence for removing the cap; uncapped grades called 77.1% of 275,273 held-out trades Fair vs 77.2% capped | `market-data.js:265-272` comment | Unverified (Vault Values artifact unavailable); comment is not a substitute for the test |
| Private databases and raw ground truth are unavailable to the Vault repository's own docs | `docs/strategic-effectiveness.md:31`, `docs/audit/comprehensive/HANDOFF.txt` | Confirmed |
| Vault's own research workflow (`research-validation.yml`, `full-completed-trade-study.yml`, `confidence-shadow.yml`, `package-tournament.yml`, `valuation-tournament.yml`) runs in this repo, not Vault Values | `.github/workflows/*` | Confirmed (see Step 4) |

## 3. Data inputs Vault Values would need (expected, unverified)

From the public docs and Vault source comments, Vault Values research is described as using:
weekly/daily KTC player and pick values (Vault `data/history/*`, `player-value-history`), Sleeper league and
transaction data (public `sleeper-trades` release and/or sealed private league pulls), pick and draft data,
projections/injuries, historical outcomes (weekly scoring, standings, playoffs), and odds/calibration data.
The Vault repository cannot confirm the actual schema, row counts, date ranges, joins, as-of cutoffs,
train/validation/test splits, seeds, filtering thresholds, model versions or published outputs in Vault
Values. No claim about those is made here.

## 4. Observable data-quality risks that would propagate into Vault Values

These are confirmed on the Vault side and matter to any Vault Values model that consumes Vault data. They
do not prove a defect inside Vault Values; they are inputs to test there.

1. **Rolling KTC window.** `fetch-ktc-trades.js` stores a rolling window of KTC's trade feed (declared
   total 25,000; stored 3,667 oneQB + 21,332 sf on 2026-12-26; rows span 2026-12-13..2026-12-26, with 45 and
   320 duplicate rows). Any daily snapshot built from it has a moving population; a training example can
   disappear or be duplicated between days. Check deduplication by transaction identity (none is stored)
   and training/snapshot coupling.
2. **Mixed valuation basis in the premium inputs.** The premium engine mixes KTC-feed trades (priced at
   current KTC, one comp dated 2026-12-24) with Sleeper-feed trades (priced at trade-date KTC, 11-24..12-09);
   the same sheet's premium can be copied to two TEP sheets with only 2 same-TEP comps (see
   `MARKET_PREMIUM_AUDIT.md`). If Vault Values trains on `grade-values.json` or reproduces the market
   premium, it inherits this. Check which premium artifact each Vault Values model reads and whether the
   training cutoff precedes the 2026-12-26 parity change (495.6 → 562.5).
3. **Identifier resolution.** KTC→Sleeper resolution by normalized name leaves 31 of 464 KTC players
   unmatched and 12 ambiguous duplicate names in `data/sleeper-players.json`; recent KTC feed rows reference
   16 Sleeper IDs absent from `sleeper-players.json`. Any name join inside Vault Values must be checked for
   collisions (as `vault-core.js` uses name-keyed maps).
4. **Temporal leakage at the source.** KTC values in `data/ktc-values.json` are "today's" blend
   (`valueSource: blend`), updated 2026-12-26; historical KTC values exist in `data/history/*` and
   `player-value-history` only from 2020-04-01 (pick history from 2023-09-08). Confirm that training
   features use the trade-date snapshot, not the current blended KTC snapshot or a later daily file.
5. **Outcome denominators and missingness.** `data/weekly/*` rows exist only for weeks a player is
   recorded (bye/inactive/absent weeks are missing, e.g. Joe Flacco has 13 of 18 weeks in one season);
   `data/projections.json` covers a single season/week (3,119 rows, 2026 week 16); `data/injury-details.json`
   is overwritten daily with no history. Any "availability", "injury" or "games played" feature derived from
   these can silently condition on recorded rows.
6. **Private archive provenance.** `data/market-history/dynasty-intelligence-full-study.json` was built from
   an input whose 8 fingerprints all differ from the current checked-in files (post-build data refresh;
   raw archive not in git). A Vault Values reproduction from current files will not match the published
   study exactly. Record the exact archive SHA and date cut for any comparator.
7. **Snapshot lag.** `data/grade-values-history/recorded-*` currently ends at 2026-12-25T14:32Z
   (`sourceCommit 720a48a5`), while `data/grade-values.json` was rebuilt 2026-12-26T13:58Z; the 562.5%
   snapshot is not yet in the recorded provenance folders. Confirm Vault Values uses dated release files
   rather than "latest" when building a snapshot.
8. **Unrun lifecycle/browser paths.** Nothing in this step validates Vault Values' own browser or
   scheduled jobs; Step 5 checks Vault pages only.

## 5. Deferred tests and exact required inputs

All items below are **not run**. Each needs access to the companion repository and/or its private data.

| ID | Deferred test | Required inputs | Acceptance criterion |
|---|---|---|---|
| VV-01 | Independent reproduction of Vault Values' nightly market/model outputs at pinned commits `dcaba1c4` and `fad80a33` | VaultValues git checkout at both SHAs; its package files; frozen input snapshots available to that repo | Same outputs (within declared tolerance) or explained differences from changed inputs |
| VV-02 | Training/validation/test separation and leakage audit | VaultValues source (`src/model.js`, `src/nightly.js`, `src/nightly-shards.cjs`, `src/inseason.js`, `src/observations.cjs`, `src/load.js`, `src/odds-calibration.js`); split definitions; as-of join code; dates of each feature and label | No feature timestamp > prediction timestamp; split by league/season as documented; no future rows in training |
| VV-03 | Re-run `market-blend-test.js` held-out comparison, including CAP=25 vs uncapped | Held-out trade set (275,273 trades referenced in `market-data.js:271`), exact code and seeds | Reproduce 77.1% vs 77.2% or report actual counts; population and label definition documented |
| VV-04 | Vault Values gradient/model property tests (M03/M10) | Model source implementing the Vault curve/gradient; training data; parameters | Closed-form/independent hand calculation matches; scale invariance or documented scale dependence |
| VV-05 | Four-asset Shapley asymmetry (M06) | Model implementation and the 9-trade fixture from Step 2 | Symmetry/order invariance or documented non-Shapley attribution |
| VV-06 | Acceptance probability identifiability (M09) | Acceptance-label source, rejection/offer denominator, calibration bins | Rejection rate estimable from data; calibration reported with confidence intervals |
| VV-07 | Vault Values snapshot vs Vault grade/market values | VaultValues published snapshot for 2026-12-24/25/26; Vault `data/grade-values.json` for the same dates; release asset hashes from the `data-history` release | Exact key/date/hash crosswalk; classify differences (KTC refresh, premium, picks) |
| VV-08 | Name/ID join collision audit | KTC player list, Sleeper players file used by Vault Values, crosswalk | 0 unresolved collisions on graded assets or documented handling for the 31 unmatched / 12 ambiguous names |
| VV-09 | Rolling trade-window training contamination | Daily Vault `ktc-trades.json.gz` releases over ≥ 30 days (or VaultValues copies); duplicate keys | Show whether the same trade appears in multiple windows and whether duplicates are deduplicated in training |
| VV-10 | Private-database integrity | `vaultvalues` league-pull importer and SQLite/Postgres DB; sealed archive sample and key on the research computer | Row counts by season/endpoint; no overwritten history; additive schema migration preserves old rows; reproducibility of one cohort |
| VV-11 | Published-claim register | Vault Values docs/claims with exact artifacts | Every public Vault Values number traces to a stored artifact and a rerunnable script |

## 6. How to unblock

- Provide a read-only checkout of `jacobpalmer60-coder/vaultvalues` at `dcaba1c4` and `fad80a33` (or the
  current main), plus the test fixtures rather than private raw data, and rerun VV-01, VV-03..VV-07, VV-09.
- For VV-02/VV-10, run on the research computer with authorization; copy only aggregate receipts back.
- Until then, all Vault Values items in the master register remain **unverified** or **carry-forward
  Codex findings**, not confirmed by this audit.
