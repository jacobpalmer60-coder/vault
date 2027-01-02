# Trade Grades and Trade Lineage review — 2027-01-02

Branch: `review/trade-grades-lineage`, started from production main `9da2b3ad29be4dc64c9d2c35fc9a5e8b762dd844` (includes PR #93 mobile overhaul `d55fa3e4`). Nothing was merged, deployed or pushed to `main`; pricing, grading weights and Vault Values are unchanged. Replay defect fix is a separate commit (`3c2e6dfd`); interface, lineage, tests and audit follow in the review commit.

## What changed

- **Trade Grades cards**: one plain-English `.grade-impact-takeaway` per card replaces repeated per-team win measures. “Direct reversal” is replaced by “Estimated wins changed by this trade”. “Allocated wins” stays separate, shared across overlapping deals, never added to the standalone estimate.
- **Phone Why sheet**: answer, key evidence and limitation in plain language, with observed starter points kept separate from modeled net lineup gain and estimated wins; full replay is behind “See weekly results”. Closing or going Back restores the same trade, tab, filters and scroll. Tap and keyboard (Enter on a card) open tested.
- **Zero audit**: `docs/audit/trade-zero-audit.json` and `.md` record every standalone zero side in League of Gold (`1313454100225990656`) with eligible weeks, actual starters, modeled incoming/outgoing replacements, point changes and H2H/median results. Categories: no lineup change; lineup points changed but no game flipped; wins gained and lost offset; insufficient evidence.
- **Replay defect (commit `3c2e6dfd`)**: `realizedTradeImprovement` counted a first-round playoff bye week (no matchup) as covered replay coverage. Waller/Scrooge showed 2 playoff weeks though only Week 16 was played (Week 15 bye). Fix skips unplayed playoff weeks and adds weekly starter/replacement detail plus an independently worked regression example in `scripts/check-trade-outcomes.js`.
- **Trade Lineage**: focused vertical timeline with top team selector, player/pick/trade search (at most 8 assets and 4 trades), known team default, dated trade events that open full Sent/Received packages, immediate-return branches under each trade event, ownership periods with verified starts/points, labeled unresolved picks/conversions/missing history, explicit never-held note, perspective-preserving team switch recomputed from that team's side, and separate “Browse all assets” and “Full accounting report”. Impact views: modeled net lineup points (default), estimated wins changed by this trade, and market value change, each with units, coverage, tonal display and a tap explanation covering actual starts, modeled replacement, weeks, byes and status context.

## Reproduced audit counts (live League of Gold)

| Measure | Count |
|---|---:|
| Trade cards / sides | 32 / 64 |
| Standalone replay zeros | 29 |
| Standalone nonzero | 18 |
| Standalone unavailable | 17 |
| Cards with at least one exact 0.0 | 18 |
| Cards with four exact zeros | 7 |
| Cards with four near-zero/rounded badges when ≈+0.0 counted | 8 |

Zero categories: 19 lineup points changed but no game flipped; 10 no lineup change; **0 wins gained and lost offset** (no Gold side has both gained and lost wins netting to zero; the UI and classifier still distinguish this case; 1 nonzero side gained and lost without fully offsetting); 17 insufficient evidence (pick-only, no full regular week, or no verified scored game; never treated as zero).

Live-data difference: one extra card (Dec 6, 2026 Skat Pack–Salt Factory, Rashee Rice) has three exact zeros plus a rounded nonzero allocated value (≈+0.0), giving 8 cards with four near-zero/rounded badges. The exact 29/18/17 split, 18 any-zero cards and 7 four-zero cards were reproduced.

### Waller for a 2027 fourth (Dec 10, 2026)

- Owner-provided rationale, labeled not Sleeper-verified: TE insurance because Trey McBride was on bye and Dallas Goedert had been dealing with injuries; Waller was then out with a knee injury after the deal.
- Verified timing: trade completed Dec 10, 2026 00:03 UTC; Arizona (McBride) bye was Week 14, immediately before completion; Sleeper status/designation snapshots show Goedert Out/Doubtful around the trade and Waller Questionable then Out (W14/W16 snapshots); injury record: knee soreness, last played Week 13, estimated return 2027-01-10.
- Coverage: no complete regular-season ownership week; 1 verified playoff game in Week 16 (Week 15 first-round bye excluded and no longer counted after the fix). Standalone wins 0.0 over 1 covered game; Skat Pack allocated wins unavailable; overall lineup replay unavailable (`Unavailable is not zero`).
- Observed: 0 starts, 3 bench, 0.0 starter points. So who could have started without Waller: Week 16 actual TE starter was Trey McBride (5.20); Waller did not start and was not in the modeled lineup; removing him leaves the same optimal lineup and 129.36 score. Backup TEs did not enter the optimal lineup.
- Remaining limitation: Scrooge McDucks has no verified scored game in the playoff evidence, so its side is unavailable; the owner rationale is context, not proof of intent.

## Live acceptance — League of Gold, Chromium 161.0.8219.4 at 390px

Script: `scripts/check-trade-lineage-live.cjs` (read-only public Sleeper reads). Result: **PASS**; JSON: `docs/audit/trade-grades-lineage-live.json`.

- **Landing**: 12 visible cards, 12 one-takeaway blocks, 0 repeated `.grade-impact` measures, 0 “Direct reversal”, no horizontal overflow; page height 4559 px. Taps to see the card takeaway: 0; one tap opens the Why sheet with the answer already visible.
- **Waller Why sheet**: sheet height 930 px; answer top 307–389 px and key evidence bottom 705 px, both visible in the 844 px viewport without scrolling; limitation section and owner context reachable by one scroll inside the sheet. “See weekly results” and both follow actions measure 44 px high. Keyboard Enter on the focused Waller card opens the same sheet and answer.
- **Rice search and focused chain**: search narrows to ≤8 assets and ≤4 trades; opens `?section=lineage&team=1&asset=player%3A10229&asset_name=Rashee+Rice`. Shows Jun 29, 2026 (Skat Pack acquired Rashee Rice from Allen’s Creamy Surprise for Jared Goff and Kaytron Allen); Skat Pack ownership Jun 29–Dec 6: 9 starts, 94.6 starter points; Dec 6 trade (Skat Pack acquired Zach Charbonnet, 2027 R3 and 2028 R2 from Salt Factory for Kenny Gainwell and Rashee Rice). Branches: Charbonnet (3 starts, 51.1 starter points from this trade) and both picks labeled unresolved future picks with no recorded conversion and current holder Skat Pack.
- **Impact on trade events**: Jun event −19.2 lineup pts over 12 covered regular weeks; Dec event +4.0 lineup pts over 1 covered regular week (Week 14–14; Week 16 playoff covered; Week 15 excluded because no game was played). Dec explanation lists modeled replacement Week 14 (Charbonnet used in RB instead of Justice Hill 12.9), observed incoming, outgoing modeled replacement and Sleeper status snapshots. Branch cards contain no impact button.
- **Branches**: 2027 third pick branch opens its own pick timeline (`Pick unresolved`, no conversion) and Back restores Rice; Charbonnet branch shows 3 starts/51.1 from the trade, ownership period 2 starts/24.6 plus the separate trade-week note (Week 13 start, 26.5 credited to Skat Pack); Back restores Rice.
- **Salt Factory switch**: selected team stays on Rice; Dec trade from Salt's side is −11.1 lineup pts (not just +4.0 reversed); Salt period shows 2 starts/8.2; branches are Rice (2 starts/8.2 from this trade) and Gainwell; explanation is recomputed from Salt's data (Gainwell 0 starts/0.0; Rice 2 starts/8.2; Charbonnet would have been used without the trade).
- **Never held**: switching to Bye Week shows “Bye Week never held Rashee Rice in the available history” and “— Unavailable · Selected team was not in this trade”.
- **Package + linked trade + Back**: Dec package shows Salt Factory selected team, SENT/Received both sides, all four assets and picks, and “Open linked trade”. Opening the linked trade shows title “Skat Pack and Salt Factory”; Back returns to Salt Factory + Rice, open Dec package, URL without hash, and the same scroll position where the trade was opened (1678 px).
- **Cam Skattebo route**: Jul 3, 2026 trade (Skat Pack acquired Skattebo and 2027 R2 from The Gambler for Christian McCaffrey and Jordan Mason); net lineup unavailable (“no complete regular-season weeks after the trade”), observed note 10 starts/107.9 starter points, 2027 R2 unresolved with current holder Bye Week; impact explanation says unavailable is not zero and repeats observed production.
- **Views**: wins view on Rice Dec shows `0.0 wins · Estimated wins changed by this trade · 3 covered games · lineup points changed, no game flipped`; market view shows `+602 market value · Received package market change · Trade to now`; returning to lineup restores `+4.0 lineup pts`.
- **Widths**: live 390 no overflow; spot checks 320 and 430 no horizontal overflow on the focused Rice chain. Deterministic fixture test also covers 320/390/430/1280 with 44px targets.

### Screenshots (all 390 CSS px)

Before (live HEAD UI, old cards with repeated measures and old full asset explorer) and after (current worktree live League of Gold):

| | File |
|---|---|
| Before landing | `docs/audit/screenshots/before-trade-grades-390.png` |
| Before lineage | `docs/audit/screenshots/before-trade-lineage-390.png` |
| After landing (viewport) | `docs/audit/screenshots/trade-grades-landing-390.png` |
| After landing (entire page) | `docs/audit/screenshots/trade-grades-landing-390-full.png` |
| After Waller Why sheet (viewport top) | `docs/audit/screenshots/trade-grades-why-waller-390.png` |
| After Waller Why sheet (element) | `docs/audit/screenshots/trade-grades-why-waller-sheet-390.png` |
| After Waller Why sheet (limitation/owner context) | `docs/audit/screenshots/trade-grades-why-waller-limits-390.png` |
| After focused Rice timeline (viewport) | `docs/audit/screenshots/trade-lineage-rice-focused-390.png` |
| After focused Rice timeline (entire page) | `docs/audit/screenshots/trade-lineage-rice-focused-390-full.png` |

The full-page screenshots show the fixed bottom navigation painted once by Chromium's full-page capture; the viewport captures show the normal screen.

## Test results

| Check | Result |
|---|---|
| `node scripts/check-core-loads.js` | PASS |
| `node scripts/check-trade-outcomes.js` | PASS (including replay bye-week worked example and detailed weekly evidence) |
| `node scripts/check-historical-strategy.cjs` | PASS |
| `node scripts/check-trade-lineage.cjs chromium` (deterministic fixture: controls, Back, cards/Why, impact states, widths 320/390/430/1280) | PASS |
| `node scripts/check-trade-lineage-live.cjs chromium` (live Gold 390) | PASS |
| `node scripts/check-trade-back-browser.cjs chromium` (live Gold 390) | PASS |
| `node scripts/check-vault-phone-live-smoke.cjs chromium` (live Gold 390) | PASS |
| `node scripts/check-vault-phone-redesign.cjs chromium` (fixture 320/390/430/1280) | PASS |
| `node scripts/audit-trade-grades-zero.cjs` (live read-only) | PASS, 32 cards / 64 sides, outputs written |

### Could not run in this environment

- **WebKit**: Playwright launch fails before any page loads: host is missing `libgles2` and `gstreamer1.0-libav` (Playwright reports “Host system is missing dependencies to run browsers”). Hosted WebKit remains unverified.
- **Real iPhone / VoiceOver**: no physical device or assistive technology is available here. Keyboard Enter opening the Why sheet, focusable controls, 44px targets and reduced-width layouts were checked in Chromium only.

## Remaining data gaps and limits

- Weekly replay is a retrospective optimal-lineup counterfactual, not proof a manager would have chosen a different lineup. Mixed-ownership trade weeks are excluded from net lineup/win estimates and shown separately; acquired-player starter points are gross observed production, not net gain.
- Picks are outside player lineup replay; pick-only sides are unavailable, not zero. Pick ownership/conversion is tracked in Trade Lineage; future picks stay unresolved.
- Missing scores or unmapped players make a week unavailable rather than zero; confirmed Out/Questionable snapshots are context, not projections. Bench entries never prove a player was too low-scoring to start.
- Gold has no net-zero side with both wins gained and lost, so the “offset” category has live count 0; it is covered by code/tests, not by this live data.
- Scrooge McDucks has no verified scored playoff game, so its Waller side stays unavailable.
- Next: run hosted WebKit and physical iPhone/VoiceOver checks, then independent review before any merge or deploy.
