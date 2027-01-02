/* ============================================================
   VAULT CORE
   Shared config + data pipeline for all Vault pages.
   ============================================================ */
const VAULT_CONFIG = {
  // Nov 22 2026: additive individual market prices drive all live trade prices,
  // coaching and completed-trade grading. The former accepted-trade fair curve
  // remains a historical reference only. Its old accuracy records are NOT
  // comparable to the new price/grade rules without another holdout.
  TRADE_PRICE_MODEL: 'vault-recalibrated-vba-v2-reference-cap',
  KTC_URL: 'data/ktc-values.json',
  // Our Worker holding the Roster Audit key (worker/roster-audit-verdict.js).
  ROSTER_AUDIT_VERDICT_URL: 'https://vault-roster-audit.jacob-palmer60.workers.dev/',
  // Dynasty Daddy's public values, fetched daily (scripts/fetch-dynasty-daddy.js).
  DYNASTY_DADDY_URL: 'data/dynasty-daddy-values.json',
  // Its calculator reads Fair when the gap is under 5% of everything in the trade
  // (checked live 2026-11-03: 4.8% Fair, 5.2% not).
  DYNASTY_DADDY_FAIR_SHARE: 0.05,
  // What each player and pick actually trades for, per league format, built
  // daily (scripts/build-grade-values.js); the grade's values (Vault.gradeValue).
  GRADE_VALUES_URL: 'data/grade-values.json',
  // LEGACY REFERENCE ONLY — old accepted-trade package model (Vault.tradeValueP,
  // Vault.tradeSideValues), retained for research / market summaries. Fair meant
  // what managers accept (user, 2026-10-09). A side is worth (sum of
  // value^p)^(1/p); p is read from this table by the trade's best piece (rows,
  // values) and how close the best piece on the other side is to it (columns,
  // closeness: 0.4 = 40% as valuable), straight lines between the points (best
  // piece in ln(value)). Higher p: extra pieces count for less. Fitted on
  // 725,008 completed Sleeper dynasty trades before June 2026 so the median
  // accepted trade in each cell reads even (VaultValues fair-curve2.js); on the
  // 275,293 trades since, it calls 70% Fair against 64% for the curve it replaces
  // (best piece only, at 1.5x) and 30% for KTC's calculator, and a star sold for
  // clearly smaller pieces (60-80% as valuable) 76% Fair against 43%. Results
  // (points afterward, playoffs against the odds) were as good or better. When
  // the pieces coming back are far below the best piece, extra pieces count
  // nearly in full; when one is close to it, extras count for little.
  // Replaces STAR_BONUS 1.5 (2026-10-08), which was set by results that turned
  // out too weak to choose a strength once split by how close the pieces are.
  // Pieces a side sends beyond one more than it gets back count at this share
  // of their value (Vault.tradeSideValues): every extra small piece costs the
  // other team a roster spot. On the fair curve alone, accepted one-for-many
  // trades read the pile as worth too much (1-for-3 by 8%, 1-for-4 by 16%,
  // 1-for-5+ by 25%, Fair 55% / 34% / 15%); fitted on trades before June 2026
  // (25% for every extra piece fits as well as separate shares), the trades
  // since read 84% / 82% / 74% Fair, 2-for-4 and 2-for-5+ improve, and every
  // other shape is unchanged (VaultValues many-pieces-fit.js RULE=excess).
  EXTRA_PIECE_WEIGHT: 0.25,
  // The verdict's value read, beyond the price (2026-10-18, VaultValues
  // drift-model.js / drift-tune.js on 2.2M team-sides from 2024 and 2025): at the
  // same trade value, picks gained on players (the side that got only picks for
  // players: ahead a year later 59% of the time, 77% two years on; KTC's scale is
  // relative, and every new rookie class pushes existing players down), and
  // consolidating into a best piece under 3,000 lost (39% ahead). Neither is in
  // timeline fit already (it adds nothing to either once they're counted). Sizes
  // chosen by how well the verdict then tracked value later, each season checked
  // on its own; contenders' playoff read barely moves. The price (Fair / Lopsided /
  // Unfair) stays on KTC: these move only "is it good for you".
  PICK_DRIFT_PCT: 5,
  CHEAP_CONSOLIDATION_PCT: -10,
  // Since 2026-10-25 (user picked the S-curve) it fades with the best piece's value v
  // instead of stopping at 3,000: CHEAP_CONSOLIDATION_PCT / (1 + (v / HALF)^4), about
  // full under 2,500, half at 4,000, −2.9 at 5,000, −1.6 at 6,000. VaultValues
  // uneven-taper-test.js (2.68M team-sides): value later 41.1 → 41.8 (2025) and
  // 33.7 → 34.8 (2024), uneven trades 42.1 → 43.3 / 35.9 → 37.9, as good as a cliff
  // at 4,000 without a 3,999 player costing 10% and a 4,001 nothing; contenders'
  // playoffs read 9.3 → 9.1 / 10.4 → 10.2. At a Fair price, upgrades into a best
  // piece under 4,000 came out ahead later only 28% of the time.
  CHEAP_CONSOLIDATION_HALF: 4000,
  // Added 2026-10-19 on the full pool (2.68M team-sides, VaultValues
  // research-batch.js / drift-tune2.js), each held in 2024 and in 2025: at the
  // same price, a side whose best piece was a RB, WR or TE aged 27+ came out
  // behind (RB −10% / −5% two years / one year on, WR −8% / −5%, TE −7% / −8%),
  // and in straight swaps the side getting the WR came out about 8% behind.
  // Sized below what was measured (the WR gap could be a market cycle). A TE boost
  // helped one season and hurt the other, so it's left out.
  // How far behind (trade value, %) a manager in this spot typically goes in a trade
  // they accept, by their side's shape: role (1-for-1, they consolidate, they get
  // more pieces, even 2+ each) | any pick in the trade | best piece band (under
  // 3,000 / 3,000-6,000 / 6,000+). The median of 1,312,654 sides that came out
  // behind in accepted 2024-2025 trades (VaultValues accept-by-shape.js, 2026-10-19).
  // Replaces one 12% for every trade: multi-piece deals run 5-9%, 1-for-1s 13-21%.
  // Capped at ACCEPT_BEHIND_MAX so a reading never promises a lopsided deal.
  ACCEPT_BEHIND: {"one|0|0":14.7,"one|0|1":13.1,"one|0|2":12.6,"one|1|0":21.2,"one|1|1":17.1,"one|1|2":26.7,"cons|0|0":8.8,"cons|0|1":6.7,"cons|0|2":5.2,"cons|1|0":7.4,"cons|1|1":7.4,"cons|1|2":6.4,"more|0|0":4.9,"more|0|1":4.7,"more|0|2":6.9,"more|1|0":4.9,"more|1|1":5.8,"more|1|2":8.1,"even|0|0":8.9,"even|0|1":6.3,"even|0|2":6,"even|1|0":9.2,"even|1|1":7,"even|1|2":6.8},
  ACCEPT_BEHIND_MAX: 20,
  // Out of the race: in season, a team under this % playoff odds gets no credit or
  // blame for this season's points in its verdict (2026-10-20, VaultValues
  // out-of-race.js, 2024-2025 in-season trades). For contend/flexible teams under
  // 5%, the points part of the score tracked how the trade turned out for playoffs
  // (r 0.03) and titles (0.02) barely at all, and it made the score track value
  // later worse (0.46 -> 0.36); teams that far out sold 5+ points a week in 24% of
  // their trades, playoff-bound contenders in 2%.
  OUT_OF_RACE_PCT: 5,
  // The verdict's value read on KTC prices only (2026-10-27, user: "forget about our
  // values"; replaces the 35% blend with Vault values). Each piece's price is stretched
  // around 5,000 (price x (price / 5,000)^(VERDICT_STRETCH - 1): stars count more, small
  // pieces less) and moved by position and age (VERDICT_PIECE_ADJUST, in logs: the
  // pattern the Vault-values blend had, fitted on every priced piece of 2025 trades).
  // VaultValues verdict-ktc-formula.js, 1.58M 2025 and 1.62M 2026 team-sides, rank corr
  // against the blend: 2025 playoffs vs odds 5.2 vs 4.3, weekly points 8.6 vs 7.4, value
  // later 39.0 vs 40.6; 2026 weekly points 6.3 vs 6.0, value since 63.8 vs 59.7
  // (rebuilders 70.4 vs 62.2). 1.25 led for contenders and flexible teams; 1.5 and 1.75
  // helped rebuilders' 2026 value a little more and contenders less. The price (Fair /
  // Lopsided / Unfair) stays on KTC and market prices; Trade Grades stay KTC-only.
  VERDICT_STRETCH: 1.25,
  VERDICT_PIECE_ADJUST: { QB: 0.060, RB: 0.022, TE: -0.068, pick: -0.049, perYearOver25: 0.007, vet27: 0.016, qb32: -0.019 },
  AGE_CLIFF_PCT: -5,
  // Rebuilding and flexible teams (2026-10-24, VaultValues age-tune.js): at −10 the
  // verdict tracked value later better in both seasons (rank corr 2025 41.0 → 41.3,
  // 2024 32.8 → 33.8, rebuilders 49.8 → 50.6). Contenders stay at −5: a stronger cut
  // there hurt how well their verdict tracked playoffs (vets do help this season).
  // The long view backs it for RBs and WRs: 2021-2023 player trades at an even price,
  // RB/WR 27-28 lost 15-17% over four years (TEs that age held up).
  AGE_CLIFF_PCT_LONG: -10,
  // Getting fewer pieces than you send (any price), for rebuilding and flexible teams
  // (2026-10-24, VaultValues cons-tune.js; verdict-audit: Slight edge+ sides that got 1
  // for 2+ ended 10%+ behind 25% of the time, 2+ for 1 only 6%). At −6 value later
  // tracked better in both seasons (2025 41.3 → 42.0, 2024 33.8 → 35.7, rebuilders
  // 50.6 → 52.7); contenders stay at 0: consolidating helps this season's lineup, and
  // a cut there hurt how their verdict tracked playoffs. Getting more pieces is +6.
  CONSOLIDATION_PCT_LONG: -6,
  // Flexible teams get the value tilts (picks, cheap consolidation, age cliff, WR,
  // consolidation) at half strength (2026-10-24, user chose 50%; VaultValues
  // verdict-tilt-flex.js, 313,576 flexible 2025 team-sides): at full strength their
  // verdict tracked value later best (49.2) but playoffs vs odds barely (3.1, against
  // 11.2 without tilts) and weekly points 7.6 (17.7). At half: 43.6 / 7.4 / 13.1.
  // Contenders (playoffs 10.8 → 10.1 with tilts) and rebuilders keep full strength.
  FLEX_TILT_SCALE: 0.5,
  AGE_CLIFF_AT: 27,
  WR_DRIFT_PCT: -3,
  FAIR_CURVE: {
    values: [1500,2500,3500,4500,5500,6500,7500,8500,9500],
    closeness: [0.4,0.55,0.65,0.75,0.85,0.95],
    p: [
      [1.2,1.2,1.5,1.95,2.95,6],
      [1,1.15,1.45,1.95,2.5,5.5],
      [1,1.1,1.45,1.75,2.3,4.25],
      [1,1.15,1.45,1.75,2.1,3.9],
      [1,1.2,1.45,1.7,2.05,3.25],
      [1,1.25,1.55,1.9,2.3,2.9],
      [1,1.4,1.7,2,2.15,2.5],
      [1.2,1.6,1.8,1.9,1.95,2.15],
      [1.4,1.65,1.75,1.75,1.85,2.15]
    ]
  },
  // Playoff and title odds, corrected by how often teams really made it
  // (Vault.calibrateOdds). Fitted 2026-10-08 on 9,464 in-season team-weeks of
  // real 2025 leagues (VaultValues odds-calibration.js, held-out half checked):
  // the raw odds were close but a little too sure at the low end (teams given
  // ~10% made the playoffs 19% of the time).
  // Early and late picks against mid, by round: what managers really pay
  // (VaultValues pick-tiers.js, 2026-10-08: real 2025 trades where the pick was
  // the main piece). A pick's tier comes from its original team's projected
  // finish, and that projection holds only so often (projected-early 1sts
  // landed early 47% of the time, projected-late 73%), so managers pay less
  // spread than KTC's prices: an early 1st 1.10x mid (KTC 1.17x), a late 1st
  // 0.97x (KTC 0.94x); late 2nds went for the same as mid (1.01x). Rounds
  // without enough trades keep KTC's own prices.
  // A rebuilding team's verdict: value 70, roster fit 15, timeline 15, the same
  // blend as the others. On 2026-10-08 timeline was dropped (85/15/0) because
  // getting younger seemed to lose value a year later; that test counted a pick
  // whose draft had since happened as worth nothing, so every side that got
  // picks looked like it lost. Valuing it as the rookie it became (2026-10-09,
  // 15,221 rebuilding sides, 2024 and 2025): at an even price, rebuilders who got
  // much younger were still ahead later 62% of the time against 43% for those
  // who got older, and 70/15/15 ranks rebuilders' outcomes better in both halves
  // of the leagues (AUC 0.733 vs 0.725) with tiers further apart (Great 88%
  // ahead, Terrible 13%; were 86% and 17%).
  REBUILD_READ_WEIGHTS: { value: 70, roster: 15, timeline: 15 },
  PICK_TIER_SPREAD: { 1: { early: 1.10, late: 0.97 }, 2: { early: 1.08, late: 1.00 } },
  // Checked 2026-10-17 on 949,362 in-season team-sides (judged 2024-2025 backfill,
  // VaultValues odds-check.js): average miss 0.7 pts (playoffs), 1.0 (titles). Teams
  // that trade win titles a bit more often than their odds in every band (selection:
  // active managers), so a refit on those sides (odds-refit.js) was not applied.
  ODDS_CALIBRATION: { playoffs: { a: 0.88, b: 0.12 }, title: { a: 0.76, b: -0.22 } },
  PROJECTIONS_URL: 'data/projections.json',
  // How many future draft years to track as tradeable assets. The actual starting
  // year is computed at runtime by Vault.futurePickYears — NOT hardcoded here —
  // because whether the CURRENT season's picks still count as "future" flips the
  // moment that season's rookie draft happens. Before the draft, this season's
  // picks are real, tradeable, KTC-priced assets (excluding them used to silently
  // price them at $0 everywhere). After the draft, they've already turned into
  // rostered players and showing them as still-available future picks is a phantom
  // asset that shouldn't be on anyone's roster or price into their team value.
  PICK_YEARS_WINDOW: 4,
  PICK_ROUNDS: [1, 2, 3, 4],
  // Typical falloff age per position (the age production tends to start declining)
  // and the per-year decay rate past it, once it does — used by contentionWindow's
  // 5-year projection so aging is modeled per-position, not by one flat team-wide cutoff.
  POSITION_DECAY: { RB: [26, 0.85], WR: [27, 0.92], QB: [30, 0.96], TE: [28, 0.93] },
  // What the player taken at each rookie-draft slot scored, PPR points a game in
  // games played (0 if he never played), in his 1st, 2nd and 3rd season: 61,730
  // rookie drafts of the 2023-2025 classes from the crawl, Sleeper's season stats
  // (VaultValues rookie-years.js, 2026-10-24). Slots as Vault.ktcPickSlot maps them.
  ROOKIE_PPG: {
    '1.early': [13.8, 15.4, 15.8], '1.mid': [10.9, 13.0, 13.4], '1.late': [9.9, 10.1, 10.2],
    '2.early': [8.8, 9.1, 8.2], '2.mid': [6.5, 7.6, 7.0], '2.late': [5.3, 6.4, 6.4],
    '3.early': [5.1, 5.9, 5.7], '3.mid': [4.9, 5.6, 4.4], '3.late': [4.7, 5.3, 4.0],
    '4.early': [4.4, 4.7, 4.4], '4.mid': [4.1, 4.0, 4.9], '4.late': [3.9, 3.3, 5.1]
  },
  // The NFL's top N RB/WR/TE by PPR points a game (4+ games), averaged over 2024 and
  // 2025: puts ROOKIE_PPG on a league's own scoring (Vault.contentionWindow).
  ROOKIE_PPR_TOP: { 40: 17.07, 60: 15.79, 80: 14.77, 100: 13.89, 120: 13.07, 140: 12.32, 160: 11.66, 200: 10.46 },
  // Value Based Adjustment: boosts assets above VBA_REFERENCE, discounts those
  // below it, so a single elite piece outweighs several mid-tier pieces summing
  // to the same raw value. Fitted against a real KeepTradeCut trade-calculator
  // comparison (Ja'Marr Chase vs. DeVonta Smith + Brock Purdy, which KTC itself
  // flagged with a +5239 "Value Adjustment" on Chase, a ~53% premium) rather
  // than picked by feel — see Vault.adjustedValue.
  VBA_REFERENCE: 5500,
  VBA_EXPONENT: 1.7,
  // KeepTradeCut's own consolidation-adjustment curve (Vault.consolidationAdjustment)
  // normalizes against roughly the highest single value on their whole site plus a
  // small buffer (their live code: top player's value + 100, which sits right at
  // 10099 given KTC's scale tops out at 9999) — our KTC-sourced data shares that
  // same 0-9999 scale, so the same constant applies without needing to look it up
  // fresh from our own dataset every time.
  CONSOLIDATION_GLOBAL_MAX: 10099,
  // How lopsided accepted trades get, for the "acceptable" read
  // (Vault.acceptability): % off on trade value at each percentile (pcts), by
  // kind (1-for-1, uneven piece counts, even with 2+ each) and the best piece's
  // KTC value (bands). Accepted trades from Sleeper dynasty leagues since 2025-10-06, on the
  // fair curve (VaultValues acceptable2.js, 2026-10-09).
  ACCEPTED_TRADES: {"since":"2025-10-06","pcts":[50,60,70,75,80,85,90,92.5,95,97.5,99],"bands":[0,3000,6000],"kinds":["one","uneven","even"],"n":[[75033,98148,6430],[40357,236317,106875],[7413,70875,27327]],"cuts":[[[13.9,18.6,24.4,27.8,31.6,36.7,45,50.8,60,81.1,109.9],[13.2,17.2,22.7,26.3,30.7,36.1,44.2,50.1,60.5,78.2,102.2],[13.7,17.8,22.8,25.4,29.1,35.3,46.2,53.7,72.3,107.3,125.9]],[[7.1,9.6,13.5,16.3,21.6,29.9,44.2,53.5,66.2,90.6,120.1],[7.5,9.9,13.3,15.9,19.1,23.5,30.5,36.4,46.6,67.2,100.7],[7.2,9.3,12,13.7,15.8,18.3,22,24.6,28.5,36.2,49.1]],[[6.3,8.6,11.1,13.3,15.6,18.8,23.2,26.6,30.9,38.5,51.7],[6.4,8.3,11,12.6,14.6,17.3,21.1,23.9,27.8,34.6,45.9],[5.5,7.1,9.2,10.6,12.3,14.6,18.1,20.6,24.5,31,39.9]]]},
  // How consolidating worked out a year later, for the calculator's advice line:
  // share of teams that got fewer pieces and were ahead on trade value 12 months
  // on, by their best piece's KTC value (rows, from bands) and the raw KTC value
  // they gave per value they got (columns, from ratios). Recomputed 2026-10-09 on
  // the site's trade value (fair curve, extra pieces, KTC values) with a pick
  // whose rookie draft has since happened valued as the rookie it became (before,
  // such trades were dropped: 118,267 trades on the earlier curve) (VaultValues payoff.js).
  CONSOLIDATION_PAYOFF: {
    trades: 489557,
    bands: [0,3000,5000,7000],
    ratios: [0,1.15,1.4,1.7,2.2],
    ahead: [[53,35,25,14,6],[62,42,28,17,8],[62,45,31,21,10],[69,54,49,44,34]]
  },
  // Sleeper injury statuses that mean "out for weeks, not days" (NFL injured
  // reserve, PUP, suspended, did not report). How long a player is out comes
  // from Sleeper's weekly projections (Vault.seasonLineupDetail); this list only
  // labels players when there are none, like the offseason.
  SIDELINED_STATUSES: ['IR', 'PUP', 'Sus', 'DNR'],
  // How much a position's need/surplus status (see Vault.positionalProfile) scales
  // an asset's value to the team involved — a real need is worth more than sticker
  // price to the team receiving it (or costs more than sticker price to give up),
  // a surplus position is worth less either way. Applied per-asset so the swing
  // scales with the asset's own value, not a flat bonus regardless of size.
  POS_NEED_MULTIPLIER: 1.15,
  POS_SURPLUS_MULTIPLIER: 0.85,
  // How much of the incoming-surplus penalty above still applies to a REBUILDING
  // team specifically (see Vault.positionalFitNotes) — a rebuild is banking future
  // value, not fielding this year's roster, so "already deep here" shouldn't cost
  // it much. Dampened, not zeroed: a real dump of redundant depth is still weaker
  // value than the same dollars at a real need, just not penalized as if the team
  // were trying to win now with a bloated position group.
  REBUILD_SURPLUS_DAMPEN: 0.3,
  // How much the "leaves this team thin" outgoing-need penalty still applies when
  // the departing player is priced mostly on upside, not current production (see
  // Vault.positionalFitNotes) — the roster-body-count check that drives "need"
  // can't otherwise tell a real starter from a stash apart; this is the same
  // dampening idea as REBUILD_SURPLUS_DAMPEN, just gated on the ASSET's own
  // price/production gap instead of the team's timeline.
  SPECULATIVE_NEED_DAMPEN: 0.3,
  // Same idea, along a different axis: does the asset TYPE fit the team's timeline
  // (see Vault.teamMode)? A rebuilder should read a pick or a young player as worth
  // more than sticker price — that's exactly what they're stockpiling for — and a
  // proven veteran as worth less, regardless of value fairness on paper. A contender
  // gets the opposite: proven production is worth more, picks/youth worth less,
  // since they can't play a draft pick this season. See Vault.archetypeFitNotes.
  ARCH_FIT_MULTIPLIER: 1.15,
  ARCH_MISFIT_MULTIPLIER: 0.85,
  // "Young" vs. "proven veteran" is position-specific — a 25-year-old WR is in his
  // prime, not a rebuild-only asset the way a 25-year-old RB is closer to the cliff.
  // `veteran` reuses the exact decline-onset ages contentionWindow() already applies
  // (RB>26, WR>27, QB>30, TE>28) — a player who's started declining is unambiguously
  // no longer a development asset. `young` sits a few years earlier, at roughly the
  // end of a rookie contract. Ages in between are prime years: good for either
  // timeline, so archetypeFitNotes doesn't penalize or reward them either way.
  ARCH_AGE_BANDS: {
    QB: { young: 26, veteran: 30 },
    RB: { young: 23, veteran: 26 },
    WR: { young: 24, veteran: 27 },
    TE: { young: 24, veteran: 28 }
  },
  ARCH_AGE_BAND_DEFAULT: { young: 24, veteran: 28 },
  // Fair/Lopsided/Unfair cutoffs for the value-diff %, shared by the Trade
  // Calculator and Trade Grades. Originally 6/15 (picked by feel), then 10/35 —
  // both calibrated against the same ~25,000 real completed trades pulled from
  // KeepTradeCut's trade database (data/ktc-trades.json), resolved via whatever
  // value-diff formula was live at the time, to land on a real, non-arbitrary
  // target: ~27% of real, mutually-agreed trades read as "Fair," ~31% as
  // "Lopsided" (the shape a manually-picked 6/15 badly missed, calling 62% of
  // real trades "Lopsided").
  //
  // Re-run after Vault.consolidationAdjustment (the KTC-algorithm port) replaced
  // the old VBA curve as the value-diff basis here — the two formulas don't
  // distribute the same way. Consolidation-adjusted, real trades run WIDER
  // (median ~27% off vs. the old curve's ~21%) because it correctly stops
  // touching evenly-matched-piece-count trades at all (avg ~18% off vs. the old
  // curve's ~23% — that noise was the old per-asset curve reacting to raw value
  // even when there was no real piece-count asymmetry to reward) while applying
  // real, much bigger swings specifically to 1-for-several trades (avg ~50% off
  // vs. the old curve's ~37%). Reusing 10/35 against this wider distribution
  // over-called Lopsided (38.8% of real trades, vs. the 30.3% target) and
  // under-called Fair (19.3% vs. 27.1%). 14/41 reproduces the original real-world
  // target almost exactly (27.2%/42.4%/30.4%).
  // Provisional legacy cutoff values: the old historical calibration used the
  // package curve, not additive market prices. We retain the familiar thresholds
  // for continuity but do not claim they are re-fitted to the new price model.
  FAIR_PCT: 14,
  LOPSIDED_PCT: 41,
  // Fit score (see analyzeSide's res.fit / gradeTrade's combinedFit) a side needs
  // to clear before a trade that's already Fair-by-value gets called out as
  // "Great" (both sides clear it) or "Good" (one side does) instead of plain
  // "Fair". Same threshold headline()/historyVerdict() already used for their own
  // good()/bad() reads, just centralized so Vault.fairnessBucket can share it.
  GOOD_FIT_THRESHOLD: 2,
  // The verdict's tiers, best first: a score at or above min gets the tier
  // (Vault.verdictTier). Set 2026-10-08 from what really happened on each side
  // of 13,886 real trades in 1,319 completed 2025 Sleeper dynasty leagues, each
  // judged as its league stood that day with that week's projections
  // (VaultValues scorecard, held-out half checked): a score just past +3 turned
  // out a coin flip, so a plain "Good trade" needs +15 and +10 to +15 is only a
  // Slight edge; -3 to -6 did no worse than a Toss-up. Each tier in order in
  // every format. record: that tier's real track record by timeline, for the line
  // under the verdict: the share of sides still ahead on value a year later, by
  // timeline, on trade value (KTC today on the trade value curve, like the
  // grade; raw KTC sums, used at first, favored whoever got more pieces).
  // Recomputed 2026-10-09 on the fair curve (VAULT_CONFIG.FAIR_CURVE), contenders'
  // 2 per point and rebuilding's value 70 / roster 15 / timeline 15, with a pick
  // whose draft has since happened valued as what it became (the average rookie
  // taken in that round; earlier records counted it as nothing, which made every
  // side that got picks look like it lost). Rebuilding and flexible: share still
  // ahead on value a year or more later (VaultValues ladder-at-strength.js
  // CURVE=site REBUILD_W=70,15,15). Contending: made the playoffs this many
  // points more (or less) often than its odds the day of the trade said
  // (contender-value-weight.js CURVE=site); a contender's verdict is mostly this
  // season's points, so value a year later was the wrong scorecard (it read 66%
  // ahead for Great, 32% for Terrible, out of order). From
  // each trade's pieces (the pull's stored value % had about 23% of trades with
  // one side at zero), pooled over 2024 and 2025: the two seasons agree within a
  // few points at every tier. Tested and left out: a penalty
  // for contenders buying older players (they did better, not worse) and for a
  // Superflex team selling its 3rd QB (the verdict already reads it). Only the
  // value share is quoted: a tier's average points (contenders' Bad trade tier
  // averaged +1 a week) read as a contradiction next to this trade's own points.
  // level: the coarse read colors and the offered-to-you summary go by.
  // Re-measured 2026-10-27 with the verdict on KTC prices only (stretch + position/age,
  // VaultValues verdict-records.js): 2,684,852 team-sides of 2024-2025 trades, value
  // later at 2026-10-06. Every tier is within about a point (contend) or 3 points of
  // share (rebuild, flexible) of the blend's, and 2024 and 2025 agree.
  // Re-measured again 2026-10-19 on the finished backfill: 1,342,426 trades,
  // 2,684,852 team-sides from 64,898 leagues; contenders who trade beat their odds
  // by 2.1 points on average. The earlier pass (below) was on part of 2024.
  // Re-measured 2026-10-17 on the full backfill: 1,028,227 trades, 2,056,454
  // team-sides from every crawled 2024 and 2025 league (VaultValues
  // new-data-studies.js), verdicts re-scored with today's math. 2024 and 2025 agree,
  // and Superflex and 1QB agree, at every tier. Contending is now quoted against
  // the average contender that traded, not against its odds alone: teams that
  // trade at all beat their odds by 2.3 points on average (active managers), which
  // made a Toss-up read "3 points more often than their odds".
  VERDICT_TIERS: [
    { key: 'great', min: 25, label: 'Exceptional', level: 'good', record: { contend: 7.0, rebuild: 0.85, flexible: 0.82 } },
    { key: 'good', min: 15, label: 'Good', level: 'good', record: { contend: 3.6, rebuild: 0.77, flexible: 0.68 } },
    // Slight edge from +6 (was +10, 2026-10-18): on the full backfill, scores of -6 to
    // +6 came out a coin flip (40-58% ahead on value later) but +6 to +10 came out
    // ahead 61%, with Slight edge rather than Toss-up. About 1 verdict in 10 moved.
    { key: 'slight', min: 6, label: 'Slight edge', level: 'good', record: { contend: 2.2, rebuild: 0.67, flexible: 0.63 } },
    { key: 'tossup', min: -6, label: 'Fair', level: 'tossup', record: { contend: 0.3, rebuild: 0.48, flexible: 0.49 } },
    { key: 'leansbad', min: -15, label: 'Slight loss', level: 'bad', record: { contend: -3.5, rebuild: 0.33, flexible: 0.37 } },
    { key: 'bad', min: -25, label: 'Bad', level: 'bad', record: { contend: -5.8, rebuild: 0.24, flexible: 0.30 } },
    { key: 'terrible', min: -Infinity, label: 'Terrible', level: 'bad', record: { contend: -16.1, rebuild: 0.16, flexible: 0.18 } }
  ],
  // Depth (Vault.missedGameCost): weeks each starter is out a season, bye
  // included. Measured, not guessed: across 2018-2025 fantasy starters (top 24
  // QB / 36 RB / 48 WR / 18 TE by points per game) missed 2.4 games plus the bye,
  // about 3.4 weeks, nearly the same at every position. Spread over
  // DEPTH_SEASON_WEEKS for a per-week figure.
  DEPTH_MISSED_GAMES: 3.5,
  DEPTH_SEASON_WEEKS: 17,
  // In season, this season's lineups are built week by week from Sleeper's
  // weekly projections (Vault.seasonLineupDetail), so byes are already counted
  // and depth only has to cover the injuries nobody knows about yet.
  DEPTH_BYE_WEEKS: 1,
  // In the grade and Trade Coach, a point of depth counts this many times a point
  // of healthy-lineup gain: thin depth is a risk, not just an average (about 1 in 6
  // starters misses 6+ games a season), and managers should very much value it.
  // The This season odds use plain expected points (weight 1).
  DEPTH_FIT_WEIGHT: 2,
  // Overall fairness = a weighted blend of three factors (see
  // Vault.blendedFairness): KTC value, roster fit (positional need + lineup
  // PPG/VORP shift), and timeline (age/picks vs. each team's mode, archetype,
  // contention window). Weights sum to 100. Picked by running every weighting
  // over ~2,100 plausible trades in this league — at 70/15/15, 3.7% of grades
  // move (always by one step), 80/10/10 barely registered (1.8%), 60/20/20
  // started flipping which team a trade favors (4.6%).
  FAIRNESS_WEIGHTS: { value: 70, roster: 15, timeline: 15 },
  // Season simulation: how much a team's actual points this season count
  // toward its strength for the games left, next to its projected best
  // lineup. Weight = weeks played / (weeks played + this), so actual scoring
  // counts for a third after 2 weeks, half after 4, two thirds after 8.
  ACTUAL_POINTS_WEEKS: 4,
  // Converts a net fit-point gap between the two teams into "% off" units so it
  // can blend with value — each is the value gap's 75th-percentile spread
  // divided by that factor's own, from the same calibration sample.
  ROSTER_FIT_SCALE: 6.17,
  TIMELINE_FIT_SCALE: 10.47,
  // Each factor is clamped to ±this before blending — timeline in particular can
  // spike (a contender's franchise QB for a rebuilder's 1st scored 157), and
  // one factor shouldn't be able to swamp the other two. Same as the bar's scale.
  FAIRNESS_FACTOR_CAP: 60,
  // How many percentile points apart a player's value-rank and PPG-rank at their own
  // position (see buildLeagueTeams' valueRiskGap) have to be before it's worth
  // calling out as a real disagreement rather than the normal noise between two
  // independently-sourced numbers. 35 was picked by inspecting the real spread of
  // gaps across this league's actual rostered players — modest, expected gaps (like
  // a rookie slightly outprojecting a veteran QB at a similar price) mostly land
  // under 20; genuinely notable cases (an aging star WR still producing near the
  // top of the position on a bottomed-out trade price, or a rookie stash priced on
  // pure potential with next to no projected production yet) start around 35-40+.
  VALUE_RISK_GAP: 35,
  // Trailing window for Vault.priceVolatilityPct / buildPlayerVolatilityMap — matches
  // trade.html's TREND_WINDOW_DAYS (the "up/down over the last 90 days" arrow), so a
  // volatile asset's badge and its trend arrow are reading the same stretch of time.
  PRICE_VOLATILITY_WINDOW_DAYS: 90,
  // Minimum daily price points required before priceVolatilityPct trusts a coefficient
  // of variation enough to report it — below this, a couple of noisy data points could
  // swing the number wildly and the asset just gets treated as "no signal" instead.
  PRICE_VOLATILITY_MIN_POINTS: 8
};

/* ---------- League ID handling (shared across every page) ---------- */
const Vault = {
  // Red-yellow-green, same colors as the Trade Calculator/Trade Grades fairness bar
  // — a solid color picked by where a value falls in the OBSERVED min-max range for
  // its column/stat (like a spreadsheet's color-scale conditional formatting), not
  // a fixed gradient. A fixed gradient looks almost the same color on every row
  // whenever real values cluster tightly near the top (the normal case), since the
  // visible sliver is always just its yellow-green tail end. Takes `t` already
  // normalized 0-1 by the caller (this team's value mapped into the observed
  // min-max range for whatever stat is being colored) — shared by League Overview
  // and Team Analyzer so both read the same standing the same way.
  heatColor(t) {
    t = Math.max(0, Math.min(1, t));
    const stops = [[251, 113, 133], [251, 191, 36], [52, 211, 153]]; // rose-400, amber-400, emerald-400
    const seg = t < 0.5 ? 0 : 1;
    const local = t < 0.5 ? t / 0.5 : (t - 0.5) / 0.5;
    const [r1, g1, b1] = stops[seg], [r2, g2, b2] = stops[seg + 1];
    const mix = (a, b) => Math.round(a + (b - a) * local);
    return `rgb(${mix(r1, r2)},${mix(g1, g2)},${mix(b1, b2)})`;
  },

  // Storage access is guarded everywhere below: it can throw in private windows
  // or with site data blocked, and a shared link still has to open.
  // A signed number the way the site writes them: "+1,234", "−0.8" (a real
  // minus sign), and no sign at all when it rounds to zero ("0.0", never
  // "−0.0"). `fmt` formats the size, e.g. x => x.toFixed(1).
  signed(n, fmt = x => Math.round(x).toLocaleString()) {
    const s = String(fmt(Math.abs(n)));
    if (!/[1-9]/.test(s)) return s;
    return (n > 0 ? '+' : '−') + s;
  },
  // An unsigned number that can still go negative (a team's VORP): "57.2",
  // "−9.2", with the same real minus sign.
  num1(n) {
    const s = Math.abs(n).toFixed(1);
    return (n < 0 && /[1-9]/.test(s) ? '−' : '') + s;
  },

  getLeagueId() {
    const fromUrl = new URLSearchParams(location.search).get('league_id');
    if (fromUrl) {
      try { localStorage.setItem('vault_league_id', fromUrl); } catch {}
      return fromUrl;
    }
    let stored = null;
    try { stored = localStorage.getItem('vault_league_id'); } catch {}
    return stored || null; // none picked: tools send you to the home page (vault-nav.js)
  },
  setLeagueId(id) {
    try { localStorage.setItem('vault_league_id', id); } catch {}
  },

  /* ---------- "My team" ----------
     Which roster is yours, per league, so every page can open on it. An
     explicit pick (the nav's "Your team" menu) wins; otherwise it's matched
     from the Sleeper account you signed in with on the home page. Stored only
     in this browser. */
  getMyTeamId(leagueId = Vault.getLeagueId()) {
    try { return localStorage.getItem('vault_my_team_' + leagueId); } catch { return null; }
  },
  setMyTeamId(leagueId, rosterId) {
    try {
      if (rosterId) localStorage.setItem('vault_my_team_' + leagueId, String(rosterId));
      else localStorage.removeItem('vault_my_team_' + leagueId);
    } catch {}
  },
  setSleeperUserId(userId) {
    try { localStorage.setItem('vault_user_id', userId); } catch {}
  },
  getSleeperUserId() {
    try { return localStorage.getItem('vault_user_id'); } catch { return null; }
  },
  // teams: anything with rosterId + ownerId (buildLeagueTeams output, or raw
  // Sleeper rosters mapped to that shape). Returns the matching team or null.
  myTeam(teams, leagueId = Vault.getLeagueId()) {
    const picked = Vault.getMyTeamId(leagueId);
    const byPick = picked && teams.find(t => String(t.rosterId) === String(picked));
    if (byPick) return byPick;
    const uid = Vault.getSleeperUserId();
    const matches=uid?teams.filter(t=>!t.archived && (t.ownerId===uid||t.coOwners?.includes(uid))):[];
    return matches.length===1 ? matches[0] : null;
  },
  linkTo(page, id) {
    const lid = id || Vault.getLeagueId();
    return lid ? `${page}?league_id=${encodeURIComponent(lid)}` : page;
  },
  // The home page, set to come back here once a league is picked.
  pickLeagueLink() {
    const here = (location.pathname.split('/').pop() || 'app.html') + location.search + location.hash;
    return './?next=' + encodeURIComponent(here); // the home page (./, not index.html: some hosts drop the query when redirecting it)
  },

  /* ---------- formatting / string helpers ---------- */
  norm(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ''); },
  // Sleeper's spelling -> KTC's, where a name differs (2026-11-05). Without it the player has
  // no KTC value on a roster: Gainwell, on the user's own team, read 0 at 2,378. KTC's side, so
  // every saved value history keeps its key.
  _nameAlias: { 'chig okonkwo': 'chigoziem okonkwo', 'kenny gainwell': 'kenneth gainwell', 'zonovan knight': 'bam knight', 'matt hibner': 'matthew hibner', 'gabe davis': 'gabriel davis', 'nate carter': 'nathan carter' },
  normalizeName(s) {
    if (!s) return '';
    const name = s.toString().toLowerCase()
      .replace(/\./g, '')
      .replace(/'/g, '')
      .replace(/ jr$| sr$| ii$| iii$| iv$| v$/, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()
      .replace(/\s+/g, ' ');
    return Vault._nameAlias[name] || name;
  },
  clean(v) { return parseFloat(String(v || '').replace(/,/g, '')) || 0; },
  /* ---------- Value Based Adjustment (VBA) ----------
     Raw KTC values are linear/additive, but two 3000-value players aren't really
     equal to one 6000-value player — roster spots are scarce and depth is
     fungible in a way a true stud isn't ("consolidation premium").

     v1 of this anchored the boost to the top of the KTC scale (9999) and only
     ever discounted values below it — which meant a near-ceiling asset (e.g. a
     top-3 overall player already at ~9960) got almost no premium no matter how
     high the exponent went, exactly backwards from where a real premium matters
     most. Confirmed against KeepTradeCut's own trade calculator: they apply an
     explicit "Value Adjustment" that boosts a concentrated star well above its
     raw value rather than discounting the fragmented side, so v1 couldn't
     reproduce that shape at all.

     v2 instead boosts anything above VBA_REFERENCE and discounts anything below
     it, unbounded — so an elite asset's premium keeps growing the closer it gets
     to the top of the scale, instead of flattening out near a ceiling. */
  adjustedValue(v, k = VAULT_CONFIG.VBA_EXPONENT) {
    if (v <= 0) return 0;
    const ref = VAULT_CONFIG.VBA_REFERENCE;
    return ref * Math.pow(v / ref, k);
  },

  /* ---------- Consolidation adjustment (v3 — ported from KeepTradeCut's live calculator) ----------
     v2 above (adjustedValue) is a per-asset curve: every player gets a premium or
     discount based on their OWN value alone, independent of what they're being
     traded against. Comparing it against KeepTradeCut's real trade calculator
     (extracted directly from their live client-side JS — this isn't a guess, it's
     their actual formula) showed that's the wrong SHAPE entirely: KTC's own
     "Value Adjustment" pays out ~0% on a clean 1-for-1 of two $10,000 players, and
     ~0% on a 2-piece-for-2-piece trade too, but ~65-80% on a single elite piece
     against 2-4 fragmented pieces of similar raw total — it's a genuine "one true
     difference-maker beats several good-but-replaceable pieces" bonus, sized by
     the PIECE-COUNT MISMATCH between the two sides of a specific trade, not by any
     one asset's value in isolation. A pure per-asset curve structurally cannot
     reproduce that (it inflates a $10,000 player by the same amount whether he's
     traded 1-for-1 or 1-for-3), which is why this needs its own two-sided function
     instead of being folded into adjustedValue.

     Tested against KTC's live calculator across value tiers ($1,000-$9,500),
     piece-count ratios (1v2 through 2v3), and lopsidedness (holding one side fixed
     and sweeping the other's total from well-behind to well-ahead) — real examples:
       - 1-for-1, any value: ~0% (no piece-count asymmetry to reward)
       - 2-for-2, near-equal total: ~0-3%, suppressed to 0 (matched piece counts)
       - 1-for-2, near-equal total: ~66%, stable across the whole value range tested
       - 1-for-3: ~77%; 1-for-4: ~81% (bigger fragmentation gap = bigger bonus)
       - 2-for-3, near-equal total: ~40% (same +1-piece gap as 1-for-2, but a
         smaller bonus, since the consolidated side isn't down to one true
         difference-maker anymore)
       - Bonus peaks near a raw-value near-tie and decays hard as one side pulls
         further ahead on raw dollars — by ~40% ahead it's within noise, and KTC
         hides anything under ~3.3% of the combined total regardless.

     processVConsolidation(v, r) is KTC's per-player curve (r = the single highest
     asset value across BOTH sides of the trade, not just this side). The 10099
     term inside it is KTC's own hardcoded literal (confirmed directly from their
     live site.min.js — it's baked into their forward curve, not derived from
     anything we control), kept here as CONSOLIDATION_GLOBAL_MAX.

     Re-verified 2026-09-19 directly against KTC's real client-side source (fetched
     live, function-for-function) after finding a real bug: a 1-vs-9-piece trade
     (one elite RB vs. nine real 3rd-round picks) read as "Fair, 1.4% off" — which
     turned out to be genuinely correct, KTC's real site says the same thing at
     that exact piece count — but ONE more piece (1-vs-10) caused OUR port to
     collapse the bonus back to zero and swing wildly, which is NOT what the real
     site does; it keeps a smooth, sensible bonus. The earlier version treated
     KTC's real tie-break sub-branch (used whenever the ratio-based and raw-total-
     based comparisons disagree on which side is ahead) as an "unreachable
     recovery branch" and gave up (valid=false) instead of implementing it — it
     was very much reachable. Fixed by porting that branch for real (see
     Vault.consolidationAdjustment below), fuzz-tested against KTC's actual
     extracted source across 5,000 randomized trades (0 mismatches beyond
     Newton's-method rounding noise) before shipping. One more real fix from the
     same investigation: KTC's inverse solver (reverseAdjustNew) takes the trade's
     reference ceiling as `playersArray[0].value + 100` — the CURRENT highest-
     valued player in their whole universe, not the hardcoded 10099 the forward
     curve uses — so it drifts over time as prices move. Vault._globalMaxValue
     (set by buildKtcValueMap whenever current values are resolved) tracks this
     live instead of freezing it at whatever it happened to be when this was built. */
  processVConsolidation(v, r) {
    const g = VAULT_CONFIG.CONSOLIDATION_GLOBAL_MAX;
    return (0.1 * Math.pow(v / g, 1.4) + 0.7 * Math.pow(v / (1.05 * r), 1.25) + 0.2) * v;
  },

  // Is |x - y| within tolerancePct of (x + y)? Shared "close enough" check the
  // consolidation algorithm uses twice (once on raw totals, once on the per-player
  // curve sums) before deciding which side's total even qualifies for a bonus.
  checkEquality(x, y, tolerancePct) {
    x = Math.max(0, x); y = Math.max(0, y);
    const total = x + y;
    if (!total) return true;
    const pctOff = Math.min(100, Math.abs(x - y) / total * 100);
    return Math.round(pctOff * 10) / 10 <= tolerancePct;
  },

  // Inverts processVConsolidation for a fixed r: finds X such that
  // processVConsolidation(X, r) = target. Newton's method, same as KTC's own
  // solveForX. `globalMax` is the live reference ceiling (see the comment above
  // processVConsolidation) — a real, separate value from `r` (this trade's own
  // biggest asset), not the same number under two names.
  solveConsolidation(target, globalMax, r) {
    const f = x => (0.1 * Math.pow(x / globalMax, 1.4) + 0.7 * Math.pow(x / (1.05 * r), 1.25) + 0.2) * x - target;
    const fp = x => 0.24 * Math.pow(x, 1.4) / Math.pow(globalMax, 1.4) + 1.575 * Math.pow(x, 1.25) / (Math.pow(1.05, 1.25) * Math.pow(r, 1.25)) + 0.2;
    let x = 5 * target;
    for (let i = 0; i < 20; i++) {
      const dx = f(x) / fp(x);
      const next = x - dx;
      if (Math.abs(next - x) < 1e-8) return Math.round(next);
      x = next;
    }
    return Math.round(x);
  },

  /* Main entry point: two sides' raw asset values (VBA plays no part here — this
     works in raw dollars, matching KTC's own calculator), returns how much to add
     to each side's raw total, plus whether the bonus is meaningful enough to call
     out (KTC's own ~3.3%-of-combined-total display floor). Needs at least one side
     to have 2+ pieces (a clean 1-for-1 never qualifies, regardless of value) and
     both sides non-empty — on KTC's real site this gate lives in the CALLER
     (evaluateTrade only renders the adjustment when either side has 2+ pieces),
     not inside this function, but the effect is identical since nothing else here
     depends on it running unconditionally.

     Structure mirrors KTC's real adjustPackageNew exactly (verified live, see the
     comment above processVConsolidation): try the "both totals AND both curve-
     scored totals already roughly agree" case first (favor whichever side has the
     higher curve score); otherwise fall back to whichever side the RATIO of curve-
     score-to-raw-total favors, which can itself disagree with which side has the
     higher raw curve score — that disagreement is the tie-break branch, resolved
     by a second solve against which side's running total (real total, not curve
     score) is currently behind. Every failure path (a computed bonus that comes
     out negative, or one that exceeds MAXPLAYERVAL) falls back to no adjustment —
     KTC's real code computes something for the OTHER side in a couple of these
     cases too, but never displays it (see the display gate at the end), so the
     net externally-visible effect is the same as just not adjusting. */
  consolidationAdjustment(values1, values2, { oneForOne = false, referenceMax = Vault._globalMaxValue } = {}) {
    const zero = { adjust1: 0, adjust2: 0, display: false };
    if (!values1.length || !values2.length) return zero;
    if (!oneForOne && values1.length <= 1 && values2.length <= 1) return zero;
    const total1 = values1.reduce((s, v) => s + v, 0);
    const total2 = values2.reduce((s, v) => s + v, 0);
    if (!total1 || !total2) return zero;

    const globalMax = (referenceMax || (VAULT_CONFIG.CONSOLIDATION_GLOBAL_MAX - 100)) + 100;
    const r = Math.max(...values1, ...values2);
    const pv = v => Vault.processVConsolidation(v, r);
    const rawAdj1 = values1.reduce((s, v) => s + pv(v), 0);
    const rawAdj2 = values2.reduce((s, v) => s + pv(v), 0);
    const d = rawAdj1 / total1, u = rawAdj2 / total2;
    const gap = Math.floor(Math.abs(rawAdj1 - rawAdj2));
    const fairRaw = Vault.checkEquality(total1, total2, 5);
    const fairAdj = Vault.checkEquality(rawAdj1, rawAdj2, 5);
    const solve = target => Vault.solveConsolidation(target, globalMax, r);

    let adjust1 = 0, adjust2 = 0, valid = true;
    const favor1 = () => {
      const b = total2 + solve(gap) - total1;
      if (b > 0) adjust1 = b; else { adjust2 = -b; valid = false; }
    };
    const favor2 = () => {
      const b = total1 + solve(gap) - total2;
      if (b > 0) adjust2 = b; else { adjust1 = -b; valid = false; }
    };
    // Reached when the ratio (d vs u) and the raw curve scores (rawAdj1 vs
    // rawAdj2) disagree on which side is ahead — this is what our previous port
    // treated as unreachable and gave up on. `g` picks whichever side's actual
    // running total is currently behind; a second solve against the raw gap
    // between the two sides' curve scores decides the bonus. `side1Primary`
    // matches KTC's own two call sites (one from the d>u branch, one from the
    // u>=d branch), which check g===1 vs g===2 in opposite order and — a real
    // quirk in KTC's own code, reproduced exactly rather than "corrected" — the
    // "not capped" case of the secondary check credits the OTHER side, not the
    // one `g` identified as behind.
    const tieBreak = side1Primary => {
      let g = -1;
      if (total1 + adjust1 < total2 + adjust2) g = 1;
      else if (total2 + adjust2 < total1 + adjust1) g = 2;
      if (g < 0) { valid = false; return; }
      const w = solve(Math.abs(rawAdj1 - rawAdj2));
      if (!(w > 0)) { valid = false; return; }
      if (side1Primary) {
        if (g === 2) {
          const T = w - (total1 - total2);
          adjust2 = T;
          if (T <= 0) valid = false;
        } else {
          const T = w - (total2 - total1);
          if (T > 0) { if (T > VAULT_CONFIG.CONSOLIDATION_GLOBAL_MAX) valid = false; else adjust2 = T; }
          else adjust1 = -1 * T; // real quirk: credited to side 1 here, and still valid
        }
      } else {
        if (g === 1) {
          const T = w - (total2 - total1);
          adjust1 = T;
          if (T <= 0) valid = false;
        } else {
          const T = w - (total1 - total2);
          if (T > 0) { if (T > VAULT_CONFIG.CONSOLIDATION_GLOBAL_MAX) valid = false; else adjust1 = T; }
          else adjust2 = -1 * T; // mirror of the quirk above, credited to side 2
        }
      }
    };

    if (fairRaw && fairAdj) {
      if (rawAdj1 > rawAdj2) favor1();
      else if (rawAdj2 > rawAdj1) favor2();
    } else if (d > u) {
      if (rawAdj1 > rawAdj2) favor1();
      else tieBreak(true);
    } else {
      if (rawAdj2 > rawAdj1) favor2();
      else tieBreak(false);
    }

    const finalAdj = adjust1 || adjust2 || 0;
    if (!finalAdj) return zero;
    let display = valid;
    if (Math.abs(finalAdj / (total1 + total2)) < 0.033) display = false;
    return { adjust1, adjust2, display };
  },

  meanStd(arr) {
    const mean = arr.reduce((a, b) => a + b, 0) / arr.length;
    const std = Math.sqrt(arr.reduce((s, v) => s + (v - mean) ** 2, 0) / arr.length);
    return { mean, std };
  },

  // Use the configured field for the production threshold, including after
  // a trade. This is a strength comparison, not a division-aware seed.
  playoffLine(teams) {
    const field = Number(teams[0]?.playoffTeams);
    const playoffSpots = Number.isInteger(field) && field >= 2 && field <= teams.length
      ? field : Math.min(teams.length, Math.max(4, Math.ceil(teams.length * 0.6)));
    const sortedPPG = teams.map(t => t.opt).sort((a, b) => b - a);
    return { playoffSpots, playoffLine: sortedPPG[playoffSpots - 1] };
  },
  fmtInt(n) { return Number.isFinite(n) ? Math.round(n).toLocaleString() : '—'; },
  fmtFloat(n, d = 2) { return Number.isFinite(n) ? n.toFixed(d) : '—'; },
  escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, m => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]
    ));
  },

  // Sleeper's settings.type: 0 = redraft, 1 = keeper, 2 = dynasty. Everything this
  // app models — rebuild/contend archetypes, contention windows, 4-year pick-value
  // curves — only means anything for a dynasty league, so anything else needs to be
  // refused up front rather than quietly producing numbers that don't mean anything.
  isDynastyLeague(league) {
    return !!(league && league.settings && league.settings.type === 2);
  },

  /* ---------- Sleeper API ---------- */
  async fetchSleeperCore(leagueId, raceSnapshot=null) {
    // Only the current Playoffs render can supply this local snapshot.
    if(raceSnapshot && String(raceSnapshot.league?.league_id)!==String(leagueId))throw Error('Mismatched race snapshot');
    const [league, users, rosters, players, traded, draftRows] = await Promise.all([
      raceSnapshot?.league ?? Vault.sleeperJson(`https://api.sleeper.app/v1/league/${leagueId}`, 0),
      raceSnapshot?.users ?? Vault.sleeperJson(`https://api.sleeper.app/v1/league/${leagueId}/users`, 0),
      raceSnapshot?.rosters ?? Vault.sleeperJson(`https://api.sleeper.app/v1/league/${leagueId}/rosters`, 0),
      Vault.fetchSleeperPlayers(),
      Vault.sleeperJson(`https://api.sleeper.app/v1/league/${leagueId}/traded_picks`, 0),
      Vault.sleeperJson(`https://api.sleeper.app/v1/league/${leagueId}/drafts`, 0).catch(() => null)
    ]);
    if (!league || league.error) {
      Vault.leagueProblem('League not found', "Sleeper doesn't have a league with this ID. Check the ID, or pick your league again.");
      throw new Error('League not found. Double-check the league ID.');
    }
    if (!Vault.isDynastyLeague(league)) {
      Vault.leagueProblem('Not a dynasty league', `"${league.name}" is a redraft or keeper league. The Vault works with dynasty leagues only, where players and picks carry over from season to season.`);
      throw new Error(`"${league.name}" is a redraft/keeper league, not dynasty — The Vault only supports dynasty leagues.`);
    }
    return { league, users, rosters, players, traded, drafts: Array.isArray(draftRows) ? draftRows : [], draftsAvailable: Array.isArray(draftRows) };
  },

  // On a page that can't work without a dynasty league (its content wrapper has
  // data-league-required), swap the content for one clear card with a way out,
  // instead of a status line over empty tables. The page's own content is only
  // hidden, so its error handling still finds its elements.
  leagueProblem(title, text) {
    const wrap = document.querySelector('[data-league-required]');
    if (!wrap || document.getElementById('leagueProblem')) return;
    const esc = Vault.escapeHtml;
    wrap.style.display = 'none';
    wrap.insertAdjacentHTML('beforebegin', `<div id="leagueProblem" class="max-w-xl mx-auto px-4 py-16">
        <div class="card rounded-2xl p-6 sm:p-8 text-center">
          <h1 class="display text-[28px] text-zinc-100">${esc(title)}</h1>
          <p class="text-[14px] text-zinc-400 mt-3 leading-relaxed">${esc(text)}</p>
          <a href="index.html" class="inline-block mt-6 btn-gold-solid px-5 py-2.5 rounded-xl text-[14px]">Switch league</a>
        </div>
      </div>`);
  },

  // A league can carry multiple draft records for the same season (an abandoned
  // pre_draft placeholder alongside the real one, old startup drafts, etc.) — only
  // a completed draft whose round count matches the league's actual rookie-draft
  // length (PICK_ROUNDS) counts as "this season's rookie draft happened".
  seasonDraftComplete(drafts, season) {
    return (drafts || []).some(d =>
      String(d.season) === String(season) && d.status === 'complete' &&
      d.settings && d.settings.rounds === VAULT_CONFIG.PICK_ROUNDS.length
    );
  },

  // The years that are still real, tradeable future picks. Anchored to the current
  // season, not shifted forward once a draft completes — Sleeper's own pick
  // tracking for this league only goes out to season + (WINDOW - 1) regardless of
  // where the current season sits (confirmed: this league's picks only go through
  // 2029, not a rolling 2030 once 2026 drops off). A completed season's draft just
  // drops that one year from the fixed window instead of extending the far end.
  futurePickYears(league, drafts) {
    const season = +league.season;
    const window = Array.from({ length: VAULT_CONFIG.PICK_YEARS_WINDOW }, (_, i) => season + i);
    return window.filter(year => !Vault.seasonDraftComplete(drafts, year));
  },

  /* ---------- KeepTradeCut values ----------
     KTC has no public API; data/ktc-values.json is produced by scripts/fetch-ktc.js,
     run daily by .github/workflows/update-ktc.yml (KTC sends no CORS headers, so this
     can't be fetched client-side from a different origin). Matched by normalized name
     since KTC has no Sleeper IDs. */
  /* KTC's latest trades for one QB format (qbs: 2 = Superflex, 1 = 1QB), from
     the compact per-format file scripts/slim-ktc-trades.js writes daily, in the
     full file's shape: { updated, count (all formats), trades: [{ date, t1, t2,
     teams, qbs, ppr, tep, starters }] } with ids as strings. Falls back to the
     nothing if the slim one is missing (the full file isn't published since 2026-11-05). */
  async fetchKtcTrades(qbs) {
    try {
      const res = await Vault.publicDataResponse(`data/ktc-trades-${qbs === 2 ? 'sf' : 'oneQB'}.json`);
      if (res.ok) {
        const s = await res.json();
        return { updated: s.updated, count: s.total, trades: s.trades.map(([d, teams, ppr, tep, starters, t1, t2]) => ({ date: s.dates[d], teams, qbs, ppr, tep, starters, t1: t1.map(String), t2: t2.map(String) })) };
      }
    } catch (e) { console.warn('Slim KTC trades unavailable, loading the full file', e); }
    return { trades: [] };
  },

  // KTC values (data/ktc-values.json). The site used to offer our own values behind a
  // hidden ?values=vault switch; removed 2026-10-27 (user: "forget about our values").
  // Let the browser reuse validated HTTP responses across pages. Mutable price
  // sheets must be revalidated, not silently replaced by stale cached data.
  async publicDataResponse(url) {
    return fetch(url,{cache:'no-cache',signal:globalThis.AbortSignal?.timeout?.(20000)});
  },
  // Read only injury logs that actually exist. The index prevents optional
  // historical files (for example injuries-2025.jsonl) from producing 404s.
  async loadInjuryBooks(replayYears, fetchImpl) {
    const get = fetchImpl || fetch;
    const years = [...new Set((replayYears || []).map(Number).filter(y => Number.isInteger(y) && y >= 2018))];
    const books = new Map();
    if (!years.length) return books;
    const index = await get('data/history/injuries-index.json').then(r => r && r.ok ? r.json() : null).catch(() => null);
    const seasons = index?.schema === 'vault-injuries-index-v1' && index.seasons && typeof index.seasons === 'object' && !Array.isArray(index.seasons) ? index.seasons : null;
    const present = years.filter(y => { const f = seasons?.[String(y)]; return typeof f === 'string' && /^injuries-\d{4}\.jsonl$/.test(f); });
    await Promise.all(present.map(async y => books.set(y, await get('data/history/' + seasons[String(y)]).then(r => r && r.ok ? r.text() : '').then(t => t.split('\n').filter(Boolean).flatMap(l => { try { return [JSON.parse(l)]; } catch { return []; } })).catch(() => []))));
    for (const y of years) if (!books.has(y)) books.set(y, []);
    return books;
  },
  async fetchKtcValues() {
    const res = await Vault.publicDataResponse(VAULT_CONFIG.KTC_URL);
    if (!res.ok) throw new Error('KTC values fetch failed: ' + res.status);
    return res.json();
  },

  // KTC only prices Tight End Premium at two discrete bonus tiers — 0.5 ("TEP") and
  // 1.0 ("TEPP") — but a league's own bonus_rec_te can be set to anything, so this
  // picks whichever tier is closest instead of requiring an exact match, and falls
  // through to the plain (no-TEP) field below a 0.25 bonus. Suffix appended to the
  // 'sf'/'oneQB' field names fetch-ktc.js writes to ktc-values.json.
  ktcTepSuffix(bonusRecTe) {
    const b = +bonusRecTe || 0;
    if (b < 0.25) return '';
    if (b < 0.75) return '_tep';
    return '_tepp';
  },

  /* ---------- Matching real trades to a league ----------
     A league's settings in the codes KTC's trade database uses (teams, qbs,
     ppr 1/2/3/4 = 0/0.5/1/other, tep 0-3), and the ladder of ever-looser
     matches the market pages step down until there are enough real trades:
     exact (team count, QB format, PPR, TE premium) -> any team count -> QB
     format and TE premium -> QB format alone. Always the loaded league's own
     settings, so it works the same for anyone's league. */
  ktcPprCode(rec) {
    if (rec === 1) return 3;
    if (rec === 0.5) return 2;
    if (rec === 0) return 1;
    return 4; // not a flat 0/.5/1: KTC's "Tiered" bucket
  },
  ktcTepCode(bonus) {
    const b = +bonus || 0;
    if (b <= 0) return 0;
    if (b <= 0.5) return 1;
    if (b <= 1) return 2;
    return 3;
  },
  // Superflex or 2QB: two lineup spots a QB can fill, so QBs are priced on KTC's
  // Superflex values. (Checking for a SUPER_FLEX slot alone priced 2QB leagues as 1QB.)
  isSuperflex(league) {
    return (league?.roster_positions || []).filter(p => p === 'QB' || p === 'SUPER_FLEX').length >= 2;
  },
  tradeFormatSig(league) {
    return {
      teams: league.total_rosters,
      qbs: Vault.isSuperflex(league) ? 2 : 1,
      ppr: Vault.ktcPprCode(league.scoring_settings?.rec ?? 0),
      tep: Vault.ktcTepCode(league.scoring_settings?.bonus_rec_te ?? 0)
    };
  },
  // [{ label, match(t) }], narrowest first; t carries the same four codes.
  tradeFormatTiers(sig) {
    const qb = sig.qbs === 2 ? 'Superflex' : '1QB';
    const ppr = { 1: '0 PPR', 2: '0.5 PPR', 3: '1 PPR', 4: 'tiered PPR' }[sig.ppr] || '';
    const tep = { 0: 'no TE premium', 1: 'TE+', 2: 'TE++', 3: 'TE+++' }[sig.tep] || '';
    return [
      { label: `${sig.teams}-team ${qb}, ${ppr}, ${tep}`, match: t => t.qbs === sig.qbs && t.teams === sig.teams && t.ppr === sig.ppr && t.tep === sig.tep },
      { label: `${qb}, ${ppr}, ${tep}`, match: t => t.qbs === sig.qbs && t.ppr === sig.ppr && t.tep === sig.tep },
      { label: `${qb}, ${tep}`, match: t => t.qbs === sig.qbs && t.tep === sig.tep },
      { label: qb, match: t => t.qbs === sig.qbs }
    ];
  },

  /* Sleeper lists two-way players by their defensive spot (Travis Hunter: "DB",
     fantasy positions DB/WR), so they fell out of position splits, lineups and
     roster sections. KTC prices them at their fantasy position; use that whenever
     Sleeper's isn't QB/RB/WR/TE (filled by buildKtcValueMap). */
  _ktcPos: new Map(),
  // Ages from KTC, updated daily. Sleeper's can be a year behind (2026-11-05: DeVonta Smith read
  // 27 on the calculator, 28.0 on his card), so KTC's wins wherever it has the player.
  _ktcAge: new Map(),
  fantasyPos(sleeperPos, name) {
    if (['QB', 'RB', 'WR', 'TE'].includes(sleeperPos)) return sleeperPos;
    return Vault._ktcPos.get(Vault.normalizeName(name || '')) || sleeperPos || '';
  },

  buildKtcValueMap(ktcData, isSF, bonusRecTe) {
    (ktcData?.players || []).forEach(p => {
      if (p.pos && p.name) Vault._ktcPos.set(Vault.normalizeName(p.name), p.pos);
      if (p.age && p.name) Vault._ktcAge.set(Vault.normalizeName(p.name), p.age);
    });
    const field = (isSF ? 'sf' : 'oneQB') + Vault.ktcTepSuffix(bonusRecTe);
    const map = new Map();
    let maxVal = 0;
    (ktcData.players || []).forEach(p => {
      const key = Vault.normalizeName(p.name);
      if (!key) return;
      const v = p[field];
      map.set(key, v);
      if (v > maxVal) maxVal = v;
    });
    // Tracks the CURRENT single highest-valued player (in this format/TEP tier) —
    // the reference ceiling Vault.consolidationAdjustment needs, kept live instead
    // of frozen at whatever it happened to be when that code was written. Real
    // work every time this runs (once per league load, not a hot path).
    if (maxVal) Vault._globalMaxValue = maxVal;
    return map;
  },

  /* ---------- Value history ----------
     data/player-value-history.json and data/pick-value-history.json are UNIVERSAL,
     league-agnostic daily price time series — written by scripts/snapshot-value-
     history.js (same Action as the KTC refresh) for every player/pick KTC ranks,
     not filtered to any one league's roster. Both files exist from the start
     (seeded empty) so these never 404. A specific league's own team-by-team value
     history (which roster/picks it held on which day) is reconstructed live from
     these two files by Vault.buildTeamValueHistory below — there's no per-league
     stored file for that, so it works for any league immediately. */
  // With a league format (isSF + TEP), loads the slim per-format file the daily
  // Action writes (scripts/build-slim-data.js — ~0.6 MB compressed instead of
  // 6 MB) and rebuilds the same { snapshots: [{ date, players: { name: entry } }] }
  // shape the full file has, so every caller and Vault.resolveHistoricalValue
  // work unchanged. withStats also attaches the projected stats a few snapshots
  // carry (Player Rankings only). The full file isn't published since 2026-11-05: it lives on the
  // data-history release, and the daily update builds these from it.
  async fetchPlayerValueHistory(isSF, bonusRecTe, { withStats = false } = {}) {
    if (isSF !== undefined) {
      try {
        const field = (isSF ? 'sf' : 'oneQB') + Vault.ktcTepSuffix(bonusRecTe);
        const [res, statsRes] = await Promise.all([
          Vault.publicDataResponse(`data/history/players-${field}.json`),
          withStats ? Vault.publicDataResponse('data/history/player-stats.json') : Promise.resolve(null)
        ]);
        if (res.ok && (!statsRes || statsRes.ok)) {
          const slim = await res.json();
          const snapshots = slim.dates.map(date => ({ date, players: {} }));
          for (const [name, enc] of Object.entries(slim.players)) {
            let idx = enc[0], cur = enc[1];
            snapshots[idx].players[name] = { [field]: cur };
            for (let k = 2; k < enc.length; k++) {
              idx++;
              if (enc[k] === null) continue;
              cur += enc[k];
              snapshots[idx].players[name] = { [field]: cur };
            }
          }
          if (statsRes) {
            const stats = await statsRes.json();
            const idxByDate = new Map(slim.dates.map((d, i) => [d, i]));
            for (const [name, byIdx] of Object.entries(stats.players)) {
              for (const [statIdx, st] of Object.entries(byIdx)) {
                const i = idxByDate.get(stats.dates[+statIdx]);
                if (i == null) continue;
                (snapshots[i].players[name] ||= {}).stats = st;
              }
            }
          }
          return { snapshots };
        }
      } catch (e) { console.warn('Value history unavailable', e); }
    }
    return { snapshots: [] };
  },
  // Sleeper's player list, cut to the fields the site reads (built daily by
  // scripts/build-slim-data.js — ~0.2 MB compressed instead of 2.6 MB). Falls
  // back to Sleeper's own endpoint if the local copy isn't there.
  async fetchSleeperPlayers() {
    const list = async () => {
      try {
        const res = await Vault.publicDataResponse('data/sleeper-players.json');
        if (res.ok) return res.json();
      } catch {}
      return Vault.sleeperJson('https://api.sleeper.app/v1/players/nfl',1440);
    };
    const [players, injuries] = await Promise.all([list(), Vault.publicDataResponse('data/injury-details.json').then(r => (r.ok ? r.json() : null)).catch(() => null)]);
    Object.entries(injuries?.players || {}).forEach(([id, d]) => { if (players[id]) players[id].injury_detail = d; });
    return players;
  },
  async fetchPickValueHistory() {
    try {
      const res = await Vault.publicDataResponse('data/pick-value-history.json');
      if (!res.ok) return { snapshots: [] };
      return res.json();
    } catch { return { snapshots: [] }; }
  },

  // A player-value-history / pick-value-history entry always carries plain sf/oneQB;
  // the TEP/TEPP fields only exist where KTC's own history actually differs from
  // plain (real TEs, for players — always present for picks), so this falls back to
  // plain when the league's TEP tier isn't stored on that particular entry. Mirrors
  // Vault.ktcTepSuffix's field-naming convention exactly.
  resolveHistoricalValue(entry, isSF, bonusRecTe) {
    if (!entry) return null;
    const base = isSF ? 'sf' : 'oneQB';
    const field = base + Vault.ktcTepSuffix(bonusRecTe);
    const v = entry[field] ?? entry[base];
    return v == null ? null : v;
  },

  /* data/player-history.json is a one-time pull (scripts/fetch-player-history.js,
     run manually — not part of the daily Action) of real, RAW end-of-season stat
     totals for every dynasty-relevant player (anyone KTC currently ranks), going
     back to each player's rookie year. Keyed by Sleeper player_id. Stats are raw
     (not pre-scored) so any league can score them to its own real scoring_settings
     via Vault.scoreStats — see Vault.playerSeasonPpg below. */
  async fetchPlayerHistory() {
    try {
      const res = await Vault.publicDataResponse('data/player-history.json');
      if (!res.ok) return { seasons: [], players: {} };
      return res.json();
    } catch { return { seasons: [], players: {} }; }
  },

  // Real season PPG for one player-season, scored to THIS league's actual settings
  // — the historical-stats analog of buildProjectedPpgMapById/ByName.
  playerSeasonPpg(stats, scoringSettings) {
    if (!stats || !stats.gp) return null;
    return Vault.scoreStats(stats, scoringSettings) / stats.gp;
  },

  /* ---------- Live, per-league team-value history ----------
     There's no stored file for "this league's roster/picks on day X" — that's
     reconstructed here, on demand, for whichever league is loaded, from real
     Sleeper history (drafts + transactions + traded picks) plus the two universal
     price-history files above. Any dynasty league works immediately, with no setup
     or backfill step, the first time anyone loads it.

     Two disclosed simplifications (same tradeoffs the original single-league
     backfill made, kept because reconstructing them properly needs full historical
     standings, a separate and much larger problem):
       1. A pick's tier (early/mid/late) is fixed ONCE from TODAY's real
          standings-based draft order, not recomputed for every historical day.
       2. TODAY's row always uses the league's real current roster/pick ownership
          (never the replayed state) — replay is only trusted for days before today,
          so a page never shows a "today" number that disagrees with the rest of the
          live app even if a replay edge case (an admin action with no transaction
          record, etc.) can't be perfectly reconstructed.
     Unlike the one-time Node backfill this replaces, this runs in a visitor's
     browser for an arbitrary league it has never validated against — so it never
     throws on a replay mismatch; it logs a warning and degrades gracefully instead
     of breaking the page. */
  // teams: the page's own teams (League Overview passes its table's), so picks
  // land in the same draft slots everywhere (Vault.draftRanks) and the chart's
  // last day matches the table. Without them, ranks by a simpler full-roster
  // lineup.
  async buildTeamValueHistory(leagueId, { teams: pageTeams, snapshot } = {}) {
    const { league, users, rosters, players, traded, drafts } = snapshot || await Vault.fetchSleeperCore(leagueId);
    const rosterSignature = () => JSON.stringify((rosters || []).map(r => [r.roster_id, [...(r.players || [])].map(String).sort()]));
    const initialRosterSignature = rosterSignature();
    if (String(league.league_id) !== String(leagueId)) throw new Error('League snapshot changed');
    const isSF = Vault.isSuperflex(league);
    const bonusRecTe = league.scoring_settings?.bonus_rec_te;
    const slots = (league.roster_positions || []).filter(s => !['BN', 'IR', 'TAXI'].includes(s));
    const userMap = new Map(users.map(u => [u.user_id, u]));

    const [weeks, draftPickSets, playerHist, pickHist, projData] = await Promise.all([
      Vault.fetchDirectionWeeks(leagueId),
      Promise.all((drafts || []).filter(d => d.start_time && d.status !== 'pre_draft').map(async draft => {
        const picks = await Vault.sleeperJson('https://api.sleeper.app/v1/draft/' + draft.draft_id + '/picks', 5).catch(() => null);
        return { draft, picks: Array.isArray(picks) ? picks : null };
      })),
      Vault.fetchPlayerValueHistory(isSF, bonusRecTe),
      Vault.fetchPickValueHistory(),
      snapshot?.projData || Vault.fetchProjections()
    ]);
    if (rosterSignature() !== initialRosterSignature || String(league.league_id) !== String(leagueId)) throw new Error('League snapshot changed');
    if (weeks.some(w => !Array.isArray(w))) {
      Vault._directionLoads?.delete(String(leagueId));
      throw new Error('Incomplete transaction history');
    }
    const seen = new Set();
    const transactions = weeks.flat().filter(t => {
      if (!t || t.status !== 'complete') return false;
      if (!(Vault.tradeCompletedAt(t) > 0)) throw new Error('Undated transaction');
      if (t.transaction_id == null) return true;
      const key = String(t.transaction_id);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    const realDrafts = draftPickSets.filter(d => d.picks?.length > 0);
    // Undoing a draft without its picks would carry those players back before it.
    const cutoff = Math.max(0, ...draftPickSets.filter(d => !d.picks).map(d => +d.draft.start_time));

    const allEventDates = [
      ...realDrafts.map(d => new Date(d.draft.start_time)),
      ...transactions.map(t => new Date(Vault.tradeCompletedAt(t)))
    ];
    if (!allEventDates.length) return { snapshots: [] }; // brand-new league — nothing to replay yet

    const playerByDate = new Map(playerHist.snapshots.map(s => [s.date, s.players || {}]));
    const pickByDate = new Map(pickHist.snapshots.map(s => [s.date, s.picks || {}]));
    // Historical profile backfills can create a date with just one or a few
    // assets after a daily market snapshot was missed. Such a date is not a
    // complete market observation. Compare coverage with nearby dates, without
    // using future prices: only the last reliable earlier row can price a gap.
    const reliablePriceDates = byDate => {
      const rows = [...byDate.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, values]) => ({
        date, day: Date.parse(date),
        count: Object.values(values).filter(entry => {
          const v = Vault.resolveHistoricalValue(entry, isSF, bonusRecTe);
          return Number.isFinite(v) && v > 0;
        }).length
      }));
      const week = 7 * 86400000;
      return rows.filter((row, i) => {
        if (!row.count || !Number.isFinite(row.day)) return false;
        let reference = row.count;
        for (let j = i - 1; j >= 0 && row.day - rows[j].day <= week; j--) reference = Math.max(reference, rows[j].count);
        for (let j = i + 1; j < rows.length && rows[j].day - row.day <= week; j++) reference = Math.max(reference, rows[j].count);
        return row.count >= reference * 0.75;
      }).map(row => row.date);
    };
    const playerDates = reliablePriceDates(playerByDate);
    const pickDates = reliablePriceDates(pickByDate);
    function latestOnOrBefore(sortedDates, target) {
      let best = null;
      for (const d of sortedDates) { if (d <= target) best = d; else break; }
      return best;
    }

    // Today's real projected PPG (for optimal-lineup math) — same join Vault.
    // buildProjectedPpgMapById already does, just inlined since this needs it
    // per-pid, not per-name.
    const ppgByPid = new Map();
    Object.entries(projData.players || {}).forEach(([pid, p]) => {
      if (p.stats?.gp) ppgByPid.set(pid, Vault.scoreStats(p.stats, league.scoring_settings) / p.stats.gp);
    });

    /* ---- Roster replay: who held which player on which day ----
       Backward from today's real rosters, undoing each move (user, 2026-11-05). Replaying forward
       from the drafts drifted: a draft pick's roster_id isn't who holds the player. Rosters 3 and
       9 were swapped in one startup draft and a traded rookie pick files under its original
       team, so Bye Week read 213,000 at 154,000 because its trades never left the replay. */
    const events = [];
    realDrafts.forEach(({ draft, picks }) => {
      const date = new Date(draft.start_time);
      picks.forEach(pk => { if (pk.player_id) events.push({ date, drafted: String(pk.player_id) }); });
    });
    transactions.forEach(t => {
      const date = new Date(Vault.tradeCompletedAt(t));
      Object.entries(t.adds || {}).forEach(([pid, rosterId]) => events.push({ date, rosterId, add: String(pid) }));
      Object.entries(t.drops || {}).forEach(([pid, rosterId]) => events.push({ date, rosterId, drop: String(pid) }));
    });
    events.sort((a, b) => a.date - b.date);

    const dayZero = Math.max(cutoff, Math.min(...allEventDates.map(d => +d)));
    const startDay = Date.UTC(new Date(dayZero).getUTCFullYear(), new Date(dayZero).getUTCMonth(), new Date(dayZero).getUTCDate());
    const now = new Date();
    const todayDay = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    const DAY_MS = 24 * 60 * 60 * 1000;

    const rosterOnDay = new Map(); // day -> Map(rosterId -> Set of player ids)
    const held = new Map(rosters.map(r => [r.roster_id, new Set((r.players || []).map(String))]));
    let undo = events.length - 1;
    for (let day = todayDay; day >= startDay; day -= DAY_MS) {
      for (; undo >= 0 && +events[undo].date >= day + DAY_MS; undo--) {
        const e = events[undo], set = held.get(e.rosterId);
        if (e.drafted) held.forEach(s => s.delete(e.drafted));
        if (set && e.add) set.delete(e.add);
        if (set && e.drop) set.add(e.drop);
      }
      rosterOnDay.set(day, new Map([...held].map(([id, set]) => [id, new Set(set)])));
    }

    // ---- Pick replay: who held which pick on which day ----
    const pickYears = Vault.futurePickYears(league, drafts);
    const PICK_ROUNDS = VAULT_CONFIG.PICK_ROUNDS;
    // Pick years whose rookie draft already happened inside this history (the
    // 2026 picks before the 2026-05-02 draft): those picks existed and held
    // value until their draft, then became the drafted players. Leaving them
    // out made every team jump on draft day, when the rookies appeared.
    const draftDay = new Map();
    (drafts || []).forEach(d => {
      if (d.status !== 'complete' || !d.start_time || (d.settings?.rounds || 99) > PICK_ROUNDS.length || +d.start_time <= dayZero) return;
      draftDay.set(+d.season, Math.max(draftDay.get(+d.season) || 0, +d.start_time));
    });
    const histYears = [...new Set([...pickYears, ...draftDay.keys()])];
    function currentOptPpg(r) {
      const plist = (r.players || []).map(pid => {
        const p = players[String(pid)];
        return p ? { id: String(pid), pos: Vault.fantasyPos(p.position, `${p.first_name || ''} ${p.last_name || ''}`), ppg: ppgByPid.get(String(pid)) || 0 } : null;
      }).filter(Boolean);
      return Vault.optimalLineup(plist, slots);
    }
    const nTeams = rosters.length;
    const usePage = pageTeams && pageTeams.length === nTeams;
    const fallbackOrder = [...rosters].sort((a, b) => currentOptPpg(b) - currentOptPpg(a)); // best team first
    const fallbackRank = new Map(fallbackOrder.map((r, i) => [r.roster_id, nTeams - i]));
    const rankBySeason = new Map();
    const draftRankOf = (season, id) => {
      if (!usePage) return fallbackRank.get(id);
      if (!rankBySeason.has(season)) rankBySeason.set(season, Vault.draftRanks(pageTeams, season));
      return rankBySeason.get(season).get(id) || fallbackRank.get(id);
    };

    const pickAssets = [];
    histYears.forEach(season => PICK_ROUNDS.forEach(round => rosters.forEach(r => {
      const rank = draftRankOf(season, r.roster_id);
      const overall = (round - 1) * nTeams + rank;
      const { round: ktcRound, tier } = Vault.ktcPickSlot(overall);
      pickAssets.push({ season, round, originalRoster: r.roster_id, label: `${season}-${ktcRound}-${tier}` });
    })));

    // Only proxy an unavailable year from prices on that same market row.
    const ownerOf = new Map(pickAssets.map(a => [`${a.season}-${a.round}-${a.originalRoster}`, a.originalRoster]));
    const pickEvents = [];
    transactions.forEach(t => (t.draft_picks || []).forEach(pk => {
      if (!histYears.includes(+pk.season)) return;
      pickEvents.push({ date: new Date(Vault.tradeCompletedAt(t)), key: `${pk.season}-${pk.round}-${pk.roster_id}`, newOwner: pk.owner_id });
    }));
    pickEvents.sort((a, b) => a.date - b.date);

    // Real current pick ownership, straight from Sleeper — used for TODAY's row
    // (never the replay) and as the ground truth a replay drift gets checked against.
    const realPickOwner = new Map(ownerOf);
    traded.filter(p => pickYears.includes(+p.season)).forEach(p => {
      const to = Number(p.owner_id);
      if (to && to !== p.roster_id) realPickOwner.set(`${p.season}-${p.round}-${p.roster_id}`, to);
    });

    // ---- Day-by-day replay ----
    const snapshots = [];
    let pickEventIdx = 0;
    for (let dayStart = startDay; dayStart <= todayDay; dayStart += DAY_MS) {
      const isToday = dayStart === todayDay;
      const cursor = dayStart + DAY_MS - 1;
      while (pickEventIdx < pickEvents.length && +pickEvents[pickEventIdx].date <= cursor) {
        const e = pickEvents[pickEventIdx];
        if (ownerOf.has(e.key)) ownerOf.set(e.key, e.newOwner);
        pickEventIdx++;
      }

      const date = new Date(dayStart).toISOString().slice(0, 10);
      const pvDate = latestOnOrBefore(playerDates, date);
      const pkDate = latestOnOrBefore(pickDates, date);
      const playerVals = pvDate ? playerByDate.get(pvDate) : null;
      const pickVals = pkDate ? pickByDate.get(pkDate) : null;

      let proxyPicks = false;
      const teams = rosters.map(r => {
        const u = userMap.get(r.owner_id) || {};
        const teamName = Vault.teamLabel(u, r.roster_id);
        const pidSet = rosterOnDay.get(dayStart).get(r.roster_id);
        let playerValue = 0, priced = 0, projected = 0;
        const plist = [];
        pidSet.forEach(pid => {
          const p = players[pid];
          if (!p) return;
          const nameKey = Vault.normalizeName(`${p.first_name || ''} ${p.last_name || ''}`.trim());
          const v = playerVals ? Vault.resolveHistoricalValue(playerVals[nameKey], isSF, bonusRecTe) : null;
          if (Number.isFinite(v)) { playerValue += v; priced++; }
          const ppgRaw = ppgByPid.get(pid);
          if (Number.isFinite(ppgRaw) && ppgRaw >= 0) projected++;
          plist.push({ id: pid, pos: Vault.fantasyPos(p.position, `${p.first_name || ''} ${p.last_name || ''}`), ppg: Number.isFinite(ppgRaw) && ppgRaw >= 0 ? ppgRaw : 0 });
        });
        const optPpg = Vault.optimalLineup(plist, slots);
        const playerCount = pidSet.size;
        const pricingComplete = !!playerVals && priced === playerCount;
        const projectionsComplete = projected === playerCount;

        let picksValue = 0, missingPick = false;
        pickAssets.forEach(a => {
          if (draftDay.has(a.season) && cursor >= draftDay.get(a.season)) return; // drafted: now players
          const ownerKey = `${a.season}-${a.round}-${a.originalRoster}`;
          const owner = isToday ? realPickOwner.get(ownerKey) : ownerOf.get(ownerKey);
          if (owner !== r.roster_id) return;
          const [ls, lr, lt] = a.label.split('-');
          const v = Vault.pickValueFromRow(pickVals, +ls, lr, lt, isSF, bonusRecTe);
          if (!Number.isFinite(v)) { missingPick = true; return; }
          if (!Number.isFinite(Vault.resolveHistoricalValue(pickVals[a.label], isSF, bonusRecTe))) proxyPicks = true;
          picksValue += v;
        });

        // All-or-nothing published totals: a partially priced roster or a
        // partially projected lineup is unavailable, not a smaller total.
        const playerValueR = pricingComplete ? Math.round(playerValue) : null;
        const picksValueR = pickVals && !missingPick ? Math.round(picksValue) : null;
        return { rosterId: r.roster_id, teamName, playerValue: playerValueR, picksValue: picksValueR, total: playerValueR == null || picksValueR == null ? null : playerValueR + picksValueR, optPpg: projectionsComplete ? (playerCount ? +optPpg.toFixed(1) : 0) : null, priced, held: playerCount, pricingComplete, picksComplete: !!pickVals && !missingPick, projectionsComplete };
      });
      const estimatedFields = [];
      if (pvDate && pvDate !== date) estimatedFields.push('playerValue');
      if (pvDate && pkDate && (proxyPicks || pvDate !== date || pkDate !== date)) estimatedFields.push('total');
      snapshots.push({ date, teams, estimatedFields, proxyPicks, priceAsOf: { player: pvDate, pick: pkDate } });
    }

    // Who gave what, for the marks on Value Over Time.
    const nameOf = pid => { const p = players[pid]; return p ? `${p.first_name || ''} ${p.last_name || ''}`.trim() : 'a player'; };
    const trades = transactions.filter(t => t.type === 'trade').map(t => ({
      date: new Date(Vault.tradeCompletedAt(t)).toISOString().slice(0, 10), rosters: t.roster_ids || [],
      moves: [...Object.entries(t.adds || {}).map(([pid, to]) => ({ to: +to, from: +(t.drops || {})[pid], what: nameOf(pid) })),
        ...(t.draft_picks || []).map(pk => ({ to: +pk.owner_id, from: +pk.previous_owner_id, what: Vault.pickName({ season: pk.season, round: pk.round }) }))]
    }));
    return { snapshots, trades, limitedByDraft: !!cutoff };
  },

  /* KTC's pick grid rolls forward each spring after that year's rookie draft, so its
     available seasons can lag a league's actual future pick years by a year. Map
     each of the league's years to whichever KTC season is closest rather than
     hardcoding either. `years` comes from Vault.futurePickYears.
     Early and late 1sts and 2nds: KTC's mid price times the spread managers
     really pay (VAULT_CONFIG.PICK_TIER_SPREAD), not KTC's own early/late prices. */
  buildKtcPickMap(ktcData, isSF, years, bonusRecTe) {
    const field = (isSF ? 'sf' : 'oneQB') + Vault.ktcTepSuffix(bonusRecTe);
    const raw = new Map();
    const seasons = new Set();
    (ktcData.picks || []).forEach(p => {
      raw.set(`${p.season}-${p.round}-${p.slot}`, p[field]);
      seasons.add(p.season);
    });
    const availYears = [...seasons].sort((a, b) => a - b);
    const map = new Map();
    map.ktcPrice = new Map(); // KTC's own price for each pick, for its calculator's line
    if (!availYears.length) return map;
    years.forEach(year => {
      const nearest = availYears.reduce((best, y) => Math.abs(y - year) < Math.abs(best - year) ? y : best, availYears[0]);
      VAULT_CONFIG.PICK_ROUNDS.forEach(round => {
        
        ['early', 'mid', 'late'].forEach(tier => {
          const val = raw.get(`${nearest}-${round}-${tier}`);
          if (val != null) map.set(`${year}-${round}-${tier}`, val);
          if (raw.has(`${nearest}-${round}-${tier}`)) map.ktcPrice.set(`${year}-${round}-${tier}`, raw.get(`${nearest}-${round}-${tier}`));
        });
      });
    });
    return map;
  },

  /* Where each team is expected to pick in a season's draft: 1 = picks first
     (worst team), n = picks last. The next draft goes by projected final record
     (Vault.simulateSeason: the real record so far plus the rest of the schedule),
     since by midseason the standings say more than lineup strength (an 8-0 team
     with a middling lineup still picks late). Later drafts, and the next one when
     odds aren't available, go by lineup strength (t.opt). One rule for every
     page: League Overview's table and value chart, the Trade Calculator, Coach,
     Team Analyzer and past trade grades all slot picks here. */
  draftRanks(teams, season) {
    const next = Math.min(...teams.flatMap(t => (t.picks || []).map(p => +p.season)));
    const byRecord = +season === next && teams.every(t => Number.isFinite(t.projWins));
    const sorted = [...teams].sort((a, b) => (byRecord ? b.projWins - a.projWins : 0) || b.opt - a.opt);
    return new Map(sorted.map((t, k) => [t.rosterId, teams.length - k]));
  },
  // A pick's place in its own round, for labels: the first third of a round is
  // early, the last third late (10 teams: 1-3, 4-7, 8-10). Its price comes from
  // its overall pick number instead (Vault.ktcPickSlot: a 10-team 2.01 is the
  // 11th pick, priced as KTC's late 1st), kept as ktcRound / ktcTier.
  leagueTier(rank, n) {
    const third = Math.round(n / 3);
    return rank <= third ? 'early' : rank > n - third ? 'late' : 'mid';
  },
  // Prices every team's picks at its expected slot (Vault.draftRanks).
  priceTeamPicks(teams, pickMap) {
    const n = teams.length, ranks = new Map();
    const rankOf = (season, id) => { if (!ranks.has(season)) ranks.set(season, Vault.draftRanks(teams, season)); return ranks.get(season).get(id) || 1; };
    teams.forEach(t => {
      let sum = 0, complete = true;
      t.picks.forEach(p => {
        const rank = rankOf(+p.season, p.original), overall = (p.round - 1) * n + rank;
        const { round: ktcRound, tier } = Vault.ktcPickSlot(overall);
        p.tier = Vault.leagueTier(rank, n); p.ktcRound = ktcRound; p.ktcTier = tier;
        const priced = pickMap.get(`${p.season}-${ktcRound}-${tier}`);
        // Missing pick prices are unknown, not zero.
        if (Number.isFinite(priced) && priced > 0) { p.value = priced; sum += priced; }
        else { p.value = null; complete = false; }
        p.ktcPrice = pickMap.ktcPrice?.get(`${p.season}-${ktcRound}-${tier}`);
        p.tierPrices=Object.fromEntries(['early','mid','late'].map(t=>[t,pickMap.get(`${p.season}-${ktcRound}-${t}`)]).filter(([,v])=>Number.isFinite(v)&&v>0));
        p.volatilityPct = Vault.pickVolatilityPct(pickMap, p.season, ktcRound);
      });
      t.picksValue = complete ? sum : null;
      t.overall = Number.isFinite(t.total) && Number.isFinite(t.picksValue) ? t.total + t.picksValue : null;
      t.picksComplete = complete;
    });
  },

  /* KTC prices picks per-round assuming a 12-team, linear (non-snake) draft order:
     round R spans overall picks (R-1)*12+1..R*12, split early/mid/late in groups of 4
     (worst teams pick first = early = most valuable). A league with a different team
     count draws from the same rookie class at a different overall pace, so the right
     comparison is by OVERALL pick number, not by matching round labels — e.g. in a
     10-team league, standings ranks 1-4 in round 3 land at overall picks 21-24, which
     is round 2's LATE tier in the 12-team convention, not round 3 at all. Round is
     clamped to KTC's tracked range (1-4) since it has no pricing beyond that. */
  ktcPickSlot(overallPick) {
    const round = Math.min(4, Math.max(1, Math.ceil(overallPick / 12)));
    const pos = ((overallPick - 1) % 12) + 1;
    const tier = pos <= 4 ? 'early' : pos <= 8 ? 'mid' : 'late';
    return { round, tier };
  },

  /* ---------- Season projections (per-league scoring) ----------
     Every league scores differently (PPR vs half vs standard, TE premium, first-down
     bonuses...), so one canned PPG number can't be right everywhere. data/projections.json
     (scripts/fetch-projections.js) stores each player's raw projected stat counts;
     scoreStats dot-products them against THIS league's actual scoring_settings from
     Sleeper, so projected PPG always matches how points are really scored here. */
  async fetchProjections() {
    const res = await Vault.publicDataResponse(VAULT_CONFIG.PROJECTIONS_URL);
    if (!res.ok) throw new Error('Projections fetch failed: ' + res.status);
    return res.json();
  },

  scoreStats(stats, scoringSettings) {
    let total = 0;
    for (const [k, w] of Object.entries(scoringSettings || {})) total += (stats[k] || 0) * w;
    return total;
  },

  buildProjectedPpgMapById(projData, scoringSettings) {
    const map = new Map();
    Object.entries(projData.players || {}).forEach(([pid, p]) => {
      // fetch-projections.js sums each player's real per-week projections (weeks
      // 1-FANTASY_WEEKS), so p.stats.gp is their own real count of weeks with a
      // projection — not Sleeper's own season-long gp, which is a placeholder equal
      // to the week count of the season for every player. Dividing by it directly
      // (rather than a league-wide constant) accounts for each player's own bye
      // week without assuming everyone's falls in the same place.
      if (!(p?.stats?.gp > 0 && Number.isInteger(p.stats.gp))) return;
      const ppg = Vault.scoreStats(p.stats, scoringSettings) / p.stats.gp;
      if (Number.isFinite(ppg)) map.set(pid, ppg);
    });
    return map;
  },

  buildProjectedPpgMapByName(projData, scoringSettings) {
    const map = new Map();
    Object.values(projData.players || {}).forEach(p => {
      if (!(p?.stats?.gp > 0 && Number.isInteger(p.stats.gp))) return;
      const key = Vault.normalizeName(p.name);
      if (!key || (map.has(key) && !p.team)) return; // same name: the one on a team
      const ppg = Vault.scoreStats(p.stats, scoringSettings) / p.stats.gp;
      if (Number.isFinite(ppg)) map.set(key, ppg);
    });
    return map;
  },

  async fetchValueSheets() {
    const [ktcData, projData, gradeData] = await Promise.all([
      Vault.fetchKtcValues(),
      Vault.fetchProjections(),
      Vault.fetchGradeValues()
    ]);
    return { ktcData, projData, gradeData };
  },
  async fetchGradeValues() {
    try { const r = await Vault.publicDataResponse(VAULT_CONFIG.GRADE_VALUES_URL); return r.ok ? r.json() : null; } catch { return null; }
  },

  /* ---------- The grade's values: what each piece actually trades for ----------
     Fair means what managers accept (user, 2026-10-09), and managers price
     players differently from KTC: Ja'Marr Chase goes for about 8% under his KTC
     value, tight ends in TE-premium leagues well under, aging veterans over. The
     grade (Vault.tradeSideValues) values each piece at KTC x (1 + what it trades
     for, %), from data/grade-values.json for the league's format (QB format and
     TE premium), set when a league's values load (buildValueMaps). Tested on
     275,273 trades from June to October 2026 with the prices rebuilt weekly:
     77.2% called Fair against 75.0% on KTC values alone, 1-for-1s 57.0% against
     53.9% (RosterAudit's idea, values from real trades, on our curve). Players'
     numbers on the page stay KTC's, and KTC's own calculator stays beside every
     grade. No file or no league loaded: KTC values. */
  setGradeMarket(gradeData, isSF, bonusRecTe) {
    const key = (isSF ? 'sf' : 'oneQB') + Vault.ktcTepSuffix(bonusRecTe);
    const table = gradeData?.formats?.[key];
    Vault._gradeFormat = key;
    Vault._gradeMarket = table ? new Map(Object.entries(table)) : null;
    Vault._gradeMarketUpdated = table ? gradeData.updated : null;
  },
  // The market prices in force at a past moment (ms), for grading a trade at
  // its own date: the half-month snapshot of data/grade-values-history/ that
  // covers it (Vault.loadGradeHistory), or null (KTC values) before the history
  // starts or when it isn't loaded.
  gradeMarketAt(ms) {
    const h = Vault._gradeHistory;
    if (!h || !Number.isFinite(ms)) return null;
    const d = new Date(ms).toISOString().slice(0, 10);
    let i = -1;
    for (let k = 0; k < h.dates.length && h.dates[k] <= d; k++) i = k;
    return i < 0 ? null : h.tables[i];
  },
  async loadGradeHistory(isSF, bonusRecTe) {
    const key = (isSF ? 'sf' : 'oneQB') + Vault.ktcTepSuffix(bonusRecTe);
    const token=Vault._historyRequest={key,epoch:Vault._tradeEpoch||0};
    if(Vault._historyFormat!==key)Vault._gradeHistory=null;
    let history=null;
    try {
      const r = await fetch(`data/grade-values-history/${key}.json`);
      if(r.ok){
        const j=await r.json();
        history={dates:j.dates,tables:j.tables.map(t=>new Map(Object.entries(t)))};
      }
    } catch { history=null; }
    if(token!==Vault._historyRequest||token.epoch!==(Vault._tradeEpoch||0))return null;
    Vault._historyFormat=key;
    return Vault._gradeHistory=history;
  },
  /* A team's cornerstone: its most valuable player, or for a contending team one
     of its top 3 (user, 2026-10-09: "the other manager [won't accept] due to not
     wanting to give up star"). On 34,421 real 2024-2025 trade sides with each
     roster as it stood that day (VaultValues star-sellers.js), the best player a
     team sent was its #1 in 8% of its trades (contending 5%, rebuilding 10%,
     flexible 12%) and in its top 3 in 23% (contending 16%). When one did move it
     went for no premium (about 10% under our math, mostly because stars trade
     under KTC), so what a reluctant owner would take can't be read from trades
     that happened: asking for one is a long shot at any fair price.
     { rank, share } (share: how often a team like this sends a player of that
     rank, 0-1) when `asset` is one, else null. */
  CORNERSTONE_SHARE: { contend: [0.05, 0.16], rebuild: [0.10, 0.29], flexible: [0.12, 0.33] },
  cornerstone(team, asset) {
    if (!team || !asset || asset.type === 'pick') return null;
    const vals = team.assets.filter(a => a.type === 'player').map(a => a.value).sort((x, y) => y - x);
    const rank = 1 + vals.filter(v => v > asset.value + 0.5).length;
    const mode = Vault.teamMode(team), sh = Vault.CORNERSTONE_SHARE[mode] || Vault.CORNERSTONE_SHARE.flexible;
    if (rank === 1) return { rank, share: sh[0], mode };
    if (rank <= 3 && mode === 'contend') return { rank, share: sh[1], mode };
    return null;
  },
  /* Each team's verdict on a graded past trade (Vault.gradeTrade), the same
     ladder and inputs as the Trade Calculator's (trade.html improvementOf):
     value edge at the trade's date, roster fit (positional + lineup + depth),
     timeline fit (age/picks + plan fit), and this season's points a week
     (lineup + depth). One verdict system everywhere (user review, 2026-10-09). */
  // g.outOfRaceA / B (set by Vault.markOutOfRace): that side had under
  // OUT_OF_RACE_PCT playoff odds when it traded, so this season's points count 0
  // in its verdict, as in the Trade Calculator.
  historicalDisplayGrade(g,side) {
    const p=g?.historicalStrategy?.[side];
    if(p?.decisionModel==='contextual-v3'&&p.ordinal&&Number.isFinite(p.score))return {...p,gradeBasis:'estimated strategy'};
    return Vault.historicalPriceGrade(g,side);
  },
  historicalPriceGrade(g,side) {
    if(!g||g.anyMissingValue||g.valuedAt!=='trade'||!Number.isFinite(g.signedPctDiff)||Math.abs(g.signedPctDiff)>200)return {tier:'tossup',level:'tossup',label:'Unavailable',gradeBasis:'no historical price',score:null};
    // Price-only really means price-only, even if an old imported record has fit fields.
    const valuePct=side==='A'?-g.signedPctDiff:g.signedPctDiff;
    if(!Number.isFinite(valuePct))return {tier:'tossup',level:'tossup',label:'Unavailable',gradeBasis:'no historical price',score:null};
    const tier=valuePct>=VAULT_CONFIG.FAIR_PCT?'slight':valuePct<=-VAULT_CONFIG.FAIR_PCT?'leansbad':'tossup';
    return {tier,level:tier==='slight'?'good':tier==='leansbad'?'bad':'tossup',label:tier==='slight'?'Value gained':tier==='leansbad'?'Value lost':'Similar value',gradeBasis:'price only',score:null,valuePct,mode:'price-only'};

  },
  // Compatibility for old external scripts; no weighted grade fallback.
  gradedImprovement(g,side) { return Vault.historicalPriceGrade(g,side); },
  /* Playoff odds as of a week of this season (2026-10-23, for Trade Grades' out-of-race
     read): standings through the week before it, from the Season Report's weekly results
     (Vault.seasonReport), then the rest of the regular season played out, the weeks
     already played with their real matchups and then the schedule still to come. Each
     team plays at today's roster strength (who it had then isn't kept). Map of rosterId
     -> { playoffPct, … }, or null without this season's report. */
  oddsAsOfWeek(report, teams, league, remainingWeeks, week) {
    if (!report || report.error || report.empty || report.fromPrevious || !report.teams) return null;
    const byId = new Map(report.teams.map(rt => [rt.rosterId, rt]));
    const recordOf = rt => {
      const r = { wins: 0, losses: 0, ties: 0, fpts: 0, fptsAgainst:0 };
      (rt?.weeks || []).filter(x => x.week < week).forEach(x => {
        [x.result, x.medResult].forEach(res => { if (res === 'W') r.wins++; else if (res === 'L') r.losses++; else if (res === 'T') r.ties++; });
        r.fpts += x.pts || 0;
        r.fptsAgainst+=byId.get(x.opp)?.weeks?.find(w=>w.week===x.week)?.pts||0;
      });
      return r;
    };
    const asOf = teams.map(t => ({ ...t, record: {...recordOf(byId.get(t.rosterId)),division:t.record?.division} }));
    const played = [...new Set(report.teams.flatMap(rt => rt.weeks.map(x => x.week)))].filter(w => w >= week).sort((a, b) => a - b).map(w => {
      const seen = new Set(), pairs = [];
      report.teams.forEach(rt => { const x = rt.weeks.find(y => y.week === w); if (x && x.opp != null && !seen.has(rt.rosterId)) { pairs.push([rt.rosterId, x.opp]); seen.add(rt.rosterId); seen.add(x.opp); } });
      return { week: w, pairs };
    });
    const later = (remainingWeeks || []).filter(w => w.week >= week && !played.some(p => p.week === w.week)).map(w => ({ week: w.week, pairs: w.pairs }));
    const weeks = [...played, ...later];
    return weeks.length ? Vault.simulateSeason(asOf, league, weeks, { trials: 2000, seed: 20260929 }) : null;
  },
  // Marks each of this season's trades with outOfRaceA / outOfRaceB: under
  // OUT_OF_RACE_PCT playoff odds the week it happened (Vault.oddsAsOfWeek), once
  // games had been played. Returns how many trades it changed.
  markOutOfRace(graded, report, ctx) {
    if (!report || report.error || report.empty || report.fromPrevious) return 0;
    const memo = new Map(), cut = VAULT_CONFIG.OUT_OF_RACE_PCT;
    let n = 0;
    graded.forEach(g => {
      if (g.historyFitUnavailable) return; // no roster-at-trade-time odds to evaluate
      const wk = +g.tx?.leg;
      if (String(g.tx?.season) !== String(report.season) || !(wk >= 2)) return;
      if (!memo.has(wk)) memo.set(wk, Vault.oddsAsOfWeek(report, ctx.teams, ctx.league, ctx.remainingWeeks, wk));
      const odds = memo.get(wk);
      if (!odds) return;
      ['A', 'B'].forEach(side => {
        const o = odds.get(g['team' + side].rosterId);
        g['oddsThen' + side] = o ? o.playoffPct : null;
        const out = !!o && o.playoffPct < cut;
        if (out !== !!g['outOfRace' + side]) n++;
        g['outOfRace' + side] = out;
      });
    });
    return n;
  },
  // The price alone, in words: Fair / Lopsided / Unfair. (fairnessBucket's Good
  // and Great add fit to a Fair price; on the page those words belong to the
  // verdict, "Good trade", so a price never says them.)
  priceWord(bucket) { return bucket === 'Great' || bucket === 'Good' ? 'Fair' : (bucket === 'Fair' || bucket === 'Lopsided' || bucket === 'Unfair') ? bucket : 'Unavailable'; },
  // The market key of a piece: 'n:' + normalized name, or 'k:<season>-<round>' for a pick.
  gradeKey(a) {
    if (!a) return '';
    if (a.type === 'pick') { const round = a.round ?? a.ktcRound; return a.season && round ? `k:${a.season}-${round}` : ''; }
    return a.name ? 'n:' + Vault.normalizeName(a.name) : '';
  },
  // % a piece trades over (+) or under (-) its KTC value, 0 when unknown.
  gradeMarketPct(a, table = Vault._gradeMarket) { return (table && table.get(Vault.gradeKey(a))) || 0; },
  gradeValue(a, table = Vault._gradeMarket) { return a.value * (1 + Vault.gradeMarketPct(a, table) / 100); },

  buildValueMaps({ ktcData, projData, gradeData, isSF, scoringSettings, pickYears }) {
    const bonusRecTe = scoringSettings?.bonus_rec_te;
    Vault.setGradeMarket(gradeData, isSF, bonusRecTe);
    const scaleField = (isSF ? 'sf' : 'oneQB') + Vault.ktcTepSuffix(bonusRecTe);
    Vault._ktcScale = (ktcData.players || []).map(p => p[scaleField]).filter(v => v > 0).sort((a, b) => b - a);
    const valMap = Vault.buildKtcValueMap(ktcData, isSF, bonusRecTe);
    const ppgMap = Vault.buildProjectedPpgMapById(projData, scoringSettings);
    const pickMap = Vault.buildKtcPickMap(ktcData, isSF, pickYears, bonusRecTe);
    return { valMap, ppgMap, pickMap };
  },

  /* One-line meaning + badge color of each label `archetype()` can return, keyed by
     name — shown as tooltips wherever an archetype pill appears and as the glossary
     on League Overview. Two independent axes — CONTENDING (current value + production:
     "how strong are you right now") and LONGEVITY (Vault.contentionWindow's 5-year,
     position-decay projection: "how many more years will THIS roster stay playoff-
     caliber") — each banded Top 2 / Top Half / Bottom Half / Bottom 2 of the league,
     collapsed to 9 names. Draft capital (picks) deliberately does NOT feed this grid —
     see the buildLeagueTeams comment above Vault.rebuildScore for why blending it in
     here was the actual bug this replaced: a team can be pick-poor and still project
     the longest window in the league (already-elite, still-prime production), or
     pick-rich and still project a short one (nothing's hit yet) — those are different
     facts and picks are already their own visible column. Mirror off-diagonal cells
     (strong-now/short-window vs. weak-now/long-window) intentionally get DIFFERENT
     names — collapsing those two into one label ("Balanced") was the other half of
     the bug, hiding that two teams with opposite profiles looked identical. See
     Vault.ARCHETYPE_GRID for the exact cell-to-name mapping. */
  ARCHETYPE_INFO: {
    'Powerhouse': { cls: 'from-amber-500/20 to-yellow-500/20 text-amber-200 border-amber-600/40', desc: 'Top-tier value and production right now, AND the longest projected contention window in the league — nothing to give up, nothing missing.' },
    'Contender': { cls: 'from-amber-600/15 to-yellow-600/15 text-amber-300/90 border-amber-700/30', desc: 'Strong now and projected to stay competitive for a while too — a real contender, just not the team with the single longest runway.' },
    'Win-Now': { cls: 'from-orange-500/20 to-red-600/20 text-orange-200 border-orange-600/40', desc: 'Strong right now, but this exact core won’t stay this good as long as the league’s best-positioned teams — the value is in cashing in while it’s here, not a knock on the roster.' },
    'Going For It': { cls: 'from-orange-600/25 to-red-700/25 text-orange-100 border-orange-700/50', desc: 'Elite production paired with the shortest projected window in the league — about as all-in as a roster gets. The bill comes due soon, but that IS what going for it means.' },
    'Balanced': { cls: 'from-zinc-600/20 to-neutral-600/20 text-zinc-200 border-zinc-600/40', desc: 'Middling on both fronts — not clearly built for now or for later, could tip either direction depending on what happens next.' },
    'Rebuilder': { cls: 'from-sky-600/20 to-cyan-600/20 text-sky-200 border-sky-600/40', desc: 'Not much going on today, but projected to be genuinely competitive for years once it comes together — a future-focused roster, or a weak roster with corroborated rebuilding behavior. A rebuild is not a guarantee of future contention.' },
    'Teardown': { cls: 'from-cyan-700/25 to-sky-800/25 text-cyan-100 border-cyan-700/50', desc: 'The weakest team today, but with the longest projected runway in the league — a full, deliberate rebuild around what’s coming rather than what’s here.' },
    'Limbo': { cls: 'from-slate-600/20 to-slate-700/20 text-slate-200 border-slate-600/40', desc: 'Weak today with a short-to-average runway ahead, without being the very worst — a weak roster with a limited projected window; observed strategy may differ.' },
    'Lightweight': { cls: 'from-stone-700/30 to-stone-800/30 text-stone-300 border-stone-700/40', desc: 'The least of both — weak today, and the shortest projected window in the league too.' }
  },

  /* Which quarter of the league (by rank, 1 = best) a team sits in on one axis —
     Top 2 / Top Half / Bottom Half / Bottom 2. Rank-based rather than z-score: these
     labels are pure standings position ("you're one of the two best right now"),
     which stays true even when the gap to the next team is a rounding error, unlike
     the old percentile-forced H/M/L tiers which implied a meaningful gap a near-tie
     couldn't always back up. cut scales with league size (20%, minimum 1) so this
     isn't hardcoded to exactly 10 teams. */
  /* Short qualifier text for a team's draft-capital tier (t.pickTier from
     buildLeagueTeams), shown alongside the archetype pill — see the ARCHETYPE_INFO
     comment above for why picks get their own visible label instead of being folded
     into the archetype name. */
  PICK_TIER_LABEL: { top2: 'Loaded picks', topHalf: 'Solid picks', bottomHalf: 'Thin picks', bottom2: 'Bare picks' },

  rankBand(rank, n) {
    const cut = Math.max(1, Math.round(n * 0.2));
    if (rank <= cut) return 'top2';
    if (rank <= Math.ceil(n / 2)) return 'topHalf';
    if (rank > n - cut) return 'bottom2';
    return 'bottomHalf';
  },

  /* Cell → archetype name for the 4x4 (contendTier x longevityTier) grid. Deliberately
     NOT symmetric the way the old grid was: a mirror pair (e.g. top2,bottomHalf vs.
     bottomHalf,top2) gets two DIFFERENT names, because "strong now, shorter window"
     and "weak now, longer window" are opposite situations, not one shared "Balanced"
     middle ground. Only cells that are genuinely similar in outlook (both axes near
     the same tier, or both mediocre-not-extreme) share a name. 16 cells, 9 names. */
  ARCHETYPE_GRID: {
    'top2,top2': 'Powerhouse',
    'top2,topHalf': 'Contender', 'topHalf,top2': 'Contender', 'topHalf,topHalf': 'Contender',
    'top2,bottomHalf': 'Win-Now', 'topHalf,bottomHalf': 'Win-Now',
    'top2,bottom2': 'Going For It', 'topHalf,bottom2': 'Going For It',
    'bottomHalf,top2': 'Rebuilder', 'bottomHalf,topHalf': 'Rebuilder', 'bottom2,topHalf': 'Rebuilder',
    'bottom2,top2': 'Teardown',
    'bottomHalf,bottomHalf': 'Balanced',
    'bottomHalf,bottom2': 'Limbo', 'bottom2,bottomHalf': 'Limbo',
    'bottom2,bottom2': 'Lightweight'
  },

  /* ---------- Archetype classifier (shared by app.html + team-analyzer.html) ----------
     Two independent axes, each answering a question in a different tense:
       - CONTENDING (t.contendTier): current value + production combined — "how
         strong are you right now." Built from valZ + ppgZ (see buildLeagueTeams),
         ranked and banded via Vault.rankBand.
       - LONGEVITY (t.longevityTier): "how many of the next 5 years will THIS roster
         still be playoff-caliber," straight from Vault.contentionWindow's real
         position-decay + arriving-picks projection (see buildLeagueTeams), ranked and
         banded the same way as contendTier.
     Earlier versions of this grid used age + picks blended together as the second
     axis ("Rebuilding") standing in for "how long will this last" — which is a
     different question. A team can be pick-poor with an average roster age and still
     project the LONGEST window in the league, if its production is already elite and
     nothing's near its decline cliff yet; blending picks into that axis read "no
     picks banked" as "not built to last" even when the actual 5-year projection said
     the opposite. Picks are still tracked (see Vault.rebuildScore, used by
     Vault.teamMode for trade-value posture, and the Picks column everywhere else) —
     they just don't drive this specific identity grid anymore. */
  // Roster-level evidence, not a claim about a manager's private intent.
  // Only completed two-team deals; age at completion, and draft opportunity by round/year.
  tradeDirectionEvidence(weeks, players, season, asOf=Date.now()) {
    const expected=Array.isArray(weeks)?weeks.length:0;
    const coverage=(weeks||[]).filter(Array.isArray).length;
    const rows=new Map(),seen=new Set(),day=86400000;
    const playerStage=(id,ms)=>{
      const p=players?.[String(id)],band=VAULT_CONFIG.ARCH_AGE_BANDS[p?.position];
      if(!band)return null;
      const birth=Date.parse(p.birth_date||'');
      const age=Number.isFinite(birth)?(ms-birth)/(365.2425*day):Number.isFinite(p.age)?p.age-(asOf-ms)/(365.2425*day):null;
      if(!Number.isFinite(age)||age<18||age>50)return null;
      return Math.max(-2,Math.min(2,(age-(band.young+band.veteran)/2)/Math.max(1,(band.veteran-band.young)/2)));
    };
    const pickQuality=p=>{
      const round=Number(p.round),year=Number(p.season);
      if(!Number.isInteger(round)||round<1||round>10||!Number.isInteger(year)||year<season||year>season+8)return null;
      return Math.pow(.57,round-1)*Math.pow(.85,Math.max(0,year-season-1));
    };
    for(const t of (weeks||[]).filter(Array.isArray).flat()){
      if(t?.status!=='complete'||t.type!=='trade'||!t.transaction_id||seen.has(String(t.transaction_id)))continue;
      const ms=Number(t.status_updated||t.created),days=(asOf-ms)/day;
      const ids=[...new Set((t.roster_ids||[]).map(String))];
      if(ids.length!==2||!Number.isFinite(ms)||days<0||days>180)continue;
      seen.add(String(t.transaction_id));
      const [a,b]=ids,stages={[a]:[],[b]:[]};
      let pickNet=0,unknownPicks=false,unknownPlayers=false,valid=true;
      for(const [id,to] of Object.entries(t.adds||{})){
        const receiver=String(to),sender=String(t.drops?.[id]??'');
        if(!ids.includes(receiver)||sender===receiver||!ids.includes(sender)){valid=false;break;}
        const stage=playerStage(id,ms);
        if(stage===null)unknownPlayers=true;else stages[receiver].push(stage);
      }
      if(!valid)continue;
      for(const p of t.draft_picks||[]){
        const to=String(p.owner_id),from=String(p.previous_owner_id),q=pickQuality(p);
        if(q===null||!ids.includes(to)||!ids.includes(from)||to===from){unknownPicks=true;continue;}
        pickNet+=(to===a?1:-1)*q;
      }
      const mean=xs=>xs.reduce((n,v)=>n+v,0)/xs.length;
      const ageShift=!unknownPlayers&&stages[a].length&&stages[b].length?mean(stages[b])-mean(stages[a]):null;
      const pickVote=!unknownPicks&&Math.abs(pickNet)>=.75?Math.sign(pickNet):0;
      const ageVote=ageShift!==null&&Math.abs(ageShift)>=.65?Math.sign(ageShift):0;
      // A substantial pick package may outweigh a conflicting age signal.
      // Smaller contradictions are mixed rather than forced to a plan.
      const vote=pickVote&&ageVote&&pickVote!==ageVote?(Math.abs(pickNet)>=1.5?pickVote:0):pickVote||ageVote;
      const weight=days<=60?1:days<=120?.75:.5;
      for(const [id,sign] of [[a,1],[b,-1]]){
        const row=rows.get(id)||{trades:0,rebuild:0,contend:0,mixed:0,weighted:0,pickNet:0,ageEvidence:0};
        row.trades++;
        if(vote*sign>0)row.rebuild++;else if(vote*sign<0)row.contend++;else row.mixed++;
        row.weighted+=vote*sign*weight;
        if(!unknownPicks)row.pickNet+=pickNet*sign;
        if(ageShift!==null)row.ageEvidence++;
        rows.set(id,row);
      }
    }
    const result=new Map();
    for(const [id,row] of rows){
      const sufficient=expected>0&&coverage/expected>=.75;
      const direction=sufficient&&row.rebuild>=2&&row.weighted>=.75&&row.rebuild>row.contend?'rebuild':
        sufficient&&row.contend>=2&&row.weighted<=-.75&&row.contend>row.rebuild?'contend':'unclear';
      result.set(id,{...row,direction,coverage,expected,sufficient});
    }
    return {byRoster:result,coverage,expected};
  },
  async fetchDirectionWeeks(leagueId) {
    // Bounded current-season reads. Missing weeks remain null (not zero activity).
    const key=String(leagueId);
    Vault._directionLoads ||= new Map();
    const prior=Vault._directionLoads.get(key);
    if(prior&&Date.now()-prior.at<300000)return prior.promise;
    const promise=(async()=>{
      const weeks=Array(19).fill(null);let next=0;
      await Promise.all(Array.from({length:6},async()=>{
        while(next<weeks.length){
          const w=next++;
          try{
            const v=await Vault.sleeperJson('https://api.sleeper.app/v1/league/'+key+'/transactions/'+w,5);
            if(Array.isArray(v))weeks[w]=v;
          }catch{}
        }
      }));
      return weeks;
    })();
    Vault._directionLoads.set(key,{at:Date.now(),promise});
    return promise;
  },
  directionProfile(t={}) {
    const e=t.tradeDirection;
    const out=t.playoffEliminated===true||t.outOfRace===true;
    const weak=['bottomHalf','bottom2'].includes(t.contendTier);
    const capital=Number.isFinite(t.pickZ)&&t.pickZ>=.5;
    const youth=Number.isFinite(t.ageZ)&&t.ageZ>=.5;
    const observed=e?.direction||'unclear';
    const supported=observed==='rebuild'&&(out||weak)&&(capital||youth||out);
    const direction=supported?'rebuild':observed==='contend'?'contend':'unclear';
    const reason=direction==='rebuild'?
      'Observed rebuild: '+e.rebuild+' future-focused, '+e.contend+' present-focused completed trades in the last 180 days; '+(capital?'above-average draft capital':youth?'younger roster':'out of the playoff race')+'.':
      direction==='contend'?'Observed present-focused asset movement: '+e.contend+' completed trades.':
      e?.sufficient?'No clear supported recent trade direction; roster-based plan.':'Trade history incomplete or unavailable; roster-based plan.';
    return {direction,observed,reason,capital,youth,out,weak,coverage:e?.coverage??0,expected:e?.expected??0};
  },
  archetypeDescription(t={}) {
    const base=Vault.ARCHETYPE_INFO[t.arch]?.desc||'Roster classification.';
    const p=t.directionProfile;
    return p?.direction==='rebuild'&&t.baseArch!==t.arch?base+' Underlying roster profile: '+t.baseArch+'. '+p.reason:
      p?.reason?base+' '+p.reason:base;
  },
  archetype(t) {
    const key = `${t.contendTier},${t.longevityTier}`;
    const base = Vault.ARCHETYPE_GRID[key] || 'Balanced';
    const p=Vault.directionProfile(t);
    const name=p.direction==='rebuild'&&['Balanced','Limbo','Lightweight'].includes(base)?'Rebuilder':base;
    return [name,Vault.ARCHETYPE_INFO[name].cls];
  },
  applyArchetype(t) {
    t.baseArch=Vault.ARCHETYPE_GRID[`${t.contendTier},${t.longevityTier}`]||'Balanced';
    t.directionProfile=Vault.directionProfile(t);
    const [a,c]=Vault.archetype(t);
    t.arch=a;t.archCls=c;
  },

  /* Best-lineup PPG for a player pool given a league's starting slots, plus which
     player actually fills each slot. Shared by buildLeagueTeams (which also wants
     the starters list, to show "the best lineup" on League Overview), simulateTrade
     (which only needs the total, re-run on a hypothetical post-trade roster), and
     anywhere else that only cares about the number. */
  // A team's best lineup by KTC value `ahead` seasons from now: each player at what his position and
  // age usually keep (data/market-history/age-curve.json), and a pick from its draft on as a young
  // receiver at its price. Only good for comparing rosters: it never reaches the verdict.
  futureLineupValue(assets, slots, ahead, curve, season) {
    const keep = (pos, age, years) => { const row = curve[pos]?.[Math.max(21, Math.min(36, Math.round(age)))]; return years > 0 && row ? row[years - 1] ?? 0 : 1; };
    const pool = [];
    assets.forEach(a => {
      if (!(a.value > 0)) return;
      if (a.type !== 'pick') { if (curve[a.pos]) pool.push({ pos: a.pos, v: a.value * keep(a.pos, a.age, ahead) }); return; }
      const since = ahead - Math.max(0, a.season - season);
      if (since >= 0) pool.push({ pos: 'WR', v: a.value * keep('WR', 22, since) });
    });
    return Vault.bestSlotAssignment(pool, slots, p => p.v).total;
  },
  slotAllows(slot) {
    return { FLEX: ['RB', 'WR', 'TE'], SUPER_FLEX: ['QB', 'RB', 'WR', 'TE'], WRRB_FLEX: ['RB', 'WR'], REC_FLEX: ['WR', 'TE'] }[slot] || [slot];
  },
  bestSlotAssignment(plist, slots, scoreOf = null) {
    const scorer = scoreOf || (p => p?.projected === false ? NaN : (Number.isFinite(p?.ppg) ? p.ppg : NaN));
    // Exact assignment: restricted slots first, then optimize the overlapping
    // flex slots. Choosing the top N of a fixed position cannot hurt an optimum:
    // interchangeable players of that position can be swapped between its slots.
    const allowed = slots.map(s => Vault.slotAllows(s));
    const positions = [...new Set(allowed.flat())];
    const positionIndex = new Map(positions.map((p, i) => [p, i]));
    const lists = positions.map(() => []);
    const candidates = [];
    plist.forEach((p, i) => {
      const pi = p ? positionIndex.get(p.pos) : null;
      if (pi == null) return;
      const value = scorer(p, i);
      if (Number.isFinite(value)) candidates.push({ p, i, pi, value });
    });
    // A player identity can fill at most one lineup slot. A malformed roster
    // with duplicate rows for the same player must not start that player twice;
    // keep the best finite scoring occurrence (earliest index on ties).
    const byIdentity = new Map(), retained = [];
    for (const c of candidates) {
      const id = c.p && (c.p.id != null ? String(c.p.id) : c.p.pid != null ? String(c.p.pid) : null);
      if (id == null) { retained.push(c); continue; }
      const prev = byIdentity.get(id);
      if (!prev) { byIdentity.set(id, c); retained.push(c); continue; }
      if (c.value > prev.value + 1e-12) { prev.duplicate = true; byIdentity.set(id, c); retained.push(c); }
    }
    for (const c of retained) if (!c.duplicate) lists[c.pi].push(c);
    lists.forEach(list => list.sort((a, b) => b.value - a.value || a.i - b.i));
    const selected = Array(slots.length).fill(null);
    const counts = positions.map(() => 0);
    const flex = [];
    allowed.forEach((eligible, index) => {
      if (eligible.length !== 1) {
        flex.push({ index, options: eligible.map(pos => positionIndex.get(pos)) });
        return;
      }
      const pi = positionIndex.get(eligible[0]);
      const candidate = lists[pi][counts[pi]];
      if (candidate && candidate.value >= 0) {
        selected[index] = candidate;
        counts[pi]++;
      }
    });
    if (flex.length) {
      const base = [], radix = [];
      let product = 1;
      lists.forEach(list => { radix.push(product); base.push(list.length + 1); product *= list.length + 1; });
      const numeric = product <= Number.MAX_SAFE_INTEGER;
      const encode = c => numeric ? c.reduce((sum, v, i) => sum + v * radix[i], 0) : c.join(',');
      const startKey = encode(counts);
      let states = new Map([[startKey, { score: 0, filled: 0, prev: null, pick: null }]]);
      const better = (score, filled, old) => !old || score > old.score + 1e-9 ||
        (Math.abs(score - old.score) <= 1e-9 && filled > old.filled);
      flex.forEach(({ options }) => {
        const next = new Map();
        states.forEach((state, key) => {
          const put = (newKey, score, filled, pick) => {
            if (better(score, filled, next.get(newKey)))
              next.set(newKey, { score, filled, prev: state, pick });
          };
          put(key, state.score, state.filled, null);
          let decoded = null;
          for (const pi of options) {
            let count;
            if (numeric) count = Math.floor(key / radix[pi]) % base[pi];
            else { if (!decoded) decoded = key.split(',').map(Number); count = decoded[pi]; }
            if (count >= lists[pi].length) continue;
            const candidate = lists[pi][count];
            const nextKey = numeric ? key + radix[pi]
              : decoded.map((v, i) => i === pi ? v + 1 : v).join(',');
            put(nextKey, state.score + candidate.value, state.filled + 1, candidate);
          }
        });
        states = next;
      });
      let best = null;
      states.forEach(v => { if (better(v.score, v.filled, best)) best = v; });
      for (let i = flex.length - 1; i >= 0 && best; i--, best = best.prev)
        selected[flex[i].index] = best.pick;
    }
    const starters = slots.map((slot, i) => {
      const choice = selected[i], p = choice?.p;
      return p ? { slot, id: p.id, name: p.name, pos: p.pos, ppg: p.ppg,
        vorp: p.vorp, playerIndex: choice.i, projectedPoints: choice.value }
        : { slot, id: null, name: null, pos: null, ppg: 0, vorp: null,
            playerIndex: null, projectedPoints: 0 };
    });
    const vorpComplete = selected.every(x => !x || Number.isFinite(x?.p?.vorp));
    return { total: selected.reduce((sum, x) => sum + (x?.value || 0), 0),
      vorpTotal: vorpComplete ? selected.reduce((sum, x) => sum + (Number.isFinite(x?.p?.vorp) ? x.p.vorp : 0), 0) : null,
      vorpComplete,
      starters, unfilledSlots: selected.filter(x => !x).length,
      missingProjections: scoreOf ? 0 : plist.filter(p => p && (p.projected === false || !Number.isFinite(p.ppg))).length };
  },
  optimalLineupDetail(plist, slots) {
    const result = Vault.bestSlotAssignment(plist, slots);
    return { total: result.total, vorpTotal: result.vorpTotal, vorpComplete: result.vorpComplete, starters: result.starters.map(({ playerIndex, projectedPoints, ...s }) => s), unfilledSlots: result.unfilledSlots, missingProjections: result.missingProjections };
  },

  optimalLineup(plist, slots) {
    return Vault.optimalLineupDetail(plist, slots).total;
  },

  /* ---------- This season, week by week ----------
     A player's PPG is what he scores in the games he plays. How many he'll
     play comes from Sleeper's weekly projections (scripts/fetch-projections.js
     stores `wk`, one character per week: '1' projected to score, '0' a bye or
     a week he's expected to miss; Sleeper zeroes injured players until their
     projected return). Vault._lineupWeeks is the league's weeks still to play,
     playoffs included (Vault.lineupWeeks), set by buildLeagueTeams. Empty in
     the offseason or when projections are for another season, and then every
     player counts every week, as before. */
  _lineupWeeks: [],
  // Records count decisions, while Sleeper requests use absolute NFL weeks.
  regularClock(s={},decisions=0) {
    const first=Number(s.start_week??1),end=Number(s.playoff_week_start??15)-1;
    const perWeek=Number(s.league_average_match)===1?2:1;
    const done=Math.min(end,first-1+Math.floor(decisions/perWeek));
    return {first,end,perWeek,done,left:Math.max(0,end-done)};
  },
  lineupWeeks(league, rosters) {
    const s = league.settings || {};
    if (league.status === 'complete') return [];
    const played = Math.max(0, ...rosters.map(r => (r.settings?.wins || 0) + (r.settings?.losses || 0) + (r.settings?.ties || 0)));
    const start = Math.max(Vault.regularClock(s,played).done + 1, s.leg || 1);
    const rounds = Math.ceil(Math.log2(Math.max(2, s.playoff_teams || 6)));
    const playoffStart = Number(s.playoff_week_start || 15);
    const last = Math.min(18, playoffStart - 1 + (Number(s.playoff_round_type) === 2 ? 2 * rounds : rounds + (Number(s.playoff_round_type) === 1 ? 1 : 0)));
    const weeks = [];
    for (let w = start; w <= last; w++) weeks.push(w);
    return weeks;
  },
  availableIn(p, w) { return !p.avail || p.avail[w - 1] !== '0'; },
  // Every rostered player's availOf result by Sleeper id, for simulateTrade.
  _availById: new Map(),
  // A roster entry's weekly availability: Sleeper's projected weeks when it has
  // them. A player on IR, PUP, suspended or not reporting whom Sleeper projects
  // for no week at all (no return date known) is out for the weeks left;
  // `availGuess` keeps his label at "On IR" rather than claiming a return week.
  availOf(proj, sleeper, pid, weeks = Vault._lineupWeeks) {
    const out = Vault.availFromInjury(proj?.wk ? { avail: proj.wk, ...(proj.wp ? { wp: proj.wp } : {}) }
      : sleeper && VAULT_CONFIG.SIDELINED_STATUSES.includes(sleeper.injury_status) ? { avail: '0'.repeat(18), availGuess: true } : {}, sleeper, weeks);
    if (pid && out.avail) Vault._availById.set(pid, out);
    return out;
  },
  /* Lineups and odds play the same back week the tag shows (user, 2026-11-04). Sleeper had Love
     back in week 10 from IR and counted Hurts and McLaurin in week 18 with their seasons over,
     which flattered teams holding hurt players. ESPN's return and IR's four-game minimum
     replace Sleeper's weeks from now on; the weeks already played stay as they are. A return
     week comes back to '1' even if Sleeper had none, except the bye. A minimum alone isn't a
     return date, so a player Sleeper has no weeks for stays out. */
  availFromInjury(out, sleeper, weeks) {
    const f = sleeper?.injury_detail;
    if (!f || !weeks?.length || (out.availGuess && !f.week && !f.season)) return out;
    const back = Vault.injuryBack({ injury: sleeper.injury_status, injuryFacts: f, ...out }, weeks);
    if (!back) return out;
    const old = out.avail || '1'.repeat(18), on = w => !back.season && w >= back.week && w !== f.bye;
    const avail = [...old].map((c, i) => (i + 1 < weeks[0] ? c : on(i + 1) ? '1' : '0')).join('');
    const { availGuess, ...rest } = out;
    return { ...rest, avail };
  },
  // Share of the weeks left he's projected to play (1 with no weekly data).
  availShare(p, weeks = Vault._lineupWeeks) {
    if (!p.avail || !weeks.length) return 1;
    let n = 0;
    for (const v of Vault.weekPpgs(p, weeks)) if (v != null) n++; // null: a week he's out
    return n / weeks.length;
  },
  // Players who'll play at least half the weeks left: the "typical week" pool
  // for the lineup shown on the page and for depth.
  typicalPool(plist, weeks = Vault._lineupWeeks) {
    return plist.filter(p => Vault.availShare(p, weeks) >= 0.5);
  },
  // Each week's matchup for one player: his projected points that week over
  // his average across the weeks he plays (Sleeper's weekly projections, `wp`),
  // so a soft matchup lifts his PPG for that week and a tough one lowers it.
  // Kept within 0.6-1.5 so one odd projection can't swing a lineup. null
  // without weekly points.
  matchupFactors(p, weeks) {
    if (!p.wp) return null;
    const vals = weeks.map(w => p.wp[w - 1] || 0), played = vals.filter(v => v > 0);
    if (!played.length) return null;
    const avg = played.reduce((a, b) => a + b, 0) / played.length;
    return vals.map(v => (v > 0 ? Math.max(0.6, Math.min(1.5, v / avg)) : 1));
  },
  // This season's lineup: the best lineup each week from who's available that
  // week at that week's matchup, averaged. total/vorpTotal are per week;
  // byWeek is each week's total (Vault.simulateSeason plays each week at it);
  // starters is the typical week's lineup, each with `starts` (weeks he'd
  // start of `weeks`), at his plain PPG.
  // Each player's points in each of `weeks` (0 when he's out), kept per player:
  // Trade Coach rebuilds the same rosters' lineups for thousands of trades
  // (2026-10-23, faster first search).
  _weekPpgCache: new WeakMap(),
  weekPpgs(p, weeks) {
    const weeksKey = weeks.join(',');
    const availKey = String(p.avail || '');
    const wpKey = Array.isArray(p.wp) ? p.wp.join(',') : String(p.wp || '');
    const hit = Vault._weekPpgCache.get(p);
    if (hit && hit.weeks === weeks && hit.weeksKey === weeksKey && hit.ppg === p.ppg && hit.projected === p.projected && hit.availKey === availKey && hit.wpKey === wpKey) return hit.out;
    if (p.projected === false) {
      const out = weeks.map(() => null);
      Vault._weekPpgCache.set(p, { weeks, weeksKey, ppg: p.ppg, projected: p.projected, availKey, wpKey, out });
      return out;
    }
    const f = Vault.matchupFactors(p, weeks);
    const out = weeks.map((w, i) => (Vault.availableIn(p, w) ? (f ? p.ppg * f[i] : p.ppg) : null));
    Vault._weekPpgCache.set(p, { weeks, weeksKey, ppg: p.ppg, projected: p.projected, availKey, wpKey, out });
    return out;
  },
  // Explicit opt-in research adapter: never use current projections for historical
  // trades. Callers must supply snapshots and weeks from the evaluation date.
  rosterTradeEvidence(before, after, slots, weeks, impact) {
    if (!impact || typeof impact.compareRosterEvidence !== 'function' ||
        !Array.isArray(slots) || !slots.length || !Array.isArray(weeks) ||
        !weeks.length || weeks.some(w=>!Number.isInteger(w)||w<1||w>18) ||
        !before?.A?.plist || !before?.B?.plist || !after?.A?.plist || !after?.B?.plist) return null;
    const optimize = (pool, week) => {
      const i=weeks.indexOf(week);
      const result=Vault.bestSlotAssignment(pool,slots,p=>Vault.weekPpgs(p,weeks)[i]);
      return {points:result.total,starters:result.starters.map(p=>p.id).filter(id=>id!=null)};
    };
    const A=impact.compareRosterEvidence(before.A.plist,after.A.plist,weeks,optimize);
    const B=impact.compareRosterEvidence(before.B.plist,after.B.plist,weeks,optimize);
    return A&&B?{A,B,researchOnly:true}:null;
  },

  seasonLineupDetail(plist, slots, weeks = Vault._lineupWeeks) {
    if (!weeks.length || !plist.some(p => p.avail)) return { ...Vault.optimalLineupDetail(plist, slots), starts: null, weeks: 0, byWeek: null };
    let total = 0, vorpTotal = 0, vorpComplete = true;
    const starts = new Map(), byWeek = new Map();
    const wp = plist.map(p => Vault.weekPpgs(p, weeks));
    weeks.forEach((w, i) => {
      const lineup = Vault.bestSlotAssignment(plist, slots, (_p, k) => wp[k][i]);
      const wTotal = lineup.total, wVorp = lineup.vorpTotal;
      if (!lineup.vorpComplete || !Number.isFinite(wVorp)) vorpComplete = false;
      else vorpTotal += wVorp;
      lineup.starters.forEach(p => {
        if (p.id != null) starts.set(p.id, (starts.get(p.id) || 0) + 1);
      });
      total += wTotal; byWeek.set(w, wTotal);
    });
    const typical = Vault.optimalLineupDetail(Vault.typicalPool(plist, weeks), slots);
    vorpComplete = vorpComplete && typical.vorpComplete;
    return { total: total / weeks.length, vorpTotal: vorpComplete ? vorpTotal / weeks.length : null, vorpComplete, starters: typical.starters.map(s => ({ ...s, starts: starts.get(s.id) || 0 })), starts, weeks: weeks.length, byWeek };
  },

  // KTC's team codes where they aren't Sleeper's.
  ktcTeam(team) { return { GBP: 'GB', JAC: 'JAX', KCC: 'KC', LVR: 'LV', NEP: 'NE', NOS: 'NO', SFO: 'SF', TBB: 'TB' }[team] || team; },
  /* Which Sleeper player a name means (user, 2026-11-05). Names aren't unique: there's a rookie
     cornerback DeVonta Smith, an LB Justin Jefferson, a CB Lamar Jackson, so a plain name lookup
     gave the Eagles' receiver a rookie label and another man's photo. The same position first,
     then the same team, then anyone on a team. With no position, a fantasy position counts. */
  _sleeperIndex: new WeakMap(),
  findSleeperId(players, name, pos, team) {
    if (!players) return null;
    let index = Vault._sleeperIndex.get(players);
    if (!index) {
      Vault._sleeperIndex.set(players, index = new Map());
      Object.entries(players).forEach(([id, p]) => {
        const key = p && Vault.normalizeName(`${p.first_name || ''} ${p.last_name || ''}`.trim());
        if (key) (index.get(key) || index.set(key, []).get(key)).push([id, p]);
      });
    }
    const score = p => (pos ? p.position === pos : ['QB', 'RB', 'WR', 'TE'].includes(p.position)) * 8 + (!!team && p.team === team) * 4 + (p.team ? 2 : 0);
    let best = null, top = -1;
    (index.get(Vault.normalizeName(name)) || []).forEach(([id, p]) => { if (score(p) > top) { top = score(p); best = id; } });
    return best;
  },
  /* A team's name, from one place. League members type these, and sentences like "Favored X"
     put them in the page, so anything that could become markup goes here, before any page
     sees it (2026-11-05: a script in a team name ran on Trade Grades). Apostrophes stay. */
  teamLabel(u, rosterId) { return String(u?.metadata?.team_name || u?.display_name || `Team ${rosterId}`).replace(/[<>"]/g, ''); },
  posBadge(pos) { return `pos-badge-${['QB', 'RB', 'WR', 'TE'].includes(pos) ? pos : 'default'}`; },
  /* Sleeper data that won't change for a while, kept in the browser for keepMinutes, so moving
     between pages doesn't ask for the same weeks again (League Overview made 91 calls). Each
     league's weeks are their own address. Refresh clears it. Falls back to a plain fetch. */
  async sleeperJson(url, keepMinutes) {
    // Coalesce overlapping callers, without allowing a cached read to satisfy
    // a caller that explicitly requested fresh data. Parse separately for each
    // caller so one consumer's mutation cannot change another's snapshot.
    const key = String(url) + '\\n' + (keepMinutes || 0);
    const inflight = Vault._sleeperInflight ||= new Map();
    let pending = inflight.get(key);
    if (!pending) {
      pending = (async () => {
        let box;
        if (keepMinutes && globalThis.caches) {
          try {
            box = await caches.open('vault-sleeper-v1');
            const hit = await box.match(url);
            const age = hit ? Date.now() - Number(hit.headers.get('x-saved')) : Infinity;
            if (age >= 0 && age < keepMinutes * 60000) {
              const body = await hit.text();
              JSON.parse(body);
              return body;
            }
          } catch { /* cache unavailable or corrupt; fetch normally */ }
        }
        const r = await fetch(url, { ...(keepMinutes === 0 ? { cache: 'no-store' } : {}), signal: globalThis.AbortSignal?.timeout?.(20000) });
        if (!r.ok) throw new Error(`Sleeper ${r.status}`);
        const body = await r.text();
        JSON.parse(body);
        if (box) {
          try { await box.put(url, new Response(body, { headers: { 'x-saved': String(Date.now()) } })); } catch {}
        }
        return body;
      })();
      inflight.set(key, pending);
    }
    try { return JSON.parse(await pending); }
    finally { if (inflight.get(key) === pending) inflight.delete(key); }
  },
  /* One meaning for each word on every page (user, 2026-11-05). Vault.term puts a dotted line under
     a label and Vault.info adds a small ? beside a heading; both open this text on hover, or on a
     tap on a phone. Static HTML can use the data-term attribute. Keep these matching How We Grade. */
  // Round numbers for a chart's axis, covering min to max in about `count` steps.
  niceTicks(min, max, count = 4) {
    const raw = (max - min || Math.abs(max) || 1) / count, mag = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw * 0.999);
    const out = [];
    for (let v = Math.floor(min / step) * step; v <= Math.ceil(max / step) * step + step / 2; v += step) out.push(+v.toFixed(6));
    return out;
  },
  // An axis label: 160k, not 160,000.
  axisNum(v) { return Math.abs(v) >= 10000 ? `${+(v / 1000).toFixed(1)}k` : v.toLocaleString(); },
  GLOSSARY: {
    wouldStart: ['Would start for you', "Their players who'd add the most to your best lineup, each on its own, in points a week for the rest of the season, with your roster as it stands now. Byes, injuries and who you'd bench are counted."],
    realTrades: ['Real trades', "How far apart this trade is on trade value, against recent completed trades in your format, and the closest real trade to it. Completed trades only: nobody can see the offers that were turned down."],
    theyStart: ['Would start for them', "Your bench players who'd add the most to their best lineup, each on its own, in points a week for the rest of the season. Your starters are left out."],
    theyWant: ['What they would want', "A team building for later wants picks and young players: your best picks, then your best young players outside your lineup."],
    quickGrade: ['Grade a Trade', "The price only: trade value, the same one the Trade Calculator uses, with Fair under 14% apart and Unfair at 41% or more. Without your roster it can't say whether the trade is good for your team."],
    managerHabit: ['How they trade', "From this manager's trades in this league: what they did in 60% or more of them. Across about 200,000 manager seasons, habits like these came back on the next trade about 1.2 to 1.5 times as often as for other managers, so it's a lean, not a rule. Which position they buy and how far behind they've gone didn't repeat, so we don't show those."],
    trackRecord: ['Track record', "Every team-side of 2024 and 2025 trades, 2.68 million of them, scored the same way as this one. A record, not a promise, and winning on value is partly built in: a side that won on price starts out ahead."],
    futureRank: ['The next three seasons', "Where each team's best lineup ranks in the league by KTC value in each coming season, before and after this trade. Each player keeps what his position and age usually keep, and a pick joins the year it's drafted, with the other teams left as they are. A rough projection for comparing rosters: it doesn't count in the verdict."],
    stressTest: ['Stress test', "This season played out again with your best incoming player gone for the rest of it and your bench filling in, on the same random games, so the difference is him. It isn't an injury forecast: it shows how much of the trade rests on one player."],
    page_overview: ['League Overview', 'Every team, this season and for the long run. Click a team to open it.'],
    page_analyzer: ['Team Analyzer', 'One team in depth: where it ranks, how this season is really going, its roster, and which way to take it. Pick any team in the menu.'],
    page_market: ['Player Market', 'What players actually go for in completed dynasty trades in leagues like yours, next to their KTC value.'],
    page_search: ['Trade Search', 'Real completed trades from dynasty leagues set up like yours. Search a player, or one for another, to see what they actually went for.'],
    page_grades: ['Trade Grades', "Every completed trade in your league, graded on trade value from the day it happened (each piece at its KTC value then, combined the way real trades combine them), then read again at today's KTC values."],
    page_managers: ['Managers', "How every manager in your league trades, from their completed trades. Ranked by Net Then, the value they came out ahead or behind at each trade's own prices: that part is skill, while how players moved afterward (Net Now) is mostly luck. Click or tap a manager for more."],
    page_lab: ['Trade Lab', 'Every two-team trade in 2024, 2025 and 2026 Sleeper dynasty leagues where every piece had a KTC price, each judged as its league stood that day. How trades turned out (value later, playoffs, titles) uses 2024 and 2025, followed for up to two years; 2026 trades are only months old. Only totals are shown: no league, team or manager.'],
    page_status: ['Data status', "Everything The Vault runs on: what's loaded, how fresh it is, and how the background jobs are doing. Nothing here depends on your league; it's the same for everyone."],
    page_rankings: ['Player Rankings', "Every player's KeepTradeCut value next to his projected points, scored with your league's own settings, with draft picks ranked among them. Sort any column or open a player or pick for its card."],
    vorp: ['VORP', "Value Over Replacement Player: points per game above the best player at his position who wouldn't start for any team in your league. QBs always score more, so this is the fair way to compare positions."],
    vorpTeam: ['VORP', "Your best lineup's points a game above the best players who wouldn't start for any team in your league. It shows how hard your starters are to replace, on a scale that compares positions fairly."],
    ppg: ['PPG', 'Points per game.'],
    ppgTeam: ['PPG', "Top number: points actually scored per game so far. Then the last three games, orange when 10% or more under the season average. Bottom number: points a week if you start your best lineup over the next 4 weeks."],
    projPpg: ['Proj. PPG', "Projected points per game in the games he plays, from Sleeper's rest-of-season projections in your league's scoring."],
    lineupPpg: ['Lineup PPG', "Points a week if you start your best possible lineup, on Sleeper's projections in your league's scoring."],
    last3: ['Last 3', 'Points per game over the last three games.'],
    value: ['Value', "KeepTradeCut's value for him in your league's format: 1QB or Superflex, with any TE premium."],
    ktc: ['KTC', "KeepTradeCut's value in your league's format."],
    market: ['Market value', "What managers actually pay for him: his KTC value, moved by the middle price of the completed trades he headlined in your format over the last 45 days. With fewer than 5 such trades he stays at his KTC value."],
    marketRank: ['Market #', 'His rank by market value. The arrow shows how far that is from his rank by KTC value.'],
    vsSimilar: ['vs similar', 'How his market value compares with players at his position and about the same KTC value.'],
    marketTrades: ['Trades', 'How many completed trades his market value comes from.'],
    trend: ['Trend', "How far his value moved over the window you picked above the table. Tracked for players rostered in your league."],
    overall: ['Overall', "The team's total dynasty value at KTC prices, players and picks added up. The big number is its rank in the league."],
    players: ['Players', "The team's total KTC value in players, without picks."],
    picks: ['Picks', 'Total KTC value of the future draft picks this team owns.'],
    age: ['Age', "The roster's average age, with more valuable players counting for more."],
    record: ['Record', 'Current record, with the projected final record below it.'],
    projRecord: ['Proj. record', 'Where your final record is projected to land when your remaining schedule is played out 4,000 times.'],
    playoffs: ['Playoff odds', "How often you make the playoffs when your remaining schedule is played out 4,000 times, with injuries and byes counted. Title odds are how often you win it all. An estimate, not a guarantee."],
    title: ['Title odds', 'How often you win the title when your remaining schedule is played out 4,000 times.'],
    window: ['Window', 'How many of the next 5 seasons this roster is projected to stay good enough for the playoffs, as players age and picks arrive.'],
    archetype: ['Archetype', "The team's build: how strong it is now against how long that lasts. The guide under the table lists each one."],
    timeline: ['Timeline', "Whether a team is judged as contending or rebuilding. Contending weighs this season's lineup heavily, rebuilding weighs long-term value. Auto reads it from the roster."],
    verdict: ['The verdict', "One answer for this team: is the trade good for them? Judged on value, roster fit, timeline and, for a contender, this season's points. Strategic grades run Exceptional, Good, Slight edge, Fair, Slight loss, Bad, Terrible. Strategic Fair is distinct from market-price Fair; thresholds remain unchanged."],
    price: ['Fair, Lopsided, Unfair', 'Whether the price is fair, based on what managers really accept. This is separate from the verdict, which says whether the trade is good for your team.'],
    depth: ['Depth', "What your lineup loses when a starter misses a game: bye weeks and injuries, refilled from your bench using your league's real slots."],
    share27: ['27+ share', 'How much of your player value is in RBs, WRs and TEs aged 27 or older.'],
    hardness: ['How hard', 'How hard this path is in your league, from how many other teams could make the trades it needs.'],
    tradeStyle: ['Trading style', "A label from simple rules on this manager's own trades."],
    everyManager: ['Every manager', "Each manager's completed trades in this league, graded at the prices on the day of each trade (then) and at today's prices (now)."],
    whoPaysUp: ['Who pays up', 'What each franchise has paid over or under KTC value, by the position of the best piece they got.'],
    standings: ['Standings', "Each team's odds come from playing the remaining schedule 4,000 times from today's record, with injuries and byes counted. Real scores count for more as the season goes."],
    bigGames: ['Games that matter', 'Your own game, and games between teams close to each other at the playoff line or the bye.'],
    whatItTakes: ['What it takes', 'The packages managers really sent for him in completed trades, grouped by kind. Mainly trades where he was most of what came back, so a package buys him and not a second starter.'],
    tradeHistory: ['Trade history', 'Every completed Sleeper trade he was in since 2024, across all leagues, by month.'],
    tradesBehind: ['The trades behind it', "The completed trades his market value comes from, newest first. The most extreme tenth at each end is faded, since a middle price barely moves for them."],
    valueOverTime: ['Value Over Time', "His KTC value by day, in your league's format."],
    ppgOverTime: ['PPG Over Time', 'His season points per game at each date, in your scoring.'],
    pointsByWeek: ['Points by week', 'What he really scored each week this season, in your scoring.'],
    playoffWeeks: ['Playoff weeks', "Sleeper's projected points for him in weeks 15 to 17, in your scoring."],
    starterLine: ['Over a starter', "Games where he beat his position's replacement level: what the best player who wouldn't start in your league scores a game."],
    recentTrades: ['Recent trades', 'The latest completed trades he headlined, in leagues like yours. Paid vs KTC is what the team getting him sent over or under his KTC value.'],
    scheduleLeft: ['Schedule left', "Each game left before the playoffs, with the opponent's projected lineup that week: who's available, byes and matchups included. Green is easier than the league's average that week, orange harder."],
    picksByYear: ['Picks by year', "Each team's future picks at KTC value, year by year, with its 1sts counted. Brighter means more value that year."],
    whatIf: ['What if he\'s out?', "Your remaining schedule played out 4,000 times with him gone for the rest of the season and your best lineup rebuilt each week, on the same random games as your real odds so the difference is the player."],
    window5: ['Contention window', 'Each bar is one of the next seasons: how much value this roster is projected to have then. Green seasons are good enough for the playoffs.'],
    mixedPackage: ['Mixed package', 'A trade with both players and draft picks. Price and timing use additive market estimates for every asset. Lineup points and win estimates reverse only directly exchanged players, so an unresolved pick stays separate.'],
    avoidedDepreciation: ['Avoided depreciation', 'Gross market value a manager did not lose at a matured post-trade horizon when a sold asset fell. Reported separately at every matured horizon on the complete outgoing package base. Package totals need one shared observation date for every asset; differing dates are withheld. It is a market observation, not realized profit or a prediction.'],
    missedAppreciation: ['Missed appreciation', 'Gross market value a manager did not gain at a matured post-trade horizon when a sold asset rose. Reported separately from avoided depreciation; net market return combines both.'],
    fixedPickSlot: ['Fixed pick slot', 'A pick timing mark follows one estimated draft slot set at the trade date and stops before the draft year. Its return is price movement for that fixed slot only; changes in the projected slot are not inferred.'],
    unresolvedDraftRight: ['Unresolved draft right', 'A traded draft pick that has not yet become a drafted player in the available records. It has no realized player production until the conversion is recorded.'],
  },
  glossaryHtml(key) {
    const g = Vault.GLOSSARY[key];
    return g ? `<div class="font-semibold text-zinc-100 mb-0.5">${g[0]}</div><div class="text-zinc-300">${g[1]}</div>` : '';
  },
  // A word with an explanation behind it: dotted line, hover or tap.
  term(key, label) { return `<span data-term="${key}">${label}</span>`; },
  // A small ? beside a heading that says what the section is showing.
  info(key) { return `<span class="term-i" data-term="${key}" tabindex="0" role="note" aria-label="${Vault.escapeHtml(Vault.GLOSSARY[key]?.[1] || '')}">?</span>`; },
  // What to show when a page can't load. Our own messages pass through; a dropped connection or a bad response doesn't.
  loadError(e) {
    const m = String(e?.message || '');
    if (!m || e instanceof TypeError || e instanceof ReferenceError || e instanceof SyntaxError || /^Sleeper \d|^HTTP|status|fetch/i.test(m)) return "Couldn't reach Sleeper or The Vault's data just now. Check your connection and refresh the page.";
    return m;
  },
  // Players you're keeping an eye on, kept in this browser, the same list in every league.
  watchList() { try { return new Set(JSON.parse(localStorage.getItem('vault_watchlist') || '[]')); } catch { return new Set(); } },
  isWatched(norm) { return Vault.watchList().has(norm); },
  toggleWatch(norm) {
    const list = Vault.watchList();
    if (!list.delete(norm)) list.add(norm);
    try { localStorage.setItem('vault_watchlist', JSON.stringify([...list])); } catch {}
    return list.has(norm);
  },
  watchMark(name) { return Vault.isWatched(Vault.normalizeName(name)) ? '<span class="text-amber-300 text-[11px] ml-1" title="On your watchlist">★</span>' : ''; },
  // One name for a pick everywhere: "2027 Mid 1st", or "2027 1st" with no tier known.
  pickName(a) {
    const round = [, '1st', '2nd', '3rd', '4th', '5th'][a.round] || `Round ${a.round}`, tier = a.tier ? `${a.tier[0].toUpperCase()}${a.tier.slice(1)} ` : '';
    return `${a.season} ${tier}${round}`;
  },
  // A team's name that opens its card when clicked (player-card.js).
  teamLink(t) { return `<span class="player-link" data-team="${t.rosterId}">${Vault.escapeHtml(t.teamName)}</span>`; },
  // A small button for his card, where clicking the name does something else.
  cardIcon(name) { return `<span data-player="${Vault.escapeHtml(name)}" role="button" title="Open player card" aria-label="Open ${Vault.escapeHtml(name)} player card" style="min-width:28px;min-height:28px" class="inline-grid place-items-center align-middle size-5 ml-1 rounded text-zinc-500 hover:text-amber-300 cursor-pointer"><svg viewBox="0 0 24 24" class="size-3.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2"/><path d="M14 10h4M14 14h4M6 16c.6-1.2 1.6-1.8 3-1.8s2.4.6 3 1.8"/></svg></span>`; },
  // A player's name that opens his card when clicked (player-card.js). label is what shows.
  playerLink(name, label = name) { return `<span class="player-link" data-player="${Vault.escapeHtml(name)}">${Vault.escapeHtml(label)}</span>`; },
  // A trade piece: a player's name opens his card, a pick is plain text. Pass anything with name and pos.
  assetLink(a) { return a.type === 'pick' || !a.pos || a.pos === 'PICK' ? Vault.escapeHtml(a.name) : Vault.playerLink(a.name); },
  // "GB · 27": a player's NFL team and age, for rows and search lists (user, 2026-11-04).
  playerInfo(a) { return [a.nfl || 'FA', a.age ? Math.floor(a.age) : ''].filter(Boolean).join(' · '); },
  // Team and age beside a name and position, anywhere (user, 2026-11-05). Many pages only have
  // the name and position, so those get a span the player list fills in once it's loaded.
  playerMeta(a) {
    if (a.type === 'pick' || !a.name || /^pick$/i.test(a.pos || '')) return '';
    return a.nfl != null ? Vault.escapeHtml(Vault.playerInfo(a)) : `<span data-facts="${Vault.escapeHtml(a.name)}" data-pos="${Vault.escapeHtml(a.pos || '')}"></span>`;
  },
  // "WR · GB · 27", where the position already reads as gray text.
  posMeta(a) { const m = Vault.playerMeta(a); return `${Vault.escapeHtml(a.pos || '')}${m ? ` · ${m}` : ''}`; },
  // " GB · 27" after a name, where a badge shows the position.
  metaSpan(a) { const m = Vault.playerMeta(a); return m ? ` <span class="text-[12px] font-normal text-zinc-500 whitespace-nowrap">${m}</span>` : ''; },
  // "WR, GB, 27" in a search list. The list matches on it, so a team or age finds players.
  playerSearchInfo(a) { return [a.pos, a.nfl || 'FA', a.age ? Math.floor(a.age) : ''].filter(Boolean).join(', '); },
  // A Sleeper player's injury tag, carried on each roster entry (and so on every
  // trade asset built from one).
  injuryOf(p) {
    if (!p || !p.injury_status) return {};
    return { injury: p.injury_status, injuryPart: p.injury_body_part || '', injuryNote: p.injury_notes || '', injuryNews: p.news_updated || 0, injurySince: p.injury_since || '', injuryFacts: p.injury_detail || null };
  },
  /* When a player is back: ESPN's return date first, then the first week Sleeper projects him
     (user, 2026-11-04: Love read "back week 10" from Sleeper's projections from IR, with ESPN at
     week 13). Null when he plays this week. A week or two off in the projections can be a bye,
     so short gaps only count for IR-type statuses. */
  injuryBack(a, weeks = Vault._lineupWeeks) {
    const f = a.injuryFacts, now = weeks[0];
    const read = () => {
      if (f?.season) return { season: true };
      if (f?.week) return f.week > now ? { week: f.week, date: f.back } : null;
      if (!a.avail || a.availGuess || !weeks.length) return null;
      const next = weeks.find(w => Vault.availableIn(a, w));
      if (next == null) return { season: true };
      const longTerm = VAULT_CONFIG.SIDELINED_STATUSES.includes(a.injury);
      return next > now + 1 || (next > now && longTerm) ? { week: next } : null;
    };
    const back = read(), min = Vault.injuryMin(a);
    return !back?.season && min > now && !(back?.week >= min) ? { week: min } : back; // nobody's back before IR's minimum
  },
  // The earliest week back from IR under the four-game rule (scripts/fetch-injury-details.js).
  injuryMin(a) { return (a.injury === 'IR' && a.injuryFacts?.min) || null; },
  // The expected week back from IR, or null for unknown: ESPN's return when the rule allows it
  // (Adams: ESPN week 11, minimum 12), otherwise a later week from Sleeper's projections.
  injuryExpected(a, weeks = Vault._lineupWeeks) {
    const f = a.injuryFacts, min = Vault.injuryMin(a), back = Vault.injuryBack(a, weeks);
    if (f?.week >= min) return { week: f.week, date: f.back };
    return back?.week && back.week !== min ? { week: back.week } : null;
  },
  /* The tag (user, 2026-11-04): Q, Out and IR are very different news, so each looks different
     and leads with its status. Q and D are a letter in amber and orange, Out a red outline,
     IR filled red. { text, short for narrow lists, cls for a boxed tag, ink for plain text }. */
  injuryTag(a, weeks = Vault._lineupWeeks) {
    if (!a?.injury) return null;
    const [word, cls, ink] = {
      Questionable: ['Q', 'border-amber-400/30', 'text-amber-300'],
      Doubtful: ['D', 'border-orange-400/40', 'text-orange-300'],
      Out: ['Out', 'border-rose-500/40', 'text-rose-300'],
      IR: ['IR', 'border-rose-500/60 bg-rose-500/25', 'text-rose-100'],
      PUP: ['PUP', 'border-rose-500/60 bg-rose-500/25', 'text-rose-100'],
      Sus: ['Susp.', 'border-white/15', 'text-zinc-300'],
      DNR: ['DNR', 'border-white/15', 'text-zinc-300'],
    }[a.injury] || [a.injury, 'border-white/15', 'text-zinc-300'];
    const back = Vault.injuryBack(a, weeks), part = (a.injuryFacts?.type || a.injuryPart || '').split(' - ')[0].toLowerCase(), of = part ? ` (${part})` : '';
    const style = { cls: `${cls} ${ink}`, ink };
    if (back?.season) return { ...style, text: `${word === 'Out' ? 'Out' : `${word}, out`} for the season${of}`, short: word === 'Out' ? 'Out for season' : `${word}, season` };
    const min = Vault.injuryMin(a);
    if (min) {
      const exp = Vault.injuryExpected(a, weeks)?.week, floor = min > weeks[0] ? `min wk ${min}` : 'eligible';
      return { ...style, text: `IR (${floor}, ${exp ? `exp wk ${exp}` : 'exp unknown'})`, short: exp ? `IR, exp wk ${exp}` : min > weeks[0] ? `IR, min wk ${min}` : 'IR' };
    }
    if (back?.week) return { ...style, text: `${word}, back week ${back.week}${of}`, short: `${word}, back wk ${back.week}` };
    return { ...style, text: word.length > 1 ? `${word}${of}` : word, short: word };
  },
  /* The card behind an injury tag (user, 2026-11-04): what it is, how long the player has been
     listed, when back, the last game played. ESPN's facts when it has him, Sleeper's otherwise. */
  injuryRows(a, weeks = Vault._lineupWeeks) {
    const esc = Vault.escapeHtml, f = a.injuryFacts || {};
    const day = d => new Date(typeof d === 'string' ? `${d}T12:00:00` : d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const status = { IR: 'Injured reserve', PUP: 'PUP list', Sus: 'Suspended', DNR: 'Not reporting', NA: 'Not with team' }[a.injury] || a.injury;
    const [main, sub] = (f.type || a.injuryPart || '').split(' - ');
    const what = `${main}${sub ? `: ${sub.toLowerCase()}` : ''}${f.detail ? ` ${f.detail.toLowerCase()}` : ''}${f.side ? `, ${f.side.toLowerCase()}` : ''}`;
    const back = Vault.injuryBack(a, weeks), updated = f.date || a.injuryNews;
    const rows = [];
    if (main) rows.push(['Injury', what]);
    if (a.injuryNote && !f.detail) rows.push(['Note', a.injuryNote]);
    rows.push(['Status', a.injurySince ? `${status} since ${day(a.injurySince)}` : status]);
    const min = !back?.season && Vault.injuryMin(a);
    const when = b => `Week ${b.week}${b.date ? ` (${day(b.date)})` : ''}`;
    if (min) {
      const exp = Vault.injuryExpected(a, weeks);
      rows.push(['Minimum', min > weeks[0] ? `Week ${min}, after 4 games on IR` : 'Eligible to return now']);
      rows.push(['Expected', exp ? when(exp) : 'Unknown']);
    } else if (back) rows.push(['Back', back.season ? 'Not this season' : when(back)]);
    if (f.last) rows.push(['Last played', `Week ${f.last}, ${f.games} game${f.games === 1 ? '' : 's'} this season`]);
    if (updated) rows.push(['Updated', day(updated)]);
    return `<div class="grid grid-cols-[76px_1fr] gap-x-3 gap-y-1">${rows.map(([k, v]) => `<span class="text-zinc-500">${k}</span><span class="text-zinc-200">${esc(v)}</span>`).join('')}</div>
      <div class="text-[11px] text-zinc-500 mt-2">From ${a.injuryFacts?.type ? 'ESPN and Sleeper' : 'Sleeper'}</div>`;
  },
  injuryCard(a, weeks = Vault._lineupWeeks) {
    return `<div class="font-medium text-zinc-100 mb-1.5">${Vault.escapeHtml(a.name)}</div>${Vault.injuryRows(a, weeks)}`;
  },
  // injuryText cut down for narrow lists: "Out for season", "Back wk 8", "IR".
  injuryShort(a) {
    const t = Vault.injuryText(a);
    if (!t) return '';
    const back = t.match(/back week (\d+)/);
    if (back) return `Back wk ${back[1]}`;
    if (t.startsWith('Out for the season')) return 'Out for season';
    return { 'On IR': 'IR', 'On PUP': 'PUP', Suspended: 'Susp.', 'Not reporting': 'DNR' }[t.split(' (')[0]] || t;
  },
  // How an injured player reads in the UI, from his weekly projections:
  // "Out for the season (knee)", "Out, back week 8 (hamstring)". A week or two
  // off can be a bye, so short gaps only show for IR-type statuses. With no
  // weekly data (the offseason, or no projection at all), IR-type statuses
  // read "On IR (knee)".
  injuryText(a, weeks = Vault._lineupWeeks) {
    if (!a || !a.injury) return '';
    const part = (a.injuryPart || '').split(' - ')[0].toLowerCase();
    const withPart = t => (part ? `${t} (${part})` : t);
    const longTerm = VAULT_CONFIG.SIDELINED_STATUSES.includes(a.injury);
    const back = Vault.injuryBack(a, weeks);
    if (back) return withPart(back.season ? 'Out for the season' : `Out, back week ${back.week}`);
    if (a.avail && !a.availGuess && weeks.length) return '';
    if (!longTerm) return '';
    return withPart({ IR: 'On IR', PUP: 'On PUP', Sus: 'Suspended', DNR: 'Not reporting' }[a.injury] || a.injury);
  },

  /* ---------- Full league team-building pipeline ----------
     Single source of truth used by app.html (League Overview) and
     team-analyzer.html (Team Analyzer). Previously each page had its
     own copy of this logic and they had drifted out of sync — most
     notably team-analyzer.html was valuing every rookie pick as
     "mid" tier instead of ranking tiers by standings like app.html did.
     Fixing that drift was the main reason to centralize this. */
  async buildLeagueTeams(leagueId, { liveWeeks, raceSnapshot } = {}) {
    const coreLoad=Vault.fetchSleeperCore(leagueId,raceSnapshot);
    const valueLoad=Vault.fetchValueSheets();
    const directionLoad = liveWeeks
      ? liveWeeks.then(rows => Array.from({length:19}, (_, i) => rows.get(leagueId + ':' + i)))
      : Vault.fetchDirectionWeeks(leagueId).catch(()=>Array(19).fill(null));
    const [{league,users,rosters,players,traded,drafts,draftsAvailable},{ktcData,projData,gradeData}]=await Promise.all([coreLoad,valueLoad]);
    globalThis.VaultResearch?.setFeeds?.({ktc:ktcData,projections:projData,grade:gradeData});
    const isSF = Vault.isSuperflex(league);
    const pickYears = Vault.futurePickYears(league, drafts);
    const { valMap, ppgMap, pickMap } = Vault.buildValueMaps({ ktcData, projData, gradeData, isSF, scoringSettings: league.scoring_settings, pickYears });

    const userMap = new Map(users.map(u => [u.user_id, u]));
    const slots = (league.roster_positions || []).filter(s => !['BN', 'IR', 'TAXI'].includes(s));
    // Weeks left to build this season's lineups over (Vault.seasonLineupDetail);
    // only when the projections are for this league's season.
    const projectionSeasonMatches=projData.season!=null&&league.season!=null&&String(projData.season)===String(league.season);
    Vault._lineupWeeks = projectionSeasonMatches ? Vault.lineupWeeks(league, rosters) : [];
    Vault._availById = new Map();

    // Replacement-level PPG per position, for VORP (see Vault.computeReplacementLevels)
    // — needs PPG joined by NAME across the whole KTC universe, not just rostered
    // players (buildProjectedPpgMapById only covers Sleeper IDs on THIS roster).
    const ppgByName = Vault.buildProjectedPpgMapByName(projData, league.scoring_settings);
    // How many starters a typical team here actually fields at each position (see
    // Vault.computeStartable). Used by positionalProfile so "surplus" reflects real
    // roster depth vs. this league's own format — a 3rd QB is full Superflex depth
    // (2 startable + 1 bye-week/insurance buffer), not surplus, even though 3
    // rostered QBs would be real excess in a 1QB league with no Superflex.
    const startable = Vault.computeStartable(slots, ktcData, ppgByName, rosters.length);
    const replacementLevels = Vault.computeReplacementLevels(ktcData, ppgByName, slots, rosters.length);

    const YEARS = pickYears, ROUNDS = VAULT_CONFIG.PICK_ROUNDS;
    const pickOwner = new Map();
    YEARS.forEach(y => ROUNDS.forEach(r => rosters.forEach(ro => pickOwner.set(`${y}-${r}-${ro.roster_id}`, ro.roster_id))));
    traded.filter(p => YEARS.includes(+p.season)).forEach(p => {
      const to = Number(p.owner_id);
      if (to && to !== p.roster_id) pickOwner.set(`${p.season}-${p.round}-${p.roster_id}`, to);
    });
    const own = new Map(rosters.map(r => [r.roster_id, []]));
    pickOwner.forEach((o, k) => {
      const [s, r, orig] = k.split('-');
      own.get(o).push({ season: +s, round: +r, original: +orig });
    });

    const built = rosters.map(r => {
      const u = userMap.get(r.owner_id) || {};
      const tn = Vault.teamLabel(u, r.roster_id);
      // Sleeper's league-users endpoint returns display_name, never username.
      const un = u.display_name || u.username || '';
      const plist = (r.players || []).map(pid => {
        const p = players[String(pid)] || {};
        const nm = `${p.first_name || ''} ${p.last_name || ''}`.trim();
        const ppgRaw = ppgMap.get(String(pid));
        const hasProjection = Number.isFinite(ppgRaw) && ppgRaw >= 0;
        const ppg = hasProjection ? ppgRaw : 0;
        const pos = Vault.fantasyPos(p.position, nm);
        return { id: String(pid), projected: hasProjection, name: nm, pos, age: Vault._ktcAge.get(Vault.normalizeName(nm)) || p.age || 0, nfl: p.team || '', value: valMap.get(Vault.normalizeName(nm)) || 0, ppg, vorp: hasProjection ? Vault.vorp(ppg, pos, replacementLevels) : null, ...Vault.availOf(projData.players?.[String(pid)], p, String(pid)), ...Vault.injuryOf(p) };
      });
      const total = plist.reduce((s, p) => s + p.value, 0);
      const qb = plist.filter(p => p.pos === 'QB').reduce((s, p) => s + p.value, 0);
      const rb = plist.filter(p => p.pos === 'RB').reduce((s, p) => s + p.value, 0);
      const wr = plist.filter(p => p.pos === 'WR').reduce((s, p) => s + p.value, 0);
      const te = plist.filter(p => p.pos === 'TE').reduce((s, p) => s + p.value, 0);
      // Count of ROSTERED players at each position with real trade value (mirrors
      // tradeableAssets' "meaningful asset" floor) — used alongside `startable` so
      // positionalProfile can tell "3 good QBs in a Superflex league" (full depth)
      // apart from "3 good QBs in a 1QB league" (real surplus), not just go by
      // dollar value percentile.
      const posFloor = Math.max(300, total * 0.02);
      const posCount = {
        qb: plist.filter(p => p.pos === 'QB' && p.value >= posFloor).length,
        rb: plist.filter(p => p.pos === 'RB' && p.value >= posFloor).length,
        wr: plist.filter(p => p.pos === 'WR' && p.value >= posFloor).length,
        te: plist.filter(p => p.pos === 'TE' && p.value >= posFloor).length
      };
      // Real production at each position — top-N by PPG where N is that position's
      // own startable-slot count, NOT a naive sum across every rostered player.
      // Summing would reward hoarding committee-back-caliber depth (five 8-PPG RBs
      // summing to more than two 18-PPG bell cows) over actually having good
      // starters, which is backwards — this mirrors the "best lineup fills slots"
      // logic in optimalLineupDetail rather than inventing a different notion of
      // positional strength. Dynasty value (qb/rb/wr/te above) can be high on a
      // position that isn't actually producing (hurt, buried, aging) or middling
      // value can be outproducing it — positionalProfile blends both signals
      // instead of trusting price alone.
      const topPpg = (pos, n) => plist.filter(p => p.pos === pos).map(p => p.ppg * Vault.availShare(p))
        .sort((a, b) => b - a).slice(0, n).reduce((s, v) => s + v, 0);
      const posPpg = {
        qb: topPpg('QB', startable.qb),
        rb: topPpg('RB', startable.rb),
        wr: topPpg('WR', startable.wr),
        te: topPpg('TE', startable.te)
      };
      const vAge = plist.filter(p => p.value > 0 && p.age > 0);
      const sumV = vAge.reduce((s, p) => s + p.value, 0);
      const age = sumV ? vAge.reduce((s, p) => s + p.value * p.age, 0) / sumV : 0;
      const { total: opt, vorpTotal, starters: lineup, byWeek: optByWeek } = Vault.seasonLineupDetail(plist, slots);
      const pricedPlayers = plist.filter(p => p.value > 0).length;
      const unpricedPlayers = plist.length - pricedPlayers;
      const unprojectedPlayers = plist.filter(p => p.projected === false).length;
      // Real season standings (Sleeper's own scoreboard record), not a value or
      // trade-derived stat — wins/losses/ties are tracked directly on the roster.
      const rs = r.settings || {};
      const record = {
        wins: rs.wins || 0, losses: rs.losses || 0, ties: rs.ties || 0, division:rs.division,
        fpts: (rs.fpts || 0) + (rs.fpts_decimal || 0) / 100,
        fptsAgainst: (rs.fpts_against || 0) + (rs.fpts_against_decimal || 0) / 100
      };
      // Who's CURRENTLY parked on taxi/IR — not generically available capacity for
      // a newly-acquired trade piece the way a bench slot is (taxi needs rookie/
      // sophomore eligibility and a league-specific deadline; IR needs an actual
      // injury designation), so roster-space checks need to know who's stashed
      // there apart from plist.length alone. String ids, matching plist's own p.id.
      const taxiIds = new Set((r.taxi || []).map(String));
      const reserveIds = new Set((r.reserve || []).map(String));
      return { draftsAvailable, playoffTeams: league.settings?.playoff_teams, rosterId: r.roster_id, ownerId: r.owner_id, coOwners:r.co_owners||[], rosterPlayers:r.players||[], teamName: tn, username: un, total, qb, rb, wr, te, age, opt, optByWeek, vorpTotal, lineup, plist, posCount, posPpg, startable, pricesComplete: unpricedPlayers === 0, pricedPlayers, unpricedPlayers, unprojectedPlayers, picks: own.get(r.roster_id) || [], record, taxiIds, reserveIds };
    });

    /* ---------- Per-player value/production divergence ----------
       Dynasty VALUE (KTC market price — weighted toward proven track record and
       long-term ceiling, see Vault.adjustedValue) and PROJECTED PPG (this season's
       raw box-score math, see buildProjectedPpgMapById) come from two completely
       independent sources and are answering different questions ("what's this worth
       long-term" vs. "how many points will this score THIS year") — they can
       legitimately disagree, and that disagreement is itself useful information a
       trade shouldn't silently paper over. valuePct/ppgPct rank a player against
       every OTHER rostered player at their own position, league-wide (not just
       within one team, unlike posPpg above) — the only apples-to-apples comparison
       for "is this player priced/producing like a top-tier guy at their position."
       valueRiskGap = ppgPct - valuePct: strongly positive means producing well
       above what the market currently pays (an aging vet whose price crashed but
       who's still starting-caliber — a real buy-low signal); strongly negative
       means priced well above this year's actual output (a rookie stash getting
       paid for potential, not production yet — real bust risk if it never arrives).
       Requires at least 4 players at the position leaguewide to rank meaningfully;
       skips positions too thin to have a real percentile spread. */
    ['QB', 'RB', 'WR', 'TE'].forEach(pos => {
      const atPos = built.flatMap(t => t.plist.filter(p => p.pos === pos && p.value > 0 && p.ppg > 0));
      if (atPos.length < 4) return;
      const vals = atPos.map(p => p.value).sort((a, b) => a - b);
      const ppgs = atPos.map(p => p.ppg).sort((a, b) => a - b);
      atPos.forEach(p => {
        p.valuePct = vals.indexOf(p.value) / (vals.length - 1) * 100;
        p.ppgPct = ppgs.indexOf(p.ppg) / (ppgs.length - 1) * 100;
        p.valueRiskGap = p.ppgPct - p.valuePct;
      });
    });

    // Picks at their expected draft slot (Vault.draftRanks). Lineup strength
    // until the season odds below exist, then re-priced by projected record.
    Vault.priceTeamPicks(built, pickMap);

    /* ---------- Percentiles + z-scores (used by archetype) ----------
       valP/ppgP are continuous 0-100 percentile ranks, kept for the Archetype
       column's best-to-worst sort (archScore) and any other continuous display —
       percentile rank works fine there since sorting doesn't care about tier
       boundaries. valZ/ppgZ are z-scores of the same two underlying numbers, and
       together form the CONTENDING axis (see the block below and Vault.archetype) —
       "how strong is this team right now."

       valZ ranks by rostered-PLAYER value (t.total), not `overall` — a team's
       picks are a future-tense asset, and archetype's CONTENDING axis is a
       present-tense question. Ranking it by `overall` instead briefly seemed like
       a fix for a genuinely pick-rich team not getting credit for its picks, but it
       cut the other way just as hard: a team that trades a future pick for a
       player good enough to push it into a top-tier scoring team has made the most
       textbook contending move there is, and `overall` penalized it for exactly
       that, since the pick it gave up (now someone else's) still counted as a loss
       even though it was converted into real, current strength. Picks aren't
       ignored — they're a main input to the separate rebuild-posture score below
       (Vault.rebuildScore, used for trade-value posture, not this identity grid),
       which is exactly where a team's future assets belong.

       ppgZ is centered on the real PLAYOFF LINE (Vault.playoffLine), not the league
       average — "Contender" should mean what it says: in real playoff position, not
       just scoring better than the league's bottom half happens to drag the mean
       down to. In a league that sends most teams to the playoffs (6 of 10 here),
       those two bars can sit in very different places. valZ has no equivalent
       external bar (there's no "playoff line" for dynasty trade value) so it stays
       centered on the mean. */
    const vals = built.map(t => t.total).sort((a, b) => a - b);
    const opts = built.map(t => t.opt).sort((a, b) => a - b);
    const { mean: meanTotalVal, std: stdTotalVal } = Vault.meanStd(built.map(t => t.total));
    const { std: stdOpt } = Vault.meanStd(built.map(t => t.opt));
    const { playoffLine } = Vault.playoffLine(built);
    built.forEach(t => {
      t.valP = vals.indexOf(t.total) / (vals.length - 1) * 100;
      t.ppgP = opts.indexOf(t.opt) / (opts.length - 1) * 100;
      t.valZ = stdTotalVal ? (t.total - meanTotalVal) / stdTotalVal : 0;
      t.ppgZ = stdOpt ? (t.opt - playoffLine) / stdOpt : 0;
    });

    /* ---------- Longevity (Vault.contentionWindow-derived, feeds the archetype grid) ----------
       "How many of the next 5 projected years does this roster clear the league's
       real playoff line" — the exact same position-decay + arriving-picks model
       Team Analyzer and the Trade Calculator already chart per-team, not a fresh
       formula. Answers "how long will THIS roster stay good," which is a different
       question from a team's age or pick count in isolation: a roster can be
       pick-poor with an unremarkable average age and still project the LONGEST
       window in the league if its production is already elite and nothing's near
       its decline cliff yet (see Vault.rebuildScore below for where age/picks DO
       still matter). avgProjPpg is a tiebreaker only — its /100000 keeps it from
       ever moving the displayed, rounded year count, it only orders teams that tie
       on whole years so ranking isn't decided by array order. */
    const nTeams = built.length;
    // Season odds first, so this season's slot in every team's contention window
    // (and everything downstream: Longevity, archetype) reflects real standings on
    // every page, not just League Overview — see contentionWindow. Best effort: if
    // the schedule can't be fetched, windows fall back to the paper projection.
    const race=Vault.playoffRace(built,league);
    built.forEach(t=>{t.playoffEliminated=race.get(String(t.rosterId))??null;t.strategySeason=Number(league.season);t.projectionSeasonMatches=projectionSeasonMatches;});
    let remainingWeeks = null; // returned too, so the Trade Calculator can re-run the season with a trade
    try {
      // Weeks already counted in the standings, read off the records themselves:
      // Sleeper only adds a week to wins/losses once it's final, so a week in
      // progress must still be simulated (the median game counts as a 2nd game).

      const gamesPlayed = Math.max(0, ...built.map(t => (t.record?.wins || 0) + (t.record?.losses || 0) + (t.record?.ties || 0)));
      const {done:completedWeeks,first} = Vault.regularClock(league.settings,gamesPlayed);
      if(raceSnapshot?.schedule!=null && raceSnapshot.weeksDone!==completedWeeks)throw Error('Inconsistent standings');
      remainingWeeks = raceSnapshot?.schedule ?? await Vault.fetchRemainingSchedule(leagueId, league, completedWeeks);
      Vault.validateSeasonCoverage(built,league.settings,remainingWeeks);
      await Vault.attachLiveWeek(remainingWeeks, built, players, ppgMap, league);
      // Same trials and fixed seed as the Trade Calculator and Trade Grades, so the
      // odds hold still between visits and match the calculator's "before" numbers.
      const projections = Vault.simulateSeason(built, league, remainingWeeks, { trials: 4000, seed: 20260929 });
      built.forEach(t => {
        const p = projections.get(t.rosterId) || null;
        if(p&&t.playoffEliminated===true){p.playoffPct=0;p.championshipPct=0;}
        t.outOfRace=t.playoffEliminated===true||(remainingWeeks.length>0&&completedWeeks>=first&&Number.isFinite(p?.playoffPct)&&p.playoffPct<VAULT_CONFIG.OUT_OF_RACE_PCT);
        t.projected = p;
        t.projWins = p ? p.projWins : undefined;
        t.playoffPct = p ? p.playoffPct : undefined;
        t.championshipPct = p ? p.championshipPct : undefined;
      });
      Vault.priceTeamPicks(built, pickMap); // next draft by projected record
    } catch (e) { remainingWeeks=null; console.warn('Season simulation unavailable', e); }
    Vault.refreshWindows(built);

    /* ---------- Rebuild posture (age + picks) — NOT the same axis as Longevity above ----------
       A completely different question: not "how long will this roster stay good" but
       "is this team actively stockpiling youth/picks for later." Vault.teamMode and
       Vault.archetypeFitNotes use this to decide whether a team should value incoming
       picks/youth over proven production in a trade — a real signal, just not one
       that belongs in the archetype identity grid above (that WAS the bug: blending
       picks into "how long will this last" mislabeled a pick-poor-but-durable roster
       as short-window, and vice versa for a pick-rich team that hasn't hit yet).
       Picks are still fully visible on their own (the Picks column, t.picksValue). */
    const { mean: meanAge, std: stdAge } = Vault.meanStd(built.map(t => t.age));
    const { mean: meanPicks, std: stdPicks } = Vault.meanStd(built.map(t => t.picksValue));
    built.forEach(t => {
      t.ageZ = stdAge ? -(t.age - meanAge) / stdAge : 0;
      t.pickZ = stdPicks ? (t.picksValue - meanPicks) / stdPicks : 0;
      t.rebuildScore = t.ageZ + t.pickZ;
    });
    [...built].sort((a, b) => b.rebuildScore - a.rebuildScore)
      .forEach((t, i) => { t.rebuildRank = i + 1; t.rebuildTier = Vault.rankBand(i + 1, nTeams); });

    /* ---------- Archetype axis: CONTENDING (paired with LONGEVITY above) ----------
       contendScore blends current value + production (valZ + ppgZ) — "how strong is
       this team right now." Ranked within the league and banded via Vault.rankBand
       (Top 2/Top Half/Bottom Half/Bottom 2), then Vault.archetype looks up the
       (contendTier, longevityTier) pair in Vault.ARCHETYPE_GRID. */
    built.forEach(t => { t.contendScore = t.valZ + t.ppgZ; });
    [...built].sort((a, b) => b.contendScore - a.contendScore)
      .forEach((t, i) => { t.contendRank = i + 1; t.contendTier = Vault.rankBand(i + 1, nTeams); });

    // Archetype. archScore is a continuous Contending-strength number (valP + ppgP)
    // — kept exactly as-is since Trade Calculator/Trade Grades diff it before/after a
    // trade (dArchScore) to judge whether a deal helped or hurt, and that comparison
    // only makes sense as a small, steady delta, not a number that can jump by
    // millions the instant a trade nudges a team across an archetype boundary.
    // archSort is a SEPARATE field, only for the League Overview table's Archetype
    // column: archScore has no relationship to which archetype a team actually landed
    // in (Longevity feeds the label too), so sorting by it didn't group same-label
    // pills together at all — clicking the column looked broken. ARCHETYPE_INFO's own
    // key order is already the guide's best-to-worst hierarchy, so that's the primary
    // sort; t.overall just breaks ties within a shared label, scaled well below the
    // per-archetype bucket size so it can never cross into the next archetype's range.
    const archOrder = Object.keys(Vault.ARCHETYPE_INFO);
    const transactionWeeks=await directionLoad;
    const direction=Vault.tradeDirectionEvidence(transactionWeeks,players,Number(league.season));
    built.forEach(t => {
      t.tradeDirection=direction.byRoster.get(String(t.rosterId))||{trades:0,rebuild:0,contend:0,mixed:0,direction:'unclear',coverage:direction.coverage,expected:direction.expected,sufficient:direction.expected>0&&direction.coverage/direction.expected>=.75};
      Vault.applyArchetype(t);
      const a=t.arch;
      t.archScore = t.valP + t.ppgP;
      t.archSort = (archOrder.length - archOrder.indexOf(a)) * 1e7 + t.overall;
    });

    // Column ranks (used by the League Overview table)
    ['total', 'qb', 'rb', 'wr', 'te', 'picksValue', 'overall', 'opt', 'longevity'].forEach(k => {
      [...built].sort((a, b) => b[k] - a[k]).forEach((t, i) => t[k + 'Rank'] = i + 1);
    });
    [...built].sort((a, b) => a.age - b.age).forEach((t, i) => t.ageRank = i + 1);

    // Draft capital tier — picksValueRank banded the same way as the archetype axes,
    // shown as a small qualifier next to the archetype pill (see Vault.PICK_TIER_LABEL)
    // instead of being folded into the archetype identity itself. This is deliberately
    // the third, independently-visible fact from a team's picksValue — the whole point
    // of NOT blending draft capital into Longevity above is that a team's picks and its
    // projected window can point in different directions, and both should be visible
    // at a glance rather than one silently overriding the other.
    built.forEach(t => { t.pickTier = Vault.rankBand(t.picksValueRank, nTeams); });

    // Ranked (and the table's default sort order) by `overall`, not player-only
    // value — a team's real standing includes its picks, same as everywhere else
    // on the site now. Ranking by player value alone let a team that had just
    // traded away its picks still show up at the top of the table while its own
    // archetype (which ranks by overall) called it merely average — two numbers
    // on the same page disagreeing about how good the same team is.
    built.sort((a, b) => b.overall - a.overall);
    built.forEach((t, i) => t.rank = i + 1);

    return { league, isSF, slots, startable, replacementLevels, users, draftsAvailable, teams: built, remainingWeeks, source: { rosters, traded, drafts, players, ktcData, projData, transactionWeeks } };
  },

  /* ---------- Trade simulation ----------
     Applies a hypothetical trade to two teams and recomputes everything that
     depends on it: value, positional splits, age, optimal lineup, pick capital,
     and — critically — archetype/percentile standing recalculated against the
     REST OF THE LEAGUE unchanged, so a trade analysis can compare each team's
     before/after standing rather than just the raw value moved. */
  simulateTrade(allTeams, slots, teamAId, teamBId, giveA, giveB) {
    const A = allTeams.find(t => t.rosterId === teamAId);
    const B = allTeams.find(t => t.rosterId === teamBId);
    const giveAPlayers = giveA.filter(x => x.type === 'player');
    const giveBPlayers = giveB.filter(x => x.type === 'player');
    const giveAPicks = giveA.filter(x => x.type === 'pick');
    const giveBPicks = giveB.filter(x => x.type === 'pick');

    const pickKey = p => `${p.season}-${p.round}-${p.original}`;

    function rebuild(team, removedPlayers, addedPlayers, removedPicks, addedPicks) {
      const removedIds = new Set(removedPlayers.map(p => p.id));
      // Incoming players get their weekly availability by id (Vault._availById):
      // callers often pass slimmed copies of the asset without it.
      const plist = [...team.plist.filter(p => !removedIds.has(p.id)), ...addedPlayers.map(p => ({ ...(Vault._availById.get(String(p.id)) || {}), ...p }))];
      const total = plist.reduce((s, p) => s + p.value, 0);
      const qb = plist.filter(p => p.pos === 'QB').reduce((s, p) => s + p.value, 0);
      const rb = plist.filter(p => p.pos === 'RB').reduce((s, p) => s + p.value, 0);
      const wr = plist.filter(p => p.pos === 'WR').reduce((s, p) => s + p.value, 0);
      const te = plist.filter(p => p.pos === 'TE').reduce((s, p) => s + p.value, 0);
      // Mirrors buildLeagueTeams' posCount/posPpg — recomputed post-trade so
      // positionalProfile (used by the fit check below) sees the roster AFTER the
      // deal, not before it. `startable` is league-wide and unaffected by a trade,
      // so it carries over via the `...team` spread below without needing to be
      // recomputed here — but topPpg needs it, so read it off the pre-trade team.
      const posFloor = Math.max(300, total * 0.02);
      const posCount = {
        qb: plist.filter(p => p.pos === 'QB' && p.value >= posFloor).length,
        rb: plist.filter(p => p.pos === 'RB' && p.value >= posFloor).length,
        wr: plist.filter(p => p.pos === 'WR' && p.value >= posFloor).length,
        te: plist.filter(p => p.pos === 'TE' && p.value >= posFloor).length
      };
      const topPpg = (pos, n) => plist.filter(p => p.pos === pos).map(p => p.ppg * Vault.availShare(p))
        .sort((a, b) => b - a).slice(0, n).reduce((s, v) => s + v, 0);
      const posPpg = {
        qb: topPpg('QB', team.startable.qb),
        rb: topPpg('RB', team.startable.rb),
        wr: topPpg('WR', team.startable.wr),
        te: topPpg('TE', team.startable.te)
      };
      const vAge = plist.filter(p => p.value > 0 && p.age > 0);
      const sumV = vAge.reduce((s, p) => s + p.value, 0);
      const age = sumV ? vAge.reduce((s, p) => s + p.value * p.age, 0) / sumV : 0;
      const { total: opt, vorpTotal, starters: lineup, byWeek: optByWeek } = Vault.seasonLineupDetail(plist, slots);
      const removedKeys = new Set(removedPicks.map(pickKey));
      const picks = [...team.picks.filter(p => !removedKeys.has(pickKey(p))), ...addedPicks];
      const picksValue = picks.reduce((s, p) => s + (p.value || 0), 0);
      return { ...team, plist, total, qb, rb, wr, te, age, opt, optByWeek, vorpTotal, lineup, posCount, posPpg, picks, picksValue, overall: total + picksValue };
    }

    const newA = rebuild(A, giveAPlayers, giveBPlayers, giveAPicks, giveBPicks);
    const newB = rebuild(B, giveBPlayers, giveAPlayers, giveBPicks, giveAPicks);

    // Recompute valP/ppgP/valZ/ppgZ/contendTier/rebuildTier/longevityTier/archetype
    // against the rest of the league, unchanged. `others` holds the ORIGINAL team
    // objects from allTeams (not copies) — newA/newB need ranking against the full
    // pool to place correctly, but writing results onto `others` here would corrupt
    // live data those objects are shared with elsewhere in the app, so only newA/newB
    // get mutated; the rank computations below just read the pool, never write to it.
    const others = allTeams.filter(t => t.rosterId !== teamAId && t.rosterId !== teamBId);
    const pool = [...others, newA, newB];
    const vals = pool.map(t => t.total).sort((a, b) => a - b);
    const opts = pool.map(t => t.opt).sort((a, b) => a - b);
    const { mean: meanTotalVal, std: stdTotalVal } = Vault.meanStd(pool.map(t => t.total));
    const { std: stdOpt } = Vault.meanStd(pool.map(t => t.opt));
    const { playoffLine } = Vault.playoffLine(pool);
    const { mean: meanAge, std: stdAge } = Vault.meanStd(pool.map(t => t.age));
    const { mean: meanPicks, std: stdPicks } = Vault.meanStd(pool.map(t => t.picksValue));
    const scored = pool.map(t => ({
      t,
      contendScore: (stdTotalVal ? (t.total - meanTotalVal) / stdTotalVal : 0) + (stdOpt ? (t.opt - playoffLine) / stdOpt : 0),
      rebuildScore: (stdAge ? -(t.age - meanAge) / stdAge : 0) + (stdPicks ? (t.picksValue - meanPicks) / stdPicks : 0)
    }));
    const contendRankOf = new Map([...scored].sort((a, b) => b.contendScore - a.contendScore).map((s, i) => [s.t, i + 1]));
    const rebuildRankOf = new Map([...scored].sort((a, b) => b.rebuildScore - a.rebuildScore).map((s, i) => [s.t, i + 1]));
    // Longevity (see buildLeagueTeams for why this is a separate axis from
    // rebuildScore above) recomputed fresh across the post-trade pool, same reasoning
    // as contendScore/rebuildScore — everyone's contentionWindow is recalculated so
    // newA/newB rank fairly, but only newA/newB get the result written onto them.
    const longevityOf = new Map(pool.map(t => {
      const win = Vault.contentionWindow(t, pool);
      const avgProjPpg = win.projPPG.reduce((s, v) => s + v, 0) / win.projPPG.length;
      return [t, win.inWindow.filter(Boolean).length + avgProjPpg / 100000];
    }));
    const longevityRankOf = new Map([...pool].sort((a, b) => longevityOf.get(b) - longevityOf.get(a)).map((t, i) => [t, i + 1]));
    const pickRankOf = new Map([...pool].sort((a, b) => b.picksValue - a.picksValue).map((t, i) => [t, i + 1]));

    [newA, newB].forEach(t => {
      t.valP = vals.indexOf(t.total) / (vals.length - 1) * 100;
      t.ppgP = opts.indexOf(t.opt) / (opts.length - 1) * 100;
      t.valZ = stdTotalVal ? (t.total - meanTotalVal) / stdTotalVal : 0;
      t.ppgZ = stdOpt ? (t.opt - playoffLine) / stdOpt : 0;
      t.ageZ = stdAge ? -(t.age - meanAge) / stdAge : 0;
      t.pickZ = stdPicks ? (t.picksValue - meanPicks) / stdPicks : 0;
      t.contendScore = t.valZ + t.ppgZ;
      t.rebuildScore = t.ageZ + t.pickZ;
      t.longevity = longevityOf.get(t);
      t.contendTier = Vault.rankBand(contendRankOf.get(t), pool.length);
      t.rebuildTier = Vault.rankBand(rebuildRankOf.get(t), pool.length);
      t.longevityTier = Vault.rankBand(longevityRankOf.get(t), pool.length);
      t.pickTier = Vault.rankBand(pickRankOf.get(t), pool.length);
      Vault.applyArchetype(t);
      t.archScore = t.valP + t.ppgP;
    });

    return { before: { A, B }, after: { A: newA, B: newB }, pool };
  },

  /* ---------- Contention window ----------
     Projects roster value 5 years out with position-specific age decay, and
     estimates which of those years clear the league's playoff-line PPG. Shared by
     Team Analyzer and the Trade Calculator (to show how a trade shifts a team's
     window, not just its current value). */
  _cwRate: new WeakMap(),
  _cwProj: new WeakMap(),
  contentionWindow(t, all) {
    const startYear = Number.isInteger(t.strategySeason) ? t.strategySeason : new Date().getFullYear();
    const years = 5;

    // Decay is measured in years PAST the threshold age, relative to where the
    // player already stood today — not the player's raw future age. Without that
    // "- Math.max(0, age - threshold)" term, a player already past the threshold
    // TODAY would get discounted even at y=0 (today), understating the projection's
    // own starting point below the real, undecayed current number.
    function decayFactor(pos, currentAge, y) {
      const cfg = VAULT_CONFIG.POSITION_DECAY[pos];
      if (!cfg) return 1;
      const [threshold, rate] = cfg;
      const decayYears = Math.max(0, currentAge + y - threshold) - Math.max(0, currentAge - threshold);
      return Math.pow(rate, decayYears);
    }

    // A pick that's arrived plays like the rookies taken at its slot really did
    // (VAULT_CONFIG.ROOKIE_PPG, PPR), scaled to this league's scoring: its top
    // RB/WR/TE starters' points a game over the NFL's top as many in PPR
    // (ROOKIE_PPR_TOP). It was the pick's value at the league's value per point a
    // game, which made a late 1st a 13.6-point starter in its first year; players
    // taken there averaged 9.9 (2026-10-24, VaultValues rookie-years.js).
    // A trade only moves players between teams, so this is the same for every
    // trade in a league; computed once per list of teams.
    const flexPos = new Set(['RB', 'WR', 'TE']);
    const flexPpgs = team => (team.plist || []).filter(p => p && flexPos.has(p.pos) && Number.isFinite(p.ppg) && p.ppg > 0).map(p => p.ppg).sort((a, b) => b - a);
    const flexStarters = team => (team.lineup || []).filter(x => x && x.id && flexPos.has(x.pos)).length;
    const rateMemo = Vault._cwRate.get(all);
    let rateHit = !!rateMemo && rateMemo.stats.length === all.length;
    if (rateHit) for (let i = 0; i < all.length; i++) {
      const team = all[i], s = rateMemo.stats[i];
      const total = Number.isFinite(team.total) ? team.total : null;
      if (team !== s.ref || total !== s.total || flexStarters(team) !== s.starters) { rateHit = false; break; }
      const cur = flexPpgs(team);
      if (cur.length !== s.ppgs.length) { rateHit = false; break; }
      for (let k = 0; k < cur.length; k++) if (cur[k] !== s.ppgs[k]) { rateHit = false; break; }
      if (!rateHit) break;
    }
    let rookieScale = rateHit ? rateMemo.rate : null;
    if (rookieScale == null) {
      const perTeam = Math.max(1, Math.round(all.reduce((s, team) => s + flexStarters(team), 0) / (all.length || 1)));
      const k = perTeam * all.length;
      const ppgs = all.flatMap(team => (team.plist || []).filter(p => p && flexPos.has(p.pos) && p.ppg > 0).map(p => p.ppg)).sort((a, b) => b - a).slice(0, k);
      const leagueTop = ppgs.length ? ppgs.reduce((s, v) => s + v, 0) / ppgs.length : 0;
      const ref = Object.entries(VAULT_CONFIG.ROOKIE_PPR_TOP).map(([n, v]) => [+n, v]).sort((a, b) => a[0] - b[0]);
      const at = n => { if (n <= ref[0][0]) return ref[0][1]; for (let i = 1; i < ref.length; i++) if (n <= ref[i][0]) { const [n0, v0] = ref[i - 1], [n1, v1] = ref[i]; return v0 + (v1 - v0) * (n - n0) / (n1 - n0); } return ref[ref.length - 1][1]; };
      rookieScale = leagueTop ? leagueTop / at(k) : 1;
      Vault._cwRate.set(all, { stats: all.map(team => ({ ref: team, total: Number.isFinite(team.total) ? team.total : null, starters: flexStarters(team), ppgs: flexPpgs(team) })), rate: rookieScale });
    }
    const rookiePpg = (p, projYear) => {
      const round = p.ktcRound || p.round, row = VAULT_CONFIG.ROOKIE_PPG[`${Math.min(4, round)}.${p.ktcTier || 'mid'}`] || VAULT_CONFIG.ROOKIE_PPG['4.late'];
      return row[Math.min(2, Math.max(0, projYear - p.season))] * (round > 4 ? 0.8 : 1) * rookieScale;
    };

    // The projection depends only on this team (and the rate above), so it's kept
    // per team object: a Trade Coach search re-ranks the same untouched teams
    // against every trade (2026-10-23, faster first search). The key catches any
    // change to the roster, picks or lineup.
    const rookieScaleKey = rookieScale.toPrecision(10);
    const memo = Vault._cwProj.get(t);
    const sameProjInputs = m => {
      if (!m || m.startYear !== startYear || m.years !== years || m.total !== t.total || m.picksValue !== t.picksValue || m.lineupOpt !== t.opt || m.rookieScaleKey !== rookieScaleKey) return false;
      const lineup = t.lineup || [], picks = t.picks || [], plist = t.plist || [];
      if (m.lineup.length !== lineup.length || m.picks.length !== picks.length || m.roster.length !== plist.length) return false;
      for (let i = 0; i < lineup.length; i++) {
        const s = m.lineup[i], x = lineup[i];
        if ((x?.id ?? '') !== s.id || (x?.slot || x?.pos || '') !== s.slot || (x?.ppg ?? '') !== s.ppg) return false;
      }
      for (let i = 0; i < plist.length; i++) {
        const p = plist[i], s = m.roster[i];
        if ((p?.id ?? '') !== s.id || (p?.pos || '') !== s.pos || (p?.age ?? '') !== s.age || (p?.value ?? '') !== s.value || (p?.ppg ?? '') !== s.ppg || (p?.projected === false ? 0 : 1) !== s.projFalse || String(p?.avail || '') !== s.avail || (Array.isArray(p?.wp) ? p.wp.join('.') : '') !== s.wp) return false;
      }
      for (let i = 0; i < picks.length; i++) {
        const p = picks[i], s = m.picks[i];
        if ((p?.season ?? '') !== s.season || (p?.round ?? '') !== s.round || (p?.value ?? '') !== s.value || (p?.ktcRound ?? '') !== s.ktcRound || (p?.ktcTier ?? '') !== s.ktcTier || (p?.synthetic ? 1 : 0) !== s.synthetic) return false;
      }
      return true;
    };
    const { proj, projPPG } = sameProjInputs(memo) ? memo : (() => {
    const slots=t.lineup.map(s=>s.slot||s.pos);
    const legal=slots.length&&slots.every(Boolean);
    const rookiePositions=['RB','WR','TE'];
    const proj = [];
    const projPPG = [];
    for (let y = 0; y < years; y++) {
      const projYear = startYear + y;
      let val = 0;
      t.plist.forEach(p => { val += p.value * decayFactor(p.pos, p.age, y); });
      (t.picks || []).forEach(p => { if (projYear >= p.season) val += p.value || 0; });
      proj.push(Math.round(val));

      // Anchor this season to the same availability-aware lineup used by
      // League. Re-solve future lineups so reserves can overtake aging starters.
      if(!y&&Number.isFinite(t.opt)){projPPG.push(t.opt);continue;}
      const score=p=>{
        const age=p.age||0;
        return p.ppg*(startYear>=2026&&age>=18&&age<=50?
          Vault.researchProductionFactor(p.pos,age,y,startYear,i=>decayFactor(p.pos,age,i)/decayFactor(p.pos,age,i-1)):
          decayFactor(p.pos,age,y));
      };
      const projected=legal?Vault.bestSlotAssignment(t.plist,slots,score).starters:
        t.lineup.map(p=>({...p,projectedPoints:p.ppg}));
      let total=0;
      const replaceable=[];
      for(const starter of projected){
        const points=starter.projectedPoints||0;
        total+=points;
        if(Vault.slotAllows(starter.slot||starter.pos).some(pos=>rookiePositions.includes(pos)))replaceable.push(points);
      }
      // Existing pooled rookie proxy is limited to eligible skill slots.
      // A hypothetical budget with no round cannot produce a rookie.
      const arrived=(t.picks||[]).filter(p=>!p.synthetic&&p.season>0&&p.season<=projYear&&Number(p.round)>0)
        .map(p=>rookiePpg(p,projYear)).sort((a,b)=>b-a);
      replaceable.sort((a,b)=>a-b);
      for(let i=0;i<Math.min(arrived.length,replaceable.length);i++)total+=Math.max(0,arrived[i]-replaceable[i]);
      projPPG.push(total);
    }
    Vault._cwProj.set(t, {
      startYear, years, total: t.total, picksValue: t.picksValue, lineupOpt: t.opt, rookieScaleKey, proj, projPPG,
      lineup: (t.lineup || []).map(x => ({ id: x?.id ?? '', slot: x?.slot || x?.pos || '', ppg: x?.ppg ?? '' })),
      picks: (t.picks || []).map(p => ({ season: p?.season ?? '', round: p?.round ?? '', value: p?.value ?? '', ktcRound: p?.ktcRound ?? '', ktcTier: p?.ktcTier ?? '', synthetic: p?.synthetic ? 1 : 0 })),
      roster: (t.plist || []).map(p => ({ id: p?.id ?? '', pos: p?.pos || '', age: p?.age ?? '', value: p?.value ?? '', ppg: p?.ppg ?? '', projFalse: p?.projected === false ? 0 : 1, avail: String(p?.avail || ''), wp: Array.isArray(p?.wp) ? p.wp.join('.') : '' }))
    });
    return { proj, projPPG };
    })();
    const peak = Math.max(...proj);
    const year = startYear + proj.indexOf(peak);

    const { playoffSpots, playoffLine } = Vault.playoffLine(all);

    const valueThreshold = peak * 0.88;
    // This season, once the real standings-aware simulation has run
    // (t.playoffPct, from Vault.simulateSeason), is judged on that alone — a 4-0
    // team at 65% playoff odds is contending THIS year whatever its on-paper PPG
    // rank says, and showing "No window" next to "65% playoff odds" reads as the
    // tool contradicting itself. Future years stay on the paper projection.
    const seasonOdds = Number.isFinite(t.playoffPct) ? t.playoffPct : null;
    const inWindow = proj.map((v, i) => i === 0 && t.playoffEliminated===true ? false : i === 0 && seasonOdds != null
      ? seasonOdds >= 50
      : v >= valueThreshold && projPPG[i] >= playoffLine * 0.97);

    // No fake fallback: if no projected year actually clears the bar, windowStart/
    // End are null rather than silently defaulting to startYear (which used to be
    // indistinguishable from a genuine 1-year window starting right now).
    const hasWindow = inWindow.some(x => x);
    const startIdx = inWindow.indexOf(true);
    const endIdx = inWindow.lastIndexOf(true);
    return {
      proj, projPPG, peakYear: year, peak, startYear, inWindow, hasWindow,
      windowStart: hasWindow ? startYear + startIdx : null,
      windowEnd: hasWindow ? startYear + endIdx : null,
      years, playoffLine, playoffSpots, seasonOdds
    };
  },

  // Re-derives each team's window/longevity once season odds (t.playoffPct) have
  // landed — same math buildLeagueTeams ran before the simulation finished.
  // Keep gaps visible. A range spanning an off year is not a continuous window.
  windowYearsText(win) {
    if(Array.isArray(win.inWindow)&&Number.isInteger(win.startYear)){
      const ranges=[];
      win.inWindow.forEach((yes,i)=>{
        if(!yes)return;
        const y=win.startYear+i;
        if(i&&win.inWindow[i-1])ranges[ranges.length-1].end=y;
        else ranges.push({start:y,end:y});
      });
      return ranges.map(r=>r.start===r.end?String(r.start):r.start+'–'+r.end).join(', ')||'None';
    }
    if(win.windowStart==null||win.windowEnd==null)return 'Unknown';
    return win.windowStart === win.windowEnd ? String(win.windowStart) : `${win.windowStart}–${win.windowEnd}`;
  },
  refreshWindows(teams) {
    teams.forEach(t => {
      const win = Vault.contentionWindow(t, teams);
      t.windowYears = win.inWindow.filter(Boolean).length;
      t.windowStart = win.windowStart;
      t.windowEnd = win.windowEnd;
      t.competitiveYears = win.inWindow.flatMap((yes,i)=>yes?[win.startYear+i]:[]);
      const avgProjPpg = win.projPPG.reduce((s, v) => s + v, 0) / win.projPPG.length;
      t.longevity = t.windowYears + avgProjPpg / 100000;
    });
    [...teams].sort((a, b) => b.longevity - a.longevity)
      .forEach((t, i) => { t.longevityRank = i + 1; t.longevityTier = Vault.rankBand(i + 1, teams.length); });
  },

  /* ---------- Positional profile ----------
     Percentile-ranks a team's qb/rb/wr/te value against the rest of the league to
     flag genuine needs (<35th pct) and surpluses (>65th pct). Shared by Team
     Analyzer's trade-partner finder and the Trade Calculator's per-trade fit check
     (an incoming asset at a surplus position shouldn't read as a win just because
     the value matches).

     Value percentile alone can't tell a real surplus from full starting depth: a
     Superflex team with 3 good QBs is worth a lot of $ at QB (easily >65th pct) but
     is NOT surplus — 2 of those 3 are real starters and the 3rd is bye-week/injury
     insurance at the league's most valuable position. So a HIGH value percentile
     only counts as surplus if the team also ROSTERS more value-bearing players at
     that position than its own starting slots + a 1-player depth buffer
     (t.posCount / t.startable, from buildLeagueTeams — see comment there).

     The mirror image matters just as much: a team can rank LOW on value at a
     position while already rostering plenty of bodies there — e.g. a pile of
     replacement-level RBs whose combined value is weak even though there's no
     shortage of roster spots filled. That's a quality problem, not a scarcity one,
     and shouldn't get flagged as a "need" — doing so would make needAdjustedValue
     treat trading away one of those redundant cheap RBs as "giving up something
     needed" (inflating its cost) purely because the position's dollar total is
     low, the same mistake the surplus fix above corrects in the other direction.
     So low value only counts as a need if the team ISN'T already stacked (more
     bodies than starting slots + buffer) at that position — being genuinely thin
     on ROSTER COUNT (fewer bodies than starting slots require) is always a need
     regardless of value, since that's a real hole regardless of how good the few
     rostered players are.

     Dollar value and production aren't the same axis, and price alone can be
     wrong about which one is missing: an aging veteran is *literally* the case
     where value is low (age discount) but he can still start and produce short
     term, so a team built around one shouldn't read as needing that position —
     while a position priced high on name value that's actually hurt or buried
     isn't the strength its dollar total suggests. So posPct blends value
     percentile with a real-production percentile (t.posPpg — top-N by PPG where N
     is that position's own startable-slot count, not a naive sum; see
     buildLeagueTeams) whenever posPpg is available, same 50/50 weighting the
     Archetype system already uses for valP/ppgP at the team level. Falls back to
     value-only (old behavior) if posCount/posPpg/startable aren't present, so any
     caller passing a bare team object still works. */

  // How many starters a typical team in this league actually fields at each
  // position — the leaguewide lineup fill (leagueStarterFill) divided by team
  // count, never below the position's own dedicated slots. Used for depth
  // (positionalProfile's thin/stacked) and posPpg's top-N. This used to count
  // every eligible flex slot in full for each position (6 RB, 7 WR, 5 TE starters
  // per team in a 2RB/3WR/1TE/3FLEX/1SF league), which flagged nearly every team
  // as thin at WR/RB.
  computeStartable(slots, ktcData, ppgByName, teamCount) {
    const { used } = Vault.leagueStarterFill(ktcData, ppgByName, slots, teamCount);
    const share = pos => Math.max(slots.filter(s => s === pos).length, Math.round(used[pos] / (teamCount || 1)));
    return { qb: share('QB'), rb: share('RB'), wr: share('WR'), te: share('TE') };
  },

  /* ---------- VORP (Value Over Replacement Player) ----------
     Raw PPG conflates "good at this position" with "how scarce is this position"
     — comparing a QB's PPG to a WR's PPG directly is apples-to-oranges, since QBs
     score more raw points at EVERY tier, replacement-level included. VORP fixes
     that by subtracting each position's own replacement level first: what's left
     is genuinely comparable across positions, which is exactly why a Superflex
     league's QB premium is real and not just "QBs score more" — replacement-level
     QB (the guy on IR-stream waivers) is far worse than replacement-level RB/WR
     relative to a real starter, not because QBs individually outscore them.

     "Replacement level" = the best player at a position who wouldn't start
     anywhere in this league. Found by actually filling every team's starting
     lineup leaguewide: dedicated QB/RB/WR/TE slots first, then the flex slots
     from most to least restrictive, each taking the best projected player still
     left who's eligible for it. Replacement is the next-best player at each
     position after that. (This used to count every FLEX/SUPER_FLEX slot in full
     for RB, WR, AND TE at once — ~18 non-QB starters per team instead of ~10 —
     which put RB/TE replacement near the 60th/50th player, ~3 PPG, and made QBs
     look nearly worthless above replacement in Superflex.) Computed across the
     WHOLE KTC-ranked universe (every fantasy-relevant player), not just rostered
     ones — replacement level means "readily available," not "already on
     somebody's bench," so a bench stash on another team must not shrink the pool. */
  computeReplacementLevels(ktcData, ppgByName, slots, teamCount) {
    const { byPos, used } = Vault.leagueStarterFill(ktcData, ppgByName, slots, teamCount);
    const levels = {};
    ['QB', 'RB', 'WR', 'TE'].forEach(pos => {
      const arr = byPos[pos];
      levels[pos] = arr[used[pos]] ?? null;
    });
    return levels;
  },

  // The leaguewide lineup fill behind both replacement level (above) and
  // computeStartable: how many players at each position actually start across
  // the whole league once every flex slot goes to the best eligible player left.
  leagueStarterFill(ktcData, ppgByName, slots, teamCount) {
    const byPos = { QB: [], RB: [], WR: [], TE: [] };
    (ktcData.players || []).forEach(p => {
      if (!byPos[p.pos]) return;
      const key = Vault.normalizeName(p.name);
      const ppg = ppgByName.get(key);
      if (Number.isFinite(ppg)) byPos[p.pos].push(ppg);
    });
    Object.values(byPos).forEach(arr => arr.sort((a, b) => b - a));
    const used = { QB: 0, RB: 0, WR: 0, TE: 0 };
    // Weighted matching. Two crossing slot families (WR/RB and WR/TE)
    // can require moving a WR to leave room for an RB. Nested slots alone
    // retain the fast ordered fill. Ties prefer the established position order.
    const order=['QB','RB','WR','TE','WRRB_FLEX','REC_FLEX','FLEX','SUPER_FLEX'];
    const demand=slot=>slots.filter(x=>x===slot).length*teamCount;
    const crossing=demand('WRRB_FLEX')&&demand('REC_FLEX');
    for(const slot of order){
      if(crossing&&slot==='REC_FLEX')continue;
      const n=demand(slot);
      if(!n)continue;
      if(crossing&&slot==='WRRB_FLEX'){
        const a=n,b=demand('REC_FLEX');
        // A feasible set has RB<=a, TE<=b and RB+TE+WR<=a+b.
        // Each accepted piece preserves a matching, so the highest remaining
        // eligible value is optimal even when both slot types need the WR.
        const limits={RB:used.RB+a,TE:used.TE+b,WR:Infinity};
        for(let i=0;i<a+b;i++)take(['RB','WR','TE'],limits);
      }else{
        const eligible=Vault.slotAllows(slot);
        for(let i=0;i<n;i++)take(eligible);
      }
    }
    function take(positions,limits){
      let best=null,score=-Infinity;
      for(const pos of positions){
        if(limits&&used[pos]>=limits[pos])continue;
        const ppg=byPos[pos][used[pos]];
        if(ppg>score){best=pos;score=ppg;}
      }
      if(best)used[best]++;
    }
    return { byPos, used };
  },

  // A player's edge over the best readily-available replacement at their own
  // position (see computeReplacementLevels) — null when either input is missing
  // rather than a misleading 0, since "no projection" and "exactly replacement
  // level" are different facts.
  vorp(ppg, pos, replacementLevels) {
    if (!Number.isFinite(ppg) || !replacementLevels || replacementLevels[pos] == null) return null;
    return ppg - replacementLevels[pos];
  },

  positionalProfile(t, all) {
    const posPct = {};
    const hasPpg = !!t.posPpg;
    ['qb', 'rb', 'wr', 'te'].forEach(k => {
      const arr = all.map(x => x[k]).sort((a, b) => a - b);
      const valuePct = arr.length > 1 ? arr.indexOf(t[k]) / (arr.length - 1) : 0.5;
      if (hasPpg) {
        const ppgArr = all.map(x => x.posPpg?.[k] ?? 0).sort((a, b) => a - b);
        const ppgPct = ppgArr.length > 1 ? ppgArr.indexOf(t.posPpg[k]) / (ppgArr.length - 1) : 0.5;
        posPct[k] = (valuePct + ppgPct) / 2;
      } else {
        posPct[k] = valuePct;
      }
    });
    const DEPTH_BUFFER = 1;
    const hasRosterInfo = t.posCount && t.startable;
    const isStacked = k => hasRosterInfo && t.posCount[k] > t.startable[k] + DEPTH_BUFFER;
    const isThin = k => hasRosterInfo && t.posCount[k] < t.startable[k];
    const needs = Object.entries(posPct)
      .filter(([k, v]) => isThin(k) || (v < 0.35 && !isStacked(k)))
      .map(([k]) => k);
    const surpluses = Object.entries(posPct)
      .filter(([k, v]) => v > 0.65 && (!hasRosterInfo || isStacked(k)))
      .map(([k]) => k);
    return { posPct, needs, surpluses };
  },

  /* Scales a value by a team's need/surplus status at `pos` (from positionalProfile)
     — used both for what a team receives (a need is worth more than sticker price)
     and for what it gives up (a surplus costs less than sticker price to part with;
     a need costs more). Picks and any position outside qb/rb/wr/te pass through
     unscaled, since positionalProfile only tracks those four. */
  needAdjustedValue(value, pos, profile) {
    const k = (pos || '').toLowerCase();
    if (profile.needs.includes(k)) return value * VAULT_CONFIG.POS_NEED_MULTIPLIER;
    if (profile.surpluses.includes(k)) return value * VAULT_CONFIG.POS_SURPLUS_MULTIPLIER;
    return value;
  },

  /* KTC's own view of a trade: each side's raw total plus KTC's consolidation
     bonus (Vault.consolidationAdjustment), exactly what KeepTradeCut's calculator
     shows. No longer what the grade uses (see tradeSideValues): kept for the
     "KTC's calculator" line, so anyone can still check a trade against KTC, and
     for the market math (market-data.js, the market summaries), which measures
     what managers pay against KTC. */
  ktcSideValues(assetsA, assetsB) {
    const valsA = assetsA.map(a => a.ktcPrice ?? a.value), valsB = assetsB.map(a => a.ktcPrice ?? a.value);
    const rawA = valsA.reduce((s, v) => s + v, 0), rawB = valsB.reduce((s, v) => s + v, 0);
    // A bonus KTC hides (under ~3.3% of the trade, or an invalid solve) is left out
    // of its totals too: checked live 2026-10-24, Goff + Hubbard for Jordan Love
    // reads 9,752 vs 5,690 on KTC with no adjustment, where adding it gave +178.
    const { adjust1, adjust2, display } = Vault.consolidationAdjustment(valsA, valsB);
    const bonusA = display ? adjust1 : 0, bonusB = display ? adjust2 : 0;
    return { rawA, rawB, valueA: rawA + bonusA, valueB: rawB + bonusB, bonusA, bonusB, display };
  },

  // KTC's verdict, as its calculator words it (its evaluateTrade, read 2026-11-03):
  // Fair Trade when the gap is at most 5% of everything in the trade, otherwise
  // Favors the bigger side. Every adjustment counts here, even on a 1-for-1 and
  // even one it doesn't show. `bigger` is 'A' or 'B', whichever list KTC favors.
  ktcVerdict(assetsA, assetsB) {
    const valsA = assetsA.map(a => a.ktcPrice ?? a.value), valsB = assetsB.map(a => a.ktcPrice ?? a.value);
    const { adjust1, adjust2 } = Vault.consolidationAdjustment(valsA, valsB, { oneForOne: true });
    const sum = l => l.reduce((s, v) => s + v, 0);
    const a = Math.max(0, sum(valsA) + adjust1), b = Math.max(0, sum(valsB) + adjust2);
    // gap is the "add a player worth" number KTC shows; average sizes the trade on KTC's scale.
    return { fair: Vault.checkEquality(a, b, 5), bigger: a >= b ? 'A' : 'B', signed: (a - b) / (((a + b) / 2) || 1) * 100, gap: Math.abs(a - b), average: (sum(valsA) + sum(valsB)) / 2, adjustA: adjust1, adjustB: adjust2 };
  },

  // Another site's value on KTC's scale: what KTC has at the same rank. Roster Audit and
  // Dynasty Daddy squeeze cheap players far more than KTC does, so a share of the trade
  // overstates a small gap: 184 vs 409 on Roster Audit is 55%, but those ranks are 1,420
  // and 2,603 on KTC (user, 2026-11-04). `sorted` is the site's values, biggest first.
  _ktcScale: [],
  ktcEquivalent(value, sorted) {
    const scale = Vault._ktcScale;
    if (!scale.length || !sorted.length) return 0;
    let lo = 0, hi = sorted.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (sorted[mid] > value) lo = mid + 1; else hi = mid; }
    return scale[Math.min(lo, scale.length - 1)];
  },
  // One sorted list per site and format, kept with the site's data.
  _siteScales: new WeakMap(),
  siteScale(data, isSF, valuesOf) {
    let byFormat = Vault._siteScales.get(data);
    if (!byFormat) Vault._siteScales.set(data, byFormat = {});
    return byFormat[isSF ? 'sf' : '1qb'] ||= valuesOf().filter(v => v > 0).sort((a, b) => b - a);
  },
  // Side A's lead over side B on KTC's scale, from a site's value for each piece, the way KTC's own
  // verdict counts it (2026-11-05). Added up plainly it could point the wrong way: Boston + Mason for
  // Cook read "favors the Cook side by 2,884 (≈ 232 KTC)", with the 232 for the other side, because
  // KTC only favors one star over two pieces once its adjustment is in.
  siteKtcGap(aAssets, bAssets, value, sorted) {
    const scaled = list => list.map(a => ({ value: Vault.ktcEquivalent(value(a), sorted) }));
    const { bigger, gap } = Vault.ktcVerdict(scaled(aAssets), scaled(bAssets));
    return bigger === 'A' ? gap : -gap;
  },

  fetchDynastyDaddy() {
    if (!Vault._ddValues) Vault._ddValues = fetch(VAULT_CONFIG.DYNASTY_DADDY_URL).then(r => (r.ok ? r.json() : null)).catch(() => null);
    return Vault._ddValues;
  },

  dynastyDaddyPickId(a) { return `${a.season}${String(a.ktcTier ?? a.tier ?? 'mid').toLowerCase()}${[, "1st", "2nd", "3rd", "4th", "5th"][a.ktcRound ?? a.round]}pi`; },
  dynastyDaddyRow(a, data) { return (a.type === 'pick' ? data?.picks?.[Vault.dynastyDaddyPickId(a)] : data?.players?.[a.id]) || null; },
  // 0 means it has dropped the piece from its list (Travis Hunter on 2026-11-04, 1,648
  // within three months and 2,775 on KTC), not that he's worth nothing: no value, not a price.
  dynastyDaddyValue(a, isSF, data) { return Vault.dynastyDaddyRow(a, data)?.[isSF ? 1 : 0] || null; },
  rosterAuditValue(a, isSF, data) {
    if (a.type !== 'pick') return data?.players?.[a.id]?.[isSF ? 'sf' : '1qb'] ?? null;
    const slot = String(a.ktcTier ?? a.tier ?? 'mid').toLowerCase(), round = a.ktcRound ?? a.round;
    const pick = (data?.picks || []).find(p => p.pick_season === +a.season && p.pick_round === +round && p.pick_slot === slot);
    return pick ? pick[isSF ? 'val_sf' : 'val_1qb'] : null;
  },

  // Dynasty Daddy's own calculator: a plain sum of its values, no bonus for the
  // best piece (checked live 2026-11-03: 10,190 vs 8,956 + 5,797 reads 4,563 to
  // even). `priced` is false when a piece isn't in its values (it has 2027-2029
  // picks, rounds 1-4), with those pieces in `missing`, and `url` opens the same
  // trade on its calculator either way.
  dynastyDaddyRead(aAssets, bAssets, isSF, data) {
    const row = a => Vault.dynastyDaddyRow(a, data);
    const linkId = a => (a.type === 'pick' ? Vault.dynastyDaddyPickId(a) : row(a)?.[2]);
    const side = list => list.map(linkId).filter(Boolean).join(',');
    const url = `https://dynasty-daddy.com/trade-calculator?isSuperflex=${!!isSF}&sideA=${side(bAssets)}&sideB=${side(aAssets)}`;
    const value = a => Vault.dynastyDaddyValue(a, isSF, data);
    const sum = list => list.reduce((s, a) => s + value(a), 0);
    const missing = [...aAssets, ...bAssets].filter(a => !value(a));
    if (missing.length) return { priced: false, url, missing };
    const valueA = sum(aAssets), valueB = sum(bAssets), total = valueA + valueB;
    const scale = Vault.siteScale(data, isSF, () => Object.values(data.players || {}).map(p => p[isSF ? 1 : 0]));
    return { priced: true, url, valueA, valueB, ktcGap: Vault.siteKtcGap(aAssets, bAssets, value, scale), signed: (valueA - valueB) / ((total / 2) || 1) * 100, fair: Math.abs(valueA - valueB) < total * VAULT_CONFIG.DYNASTY_DADDY_FAIR_SHARE };
  },

  // Roster Audit's public values, loaded straight from its site in the viewer's
  // browser (no key, cached an hour by its server), so none of its data is stored
  // here. Credit and link wherever it shows: their API terms ask for it.
  fetchRosterAudit(league) {
    const format = `${Vault.isSuperflex(league) ? 'sf' : '1qb'}_ppr${Vault.rosterAuditTep(league) ? '_tep' : ''}`;
    const cache = Vault._raByFormat ||= new Map();
    if (!cache.has(format)) {
      const get = path => fetch(`https://rosteraudit.com/wp-json/ra/v1/${path}`).then(r => (r.ok ? r.json() : null)).catch(() => null);
      const pending = Promise.all([get(`rankings/values?format_key=${format}`), get('picks')]).then(([players, picks]) => {
        if (players && Array.isArray(picks?.picks)) return {players, picks:picks.picks, format, source:'live'};
        cache.delete(format);
        return null;
      });
      cache.set(format,pending);
    }
    return cache.get(format);
  },
  // Roster Audit has one TE premium setting, on or off; KTC's TE+ and up count as on.
  rosterAuditTep(league) { return !!Vault.ktcTepSuffix(league?.scoring_settings?.bonus_rec_te); },

  // A plain sum of Roster Audit's values: its calculator page says it adds no
  // consolidation adjustment, because its values come from completed trades. Only
  // the fallback when its own grade (rosterAuditGrade in trade.html) can't be had.
  rosterAuditRead(aAssets, bAssets, isSF, data) {
    const value = a => Vault.rosterAuditValue(a, isSF, data);
    const all = [...aAssets, ...bAssets];
    if (!data || all.some(a => value(a) === null)) return { priced: false };
    const sum = list => list.reduce((s, a) => s + value(a), 0);
    const valueA = sum(aAssets), valueB = sum(bAssets);
    const scale = Vault.siteScale(data, isSF, () => Object.values(data.players || {}).map(p => p[isSF ? 'sf' : '1qb']));
    return { priced: true, valueA, valueB, ktcGap: Vault.siteKtcGap(aAssets, bAssets, value, scale), signed: (valueA - valueB) / (((valueA + valueB) / 2) || 1) * 100 };
  },

  /* Trade value: what each side is worth the way managers actually trade, the
     basis of every grade on the site. Same KTC player and pick values; what
     changed is how a side's pieces add up. Tested on 1.5 million completed
     Sleeper dynasty trades (2021-2026, each priced at KTC on its own day): the
     best piece counts in full and each extra piece for less, smoothly, as
     (sum of value^p)^(1/p), with p set by the trade's best piece and how close
     the best piece on the other side is to it (Vault.tradeValueP,
     VAULT_CONFIG.FAIR_CURVE). On trades it wasn't fitted on, that calls 70% of
     real trades Fair against 30% for KTC's own adjustment (KTC's bonus fades
     whenever the best piece coming back is close to the star, and jumps around
     with small changes).

     Reported the way KTC reports its adjustment, so the numbers read the same:
     the side whose pieces are more spread out keeps its raw total, and the
     other side (the one getting the bigger single pieces) gets a consolidation
     bonus bringing it to the same ratio as the curve. A 1-for-1 has no bonus. */
  // "TURBONUTZ's", "Scrooge McDucks'" (pass an already-escaped name for HTML).
  possessive(name) { return `${name}${/s$/i.test(name) ? "'" : "'s"}`; },

  /* How much side A is worth against side B (a ratio), from piece values:
     - the fair curve: (sum of value^p)^(1/p), p by the trade's best piece and
       how close the other side's best piece is (tradeValueP);
     - pieces beyond one more than the other side sends count at
       EXTRA_PIECE_WEIGHT;
     - never less: a piece can always count as nothing, never less. Those two
       rules react to the whole trade (adding a piece close to the best one
       shifts p; a throw-in on the other side frees a roster spot), so on their
       own, adding a piece made a side worth less in 2% of random trades. So
       each side is valued at its best set of pieces against the other side's
       least favorable set, both orders averaged (exact mirror for the other
       side). It changes no ordinary trade; on held-out real trades it called
       75.0% Fair against 74.8% (VaultValues monotone-check.js, robust-eval.js).
       Sides of more than NEVER_LESS_MAX pieces use the rules as they are. */
  tradeValueRatio(valsA, valsB, { neverLess = true, recalibrated = false } = {}) {
    const W = recalibrated ? 0.5 : VAULT_CONFIG.EXTRA_PIECE_WEIGHT, desc = l => [...l].sort((x, y) => y - x);
    const edge = (a, b) => { // % A over B, a and b sorted high to low
      if (a.length === 1 && b.length === 1) return (a[0] - b[0]) / (((a[0] + b[0]) / 2) || 1) * 100;
      const top = Math.max(a[0], b[0]), baseP = Vault.tradeValueP(top, Math.min(a[0], b[0]) / (top || 1)), p = recalibrated ? 1 + 1.25 * (baseP - 1) : baseP;
      const side = (l, n) => Math.pow(l.reduce((s, v, i) => s + Math.pow(Math.max(v, 0) * (i < n + 1 ? 1 : W), p), 0), 1 / p);
      const va = side(a, b.length), vb = side(b, a.length);
      return (va - vb) / (((va + vb) / 2) || 1) * 100;
    };
    const A = desc(valsA), B = desc(valsB);
    let e;
    if (!neverLess || A.length > Vault.NEVER_LESS_MAX || B.length > Vault.NEVER_LESS_MAX) e = edge(A, B);
    else {
      const subsets = l => { const out = []; for (let m = 1; m < 1 << l.length; m++) out.push(l.filter((_, i) => m >> i & 1)); return out; };
      const SA = subsets(A), SB = subsets(B), f = SA.map(S => SB.map(T => edge(S, T)));
      const maxmin = Math.max(...f.map(row => Math.min(...row)));
      const minmax = Math.min(...SB.map((_, j) => Math.max(...f.map(row => row[j]))));
      e = (maxmin + minmax) / 2;
    }
    return (200 + e) / (200 - e);
  },
  NEVER_LESS_MAX: 6,
  // The fair curve (VAULT_CONFIG.FAIR_CURVE) at the trade's best piece `top` and
  // closeness `r` (the other side's best piece / top).
  tradeValueP(top, r) {
    const C = VAULT_CONFIG.FAIR_CURVE, lt = C.values.map(Math.log);
    const seg = (xs, x) => { if (x <= xs[0]) return [0, 0, 0]; if (x >= xs[xs.length - 1]) return [xs.length - 1, xs.length - 1, 0]; let i = 0; while (x > xs[i + 1]) i++; return [i, i + 1, (x - xs[i]) / (xs[i + 1] - xs[i])]; };
    const [i0, i1, u] = seg(lt, Math.log(Math.max(top || 0, 1))), [j0, j1, v] = seg(C.closeness, Number.isFinite(r) ? r : 1);
    const a = C.p[i0][j0] * (1 - v) + C.p[i0][j1] * v, b = C.p[i1][j0] * (1 - v) + C.p[i1][j1] * v;
    return a * (1 - u) + b * u;
  },
  /* Acceptable is not the same as fair: managers accept unfair trades, and that
     doesn't make them fair. How often accepted trades of the same kind (1-for-1,
     uneven piece counts, even with 2+ each) and value range are at least this
     lopsided (pctOff on trade value), from VAULT_CONFIG.ACCEPTED_TRADES:
     { share (0-1), oneIn, level: 'acceptable' | 'stretch' | 'rare', kind label, n }.
     Acceptable: a quarter or more of accepted trades like it are this lopsided;
     a stretch: 5-25%; rarely accepted: under 5%. */
  acceptability(assetsA, assetsB, pctOff) {
    const T = VAULT_CONFIG.ACCEPTED_TRADES;
    if (!assetsA.length || !assetsB.length || !Number.isFinite(pctOff)) return null;
    const kind = assetsA.length === 1 && assetsB.length === 1 ? 0 : assetsA.length !== assetsB.length ? 1 : 2;
    const top = Math.max(...assetsA.map(a => a.value), ...assetsB.map(a => a.value));
    const band = top >= T.bands[2] ? 2 : top >= T.bands[1] ? 1 : 0;
    const cuts = T.cuts[kind][band];
    // Percentile of this % off among accepted trades like it (0 off = 0th).
    const pts = [[0, 0], ...cuts.map((c, i) => [c, T.pcts[i]])];
    let pct = 99.5;
    for (let i = 1; i < pts.length; i++) if (pctOff <= pts[i][0]) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i]; pct = y0 + (y1 - y0) * (pctOff - x0) / ((x1 - x0) || 1); break; }
    const share = Math.max(0.005, 1 - pct / 100);
    const level = share >= 0.25 ? 'acceptable' : share >= 0.05 ? 'stretch' : 'rare';
    const kindLabel = ['1-for-1 trades', 'trades where one side gets fewer pieces', 'trades with 2+ pieces each way'][kind];
    const bandLabel = band === 0 ? `under ${T.bands[1].toLocaleString()}` : band === 1 ? `${T.bands[1].toLocaleString()}-${T.bands[2].toLocaleString()}` : `${T.bands[2].toLocaleString()}+`;
    return { share, oneIn: Math.max(1, Math.round(1 / share)), level, kind, band, like: `${kindLabel} with a best piece ${bandLabel}`, n: T.n[kind][band],
      edges: { usual: [-cuts[T.pcts.indexOf(75)], cuts[T.pcts.indexOf(75)]], outer: [-cuts[T.pcts.indexOf(95)], cuts[T.pcts.indexOf(95)]] } };
  },
  // The acceptable read in words: "A stretch: about 1 in 9 accepted trades like it are this lopsided."
  acceptabilityText(a) {
    if (!a) return '';
    if (a.level === 'acceptable') return a.share >= 0.5 ? `Acceptable: more even than most accepted trades like it (${Math.round(a.share * 100)}% are further off).` : `Acceptable: about 1 in ${a.oneIn} accepted trades like it are at least this lopsided.`;
    if (a.level === 'stretch') return `A stretch: only about 1 in ${a.oneIn} accepted trades like it are this lopsided.`;
    return `Rarely accepted: fewer than 1 in ${a.share < 0.01 ? 100 : 20} accepted trades like it are this lopsided.`;
  },

  // Primary price basis for NEW live trades and regraded historical deals.
  // Historical outcome research: in 2024 and 2025 player-only 1-for-2 trades,
  // additive trade-day values agreed with the year-later additive market-value
  // winner 82.83% / 86.36%, versus 62.06% / 63.46% with the old fair curve.
  // This is NOT a manager-specific acceptability model or a title projection.
  // A piece retains its full independently priced market value in any package.
  // The separate old tradeSideValues() is retained as a historical accepted-
  // trade shape diagnostic, never as a secret discount in the live price.
  marketSideValues(assetsA, assetsB, { market = true, referenceMax } = {}) {
    const result = Vault.tradeSideValues(assetsA, assetsB, { market, neverLess: false, recalibrated: true });
    // Interim reference guard: do not give a package more consolidation
    // credit than the KTC-style curve allows on the SAME individual prices.
    // Preserve the existing VBA curve when it is less aggressive.
    // Canonicalize both orientations to avoid asymmetric tie-break artifacts.
    const table = market === true ? Vault._gradeMarket : market || null;
    const vals = assets => assets.map(a => Number(table ? Vault.gradeValue(a, table) : a.value)).filter(v => Number.isFinite(v) && v > 0);
    const a = vals(assetsA), b = vals(assetsB);
    let bonusA=0, bonusB=0;
    if(result.rawA>0&&result.rawB>0&&(a.length>1||b.length>1)){
      const f=Vault.consolidationAdjustment(a,b,{referenceMax}),r=Vault.consolidationAdjustment(b,a,{referenceMax});
      // Use the smaller nonnegative allowance supported in both orientations.
      const cap=(x,y)=>Number.isFinite(x)&&Number.isFinite(y)?Math.max(0,Math.min(x,y)):0;
      bonusA=Math.min(Math.max(0,result.bonusA),cap(f.adjust1,r.adjust2));
      bonusB=Math.min(Math.max(0,result.bonusB),cap(f.adjust2,r.adjust1));
    }
    return {...result,valueA:result.rawA+bonusA,valueB:result.rawB+bonusB,bonusA,bonusB,display:Math.max(bonusA,bonusB)>=.033*(result.rawA+result.rawB),basis:'vault-recalibrated-vba',guard:'ktc-style-reference-cap-v1',uncappedBonusA:result.bonusA,uncappedBonusB:result.bonusB};
  },
  // { market: false }: KTC values (the market data measuring prices; marketEdge,
  // which applies its own). { market: Map }: that week's prices (past trades).
  // { neverLess: false }: skip the never-less check (tradeValueRatio), for
  // measuring completed trades by the hundred thousand (market-data.js): it only
  // changes trades built piece by piece, and costs up to ~10x per trade.
  tradeSideValues(assetsA, assetsB, { market = true, neverLess = true, recalibrated = false } = {}) {
    const table = market === true ? Vault._gradeMarket : market || null;
    const observe = a => Number(table ? Vault.gradeValue(a, table) : a?.value);
    const valuesA = (assetsA || []).map(observe), valuesB = (assetsB || []).map(observe);
    const usable = v => Number.isFinite(v) && v > 0;
    const pricedA = (assetsA || []).length > 0 && valuesA.every(usable);
    const pricedB = (assetsB || []).length > 0 && valuesB.every(usable);
    const priceMeta = { pricedA, pricedB, priced: pricedA && pricedB, missingA: valuesA.filter(v => !usable(v)).length, missingB: valuesB.filter(v => !usable(v)).length };
    const valsA = valuesA.filter(usable), valsB = valuesB.filter(usable);
    const rawA = valsA.reduce((s, v) => s + v, 0), rawB = valsB.reduce((s, v) => s + v, 0);
    const none = { rawA, rawB, valueA: rawA, valueB: rawB, bonusA: 0, bonusB: 0, display: false, ...priceMeta };
    if (!rawA || !rawB || (valsA.length <= 1 && valsB.length <= 1)) return none;
    const ratio = Vault.tradeValueRatio(valsA, valsB, { neverLess, recalibrated }); // A's worth / B's worth
    // Reported the way KTC reports its adjustment: the side that comes out
    // relatively lower keeps its raw total, the other gets the bonus.
    if (!Number.isFinite(ratio) || ratio <= 0) return none;
    const aIsBase = ratio <= rawA / rawB;
    const valueA = aIsBase ? rawA : ratio * rawB, valueB = aIsBase ? rawA / ratio : rawB;
    const bonusA = valueA - rawA, bonusB = valueB - rawB;
    const display = Math.max(bonusA, bonusB) >= 0.033 * (rawA + rawB);
    return { rawA, rawB, valueA, valueB, bonusA, bonusB, display, ...priceMeta };
  },

  // Splits a side's already-computed total (real two-sided consolidation value, not
  // a plain sum) back across its individual assets, proportional to each asset's own
  // raw share — needAdjustedTradeValues needs a per-asset number to weight by
  // position, but the accurate total only exists at the whole-side level (KTC's
  // consolidation bonus depends on BOTH sides' piece counts at once, not any one
  // asset alone). Proportional split keeps things simple and undoes cleanly: sum
  // the results back up and you get exactly the side total you started from.
  distributeAdjustedValue(assets, adjustedTotal) {
    const rawTotal = assets.reduce((s, a) => s + a.value, 0);
    if (!rawTotal) return assets.map(a => ({ ...a, distAdjValue: 0 }));
    return assets.map(a => ({ ...a, distAdjValue: adjustedTotal * (a.value / rawTotal) }));
  },

  /* What each side of a proposed trade is really worth to the team RECEIVING it —
     this is what drives the Fair/Lopsided/Unfair verdict and the Suggest-a-
     Trade "not bad" filter, so it needs to start from the real, two-sided
     consolidation math (Vault.tradeSideValues) that the raw dollar number already
     uses, not each asset's isolated VBA score (the old needAdjustedTradeValue).
     VBA alone can't see a real concentration premium/penalty the way two-sided
     consolidation does, since it scores one asset at a time with no visibility
     into the other side's piece count — confirmed at scale by running 24,000+ real
     KTC trades through both: VBA overstated lopsidedness in every one of the ~160
     cases where the two disagreed by more than 40 points, never the reverse, and
     the gap wasn't confined to extreme piece counts — most of those cases were
     ordinary 2- or 3-piece trades where one side's value happened to be
     concentrated in one big piece rather than spread evenly.

     `teamA` gives `aAssets` (received by `teamB`); `teamB` gives `bAssets`
     (received by `teamA`) — matches Vault.tradeSideValues' A/B pairing exactly, so
     a caller already holding that result's shape doesn't need to remember a
     different convention here. Each side's real consolidation-adjusted total gets
     split back across its own assets (Vault.distributeAdjustedValue) before need-
     weighting, so a pile heavy at a position the recipient is already deep at is
     still worth less to them than the same real dollars spread across a need. */
  needAdjustedTradeValues(teamA, teamB, allTeams, aAssets, bAssets) {
    const { valueA: consolAdjA, valueB: consolAdjB } = Vault.marketSideValues(aAssets, bAssets);
    const profileB = Vault.positionalProfile(teamB, allTeams); // judges aAssets (B receives)
    const profileA = Vault.positionalProfile(teamA, allTeams); // judges bAssets (A receives)
    const distA = Vault.distributeAdjustedValue(aAssets, consolAdjA);
    const distB = Vault.distributeAdjustedValue(bAssets, consolAdjB);
    const aValAdjNeed = distA.reduce((s, x) => s + Vault.needAdjustedValue(x.distAdjValue, x.pos, profileB), 0);
    const bValAdjNeed = distB.reduce((s, x) => s + Vault.needAdjustedValue(x.distAdjValue, x.pos, profileA), 0);
    return { aValAdjNeed, bValAdjNeed };
  },

  // Fair/Lopsided/Unfair has to be a number a manager can independently check —
  // that's what makes a verdict feel trustworthy instead of arbitrary, and the one
  // number every manager already has an outside reference for is raw KTC-style
  // sticker value (KeepTradeCut's own consolidation-adjusted price, Vault.tradeSideValues).
  // Need-adjustment (below) blending into that number, even partially, means the
  // app's verdict can no longer be checked against KTC's own calculator — a
  // manager on the losing end of a real gap sees "Fair" from us and "Unfair"
  // from KTC and has no way to tell which one is right. So need-adjustment plays
  // no part in the fairness verdict, color, sort order, or Balance's scoring
  // anywhere in this file — every one of those is gated on the plain raw pctDiff.
  // needAdjustedTradeValues/needAdjustedValue still exist for what they're
  // actually good at: fit narratives ("fills a real need"), Suggested Trades'
  // partner-match text, and Balance's needBias tie-break among comparably-fair
  // options — informational framing, never the fairness number itself.

  // Single source of truth for the five-tier fairness label shown everywhere a
  // trade gets graded (the Trade Calculator's bar and verdict, Suggested Trades,
  // Trade Grades, Managers): Great, Good, Fair, Lopsided, Unfair. Lopsided/Unfair
  // are gated on the OVERALL % off (Vault.blendedFairness), which can never read
  // closer to even than raw KTC value — fit can push a trade into Lopsided, never
  // pull one out of it. Great/Good only exist to add
  // richness at the GOOD end: once a trade already clears Fair on value, calling
  // out that it's ALSO a strong fit — for both sides (Great) or just one (Good) —
  // is a bonus signal, not a discount. A trade can never climb out of
  // Lopsided/Unfair by having great fit, only move from Fair up to Good or Great.
  // One color per grade everywhere on the site, matching the fairness bar's
  // bands: Great violet, Good blue, Fair green, Lopsided orange, Unfair red (gold is the brand, not a grade).
  BUCKET_STYLE: {
    Great: { text: 'text-violet-300', dot: 'bg-violet-400', banner: 'bg-violet-500/[0.06] border-violet-500/25', pill: 'bg-violet-500/10 text-violet-200 border-violet-500/30' },
    Good: { text: 'text-sky-300', dot: 'bg-sky-400', banner: 'bg-sky-500/[0.06] border-sky-500/25', pill: 'bg-sky-500/10 text-sky-200 border-sky-500/30' },
    Fair: { text: 'text-emerald-400', dot: 'bg-emerald-400', banner: 'bg-emerald-500/[0.06] border-emerald-500/25', pill: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25' },
    Lopsided: { text: 'text-orange-400', dot: 'bg-orange-400', banner: 'bg-orange-500/[0.06] border-orange-500/25', pill: 'bg-orange-500/10 text-orange-300 border-orange-500/30' },
    Unfair: { text: 'text-rose-400', dot: 'bg-rose-400', banner: 'bg-rose-500/[0.06] border-rose-500/25', pill: 'bg-rose-500/10 text-rose-300 border-rose-500/30' },
    Unavailable: { text: 'text-zinc-400', dot: 'bg-zinc-500', banner: 'bg-white/[0.03] border-white/10', pill: 'bg-white/[0.03] text-zinc-300 border-white/15' }
  },
  // A graded past trade (Vault.gradeTrade) re-graded at today's prices: today's
  // KTC value blended with the roster fit and timeline read at the trade, same
  // weights and "never closer to even than value" rule as the trade-day grade.
  todayGrade(g) {
    if (!g || g.anyMissingValue || g.valuedAt !== 'trade' || !Number.isFinite(g.todaySignedPctDiff) || !Number.isFinite(g.fairness?.roster) || !Number.isFinite(g.fairness?.timeline)) return null;
    const w = VAULT_CONFIG.FAIRNESS_WEIGHTS, cap = VAULT_CONFIG.FAIRNESS_FACTOR_CAP, clamp = x => Math.max(-cap, Math.min(cap, x));
    const v = g.todaySignedPctDiff;
    const blend = (w.value * clamp(v) + w.roster * clamp(g.fairness.roster) + w.timeline * clamp(g.fairness.timeline)) / 100;
    const signed = Math.abs(blend) > Math.abs(v) ? blend : v;
    const bucket = Vault.fairnessBucket(Math.abs(signed), g.combinedFitA, g.combinedFitB);
    if (!bucket) return null;
    return { signed, pct: Math.abs(signed), bucket };
  },
  // The price grade as a pill: Fair / Lopsided / Unfair (Vault.priceWord; Good and
  // Great are the verdict's words).
  gradePill(bucket, extra = '') {
    const word = Vault.priceWord(bucket), s = Vault.BUCKET_STYLE[word] || Vault.BUCKET_STYLE.Unavailable || Vault.BUCKET_STYLE.Fair;
    return `<span class="inline-flex items-center text-[12px] font-medium px-2 py-0.5 rounded-md border ${s.pill}" title="The price">${word}${extra}</span>`;
  },

  // Great/Good only when neither team gets a poor fit: a trade that's a strong
  // fit for one side and a poor one for the other isn't "Good" for both
  // (2026-10-07: Chase + Burrow for Mahomes, Pickens and three 1sts read Good
  // while it cost the contender 5 points of title odds).
  fairnessBucket(pctDiff, fitA, fitB) {
    if (!Number.isFinite(pctDiff) || pctDiff < 0 || !Number.isFinite(fitA) || !Number.isFinite(fitB)) return null;
    if (pctDiff >= VAULT_CONFIG.LOPSIDED_PCT) return 'Unfair';
    if (pctDiff >= VAULT_CONFIG.FAIR_PCT) return 'Lopsided';
    const T = VAULT_CONFIG.GOOD_FIT_THRESHOLD;
    if (fitA <= -T || fitB <= -T) return 'Fair';
    const goodA = fitA >= T, goodB = fitB >= T;
    if (goodA && goodB) return 'Great';
    if (goodA || goodB) return 'Good';
    return 'Fair';
  },

  // Blends KTC value with roster fit and timeline into one overall "% off" (see
  // VAULT_CONFIG.FAIRNESS_WEIGHTS). Sign convention matches signedPctDiff:
  // positive = Team A gave more = the trade favors Team B. rosterX/timeX are each
  // team's own fit points for that factor.
  //
  // The blend can only ever make a trade read WORSE than value alone, never
  // better: overall is whichever of value or the blend is further from even. If
  // fit could pull a Lopsided-by-KTC trade back into Fair, the manager on the
  // short end would check KTC, see the gap, and stop trusting the verdict — and
  // the other manager would have no reason to accept a deal the tool called
  // fair when KTC says otherwise. Fit still gets its say through the per-factor
  // breakdown and by pushing a trade that's close on value but bad for one
  // side's roster/timeline down a tier.
  // One manager's own read of a trade: KTC value from their side, blended with
  // only THEIR roster fit and timeline, using the same weights and scales as the
  // overall grade. Unlike blendedFairness it doesn't net out the other side's
  // fit: a deal fitting the other team well doesn't make it worse for this one.
  ownTradeRead(valuePct, rosterFit, timeFit, w = VAULT_CONFIG.FAIRNESS_WEIGHTS) {
    const cap = VAULT_CONFIG.FAIRNESS_FACTOR_CAP;
    const clamp = x => Math.max(-cap, Math.min(cap, x));
    return (w.value * clamp(valuePct) + w.roster * clamp(VAULT_CONFIG.ROSTER_FIT_SCALE * rosterFit) + w.timeline * clamp(VAULT_CONFIG.TIMELINE_FIT_SCALE * timeFit)) / 100;
  },

  /* "Is this a good trade for me?" One score for one team: its value edge
     (trade value, % in its favor), its own roster fit and timeline
     (ownTradeRead), and, for a team playing to win now, what the trade does to
     this season's lineup (points per week, depth included). Contending: half the
     value/fit read plus 2 per point a week; rebuilding: the value/fit read alone;
     a flexible timeline: in between. The score maps to a tier
     (VAULT_CONFIG.VERDICT_TIERS: Great / Good / Slight edge / Toss-up / Leans bad /
     Bad / Terrible). Set 2026-10-07 on real offers: Chase +
     Burrow for Mahomes, Pickens and three 1sts reads Bad for a contender (-6:
     10% more value, but 3.9 points a week less) and Good for a rebuilder (+13). */
  // Temporary, explicitly uncalibrated live-offer model. Historical callers do not supply provisional context.
  provisionalTradeScore(price,context){
 const ok=x=>typeof x==='number'&&Number.isFinite(x);
 if(!ok(price)||Math.abs(price)>200||!context||!ok(context.baseline)||context.baseline<=0||!ok(context.current)||!ok(context.remaining)||context.remaining<0||context.remaining>1)return null;
 const profile=context.profile;
 const mode=profile?.mode||(context.outOfRace||context.mode==='rebuild'?'rebuild':context.mode==='contend'?'contend':'flexible');
 const currentWeight=context.outOfRace||profile?.out||mode==='rebuild'?0:context.remaining*(profile?.current??(mode==='contend'?1:.65));
 const futureAvailable=Array.isArray(context.future)&&[2,4].includes(context.future.length)&&context.future.every(ok);
 const neutralFuture=[.7,.5,.35,.25];
 const futureWeights=(profile?.future??(mode==='contend'?[.6,.3,.2,.12]:mode==='rebuild'?[.8,.6,.39,.24]:neutralFuture)).slice(0,futureAvailable?context.future.length:2);
 // Neutral multi-season roster improvement, then the incremental timing adjustment.
 const scale=200/context.baseline,neutralNow=context.remaining*.65;
 const wholeRoster=ok(context.rosterNow);
 const resourceCredit=ok(context.resourceFit?.credit)?context.resourceFit.credit:0;
 // Contextual decision rubric: no weighted sum of price, roster and timeline.
 // Keep the two strategic measurements independent; use ordinal decisions,
 // explicit trade-offs and market safeguards until historical calibration.
 if(profile&&wholeRoster){
   const bounded=(x,s)=>40*Math.tanh(x/s);
   // Healthy production is season-independent. Role and inventory weights follow the selected objective.
   // Present healthy legal-lineup change plus diminishing reserve/depth insurance.
   // Roster measures present neutral strength, not a blend with the duration factor.
   const rosterProduction=context.rosterNow;
   const rosterBaseline=ok(context.rosterBaseline)&&context.rosterBaseline>0?context.rosterBaseline:context.baseline;
   const rosterImpactPct=100*rosterProduction/rosterBaseline;
   const currentImpactPct=100*context.current/rosterBaseline;
   const pickTrade=context.hasPicks===true;
   const utility=context.rosterUtility;
   const validUtility=utility&&ok(utility.coreDelta)&&ok(utility.pickDelta)&&ok(utility.slots)&&utility.slots>0&&['production','core','picks'].every(k=>ok(utility.weights?.[k]));
   const productionUnits=validUtility?utility.slots*rosterImpactPct/100*utility.weights.production:null;
   const coreUnits=validUtility?utility.coreDelta*utility.weights.core:null;
   const pickUnits=validUtility?utility.pickDelta*utility.weights.picks:null;
   const unitScale=validUtility?Math.max(1,utility.slots*.22):null;
   // Additive contributions share the same bounded total scale.
   const totalUnits=validUtility?productionUnits+coreUnits+pickUnits:null;
   const rosterCredit=validUtility&&(!pickTrade||ok(context.resourceFit?.credit))?bounded(totalUnits,unitScale):null;
   const perUnit=validUtility?(Math.abs(totalUnits)>1e-9?bounded(totalUnits,unitScale)/totalUnits:40/unitScale):null;
   const playerRosterCredit=validUtility?perUnit*(productionUnits+coreUnits):null;
   const draftRosterCredit=validUtility?perUnit*pickUnits:null;
   const rosterComponents=validUtility?{production:perUnit*productionUnits,core:perUnit*coreUnits,draft:draftRosterCredit,weights:utility.weights,partial:utility.partial,fullInventory:utility.fullInventory,basis:utility.basis}:null;
   const assetCredit=ok(context.assetFit?.credit)?context.assetFit.credit:null;
   const assetSignal=assetCredit===null?null:bounded(assetCredit,5);
   // Only compare player forecasts in player-only deals. A pick's future
   // production is unknown, not zero. Use competitive seasons if known.
   const season=Number(context.season);
   const hasWindow=Number.isInteger(season)&&Number.isInteger(profile.windowStart)&&Number.isInteger(profile.windowEnd)&&profile.windowEnd>=profile.windowStart;
   const emptyWindow=profile.noProjectedWindow===true||Array.isArray(profile.competitiveYears)&&!profile.competitiveYears.length;
   const years=futureAvailable?context.future.map((delta,i)=>({delta,year:season+i+1,weight:futureWeights[i]??0})):[];
   // Current season only matters when it is still competitively relevant.
   if(currentWeight>0&&Number.isInteger(season))years.unshift({delta:context.current,year:season,weight:currentWeight});
   const relevant=emptyWindow?[]:(hasWindow?years.filter(x=>x.year>=profile.windowStart&&x.year<=profile.windowEnd&&(!profile.competitiveYears?.length||profile.competitiveYears.includes(x.year))):years).filter(x=>ok(x.weight)&&x.weight>0);
   const weight=relevant.reduce((s,x)=>s+x.weight,0);
   const targetYears=hasWindow&&profile.competitiveYears?.length?profile.competitiveYears.filter(y=>y>season):null;
   const forecastEnd=season+(futureAvailable?context.future.length:0);
   const windowPartial=hasWindow&&(targetYears?targetYears.some(y=>y>forecastEnd):Math.max(season+1,profile.windowStart)<=profile.windowEnd&&profile.windowEnd>forecastEnd);
   const playerFuture=!pickTrade&&weight>0?200/context.baseline*relevant.reduce((s,x)=>s+x.delta*x.weight,0)/Math.max(1,weight):null;
   const futureSignal=playerFuture===null?null:bounded(playerFuture,20);
   // A known window outside the forecast must not silently use other years.
   // Pick packages use asset timing, never fabricated rookie fantasy points.
   const timelineCredit=pickTrade?assetSignal:futureSignal??(hasWindow||emptyWindow?null:assetSignal);
   const timelineBasis=pickTrade?'asset opportunity':futureSignal!==null?(hasWindow?'window production':'strategy-weighted production'):hasWindow||emptyWindow?'unavailable':'asset suitability proxy';
   const fair=typeof VAULT_CONFIG!=='undefined'?VAULT_CONFIG.FAIR_PCT:14;
   const severe=typeof VAULT_CONFIG!=='undefined'?VAULT_CONFIG.LOPSIDED_PCT:41;
   const direction=(x,floor)=>!ok(x)?null:x>floor?1:x< -floor?-1:0;
   // Relative materiality gates are provisional policy, not fitted probabilities.
   // The historical challenger supports roster-relative scale; its market-value
   // features are not interchangeable with these projected-production features.
   const currentFloor=Math.max(.3,rosterBaseline*.01);
   // An expired season or an excluded year must not affect a verdict through
   // the current-gain materiality gate after its Timeline weight was removed.
   const currentRelevant=currentWeight>0&&!emptyWindow&&(!hasWindow||relevant.some(x=>x.year===season));
   const r=currentRelevant?direction(context.current,currentFloor):0,rosterDirection=direction(rosterCredit,4),rawTimelineDirection=direction(timelineCredit,4),assetDirection=direction(assetSignal,4);
   const t=pickTrade&&context.assetFit?.partial&&rawTimelineDirection!==null?0:rawTimelineDirection;
   const materialRoster=ok(rosterCredit)&&Math.abs(rosterCredit)>=10;
   const materialCurrent=currentRelevant&&Math.abs(currentImpactPct)>=5;
   const materialTimeline=!pickTrade&&!windowPartial&&futureSignal!==null&&Math.abs(playerFuture)>=10;
   const strongStrategicGain=(rosterDirection>0&&materialRoster)||(mode==='contend'&&!profile.out&&r>0&&materialCurrent)||(t>0&&materialTimeline);
   const modestStrategicChange=!materialRoster&&!materialCurrent&&!materialTimeline;
   const packageSharePct=ok(context.materiality?.packageSharePct)?context.materiality.packageSharePct:null;
   const netRawValueSharePct=ok(context.materiality?.netRawValueSharePct)?context.materiality.netRawValueSharePct:null;
   const smallTransaction=packageSharePct!==null&&packageSharePct<2&&netRawValueSharePct!==null&&Math.abs(netRawValueSharePct)<1;
   const currentNeed=ok(context.lineupNow)?context.lineupNow:null;
   const currentNeedPct=currentNeed===null?null:100*currentNeed/rosterBaseline;
   const priceBand=price<=-severe?'severe-overpay':price>=severe?'severe-underpay':price<=-fair?'overpay':price>=fair?'underpay':'fair';
   const eliminated=!!(profile.out||context.outOfRace);
   const futureWindow=Number.isInteger(profile.windowStart)&&Number.isInteger(season)&&profile.windowStart>season;
   const futureFocus=eliminated||emptyWindow||futureWindow||mode==='rebuild'||context.remaining===0;
   const nowFocus=!futureFocus&&mode==='contend';
   const focus=futureFocus?'future':nowFocus?'current':'balanced';
   const forecastConflict=!pickTrade&&t!==null&&assetDirection!==null&&t*assetDirection<0;
   let objective,why;
   if(t===null||rosterCredit===null||(!pickTrade&&windowPartial)){
     objective='unknown';why=rosterCredit===null?'Roster usefulness evidence is missing; review before deciding.':windowPartial?'The competitive window is not fully covered by the forecast.':'Future asset evidence is missing; the strategic trade-off is not established.';
   }else if(forecastConflict){
     objective='mixed';why='Player forecasts and asset suitability disagree; review the competitive window.';
   }else if(futureFocus){
     objective=rosterDirection*t<0?'mixed':rosterDirection>0||t>0?'improves':rosterDirection<0||t<0?'harms':'neutral';
     why=objective==='mixed'?'Roster usefulness and future timing move in opposite directions.':objective==='improves'?(r<0?'Sacrifices immediate production for greater roster usefulness or future fit.':'Improves roster usefulness or future fit.'):objective==='harms'?'Weakens roster usefulness or future fit.':'No material strategic improvement established.';
   }else if(nowFocus){
     // Unvalidated pick-timing proxy cannot veto an observed current roster gain.
     const currentTimeline=pickTrade&&r!==0&&r!==null?0:t;
     objective=rosterDirection*currentTimeline<0?'mixed':rosterDirection>0||currentTimeline>0?'improves':rosterDirection<0||currentTimeline<0?'harms':'neutral';
     why=objective==='mixed'?'Current strength and future fit move in opposite directions.':objective==='improves'?'Improves the roster or future fit without a material competing loss.':objective==='harms'?'Weakens current contention or future fit.':'No material strategic change established.';
   }else{
     objective=rosterDirection===null?'unknown':rosterDirection*t<0?'mixed':rosterDirection>0||t>0?'improves':rosterDirection<0||t<0?'harms':'neutral';
     why=objective==='unknown'?'Roster resources are incomplete.':objective==='mixed'?'Roster resources and window fit conflict; no clear improvement.':objective==='improves'?'Improves roster strength or future fit without a material competing loss.':objective==='harms'?'Weakens roster strength or future fit.':'No material strategic change established.';
   }
   // Ordinal tier anchors are compatibility sort keys, NOT benefit points.
   // Never infer a break-even premium from PPG or asset-fit points.
   let score=0,decision='review',reason;
   if(priceBand==='severe-overpay'){score=-26;decision='avoid';reason='Severe market overpay; strategic fit is not proof it is worth the price.';}
   else if(priceBand==='overpay'){
     score=objective==='harms'?-16:-7;decision=objective==='harms'?'avoid':'counter';reason='Material market overpay; seek a better price. '+why;
   }else if(objective==='unknown'||objective==='mixed'){
     score=0;decision='review';reason=why+' No automatic strategic recommendation.';
   }else if(objective==='harms'){
     score=priceBand==='underpay'||priceBand==='severe-underpay'?0:-7;decision=score===0?'review':'counter';reason=why+' '+(score===0?'A price advantage does not establish strategic benefit.':'Seek a better strategic fit.');
   }else if(objective==='improves'){
     score=priceBand==='severe-underpay'?(strongStrategicGain?25:15):priceBand==='underpay'?(strongStrategicGain?15:6):strongStrategicGain?15:6;
     decision='beneficial';reason=why+' '+(priceBand==='fair'?'Market price is within the fair band.':'Market price favors this team.');
   }else{
     score=priceBand==='severe-underpay'?15:priceBand==='underpay'?6:0;decision=score>0?'value-gain':'review';reason=why+' '+(score>0?'Market value improves.':'Price is within the fair band.');
   }
   // Preserve price safeguards; fair low-impact exchanges should not be
   // upgraded merely because multiple weak signals have the same sign.
   if(priceBand==='fair'&&modestStrategicChange&&score>6){score=6;reason+=' Modest change relative to the roster.';}
   if(priceBand==='fair'&&pickTrade&&objective==='harms'&&r>=0&&modestStrategicChange){score=0;decision='review';reason='Fair market price; uncertain draft timing alone does not establish a material strategic loss.';}
   // Keep the market verdict intact. A severe percentage on a tiny package
   // can still matter to the manager, but is not necessarily a major team loss.
   // Require complete or conservatively bounded inventory and no material strategic effect before capping.
   if(smallTransaction&&modestStrategicChange&&objective!=='unknown'&&objective!=='mixed'){
     if(score>6){score=6;decision='value-gain';reason+=' Small transaction relative to total resources; overall capped at Slight edge.';}
     else if(score< -7){score=-7;decision='counter';reason+=' Small transaction relative to total resources; overall capped at Slight loss. Market overpay remains unchanged.';}
   }
   return {score,credit:null,rosterCredit,playerRosterCredit,draftRosterCredit,rosterComponents,rosterProduction,rosterImpactPct,currentImpactPct,currentNeedPct,packageSharePct,netRawValueSharePct,materialityUpperBound:!!context.materiality?.upperBound,materialityCoverage:context.materiality?.coverage??null,smallTransaction,materialRoster,materialCurrent,materialTimeline,rawTimelineDirection,rosterYears:1,rosterPartial:!validUtility||!!utility?.partial||rosterCredit===null||!!context.resourceFit?.partial||!!context.reservePartial,timelineCredit,timelineBasis,windowKnown:hasWindow,noProjectedWindow:emptyWindow,currentRelevant,timelineYears:pickTrade?[]:relevant.map(x=>x.year).filter(Number.isInteger),windowPartial,capitalCredit:0,assetCredit:assetCredit??0,resourceCredit,profile,mode,focus,objective,priceBand,decision,reason,forecastConflict,rosterNow:context.rosterNow,playerFuture,pickTrade,strategicRevision:'roster-utility-v5',decisionModel:'contextual-v3',ordinal:true,futurePartial:!futureAvailable||pickTrade||windowPartial,assetPartial:!context.assetFit||context.assetFit.partial||context.resourceFit?.partial||context.reservePartial||draftRosterCredit===null,allowance:0,requiredDiscount:0,currentWeight,futureWeights:futureAvailable?futureWeights:futureWeights.map(()=>0),futureAvailable,model:'provisional-pnd-v1',calibrated:false};
 }
 // Legacy input adapter for old research fixtures without complete context.
 // Roster strength exists even after elimination or late in the season.
 const rosterCredit=scale*((wholeRoster?context.rosterNow*.65:context.current*neutralNow)+(futureAvailable?context.future.reduce((s,x,i)=>s+x*neutralFuture[i],0):0))+resourceCredit;
 const playerTimelineCredit=scale*(context.current*(currentWeight-neutralNow)+(futureAvailable?context.future.reduce((s,x,i)=>s+x*(futureWeights[i]-neutralFuture[i]),0):0));
 // Temporary, symmetric net-pick preference for rebuilders; max 8 points.
 const capitalCredit=!profile&&mode==='rebuild'&&ok(context.pickShare)?Math.max(-8,Math.min(8,8*context.pickShare)):0;
 const assetCredit=ok(context.assetFit?.credit)?context.assetFit.credit:0;
 const timelineCredit=playerTimelineCredit+capitalCredit+assetCredit;
 const credit=Math.max(-40,Math.min(40,rosterCredit+(timelineCredit??0)));
 return {score:price+credit,credit,rosterCredit,timelineCredit,capitalCredit,assetCredit,resourceCredit,profile,mode,futurePartial:!futureAvailable,assetPartial:!!profile&&(!context.assetFit||context.assetFit.partial||context.resourceFit?.partial||context.reservePartial),allowance:Math.max(0,Math.min(25,credit)),requiredDiscount:Math.max(0,-credit),currentWeight,futureWeights:futureAvailable?futureWeights:futureWeights.map(()=>0),futureAvailable,model:'provisional-pnd-v1',calibrated:false};
  },
  // The live path fails closed. The legacy research adapter below must never
  // supply an official verdict when current strategic inputs are incomplete.
  liveTradeImprovement({valuePct,rosterFit,timelineFit,mode,ptsPerWeek,provisional=null,reason=null}={}) {
    const p=provisional&&Vault.provisionalTradeScore(valuePct,provisional);
    if(p?.decisionModel==='contextual-v3'&&p.ordinal){
      const t=Vault.verdictTier(p.score);
      return {...p,provisional,own:valuePct,level:t.level,tier:t.key,label:t.label,record:null,mode:p.mode,valuePct,rosterFit,timelineFit,ptsPerWeek:ptsPerWeek||0};
    }
    return {model:'unavailable',decisionModel:'unavailable',level:'unknown',tier:'tossup',label:'Insufficient data',score:null,mode:mode||'flexible',valuePct:Number.isFinite(valuePct)?valuePct:null,reason:reason||'Current roster or strategic inputs are incomplete. No legacy grade substituted.',ptsPerWeek:null};
  },
  tradeImprovement({ valuePct, rosterFit, timelineFit, mode, ptsPerWeek, valueTilt = 0, provisional = null }) {
    const p = provisional && Vault.provisionalTradeScore(valuePct, provisional);
    if (p) {
      const t = Vault.verdictTier(p.score);
      return { ...p, provisional, own:valuePct, level:t.level, tier:t.key, label:t.label, record:null, mode:p.mode, valuePct, rosterFit, timelineFit, ptsPerWeek:ptsPerWeek||0, wOwn:1, wPts:0, valueTilt:0 };
    }
    // Rebuilding: VAULT_CONFIG.REBUILD_READ_WEIGHTS (the same blend since 2026-10-09).
    // valueTilt (Vault.verdictValueTilt): picks' drift and cheap consolidation, on top of the price.
    const own = Vault.ownTradeRead(valuePct + (valueTilt || 0), rosterFit, timelineFit, mode === 'rebuild' ? VAULT_CONFIG.REBUILD_READ_WEIGHTS : undefined);
    // Contending's 2 per point a week (2026-10-08): 3 was chosen on the first
    // 2025 pull, whose stored value % had about a quarter of trades with one side
    // at zero. Rechecked on clean value % over 2024 and 2025 (held-out half), 2
    // tracks playoffs, titles and value a year on as well or slightly better, and
    // matched the user's own calls on real trades better (they weigh long-term
    // value more than one season's points).
    const [wOwn, wPts] = mode === 'contend' ? [0.5, 2] : mode === 'rebuild' ? [1, 0] : [0.75, 1];
    const score = wOwn * own + wPts * (ptsPerWeek || 0);
    const t = Vault.verdictTier(score);
    return { score, own, level: t.level, tier: t.key, label: t.label, record: t.record, mode, valuePct, rosterFit, timelineFit, ptsPerWeek: ptsPerWeek || 0, wOwn, wPts, valueTilt: valueTilt || 0 };
  },
  /* What the verdict adds to the price for one side, in value % (VAULT_CONFIG.
     PICK_DRIFT_PCT, CHEAP_CONSOLIDATION_PCT): the share of pieces got that are picks
     minus the share given (−1..1) times the pick drift, and the cheap-consolidation
     cost when this side gets fewer pieces and a bigger best piece worth under
     CHEAP_CONSOLIDATION_BELOW (its partner gets the mirror). why: the bigger of the two. */
  // A piece's value for the verdict: its price, stretched (VERDICT_STRETCH) and moved by
  // position and age (VERDICT_PIECE_ADJUST). Age unknown counts as 25.
  verdictPieceValue(a) {
    const base = Vault.gradeValue(a);
    if (!(base > 0)) return base;
    const C = VAULT_CONFIG, J = C.VERDICT_PIECE_ADJUST, pick = a.type === 'pick', age = a.age > 0 ? a.age : 25;
    const adj = pick ? J.pick
      : (J[a.pos] || 0) + J.perYearOver25 * Math.max(-4, Math.min(8, age - 25)) + (a.pos !== 'QB' && age >= 27 ? J.vet27 : 0) + (a.pos === 'QB' && age >= 32 ? J.qb32 : 0);
    return base * Math.pow(base / 5000, C.VERDICT_STRETCH - 1) * Math.exp(adj);
  },
  // The verdict's value %, for the side that gets `got`, on verdict piece values; null for an empty side.
  verdictValuePct(got, gave) {
    if (!got || !gave || !got.length || !gave.length) return null;
    const a = got.reduce((n, x) => n + Vault.verdictPieceValue(x), 0);
    const b = gave.reduce((n, x) => n + Vault.verdictPieceValue(x), 0);
    return a + b > 0 ? 200 * (a - b) / (a + b) : null;
  },
  // mode: the side's timeline; the age cliff counts double for teams not contending (AGE_CLIFF_PCT_LONG).
  verdictValueTilt(got, gave, mode = 'contend') {
    const C = VAULT_CONFIG;
    if (!got || !gave || !got.length || !gave.length) return { pct: 0, why: null };
    const share = l => l.filter(a => a.type === 'pick').length / l.length;
    const best = l => Math.max(0, ...l.map(a => a.value || 0));
    const pick0 = C.PICK_DRIFT_PCT * (share(got) - share(gave));
    const bg = best(got), bv = best(gave);
    // Cheap consolidation, fading with the best piece's value (CHEAP_CONSOLIDATION_HALF).
    const cheapAt = v => C.CHEAP_CONSOLIDATION_PCT / (1 + (v / C.CHEAP_CONSOLIDATION_HALF) ** 4);
    const cons0 = got.length < gave.length && bg > bv ? cheapAt(bg) : gave.length < got.length && bv > bg ? -cheapAt(bv) : 0;
    // Each side's best piece: a RB/WR/TE past the age cliff, and WRs.
    const top = l => l.reduce((b, a) => ((a.value || 0) > (b.value || 0) ? a : b), l[0]);
    const tg = top(got), tv = top(gave);
    const old = a => (a && a.type !== 'pick' && ['RB', 'WR', 'TE'].includes(a.pos) && (a.age || 0) >= C.AGE_CLIFF_AT ? 1 : 0);
    const isWr = a => (a && a.type !== 'pick' && a.pos === 'WR' ? 1 : 0);
    const age0 = (mode === 'contend' ? C.AGE_CLIFF_PCT : C.AGE_CLIFF_PCT_LONG) * (old(tg) - old(tv)), wr0 = C.WR_DRIFT_PCT * (isWr(tg) - isWr(tv));
    // Consolidating at any price, for teams not contending (CONSOLIDATION_PCT_LONG).
    const fewer0 = mode === 'contend' ? 0 : C.CONSOLIDATION_PCT_LONG * (got.length < gave.length ? 1 : got.length > gave.length ? -1 : 0);
    // Flexible teams: every tilt at FLEX_TILT_SCALE.
    const k = mode === 'flexible' ? C.FLEX_TILT_SCALE : 1;
    const pick = k * pick0, cons = k * cons0, age = k * age0, wr = k * wr0, fewer = k * fewer0;
    const pct = pick + cons + age + wr + fewer;
    const parts = { picks: pick, cheap: cons, age, wr, fewer };
    const why = !pct ? null : Object.entries(parts).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0][0];
    return { pct, why, pick, cons, age, wr, fewer, oldGot: old(tg) ? tg.name : null, oldGave: old(tv) ? tv.name : null };
  },

  // How far behind a manager typically accepts, for the side that gets `got` and sends
  // `gave` (VAULT_CONFIG.ACCEPT_BEHIND): a positive %.
  acceptTolerance(got, gave) {
    const C = VAULT_CONFIG;
    if (!got || !gave || !got.length || !gave.length) return 12;
    const role = got.length === 1 && gave.length === 1 ? 'one' : got.length < gave.length ? 'cons' : got.length > gave.length ? 'more' : 'even';
    const picks = [...got, ...gave].some(a => a.type === 'pick') ? 1 : 0;
    const top = Math.max(...got.map(a => a.value || 0), ...gave.map(a => a.value || 0));
    const band = top >= 6000 ? 2 : top >= 3000 ? 1 : 0;
    return Math.min(C.ACCEPT_BEHIND_MAX, C.ACCEPT_BEHIND[`${role}|${picks}|${band}`] ?? 12);
  },

  verdictTier(score) {
    return VAULT_CONFIG.VERDICT_TIERS.find(t => score >= t.min) || VAULT_CONFIG.VERDICT_TIERS[VAULT_CONFIG.VERDICT_TIERS.length - 1];
  },
  // Text color per tier: the surer the read, the stronger the color.
  VERDICT_TIER_TEXT: { great: 'text-emerald-300', good: 'text-emerald-300', slight: 'text-emerald-200', tossup: 'text-amber-300', leansbad: 'text-orange-200', bad: 'text-orange-300', terrible: 'text-red-400' },
  // The tier's track record for this team's timeline (VAULT_CONFIG.VERDICT_TIERS record):
  // "In real trades scored like this, 71% of contenders were still ahead on value a year later."
  verdictRecordText(imp) {
    // Historical percentages were calibrated on the retired consolidation-
    // based verdict and cannot be asserted for today's revised model.
    // Do not display legacy win-rate promises until independently revalidated.
    if (VAULT_CONFIG.TRADE_PRICE_MODEL !== 'legacy-consolidation-calibrated' || imp?.calibrated === false) return '';
    const r = imp && imp.record && (imp.record[imp.mode] ?? imp.record.flexible);
    if (r == null) return '';
    if (imp.mode === 'contend') {
      const d = Math.round(r);
      return `In real trades scored like this, contenders did ${Math.abs(d) < 2 ? 'about as well against their playoff odds as the average contender who traded' : `${Math.abs(d)} points ${d > 0 ? 'better' : 'worse'} against their playoff odds than the average contender who traded`}.`;
    }
    const who = { rebuild: 'rebuilding teams' }[imp.mode] || 'teams';
    return `In real trades scored like this, ${Math.round(r * 100)}% of ${who} were still ahead on value a year or more later.`;
  },

  blendedFairness(signedPctDiff, rosterA, rosterB, timeA, timeB) {
    const cap = VAULT_CONFIG.FAIRNESS_FACTOR_CAP, w = VAULT_CONFIG.FAIRNESS_WEIGHTS;
    const clamp = x => Math.max(-cap, Math.min(cap, x));
    const value = signedPctDiff;
    const roster = VAULT_CONFIG.ROSTER_FIT_SCALE * (rosterB - rosterA);
    const timeline = VAULT_CONFIG.TIMELINE_FIT_SCALE * (timeB - timeA);
    const blend = (w.value * clamp(value) + w.roster * clamp(roster) + w.timeline * clamp(timeline)) / 100;
    const overallSigned = Math.abs(blend) > Math.abs(value) ? blend : value;
    return { value, roster, timeline, blend, overallSigned, overallPct: Math.abs(overallSigned), fitMovedIt: overallSigned !== value };
  },

  // Center-out fairness bar shared by the Trade Calculator and Trade Grades: 0%
  // (dead even) in the MIDDLE, widening through Lopsided into Unfair toward
  // whichever side a trade favors. The Fair zone nests a violet core and a sky
  // ring inside the green at fixed fractions of FAIR_PCT — a reference gradient
  // ("closer to even reads better"), not the Great/Good gate itself (those also
  // need fit). Marker is a hollow ring so the band color it sits on shows
  // through; the translucent band around it is the ± confidence range.
  // `mini` draws the slimmer per-factor version used in the breakdown rows.
  // accept (optional, marketAcceptable or Vault.acceptability): white markers at
  // the edges of the acceptable range (accept.edges.usual, signed like the bar)
  // and fainter ones at the outer range (a stretch), over the colored bands.
  fairnessBarHtml(signedPct, bandPct, mini = false, accept = null) {
    const half = VAULT_CONFIG.FAIRNESS_FACTOR_CAP;
    const toX = v => 50 + Math.max(-half, Math.min(half, v)) / half * 50;
    const F = VAULT_CONFIG.FAIR_PCT, L = VAULT_CONFIG.LOPSIDED_PCT;
    const greatHi = toX(F / 3), greatLo = toX(-F / 3);
    const goodHi = toX(F * 2 / 3), goodLo = toX(-F * 2 / 3);
    const fairHi = toX(F), fairLo = toX(-F);
    const lopHi = toX(L), lopLo = toX(-L);
    const marker = toX(signedPct);
    const band = bandPct >= 1 ? { lo: toX(signedPct - bandPct), hi: toX(signedPct + bandPct) } : null;
    // The ring sits OUTSIDE the clipped track (overflow-hidden would slice a ring
    // taller than the track into a flat sliver), and its hole matches the track
    // height so it fills with the band color instead of page background.
    const [wrap, track, ring] = mini
      ? ['h-2.5', 'h-1.5', 'size-2.5 border-2']
      : ['h-4', 'h-2.5', 'size-4 border-[3px]'];
    const E = accept && accept.edges;
    const okLo = E ? toX(E.usual[0]) : 0, okHi = E ? toX(E.usual[1]) : 0;
    const acceptHtml = E ? `
        <div class="absolute bottom-full mb-1 text-[10px] leading-none text-zinc-400 whitespace-nowrap -translate-x-1/2" style="left:${Math.max(12, Math.min(88, (okLo + okHi) / 2))}%">acceptable range</div>
        <div class="absolute -top-0.5 h-px bg-white/50" style="left:${okLo}%; width:${okHi - okLo}%"></div>
        ${E.outer.map(v => `<div class="absolute top-0 bottom-0 w-px bg-white/45 -translate-x-1/2" style="left:${toX(v)}%"></div>`).join('')}
        ${[okLo, okHi].map(x => `<div class="absolute -top-0.5 -bottom-0.5 w-0.5 rounded-full bg-white/90 ring-1 ring-black/50 -translate-x-1/2" style="left:${x}%"></div>`).join('')}` : '';
    const acceptTip = !E ? '' : accept.basis === 'market'
      ? 'Acceptable range: where this trade fits what managers have paid for these players (bright markers: the middle half of their prices; faint markers: the 10th to 90th percentile, a stretch). Not the grade.'
      : 'Acceptable range: three in four accepted trades like this one are closer than the bright markers, 19 in 20 closer than the faint ones. Not the grade.';
    return `
      <div class="relative ${wrap}${E ? ' mt-4' : ''}"${E ? ` title="${acceptTip}"` : ''}>${acceptHtml}
        <div class="absolute inset-x-0 top-1/2 -translate-y-1/2 ${track} rounded-full overflow-hidden${mini ? ' opacity-80' : ''}" style="background: linear-gradient(to right,
          #fb7185 0%, #fb7185 ${lopLo}%,
          #fb923c ${lopLo}%, #fb923c ${fairLo}%,
          #34d399 ${fairLo}%, #34d399 ${goodLo}%,
          #38bdf8 ${goodLo}%, #38bdf8 ${greatLo}%,
          #a78bfa ${greatLo}%, #a78bfa ${greatHi}%,
          #38bdf8 ${greatHi}%, #38bdf8 ${goodHi}%,
          #34d399 ${goodHi}%, #34d399 ${fairHi}%,
          #fb923c ${fairHi}%, #fb923c ${lopHi}%,
          #fb7185 ${lopHi}%, #fb7185 100%);">
          ${band ? `<div class="absolute top-0 bottom-0 bg-white/30" style="left:${Math.min(band.lo, band.hi)}%; width:${Math.max(0.75, Math.abs(band.hi - band.lo))}%;"></div>` : ''}
        </div>
        <div class="absolute top-1/2 ${ring} rounded-full border-white ring-1 ring-black/60" style="left:${marker}%; transform: translate(-50%, -50%);"></div>
      </div>`;
  },

  // The overall bar and the three factor bars it's made of (trade value, roster
  // fit, timeline) in ONE grid, so all four share the same width and center.
  // Each team's full name labels its end of the bars once, above them, and each
  // row's number just points toward the side it favors, so nothing truncates.
  // Value is "trade value": KTC values combined the way real trades combine them;
  // KTC's own calculator number sits in the trade slip for checking.
  // Shared display: market gap is bilateral; strategic utility belongs to each team.
  projectedTradeProduction(analysis,side,slots) {
    const before=analysis?.before?.[side],after=analysis?.after?.[side];
    if(!before||!after||before.projectionSeasonMatches===false||after.projectionSeasonMatches===false||!Number.isFinite(before.opt)||before.opt<=0||!Number.isFinite(after.opt)||!Array.isArray(slots)||!slots.length)return {lineup:null,depth:null};
    const depth=Vault.depthShift('contend',before,after,slots).perWeek;
    return {lineup:after.opt-before.opt,depth:Number.isFinite(depth)?depth:null};
  },
  projectedTradeProductionHtml(analysis,teamA,teamB,slots) {
    const fmt=v=>Number.isFinite(v)?(Math.abs(v)<.05?'0.0 pts/wk · no measurable change':(v>0?'+':'')+v.toFixed(1)+' pts/wk'):'Unavailable · projection evidence missing';
    const esc=Vault.escapeHtml;
    return '<section aria-label="Projected improvement" class="mt-3 max-w-[640px] rounded-xl border border-white/10 p-3"><h3 class="text-[14px] font-semibold">Projected improvement</h3><div class="grid grid-cols-2 gap-3 mt-2">'+['A','B'].map(s=>{
      const p=Vault.projectedTradeProduction(analysis,s,slots),team=s==='A'?teamA:teamB;
      return '<div class="min-w-0 break-words"><p class="text-[13px] font-medium">'+esc(team?.teamName||'Team '+s)+'</p><p class="text-[12px] text-zinc-400">Starting lineup</p><p class="mono">'+fmt(p.lineup)+'</p><p class="text-[12px] text-zinc-400 mt-1">Depth / injury coverage</p><p class="mono">'+fmt(p.depth)+'</p></div>';
    }).join('')+'</div><p class="text-[11px] text-zinc-400 mt-2">Estimated from current league projections; not an actual result. Future picks have no immediate scoring production.</p></section>';
  },

  // A calculator snapshot is a local offer scenario, never a verified accepted grade.
  tradeScenarioKey(sides) {
    return JSON.stringify(sides.map(([id,keys])=>[String(id),keys.slice().sort()]).sort((a,b)=>a[0].localeCompare(b[0])));
  },
  tradeScenarioAssetKey(a) {
    return a.type==='pick'?'k_'+a.season+'-'+a.round+'-'+a.original:'p_'+String(a.id);
  },
  tradeScenarioStore() {
    try { const data=JSON.parse(localStorage.getItem('vault_trade_scenarios_v1_'+Vault.getLeagueId())||'[]');return Array.isArray(data)?data:[]; }catch{return [];}
  },
  saveTradeScenario(record) {
    try {
      const data=Vault.tradeScenarioStore().filter(x=>x.at>Date.now()-90*86400000);
      // Ignore duplicate re-renders while retaining the original timestamp.
      const signature=x=>JSON.stringify([x.key,x.priceSigned,x.band,x.sides]);
      const recent=data.slice().reverse().find(x=>x.key===record.key);
      if(recent&&record.at>=recent.at&&record.at-recent.at<15*60000&&signature(recent)===signature(record))return true;
      data.push(record);
      localStorage.setItem('vault_trade_scenarios_v1_'+Vault.getLeagueId(),JSON.stringify(data.slice(-200)));
      return true;
    }catch{return false;}
  },
  findTradeScenario(g) {
    const tx=g.tx;
    if(!tx||!Number.isFinite(g.created))return null;
    const sides=[g.teamA,g.teamB].map((t,i)=>{
      const id=String(t.rosterId),received=i===0?g.toA:g.toB;
      const assets=received.filter(a=>a.type!=='pick').map(a=>'p_'+String(a.id));
      for(const p of tx.draft_picks||[])if(String(p.owner_id)===id)assets.push('k_'+p.season+'-'+p.round+'-'+p.roster_id);
      if(assets.length!==received.length)return null;
      return [id,assets];
    });
    if(sides.some(x=>!x))return null;
    const key=Vault.tradeScenarioKey(sides);
    return Vault.tradeScenarioStore().filter(x=>x.key===key&&x.at<=g.created&&x.at>=g.created-7*86400000&&x.sides?.every(s=>s.grade)).sort((a,b)=>b.at-a.at)[0]||null;
  },
  // Presentation only: preserve the internal indices and overall decision.
  // A descriptive label is a judgment on the index, not a measured probability.
  strategicDisplay(g,kind,value) {
    const finite=x=>typeof x==='number'&&Number.isFinite(x);
    const p=g?.profile,c=g?.provisional;
    const known=finite(value),sign=known?(value>4?1:value< -4?-1:0):null;
    const strength=known?Math.abs(value)>=20?'major':Math.abs(value)>=10?'meaningful':'slight':null;
    const delta=(x,unit)=>finite(x)?(Math.abs(x)<.05?'0.0':(x>0?'+':'−')+Math.abs(x).toFixed(1))+' '+unit:null;
    if(kind==='roster'){
      const label=!known?'Unavailable':sign===0?'Unchanged':(strength==='major'?'Major ':strength==='meaningful'?'Meaningful ':'Slight ')+(sign>0?'upgrade':'downgrade');
      const starter=finite(c?.lineupNow)?delta(c.lineupNow,'projected PPG'):finite(g?.healthyDelta)?delta(g.healthyDelta,'estimated PPG'):null;
      const starterPct=finite(g?.currentNeedPct)?delta(g.currentNeedPct,'%'):null;
      const notes=[];
      if(starter)notes.push('Healthy starters: '+starter+(starterPct?' ('+starterPct.replace(' %','%')+')':''));
      else if(starterPct)notes.push('Healthy starter change: '+starterPct.replace(' %','%'));
      if(finite(g?.draftRosterCredit)&&g.pickTrade)notes.push(g.draftRosterCredit>.05?'Draft resources improve.':g.draftRosterCredit<-.05?'Draft resources decline.':'Draft resources roughly unchanged.');
      if(g?.rosterComponents){
        const z=g.rosterComponents,fmt=x=>delta(x,'index points');
        notes.push('Production '+fmt(z.production)+' · Talent/role fit '+fmt(z.core)+' · Draft resources '+fmt(z.draft)+'.');
        if(z.weights.production<=.10)notes.push('Immediate scoring is a low priority for this strategy; acquiring useful assets still matters.');
        if(g.pickTrade&&!z.fullInventory)notes.push('Full draft inventory unavailable; marginal draft usefulness estimated.');
        if(z.basis==='production-only talent proxy')notes.push('Historical talent estimate uses prior production, not current market prices.');
      }else if(finite(g?.playerRosterCredit)&&g.pickTrade)notes.push(g.playerRosterCredit>.05?'Player strength improves.':g.playerRosterCredit<-.05?'Player strength declines.':'Player strength roughly unchanged.');
      if(finite(c?.rosterNow)&&finite(c?.lineupNow)){const depth=c.rosterNow-c.lineupNow;if(Math.abs(depth)>.05)notes.push(depth>0?'Depth and reserve protection improve.':'Depth and reserve protection decline.');}
      if(g?.rosterPartial)notes.push('Some roster evidence incomplete.');
      return {label,sign,strength,notes};
    }
    // The active strategy takes precedence over the roster's original archetype.
    const arch=p?.arch,mode=p?.mode||g?.mode,contenders=['Powerhouse','Contender','Win-Now','Going For It'],builders=['Rebuilder','Teardown','Lightweight'];
    let goal=!p?'Unknown':p?.out?(mode==='rebuild'?'Rebuilder':'Retool'):mode==='rebuild'?(builders.includes(arch)?arch:'Rebuilder'):mode==='contend'?(contenders.includes(arch)?arch:'Contender'):['Balanced','Limbo'].includes(arch)?arch:'Balanced';
    const wording={
      Unknown:['Improves strategy fit','Weakens strategy fit','Team strategy unavailable.'],
      Powerhouse:['Sustains contention','Weakens sustained contention','Maintain a strong core over multiple seasons.'],
      Contender:['Supports title pursuit','Weakens title pursuit','Improve the roster for the title pursuit without sacrificing future strength.'],
      'Win-Now':['Supports win-now strategy','Weakens win-now strategy','Prioritize available production this season.'],
      'Going For It':['Supports championship push','Weakens championship push','Prioritize immediate championship-season impact.'],
      Balanced:['Improves flexibility','Limits flexibility','Balance current production and future options.'],
      Rebuilder:['Supports rebuild','Sets back rebuild','Build a younger core and future resources.'],
      Teardown:['Supports future capital','Weakens future capital','Accumulate future talent and draft resources.'],
      Limbo:['Supports sustainable core','Weakens sustainable core','Build a durable core while preserving options.'],
      Lightweight:['Strengthens foundation','Weakens foundation','Build foundational players and future resources.'],
      Retool:['Supports retool','Weakens retool','Prioritize next season and beyond after elimination.']
    };
    const [positive,negative,description]=wording[goal];
    const partial=!known||g?.windowPartial||g?.forecastConflict||!!(g?.pickTrade&&(c?.assetFit?.partial||(!c&&g?.assetPartial)));
    const label=!known?'Unavailable':partial?'Fit uncertain':sign===0?'Neutral':sign>0?positive:negative;
    const notes=[];
    if(p)notes.push(description);
    if(g?.noProjectedWindow)notes.push('No modeled season cleared the competitive threshold.');
    if(g?.windowPartial)notes.push('The forecast covers only part of the competitive window.');
    if(g?.timelineBasis==='asset suitability proxy')notes.push('Player forecast unavailable. This is an asset suitability estimate.');
    if(known&&!partial&&sign!==0)notes.push((strength==='major'?'Strong':strength==='meaningful'?'Meaningful':'Slight')+' estimated fit '+(sign>0?'improvement.':'decline.'));
    const years=Array.isArray(g?.timelineYears)?g.timelineYears.filter(Number.isInteger):[];
    if(!g?.pickTrade&&years.length&&Array.isArray(c?.future)&&Number.isInteger(c.season)){
      const changes=years.map(y=>({y,d:y===c.season?c.current:c.future[y-c.season-1]})).filter(x=>finite(x.d));
      const improved=changes.filter(x=>x.d>.05).map(x=>x.y),declined=changes.filter(x=>x.d<-.05).map(x=>x.y);
      if(improved.length)notes.push('Projected production improves: '+improved.join(', ')+'.');
      if(declined.length)notes.push('Projected production declines: '+declined.join(', ')+'.');
    }
    if(g?.pickTrade){
      const received=Array.isArray(c?.displayPicks?.received)?c.displayPicks.received:[];
      const given=Array.isArray(c?.displayPicks?.given)?c.displayPicks.given:[];
      if(received.length)notes.push('Acquires '+received.join(', ')+'.');
      if(given.length)notes.push('Gives up '+given.join(', ')+'.');
      notes.push('Draft timing and player suitability estimate; rookie production is uncertain.');
    }else if(!years.length&&known)notes.push('Estimated from asset suitability or available player forecasts.');
    if(partial&&known)notes.push('Incomplete or conflicting forecast evidence.');
    return {label,sign:partial?null:sign,strength,notes,goal};
  },
  strategicBarsHtml({nameA,nameB,priceSigned=null,band=null,accept=null,gradeA=null,gradeB=null,historical=false}={}) {
    const esc=Vault.escapeHtml,finite=x=>typeof x==='number'&&Number.isFinite(x);
    const signed=x=>Math.abs(x)<1e-9?'0.0':(x>0?'+':'−')+(Math.abs(x)<.01?'<0.01':Math.abs(x).toFixed(Math.abs(x)<.05?2:1));
    const blank=(large=false)=>'<div class="'+(large?'h-4':'h-2.5')+' rounded-full bg-white/10" role="img" aria-label="Unavailable; no score or marker"></div>';
    const gapBar=(gap,warning=false,large=false)=>{
      if(!finite(gap))return blank(large);
      const cap=40,toX=v=>50+50*Math.max(-cap,Math.min(cap,v))/cap;
      const bounds=[-40,-25,-15,-6,6,15,25,40];
      const colors=['#fb7185','#fb923c','#fbbf24','#34d399','#fbbf24','#fb923c','#fb7185'];
      const gradient=bounds.slice(0,-1).map((v,i)=>colors[i]+' '+toX(v)+'%, '+colors[i]+' '+toX(bounds[i+1])+'%').join(', ');
      return '<div class="relative '+(large?'h-7':'h-4')+'" role="img" aria-label="'+esc(signed(gap)+' point difference; '+(warning?'at least one unfavorable grade':gap===0?'balanced':gap>0?'favors '+nameB:'favors '+nameA))+'"><div class="absolute inset-x-0 top-1/2 -translate-y-1/2 '+(large?'h-4':'h-2.5')+' rounded-full" style="background:linear-gradient(to right,'+gradient+')"></div><span class="absolute top-1/2 '+(large?'':'size-4 border-[3px] rounded-full border-white')+' ring-1 ring-black/60" data-gap="'+gap+'" style="left:'+toX(gap)+'%;transform:translate(-50%,-50%);'+(large?'width:3px;height:24px;background:#fff;border-radius:2px;':'')+'"></span></div>';
    };
    // Side numbers show absolute signed benefit; the marker shows the difference.
    const tierColor=x=>!finite(x)?'text-zinc-500':x>=25?'text-emerald-300':x>=15?'text-emerald-400':x>=6?'text-emerald-200':x>=-6?'text-zinc-300':x>=-15?'text-amber-300':x>=-25?'text-orange-300':'text-rose-400';
    const priceColor=x=>!finite(x)?'text-zinc-500':Math.abs(x)<VAULT_CONFIG.FAIR_PCT?'text-zinc-300':x>0?'text-emerald-400':Math.abs(x)>=VAULT_CONFIG.LOPSIDED_PCT?'text-rose-400':'text-orange-300';
    const side=(value,suffix,color,key,large=false,label='')=>{
      const price=suffix==='%',known=finite(value),word=price&&known?(Math.abs(value)<.05?'Even':value<0?'Overpay':'Underpay'):label;
      const number=known?(price?Math.abs(value).toFixed(1)+'%':signed(value)+suffix):'—';
      return '<div data-team-side="'+key+'" class="min-w-0 '+(key==='B'?'text-right ':'')+color(value)+'"><span class="'+(large?'text-lg sm:text-2xl':'text-sm')+' font-semibold tabular-nums whitespace-nowrap" aria-label="'+esc(known?number+(price?' '+word:''):'Unavailable')+'">'+esc(number)+'</span>'+((large||price)&&word?'<span class="block text-[11px] font-medium leading-tight">'+esc(word)+'</span>':'')+'</div>';
    };
    const row=(label,value,bar,detail='',a=null,b=null,{large=false,price=false,labelA='',labelB=''}={})=>{
      const color=price?priceColor:tierColor,suffix=price?'%':'';
      return '<div class="'+(large?'space-y-2 pb-3 border-b border-white/10':'space-y-1')+'" data-strategic-bar="'+label+'"><div class="flex justify-between items-baseline gap-2 '+(large?'text-[15px] font-semibold':'text-[12px]')+'"><span class="text-zinc-100">'+label+'</span><span class="tabular-nums text-zinc-300">'+esc(value)+'</span></div><div class="gap-2 items-center" style="display:grid;grid-template-columns:minmax(3.65rem,1fr) minmax(0,3fr) minmax(3.65rem,1fr);align-items:center;column-gap:8px">'+side(a,suffix,color,'A',large,labelA)+'<div class="min-w-0">'+bar+'</div>'+side(b,suffix,color,'B',large,labelB)+'</div>'+(detail?'<p class="text-[11px] text-zinc-400">'+esc(detail)+'</p>':'')+'</div>';
    };
    const measure=g=>{
      const p=g?.model==='provisional-pnd-v1'?g:null,c=p?.provisional;
      const need=['roster-window-v2','roster-window-v3','roster-window-v4','roster-utility-v5'].includes(p?.strategicRevision)?p.rosterCredit:finite(p?.rosterCredit)?p.rosterCredit:c&&finite(c.baseline)&&c.baseline>0&&finite(c.current)&&finite(p.currentWeight)?200*c.current*p.currentWeight/c.baseline:null;
      const duration=p?.ordinal||p?.decisionModel==='objective-v2'?p.timelineCredit:finite(p?.timelineCredit)?p.timelineCredit:c&&c.baseline>0&&p.futureAvailable&&Array.isArray(c.future)&&Array.isArray(p.futureWeights)?200*c.future.reduce((s,x,i)=>s+x*p.futureWeights[i],0)/c.baseline:null;
      return {need,duration,score:p&&finite(p.score)?p.score:null,label:p?.label,credit:p?.credit};
    };
    const a=measure(gradeA),b=measure(gradeB),fmt=x=>finite(x)?signed(x)+' pts':'Unavailable';
    const gap=(x,y)=>finite(x)&&finite(y)?y-x:null;
    const gapLabel=x=>!finite(x)?'Unavailable':Math.abs(x)<.05?'Balanced':Math.abs(x).toFixed(1)+' pts '+(x<0?'←':'→');
    const detail=historical?'':'Not enough data.';
    const strategicRow=(label,kind,left,right)=>{
      const da=Vault.strategicDisplay(gradeA,kind,left),db=Vault.strategicDisplay(gradeB,kind,right);
      const color=x=>x.sign===null?'text-zinc-400':x.sign>0?'text-emerald-300':x.sign<0?'text-rose-300':'text-zinc-300';
      const sideLabel=(x,k,v)=>'<div data-team-side="'+k+'" class="min-w-0 '+(k==='B'?'text-right ':'')+color(x)+'"><span class="block text-base font-semibold tabular-nums">'+esc(finite(v)?signed(v):'—')+'</span><strong class="text-sm leading-tight break-words">'+esc(x.label)+'</strong></div>';
      const rank=x=>x.sign===null?null:x.sign*(x.strength==='major'?3:x.strength==='meaningful'?2:1);
      const ra=rank(da),rb=rank(db),d=finite(ra)&&finite(rb)?rb-ra:null;
      const marker=finite(d)?'<div class="relative h-4" role="img" aria-label="'+esc(d===0?'Same descriptive tier':'Higher descriptive tier: '+(d<0?nameA:nameB))+'"><div class="absolute inset-x-0 top-1/2 -translate-y-1/2 h-2.5 rounded-full" style="background:linear-gradient(to right,#fb7185 0%,#fb923c 22%,#fbbf24 39%,#34d399 47%,#34d399 53%,#fbbf24 61%,#fb923c 78%,#fb7185 100%)"></div><span class="absolute top-1/2 ring-1 ring-black/60" style="left:'+(50+d*100/12)+'%;width:3px;height:16px;background:#fff;border-radius:2px;transform:translate(-50%,-50%)"></span></div>':blank();
      const notes=(x,k)=>'<div class="min-w-0 '+(k==='B'?'text-right':'')+'">'+x.notes.map(n=>'<p>'+esc(n)+'</p>').join('')+'</div>';
      return '<div class="space-y-1.5" data-strategic-bar="'+label+'"><div class="flex justify-between gap-2 text-[12px]"><span class="text-zinc-100 font-medium">'+label+'</span><span class="text-zinc-400">'+esc(d===null?'Evidence incomplete':d===0?'Same tier':'Leans '+(d<0?nameA:nameB))+'</span></div><div style="display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1.5fr) minmax(0,1.25fr);align-items:center;column-gap:8px">'+sideLabel(da,'A',left)+marker+sideLabel(db,'B',right)+'</div><div class="grid grid-cols-2 gap-3 text-[11px] text-zinc-400">'+notes(da,'A')+notes(db,'B')+'</div></div>';
    };
    const price=finite(priceSigned)?Vault.fairnessBarHtml(priceSigned,finite(band)?band:0,false,accept):blank();
    const ptext=finite(priceSigned)?Math.abs(priceSigned).toFixed(1)+'% · '+Vault.fairnessBucket(Math.abs(priceSigned),0,0):'Unavailable';
    const needGap=gap(a.need,b.need),durationGap=gap(a.duration,b.duration),overallGap=gap(a.score,b.score);
    const bad=finite(overallGap)&&[a,b].some(x=>Vault.verdictTier(x.score).level==='bad');
    const bothGood=finite(overallGap)&&[a,b].every(x=>Vault.verdictTier(x.score).level==='good');
    const contextual=[gradeA,gradeB].some(g=>g?.ordinal);
    // These tiers are ordered decisions, not calibrated utility points.
    const tierRank=x=>finite(x.score)?3-VAULT_CONFIG.VERDICT_TIERS.findIndex(t=>t.key===Vault.verdictTier(x.score).key):null;
    const rankA=tierRank(a),rankB=tierRank(b),rankGap=finite(rankA)&&finite(rankB)?rankB-rankA:null;
    const ordinalBar=()=>{
      if(!finite(rankGap))return blank(true);
      const marker=50+rankGap*100/12;
      return '<div class="relative h-7" role="img" aria-label="'+esc(rankGap===0?'Same verdict tier':('Higher verdict tier: '+(rankGap<0?nameA:nameB)))+'"><div class="absolute inset-x-0 top-1/2 -translate-y-1/2 h-4 rounded-full" style="background:linear-gradient(to right,#fb7185 0%,#fb923c 22%,#fbbf24 39%,#34d399 47%,#34d399 53%,#fbbf24 61%,#fb923c 78%,#fb7185 100%)"></div><span class="absolute top-1/2 ring-1 ring-black/60" data-overall-tier-gap="'+rankGap+'" style="left:'+marker+'%;width:3px;height:24px;background:#fff;border-radius:2px;transform:translate(-50%,-50%)"></span></div>';
    };
    const ordinalSide=(x,key)=>'<div data-team-side="'+key+'" class="min-w-0 '+(key==='B'?'text-right ':'')+tierColor(x.score)+'"><strong class="text-lg sm:text-xl leading-tight break-words">'+esc(x.label||'Unavailable')+'</strong></div>';
    const ordinalOverall='<div data-strategic-bar="Overall" class="space-y-2 pb-3 border-b border-white/10"><div class="flex items-baseline justify-between gap-2"><div class="text-[17px] font-semibold">Overall</div><span class="text-[12px] text-zinc-400">'+esc(!finite(rankGap)?'Unavailable':rankGap===0?'Same verdict tier':'Leans '+(rankGap<0?nameA:nameB))+'</span></div><div style="display:grid;grid-template-columns:minmax(4.2rem,1fr) minmax(0,3fr) minmax(4.2rem,1fr);align-items:center;column-gap:8px">'+ordinalSide(a,'A')+ordinalBar()+ordinalSide(b,'B')+'</div><div class="grid grid-cols-2 gap-3 text-[11px] text-zinc-400"><p>'+esc(gradeA?.reason||'No grade')+'</p><p class="text-right">'+esc(gradeB?.reason||'No grade')+'</p></div><p class="text-[11px] text-zinc-400">Marker compares verdict tiers, not measured benefit points. Equal tiers do not imply both teams benefit.'+([gradeA,gradeB].some(g=>g?.assetPartial)?' Some asset evidence incomplete.':'')+([gradeA,gradeB].some(g=>g?.pickTrade)?' Rookie outcomes unknown.':'')+'</p></div>';

    const objective=contextual||[gradeA,gradeB].some(g=>g?.decisionModel==='objective-v2');
    const capped=!objective&&[a,b].some(x=>finite(x.credit)&&Math.abs((x.need||0)+(x.duration||0)-x.credit)>.01);
    const overallDetail=!finite(overallGap)?detail:bad?'At least one team grades negatively.':bothGood?'Both teams benefit.':'Neither team grades negatively.';
    const explain=g=>g?.decisionModel==='objective-v2'?'Price '+signed(g.priceContribution)+' · Roster '+signed(g.rosterContribution)+' · Timeline '+signed(g.timelineContribution):'';
    const rationale=contextual?' '+nameA+': '+(gradeA?.reason||'Unavailable')+' '+nameB+': '+(gradeB?.reason||'Unavailable'):objective?' Weighted by team objective. '+nameA+': '+explain(gradeA)+'. '+nameB+': '+explain(gradeB)+'.':'';
    const gradeText=x=>finite(x.score)?x.label+' · '+signed(x.score):'Unavailable';
    return '<section class="space-y-3" aria-label="Bilateral price, roster, timeline and strategic balance"><div class="flex justify-between gap-3 text-[12px] text-zinc-400"><span class="min-w-0 break-words">← '+esc(nameA)+'</span><span class="min-w-0 text-right break-words">'+esc(nameB)+' →</span></div>'+
      (contextual?ordinalOverall:row('Overall',gapLabel(overallGap),gapBar(overallGap,bad,true),overallDetail+rationale+(finite(overallGap)&&capped?' Strategic credit capped.':'')+(finite(overallGap)?(historical?' Estimated.':' Temporary grade.'):'')+([gradeA,gradeB].some(g=>g?.futurePartial||g?.assetPartial)?' Future or asset evidence incomplete.':''),a.score,b.score,{large:true,labelA:a.label,labelB:b.label}))+
      row('Price',ptext,price,'Who pays more?',finite(priceSigned)?-priceSigned:null,finite(priceSigned)?priceSigned:null,{price:true})+
      strategicRow('Roster','roster',a.need,b.need)+
      ([gradeA,gradeB].some(g=>finite(g?.packageSharePct))?'<div class="grid grid-cols-2 gap-3 text-[11px] text-zinc-400">'+[gradeA,gradeB].map((g,i)=>'<div class="'+(i?'text-right':'')+'">'+(finite(g?.packageSharePct)?'Transaction size: '+(g.materialityUpperBound?'≤ ':'')+esc(g.packageSharePct.toFixed(1))+'% of roster + picks':'Transaction size unavailable')+'</div>').join('')+'</div>':'')+
      strategicRow('Timeline','timeline',a.duration,b.duration)+
      '<p class="text-[11px] text-zinc-400">Center = same tier or balanced price. Roster and Timeline are provisional −40 to +40 index scores (not PPG or percentages). Magnitude: 0–4 negligible, >4–<10 slight, 10–<20 meaningful, ≥20 major. Gray indicates unavailable or uncertain evidence.</p></section>';
  },

  fairnessPanelHtml(fair, bandPct, teamAName, teamBName, overallText, accept = null) {
    const cap = VAULT_CONFIG.FAIRNESS_FACTOR_CAP, w = VAULT_CONFIG.FAIRNESS_WEIGHTS, esc = Vault.escapeHtml;
    const lean = x => {
      if (Math.abs(x) < 1) return 'Even';
      const n = `${Math.floor(Math.min(Math.abs(x), cap))}${Math.abs(x) > cap ? '+' : ''}`;
      return x > 0 ? `${n} →` : `← ${n}`;
    };
    const row = (label, weight, x, title) => `
      <div class="text-[12px] text-zinc-400 whitespace-nowrap" title="${title}">${label} <span class="text-zinc-500">${weight}%</span></div>
      <div title="${title}">${Vault.fairnessBarHtml(x, 0, true)}</div>
      <div class="text-[12px] text-zinc-300 text-right tabular-nums whitespace-nowrap">${lean(x)}</div>`;
    return `<div class="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2">
      <div class="hidden sm:block"></div>
      <div class="col-span-3 sm:col-span-1 flex justify-between items-end gap-4 text-[12px] leading-snug text-zinc-400">
        <span class="min-w-0">← ${esc(teamAName)}</span><span class="min-w-0 text-right">${esc(teamBName)} →</span>
      </div>
      <div class="hidden sm:block"></div>
      <div class="text-[13px] font-medium text-zinc-100 whitespace-nowrap">Overall</div>
      <div>${Vault.fairnessBarHtml(fair.overallSigned, bandPct, false, accept)}</div>
      <div class="text-[13px] font-medium text-zinc-100 text-right tabular-nums whitespace-nowrap">${overallText}</div>
            ${row('Trade value', w.value, fair.value, "KTC values, with pieces combined the way 1.5 million real trades combine them (the best piece in full, each extra piece for less). KeepTradeCut's own calculator number is shown in the trade slip to check against.")}
      ${row('Roster fit', w.roster, fair.roster, 'Positional need filled or opened up, plus the shift in each starting lineup’s projected points and VORP.')}
      ${row('Timeline', w.timeline, fair.timeline, 'Age and draft capital against each team’s rebuild/contend timeline, archetype, and contention window.')}
    </div>`;
  },

  /* ---------- Value confidence / uncertainty ----------
     Every trade number in this app is a point estimate off today's KTC price, but
     that price itself is a real market's current best guess, not a fact — a rookie
     nobody's seen play a real snap and a 5-year proven WR1 can carry the exact same
     dollar value today with wildly different odds of still being right in 3 months.
     This section turns each asset's own recent price history into an honest ± band
     around the fairness verdict, instead of presenting one number as gospel.

     Calibrated against real data, not a guess: computing the population coefficient
     of variation (stdev/mean) of every KTC-priced player's daily value over a
     trailing 90-day window (matching TREND_WINDOW_DAYS in trade.html) splits
     cleanly along real risk lines — locked-in stars sitting at the value ceiling
     (Bijan Robinson, Ja'Marr Chase) come in under 0.5%, while speculative
     deep-bench rookies (a 3rd-string RB, an unproven late-round WR) run
     30-85%. Distribution: median 2.2%, 85th pct 5.5%, 95th pct 13%. */

  // values: a plain array of daily-ish price points for one asset, most-recent
  // window only (callers filter the date range before calling this — see
  // buildPlayerVolatilityMap below). null below the minimum sample size or a
  // non-positive mean — not enough signal to say anything, not the same as "this
  // asset is stable."
  priceVolatilityPct(values) {
    if (!values || values.length < VAULT_CONFIG.PRICE_VOLATILITY_MIN_POINTS) return null;
    const mean = values.reduce((s, v) => s + v, 0) / values.length;
    if (mean <= 0) return null;
    const variance = values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length;
    return Math.sqrt(variance) / mean;
  },

  /* Normalized-name -> volatility map straight from player-value-history.json's
     snapshots — shared by trade.html (live trade building) and
     fetchAndGradeAllTrades (Trade Grades / Manager page grading real historical
     trades) so both read the same numbers off the same fetch instead of two
     independent implementations that could drift apart. Callers already pay for
     this fetch for other reasons (trade.html's trend arrows; nothing new here for
     the grading pipeline, which fetches it purely for this) — see each caller for
     why it's not fetched by every page that touches a team/trade. */
  // Chart estimates may use a nearby draft year quoted on the same date.
  // Historical grading has a separate exact, as-of pricer below.
  _pickRowSeasons: new WeakMap(),
  // Early/late against mid for a round: Vault values' own spread when they're showing.
  pickTierSpread(round) { return VAULT_CONFIG.PICK_TIER_SPREAD[round]; },
  pickValueFromRow(row, season, round, tier, isSF, bonusRecTe) {
    if (!row) return null;
    const key = `${season}-${round}-${tier}`;
    const exact = Vault.resolveHistoricalValue(row[key], isSF, bonusRecTe);
    if (exact != null) return exact;
    let seasons = Vault._pickRowSeasons.get(row);
    if (!seasons) { seasons = [...new Set(Object.keys(row).map(k => +k.split('-')[0]))]; Vault._pickRowSeasons.set(row, seasons); }
    if (!seasons.length) return null;
    const nearest = seasons.reduce((b, y) => Math.abs(y - season) < Math.abs(b - season) ? y : b, seasons[0]);
    return Vault.resolveHistoricalValue(row[`${nearest}-${round}-${tier}`], isSF, bonusRecTe);
  },

  buildHistoricalPricer(playerSnaps, pickSnaps, isSF, bonusRecTe) {
    const index = snaps => {
      const sorted = [...(snaps || [])].sort((a, b) => a.date < b.date ? -1 : 1);
      return { sorted, times: sorted.map(s => new Date(s.date + 'T23:59:59Z').getTime()) };
    };
    const P = index(playerSnaps), K = index(pickSnaps), maxima=new WeakMap();
    const at = ({ sorted, times }, ms) => {
      let lo = 0, hi = times.length - 1, found = -1;
      while (lo <= hi) { const mid = (lo + hi) >> 1; if (times[mid] <= ms) { found = mid; lo = mid + 1; } else hi = mid - 1; }
      return found >= 0 ? sorted[found] : null;
    };
    const num = v => Number.isFinite(v) ? v : null;
    return {
      // Same player sheet, same format, same close as the historical assets.
      // A missing close uses the configured constant, never today's leader.
      referenceMax(ms) {
        const s=at(P,ms);
        if(!s)return null;
        if(!maxima.has(s)){
          let max=0;
          for(const row of Object.values(s.players||{})){
            const v=Vault.resolveHistoricalValue(row,isSF,bonusRecTe);
            if(Number.isFinite(v)&&v>max)max=v;
          }
          maxima.set(s,max||null);
        }
        return maxima.get(s);
      },
      player(name, ms) {
        const s = at(P, ms);
        return s ? num(Vault.resolveHistoricalValue(s.players?.[Vault.normalizeName(name)], isSF, bonusRecTe)) : null;
      },
      playerQuote(name, ms) {
        const s = at(P, ms); if (!s) return null;
        const value = num(Vault.resolveHistoricalValue(s.players?.[Vault.normalizeName(name)], isSF, bonusRecTe));
        return Number.isFinite(value) && value > 0 ? { value, date: s.date, at: Date.parse(s.date + 'T23:59:59Z') } : null;
      },
      pick(season, ktcRound, tier, ms) {
        const s = at(K, ms);
        return s ? num(Vault.resolveHistoricalValue(s.picks?.[`${+season}-${ktcRound}-${tier}`], isSF, bonusRecTe)) : null;
      },
      pickQuote(season, ktcRound, tier, ms) {
        const s = at(K, ms); if (!s) return null;
        const value = num(Vault.resolveHistoricalValue(s.picks?.[`${+season}-${ktcRound}-${tier}`], isSF, bonusRecTe));
        return Number.isFinite(value) && value > 0 ? { value, date: s.date, at: Date.parse(s.date + 'T23:59:59Z') } : null;
      }
    };
  },

  buildPlayerVolatilityMap(snapshots, isSF, bonusRecTe) {
    const cutoff = Date.now() - VAULT_CONFIG.PRICE_VOLATILITY_WINDOW_DAYS * 24 * 60 * 60 * 1000;
    const byKey = new Map();
    (snapshots || []).forEach(s => {
      if (new Date(s.date).getTime() < cutoff) return;
      Object.entries(s.players || {}).forEach(([key, entry]) => {
        const v = Vault.resolveHistoricalValue(entry, isSF, bonusRecTe);
        if (!Number.isFinite(v)) return;
        if (!byKey.has(key)) byKey.set(key, []);
        byKey.get(key).push(v);
      });
    });
    const out = new Map();
    byKey.forEach((vals, key) => {
      const pct = Vault.priceVolatilityPct(vals);
      if (pct != null) out.set(key, pct);
    });
    return out;
  },

  // A picked-but-not-yet-realized draft pick has no price history of its own to be
  // volatile — every "2027 R1" pick is priced the same regardless of whose it is
  // until a season plays out. Its real uncertainty is structural instead: it could
  // still land anywhere in its round depending on how that team's season goes,
  // so the round's own early-to-late spread this year IS the honest range. Half the
  // early/late gap relative to the mid value mirrors priceVolatilityPct's shape (a
  // relative, ~1-stdev-like measure) so the two can be combined the same way.
  pickVolatilityPct(pickMap, season, round) {
    const early = pickMap.get(`${season}-${round}-early`);
    const late = pickMap.get(`${season}-${round}-late`);
    const mid = pickMap.get(`${season}-${round}-mid`);
    if (early == null || late == null || !mid) return null;
    return (early - late) / (2 * mid);
  },

  // Buckets a raw volatility fraction into a plain-language read for a single
  // player's own card — thresholds are the empirical median/85th-pct split found
  // above, not arbitrary round numbers.
  volatilityLabel(pct) {
    if (pct == null) return null;
    if (pct < 0.025) return 'stable';
    if (pct < 0.06) return 'moderate';
    return 'volatile';
  },

  /* Picks need their OWN thresholds, not volatilityLabel's — pickVolatilityPct is a
     structurally different measurement (this year's cross-sectional early-to-late
     spread within a round, not a price history's own day-to-day noise), and it
     naturally runs much higher across the board: computing it for every real
     season/round combination currently on the board came back 4.8%-17.9%, nowhere
     near volatilityLabel's player-calibrated 0.5%-85% range. Reusing volatilityLabel
     for picks made EVERY pick read "moderate" or "volatile" with nothing ever
     "stable" — a badge that fires on almost everything stops meaning anything.
     These cutoffs split that same real distribution at its own quartiles instead:
     under the 25th pct reads stable, over the 75th (in practice, only Round 1
     picks) reads volatile — which also happens to match real dynasty instinct,
     where a future 1st is the one pick people actually worry could redraw its
     value entirely once a season plays out. */
  pickVolatilityLabel(pct) {
    if (pct == null) return null;
    if (pct < 0.075) return 'stable';
    if (pct < 0.13) return 'moderate';
    return 'volatile';
  },

  /* One side's combined relative uncertainty from its individual assets' own
     volatility — sqrt of the weighted-sum-of-squares (each asset's share of its
     side's total value, squared, times its own volatility squared), the standard
     way to combine INDEPENDENT variances. Real dynasty values aren't fully
     independent (a depth-chart change or a team's record swinging can move several
     assets on the same side together), so this understates true correlated risk —
     disclosed simplification, not an oversight. Assets with no volatility reading
     (missing history, see priceVolatilityPct/pickVolatilityPct) contribute 0, not
     an average — an unestablished price isn't the same as a proven-stable one, but
     this function has no way to tell the difference, so it stays silent about it
     rather than guessing. Returns a fraction (0.08 = ±8%), or 0 for an empty/zero-
     value side. */
  combineSideVolatility(assets) {
    const total = assets.reduce((s, a) => s + a.value, 0);
    if (!total) return 0;
    const variance = assets.reduce((s, a) => s + (a.value / total) ** 2 * (a.volatilityPct || 0) ** 2, 0);
    return Math.sqrt(variance);
  },

  /* Turns each side's combined volatility into a ± band (percentage points) around
     the trade's raw fairness reading (pctDiff), the same way a poll reports a
     margin alongside the topline number. Propagates uncertainty
     through the DIFFERENCE that actually drives Fair/Lopsided/Unfair: treating
     each side's dollar uncertainty as independent, Var(diff) = Var(A) + Var(B), so
     the combined band is sqrt of the two sides' own dollar-uncertainty (value times
     its own relative volatility) squared and summed — not a raw average of the two
     percentages, which would understate how a big confident side and a small shaky
     side actually combine. */
  tradeConfidenceBand(aAssets, bAssets, aValAdj, bValAdj) {
    const volA = Vault.combineSideVolatility(aAssets);
    const volB = Vault.combineSideVolatility(bAssets);
    const sigmaDollarsA = aValAdj * volA;
    const sigmaDollarsB = bValAdj * volB;
    const sigmaDiff = Math.sqrt(sigmaDollarsA ** 2 + sigmaDollarsB ** 2);
    const avg = (aValAdj + bValAdj) / 2 || 1;
    return { bandPct: sigmaDiff / avg * 100, volA, volB };
  },

  /* Flags moving assets whose dynasty value and this-season production disagree by
     more than VALUE_RISK_GAP percentile points at their own position (see
     buildLeagueTeams' valueRiskGap) — informational, not a correction to either
     number, since both are legitimate answers to different questions ("worth
     long-term" vs. "scores this year"). Tone is deliberately neutral either
     direction: whether a gap helps or hurts depends on which side of the trade is
     receiving the asset, which this function doesn't know and isn't trying to
     judge — it's just naming a fact a trade could otherwise paper over. Picks and
     any player too new/thin at their position to have a real percentile (see
     buildLeagueTeams) carry no valueRiskGap and are silently skipped. */
  valueRiskNotes(assets) {
    const notes = [];
    assets.forEach(a => {
      if (a.valueRiskGap == null) return;
      if (a.valueRiskGap >= VAULT_CONFIG.VALUE_RISK_GAP) {
        notes.push({ tone: 'neutral', text: `${a.name} is producing well above what the market currently pays for a ${a.pos} — priced like a bench piece, playing like a starter.` });
      } else if (a.valueRiskGap <= -VAULT_CONFIG.VALUE_RISK_GAP) {
        notes.push({ tone: 'neutral', text: `${a.name}'s price is well ahead of this season's actual production at ${a.pos} — paying for track record or upside, not this year's box score.` });
      }
    });
    return notes;
  },

  /* Need/surplus scales each asset's OWN value (via needAdjustedValue) rather than
     handing out a flat bonus/penalty regardless of size — a superstar filling a real
     need should swing this far more than a bench piece at the same position.
     `dollarSwing` is the total effective-value gain/loss this causes (positive helps
     this team), converted to a fit-scale contribution proportional to team size.
     Shared by the Trade Calculator (a proposed trade) and Trade Grades (a completed
     one).

     Takes TWO team snapshots, not one, because "does this fill a need" and "does
     giving this up create one" are different questions that need different roster
     states to answer honestly:
       - incoming assets are judged against beforeTeam/beforeAll — the roster as it
         stood BEFORE the trade, since that's what determines whether something is
         actually filling a real hole.
       - outgoing assets are judged against afterTeam/afterAll — the roster as it
         looks AFTER the trade (this team's real post-trade state, ranked against the
         rest of the post-trade league) — since a position that looked perfectly fine
         before can still become a real hole once the departing asset is gone, and
         judging outgoing assets against the BEFORE profile can never see that: a team
         with exactly enough startable-caliber depth (no bench cushion) at a scarce
         position — Superflex QB being the clearest case — reads as "fine" by the
         current roster alone right up until the trade leaves them with zero margin
         for a bye week or injury. Both callers already have both snapshots on hand
         (trade.html's live before/after, Trade Grades' reconstructed pre-trade state
         via Vault.simulateTrade run in reverse), so this doesn't cost either caller
         an extra pass. */
  // `mode` (Vault.teamMode — 'rebuild'/'contend'/'flexible') softens ONE specific
  // case: a REBUILDING team receiving value at a position it's already deep at.
  // "Deep at" here means enough startable-caliber bodies for THIS season's lineup
  // — a distinction a rebuild doesn't actually care about, since it isn't trying to
  // field the best possible roster this year, it's accumulating value/optionality
  // for later. Penalizing a rebuilder for taking a good young asset at a "surplus"
  // position (real case: acquiring a cheap ascending RB) fights the exact strategy
  // a rebuild should be running. Every other branch (a genuine need, or what either
  // mode gives UP) is untouched — a rebuild still shouldn't go fully empty at a
  // position with no plan, and dealing from surplus is already scored as good.
  positionalFitNotes(beforeTeam, beforeAll, afterTeam, afterAll, incoming, outgoing, mode) {
    const beforeProfile = Vault.positionalProfile(beforeTeam, beforeAll);
    const afterProfile = Vault.positionalProfile(afterTeam, afterAll);
    const notes = [];
    let dollarSwing = 0;

    const scan = (list, isIncoming) => {
      const profile = isIncoming ? beforeProfile : afterProfile;
      ['QB', 'RB', 'WR', 'TE'].forEach(POS => {
        const assets = list.filter(a => a.pos === POS);
        if (!assets.length) return;
        // Display math stays in raw-dollar terms so "worth more/less than sticker
        // price" is always literally true — VBA-adjusted values are used separately,
        // below, only for the internal fit-score contribution (never shown), since
        // showing a VBA-discounted small asset next to its need-boosted-but-still-
        // smaller-than-raw counterpart would read backwards (looks like a discount
        // even though the need multiplier is genuinely boosting it).
        const rawSum = assets.reduce((s, a) => s + a.value, 0);
        const weightedRaw = assets.reduce((s, a) => s + Vault.needAdjustedValue(a.value, POS, profile), 0);
        const adjSum = assets.reduce((s, a) => s + Vault.adjustedValue(a.value), 0);
        const weightedAdj = assets.reduce((s, a) => s + Vault.needAdjustedValue(Vault.adjustedValue(a.value), POS, profile), 0);
        const delta = weightedAdj - adjSum; // >0 = need multiplier applied, <0 = surplus discount
        if (Math.abs(delta) < 1) return;
        const article = POS === 'RB' ? 'an' : 'a'; // "an RB" (ar-bee) vs "a QB/WR/TE"
        // `phrase` + `absDelta` are a short, tone-neutral verb phrase and this
        // theme's dollar weight — used by Vault.sideTheme to pick the single
        // biggest positional storyline for a one-sentence trade recap, without
        // having to parse the full `text` sentence back apart. `assetIds`/isIncoming/
        // needMult let Vault.mergeAssetNotes recognize when this note is about the
        // exact same single asset as an archetypeFitNotes note, so the two don't show
        // as competing "worth closer to X" figures for the same player — only
        // possible when this group is exactly one asset, since a multi-asset group's
        // figure isn't about any one of them.
        const noteExtra = { assetIds: assets.map(a => a.id), isIncoming, needMult: rawSum ? weightedRaw / rawSum : 1 };
        if (isIncoming) {
          const rebuildSurplus = delta < 0 && mode === 'rebuild';
          const swing = rebuildSurplus ? delta * VAULT_CONFIG.REBUILD_SURPLUS_DAMPEN : delta;
          dollarSwing += swing;
          notes.push(delta > 0
            ? { tone: 'good', text: `Fills a real ${POS} need.`, pos: POS, absDelta: Math.abs(delta), phrase: `addressed ${article} ${POS} need`, ...noteExtra }
            : rebuildSurplus
              ? { tone: 'neutral', text: `Adds more ${POS} to a room that's already deep: fine for a rebuild banking value, since it isn't fielding this year's roster.`, pos: POS, absDelta: Math.abs(swing), phrase: `added ${POS} depth`, ...noteExtra }
              : { tone: 'bad', text: `Adds more ${POS} to a room that's already deep, so it does less for this team.`, pos: POS, absDelta: Math.abs(delta), phrase: `added ${POS} depth`, ...noteExtra });
        } else {
          // Two independent reasons the standard "leaves this team thin" penalty
          // can overstate a real loss — checked in order of specificity:
          //   1. The departing player's OWN valueRiskGap (buildLeagueTeams — how far
          //      price sits ahead of actual production) separates a real, playing
          //      starter from a speculative stash — losing a rookie flier priced on
          //      upside doesn't cost a team the way losing a proven contributor
          //      does, even though both trip the same roster-body-count check.
          //      Reuses VALUE_RISK_GAP's existing threshold, not a new number.
          //   2. Failing that, a REBUILDING team giving up a real need still isn't
          //      the same problem it is for a contender — a rebuild is playing for
          //      when it NEXT contends, not patching this year's depth chart, so a
          //      hole today is largely beside the point (mirrors the incoming-
          //      surplus dampening above, same reasoning, opposite direction).
          const gaps = assets.map(a => a.valueRiskGap).filter(g => g != null);
          const avgRiskGap = gaps.length ? gaps.reduce((s, g) => s + g, 0) / gaps.length : 0;
          const isSpeculative = delta > 0 && avgRiskGap <= -VAULT_CONFIG.VALUE_RISK_GAP;
          const rebuildGiving = delta > 0 && mode === 'rebuild' && !isSpeculative;
          const dampened = isSpeculative || rebuildGiving;
          const swing = dampened ? delta * VAULT_CONFIG.SPECULATIVE_NEED_DAMPEN : delta;
          dollarSwing -= swing;
          notes.push(delta < 0
            ? { tone: 'good', text: `Deals from ${POS} depth it can spare.`, pos: POS, absDelta: Math.abs(delta), phrase: `trimmed ${POS} depth`, ...noteExtra }
            : isSpeculative
              ? { tone: 'neutral', text: `Gives up ${POS} value priced mostly on upside rather than current production: a loss of depth, but not like losing a proven contributor.`, pos: POS, absDelta: Math.abs(swing), phrase: `gave up speculative ${POS} depth`, ...noteExtra }
              : rebuildGiving
                ? { tone: 'neutral', text: `Gives up needed ${POS} value: a hole today, but a rebuild is playing for when it next contends, not patching this year's roster.`, pos: POS, absDelta: Math.abs(swing), phrase: `gave up needed ${POS} value`, ...noteExtra }
                : { tone: 'bad', text: `Gives up ${POS} value and leaves this team thin there.`, pos: POS, absDelta: Math.abs(delta), phrase: `gave up needed ${POS} value`, ...noteExtra });
        }
      });
    };
    scan(incoming, true);
    scan(outgoing, false);

    const posFit = beforeTeam.total ? Math.max(-3, Math.min(3, dollarSwing / beforeTeam.total * 120)) : 0;
    // Positions the team both sends and gets, for the one-line summary (sideTheme).
    const swapPos = ['QB', 'RB', 'WR', 'TE'].filter(P => incoming.some(a => a.pos === P) && outgoing.some(a => a.pos === P));
    return { posFit, notes, swapPos };
  },

  /* A team's timeline — contending (score now), rebuilding (stockpile for later), or
     flexible (neither extreme) — reuses the exact same contendTier/rebuildTier bands
     archetype() reads (see buildLeagueTeams), so "what is this team trying to do" is
     answered identically everywhere instead of by a second, separately-tuned check.
     Contending wins ties deliberately: a team spending future assets to win now
     (Win-Now on the archetype grid) is still trying to contend, not rebuild, even
     though its rebuild band is weak. Shared by the Trade Calculator (a proposed
     trade) and Trade Grades (a completed one). */
  // Timeline a manager has chosen for their own team (Trade Calculator's "Your
  // timeline": Win now / Rebuild), by rosterId. Empty everywhere else, so every
  // other page reads timelines from the roster. Applies to simulated copies of
  // the team too (they keep the rosterId).
  planOverride: {},
  // Conservative mathematical elimination bound. A simulated 0% is not proof.
  playoffRace(teams,league) {
    const s=league?.settings||{},spots=Number(s.playoff_teams),start=Number(s.playoff_week_start);
    const total=(start-Number(s.start_week??1))*(Number(s.league_average_match)===1?2:1);
    const rows=teams.map(t=>({id:String(t.rosterId),wins:t.record?.wins,ties:t.record?.ties,losses:t.record?.losses}));
    const valid=!s.playoff_custom_seeding&&[0,1].includes(Number(s.league_average_match??0))&&Number.isInteger(spots)&&spots>0&&spots<rows.length&&Number.isInteger(start)&&start>=2&&start<=18&&!(Number(s.divisions)>0)&&[0,1].includes(Number(s.playoff_seed_type??0))&&new Set(rows.map(r=>r.id)).size===rows.length&&rows.every(r=>[r.wins,r.ties,r.losses].every(x=>Number.isInteger(x)&&x>=0)&&r.wins+r.ties+r.losses<=total);
    return new Map(rows.map(r=>[r.id,valid?Vault.recordEliminated(rows,r,total-r.wins-r.losses-r.ties,spots):null]));
  },
  // Strategy and roster identity are distinct. These weights are provisional,
  // not historically calibrated. An eliminated strong team can retool.
  strategicProfile(t={}) {
    const chosen=Vault.planOverride?.[t.rosterId];
    const strong=['Powerhouse','Contender','Win-Now','Going For It'].includes(t.arch)||['top2','topHalf'].includes(t.contendTier);
    const young=['Rebuilder','Teardown','Lightweight'].includes(t.arch)||['top2','topHalf'].includes(t.rebuildTier);
    const out=t.playoffEliminated===true||t.outOfRace===true;
    const observedRebuild=t.directionProfile?.direction==='rebuild';
    const mode=out?(chosen==='rebuild'?'rebuild':chosen==='flexible'?'flexible':observedRebuild?'rebuild':strong?'flexible':young||t.arch==='Limbo'?'rebuild':'flexible'):chosen||(strong?'contend':observedRebuild||young?'rebuild':t.mode||'flexible');
    const profiles={
      Powerhouse:[1,[.8,.7],.3,.8,.25,'Sustain contention with proven young starters and durable depth.'],
      Contender:[1,[.7,.55],.25,.7,.2,'Improve starters and depth without shortening the window.'],
      'Win-Now':[1.15,[.45,.25],.65,.25,-.15,'Prioritize available producers before the current core declines.'],
      'Going For It':[1.25,[.3,.15],.8,.15,-.3,'Prioritize immediate impact; future assets are secondary.'],
      Balanced:[.65,[.7,.5],.1,.65,.35,'Seek durable assets and flexibility.'],
      Rebuilder:[0,[.8,.7],-.5,.8,.8,'Target young core players and future draft capital.'],
      Teardown:[0,[.75,.8],-.75,.85,1,'Accumulate long-run talent and liquid draft capital.'],
      Limbo:[.4,[.75,.65],-.25,.75,.6,'Build a durable core and preserve flexibility.'],
      Lightweight:[.2,[.8,.75],-.45,.8,.8,'Build foundational talent and future assets.']
    };
    let v=profiles[t.arch]||(mode==='contend'?profiles.Contender:mode==='rebuild'?profiles.Rebuilder:profiles.Balanced);
    if((chosen||observedRebuild)&&!out)v=mode==='rebuild'?profiles.Rebuilder:mode==='contend'?(strong?v:profiles.Contender):profiles.Balanced;
    if(out)v=mode==='rebuild'?profiles.Rebuilder:[0,[.85,.65],-.35,.85,.6,'Retool for the next realistic window: young proven starters, recoverable injuries and draft flexibility.'];
    const future=[...v[1],v[1][1]*.65,v[1][1]*.4];
    const season=Number(t.strategySeason),start=t.windowStart,end=t.windowEnd;
    if(Number.isInteger(season)&&Number.isInteger(start)&&Number.isInteger(end)){
      for(let i=0;i<future.length;i++){const year=season+i+1;if(year>=start&&year<=end&&(!Array.isArray(t.competitiveYears)||t.competitiveYears.includes(year)))future[i]*=1.15;}
    }
    return {arch:t.arch||null,mode,out,current:v[0],future,veteran:v[2],young:v[3],picks:v[4],description:v[5],windowStart:Number.isInteger(start)?start:null,windowEnd:Number.isInteger(end)?end:null,competitiveYears:Array.isArray(t.competitiveYears)?t.competitiveYears.filter(Number.isInteger):null};
  },
  // Round/tier/year measure the actual draft opportunity, independently of VBA.
  // No rookie fantasy points are imputed. Unknown tier is explicitly midpoint.
  // 2024–2026 observed PPR retention, weeks 1–13, conditional on active
  // matched players. Only published age cohorts present in both transitions
  // with >=20 matched observations are eligible. Future years extrapolate
  // the prior curve; do not apply December 2026 evidence to earlier seasons.
  researchProductionFactor(pos,age,years,season,legacy=null) {
    const cliffs={QB:34,RB:27,WR:29,TE:30};
    if(!Number.isFinite(age)||age<18||age>50||!Number.isInteger(years)||years<=0)return 1;
    const fallback=typeof legacy==='function'?legacy:y=>Math.max(.45,.9-.06*Math.max(0,age+y-cliffs[pos]));
    const prior=Number(fallback(1));
    if(!Number.isFinite(prior)||prior<=0)return 1;
    const band=age<23?'18-22':age<25?'23-24':age<27?'25-26':age<29?'27-28':age<31?'29-30':age<34?'31-33':'34+';
    const evidence={
      RB:{'18-22':[1.159,23],'23-24':[.966,53],'25-26':[.932,58],'27-28':[.863,20]},
      WR:{'18-22':[1.145,38],'23-24':[1.009,86],'25-26':[.939,68],'27-28':[.669,44],'29-30':[.734,24]},
      TE:{'23-24':[1.062,40],'25-26':[.916,51],'27-28':[.807,29],'29-30':[.767,29]}
    };
    const obs=Number(season)>=2026?evidence[pos]?.[band]:null;
    // Cautious heuristic, not fitted individual forecasts. 100 prior-equivalent
    // observations, bounded first-year adjustment, no growth compounding.
    let keep=obs?Math.max(.45,Math.min(1.10,prior+(Math.max(.60,Math.min(1.20,obs[0]))-prior)*obs[1]/(obs[1]+100))):prior;
    for(let y=2;y<=years;y++){const q=Number(fallback(y));if(!Number.isFinite(q)||q<=0)return keep;keep*=q}
    return keep;
  },
  // Ratio of mean observed 2025 rookie points per recorded week to round one,
  // pooled over published postdraft transfer cohorts. Transfer-weighted, not
  // independent rookies; mixed scoring and coverage. Modest sensitivity only.
  researchDraftRoundQuality(round,season) {
    const prior=Math.pow(.57,round-1);
    const observed=[null,1,.605,.425,.387][round];
    return Number(season)>=2026&&Number.isFinite(observed)? .75*prior+.25*observed:prior;
  },
  // Size of transaction versus each manager's own known market resources.
  // An incomplete priced inventory is used only as a conservative lower bound.
  tradeMateriality(before,received,given) {
    const assets=Array.isArray(before?.plist)&&Array.isArray(before?.picks)?[...before.plist,...before.picks]:null;
    if(!assets?.length||!Array.isArray(received)||!received.length||!Array.isArray(given)||!given.length)return null;
    const valid=a=>Number.isFinite(a?.value)&&a.value>0;
    if(![...received,...given].every(valid))return null;
    const known=assets.filter(valid),coverage=known.length/assets.length;
    if(coverage<.75||assets.some(a=>Number.isFinite(a?.value)&&a.value<0))return null;
    const sum=list=>list.reduce((n,a)=>n+a.value,0);
    const total=sum(known),incoming=sum(received),outgoing=sum(given);
    if(!(total>0))return null;
    // Known nonnegative values give a lower bound on resources, so the
    // calculated share is an upper bound when some assets lack prices.
    return {rosterValue:total,packageSharePct:100*(incoming+outgoing)/(2*total),netRawValueSharePct:100*(incoming-outgoing)/total,coverage,upperBound:coverage<1,basis:'raw player and pick inventory; not VBA'};
  },
  draftOpportunity(a,season) {
    const round=Number(a.round),wait=Number(a.season)-Number(season);
    const tier=a.historicalPickSlot?.tier||((a.historicalEvidence||a.historicalPickSlot)?null:a.ktcTier||a.tier);
    const tierFactor={early:1.15,mid:1,late:.85}[tier]??1;
    const valid=Number.isInteger(round)&&round>0&&Number.isInteger(Number(season))&&Number(season)>0&&Number.isInteger(wait)&&wait>=0;
    const partial=!valid||!['early','mid','late'].includes(tier)||a.historicalPickSlot?.basis==='midpoint estimate';
    // Inventory strength is independent of the manager's window or time discount.
    // The round/tier factors are provisional opportunity units, not player PPG.
    const resourceQuality=valid?Vault.researchDraftRoundQuality(round,a.historicalEvidence||a.historicalPickSlot?null:season)*tierFactor:null;
    const quality=resourceQuality===null?0:resourceQuality*Math.pow(.85,wait);
    return {quality,resourceQuality,partial};
  },
  // Shared asset priority for grading AND discovery. Continuous production and
  // positional longevity replace a binary "young/proven" bucket.
  strategicAssetPriority(profile,a,season) {
    if(a.type==='pick'){
      const p=Vault.draftOpportunity(a,season);
      const hasWindow=Number.isInteger(profile.windowStart)&&Number.isInteger(profile.windowEnd)&&profile.windowEnd>=profile.windowStart;
      const year=Number(a.season);
      // Earlier picks can build the core; picks after the stated window have
      // weaker direct timing fit. They still remain roster resources.
      const inWindow=hasWindow&&year>=profile.windowStart&&year<=profile.windowEnd&&
        (!Array.isArray(profile.competitiveYears)||profile.competitiveYears.includes(year));
      const timing=hasWindow&&year>profile.windowEnd?.35:inWindow?1.15:1;
      // Owning draft capital never has negative utility merely because a team is win-now.
      return {fit:Math.max(.05,profile.picks)*p.quality*timing,partial:p.partial};
    }
    const band=VAULT_CONFIG.ARCH_AGE_BANDS[a.pos];
    if(!band||!(Number.isFinite(a.age)&&a.age>=18&&a.age<=50))return {fit:0,partial:true};
    const reference={QB:24,RB:18,WR:18,TE:14}[a.pos]||18;
    const knownProduction=a.projected!==false&&Number.isFinite(a.ppg)&&a.ppg>=0;
    const quality=knownProduction?Math.min(1.5,a.ppg/reference):0;
    const availability=Number.isFinite(a.availability)?Math.max(0,Math.min(1,a.availability)):null;
    // Positional career horizon, not the "veteran" demographic label.
    // A prime franchise QB remains a useful rebuild asset even during IR.
    // Individual market value is a bounded talent/option proxy, not the
    // package price edge. It cannot guarantee recovery or future production.
    const cliff={QB:34,RB:27,WR:29,TE:30}[a.pos]||band.veteran+2;
    const ageFit=1/(1+Math.exp((a.age-cliff)/2.5));
    const marketTalent=Number.isFinite(a.value)&&a.value>0?Math.min(1.25,a.value/VAULT_CONFIG.VBA_REFERENCE):0;
    const longQuality=Math.max(quality,.85*marketTalent);
    const now=profile.out?0:(availability??0);
    const youth=(profile.young+.12)*ageFit*(.2+.8*longQuality);
    const veteran=Math.max(0,profile.veteran)*(1-ageFit)*quality*now;
    const immediate=profile.out?0:.2*profile.current*quality*now;
    return {fit:youth+veteran+immediate,partial:!knownProduction||(!profile.out&&availability===null)};
  },
  // Net strategic utility of ALL assets, rather than a weighted mean of each
  // package. Two similarly timed assets need not equal one; same raw prices
  // do not imply same role, production, longevity or draft opportunity.
  // No market price is added again; price remains a separate VBA calculation.
  strategicAssetFit(profile,received,given,season) {
    const valid=x=>Array.isArray(x)&&x.length&&x.every(a=>Number.isFinite(a.value)&&a.value>0);
    if(!profile||!valid(received)||!valid(given))return null;
    let partial=false;
    const total=list=>list.reduce((sum,a)=>{const p=Vault.strategicAssetPriority(profile,a,season);partial=partial||p.partial;return sum+p.fit;},0);
    const incoming=total(received),outgoing=total(given);
    const scale=8/Math.sqrt(Math.max(received.length,given.length));
    return {credit:Math.max(-10,Math.min(10,scale*(incoming-outgoing))),incoming,outgoing,partial};
  },
  // Roster usefulness is marginal, measured on the actual before/after roster.
  // Role units are dimensionless policy proxies, never projected fantasy points.
  // No age decay or draft-year discount here: those belong to Timeline.
  rosterUsefulness(profile,before,after,slots,received,given,season,beforePicks=null,afterPicks=null) {
    if(!profile||!Array.isArray(before)||!Array.isArray(after)||!slots?.length||!Array.isArray(received)||!Array.isArray(given))return null;
    const finite=Number.isFinite,allowed=new Set(slots.flatMap(s=>Vault.slotAllows(s)));
    const refs={QB:24,RB:18,WR:18,TE:14};
    let partial=false,marketProxy=false,invalidPick=false;
    const quality=p=>{
      const ref=refs[p.pos]||15;
      const known=finite(p.ppg)&&p.known!==false&&p.projected!==false;
      const production=known?Math.max(0,Math.min(1.6,p.ppg/ref)):0;
      const priced=finite(p.value)&&p.value>0;
      if(!known)partial=true;
      // Individual talent/option proxy, not package price or a future forecast.
      if(priced)marketProxy=true;
      return Math.max(.35*production,priced?Math.min(1.6,Math.sqrt(p.value/VAULT_CONFIG.VBA_REFERENCE)):production);
    };
    const core=list=>{
      const players=list.filter(p=>allowed.has(p.pos));
      const lineup=Vault.bestSlotAssignment(players,slots,quality);
      const starters=new Set(lineup.starters.filter(p=>p.id!=null).map(p=>String(p.id)));
      const groups={};
      for(const p of players)if(!starters.has(String(p.id)))(groups[p.pos]??=[]).push(quality(p));
      const reserve=Object.values(groups).reduce((n,g)=>n+g.sort((a,b)=>b-a).reduce((v,x,i)=>v+.32*x*Math.pow(.55,i),0),0);
      return lineup.total+reserve;
    };
    const bCore=core(before),aCore=core(after);
    const weights=profile.out||profile.mode==='rebuild'?{production:.10,core:.65,picks:1}:profile.mode==='contend'?{production:1,core:.25,picks:.25}:{production:.55,core:.55,picks:.60};
    if(profile.mode==='contend'&&!profile.out&&['Win-Now','Going For It'].includes(profile.arch)){weights.production=1.15;weights.core=.15;weights.picks=.15;}
    if(profile.mode==='rebuild'&&profile.arch==='Teardown'){weights.production=.05;weights.core=.55;weights.picks=1.15;}
    const sumPicks=list=>list.reduce((n,p)=>{
      const q=Vault.draftOpportunity(p,season);
      if(q.partial)partial=true;
      if(q.resourceQuality===null)invalidPick=true;
      return q.resourceQuality===null?n:n+q.resourceQuality;
    },0);
    const pickTrade=[...received,...given].some(p=>p.type==='pick');
    const fullInventory=Array.isArray(beforePicks)&&Array.isArray(afterPicks);
    const cap=Math.max(2,slots.length*.5);
    const saturate=n=>cap*Math.log1p(Math.max(0,n)/cap);
    let pickDelta=0;
    if(pickTrade){
      const net=sumPicks(received.filter(p=>p.type==='pick'))-sumPicks(given.filter(p=>p.type==='pick'));
      if(fullInventory)pickDelta=saturate(sumPicks(afterPicks))-saturate(sumPicks(beforePicks));
      else{pickDelta=net*.65;partial=true;}
    }
    if(!marketProxy)partial=true;
    return {coreDelta:aCore-bCore,pickDelta:invalidPick?null:pickDelta,weights,slots:slots.length,partial,fullInventory,marketProxy,basis:marketProxy?'legal-slot talent and reserve proxy':'production-only talent proxy'};
  },
  // Whole-roster production: every nonstarter with known production contributes.
  // Diminishing positional reserve weights prevent bench hoarding from becoming
  // more valuable than starters. This complements one-starter-loss insurance.
  reserveProduction(roster,lineup,scoreOf=p=>p.ppg,slots=null) {
    const eligible=slots?new Set(slots.flatMap(s=>Vault.slotAllows(s))):null;
    const starters=new Set(lineup.starters.filter(p=>p.id!=null).map(p=>String(p.id)));
    const groups=new Map();let partial=false;
    for(const p of roster){
      if(eligible&&!eligible.has(p.pos))continue;
      if(p.known===false||p.projected===false){partial=true;continue;}
      if(starters.has(String(p.id)))continue;
      const v=scoreOf(p);
      if(!Number.isFinite(v)||p.known===false){partial=true;continue;}
      if(v<=0)continue;
      if(!groups.has(p.pos))groups.set(p.pos,[]);
      groups.get(p.pos).push(v);
    }
    const total=[...groups.values()].reduce((n,g)=>n+g.sort((a,b)=>b-a).reduce((s,x,i)=>s+.12*x*Math.pow(.65,i),0),0);
    return {total,partial};
  },
  // A reserve who starts during a bye cannot also earn bench credit that week.
  weeklyReserves(roster,slots,weeks=Vault._lineupWeeks) {
    const weekly=weeks.length&&roster.some(p=>p.avail);
    const periods=weekly?weeks:[0];
    let total=0,partial=false;
    periods.forEach((week,i)=>{
      const score=p=>weekly?(Vault.weekPpgs(p,weeks)[i]??0):p.ppg;
      const r=Vault.reserveProduction(roster,Vault.bestSlotAssignment(roster,slots,score),score,slots);
      total+=r.total;partial=partial||r.partial;
    });
    return {total:total/periods.length,partial};
  },
  // Identical arithmetic in dated replay and live offers. The caller supplies
  // its own as-of scores so replay never reads a later projection or age curve.
  productionBreakdown(roster,slots,score=p=>p.ppg) {
    const solve=pool=>Vault.bestSlotAssignment(pool,slots,score);
    const lineup=solve(roster),reserve=Vault.reserveProduction(roster,lineup,score,slots);
    const loss=Vault.forecastDepthLoss(roster,lineup,solve);
    return {starters:lineup.total,loss,reserve:reserve.total,partial:reserve.partial};
  },
  productionChange(before,after) {
    const starters=after.starters-before.starters;
    const cover=before.loss-after.loss,reserve=after.reserve-before.reserve;
    return {starters,cover,reserve,total:starters+.25*cover+reserve,partial:before.partial||after.partial};
  },
  // Draft resources are owned today but are not current player production.
  // A small separately disclosed roster-building credit (not market price).
  rosterResourceFit(received,given,season) {
    if(!Array.isArray(received)||!Array.isArray(given))return null;
    let partial=false,unknown=false;
    const total=list=>list.filter(a=>a.type==='pick').reduce((sum,a)=>{const p=Vault.draftOpportunity(a,season);partial=partial||p.partial;if(p.resourceQuality===null){unknown=true;return sum;}return sum+p.resourceQuality;},0);
    const incoming=total(received),outgoing=total(given),delta=unknown?null:incoming-outgoing;
    return {credit:delta===null?null:Math.max(-5,Math.min(5,2*delta)),delta,incoming:unknown?null:incoming,outgoing:unknown?null:outgoing,partial};
  },
  // Depth insurance: loss of optimal lineup if one starter becomes unavailable.
  forecastDepthLoss(roster,lineup,forecast) {
    const starters=lineup.starters.filter(p=>p.id!=null);
    return starters.length?starters.reduce((sum,p)=>sum+Math.max(0,lineup.total-forecast(roster.filter(x=>String(x.id)!==String(p.id))).total),0)/starters.length:0;
  },
  teamMode(t) { return Vault.strategicProfile(t).mode; },
  MODE_LABEL: { contend: 'Contending', rebuild: 'Rebuilding', flexible: 'Flexible timeline' },

  /* Whether the SPECIFIC assets moving fit a team's timeline — on-plan for a rebuild
     is younger + more picks; on-plan for a contender is picks spent to get younger or
     no worse. This is the subset of trade.html's analyzeSide() that's computable from
     just the moved assets, with no "before/after roster" reconstruction: age direction
     and pick-capital direction, not the optimal-lineup PPG shift (which needs a full
     roster simulation Trade Grades can't do for a trade that already happened). */
  timelineFitNotes(team, incoming, outgoing) {
    const mode = Vault.teamMode(team);
    const weightedAge = list => {
      const p = list.filter(a => a.type === 'player' && a.age > 0 && a.value > 0);
      const sum = p.reduce((s, a) => s + a.value, 0);
      return sum ? p.reduce((s, a) => s + a.value * a.age, 0) / sum : null;
    };
    const ageIn = weightedAge(incoming), ageOut = weightedAge(outgoing);
    const dAge = (ageIn != null && ageOut != null) ? ageIn - ageOut : 0;
    const picksValue = list => list.filter(a => a.type === 'pick').reduce((s, a) => s + a.value, 0);
    const dPicks = picksValue(incoming) - picksValue(outgoing);

    const notes = [];
    let fit = 0;
    if (mode === 'rebuild') {
      if (dAge > 0.4) { notes.push({ tone: 'bad', text: `Gets ${dAge.toFixed(1)} yrs older while rebuilding — wrong direction for the timeline.` }); fit -= 2; }
      else if (dAge < -0.4) { notes.push({ tone: 'good', text: `Gets ${Math.abs(dAge).toFixed(1)} yrs younger — on-plan for a rebuild.` }); fit += 1; }
      if (dPicks < -1500) { notes.push({ tone: 'bad', text: `Trades away ${Math.round(Math.abs(dPicks)).toLocaleString()} in draft capital — contradicts a rebuild.` }); fit -= 2; }
      else if (dPicks > 1500) { notes.push({ tone: 'good', text: `Adds ${Math.round(dPicks).toLocaleString()} in draft capital — on-plan for a rebuild.` }); fit += 2; }
    } else if (mode === 'contend') {
      if (dAge > 1.5) notes.push({ tone: 'neutral', text: `Adds ${dAge.toFixed(1)} yrs of age — tolerable for a win-now roster, but watch the cliff.` });
      else if (dAge < -0.4) { notes.push({ tone: 'good', text: `Gets younger without giving up contention.` }); fit += 1; }
      if (dPicks < -1500) { notes.push({ tone: 'good', text: `Spends ${Math.round(Math.abs(dPicks)).toLocaleString()} in future picks to win now — the right move for a contender if those picks weren't needed.` }); fit += 1; }
      else if (dPicks > 1500) notes.push({ tone: 'neutral', text: `Banks ${Math.round(dPicks).toLocaleString()} in picks — fine, but a contender should usually prioritize immediate roster strength.` });
    } else {
      if (Math.abs(dPicks) > 1500) notes.push({ tone: 'neutral', text: `${dPicks > 0 ? 'Adds' : 'Spends'} ${Math.round(Math.abs(dPicks)).toLocaleString()} in draft capital.` });
      if (Math.abs(dAge) > 0.5) notes.push({ tone: 'neutral', text: `${dAge > 0 ? 'Gets older' : 'Gets younger'} by ${Math.abs(dAge).toFixed(1)} yrs.` });
    }
    return { mode, dAge, dPicks, fit, notes };
  },

  /* Mode-aware read on an optimal-starting-lineup PPG swing (dOpt = after.opt -
     before.opt from a real or reconstructed before/after roster pair). Shared by
     trade.html's analyzeSide (live before/after) and Trade Grades (reconstructs
     before/after via Vault.simulateTrade run in reverse on a historical trade) so
     both use the exact same current-lineup-strength read. */
  optShiftNote(mode, dOpt) {
    if (mode === 'rebuild') {
      if (dOpt > 5) return { tone: 'neutral', text: `Raises optimal PPG by ${dOpt.toFixed(1)}, but current-season points aren't the priority right now.`, fit: 0 };
      return null;
    }
    if (mode === 'contend') {
      if (dOpt > 3) return { tone: 'good', text: `Adds ${dOpt.toFixed(1)} lineup points a week — a real scoring upgrade right now.`, fit: 2 };
      if (dOpt < -3) return { tone: 'bad', text: `Drops optimal PPG by ${Math.abs(dOpt).toFixed(1)} — hurts scoring while you're trying to win.`, fit: -2 };
      return null;
    }
    if (dOpt > 3) return { tone: 'good', text: `Adds ${dOpt.toFixed(1)} lineup points a week.`, fit: 1 };
    if (dOpt < -3) return { tone: 'bad', text: `Costs ${Math.abs(dOpt).toFixed(1)} lineup points a week.`, fit: -1 };
    return null;
  },

  /* Same idea as optShiftNote, but for the optimal lineup's total VORP (see
     computeReplacementLevels) instead of raw PPG — catches what a raw-PPG swing
     can miss: a trade can raise Opt PPG while actually making the roster's real,
     scarcity-adjusted edge WORSE (e.g. adding a mediocre Superflex QB2 boosts raw
     points but barely moves VORP, since replacement-level QB is already close
     behind), or the reverse (a modest PPG bump at a genuinely scarce position is
     a bigger real gain than the raw number suggests). Thresholds are in VORP
     points, not PPG points, so they aren't directly comparable to optShiftNote's
     — calibrated against the same rough "worth mentioning" bar (a few points of
     real per-game edge), not derived from it. */
  vorpShiftNote(mode, dVorp) {
    if (!Number.isFinite(dVorp)) return null;
    if (mode === 'rebuild') {
      if (dVorp > 5) return { tone: 'neutral', text: `Raises the roster's real scarcity-adjusted edge by ${dVorp.toFixed(1)} VORP, but that's a this-year signal, not the priority for a rebuild.`, fit: 0 };
      return null;
    }
    if (mode === 'contend') {
      if (dVorp > 3) return { tone: 'good', text: `Adds ${dVorp.toFixed(1)} in real VORP — a genuine scarcity-adjusted upgrade, not just more raw points.`, fit: 2 };
      if (dVorp < -3) return { tone: 'bad', text: `Costs ${Math.abs(dVorp).toFixed(1)} in real VORP — a genuine scarcity-adjusted downgrade even if the raw PPG swing looks smaller.`, fit: -2 };
      return null;
    }
    if (dVorp > 3) return { tone: 'good', text: `Adds ${dVorp.toFixed(1)} in real, scarcity-adjusted VORP.`, fit: 1 };
    if (dVorp < -3) return { tone: 'bad', text: `Costs ${Math.abs(dVorp).toFixed(1)} in real, scarcity-adjusted VORP.`, fit: -1 };
    return null;
  },

  /* ---------- Depth: what missed games cost a lineup ----------
     Every starter misses games (a bye, plus injuries and rest), so depth is what
     fills in. For each starter in a team's best lineup: take them out, refill the
     lineup from the bench using the league's real slots (flex and superflex
     included, so a spare WR really does cover an RB bye when a flex can take
     him), and see how many points the lineup drops. Times the games a starter
     typically misses, summed: the season's missed-game cost. Scarcity comes out
     of each roster and league on its own (a 6-WR lineup with 7 WRs has little
     cover; a superflex QB's bye costs whatever the next-best superflex option
     scores). Kept high on purpose (VAULT_CONFIG.DEPTH_MISSED_GAMES), since depth
     is easy to undervalue. In season the bye comes off that count: byes and known
     injuries are already in the week-by-week lineup (Vault.seasonLineupDetail). */
  _missedCache: new WeakMap(),
  // Who can cover for a starter. In season: anyone projected to play at least
  // half the weeks left (a player back from IR in week 8 counts, one out for
  // the season doesn't). Otherwise: everyone not on injured reserve (taxi
  // players can be promoted, so they count).
  depthPool(team) {
    const plist = team.plist || [];
    return Vault._lineupWeeks.length && plist.some(p => p.avail) ? Vault.typicalPool(plist) : plist.filter(p => !team.reserveIds?.has?.(p.id));
  },
  depthMissedGames(team) {
    const weekly = Vault._lineupWeeks.length && (team.plist || []).some(p => p.avail);
    return VAULT_CONFIG.DEPTH_MISSED_GAMES - (weekly ? VAULT_CONFIG.DEPTH_BYE_WEEKS : 0);
  },
  missedGameCost(team, slots) {
    const weeks = Vault._lineupWeeks || [];
    const reserves = team.reserveIds;
    const slotList = Array.isArray(slots) ? slots : null;
    const rawPlist = team.plist || [];
    const hit = Vault._missedCache.get(team);
    let hitOk = !!hit;
    if (hitOk) {
      if (slotList) {
        if (hit.slotCount !== slotList.length) hitOk = false;
        else for (let i = 0; i < slotList.length; i++) if (hit.slots[i] !== slotList[i]) { hitOk = false; break; }
      } else if (hit.slotCount !== -1 || hit.slotsRaw !== String(slots ?? '')) hitOk = false;
    }
    if (hitOk) {
      if (hit.weeks.length !== weeks.length) hitOk = false;
      else for (let i = 0; i < weeks.length; i++) if (hit.weeks[i] !== weeks[i]) { hitOk = false; break; }
    }
    if (hitOk) {
      if (hit.roster.length !== rawPlist.length) hitOk = false;
      else for (let i = 0; i < rawPlist.length; i++) {
        const p = rawPlist[i], s = hit.roster[i];
        if (p !== s.ref) { hitOk = false; break; }
        if (!p) continue;
        if (p.name !== s.name || p.pos !== s.pos || p.ppg !== s.ppg || (p.projected === false) !== s.projFalse || p.avail !== s.avail) { hitOk = false; break; }
        const wp = p.wp;
        if (Array.isArray(wp)) {
          if (!Array.isArray(s.wp) || s.wp.length !== wp.length) { hitOk = false; break; }
          for (let k = 0; k < wp.length; k++) if (s.wp[k] !== wp[k]) { hitOk = false; break; }
          if (!hitOk) break;
        } else if (wp !== s.wp) { hitOk = false; break; }
        const reserve = !!(reserves && typeof reserves.has === 'function' && reserves.has(p.id));
        if (reserve !== s.reserve) { hitOk = false; break; }
      }
    }
    if (hitOk) return hit.out;
    const plist = Vault.depthPool(team), games = Vault.depthMissedGames(team);
    const base = Vault.optimalLineupDetail(plist, slots);
    // Greedy refill can consume a restricted starter in an earlier flex slot.
    const totalWithout=id=>Vault.bestSlotAssignment(plist.filter(p=>String(p.id)!==String(id)),slots).total;
    let perSeason = 0, hardest = null;
    const drops = new Map(); // each starter's cost when out, for depthShift's note
    base.starters.filter(s => s.id).forEach(s => {
      const drop = Math.max(0,base.total - totalWithout(s.id));
      perSeason += drop * games;
      if (!hardest || drop > hardest.drop) hardest = { name: s.name, pos: s.pos, drop };
      drops.set(s.id, { name: s.name, pos: s.pos, drop });
    });
    const out = { perSeason, hardest, drops };
    Vault._missedCache.set(team, {
      slots: slotList ? slotList.slice() : null, slotCount: slotList ? slotList.length : -1, slotsRaw: slotList ? null : String(slots ?? ''),
      weeks: weeks.slice(),
      roster: rawPlist.map(p => {
        if (!p) return { ref: p };
        const wp = p.wp;
        return { ref: p, name: p.name, pos: p.pos, ppg: p.ppg, projFalse: p.projected === false, avail: p.avail, wp: Array.isArray(wp) ? wp.slice() : wp, reserve: !!(reserves && typeof reserves.has === 'function' && reserves.has(p.id)) };
      }),
      out
    });
    return out;
  },
  // A trade's change in depth, in points per week (negative = bye and injury
  // weeks cost the lineup more), plus a timeline-weighted note and fit on the same
  // scale as optShiftNote: contenders count it fully, flexible teams 60%,
  // rebuilders 30% (they aren't playing for this season's lineup).
  depthShift(mode, beforeTeam, afterTeam, slots) {
    const b = Vault.missedGameCost(beforeTeam, slots), a = Vault.missedGameCost(afterTeam, slots);
    const perWeek = (b.perSeason - a.perSeason) / VAULT_CONFIG.DEPTH_SEASON_WEEKS;
    const weight = mode === 'contend' ? 1 : mode === 'rebuild' ? 0.3 : 0.6;
    const fit = Math.max(-3, Math.min(3, perWeek * weight * VAULT_CONFIG.DEPTH_FIT_WEIGHT));
    // The one depth rule the grade and Trade Coach share: a trade that costs more
    // depth than it adds to the healthy lineup (depth at DEPTH_FIT_WEIGHT) can't
    // count as a strong fit for that team, and the coach never suggests it.
    // Rebuilders are exempt; trades that don't cost depth are unaffected.
    const dOpt = (afterTeam.opt || 0) - (beforeTeam.opt || 0);
    const veto = mode !== 'rebuild' && perWeek < -0.25 && dOpt + perWeek * VAULT_CONFIG.DEPTH_FIT_WEIGHT < 0;
    let note = null;
    if (Math.abs(perWeek) >= 0.5 || veto) {
      // The starter whose cover the trade made worse (not just the hardest to
      // cover on the roster, which can have nothing to do with the trade).
      let worse = null;
      (a.drops || new Map()).forEach((d, id) => { const was = b.drops?.get(id)?.drop; if (was != null && d.drop - was > 0.3 && (!worse || d.drop - was > worse.d)) worse = { ...d, was, d: d.drop - was }; });
      const hard = worse && perWeek < 0 ? ` ${Vault.escapeHtml(worse.name)} (${worse.pos}) gets harder to cover: ${worse.drop.toFixed(1)} points when he's out, was ${worse.was.toFixed(1)}.` : '';
      const capped = veto ? ' It costs more depth than it adds to the lineup, so it can\'t count as a strong fit.' : '';
      note = perWeek < 0
        ? { tone: mode === 'rebuild' ? 'neutral' : 'bad', text: `Thinner depth: bye and injury weeks would cost the lineup about ${Math.abs(perWeek).toFixed(1)} more points a week.${hard}${capped}` }
        : { tone: mode === 'rebuild' ? 'neutral' : 'good', text: `Better depth: bye and injury weeks would cost the lineup about ${perWeek.toFixed(1)} fewer points a week.` };
    }
    return { perWeek, fit, note, veto };
  },
  // A side's combined fit, held just under the "strong fit" bar when the depth
  // rule applies (see depthShift): the trade can still be Fair, not Good/Great.
  capFitForDepth(fit, depth) {
    return depth && depth.veto ? Math.min(fit, VAULT_CONFIG.GOOD_FIT_THRESHOLD - 0.01) : fit;
  },

  /* Position-aware young/prime/veteran read on a single PLAYER — 'young' (a rebuild
     target), 'veteran' (a contend target), or null for prime-years players, who are
     good for either timeline and so get no archetype adjustment. Unknown/missing age
     also returns null rather than guessing. Picks aren't handled here — the caller
     classifies them as 'young' directly, since age doesn't apply. */
  assetTimelineClass(a) {
    if (!(a.age > 0)) return null;
    const band = VAULT_CONFIG.ARCH_AGE_BANDS[a.pos] || VAULT_CONFIG.ARCH_AGE_BAND_DEFAULT;
    if (a.age <= band.young) return 'young';
    if (a.age >= band.veteran) return 'veteran';
    return null;
  },

  /* Turns a short one-line headline/verdict plus a pile of already-well-formed bullet
     notes into a 2-3 sentence prose synopsis, so a reader gets the gist without
     parsing every bullet — the lead line, then the single most relevant downside and
     upside (the first bad/good note in the array; every caller already orders notes
     most-specific-signal-first, so "first" is a reasonable stand-in for "most
     relevant" without needing a separate weight on each one). Reuses the notes'
     existing text verbatim rather than re-synthesizing new prose from their pieces,
     so the synopsis can never say something the bullets below it don't already back
     up. The full bullet list still renders separately for anyone who wants every
     reason, not just the headline two. */
  buildSynopsis(leadText, notes) {
    const meaningful = notes.filter(n => !n.isArchetype && n.tone !== 'neutral');
    const bad = meaningful.find(n => n.tone === 'bad');
    const good = meaningful.find(n => n.tone === 'good');
    const trimmed = (leadText || '').trim();
    const lead = trimmed ? (/[.!?]$/.test(trimmed) ? trimmed : trimmed + '.') : '';
    return [lead, bad && bad.text, good && good.text].filter(Boolean).join(' ');
  },

  /* A player already producing like a proven starter, regardless of age — the Jahmyr
     Gibbs case: young, but already an elite every-week producer, not a "developmental"
     asset a contender should have to wait on. Reuses VBA_REFERENCE (5500) as the bar,
     since that's already the point where VBA itself starts treating a player as
     plus-starter-caliber rather than discounting them — not a new arbitrary number. */
  isProvenProducer(a) {
    return a.type === 'player' && a.ppg > 0 && a.value >= VAULT_CONFIG.VBA_REFERENCE;
  },

  /* Does the specific asset moving fit the team's own timeline (rebuild/contend/
     flexible, from teamMode) — a rebuilder should see a pick or a young player as
     worth MORE than sticker price (exactly what they're stockpiling for) and a proven
     veteran as worth LESS, on paper value fairness aside; a contender gets the
     opposite read. Age band decides this for a rebuilder regardless of current
     production — a rebuild wants the years whether the player has broken out yet or
     not. A contender's read also checks production: an already-elite young producer
     (isProvenProducer — the Jahmyr Gibbs case, see that comment) is treated exactly
     like a proven veteran, fit-wise — he wins games right now just as much as a
     veteran does, so a contender gets full credit for landing one and pays the full
     cost for losing one, not just a pass from being penalized. A young player who
     ISN'T yet proven still gets no signal either way — not a misfit for being
     unproven, but no credit for upside that hasn't shown up yet. Flexible teams, and
     any PLAYER in their position's prime years with no production override
     (assetTimelineClass returns null), get no adjustment either way. Scales with the
     asset's own value (via the same raw-display/adjusted-scoring split as
     positionalFitNotes) rather than a flat bonus regardless of size. */
  archetypeFitNotes(team, incoming, outgoing) {
    const mode = Vault.teamMode(team);
    const notes = [];
    if (mode === 'flexible') return { archFit: 0, notes };
    let dollarSwing = 0;

    const kindOf = (a, cls) => {
      if (a.type === 'pick') return 'a future pick';
      if (cls === 'young' && Vault.isProvenProducer(a)) return 'an already-elite young producer';
      return cls === 'young' ? `a ${a.age}-year-old` : 'a proven veteran';
    };
    const planWord = mode === 'rebuild' ? 'rebuild' : 'win-now push';

    // Returns null (no archetype read at all) or a {fitsMode, cls} verdict for one asset.
    const evaluate = a => {
      if (a.type === 'pick') return { fitsMode: mode === 'rebuild', cls: 'young' };
      const cls = Vault.assetTimelineClass(a);
      if (cls == null) return null; // prime-years player — good for either timeline
      if (mode === 'rebuild') return { fitsMode: cls === 'young', cls };
      // A win-now read is about this season: a player projected to miss most of
      // the weeks left (Jaxson Dart, out for the season) gives a contender
      // nothing now, young star or veteran, so no signal either way.
      if (Vault.availShare({ ...(Vault._availById.get(String(a.id)) || {}), ...a }) < 0.5) return null;
      // contend: an already-elite young producer fits a win-now plan the same way a
      // veteran does (see module comment); a young player who hasn't proven it yet
      // gets no signal either way.
      if (cls === 'young') return Vault.isProvenProducer(a) ? { fitsMode: true, cls } : null;
      return { fitsMode: cls === 'veteran', cls };
    };

    const scan = (list, isIncoming) => {
      list.forEach(a => {
        if (!(a.value > 0)) return;
        const verdict = evaluate(a);
        if (!verdict) return;
        const { fitsMode, cls } = verdict;
        const mult = fitsMode ? VAULT_CONFIG.ARCH_FIT_MULTIPLIER : VAULT_CONFIG.ARCH_MISFIT_MULTIPLIER;
        const delta = Vault.adjustedValue(a.value) * mult - Vault.adjustedValue(a.value);
        if (Math.abs(delta) < 1) return;

        // assetId/isIncoming/mult/rawValue/assetName/kindOfLabel/planWord below aren't
        // used by this note's own text — they let Vault.mergeAssetNotes recognize when
        // this note and a positionalFitNotes note are about the exact same asset, so
        // the two competing "worth closer to X" figures can be reconciled into one
        // instead of showing both side by side.
        const noteExtra = { assetId: a.id, isIncoming, mult, rawValue: a.value, assetName: a.name, kindOfLabel: kindOf(a, cls), planWord, pos: a.pos, fitsMode };
        if (isIncoming) {
          dollarSwing += delta;
          notes.push(fitsMode
            ? { tone: 'good', text: `${a.name} is ${kindOf(a, cls)}, exactly what a ${planWord} wants.`, ...noteExtra }
            : { tone: 'bad', text: `${a.name} is ${kindOf(a, cls)}, which doesn't fit a ${planWord}.`, ...noteExtra });
        } else {
          dollarSwing -= delta;
          notes.push(!fitsMode
            ? { tone: 'good', text: `Deals away ${a.name} (${kindOf(a, cls)}), who didn't fit the ${planWord} anyway.`, ...noteExtra }
            : { tone: 'bad', text: `Gives up ${a.name}, ${kindOf(a, cls)} who fit the ${planWord}.`, ...noteExtra });
        }
      });
    };
    scan(incoming, true);
    scan(outgoing, false);

    // A like-for-like swap (gets and gives the same kind of player at the same
    // position, both fitting the plan or both not) says nothing: "gets a proven
    // veteran" next to "gives up a proven veteran" just cancels, so neither shows.
    // The fit score keeps both (they offset there too).
    const shown = notes.filter((n, i) => !notes.some((m, j) => j !== i && m.isIncoming !== n.isIncoming && m.pos && m.pos === n.pos && m.kindOfLabel === n.kindOfLabel && m.fitsMode === n.fitsMode));
    const archFit = team.total ? Math.max(-3, Math.min(3, dollarSwing / team.total * 120)) : 0;
    return { archFit, notes: shown };
  },

  /* archetypeFitNotes and positionalFitNotes each independently decide whether a
     moving asset is worth more or less than sticker price — one from timeline fit,
     one from positional need — and when both fire on the SAME single asset, showing
     both verbatim reads as two competing price tags for the same player with no
     explanation of how they relate (e.g. "worth closer to 5,501" right next to
     "worth closer to 7,443" for the identical player). Collapses that pair into one
     note with one reconciled number (both multipliers stacked on the same raw
     value, the basis both already use for display). Only merges when the positional
     note covers exactly one asset — a multi-asset group's figure isn't about any one
     of them, so there's nothing single to reconcile it with. Everything else passes
     through untouched. */
  mergeAssetNotes(archNotes, posNotes) {
    const usedArch = new Set(), usedPos = new Set();
    const merged = [];
    posNotes.forEach((pn, pi) => {
      if (pn.assetIds.length !== 1 || pn.assetIds[0] == null) return;
      const ai = archNotes.findIndex((an, i) => !usedArch.has(i) && an.assetId === pn.assetIds[0] && an.isIncoming === pn.isIncoming);
      if (ai === -1) return;
      const an = archNotes[ai];
      usedArch.add(ai); usedPos.add(pi);

      const combinedMult = pn.needMult * an.mult;
      const connector = pn.tone === an.tone ? 'and' : 'but';

      const needClause = pn.isIncoming
        ? (pn.tone === 'good' ? `fills a genuine ${pn.pos} need` : `piles onto an already-deep ${pn.pos} room`)
        : (pn.tone === 'good' ? `deals from ${pn.pos} surplus` : `leaves this team thin at ${pn.pos}`);
      const archClause = an.isIncoming
        ? (an.tone === 'good' ? `is exactly what a ${an.planWord} wants` : `doesn't fit a ${an.planWord}`)
        : (an.tone === 'bad' ? `works against the ${an.planWord}` : `costs the ${an.planWord} nothing`);

      const text = pn.isIncoming
        ? `${an.assetName} ${needClause} ${connector} ${archClause}.`
        : `Giving up ${an.assetName} (${an.kindOfLabel}) ${needClause} ${connector} ${archClause}.`;

      // Incoming: a combined value ABOVE sticker is good (you got more than the price
      // tag says). Outgoing: a combined value above sticker is bad (it cost you more
      // to give up than the price tag says) — same direction both source notes
      // already used individually, just applied to the one merged figure.
      const tone = pn.isIncoming === (combinedMult >= 1) ? 'good' : 'bad';
      merged.push({ tone, text, pos: pn.pos, absDelta: Math.abs(an.rawValue * combinedMult - an.rawValue), phrase: pn.phrase });
    });
    const restArch = archNotes.filter((_, i) => !usedArch.has(i));
    const restPos = posNotes.filter((_, i) => !usedPos.has(i));
    return [...merged, ...restArch, ...restPos];
  },

  /* Picks the single biggest storyline for one side of a trade — the positional
     theme with the largest dollar weight if there is one, otherwise an age or
     pick-capital direction. Wording is tone-neutral ("added RB depth" rather than
     "piled onto a surplus") but the returned `tone` still travels with it, since
     tradeHighlight needs to know whether this theme agrees or clashes with that
     side's value outcome to pick "and" vs. "but" — the colored bullets below carry
     the full judgment either way. Returns null if nothing here is notable enough to
     name (small moves, or a flexible-timeline team with no signal either way). */
  sideTheme(posResult, dAge, dPicks, mode) {
    if (posResult && posResult.notes.length) {
      // A position the team both sends and gets (a WR for a WR) didn't get deeper or
      // thinner in any way worth a headline: "trimmed WR depth" read wrong there.
      const both = new Set(posResult.swapPos || []);
      const top = posResult.notes.filter(n => !both.has(n.pos)).sort((a, b) => (b.absDelta || 0) - (a.absDelta || 0))[0];
      if (top && top.phrase) return { phrase: top.phrase, tone: top.tone };
    }
    if (dAge <= -0.4) return { phrase: 'got younger', tone: 'good' };
    if (dAge >= 0.4) return { phrase: 'got older', tone: 'bad' };
    if (dPicks >= 1500) return { phrase: 'added draft capital', tone: mode === 'rebuild' ? 'good' : 'neutral' };
    if (dPicks <= -1500) return mode === 'contend' ? { phrase: 'spent picks to win now', tone: 'good' } : { phrase: 'gave up draft capital', tone: 'bad' };
    return null;
  },

  /* One-sentence trade recap in the "Team A lost X value, but added RB depth, while
     Team B got younger" style — leads with the value swing (or "landed close to
     even" under the Fair cutoff), then each side's single biggest theme from
     sideTheme, if it has one. The connector before Team A's theme is "but" only when
     its tone actually contrasts with whether Team A gained or gave up value (e.g.
     gave up value BUT addressed a need); two results pointing the same way ("gave up
     value AND gave up a need") get "and" instead, so the sentence doesn't force a
     contrast that isn't there. Shared by the Trade Calculator's overall verdict and
     Trade Grades' per-trade verdict so both tell the story the same way. */
  tradeHighlight(teamAName, teamBName, dValueAdjA, avgSideAdj, themeA, themeB) {
    const pct = avgSideAdj ? Math.abs(dValueAdjA) / avgSideAdj * 100 : 0;
    const amt = Math.round(Math.abs(dValueAdjA)).toLocaleString();
    // Under 3% is even; under the Fair line one team came out a little ahead (a
    // 10% edge read "close to even" before, 2026-10-09); past it, by how much.
    const even = pct < 3, close = pct < VAULT_CONFIG.FAIR_PCT;
    const aGained = dValueAdjA >= 0;
    // Whether Team A is the sentence's subject, so its theme can hang off it
    // ("..., and got younger") or needs its own name ("...; Team A got younger").
    let lead, aLeads;
    if (even) { lead = `${teamAName} and ${teamBName} landed about even in value`; aLeads = false; }
    else if (close) { lead = `${aGained ? teamAName : teamBName} came out a little ahead in value (about ${Math.round(pct)}%, still a fair price)`; aLeads = aGained; }
    else { lead = `${teamAName} ${aGained ? 'gained' : 'gave up'} about ${amt} in value`; aLeads = true; }

    const extras = [];
    if (themeA) {
      if (aLeads) {
        const contrasts = (aGained && themeA.tone === 'bad') || (!aGained && themeA.tone === 'good');
        extras.push(`${contrasts ? 'but' : 'and'} ${themeA.phrase}`);
      } else extras.push(`${teamAName} ${themeA.phrase}`);
    }
    if (themeB) extras.push(`while ${teamBName} ${themeB.phrase}`);
    if (!extras.length) return `${lead}.`;
    return themeA && !aLeads ? `${lead}; ${extras.join(', ')}.` : `${lead}, ${extras.join(', ')}.`;
  },

  /* ---------- Flaws ----------
     Deliberately broad: this used to require a near-catastrophic gap (e.g. a
     position at <55% of league average) before flagging anything, which meant
     most teams — teams that are just below-average somewhere, not disastrous —
     showed "no critical flaws" and the section read as mostly empty. These
     thresholds surface ordinary, worth-knowing weaknesses instead of only
     extremes. */
  fatalFlaws(t, leagueAvg, all) {
    const flaws = [];
    // Positional needs come straight from positionalProfile — the same read the
    // Trade Calculator's "Needs RB, WR" chip and the trade-partner cards use — so
    // this panel can never say "Nothing notable" while those say "your biggest
    // need". Listed first since they're what the rest of the page acts on.
    const { needs } = Vault.positionalProfile(t, all);
    needs.forEach(k => {
      const avg = leagueAvg[k];
      flaws.push(`${k.toUpperCase()} is a need: ${Math.round(t[k]).toLocaleString()} of value${avg ? `, league average ${Math.round(avg).toLocaleString()}` : ''}${t.posCount && t.startable && t.posCount[k] < t.startable[k] ? `; ${t.posCount[k]} startable for ${t.startable[k]} spots` : ''}`);
    });
    const rbOld = t.plist.filter(p => p.pos === 'RB' && p.age >= 27).reduce((s, p) => s + p.value, 0);
    const rbTotal = t.rb || 1;
    if (rbOld / rbTotal > 0.4) flaws.push(`${Math.round(rbOld / rbTotal * 100)}% of RB value is in players 27 or older`);
    const wrOld = t.plist.filter(p => p.pos === 'WR' && p.age >= 29).reduce((s, p) => s + p.value, 0);
    const wrTotal = t.wr || 1;
    if (wrOld / wrTotal > 0.4) flaws.push(`${Math.round(wrOld / wrTotal * 100)}% of WR value is in players 29 or older`);
    if (t.picksValue < leagueAvg.picks * 0.85) { const r = all ? 1 + all.filter(x => x.picksValue > t.picksValue).length : null; flaws.push(`Few picks: ${r ? `${r}${({ 1: 'st', 2: 'nd', 3: 'rd' })[r % 10 > 3 || (r % 100 > 10 && r % 100 < 14) ? 0 : r % 10] || 'th'} of ${all.length}, ` : ''}${Math.round(t.picksValue).toLocaleString()} in KTC value, league average ${Math.round(leagueAvg.picks).toLocaleString()}`); }
    // Depth check is relative to the team's own roster, not a fixed headcount —
    // a fixed threshold like "16" never fires in deep superflex formats where
    // every team rosters 30+ valued players.
    const rosterSize = t.plist.filter(p => p.value > 0).length;
    const starters = t.plist.filter(p => p.value > 1000).length;
    if (rosterSize && starters / rosterSize < 0.7) flaws.push(`Thin bench: only ${starters} of ${rosterSize} players are worth 1,000 or more`);
    if (leagueAvg.age && t.age > leagueAvg.age + 1) flaws.push(`Older than most: average age ${t.age.toFixed(1)}, league ${leagueAvg.age.toFixed(1)}`);
    const topAssets = [...t.plist].filter(p => p.value > 0).sort((a, b) => b.value - a.value).slice(0, 3);
    const top3Share = t.total ? topAssets.reduce((s, p) => s + p.value, 0) / t.total : 0;
    if (top3Share > 0.4) flaws.push(`Top-heavy: the top 3 players are ${Math.round(top3Share * 100)}% of the team's value`);
    return flaws.slice(0, 3);
  },

  /* ---------- Trade partner suggestions ----------
     Promoted from Team Analyzer so the Trade Calculator can surface the same "who
     should I actually call" read while a trade is being built, not just after the
     fact. Scores every other team by need/surplus complementarity (both directions),
     timeline gap (age), and pick-capital imbalance — no trade-specific assets
     involved yet, just whether two rosters are shaped to make a deal work. */
  tradePartnerSuggestions(t, all, limit = 2) {
    const { needs, surpluses } = Vault.positionalProfile(t, all);
    const myMode = Vault.teamMode(t);
    return all.filter(o => o.rosterId !== t.rosterId).map(o => {
      const { needs: theirNeeds, surpluses: theirSurplus } = Vault.positionalProfile(o, all);
      let score = 0;
      const reasons = [];

      // Timeline compatibility, checked first so it's the headline reason when it
      // applies: a contender wants proven production now and a rebuilder wants
      // picks/youth for later — that mismatch is exactly what makes a trade
      // mutually appealing, real-world "buyer meets seller" logic, not just
      // positional need. Two contenders both want to keep what they have (neither
      // is looking to sell into a rival's win-now window), and two rebuilders both
      // want the same things (picks, youth) with little to offer each other —
      // same-timeline pairs are real trade partners far less often in practice.
      // The players behind a position match (2026-10-23: "deep at WR" alone said
      // nothing): the side's best at that position outside its own best lineup,
      // else its best there.
      const spare = (team, k) => {
        const starting = new Set((team.lineup || []).map(x => x.id).filter(Boolean));
        const at = (team.plist || []).filter(x => x.pos === k.toUpperCase() && x.value > 0).sort((a, b) => b.value - a.value);
        const bench = at.filter(x => !starting.has(x.id));
        return (bench.length ? bench : at).slice(0, 2).map(x => x.name).join(', ');
      };
      const matched = [];
      needs.forEach(n => {
        if (theirSurplus.includes(n)) { score += 3; const who = spare(o, n); matched.push(`They're deep at ${n.toUpperCase()}, your biggest need${who ? ` (${who})` : ''}`); }
      });
      surpluses.forEach(s => {
        if (theirNeeds.includes(s)) { score += 2; const who = spare(t, s); matched.push(`You're deep at ${s.toUpperCase()}, which they're missing${who ? ` (${who})` : ''}`); }
      });
      const theirMode = Vault.teamMode(o);
      // Who a win-now trade would be about, so two suggestions don't read the same.
      const vets = team => { const who = (team.plist || []).filter(x => x.value > 0 && x.age >= 26 && !x.isPick).sort((a, b) => b.value - a.value).slice(0, 2).map(x => x.name).join(', '); return who ? ` (${who})` : ''; };
      if ((myMode === 'contend' && theirMode === 'rebuild') || (myMode === 'rebuild' && theirMode === 'contend')) {
        score += 3;
        reasons.push(myMode === 'contend'
          ? `They're building for later and you're contending: they'd sell production${vets(o)} for picks and young players`
          : `They're contending and you're building for later: they'd pay picks and young players for production${vets(t)}`);
      } else if (myMode !== 'flexible' && myMode === theirMode) {
        score -= 3;
        reasons.push(`Both ${myMode === 'contend' ? 'contending' : 'rebuilding'}: same timeline, so you want the same things`);
      }
      reasons.unshift(...matched);
      if (Math.abs(t.age - o.age) > 2.5) {
        score += 1;
        reasons.push(t.age > o.age ? `They're ${(t.age - o.age).toFixed(1)} years younger on average: different timelines make deals easier` : `You're ${(o.age - t.age).toFixed(1)} years younger on average: different timelines make deals easier`);
      }
      if (t.picksValue < 5000 && o.picksValue > 8000) { score += 2; reasons.push(`They're pick-rich (${Math.round(o.picksValue).toLocaleString()}) while you're pick-poor`); }
      if (t.picksValue > 8000 && o.picksValue < 5000) { score += 2; reasons.push(`You're pick-rich while they're pick-poor (${Math.round(o.picksValue).toLocaleString()})`); }
      if (!reasons.length) reasons.push('Similar value and timeline, with no clear position match');
      return { ...o, fit: score, reasons };
    }).sort((a, b) => b.fit - a.fit).slice(0, limit);
  },

  /* ---------- Trade grading pipeline ----------
     Promoted from Trade Grades so a second page (the Manager page) can run the exact
     same real-trade grading without re-implementing or drifting from it. */
  // playerVolatility is optional (a normalized-name -> pct map from
  // Vault.buildPlayerVolatilityMap) — callers that haven't fetched price history
  // (or don't need confidence bands) can omit it and every asset just comes back
  // with volatilityPct: null, same as an asset with too little history to measure.
  resolveTradeAssets(tx, sideRosterId, playersDb, valMap, pickValueByKey, ppgMap, replacementLevels, playerVolatility) {
    const assets = [];
    Object.entries(tx.adds || {}).forEach(([pid, toRoster]) => {
      if (toRoster !== sideRosterId) return;
      const p = playersDb[pid] || {};
      const name = `${p.first_name || ''} ${p.last_name || ''}`.trim() || `Player ${pid}`;
      const ppgRaw = ppgMap.get(pid);
      const hasProjection = Number.isFinite(ppgRaw) && ppgRaw >= 0;
      const ppg = hasProjection ? ppgRaw : 0;
      const volatilityPct = playerVolatility ? (playerVolatility.get(Vault.normalizeName(name)) ?? null) : null;
      const pos = Vault.fantasyPos(p.position, name);
      assets.push({ type: 'player', id: String(pid), name, pos, age: p.age || 0, team: p.team || '', ppg, projected: hasProjection, vorp: hasProjection ? Vault.vorp(ppg, pos, replacementLevels) : null, value: valMap.get(Vault.normalizeName(name)) || 0, volatilityPct });
    });
    (tx.draft_picks || []).forEach(pk => {
      if (pk.owner_id !== sideRosterId) return;
      const info = pickValueByKey.get(`${pk.season}-${pk.round}-${pk.roster_id}`);
      assets.push({ type: 'pick', name: `${Vault.pickName({ season: pk.season, round: pk.round })}${info?.became ? ` (${info.became})` : ''}`, pos: 'PICK', original:pk._asOfSlot?.originalRoster, age: 0, season: +pk.season, round: +pk.round, ktcRound: info?.ktcRound, ktcTier: info?.ktcTier, historicalPickSlot:pk._asOfSlot||null, tier: info?.became ? '' : info?.tier, became: info?.became, value: info ? info.value : 0, volatilityPct: info ? (info.volatilityPct ?? null) : null });
    });
    return assets;
  },

  // Re-prices a trade's assets as of the day it happened (Vault.buildHistoricalPricer).
  // All-or-nothing: if any single asset has no price that far back, the whole trade
  // stays on today's prices — half-then/half-now would be worse than either.
  // Each asset keeps its current price as valueToday.
  priceAtTradeDate(toA, toB, pricer, ms) {
    if (!pricer || !Number.isFinite(ms)) return null;
    const reprice = a => {
      const v = a.type === 'pick'
        ? (a.historicalPickSlot ? pricer.pick(a.season,a.historicalPickSlot.round,a.historicalPickSlot.tier,ms) : a.ktcRound != null ? pricer.pick(a.season,a.ktcRound,a.ktcTier ?? a.tier,ms) : null)
        : pricer.player(a.name, ms);
      return v == null ? null : { ...a, value: v, valueToday: a.value };
    };
    const hA = toA.map(reprice), hB = toB.map(reprice);
    if ([...hA, ...hB].some(a => a == null)) return null;
    return { toA: hA, toB: hB };
  },

  // Value fairness is gated first (Fair/Lopsided/Unfair) — a fit-based label
  // (below) can NEVER fire once pctDiff clears LOPSIDED_PCT or even just
  // FAIR_PCT, full stop. This used to only gate the >=LOPSIDED_PCT case,
  // reasoning that "a real dollar tilt is the norm for an actual trade, not a
  // finding worth naming in the label" — but that let a trade that's genuinely
  // Lopsided by value (the exact same pctDiff the badge next to this label
  // reads off) still get called "Great Trade — Worked for Both Sides" purely
  // because both sides' FIT happened to be good, a direct contradiction between
  // the headline label and the badge sitting right next to it. Matches
  // Vault.fairnessBucket's own gate exactly for this reason — fit only ever
  // enriches the label once the trade already reads Fair-by-value, same as it
  // only ever enriches the bucket into Good/Great, never rescues Lopsided/Unfair.
  // pctDiff here is the OVERALL % off (Vault.blendedFairness), and `favored`
  // follows its direction — when fit is what pushed a trade into Lopsided, the
  // team it favors is the one the blend leans toward, not necessarily the value
  // winner.
  historyVerdict(pctDiff, dValueAdjA, fitA, fitB, teamAName, teamBName, avgSideAdj, posResultA, posResultB, timelineA, timelineB, favored = dValueAdjA >= 0 ? 'A' : 'B') {
    const good = s => s >= VAULT_CONFIG.GOOD_FIT_THRESHOLD, bad = s => s <= -VAULT_CONFIG.GOOD_FIT_THRESHOLD;
    const themeA = Vault.sideTheme(posResultA, timelineA.dAge, timelineA.dPicks, timelineA.mode);
    const themeB = Vault.sideTheme(posResultB, timelineB.dAge, timelineB.dPicks, timelineB.mode);
    const text = Vault.tradeHighlight(teamAName, teamBName, dValueAdjA, avgSideAdj, themeA, themeB);

    if (pctDiff >= VAULT_CONFIG.LOPSIDED_PCT) return { tone: 'bad', label: `Unfair — Favored ${favored === 'A' ? teamAName : teamBName}`, text };
    if (pctDiff >= VAULT_CONFIG.FAIR_PCT) return { tone: 'bad', label: `Lopsided — Favored ${favored === 'A' ? teamAName : teamBName}`, text };
    if (good(fitA) && good(fitB)) return { tone: 'good', label: 'Great Trade — Worked for Both Sides', text };
    if (bad(fitA) && bad(fitB)) return { tone: 'bad', label: 'Questionable for Both Sides', text };
    if (good(fitA) && bad(fitB)) return { tone: 'neutral', label: `Better fit for ${teamAName}`, text };
    if (good(fitB) && bad(fitA)) return { tone: 'neutral', label: `Better fit for ${teamBName}`, text };
    if (good(fitA) || good(fitB)) return { tone: 'neutral', label: `Solid for ${good(fitA) ? teamAName : teamBName}, Fine for ${good(fitA) ? teamBName : teamAName}`, text };
    return { tone: 'neutral', label: 'Fair Trade', text };
  },

  gradeTrade(tx, teamById, playersDb, valMap, pickValueByKey, teams, ppgMap, slots, replacementLevels, playerVolatility, pricer) {
    const [rA, rB] = tx.roster_ids;
    const teamA = teamById.get(rA), teamB = teamById.get(rB);
    if (!teamA || !teamB) return null;
    const toATodayPrices = Vault.resolveTradeAssets(tx, rA, playersDb, valMap, pickValueByKey, ppgMap, replacementLevels, playerVolatility);
    const toBTodayPrices = Vault.resolveTradeAssets(tx, rB, playersDb, valMap, pickValueByKey, ppgMap, replacementLevels, playerVolatility);
    if (!toATodayPrices.length && !toBTodayPrices.length) return null;
    const tradeMs = Vault.tradeCompletedAt(tx);
    const atTrade = Vault.priceAtTradeDate(toATodayPrices, toBTodayPrices, pricer, tradeMs);
    const valuedAt = atTrade ? 'trade' : 'today';
    const toA = atTrade ? atTrade.toA : toATodayPrices;
    const toB = atTrade ? atTrade.toB : toBTodayPrices;
    // Historical transactions carry prices, not a trustworthy snapshot of both teams'
    // rosters, projected points, owner intent, and playoff standings when the deal occurred.
    // Applying today's roster fit to that old transaction invents an impact that wasn't measured.
    // Until point-in-time rosters AND projections are available, grade price only.
    const gradeMarket = false;
    const referenceMax=atTrade ? (pricer.referenceMax?.(tradeMs)??null) : undefined;
    const then = Vault.marketSideValues(toB, toA, { market: gradeMarket, referenceMax });
    const today = Vault.marketSideValues(toBTodayPrices, toATodayPrices, { market: false });
    // A price grade needs complete prices on BOTH sides. Missing values stay
    // unknown: they are never treated as zero and never produce a Fair grade.
    const pricedThen = then.priced === true && toA.length > 0 && toB.length > 0 && Number.isFinite(then.valueA) && Number.isFinite(then.valueB) && then.valueA > 0 && then.valueB > 0;
    const pricedToday = today.priced === true && toATodayPrices.length > 0 && toBTodayPrices.length > 0 && Number.isFinite(today.valueA) && Number.isFinite(today.valueB) && today.valueA > 0 && today.valueB > 0;
    const avgAdj = pricedThen ? (then.valueA + then.valueB) / 2 : null;
    const signedPctDiff = pricedThen ? (then.valueA - then.valueB) / avgAdj * 100 : null;
    const pctDiff = pricedThen ? Math.abs(signedPctDiff) : null;
    const dValueAdjA = pricedThen ? then.valueB - then.valueA : null;
    const todayAvg = pricedToday ? (today.valueA + today.valueB) / 2 : null;
    const todaySignedPctDiff = pricedToday ? (today.valueA - today.valueB) / todayAvg * 100 : null;
    const dValueAdjAToday = pricedToday ? today.valueB - today.valueA : null;
    const bandPct = pricedThen ? Vault.tradeConfidenceBand(toB, toA, then.valueA, then.valueB).bandPct : null;
    const fairness = pricedThen ? Vault.blendedFairness(signedPctDiff, 0, 0, 0, 0)
      : { value: null, roster: null, timeline: null, blend: null, overallSigned: null, overallPct: null, fitMovedIt: false };
    const bucket = pricedThen ? Vault.fairnessBucket(pctDiff, 0, 0) : null;
    const favored = signedPctDiff > 0 ? teamB : teamA;
    const label = !pricedThen ? 'Price grade unavailable — needs evidence' : bucket === 'Unfair' || bucket === 'Lopsided' ? `${bucket} — Favored ${favored.teamName}` : 'Fair on package value';
    const names = list => list.map(a => Vault.escapeHtml(a.name)).join(', ') || 'no listed assets';
    const text = `${Vault.escapeHtml(teamA.teamName)} received ${names(toA)}; ${Vault.escapeHtml(teamB.teamName)} received ${names(toB)}.`;
    const verdict = { tone: bucket === 'Unfair' ? 'bad' : 'neutral', label, text };
    const timeline = () => ({ mode: 'flexible', fit: 0, dAge: 0, dPicks: 0, notes: [] });
    const fit = () => ({ posFit: 0, notes: [] });
    const arch = () => ({ archFit: 0, notes: [] });
    const depth = () => ({ fit: 0, perWeek: 0, note: null });
    return {
      tx, teamA, teamB, toA, toB, gradeMarket, referenceMax,
      toAToday: toATodayPrices, toBToday: toBTodayPrices,
      depthA: depth(), depthB: depth(),
      pctDiff, pctDiffNeed: null, signedPctDiff, bandPct, fairness,
      valuedAt, todaySignedPctDiff, dValueAdjAToday, dValueAdjA,
      fitA: fit(), fitB: fit(), timelineA: timeline(), timelineB: timeline(),
      archA: arch(), archB: arch(), riskA: [], riskB: [],
      dOptA: null, dOptB: null, dVorpA: null, dVorpB: null,
      optNoteA: null, optNoteB: null, vorpNoteA: null, vorpNoteB: null,
      combinedFitA: 0, combinedFitB: 0, verdict, bucket,
      anyMissingValue: !pricedThen,
      historyFitUnavailable: true,
      created: tradeMs
    };
  },

  tradeCompletedAt(tx) { return +(tx?.status_updated || tx?.created || 0); },

  // Retrospective estimate, not archived forecasts or proof of manager intent.
  // Use completed prior NFL weeks only; do not use same-week or future outcomes.
  firstFullWeek(year,at) {
    if(!Number.isFinite(at))return 1;
    const sep1=new Date(Date.UTC(year,8,1)),kickoff=Date.UTC(year,8,1+(8-sep1.getUTCDay())%7+3),weekMs=7*86400000;
    // A week is fully owned when acquisition happened before its kickoff. A
    // trade after the prior week's Tuesday cutoff but before the next kickoff
    // therefore still owns the next week; do not skip it.
    return at<kickoff?1:Math.min(19,Math.floor((at-kickoff)/weekMs)+2);
  },
  historicalCompletedWeeks(season,ms,leg) {
    const sep1=new Date(Date.UTC(season,8,1)),monday=1+(8-sep1.getUTCDay())%7;
    const kickoff=Date.UTC(season,8,monday+3),weekMs=7*86400000;
    // Trade leg is proposal/log week, not completion week. Tuesday noon UTC is a conservative normal-week cutoff; unusual rescheduled games remain an estimate.
    const firstComplete=kickoff+5*86400000+12*3600000;
    return Math.max(0,Math.min(season<=2020?17:18,1+Math.floor((ms-firstComplete)/weekMs)));
  },
  // Standings using only completed weeks, including the league median game.
  // Conservative elimination bound: even winning every remaining game cannot
  // catch enough strictly higher teams. No claim of exact playoff odds.
  recordEliminated(rows,r,remaining,spots) {
    return rows.filter(x=>x.id!==r.id&&x.wins+x.ties/2>r.wins+r.ties/2+remaining).length>=spots;
  },
  // Temporary preference for liquid future assets on an explicitly rebuild-oriented
  // roster. Price already contains the pick itself; only the incremental strategic
  // preference is credited. No assumed rookie PPG or guaranteed return.
  pickCapitalShare(received,given) {
    const all=[...(received||[]),...(given||[])];
    if(!all.length||all.some(a=>!Number.isFinite(a.value)||a.value<=0))return null;
    const mean=all.reduce((s,a)=>s+a.value,0)/2;
    const picks=x=>(x||[]).filter(a=>a.type==='pick').reduce((s,a)=>s+a.value,0);
    return mean>0?(picks(received)-picks(given))/mean:null;
  },
  historicalIRWeeks(lines,snapshot,id,season,ms) {
    if(!snapshot||String(snapshot.s?.[id]||'').toLowerCase()!=='ir')return 0;
    // IR four-game minimum is represented by a conservative four-week scenario
    // from first observed uninterrupted IR. Archive may begin after placement;
    // no exact eligibility or return date inferred (byes/delays not modeled).
    let earliest=snapshot.date;
    const sorted=(lines||[]).filter(x=>x.date<=snapshot.date).sort((a,b)=>b.date.localeCompare(a.date));
    for(const x of sorted){
      if(Date.parse(earliest)-Date.parse(x.date)>2*86400000||String(x.s?.[id]||'').toLowerCase()!=='ir')break;
      earliest=x.date;
    }
    const first=Vault.historicalCompletedWeeks(season,Date.parse(earliest+'T00:00:00Z'));
    const now=Vault.historicalCompletedWeeks(season,ms);
    return Math.max(1,4-Math.max(0,now-first));
  },

  // Sleeper standings count a tie as half a win. Each weekly score
  // contributes to PF once, even in leagues awarding a median decision.
  standingsOrder(a,b) {
    const pct=r=>(r.wins+r.ties/2)/Math.max(1,r.wins+r.losses+r.ties);
    return pct(b)-pct(a)||Math.round(b.points*100)-Math.round(a.points*100)||
      Math.round(b.against*100)-Math.round(a.against*100);
  },
  postseasonRules(settings,n,divisions=[]) {
    const spots=Number(settings.playoff_teams),start=Number(settings.playoff_week_start??15);
    const seed=Number(settings.playoff_seed_type??0),type=Number(settings.playoff_round_type??0);
    const first=Number(settings.start_week??1),groups=Number(settings.divisions??0);
    if(!Number.isInteger(spots)||spots<2||spots>n||!Number.isInteger(start)||!Number.isInteger(first)||
      first<1||first>=start||![0,1].includes(seed)||![0,1,2].includes(type)||
      ![0,1].includes(Number(settings.league_average_match??0))||
      !Number.isInteger(groups)||groups<0||groups>spots||settings.playoff_custom_seeding||
      (groups>1&&(divisions.length!==n||divisions.some(x=>x==null)||new Set(divisions.map(String)).size!==groups)))return null;
    const count=Math.ceil(Math.log2(spots)),byes=2**count-spots;
    let w=start;
    const rounds=Array.from({length:count},(_,i)=>Array.from({length:type===2||type===1&&i===count-1?2:1},()=>w++));
    if(w>19||settings.playoff_byes!=null&&Number(settings.playoff_byes)!==byes)return null;
    return {spots,start,first,byes,rounds,reseed:seed===1,divisions:groups>1};
  },
  seedOrder(rows,divisionWinners=false) {
    const ranked=[...rows].sort((a,b)=>Vault.standingsOrder(a,b)||a.lot-b.lot);
    if(!divisionWinners)return ranked;
    const seen=new Set(),leaders=[],rest=[];
    for(const row of ranked){
      const d=String(row.division);
      (seen.has(d)?rest:leaders).push(row);seen.add(d);
    }
    return leaders.concat(rest);
  },
  // A commissioner override of zero is a real score. Retain raw player points.
  // Sleeper can repeat a completed transaction in adjacent week buckets.
  // Reconcile before rewinding ownership, building lineage or assessing picks.
  // Disputed identities leave a gap, never a last-writer-wins correction.
  completedTransactions(weeks) {
    const unique=new Map(),conflicts=new Set(),missing=new Set();
    let repeated=0;
    const stable=x=>x&&typeof x==='object'?
      (Array.isArray(x)?x.map(stable):Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])]))):x;
    weeks.forEach((rows,week)=>{
      if(!Array.isArray(rows)){missing.add(week);return;}
      for(const t of rows){
        if(!t||t.status!=='complete')continue;
        const id=String(t.transaction_id??'').trim();
        if(!id){missing.add(week);continue;}
        const old=unique.get(id);
        if(!old){unique.set(id,{week,t});continue;}
        if(JSON.stringify(stable(old.t))===JSON.stringify(stable(t)))repeated++;
        else{conflicts.add(id);missing.add(old.week);missing.add(week);}
      }
    });
    return {completeTxs:[...unique].filter(([id])=>!conflicts.has(id)).map(([,row])=>row.t),
      missingWeeks:[...missing].sort((a,b)=>a-b),repeated,conflicts:conflicts.size,conflictIds:[...conflicts]};
  },
  // Invalid API payloads must stay unavailable across all downstream readers.
  // Recover only aligned starter scores; never manufacture missing bench points.
  matchupEvidence(rows) {
    if(!Array.isArray(rows)||!rows.length||rows.some(r=>r?.roster_id==null)||
      new Set(rows.map(r=>String(r.roster_id))).size!==rows.length)return null;
    return rows.map(r=>{
      if(!Array.isArray(r.starters)||!Array.isArray(r.starters_points)||
        r.starters.length!==r.starters_points.length)return r;
      const points={...r.players_points},seen=new Set();
      for(const [i,id] of r.starters.entries()){
        if(id==null||String(id)==='0')continue;
        const v=r.starters_points[i];
        if(seen.has(String(id)))return {...r,starters:null};
        seen.add(String(id));
        if(Number.isFinite(v)&&points[id]==null)points[id]=v;
      }
      return {...r,players_points:points};
    });
  },
  scoredRows(rows) {
    return Array.isArray(rows)?rows.map(r=>r?.custom_points==null?r:{...r,points:r.custom_points}):rows;
  },
  // Remove arithmetic noise far below scoring precision before tie comparisons.
  scenarioScore(points) { return Math.round(points*1e8)/1e8; },
  // Small deterministic revision fingerprint for cached historical evidence.
  historyHash(value) {
    const text = typeof value === 'string' ? value : JSON.stringify(value);
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(16);
  },
  // Full-season manager metrics from the matchups already loaded by the trade
  // pipeline. No extra Sleeper requests: roster membership, starters, actual
  // player points, league scoring format and replacement levels are reused.
  // Lineup efficiency uses Vault.optimalLineupDetail (the existing legal-slot
  // assignment). Active pool excludes each season roster's end-of-season taxi
  // and IR lists because weekly taxi/IR designations are not published; this is
  // conservative and is disclosed as a limitation. Unsupported slot formats
  // return unavailable instead of guessing.
  seasonMetrics({ season, leagueId, settings = {}, slots = [], matchups = new Map(), seasonRosters = [], franchiseMap = {}, observedThrough = 0, replacementLevels = null, playersDb = {} } = {}) {
    const supportedSlots = new Set(['QB', 'RB', 'WR', 'TE', 'K', 'DEF', 'FLEX', 'SUPER_FLEX', 'WRRB_FLEX', 'REC_FLEX']);
    const unsupported = slots.filter(s => !supportedSlots.has(s));
    const ids = seasonRosters.map(r => String(r.roster_id));
    if (!ids.length || unsupported.length) return { supported: false, reason: unsupported.length ? 'Unsupported starting slot(s): ' + unsupported.join(', ') : 'No season rosters', seasons: [] };
    const firstWeek = Number(settings.start_week ?? 1);
    const regularEnd = Math.max(0, Math.min(Number(settings.playoff_week_start ?? 15) - 1, Number(observedThrough) || 0));
    const median = Number(settings.league_average_match) === 1;
    const bestBall = Number(settings.best_ball) === 1;
    if (!Number.isInteger(firstWeek) || firstWeek < 1 || regularEnd < firstWeek) {
      return { supported: true, season: Number(season), leagueId: String(leagueId), seasons: [], byFranchise: new Map(), complete: false, reason: 'No completed regular weeks' };
    }
    const teams = new Map(ids.map(rid => [rid, {
      rosterId: rid, franchiseId: String(franchiseMap[rid] ?? rid), season: Number(season),
      weeks: 0, missingWeeks: [], pf: 0, pa: 0,
      h2h: { w: 0, l: 0, t: 0 }, med: { w: 0, l: 0, t: 0 }, allPlay: { w: 0, l: 0, t: 0 },
      actualH2H: 0, actualMed: 0, expectedH2H: 0, variance: 0,
      lineup: { started: 0, optimal: 0, weeks: 0, skipped: 0, missing: [] },
      repl: { started: 0, optimal: 0, slots: 0, missing: 0 }
    }]));
    const rec = (r, a, b) => { if (a > b) r.w++; else if (a < b) r.l++; else r.t++; };
    const recWins = r => r.w + r.t / 2;
    const posOf = pid => {
      const p = playersDb[String(pid)];
      if (p?.position) return Vault.fantasyPos(p.position, `${p.first_name || ''} ${p.last_name || ''}`);
      return /^[A-Z]{2,3}$/.test(String(pid)) ? 'DEF' : null;
    };
    for (let w = firstWeek; w <= regularEnd; w++) {
      const raw = matchups.get(w) ?? matchups.get(String(w));
      const rows = Vault.scoredRows(Array.isArray(raw) ? raw : null);
      if (!Array.isArray(rows) || rows.length !== ids.length || new Set(rows.map(r => String(r?.roster_id))).size !== ids.length ||
          rows.some(r => !teams.has(String(r?.roster_id)) || !Number.isFinite(r.points) || r.matchup_id == null)) {
        for (const t of teams.values()) { t.missingWeeks.push(w); t.lineup.skipped++; }
        continue;
      }
      const pairs = new Map();
      for (const r of rows) { const k = r.matchup_id; const a = pairs.get(k) || []; a.push(r); pairs.set(k, a); }
      if (pairs.size * 2 !== ids.length || [...pairs.values()].some(a => a.length !== 2)) {
        for (const t of teams.values()) { t.missingWeeks.push(w); t.lineup.skipped++; }
        continue;
      }
      const pts = rows.map(r => r.points);
      const sortedPts = [...pts].sort((a, b) => a - b);
      const mid = ids.length % 2 ? sortedPts[(ids.length - 1) / 2] : (sortedPts[ids.length / 2 - 1] + sortedPts[ids.length / 2]) / 2;
      const rowById = new Map(rows.map(r => [String(r.roster_id), r]));
      for (const [rid, t] of teams) {
        const row = rowById.get(rid);
        t.weeks++; t.pf += row.points;
        const others = rows.filter(r => String(r.roster_id) !== rid).map(r => r.points);
        for (const op of others) rec(t.allPlay, row.points, op);
        let sum = 0, sq = 0;
        for (const op of others) { const x = row.points > op ? 1 : row.points === op ? 0.5 : 0; sum += x; sq += x * x; }
        const p = others.length ? sum / others.length : 0.5;
        const opp = row.matchup_id != null ? rows.find(x => x !== row && x.matchup_id === row.matchup_id) : null;
        if (opp) {
          // Expected H2H only for an actual paired game; weeks without an
          // opponent match season-report.js and never add a phantom game.
          t.expectedH2H += p; t.variance += others.length ? Math.max(0, sq / others.length - p * p) : 0;
          rec(t.h2h, row.points, opp.points); t.actualH2H += row.points > opp.points ? 1 : row.points === opp.points ? 0.5 : 0; t.pa += opp.points;
        }
        if (median) {
          rec(t.med, row.points, mid);
          const mv = row.points > mid ? 1 : row.points === mid ? 0.5 : 0;
          t.actualMed += mv;
        }
        // Legal lineup efficiency on actual production. Closed pool excludes the
        // season roster's end-of-season taxi and IR lists (disclosed limitation).
        if (!bestBall) {
          const starters = Array.isArray(row.starters) ? row.starters.map(String) : null;
          const members = Array.isArray(row.players) ? [...new Set(row.players.map(String))] : null;
          const pp = row.players_points && typeof row.players_points === 'object' ? row.players_points : {};
          if (!starters || !members) { t.lineup.skipped++; t.lineup.missing.push(w); }
          else {
            const excluded = new Set([...(seasonRosters.find(r => String(r.roster_id) === rid)?.taxi || []), ...(seasonRosters.find(r => String(r.roster_id) === rid)?.reserve || [])].map(String));
            const known = pid => pp[pid] != null && Number.isFinite(Number(pp[pid]));
            const starterPoints = starters.filter(pid => pid && pid !== '0');
            const startedSet = new Set(starterPoints);
            // A player who actually started that week proves he was active; keep
            // him even if a later season snapshot lists him on taxi/IR.
            const pool = members.filter(pid => !excluded.has(pid) || startedSet.has(pid));
            const startedKnown = starterPoints.every(known);
            const unknownScorer = pool.some(pid => !posOf(pid) && known(pid) && Math.abs(Number(pp[pid])) > 1e-9);
            if (!startedKnown || unknownScorer) { t.lineup.skipped++; t.lineup.missing.push(w); }
            else {
              const plist = pool.map(pid => ({ id: pid, name: '', pos: posOf(pid), ppg: known(pid) ? Number(pp[pid]) : 0, projected: true })).filter(p => p.pos);
              const optimal = Vault.optimalLineupDetail(plist, slots);
              const started = starterPoints.reduce((n, pid) => n + Number(pp[pid]), 0);
              if (!Number.isFinite(optimal.total) || optimal.total + 1e-6 < started) { t.lineup.skipped++; t.lineup.missing.push(w); }
              else {
                t.lineup.started += started; t.lineup.optimal += optimal.total; t.lineup.weeks++;
                if (replacementLevels && typeof replacementLevels === 'object') {
                  let sRepl = 0, oRepl = 0, sOk = true, oOk = true, eligible = 0;
                  for (const pid of starterPoints) {
                    const pos = posOf(pid), level = replacementLevels[pos];
                    if (!FINITE_REPLACEMENT(level)) continue;
                    eligible++;
                    if (!known(pid)) { sOk = false; continue; }
                    sRepl += Number(pp[pid]) - level;
                  }
                  for (const st of optimal.starters || []) {
                    if (!st || !st.id) continue;
                    const level = replacementLevels[st.pos];
                    if (!FINITE_REPLACEMENT(level)) continue;
                    if (!known(st.id)) { oOk = false; continue; }
                    oRepl += Number(pp[st.id]) - level;
                  }
                  if (eligible) t.repl.slots += eligible;
                  if (sOk && oOk) { t.repl.started += sRepl; t.repl.optimal += oRepl; }
                  else t.repl.missing++;
                }
              }
            }
          }
        }
      }
    }
    const out = [];
    function FINITE_REPLACEMENT(v) { return Number.isFinite(Number(v)) && v != null; }
    for (const t of teams.values()) {
      const actualWins = t.actualH2H + t.actualMed;
      const expectedWins = t.expectedH2H + t.actualMed;
      const lineupComplete = t.lineup.weeks > 0 && !t.lineup.missing.length && !t.missingWeeks.length;
      const lineupStatus = bestBall ? 'not-applicable' : lineupComplete ? 'known' : t.lineup.weeks > 0 ? 'partial' : 'unavailable';
      const hasRepl = replacementLevels && typeof replacementLevels === 'object' && ['QB', 'RB', 'WR', 'TE'].some(k => FINITE_REPLACEMENT(replacementLevels[k]));
      const replStatus = bestBall ? 'not-applicable' : !hasRepl ? 'unavailable' : t.repl.missing || t.lineup.missing.length || t.missingWeeks.length ? (t.lineup.weeks ? 'partial' : 'unavailable') : t.repl.slots ? 'known' : 'unavailable';
      out.push({
        season: Number(season), leagueId: String(leagueId), rosterId: t.rosterId, franchiseId: t.franchiseId,
        supported: true, complete: t.weeks > 0 && !t.missingWeeks.length && regularEnd === Number(settings.playoff_week_start ?? 15) - 1,
        throughWeek: regularEnd, regularEndWeek: Number(settings.playoff_week_start ?? 15) - 1,
        weeksCovered: t.weeks, missingWeeks: t.missingWeeks.slice(),
        format: { median, bestBall, slots: slots.slice(), teamCount: ids.length },
        record: { w: t.h2h.w + t.med.w, l: t.h2h.l + t.med.l, t: t.h2h.t + t.med.t },
        h2h: { ...t.h2h }, med: { ...t.med }, allPlay: { ...t.allPlay },
        actualWins, expectedWins, expectedH2HWins: t.expectedH2H, expectedMedianWins: t.actualMed,
        luck: actualWins - expectedWins, luckSd: Math.sqrt(t.variance),
        pf: t.pf, pa: t.pa, pfPerWeek: t.weeks ? t.pf / t.weeks : null,
        lineup: {
          status: lineupStatus, weeks: t.lineup.weeks, missingWeeks: t.lineup.missing.slice(),
          started: t.lineup.weeks ? t.lineup.started : null, optimal: t.lineup.weeks ? t.lineup.optimal : null,
          benchUsable: t.lineup.weeks ? t.lineup.optimal - t.lineup.started : null,
          efficiencyPct: t.lineup.weeks && t.lineup.optimal > 0 ? 100 * t.lineup.started / t.lineup.optimal : null,
          basis: 'actual starters vs legal optimal lineup from weekly matchup rosters; non-starters on the season-end taxi/IR lists excluded; actual starters always included; actual scoring'
        },
        replacement: {
          status: replStatus, started: replStatus === 'known' ? t.repl.started : null, optimal: replStatus === 'known' ? t.repl.optimal : null,
          benchUsable: replStatus === 'known' ? t.repl.optimal - t.repl.started : null,
          eligibleSlots: t.repl.slots, missingWeeks: t.repl.missing,
          basis: 'actual QB/RB/WR/TE points minus the existing Vault positional replacement PPG; flex slots count at the player position'
        }
      });
    }
    const byFranchise = new Map();
    for (const row of out) { if (!byFranchise.has(row.franchiseId)) byFranchise.set(row.franchiseId, []); byFranchise.get(row.franchiseId).push(row); }
    return { supported: true, season: Number(season), leagueId: String(leagueId), complete: out.every(r => r.complete), byFranchise, rows: out };
  },
  historicalStandings(ids,matchups,completed,settings) {
    const n=ids.length,spots=Number(settings?.playoff_teams),start=Number(settings?.playoff_week_start),first=Number(settings?.start_week??1);
    if(!n||new Set(ids.map(String)).size!==n||!Number.isInteger(spots)||spots<1||spots>n||!Number.isInteger(start)||start<2||start>18||!Number.isInteger(first)||first<1||first>=start||!Number.isInteger(completed)||completed<0)return null;
    const reg=Math.min(completed,start-1),median=Number(settings.league_average_match)===1;
    const rows=new Map(ids.map((id,lot)=>[String(id),{id:String(id),wins:0,ties:0,losses:0,points:0,against:0,lot,division:settings.divisionByRoster?.[id]}]));
    for(let w=first;w<=reg;w++){
      const m=Vault.scoredRows(matchups.get(w));if(!Array.isArray(m)||m.length!==n||new Set(m.map(x=>String(x.roster_id))).size!==n||m.some(x=>!rows.has(String(x.roster_id))||!Number.isFinite(x.points)||x.matchup_id==null))return null;
      const pairs=new Map();for(const x of m){const a=pairs.get(x.matchup_id)||[];a.push(x);pairs.set(x.matchup_id,a);rows.get(String(x.roster_id)).points+=x.points;}
      if([...pairs.values()].some(a=>a.length!==2))return null;
      const compare=(r,x,y)=>{if(x>y)r.wins++;else if(x===y)r.ties++;else r.losses++;};
      for(const [a,b] of pairs.values()){
        const x=rows.get(String(a.roster_id)),y=rows.get(String(b.roster_id));
        x.against+=b.points;y.against+=a.points;
        compare(x,a.points,b.points);compare(y,b.points,a.points);
      }
      if(median){const p=m.map(x=>x.points).sort((a,b)=>a-b),mid=(p[Math.floor((n-1)/2)]+p[Math.floor(n/2)])/2;for(const x of m)compare(rows.get(String(x.roster_id)),x.points,mid);}
    }
    const remaining=(start-1-Math.max(reg,first-1))*(median?2:1);
    const rules=Vault.postseasonRules(settings,n,[...rows.values()].map(x=>x.division));
    const sorted=Vault.seedOrder(rows.values(),rules?.divisions);
    for(let i=0;i<n;i++){
      const r=sorted[i];r.rank=n-i;
      r.eliminated=!!rules&&!rules.divisions&&Vault.recordEliminated(sorted,r,remaining,spots);
      r.mode=r.eliminated?'rebuild':reg-first+1>=3&&i<spots?'contend':'flexible';
      r.completed=Math.max(0,reg-first+1);
    }
    return rows;
  },
  // Observed regular-season team results; deliberately independent of the trade grade.
  // Omit the potentially mixed trade week, not just the trade's transaction leg.
  observedTradeImprovement(ids,matchups,settings,season,tradeMs,through) {
    const regularEnd=Number(settings?.playoff_week_start)-1;
    if(!Number.isInteger(regularEnd)||regularEnd<1||regularEnd>17||!Number.isFinite(tradeMs)||tradeMs<=0||!Number.isInteger(through)||through<0)return null;
    through=Math.min(through,regularEnd);
    const pre=Math.min(through,Vault.historicalCompletedWeeks(season,tradeMs));
    const sep1=new Date(Date.UTC(season,8,1)),kickoff=Date.UTC(season,8,1+(8-sep1.getUTCDay())%7+3);
    const boundary=tradeMs<kickoff?pre:Math.min(through,pre+1);
    const a=Vault.historicalStandings(ids,matchups,pre,settings);
    const b=Vault.historicalStandings(ids,matchups,boundary,settings);
    const z=Vault.historicalStandings(ids,matchups,through,settings);
    if(!a||!b||!z)return null;
    const gamesPerWeek=Number(settings.league_average_match)===1?2:1;
    const summarize=(x,y)=>{
      const weeks=y.completed-x.completed;
      const wins=y.wins-x.wins,ties=y.ties-x.ties,games=weeks*gamesPerWeek;
      return {weeks,games,wins,ties,losses:games-wins-ties,ppg:weeks?(y.points-x.points)/weeks:null,winRate:games?(wins+.5*ties)/games:null};
    };
    const zero={wins:0,ties:0,points:0,completed:0};
    const rows={};
    for(const id of ids){
      const k=String(id),before=summarize(zero,a.get(k)),after=summarize(b.get(k),z.get(k));
      rows[k]={before,after,ppgDelta:before.ppg===null||after.ppg===null?null:after.ppg-before.ppg,winRateDelta:before.winRate===null||after.winRate===null?null:after.winRate-before.winRate};
    }
    return {rows,through,excludedWeek:boundary>pre&&boundary>=Number(settings.start_week??1)?boundary:null};
  },
  // A consistent permutation of draft slots is evidence of an alternative
  // mapping, never proof of an unrecorded transfer. Require corroboration
  // from the pick ledger and all rounds of a unique, closed cycle.
  draftAlternatives(drafted,source,traded,translate) {
    const out=new Map(),ev=source?.ownershipEvidence;
    if(!ev||ev.missingWeeks?.length||!Array.isArray(traded)||ev.through<1)return out;
    const first=ev.matchups.get(Number(ev.settings?.start_week??1));
    if(!Array.isArray(first)||first.length!==ev.expectedRosters)return out;
    const owners=new Map();
    for(const p of traded)if(Number(p.season)===ev.season){
      const key=[p.season,p.round,translate(p.roster_id)].join('-');
      if(owners.has(key))return out;
      owners.set(key,translate(p.owner_id));
    }
    const slots=new Map(),players=new Set();
    for(const [key,p] of drafted){
      const [year,round,origin]=key.split('-');
      if(Number(year)!==ev.season)continue;
      if(players.has(p.pid)||!p.at)return out;
      players.add(p.pid);
      const expected=owners.has(key)?owners.get(key):Number(origin);
      if(expected==null||String(expected)!==String(p.recipient))return out;
      const asset='player:'+p.pid;
      const movements=source.lineageEvents.filter(e=>e.at>=p.at&&(e.sent.includes(asset)||e.received.includes(asset))).sort((a,b)=>a.at-b.at);
      const early=movements.filter(e=>e.at===movements[0].at);
      const holders=first.filter(r=>[...(r.players||[]),...(r.starters||[])].map(String).includes(p.pid));
      const exits=early.filter(e=>e.sent.includes(asset));
      const beforeOpening=early.length&&Vault.historicalCompletedWeeks(ev.season,early[0].at)===0;
      const observed=beforeOpening?(exits.length===1&&!early.some(e=>e.uncertain)?exits[0].owner:null):
        holders.length===1?translate(holders[0].roster_id):null;
      if(!slots.has(origin))slots.set(origin,new Map());
      slots.get(origin).set(round,{key,p,expected,observed});
    }
    // Leave every fully corroborated slot in place. Identical recipient
    // patterns in those slots are not evidence for moving them as well.
    for(const [origin,rows] of slots)if([...rows.values()].every(x=>x.observed!=null&&String(x.expected)===String(x.observed)))slots.delete(origin);
    const links=new Map();
    for(const [origin,rows] of slots){
      if(rows.size<3)continue;
      const candidates=[...slots].filter(([,other])=>other.size===rows.size&&[...rows].every(([r,x])=>
        other.get(r)?.observed!=null&&String(other.get(r).observed)===String(x.expected)));
      if(candidates.length===1&&candidates[0][0]!==origin)links.set(origin,candidates[0][0]);
    }
    for(const [origin,target] of links){
      const seen=new Set();
      let k=origin;
      while(links.has(k)&&!seen.has(k)){seen.add(k);k=links.get(k);}
      if(k!==origin||[...seen].some(slot=>[...links.values()].filter(v=>v===slot).length!==1))continue;
      for(const [round,x] of slots.get(origin)){
        const p=slots.get(target).get(round).p;
        if(String(x.expected)===String(x.observed))continue;
        out.set(x.key,{name:p.name,rounds:slots.get(origin).size,slots:seen.size});
      }
    }
    return out;
  },
  // A selection proves who drafted a player. If another roster is the
  // first observed holder without a recorded exit, do not invent a trade.
  draftCustody(pick,season,events) {
    const expected=season?.rosterByOwner?.get(String(pick.recipient));
    if(expected==null||!pick.at)return null;
    const asset='player:'+pick.pid;
    const exit=events.filter(e=>String(e.owner)===String(pick.recipient)&&e.at>=pick.at&&e.sent.includes(asset))
      .sort((a,b)=>a.at-b.at)[0];
    const y=Number(season.season);
    const through=Math.min(season.through,exit?Vault.historicalCompletedWeeks(y,exit.at):Infinity);
    for(let week=Number(season.settings?.start_week??1);week<=through;week++){
      if(Vault.historicalCompletedWeeks(y,pick.at)>=week)continue;
      const rows=season.matchups.get(week);
      if(!Array.isArray(rows)||rows.length!==season.expectedRosters)continue;
      const holders=rows.filter(r=>[...(r.players||[]),...(r.starters||[])].some(id=>String(id)===pick.pid));
      if(!holders.length)continue;
      const observed=holders.length===1?holders[0].roster_id:null;
      if(observed==null||String(observed)!==String(expected))return {season:y,week,expected,observed};
    }
    return null;
  },
  // A chronological, owner-scoped transaction tree. It is evidence of asset
  // movement, not a dollar allocation or an attribution of team wins.
  traceTradeAssets(events,owner,roots,after,{partial=false,maxDepth=8}={}) {
    const exits=new Map(),key=String(owner);
    for(const e of events||[]){
      if(String(e.owner)!==key||!Number.isFinite(e.at)||e.at<after)continue;
      for(const asset of new Set(e.sent||[])){
        if(!exits.has(asset))exits.set(asset,[]);
        exits.get(asset).push(e);
      }
    }
    for(const list of exits.values())list.sort((a,b)=>a.at-b.at);
    const seen=new Set();
    let budget=60;
    const trace=(asset,from,depth)=>{
      const node={asset,acquiredAt:from,departedAt:null,status:'no-recorded-exit'};
      if(--budget<0||depth>=maxDepth)return {...node,status:'trace-limit'};
      const list=(exits.get(asset)||[]).filter(e=>e.at>=from);
      if(list[0]?.at===from)return {...node,status:'uncertain-transfer',uncertainAt:from};
      if(!list.length)return node;
      const e=list[0],event=String(e.id);
      if(list[1]?.at===e.at||e.uncertain)return {...node,status:'uncertain-transfer',event,uncertainAt:e.at};
      if(seen.has(event))return {...node,status:'shared-event-reference',event,departedAt:e.at,at:e.at};
      seen.add(event);
      const shared=e.sent.length>1,received=e.kind==='departure'?[]:[...new Set(e.received||[])];
      if(e.custodyGap){
        return {...node,status:'drafted',event,at:e.at,departedAt:e.at,custodyGap:e.custodyGap,
          children:received.map(asset=>({asset,acquiredAt:e.at,status:'custody-gap',custodyGap:e.custodyGap}))};
      }
      return {...node,status:e.kind==='draft'?'drafted':e.kind==='trade'?'traded':'departed',event,at:e.at,departedAt:e.at,shared,sent:e.sent,children:received.map(a=>trace(a,e.at,depth+1))};
    };
    const traced=[...new Set(roots)].map(a=>trace(a,after,0));
    const incomplete=n=>['trace-limit','uncertain-transfer','custody-gap'].includes(n.status)||n.children?.some(incomplete);
    return {partial:!!partial||traced.some(incomplete),roots:traced};
  },
  // Count only fully eligible scoring weeks and actual Sleeper lineup entries.
  // Exact transaction timestamps do not establish exact lineup-lock timestamps.
  // Leave mixed acquisition/departure weeks out rather than misattribute points.
  ownershipProduction(node,owner,seasonEvidence,asOf=Date.now(),options={}) {
    if(!node.asset.startsWith('player:')||!Number.isFinite(node.acquiredAt)||!Number.isFinite(asOf))return null;
    if(node.custodyGap)return {starts:0,bench:0,points:null,benchPoints:null,benchPointWeeks:0,benchPartial:true,replacementAdjusted:null,pointWeeks:0,covered:0,usage:[],bySeason:[],partial:true};
    const from=node.acquiredAt,until=Math.min(asOf,node.departedAt??node.uncertainAt??asOf),id=node.asset.slice(7);
    let starts=0,bench=0,points=0,pointWeeks=0,covered=0,missing=0,excluded=0;
    let benchPoints=0,benchPointWeeks=0,benchMissing=0;
    const bySeason=[],usage=[];
    let partial=node.status==='uncertain-transfer'||node.status==='trace-limit';
    for(const s of [...seasonEvidence].sort((a,b)=>a.season-b.season)){
      const y=Number(s.season),sep1=new Date(Date.UTC(y,8,1)),kickoff=Date.UTC(y,8,1+(8-sep1.getUTCDay())%7+3);
      if(until<=kickoff||from>=Date.UTC(y+1,1,1))continue;
      const through=Math.min(s.through,Vault.historicalCompletedWeeks(y,until));
      if(!Number.isInteger(through)||through<1)continue;
      const startWeek=Number(s.settings?.start_week??1);
      const fromWeek=from<kickoff?null:Math.floor((from-kickoff)/(7*86400000))+1;
      const fromWeekComplete=fromWeek==null?null:kickoff+(fromWeek-1)*7*86400000+5*86400000+12*3600000;
      const first=Math.max(startWeek,Vault.firstFullWeek(y,from));
      if(fromWeek!=null&&from<fromWeekComplete&&fromWeek>=startWeek&&fromWeek<=through)excluded++;
      if(first>through)continue;
      const rid=s.rosterByOwner.get(String(owner));
      if(s.missingWeeks?.length||rid==null){partial=true;missing+=through-first+1;continue;}
      const result={season:y,starts:0,bench:0,points:0,benchPoints:0,covered:0,pointWeeks:0,benchPointWeeks:0,benchMissing:0};
      for(let w=first;w<=through;w++){
        const rows=s.matchups.get(w),m=Array.isArray(rows)?rows.find(x=>String(x.roster_id)===String(rid)):null;
        if(!Array.isArray(m?.starters)||!Array.isArray(m?.players)){missing++;partial=true;continue;}
        const started=m.starters.map(String).includes(id),held=m.players.map(String).includes(id);
        if(!started&&!held){missing++;partial=true;continue;}
        covered++;result.covered++;
        const value=m.players_points?.[id];
        usage.push({season:y,week:w,started,points:Number.isFinite(value)?value:null});
        if(started){starts++;result.starts++;const v=m.players_points?.[id];if(Number.isFinite(v)){points+=v;result.points+=v;pointWeeks++;result.pointWeeks++;}else{missing++;partial=true;}}
        else{
          bench++;result.bench++;
          const v=m.players_points?.[id];
          if(Number.isFinite(v)){benchPoints+=v;result.benchPoints+=v;benchPointWeeks++;result.benchPointWeeks++;}
          else{benchMissing++;result.benchMissing++;}
        }
      }
      if(result.covered)bySeason.push(result);
    }
    // Optional replacement-adjusted production uses the caller's existing
    // positional replacement levels (never a new baseline invented here).
    let replacementAdjusted=null;
    const levels=options?.replacementLevels;
    if(levels&&typeof levels==='object'){
      const playersDb=options.playersDb||options.players||{};
      let rStarts=0,rBench=0,eligibleStarts=0,eligibleBench=0,rMissing=0,rPartial=partial;
      const p=playersDb[String(id)]||{};
      const pos=typeof options.posOf==='function'?options.posOf(String(id),p):Vault.fantasyPos(p.position||'',`${p.first_name||''} ${p.last_name||''}`.trim());
      const rawLevel=levels[pos];
      const level=rawLevel!=null&&rawLevel!==''&&Number.isFinite(Number(rawLevel))?Number(rawLevel):NaN;
      for(const u of usage){
        if(!Number.isFinite(level)){rMissing++;continue;}
        if(u.points===null||!Number.isFinite(u.points)){rMissing++;rPartial=true;continue;}
        const surplus=u.points-level;
        if(u.started){eligibleStarts++;rStarts+=surplus;}
        else{eligibleBench++;rBench+=surplus;}
      }
      const raStatus=(eligibleStarts+eligibleBench)===0?'unavailable':((rMissing||partial)?'partial':'known');
      const raAvailable=raStatus!=='unavailable';
      replacementAdjusted={status:raStatus,starter:raAvailable&&eligibleStarts?rStarts:(raAvailable?0:null),bench:raAvailable&&eligibleBench?rBench:(raAvailable?0:null),total:raAvailable?rStarts+rBench:null,eligibleStarts,eligibleBench,missing:rMissing,partial:!!rPartial||!!partial,position:pos||null,replacementLevel:Number.isFinite(level)?level:null,basis:'observed points minus positional replacement level; only fully observed usage weeks included'};
    }
    return {starts,bench,points:pointWeeks||(!starts&&covered)?points:null,benchPoints:benchMissing?null:benchPoints,pointWeeks,benchPointWeeks,benchPartial:benchMissing>0,covered,missing,excluded,partial,bySeason,usage,from,until:node.departedAt??null,replacementAdjusted};
  },
  // Include only a direct transfer or the selection made with that pick.
  // Subsequent trades have their own rows, even for a shared package.
  strategicUsage(g,side,books,evidence) {
    const rows=[];
    if(g.tx?._ownerAttributionUncertain)return rows;
    for(const root of g.assetLineage?.[side]?.roots||[]){
      const nodes=root.status==='drafted'&&!root.shared?root.children||[]:[root];
      for(const n of nodes){
        if(!n.asset.startsWith('player:')||!n.production)continue;
        const id=n.asset.slice(7),p=n.production;
        const played=(season,week)=>{
          const book=books.get(season),stats=book?.players?.[id]?.w?.[week];
          const k=book?.keys?.indexOf('gp');
          const gp=k>=0&&Number(book.season)===season&&stats?.length===book.keys.length+3?stats[k+3]:null;
          return gp===1?true:gp===0?false:null;
        };
        const usage=(p.usage||[]).map(w=>({...w,played:played(w.season,w.week)}));
        // Common regular-season follow-up regardless of subsequent owners.
        // A zero fantasy score alone proves neither participation nor absence.
        const y=Number(g.tx.season),from=Math.max(g.created,n.acquiredAt);
        const first=Math.max(Number(evidence?.settings?.start_week??1),Vault.firstFullWeek(y,from));
        const follow=[];
        if(Number(evidence?.season)===y&&Number.isFinite(from)){
          for(let week=first;week<=evidence.through;week++){
            const scores=new Set((evidence.matchups.get(week)||[]).map(r=>r.players_points?.[id]).filter(Number.isFinite));
            follow.push({week,played:played(y,week),points:scores.size===1?[...scores][0]:null});
          }
        }
        rows.push({id,name:n.name,pick:n===root?null:root.asset,from:n.acquiredAt,until:n.departedAt,
          status:n.status,custodyGap:n.custodyGap,next:n.downstreamTrade?.id,partial:!!(p.partial||g.assetLineage[side].partial),usage,follow});
      }
    }
    return rows;
  },
  // The mixed transaction week is NOT eligible for the paired counterfactual,
  // but Sleeper's completed matchup row proves who actually started each asset.
  // Keep actual credited production separate from estimated net lineup gain.
  tradeWeekUsage(g,evidence) {
    const tx=g.tx,at=g.created,y=Number(tx?.season);
    if(!evidence||tx._ownerAttributionUncertain||!Number.isFinite(at)||Number(evidence.season)!==y)return null;
    const sep1=new Date(Date.UTC(y,8,1)),kickoff=Date.UTC(y,8,1+(8-sep1.getUTCDay())%7+3);
    if(at<kickoff)return null;
    const week=Vault.historicalCompletedWeeks(y,at)+1;
    if(week<Number(evidence.settings?.start_week??1)||week>Math.max(evidence.through||0,evidence.playoffThrough||0))return null;
    const teams=[g.teamA,g.teamB],rids=teams.map(t=>String(evidence.rosterByOwner.get(String(t.rosterId))));
    const rows=evidence.matchups.get(week);
    if(!Array.isArray(rows)||rids.some(id=>!rows.some(r=>String(r.roster_id)===id)))return null;
    const assets=Object.entries(tx.adds||{}).flatMap(([id,recipient])=>{
      const i=teams.findIndex(t=>String(t.rosterId)===String(recipient));
      if(i<0)return [];
      const seen=rows.filter(r=>Array.isArray(r.starters)&&Array.isArray(r.players)&&(r.starters.map(String).includes(id)||r.players.map(String).includes(id)));
      if(seen.length!==1)return [{id,recipient:i===0?'A':'B',status:'uncertain',credited:null,points:null}];
      const row=seen[0],k=rids.indexOf(String(row.roster_id)),start=row.starters.map(String).indexOf(id);
      const v=row.players_points?.[id],fallback=start>=0?row.starters_points?.[start]:null;
      return [{id,recipient:i===0?'A':'B',credited:k===0?'A':k===1?'B':null,status:start>=0?'started':'bench',points:Number.isFinite(v)?v:Number.isFinite(fallback)?fallback:null}];
    });
    return assets.length?{week,assets}:null;
  },
  // Actual points credited to the receiving manager, while they owned each
  // directly acquired player. Bench points and outgoing-player scores are not
  // counted as points gained. No overlap with the separate full-week usage.
  tradeStarterReturn(g,s) {
    const roots=g.assetLineage?.[s]?.roots?.filter(n=>n.asset.startsWith('player:'))||[];
    if(!roots.length)return null;
    const assets=roots.map(n=>{
      const id=n.asset.slice(7),p=n.production,w=g.tradeWeekUsage?.assets?.find(a=>a.id===id&&a.recipient===s);
      const started=w?.credited===s&&w.status==='started',bench=w?.credited===s&&w.status==='bench';
      const pointsKnown=Number.isFinite(p?.points)||started&&Number.isFinite(w.points)||bench;
      return {id,name:n.name,starts:(p?.starts||0)+(started?1:0),bench:(p?.bench||0)+(bench?1:0),
        points:pointsKnown?(p?.points||0)+(started&&Number.isFinite(w.points)?w.points:0):null,
        covered:(p?.covered||0)+(started||bench?1:0),
        partial:!!(p?.partial||g.assetLineage?.[s]?.partial||started&&!Number.isFinite(w.points)||w?.status==='uncertain')};
    });
    const covered=assets.filter(a=>a.covered);
    return {assets,starts:assets.reduce((n,a)=>n+a.starts,0),bench:assets.reduce((n,a)=>n+a.bench,0),
      points:covered.length&&covered.every(a=>Number.isFinite(a.points))?covered.reduce((n,a)=>n+a.points,0):null,
      partial:assets.some(a=>a.partial)||covered.length!==assets.length};
  },
  tradeSeasonContext(g,evidence) {
    if(!evidence||g.tx?._ownerAttributionUncertain)return null;
    const {settings,season,matchups}=evidence,spots=Number(settings?.playoff_teams),start=Number(settings?.playoff_week_start),n=evidence.expectedRosters;
    const historicalIds=matchups.get(Number(settings?.start_week??1))?.map(r=>r.roster_id)||[];
    const regularEnd=start-1;
    const finalStandings=historicalIds.length===n&&evidence.through===regularEnd?Vault.historicalStandings(historicalIds,matchups,regularEnd,settings):null;
    // The published bracket may include commissioner adjustments. Read
    // these for actual results only. They must never enter pre-trade draws.
    const rules=Vault.postseasonRules(settings||{},n,historicalIds.map(id=>settings?.divisionByRoster?.[id]));
    const bracket=Array.isArray(evidence.bracket)?evidence.bracket:[];
    const entrants=r=>bracket.filter(b=>Number(b.r)===r&&(b.p==null||Number(b.p)===1))
      .flatMap(b=>[b.t1,b.t2]).filter(x=>x!=null).map(String);
    const opening=entrants(1),byeTeams=[...new Set(entrants(2).filter(id=>!opening.includes(id)))];
    const complete=rules&&opening.length===rules.spots-rules.byes&&new Set(opening).size===opening.length&&
      byeTeams.length===rules.byes&&[...opening,...byeTeams].every(id=>finalStandings?.has(id));
    const weeks=rules?.rounds.at(-1)||[];
    const final=rules&&evidence.playoffThrough>=weeks.at(-1)&&bracket.find(b=>Number(b.p)===1&&Number(b.r)===rules.rounds.length&&b.w!=null&&b.l!=null);
    const margin=final&&weeks.map(w=>{
      const rows=Vault.scoredRows(matchups.get(w)),a=rows?.find(x=>String(x.roster_id)===String(final.w)),b=rows?.find(x=>String(x.roster_id)===String(final.l));
      return a?.matchup_id!=null&&a.matchup_id===b?.matchup_id&&Number.isFinite(a.points)&&Number.isFinite(b.points)?Math.round(a.points*100)-Math.round(b.points*100):null;
    });
    const verified=margin&&margin.every(Number.isFinite)&&margin.reduce((a,b)=>a+b,0)>0;
    return Object.fromEntries(['A','B'].map((s,i)=>{
      const rid=String(evidence.rosterByOwner.get(String(g['team'+s]?.rosterId))),before=g.tx._historicalContention?.[i],end=finalStandings?.get(rid);
      return [s,{season,n,spots,prior:before?{place:n-before.rank+1,wins:before.wins,ties:before.ties,weeks:before.completed,points:before.points,eliminated:before.eliminated}:null,
        finalPlace:end?n-end.rank+1:null,bracket:complete?(byeTeams.includes(rid)?'First-round bye':opening.includes(rid)?'First round':'Outside playoff field'):null,title:verified?(rid===String(final.w)?'champion':rid===String(final.l)?'runner-up':'not champion'):null}];
    }));
  },
  // These are retrospective pre-trade simulations, never archived odds. The
  // strength estimate uses only prior games and a verified pre-trade roster;
  // the schedule uses pairings only, not any later scores.
  historicalTitleInput(g,rows,sides,evidence,weeks) {
    const settings=evidence?.settings,start=Number(settings?.playoff_week_start),spots=Number(settings?.playoff_teams);
    const year=Number(g.tx.season),n=rows?.length||0;
    const rules=settings&&rows&&Vault.postseasonRules(settings,n,rows.map(r=>settings.divisionByRoster?.[r.id]));
    if(!rules||settings.playoff_round_type==null||!Number.isInteger(start)||!g.tx._rosterReplay?.rosterIdsBefore||
      n!==evidence.expectedRosters||n<4||weeks-rules.first+1<3||weeks>=start||
      evidence.missingWeeks?.length||rows.some(r=>!r.scoreable||!(r.now>0)))return null;
    const sep1=new Date(Date.UTC(year,8,1)),kickoff=Date.UTC(year,8,1+(8-sep1.getUTCDay())%7+3);
    if(g.created>=kickoff+(start-1)*7*86400000)return null;
    const ids=rows.map(r=>String(r.id)),standings=Vault.historicalStandings(ids,evidence.matchups,weeks,settings);
    if(!standings)return null;
    const schedule=[];
    for(let week=weeks+1;week<start;week++){
      const match=evidence.matchups.get(week);
      if(!Array.isArray(match)||match.length!==n||new Set(match.map(r=>String(r.roster_id))).size!==n||match.some(r=>!standings.has(String(r.roster_id))||r.matchup_id==null))return null;
      const pairs=new Map();
      for(const r of match){const a=pairs.get(r.matchup_id)||[];a.push(String(r.roster_id));pairs.set(r.matchup_id,a);}
      if([...pairs.values()].some(a=>a.length!==2))return null;
      schedule.push({week,pairs:[...pairs.values()]});
    }
    const median=Number(settings.league_average_match)===1;
    const teams=rows.map(r=>{const t=standings.get(String(r.id));return {rosterId:String(r.id),opt:r.now,record:{wins:t.wins,ties:t.ties,losses:t.losses,fpts:t.points,fptsAgainst:t.against,division:t.division}};});
    const participants=g.tx._rosterReplay.rosterIdsBefore.map(String);
    if(participants.length!==2||new Set(participants).size!==2||participants.some(id=>!standings.has(id))||sides.some(s=>!Number.isFinite(s.healthyDelta)))return null;
    return {teams,schedule,settings:{playoff_teams:spots,league_average_match:median?1:0,playoff_week_start:start,
      start_week:rules.first,playoff_seed_type:rules.reseed?1:0,playoff_round_type:Number(settings.playoff_round_type),
      divisions:Number(settings.divisions??0)},participants,deltas:sides.map(s=>s.healthyDelta),weeks:weeks-rules.first+1};
  },
  // Shared by historical views and the local export. Raw draws avoid importing odds
  // calibration fitted on other seasons into a historical comparison.
  strategicOdds(input,trials=2000) {
    if(!input)return null;
    const {settings,schedule,participants,deltas,weeks,availability}=input;
    const opts={seed:20261218,trials,rawResearch:true};
    const teams=input.teams.map(t=>availability?{...t,optByWeek:new Map(availability.before[t.rosterId])}:t);
    const rules=Vault.postseasonRules(settings,teams.length,teams.map(t=>t.record.division));
    if(!rules)return null;
    const ids=new Set(teams.map(t=>t.rosterId));
    if(ids.size!==teams.length||participants.length!==2||new Set(participants).size!==2||
      participants.some(id=>!ids.has(id))||deltas.length!==2||!deltas.every(Number.isFinite))return null;
    for(const {pairs} of schedule){
      const played=pairs.flat();
      if(pairs.some(pair=>pair.length!==2)||played.length!==ids.size||new Set(played).size!==ids.size||played.some(id=>!ids.has(id)))return null;
    }
    const before=Vault.simulateSeason(teams,{settings},schedule,opts);
    const strengthDelta=new Map(participants.map((id,i)=>[id,availability?
      {byWeek:new Map(availability.delta[i]),avg:deltas[i]}:deltas[i]]));
    const after=Vault.simulateSeason(teams,{settings},schedule,{...opts,strengthDelta});
    return Object.fromEntries(participants.map((id,i)=>{
      const a=before.get(id),b=after.get(id);
      return [i?'B':'A',{weeks,trials,rules,injuryDate:availability?.date||null,playoffs:[a.playoffPct,b.playoffPct],
        bye:[a.byePct,b.byePct],title:[a.championshipPct,b.championshipPct]}];
    }));
  },
  tradeTitleOutlook(g) {
    if(g._titleOutlookComputed)return g._titleOutlookResult??null;
    g._titleOutlookComputed=true;
    const x=g.titleOutlookInput;if(!x)return null;
    try{
      const odds=Vault.strategicOdds(x);
      if(!odds)return null;
      g._titleOutlookResult=Object.fromEntries(Object.entries(odds).map(([side,q])=>[side,{
        ...q,before:q.title[0],after:q.title[1],playoffsBefore:q.playoffs[0],playoffsAfter:q.playoffs[1]
      }]));
      return g._titleOutlookResult;
    }catch(e){console.warn('Historical title outlook unavailable',e);return null;}
  },
  // Sensitivity only. Preserve every unaffected observed starter in the
  // original slot, then refill only vacated slots with the hindsight optimum.
  // No waiver fills, unknown scores, improvised zeroes or implied manager intent.
  fixedStarterScenario(row,remove,restore,playersDb,slots,points) {
    if(row.custom_points!=null||!Array.isArray(row.starters)||row.starters.length!==slots.length)return null;
    const starters=row.starters.map(String),gone=new Set(remove),fixed=new Set(),vacancies=[];
    if(new Set(starters).size!==slots.length)return null;
    let lost=0,observed=0;
    for(const [i,id] of starters.entries()){
      if(!Vault.slotAllows(slots[i]).includes(playersDb[id]?.position)||!Number.isFinite(points.get(id)))return null;
      observed+=points.get(id);
      if(gone.has(id)){vacancies.push(slots[i]);lost+=points.get(id);}
      else fixed.add(id);
    }
    if(Math.abs(observed-row.points)>.011)return null;
    if(!vacancies.length)return {without:row.points,filled:0};
    const candidates=[];
    for(const id of new Set([...row.players.map(String),...restore])){
      if(gone.has(id)||fixed.has(id))continue;
      const pos=playersDb[id]?.position;
      if(!vacancies.some(s=>Vault.slotAllows(s).includes(pos)))continue;
      if(!Number.isFinite(points.get(id)))return null;
      candidates.push({id,pos,ppg:points.get(id)});
    }
    // Prioritize a full legal lineup, including negative actual scores.
    const bonus=1+candidates.reduce((n,p)=>n+Math.abs(p.ppg),0);
    const result=Vault.bestSlotAssignment(candidates,vacancies,p=>p.ppg+bonus);
    if(result.starters.length!==vacancies.length||result.starters.some(p=>p.id==null))return null;
    const gained=result.starters.reduce((n,p)=>n+points.get(p.id),0);
    return {without:Vault.scenarioScore(row.points-lost+gained),filled:vacancies.length};
  },
  // Both rosters use the league's recorded per-player fantasy scores and
  // season-specific lineup slots. This is a retrospective opportunity estimate,
  // not a claim that the manager would have chosen an optimal lineup.
  realizedTradeImprovement(g,evidence,events,playersDb,slots) {
    const unavailable=(reason,extra={})=>({reason,weeks:0,...extra});
    const tx=g.tx,at=g.created,y=Number(tx?.season);
    if(!evidence||Number(evidence.season)!==y||!Number.isFinite(at)||tx._ownerAttributionUncertain||!Array.isArray(slots)||!slots.length||slots.some(s=>!Vault.slotAllows(s).every(p=>['QB','RB','WR','TE'].includes(p))))return unavailable('configuration-or-owner');
    const ids=[g.teamA?.rosterId,g.teamB?.rosterId].map(String);
    if(ids[0]===ids[1]||ids.some(id=>!evidence.rosterByOwner.has(id)))return unavailable('roster-mapping');
    const incoming=ids.map(r=>Object.entries(tx.adds||{}).filter(([,v])=>String(v)===r).map(([id])=>String(id)));
    if(!incoming.flat().length)return unavailable('no-player-exchange');
    if(incoming.flat().length!==Object.keys(tx.adds||{}).length)return unavailable('unmapped-player-transfer');
    if(evidence.missingWeeks?.length)return unavailable('missing-transaction-weeks');
    const exit=(events||[]).filter(e=>Number.isFinite(e.at)&&e.at>at&&ids.some((r,i)=>String(e.owner)===r&&((e.sent||[]).some(a=>a.startsWith('player:')&&incoming[i].includes(a.slice(7)))||(e.received||[]).some(a=>a.startsWith('player:')&&incoming[1-i].includes(a.slice(7)))))).reduce((first,e)=>Math.min(first,e.at),Infinity);
    const sep1=new Date(Date.UTC(y,8,1)),kickoff=Date.UTC(y,8,1+(8-sep1.getUTCDay())%7+3);
    const start=Math.max(evidence.fromWeek||1,Number(evidence.settings?.start_week??1),Vault.firstFullWeek(y,at));
    const end=Math.min(evidence.through,Number.isFinite(exit)?Vault.historicalCompletedWeeks(y,exit):evidence.through);
    const context={start,end,exit:Number.isFinite(exit)?exit:null,includesPicks:!!tx.draft_picks?.length};
    if(!Number.isInteger(end)||start>end)return unavailable('no-complete-ownership-weeks',context);
    const allowed=new Set(slots.flatMap(s=>Vault.slotAllows(s)));
    const pname=id=>{const p=playersDb?.[id]||{};return [p.first_name,p.last_name].filter(Boolean).join(' ')||p.name||('Player '+id);};
    const canReplace=(inPos,outPos)=>!!inPos&&!!outPos&&(inPos===outPos||slots.some(s=>{const a=Vault.slotAllows(s);return a.includes(inPos)&&a.includes(outPos);}));
    const rosterLineup=list=>list.filter(s=>s.id!=null).map(s=>({id:String(s.id),name:s.name||pname(s.id),pos:s.pos,slot:s.slot,points:Number(s.ppg)}));
    const sums=[{with:0,without:0},{with:0,without:0}],weekly=[];
    const transfers=incoming.flatMap((pids,i)=>pids.map(id=>({id,recipient:i}))),assetTotals=transfers.map(t=>({...t,A:{head:0,median:0,points:0},B:{head:0,median:0,points:0}}));
    let assetWeeks=0,assetSkipped=0;
    const record=()=>({wins:0,losses:0,ties:0,medianWins:0,medianLosses:0,medianTies:0});
    const records=ids.map(()=>({actual:record(),without:record()}));
    let missing=0,recordWeeks=0,endedOnMismatch=false;
    for(let w=start;w<=end;w++){
      const rows=Vault.scoredRows(evidence.matchups.get(w));
      if(!Array.isArray(rows)){missing++;continue;}
      const pair=ids.map(id=>rows.find(r=>String(r.roster_id)===String(evidence.rosterByOwner.get(id))));
      if(pair.some(r=>!Array.isArray(r?.players)||!Array.isArray(r?.starters))){missing++;continue;}
      // A playoff bye (or other schedule gap) has no game to replay. Do not count
      // its lineup as a covered week or let it add points to a win estimate.
      if(evidence.playoffs&&pair.some(r=>r.matchup_id==null))continue;
      const pools=pair.map(r=>new Set([...r.players,...r.starters].filter(id=>id!=null&&String(id)!=='0').map(String)));
      if(pools.some((p,i)=>incoming[i].some(id=>!p.has(id))||incoming[1-i].some(id=>p.has(id)))){endedOnMismatch=true;break;}
      const points=new Map(),conflicts=new Set();
      for(const row of rows)for(const [id,v] of Object.entries(row.players_points||{})){
        if(!Number.isFinite(v))continue;
        if(points.has(id)&&points.get(id)!==v)conflicts.add(id);
        points.set(id,v);
      }
      const lineupCache=new Map();
      const lineup=pool=>{
        const key=[...pool].sort().join(',');if(lineupCache.has(key))return lineupCache.get(key);
        const list=[];
        for(const id of pool){
          const pos=playersDb[id]?.position;
          if(!pos)return null;
          if(!allowed.has(pos))continue;
          if(!points.has(id)||conflicts.has(id))return null;
          list.push({id,pos,ppg:points.get(id),name:pname(id)});
        }
        const result=Vault.bestSlotAssignment(list,slots,p=>p.ppg);
        const value={total:result.total,starters:rosterLineup(result.starters)};lineupCache.set(key,value);return value;
      };
      const sides=pools.map((pool,i)=>{
        const alternative=new Set(pool);
        for(const id of incoming[i])alternative.delete(id);
        for(const id of incoming[1-i])alternative.add(id);
        const withTrade=lineup(pool),without=lineup(alternative);
        if(!withTrade||!without)return null;
        return {with:withTrade.total,without:without.total,delta:withTrade.total-without.total,withLineup:withTrade,withoutLineup:without};
      });
      if(sides.some(s=>!s)){missing++;continue;}
      const weekDetail=s=>{
        const i=s==='A'?0:1,r=pair[i];
        const actualStarters=(r.starters||[]).map((id,k)=>{
          const sid=String(id);if(sid==='0'||!playersDb[sid])return null;
          const v=Number.isFinite(r.players_points?.[id])?r.players_points[id]:Number.isFinite(points.get(sid))?points.get(sid):null;
          return {id:sid,name:pname(sid),pos:playersDb[sid]?.position||null,slot:slots[k]||null,points:v};
        }).filter(Boolean);
        const withDesc=sides[i].withLineup.starters,withoutDesc=sides[i].withoutLineup.starters;
        const withIds=new Set(withDesc.map(x=>x.id)),withoutIds=new Set(withoutDesc.map(x=>x.id)),actualIds=new Set(actualStarters.map(x=>x.id));
        const addedInWith=withDesc.filter(x=>!withoutIds.has(x.id));
        const addedInWithout=withoutDesc.filter(x=>!withIds.has(x.id));
        const playerFact=id=>{
          const pos=playersDb[id]?.position||null,pts=Number.isFinite(points.get(id))?points.get(id):null;
          const withStarter=withDesc.find(x=>x.id===id)||null;
          const outStarter=withoutDesc.find(x=>x.id===id)||null;
          const eligibleActual=actualStarters.filter(x=>x.id!==id&&canReplace(pos,x.pos)).sort((a,b)=>Number(a.points)-Number(b.points)||String(a.id).localeCompare(String(b.id)));
          const displaced=withStarter?addedInWithout:[];
          return {id,name:pname(id),pos,points:pts,actualStarter:actualIds.has(id),withStarter:!!withStarter,withoutStarter:!!outStarter,
            slot:withStarter?.slot||outStarter?.slot||null,displaced,replacement:addedInWith[0]||null,
            marginalActualStarter:actualIds.has(id)?null:(eligibleActual[0]||null)};
        };
        return {side:s,week:w,actualStarters,withStarters:withDesc,withoutStarters:withoutDesc,
          addedInWith,addedInWithout,
          incoming:incoming[i].map(playerFact),outgoing:incoming[1-i].map(playerFact)};
      };
      const week={week:w,A:sides[0].delta,B:sides[1].delta,details:{A:weekDetail('A'),B:weekDetail('B')}};
      weekly.push(week);
      for(let i=0;i<2;i++){sums[i].with+=sides[i].with;sums[i].without+=sides[i].without;}
      // Preserve observed lineup inefficiency as a scenario assumption.
      // Update both partners together, including head-to-head matchups and
      // the entire league's median. Never substitute generic PPR scoring.
      if(!evidence.settings||rows.length!==evidence.expectedRosters||new Set(rows.map(r=>String(r.roster_id))).size!==rows.length||rows.some(r=>!Number.isFinite(r.points)||r.matchup_id==null))continue;
      const actual=new Map(rows.map(r=>[String(r.roster_id),r.points]));
      const alternate=new Map(actual);
      pair.forEach((r,i)=>alternate.set(String(r.roster_id),Vault.scenarioScore(r.points-sides[i].delta)));
      const matchups=new Map();
      for(const r of rows){const list=matchups.get(r.matchup_id)||[];list.push(String(r.roster_id));matchups.set(r.matchup_id,list);}
      if([...matchups.values()].some(p=>p.length!==2))continue;
      const median=m=>{const a=[...m.values()].sort((a,b)=>a-b);return (a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])/2;};
      const aMedian=median(actual),bMedian=median(alternate),hasMedian=!evidence.playoffs&&Number(evidence.settings.league_average_match)===1;
      const compare=(rec,x,y,med)=>{const k=x>y?'wins':x<y?'losses':'ties';rec[med?'median'+k[0].toUpperCase()+k.slice(1):k]++;return x>y?1:x<y?0:.5;};
      recordWeeks++;
      pair.forEach((r,i)=>{
        const rid=String(r.roster_id),opp=matchups.get(r.matchup_id).find(id=>id!==rid);
        const a=compare(records[i].actual,actual.get(rid),actual.get(opp),false),b=compare(records[i].without,alternate.get(rid),alternate.get(opp),false);
        const am=hasMedian?compare(records[i].actual,actual.get(rid),aMedian,true):0,bm=hasMedian?compare(records[i].without,alternate.get(rid),bMedian,true):0;
        week[i?'recordB':'recordA']={opponent:opp,actual:actual.get(rid),without:alternate.get(rid),opponentActual:actual.get(opp),opponentWithout:alternate.get(opp),headToHeadDelta:a-b,medianDelta:am-bm,headActual:a,headWithout:b,medianActual:hasMedian?am:null,medianWithout:hasMedian?bm:null,medianTargetActual:hasMedian?aMedian:null,medianTargetWithout:hasMedian?bMedian:null};
      });
      const fixed=pair.map((r,i)=>Vault.fixedStarterScenario(r,incoming[i],incoming[1-i],playersDb,slots,points));
      if(fixed.every(Boolean)){
        const scores=new Map(actual);
        pair.forEach((r,i)=>scores.set(String(r.roster_id),fixed[i].without));
        const mid=median(scores),win=(x,y)=>x>y?1:x<y?0:.5;
        pair.forEach((r,i)=>{
          const rec=week[i?'recordB':'recordA'],x=fixed[i].without;
          rec.fixedStarters={...fixed[i],delta:Vault.scenarioScore(r.points-x),
            headDelta:rec.headActual-win(x,scores.get(rec.opponent)),medianDelta:hasMedian?rec.medianActual-win(x,mid):null};
        });
      }
      // Attribute the direct package's weekly effect to each transferred player,
      // reversing subsets of the original player transfers. Both sides, opponents
      // and the median move together. Shares sum to the package estimate, not
      // to the manager portfolio (which allocates overlapping deals separately).
      // Cap exact subset work on mobile; larger packages retain the package result.
      if(transfers.length<=6&&new Set(transfers.map(t=>t.id)).size===transfers.length){
        const cache=new Map(),win=(x,z)=>x>z?1:x<z?0:.5;
        const scenario=mask=>{
          if(cache.has(mask))return cache.get(mask);
          const alternatePools=pools.map(p=>new Set(p));
          transfers.forEach((t,k)=>{if(mask&(1<<k)){alternatePools[t.recipient].delete(t.id);alternatePools[1-t.recipient].add(t.id);}});
          const scores=new Map(actual);
          for(let i=0;i<2;i++){const l=lineup(alternatePools[i]);if(!l){cache.set(mask,null);return null;}const value=l.total;const rid=String(pair[i].roster_id);scores.set(rid,Vault.scenarioScore(actual.get(rid)+value-sides[i].with));}
          const med=median(scores),values=pair.map(r=>{const rid=String(r.roster_id),opp=matchups.get(r.matchup_id).find(id=>id!==rid);return {head:win(scores.get(rid),scores.get(opp)),median:hasMedian?win(scores.get(rid),med):0,points:scores.get(rid)};});
          cache.set(mask,values);return values;
        };
        const allocations=[0,1].map(i=>Vault.allocateTradeMarginals(transfers.length,mask=>scenario(mask)?.[i]??null));
        if(allocations.every(Boolean)){
          assetWeeks++;
          for(let k=0;k<transfers.length;k++)for(let i=0;i<2;i++)for(const field of ['head','median','points'])assetTotals[k][i?'B':'A'][field]+=allocations[i].alloc[k][field];
        }else assetSkipped++;
      }else assetSkipped++;
    }
    if(!weekly.length)return unavailable('no-scoreable-paired-weeks',{...context,missing,endedOnMismatch});
    const side=(r,i)=>({withPpg:r.with/weekly.length,withoutPpg:r.without/weekly.length,deltaPpg:(r.with-r.without)/weekly.length,totalDelta:r.with-r.without,record:recordWeeks?records[i]:null});
    return {...context,weeks:weekly.length,recordWeeks,missing,endedOnMismatch,weekly,A:side(sums[0],0),B:side(sums[1],1),assetAttribution:{weeks:assetWeeks,skipped:assetSkipped,method:'exact player-transfer marginal shares',assets:assetWeeks?assetTotals:[]}};
  },
  // Results are individual scored contests, not fractional trade credit.
  gameLedgerSummary(games) {
    const out={games:0,actualWins:0,withoutWins:0,gained:0,lost:0,tieChanges:0,net:0,changed:[]};
    for(const g of games){if(![0,.5,1].includes(g.actual)||![0,.5,1].includes(g.without))continue;
      out.games++;out.actualWins+=Number(g.actual===1);out.withoutWins+=Number(g.without===1);out.net+=g.actual-g.without;
      if(g.actual!==g.without){out.changed.push(g);if(g.actual===1&&g.without===0)out.gained++;else if(g.actual===0&&g.without===1)out.lost++;else out.tieChanges++;}
    }return out;
  },
  tradeGameLedger(g,side,regular,playoff) {
    const games=[],k=side==='A'?'recordA':'recordB',owner=g['team'+side]?.rosterId,year=Number(g.tx?.season);
    for(const [r,ev,post] of [[g.realizedImprovement,regular,false],[g.playoffImprovement,playoff,true]])for(const w of r?.weekly||[]){
      const x=w[k];if(!x)continue;
      const match=post?Vault.verifiedPlayoffMatch(w.week,owner,ev):null;if(post&&!match)continue;
      const common={year,week:w.week,phase:post?'playoff':'regular',championship:!!match?.championship,scoreActual:x.actual,scoreWithout:x.without};
      games.push({...common,kind:'head-to-head',opponent:x.opponent,actual:x.headActual,without:x.headWithout,targetActual:x.opponentActual,targetWithout:x.opponentWithout});
      if(!post&&x.medianActual!==null)games.push({...common,kind:'median',actual:x.medianActual,without:x.medianWithout,targetActual:x.medianTargetActual,targetWithout:x.medianTargetWithout});
    }
    return {...Vault.gameLedgerSummary(games),weekly:games};
  },
  portfolioGameLedger(regular,playoffs) {
    const games=[];
    for(const [p,post] of [[regular,false],[playoffs,true]])for(const w of p?.weekly||[]){
      const common={year:w.year,week:w.week,phase:post?'playoff':'regular',championship:w.championship,trades:w.trades};
      games.push({...common,kind:'head-to-head',actual:w.with.head,without:w.without.head});
      if(!post&&w.hasMedian)games.push({...common,kind:'median',actual:w.with.median,without:w.without.median});
    }return Vault.gameLedgerSummary(games);
  },
  // Only observations dated before completion; do not use future knowledge in timing.
  tradeTimingIndex(snapshots,grades,isSF,bonusRecTe,now=Date.now(),pickSnapshots=[]) {
    const day=86400000,keys=new Map(),identities=new Map();
    for(const g of grades)for(const a of [...(g.toA||[]),...(g.toB||[])])if(a.type==='player'){
      const key=Vault.normalizeName(a.name);
      if(!key)continue;
      keys.set(key,[]);
      if(a.id!=null){
        if(!identities.has(key))identities.set(key,new Set());
        identities.get(key).add(String(a.id));
      }
    }
    // A single quote series cannot disambiguate two distinct traded players.
    for(const [key,ids] of identities)if(ids.size>1)keys.delete(key);
    const pickKeys=new Map();
    const pickKey=a=>[a.season,a.historicalPickSlot?.round,a.historicalPickSlot?.tier].join('-');
    for(const g of grades)for(const a of [...(g.toA||[]),...(g.toB||[])]){
      if(a.type==='pick'&&a.historicalPickSlot)pickKeys.set(pickKey(a),[]);
    }
    function indexBook(snapshots,keys,field){
      if(!keys.size)return;
      const days=new Map();
      for(const snap of snapshots||[]){
        if(!/^\d{4}-\d{2}-\d{2}$/.test(snap?.date))continue;
        if(!days.has(snap.date))days.set(snap.date,[]);
        days.get(snap.date).push(snap);
      }
      for(const date of [...days.keys()].sort()){
        const at=Date.parse(date+'T23:59:59.999Z');
        if(!Number.isFinite(at)||at>=now||new Date(at).toISOString().slice(0,10)!==date)continue;
        for(const [key,series] of keys){
          const values=new Set();
          for(const snap of days.get(date)){
            const value=Vault.resolveHistoricalValue(snap[field]?.[key],isSF,bonusRecTe);
            if(Number.isFinite(value)&&value>0)values.add(value);
          }
          if(values.size===1)series.push({at,date,value:[...values][0]});
        }
      }
    }
    indexBook(snapshots,keys,'players');
    indexBook(pickSnapshots,pickKeys,'picks');
    const at=(series,t)=>{let a=0,b=series.length-1,k=-1;while(a<=b){const m=(a+b)>>1;if(series[m].at<t){k=m;a=m+1;}else b=m-1;}return k>=0&&t-series[k].at<=7*day?series[k]:null;};
    const pct=(a,b)=>a&&b?100*(b.value/a.value-1):null;
    return (name,t)=>{
      const pick=name?.type==='pick'?name:null;
      const series=(pick?pickKeys.get(pickKey(pick)):keys.get(Vault.normalizeName(name)))||[];
      // Without a verified selection timestamp, stop at the start of the draft class year.
      const expiry=pick?Date.UTC(pick.season,0,1):Infinity;
      const base=t<expiry?at(series,t):null,prior=at(series,t-30*day);
      const range=series.filter(x=>x.at<t&&x.at>t-90*day),low=range.reduce((n,x)=>Math.min(n,x.value),Infinity),high=range.reduce((n,x)=>Math.max(n,x.value),0);
      const covered=range.length>=45&&range.at(-1).at-range[0].at>=70*day;
      const rank=base&&covered?high===low?50:100*(base.value-low)/(high-low):null;
      const latest=now<expiry?at(series,now):null;
      return {base,latest,change:pct(base,latest),prior30:pct(prior,base),priorDate:prior?.date??null,priorAt:prior?.at??null,range:covered?{low,high,days:range.length,position:rank}:null,
        // A pick mark follows one fixed trade-date slot key for its whole
        // history. Slot changes after the trade are never inferred or added.
        slot:pick?{season:Number(pick.season),round:pick.historicalPickSlot?.round??null,tier:pick.historicalPickSlot?.tier??null,
          basis:pick.historicalPickSlot?.basis??null,original:pick.original??null,fixed:true,slotChangesIncluded:false}:null,
        horizons:[7,30,90,365,730].map(days=>{const target=t+days*day,mature=target<=now,value=mature&&target<expiry?at(series,target):null;return {days,mature,value:value?.at>t?value:null,change:value?.at>t?pct(base,value):null};})};
    };
  },
  historicalSaleEvidence(timing) {
    // Report every matured checkpoint separately. Never choose a preferred
    // horizon or mix dates: missing and immature periods stay unknown.
    if(!timing?.base||!(timing.base.value>0))return null;
    const base=timing.base.value;
    const horizons=(timing.horizons||[]).filter(row=>row?.mature&&Number.isFinite(row.change)&&row.value&&Number.isFinite(row.value.value)).map(row=>{
      const valueAfter=row.value.value;
      return {days:row.days,change:row.change,valueAtSale:base,valueAfter,
        avoided:row.change<0?base-valueAfter:0,missed:row.change>0?valueAfter-base:0,
        observedAt:row.value.at??null,observedDate:row.value.date??null};
    });
    if(!horizons.length)return null;
    return {base,belowPriorHigh:!!timing.range&&base<timing.range.high,horizons};
  },
  tradeMarketReturn(g) {
    if(g.valuedAt!=='trade'||g.anyMissingValue)return null;
    const sum=a=>a?.length&&a.every(x=>Number.isFinite(x.value)&&x.value>0)?a.reduce((n,x)=>n+x.value,0):null;
    const A=sum(g.toA),B=sum(g.toB),nowA=sum(g.toAToday),nowB=sum(g.toBToday);
    if([A,B,nowA,nowB].some(x=>x===null))return null;
    return {A:{then:A,now:nowA,change:nowA-A,edge:A-B,edgeNow:nowA-nowB,swing:(nowA-nowB)-(A-B)},B:{then:B,now:nowB,change:nowB-B,edge:B-A,edgeNow:nowB-nowA,swing:(nowB-nowA)-(B-A)}};
  },
  // Track a whole package without assigning the proceeds of unrelated inputs.
  // Current roster/pick ownership is checked independently of the transaction log.
  lineageEventIndex(events) {
    const sorted=[...events].filter(e=>Number.isFinite(e.at)).sort((a,b)=>a.at-b.at),byAsset=new Map(),sentAt=new Map(),byId=new Map();
    for(const e of sorted){
      byId.set(e.id,e);
      if(!sentAt.has(e.at))sentAt.set(e.at,new Map());
      const counts=sentAt.get(e.at);
      for(const a of new Set(e.sent||[]))counts.set(a,(counts.get(a)||0)+1);
      for(const a of new Set([...(e.sent||[]),...(e.received||[])])){
        if(!byAsset.has(a))byAsset.set(a,[]);
        byAsset.get(a).push(e);
      }
    }
    return {sorted,byAsset,sentAt,byId};
  },
  connectedTradeReturn(events,origin,roots,after,holdings,partial=false) {
    const {sorted,byAsset,sentAt}=Array.isArray(events)?Vault.lineageEventIndex(events):events;
    const active=new Set(roots),prior=[],links=[],mixed=[],spells=[],startsAt=new Map(roots.map(asset=>[asset,after]));
    let uncertain=!!partial||!origin||!!origin.uncertain||!roots.length;
    for(const asset of origin?.sent||[]){
      const history=(byAsset.get(asset)||[]).filter(e=>e.at<after);
      const e=history.at(-1);
      if(e&&!e.uncertain&&history.at(-2)?.at!==e.at&&e.received.includes(asset)&&!e.sent.includes(asset))prior.push({asset,id:e.id,at:e.at,kind:e.kind});
    }
    let first=0,last=sorted.length;
    while(first<last){
      const middle=(first+last)>>>1;
      if(sorted[middle].at<after)first=middle+1;else last=middle;
    }
    for(let i=first;i<sorted.length&&active.size;i++){
      const e=sorted[i];
      if(e.id===origin?.id)continue;
      const sent=[...new Set(e.sent||[])],spent=sent.filter(a=>active.has(a));if(!spent.length)continue;
      if(e.at===after||e.uncertain||spent.some(a=>sentAt.get(e.at).get(a)>1)){uncertain=true;spent.forEach(a=>active.delete(a));continue;}
      for(const asset of spent){
        spells.push({asset,acquiredAt:startsAt.get(asset),departedAt:e.at});
        active.delete(asset);
      }
      if(e.kind==='trade'||e.kind==='draft'){
        links.push({id:e.id,kind:e.kind,at:e.at,uncertain:!!e.custodyGap||sent.some(a=>!spent.includes(a))});
        if(e.custodyGap){uncertain=true;continue;}
        if(sent.some(a=>!spent.includes(a))){mixed.push({id:e.id,at:e.at});uncertain=true;continue;}
        for(const a of e.received||[]){
          if(active.has(a)||(sentAt.get(e.at).get(a)||0)>(sent.includes(a)?1:0))uncertain=true;
          active.add(a);startsAt.set(a,e.at);
        }
      }
    }
    const retained=[...active].map(asset=>({asset,held:holdings.has(asset),value:holdings.get(asset)??null}));
    if(retained.some(a=>!a.held||!Number.isFinite(a.value)||a.value<=0))uncertain=true;
    for(const {asset,held} of retained)if(held)spells.push({asset,acquiredAt:startsAt.get(asset)});
    return {prior,links,mixed,retained,spells,partial:uncertain,total:uncertain?null:retained.reduce((n,a)=>n+a.value,0)};
  },
  lineageAccount(connection, paid, evidence, owner, asOf) {
    const investment=paid?.length&&paid.every(a=>Number.isFinite(a.value)&&a.value>0)
      ? paid.reduce((sum,a)=>sum+a.value,0):null;
    const counted=new Set(),seasons=new Map();
    let partial=connection.partial,starts=0,scoredStarts=0,points=0;
    for(const spell of connection.spells||[]){
      const production=Vault.ownershipProduction(spell,owner,evidence,asOf);
      if(!production)continue;
      partial||=production.partial;
      for(const row of production.usage){
        if(!row.started)continue;
        const key=[spell.asset,row.season,row.week].join(':');
        if(counted.has(key))continue;
        counted.add(key);starts++;
        if(!Number.isFinite(row.points)){partial=true;continue;}
        scoredStarts++;points+=row.points;
        seasons.set(row.season,(seasons.get(row.season)||0)+row.points);
      }
    }
    return {investment,starts,scoredStarts,points:scoredStarts?points:null,bySeason:[...seasons].sort(([a],[b])=>a-b),partial};
  },
  // Marginal contributions in win equivalents (head-to-head and median).
  // Exact Shapley values for small portfolios; deterministic order paths for
  // larger ones. Every path telescopes to the same combined outcome.
  allocateTradeMarginals(n,evaluate,{exactLimit=12}={}) {
    // Positive signed 32-bit removal masks support up to 30 trades.
    if(!Number.isInteger(n)||n<1||n>30)return null;
    const full=(1<<n)-1,cache=new Map(),get=mask=>{if(!cache.has(mask))cache.set(mask,evaluate(mask));return cache.get(mask);};
    const actual=get(0),without=get(full);
    if(!actual||!without)return null;
    const keys=['head','median','points'],alloc=Array.from({length:n},()=>({head:0,median:0,points:0}));
    const add=(i,a,b,w)=>{if(!a||!b)return false;for(const k of keys){if(!Number.isFinite(a[k])||!Number.isFinite(b[k]))return false;alloc[i][k]+=(a[k]-b[k])*w;}return true;};
    // Default exact Shapley covers up to 12 active trades (4,096 subset
    // scenarios, forbidding asymmetric shares between equivalent contributors).
    // Offline diagnostics can explicitly request up to 16,384 scenarios
    // (exactLimit up to 14); larger portfolios keep the labeled approximation.
    const exact=n<=(Number.isInteger(exactLimit)?Math.min(14,Math.max(0,exactLimit)):12);
    if(exact){
      const fact=[1];for(let i=1;i<=n;i++)fact[i]=fact[i-1]*i;
      for(let mask=0;mask<=full;mask++){
        let count=0;for(let x=mask;x;x&=x-1)count++;
        if(count===n)continue;
        const weight=fact[count]*fact[n-count-1]/fact[n];
        for(let i=0;i<n;i++)if(!(mask&(1<<i))&&!add(i,get(mask),get(mask|(1<<i)),weight))return null;
      }
    }else{
      // Rotations and reverse rotations balance position in the removal order.
      for(let start=0;start<n;start++)for(const dir of [1,-1]){
        let mask=0;
        for(let j=0;j<n;j++){const i=(start+dir*j+n)%n,next=mask|(1<<i);if(!add(i,get(mask),get(next),1/(2*n)))return null;mask=next;}
      }
    }
    return {method:exact?'exact':'balanced-order approximation',actual,without,alloc,delta:Object.fromEntries(keys.map(k=>[k,actual[k]-without[k]]))};
  },
  // Historical single-week championship-bracket matchups only. Verify the
  // recorded winner against the actual scores; never infer an entire alternate
  // bracket from a score change in one round.
  verifiedPlayoffMatch(week,owner,evidence) {
    const start=Number(evidence?.settings?.playoff_week_start),type=Number(evidence?.settings?.playoff_round_type);
    if(!Number.isInteger(start)||type!==0||!(Number(evidence.settings?.playoff_teams)>=2)||!Array.isArray(evidence.bracket))return null;
    const round=week-start+1,rid=String(evidence.rosterByOwner.get(String(owner))),rows=Vault.scoredRows(evidence.matchups.get(week));
    if(round<1||!Array.isArray(rows))return null;
    const games=evidence.bracket.filter(b=>Number(b.r)===round&&b.w!=null&&b.l!=null&&(b.p==null||Number(b.p)===1)&&[String(b.w),String(b.l)].includes(rid));
    if(games.length!==1)return null;
    const b=games[0],a=rows.find(x=>String(x.roster_id)===String(b.w)),z=rows.find(x=>String(x.roster_id)===String(b.l));
    if(!a||!z||a.matchup_id==null||a.matchup_id!==z.matchup_id||!Number.isFinite(a.points)||!Number.isFinite(z.points)||a.points<=z.points)return null;
    return {round,championship:Number(b.p)===1,opponent:String(b.w)===rid?String(b.l):String(b.w)};
  },
  // Efficiency is a descriptive price-normalized output, not a value grade.
  // Compare like exposures: pure player exchanges, reliable at-trade prices,
  // and paired observed weeks. Do not pretend picks have zero cost or value.
  managerObjectiveResults(grades,owner,portfolio) {
    const groups=new Map(),seen=new Set();
    for(const g of grades){
      const id=g.tx?.transaction_id,year=Number(g.tx?.season);
      if(id==null||seen.has(String(id))||!Number.isInteger(year)||g.tx._ownerAttributionUncertain)continue;
      const side=['A','B'].find(k=>String(g['team'+k]?.rosterId)===String(owner));
      if(!side)continue;
      seen.add(String(id));
      const context=g.competitiveContext?.[side],prior=context?.prior;
      const objective=prior?.eliminated?'eliminated':prior?.weeks>=3&&prior.place<=context.spots?'in playoff position':'open';
      const key=year+':'+objective;
      if(!groups.has(key))groups.set(key,{year,objective,trades:0,modeled:0,points:0,wins:0,marked:0,swing:0,bracket:null,title:null});
      const row=groups.get(key),share=portfolio?.byTrade?.[id],mark=g.marketReturn?.[side];
      row.trades++;
      if(share?.weeks>0&&[share.points,share.head,share.median].every(Number.isFinite)){
        row.modeled++;row.points+=share.points;row.wins+=share.head+share.median;
      }
      if(Number.isFinite(mark?.swing)){row.marked++;row.swing+=mark.swing;}
      row.bracket=context?.bracket??row.bracket;
      row.title=context?.title??row.title;
    }
    return [...groups.values()].sort((a,b)=>b.year-a.year||a.objective.localeCompare(b.objective));
  },
  managerSeasonStrategy(grades,owner) {
    const seasons=new Map(),seen=new Set();
    for(const g of grades){
      const id=g.tx?.transaction_id,year=Number(g.tx?.season);
      if(id==null||seen.has(String(id))||!Number.isInteger(year)||g.tx._ownerAttributionUncertain)continue;
      const side=['A','B'].find(k=>String(g['team'+k]?.rosterId)===String(owner));
      if(!side)continue;
      seen.add(String(id));
      const other=side==='A'?'B':'A',prior=g.competitiveContext?.[side]?.prior;
      const inField=prior?.weeks>=3&&prior.place<=g.competitiveContext[side].spots;
      const strategy=g.historicalStrategy?.[side],delta=strategy?.healthyDelta;
      const hasCapital=Array.isArray(g.tx.draft_picks);
      const picks=hasCapital?g.tx.draft_picks.reduce((n,p)=>n+Number(String(p.owner_id)===String(owner))-Number(String(p.previous_owner_id)===String(owner)),0):null;
      const window=prior?.eliminated?'rebuild window':!prior||prior.weeks<3?'unknown':inField?'contending window':'transition window';
      if(!seasons.has(year))seasons.set(year,{year,trades:0,windows:{},starterTrades:0,starterDelta:0,pickTrades:0,netPicks:0,earlyPicks:0,priced:0,priceEdge:0});
      const row=seasons.get(year);
      row.trades++;
      row.windows[window]=(row.windows[window]||0)+1;
      if(Number.isFinite(delta)){row.starterTrades++;row.starterDelta+=delta;}
      if(picks!==null&&g.tx.draft_picks.every(p=>p.owner_id!=null&&p.previous_owner_id!=null)){
        row.pickTrades++;row.netPicks+=picks;
        row.earlyPicks+=g.tx.draft_picks.filter(p=>Number(p.round)===1).reduce((n,p)=>n+Number(String(p.owner_id)===String(owner))-Number(String(p.previous_owner_id)===String(owner)),0);
      }
      const valid=a=>a?.length&&a.every(x=>Number.isFinite(x.value)&&x.value>0);
      if(g.valuedAt==='trade'&&!g.anyMissingValue&&valid(g['to'+side])&&valid(g['to'+other])){
        const total=a=>a.reduce((n,x)=>n+x.value,0);
        row.priced++;row.priceEdge+=total(g['to'+side])-total(g['to'+other]);
      }
    }
    return [...seasons.values()].sort((a,b)=>b.year-a.year);
  },
  tradeChainEvidence(connection,marketReturn){
    if(!connection)return null;
    const links=[...new Map(connection.links.filter(e=>!e.uncertain).map(e=>[e.id,e])).values()];
    const tradeCount=links.filter(e=>e.kind==='trade').length;
    const selections=links.filter(e=>e.kind==='draft').length;
    const production=connection.account?.points??null;
    return {tradeCount,selections,review:!connection.partial&&!connection.account?.partial&&
      tradeCount+selections>0&&Number.isFinite(marketReturn?.edge)&&marketReturn.edge<0&&Number.isFinite(production)&&production>0};
  },
  managerOutcomeEfficiency(grades,owner,portfolio) {
    const rows=[],forecast=[];
    for(const g of grades){
      if(g.tx?._ownerAttributionUncertain)continue;
      const side=String(g.teamA?.rosterId)===String(owner)?'A':String(g.teamB?.rosterId)===String(owner)?'B':null;
      if(!side)continue;
      const actual=g.realizedImprovement?.[side],projected=g.historicalStrategy?.[side]?.healthyDelta,weeks=g.realizedImprovement?.weeks||0;
      if(weeks>=3&&Number.isFinite(actual?.deltaPpg)&&Number.isFinite(projected))forecast.push({id:String(g.tx.transaction_id),projected,realized:actual.deltaPpg,error:actual.deltaPpg-projected});
      const paid=side==='A'?g.toB:g.toA,received=side==='A'?g.toA:g.toB,id=String(g.tx.transaction_id),share=portfolio?.byTrade?.[id];
      if(g.valuedAt!=='trade'||g.anyMissingValue||g.tx?.draft_picks?.length||!paid?.length||!received?.length||[...paid,...received].some(a=>a.type!=='player'||!Number.isFinite(a.value)||a.value<=0)||!share||share.weeks<3||!Number.isFinite(share.points))continue;
      const cost=paid.reduce((s,a)=>s+a.value,0);
      rows.push({id,cost,weeks:share.weeks,points:share.points,pointsPer1000PerWeek:1000*share.points/(cost*share.weeks)});
    }
    const exposure=rows.reduce((s,r)=>s+r.cost*r.weeks,0),points=rows.reduce((s,r)=>s+r.points,0);
    return {rows,pointsPer1000PerWeek:exposure?1000*points/exposure:null,forecastCount:forecast.length,forecastMae:forecast.length?forecast.reduce((s,r)=>s+Math.abs(r.error),0)/forecast.length:null,forecastBias:forecast.length?forecast.reduce((s,r)=>s+r.error,0)/forecast.length:null,forecast};
  },
  managerTradePortfolio(grades,seasons,slotMap,playersDb,{playoffs=false,exactLimit=12}={}) {
    const grouped=new Map(),out=new Map();
    // Only paired, individually scoreable direct-player windows are candidates.
    for(const g of grades){
      const r=playoffs?g.playoffImprovement:g.realizedImprovement,year=Number(g.tx?.season);
      if(!(playoffs?r?.weeks:r?.recordWeeks)||g.tx?._ownerAttributionUncertain)continue;
      const owners=[g.teamA.rosterId,g.teamB.rosterId].map(String);
      const incoming=owners.map(id=>Object.entries(g.tx.adds||{}).filter(([,rid])=>String(rid)===id).map(([pid])=>String(pid)));
      for(const w of r.weekly.filter(w=>playoffs?true:w.recordA&&w.recordB))for(const owner of owners){
        if(playoffs&&!Vault.verifiedPlayoffMatch(w.week,owner,seasons.get(year)))continue;
        const key=owner+':'+year+':'+w.week;
        if(!grouped.has(key))grouped.set(key,{owner,year,week:w.week,trades:[]});
        grouped.get(key).trades.push({id:String(g.tx.transaction_id),owners,incoming});
      }
    }
    for(const {owner,year,week,trades} of grouped.values()){
      if(!out.has(owner))out.set(owner,{weeks:0,skipped:0,exactWeeks:0,approxWeeks:0,head:0,median:0,points:0,championshipWeeks:0,championshipImpact:0,withHead:0,withoutHead:0,withMedian:0,withoutMedian:0,medianWeeks:0,withPoints:0,withoutPoints:0,byTrade:{},weekly:[]});
      const summary=out.get(owner),ev=seasons.get(year),slots=slotMap.get(year),rows=Vault.scoredRows(ev?.matchups.get(week));
      if(!Array.isArray(rows)||!slots?.length||trades.length>30){summary.skipped++;continue;}
      const playoff=playoffs?Vault.verifiedPlayoffMatch(week,owner,ev):null;if(playoffs&&!playoff){summary.skipped++;continue;}
      const seen=new Set(),involved=new Set();
      let conflict=false;
      for(const t of trades){for(const pid of t.incoming.flat()){if(seen.has(pid))conflict=true;seen.add(pid);}t.owners.forEach(r=>involved.add(r));}
      if(conflict){summary.skipped++;continue;}
      const actual=new Map(rows.map(r=>[String(r.roster_id),r.points])),rosterRows=new Map(rows.map(r=>[String(r.roster_id),r]));
      const mapped=new Map([...involved].map(id=>[id,String(ev.rosterByOwner.get(id))]));
      if(new Set(mapped.values()).size!==mapped.size||[...mapped.values()].some(id=>!rosterRows.has(id))||(!playoffs&&rows.length!==ev.expectedRosters)||actual.size!==rows.length||[...actual.values()].some(v=>!Number.isFinite(v))){summary.skipped++;continue;}
      const target=mapped.get(owner),mine=rosterRows.get(target),opponents=rows.filter(r=>r.matchup_id===mine.matchup_id&&String(r.roster_id)!==target);
      if(opponents.length!==1||mine.matchup_id==null){summary.skipped++;continue;}
      const opponent=String(opponents[0].roster_id),pools=new Map(),points=new Map(),bad=new Set(),allowed=new Set(slots.flatMap(s=>Vault.slotAllows(s)));
      for(const row of rows)for(const [id,v] of Object.entries(row.players_points||{})){if(!Number.isFinite(v))continue;if(points.has(id)&&points.get(id)!==v)bad.add(id);points.set(id,v);}
      for(const rid of mapped.values()){
        const r=rosterRows.get(rid);if(!Array.isArray(r.players)||!Array.isArray(r.starters)){conflict=true;break;}
        pools.set(rid,new Set([...r.players,...r.starters].filter(id=>id!=null&&String(id)!=='0').map(String)));
      }
      if(conflict){summary.skipped++;continue;}
      const scoreCache=new Map(),score=pool=>{
        const key=[...pool].sort().join(',');if(scoreCache.has(key))return scoreCache.get(key);
        const list=[];for(const id of pool){const pos=playersDb[id]?.position;if(!pos)return null;if(!allowed.has(pos))continue;if(!points.has(id)||bad.has(id))return null;list.push({id,pos,ppg:points.get(id)});}
        const v=Vault.bestSlotAssignment(list,slots,p=>p.ppg).total;scoreCache.set(key,v);return v;
      };
      const baseline=new Map([...pools].map(([rid,pool])=>[rid,score(pool)]));
      if([...baseline.values()].some(v=>!Number.isFinite(v))){summary.skipped++;continue;}
      const win=(x,y)=>x>y?1:x<y?0:.5;
      const evaluate=mask=>{
        const alternative=new Map([...pools].map(([rid,pool])=>[rid,new Set(pool)]));
        for(let i=0;i<trades.length;i++)if(mask&(1<<i)){
          const t=trades[i],a=alternative.get(mapped.get(t.owners[0])),b=alternative.get(mapped.get(t.owners[1]));
          for(const [from,to,pids] of [[a,b,t.incoming[0]],[b,a,t.incoming[1]]])for(const pid of pids){if(!from.has(pid)||to.has(pid))return null;from.delete(pid);to.add(pid);}
        }
        const scores=new Map(actual);
        for(const [rid,pool] of alternative){const v=score(pool);if(!Number.isFinite(v))return null;scores.set(rid,Vault.scenarioScore(actual.get(rid)+v-baseline.get(rid)));}
        const values=[...scores.values()].sort((a,b)=>a-b),mid=(values[Math.floor((values.length-1)/2)]+values[Math.floor(values.length/2)])/2;
        return {opponent,opponentPoints:scores.get(opponent),medianTarget:mid,head:win(scores.get(target),scores.get(opponent)),median:!playoffs&&Number(ev.settings?.league_average_match)===1?win(scores.get(target),mid):0,points:scores.get(target)};
      };
      const result=Vault.allocateTradeMarginals(trades.length,evaluate,{exactLimit});
      if(!result){summary.skipped++;continue;}
      summary.weeks++;summary[result.method==='exact'?'exactWeeks':'approxWeeks']++;
      for(const k of ['head','median','points'])summary[k]+=result.delta[k];
      summary.withHead+=result.actual.head;summary.withoutHead+=result.without.head;summary.withMedian+=result.actual.median;summary.withoutMedian+=result.without.median;summary.withPoints+=result.actual.points;summary.withoutPoints+=result.without.points;
      if(!playoffs&&Number(ev.settings?.league_average_match)===1)summary.medianWeeks++;
      if(playoff?.championship){summary.championshipWeeks++;summary.championshipImpact+=result.delta.head;}
      summary.weekly.push({year,week,trades:trades.length,tradeIds:trades.map(t=>t.id),method:result.method,championship:!!playoff?.championship,hasMedian:!playoffs&&Number(ev.settings?.league_average_match)===1,with:result.actual,without:result.without,...result.delta});
      trades.forEach((t,i)=>{const a=summary.byTrade[t.id]||(summary.byTrade[t.id]={head:0,median:0,points:0,weeks:0,titleWeeks:0,titleHead:0,weekly:[]});a.weeks++;if(result.method!=='exact')a.approxWeeks=(a.approxWeeks||0)+1;for(const k of ['head','median','points'])a[k]+=result.alloc[i][k];a.weekly.push({year,week,phase:playoffs?'playoff':'regular',method:result.method,jointTrades:trades.length,championship:!!playoff?.championship,hasMedian:!playoffs&&Number(ev.settings?.league_average_match)===1,head:result.alloc[i].head,median:result.alloc[i].median,points:result.alloc[i].points,totalWins:result.alloc[i].head+result.alloc[i].median,with:result.actual,without:result.without,jointDelta:result.delta});if(playoff?.championship){a.titleWeeks++;a.titleHead+=result.alloc[i].head;}});
    }
    return out;
  },
  historicalPickSlot(pk,season,ids,standings) {
    // Original pick owner, not the recipient or current owner. Next draft uses
    // the as-of standings proxy; more distant drafts are regressed to the middle.
    const n=ids.length,round=Number(pk.round),year=Number(pk.season);
    if(!Number.isInteger(round)||round<1||!n||!Number.isInteger(year))return null;
    const r=standings?.get(String(pk.roster_id));
    const near=year===Number(season)+1&&r&&r.completed>=3;
    const rank=near?r.rank:Math.ceil(n/2);
    return {...Vault.ktcPickSlot((round-1)*n+rank),rank,basis:near?'trade-date standings estimate':'midpoint estimate',originalRoster:String(pk.roster_id)};
  },
  historicalInjurySnapshot(lines,ms) {
    if(!Array.isArray(lines)||!Number.isFinite(ms))return null;
    // Archive has dates, not publication timestamps: never use same-day news.
    const date=new Date(ms).toISOString().slice(0,10);
    const row=lines.filter(x=>typeof x?.date==='string'&&x.date<date&&x.s&&typeof x.s==='object').sort((a,b)=>b.date.localeCompare(a.date))[0];
    return row&&ms-Date.parse(row.date+'T00:00:00Z')<=3*86400000?row:null;
  },
  historicalInjuryAvailability(status) {
    const s=String(status||'').toLowerCase().trim();
    if(['out','ir','pup','sus','suspended','nfi','reserve','doubtful'].includes(s))return s==='doubtful'?.25:0;
    return s==='questionable'?.75:1;
  },
  // Weekly practice/game designation ranges for players in one trade. Used only
  // as context in explanations; missing snapshots stay unknown, never healthy.
  tradePlayerAvailability(g,injuryLines,year) {
    const y=Number(year);
    if(!Array.isArray(injuryLines)||!injuryLines.length||!Number.isInteger(y)||!g)return null;
    const weeks=new Set();
    for(const r of [g.realizedImprovement,g.playoffImprovement])for(const w of r?.weekly||[])if(Number.isInteger(w.week))weeks.add(w.week);
    for(const s of ['A','B'])for(const w of g.gameLedger?.[s]?.weekly||[])if(Number.isInteger(w.week))weeks.add(w.week);
    if(g.tradeWeekUsage?.week)weeks.add(g.tradeWeekUsage.week);
    if(!weeks.size)return null;
    const ids=new Set([...Object.keys(g.tx?.adds||{}),...Object.keys(g.tx?.drops||{}),...[...(g.toA||[]),...(g.toB||[])].filter(a=>a?.type==='player'&&a.id!=null).map(a=>String(a.id))]);
    const sep1=new Date(Date.UTC(y,8,1)),kickoff=Date.UTC(y,8,1+(8-sep1.getUTCDay())%7+3),day=86400000;
    const out={};
    for(const id of ids){
      const byWeek={};
      for(const w of [...weeks].sort((a,b)=>a-b)){
        const start=kickoff+(w-1)*7*day,end=start+6*day,statuses=[];
        for(const row of injuryLines){
          if(typeof row?.date!=='string'||!row.s||typeof row.s!=='object')continue;
          const t=Date.parse(row.date+'T00:00:00Z');
          if(!(t>=start&&t<=end))continue;
          const s=typeof row.s[id]==='string'?row.s[id].trim():'';
          if(s&&s.toLowerCase()!=='na'&&!statuses.includes(s))statuses.push(s);
        }
        byWeek[w]={statuses,confirmedOut:statuses.some(s=>/^(out|doubtful|ir|pup|sus|suspended|nfi|reserve)$/i.test(s)),questionable:statuses.some(s=>/^questionable$/i.test(s))};
      }
      out[id]={id,weeks:byWeek};
    }
    return out;
  },

  // A historical production-only competitive window. All peers must have a
  // reconstructed and scoreable lineup; missing pick inventories are not treated
  // as zero. This is a forecast proxy, not historical championship odds.
  historicalFuturePickEvidence(ids,season,traded,transactions) {
    // Sparse reverse ledger of observed future-pick transfers only. An absent
    // entry in Sleeper's traded_picks means original ownership, not an inferred
    // complete inventory. Current-year draft consumption is not reconstructed.
    const out=new Map(),valid=new Set(ids.map(String)),owners=new Map(),bad=new Set();
    if(!Array.isArray(traded)||!Array.isArray(transactions)||!valid.size)return out;
    const key=p=>Number.isInteger(Number(p?.season))&&Number(p.season)>season&&Number.isInteger(Number(p.round))&&Number(p.round)>0&&valid.has(String(p.roster_id))?[Number(p.season),Number(p.round),String(p.roster_id)].join(':'):null;
    for(const p of traded){const k=key(p);if(!k)continue;const owner=String(p.owner_id);if(!valid.has(owner)||(owners.has(k)&&owners.get(k)!==owner))bad.add(k);else owners.set(k,owner);}
    const seen=new Set(),events=transactions.filter(t=>t?.status==='complete'&&Vault.tradeCompletedAt(t)>0&&t.transaction_id&&!seen.has(String(t.transaction_id))&&seen.add(String(t.transaction_id))).sort((a,b)=>Vault.tradeCompletedAt(b)-Vault.tradeCompletedAt(a)||String(b.transaction_id).localeCompare(String(a.transaction_id)));
    const timeKeys=new Map();
    for(const tx of events)for(const p of tx.draft_picks||[]){const k=key(p);if(!k)continue;const tk=Vault.tradeCompletedAt(tx)+':'+k;timeKeys.set(tk,(timeKeys.get(tk)||0)+1);}
    for(const tx of events){
      const transfers=[];
      for(const p of tx.draft_picks||[]){
        const k=key(p),from=String(p.previous_owner_id),to=String(p.owner_id),original=String(p.roster_id);
        if(!k){transfers.push({year:p.season,round:p.round,status:'current-or-invalid-pick-unresolved'});continue;}
        const owner=owners.get(k)??original;
        const ok=!bad.has(k)&&timeKeys.get(Vault.tradeCompletedAt(tx)+':'+k)===1&&valid.has(from)&&valid.has(to)&&from!==to&&owner===to;
        if(ok)owners.set(k,from);else bad.add(k);
        transfers.push({key:k,year:Number(p.season),round:Number(p.round),status:ok?'reverse-chain-verified':'ownership-unresolved',...(ok?{before:from,after:to}:{})});
      }
      if(transfers.length)out.set(String(tx.transaction_id),{basis:'sparse season-end ownership replay; not full capital',transfers,verified:transfers.filter(p=>p.status==='reverse-chain-verified').length});
    }
    return out;
  },

  historicalProductionWindows(rows,season,spots,standings) {
    if(!Number.isInteger(season)||!Number.isInteger(spots)||spots<1||spots>=rows.length||rows.length<4||
      new Set(rows.map(r=>r.id)).size!==rows.length||
      rows.some(r=>!r.valid||r.years?.length!==5||r.years.some(v=>!Number.isFinite(v)||v<0)))return null;
    const thresholds=Array.from({length:5},(_,y)=>rows.map(r=>r.years[y]).sort((a,b)=>b-a)[spots-1]);
    if(thresholds.some(v=>v<=0))return null;
    return new Map(rows.map(r=>{
      const eliminated=standings?.get(String(r.id))?.eliminated===true;
      const competitiveYears=r.years.flatMap((v,i)=>v>=thresholds[i]&&!(i===0&&eliminated)?[season+i]:[]);
      return [String(r.id),{competitiveYears,windowStart:competitiveYears[0]??null,windowEnd:competitiveYears.at(-1)??null,windowBasis:'historical production-only proxy',thresholds}];
    }));
  },

  historicalStrategicEstimate(g,playersDb,weekly,previous,settings,slots,currentSeason,injuries=null,options={}) {
    const tx=g.tx,r=tx?._rosterReplay,season=Number(tx?.season),ms=g.created;
    const diagnostic=g.historicalEvidence={replay:r?.status??'unavailable',reason:null,missingProduction:[],unknownAge:[],injurySnapshot:null,windowBasis:'unavailable',draftCapital:tx?._historicalPickEvidence??null};
    const unavailable=reason=>{diagnostic.reason=reason;return null;};
    if(!['replayed','no-player-transfers'].includes(r?.status))return unavailable('roster-'+diagnostic.replay);
    if(!['replayed','no-player-transfers'].includes(r?.status)||!Array.isArray(r.rostersBefore)||r.rostersBefore.length!==2||g.valuedAt!=='trade'||g.anyMissingValue||!g.toA?.length||!g.toB?.length||!Number.isFinite(g.signedPctDiff)||!Number.isFinite(ms)||!Number.isInteger(season)||!settings||!Array.isArray(slots)||!slots.length||slots.some(s=>!Vault.slotAllows(s).every(p=>['QB','RB','WR','TE'].includes(p))))return unavailable('missing-price-or-league-configuration');
    if(!weekly||String(weekly.season)!==String(season)||!Array.isArray(weekly.keys)||!weekly.players)return unavailable('missing-weekly-stat-book');
    const weeks=Vault.historicalCompletedWeeks(season,ms,Number(tx.leg));
    const injury=Vault.historicalInjurySnapshot(injuries,ms);
    diagnostic.injurySnapshot=injury?.date??null;
    const past=previous&&String(previous.season)===String(season-1)&&Array.isArray(previous.keys)&&previous.players&&ms>=Date.UTC(season,1,1)?previous:null;
    const pool=new Map(),cliffs={QB:34,RB:27,WR:29,TE:30};
    const ppgs=(doc,id,limit)=>{
      const p=doc?.players?.[id];if(!p)return [];
      return Object.entries(p.w||{}).filter(([w,v])=>+w>=1&&+w<=limit&&Array.isArray(v)&&v.length===doc.keys.length+3)
        .sort((a,b)=>+b[0]-+a[0]).map(([,v])=>Vault.scoreStats(Object.fromEntries(doc.keys.map((k,i)=>[k,v[i+3]])),settings)).filter(Number.isFinite);
    };
    const load=id=>{
      id=String(id);if(pool.has(id))return pool.get(id);
      const p=playersDb[id],pos=weekly.players[id]?.p||past?.players[id]?.p||p?.position;
      if(!cliffs[pos]){pool.set(id,null);return null;}
      const values=[...ppgs(weekly,id,weeks),...ppgs(past,id,season-1<=2020?17:18)].slice(0,8);
      let age=null;
      if(p?.birth_date&&Number.isFinite(Date.parse(p.birth_date)))age=(ms-Date.parse(p.birth_date))/(365.2425*86400000);
      else if(Number.isFinite(p?.age)&&Number.isFinite(currentSeason))age=p.age-(currentSeason-season);
      const v={id,pos,status:injury?.s?.[id]||null,irWeeks:Vault.historicalIRWeeks(injuries,injury,id,season,ms),name:weekly.players[id]?.n||past?.players[id]?.n||id,ppg:values.length?Math.max(0,values.reduce((a,b)=>a+b,0)/values.length):0,known:values.length>0,age};
      pool.set(id,v);return v;
    };
    const before=r.rostersBefore.map(ids=>new Set(ids.map(String)));
    const after=before.map(ids=>new Set(ids));
    for(const [pid,recipient] of Object.entries(tx.adds||{})){
      const i=tx.roster_ids.findIndex(x=>String(x)===String(recipient));if(i<0||!after[1-i].has(String(pid)))return unavailable('transfer-ownership-mismatch');
      const player=load(pid);if(!player?.known){diagnostic.missingProduction.push({id:String(pid),position:player?.pos??null,age:player?.age??null,rookieCandidate:!!(player&&Number.isFinite(player.age)&&player.age<=25&&playersDb[pid]?.years_exp===0&&season===Number(currentSeason))});}
      after[1-i].delete(String(pid));after[i].add(String(pid));
    }
    // Unknown incoming/outgoing production is an evidence gap, never a zero-point rookie forecast.
    if(diagnostic.missingProduction.length)return unavailable('traded-player-no-prior-production');
    const hasPicks=(tx.draft_picks||[]).length>0;
    const forecast=(plist,y)=>Vault.bestSlotAssignment(plist,slots,p=>{
      if(!y||!p.ppg)return p.ppg;
      let keep=1;for(let i=1;i<=y;i++)keep*=Math.max(.45,.9-.06*Math.max(0,p.age+i-cliffs[p.pos]));
      return p.ppg*keep;
    });
    // Reconstruct the league-relative production and retention ranks as of this deal.
    // These are proxy archetypes (historical market values and all pick inventories
    // are not fully archived), never today's archetypes retroactively applied.
    const historicalProfiles=new Map();let historicalWindows=null,titleRows=null;
    if(Array.isArray(r.leagueRostersBefore)&&r.leagueRostersBefore.length>=4){
      const leagueRows=r.leagueRostersBefore.map(([id,ids])=>{
        const plist=ids.map(load).filter(Boolean),now=forecast(plist,0);
        const scoreable=now.starters.length===slots.length&&now.starters.every(p=>p.id!=null&&pool.get(String(p.id))?.known);
        const valid=scoreable&&plist.every(p=>!p.ppg||(Number.isFinite(p.age)&&p.age>=18&&p.age<=50));
        const years=valid?[now.total,...[1,2,3,4].map(y=>forecast(plist,y).total)]:null;
        return {id:String(id),valid,scoreable,years,now:now.total,later:valid?years.slice(1).reduce((sum,v)=>sum+v,0):0};
      });
      titleRows=leagueRows;
      if(leagueRows.every(x=>x.valid)){
        const standings=new Map((tx._historicalContention||[]).filter(Boolean).map(r=>[String(r.id),r]));
        historicalWindows=Vault.historicalProductionWindows(leagueRows,season,Number(options.leagueSettings?.playoff_teams),standings);
        diagnostic.windowBasis=historicalWindows?'historical production-only proxy':'playoff threshold unavailable';
        const current=[...leagueRows].sort((a,b)=>b.now-a.now),future=[...leagueRows].sort((a,b)=>b.later-a.later);
        for(const row of leagueRows){
          const t={contendTier:Vault.rankBand(current.indexOf(row)+1,leagueRows.length),longevityTier:Vault.rankBand(future.indexOf(row)+1,leagueRows.length)};
          historicalProfiles.set(row.id,{...t,arch:Vault.archetype(t)[0]});
        }
      }
    }
    const sides=before.map((ids,i)=>{
      const b=[...ids].map(load).filter(Boolean),a=[...after[i]].map(load).filter(Boolean),opt=forecast(b,0),aft=forecast(a,0);
      // Missing players on the bench receive no projected points. All starting
      // slots must be occupied by a player with a known prior game on both sides.
      const complete=x=>x.starters.length===slots.length&&x.starters.every(p=>p.id!=null&&pool.get(String(p.id))?.known);
      if(!complete(opt)||!complete(aft)||!(opt.total>0)){diagnostic.reason='unscoreable-starting-lineup';return null;}
      const unknownAge=[...a,...b].filter(p=>p.ppg>0&&!(Number.isFinite(p.age)&&p.age>=18&&p.age<=50)).map(p=>p.id);
      diagnostic.unknownAge=[...new Set([...diagnostic.unknownAge,...unknownAge])];
      const futureValid=unknownAge.length===0;
      const projectedScore=(p,y)=>{if(!p.ppg)return 0;let keep=1;for(let j=1;j<=y;j++)keep*=Math.max(.45,.9-.06*Math.max(0,p.age+j-cliffs[p.pos]));return p.ppg*keep;};
      const future=futureValid?[1,2,3,4].map(y=>{
        const score=p=>projectedScore(p,y);
        return Vault.productionChange(Vault.productionBreakdown(b,slots,score),Vault.productionBreakdown(a,slots,score)).total;
      }):null;
      const standing=tx._historicalContention?.[i]||null;
      const seasonWeeks=season<=2020?16:17,remainingWeeks=Math.max(0,seasonWeeks-weeks);
      const healthyDelta=aft.total-opt.total;
      const weekValue=(roster,w)=>{
        const score=p=>p.ppg*(p.irWeeks>w?0:w===0?Vault.historicalInjuryAvailability(p.status):1);
        const lineup=Vault.bestSlotAssignment(roster,slots,score);
        return {points:lineup.total,reserve:Vault.reserveProduction(roster,lineup,score,slots).total};
      };
      const weekly=injury?Array.from({length:remainingWeeks},(_,w)=>{
        const x=weekValue(a,w),y=weekValue(b,w);
        return {points:x.points-y.points,reserve:x.reserve-y.reserve};
      }):[];
      const mean=key=>weekly.reduce((sum,w)=>sum+w[key],0)/weekly.length;
      const injuryDelta=weekly[0]?.points??healthyDelta;
      const currentDelta=remainingWeeks>0?(weekly.length?mean('points'):healthyDelta):0;
      // Depth insurance: average lineup loss when one starter is absent, with
      // exact reoptimization. A quarter of the change is credited, provisionally.
      const healthy=Vault.productionChange(Vault.productionBreakdown(b,slots),Vault.productionBreakdown(a,slots));
      const depth=healthy.cover;
      const historicalAssets=list=>list.map(a=>{if(a.type==='pick')return {...a,historicalEvidence:true,ktcTier:a.historicalPickSlot?.tier??null,tier:null};const v=load(a.id);return {...a,age:v?.age,ppg:v?.ppg,availability:injury&&remainingWeeks?Math.max(0,1-Math.max(v?.irWeeks||0,1-Vault.historicalInjuryAvailability(v?.status))/remainingWeeks):null};});
       // Historical standing is an explicitly weaker proxy than the live nine-archetype profile.
       const proxy=historicalProfiles.get(String(r.rosterIdsBefore?.[i]??standing?.id??tx.roster_ids[i]));
       const window=historicalWindows?.get(String(r.rosterIdsBefore?.[i]??standing?.id??tx.roster_ids[i]));
       const profile=Vault.strategicProfile({...proxy,...window,mode:standing?.mode==='rebuild'?'flexible':standing?.mode||'flexible',playoffEliminated:standing?.eliminated===true,strategySeason:season});
       profile.windowBasis=window?.windowBasis??'unavailable';
       profile.windowThresholds=window?.thresholds??null;
       profile.noProjectedWindow=!!window&&!window.competitiveYears.length;
       profile.historicalProxy=proxy?'prior production and retention ranks':'standings only; roster archetype unavailable';
       const received=historicalAssets(i===0?g.toA:g.toB),given=historicalAssets(i===0?g.toB:g.toA);
       const assetFit=Vault.strategicAssetFit(profile,received,given,season),resourceFit=Vault.rosterResourceFit(received,given,season);
       const reserveDelta=weekly.length?mean('reserve'):healthy.reserve;
       const current=remainingWeeks?currentDelta+.25*depth+reserveDelta:0;
       const pickLabels=list=>(list||[]).filter(a=>a.type==='pick').map(a=>String(a.season)+' round '+String(a.round));
       const context={profile,season,rosterUtility:Vault.rosterUsefulness(profile,b,a,slots,received,given,season),displayPicks:{received:pickLabels(i===0?g.toA:g.toB),given:pickLabels(i===0?g.toB:g.toA)},assetFit,resourceFit,productionChange:healthy,reservePartial:healthy.partial,baseline:opt.total,rosterBaseline:opt.total,current,lineupNow:healthyDelta,rosterNow:healthy.total,remaining:Math.max(0,Math.min(1,remainingWeeks/seasonWeeks)),mode:profile.mode,outOfRace:profile.out,hasPicks,future,pickShare:Vault.pickCapitalShare(i===0?g.toA:g.toB,i===0?g.toB:g.toA)};

      const p=Vault.provisionalTradeScore(i===0?-g.signedPctDiff:g.signedPctDiff,context);if(!p)return null;
      const t=Vault.verdictTier(p.score);
      return {...p,provisional:context,label:t.label,level:t.level,tier:t.key,estimatedHistorical:true,standing,healthyDelta,injuryDelta,depthCredit:.25*depth,injuryDate:injury?.date||null};
    });
    if(!sides.every(Boolean))return unavailable(diagnostic.reason||'strategic-input-unavailable');
    diagnostic.reason='estimated';
    if(titleRows&&options.outcomeEvidence)g.titleOutlookInput=Vault.historicalTitleInput(g,titleRows,sides,options.outcomeEvidence,weeks);
    // Store only dated projections, never the historical members or later scores.
    // In both scenarios the same league-wide injury news applies. The existing
    // healthy-roster outlook and grades remain independent of the research export.
    const x=g.titleOutlookInput;
    if(x&&injury){
      const playoffWeeks=Vault.postseasonRules(x.settings,x.teams.length,x.teams.map(t=>t.record.division)).rounds.flat();
      const horizon=[...x.schedule.map(w=>w.week),...playoffWeeks];
      const project=ids=>{
        const list=[...ids].map(load).filter(Boolean);
        return horizon.map(w=>{
          const offset=w-weeks-1;
          const projected=Vault.bestSlotAssignment(list,slots,p=>p.ppg*(p.irWeeks>offset?0:offset===0?Vault.historicalInjuryAvailability(p.status):1));
          return [w,projected.total];
        });
      };
      const prior=Object.fromEntries(r.leagueRostersBefore.map(([id,ids])=>[String(id),project(ids)]));
      const delta=after.map((ids,i)=>project(ids).map(([w,v],j)=>[w,v-prior[x.participants[i]][j][1]]));
      x.availability={date:injury.date,playoffWeeks,before:prior,delta};
    }
    return sides.every(Boolean)?{A:sides[0],B:sides[1],weeks,hasPicks,method:'prior-eight-games-contextual',estimated:true,injuryDate:injury?.date||null,transferredInjuries:Object.keys(tx.adds||{}).map(id=>({name:load(id)?.name||id,status:injury?.s?.[id]||null,irWeeks:load(id)?.irWeeks||0})).filter(x=>x.status)}:null;
  },

  replayTradeRosters(seasonRosters, transactions, { minTimestamp = 0, includeMembers = false } = {}) {
    const held = new Map((seasonRosters || []).map(r => [String(r.roster_id), new Set((r.players || []).map(String))]));
    const evidence = new Map();
    const seen = new Set();
    const when = t => Vault.tradeCompletedAt(t);
    const events = (transactions || [])
      .filter(t => t?.status === 'complete' && when(t) > 0)
      .filter(t => { const id = String(t.transaction_id || ''); if (!id || seen.has(id)) return false; seen.add(id); return true; })
      .sort((a, b) => when(b) - when(a) || String(b.transaction_id).localeCompare(String(a.transaction_id)));
    let chainIntact = held.size > 0 && Number.isFinite(minTimestamp) && minTimestamp >= 0;
    for (const tx of events) {
      const isTrade = tx.type === 'trade' && (tx.roster_ids || []).length === 2;
      if (when(tx) < minTimestamp) {
        if (isTrade) evidence.set(String(tx.transaction_id), { status: Number.isFinite(minTimestamp) ? 'before-draft' : 'unavailable' });
        continue;
      }
      const adds = Object.entries(tx.adds || {}), drops = Object.entries(tx.drops || {});
      const beforeIntact = chainIntact;
      // Every later move has been undone when this transaction is examined. Verify
      // the recorded recipient still holds the player at this moment; a mismatch
      // means the available log cannot prove earlier roster membership.
      const aligned = adds.every(([pid, rid]) => held.get(String(rid))?.has(String(pid)));
      const validRosters = [...adds, ...drops].every(([, rid]) => held.has(String(rid)));
      const playersMoved = adds.filter(([pid]) => Object.prototype.hasOwnProperty.call(tx.drops || {}, pid));
      const transferPairKnown = adds.every(([pid]) => Object.prototype.hasOwnProperty.call(tx.drops || {}, pid));
      adds.forEach(([pid, rid]) => held.get(String(rid))?.delete(String(pid)));
      drops.forEach(([pid, rid]) => held.get(String(rid))?.add(String(pid)));
      if (isTrade) {
        const counts = tx.roster_ids.map(rid => held.get(String(rid))?.size ?? null);
        const status = !beforeIntact || !aligned || !validRosters || !transferPairKnown || counts.some(x => x == null)
          ? 'partial' : adds.length ? 'replayed' : 'no-player-transfers';
        evidence.set(String(tx.transaction_id), { status, rosterCountsBefore: counts, movedPlayers: playersMoved.length, ...(includeMembers&&['replayed','no-player-transfers'].includes(status)?{rostersBefore:tx.roster_ids.map(rid=>[...held.get(String(rid))]),rosterIdsBefore:tx.roster_ids.map(String),leagueRostersBefore:[...held].map(([id,ids])=>[id,[...ids]])}:{}) });
      }
      if (!aligned || !validRosters) chainIntact = false;
    }
    return evidence;
  },

  // Newest first. Only compare adjacent Sleeper renewals. The numeric id is
  // a compatibility handle within this load, never a user id or durable key.
  franchiseIndex(seasons) {
    const account = id => id == null || ['','0','null','undefined'].includes(String(id).trim()) ? null : String(id).trim();
    const byLeague = new Map(), franchises = new Map();
    let next = Math.max(0,...seasons.flatMap(s=>s.rosters.map(r=>Number(r.roster_id)).filter(Number.isSafeInteger)));
    let newer = null;
    for (const season of seasons) {
      const league = String(season.leagueId);
      if (byLeague.has(league)) throw Error('Repeated league in season chain');
      const rows = new Map();
      for (const r of season.rosters) {
        const id = Number(r.roster_id);
        if (!Number.isSafeInteger(id) || id<=0 || rows.has(id)) throw Error('Invalid or duplicate seasonal roster');
        const primary=account(r.owner_id);
        const coOwners=[...new Set((r.co_owners||[]).map(account).filter(x=>x&&x!==primary))];
        rows.set(id,{id,seasonKey:league+':'+id,league,year:season.season,primary,coOwners,
          players:new Set((r.players||[]).filter(Boolean).map(String)),record:r.settings||{},actions:[]});
      }
      byLeague.set(league,rows);
      const adjacent=newer && newer.previous!=null && String(newer.previous)===league && Number(newer.year)===Number(season.season)+1;
      const uniquePrimary=(group,user)=>[...group.values()].filter(r=>r.primary===user||r.coOwners.includes(user)).length===1;
      const candidates = new Map();
      if(adjacent) for(const row of rows.values()){
        const matches=[];
        for(const other of newer.rows.values()){
          const overlap=[...row.players].filter(p=>other.players.has(p)).length;
          // Conservative continuity proxy. A moved manager alone cannot
          // carry a franchise, and a reused slot alone proves nothing.
          const assets=overlap>=3 && overlap*2>Math.max(row.players.size,other.players.size);
          const sameSeat=row.id===other.id && row.primary && row.primary===other.primary && uniquePrimary(rows,row.primary) && uniquePrimary(newer.rows,row.primary);
          if(assets || (sameSeat && (!row.players.size || !other.players.size)))
            matches.push({other,basis:assets?'retained player majority':'same seat and primary'});
        }
        if(matches.length===1)candidates.set(row,matches[0]);
      }
      for(const row of rows.values()){
        const match=candidates.get(row);
        const linked=match && [...candidates.values()].filter(x=>x.other===match.other).length===1;
        row.handle=!newer?row.id:linked?match.other.handle:++next;
        row.link=!newer?'current':linked?match.basis:'unresolved';
        if(!franchises.has(row.handle))franchises.set(row.handle,{handle:row.handle,history:[]});
        const f=franchises.get(row.handle);
        f.history.push(row);
        f.franchiseId=row.seasonKey; // oldest supported seasonal anchor
      }
      newer={rows,year:season.season,previous:season.previousLeagueId};
    }
    return {byLeague,franchises};
  },

  // Snapshot membership is not an ownership interval. Single-roster
  // transactions give dated actor observations, never automatic tenure.
  ownershipEvidence(rows, transactions) {
    const unique = new Map();
    for(const row of rows.values())for(const user of [row.primary,...row.coOwners].filter(Boolean)){
      unique.set(user,unique.has(user)?null:row);
    }
    for(const tx of transactions){
      if(tx.status!=='complete'||!['waiver','free_agent'].includes(tx.type)||tx.roster_ids?.length!==1||!tx.creator||tx.settings?.is_commish)continue;
      const row=rows.get(Number(tx.roster_ids[0])),at=Vault.tradeCompletedAt(tx);
      if(row && at>0)row.actions.push({at,user:String(tx.creator),source:tx.type});
    }
    for(const row of rows.values())row.actions.sort((a,b)=>a.at-b.at);
    return tx=>{
      const at=Vault.tradeCompletedAt(tx),creator=String(tx.creator||'');
      const sides=tx.roster_ids.map(id=>rows.get(Number(id)));
      const matches=sides.filter(row=>row && (row===unique.get(creator)||row.actions.some(a=>a.user===creator&&a.at<=at)));
      return sides.map(row=>{
        if(!row)return {basis:'missing roster'};
        const actor=matches.length===1 && matches[0]===row && at>0 && !tx.settings?.is_commish;
        const prior=row.actions.filter(a=>a.at<at);
        const last=prior.filter(a=>a.user===creator).at(-1);
        const observed=actor && !!last;
        const listed=actor && unique.get(creator)===row;
        const supported=listed && observed && !prior.some(a=>a.at>=last.at &&
          a.user!==row.primary&&!row.coOwners.includes(a.user));
        return {seasonKey:row.seasonKey,handle:row.handle,link:row.link,
          basis:supported?'creator and prior activity':observed?'historical actor only':listed?'creator matches snapshot only':'unconfirmed',
          actorId:observed?creator:null,managerId:supported?creator:null,
          role:supported?(creator===row.primary?'primary':'co-owner'):null};
      });
    };
  },

  async draftedPickPlayers(seasonChain, years, identities, playersDb, rawDraftResults = null, load = null) {
    const out = new Map(), json = u => Vault.sleeperJson(u, 240).catch(() => null);
    const ambiguous = new Set();
    const draftRoundsOf = s => {
      const n = Number(s.settings?.draft_rounds ?? VAULT_CONFIG.PICK_ROUNDS.length);
      return Number.isFinite(n) && n > 0 ? n : VAULT_CONFIG.PICK_ROUNDS.length;
    };
    const candidateShape = c => {
      const rounds = Number(c.summary.settings?.rounds ?? c.full?.settings?.rounds ?? 0);
      const veterans = c.picks.filter(pk => Number(pk.metadata?.years_exp) > 0).length;
      const veteranShare = c.picks.length ? veterans / c.picks.length : 0;
      return { rounds, veteranShare, isPrimary: c.primaryDraftId != null && String(c.summary.draft_id) === String(c.primaryDraftId) };
    };
    await Promise.all(seasonChain.filter(s => years.includes(+s.season)).map(async s => {
      const drafts = s.seasonDrafts;
      const resolve = id => identities.byLeague.get(String(s.leagueId))?.get(Number(id))?.handle;
      const matching = (drafts || []).filter(d => String(d.season) === String(s.season) && d?.draft_id != null && d.status === 'complete');
      // A league can carry startup drafts, mocks, alternate drafts and its primary
      // rookie draft in the same season. Load every completed draft with picks.
      // Startup drafts have more rounds than the league setting or a veteran
      // majority. Empty completed mocks are excluded and never create picks.
      const loaded = await Promise.all(matching.map(async d => {
        const [full, picks] = await Promise.all([json(`https://api.sleeper.app/v1/draft/${d.draft_id}`), json(`https://api.sleeper.app/v1/draft/${d.draft_id}/picks`)]);
        return { summary: d, full, picks: Array.isArray(picks) ? picks : [], primaryDraftId: s.draftId ?? null };
      }));
      const withPicks = loaded.filter(c => c.picks.length > 0);
      for (const c of loaded) {
        if (!c.picks.length && load) (load.excluded ||= []).push({ draftId: String(c.summary.draft_id), season: Number(s.season), leagueId: String(s.leagueId), reason: 'completed draft with no picks (mock/empty)' });
      }
      const shaped = withPicks.map(c => ({ ...c, shape: candidateShape(c) }));
      const leagueRounds = draftRoundsOf(s);
      for (const c of shaped) c.isStartup = c.shape.rounds > leagueRounds || c.shape.veteranShare >= 0.5;
      const rookieCandidates = shaped.filter(c => !c.isStartup);
      const selected = [];
      for (const c of shaped) {
        if (c.isStartup) { selected.push(c); continue; }
        if (c.primaryDraftId != null) {
          if (c.shape.isPrimary) selected.push(c);
          else if (load) (load.excluded ||= []).push({ draftId: String(c.summary.draft_id), season: Number(s.season), leagueId: String(s.leagueId), reason: 'non-primary rookie-shaped complete draft' });
        } else if (rookieCandidates.length === 1) selected.push(c);
        else if (load) (load.excluded ||= []).push({ draftId: String(c.summary.draft_id), season: Number(s.season), leagueId: String(s.leagueId), reason: 'ambiguous rookie draft (no league draft_id)' });
      }
      for (const c of selected) {
        const { summary: d, full, picks } = c;
        const kind = c.isStartup ? 'startup' : 'rookie';
        const start = Number(full?.start_time || d.start_time || 0) || null;
        const last = Number(full?.last_picked || d.last_picked || 0) || null;
        const draftAt = last || start || Number(d.created || 0) || 0;
        const slotRoster = full?.slot_to_roster_id || {};
        const draftTeams = Number(full?.settings?.teams || d.settings?.teams || Object.keys(slotRoster).length || 0) || null;
        if (load) (load.drafts ||= []).push({
          draftId: String(d.draft_id), leagueId: String(s.leagueId), season: Number(s.season), kind,
          type: String(full?.type || d.type || ''), rounds: c.shape.rounds, teams: draftTeams,
          startTime: start, lastPicked: last, draftAt, picksCount: picks.length, primary: c.shape.isPrimary,
          veteranShare: Number(c.shape.veteranShare.toFixed(3)), slotToRosterId: slotRoster, status: 'complete',
          atBasis: last ? 'draft last_picked timestamp (picks have no per-pick timestamp)' : 'draft start timestamp (last_picked missing)'
        });
        const byPlayer = new Map();
        picks.forEach(pk => {
          const pid = pk.player_id ? String(pk.player_id) : null;
          if (!pid) return;
          const round = Number(pk.round), overall = Number(pk.pick_no), slot = Number(pk.draft_slot);
          const rawOriginal = slotRoster[pk.draft_slot] != null ? Number(slotRoster[pk.draft_slot]) : null;
          const selectingLocal = pk.roster_id != null ? Number(pk.roster_id) : null;
          const orig = rawOriginal != null ? (resolve(rawOriginal) ?? null) : null;
          const recipient = selectingLocal != null ? (resolve(selectingLocal) ?? null) : null;
          const p = playersDb[pid];
          const playerName = `${p?.first_name || pk.metadata?.first_name || ''} ${p?.last_name || pk.metadata?.last_name || ''}`.trim() || null;
          const pos = p?.position || pk.metadata?.position || null;
          const at = Number(pk.picked_at || 0) || draftAt;
          const rec = {
            season: Number(s.season), leagueId: String(s.leagueId), draftId: String(d.draft_id), draftKind: kind,
            round: Number.isInteger(round) ? round : null, slot: Number.isInteger(slot) ? slot : null, overall: Number.isInteger(overall) ? overall : null,
            originalLocal: rawOriginal, originalHandle: orig != null ? String(orig) : null,
            selectingLocal, selectingHandle: recipient != null ? String(recipient) : null,
            metadataRosterId: pk.metadata?.roster_id != null ? Number(pk.metadata.roster_id) : null,
            playerId: pid, playerName, position: pos, yearsExp: Number.isFinite(Number(p?.years_exp ?? pk.metadata?.years_exp)) ? Number(p?.years_exp ?? pk.metadata?.years_exp) : null,
            at, pickedAt: Number(pk.picked_at || 0) || null,
            atBasis: Number(pk.picked_at || 0) ? 'pick timestamp' : (last ? 'draft last_picked timestamp (pick timestamp missing)' : 'draft start timestamp (last_picked missing)'),
            draftStart: start, draftLastPicked: last, draftIdPrimary: c.shape.isPrimary
          };
          if (load) (load.selections ||= []).push(rec);
          if (rawDraftResults && rawOriginal != null && Number.isInteger(round)) {
            rawDraftResults.push({ season: Number(s.season), leagueId: String(s.leagueId), draft_id: String(d.draft_id), draft_kind: kind, round, draft_round: round, draft_slot: Number.isInteger(slot) ? slot : null, overall: Number.isInteger(overall) ? overall : null, roster_id: rawOriginal, original_roster_id: rawOriginal, owner_id: selectingLocal, by_roster_id: selectingLocal, player_id: pid, player_name: playerName, position: pos, picked_at: at, draft_at: draftAt, draft_start: start, draft_last_picked: last });
          }
          if (kind !== 'rookie' || orig == null || recipient == null || !p) return;
          const key = [Number(s.season), round, orig].join('-'), other = byPlayer.get(pid);
          if (other && other !== key) { ambiguous.add(other); ambiguous.add(key); }
          if (out.has(key) && (out.get(key).pid !== pid || out.get(key).recipient !== recipient)) ambiguous.add(key);
          byPlayer.set(pid, key);
          out.set(key, { pid, name: playerName || `${p.first_name || ''} ${p.last_name || ''}`.trim(), recipient, at: draftAt, draftId: String(d.draft_id), draftKind: kind, round, overall, originalHandle: String(orig), selectingHandle: String(recipient), draftAt });
        });
      }
    }));
    for (const key of ambiguous) out.delete(key);
    if (load) load.ambiguous = [...ambiguous];
    return out;
  },

  // Drafts can carry stale roster labels (for example after a pre-season team
  // swap, orphan redistribution, or manager replacement). Rookie selections are
  // reconciled only to a consistent observed pick-right transfer chain that
  // conflicts with the reported owner; later player roster custody never rewrites
  // a rookie pick owner. Startup slots have no future pick-right ledger, so they
  // reconcile to the earliest observed drop for the drafted player (which names
  // the pre-event owner), else the current roster where the player actually sits.
  // Reported draft ownership is kept untouched unless that evidence disagrees.
  // Rookie originalHandle (the slot's original pick owner) is always preserved.
  reconcileDraftSelectionOwners(ls, selections) {
    const audit = [];
    if (!ls || !Array.isArray(selections)) return audit;
    const rows = selections.filter(s => String(s.leagueId) === String(ls.leagueId) && Number(s.season) === Number(ls.season));
    if (!rows.length) return audit;
    const localFor = h => ls.owners?.[String(h)]?.localRosterId ?? null;
    const txSorted = [...(ls.transactions || [])].sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity) || String(a.transactionId).localeCompare(String(b.transactionId)));
    // For rookie selections, a consistent observed pick-right transfer chain is
    // the primary evidence of who held the pick at the draft. Current roster
    // custody must never rewrite a pick owner proven by observed pick trades.
    const pickKeyFor = r => r.draftKind === 'rookie' && r.originalHandle != null && r.round != null ? `pick:${Number(r.season)}-${Number(r.round)}-${String(r.originalHandle)}` : null;
    const observedPickOwnerAtDraft = r => {
      const key = pickKeyFor(r); if (!key) return null;
      const draftAt = Number.isFinite(Number(r.at)) ? Number(r.at) : null;
      let owner = String(r.originalHandle), saw = false, lastTx = null;
      for (const tx of txSorted) {
        const at = Number(tx.at);
        if (draftAt != null && Number.isFinite(at) && at > draftAt) continue;
        for (const pk of tx.draftPicks || []) {
          if (pk.key !== key) continue;
          if (pk.ownerHandle == null) return null;
          const prev = pk.previousOwnerHandle != null ? String(pk.previousOwnerHandle) : null;
          if (prev != null && prev !== owner) return null;
          owner = String(pk.ownerHandle); saw = true; lastTx = tx.transactionId != null ? String(tx.transactionId) : null;
        }
      }
      return saw ? { owner, transactionId: lastTx } : null;
    };
    // Record the earliest observed exit for each player. Drops name the prior
    // owner directly; a two-team trade add without a drop row proves the other
    // roster sent the player. A later add must never be used to overwrite the
    // original draft owner when no departure from that owner is observed.
    const firstDeparture = new Map();
    for (const tx of txSorted) {
      const record = (playerId, fromHandle, transactionId, at, basis) => {
        if (playerId == null || fromHandle == null) return;
        const pid = String(playerId);
        if (!firstDeparture.has(pid)) firstDeparture.set(pid, { handle: String(fromHandle), transactionId, at, basis });
      };
      for (const d of tx.drops || []) {
        if (d && d.playerId != null && d.fromHandle != null) record(d.playerId, d.fromHandle, tx.transactionId, tx.at, 'earliest observed drop from owner');
      }
      const tradeRosters = (tx.rosterIds || []).filter(x => x != null).map(String);
      for (const a of tx.adds || []) {
        if (!a || a.playerId == null) continue;
        let from = a.fromHandle != null ? String(a.fromHandle) : null;
        let basis = 'earliest observed departure from owner';
        if (from == null && tx.type === 'trade' && a.toHandle != null && tradeRosters.length === 2) {
          const other = tradeRosters.find(h => h !== String(a.toHandle));
          if (other) { from = other; basis = 'earliest observed trade departure from owner'; }
        }
        if (from != null && String(a.toHandle) !== from) record(a.playerId, from, tx.transactionId, tx.at, basis);
      }
    }
    const finalOwner = new Map();
    for (const [h, pids] of Object.entries(ls.finalRosters || {})) {
      for (const pid of pids || []) if (!finalOwner.has(String(pid))) finalOwner.set(String(pid), String(h));
    }
    for (const r of rows) {
      const reported = r.selectingHandle != null ? String(r.selectingHandle) : null;
      if (reported == null) continue;
      const pid = String(r.playerId);
      const fd = firstDeparture.get(pid);
      const pickEvidence = observedPickOwnerAtDraft(r);
      let evidenceOwner = null, basis = null, evidenceTransactionId = null;
      if (pickEvidence) {
        // Observed pick-right transfer custody is the primary evidence for a
        // rookie pick owner at the draft. Use it only when it conflicts with
        // the reported pick owner.
        if (pickEvidence.owner === reported) continue;
        evidenceOwner = pickEvidence.owner;
        basis = 'observed pick-right custody at draft';
        evidenceTransactionId = pickEvidence.transactionId;
      } else if (r.draftKind === 'startup') {
        // Startup slots have no future pick-right ledger, and raw startup labels
        // can be stale after a roster swap. Use earliest observed departure, else
        // current roster custody.
        evidenceOwner = fd?.handle ?? finalOwner.get(pid) ?? null;
        basis = fd ? fd.basis : 'current roster custody (no observed departure)';
        evidenceTransactionId = fd?.transactionId || null;
      } else {
        // Rookie pick ownership is proven by the pick-right ledger, not by where
        // the drafted player sits later. With no observed pick transfer, keep the
        // reported pick owner; a later player move is a player-custody issue,
        // never evidence of a pick transfer.
        continue;
      }
      if (evidenceOwner == null || String(evidenceOwner) === reported) continue;
      r.reportedSelectingHandle = reported;
      r.reportedSelectingLocal = r.selectingLocal;
      r.selectingHandle = String(evidenceOwner);
      const local = localFor(evidenceOwner);
      if (local != null) r.selectingLocal = Number(local);
      if (r.draftKind === 'startup') {
        r.reportedOriginalHandle = r.originalHandle != null ? String(r.originalHandle) : null;
        r.originalHandle = String(evidenceOwner);
        if (local != null) r.originalLocal = Number(local);
      }
      r.ownerReconciliation = {
        basis, reportedHandle: reported, reconciledHandle: String(evidenceOwner),
        draftId: String(r.draftId), draftKind: r.draftKind, slot: r.slot, playerId: pid,
        evidenceTransactionId, evidenceAt: pickEvidence ? null : (fd?.at ?? null)
      };
      audit.push({ leagueId: String(ls.leagueId), season: Number(ls.season), draftId: String(r.draftId), draftKind: r.draftKind,
        slot: r.slot, playerId: pid, reportedHandle: reported, reconciledHandle: String(evidenceOwner),
        basis, evidenceTransactionId });
    }
    return audit;
  },

  async fetchSeasonChain(leagueId, league) {
    const seasons = [{ leagueId, previousLeagueId:league.previous_league_id, season: league.season, draftId:league.draft_id ?? null, settings:league.settings, scoring:league.scoring_settings, slots:(league.roster_positions||[]).filter(s=>!['BN','IR','TAXI'].includes(s)) }];
    let prevId = league.previous_league_id;
    if (prevId === '0') prevId = null;
    let guard = 0;
    const visited=new Set([String(league.league_id)]);
    seasons.fetchErrors = [];
    while (prevId && guard < 25 && !visited.has(String(prevId))) {
      visited.add(String(prevId));
      guard++;
      let lg;
      try { lg = await Vault.sleeperJson(`https://api.sleeper.app/v1/league/${prevId}`, 240); } catch (e) {
        seasons.fetchErrors.push({ leagueId: String(prevId), message: String(e?.message || e) });
        console.warn('Season chain lookup unavailable', prevId, e);
        break;
      }
      if (!lg || lg.error) { seasons.fetchErrors.push({ leagueId: String(prevId), message: lg?.error || 'invalid league response' }); break; }
      seasons.push({ leagueId: prevId, previousLeagueId:lg.previous_league_id, season: lg.season, draftId:lg.draft_id ?? null, settings:lg.settings, scoring:lg.scoring_settings, slots:(lg.roster_positions||[]).filter(s=>!['BN','IR','TAXI'].includes(s)) });
      prevId = lg.previous_league_id === '0' ? null : lg.previous_league_id;
    }
    return seasons;
  },

  /* Full fetch-build-grade pipeline for a league's real trade history — shared by
     Trade Grades and the Manager page so both read the exact same graded trades
     instead of running two copies of this fetch that could drift apart. Covers
     every season in the league's real history (previous_league_id chain), not
     just the current one. Preserve season-local roster membership before
     projecting transactions onto the supported franchise chain. */
  /* Bounded, retryable transaction-week loader shared by Managers and Trade Grades.
     Historic weeks use the existing browser cache; current-season transactions
     still bypass HTTP cache. Failed weeks remain null and are disclosed, never
     turned into an empty list that would hide real completed trades. */
  async fetchLeagueTradeWeeks(seasonChain, activeLeagueId, onProgress = null) {
    const jobs = seasonChain.flatMap(s => [...Array(19)].map((_, i) =>
      ({ leagueId: s.leagueId, week: i })));
    const out = new Map(), total = jobs.length;
    let next = 0, done = 0, failures = 0;
    const worker = async () => {
      while (next < total) {
        const job = jobs[next++];
        const i = job.week;
        const key = String(job.leagueId) + ':' + i;
        let weeks = null;
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const result = await Vault.sleeperJson(
              `https://api.sleeper.app/v1/league/${job.leagueId}/transactions/${i}`,
              String(job.leagueId) === String(activeLeagueId) ? 0 : 60);
            if (!Array.isArray(result)) throw new Error('Non-array transaction response');
            weeks = result;
            break;
          } catch (e) {
            if (attempt === 1) console.warn('Sleeper trade week unavailable', job.leagueId, i, e);
          }
        }
        if (weeks === null) failures++;
        out.set(key, weeks);
        done++;
        if (typeof onProgress === 'function' && (done % 8 === 0 || done === total)) {
          try { onProgress({ done, total, failures }); } catch (e) { console.warn('Trade loading progress handler failed', e); }
        }
      }
    };
    await Promise.all([...Array(Math.min(8, total))].map(worker));
    return out;
  },
  // One evaluation owns the current-season reads. Never memoize a mutable
  // scoring context by league ID or let another offer consume the same load.
  async prepareTradeLoad(leagueId, onProgress = null) {
    const epoch = Vault._tradeEpoch || 0;
    const liveWeeks = Vault.fetchLeagueTradeWeeks([{ leagueId }], leagueId, onProgress);
    const built = await Vault.buildLeagueTeams(leagueId, { liveWeeks });
    if (epoch !== (Vault._tradeEpoch || 0) || String(built.league.league_id) !== String(leagueId)) {
      throw new Error('League snapshot changed during load');
    }
    return { built, liveWeeks, epoch, at: Date.now(), used: false };
  },
  async fetchAndGradeAllTrades(leagueId, { onProgress = null, includeOutcomes = false, includeManagerPortfolio = false, prepared = null } = {}) {
    const load = prepared || await Vault.prepareTradeLoad(leagueId, onProgress);
    if (load.used || load.epoch !== (Vault._tradeEpoch || 0) ||
        String(load.built.league.league_id) !== String(leagueId) ||
        (prepared && (Date.now() - load.at > 60000 || Date.now() < load.at))) {
      throw new Error('Expired or mismatched trade snapshot');
    }
    load.used = true;
    const { liveWeeks, built } = load;
    const { league, isSF, teams, slots, replacementLevels, remainingWeeks, source } = built;
    const seasonChain = await Vault.fetchSeasonChain(leagueId, league);
    const seasonErrors = [...(seasonChain.fetchErrors || [])];
    const prior = seasonChain.filter(s => String(s.leagueId) !== String(leagueId));
    const progress = onProgress && (p => onProgress({ ...p, done: p.done + 19, total: p.total + 19 }));
    const weekLoad = Vault.fetchLeagueTradeWeeks(prior, leagueId, progress);

    // Use exactly the current inputs that produced the teams above. Refetching
    // rosters, picks or sheets here can mix two snapshots during a trade.
    const { players: playersDb, ktcData, projData, rosters, traded } = source;
    const [playerHist, pickHist] = await Promise.all([
      Vault.fetchPlayerValueHistory(isSF, league.scoring_settings?.bonus_rec_te),
      Vault.fetchPickValueHistory()
    ]);
    const valMap = Vault.buildKtcValueMap(ktcData, isSF, league.scoring_settings?.bonus_rec_te);
    const ppgMap = Vault.buildProjectedPpgMapById(projData, league.scoring_settings);
    const bonusRecTe = league.scoring_settings?.bonus_rec_te;
    // Confidence bands (Vault.tradeConfidenceBand) for each graded trade — same
    // price-history signal the Trade Calculator uses, fetched here specifically for
    // this (unlike trade.html, nothing else in this pipeline already needed it).
    const playerVolatility = Vault.buildPlayerVolatilityMap(playerHist.snapshots, isSF, bonusRecTe);
    // Each trade is graded at the prices on the day it happened, not today's —
    // a deal that was fair in March shouldn't read "Unfair" because a player
    // broke out in September. Today's read is kept alongside as "how it aged".
    const pricer = Vault.buildHistoricalPricer(playerHist.snapshots, pickHist.snapshots, isSF, bonusRecTe);

    const teamById = new Map(teams.map(t => [t.rosterId, t]));


    // Each transaction week was fetched by the bounded shared scheduler above.
    // Keep its exact week index (0–18) so missing API responses remain visible.
    const tradeWeeks = await weekLoad;
    for (const [key, rows] of await liveWeeks) tradeWeeks.set(key, rows);
    const inputs = await Promise.all(seasonChain.map(async s => {
      const [seasonRosters, seasonDrafts, seasonTraded] = await Promise.all([
        s.leagueId === leagueId ? Promise.resolve(rosters) : Vault.sleeperJson(`https://api.sleeper.app/v1/league/${s.leagueId}/rosters`, 240).catch(e => { seasonErrors.push({leagueId:String(s.leagueId),season:s.season,resource:'rosters',message:String(e?.message||e)}); console.warn('Historical roster lookup unavailable', s.leagueId, e); return []; }),
        s.leagueId === leagueId && built.draftsAvailable ? source.drafts :
          Vault.sleeperJson(`https://api.sleeper.app/v1/league/${s.leagueId}/drafts`, 4).catch(e => { seasonErrors.push({leagueId:String(s.leagueId),season:s.season,resource:'drafts',message:String(e?.message||e)}); return null; }),
        s.leagueId===leagueId?Promise.resolve(traded):Vault.sleeperJson(`https://api.sleeper.app/v1/league/${s.leagueId}/traded_picks`,4).catch(e=>{ seasonErrors.push({leagueId:String(s.leagueId),season:s.season,resource:'traded_picks',message:String(e?.message||e)}); return null; })
      ]);
      return {...s,rosters:Array.isArray(seasonRosters)?seasonRosters:[],seasonDrafts,seasonTraded};
    }));
    const identities=Vault.franchiseIndex(inputs);
    const historicalTeams=[];
    for(const f of identities.franchises.values()){
      const row=f.history[0];
      let team=teamById.get(f.handle);
      if(!team){
        team={rosterId:f.handle,teamName:row.year+' · Team '+row.id,record:row.record,archived:true,picks:[]};
        historicalTeams.push(team);
      }
      teamById.set(f.handle,{...team,franchiseId:f.franchiseId});
    }
    const seasonTrades = await Promise.all(inputs.map(async s => {
      const {rosters:seasonRosters,seasonDrafts,seasonTraded}=s;
      const weeks = [...Array(19)].map((_, i) => tradeWeeks.get(String(s.leagueId) + ':' + i) ?? null);
      const schedule = includeOutcomes ? await Vault.sleeperJson('https://api.sleeper.app/schedule/nfl/regular/' + s.season, 1440).catch(() => null) : null;
      const rows=identities.byLeague.get(String(s.leagueId));
      const translateRoster = id => rows.get(Number(id))?.handle;
      const {missingWeeks,completeTxs,repeated,conflicts,conflictIds}=Vault.completedTransactions(weeks);
      const attribution=Vault.ownershipEvidence(rows,completeTxs);
      const rawTrades = completeTxs.filter(t => t.type === 'trade' && Array.isArray(t.roster_ids) && t.roster_ids.length === 2);
      const openTrades = s.leagueId === leagueId ? weeks.flatMap(w => Array.isArray(w) ? w : [])
        .filter(t => t?.type === 'trade' && ['pending','review'].includes(t.status) && (t.roster_ids || []).length === 2)
        .map(tx => ({ transaction_id: tx.transaction_id, status: tx.status,
          roster_ids: tx.roster_ids.map(translateRoster), created: Vault.tradeCompletedAt(tx), season: s.season })) : [];
      // A draft changes roster membership without necessarily appearing as an
      // ordinary add/drop transaction. Rewind only as far as the last completed
      // draft; earlier trade rosters remain unavailable until draft replay exists.
      // A missing API week or draft list also disables this evidence (not grades).
      const draftCutoff = Array.isArray(seasonDrafts) && !missingWeeks.length
        ? Math.max(0, ...seasonDrafts.filter(d => d.status === 'complete').map(d => +(d.start_time || 0)))
        : Infinity;
      const replay = Vault.replayTradeRosters(seasonRosters, completeTxs, { minTimestamp: draftCutoff, includeMembers:true });
      const ids=(seasonRosters||[]).map(r=>r.roster_id);
      if(Number(s.settings?.divisions)>1)s.settings={...s.settings,divisionByRoster:Object.fromEntries(seasonRosters.map(r=>[r.roster_id,r.settings?.division]))};
      const pickEvidence=!missingWeeks.length?Vault.historicalFuturePickEvidence(ids,Number(s.season),seasonTraded,completeTxs):new Map();
      const completed=tx=>Vault.historicalCompletedWeeks(Number(s.season),Vault.tradeCompletedAt(tx),Number(tx.leg));
      const observedThrough=includeOutcomes?Math.max(0,Math.min(Number(s.settings?.playoff_week_start)-1||0,Vault.historicalCompletedWeeks(Number(s.season),Date.now()))):0;
      const playoffStart=Number(s.settings?.playoff_week_start);
      const rules=includeOutcomes&&rawTrades.length&&Number.isInteger(playoffStart)&&s.settings?.playoff_round_type!=null&&
        Vault.postseasonRules(s.settings,ids.length,seasonRosters.map(r=>r.settings?.division));
      const playoffThrough=rules?Math.min(rules.rounds.at(-1).at(-1),Vault.historicalCompletedWeeks(Number(s.season),Date.now())):0;
      const bracket=rules&&observedThrough===playoffStart-1?await Vault.sleeperJson('https://api.sleeper.app/v1/league/'+s.leagueId+'/winners_bracket',4).catch(()=>null):null;
      // Remaining regular-season matchup pairings are needed for reconstructed
      // pre-trade title odds. Their scores are never used in the forecast.
      const scheduleThrough=includeOutcomes&&rawTrades.length&&Number.isInteger(playoffStart)&&playoffStart>=2&&playoffStart<=18?playoffStart-1:0;
      const maxWeek=Math.max(observedThrough,playoffThrough,scheduleThrough,0,...rawTrades.map(completed));
      const matchups=new Map();let nextWeek=Number(s.settings?.start_week??1);
      await Promise.all(Array.from({length:Math.min(4,maxWeek)},async()=>{while(nextWeek<=maxWeek){const w=nextWeek++;const m=await Vault.sleeperJson('https://api.sleeper.app/v1/league/'+s.leagueId+'/matchups/'+w,4).catch(()=>null);matchups.set(w,Vault.matchupEvidence(m));}}));
      const standingsCache=new Map();
      const standingsAt=tx=>{const w=completed(tx);if(!standingsCache.has(w))standingsCache.set(w,Vault.historicalStandings(ids,matchups,w,s.settings));return standingsCache.get(w);};

      const outcomeCache=new Map();
      const outcomeAt=tx=>{
        if(!includeOutcomes)return null;
        const pre=completed(tx),sep1=new Date(Date.UTC(Number(s.season),8,1)),kickoff=Date.UTC(Number(s.season),8,1+(8-sep1.getUTCDay())%7+3);
        const key=pre+':'+(Vault.tradeCompletedAt(tx)<kickoff);
        if(!outcomeCache.has(key))outcomeCache.set(key,Vault.observedTradeImprovement(ids,matchups,s.settings,Number(s.season),Vault.tradeCompletedAt(tx),observedThrough));
        const o=outcomeCache.get(key);if(!o)return null;
        // Credit only observed appearances on the receiving roster, before a later
        // transfer/drop of that player. Do not treat gross starter points as net gain.
        const side=rid=>{
          const row=o.rows[String(rid)];if(!row)return null;
          const incoming=Object.entries(tx.adds||{}).filter(([id,r])=>String(r)===String(rid)).map(([id])=>id);
          const usage=missingWeeks.length?null:incoming.map(id=>{
            const later=completeTxs.filter(t=>Vault.tradeCompletedAt(t)>Vault.tradeCompletedAt(tx)&&String(t.drops?.[id])===String(rid)).sort((a,b)=>Vault.tradeCompletedAt(a)-Vault.tradeCompletedAt(b))[0];
            const end=later?Math.min(o.through,completed(later)):o.through;
            let starts=0,bench=0,points=0,pointsKnown=true,covered=0;
            for(let w=(o.excludedWeek??row.before.weeks)+1;w<=end;w++){
              const m=matchups.get(w)?.find(x=>String(x.roster_id)===String(rid));
              if(!Array.isArray(m?.starters)||!Array.isArray(m?.players))continue;
              covered++;
              if(m.starters.map(String).includes(id)){
                starts++;const v=m.players_points?.[id];if(Number.isFinite(v))points+=v;else pointsKnown=false;
              }else if(m.players.map(String).includes(id))bench++;
            }
            return {id,starts,bench,covered,points:pointsKnown&&covered?points:null};
          });
          return {...row,usage};
        };
        return {through:o.through,excludedWeek:o.excludedWeek,A:side(tx.roster_ids[0]),B:side(tx.roster_ids[1])};
      };
      // Retain even unpriced trades and non-trade departures for the asset trace.
      const lineageEvents=[];
      if(includeOutcomes)for(const tx of completeTxs){
        const at=Vault.tradeCompletedAt(tx);
        if(!Number.isFinite(at)||!at||!tx.transaction_id)continue;
        const isTrade=tx.type==='trade';
        const uncertain=isTrade && (tx.roster_ids||[]).some(id=>translateRoster(id)==null);
        const sides=new Map();
        const side=rid=>{const r=translateRoster(Number(rid));if(r==null)return null;if(!sides.has(r))sides.set(r,{owner:r,sent:[],received:[]});return sides.get(r);};
        for(const [id,r] of Object.entries(tx.drops||{}))side(r)?.sent.push('player:'+id);
        for(const [id,r] of Object.entries(tx.adds||{}))side(r)?.received.push('player:'+id);
        if(isTrade){
          for(const pk of tx.draft_picks||[]){
            const orig=translateRoster(Number(pk.roster_id));if(orig==null)continue;
            const asset='pick:'+pk.season+'-'+pk.round+'-'+orig;
            side(pk.previous_owner_id)?.sent.push(asset);side(pk.owner_id)?.received.push(asset);
          }
        }
        for(const x of sides.values())if(x.sent.length||x.received.length)lineageEvents.push({...x,id:String(tx.transaction_id)+':'+x.owner,at,kind:isTrade?'trade':'departure',uncertain});
      }
      const ownershipEvidence=includeOutcomes?{season:Number(s.season),through:observedThrough,playoffThrough,bracket,matchups,missingWeeks,settings:s.settings,expectedRosters:ids.length,rosterByOwner:new Map(ids.flatMap(id=>{const r=translateRoster(id);return r==null?[]:[[String(r),id]];}))}:null;
      const excludedParticipants=completeTxs.filter(t=>t.type==='trade').length-rawTrades.length;
      const matchupGaps=[...matchups].filter(([w,rows])=>w<=Math.max(observedThrough,playoffThrough)&&
        (!rows||(w<playoffStart&&rows.length!==ids.length))).map(([w])=>w).sort((a,b)=>a-b);
      // Reuse the weekly matchups, transaction log, rosters and schedule already
      // loaded for outcomes. Weekly matchup membership is authoritative. Sleeper
      // transaction buckets do not share the matchup week boundary, so replay
      // validation is left partial rather than marking valid snapshots disputed.
      const weekEndDates = {};
      if (Array.isArray(schedule)) for (const game of schedule) {
        const w = Number(game?.week), date = game?.date;
        if (Number.isInteger(w) && w >= 1 && /^\d{4}-\d{2}-\d{2}$/.test(String(date || '')) && Number.isFinite(Date.parse(date + 'T00:00:00Z')) && (!weekEndDates[w] || date > weekEndDates[w])) weekEndDates[w] = date;
      }
      const rosterSnapshots = [];
      if (includeOutcomes) for (let w = 1; w <= observedThrough; w++) {
        const mr = matchups.get(w);
        if (!Array.isArray(mr) || mr.length !== ids.length || new Set(mr.map(r => String(r?.roster_id))).size !== ids.length) continue;
        const idSet = new Set(ids.map(String)), rosters = {}; let ok = true;
        for (const row of mr) {
          const rid = String(row?.roster_id);
          if (!idSet.has(rid) || !Array.isArray(row.players)) { ok = false; break; }
          rosters[rid] = [...new Set([...row.players, ...(Array.isArray(row.starters) ? row.starters : [])].map(String))];
        }
        if (ok) rosterSnapshots.push({ week: w, rosters });
      }
      const txWithWeek = [];
      if (includeOutcomes) for (const tx of completeTxs) {
        let bucket = 0;
        for (let i = 1; i <= Math.min(18, observedThrough); i++) {
          const wr = weeks[i];
          if (Array.isArray(wr) && wr.some(t => String(t?.transaction_id) === String(tx.transaction_id))) { bucket = i; break; }
        }
        if (bucket) txWithWeek.push({ ...tx, week: bucket });
      }
      const historyBase = includeOutcomes ? {
        leagueId: String(s.leagueId), season: Number(s.season), observedThrough, weeks: observedThrough, snapshotSemantics: 'end-of-week',
        rosterSnapshots, transactions: txWithWeek, completeWeeks: [], draftResults: [],
        franchiseMap: Object.fromEntries([...rows.values()].map(r => [String(r.id), String(r.handle)])),
        weekEndDates, settings: s.settings, slots: s.slots, rosterCount: ids.length,
        transactionBoundary: 'Sleeper transaction buckets are offset from weekly matchup snapshots; weekly roster membership is snapshot-verified and transaction replay validation is withheld.'
      } : null;
      const lcTransactions = includeOutcomes ? completeTxs.map(t => {
        const at = Number(Vault.tradeCompletedAt(t)) || Number(t.created) || Number(t.status_updated) || 0;
        const rawRids = Array.isArray(t.roster_ids) ? [...new Set(t.roster_ids.map(Number).filter(Number.isFinite))] : [];
        const rosterIds = rawRids.map(id => translateRoster(id) ?? null);
        const adds = Object.entries(t.adds || {}).filter(([, rid]) => rid != null).map(([pid, rid]) => ({
          playerId: String(pid), toHandle: translateRoster(rid) ?? null,
          fromHandle: t.drops && t.drops[pid] != null ? (translateRoster(t.drops[pid]) ?? null) : null
        }));
        const drops = Object.entries(t.drops || {}).filter(([, rid]) => rid != null).map(([pid, rid]) => ({ playerId: String(pid), fromHandle: translateRoster(rid) ?? null }));
        const draftPicks = (t.draft_picks || []).map(pk => {
          const originalLocal = pk.roster_id != null ? Number(pk.roster_id) : null;
          const previousOwnerLocal = pk.previous_owner_id != null ? Number(pk.previous_owner_id) : null;
          const ownerLocal = pk.owner_id != null ? Number(pk.owner_id) : null;
          const originalHandle = originalLocal != null ? (translateRoster(originalLocal) ?? null) : null;
          const previousOwnerHandle = previousOwnerLocal != null ? (translateRoster(previousOwnerLocal) ?? null) : null;
          const ownerHandle = ownerLocal != null ? (translateRoster(ownerLocal) ?? null) : null;
          const slot = pk._asOfSlot ?? Vault.historicalPickSlot(pk, s.season, ids, standingsAt(t));
          const seasonN = Number(pk.season), roundN = Number(pk.round);
          const key = originalHandle != null && Number.isFinite(seasonN) && Number.isFinite(roundN) ? `pick:${seasonN}-${roundN}-${originalHandle}` : null;
          return { season: seasonN, round: roundN, originalHandle: originalHandle != null ? String(originalHandle) : null, previousOwnerHandle: previousOwnerHandle != null ? String(previousOwnerHandle) : null, ownerHandle: ownerHandle != null ? String(ownerHandle) : null, originalLocal, previousOwnerLocal, ownerLocal, key, slot: slot ? { round: Number(slot.round), tier: slot.tier, rank: slot.rank, basis: slot.basis, originalRoster: slot.originalRoster } : null };
        });
        let week = null;
        for (let i = 1; i <= Math.min(18, observedThrough); i++) { const wr = weeks[i]; if (Array.isArray(wr) && wr.some(x => String(x?.transaction_id) === String(t.transaction_id))) { week = i; break; } }
        const attRaw = attribution ? attribution(t) : null;
        const att = Array.isArray(attRaw) ? attRaw.map((x, i) => ({ ...x, handle: rosterIds[i] ?? null })) : null;
        const uncertain = !(Number.isFinite(at) && at > 0) || rawRids.length === 0 || rosterIds.some(x => x == null) || adds.some(a => a.toHandle == null) || drops.some(d => d.fromHandle == null) || draftPicks.some(p => !p.key || p.ownerHandle == null || (t.type === 'trade' && p.previousOwnerHandle == null)) || (t.type === 'trade' && rosterIds.length >= 2 && adds.some(a => !drops.some(d => d.playerId === a.playerId && d.fromHandle != null && d.fromHandle !== a.toHandle)));
        const wb = Number(t.settings?.waiver_bid ?? t.waiver_budget);
        return { transactionId: String(t.transaction_id), type: String(t.type || ''), status: String(t.status || ''), at: Number.isFinite(at) && at > 0 ? at : null, week, rosterIds: rosterIds.map(x => x == null ? null : String(x)), rosterCount: rawRids.length, multiTeam: t.type === 'trade' && rawRids.length > 2, adds, drops, draftPicks, waiverBudget: Number.isFinite(wb) && wb >= 0 ? wb : null, creator: t.creator != null ? String(t.creator) : null, commissioner: !!(t.settings?.is_commish), attribution: att, uncertain };
      }) : [];
      const lifecycleSeason = includeOutcomes ? {
        leagueId: String(s.leagueId), season: Number(s.season), previousLeagueId: s.previousLeagueId ?? null, draftId: s.draftId ?? null,
        settings: s.settings || {}, slots: s.slots || [], draftRounds: Number(s.settings?.draft_rounds ?? VAULT_CONFIG.PICK_ROUNDS.length),
        owners: Object.fromEntries([...rows.values()].map(r => [String(r.handle), { primary: r.primary ?? null, coOwners: r.coOwners || [], year: Number(r.year), localRosterId: r.id, teamName: teamById.get(r.handle)?.teamName || null }])),
        rosterByFranchise: Object.fromEntries([...rows.values()].map(r => [String(r.handle), Number(r.id)])),
        finalRosters: Object.fromEntries(seasonRosters.filter(r => r && r.roster_id != null).map(r => { const h = translateRoster(r.roster_id); return h == null ? null : [String(h), [...new Set((r.players || []).filter(Boolean).map(String))]]; }).filter(Boolean)),
        taxiByFranchise: Object.fromEntries(seasonRosters.filter(r => r && r.roster_id != null).map(r => { const h = translateRoster(r.roster_id); return h == null ? null : [String(h), [...new Set((r.taxi || []).filter(Boolean).map(String))]]; }).filter(Boolean)),
        reserveByFranchise: Object.fromEntries(seasonRosters.filter(r => r && r.roster_id != null).map(r => { const h = translateRoster(r.roster_id); return h == null ? null : [String(h), [...new Set((r.reserve || []).filter(Boolean).map(String))]]; }).filter(Boolean)),
        transactions: lcTransactions, drafts: [], selections: [], evidence: ownershipEvidence,
        integrity: { missingWeeks: [...missingWeeks], repeated, conflicts, conflictIds: conflictIds || [], excludedParticipants: completeTxs.filter(t => t.type === 'trade').length - rawTrades.length, rawCompleteTransactions: completeTxs.length, translatedTransactions: lcTransactions.length }
      } : null;
      return { missingWeeks, repeated, conflicts, conflictIds: conflictIds || [], excludedParticipants, matchupGaps, lineageEvents, ownershipEvidence, season: s.season, openTrades, _historyBase: historyBase, _lifecycleSeason: lifecycleSeason, _rawWeeks: weeks, _matchups: matchups, _seasonRosters: seasonRosters, _ids: ids, _observedThrough: observedThrough, _slots: s.slots, _settings: s.settings, _franchiseMap: historyBase ? historyBase.franchiseMap : null, trades: rawTrades.map(tx => ({
        ...tx,
        season: s.season, // which league season it happened in (Trade Grades' "This season")
        _observedImprovement:outcomeAt(tx),
        _historicalPickEvidence:pickEvidence.get(String(tx.transaction_id))??null,
        _rosterReplay: replay.get(String(tx.transaction_id)) || null, // original season roster IDs, before translation
        _historicalContention:tx.roster_ids.map(id=>standingsAt(tx)?.get(String(id))||null),
        seasonLeagueId:String(s.leagueId),seasonRosterIds:[...tx.roster_ids],
        attribution:attribution(tx),
        // Compatibility flag now gates unresolvable franchise participation.
        // Individual manager credit always requires separate side evidence.
        _ownerAttributionUncertain:tx.roster_ids.some(id=>translateRoster(id)==null) ||
          new Set(tx.roster_ids.map(translateRoster)).size!==2,
        drops:Object.fromEntries(Object.entries(tx.drops||{}).map(([pid,rid])=>[pid,translateRoster(rid)])),
        roster_ids: tx.roster_ids.map(translateRoster),
        adds: Object.fromEntries(Object.entries(tx.adds || {}).map(([pid, rid]) => [pid, translateRoster(rid)])),
        draft_picks: (tx.draft_picks || []).map(pk => ({
          ...pk,
          _asOfSlot:Vault.historicalPickSlot(pk,s.season,ids,standingsAt(tx)),
          roster_id: translateRoster(pk.roster_id),
          owner_id: translateRoster(pk.owner_id),
          previous_owner_id: pk.previous_owner_id != null ? translateRoster(pk.previous_owner_id) : pk.previous_owner_id
        }))
      })) };
    }));

    const weekErrors = seasonTrades.filter(s => s.missingWeeks.length).map(s => ({ season: s.season, weeks: s.missingWeeks }));
    const transactionAudit=seasonTrades.map(({season,repeated,conflicts,excludedParticipants,matchupGaps})=>
      ({season,repeated,conflicts,excludedParticipants,matchupGaps}));
    const pendingTrades = seasonTrades.flatMap(s => s.openTrades).filter((tx,i,arr)=>
      arr.findIndex(x=>String(x.transaction_id)===String(tx.transaction_id))===i);
    const seen = new Set();
    const trades = seasonTrades.flatMap(s => s.trades).filter(t => t && !seen.has(t.transaction_id) && seen.add(t.transaction_id));

    // teams[].picks only covers the LIVE future-tradeable window (Vault.futurePickYears)
    // — a completed draft correctly drops that year from it entirely, since it's no
    // longer a real asset you could trade today. But a real historical trade can
    // reference a year that was future AT THE TIME and has since drafted (e.g. a
    // 2026 pick traded before the 2026 rookie draft) — pricing that off teams[].picks
    // silently returns 0 once the year rolls off, which read as "missing value" on
    // otherwise-real completed trades. Build a separate pick index scoped to
    // whatever years actually show up in the real trade log instead, using the same
    // ownership-tracking + tier + value methodology buildLeagueTeams uses for the
    // live window, just not limited to it.
    const referencedYears = [...new Set(trades.flatMap(tx => (tx.draft_picks || []).map(pk => +pk.season)))];
    const pickValueByKey = new Map(), lineageDrafts=[],draftReports=new Map();
    const rawDraftResults = [];
    const draftLoad = { drafts: [], selections: [], excluded: [], ambiguous: [] };
    const selectionYears=includeManagerPortfolio||includeOutcomes?[...new Set([...referencedYears,...inputs.map(s=>Number(s.season))])]:referencedYears;
    if (selectionYears.length) {
      const priceYears = [...new Set([...referencedYears, ...selectionYears, ...teams.flatMap(t => (t.picks || []).map(p => +p.season))])].filter(Number.isFinite);
      const pickMap = Vault.buildKtcPickMap(ktcData, isSF, priceYears, league.scoring_settings?.bonus_rec_te);
      const drafted = await Vault.draftedPickPlayers(inputs, selectionYears, identities, playersDb, rawDraftResults, draftLoad);
      if (includeOutcomes) for (const st of seasonTrades) {
        const ls = st._lifecycleSeason; if (!ls) continue;
        ls.drafts = (draftLoad.drafts || []).filter(d => String(d.leagueId) === String(ls.leagueId));
        const reconciled = Vault.reconcileDraftSelectionOwners(ls, draftLoad.selections || []);
        if (reconciled.length) {
          ls.draftOwnerReconciliations = reconciled;
          ls.integrity = { ...(ls.integrity || {}), draftOwnerReconciliations: reconciled };
          for (const row of rawDraftResults) {
            if (String(row.leagueId) !== String(ls.leagueId) || row.season == null) continue;
            const sel = (draftLoad.selections || []).find(s => String(s.draftId) === String(row.draft_id) && String(s.playerId) === String(row.player_id) && s.ownerReconciliation);
            if (!sel) continue;
            if (sel.draftKind === 'startup') { row.original_roster_id = sel.selectingLocal; row.roster_id = sel.selectingLocal; }
            row.owner_id = sel.selectingLocal; row.by_roster_id = sel.selectingLocal;
            row.reconciled_owner = sel.selectingHandle;
          }
        }
        ls.selections = (draftLoad.selections || []).filter(sel => String(sel.leagueId) === String(ls.leagueId));
        ls.excludedDrafts = (draftLoad.excluded || []).filter(d => String(d.leagueId) === String(ls.leagueId));
        ls.ambiguousDraftKeys = (draftLoad.ambiguous || []).filter(k => String(k).startsWith(String(ls.season) + '-'));
      }
      if(includeManagerPortfolio){
        // Draft reporting covers startup and rookie selections. Production is
        // credited only to the selecting franchise before its first departure.
        for(const sel of draftLoad.selections||[]){
          const year=Number(sel.season),ridHandle=sel.selectingHandle,pid=sel.playerId;
          if(!ridHandle||!pid||!sel.at)continue;
          const season=seasonTrades.find(s=>Number(s.season)===year),ev=season?.ownershipEvidence;
          const roster=ev?.rosterByOwner.get(String(ridHandle));
          if(roster==null||ev.missingWeeks.length)continue;
          const asset='player:'+pid;
          const exit=season.lineageEvents.filter(e=>String(e.owner)===String(ridHandle)&&e.at>=sel.at&&e.sent.includes(asset)).reduce((at,e)=>Math.min(at,e.at),Infinity);
          const end=Number.isFinite(exit)?Math.min(ev.through,Vault.historicalCompletedWeeks(year,exit)):ev.through;
          // Exclude the incomplete acquisition week; preseason drafts can count week one.
          const first=Vault.firstFullWeek(year,sel.at);
          let covered=0,starts=0,points=0,scored=0;
          for(let w=first;w<=end;w++){
            const row=ev.matchups.get(w)?.find(r=>r.roster_id===roster);
            if(!row?.players?.map(String).includes(pid)||!Array.isArray(row.starters))continue;
            covered++;
            if(row.starters.map(String).includes(pid)){
              starts++;if(Number.isFinite(row.players_points?.[pid])){points+=row.players_points[pid];scored++;}
            }
          }
          if(!draftReports.has(ridHandle))draftReports.set(ridHandle,[]);
          draftReports.get(ridHandle).push({year,round:sel.round,name:sel.playerName,covered,starts,points:covered&&starts===scored?points:null,draftKind:sel.draftKind,draftId:sel.draftId,overall:sel.overall,draftSlot:sel.slot});
        }
        for(const [rid,rows] of draftReports) rows.sort((a,b)=>(a.year-b.year)||((a.draftKind==='startup'?0:1)-(b.draftKind==='startup'?0:1))||((a.overall??0)-(b.overall??0)));
      }
      const alternatives=new Map();
      if(includeOutcomes)for(const input of inputs){
        const source=seasonTrades.find(t=>Number(t.season)===Number(input.season));
        const translate=id=>identities.byLeague.get(String(input.leagueId))?.get(Number(id))?.handle;
        for(const [key,match] of Vault.draftAlternatives(drafted,source,input.seasonTraded,translate))alternatives.set(key,match);
      }
      if(includeOutcomes)for(const [key,p] of drafted)if(p.recipient!=null&&p.at>0){
        const source=seasonTrades.find(t=>Number(t.season)===Number(key.split('-')[0]));
        const custodyGap=Vault.draftCustody(p,source?.ownershipEvidence,source?.lineageEvents||[]);
        if(custodyGap&&alternatives.has(key))custodyGap.alternative=alternatives.get(key);
        lineageDrafts.push({owner:p.recipient,at:p.at,id:'draft:'+key,kind:'draft',custodyGap,sent:['pick:'+key],received:['player:'+p.pid]});
      }
      for(const [key,p] of drafted)if(!teams.some(t=>t.rosterId===Number(key.split('-')[2])))
        pickValueByKey.set(key,{value:valMap.get(Vault.normalizeName(p.name))||0,became:p.name});
      const ROUNDS = VAULT_CONFIG.PICK_ROUNDS;
      const pickOwner = new Map();
      referencedYears.forEach(y => ROUNDS.forEach(r => rosters.forEach(ro => pickOwner.set(`${y}-${r}-${ro.roster_id}`, ro.roster_id))));
      traded.filter(p => referencedYears.includes(+p.season)).forEach(p => {
        const to = Number(p.owner_id);
        if (to && to !== p.roster_id) pickOwner.set(`${p.season}-${p.round}-${p.roster_id}`, to);
      });

      // Draft slot (and so tier/value): the same expected order every page uses
      // (Vault.draftRanks), not a reconstruction of the real order at each draft.
      const n = teams.length, ranks = new Map();
      pickOwner.forEach((ownerRosterId, key) => {
        const [season, round, originalRosterId] = key.split('-').map(Number);
        if (!ranks.has(season)) ranks.set(season, Vault.draftRanks(teams, season));
        const rank = ranks.get(season).get(originalRosterId) || 1;
        const overall = (round - 1) * n + rank;
        const { round: ktcRound, tier } = Vault.ktcPickSlot(overall);
        const info = { value: pickMap.get(`${season}-${ktcRound}-${tier}`) || 0, ktcRound, ktcTier: tier, tier: Vault.leagueTier(rank, n), volatilityPct: Vault.pickVolatilityPct(pickMap, season, ktcRound) };
        // A used pick is worth, today, the player taken with it.
        const became = drafted.get(key);
        if (became) Object.assign(info, { value: valMap.get(Vault.normalizeName(became.name)) || 0, became: became.name });
        pickValueByKey.set(key, info);
      });
      // Price the live future-pick window too, so unresolved picks held today have
      // a current market value even when no trade has referenced them yet.
      const currentRows = identities.byLeague.get(String(leagueId));
      for (const t of teams) if (!t.archived) for (const p of t.picks || []) {
        const origLocal = Number(p.original);
        const origHandle = currentRows?.get(origLocal)?.handle ?? origLocal;
        const key = `${Number(p.season)}-${Number(p.round)}-${origHandle}`;
        if (pickValueByKey.has(key)) continue;
        if (!ranks.has(Number(p.season))) ranks.set(Number(p.season), Vault.draftRanks(teams, Number(p.season)));
        const rank = ranks.get(Number(p.season)).get(origHandle) || ranks.get(Number(p.season)).get(origLocal) || 1;
        const overall = (Number(p.round) - 1) * n + rank;
        const { round: ktcRound, tier } = Vault.ktcPickSlot(overall);
        pickValueByKey.set(key, { value: pickMap.get(`${Number(p.season)}-${ktcRound}-${tier}`) || 0, ktcRound, ktcTier: tier, tier: Vault.leagueTier(rank, n), volatilityPct: Vault.pickVolatilityPct(pickMap, Number(p.season), ktcRound) });
      }
    }

    // Historical evidence bundle and full-season metrics reuse the loaded
    // matchups, transactions, drafts, rosters and schedule. No new weekly calls.
    const history = [], seasonMetricsByFranchise = new Map();
    if (includeOutcomes) for (const st of seasonTrades) {
      const base = st._historyBase; if (!base) continue;
      const draftResults = rawDraftResults.filter(r => Number(r.season) === Number(st.season));
      const sourceRevision = Vault.historyHash({
        season: base.season, leagueId: base.leagueId, through: base.observedThrough, weekEndDates: base.weekEndDates,
        snapshots: base.rosterSnapshots.map(x => [x.week, x.rosters]),
        transactions: base.transactions.map(t => t.transaction_id).sort(),
        drafts: draftResults.map(d => [d.season, d.draft_id || d.draft_kind || '', d.draft_kind || '', d.round, d.roster_id, d.player_id]).sort()
      });
      history.push({ ...base, draftResults, sourceRevision });
      const sm = Vault.seasonMetrics({
        season: st.season, leagueId: base.leagueId, settings: st._settings || base.settings, slots: st._slots || base.slots || [],
        matchups: st._matchups, seasonRosters: st._seasonRosters, franchiseMap: base.franchiseMap,
        observedThrough: st._observedThrough, replacementLevels, playersDb
      });
      if (sm.supported) for (const [fid, rows] of sm.byFranchise) {
        if (!seasonMetricsByFranchise.has(fid)) seasonMetricsByFranchise.set(fid, []);
        seasonMetricsByFranchise.get(fid).push(...rows);
      }
    }
    for (const rows of seasonMetricsByFranchise.values()) rows.sort((a, b) => b.season - a.season);
    const historyPricer = {
      playerValue(playerId, isoDate) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(String(isoDate || ''))) return null;
        const p = playersDb[String(playerId)]; if (!p) return null;
        const name = `${p.first_name || ''} ${p.last_name || ''}`.trim(); if (!name) return null;
        const ms = Date.parse(isoDate + 'T23:59:59Z'); const v = pricer.player(name, ms);
        return Number.isFinite(v) && v > 0 ? v : null;
      }
    };
    const allGraded = trades.filter(tx=>!tx._ownerAttributionUncertain).map(tx => Vault.gradeTrade(tx, teamById, playersDb, valMap, pickValueByKey, teams, ppgMap, slots, replacementLevels, playerVolatility, pricer)).filter(Boolean);
    let managerPortfolio=null,managerPlayoffPortfolio=null;
    if(includeOutcomes){
      const timing=Vault.tradeTimingIndex(playerHist.snapshots,allGraded,isSF,bonusRecTe,Date.now(),pickHist.snapshots);
      const events=[...seasonTrades.flatMap(s=>s.lineageEvents),...lineageDrafts];
      const partial=weekErrors.length>0;
      const eventsByOwner=new Map();for(const e of events){const k=String(e.owner);if(!eventsByOwner.has(k))eventsByOwner.set(k,[]);eventsByOwner.get(k).push(e);}
      const eventIndexes=new Map([...eventsByOwner].map(([owner,rows])=>[owner,Vault.lineageEventIndex(rows)]));
      const emptyEventIndex=Vault.lineageEventIndex([]);
      const ownershipEvidence=seasonTrades.map(s=>s.ownershipEvidence).filter(Boolean);
      const productionEvidence=ownershipEvidence.map(ev=>({...ev,through:Math.max(ev.through||0,ev.playoffThrough||0)}));
      const names={};
      const evidenceBySeason=new Map(ownershipEvidence.map(s=>[Number(s.season),s]));
      const slotsBySeason=new Map(seasonChain.map(s=>[Number(s.season),s.slots]));
      const playoffEvidence=new Map(ownershipEvidence.filter(s=>Number(s.settings?.playoff_round_type)===0&&Array.isArray(s.bracket)&&s.playoffThrough>=Number(s.settings?.playoff_week_start)).map(s=>[Number(s.season),{...s,playoffs:true,through:s.playoffThrough,fromWeek:Number(s.settings.playoff_week_start)}]));
      const label=asset=>{
        if(asset.startsWith('player:')){const p=playersDb[asset.slice(7)];return p?((p.first_name||'')+' '+(p.last_name||'')).trim():'Unknown player';}
        const [year,round,orig]=asset.slice(5).split('-');return year+' round '+round+' pick ('+(teamById.get(Number(orig))?.teamName||'original team unavailable')+')';
      };
      for(const g of allGraded){
        g.marketTiming=Object.fromEntries(['A','B'].map(s=>[s,(g['to'+s]||[]).filter(a=>a.type==='player').map(a=>({id:a.id,name:a.name,...timing(a.name,g.created)}))]));
        g.pickTiming=Object.fromEntries(['A','B'].map(side=>[side,(g['to'+side]||[]).filter(a=>a.type==='pick').map(a=>({
          id:[a.season,a.round,a.original].join('-'),name:a.name,...timing(a,g.created)
        }))]));
        g.marketSales=Object.fromEntries(['A','B'].map(s=>[s,[
          ...(g.marketTiming[s==='A'?'B':'A']||[]).map(a=>({type:'player',name:a.name,mark:a})),
          ...(g.pickTiming[s==='A'?'B':'A']||[]).map(a=>({type:'pick',name:a.name,mark:a}))
        ].flatMap(({type,name,mark})=>{
          const review=Vault.historicalSaleEvidence(mark);
          return review?[{type,name,base:review.base,belowPriorHigh:review.belowPriorHigh,horizons:review.horizons,saleMark:mark}]:[];
        })]));
        g.marketReturn=Vault.tradeMarketReturn(g);
        if(g.tx._ownerAttributionUncertain)continue;
        const season=Number(g.tx.season);
        g.tradeWeekUsage=Vault.tradeWeekUsage(g,evidenceBySeason.get(season));
        g.competitiveContext=Vault.tradeSeasonContext(g,evidenceBySeason.get(season));
        g.realizedImprovement=Vault.realizedTradeImprovement(g,evidenceBySeason.get(season),events,playersDb,slotsBySeason.get(season));
        if(playoffEvidence.has(season))g.playoffImprovement=Vault.realizedTradeImprovement(g,playoffEvidence.get(season),events,playersDb,slotsBySeason.get(season));
        g.gameLedger=Object.fromEntries(['A','B'].map(s=>[s,Vault.tradeGameLedger(g,s,evidenceBySeason.get(season),playoffEvidence.get(season))]));
        g.assetLineage={};
        for(const s of ['A','B']){
          const rid=g['team'+s].rosterId;
          const roots=Object.entries(g.tx.adds||{}).filter(([,r])=>String(r)===String(rid)).map(([id])=>'player:'+id);
          for(const p of g.tx.draft_picks||[])if(String(p.owner_id)===String(rid)&&p.roster_id!=null)roots.push('pick:'+p.season+'-'+p.round+'-'+p.roster_id);
          const index=eventIndexes.get(String(rid))||emptyEventIndex,ownedEvents=index.sorted,event=index.byId.get(String(g.tx.transaction_id)+':'+rid);
          const tree=Vault.traceTradeAssets(ownedEvents,rid,roots,g.created,{partial:partial||g.tx.draft_picks?.some(p=>p.roster_id==null||p.previous_owner_id==null)});
          const holdings=new Map((rosters.find(r=>String(r.roster_id)===String(rid))?.players||[]).map(id=>['player:'+id,valMap.get(Vault.normalizeName(label('player:'+id)))??null]));
          for(const p of g['team'+s].picks||[])holdings.set('pick:'+p.season+'-'+p.round+'-'+p.original,p.value??null);
          tree.connection=Vault.connectedTradeReturn(index,event,roots,g.created,holdings,tree.partial);
          tree.connection.account=Vault.lineageAccount(tree.connection,g.valuedAt==='trade'&&!g.anyMissingValue?g[s==='A'?'toB':'toA']:null,productionEvidence,rid);
          delete tree.connection.spells;
          tree.connection.retained.forEach(a=>a.name=label(a.asset));tree.connection.prior.forEach(a=>a.name=label(a.asset));
          const decorate=n=>{n.name=names[n.asset]??(names[n.asset]=label(n.asset));if(n.sent)n.sentNames=n.sent.map(label);if(n.custodyGap)tree.partial=true;if(n.asset.startsWith('player:')){n.production=Vault.ownershipProduction(n,rid,productionEvidence);if(n.production&&tree.partial)n.production.partial=true;}n.children?.forEach(decorate);};
          tree.roots.forEach(decorate);g.assetLineage[s]=tree;
        }
      }
      if(includeManagerPortfolio){
        managerPortfolio=Vault.managerTradePortfolio(allGraded,evidenceBySeason,slotsBySeason,playersDb);
        managerPlayoffPortfolio=Vault.managerTradePortfolio(allGraded,playoffEvidence,slotsBySeason,playersDb,{playoffs:true});
        for(const g of allGraded){
          const id=String(g.tx.transaction_id);
          if(g.tx._ownerAttributionUncertain)continue;
          g.allocatedOutcome=Object.fromEntries(['A','B'].map(s=>{
            const owner=String(g['team'+s]?.rosterId);
            return [s,{regular:managerPortfolio.get(owner)?.byTrade[id]??null,playoff:managerPlayoffPortfolio.get(owner)?.byTrade[id]??null}];
          }));
        }
      }
      // Connect observed downstream transfers to their own independently allocated
      // portfolio outcomes. Do not roll them into the original trade a second time.
      const lineageGrades=new Map(allGraded.filter(g=>!g.tx?._ownerAttributionUncertain).map(g=>[String(g.tx.transaction_id),g]));
      for(const g of allGraded)for(const s of ['A','B']){
        const rid=String(g['team'+s]?.rosterId);
        const decorateImpact=n=>{
          if(n.status==='traded'&&n.event){
            const id=String(n.event).split(':')[0],later=lineageGrades.get(id);
            const side=later&&['A','B'].find(k=>String(later['team'+k]?.rosterId)===rid);
            if(side&&id!==String(g.tx.transaction_id)){
              const share=later.allocatedOutcome?.[side]?.regular;
              n.downstreamTrade={id,weekCount:share?.weeks??0,wins:share?share.head+share.median:null,points:share?.points??null};
            }
          }
          n.children?.forEach(decorateImpact);
        };
        g.assetLineage?.[s]?.roots?.forEach(decorateImpact);
      }
    }
    // Only load weekly stat books when there is a successfully replayed trade.
    // Estimates are separate from historical price statistics and manager grades.
    const replayYears=[...new Set(allGraded.filter(g=>g.valuedAt==='trade'&&!g.anyMissingValue&&g.tx._rosterReplay?.rostersBefore).flatMap(g=>[Number(g.tx.season),Number(g.tx.season)-1]))].filter(y=>Number.isInteger(y)&&y>=2018&&y<=Number(league.season));
    const books=new Map(await Promise.all(replayYears.map(async y=>[y,await fetch('data/weekly/'+y+'.json').then(r=>r.ok?r.json():null).catch(()=>null)])));
    const configs=new Map(seasonChain.map(s=>[Number(s.season),s]));
    const injuryBooks=await Vault.loadInjuryBooks(replayYears);

    for(const g of allGraded){
      const y=Number(g.tx.season),cfg=configs.get(y);
      if(includeManagerPortfolio&&g.assetLineage)g.strategicUsage=Object.fromEntries(['A','B'].map(s=>[s,Vault.strategicUsage(g,s,books,seasonTrades.find(t=>Number(t.season)===y)?.ownershipEvidence)]));
      if(cfg)try{g.historicalStrategy=Vault.historicalStrategicEstimate(g,playersDb,books.get(y),books.get(y-1),cfg.scoring,cfg.slots,Number(league.season),injuryBooks.get(y),{leagueSettings:cfg.settings,outcomeEvidence:seasonTrades.find(s=>Number(s.season)===y)?.ownershipEvidence});}catch(e){g.historicalEvidence={reason:'estimate-error'};console.warn('Historical strategy estimate unavailable',g.tx.transaction_id,e);}
      const availability=Vault.tradePlayerAvailability(g,injuryBooks.get(y),y);
      if(availability)g.playerAvailability=availability;
      // No need to retain full roster membership after computing the estimate.
      if(g.tx._rosterReplay){delete g.tx._rosterReplay.rostersBefore;delete g.tx._rosterReplay.leagueRostersBefore;}
    }
    const gradeIds = new Set(allGraded.map(g => String(g.tx.transaction_id)));
    const fullyPricedIds = new Set(allGraded.filter(g => !g.anyMissingValue).map(g => String(g.tx.transaction_id)));
    // Keep the complete Sleeper activity log separate from pricing success.
    // Price gaps should not make real completed trades disappear from Managers.
    const tradeActivity = trades.map(tx => ({
      transaction_id: tx.transaction_id, roster_ids: tx.roster_ids,
      seasonRosterIds:tx.seasonRosterIds,seasonLeagueId:tx.seasonLeagueId,attribution:tx.attribution,
      _ownerAttributionUncertain: tx._ownerAttributionUncertain,
      season: tx.season, created: Vault.tradeCompletedAt(tx),
      graded: gradeIds.has(String(tx.transaction_id)),
      priced: fullyPricedIds.has(String(tx.transaction_id))
    }));
    const tradeTeams=[...teams,...historicalTeams].map(t=>{
      const f=identities.franchises.get(t.rosterId);
      return {...teamById.get(t.rosterId),draftReport:draftReports.get(t.rosterId)||[],ownershipHistory:f?.history.map(({players,...row})=>row)};
    });
    // Universal lifecycle input. This is a normalized projection of the already
    // fetched season chain (all completed transactions, every real draft and its
    // selections, rosters, owners, and the existing dated price series). The
    // lifecycle engine applies events chronologically and never assigns package
    // outflows to specific inflows.
    let lifecycle = null;
    if (includeOutcomes) {
      const currentRows = identities.byLeague.get(String(leagueId));
      const playerInfo = {};
      const addPlayerInfo = pid => {
        if (pid == null) return; const key = String(pid); if (playerInfo[key]) return;
        const p = playersDb[key]; if (!p) return;
        const name = `${p.first_name || ''} ${p.last_name || ''}`.trim();
        playerInfo[key] = { id: key, name, position: p.position || null, fantasyPos: Vault.fantasyPos(p.position || '', name), team: p.team || null, yearsExp: Number.isFinite(Number(p.years_exp)) ? Number(p.years_exp) : null };
      };
      for (const st of seasonTrades) {
        const ls = st._lifecycleSeason; if (!ls) continue;
        for (const s of ls.selections || []) addPlayerInfo(s.playerId);
        for (const tx of ls.transactions || []) { for (const a of tx.adds) addPlayerInfo(a.playerId); for (const d of tx.drops) addPlayerInfo(d.playerId); }
        for (const pids of Object.values(ls.finalRosters || {})) for (const pid of pids) addPlayerInfo(pid);
      }
      const currentPicksMap = new Map();
      for (const t of teams) if (!t.archived) {
        for (const pid of t.rosterPlayers || []) addPlayerInfo(pid);
        for (const p of t.picks || []) {
          const origLocal = Number(p.original);
          const origHandle = currentRows?.get(origLocal)?.handle ?? origLocal;
          const key = `pick:${Number(p.season)}-${Number(p.round)}-${origHandle}`;
          if (currentPicksMap.has(key)) continue;
          const info = pickValueByKey.get(`${Number(p.season)}-${Number(p.round)}-${origHandle}`) || pickValueByKey.get(`${Number(p.season)}-${Number(p.round)}-${origLocal}`) || null;
          currentPicksMap.set(key, { assetKey: key, season: Number(p.season), round: Number(p.round), originalHandle: String(origHandle), ownerHandle: String(t.rosterId), value: info && Number.isFinite(info.value) ? info.value : null, ktcRound: info?.ktcRound ?? null, ktcTier: info?.ktcTier ?? null, tier: info?.tier ?? null });
        }
      }
      const rankCache = new Map();
      const teamCount = Math.max(1, teams.filter(t => !t.archived).length || teams.length || 10);
      const franchiseNames = {};
      for (const [h, t] of teamById) franchiseNames[String(h)] = t.teamName || `Team ${h}`;
      for (const [h, f] of identities.franchises) if (!franchiseNames[String(h)]) { const row = f.history[0]; franchiseNames[String(h)] = row ? `${row.year} · Team ${row.id}` : `Team ${h}`; }
      const pickDate = pickHist.snapshots.length ? pickHist.snapshots[pickHist.snapshots.length - 1].date : null;
      const playerDate = playerHist.snapshots.length ? playerHist.snapshots[playerHist.snapshots.length - 1].date : null;
      lifecycle = {
        schema: 'vault-asset-lifecycle-input-v1', leagueId: String(leagueId), leagueName: league.name || null, currentSeason: Number(league.season),
        isSF: !!isSF, superflex: !!isSF, scoringSettings: league.scoring_settings || {}, settings: league.settings || {}, slots: slots || [],
        draftRounds: Number(league.settings?.draft_rounds ?? VAULT_CONFIG.PICK_ROUNDS.length), teamCount, builtAt: Date.now(),
        seasons: seasonTrades.map(st => st._lifecycleSeason).filter(Boolean).map(ls => ({ ...ls, evidence: ls.evidence || null })),
        drafts: draftLoad.drafts || [], selections: draftLoad.selections || [], excludedDrafts: draftLoad.excluded || [], ambiguousDraftKeys: draftLoad.ambiguous || [],
        currentPicks: [...currentPicksMap.values()], currentTeams: teams.filter(t => !t.archived).map(t => ({ handle: String(t.rosterId), rosterId: t.rosterId, teamName: t.teamName || null, ownerId: t.ownerId || null, rosterPlayers: [...new Set((t.rosterPlayers || []).map(String))], taxiIds: [...new Set([...(t.taxiIds || [])].map(String))], reserveIds: [...new Set([...(t.reserveIds || [])].map(String))], record: t.record || null })),
        franchiseNames, playerInfo, replacementLevels: replacementLevels || null,
        pricingMeta: { playerSnapshots: playerHist.snapshots.length, pickSnapshots: pickHist.snapshots.length, latestPlayerDate: playerDate, latestPickDate: pickDate, quoteFreshnessDays: 7, source: 'existing Vault dated KTC player/pick series' },
        playerQuote(pid, ms) {
          const p = playersDb[String(pid)]; if (!p) return null;
          const name = `${p.first_name || ''} ${p.last_name || ''}`.trim(); if (!name) return null;
          const q = pricer.playerQuote(name, ms); if (!q) return null;
          return { value: q.value, date: q.date, at: q.at };
        },
        pickQuote(season, round, originalHandle, ms, slotMeta) {
          const yr = Number(season), rd = Number(round); if (!Number.isInteger(yr) || !Number.isInteger(rd)) return null;
          let ktcRound, tier, basis;
          if (slotMeta && Number.isFinite(Number(slotMeta.round)) && slotMeta.tier) { ktcRound = Number(slotMeta.round); tier = slotMeta.tier; basis = slotMeta.basis || 'existing trade-date pick slot'; }
          else {
            if (!rankCache.has(yr)) rankCache.set(yr, Vault.draftRanks(teams, yr));
            const rankMap = rankCache.get(yr);
            const rank = slotMeta && Number.isFinite(Number(slotMeta.rank)) ? Number(slotMeta.rank) : (originalHandle != null ? (rankMap.get(Number(originalHandle)) ?? rankMap.get(String(originalHandle))) : null) ?? Math.ceil(teamCount / 2);
            const safeRank = Math.max(1, Math.min(teamCount, rank));
            const ks = Vault.ktcPickSlot((rd - 1) * teamCount + safeRank); ktcRound = ks.round; tier = ks.tier; basis = slotMeta?.basis || 'draft-rank estimate from current team strength';
          }
          const q = pricer.pickQuote(yr, ktcRound, tier, ms); if (!q) return null;
          return { value: q.value, date: q.date, at: q.at, ktcRound, tier, basis };
        }
      };
    }
    if (load.epoch !== (Vault._tradeEpoch || 0)) throw new Error('Trade snapshot was refreshed');
    return { league, isSF, teams:tradeTeams, lineageDrafts, slots, allGraded, tradeActivity, pendingTrades, transactionAudit, weekErrors, seasonErrors, managerPortfolio, managerPlayoffPortfolio, remainingWeeks: remainingWeeks || [], history, seasonMetricsByFranchise, historyPricer, replacementLevels, leagueId: String(leagueId), lifecycle };
  },

  /* ---------- Manager tendencies ----------
     Aggregates every graded trade into a per-manager record — not just net value,
     but HOW they trade: volume, whether their trades fit their own timeline, pick
     direction, age direction, and their lopsided-trade record. Shared basis for
     Trade Grades' league summary and the Manager page's fuller profile.
     `teams` (optional, the full league from buildLeagueTeams) seeds every manager
     with a zero-trade record first — without it, a manager who's made zero trades
     silently disappears instead of showing up as "hasn't traded". */
  buildManagerStats(allGraded, teams, tradeActivity = null, scope = 'manager') {
    // A fourth argument explicitly selects the franchise ledger. Personal
    // profiles use only corroborated actions by the current primary account.
    const franchise=scope==='franchise';
    const eligible=(tx,team)=>franchise || (!team.franchiseId && !tx.attribution && !tx.seasonLeagueId) ||
      !!(team.ownerId && tx.attribution?.some(a=>a.handle===team.rosterId && a.role==='primary' && a.managerId===String(team.ownerId)));
    const byTeam = new Map();
    const ensure = team => {
      if (!byTeam.has(team.rosterId)) byTeam.set(team.rosterId, {
        teamName: team.teamName, rosterId: team.rosterId, record: team.record,
        personalEvidence:!franchise && !!team.franchiseId,
        trades: 0, pricedTrades: 0, fitTrades: 0, ageTrades: 0, won: 0, lost: 0, wonNow: 0, lostNow: 0, netValue: 0, netValueToday: 0, fitSum: 0,
        netPicks: 0, ageDeltaSum: 0, olderCount: 0, youngerCount: 0,
        fair: 0, lopsided: 0, unfair: 0, unfairFor: 0, unfairAgainst: 0,
        fairNow: 0, lopsidedNow: 0, unfairNow: 0,
        best: null, worst: null,
        posNet: { QB: 0, RB: 0, WR: 0, TE: 0 },
        youthIn: 0, youthOut: 0, veteranIn: 0, veteranOut: 0,
        nflTeamCounts: new Map(),
        picksInCount: 0, picksOutCount: 0,
        optUpCount: 0, optDownCount: 0, consolidateCount: 0, splitCount: 0
      });
      return byTeam.get(team.rosterId);
    };
    (teams || []).forEach(ensure);
    if (tradeActivity) {
      const counted = new Set();
      const teamById = new Map((teams || []).map(t => [String(t.rosterId), t]));
      tradeActivity.forEach(tx => {
        const id = String(tx.transaction_id);
        if (counted.has(id) || tx._ownerAttributionUncertain) return;
        counted.add(id);
        const participants = new Set((tx.roster_ids || []).map(String));
        participants.forEach(rid => { const team = teamById.get(rid); if (team && eligible(tx,team)) ensure(team).trades++; });
      });
    }
    allGraded.forEach(g => {
      [
        { team: g.teamA, dVal: g.dValueAdjA, dValToday: g.dValueAdjAToday, favor: -g.fairness.overallSigned, fit: g.combinedFitA, timeline: g.timelineA, opp: g.teamB.teamName, received: g.toA, given: g.toB, dOpt: g.dOptA },
        { team: g.teamB, dVal: -g.dValueAdjA, dValToday: -g.dValueAdjAToday, favor: g.fairness.overallSigned, fit: g.combinedFitB, timeline: g.timelineB, opp: g.teamA.teamName, received: g.toB, given: g.toA, dOpt: g.dOptB }
      ].forEach(({ team, dVal, dValToday, favor, fit, timeline, opp, received, given, dOpt }) => {
        const s = ensure(team);
        if (g.tx._ownerAttributionUncertain || !eligible(g.tx,team)) return; // do not ascribe an old owner's trade to a replacement
        if (!tradeActivity) s.trades++;
        // A trade with an unresolvable asset (a player since retired/dropped/left
        // the league, priced 0 by resolveTradeAssets' fallback) still really
        // happened — trade volume stays a true fact regardless — but every VALUE-
        // based stat below would be corrupted by treating "we don't know this
        // player's price" as "this player was worth nothing." That's exactly the
        // shape of an extreme blowout, so these trades were disproportionately
        // winning "best/worst move" and skewing net value/fair-lopsided buckets
        // off real, often near-even trades. Trade Grades already shows a "(some
        // asset values unavailable)" caveat per-trade for the same reason; this
        // is the same fix for the aggregated Manager stats, which had no caveat
        // at all. Skips the rest of this trade's contribution entirely rather
        // than trying to partially correct it — there's no reliable way to know
        // how far off a guessed replacement value would be.
        if (g.anyMissingValue) return;
        s.pricedTrades++;
        s.netValue += dVal; s.netValueToday += dValToday;
        if (!g.historyFitUnavailable) {
          s.fitSum += fit; s.fitTrades++;
          s.ageDeltaSum += timeline.dAge; s.ageTrades++;
          if (timeline.dAge > 0.25) s.olderCount++; else if (timeline.dAge < -0.25) s.youngerCount++;
          if (dOpt > 1) s.optUpCount++; else if (dOpt < -1) s.optDownCount++;
        }
        const pickValue = list => list.filter(a => a.type === 'pick').reduce((n, a) => n + a.value, 0);
        const pickDelta = pickValue(received) - pickValue(given);
        s.netPicks += pickDelta;
        if (dVal > 0) s.won++; else if (dVal < 0) s.lost++;
        if (dValToday > 0) s.wonNow++; else if (dValToday < 0) s.lostNow++;
        if (pickDelta > 500) s.picksInCount++; else if (pickDelta < -500) s.picksOutCount++;
        // Piece count, not value: fewer pieces back than sent = consolidating.
        if (received.length < given.length) s.consolidateCount++; else if (received.length > given.length) s.splitCount++;
        const bucket = g.fairness.overallPct >= VAULT_CONFIG.LOPSIDED_PCT ? 'unfair' : g.fairness.overallPct >= VAULT_CONFIG.FAIR_PCT ? 'lopsided' : 'fair';
        s[bucket]++;
        const tg = Vault.todayGrade(g);
        const pctNow = tg ? tg.pct : g.fairness.overallPct;
        s[pctNow >= VAULT_CONFIG.LOPSIDED_PCT ? 'unfairNow' : pctNow >= VAULT_CONFIG.FAIR_PCT ? 'lopsidedNow' : 'fairNow']++;
        if (bucket === 'unfair') { if (favor > 0) s.unfairFor++; else s.unfairAgainst++; }
        // Best/worst judged by how the deal turned out (today's prices), with
        // the trade-day number kept alongside.
        const rec = { opp, dVal, dValToday, pctDiff: g.pctDiff, created: g.created, gradeThen: g.bucket, gradeNow: tg ? tg.bucket : g.bucket };
        if (!s.best || dValToday > s.best.dValToday) s.best = rec;
        if (!s.worst || dValToday < s.worst.dValToday) s.worst = rec;

        // Which positions this manager nets toward/away from, across every trade.
        ['QB', 'RB', 'WR', 'TE'].forEach(pos => {
          const inVal = received.filter(a => a.pos === pos).reduce((sum, a) => sum + a.value, 0);
          const outVal = given.filter(a => a.pos === pos).reduce((sum, a) => sum + a.value, 0);
          s.posNet[pos] += inVal - outVal;
        });
        // Youth-vs-veteran tilt, using the same position-aware age bands archetype
        // fit already relies on — not just a flat average age delta.
        received.forEach(a => {
          const cls = Vault.assetTimelineClass(a);
          if (cls === 'young') s.youthIn += a.value; else if (cls === 'veteran') s.veteranIn += a.value;
        });
        given.forEach(a => {
          const cls = Vault.assetTimelineClass(a);
          if (cls === 'young') s.youthOut += a.value; else if (cls === 'veteran') s.veteranOut += a.value;
        });
        // NFL-team clustering on players actually acquired — surfaces a real
        // "keeps buying into the same real-life offense" pattern if one exists.
        received.filter(a => a.type === 'player' && a.team).forEach(a => {
          s.nflTeamCounts.set(a.team, (s.nflTeamCounts.get(a.team) || 0) + 1);
        });
      });
    });
    return [...byTeam.values()].map(s => ({
      ...s,
      avgFit: s.fitTrades ? s.fitSum / s.fitTrades : 0,
      avgAgeDelta: s.ageTrades ? s.ageDeltaSum / s.ageTrades : 0,
      aged: s.netValueToday - s.netValue // value their trades gained (or lost) after being made
    // Ranked by Net Then, the price they got on the day (2026-10-19). On 2.6
    // million real trade-sides (VaultValues research-batch.js), getting good prices
    // is a real, repeatable skill (a manager's edge in some trades predicts the
    // others, and the next season), but how the pieces moved afterward is luck
    // (season to season correlation 0.01). Net Now used to lead.
    })).sort((a, b) => b.netValue - a.netValue);
  },

  // Turns one manager's aggregated stats into plain-English tendency notes — the
  // narrative layer a raw stat line can't carry on its own.
  /* One-line trading identity for the Managers summary table: a short style
     label plus a plain-English description. Every label comes from a rule a
     manager can check against their own trade log ("60%+ of deals", "avg +0.5
     yrs"), not a hidden score — same principle as the fairness verdict. */
  managerProfile(s, leagueAvgTrades) {
    if(s.personalEvidence&&!s.trades)return {style:'Unconfirmed',tone:'neutral',blurb:'No corroborated initiations by the current primary manager. Franchise results include all identifiable roster trades.'};
    if (!s.trades) return { style: 'Sits tight', tone: 'neutral', blurb: "Hasn't made a trade yet." };
    if (!s.pricedTrades) return { style: 'Trades not priced', tone: 'neutral', blurb: "Trades recorded, but none have reliable values." };
    const most = n => n >= Math.ceil(s.pricedTrades * 0.6);
    const fmt = n => (n >= 0 ? '+' : '−') + Math.abs(Math.round(n)).toLocaleString();

    let core, tone;
    if (most(s.consolidateCount)) { core = 'consolidator'; tone = 'violet'; }
    else if (most(s.splitCount)) { core = 'depth builder'; tone = 'sky'; }
    else if ((s.ageTrades && s.avgAgeDelta <= -0.5) || most(s.picksInCount)) { core = 'youth & picks buyer'; tone = 'emerald'; }
    else if ((s.ageTrades && s.avgAgeDelta >= 0.5) || most(s.picksOutCount)) { core = 'win-now buyer'; tone = 'amber'; }
    else { core = 'value trader'; tone = 'neutral'; }
    const volume = leagueAvgTrades && s.trades >= leagueAvgTrades * 1.5 ? 'Active '
      : leagueAvgTrades && s.trades <= leagueAvgTrades * 0.5 ? 'Occasional ' : '';
    const style = volume ? volume + core : core.charAt(0).toUpperCase() + core.slice(1);

    // "3 of 5 deals", or "in their only trade" when there's just one.
    const share = n => s.pricedTrades === 1 ? 'in their only trade' : `in ${n} of ${s.pricedTrades} deals`;
    const yrs = d => (d < 0 ? '−' : '+') + Math.abs(d).toFixed(1);
    const how = {
      'consolidator': `Sends more pieces than they get back ${share(s.consolidateCount)}.`,
      'depth builder': `Turns one piece into several ${share(s.splitCount)}.`,
      'youth & picks buyer': s.ageTrades && s.avgAgeDelta <= -0.5 ? `Gets younger through trades (avg ${yrs(s.avgAgeDelta)} yrs per deal).` : `Nets draft picks ${share(s.picksInCount)}.`,
      'win-now buyer': s.ageTrades && s.avgAgeDelta >= 0.5 ? `Adds older, proven talent (avg ${yrs(s.avgAgeDelta)} yrs per deal).` : `Spends draft picks ${share(s.picksOutCount)}.`,
      'value trader': 'No clear lean toward youth, veterans, or picks.'
    }[core];

    // Value at trade time, then how it has aged. Each clause says where things
    // stand today, so "aged poorly" never sits next to a team still well ahead.
    const one = s.pricedTrades === 1, deals = one ? 'the deal' : 'the deals';
    const side = v => (v >= 250 ? 1 : v <= -250 ? -1 : 0);
    const then = side(s.netValue), now = side(s.netValueToday);
    const swing = s.netValueToday - s.netValue;
    const today = `${fmt(s.netValueToday)} today`;
    let outcome = then > 0 ? `Came out ahead at trade time (${fmt(s.netValue)})`
      : then < 0 ? `Gave up value at trade time (${fmt(s.netValue)})`
      : 'Roughly even at trade time';
    // Ahead overall while losing most deals (or the reverse): a few big results
    // outweighed more small ones. Said, so it doesn't read as a contradiction
    // of the W-L column.
    if (!one && then > 0 && s.won < s.lost) outcome += `, though they won only ${s.won} of ${s.pricedTrades}: ${s.won === 1 ? 'the win was' : 'the wins were'} bigger`;
    else if (!one && then < 0 && s.won > s.lost) outcome += `, though they won ${s.won} of ${s.pricedTrades}: ${s.lost === 1 ? 'the loss was' : 'the losses were'} bigger`;
    if (Math.abs(swing) >= 1000 || now !== then) {
      if (now === then) outcome += then === 0 ? `; still about even (${today})`
        : (swing > 0) === (then > 0) ? `, and ${deals} ${one ? 'has' : 'have'} aged even ${then > 0 ? 'better' : 'worse'} (${today})`
        : `; still ${then > 0 ? 'ahead' : 'behind'} today, by less (${fmt(s.netValueToday)})`;
      else outcome += now > 0 ? `; ${deals} ${one ? 'has' : 'have'} aged well since (${today})`
        : now < 0 ? `; ${deals} ${one ? 'has' : 'have'} aged poorly since (${today})`
        : `; about even today (${today})`;
    }
    // Market prices (managers.html adds netMarket) only when they tell a
    // different story than today's KTC values.
    let market = '';
    if (s.netMarket != null && side(s.netMarket) !== now) {
      market = ` At market prices, ${side(s.netMarket) > 0 ? 'ahead' : side(s.netMarket) < 0 ? 'behind' : 'about even'} (${fmt(s.netMarket)}).`;
    }

    const fit = s.fitTrades && s.avgFit >= 1.5 ? (one ? ' The trade fit their own timeline and needs.' : ' Their trades usually fit their own timeline and needs.')
      : s.fitTrades && s.avgFit <= -1.5 ? (one ? ' The trade worked against their own timeline or needs.' : ' Their trades often work against their own timeline or needs.') : '';
    return { style, tone, blurb: `${how} ${outcome}.${market}${fit}` };
  },

  managerTendencyNotes(s, leagueAvgTrades) {
    if (s.trades === 0) return [{ tone: 'neutral', text: "Hasn't made a trade this season." }];
    const notes = [];
    if (leagueAvgTrades > 0) {
      if (s.trades >= leagueAvgTrades * 1.5) notes.push({ tone: 'neutral', text: `Active trader — ${s.trades} trades vs. a league average of ${leagueAvgTrades.toFixed(1)}.` });
      else if (s.trades <= leagueAvgTrades * 0.5) notes.push({ tone: 'neutral', text: `Rarely trades — just ${s.trades} vs. a league average of ${leagueAvgTrades.toFixed(1)}.` });
    }
    if (!s.pricedTrades) return [...notes, { tone: 'neutral', text: 'No fully priced trades available for reliable value comparisons.' }];
    // Hindsight: did their trades gain or lose value after being made?
    const aged = s.netValueToday - s.netValue, fmtN = n => (n >= 0 ? '+' : '−') + Math.abs(Math.round(n)).toLocaleString();
    // Not a skill (2026-10-19): across 2.6 million real trade-sides, value gained
    // after a trade one season didn't carry over to the next (correlation 0.01).
    if (aged >= 1000) notes.push({ tone: 'neutral', text: `Their trades have gained ${fmtN(aged)} in value since they were made. Across real trades that part is mostly luck: it didn't carry over from one season to the next.` });
    else if (aged <= -1000) notes.push({ tone: 'neutral', text: `Their trades have lost ${fmtN(aged).slice(1)} in value since they were made. Across real trades that part is mostly luck: it didn't carry over from one season to the next.` });
    if (s.pricedTrades >= 3) {
      const winRate = s.wonNow / s.pricedTrades;
      if (winRate >= 0.65) notes.push({ tone: 'good', text: `Most of their trades have come out ahead at today's values (${s.wonNow}-${s.lostNow}).` });
      else if (s.lostNow > s.wonNow && s.lostNow / s.pricedTrades >= 0.6) notes.push({ tone: 'bad', text: `Most of their trades have come out behind at today's values (${s.wonNow}-${s.lostNow}).` });
    }
    if (s.fitTrades && s.avgFit >= 1.5) notes.push({ tone: 'good', text: `Trades tend to fit the team's own timeline and needs, not just KTC value.` });
    else if (s.fitTrades && s.avgFit <= -1.5) notes.push({ tone: 'bad', text: `Trades often work against the team's own timeline or needs, even when the dollars are close.` });
    if (s.pricedTrades >= 3) {
      // Trade-type frequency, not just net dollar direction — "how often", not
      // "how much". A manager can average a small net pick gain while still
      // clearly being a picks-first trader in most of their individual deals.
      if (s.picksInCount >= Math.ceil(s.pricedTrades * 0.6)) notes.push({ tone: 'neutral', text: `Frequently trades for draft picks — ${s.picksInCount} of ${s.pricedTrades} deals net picks.` });
      else if (s.picksOutCount >= Math.ceil(s.pricedTrades * 0.6)) notes.push({ tone: 'neutral', text: `Frequently trades picks away — ${s.picksOutCount} of ${s.pricedTrades} deals spend picks.` });
      // "Consistently" only when most individual deals actually go that way — an
      // average can be dragged by one big swing, so otherwise say "leans".
      const mostly = n => n >= Math.ceil(s.pricedTrades * 0.6);
      if (s.ageTrades && s.avgAgeDelta <= -0.5) notes.push({ tone: 'neutral', text: mostly(s.youngerCount)
        ? `Consistently gets younger through trades — ${s.youngerCount} of ${s.pricedTrades} deals (avg −${Math.abs(s.avgAgeDelta).toFixed(1)} yrs/trade).`
        : `Leans younger through trades on average (−${Math.abs(s.avgAgeDelta).toFixed(1)} yrs/trade).` });
      else if (s.ageTrades && s.avgAgeDelta >= 0.5) notes.push({ tone: 'neutral', text: mostly(s.olderCount)
        ? `Consistently gets older through trades — ${s.olderCount} of ${s.pricedTrades} deals (avg +${s.avgAgeDelta.toFixed(1)} yrs/trade).`
        : `Leans older through trades on average (+${s.avgAgeDelta.toFixed(1)} yrs/trade).` });
      // Does this manager only make moves that actually help their starting lineup?
      if (s.optUpCount >= Math.ceil(s.pricedTrades * 0.75)) notes.push({ tone: 'good', text: `Almost exclusively makes trades that raise the starting lineup's PPG (${s.optUpCount} of ${s.pricedTrades}).` });
      else if (s.optDownCount >= Math.ceil(s.pricedTrades * 0.6)) notes.push({ tone: 'bad', text: `Often trades away from lineup strength — ${s.optDownCount} of ${s.pricedTrades} deals lowered their lineup's points.` });
    }
    if (s.pricedTrades >= 2) {
      // Which single position this manager's trades lean toward or away from —
      // only surfaced when it's a real pattern, not incidental noise.
      const posEntries = Object.entries(s.posNet).filter(([, v]) => Math.abs(v) >= 1500);
      if (posEntries.length) {
        const [pos, net] = posEntries.sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0];
        notes.push({ tone: 'neutral', text: net > 0
          ? `Net accumulates ${pos} value across trades (+${Math.round(net).toLocaleString()}).`
          : `Net trades away ${pos} value across trades (−${Math.round(Math.abs(net)).toLocaleString()}).` });
      }
      // Youth-vs-veteran tilt, using the same position-aware age bands the
      // archetype fit check relies on rather than a flat average age.
      const youthNet = s.youthIn - s.youthOut, veteranNet = s.veteranIn - s.veteranOut;
      if (youthNet >= 1500 && youthNet > veteranNet) notes.push({ tone: 'neutral', text: `Buys youth — nets +${Math.round(youthNet).toLocaleString()} in young assets across trades.` });
      else if (veteranNet >= 1500 && veteranNet > youthNet) notes.push({ tone: 'neutral', text: `Buys proven veterans — nets +${Math.round(veteranNet).toLocaleString()} in veteran-aged assets across trades.` });
      // A real cluster of acquired players from the same NFL team, if one exists.
      if (s.nflTeamCounts.size) {
        const [team, count] = [...s.nflTeamCounts.entries()].sort((a, b) => b[1] - a[1])[0];
        if (count >= 3) notes.push({ tone: 'neutral', text: `Has acquired ${count} players from ${team} across trades — a real cluster.` });
      }
    }
    if (s.unfair >= 2) {
      if (s.unfairFor > s.unfairAgainst) notes.push({ tone: 'good', text: `Has come out ahead in most of their own unfair trades (${s.unfairFor} of ${s.unfair}).` });
      else if (s.unfairAgainst > s.unfairFor) notes.push({ tone: 'bad', text: `Has been on the losing end of most of their own unfair trades (${s.unfairAgainst} of ${s.unfair}).` });
    }
    if (!notes.length) notes.push({ tone: 'neutral', text: 'Not enough trade history yet for a clear read.' });
    return notes;
  },

  // Preserve season identifiers for franchise standings and unresolved seats.
  async fetchLeagueHistory(league) {
    const seasons = [];
    // Sleeper sets previous_league_id to the STRING "0" (truthy in JS) for a
    // league's first season, not null/empty — without this check that fetches
    // a guaranteed-404 /league/0 every time a brand-new league loads this page.
    let prevId = league.previous_league_id;
    if (prevId === '0') prevId = null;
    let guard = 0;
    const visited=new Set([String(league.league_id)]);
    while (prevId && guard < 25 && !visited.has(String(prevId))) {
      visited.add(String(prevId));
      guard++;
      let lg, rosters;
      try {
        [lg, rosters] = await Promise.all([
          Vault.sleeperJson(`https://api.sleeper.app/v1/league/${prevId}`, 240),
          Vault.sleeperJson(`https://api.sleeper.app/v1/league/${prevId}/rosters`, 240)
        ]);
      } catch (e) { console.warn('League history lookup unavailable', prevId, e); break; }
      if (!lg || lg.error) break;
      seasons.push({leagueId:prevId,previousLeagueId:lg.previous_league_id, season: lg.season, rosters: rosters || [] });
      prevId = lg.previous_league_id === '0' ? null : lg.previous_league_id;
    }
    return seasons;
  },

  // Franchise standings retain unowned seats. Never turn a season-end
  // account snapshot into a personal career record.
  buildOverallRecords(currentTeams, pastSeasons, league) {
    const current={leagueId:league.league_id,previousLeagueId:league.previous_league_id,season:league.season,
      rosters:currentTeams.map(t=>({roster_id:t.rosterId,owner_id:t.ownerId,players:t.rosterPlayers,settings:t.record}))};
    const {franchises}=Vault.franchiseIndex([current,...pastSeasons]);
    const records=new Map();
    for(const [id,f] of franchises){
      const rec={wins:0,losses:0,ties:0,seasons:f.history.length};
      for(const row of f.history)for(const field of ['wins','losses','ties'])rec[field]+=row.record[field]||0;
      records.set(id,rec);
    }
    return records;
  },

  /* ---------- Rest-of-season simulation ----------
     Projected record / playoff odds / championship odds, Monte Carlo'd against
     the league's REAL remaining schedule (not a random pairing) — Sleeper
     generates the full-season matchup grid up front, so future weeks' roster
     pairings are already known even though they haven't been played. A week
     counts as "remaining" if nobody has posted points yet; anything already
     played is left alone since it's already baked into the real win/loss record. */
  // completedWeeks (optional): weeks already reflected in the standings. When
  // given, every later week is simulated, including one that's in progress —
  // otherwise a live week (points already posted, not yet in wins/losses) was
  // skipped as "played" and dropped from the projection entirely.
  /* The week in progress, scored live (user, 2026-10-17: "add live scores"). Once
     the week's first NFL game has kicked off, each team's score that week is its
     starters' points so far for players whose NFL team has played (Sleeper's live
     stats: any player of that team with stats this week), plus the projection for
     starters still to play (projected points per game, 0 if out that week). Only
     that remaining part varies in Vault.simulateSeason. Sets wk.live = Map(rosterId
     -> { banked, rest }) on the first week left; nothing changes before kickoff or
     if the live stats can't be fetched. A game under way counts as played (its
     players' points so far, not their rest of the game). */
  async attachLiveWeek(remainingWeeks, teams, players, ppgMap, league) {
    const wk = remainingWeeks && remainingWeeks[0];
    if (!wk || !wk.entries || !wk.entries.length) return;
    let stats;
    try { stats = await Vault.sleeperJson(`https://api.sleeper.app/v1/stats/nfl/regular/${league.season}/${wk.week}`, 240); } catch { stats = null; }
    if (!stats || typeof stats !== 'object') return;
    const played = new Set(Object.keys(stats).map(id => players[id]?.team).filter(Boolean));
    if (!played.size) return;
    const byId = new Map(teams.map(t => [t.rosterId, t]));
    wk.live = new Map();
    wk.entries.forEach(e => {
      const t = byId.get(e.roster_id);
      if (!t) return;
      let banked = 0, rest = 0;
      (e.starters || []).forEach((id, i) => {
        if (!id || id === '0') return;
        const nfl = players[id]?.team;
        if (nfl && played.has(nfl)) banked += +(e.starters_points || [])[i] || 0;
        else {
          const p = (t.plist || []).find(x => x.id === String(id));
          rest += p ? (Vault.availableIn(p, wk.week) ? p.ppg || 0 : 0) : (ppgMap.get(String(id)) || 0);
        }
      });
      wk.live.set(e.roster_id, { banked, rest });
    });
  },

  // A partially refreshed standings table can move the maximum week forward
  // and drop the last game for the other teams. Check before publishing odds.
  validateSeasonCoverage(teams,settings={},weeks) {
    const counts=teams.map(t=>t.record.wins+t.record.losses+t.record.ties);
    const clock=Vault.regularClock(settings,Math.max(0,...counts));
    if(counts.some(n=>!Number.isInteger(n)||n<0)||
       (teams.length%2===0 && counts.some(n=>n!==counts[0]||n%clock.perWeek)))
      throw Error('Incomplete standings');
    if(weeks.length!==clock.left || weeks.some((row,i)=>row.week!==clock.done+1+i))
      throw Error('Missing remaining weeks');
  },

  async fetchRemainingSchedule(leagueId, league, completedWeeks = null) {
    const playoffStart = league.settings?.playoff_week_start || 15;
    const startWeek = Math.max(Number(league.settings?.start_week??1),completedWeeks != null ? completedWeeks+1 : league.settings?.leg||1);
    const weeks = [];
    for (let w = startWeek; w < playoffStart; w++) weeks.push(w);
    if (!weeks.length) return [];
    const results = await Promise.all(weeks.map(w =>
      Vault.sleeperJson(`https://api.sleeper.app/v1/league/${leagueId}/matchups/${w}`, 4).catch(() => [])
    ));
    // Sleeper has no schedule until after the draft, and with no games every team would keep its
    // place in a 0-0 tie: 100% or 0% (found 2026-11-05). Until it does, each week plays a round robin.
    if (!results.some(l => Array.isArray(l)&&l.some(m => m.matchup_id != null))) {
      // A network failure midseason cannot stand in for an unannounced schedule.
      if(!['pre_draft','drafting'].includes(league.status) && (completedWeeks>=Number(league.settings?.start_week??1)||league.status==='in_season'))throw Error('Schedule unavailable');
      const ids = Array.from({ length: league.total_rosters || 0 }, (_, k) => k + 1);
      if (ids.length % 2) ids.push(null);
      const rest = ids.slice(1), n = rest.length;
      return weeks.map((w, r) => {
        const round = [ids[0], ...rest.map((_, k) => rest[(k + r) % n])];
        const pairs = round.slice(0, round.length / 2).map((a, k) => [a, round[round.length - 1 - k]]).filter(p => p.every(x => x != null));
        return { week: w, pairs, guessed: true };
      }).filter(x => x.pairs.length);
    }
    return weeks.map((w, i) => {
      const entries = results[i] || [];
      const played = completedWeeks == null && entries.some(m => (m.points || 0) > 0);
      if (played) return null;
      const byMatchup = new Map();
      entries.forEach(m => {
        if (m.matchup_id == null) return;
        if (!byMatchup.has(m.matchup_id)) byMatchup.set(m.matchup_id, []);
        byMatchup.get(m.matchup_id).push(m.roster_id);
      });
      const pairs = [...byMatchup.values()].filter(a => a.length === 2);
      const size=Number(league.total_rosters??league.settings?.num_teams);
      if(!pairs.length||pairs.length!==byMatchup.size||new Set(pairs.flat().map(String)).size!==pairs.length*2||
         (size>0&&pairs.length!==Math.floor(size/2)))throw Error('Incomplete weekly schedule');
      // The first week left may be under way: keep its starters and their points so
      // far for Vault.attachLiveWeek.
      return pairs.length ? (i === 0 ? { week: w, pairs, entries } : { week: w, pairs }) : null;
    }).filter(Boolean);
  },

  // Standard normal draw (Box-Muller) — the only randomness source for the
  // season/bracket simulation below.
  _randn() {
    let u = 0, v = 0;
    while (u === 0) u = Math.random();
    while (v === 0) v = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  },
  // The same draws from a fixed seed (mulberry32). Running "before" and "after"
  // a trade on the same seed means the gap in odds comes from the trade, not
  // from two different sets of random games.
  _seededRandn(seed) {
    let s = seed >>> 0;
    const uni = () => {
      s = (s + 0x6D2B79F5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    return () => {
      let u = 0, v = 0;
      while (u === 0) u = uni();
      while (v === 0) v = uni();
      return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    };
  },

  // Fixed brackets preserve the winning slot. Reseeded brackets pair
  // surviving seeds from the outside in, regardless of the previous slot.
  simulateBracket(seeds, strength, sigmaPct, randn = Vault._randn, rules, byWeek) {
    const seed=new Map(seeds.map((id,i)=>[id,i]));
    let remaining=seeds.slice(),round=0;
    while(remaining.length>1){
      if(round&&rules?.reseed)remaining.sort((a,b)=>seed.get(a)-seed.get(b));
      const n=remaining.length,byes=2**Math.ceil(Math.log2(n))-n;
      const next=remaining.slice(0,byes),weeks=rules?.rounds[round]||[null];
      for(let i=byes;i<(n+byes)/2;i++){
        const a=remaining[i],b=remaining[n+byes-1-i];
        let margin=0;
        for(const w of weeks){
          const draw=id=>{
            const mean=byWeek?.get(w)?.get(id)??strength.get(id)??0;
            return Math.round(100*Math.max(0,mean+randn()*mean*sigmaPct));
          };
          margin+=draw(a)-draw(b);
        }
        next.push(margin>0||margin===0&&seed.get(a)<seed.get(b)?a:b);
      }
      remaining=next;round++;
    }
    return remaining[0];
  },

  /* Main entry point: Monte Carlo the rest of the regular season plus the
     playoff bracket, `trials` times. The default baseline uses each
     team's current Opt PPG for the whole simulation (no in-season strength
     drift modeled) with a flat +/-22% per-week standard deviation — a rough
     but honest stand-in for real week-to-week fantasy variance, not fitted
     against this league's actual scoring spread. Regular-season standings use
     record with half-credit ties, points for and points against.

     If the league plays a median ("league average") game — league.settings.
     league_average_match === 1 — every remaining week awards a SECOND win or
     loss per team based on whether their score beat the field's median that
     week, same as Sleeper itself scores it live (real season/career records
     already reflect this since they're read straight from Sleeper's own
     wins/losses — only the forward-looking simulation needs to model it).
     That doubles the games-per-week for the rest of this projection, same as
     it does in the real standings.

     Returns rosterId -> { projWins, projLosses, projTies, playoffPct, championshipPct }. */
  simulateSeason(teams, league, remainingWeeks, opts = {}) {
    const trials = opts.trials ?? 2000;
    const sigmaPct = opts.sigmaPct ?? 0.22;
    if(!Number.isInteger(trials)||trials<1||!Number.isFinite(sigmaPct)||sigmaPct<0)throw RangeError('Invalid simulation parameters');
    const settings=league.settings||{};
    const rules=Vault.postseasonRules(settings,teams.length,teams.map(t=>t.record?.division));
    const playoffSpots=rules?.spots??0;
    const medianGame=Number(settings.league_average_match)===1;
    const rosterIds = teams.map(t => t.rosterId);
    const validIds=new Set(rosterIds),seenWeeks=new Set();
    if(new Set(rosterIds.map(String)).size!==teams.length||rosterIds.some(id=>id==null))throw Error('Ambiguous season rosters');
    for(const wk of remainingWeeks){
      const played=new Set();
      if(!Number.isInteger(wk.week)||seenWeeks.has(wk.week)||!Array.isArray(wk.pairs))throw Error('Invalid schedule week');
      seenWeeks.add(wk.week);
      for(const pair of wk.pairs){
        if(!Array.isArray(pair)||pair.length!==2)throw Error('Invalid game');
        for(const id of pair){
          if(!validIds.has(id)||played.has(id))throw Error('Invalid game participant');
          played.add(id);
        }
      }
      if(played.size!==2*Math.floor(teams.length/2))throw Error('Incomplete game participants');
    }
    // Strength for the games left: projected best-lineup points blended with
    // actual points per game so far. Both are taken relative to the league
    // average (real lineups score below the best-possible projection), then
    // put back on the projection's scale. Actual points weigh more as the
    // season goes on (VAULT_CONFIG.ACTUAL_POINTS_WEEKS).
    const gamesPerWeek = medianGame ? 2 : 1;
    const weeksPlayed = t => ((t.record?.wins || 0) + (t.record?.losses || 0) + (t.record?.ties || 0)) / gamesPerWeek;
    const mean = xs => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
    const avgOpt = mean(teams.map(t => t.opt || 0));
    const played = teams.filter(t => weeksPlayed(t) > 0 && (t.record?.fpts || 0) > 0);
    const avgActual = mean(played.map(t => t.record.fpts / weeksPlayed(t)));
    const rating = t => {
      const wk = weeksPlayed(t);
      if (!avgOpt || !avgActual || !wk || !(t.record?.fpts > 0)) return t.opt;
      const w = wk / (wk + VAULT_CONFIG.ACTUAL_POINTS_WEEKS);
      return avgOpt * ((1 - w) * (t.opt / avgOpt) + w * ((t.record.fpts / wk) / avgActual));
    };
    // opts.strengthDelta: rosterId -> pts/week added for the games left (a trade's
    // change to that team's best lineup): a number, or { flat, byWeek } where
    // byWeek is the change in each week's lineup (Map week -> pts) and flat is
    // added every week (depth). opts.seed: fixed draws (see _seededRandn).
    const delta = opts.strengthDelta || new Map();
    const deltaAt = (id, w) => {
      const d = delta.get(id);
      if (d == null) return 0;
      if (typeof d === 'number') return d;
      return (d.flat || 0) + (d.byWeek?.has(w) ? d.byWeek.get(w) : (d.avg || 0));
    };
    const avgDelta = id => {
      const d = delta.get(id);
      if (d == null || typeof d === 'number') return d || 0;
      return (d.flat || 0) + (d.avg || 0);
    };
    // Each week is played at that week's lineup (t.optByWeek: who's available,
    // byes, matchups), moved by the same blend with actual points as the
    // season average. The playoff bracket uses the playoff weeks' average.
    const base = new Map(teams.map(t => [t.rosterId, rating(t)]));
    const weekShift = (t, w) => (t.optByWeek?.has(w) ? t.optByWeek.get(w) - t.opt : 0);
    const strengthAt = (t, w) => Math.max(0, base.get(t.rosterId) + weekShift(t, w) + deltaAt(t.rosterId, w));
    const weekStrength = new Map(remainingWeeks.map(wk => [wk.week, new Map(teams.map(t => [t.rosterId, strengthAt(t, wk.week)]))]));
    const strength=new Map(teams.map(t=>[t.rosterId,Math.max(0,base.get(t.rosterId)+avgDelta(t.rosterId))]));
    const playoffStrength=new Map((rules?.rounds.flat()||[]).map(w=>[w,new Map(teams.map(t=>[t.rosterId,strengthAt(t,w)]))]));
    const division=new Map(teams.map(t=>[t.rosterId,t.record?.division]));
    const baseAgainst=new Map(teams.map(t=>[t.rosterId,t.record?.fptsAgainst||0]));
    const drawLot=Vault._seededRandn((opts.seed??20261218)^0x63573);
    const randn = opts.seed != null ? Vault._seededRandn(opts.seed) : Vault._randn;
    const baseWins = new Map(teams.map(t => [t.rosterId, t.record?.wins || 0]));
    const baseLosses = new Map(teams.map(t => [t.rosterId, t.record?.losses || 0]));
    const baseTies = new Map(teams.map(t => [t.rosterId, t.record?.ties || 0]));
    const baseFpts = new Map(teams.map(t => [t.rosterId, t.record?.fpts || 0]));

    const byes=rules?.byes??0;
    const totals = new Map(rosterIds.map(id => [id, { winsSum: 0, lossesSum: 0, tiesSum: 0, playoffCount: 0, byeCount: 0, champCount: 0 }]));
    // The week in progress (Vault.attachLiveWeek): points already scored stay put;
    // the starters still to play are drawn, on the team's blend of projection and
    // actual scoring (rating / projection), with a trade's change taking the share
    // of the week left.
    const liveByWeek = new Map((remainingWeeks || []).filter(w => w.live).map(w => [w.week, w.live]));
    const optOf = new Map(teams.map(t => [t.rosterId, t.opt || 0]));
    const drawScore = (id, week) => {
      const live = liveByWeek.get(week)?.get(id);
      if (live) {
        const f = optOf.get(id) ? base.get(id) / optOf.get(id) : 1;
        const full = weekStrength.get(week)?.get(id) || 0;
        const restMean = Math.max(0, live.rest * f + deltaAt(id, week) * (full ? Math.min(1, live.rest * f / full) : 1));
        return live.banked + Math.max(0, restMean + randn() * restMean * sigmaPct);
      }
      const mean = weekStrength.get(week)?.get(id) ?? strength.get(id) ?? 0;
      return Math.max(0, mean + randn() * mean * sigmaPct);
    };

    for (let trial = 0; trial < trials; trial++) {
      const wins = new Map(baseWins), losses = new Map(baseLosses), ties = new Map(baseTies), fpts = new Map(baseFpts), against=new Map(baseAgainst);
      remainingWeeks.forEach(wk => {
        // One score per roster for the week — reused for both the head-to-head
        // result AND the median comparison, since it's the same real game.
        const weekScores = new Map(rosterIds.map(id => [id, Math.round(100*drawScore(id, wk.week))/100]));
        wk.pairs.forEach(([a, b]) => {
          const sa = weekScores.get(a), sb = weekScores.get(b);
          fpts.set(a, fpts.get(a) + sa); fpts.set(b, fpts.get(b) + sb);
          against.set(a,against.get(a)+sb);against.set(b,against.get(b)+sa);
          if (sa > sb) { wins.set(a, wins.get(a) + 1); losses.set(b, losses.get(b) + 1); }
          else if (sb > sa) { wins.set(b, wins.get(b) + 1); losses.set(a, losses.get(a) + 1); }
          else { ties.set(a, ties.get(a) + 1); ties.set(b, ties.get(b) + 1); }
        });
        if (medianGame) {
          const sorted = [...weekScores.values()].sort((x, y) => x - y);
          const mid = sorted.length / 2;
          const median = sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[mid - 1] + sorted[mid]) / 2;
          rosterIds.forEach(id => {
            const s = weekScores.get(id);
            if (s > median) wins.set(id, wins.get(id) + 1);
            else if (s < median) losses.set(id, losses.get(id) + 1);
            else ties.set(id, ties.get(id) + 1);
          });
        }
      });
      const standings=Vault.seedOrder(rosterIds.map(id=>({id,wins:wins.get(id),ties:ties.get(id),losses:losses.get(id),
        points:fpts.get(id),against:against.get(id),division:division.get(id),lot:drawLot()})),rules?.divisions).map(r=>r.id);
      const seeds = standings.slice(0, playoffSpots);
      seeds.forEach((id,i) => {
        totals.get(id).playoffCount++;
        if (i < byes) totals.get(id).byeCount++;
      });
      rosterIds.forEach(id => {
        const t = totals.get(id);
        t.winsSum += wins.get(id); t.lossesSum += losses.get(id); t.tiesSum += ties.get(id);
      });
      if (seeds.length >= 2) {
        const champ = Vault.simulateBracket(seeds, strength, sigmaPct, randn, rules, playoffStrength);
        totals.get(champ).champCount++;
      }
    }

    const out = new Map();
    rosterIds.forEach(id => {
      const t = totals.get(id);
      out.set(id, {
        projWins: t.winsSum / trials, projLosses: t.lossesSum / trials, projTies: t.tiesSum / trials,
        byePct: rules?t.byeCount/trials*100:null,
        playoffPct: rules?t.playoffCount/trials*100:null, championshipPct: rules?t.champCount/trials*100:null
      });
    });
    if (!rules||opts.rawResearch) return out;
    Vault.calibratePostseason(out);
    return out;
  },

  // Two separately calibrated marginal probabilities can imply that a team
  // wins the championship more often than it qualifies. Keep coherent results
  // unchanged. Otherwise solve the same logit shifts with feasible bounds.
  calibratePostseason(out) {
    const rows=[...out.values()],raw=rows.map(t=>[t.playoffPct,t.championshipPct]);
    const cfg=VAULT_CONFIG.ODDS_CALIBRATION;
    Vault.calibrateOdds(out,'playoffPct',cfg.playoffs);
    Vault.calibrateOdds(out,'championshipPct',cfg.title);
    if(rows.every(t=>Math.max(t.byePct,t.championshipPct)<=t.playoffPct))return;
    rows.forEach((t,i)=>{[t.playoffPct,t.championshipPct]=raw[i]});
    // Raw qualification is feasible for the first bound. The second
    // therefore always has room for the entire original title distribution.
    Vault.calibrateOdds(out,'playoffPct',cfg.playoffs,(x,t)=>Math.max(x,t.byePct,t.championshipPct));
    Vault.calibrateOdds(out,'championshipPct',cfg.title,(x,t)=>Math.min(x,t.playoffPct));
  },

  /* The simulation's odds, corrected by how often teams really made it
     (VAULT_CONFIG.ODDS_CALIBRATION): p' = logistic(a x logit(p) + b + c), with c
     set so the league's total stays what the simulation says (one title, a
     playoff spot per spot). Shifting on the log-odds scale keeps a 99% team near
     99% (scaling every team by the same factor took it to 94%). 0% and 100%
     stay put. In place. */
  calibrateOdds(out, key, { a, b }, bound = null) {
    const rows = [...out.values()], open = rows.filter(r => r[key] > 0 && r[key] < 100);
    if (!open.length) return;
    const target = rows.reduce((s, r) => s + r[key], 0) - rows.filter(r => !(r[key] > 0 && r[key] < 100)).reduce((s, r) => s + r[key], 0);
    const z = open.map(r => { const p = Math.min(0.9999, Math.max(0.0001, r[key] / 100)); return a * Math.log(p / (1 - p)) + b; });
    const at = c => z.map((x,i) => {
      const p=100 / (1 + Math.exp(-(x + c)));
      return bound ? bound(p,open[i]) : p;
    });
    let lo = bound ? -50 : -10, hi = -lo;
    for (let i = 0; i < 50; i++) { const mid = (lo + hi) / 2; if (at(mid).reduce((s, x) => s + x, 0) > target) hi = mid; else lo = mid; }
    at((lo + hi) / 2).forEach((v, i) => { open[i][key] = v; });
  }
};

/* ============================================================
   TEAM ROSTER PANEL
   One team's best lineup, its top players at each position, and its picks.
   Shared by League Overview (a team's expanded row) and Team Analyzer, so
   the two always show the same thing. `teams` names a pick's original team.
   ============================================================ */
(function () {
  const SLOT_LABEL = { QB: 'QB', RB: 'RB', WR: 'WR', TE: 'TE', FLEX: 'FLEX', WRRB_FLEX: 'W/R', REC_FLEX: 'W/T', SUPER_FLEX: 'SFLX', K: 'K', DEF: 'DEF' };
  const SLOT_ORDER = ['QB', 'RB', 'WR', 'TE', 'FLEX', 'WRRB_FLEX', 'REC_FLEX', 'SUPER_FLEX', 'K', 'DEF'];
  // Colored by the player's real position, not the slot: a FLEX can hold several.
  const badge = pos => `pos-badge-${['QB', 'RB', 'WR', 'TE'].includes(pos) ? pos : 'default'}`;
  const TIER_COLOR = { early: 'text-emerald-400', mid: 'text-amber-300', late: 'text-rose-400' };
  const n = v => Math.round(v || 0).toLocaleString();
  const head = (label, extra = '') => `<div class="text-[11px] uppercase tracking-widest text-zinc-400 mb-2">${label}${extra ? ` <span class="normal-case tracking-normal text-zinc-500">${extra}</span>` : ''}</div>`;
  const none = '<div class="text-[12px] text-zinc-500">—</div>';

  Vault.teamRosterPanel = function (t, teams = []) {
    const esc = Vault.escapeHtml;
    // In season the lineup total is the average over the weeks left
    // (Vault.seasonLineupDetail), so a starter who misses weeks says how many
    // he starts; the total then won't be a plain sum of the PPGs shown.
    const weeks = Vault._lineupWeeks || [], W = weeks.length;
    const byId = new Map((t.plist || []).map(p => [p.id, p]));
    // A name with an optional second line under it (injury, or weeks started),
    // so narrow columns never squeeze the name itself.
    const tag = p => {
      const t = p && Vault.injuryTag(p);
      return t ? `<span class="block text-[11px] ${t.ink} truncate cursor-help" data-tip="${esc(Vault.injuryCard(p))}">${t.short}</span>` : '';
    };
    const named = (name, sub) => `<span class="min-w-0 flex-1"><span class="block text-zinc-300 truncate" title="${esc(name)}">${name ? Vault.playerLink(name) + Vault.metaSpan({ name, pos: 'player' }) : '—'}</span>${sub}</span>`;
    const lineup = [...(t.lineup || [])].sort((a, b) => SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot)).map(s => {
      const p = byId.get(s.id);
      const part = W && s.name && s.starts != null && s.starts < W - 1 && !(p && Vault.injuryShort(p))
        ? `<span class="block text-[11px] text-zinc-500 truncate">Starts ${s.starts} of ${W} wks</span>` : '';
      return `<div class="flex items-center gap-2 text-[12px]">
        <span class="inline-flex items-center justify-center w-9 shrink-0 px-1 py-px rounded text-[11px] font-semibold border uppercase ${badge(s.pos || '')}">${SLOT_LABEL[s.slot] || s.slot}</span>
        ${named(s.name, tag(p) || part)}
        <span class="mono text-zinc-400">${s.name ? s.ppg.toFixed(1) : '—'}</span>
      </div>`;
    }).join('');
    const lineupTip = W
      ? `Points per week averaged over weeks ${weeks[0]}–${weeks[W - 1]} (playoffs included), from who Sleeper projects to play each week, so byes and injuries count. Each player's number is per game he plays.`
      : "Projected points per game for the best lineup.";
    const playoffWeeks = [...(t.optByWeek?.keys() || [])].filter(w => w >= (t.playoffStart || 15));
    const playoffPpg = playoffWeeks.length ? playoffWeeks.reduce((s, w) => s + t.optByWeek.get(w), 0) / playoffWeeks.length : null;
    const lineupHead = `<div title="${lineupTip}" class="cursor-help">${head('Best lineup', `${(t.opt || 0).toFixed(1)} PPG${Number.isFinite(t.vorpTotal) ? ` · ${Vault.num1(t.vorpTotal)} VORP` : ''}${playoffPpg ? ` · ${playoffPpg.toFixed(1)} in playoff weeks` : ''}`)}${W ? `<div class="text-[11px] text-zinc-500 -mt-1.5 mb-2">Avg per week, wks ${weeks[0]}–${weeks[W - 1]}</div>` : ''}</div>`;
    const positions = ['QB', 'RB', 'WR', 'TE'].map(pos => {
      // Every player at the position, so real depth shows (not just the top few).
      const ps = (t.plist || []).filter(p => p.pos === pos).sort((a, b) => b.value - a.value);
      return `<div>${head(pos, ps.length ? String(ps.length) : '')}<div class="space-y-1.5">${ps.map(p => `<div class="flex items-center gap-2 text-[12px]">${named(p.name, tag(p))}<span class="mono text-zinc-400">${n(p.value)}</span></div>`).join('') || none}</div></div>`;
    }).join('');
    const picks = [...(t.picks || [])].sort((a, b) => a.season - b.season || a.round - b.round);
    const years = picks.length ? [Math.min(...picks.map(p => p.season)), Math.max(...picks.map(p => p.season))] : null;
    const picksHead = head(years ? (years[0] === years[1] ? `${years[0]} picks` : `${years[0]}–${String(years[1]).slice(-2)} picks`) : 'Picks');
    const nameOf = id => (teams.find(x => x.rosterId === id) || {}).teamName;
    const pickRows = picks.map(p => {
      const via = p.original !== t.rosterId && nameOf(p.original) ? `<span class="text-zinc-500"> via ${esc(nameOf(p.original))}</span>` : '';
      const full = `${Vault.pickName(p)}${via ? ` via ${nameOf(p.original)}` : ''}`;
      return `<div class="flex justify-between gap-2 text-[12px]"><span class="text-zinc-300 truncate" title="${esc(full)}">${Vault.pickName(p)}${via}</span><span class="mono text-zinc-400 shrink-0">${n(p.value)}${p.tier ? ` <span class="${TIER_COLOR[p.tier] || 'text-zinc-400'}">${p.tier}</span>` : ''}</span></div>`;
    }).join('');
    return `<div class="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-[minmax(0,1.5fr)_repeat(5,minmax(0,1fr))] gap-6">
        <div>${lineupHead}<div class="space-y-1.5">${lineup || none}</div></div>
        ${positions}
        <div>${picksHead}<div class="space-y-1.5 max-h-[220px] overflow-auto pr-1 scrollbar">${pickRows || none}</div></div>
      </div>`;
  };
})();

// Browser UI setup is not needed by pure calculation Workers.
if (typeof WorkerGlobalScope === 'undefined' || !(globalThis instanceof WorkerGlobalScope)) {
/* ============================================================
   TYPE-TO-SEARCH PICKERS
   Any <select data-search="Placeholder…"> that picks a team or player
   becomes a box you can type in: it filters the options as you type
   (team names in an <optgroup> match too), arrow keys move, Enter picks,
   Escape backs out. The real <select> stays in the page, hidden, so the
   page's own code still reads .value and gets its change event.
   ============================================================ */
(function () {
  const valueDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
  const indexDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'selectedIndex');
  let uid = 0;

  function enhance(sel) {
    if (sel.dataset.searchReady) return;
    sel.dataset.searchReady = '1';
    const id = 'vs' + (++uid);
    const wrap = document.createElement('div');
    wrap.className = `vs-wrap relative flex items-center gap-1 ${sel.className}`;
    wrap.innerHTML = `
      <input type="text" autocomplete="off" spellcheck="false" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="${id}"
        class="vs-input flex-1 min-w-0 bg-transparent border-0 p-0 placeholder:text-zinc-500">
      <svg class="size-3.5 shrink-0 text-zinc-500 pointer-events-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
      <div id="${id}" role="listbox" class="vs-list hidden absolute left-0 top-full mt-1 z-50 min-w-full w-max max-w-[min(92vw,420px)] max-h-72 overflow-y-auto scrollbar rounded-lg border border-white/10 bg-[#121418] shadow-xl py-1 text-[13px] font-normal text-left"></div>`;
    sel.classList.add('vs-native');
    sel.after(wrap);
    const input = wrap.querySelector('input'), list = wrap.querySelector('.vs-list');
    input.setAttribute('aria-label', sel.getAttribute('aria-label') || sel.dataset.search);
    if (sel.title) input.title = sel.title;

    // Selectable options (the empty "Pick…" option is the placeholder instead).
    const options = () => [...sel.options].filter(o => o.value !== '' && !o.disabled)
      .map(o => ({ value: o.value, text: o.textContent.trim(), group: o.parentElement.tagName === 'OPTGROUP' ? o.parentElement.label : '' }));
    const current = () => { const o = sel.options[sel.selectedIndex]; return o && o.value !== '' ? o.textContent.trim() : ''; };
    const placeholder = () => { const blank = [...sel.options].find(o => o.value === ''); return sel.dataset.search || (blank && blank.textContent.trim()) || 'Type to search…'; };
    const sync = () => {
      // While the list is open the box holds what's being typed; otherwise the pick.
      if (document.activeElement !== input || list.classList.contains('hidden')) input.value = current();
      input.placeholder = placeholder();
      wrap.classList.toggle('hidden', sel.classList.contains('hidden'));
      input.disabled = sel.disabled;
    };

    let matches = [], active = -1;
    const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    function draw(q) {
      const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
      // Best matches first: the name starting with what's typed, then a word in it
      // starting with it ("amon" finds Amon-Ra before Rhamondre), then anything else.
      const rank = o => { const t = o.text.toLowerCase(), w = words[0] || ''; return t.startsWith(w) ? 0 : t.split(/[^a-z0-9]+/).some(x => x.startsWith(w)) ? 1 : 2; };
      matches = options().filter(o => words.every(w => (o.text + ' ' + o.group).toLowerCase().includes(w)))
        .map((o, i) => ({ o, i, r: rank(o) })).sort((a, b) => a.r - b.r || a.i - b.i).map(x => x.o).slice(0, 80);
      active = matches.length ? 0 : -1;
      list.innerHTML = matches.length
        ? matches.map((o, i) => `<div id="${id}-${i}" role="option" data-i="${i}" aria-selected="${o.value === sel.value}" class="px-3 py-2 cursor-pointer flex items-baseline justify-between gap-3 ${o.value === sel.value ? 'text-amber-200' : 'text-zinc-200'}"><span>${esc(o.text)}</span>${o.group ? `<span class="text-[11px] text-zinc-500 shrink-0">${esc(o.group)}</span>` : ''}</div>`).join('')
        : '<div class="px-3 py-2 text-zinc-400">No matches</div>';
      mark();
    }
    function mark() {
      list.querySelectorAll('[role=option]').forEach((el, i) => el.classList.toggle('bg-white/[0.08]', i === active));
      const el = list.querySelector(`[data-i="${active}"]`);
      input.setAttribute('aria-activedescendant', el ? el.id : '');
      if (el) el.scrollIntoView({ block: 'nearest' });
    }
    function open(q) {
      draw(q);
      list.classList.remove('hidden');
      input.setAttribute('aria-expanded', 'true');
      // Keep the list on screen: slide it left when it would run off the right edge.
      list.style.left = '0px';
      const over = list.getBoundingClientRect().right - (document.documentElement.clientWidth - 8);
      if (over > 0) list.style.left = `${-over}px`;
    }
    function close() { list.classList.add('hidden'); input.setAttribute('aria-expanded', 'false'); input.value = current(); }
    function pick(i) {
      const o = matches[i];
      if (!o) return;
      const changed = o.value !== sel.value;
      valueDesc.set.call(sel, o.value);
      close();
      if (changed) sel.dispatchEvent(new Event('change', { bubbles: true }));
      sync();
    }

    input.addEventListener('focus', () => { input.select(); open(''); });
    // The whole box opens the list, not just the text field inside its padding (user,
    // 2026-11-04). mousedown, so a click on the padding or arrow never takes focus away first.
    const reopen = () => { if (list.classList.contains('hidden')) { input.select(); open(''); } };
    wrap.addEventListener('mousedown', e => {
      if (e.target === input || list.contains(e.target) || input.disabled) return;
      e.preventDefault();
      if (document.activeElement === input) reopen(); else input.focus();
    });
    input.addEventListener('click', reopen); // already focused after a pick or Esc
    input.addEventListener('input', () => open(input.value));
    input.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== input) close(); }, 120));
    input.addEventListener('keydown', e => {
      const shown = !list.classList.contains('hidden');
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!shown) return open('');
        if (matches.length) { active = (active + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length; mark(); }
      } else if (e.key === 'Enter') {
        if (shown && active >= 0) { e.preventDefault(); pick(active); }
      } else if (e.key === 'Escape') {
        if (shown) { e.preventDefault(); e.stopPropagation(); close(); input.select(); }
      }
    });
    // mousedown, so the pick lands before the box loses focus.
    list.addEventListener('mousedown', e => {
      const el = e.target.closest('[role=option]');
      e.preventDefault();
      if (el) pick(+el.dataset.i);
    });

    // Keep the box in step when the page sets the value or rebuilds the options.
    Object.defineProperty(sel, 'value', { configurable: true, get() { return valueDesc.get.call(this); }, set(v) { valueDesc.set.call(this, v); sync(); } });
    Object.defineProperty(sel, 'selectedIndex', { configurable: true, get() { return indexDesc.get.call(this); }, set(v) { indexDesc.set.call(this, v); sync(); } });
    new MutationObserver(sync).observe(sel, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'disabled'] });
    sel.addEventListener('change', sync);
    sync();
  }

  const run = () => document.querySelectorAll('select[data-search]:not([data-search-ready])').forEach(enhance);
  new MutationObserver(run).observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener('DOMContentLoaded', run);
  Vault.enhanceSearchSelects = run;
})();

/* One download per file per page: several tools on a page ask for the same sheets, and the
   player list was being fetched and parsed twice on most pages. Same request, same promise; a
   failure isn't kept. Callers only read these. Vault.freshData() is League Overview's Refresh. */
(function () {
  const seen = new Map();
  ['fetchKtcValues', 'fetchProjections', 'fetchGradeValues', 'fetchSleeperPlayers', 'fetchPickValueHistory', 'fetchPlayerValueHistory', 'fetchPlayerHistory'].forEach(name => {
    const run = Vault[name];
    Vault[name] = (...args) => {
      const key = name + JSON.stringify(args);
      if (!seen.has(key)) {
        const p = run.apply(Vault, args);
        seen.set(key, p);
        p.then(value=>{if(value==null&&seen.get(key)===p)seen.delete(key)},()=>{if(seen.get(key)===p)seen.delete(key)});
      }
      return seen.get(key);
    };
  });
  Vault.freshData = () => { Vault._tradeEpoch = (Vault._tradeEpoch || 0) + 1; seen.clear(); Vault._ddValues=null;Vault._raByFormat?.clear();Vault._gradeMarket=null;Vault._gradeHistory=null; Vault._directionLoads?.clear(); Vault._sleeperInflight?.clear(); return globalThis.caches?.delete('vault-sleeper-v1'); };
})();

/* Hover card: give any element data-tip="<escaped HTML>" (Vault.injuryCard for injury tags), or
   data-term="<glossary key>". A plain title on anything that isn't a control opens the same card,
   so the browser's slow tooltip isn't the only way to read it and phones get it too.
   On a phone there's no hover, so a tap opens it and stops there, because tags sit inside rows
   that add a player to the trade. Inside a table header or a button the tap still does its job. */
(function () {
  let tip = null, on = null;
  const noHover = () => matchMedia('(hover: none)').matches;
  const hide = () => { tip?.classList.add('hidden'); on = null; };
  const CONTROL = 'button, a, input, select, textarea, summary, option';
  // What a pointer is on: a term or tip first, and a plain title unless a control is in the way.
  function target(node) {
    const el = node.closest?.('[data-tip], [data-term], [title]');
    if (!el || el.dataset.tip || el.dataset.term) return el;
    return el.matches('tr') || el.matches(CONTROL) || node.closest(CONTROL) ? null : el;
  }
  function show(el) {
    if (!tip) {
      tip = document.createElement('div');
      tip.className = 'hidden fixed z-[70] w-[290px] max-w-[calc(100vw-16px)] rounded-lg border border-white/10 bg-[#121418] shadow-xl px-3 py-2.5 text-[12px] font-normal text-left whitespace-normal pointer-events-none';
      document.body.append(tip);
    }
    if (el.title) { el.dataset.tip = Vault.escapeHtml(el.title); el.removeAttribute('title'); }
    tip.innerHTML = el.dataset.term ? Vault.glossaryHtml(el.dataset.term) : el.dataset.tip;
    tip.classList.remove('hidden');
    on = el;
    const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
    tip.style.left = `${Math.max(8, Math.min(r.left, document.documentElement.clientWidth - w - 8))}px`;
    tip.style.top = `${r.bottom + 6 + h > innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6}px`;
  }
  document.addEventListener('mouseover', e => {
    if (noHover()) return;
    const el = target(e.target);
    if (el) { if (el !== on) show(el); } else if (on) hide();
  });
  document.addEventListener('click', e => {
    const el = target(e.target);
    if (el && noHover() && !e.target.closest?.('[data-player], [data-team]')) {
      const passes = el.matches('[title]') || el.closest('th, button');
      if (!passes) { e.preventDefault(); e.stopPropagation(); }
      if (on === el) hide(); else show(el);
      return;
    }
    hide();
  }, true);
  document.addEventListener('focusin', e => { if (e.target.matches?.('.term-i:focus-visible')) show(e.target); }); // the Tab key; a tap opens it above
  document.addEventListener('focusout', e => { if (e.target.matches?.('.term-i')) hide(); });
  globalThis.addEventListener?.('scroll', hide, true); // the data scripts load this file outside a browser
})();

// A text box drawn bigger than its field, with an icon or padding around it: all of it is the
// field (user, 2026-11-05, the Trade Coach box first). Mark the box data-field-box.
document.addEventListener('mousedown', e => {
  const box = e.target.closest?.('[data-field-box]');
  if (!box || e.target.closest('input, button, a, .vs-wrap')) return;
  const input = box.querySelector('input:not([type=hidden])');
  if (!input || input.disabled) return;
  e.preventDefault();
  if (document.activeElement === input) input.click(); else input.focus();
});
// Text cut off by .truncate shows in full on hover, wherever it is.
document.addEventListener('mouseover', e => {
  const el = e.target.closest?.('.truncate');
  if (el && !el.title && el.scrollWidth > el.clientWidth) el.title = el.textContent.trim();
});

// Fills the spans Vault.playerMeta leaves, on whichever page, whenever they land.
(function () {
  let players = null, loading = false;
  const fill = () => document.querySelectorAll('[data-facts]').forEach(el => {
    const pos = ['QB', 'RB', 'WR', 'TE'].includes(el.dataset.pos) ? el.dataset.pos : undefined;
    const p = players[Vault.findSleeperId(players, el.dataset.facts, pos)];
    el.textContent = p ? Vault.playerInfo({ nfl: p.team || '', age: Vault._ktcAge.get(Vault.normalizeName(el.dataset.facts)) || p.age }) : '';
    el.removeAttribute('data-facts');
  });
  new MutationObserver(() => {
    if (!document.querySelector('[data-facts]')) return;
    if (players) return fill();
    if (loading) return;
    loading = true;
    Promise.all([Vault.fetchSleeperPlayers(), Vault.fetchKtcValues().catch(() => null)]).then(([list, ktc]) => {
      players = list || {};
      (ktc?.players || []).forEach(p => { if (p.age) Vault._ktcAge.set(Vault.normalizeName(p.name), p.age); });
      fill();
    }).catch(() => { loading = false; });
  }).observe(document.documentElement, { childList: true, subtree: true });
})();

// Tab buttons in the site's style: tabs is [[key, label]], onclick is the page's function.
Vault.tabButtons = (tabs, key, onclick = 'showTab') => tabs.map(([k, label]) => `<button role="tab" aria-selected="${k === key}" onclick="${onclick}('${k}')" class="whitespace-nowrap text-[13px] px-3 sm:px-3.5 py-2 rounded-lg border transition-colors ${k === key ? 'bg-white/[0.08] border-white/25 text-white' : 'border-white/10 text-zinc-300 hover:text-white hover:border-white/20'}">${label}</button>`).join('');

// First in line for Back, so a player card opened over Trade Coach or a pop-up closes alone
// (player-card.js). Listeners run in the order they were added, and this file loads first.
globalThis.addEventListener?.('popstate', e => { if (Vault._cardPop?.()) e.stopImmediatePropagation(); });

/* Shared pop-up (user, 2026-11-04: less scrolling). Vault.popup({ title, html, foot }) opens it,
   or swaps what's in it if it's already open; a full-screen sheet on phones. Esc, the ×
   and clicking outside close it, and so does the phone's Back button: full screen it looks
   like a page, so Back has to mean "out of this", not "leave the page". A link out of a
   pop-up should use location.replace, or Back lands on that spare history entry.
   title, html and foot are HTML: escape anything from a league. */
(function () {
  let box = null, returnTo = null, leaving = false; // leaving: our own history.back() hasn't landed yet
  const panel = () => box.querySelector('#vaultPopupPanel');
  const isOpen = () => !!box && !box.classList.contains('hidden');
  // Stops the page scrolling behind a pop-up, without it shifting when the scrollbar goes.
  Vault.pageLock = on => {
    const root = document.documentElement;
    document.body.style.paddingRight = on ? `${innerWidth - root.clientWidth}px` : '';
    root.classList.toggle('overflow-hidden', on);
  };
  function hide() {
    box.classList.add('hidden');
    Vault.pageLock(false);
    if (returnTo && document.contains(returnTo)) returnTo.focus({ preventScroll: true });
    returnTo = null;
  }
  function build() {
    box = document.createElement('div');
    box.className = 'hidden fixed inset-0 z-[60]';
    box.innerHTML = `<div class="absolute inset-0 bg-black/75" data-popup-close></div>
      <div class="relative h-full flex items-center justify-center sm:p-6 pointer-events-none">
        <div id="vaultPopupPanel" role="dialog" aria-modal="true" aria-labelledby="vaultPopupTitle" tabindex="-1" class="pointer-events-auto w-full sm:max-w-[720px] h-[100dvh] sm:h-auto sm:max-h-full flex flex-col bg-[#14161a] sm:border sm:border-white/10 sm:rounded-2xl shadow-2xl shadow-black/60 outline-none fade-in">
          <div class="shrink-0 flex items-start justify-between gap-3 px-4 sm:px-6 py-3.5 border-b border-white/[0.06]">
            <h2 id="vaultPopupTitle" class="display text-[22px] leading-tight text-zinc-100 min-w-0"></h2>
            <button data-popup-close aria-label="Close" class="shrink-0 size-8 -mr-1.5 rounded-lg text-[20px] leading-none text-zinc-400 hover:text-white hover:bg-white/[0.06] transition-colors">×</button>
          </div>
          <div id="vaultPopupBody" class="flex-1 min-h-0 overflow-y-auto scrollbar px-4 sm:px-6 py-5"></div>
          <div id="vaultPopupFoot" class="shrink-0"></div>
        </div>
      </div>`;
    document.body.append(box);
    box.addEventListener('click', e => { if (e.target.closest('[data-popup-close]')) Vault.popupClose(); });
    addEventListener('popstate', () => {
      if (leaving) { leaving = false; if (isOpen()) window.history.pushState({ vaultPopup: true }, ''); return; } // opened again before it landed
      if (isOpen()) hide();
    });
    document.addEventListener('keydown', e => {
      if (!isOpen()) return;
      if (e.key === 'Escape') return Vault.popupClose();
      if (e.key !== 'Tab') return;
      const stops = [...panel().querySelectorAll('button:not([disabled]), a[href], summary, select, input')].filter(el => el.offsetParent !== null);
      if (!stops.length) return;
      const first = stops[0], last = stops[stops.length - 1], at = document.activeElement;
      if (!panel().contains(at) || at === panel() || (e.shiftKey && at === first)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
      else if (!e.shiftKey && at === last) { e.preventDefault(); first.focus(); }
    });
  }
  Vault.popupOpen = isOpen;
  Vault.popupClose = () => {
    if (!isOpen()) return;
    hide();
    if (window.history.state?.vaultPopup) { leaving = true; window.history.back(); }
  };
  Vault.popup = ({ title, html, foot = '' }) => {
    if (!box) build();
    box.querySelector('#vaultPopupTitle').innerHTML = title;
    box.querySelector('#vaultPopupFoot').innerHTML = foot;
    const body = box.querySelector('#vaultPopupBody');
    body.innerHTML = html;
    body.scrollTop = 0;
    if (isOpen()) return;
    returnTo = document.activeElement;
    Vault.pageLock(true);
    box.classList.remove('hidden');
    if (!leaving) window.history.pushState({ vaultPopup: true }, '');
    panel().focus({ preventScroll: true });
  };
})();

}
