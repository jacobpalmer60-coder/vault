# Vault 5.0 competitive benchmark — Vault vs KeepTradeCut, Dynasty Daddy and Roster Audit

Generated: 2026-12-31T08:25:32.059Z · **Research/diagnostic only; no production pricing, grading weights or Vault Values changed.**

## Scope and rules

- Identical frozen inputs dated 2026-12-30 (`data/ktc-values.json`, `data/dynasty-daddy-values.json`, `data/roster-audit-values.json`, `data/grade-values.json`), all 23 stored League of Gold 2026 transactions from `asset-lifecycle-gold.json`, and 24 actual completed trade samples across all six formats from checked-in `data/market-history/comparables/2024-2026.json`.
- Synthetic fixtures cover all six formats (SF / 1QB × no-TEP / TE+ / TE++) plus missing-data probes.
- Low-volume public interfaces only: native public calculator UI executions are frozen in `docs/audit/vault50/competitive-native-results.json`; optional `--online` adds reachability probes. No login, API key, private database, paid service, bulk collection or data writes.
- No overall winner, superiority, predictive-accuracy or causal claim is made. Classifications describe what was verified, not product quality; agreement is not correctness.

### Classification key
- **verified**: Observed in checked-in data or a runnable local check/script in this repository or in a public endpoint response collected in this benchmark.
- **partially_verified**: Some evidence is observed, but the full product comparison/result is not verified without login, API key, raw private data, or additional tests.
- **unavailable**: Not available through the tested public interfaces without an account/key or not exposed by the public API; this does not prove the product lacks the feature.
- **subjective**: Judgment of usability, clarity or preference; not an objective measured winner.

### Output-kind key
- **local-engine-snapshot**: Vault engine executed locally on frozen snapshot inputs.
- **reconstructed-snapshot**: competitor value reconstructed locally from frozen snapshot values and documented/known behavior; NOT a native calculator execution.
- **native-calculator**: timestamped output collected from a public competitor calculator UI in this benchmark; stored separately and never mixed into frozen snapshot prices.
- **unavailable**: value absent or not collected; missing stays explicit and is never zero-filled.

## 1. Frozen snapshot coverage

| Source | Timestamp | Player coverage | Picks / formats |
|---|---|---:|---|
| Vault grade table | 2026-12-30T14:54:13.341Z | 311 players in sf_tep (311/311/311/283/284/251 across 6 formats) | 14 picks in sf_tep; 6 formats |
| Vault analytical registry (metadata, not player coverage) | 2026-12-30T14:54:13.341Z | — | 93 registry entries; 15 live reference checks |
| KeepTradeCut | 2026-12-30T14:53:40.002Z | 464 players | 36 picks; 6 format/value fields |
| Dynasty Daddy | 2026-12-30T14:53:41.843Z | 604 player keys | 108 pick keys; SF/1QB only (no TEP-specific field) |
| Roster Audit | 2026-12-30T14:53:43.085Z | 911 unique players; formats: sf_ppr=911, 1qb_ppr=911, sf_ppr_tep=911, 1qb_ppr_tep=911 | 45 picks; 4 formats (TEP on/off only) |

Registry entry counts are analytical-engine metadata and are not used as player coverage. Cross-sections cover all six formats; Dynasty Daddy lacks a TEP-specific column and Roster Audit has TE-premium on/off only, so TE+ / TE++ rows reflect those coarser fields.

## 2. Trade valuation consistency on identical scenarios

Favored side = higher side value; signed gap = 200×(A−B)/(A+B), positive means side A is higher. Provider scales differ, so compare direction and consistency, not raw scale parity. `Vault additive` is the primary additive market-price basis; `Vault package` is the capped consolidation curve shown separately. KTC adjusted reconstructs KTC consolidation from frozen values. Dynasty Daddy and Roster Audit plain columns are reconstructed plain sums from frozen snapshots. Unless explicitly labeled native, every provider trade read here is **reconstructed-snapshot**; native executions are in section 3.

### League of Gold 2026 transactions (all 23 stored trades; current frozen snapshot, not trade-date verdict)

| Scenario | Vault add. gap / side | Vault pkg gap / side | KTC adj gap / side | DD plain gap / side | RA plain gap / side | Four-way direction agreement | Stored at-trade grade |
|---|---:|---:|---:|---:|---:|---|---|
| Gold 2026: J.K. Dobbins + Quentin Johnston for Christian McCaffrey (2-for-1) | -20.1% / B | -26.6% / B | -62.6% / B | -65.5% / B | -153.1% / B | yes | Fair (8%) |
| Gold 2026: Juwan Johnson for Jordan Mason (1-for-1) | -5.2% / B | -5.2% / B | +26.5% / A | +8.9% / A | -29.2% / B | no | Fair (12.8%) |
| Gold 2026: Tyjae Spears + Round 3 pick (2026, Skat Pack) for Kyler Murray (2-for-1) | missing / — | missing / — | missing / — | missing / — | missing / — | no | Fair (0%) |
| Gold 2026: Trevor Lawrence + Harold Fannin Jr. for Joe Burrow + Jerry Jeudy (2-for-2) | +18.9% / A | +18.9% / A | +31.6% / A | +22.0% / A | +21.5% / A | yes | Lopsided (15.6%) |
| Gold 2026: Blake Corum for Round 2 pick (2026, Team 7) (1-for-1) | missing / — | missing / — | missing / — | missing / — | missing / — | no | Fair (2.6%) |
| Gold 2026: Noah Gray + Zach Charbonnet + Adonai Mitchell for Round 3 pick (2026, Team 7) + Round 2 pick (2026, Salt Factory) + Round 3 pick (2026, Salt Factory) (3-for-3) | missing / — | missing / — | missing / — | missing / — | missing / — | no | Fair (8.4%) |
| Gold 2026: Travis Etienne Jr. + George Pickens for Rome Odunze + TreVeyon Henderson (2-for-2) | +4.1% / A | +6.4% / A | +23.0% / A | +16.6% / A | +30.2% / A | yes | Fair (2.8%) |
| Gold 2026: Round 2 pick (2027, Skat Pack) + Round 3 pick (2027, Skat Pack) for Round 2 pick (2026, Scrooge McDucks) + Round 3 pick (2026, Scrooge McDucks) (2-for-2) | missing / — | missing / — | missing / — | missing / — | missing / — | no | Fair (11.1%) |
| Gold 2026: Jerry Jeudy + Emanuel Wilson + Eli Stowers for Mike Evans + David Njoku + Travis Hunter (3-for-3) | +1.3% / A | -3.1% / B | -17.8% / B | missing / — | -76.2% / B | no | Fair (8.9%) |
| Gold 2026: Jared Goff + Kaytron Allen for Rashee Rice (2-for-1) | +57.3% / A | +57.3% / A | +66.3% / A | missing / — | +43.1% / A | no | Lopsided (37.3%) |
| Gold 2026: Christian McCaffrey + Jordan Mason for Cam Skattebo + Round 2 pick (2027, The Gambler) (2-for-2) | +15.1% / A | +20.4% / A | +36.4% / A | +25.6% / A | +32.1% / A | yes | Fair (6.9%) |
| Gold 2026: Tory Horton for Cyrus Allen (1-for-1) | -20.9% / B | -20.9% / B | -43.9% / B | -197.9% / B | -15.3% / B | yes | Unfair (44.7%) |
| Gold 2026: Jakobi Meyers for Jordan Mason (1-for-1) | +2.4% / A | +2.4% / A | +19.2% / A | +20.0% / A | +13.7% / A | yes | Fair (3%) |
| Gold 2026: TreVeyon Henderson + Round 1 pick (2027, Skat Pack) + Round 1 pick (2028, Skat Pack) + Round 2 pick (2027, The Gambler) for Jonathan Taylor + Nico Collins (4-for-2; Taylor/Nico receipt trade) | +27.1% / A | -13.4% / B | +21.2% / A | +22.1% / A | -10.0% / B | no | Lopsided (20.9%) |
| Gold 2026: MarShawn Lloyd for Round 2 pick (2027, Salt Factory) (1-for-1) | -53.5% / B | -53.5% / B | -81.1% / B | -198.0% / B | -171.1% / B | yes | Fair (11.1%) |
| Gold 2026: Jameson Williams for Round 1 pick (2027, Salt Factory) (1-for-1) | +8.0% / A | +8.0% / A | -28.5% / B | -12.9% / B | -2.3% / B | no | Lopsided (21.7%) |
| Gold 2026: Jonah Coleman for Kirk Cousins (1-for-1) | +49.3% / A | +49.3% / A | +82.6% / A | +38.4% / A | +80.5% / A | yes | Lopsided (17.8%) |
| Gold 2026: Kirk Cousins for Deshaun Watson (1-for-1) | +33.9% / A | +33.9% / A | +67.4% / A | +110.4% / A | +64.2% / A | yes | Fair (2.5%) |
| Gold 2026: Dohnte Meyers for Tyreek Hill (1-for-1) | -11.3% / B | -11.3% / B | +48.2% / A | -80.3% / B | -44.2% / B | no | Fair (9.5%) |
| Gold 2026: Darnell Washington for Brandon Aiyuk (1-for-1) | -34.6% / B | -34.6% / B | +48.4% / A | -49.9% / B | -11.4% / B | no | Lopsided (18%) |
| Gold 2026: Eli Raridon for Ollie Gordon II (1-for-1) | +7.7% / A | +7.7% / A | +27.1% / A | -4.9% / B | -98.6% / B | no | Fair (8.8%) |
| Gold 2026: Kenny Gainwell + Rashee Rice for Zach Charbonnet + Round 3 pick (2027, Salt Factory) + Round 2 pick (2028, Salt Factory) (2-for-3) | -44.7% / B | -44.7% / B | -44.3% / B | -46.9% / B | -19.3% / B | yes | Lopsided (29.4%) |
| Gold 2026: Round 4 pick (2027, Skat Pack) for Darren Waller (1-for-1) | +2.5% / A | +2.5% / A | -50.0% / B | +87.2% / A | +153.5% / A | no | Lopsided (17.8%) |

### Historical completed trade samples (24 trades across six formats; current frozen snapshot, not trade-date verdict)

| Scenario | Format | Date | Vault add. gap / side | Vault pkg gap / side | KTC adj gap / side | DD plain gap / side | RA plain gap / side | Four-way agreement |
|---|---|---|---:|---:|---:|---:|---:|---|
| Actual completed trade (1-for-1): Garrett Wilson for Emeka Egbuka | oneQB | 2026-09-25 | +11.5% / A | +11.5% / A | +39.3% / A | +34.0% / A | +30.7% / A | yes |
| Actual completed trade (5-for-3): Drake Maye + Jayden Higgins + Caleb Douglas + 2027 mid 1st + 2028 mid 1st for Josh Allen + CeeDee Lamb + Romeo Doubs | oneQB | 2026-09-22 | +8.4% / A | -25.9% / B | -10.5% / B | -10.0% / B | -41.9% / B | no |
| Actual completed trade (3-for-1): Michael Pittman + Chris Rodriguez + 2027 mid 1st for Rashee Rice | oneQB | 2025-10-07 | +69.1% / A | +43.6% / A | +59.4% / A | +83.9% / A | +35.6% / A | yes |
| Actual completed trade (1-for-1): Blake Corum for Ricky Pearsall | oneQB | 2024-09-19 | +70.2% / A | +70.2% / A | +80.9% / A | +99.0% / A | +137.1% / A | yes |
| Actual completed trade (1-for-1): 2027 mid 3rd for Kyler Murray | oneQB_tep | 2026-09-25 | +14.3% / A | +14.3% / A | +12.7% / A | +167.8% / A | +23.5% / A | yes |
| Actual completed trade (2-for-2): Rashee Rice + Dalton Kincaid for George Kittle + DK Metcalf | oneQB_tep | 2025-09-09 | +0.1% / A | -2.9% / B | -5.8% / B | -18.3% / B | +22.5% / A | no |
| Actual completed trade (1-for-1): Jalen McMillan for Audric Estime | oneQB_tep | 2024-05-08 | +9.6% / A | +9.6% / A | +52.4% / A | +57.3% / A | +191.2% / A | yes |
| Actual completed trade (2-for-2): Mike Evans + Tre Harris for Brian Thomas Jr. + 2027 mid 1st | oneQB_tep | 2026-09-23 | -24.1% / B | -24.1% / B | -43.9% / B | -70.2% / B | -74.3% / B | yes |
| Actual completed trade (4-for-2): Dallas Goedert + Tetairoa McMillan + Kevin Coleman + 2027 mid 1st for Justin Jefferson + Chase Brown | oneQB_tepp | 2026-10-17 | +25.0% / A | -12.8% / B | +25.0% / A | -10.9% / B | -14.7% / B | no |
| Actual completed trade (1-for-2): Chris Olave for Brian Thomas Jr. + Mason Taylor | oneQB_tepp | 2025-11-21 | -6.3% / B | +10.6% / A | +36.4% / A | +69.8% / A | +99.1% / A | no |
| Actual completed trade (1-for-1): Austin Ekeler for Rico Dowdle | oneQB_tepp | 2024-09-17 | -17.6% / B | -17.6% / B | -110.6% / B | -191.0% / B | -87.5% / B | yes |
| Actual completed trade (1-for-1): Tre Harris for Mike Evans | oneQB_tepp | 2026-07-02 | -44.5% / B | -44.5% / B | -54.6% / B | -47.1% / B | -136.3% / B | yes |
| Actual completed trade (1-for-1): Josh Jacobs for TreVeyon Henderson | sf | 2026-11-17 | +15.5% / A | +15.5% / A | +21.7% / A | +33.4% / A | +29.0% / A | yes |
| Actual completed trade (3-for-2): Quinshon Judkins + Carnell Tate + 2027 mid 1st for David Montgomery + 2027 mid 2nd | sf | 2026-09-15 | +84.8% / A | +79.1% / A | +70.0% / A | +114.3% / A | +128.6% / A | yes |
| Actual completed trade (2-for-1): Xavier Restrepo + 2027 mid 2nd for James Conner | sf | 2025-07-18 | +126.2% / A | +126.2% / A | +108.3% / A | +197.6% / A | +191.2% / A | yes |
| Actual completed trade (1-for-2): Chris Olave for Rachaad White + Xavier Worthy | sf | 2024-10-27 | +36.3% / A | +36.5% / A | +64.8% / A | +121.2% / A | +145.3% / A | yes |
| Actual completed trade (2-for-1): 2027 mid 3rd + 2027 mid 3rd for J.K. Dobbins | sf_tep | 2026-07-28 | +75.7% / A | +74.8% / A | +77.6% / A | +88.1% / A | +96.7% / A | yes |
| Actual completed trade (2-for-2): TreVeyon Henderson + 2027 mid 1st for Jordan Mason + De'Von Achane | sf_tep | 2025-11-18 | +3.2% / A | -4.5% / B | -6.3% / B | +10.2% / A | +2.4% / A | no |
| Actual completed trade (1-for-1): Jameis Winston for 2027 mid 3rd | sf_tep | 2024-09-20 | -1.7% / B | -1.7% / B | -62.4% / B | -145.7% / B | -63.7% / B | yes |
| Actual completed trade (3-for-1): Alec Pierce + 2027 mid 1st + 2028 mid 3rd for Jonathan Taylor | sf_tep | 2026-10-21 | +47.2% / A | +1.9% / A | +36.3% / A | +36.6% / A | -6.6% / B | no |
| Actual completed trade (3-for-1): 2027 mid 1st + 2027 mid 3rd + 2027 mid 4th for Breece Hall | sf_tepp | 2026-11-19 | +58.5% / A | +36.4% / A | +51.1% / A | +59.8% / A | +12.4% / A | yes |
| Actual completed trade (3-for-3): Ollie Gordon II + Harold Fannin + Kyle Monangai for Tank Bigsby + Marvin Mims + Shedeur Sanders | sf_tepp | 2025-08-11 | +41.9% / A | +41.9% / A | +60.2% / A | +63.7% / A | +134.4% / A | yes |
| Actual completed trade (1-for-1): Jaylen Warren for Xavier Legette | sf_tepp | 2024-05-12 | +88.2% / A | +88.2% / A | +101.5% / A | +177.3% / A | +192.2% / A | yes |
| Actual completed trade (3-for-1): 2027 mid 2nd + 2027 mid 3rd + 2027 mid 3rd for Derrick Henry | sf_tepp | 2026-11-24 | +75.9% / A | +46.9% / A | +50.1% / A | +60.3% / A | +7.1% / A | yes |

### Synthetic league-format fixtures

| Fixture | Format | Vault add. gap / side | Vault pkg gap / side | KTC adj gap / side | DD plain gap / side | RA plain gap / side | Four-way agreement |
|---|---|---:|---:|---:|---:|---:|---|
| WR vs early 1st + mid 1st | sf | -33.9% / B | -7.8% / B | -28.3% / B | -5.0% / B | +3.0% / A | no |
| WR vs WR + mid 2nd | oneQB | -22.9% / B | +4.0% / A | +15.3% / A | -18.8% / B | +8.8% / A | no |
| TE + mid 2nd vs TE (SF TE+) | sf_tep | +26.3% / A | +11.8% / A | -13.0% / B | +7.9% / A | -3.3% / B | no |
| TE + 1st vs TE; RA has only TE-premium on/off; DD public values have no TEP column | sf_tepp | +36.8% / A | +31.1% / A | +14.6% / A | +23.1% / A | +8.2% / A | yes |
| TE vs TE + mid 2nd (1QB TE+); RA on/off TEP; DD no TEP column | oneQB_tep | -18.0% / B | +9.6% / A | -5.4% / B | -16.3% / B | +18.2% / A | no |
| TE + mid 1st vs TE (1QB TE++); RA on/off TEP; DD no TEP column | oneQB_tepp | +27.1% / A | -4.1% / B | +29.7% / A | +35.6% / A | +11.9% / A | yes |

### Scenario summary

- Scenarios: 53 (23 stored Gold transactions, 24 historical completed trade samples, 6 synthetic fixtures). All-priced Vault scenarios: 49; priced by all four providers: 47. All four providers agree on direction in 30/47.
- Scenario sources: {"gold-lifecycle-receipt":23,"historical-comparables-sample":24,"synthetic-fixture":6}; formats: {"sf_tep":28,"oneQB":5,"oneQB_tep":5,"oneQB_tepp":5,"sf":5,"sf_tepp":5}.
- Provider read outputKind counts: {"vaultAdditive":{"local-engine-snapshot":49,"unavailable":4},"vaultPackage":{"local-engine-snapshot":49,"unavailable":4},"ktcAdjusted":{"reconstructed-snapshot":49,"unavailable":4},"ktcListed":{"reconstructed-snapshot":49,"unavailable":4},"dynastyDaddyPlain":{"reconstructed-snapshot":47,"unavailable":6},"rosterAuditPlain":{"reconstructed-snapshot":49,"unavailable":4}}.
- Missing-provider scenarios (kept explicit, never zero-filled): gold-1364384287255691264 [{"dynastyDaddyPlain":["Travis Hunter"]}]; gold-1376499959444049920 [{"dynastyDaddyPlain":["Kaytron Allen"]}].
- Vault-additive unpriced scenarios (explicit missing): gold-1335552702263865344 [["Round 3 pick (2026, Skat Pack)"]]; gold-1348855456918929408 [["Round 2 pick (2026, Team 7)"]]; gold-1349238361511985152 [["Round 3 pick (2026, Team 7)","Round 2 pick (2026, Salt Factory)","Round 3 pick (2026, Salt Factory)"]]; gold-1356783234234478592 [["Round 2 pick (2026, Scrooge McDucks)","Round 3 pick (2026, Scrooge McDucks)"]].
- Vault additive vs Vault package direction agreement: 39/49.
- Direction agreement, vaultAdditive vs ktcAdjusted: 37/49 (75.5%).
- Direction agreement, vaultAdditive vs dynastyDaddyPlain: 40/47 (85.1%).
- Direction agreement, vaultAdditive vs rosterAuditPlain: 37/49 (75.5%).
- Direction agreement, ktcAdjusted vs dynastyDaddyPlain: 39/47 (83%).
- Direction agreement, ktcAdjusted vs rosterAuditPlain: 37/49 (75.5%).
- Direction agreement, dynastyDaddyPlain vs rosterAuditPlain: 39/47 (83%).
- |signed gap difference| Vault additive vs ktcAdjusted: median 18.9 pp, max 92.98 pp.
- |signed gap difference| Vault additive vs dynastyDaddyPlain: median 18.39 pp, max 176.99 pp.
- |signed gap difference| Vault additive vs rosterAuditPlain: median 36.15 pp, max 181.66 pp.

## 3. Native calculator executions vs reconstructed snapshot reads

These outputs were collected from public competitor calculator pages via low-volume headless browser interaction, without login/API key. They are timestamped at execution and may reflect live values that differ from the frozen 2026-12-30 snapshot. They are stored separately in `nativeCalculatorOutputs`; reconstructed snapshot reads remain in `providerReads` and are labeled `reconstructed-snapshot`. Agreement is a consistency check, not correctness.

- Frozen native file: `docs/audit/vault50/competitive-native-results.json`, collectedAt 2026-12-31T07:39:03.519Z; native executions: 5; unavailable/failed rows: 1; direction agreement with frozen reconstructed reads: 4/5.

| Scenario | Provider | Settings | Native side A / B | Native gap / favored / verdict | Frozen reconstructed gap / favored | Direction agree | Executed at |
|---|---|---|---:|---|---|---|---|
| hist-2026-oneQB-3 | dynastyDaddy | {"format":"1QB","tePremium":"No TEP","teams":"12 (public calculator default/unlinked)","valueSource":"Dynasty Daddy public calculator"} | 4,239 / 3,001 | +34.2% / A / Fair Trade | +34.0% / A | yes | 2026-12-31T07:38:21.012Z |
| hist-2026-oneQB-3 | rosterAudit | {"format":"1QB","tePremium":"Off","teams":"12","startup":"Off","valueSource":"Roster Audit public calculator (no key/login)"} | 3,532 / 2,599 | +30.4% / A / Smash win for you | +30.7% / A | yes | 2026-12-31T07:38:30.450Z |
| hist-2026-sf-6045 | ktc | {"format":"Superflex","tePremium":"Off","teams":"12","valueSource":"Crowdsourced","observedChips":["Crowdsourced","Superflex"]} | 3,265 / 3,349 | -2.5% / B / Favors Team 2 | +21.7% / A | no | 2026-12-31T07:38:38.528Z |
| hist-2026-sf-6045 | dynastyDaddy | {"format":"Superflex","tePremium":"No TEP","teams":"12 (public calculator default/unlinked)","valueSource":"Dynasty Daddy public calculator"} | 2,511 / 1,748 | +35.8% / A / Fair Trade | +33.4% / A | yes | 2026-12-31T07:38:46.768Z |
| hist-2026-sf-6045 | rosterAudit | {"format":"SF","tePremium":"Off","teams":"12","startup":"Off","valueSource":"Roster Audit public calculator (no key/login)"} | 1,952 / 1,461 | +28.8% / A / Smash win for you | +29.0% / A | yes | 2026-12-31T07:38:55.999Z |
- Settings caveat hist-2026-sf-6045 / ktc: Frozen KTC snapshot valueSource=blend; native KTC UI observed setting=Crowdsourced. Different timestamp/input settings mean direction disagreement is not treated as an accuracy verdict.
- Unavailable native probe: hist-2026-oneQB-3 / ktc — KTC public calculator default is Superflex/no-TEP; 1QB toggle not exercised in this low-volume run. Reconstructed snapshot read remains available.

## 4. Cross-sectional agreement (identical frozen snapshots, all six formats)

### sf_tep — Superflex, 1 PPR, TE+ (0.5 TE premium; League of Gold format)

- KTC universe: 463 players; matched all four providers: 352; unmatched KTC crosswalk: 1.
- Coverage: Vault 463, KTC 463, Dynasty Daddy 358, Roster Audit 397. DD missing/zero: 105; RA missing: 63, RA zero: 3.
- Median absolute rank gap (percentile points): vault:ktc=3.13, vault:dd=3.99, vault:ra=3.63, ktc:dd=4.42, ktc:ra=3.13, dd:ra=4.27.
- Spearman rank correlation: vault:ktc=0.935, vault:dd=0.943, vault:ra=0.928, ktc:dd=0.933, ktc:ra=0.953, dd:ra=0.914.
- Median value ratio to KTC: vault=1, dd=0.433, ra=0.148.
- Picks matched all four: 36; missing examples: none.
- Largest Vault vs external-median rank gaps (descriptive; KTC is an input to Vault, not independent ground truth):
  - Josh Cuevas (TE): gap -46.8; ranks V/K/D/R=42.5/92.9/75.2/89.3
  - Xavier Restrepo (WR): gap -36.6; ranks V/K/D/R=54.7/92/46.2/91.3
  - Malik Washington (WR): gap 35.6; ranks V/K/D/R=88.6/52.7/62.5/53
  - Demario Douglas (WR): gap 26.8; ranks V/K/D/R=87.5/60.7/68.9/57.3
  - Adam Randall (RB): gap -26.8; ranks V/K/D/R=51/77.8/69.2/79.5

### sf — Superflex, 1 PPR, no TE premium

- KTC universe: 463 players; matched all four providers: 352; unmatched KTC crosswalk: 1.
- Coverage: Vault 463, KTC 463, Dynasty Daddy 358, Roster Audit 397. DD missing/zero: 105; RA missing: 63, RA zero: 3.
- Median absolute rank gap (percentile points): vault:ktc=2.56, vault:dd=3.99, vault:ra=3.42, ktc:dd=4.56, ktc:ra=3.35, dd:ra=4.34.
- Spearman rank correlation: vault:ktc=0.955, vault:dd=0.948, vault:ra=0.938, ktc:dd=0.934, ktc:ra=0.962, dd:ra=0.91.
- Median value ratio to KTC: vault=1, dd=0.449, ra=0.155.
- Picks matched all four: 36; missing examples: none.
- Largest Vault vs external-median rank gaps (descriptive; KTC is an input to Vault, not independent ground truth):
  - Reggie Virgil (WR): gap -41.3; ranks V/K/D/R=47.6/88.9/45.3/99.6
  - Xavier Restrepo (WR): gap -36.2; ranks V/K/D/R=54.4/90.6/46.2/90.9
  - Kedon Slovis (QB): gap -32.6; ranks V/K/D/R=40.2/72.8/52.1/73.8
  - Drew Allar (QB): gap -26.8; ranks V/K/D/R=37.3/51.3/64.1/68.5
  - Darnell Washington (TE): gap 24.8; ranks V/K/D/R=93.2/62.7/68.4/74.2

### sf_tepp — Superflex, 1 PPR, TE++ (1.0 TE premium)

- KTC universe: 463 players; matched all four providers: 352; unmatched KTC crosswalk: 1.
- Coverage: Vault 463, KTC 463, Dynasty Daddy 358, Roster Audit 397. DD missing/zero: 105; RA missing: 63, RA zero: 3.
- Median absolute rank gap (percentile points): vault:ktc=3.63, vault:dd=4.56, vault:ra=4.99, ktc:dd=4.56, ktc:ra=4.06, dd:ra=4.27.
- Spearman rank correlation: vault:ktc=0.94, vault:dd=0.939, vault:ra=0.922, ktc:dd=0.92, ktc:ra=0.934, dd:ra=0.914.
- Median value ratio to KTC: vault=1, dd=0.425, ra=0.146.
- Picks matched all four: 36; missing examples: none.
- Largest Vault vs external-median rank gaps (descriptive; KTC is an input to Vault, not independent ground truth):
  - Josh Cuevas (TE): gap -49; ranks V/K/D/R=36.8/85.8/75.2/89.3
  - Reggie Virgil (WR): gap -39.6; ranks V/K/D/R=51.9/91.5/45.3/99.6
  - Xavier Restrepo (WR): gap -32.3; ranks V/K/D/R=59/93.2/46.2/91.3
  - Nate Boerkircher (TE): gap -31.4; ranks V/K/D/R=59.5/88/98.1/90.9
  - Brevyn Spann-Ford (TE): gap -31.4; ranks V/K/D/R=56.1/89.2/87.5/85.8

### oneQB — 1QB, 1 PPR, no TE premium

- KTC universe: 463 players; matched all four providers: 267; unmatched KTC crosswalk: 1.
- Coverage: Vault 463, KTC 463, Dynasty Daddy 267, Roster Audit 380. DD missing/zero: 196; RA missing: 63, RA zero: 20.
- Median absolute rank gap (percentile points): vault:ktc=3.57, vault:dd=5.26, vault:ra=3.76, ktc:dd=5.26, ktc:ra=3.01, dd:ra=5.83.
- Spearman rank correlation: vault:ktc=0.924, vault:dd=0.936, vault:ra=0.926, ktc:dd=0.935, ktc:ra=0.968, dd:ra=0.926.
- Median value ratio to KTC: vault=1.011, dd=0.387, ra=0.22.
- Picks matched all four: 36; missing examples: none.
- Largest Vault vs external-median rank gaps (descriptive; KTC is an input to Vault, not independent ground truth):
  - Tommy Tremble (TE): gap -48.5; ranks V/K/D/R=47.4/95.9/55.3/97.4
  - Deshaun Watson (QB): gap -38.3; ranks V/K/D/R=57.9/96.2/96.2/57.9
  - Sam Roush (TE): gap -36.8; ranks V/K/D/R=60.9/98.1/81.6/97.7
  - Mason Rudolph (QB): gap -36.8; ranks V/K/D/R=61.7/99.6/86.8/98.5
  - Jake Ferguson (TE): gap 34.5; ranks V/K/D/R=99.2/64.7/69.5/60.9

### oneQB_tep — 1QB, 1 PPR, TE+ (0.5 TE premium)

- KTC universe: 463 players; matched all four providers: 267; unmatched KTC crosswalk: 1.
- Coverage: Vault 463, KTC 463, Dynasty Daddy 267, Roster Audit 380. DD missing/zero: 196; RA missing: 63, RA zero: 20.
- Median absolute rank gap (percentile points): vault:ktc=4.89, vault:dd=5.64, vault:ra=5.64, ktc:dd=4.89, ktc:ra=4.14, dd:ra=6.02.
- Spearman rank correlation: vault:ktc=0.916, vault:dd=0.915, vault:ra=0.899, ktc:dd=0.929, ktc:ra=0.947, dd:ra=0.92.
- Median value ratio to KTC: vault=1, dd=0.378, ra=0.21.
- Picks matched all four: 36; missing examples: none.
- Largest Vault vs external-median rank gaps (descriptive; KTC is an input to Vault, not independent ground truth):
  - Tommy Tremble (TE): gap -50.4; ranks V/K/D/R=33.8/88.7/55.3/84.2
  - Deshaun Watson (QB): gap -47.7; ranks V/K/D/R=48.5/96.2/96.2/58.1
  - Mason Rudolph (QB): gap -41; ranks V/K/D/R=57.5/99.6/86.8/98.5
  - Kaelon Black (RB): gap 34.2; ranks V/K/D/R=78.6/44.4/45.9/42.1
  - Darnell Washington (TE): gap -31.4; ranks V/K/D/R=58.3/71.1/98.7/89.7

### oneQB_tepp — 1QB, 1 PPR, TE++ (1.0 TE premium)

- KTC universe: 463 players; matched all four providers: 267; unmatched KTC crosswalk: 1.
- Coverage: Vault 463, KTC 463, Dynasty Daddy 267, Roster Audit 380. DD missing/zero: 196; RA missing: 63, RA zero: 20.
- Median absolute rank gap (percentile points): vault:ktc=3.38, vault:dd=6.02, vault:ra=6.2, ktc:dd=5.26, ktc:ra=4.51, dd:ra=6.02.
- Spearman rank correlation: vault:ktc=0.944, vault:dd=0.909, vault:ra=0.896, ktc:dd=0.915, ktc:ra=0.925, dd:ra=0.92.
- Median value ratio to KTC: vault=1, dd=0.371, ra=0.21.
- Picks matched all four: 36; missing examples: none.
- Largest Vault vs external-median rank gaps (descriptive; KTC is an input to Vault, not independent ground truth):
  - Deshaun Watson (QB): gap -36; ranks V/K/D/R=60.2/97/96.2/58.1
  - Mason Rudolph (QB): gap -35; ranks V/K/D/R=63.5/99.6/86.8/98.5
  - Matthew Hibner (TE): gap -34.6; ranks V/K/D/R=60.5/93.6/95.1/97.4
  - Romeo Doubs (WR): gap 32; ranks V/K/D/R=92.5/62.8/59.8/60.5
  - Darnell Washington (TE): gap -27.3; ranks V/K/D/R=62.4/61.7/98.7/89.7

## 5. League-aware roster and trade analysis

- Vault evidence is read from checked-in stored receipts for League of Gold 2026 and additional stored league chains. It is verified local evidence for selected cases, not population evidence; the raw private archive is not in the repository.
- Vault Gold 2026 actual trade coverage: 23 stored lifecycle transactions (23 with at-trade receipt); 32 complete season trades / 205 transactions.
- Vault Gold focus roster/lineup: Skat Pack, record 21-7, luck -0.33, lineup efficiency 85.76%; advisor: 1 weak or empty projected starting slot · 24 positive-value bench assets · 11 tradable picks..
- Vault Gold lifecycle: 529 components (491 verified + 38 approximate), closing residual 0, observed-period return -9.57% (lifetime incomplete/withheld).

| Additional stored Vault league chain | Format | Seasons | Transactions | Trades | Drafts | Franchises | Evidence |
|---|---|---:|---:|---:|---:|---:|---|
| The League of Gold 2025-2024 chain | 8-team, superflex, median games, TE premium 0.5, 9 starters (QB RB RB WR WR TE FLEX FLEX SUPER_FLEX) | 2 | 266 | 23 | 2 | 12 | aggregate stored receipt only; individual transactions not checked in |
| Montana Dynasty 2025-2023 chain | 10-team, 1QB, no median games, K/DEF, 10 starters (QB RB RB WR WR TE FLEX FLEX K DEF) | 3 | 710 | 23 | 3 | 14 | aggregate stored receipt only; individual transactions not checked in |

| Competitor | League-aware roster analysis | League-aware trade analysis | Public evidence / reason |
|---|---|---|---|
| keepTradeCut | unavailable | unavailable | No keyless public league-aware analysis output found in this benchmark; league sync/power rankings require a connected league/login and were not used. Unavailable here does not prove absence of the feature. |
| dynastyDaddy | unavailable | unavailable | League-aware power rankings/playoff tools are advertised behind league sync/login; no login or league sync was used. Unavailable here does not prove absence of the feature. |
| rosterAudit | unavailable | unavailable | Public Gold league-history managers/seasons metadata was reachable without a key, but league deep dive, roster grades, trade grades and /trade/calculate require league sync/account/API key and were not called. Metadata is not roster/trade analysis; unavailable here does not prove absence of the feature. Metadata probes: {"managersProbe":{"ok":true,"status":200,"parsedSummary":{"leagueGroupId":"60fcb138527de8c8a2a4c4e684997c7b","managers":11,"sampleFields":["user_id","display_name","avatar","seasons_played","total_games","total_wins","total_losses","total_ties","win_pct","total_pf","avg_pf_per_season","championships"]},"source":"frozen competitive-native-results.json"},"seasonsProbe":{"ok":true,"status":200,"parsedSummary":{"seasons":[{"season":"2026","leagueName":"The League of Gold","rosters":"10","sleeperLeagueId":"1313454100225990656"}]},"source":"frozen competitive-native-results.json"}} |

| Dimension | Vault | KeepTradeCut | Dynasty Daddy | Roster Audit |
|---|---|---|---|---|
| Actual completed Gold trades | 23 stored lifecycle transactions with atTime receipt; 32 complete season trades | unavailable without league login/connection | unavailable without league sync/login | League-history managers/seasons metadata only; trade evaluation requires league sync/key |
| League roster construction and lineup analysis | Stored Gold focus season record, expected/luck, lineup efficiency and advisor summary | unavailable | unavailable | unavailable |
| League-aware trade recommendations/grades | Stored policy/recommendation receipts plus Gold atTime grades | unavailable | unavailable | unavailable |

Competitor league-aware outputs require login/sync/API key and were not available through tested public interfaces; this classification does not prove absence of features. See leagueAwareComparison in JSON.

## 6. Missing-data probe

- Fixture: A: unknown player + 2030 early 1st; B: Bijan Robinson.
- Vault core `Vault.marketSideValues`: priced=false, missingA=2, missingB=0 (no invented zero in core metadata).
- Vault `Policy.priceAudit` in isolated call: priced=false, signedPct=—, missingA=2, hasPricedField=true. Missing or zero-valued assets are withheld as null, not coerced to zero. See limitations.
- Dynasty Daddy public reader: priced=false, missing=Unknown Missing Player, 2030 early 1st.
- Roster Audit public reader: priced=false (trade-calculate endpoint needs a free API key and was not called).
- KTC: no snapshot value for unknown player or 2030 pick; no public arbitrary-asset calculator endpoint used; no value invented by this benchmark
- Dynasty Daddy zero/missing example: Troy Franklin KTC=2,048, DD raw=0,0,troyfranklinwr, `dynastyDaddyValue`=—, readPriced=false.

## 7. Feature comparison and evidence classification

| Feature | Vault | KeepTradeCut | Dynasty Daddy | Roster Audit | Basis / limit |
|---|---|---|---|---|---|
| Trade valuation consistency | **verified** — Frozen trade scenarios computed by Vault priceAudit (additive market and capped package bases) and Vault.gradeValue across 53 scenarios (23 stored Gold transactions, 24 historical completed trade samples, 6 synthetic fixtures); 15/15 registry live checks and 93 entries in checked-in receipt (registry entries are engine metadata, not player coverage). | **partially_verified** — Frozen KTC values and KTC adjustment verdict reconstructed from documented calculator behavior in providerReads; separate low-volume native public calculator execution(s) recorded in nativeCalculatorEvidence with execution timestamp and settings. KTC has no public API; no login or bulk crawling used. | **partially_verified** — Frozen public API/values snapshot plain-sum reads in providerReads; separate native public calculator outputs recorded in nativeCalculatorEvidence. Public values endpoint documents SF/1QB only (no TEP-specific field); no login used. | **partially_verified** — Frozen public rankings/picks snapshot plain-sum fallback in providerReads; separate low-volume native public calculator UI outputs recorded in nativeCalculatorEvidence. The authenticated /trade/calculate endpoint (key, 100 trades/hour) was not called, so authenticated calculator grade/cliff outputs were not compared. | Same stored Gold trades, historical completed trade samples and synthetic fixtures with frozen snapshots; native outputs are timestamped separately. See scenarioSummary, outputKind metadata and nativeCalculatorEvidence. |
| Contender versus rebuilder decisions | **partially_verified** — Checked-in receipts: recommendations.json 9/9 assertions; Goedert/Gibbs balanced action=do-nothing, strategic action=trade, max-benefit partnerDownsideDisclosed=true. No fresh full-league optimizer run here. | **unavailable** — Public site lists power-rankings/trade tools, but no tested public API returned an objective/rebuild recommendation; league login/data not used. | **unavailable** — Power rankings/playoff odds are advertised with league sync; public values API returns valuation data only. No login used. | **unavailable** — League deep dive/power rankings are advertised; tested public endpoints returned values and Gold manager/season history metadata, not contender/rebuilder recommendations. | No identical third-party objective decision output was obtainable without league connection/login; Vault evidence includes policy fixture receipts, not a fresh full Gold roster optimizer run. |
| Roster construction analysis | **partially_verified** — Checked-in Gold live-validation receipt summary: 1 weak or empty projected starting slot · 24 positive-value bench assets · 11 tradable picks.; Gold-focused receipt spans 5 selected league-seasons (Gold 2026 focus record 21-7); see leagueAwareComparison for actual roster/trade analysis. Gold receipt is a selected case, not a population. | **unavailable** — Public site advertises league power rankings; no public keyless endpoint tested for Gold roster construction. | **unavailable** — Public docs advertise league power rankings/playoff odds with league sync; not verified through public API. | **partially_verified** — Public Gold league-history endpoints returned managers/seasons metadata only (see leagueAwareComparison/public probes). Roster grade/lineup analysis output not obtained; site advertises league deep dive and projections/roster-grades requiring league sync/account. | Vault Gold live-validation receipt is checked-in and selected-case; see leagueAwareComparison. Competitor league-aware product outputs require login/sync or key. |
| Realistic trade recommendations | **partially_verified** — Three recommendation modes and policy checks are verified in checked-in receipt (9/9); Goedert/Gibbs is a synthetic policy fixture, not a live recommendation. | **unavailable** — No public recommendation API; public calculator returns valuation/fairness, not a multi-objective recommendation. | **unavailable** — Public documentation describes calculator, fairness meter and league-aware tools; no keyless recommendation endpoint tested. | **unavailable** — Public docs describe calculator/trade grades; /trade/calculate needs an API key and no recommendation output was queried. | The Goedert/Gibbs+first fixture is a Vault policy fixture with fixed synthetic prices; it is not a live recommendation. |
| Historical trade evaluation | **partially_verified** — Checked-in Gold Taylor/Nico receipt: direct reversal 5 wins; joint allocation 5.39 win equivalents; narrative is read-only stored receipt (raw archive not in repo). | **unavailable** — KTC has a public trade-database page/snapshot feed, but no public endpoint tested returns a historical league-aware evaluation of the stored Gold transaction. | **unavailable** — Public docs describe league-synced tools; no public historical Gold trade evaluation endpoint tested; league-aware analysis requires sync/login. | **unavailable** — Public Gold league-history endpoints returned manager/season metadata only, not historical trade grades; trade evaluation requires league sync/key. See leagueAwareComparison. | Vault comparison uses stored Gold receipts (counterfactual/allocated outcomes), read-only; no causal claim. |
| Manager effectiveness | **partially_verified** — manager-effectiveness.json contains 204 assertions (synthetic fixtures); live Gold focus season record 21-7, luck -0.33, lineup efficiency 85.76%. No composite manager grade. | **unavailable** — No public endpoint tested returns manager effectiveness; public site focuses on rankings, trade calculator, power rankings and databases. | **unavailable** — Power rankings/league sync advertised; no public manager-effectiveness JSON tested. | **partially_verified** — Public Gold league-history managers endpoint returned manager metadata only ({"leagueGroupId":"60fcb138527de8c8a2a4c4e684997c7b","managers":11,"sampleFields":["user_id","display_name","avatar","seasons_played","total_games","total_wins","total_losses","total_ties","win_pct","total_pf","avg_pf_per_season","championships"]}); no composite effectiveness score or exact team mapping was verified. See leagueAwareComparison. | Vault manager evidence includes synthetic assertions and selected Gold record; classification is not a quality ranking. |
| Asset ownership and investment tracking | **partially_verified** — Gold lifecycle receipt: 529 components = verified 491+approximate 38; closing residual 0; observed-period return -9.57% (lifetime withheld as incomplete). Raw private archive unavailable for re-derivation. | **unavailable** — No public endpoint tested returns league-wide asset ownership/investment accounting; public page advertises league power rankings and trade database. | **unavailable** — League sync advertises power rankings/trade tools; public values API has no ownership/investment ledger. | **unavailable** — Public Gold league-history metadata was verified, but no public ownership/investment ledger or pick-custody accounting endpoint was tested; site advertises league sync/tradabase. | Vault Gold lifecycle receipt documented 529 components with verified/approximate segregation and residual 0; private raw archive unavailable. |
| Missing-data handling | **verified** — Core Vault.marketSideValues flags priced:false and missing counts on unknown pieces; Policy.priceAudit returns priced:false with null signedPct/market values when any asset value is missing or zero (fixed and covered by check-vault50-trade-analytics.js). See missingDataProbe. | **unavailable** — No public arbitrary-asset endpoint; missing asset behavior of the live calculator was not tested; benchmark does not invent values for snapshot gaps. | **verified** — Public snapshot/documented API has no TEP-specific values and zero/missing entries; Vault dynastyDaddyRead returned priced:false for missing/zero public values. | **partially_verified** — Public rankings/picks missing entries returned priced:false in rosterAuditRead; the authenticated trade calculator was not tested with missing assets. | Controlled unknown-player/2030-pick probe and DD zero-value example; see missingDataProbe. Vault priceAudit missing/zero outputs were verified in Node; not every UI path was browser-tested. |
| Mathematical transparency | **verified** — Source formulas, 93 registry entries, 15/15 live checks and audit methods are checked into the repository; this verifies transparency of implementation, not predictive accuracy. | **partially_verified** — Public docs describe Crowdsourcing/Tradesourcing/Blend, ELO and a dynamic trade adjustment; exact weights/proprietary formulas are not in a public API or source. | **partially_verified** — Public API docs describe endpoint fields and value formats; homepage states values derive from real trades/drafts; exact formula not in the public API docs. | **partially_verified** — Public developer docs say values come from an Elo engine over real trades; homepage says 1-for-1 deals carry stronger signal and outliers are down-weighted; exact implementation not public. | Transparency here means formula disclosure available for inspection, not correctness or predictive quality. |
| Ease of use | **subjective** — Vault centers on Sleeper league context with deep evidence panels; public calculators open without a league. No representative user study or visual acceptance test was run here. | **subjective** — Public calculator/rankings pages open without login; usability not scored objectively. | **subjective** — Public calculator opens without login; league-aware features are documented behind league sync; usability not scored objectively. | **subjective** — Public calculator opens without login; league sync/power tools advertised; usability not scored objectively. | No overall ease-of-use winner claimed. |
| Mobile experience | **unavailable** — Not browser-measured in this run; existing Vault static audit only. | **unavailable** — Not browser-measured; no claim. | **unavailable** — Not browser-measured; no claim. | **unavailable** — Not browser-measured; no claim. | One mobile-width load is a smoke measurement, not a complete mobile UX comparison. |
| Performance | **partially_verified** — Local synthetic Node benchmark: 0.1365 ms median per Gold 4-for-2 priceAudit (500 iterations); checked-in performance-v50: loadVault 5.783 ms, optimizer fixture 174.964 ms, trade.html 568699 gzip bytes. Competitor public endpoints are remote single-request timings; not equivalent and not field data. | **partially_verified** — Frozen snapshot 464 players/36 picks; online probe records one HTML response status/bytes/time; remote/CDN conditions not equal to local Vault VM benchmark. | **partially_verified** — Frozen snapshot 604 player keys + pick values; documented cache-friendly API; online probe records one JSON response status/bytes/time; no field latency. | **partially_verified** — Frozen 4 format maps + 45 picks; public API docs cite rate limits (200/min most endpoints); online probes record one rankings call and Gold manager/season endpoints; no field latency. | Local synthetic Node vs single remote GET/headless page timings are not equivalent; no speed winner claimed. |

### Access and terms notes

- **KeepTradeCut:** no public API; checked-in fetch script documents a JSON data island on the rankings page and scrapes it server-side for the daily snapshot. Only one public HTML probe was made (title observed); no calculator submission.
- **Dynasty Daddy:** public keyless values endpoint documented; cache requested; credit required. Frozen snapshot has 604 player keys; public values have SF/1QB fields only, no TE-premium-specific column observed.
- **Roster Audit:** public rankings/picks/league-history endpoints reachable without key; `/trade/calculate` and other advanced endpoints require a free key (trade calculator 100/hour). Attribution required; most URLs 200/min. No key/account used; checked-in snapshot used for values.
- **Vault:** local source and checked-in receipts; no live deployment check.

## 8. Public endpoint probes (optional --online)

Not run in this invocation.

## 9. Mobile-width browser lab (optional --browser)

Not run in this invocation.

## 10. Local performance observations

- Vault synthetic local timing on the Gold 4-for-2 trade `priceAudit`: 0.1365 ms median (p95 0.1913 ms; 500 iterations, Node local CPU).
- Checked-in Vault `performance-v50`: loadVault 5.78 ms median, optimizer fixture 174.96 ms, trade.html 568,699 summed gzip bytes across 29 scripts.
- Competitor endpoint byte/time measurements are single remote probes in onlineProbes; they are not equivalent to local Node CPU timing or field latency. No speed winner is claimed.

## 11. Validation

- Checks: **15/15 passed**.
- PASS — all frozen provider snapshots parse and have expected shapes
- PASS — Gold scenarios cover all stored lifecycle transactions with non-empty sides
- PASS — Gold format matches receipt config: SF, 1 PPR, 0.5 TE premium, 10 teams
- PASS — Gold scenarios keep required core prices and record missing provider values explicitly
- PASS — actual completed historical trade sample spans all six formats with explicit missing values
- PASS — synthetic format fixtures cover all six formats and are priced or explicitly missing
- PASS — every scenario/provider read declares explicit outputKind metadata
- PASS — native calculator evidence is stored separately with explicit outputKind and source
- PASS — league-aware comparison covers stored Vault Gold evidence and classifies competitor access honestly
- PASS — snapshot metadata separates Vault player coverage from registry entry counts
- PASS — side reversal is symmetric for every priced scenario
- PASS — KTC listed side sums match frozen KTC asset values independently
- PASS — missing-data probe distinguishes unavailable from known zero
- PASS — cross-section has substantial four-provider overlap in all six formats
- PASS — public API probes (if requested) completed without using keys

## 12. Sources and access notes

- KeepTradeCut — About Player Values: https://keeptradecut.com/about/player-values (read 2026-12-31)
- KeepTradeCut — Trade Calculator: https://keeptradecut.com/trade-calculator (read 2026-12-31)
- Dynasty Daddy — API Documentation: https://dynasty-daddy.com/help/api-documentation (read 2026-12-31)
- Dynasty Daddy — Trade Calculator: https://dynasty-daddy.com/trade-calculator (read 2026-12-31)
- Roster Audit — API Documentation: https://rosteraudit.com/developers (read 2026-12-31)
- Roster Audit — Terms of Service: https://rosteraudit.com/terms (read 2026-12-31)
- Roster Audit — Trade Calculator: https://rosteraudit.com/trade-calculator (read 2026-12-31)
- Checked-in Vault snapshots and receipts: docs/audit/vault50/analytical-registry.md (read 2026-12-31)

## 13. Limitations and non-claims

- Frozen snapshots are dated 2026-12-30/31; values are not ground truth and all sites change values over time.
- KTC base values are the shared input for Vault and KTC; KTC and Vault are not independent sources.
- Provider value scales differ widely (median value ratio to KTC in SF TE+ snapshot: Vault 1.00, Dynasty Daddy 0.43, Roster Audit 0.15); signed percentage gaps are meaningful for direction/consistency on identical inputs, not as equal-calibration proof.
- Reconstructed snapshot reads are computed from checked-in frozen values and documented/observed adjustment behavior; they are not native competitor calculator executions. Native executions are separately stored and timestamped; values can differ because execution time and live site data differ from the frozen snapshot.
- Native calculator outputs cover a small low-volume probe set (two player scenarios, one SF only for KTC and two formats for Dynasty Daddy/Roster Audit); they are not a complete calculator audit and do not include picks, TEP-specific settings where unavailable, authenticated endpoints, or logged-in league context.
- Historical completed trade samples are a deterministic selected bottom-k comparables subset (four 12-team 1-PPR trades per format); they use current frozen snapshot values and prior-day KTC receipts, not trade-date provider verdicts, and are not population evidence.
- Vault Policy.priceAudit now returns priced:false and null price outputs for missing or zero-valued assets (no zero coercion); this was verified in Node and covered by check-vault50-trade-analytics.js, not in every browser UI path.
- Roster Audit reconstructed comparison uses its public plain-sum value read; native public UI outputs cover two player probes, while the authenticated calculator grade/cliff warning endpoint was not called.
- Dynasty Daddy public values expose SF and 1QB fields only (no TE-premium-specific column observed in the frozen API snapshot); RA exposes TE-premium on/off only. TE+ / TE++ comparisons note these mismatches and are not TEP-specific competitor estimates for DD or TE++-specific for RA.
- No competitor league login was used; league-aware roster construction, recommendations, historical trade evaluation and manager effectiveness comparisons are limited to Vault stored receipts and public metadata endpoints, and are classified accordingly. Unavailable here does not prove absence of a competitor feature.
- Vault Gold lifecycle/trade evidence comes from checked-in receipts because raw Sleeper archive and sealed league-pull shards are not in the repository.
- Browser lab (if run) is one 390px Chromium load per site with different network conditions; no physical-device, screen-reader or full keyboard testing and no field performance.
- This benchmark does not establish predictive accuracy, acceptance probability, causal effect or superiority; no model was promoted; competitor agreement is not correctness.
