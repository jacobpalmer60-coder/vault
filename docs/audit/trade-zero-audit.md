# Trade Grades zero audit — League of Gold

League: **The League of Gold** (`1313454100225990656`). Read-only live Sleeper data, generated 2027-01-02 by `scripts/audit-trade-grades-zero.cjs`.

## Reproduced counts

- 32 trade cards, 64 sides.
- Standalone replay estimates: **29 zero**, **18 nonzero**, **17 unavailable**.
- 18 cards showed at least one exact 0.0; **7** showed four exact zeros.
- Live-data difference: Exact zeros reproduced: 29 zero / 18 nonzero / 17 unavailable sides; 18 cards with at least one exact zero; 7 cards with four exact zeros. One extra card (Dec 6, 2026 Skat Pack–Salt Factory, Rashee Rice) has three exact zeros plus a rounded nonzero allocated value (≈+0.0), so 8 cards have four near-zero/rounded badges when ≈+0.0 is counted.

### Categories

- No lineup change: **10** sides.
- Lineup points changed, but no game result flipped: **19** sides.
- Wins gained and lost offset: **0** sides.
- Insufficient evidence to evaluate the week or trade: **17** sides.
- Nonzero standalone estimate (not a zero): **18** sides.

Offset note: in this Gold data no net-zero side has both wins gained and wins lost. The code and copy still distinguish offsetting wins; 2 nonzero sides gained and lost wins without fully offsetting.

## Standalone zero sides — evidence

Every row below is a standalone zero with at least one covered game. Each eligible week lists the actual starters, modeled incoming/outgoing replacement, lineup point change, and H2H/median results. JSON at `docs/audit/trade-zero-audit.json` has the full compact strings.

### 2026-09-09 — Skat Pack (A) vs Salt Factory — Lineup points changed, but no game result flipped

- Trade: `1403547463830323200` · Salt Factory acquired MarShawn Lloyd from Skat Pack for a 2027 2nd.
- Standalone estimate: **0.0** over 29 covered games (gained 0, lost 0). Allocated wins: -0.026984126984126982.
- Received: 2027 2nd. Observed incoming: no incoming players.
  - **Regular W1** · lineup points Δ **0** · H2H actual 1 / without 1 (205.82 vs 198.06 → 205.82 vs 198.06); Median actual 1 / without 1 (205.82 vs 161.21 → 205.82 vs 161.21).
    - Actual starters: Justin Herbert (QB) 14.26 [QB], Jonathan Taylor (RB) 25.10 [RB], Cam Skattebo (RB) 14.10 [RB], Ja'Marr Chase (WR) 3.20 [WR], Rashee Rice (WR) 9.90 [WR], Nico Collins (WR) 21.20 [WR], Trey McBride (TE) 29.00 [TE], Christian Watson (WR) 32.70 [FLEX], Chris Olave (WR) 28.20 [FLEX], Jeremiyah Love (RB) 13.00 [FLEX], Joe Burrow (QB) 15.16 [SUPER_FLEX].
    - Modeled outgoing: MarShawn Lloyd (RB) 3.70 [not in without-trade lineup].
  - **Regular W2** · lineup points Δ **0** · H2H actual 1 / without 1 (172.66 vs 144.76 → 172.66 vs 144.76); Median actual 1 / without 1 (172.66 vs 147.24 → 172.66 vs 147.24).
    - Actual starters: Justin Herbert (QB) 9.88 [QB], Jonathan Taylor (RB) 29.20 [RB], Cam Skattebo (RB) 9.50 [RB], Ja'Marr Chase (WR) 26.50 [WR], Rashee Rice (WR) 12.30 [WR], Christian Watson (WR) 14.10 [WR], Trey McBride (TE) 22.10 [TE], Dallas Goedert (TE) 1.90 [FLEX], Chris Olave (WR) 22.60 [FLEX], Mike Evans (WR) 8.40 [FLEX], Joe Burrow (QB) 16.18 [SUPER_FLEX].
    - Modeled outgoing: MarShawn Lloyd (RB) 8.60 [not in without-trade lineup].
  - **Regular W3** · lineup points Δ **0** · H2H actual 1 / without 1 (196.72 vs 107.4 → 196.72 vs 107.4); Median actual 1 / without 1 (196.72 vs 152.45 → 196.72 vs 152.45).
    - Actual starters: Justin Herbert (QB) 13.74 [QB], Jonathan Taylor (RB) 9.20 [RB], Cam Skattebo (RB) 13.00 [RB], Ja'Marr Chase (WR) 24.80 [WR], Rashee Rice (WR) 15.80 [WR], Christian Watson (WR) 22.60 [WR], Trey McBride (TE) 21.00 [TE], Jeremiyah Love (RB) 21.90 [FLEX], Chris Olave (WR) 19.70 [FLEX], Mike Evans (WR) 12.40 [FLEX], Joe Burrow (QB) 22.58 [SUPER_FLEX].
    - Modeled outgoing: MarShawn Lloyd (RB) 3.80 [not in without-trade lineup].
  - **Regular W4** · lineup points Δ **0** · H2H actual 1 / without 1 (151.4 vs 140.8 → 151.4 vs 140.8); Median actual 1 / without 1 (151.4 vs 146.1 → 151.4 vs 146.1).
    - Actual starters: Kyler Murray (QB) 11.48 [QB], Jonathan Taylor (RB) 22.70 [RB], Jeremiyah Love (RB) 6.50 [RB], Ja'Marr Chase (WR) 5.70 [WR], Nico Collins (WR) 30.80 [WR], Christian Watson (WR) 7.70 [WR], Trey McBride (TE) 13.60 [TE], Cam Skattebo (RB) 7.60 [FLEX], Rashee Rice (WR) 0.00 [FLEX], Chris Olave (WR) 19.60 [FLEX], Joe Burrow (QB) 25.72 [SUPER_FLEX].
    - Modeled outgoing: MarShawn Lloyd (RB) 9.90 [not in without-trade lineup].
  - **Regular W5** · lineup points Δ **-5.5** · H2H actual 1 / without 1 (193.46 vs 161.96 → 198.96 vs 161.96); Median actual 1 / without 1 (193.46 vs 165.71 → 198.96 vs 165.71).
    - Actual starters: Kyler Murray (QB) 18.26 [QB], Jonathan Taylor (RB) 11.20 [RB], Jeremiyah Love (RB) 2.20 [RB], Ja'Marr Chase (WR) 19.70 [WR], Nico Collins (WR) 10.60 [WR], Christian Watson (WR) 32.30 [WR], Trey McBride (TE) 26.10 [TE], Mike Evans (WR) 26.30 [FLEX], Denzel Boston (WR) 13.60 [FLEX], Chris Olave (WR) 8.60 [FLEX], Joe Burrow (QB) 24.60 [SUPER_FLEX].
    - Modeled outgoing: MarShawn Lloyd (RB) 16.70 [would start without trade] replaced by Ty Johnson (RB) 11.20.
  - **Regular W6** · lineup points Δ **0** · H2H actual 0 / without 0 (120.72 vs 146.34 → 120.72 vs 146.34); Median actual 0 / without 0 (120.72 vs 136.14 → 120.72 vs 136.14).
    - Actual starters: Justin Herbert (QB) 9.76 [QB], Jonathan Taylor (RB) 21.10 [RB], Cam Skattebo (RB) 0.00 [RB], Denzel Boston (WR) 2.50 [WR], Nico Collins (WR) 10.90 [WR], Christian Watson (WR) 9.40 [WR], Trey McBride (TE) 15.80 [TE], Mike Evans (WR) 12.40 [FLEX], Dallas Goedert (TE) 15.10 [FLEX], Chris Olave (WR) 14.30 [FLEX], Deshaun Watson (QB) 9.46 [SUPER_FLEX].
    - Modeled outgoing: MarShawn Lloyd (RB) 1.00 [not in without-trade lineup].
  - **Regular W7** · lineup points Δ **0** · H2H actual 0 / without 0 (173.08 vs 179.3 → 173.08 vs 179.3); Median actual 1 / without 1 (173.08 vs 164.07 → 173.08 vs 164.07).
    - Actual starters: Joe Burrow (QB) 28.88 [QB], Jonathan Taylor (RB) 19.00 [RB], Cam Skattebo (RB) 19.10 [RB], Ja'Marr Chase (WR) 17.20 [WR], Nico Collins (WR) 2.60 [WR], Christian Watson (WR) 10.70 [WR], Trey McBride (TE) 32.10 [TE], Denzel Boston (WR) 5.70 [FLEX], Dallas Goedert (TE) 12.30 [FLEX], Chris Olave (WR) 11.60 [FLEX], Kyler Murray (QB) 13.90 [SUPER_FLEX].
    - Modeled outgoing: MarShawn Lloyd (RB) 5.50 [not in without-trade lineup].
  - **Regular W8** · lineup points Δ **0** · H2H actual 1 / without 1 (183.68 vs 157.42 → 183.68 vs 157.42); Median actual 1 / without 1 (183.68 vs 149.7 → 183.68 vs 149.7).
    - Actual starters: Joe Burrow (QB) 42.48 [QB], Jonathan Taylor (RB) 6.70 [RB], Jordan Mason (RB) 2.00 [RB], Ja'Marr Chase (WR) 31.10 [WR], Rashee Rice (WR) 18.30 [WR], Christian Watson (WR) 17.30 [WR], Trey McBride (TE) 23.70 [TE], Denzel Boston (WR) 9.70 [FLEX], Dallas Goedert (TE) 9.20 [FLEX], Jeremiyah Love (RB) 2.30 [FLEX], Kyler Murray (QB) 20.90 [SUPER_FLEX].
    - Modeled outgoing: MarShawn Lloyd (RB) 2.60 [not in without-trade lineup].
  - **Regular W9** · lineup points Δ **0** · H2H actual 1 / without 1 (184.48 vs 145.94 → 184.48 vs 145.94); Median actual 1 / without 1 (184.48 vs 134.04 → 184.48 vs 134.04).
    - Actual starters: Joe Burrow (QB) 29.54 [QB], Jonathan Taylor (RB) 9.40 [RB], Kenny Gainwell (RB) 10.60 [RB], Ja'Marr Chase (WR) 31.50 [WR], Rashee Rice (WR) 9.90 [WR], Christian Watson (WR) 30.10 [WR], Trey McBride (TE) 15.90 [TE], Rome Odunze (WR) 16.00 [FLEX], Nico Collins (WR) 15.50 [FLEX], Chris Olave (WR) 16.80 [FLEX], Carson Wentz (QB) -0.76 [SUPER_FLEX].
    - Modeled outgoing: MarShawn Lloyd (RB) 0.00 [not in without-trade lineup].
  - **Regular W10** · lineup points Δ **-0.2** · H2H actual 1 / without 1 (193.14 vs 179.6 → 193.34 vs 179.6); Median actual 1 / without 1 (193.14 vs 159.73 → 193.34 vs 159.73).
    - Actual starters: Joe Burrow (QB) 33.16 [QB], Jonathan Taylor (RB) 12.30 [RB], Cam Skattebo (RB) 27.20 [RB], Ja'Marr Chase (WR) 34.10 [WR], Rashee Rice (WR) 13.20 [WR], Christian Watson (WR) 6.70 [WR], Trey McBride (TE) 11.20 [TE], Corey Kiner (RB) 2.50 [FLEX], Nico Collins (WR) 24.40 [FLEX], Chris Olave (WR) 6.00 [FLEX], Deshaun Watson (QB) 22.38 [SUPER_FLEX].
    - Modeled outgoing: MarShawn Lloyd (RB) 6.90 [would start without trade] replaced by Christian Watson (WR) 6.70.
  - **Regular W11** · lineup points Δ **0** · H2H actual 1 / without 1 (141.34 vs 118.64 → 141.34 vs 118.64); Median actual 0 / without 0 (141.34 vs 143.56 → 141.34 vs 143.56).
    - Actual starters: Joe Burrow (QB) 19.90 [QB], Jonathan Taylor (RB) 6.70 [RB], Cam Skattebo (RB) 5.80 [RB], Ja'Marr Chase (WR) 8.10 [WR], Rashee Rice (WR) 11.30 [WR], Rome Odunze (WR) 8.50 [WR], Trey McBride (TE) 19.30 [TE], Dallas Goedert (TE) 5.30 [FLEX], Nico Collins (WR) 14.80 [FLEX], Chris Olave (WR) 19.20 [FLEX], Justin Herbert (QB) 22.44 [SUPER_FLEX].
    - Modeled outgoing: MarShawn Lloyd (RB) 0.00 [not in without-trade lineup].
  - **Regular W12** · lineup points Δ **0** · H2H actual 0 / without 0 (149.24 vs 150.22 → 149.24 vs 150.22); Median actual 0 / without 0 (149.24 vs 149.73 → 149.24 vs 149.73).
    - Actual starters: Joe Burrow (QB) 19.14 [QB], Jonathan Taylor (RB) 32.90 [RB], Cam Skattebo (RB) 7.30 [RB], Ja'Marr Chase (WR) 2.50 [WR], Rashee Rice (WR) 3.90 [WR], Mike Evans (WR) 5.90 [WR], Trey McBride (TE) 21.70 [TE], Dallas Goedert (TE) 2.40 [FLEX], Nico Collins (WR) 16.20 [FLEX], Chris Olave (WR) 19.90 [FLEX], Deshaun Watson (QB) 17.40 [SUPER_FLEX].
    - Modeled outgoing: MarShawn Lloyd (RB) 2.60 [not in without-trade lineup].
  - **Regular W13** · lineup points Δ **0** · H2H actual 1 / without 1 (160.4 vs 123.34 → 160.4 vs 123.34); Median actual 1 / without 1 (160.4 vs 142.01 → 160.4 vs 142.01).
    - Actual starters: Joe Burrow (QB) 11.24 [QB], Zach Charbonnet (RB) 26.50 [RB], Ollie Gordon II (RB) 5.60 [RB], Ja'Marr Chase (WR) 29.20 [WR], Rome Odunze (WR) 29.90 [WR], Mike Evans (WR) 9.40 [WR], Trey McBride (TE) 14.90 [TE], Christian Watson (WR) 20.30 [FLEX], Nico Collins (WR) 4.50 [FLEX], Chris Olave (WR) 1.90 [FLEX], Justin Herbert (QB) 6.96 [SUPER_FLEX].
    - Modeled outgoing: MarShawn Lloyd (RB) 0.00 [not in without-trade lineup].
  - **Regular W14** · lineup points Δ **0** · H2H actual 0 / without 0 (181.86 vs 189.14 → 181.86 vs 189.14); Median actual 1 / without 1 (181.86 vs 158.64 → 181.86 vs 158.64).
    - Actual starters: Joe Burrow (QB) 14.68 [QB], Zach Charbonnet (RB) 16.90 [RB], Jonathan Taylor (RB) 23.50 [RB], Ja'Marr Chase (WR) 15.00 [WR], Rome Odunze (WR) 10.30 [WR], Mike Evans (WR) 2.80 [WR], David Njoku (TE) 5.40 [TE], Christian Watson (WR) 16.80 [FLEX], Nico Collins (WR) 15.30 [FLEX], Chris Olave (WR) 27.60 [FLEX], Justin Herbert (QB) 33.58 [SUPER_FLEX].
    - Modeled outgoing: MarShawn Lloyd (RB) 0.00 [not in without-trade lineup].
  - **Playoff W16** · lineup points Δ **0** · H2H actual 0 / without 0 (129.36 vs 170.38 → 129.36 vs 170.38).
    - Actual starters: Joe Burrow (QB) 21.48 [QB], Cam Skattebo (RB) 4.30 [RB], Jonathan Taylor (RB) 13.50 [RB], Ja'Marr Chase (WR) 14.00 [WR], Rome Odunze (WR) 9.60 [WR], Ted Hurst III (WR) 10.10 [WR], Trey McBride (TE) 5.20 [TE], Christian Watson (WR) 10.06 [FLEX], Nico Collins (WR) 4.30 [FLEX], Chris Olave (WR) 16.90 [FLEX], Justin Herbert (QB) 19.92 [SUPER_FLEX].
    - Modeled outgoing: MarShawn Lloyd (RB) 0.00 [not in without-trade lineup].

### 2026-09-09 — Salt Factory (B) vs Skat Pack — Lineup points changed, but no game result flipped

- Trade: `1403547463830323200` · Salt Factory acquired MarShawn Lloyd from Skat Pack for a 2027 2nd.
- Standalone estimate: **0.0** over 28 covered games (gained 0, lost 0). Allocated wins: 0.
- Received: MarShawn Lloyd. Observed incoming: MarShawn Lloyd 3 starts / 13 bench / 13.3 starter pts.
  - **Regular W1** · lineup points Δ **0** · H2H actual 0 / without 0 (159.78 vs 185.76 → 159.78 vs 185.76); Median actual 0 / without 0 (159.78 vs 161.21 → 159.78 vs 161.21).
    - Actual starters: Cam Ward (QB) 11.70 [QB], D'Andre Swift (RB) 32.40 [RB], De'Von Achane (RB) 10.60 [RB], CeeDee Lamb (WR) 15.40 [WR], Davante Adams (WR) 5.60 [WR], Zay Flowers (WR) 26.00 [WR], Kyle Pitts Sr. (TE) 0.00 [TE], MarShawn Lloyd (RB) 3.70 [FLEX], Deebo Samuel Sr. (WR) 18.00 [FLEX], Juwan Johnson (TE) 15.90 [FLEX], Jordan Love (QB) 20.48 [SUPER_FLEX].
    - Modeled incoming: MarShawn Lloyd (RB) 3.70 [actual starter] [not in modeled lineup].
  - **Regular W2** · lineup points Δ **0** · H2H actual 1 / without 1 (183.84 vs 83.02 → 183.84 vs 83.02); Median actual 1 / without 1 (183.84 vs 147.24 → 183.84 vs 147.24).
    - Actual starters: Jayden Daniels (QB) 14.74 [QB], D'Andre Swift (RB) 12.90 [RB], De'Von Achane (RB) 12.30 [RB], CeeDee Lamb (WR) 35.30 [WR], Davante Adams (WR) 39.50 [WR], Stefon Diggs (WR) 21.70 [WR], Kyle Pitts Sr. (TE) 3.00 [TE], MarShawn Lloyd (RB) 8.60 [FLEX], Pat Freiermuth (TE) 9.40 [FLEX], Juwan Johnson (TE) 12.60 [FLEX], Jordan Love (QB) 13.80 [SUPER_FLEX].
    - Modeled incoming: MarShawn Lloyd (RB) 8.60 [actual starter] [not in modeled lineup].
  - **Regular W3** · lineup points Δ **0** · H2H actual 0 / without 0 (147.52 vs 163.04 → 147.52 vs 163.04); Median actual 0 / without 0 (147.52 vs 152.45 → 147.52 vs 152.45).
    - Actual starters: Cam Ward (QB) 10.44 [QB], D'Andre Swift (RB) 10.80 [RB], De'Von Achane (RB) 1.70 [RB], CeeDee Lamb (WR) 20.20 [WR], Davante Adams (WR) 20.70 [WR], Zay Flowers (WR) 15.40 [WR], Oronde Gadsden (TE) 0.00 [TE], Deebo Samuel Sr. (WR) 15.40 [FLEX], Pat Freiermuth (TE) 6.10 [FLEX], Juwan Johnson (TE) 27.30 [FLEX], Jordan Love (QB) 19.48 [SUPER_FLEX].
    - Modeled incoming: MarShawn Lloyd (RB) 3.80 [not in modeled lineup]; lowest eligible actual starter Oronde Gadsden (TE) 0.00.
  - **Regular W4** · lineup points Δ **0** · H2H actual 1 / without 1 (186.96 vs 129.2 → 186.96 vs 129.2); Median actual 1 / without 1 (186.96 vs 146.1 → 186.96 vs 146.1).
    - Actual starters: Cam Ward (QB) 16.58 [QB], D'Andre Swift (RB) 7.40 [RB], Alvin Kamara (RB) 22.80 [RB], CeeDee Lamb (WR) 41.30 [WR], Davante Adams (WR) 7.20 [WR], Zay Flowers (WR) 25.80 [WR], Juwan Johnson (TE) 14.90 [TE], Pat Freiermuth (TE) 12.20 [FLEX], Jameson Williams (WR) 16.20 [FLEX], Stefon Diggs (WR) 8.50 [FLEX], Jordan Love (QB) 14.08 [SUPER_FLEX].
    - Modeled incoming: MarShawn Lloyd (RB) 9.90 [not in modeled lineup]; lowest eligible actual starter Davante Adams (WR) 7.20.
  - **Regular W5** · lineup points Δ **7.7** · H2H actual 1 / without 1 (160.64 vs 111.46 → 152.94 vs 111.46); Median actual 0 / without 0 (160.64 vs 165.71 → 152.94 vs 165.71).
    - Actual starters: Jayden Daniels (QB) 32.26 [QB], D'Andre Swift (RB) 17.30 [RB], Alvin Kamara (RB) 2.60 [RB], CeeDee Lamb (WR) 2.90 [WR], Davante Adams (WR) 22.10 [WR], Zay Flowers (WR) 14.60 [WR], Juwan Johnson (TE) 7.60 [TE], Deebo Samuel Sr. (WR) 2.50 [FLEX], Jameson Williams (WR) 18.70 [FLEX], Ollie Gordon II (RB) 14.80 [FLEX], Jordan Love (QB) 25.28 [SUPER_FLEX].
    - Modeled incoming: MarShawn Lloyd (RB) 16.70 [modeled RB] displaced Kendre Miller (RB) 9.00; lowest eligible actual starter Deebo Samuel Sr. (WR) 2.50.
  - **Regular W6** · lineup points Δ **0** · H2H actual 1 / without 1 (146.34 vs 120.72 → 146.34 vs 120.72); Median actual 1 / without 1 (146.34 vs 136.14 → 146.34 vs 136.14).
    - Actual starters: Jayden Daniels (QB) 21.00 [QB], D'Andre Swift (RB) 23.00 [RB], Alvin Kamara (RB) 14.90 [RB], CeeDee Lamb (WR) 16.00 [WR], Davante Adams (WR) 6.90 [WR], Zay Flowers (WR) 12.70 [WR], Juwan Johnson (TE) 0.00 [TE], MarShawn Lloyd (RB) 1.00 [FLEX], Pat Freiermuth (TE) 4.10 [FLEX], Kyle Pitts Sr. (TE) 25.50 [FLEX], Jordan Love (QB) 21.24 [SUPER_FLEX].
    - Modeled incoming: MarShawn Lloyd (RB) 1.00 [actual starter] [not in modeled lineup].
  - **Regular W7** · lineup points Δ **0** · H2H actual 1 / without 1 (199.94 vs 163.2 → 199.94 vs 163.2); Median actual 1 / without 1 (199.94 vs 164.07 → 199.94 vs 164.07).
    - Actual starters: Geno Smith (QB) 24.48 [QB], D'Andre Swift (RB) 19.00 [RB], Josh Jacobs (RB) 20.10 [RB], CeeDee Lamb (WR) 24.40 [WR], Jameson Williams (WR) 26.10 [WR], Zay Flowers (WR) 27.70 [WR], Juwan Johnson (TE) 2.20 [TE], Ollie Gordon II (RB) 17.30 [FLEX], Pat Freiermuth (TE) 5.00 [FLEX], Kyle Pitts Sr. (TE) 15.70 [FLEX], Jordan Love (QB) 17.96 [SUPER_FLEX].
    - Modeled incoming: MarShawn Lloyd (RB) 5.50 [not in modeled lineup]; lowest eligible actual starter Juwan Johnson (TE) 2.20.
  - **Regular W8** · lineup points Δ **0** · H2H actual 1 / without 1 (154.3 vs 144.12 → 154.3 vs 144.12); Median actual 1 / without 1 (154.3 vs 149.7 → 154.3 vs 149.7).
    - Actual starters: Jayden Daniels (QB) 14.98 [QB], D'Andre Swift (RB) 27.90 [RB], Josh Jacobs (RB) 23.20 [RB], CeeDee Lamb (WR) 12.80 [WR], Jameson Williams (WR) 17.00 [WR], Zay Flowers (WR) 0.00 [WR], Pat Freiermuth (TE) 12.60 [TE], Ollie Gordon II (RB) 6.90 [FLEX], Stefon Diggs (WR) 12.80 [FLEX], Kyle Pitts Sr. (TE) 3.60 [FLEX], Jordan Love (QB) 22.52 [SUPER_FLEX].
    - Modeled incoming: MarShawn Lloyd (RB) 2.60 [not in modeled lineup]; lowest eligible actual starter Zay Flowers (WR) 0.00.
  - **Regular W9** · lineup points Δ **0** · H2H actual 1 / without 1 (132.84 vs 129.58 → 132.84 vs 129.58); Median actual 0 / without 0 (132.84 vs 134.04 → 132.84 vs 134.04).
    - Actual starters: Jayden Daniels (QB) 14.56 [QB], D'Andre Swift (RB) 3.10 [RB], Josh Jacobs (RB) 0.50 [RB], CeeDee Lamb (WR) 33.50 [WR], Jameson Williams (WR) 5.00 [WR], Zay Flowers (WR) 5.30 [WR], Juwan Johnson (TE) 12.40 [TE], Ollie Gordon II (RB) 7.40 [FLEX], Kyle Pitts Sr. (TE) 6.80 [FLEX], Stefon Diggs (WR) 8.10 [FLEX], Jordan Love (QB) 36.18 [SUPER_FLEX].
    - Modeled incoming: MarShawn Lloyd (RB) 0.00 [not in modeled lineup]; lowest eligible actual starter Josh Jacobs (RB) 0.50.
    - Availability snapshots: MarShawn Lloyd: Questionable/Out.
  - **Regular W10** · lineup points Δ **0** · H2H actual 0 / without 0 (144.86 vs 174.6 → 144.86 vs 174.6); Median actual 0 / without 0 (144.86 vs 159.73 → 144.86 vs 159.73).
    - Actual starters: Jayden Daniels (QB) 22.76 [QB], Zach Charbonnet (RB) 9.40 [RB], Rachaad White (RB) 6.20 [RB], CeeDee Lamb (WR) 20.20 [WR], Jameson Williams (WR) 9.00 [WR], Zay Flowers (WR) 11.40 [WR], Juwan Johnson (TE) 5.80 [TE], Ollie Gordon II (RB) 15.50 [FLEX], Stefon Diggs (WR) 20.30 [FLEX], Pat Freiermuth (TE) 12.50 [FLEX], Jordan Love (QB) 11.80 [SUPER_FLEX].
    - Modeled incoming: MarShawn Lloyd (RB) 6.90 [not in modeled lineup]; lowest eligible actual starter Juwan Johnson (TE) 5.80.
  - **Regular W11** · lineup points Δ **0** · H2H actual 1 / without 1 (145.78 vs 124.68 → 145.78 vs 124.68); Median actual 1 / without 1 (145.78 vs 143.56 → 145.78 vs 143.56).
    - Actual starters: Jayden Daniels (QB) 17.06 [QB], D'Andre Swift (RB) 11.90 [RB], Rachaad White (RB) 0.00 [RB], CeeDee Lamb (WR) 30.20 [WR], Jameson Williams (WR) 19.30 [WR], Zay Flowers (WR) 16.40 [WR], Juwan Johnson (TE) 0.00 [TE], Ollie Gordon II (RB) 8.70 [FLEX], Stefon Diggs (WR) 8.50 [FLEX], Pat Freiermuth (TE) 11.50 [FLEX], Cam Ward (QB) 22.22 [SUPER_FLEX].
    - Modeled incoming: MarShawn Lloyd (RB) 0.00 [not in modeled lineup]; lowest eligible actual starter Juwan Johnson (TE) 0.00.
  - **Regular W12** · lineup points Δ **0** · H2H actual 1 / without 1 (146.82 vs 145.9 → 146.82 vs 145.9); Median actual 0 / without 0 (146.82 vs 149.73 → 146.82 vs 149.73).
    - Actual starters: Jayden Daniels (QB) 8.10 [QB], Rachaad White (RB) 2.60 [RB], D'Andre Swift (RB) 29.20 [RB], CeeDee Lamb (WR) 20.40 [WR], Jameson Williams (WR) 14.00 [WR], Zay Flowers (WR) 22.00 [WR], Pat Freiermuth (TE) 1.60 [TE], Ollie Gordon II (RB) 18.30 [FLEX], Stefon Diggs (WR) 13.60 [FLEX], Kyle Pitts Sr. (TE) 6.40 [FLEX], Jordan Love (QB) 10.62 [SUPER_FLEX].
    - Modeled incoming: MarShawn Lloyd (RB) 2.60 [not in modeled lineup]; lowest eligible actual starter Pat Freiermuth (TE) 1.60.
  - **Regular W13** · lineup points Δ **0** · H2H actual 1 / without 1 (111.66 vs 71.56 → 111.66 vs 71.56); Median actual 0 / without 0 (111.66 vs 142.01 → 111.66 vs 142.01).
    - Actual starters: Jayden Daniels (QB) 0.40 [QB], Josh Jacobs (RB) 10.70 [RB], D'Andre Swift (RB) 3.50 [RB], CeeDee Lamb (WR) 20.90 [WR], Jameson Williams (WR) 3.40 [WR], Stefon Diggs (WR) 6.00 [WR], Pat Freiermuth (TE) 14.80 [TE], Eli Raridon (TE) 15.10 [FLEX], Chris Rodriguez Jr. (RB) 3.20 [FLEX], Kyle Pitts Sr. (TE) 8.90 [FLEX], Jordan Love (QB) 24.76 [SUPER_FLEX].
    - Modeled incoming: MarShawn Lloyd (RB) 0.00 [not in modeled lineup]; lowest eligible actual starter Jayden Daniels (QB) 0.40.
    - Availability snapshots: MarShawn Lloyd: Out.
  - **Regular W14** · lineup points Δ **0** · H2H actual 0 / without 0 (153.52 vs 178.46 → 153.52 vs 178.46); Median actual 0 / without 0 (153.52 vs 158.64 → 153.52 vs 158.64).
    - Actual starters: Cam Ward (QB) 21.54 [QB], Josh Jacobs (RB) 18.10 [RB], Chris Rodriguez Jr. (RB) 0.00 [RB], Zay Flowers (WR) 18.80 [WR], Jameson Williams (WR) 31.50 [WR], Stefon Diggs (WR) 8.80 [WR], Pat Freiermuth (TE) 11.20 [TE], Eli Raridon (TE) 0.00 [FLEX], Rashee Rice (WR) 5.50 [FLEX], Kyle Pitts Sr. (TE) 8.80 [FLEX], Jordan Love (QB) 29.28 [SUPER_FLEX].
    - Modeled incoming: MarShawn Lloyd (RB) 0.00 [not in modeled lineup]; lowest eligible actual starter Chris Rodriguez Jr. (RB) 0.00.
    - Availability snapshots: MarShawn Lloyd: Out.

### 2026-09-06 — Bye Week (B) vs Team 7 — Lineup points changed, but no game result flipped

- Trade: `1401331720761933824` · Team 7 acquired Travis Etienne Jr. from Bye Week for a 2027 1st.
- Standalone estimate: **0.0** over 28 covered games (gained 0, lost 0). Allocated wins: -0.5.
- Received: 2027 1st. Observed incoming: no incoming players.
  - **Regular W1** · lineup points Δ **-13.8** · H2H actual 0 / without 0 (111.6 vs 143.6 → 125.4 vs 143.6); Median actual 0 / without 0 (111.6 vs 161.21 → 125.4 vs 158.56).
    - Actual starters: C.J. Stroud (QB) 16.46 [QB], Bijan Robinson (RB) 31.30 [RB], Emanuel Wilson (RB) 0.30 [RB], Devaughn Vele (WR) 19.90 [WR], Jerry Jeudy (WR) 4.60 [WR], Kayshon Boutte (WR) 3.10 [WR], Brenton Strange (TE) 11.30 [TE], DeMario Douglas (WR) 7.00 [FLEX], Mason Taylor (TE) 2.80 [FLEX], Greg Dulcich (TE) 4.80 [FLEX], Daniel Jones (QB) 10.04 [SUPER_FLEX].
    - Modeled outgoing: Travis Etienne Jr. (RB) 14.80 [would start without trade] replaced by Seth McGowan (RB) 1.00.
  - **Regular W2** · lineup points Δ **-4.8** · H2H actual 0 / without 0 (83.02 vs 183.84 → 87.82 vs 183.84); Median actual 0 / without 0 (83.02 vs 147.24 → 87.82 vs 147.24).
    - Actual starters: C.J. Stroud (QB) 17.02 [QB], Bijan Robinson (RB) 11.10 [RB], Emanuel Wilson (RB) 9.20 [RB], Devaughn Vele (WR) 11.40 [WR], Jerry Jeudy (WR) 0.00 [WR], Kayshon Boutte (WR) 6.70 [WR], Brenton Strange (TE) 4.70 [TE], DeMario Douglas (WR) 1.90 [FLEX], Caleb Douglas (WR) 3.90 [FLEX], Greg Dulcich (TE) 4.70 [FLEX], Daniel Jones (QB) 12.40 [SUPER_FLEX].
    - Modeled outgoing: Travis Etienne Jr. (RB) 7.10 [would start without trade] replaced by Brenen Thompson (WR) 2.30.
  - **Regular W3** · lineup points Δ **-5.1** · H2H actual 0 / without 0 (93.78 vs 152.84 → 98.88 vs 152.84); Median actual 0 / without 0 (93.78 vs 152.45 → 98.88 vs 152.45).
    - Actual starters: C.J. Stroud (QB) 11.68 [QB], Bijan Robinson (RB) 35.30 [RB], Emanuel Wilson (RB) 1.40 [RB], Devaughn Vele (WR) 6.90 [WR], Jerry Jeudy (WR) 0.00 [WR], Kayshon Boutte (WR) 4.10 [WR], Brenton Strange (TE) 7.70 [TE], DeMario Douglas (WR) 4.80 [FLEX], Caleb Douglas (WR) 0.00 [FLEX], Greg Dulcich (TE) 13.00 [FLEX], Daniel Jones (QB) 8.90 [SUPER_FLEX].
    - Modeled outgoing: Travis Etienne Jr. (RB) 9.00 [would start without trade] replaced by TreVeyon Henderson (RB) 3.90.
  - **Regular W4** · lineup points Δ **0** · H2H actual 0 / without 0 (140.8 vs 151.4 → 140.8 vs 151.4); Median actual 0 / without 0 (140.8 vs 146.1 → 140.8 vs 146.1).
    - Actual starters: C.J. Stroud (QB) 23.08 [QB], Bijan Robinson (RB) 27.70 [RB], Emanuel Wilson (RB) 27.00 [RB], Devaughn Vele (WR) 17.40 [WR], Jerry Jeudy (WR) 6.60 [WR], Kayshon Boutte (WR) 6.60 [WR], Brenton Strange (TE) 20.00 [TE], DeMario Douglas (WR) 3.50 [FLEX], Caleb Douglas (WR) 0.00 [FLEX], Greg Dulcich (TE) 0.00 [FLEX], Daniel Jones (QB) 8.92 [SUPER_FLEX].
    - Modeled outgoing: Travis Etienne Jr. (RB) 0.00 [not in without-trade lineup].
  - **Regular W5** · lineup points Δ **0** · H2H actual 0 / without 0 (133.62 vs 175.64 → 133.62 vs 175.64); Median actual 0 / without 0 (133.62 vs 165.71 → 133.62 vs 165.71).
    - Actual starters: C.J. Stroud (QB) 20.94 [QB], Bijan Robinson (RB) 15.80 [RB], Emanuel Wilson (RB) 13.20 [RB], Devaughn Vele (WR) 6.60 [WR], Isaiah Williams (WR) 2.90 [WR], Kayshon Boutte (WR) 6.80 [WR], Brenton Strange (TE) 17.30 [TE], DeMario Douglas (WR) 22.50 [FLEX], TreVeyon Henderson (RB) 4.80 [FLEX], Greg Dulcich (TE) 11.70 [FLEX], Daniel Jones (QB) 11.08 [SUPER_FLEX].
    - Modeled outgoing: Travis Etienne Jr. (RB) 0.00 [not in without-trade lineup].
  - **Regular W6** · lineup points Δ **0** · H2H actual 0 / without 0 (107.24 vs 130.74 → 107.24 vs 130.74); Median actual 0 / without 0 (107.24 vs 136.14 → 107.24 vs 136.14).
    - Actual starters: C.J. Stroud (QB) 23.98 [QB], Bijan Robinson (RB) 7.30 [RB], Emanuel Wilson (RB) 5.20 [RB], Devaughn Vele (WR) 7.20 [WR], Isaiah Williams (WR) 0.40 [WR], Kayshon Boutte (WR) 3.60 [WR], Brenton Strange (TE) 11.90 [TE], DeMario Douglas (WR) 19.60 [FLEX], TreVeyon Henderson (RB) 3.00 [FLEX], Mason Taylor (TE) 9.30 [FLEX], Daniel Jones (QB) 15.76 [SUPER_FLEX].
    - Modeled outgoing: Travis Etienne Jr. (RB) 0.00 [not in without-trade lineup].
  - **Regular W7** · lineup points Δ **0** · H2H actual 0 / without 0 (131.54 vs 159.9 → 131.54 vs 159.9); Median actual 0 / without 0 (131.54 vs 164.07 → 131.54 vs 164.07).
    - Actual starters: C.J. Stroud (QB) 16.52 [QB], Bijan Robinson (RB) 17.20 [RB], Emanuel Wilson (RB) 18.50 [RB], Devaughn Vele (WR) 16.40 [WR], DeMario Douglas (WR) 5.30 [WR], Konata Mumpfield (WR) 2.50 [WR], Greg Dulcich (TE) 16.10 [TE], Jonnu Smith (TE) 2.40 [FLEX], TreVeyon Henderson (RB) 4.30 [FLEX], Mason Taylor (TE) 27.70 [FLEX], Daniel Jones (QB) 4.62 [SUPER_FLEX].
    - Modeled outgoing: Travis Etienne Jr. (RB) 0.00 [not in without-trade lineup].
  - **Regular W8** · lineup points Δ **0** · H2H actual 0 / without 0 (86.56 vs 91.56 → 86.56 vs 91.56); Median actual 0 / without 0 (86.56 vs 149.7 → 86.56 vs 149.7).
    - Actual starters: Daniel Jones (QB) 8.46 [QB], Bijan Robinson (RB) 7.60 [RB], Emanuel Wilson (RB) 0.00 [RB], Caleb Douglas (WR) 8.30 [WR], DeMario Douglas (WR) 16.60 [WR], Jerry Jeudy (WR) 0.00 [WR], Brenton Strange (TE) 8.50 [TE], Jonah Coleman (RB) 20.40 [FLEX], TreVeyon Henderson (RB) 0.00 [FLEX], Mason Taylor (TE) 6.40 [FLEX], Greg Dulcich (TE) 10.30 [SUPER_FLEX].
    - Modeled outgoing: Travis Etienne Jr. (RB) 0.00 [not in without-trade lineup].
  - **Regular W9** · lineup points Δ **0** · H2H actual 1 / without 1 (135.24 vs 96.78 → 135.24 vs 96.78); Median actual 1 / without 1 (135.24 vs 134.04 → 135.24 vs 134.04).
    - Actual starters: J.J. McCarthy (QB) 7.28 [QB], Bijan Robinson (RB) 26.70 [RB], Emanuel Wilson (RB) 0.00 [RB], Caleb Douglas (WR) 13.00 [WR], DeMario Douglas (WR) 15.20 [WR], Jerry Jeudy (WR) 5.70 [WR], Brenton Strange (TE) 5.20 [TE], Jonah Coleman (RB) 18.80 [FLEX], Greg Dulcich (TE) 4.40 [FLEX], Mason Taylor (TE) 2.60 [FLEX], C.J. Stroud (QB) 36.36 [SUPER_FLEX].
    - Modeled outgoing: Travis Etienne Jr. (RB) 0.00 [not in without-trade lineup].
  - **Regular W10** · lineup points Δ **0** · H2H actual 0 / without 0 (114.86 vs 191.48 → 114.86 vs 191.48); Median actual 0 / without 0 (114.86 vs 159.73 → 114.86 vs 159.73).
    - Actual starters: J.J. McCarthy (QB) 18.12 [QB], Bijan Robinson (RB) 17.70 [RB], Seth McGowan (RB) 13.70 [RB], Caleb Douglas (WR) 10.10 [WR], DeMario Douglas (WR) 1.40 [WR], Devaughn Vele (WR) 3.40 [WR], Brenton Strange (TE) 9.90 [TE], Konata Mumpfield (WR) 11.10 [FLEX], Greg Dulcich (TE) 0.00 [FLEX], Mason Taylor (TE) 8.00 [FLEX], C.J. Stroud (QB) 21.44 [SUPER_FLEX].
    - Modeled outgoing: Travis Etienne Jr. (RB) 6.40 [not in without-trade lineup].
  - **Regular W11** · lineup points Δ **-3.4** · H2H actual 0 / without 0 (124.68 vs 145.78 → 128.08 vs 145.78); Median actual 0 / without 0 (124.68 vs 143.56 → 128.08 vs 143.56).
    - Actual starters: J.J. McCarthy (QB) 14.22 [QB], Jonah Coleman (RB) 34.90 [RB], Seth McGowan (RB) 1.80 [RB], Caleb Douglas (WR) 5.00 [WR], Kayshon Boutte (WR) 12.00 [WR], Devaughn Vele (WR) 14.60 [WR], Brenton Strange (TE) 6.10 [TE], Emari Demercado (RB) 4.90 [FLEX], Greg Dulcich (TE) 4.20 [FLEX], Mason Taylor (TE) 5.50 [FLEX], C.J. Stroud (QB) 21.46 [SUPER_FLEX].
    - Modeled outgoing: Travis Etienne Jr. (RB) 7.60 [would start without trade] replaced by Greg Dulcich (TE) 4.20.
  - **Regular W12** · lineup points Δ **-4** · H2H actual 0 / without 0 (154.26 vs 203.54 → 158.26 vs 203.54); Median actual 1 / without 1 (154.26 vs 149.73 → 158.26 vs 149.73).
    - Actual starters: J.J. McCarthy (QB) 13.62 [QB], Jonah Coleman (RB) 15.20 [RB], Bijan Robinson (RB) 26.30 [RB], Caleb Douglas (WR) 7.90 [WR], Kayshon Boutte (WR) 0.00 [WR], Devaughn Vele (WR) 11.70 [WR], Brenton Strange (TE) 13.30 [TE], Konata Mumpfield (WR) 10.90 [FLEX], Greg Dulcich (TE) 21.30 [FLEX], Mason Taylor (TE) 9.50 [FLEX], C.J. Stroud (QB) 24.54 [SUPER_FLEX].
    - Modeled outgoing: Travis Etienne Jr. (RB) 11.90 [would start without trade] replaced by Caleb Douglas (WR) 7.90.
  - **Regular W13** · lineup points Δ **-7.1** · H2H actual 0 / without 0 (123.34 vs 160.4 → 130.44 vs 160.4); Median actual 0 / without 0 (123.34 vs 142.01 → 130.44 vs 143.02).
    - Actual starters: J.J. McCarthy (QB) 16.02 [QB], Jonah Coleman (RB) 16.30 [RB], Bijan Robinson (RB) 15.20 [RB], Caleb Douglas (WR) 11.00 [WR], DeMario Douglas (WR) 12.60 [WR], Devaughn Vele (WR) 12.00 [WR], Darnell Washington (TE) 6.90 [TE], Konata Mumpfield (WR) 6.30 [FLEX], Greg Dulcich (TE) 5.00 [FLEX], Jerry Jeudy (WR) 9.20 [FLEX], C.J. Stroud (QB) 12.82 [SUPER_FLEX].
    - Modeled outgoing: Travis Etienne Jr. (RB) 13.40 [would start without trade] replaced by Konata Mumpfield (WR) 6.30.
  - **Regular W14** · lineup points Δ **-6.8** · H2H actual 0 / without 0 (109.8 vs 151.98 → 116.6 vs 151.98); Median actual 0 / without 0 (109.8 vs 158.64 → 116.6 vs 158.64).
    - Actual starters: J.J. McCarthy (QB) 13.14 [QB], Jonah Coleman (RB) 10.90 [RB], Bijan Robinson (RB) 14.40 [RB], Caleb Douglas (WR) 12.40 [WR], DeMario Douglas (WR) 8.10 [WR], Devaughn Vele (WR) 6.10 [WR], Greg Dulcich (TE) 9.40 [TE], Konata Mumpfield (WR) 9.70 [FLEX], Mason Taylor (TE) 11.40 [FLEX], Brenton Strange (TE) 0.00 [FLEX], C.J. Stroud (QB) 14.26 [SUPER_FLEX].
    - Modeled outgoing: Travis Etienne Jr. (RB) 14.90 [would start without trade] replaced by DeMario Douglas (WR) 8.10.

### 2026-08-29 — Team 7 (A) vs Bye Week — Lineup points changed, but no game result flipped

- Trade: `1399154925442732032` · Bye Week acquired Kirk Cousins, Greg Dulcich and a 2027 2nd from Team 7 for Kaleb Johnson and Jaylin Noel.
- Standalone estimate: **0.0** over 8 covered games (gained 0, lost 0). Allocated wins: 0.
- Received: Kaleb Johnson, Jaylin Noel. Observed incoming: Kaleb Johnson 0 starts / 16 bench / 0 starter pts; Jaylin Noel 2 starts / 14 bench / 6.2 starter pts.
  - **Regular W1** · lineup points Δ **-0.9** · H2H actual 1 / without 1 (162.64 vs 86.24 → 163.54 vs 86.24); Median actual 1 / without 1 (162.64 vs 161.21 → 163.54 vs 161.66).
    - Actual starters: Baker Mayfield (QB) 11.64 [QB], Travis Etienne Jr. (RB) 14.80 [RB], Omarion Hampton (RB) 8.30 [RB], Jaxon Smith-Njigba (WR) 26.20 [WR], Garrett Wilson (WR) 13.90 [WR], Jalen Coker (WR) 33.80 [WR], Colston Loveland (TE) 0.00 [TE], Parker Washington (WR) 19.30 [FLEX], Luther Burden III (WR) 9.50 [FLEX], Bhayshul Tuten (RB) 9.80 [FLEX], Dak Prescott (QB) 15.40 [SUPER_FLEX].
    - Modeled incoming: Kaleb Johnson (RB) 0.00 [not in modeled lineup]; lowest eligible actual starter Colston Loveland (TE) 0.00; Jaylin Noel (WR) 7.30 [not in modeled lineup]; lowest eligible actual starter Colston Loveland (TE) 0.00.
    - Modeled outgoing: Kirk Cousins (QB) 15.80 [would start without trade] replaced by AJ Barner (TE) 4.30; Greg Dulcich (TE) 4.80 [would start without trade] replaced by AJ Barner (TE) 4.30.
  - **Regular W2** · lineup points Δ **-8.04** · H2H actual 1 / without 1 (164.64 vs 128.58 → 172.68 vs 128.58); Median actual 1 / without 1 (164.64 vs 147.24 → 172.68 vs 147.24).
    - Actual starters: Baker Mayfield (QB) 13.18 [QB], Ashton Jeanty (RB) 10.30 [RB], Omarion Hampton (RB) 17.50 [RB], Jaxon Smith-Njigba (WR) 42.50 [WR], Garrett Wilson (WR) 16.70 [WR], Jalen Coker (WR) 14.60 [WR], Colston Loveland (TE) 1.80 [TE], Luther Burden III (WR) 6.20 [FLEX], Travis Etienne Jr. (RB) 7.10 [FLEX], Jadarian Price (RB) 5.00 [FLEX], Dak Prescott (QB) 29.76 [SUPER_FLEX].
    - Modeled incoming: Kaleb Johnson (RB) 3.20 [not in modeled lineup]; lowest eligible actual starter Colston Loveland (TE) 1.80; Jaylin Noel (WR) 5.40 [not in modeled lineup]; lowest eligible actual starter Colston Loveland (TE) 1.80.
    - Modeled outgoing: Kirk Cousins (QB) 21.22 [would start without trade] replaced by Baker Mayfield (QB) 13.18; Greg Dulcich (TE) 4.70 [not in without-trade lineup] replaced by Baker Mayfield (QB) 13.18.
  - **Regular W3** · lineup points Δ **-7.88** · H2H actual 1 / without 1 (167.48 vs 133.64 → 175.36 vs 133.64); Median actual 1 / without 1 (167.48 vs 152.45 → 175.36 vs 152.45).
    - Actual starters: Baker Mayfield (QB) 12.28 [QB], Ashton Jeanty (RB) 12.30 [RB], Omarion Hampton (RB) 5.60 [RB], Jaxon Smith-Njigba (WR) 35.36 [WR], Garrett Wilson (WR) 26.70 [WR], Jalen Coker (WR) 3.80 [WR], Colston Loveland (TE) 9.10 [TE], Parker Washington (WR) 13.00 [FLEX], Michael Wilson (WR) 25.90 [FLEX], Jaylin Noel (WR) 4.50 [FLEX], Dak Prescott (QB) 18.94 [SUPER_FLEX].
    - Modeled incoming: Kaleb Johnson (RB) 2.60 [not in modeled lineup]; lowest eligible actual starter Jalen Coker (WR) 3.80; Jaylin Noel (WR) 4.50 [actual starter] [not in modeled lineup].
    - Modeled outgoing: Kirk Cousins (QB) 22.22 [would start without trade] replaced by Ashton Jeanty (RB) 12.30; Greg Dulcich (TE) 13.00 [would start without trade] replaced by Ashton Jeanty (RB) 12.30.
  - **Regular W4** · lineup points Δ **-5** · H2H actual 0 / without 0 (123.42 vs 138.48 → 128.42 vs 138.48); Median actual 0 / without 0 (123.42 vs 146.1 → 128.42 vs 144.94).
    - Actual starters: Dak Prescott (QB) 18.10 [QB], Ashton Jeanty (RB) 18.60 [RB], Bhayshul Tuten (RB) 11.10 [RB], Jaxon Smith-Njigba (WR) 12.60 [WR], Garrett Wilson (WR) 5.70 [WR], Parker Washington (WR) 2.00 [WR], Colston Loveland (TE) 14.70 [TE], Jalen Coker (WR) 0.00 [FLEX], Michael Wilson (WR) 16.50 [FLEX], Luther Burden III (WR) 11.40 [FLEX], Michael Penix Jr. (QB) 12.72 [SUPER_FLEX].
    - Modeled incoming: Kaleb Johnson (RB) 2.20 [not in modeled lineup]; lowest eligible actual starter Jalen Coker (WR) 0.00; Jaylin Noel (WR) 11.90 [modeled FLEX] displaced Kirk Cousins (QB) 23.60 + Luther Burden III (WR) 11.40; lowest eligible actual starter Jalen Coker (WR) 0.00.
    - Modeled outgoing: Kirk Cousins (QB) 23.60 [would start without trade] replaced by Jaylin Noel (WR) 11.90; Greg Dulcich (TE) 0.00 [not in without-trade lineup] replaced by Jaylin Noel (WR) 11.90.

### 2026-08-29 — Bye Week (B) vs Team 7 — Lineup points changed, but no game result flipped

- Trade: `1399154925442732032` · Bye Week acquired Kirk Cousins, Greg Dulcich and a 2027 2nd from Team 7 for Kaleb Johnson and Jaylin Noel.
- Standalone estimate: **0.0** over 8 covered games (gained 0, lost 0). Allocated wins: 0.16666666666666669.
- Received: Kirk Cousins, Greg Dulcich, 2027 2nd. Observed incoming: Kirk Cousins 0 starts / 4 bench / 0 starter pts; Greg Dulcich 15 starts / 1 bench / 113.7 starter pts.
  - **Regular W1** · lineup points Δ **3.26** · H2H actual 0 / without 0 (111.6 vs 143.6 → 108.34 vs 143.6); Median actual 0 / without 0 (111.6 vs 161.21 → 108.34 vs 161.66).
    - Actual starters: C.J. Stroud (QB) 16.46 [QB], Bijan Robinson (RB) 31.30 [RB], Emanuel Wilson (RB) 0.30 [RB], Devaughn Vele (WR) 19.90 [WR], Jerry Jeudy (WR) 4.60 [WR], Kayshon Boutte (WR) 3.10 [WR], Brenton Strange (TE) 11.30 [TE], DeMario Douglas (WR) 7.00 [FLEX], Mason Taylor (TE) 2.80 [FLEX], Greg Dulcich (TE) 4.80 [FLEX], Daniel Jones (QB) 10.04 [SUPER_FLEX].
    - Modeled incoming: Kirk Cousins (QB) 15.80 [modeled SUPER_FLEX] displaced Jaylin Noel (WR) 7.30 + Daniel Jones (QB) 10.04; lowest eligible actual starter Emanuel Wilson (RB) 0.30; Greg Dulcich (TE) 4.80 [actual starter] [modeled FLEX] displaced Jaylin Noel (WR) 7.30 + Daniel Jones (QB) 10.04.
    - Modeled outgoing: Kaleb Johnson (RB) 0.00 [not in without-trade lineup] replaced by Greg Dulcich (TE) 4.80; Jaylin Noel (WR) 7.30 [would start without trade] replaced by Greg Dulcich (TE) 4.80.
  - **Regular W2** · lineup points Δ **7.22** · H2H actual 0 / without 0 (83.02 vs 183.84 → 75.8 vs 183.84); Median actual 0 / without 0 (83.02 vs 147.24 → 75.8 vs 147.24).
    - Actual starters: C.J. Stroud (QB) 17.02 [QB], Bijan Robinson (RB) 11.10 [RB], Emanuel Wilson (RB) 9.20 [RB], Devaughn Vele (WR) 11.40 [WR], Jerry Jeudy (WR) 0.00 [WR], Kayshon Boutte (WR) 6.70 [WR], Brenton Strange (TE) 4.70 [TE], DeMario Douglas (WR) 1.90 [FLEX], Caleb Douglas (WR) 3.90 [FLEX], Greg Dulcich (TE) 4.70 [FLEX], Daniel Jones (QB) 12.40 [SUPER_FLEX].
    - Modeled incoming: Kirk Cousins (QB) 21.22 [modeled QB] displaced Jaylin Noel (WR) 5.40 + Kaleb Johnson (RB) 3.20 + Daniel Jones (QB) 12.40; lowest eligible actual starter Jerry Jeudy (WR) 0.00; Greg Dulcich (TE) 4.70 [actual starter] [modeled TE] displaced Jaylin Noel (WR) 5.40 + Kaleb Johnson (RB) 3.20 + Daniel Jones (QB) 12.40.
    - Modeled outgoing: Kaleb Johnson (RB) 3.20 [would start without trade] replaced by Kirk Cousins (QB) 21.22; Jaylin Noel (WR) 5.40 [would start without trade] replaced by Kirk Cousins (QB) 21.22.
  - **Regular W3** · lineup points Δ **21.82** · H2H actual 0 / without 0 (93.78 vs 152.84 → 71.96 vs 152.84); Median actual 0 / without 0 (93.78 vs 152.45 → 71.96 vs 152.45).
    - Actual starters: C.J. Stroud (QB) 11.68 [QB], Bijan Robinson (RB) 35.30 [RB], Emanuel Wilson (RB) 1.40 [RB], Devaughn Vele (WR) 6.90 [WR], Jerry Jeudy (WR) 0.00 [WR], Kayshon Boutte (WR) 4.10 [WR], Brenton Strange (TE) 7.70 [TE], DeMario Douglas (WR) 4.80 [FLEX], Caleb Douglas (WR) 0.00 [FLEX], Greg Dulcich (TE) 13.00 [FLEX], Daniel Jones (QB) 8.90 [SUPER_FLEX].
    - Modeled incoming: Kirk Cousins (QB) 22.22 [modeled QB] displaced Jaylin Noel (WR) 4.50 + Daniel Jones (QB) 8.90; lowest eligible actual starter Caleb Douglas (WR) 0.00; Greg Dulcich (TE) 13.00 [actual starter] [modeled TE] displaced Jaylin Noel (WR) 4.50 + Daniel Jones (QB) 8.90.
    - Modeled outgoing: Kaleb Johnson (RB) 2.60 [not in without-trade lineup] replaced by Kirk Cousins (QB) 22.22; Jaylin Noel (WR) 4.50 [would start without trade] replaced by Kirk Cousins (QB) 22.22.
  - **Regular W4** · lineup points Δ **7.58** · H2H actual 0 / without 0 (140.8 vs 151.4 → 133.22 vs 151.4); Median actual 0 / without 0 (140.8 vs 146.1 → 133.22 vs 144.94).
    - Actual starters: C.J. Stroud (QB) 23.08 [QB], Bijan Robinson (RB) 27.70 [RB], Emanuel Wilson (RB) 27.00 [RB], Devaughn Vele (WR) 17.40 [WR], Jerry Jeudy (WR) 6.60 [WR], Kayshon Boutte (WR) 6.60 [WR], Brenton Strange (TE) 20.00 [TE], DeMario Douglas (WR) 3.50 [FLEX], Caleb Douglas (WR) 0.00 [FLEX], Greg Dulcich (TE) 0.00 [FLEX], Daniel Jones (QB) 8.92 [SUPER_FLEX].
    - Modeled incoming: Kirk Cousins (QB) 23.60 [modeled QB] displaced Jaylin Noel (WR) 11.90 + Daniel Jones (QB) 8.92; lowest eligible actual starter Caleb Douglas (WR) 0.00; Greg Dulcich (TE) 0.00 [actual starter] [not in modeled lineup].
    - Modeled outgoing: Kaleb Johnson (RB) 2.20 [not in without-trade lineup] replaced by Kirk Cousins (QB) 23.60; Jaylin Noel (WR) 11.90 [would start without trade] replaced by Kirk Cousins (QB) 23.60.

### 2026-08-03 — Skat Pack (A) vs Bye Week — Lineup points changed, but no game result flipped

- Trade: `1389862669355347968` · Bye Week acquired Tory Horton from Skat Pack for Cyrus Allen.
- Standalone estimate: **0.0** over 29 covered games (gained 0, lost 0). Allocated wins: 0.11944444444444455.
- Received: Cyrus Allen. Observed incoming: Cyrus Allen 0 starts / 16 bench / 0 starter pts.
  - **Regular W1** · lineup points Δ **0** · H2H actual 1 / without 1 (205.82 vs 198.06 → 205.82 vs 198.06); Median actual 1 / without 1 (205.82 vs 161.21 → 205.82 vs 161.21).
    - Actual starters: Justin Herbert (QB) 14.26 [QB], Jonathan Taylor (RB) 25.10 [RB], Cam Skattebo (RB) 14.10 [RB], Ja'Marr Chase (WR) 3.20 [WR], Rashee Rice (WR) 9.90 [WR], Nico Collins (WR) 21.20 [WR], Trey McBride (TE) 29.00 [TE], Christian Watson (WR) 32.70 [FLEX], Chris Olave (WR) 28.20 [FLEX], Jeremiyah Love (RB) 13.00 [FLEX], Joe Burrow (QB) 15.16 [SUPER_FLEX].
    - Modeled incoming: Cyrus Allen (WR) 0.00 [not in modeled lineup]; lowest eligible actual starter Ja'Marr Chase (WR) 3.20.
    - Modeled outgoing: Tory Horton (WR) 0.00 [not in without-trade lineup].
  - **Regular W2** · lineup points Δ **0** · H2H actual 1 / without 1 (172.66 vs 144.76 → 172.66 vs 144.76); Median actual 1 / without 1 (172.66 vs 147.24 → 172.66 vs 147.24).
    - Actual starters: Justin Herbert (QB) 9.88 [QB], Jonathan Taylor (RB) 29.20 [RB], Cam Skattebo (RB) 9.50 [RB], Ja'Marr Chase (WR) 26.50 [WR], Rashee Rice (WR) 12.30 [WR], Christian Watson (WR) 14.10 [WR], Trey McBride (TE) 22.10 [TE], Dallas Goedert (TE) 1.90 [FLEX], Chris Olave (WR) 22.60 [FLEX], Mike Evans (WR) 8.40 [FLEX], Joe Burrow (QB) 16.18 [SUPER_FLEX].
    - Modeled incoming: Cyrus Allen (WR) 0.00 [not in modeled lineup]; lowest eligible actual starter Dallas Goedert (TE) 1.90.
    - Modeled outgoing: Tory Horton (WR) 0.00 [not in without-trade lineup].
  - **Regular W3** · lineup points Δ **0** · H2H actual 1 / without 1 (196.72 vs 107.4 → 196.72 vs 107.4); Median actual 1 / without 1 (196.72 vs 152.45 → 196.72 vs 152.45).
    - Actual starters: Justin Herbert (QB) 13.74 [QB], Jonathan Taylor (RB) 9.20 [RB], Cam Skattebo (RB) 13.00 [RB], Ja'Marr Chase (WR) 24.80 [WR], Rashee Rice (WR) 15.80 [WR], Christian Watson (WR) 22.60 [WR], Trey McBride (TE) 21.00 [TE], Jeremiyah Love (RB) 21.90 [FLEX], Chris Olave (WR) 19.70 [FLEX], Mike Evans (WR) 12.40 [FLEX], Joe Burrow (QB) 22.58 [SUPER_FLEX].
    - Modeled incoming: Cyrus Allen (WR) 0.00 [not in modeled lineup]; lowest eligible actual starter Jonathan Taylor (RB) 9.20.
    - Modeled outgoing: Tory Horton (WR) 7.80 [not in without-trade lineup].
  - **Regular W4** · lineup points Δ **0** · H2H actual 1 / without 1 (151.4 vs 140.8 → 151.4 vs 137.4); Median actual 1 / without 1 (151.4 vs 146.1 → 151.4 vs 144.94).
    - Actual starters: Kyler Murray (QB) 11.48 [QB], Jonathan Taylor (RB) 22.70 [RB], Jeremiyah Love (RB) 6.50 [RB], Ja'Marr Chase (WR) 5.70 [WR], Nico Collins (WR) 30.80 [WR], Christian Watson (WR) 7.70 [WR], Trey McBride (TE) 13.60 [TE], Cam Skattebo (RB) 7.60 [FLEX], Rashee Rice (WR) 0.00 [FLEX], Chris Olave (WR) 19.60 [FLEX], Joe Burrow (QB) 25.72 [SUPER_FLEX].
    - Modeled incoming: Cyrus Allen (WR) 0.00 [not in modeled lineup]; lowest eligible actual starter Rashee Rice (WR) 0.00.
    - Modeled outgoing: Tory Horton (WR) 7.60 [not in without-trade lineup].
  - **Regular W5** · lineup points Δ **0** · H2H actual 1 / without 1 (193.46 vs 161.96 → 193.46 vs 161.96); Median actual 1 / without 1 (193.46 vs 165.71 → 193.46 vs 165.71).
    - Actual starters: Kyler Murray (QB) 18.26 [QB], Jonathan Taylor (RB) 11.20 [RB], Jeremiyah Love (RB) 2.20 [RB], Ja'Marr Chase (WR) 19.70 [WR], Nico Collins (WR) 10.60 [WR], Christian Watson (WR) 32.30 [WR], Trey McBride (TE) 26.10 [TE], Mike Evans (WR) 26.30 [FLEX], Denzel Boston (WR) 13.60 [FLEX], Chris Olave (WR) 8.60 [FLEX], Joe Burrow (QB) 24.60 [SUPER_FLEX].
    - Modeled incoming: Cyrus Allen (WR) 0.00 [not in modeled lineup]; lowest eligible actual starter Jeremiyah Love (RB) 2.20.
    - Modeled outgoing: Tory Horton (WR) 0.00 [not in without-trade lineup].
  - **Regular W6** · lineup points Δ **0** · H2H actual 0 / without 0 (120.72 vs 146.34 → 120.72 vs 146.34); Median actual 0 / without 0 (120.72 vs 136.14 → 120.72 vs 136.14).
    - Actual starters: Justin Herbert (QB) 9.76 [QB], Jonathan Taylor (RB) 21.10 [RB], Cam Skattebo (RB) 0.00 [RB], Denzel Boston (WR) 2.50 [WR], Nico Collins (WR) 10.90 [WR], Christian Watson (WR) 9.40 [WR], Trey McBride (TE) 15.80 [TE], Mike Evans (WR) 12.40 [FLEX], Dallas Goedert (TE) 15.10 [FLEX], Chris Olave (WR) 14.30 [FLEX], Deshaun Watson (QB) 9.46 [SUPER_FLEX].
    - Modeled incoming: Cyrus Allen (WR) 4.70 [not in modeled lineup]; lowest eligible actual starter Cam Skattebo (RB) 0.00.
    - Modeled outgoing: Tory Horton (WR) 2.30 [not in without-trade lineup].
  - **Regular W7** · lineup points Δ **0** · H2H actual 0 / without 0 (173.08 vs 179.3 → 173.08 vs 179.3); Median actual 1 / without 1 (173.08 vs 164.07 → 173.08 vs 164.07).
    - Actual starters: Joe Burrow (QB) 28.88 [QB], Jonathan Taylor (RB) 19.00 [RB], Cam Skattebo (RB) 19.10 [RB], Ja'Marr Chase (WR) 17.20 [WR], Nico Collins (WR) 2.60 [WR], Christian Watson (WR) 10.70 [WR], Trey McBride (TE) 32.10 [TE], Denzel Boston (WR) 5.70 [FLEX], Dallas Goedert (TE) 12.30 [FLEX], Chris Olave (WR) 11.60 [FLEX], Kyler Murray (QB) 13.90 [SUPER_FLEX].
    - Modeled incoming: Cyrus Allen (WR) 2.80 [not in modeled lineup]; lowest eligible actual starter Nico Collins (WR) 2.60.
    - Modeled outgoing: Tory Horton (WR) 0.00 [not in without-trade lineup].
  - **Regular W8** · lineup points Δ **0** · H2H actual 1 / without 1 (183.68 vs 157.42 → 183.68 vs 157.42); Median actual 1 / without 1 (183.68 vs 149.7 → 183.68 vs 149.7).
    - Actual starters: Joe Burrow (QB) 42.48 [QB], Jonathan Taylor (RB) 6.70 [RB], Jordan Mason (RB) 2.00 [RB], Ja'Marr Chase (WR) 31.10 [WR], Rashee Rice (WR) 18.30 [WR], Christian Watson (WR) 17.30 [WR], Trey McBride (TE) 23.70 [TE], Denzel Boston (WR) 9.70 [FLEX], Dallas Goedert (TE) 9.20 [FLEX], Jeremiyah Love (RB) 2.30 [FLEX], Kyler Murray (QB) 20.90 [SUPER_FLEX].
    - Modeled incoming: Cyrus Allen (WR) 4.00 [not in modeled lineup]; lowest eligible actual starter Jordan Mason (RB) 2.00.
    - Modeled outgoing: Tory Horton (WR) 7.60 [not in without-trade lineup].
  - **Regular W9** · lineup points Δ **0** · H2H actual 1 / without 1 (184.48 vs 145.94 → 184.48 vs 145.94); Median actual 1 / without 1 (184.48 vs 134.04 → 184.48 vs 134.04).
    - Actual starters: Joe Burrow (QB) 29.54 [QB], Jonathan Taylor (RB) 9.40 [RB], Kenny Gainwell (RB) 10.60 [RB], Ja'Marr Chase (WR) 31.50 [WR], Rashee Rice (WR) 9.90 [WR], Christian Watson (WR) 30.10 [WR], Trey McBride (TE) 15.90 [TE], Rome Odunze (WR) 16.00 [FLEX], Nico Collins (WR) 15.50 [FLEX], Chris Olave (WR) 16.80 [FLEX], Carson Wentz (QB) -0.76 [SUPER_FLEX].
    - Modeled incoming: Cyrus Allen (WR) 0.00 [not in modeled lineup]; lowest eligible actual starter Carson Wentz (QB) -0.76.
    - Modeled outgoing: Tory Horton (WR) 4.20 [not in without-trade lineup].
  - **Regular W10** · lineup points Δ **6.4** · H2H actual 1 / without 1 (193.14 vs 179.6 → 186.74 vs 179.6); Median actual 1 / without 1 (193.14 vs 159.73 → 186.74 vs 159.73).
    - Actual starters: Joe Burrow (QB) 33.16 [QB], Jonathan Taylor (RB) 12.30 [RB], Cam Skattebo (RB) 27.20 [RB], Ja'Marr Chase (WR) 34.10 [WR], Rashee Rice (WR) 13.20 [WR], Christian Watson (WR) 6.70 [WR], Trey McBride (TE) 11.20 [TE], Corey Kiner (RB) 2.50 [FLEX], Nico Collins (WR) 24.40 [FLEX], Chris Olave (WR) 6.00 [FLEX], Deshaun Watson (QB) 22.38 [SUPER_FLEX].
    - Modeled incoming: Cyrus Allen (WR) 12.40 [modeled FLEX] displaced Chris Olave (WR) 6.00; lowest eligible actual starter Corey Kiner (RB) 2.50.
    - Modeled outgoing: Tory Horton (WR) 0.00 [not in without-trade lineup] replaced by Cyrus Allen (WR) 12.40.
  - **Regular W11** · lineup points Δ **0** · H2H actual 1 / without 1 (141.34 vs 118.64 → 141.34 vs 118.64); Median actual 0 / without 0 (141.34 vs 143.56 → 141.34 vs 143.56).
    - Actual starters: Joe Burrow (QB) 19.90 [QB], Jonathan Taylor (RB) 6.70 [RB], Cam Skattebo (RB) 5.80 [RB], Ja'Marr Chase (WR) 8.10 [WR], Rashee Rice (WR) 11.30 [WR], Rome Odunze (WR) 8.50 [WR], Trey McBride (TE) 19.30 [TE], Dallas Goedert (TE) 5.30 [FLEX], Nico Collins (WR) 14.80 [FLEX], Chris Olave (WR) 19.20 [FLEX], Justin Herbert (QB) 22.44 [SUPER_FLEX].
    - Modeled incoming: Cyrus Allen (WR) 6.10 [not in modeled lineup]; lowest eligible actual starter Dallas Goedert (TE) 5.30.
    - Modeled outgoing: Tory Horton (WR) 0.00 [not in without-trade lineup].
  - **Regular W12** · lineup points Δ **0** · H2H actual 0 / without 0 (149.24 vs 150.22 → 149.24 vs 150.22); Median actual 0 / without 0 (149.24 vs 149.73 → 149.24 vs 149.73).
    - Actual starters: Joe Burrow (QB) 19.14 [QB], Jonathan Taylor (RB) 32.90 [RB], Cam Skattebo (RB) 7.30 [RB], Ja'Marr Chase (WR) 2.50 [WR], Rashee Rice (WR) 3.90 [WR], Mike Evans (WR) 5.90 [WR], Trey McBride (TE) 21.70 [TE], Dallas Goedert (TE) 2.40 [FLEX], Nico Collins (WR) 16.20 [FLEX], Chris Olave (WR) 19.90 [FLEX], Deshaun Watson (QB) 17.40 [SUPER_FLEX].
    - Modeled incoming: Cyrus Allen (WR) 2.90 [not in modeled lineup]; lowest eligible actual starter Dallas Goedert (TE) 2.40.
    - Modeled outgoing: Tory Horton (WR) 0.00 [not in without-trade lineup].
  - **Regular W13** · lineup points Δ **0** · H2H actual 1 / without 1 (160.4 vs 123.34 → 160.4 vs 123.34); Median actual 1 / without 1 (160.4 vs 142.01 → 160.4 vs 142.01).
    - Actual starters: Joe Burrow (QB) 11.24 [QB], Zach Charbonnet (RB) 26.50 [RB], Ollie Gordon II (RB) 5.60 [RB], Ja'Marr Chase (WR) 29.20 [WR], Rome Odunze (WR) 29.90 [WR], Mike Evans (WR) 9.40 [WR], Trey McBride (TE) 14.90 [TE], Christian Watson (WR) 20.30 [FLEX], Nico Collins (WR) 4.50 [FLEX], Chris Olave (WR) 1.90 [FLEX], Justin Herbert (QB) 6.96 [SUPER_FLEX].
    - Modeled incoming: Cyrus Allen (WR) 3.50 [not in modeled lineup]; lowest eligible actual starter Chris Olave (WR) 1.90.
    - Modeled outgoing: Tory Horton (WR) 0.00 [not in without-trade lineup].
  - **Regular W14** · lineup points Δ **0** · H2H actual 0 / without 0 (181.86 vs 189.14 → 181.86 vs 189.14); Median actual 1 / without 1 (181.86 vs 158.64 → 181.86 vs 158.64).
    - Actual starters: Joe Burrow (QB) 14.68 [QB], Zach Charbonnet (RB) 16.90 [RB], Jonathan Taylor (RB) 23.50 [RB], Ja'Marr Chase (WR) 15.00 [WR], Rome Odunze (WR) 10.30 [WR], Mike Evans (WR) 2.80 [WR], David Njoku (TE) 5.40 [TE], Christian Watson (WR) 16.80 [FLEX], Nico Collins (WR) 15.30 [FLEX], Chris Olave (WR) 27.60 [FLEX], Justin Herbert (QB) 33.58 [SUPER_FLEX].
    - Modeled incoming: Cyrus Allen (WR) 10.80 [not in modeled lineup]; lowest eligible actual starter Mike Evans (WR) 2.80.
    - Modeled outgoing: Tory Horton (WR) 0.00 [not in without-trade lineup].
  - **Playoff W16** · lineup points Δ **0** · H2H actual 0 / without 0 (129.36 vs 170.38 → 129.36 vs 170.38).
    - Actual starters: Joe Burrow (QB) 21.48 [QB], Cam Skattebo (RB) 4.30 [RB], Jonathan Taylor (RB) 13.50 [RB], Ja'Marr Chase (WR) 14.00 [WR], Rome Odunze (WR) 9.60 [WR], Ted Hurst III (WR) 10.10 [WR], Trey McBride (TE) 5.20 [TE], Christian Watson (WR) 10.06 [FLEX], Nico Collins (WR) 4.30 [FLEX], Chris Olave (WR) 16.90 [FLEX], Justin Herbert (QB) 19.92 [SUPER_FLEX].
    - Modeled incoming: Cyrus Allen (WR) 3.00 [not in modeled lineup]; lowest eligible actual starter Cam Skattebo (RB) 4.30.
    - Modeled outgoing: Tory Horton (WR) 0.00 [not in without-trade lineup].

### 2026-08-03 — Bye Week (B) vs Skat Pack — Lineup points changed, but no game result flipped

- Trade: `1389862669355347968` · Bye Week acquired Tory Horton from Skat Pack for Cyrus Allen.
- Standalone estimate: **0.0** over 28 covered games (gained 0, lost 0). Allocated wins: 0.
- Received: Tory Horton. Observed incoming: Tory Horton 0 starts / 16 bench / 0 starter pts.
  - **Regular W1** · lineup points Δ **0** · H2H actual 0 / without 0 (111.6 vs 143.6 → 111.6 vs 143.6); Median actual 0 / without 0 (111.6 vs 161.21 → 111.6 vs 161.21).
    - Actual starters: C.J. Stroud (QB) 16.46 [QB], Bijan Robinson (RB) 31.30 [RB], Emanuel Wilson (RB) 0.30 [RB], Devaughn Vele (WR) 19.90 [WR], Jerry Jeudy (WR) 4.60 [WR], Kayshon Boutte (WR) 3.10 [WR], Brenton Strange (TE) 11.30 [TE], DeMario Douglas (WR) 7.00 [FLEX], Mason Taylor (TE) 2.80 [FLEX], Greg Dulcich (TE) 4.80 [FLEX], Daniel Jones (QB) 10.04 [SUPER_FLEX].
    - Modeled incoming: Tory Horton (WR) 0.00 [not in modeled lineup]; lowest eligible actual starter Emanuel Wilson (RB) 0.30.
    - Modeled outgoing: Cyrus Allen (WR) 0.00 [not in without-trade lineup].
  - **Regular W2** · lineup points Δ **0** · H2H actual 0 / without 0 (83.02 vs 183.84 → 83.02 vs 183.84); Median actual 0 / without 0 (83.02 vs 147.24 → 83.02 vs 147.24).
    - Actual starters: C.J. Stroud (QB) 17.02 [QB], Bijan Robinson (RB) 11.10 [RB], Emanuel Wilson (RB) 9.20 [RB], Devaughn Vele (WR) 11.40 [WR], Jerry Jeudy (WR) 0.00 [WR], Kayshon Boutte (WR) 6.70 [WR], Brenton Strange (TE) 4.70 [TE], DeMario Douglas (WR) 1.90 [FLEX], Caleb Douglas (WR) 3.90 [FLEX], Greg Dulcich (TE) 4.70 [FLEX], Daniel Jones (QB) 12.40 [SUPER_FLEX].
    - Modeled incoming: Tory Horton (WR) 0.00 [not in modeled lineup]; lowest eligible actual starter Jerry Jeudy (WR) 0.00.
    - Modeled outgoing: Cyrus Allen (WR) 0.00 [not in without-trade lineup].
  - **Regular W3** · lineup points Δ **4.7** · H2H actual 0 / without 0 (93.78 vs 152.84 → 89.08 vs 152.84); Median actual 0 / without 0 (93.78 vs 152.45 → 89.08 vs 152.45).
    - Actual starters: C.J. Stroud (QB) 11.68 [QB], Bijan Robinson (RB) 35.30 [RB], Emanuel Wilson (RB) 1.40 [RB], Devaughn Vele (WR) 6.90 [WR], Jerry Jeudy (WR) 0.00 [WR], Kayshon Boutte (WR) 4.10 [WR], Brenton Strange (TE) 7.70 [TE], DeMario Douglas (WR) 4.80 [FLEX], Caleb Douglas (WR) 0.00 [FLEX], Greg Dulcich (TE) 13.00 [FLEX], Daniel Jones (QB) 8.90 [SUPER_FLEX].
    - Modeled incoming: Tory Horton (WR) 7.80 [modeled WR] displaced Isaiah Williams (WR) 3.10; lowest eligible actual starter Caleb Douglas (WR) 0.00.
    - Modeled outgoing: Cyrus Allen (WR) 0.00 [not in without-trade lineup] replaced by Tory Horton (WR) 7.80.
  - **Regular W4** · lineup points Δ **3.4** · H2H actual 0 / without 0 (140.8 vs 151.4 → 137.4 vs 151.4); Median actual 0 / without 0 (140.8 vs 146.1 → 137.4 vs 144.94).
    - Actual starters: C.J. Stroud (QB) 23.08 [QB], Bijan Robinson (RB) 27.70 [RB], Emanuel Wilson (RB) 27.00 [RB], Devaughn Vele (WR) 17.40 [WR], Jerry Jeudy (WR) 6.60 [WR], Kayshon Boutte (WR) 6.60 [WR], Brenton Strange (TE) 20.00 [TE], DeMario Douglas (WR) 3.50 [FLEX], Caleb Douglas (WR) 0.00 [FLEX], Greg Dulcich (TE) 0.00 [FLEX], Daniel Jones (QB) 8.92 [SUPER_FLEX].
    - Modeled incoming: Tory Horton (WR) 7.60 [modeled WR] displaced TreVeyon Henderson (RB) 4.20; lowest eligible actual starter Caleb Douglas (WR) 0.00.
    - Modeled outgoing: Cyrus Allen (WR) 0.00 [not in without-trade lineup] replaced by Tory Horton (WR) 7.60.
  - **Regular W5** · lineup points Δ **0** · H2H actual 0 / without 0 (133.62 vs 175.64 → 133.62 vs 175.64); Median actual 0 / without 0 (133.62 vs 165.71 → 133.62 vs 165.71).
    - Actual starters: C.J. Stroud (QB) 20.94 [QB], Bijan Robinson (RB) 15.80 [RB], Emanuel Wilson (RB) 13.20 [RB], Devaughn Vele (WR) 6.60 [WR], Isaiah Williams (WR) 2.90 [WR], Kayshon Boutte (WR) 6.80 [WR], Brenton Strange (TE) 17.30 [TE], DeMario Douglas (WR) 22.50 [FLEX], TreVeyon Henderson (RB) 4.80 [FLEX], Greg Dulcich (TE) 11.70 [FLEX], Daniel Jones (QB) 11.08 [SUPER_FLEX].
    - Modeled incoming: Tory Horton (WR) 0.00 [not in modeled lineup]; lowest eligible actual starter Isaiah Williams (WR) 2.90.
    - Modeled outgoing: Cyrus Allen (WR) 0.00 [not in without-trade lineup].
  - **Regular W6** · lineup points Δ **-1.1** · H2H actual 0 / without 0 (107.24 vs 130.74 → 108.34 vs 130.74); Median actual 0 / without 0 (107.24 vs 136.14 → 108.34 vs 136.14).
    - Actual starters: C.J. Stroud (QB) 23.98 [QB], Bijan Robinson (RB) 7.30 [RB], Emanuel Wilson (RB) 5.20 [RB], Devaughn Vele (WR) 7.20 [WR], Isaiah Williams (WR) 0.40 [WR], Kayshon Boutte (WR) 3.60 [WR], Brenton Strange (TE) 11.90 [TE], DeMario Douglas (WR) 19.60 [FLEX], TreVeyon Henderson (RB) 3.00 [FLEX], Mason Taylor (TE) 9.30 [FLEX], Daniel Jones (QB) 15.76 [SUPER_FLEX].
    - Modeled incoming: Tory Horton (WR) 2.30 [not in modeled lineup]; lowest eligible actual starter Isaiah Williams (WR) 0.40.
    - Modeled outgoing: Cyrus Allen (WR) 4.70 [would start without trade] replaced by Kayshon Boutte (WR) 3.60.
  - **Regular W7** · lineup points Δ **0** · H2H actual 0 / without 0 (131.54 vs 159.9 → 131.54 vs 159.9); Median actual 0 / without 0 (131.54 vs 164.07 → 131.54 vs 164.07).
    - Actual starters: C.J. Stroud (QB) 16.52 [QB], Bijan Robinson (RB) 17.20 [RB], Emanuel Wilson (RB) 18.50 [RB], Devaughn Vele (WR) 16.40 [WR], DeMario Douglas (WR) 5.30 [WR], Konata Mumpfield (WR) 2.50 [WR], Greg Dulcich (TE) 16.10 [TE], Jonnu Smith (TE) 2.40 [FLEX], TreVeyon Henderson (RB) 4.30 [FLEX], Mason Taylor (TE) 27.70 [FLEX], Daniel Jones (QB) 4.62 [SUPER_FLEX].
    - Modeled incoming: Tory Horton (WR) 0.00 [not in modeled lineup]; lowest eligible actual starter Jonnu Smith (TE) 2.40.
    - Modeled outgoing: Cyrus Allen (WR) 2.80 [not in without-trade lineup].
  - **Regular W8** · lineup points Δ **3.6** · H2H actual 0 / without 0 (86.56 vs 91.56 → 82.96 vs 91.56); Median actual 0 / without 0 (86.56 vs 149.7 → 82.96 vs 149.7).
    - Actual starters: Daniel Jones (QB) 8.46 [QB], Bijan Robinson (RB) 7.60 [RB], Emanuel Wilson (RB) 0.00 [RB], Caleb Douglas (WR) 8.30 [WR], DeMario Douglas (WR) 16.60 [WR], Jerry Jeudy (WR) 0.00 [WR], Brenton Strange (TE) 8.50 [TE], Jonah Coleman (RB) 20.40 [FLEX], TreVeyon Henderson (RB) 0.00 [FLEX], Mason Taylor (TE) 6.40 [FLEX], Greg Dulcich (TE) 10.30 [SUPER_FLEX].
    - Modeled incoming: Tory Horton (WR) 7.60 [modeled FLEX] displaced Cyrus Allen (WR) 4.00; lowest eligible actual starter Emanuel Wilson (RB) 0.00.
    - Modeled outgoing: Cyrus Allen (WR) 4.00 [would start without trade] replaced by Tory Horton (WR) 7.60.
  - **Regular W9** · lineup points Δ **0** · H2H actual 1 / without 1 (135.24 vs 96.78 → 135.24 vs 96.78); Median actual 1 / without 1 (135.24 vs 134.04 → 135.24 vs 134.04).
    - Actual starters: J.J. McCarthy (QB) 7.28 [QB], Bijan Robinson (RB) 26.70 [RB], Emanuel Wilson (RB) 0.00 [RB], Caleb Douglas (WR) 13.00 [WR], DeMario Douglas (WR) 15.20 [WR], Jerry Jeudy (WR) 5.70 [WR], Brenton Strange (TE) 5.20 [TE], Jonah Coleman (RB) 18.80 [FLEX], Greg Dulcich (TE) 4.40 [FLEX], Mason Taylor (TE) 2.60 [FLEX], C.J. Stroud (QB) 36.36 [SUPER_FLEX].
    - Modeled incoming: Tory Horton (WR) 4.20 [not in modeled lineup]; lowest eligible actual starter Emanuel Wilson (RB) 0.00.
    - Modeled outgoing: Cyrus Allen (WR) 0.00 [not in without-trade lineup].
  - **Regular W10** · lineup points Δ **-4.4** · H2H actual 0 / without 0 (114.86 vs 191.48 → 119.26 vs 191.48); Median actual 0 / without 0 (114.86 vs 159.73 → 119.26 vs 159.73).
    - Actual starters: J.J. McCarthy (QB) 18.12 [QB], Bijan Robinson (RB) 17.70 [RB], Seth McGowan (RB) 13.70 [RB], Caleb Douglas (WR) 10.10 [WR], DeMario Douglas (WR) 1.40 [WR], Devaughn Vele (WR) 3.40 [WR], Brenton Strange (TE) 9.90 [TE], Konata Mumpfield (WR) 11.10 [FLEX], Greg Dulcich (TE) 0.00 [FLEX], Mason Taylor (TE) 8.00 [FLEX], C.J. Stroud (QB) 21.44 [SUPER_FLEX].
    - Modeled incoming: Tory Horton (WR) 0.00 [not in modeled lineup]; lowest eligible actual starter Greg Dulcich (TE) 0.00.
    - Modeled outgoing: Cyrus Allen (WR) 12.40 [would start without trade] replaced by Mason Taylor (TE) 8.00.
  - **Regular W11** · lineup points Δ **-1.9** · H2H actual 0 / without 0 (124.68 vs 145.78 → 126.58 vs 145.78); Median actual 0 / without 0 (124.68 vs 143.56 → 126.58 vs 143.56).
    - Actual starters: J.J. McCarthy (QB) 14.22 [QB], Jonah Coleman (RB) 34.90 [RB], Seth McGowan (RB) 1.80 [RB], Caleb Douglas (WR) 5.00 [WR], Kayshon Boutte (WR) 12.00 [WR], Devaughn Vele (WR) 14.60 [WR], Brenton Strange (TE) 6.10 [TE], Emari Demercado (RB) 4.90 [FLEX], Greg Dulcich (TE) 4.20 [FLEX], Mason Taylor (TE) 5.50 [FLEX], C.J. Stroud (QB) 21.46 [SUPER_FLEX].
    - Modeled incoming: Tory Horton (WR) 0.00 [not in modeled lineup]; lowest eligible actual starter Seth McGowan (RB) 1.80.
    - Modeled outgoing: Cyrus Allen (WR) 6.10 [would start without trade] replaced by Greg Dulcich (TE) 4.20.
  - **Regular W12** · lineup points Δ **0** · H2H actual 0 / without 0 (154.26 vs 203.54 → 154.26 vs 203.54); Median actual 1 / without 1 (154.26 vs 149.73 → 154.26 vs 149.73).
    - Actual starters: J.J. McCarthy (QB) 13.62 [QB], Jonah Coleman (RB) 15.20 [RB], Bijan Robinson (RB) 26.30 [RB], Caleb Douglas (WR) 7.90 [WR], Kayshon Boutte (WR) 0.00 [WR], Devaughn Vele (WR) 11.70 [WR], Brenton Strange (TE) 13.30 [TE], Konata Mumpfield (WR) 10.90 [FLEX], Greg Dulcich (TE) 21.30 [FLEX], Mason Taylor (TE) 9.50 [FLEX], C.J. Stroud (QB) 24.54 [SUPER_FLEX].
    - Modeled incoming: Tory Horton (WR) 0.00 [not in modeled lineup]; lowest eligible actual starter Kayshon Boutte (WR) 0.00.
    - Modeled outgoing: Cyrus Allen (WR) 2.90 [not in without-trade lineup].
  - **Regular W13** · lineup points Δ **0** · H2H actual 0 / without 0 (123.34 vs 160.4 → 123.34 vs 160.4); Median actual 0 / without 0 (123.34 vs 142.01 → 123.34 vs 142.01).
    - Actual starters: J.J. McCarthy (QB) 16.02 [QB], Jonah Coleman (RB) 16.30 [RB], Bijan Robinson (RB) 15.20 [RB], Caleb Douglas (WR) 11.00 [WR], DeMario Douglas (WR) 12.60 [WR], Devaughn Vele (WR) 12.00 [WR], Darnell Washington (TE) 6.90 [TE], Konata Mumpfield (WR) 6.30 [FLEX], Greg Dulcich (TE) 5.00 [FLEX], Jerry Jeudy (WR) 9.20 [FLEX], C.J. Stroud (QB) 12.82 [SUPER_FLEX].
    - Modeled incoming: Tory Horton (WR) 0.00 [not in modeled lineup]; lowest eligible actual starter Greg Dulcich (TE) 5.00.
    - Modeled outgoing: Cyrus Allen (WR) 3.50 [not in without-trade lineup].
  - **Regular W14** · lineup points Δ **-2.7** · H2H actual 0 / without 0 (109.8 vs 151.98 → 112.5 vs 151.98); Median actual 0 / without 0 (109.8 vs 158.64 → 112.5 vs 158.64).
    - Actual starters: J.J. McCarthy (QB) 13.14 [QB], Jonah Coleman (RB) 10.90 [RB], Bijan Robinson (RB) 14.40 [RB], Caleb Douglas (WR) 12.40 [WR], DeMario Douglas (WR) 8.10 [WR], Devaughn Vele (WR) 6.10 [WR], Greg Dulcich (TE) 9.40 [TE], Konata Mumpfield (WR) 9.70 [FLEX], Mason Taylor (TE) 11.40 [FLEX], Brenton Strange (TE) 0.00 [FLEX], C.J. Stroud (QB) 14.26 [SUPER_FLEX].
    - Modeled incoming: Tory Horton (WR) 0.00 [not in modeled lineup]; lowest eligible actual starter Brenton Strange (TE) 0.00.
    - Modeled outgoing: Cyrus Allen (WR) 10.80 [would start without trade] replaced by DeMario Douglas (WR) 8.10.

### 2026-06-29 — Skat Pack (A) vs Allen’s Creamy Surprise — Lineup points changed, but no game result flipped

- Trade: `1376499959444049920` · Skat Pack acquired Rashee Rice from Allen’s Creamy Surprise for Jared Goff and Kaytron Allen.
- Standalone estimate: **0.0** over 24 covered games (gained 0, lost 0). Allocated wins: -0.13412698412698432.
- Received: Rashee Rice. Observed incoming: Rashee Rice 9 starts / 3 bench / 94.6 starter pts.
  - **Regular W1** · lineup points Δ **-2.18** · H2H actual 1 / without 1 (205.82 vs 198.06 → 208 vs 198.06); Median actual 1 / without 1 (205.82 vs 161.21 → 208 vs 161.21).
    - Actual starters: Justin Herbert (QB) 14.26 [QB], Jonathan Taylor (RB) 25.10 [RB], Cam Skattebo (RB) 14.10 [RB], Ja'Marr Chase (WR) 3.20 [WR], Rashee Rice (WR) 9.90 [WR], Nico Collins (WR) 21.20 [WR], Trey McBride (TE) 29.00 [TE], Christian Watson (WR) 32.70 [FLEX], Chris Olave (WR) 28.20 [FLEX], Jeremiyah Love (RB) 13.00 [FLEX], Joe Burrow (QB) 15.16 [SUPER_FLEX].
    - Modeled incoming: Rashee Rice (WR) 9.90 [actual starter] [not in modeled lineup].
    - Modeled outgoing: Jared Goff (QB) 16.44 [would start without trade] replaced by Justin Herbert (QB) 14.26; Kaytron Allen (RB) 1.60 [not in without-trade lineup] replaced by Justin Herbert (QB) 14.26.
  - **Regular W2** · lineup points Δ **-16** · H2H actual 1 / without 1 (172.66 vs 144.76 → 188.66 vs 144.76); Median actual 1 / without 1 (172.66 vs 147.24 → 188.66 vs 147.24).
    - Actual starters: Justin Herbert (QB) 9.88 [QB], Jonathan Taylor (RB) 29.20 [RB], Cam Skattebo (RB) 9.50 [RB], Ja'Marr Chase (WR) 26.50 [WR], Rashee Rice (WR) 12.30 [WR], Christian Watson (WR) 14.10 [WR], Trey McBride (TE) 22.10 [TE], Dallas Goedert (TE) 1.90 [FLEX], Chris Olave (WR) 22.60 [FLEX], Mike Evans (WR) 8.40 [FLEX], Joe Burrow (QB) 16.18 [SUPER_FLEX].
    - Modeled incoming: Rashee Rice (WR) 12.30 [actual starter] [modeled FLEX] displaced Jared Goff (QB) 29.78 + Mike Evans (WR) 8.40.
    - Modeled outgoing: Jared Goff (QB) 29.78 [would start without trade] replaced by Rashee Rice (WR) 12.30; Kaytron Allen (RB) 2.40 [not in without-trade lineup] replaced by Rashee Rice (WR) 12.30.
  - **Regular W3** · lineup points Δ **-1.02** · H2H actual 1 / without 1 (196.72 vs 107.4 → 197.74 vs 107.4); Median actual 1 / without 1 (196.72 vs 152.45 → 197.74 vs 155.3).
    - Actual starters: Justin Herbert (QB) 13.74 [QB], Jonathan Taylor (RB) 9.20 [RB], Cam Skattebo (RB) 13.00 [RB], Ja'Marr Chase (WR) 24.80 [WR], Rashee Rice (WR) 15.80 [WR], Christian Watson (WR) 22.60 [WR], Trey McBride (TE) 21.00 [TE], Jeremiyah Love (RB) 21.90 [FLEX], Chris Olave (WR) 19.70 [FLEX], Mike Evans (WR) 12.40 [FLEX], Joe Burrow (QB) 22.58 [SUPER_FLEX].
    - Modeled incoming: Rashee Rice (WR) 15.80 [actual starter] [modeled FLEX] displaced Darnell Washington (TE) 11.20 + Jared Goff (QB) 19.36.
    - Modeled outgoing: Jared Goff (QB) 19.36 [would start without trade] replaced by Rashee Rice (WR) 15.80; Kaytron Allen (RB) 0.00 [not in without-trade lineup] replaced by Rashee Rice (WR) 15.80.
  - **Regular W4** · lineup points Δ **-7.88** · H2H actual 1 / without 1 (151.4 vs 140.8 → 159.28 vs 140.8); Median actual 1 / without 1 (151.4 vs 146.1 → 159.28 vs 150.04).
    - Actual starters: Kyler Murray (QB) 11.48 [QB], Jonathan Taylor (RB) 22.70 [RB], Jeremiyah Love (RB) 6.50 [RB], Ja'Marr Chase (WR) 5.70 [WR], Nico Collins (WR) 30.80 [WR], Christian Watson (WR) 7.70 [WR], Trey McBride (TE) 13.60 [TE], Cam Skattebo (RB) 7.60 [FLEX], Rashee Rice (WR) 0.00 [FLEX], Chris Olave (WR) 19.60 [FLEX], Joe Burrow (QB) 25.72 [SUPER_FLEX].
    - Modeled incoming: Rashee Rice (WR) 0.00 [actual starter] [not in modeled lineup].
    - Modeled outgoing: Jared Goff (QB) 20.48 [would start without trade] replaced by Mike Evans (WR) 12.60; Kaytron Allen (RB) 0.10 [not in without-trade lineup] replaced by Mike Evans (WR) 12.60.
  - **Regular W5** · lineup points Δ **-10.68** · H2H actual 1 / without 1 (193.46 vs 161.96 → 204.14 vs 161.96); Median actual 1 / without 1 (193.46 vs 165.71 → 204.14 vs 165.71).
    - Actual starters: Kyler Murray (QB) 18.26 [QB], Jonathan Taylor (RB) 11.20 [RB], Jeremiyah Love (RB) 2.20 [RB], Ja'Marr Chase (WR) 19.70 [WR], Nico Collins (WR) 10.60 [WR], Christian Watson (WR) 32.30 [WR], Trey McBride (TE) 26.10 [TE], Mike Evans (WR) 26.30 [FLEX], Denzel Boston (WR) 13.60 [FLEX], Chris Olave (WR) 8.60 [FLEX], Joe Burrow (QB) 24.60 [SUPER_FLEX].
    - Modeled incoming: Rashee Rice (WR) 0.00 [not in modeled lineup]; lowest eligible actual starter Jeremiyah Love (RB) 2.20.
    - Modeled outgoing: Jared Goff (QB) 28.94 [would start without trade] replaced by Kyler Murray (QB) 18.26; Kaytron Allen (RB) 0.00 [not in without-trade lineup] replaced by Kyler Murray (QB) 18.26.
  - **Regular W6** · lineup points Δ **0** · H2H actual 0 / without 0 (120.72 vs 146.34 → 120.72 vs 146.34); Median actual 0 / without 0 (120.72 vs 136.14 → 120.72 vs 136.14).
    - Actual starters: Justin Herbert (QB) 9.76 [QB], Jonathan Taylor (RB) 21.10 [RB], Cam Skattebo (RB) 0.00 [RB], Denzel Boston (WR) 2.50 [WR], Nico Collins (WR) 10.90 [WR], Christian Watson (WR) 9.40 [WR], Trey McBride (TE) 15.80 [TE], Mike Evans (WR) 12.40 [FLEX], Dallas Goedert (TE) 15.10 [FLEX], Chris Olave (WR) 14.30 [FLEX], Deshaun Watson (QB) 9.46 [SUPER_FLEX].
    - Modeled incoming: Rashee Rice (WR) 0.00 [not in modeled lineup]; lowest eligible actual starter Cam Skattebo (RB) 0.00.
    - Modeled outgoing: Jared Goff (QB) 0.00 [not in without-trade lineup]; Kaytron Allen (RB) 0.00 [not in without-trade lineup].
    - Availability snapshots: Rashee Rice: Out/Questionable.
  - **Regular W7** · lineup points Δ **0** · H2H actual 0 / without 0 (173.08 vs 179.3 → 173.08 vs 179.3); Median actual 1 / without 1 (173.08 vs 164.07 → 173.08 vs 161.55).
    - Actual starters: Joe Burrow (QB) 28.88 [QB], Jonathan Taylor (RB) 19.00 [RB], Cam Skattebo (RB) 19.10 [RB], Ja'Marr Chase (WR) 17.20 [WR], Nico Collins (WR) 2.60 [WR], Christian Watson (WR) 10.70 [WR], Trey McBride (TE) 32.10 [TE], Denzel Boston (WR) 5.70 [FLEX], Dallas Goedert (TE) 12.30 [FLEX], Chris Olave (WR) 11.60 [FLEX], Kyler Murray (QB) 13.90 [SUPER_FLEX].
    - Modeled incoming: Rashee Rice (WR) 0.00 [not in modeled lineup]; lowest eligible actual starter Nico Collins (WR) 2.60.
    - Modeled outgoing: Jared Goff (QB) 18.02 [not in without-trade lineup]; Kaytron Allen (RB) 0.00 [not in without-trade lineup].
    - Availability snapshots: Rashee Rice: Questionable/Out.
  - **Regular W8** · lineup points Δ **9.1** · H2H actual 1 / without 1 (183.68 vs 157.42 → 174.58 vs 157.42); Median actual 1 / without 1 (183.68 vs 149.7 → 174.58 vs 153.83).
    - Actual starters: Joe Burrow (QB) 42.48 [QB], Jonathan Taylor (RB) 6.70 [RB], Jordan Mason (RB) 2.00 [RB], Ja'Marr Chase (WR) 31.10 [WR], Rashee Rice (WR) 18.30 [WR], Christian Watson (WR) 17.30 [WR], Trey McBride (TE) 23.70 [TE], Denzel Boston (WR) 9.70 [FLEX], Dallas Goedert (TE) 9.20 [FLEX], Jeremiyah Love (RB) 2.30 [FLEX], Kyler Murray (QB) 20.90 [SUPER_FLEX].
    - Modeled incoming: Rashee Rice (WR) 18.30 [actual starter] [modeled WR] displaced Dallas Goedert (TE) 9.20.
    - Modeled outgoing: Jared Goff (QB) 10.04 [not in without-trade lineup] replaced by Rashee Rice (WR) 18.30; Kaytron Allen (RB) 0.00 [not in without-trade lineup] replaced by Rashee Rice (WR) 18.30.
    - Availability snapshots: Rashee Rice: Questionable.
  - **Regular W9** · lineup points Δ **0** · H2H actual 1 / without 1 (184.48 vs 145.94 → 184.48 vs 146.54); Median actual 1 / without 1 (184.48 vs 134.04 → 184.48 vs 134.04).
    - Actual starters: Joe Burrow (QB) 29.54 [QB], Jonathan Taylor (RB) 9.40 [RB], Kenny Gainwell (RB) 10.60 [RB], Ja'Marr Chase (WR) 31.50 [WR], Rashee Rice (WR) 9.90 [WR], Christian Watson (WR) 30.10 [WR], Trey McBride (TE) 15.90 [TE], Rome Odunze (WR) 16.00 [FLEX], Nico Collins (WR) 15.50 [FLEX], Chris Olave (WR) 16.80 [FLEX], Carson Wentz (QB) -0.76 [SUPER_FLEX].
    - Modeled incoming: Rashee Rice (WR) 9.90 [actual starter] [not in modeled lineup].
    - Modeled outgoing: Jared Goff (QB) 6.30 [not in without-trade lineup]; Kaytron Allen (RB) 5.50 [not in without-trade lineup].
    - Availability snapshots: Rashee Rice: Questionable.
  - **Regular W10** · lineup points Δ **7.16** · H2H actual 1 / without 1 (193.14 vs 179.6 → 185.98 vs 179.6); Median actual 1 / without 1 (193.14 vs 159.73 → 185.98 vs 161.38).
    - Actual starters: Joe Burrow (QB) 33.16 [QB], Jonathan Taylor (RB) 12.30 [RB], Cam Skattebo (RB) 27.20 [RB], Ja'Marr Chase (WR) 34.10 [WR], Rashee Rice (WR) 13.20 [WR], Christian Watson (WR) 6.70 [WR], Trey McBride (TE) 11.20 [TE], Corey Kiner (RB) 2.50 [FLEX], Nico Collins (WR) 24.40 [FLEX], Chris Olave (WR) 6.00 [FLEX], Deshaun Watson (QB) 22.38 [SUPER_FLEX].
    - Modeled incoming: Rashee Rice (WR) 13.20 [actual starter] [modeled WR] displaced Chris Olave (WR) 6.00 + Jared Goff (QB) 22.42.
    - Modeled outgoing: Jared Goff (QB) 22.42 [would start without trade] replaced by Rashee Rice (WR) 13.20; Kaytron Allen (RB) 0.60 [not in without-trade lineup] replaced by Rashee Rice (WR) 13.20.
  - **Regular W11** · lineup points Δ **2.34** · H2H actual 1 / without 1 (141.34 vs 118.64 → 139 vs 118.64); Median actual 0 / without 0 (141.34 vs 143.56 → 139 vs 142.39).
    - Actual starters: Joe Burrow (QB) 19.90 [QB], Jonathan Taylor (RB) 6.70 [RB], Cam Skattebo (RB) 5.80 [RB], Ja'Marr Chase (WR) 8.10 [WR], Rashee Rice (WR) 11.30 [WR], Rome Odunze (WR) 8.50 [WR], Trey McBride (TE) 19.30 [TE], Dallas Goedert (TE) 5.30 [FLEX], Nico Collins (WR) 14.80 [FLEX], Chris Olave (WR) 19.20 [FLEX], Justin Herbert (QB) 22.44 [SUPER_FLEX].
    - Modeled incoming: Rashee Rice (WR) 11.30 [actual starter] [modeled FLEX] displaced Rome Odunze (WR) 8.50 + Jared Goff (QB) 20.36.
    - Modeled outgoing: Jared Goff (QB) 20.36 [would start without trade] replaced by Rashee Rice (WR) 11.30; Kaytron Allen (RB) 0.00 [not in without-trade lineup] replaced by Rashee Rice (WR) 11.30.
  - **Regular W12** · lineup points Δ **0** · H2H actual 0 / without 0 (149.24 vs 150.22 → 149.24 vs 150.22); Median actual 0 / without 0 (149.24 vs 149.73 → 149.24 vs 149.73).
    - Actual starters: Joe Burrow (QB) 19.14 [QB], Jonathan Taylor (RB) 32.90 [RB], Cam Skattebo (RB) 7.30 [RB], Ja'Marr Chase (WR) 2.50 [WR], Rashee Rice (WR) 3.90 [WR], Mike Evans (WR) 5.90 [WR], Trey McBride (TE) 21.70 [TE], Dallas Goedert (TE) 2.40 [FLEX], Nico Collins (WR) 16.20 [FLEX], Chris Olave (WR) 19.90 [FLEX], Deshaun Watson (QB) 17.40 [SUPER_FLEX].
    - Modeled incoming: Rashee Rice (WR) 3.90 [actual starter] [not in modeled lineup].
    - Modeled outgoing: Jared Goff (QB) 16.82 [not in without-trade lineup]; Kaytron Allen (RB) 0.00 [not in without-trade lineup].

### 2026-04-12 — Team 7 (B) vs Skat Pack — Lineup points changed, but no game result flipped

- Trade: `1348855456918929408` · Team 7 acquired Blake Corum from Skat Pack for a 2026 2nd (Nicholas Singleton).
- Standalone estimate: **0.0** over 28 covered games (gained 0, lost 0). Allocated wins: 0.
- Received: Blake Corum. Observed incoming: Blake Corum 6 starts / 10 bench / 102 starter pts.
  - **Regular W1** · lineup points Δ **0** · H2H actual 1 / without 1 (162.64 vs 86.24 → 162.64 vs 86.24); Median actual 1 / without 1 (162.64 vs 161.21 → 162.64 vs 161.21).
    - Actual starters: Baker Mayfield (QB) 11.64 [QB], Travis Etienne Jr. (RB) 14.80 [RB], Omarion Hampton (RB) 8.30 [RB], Jaxon Smith-Njigba (WR) 26.20 [WR], Garrett Wilson (WR) 13.90 [WR], Jalen Coker (WR) 33.80 [WR], Colston Loveland (TE) 0.00 [TE], Parker Washington (WR) 19.30 [FLEX], Luther Burden III (WR) 9.50 [FLEX], Bhayshul Tuten (RB) 9.80 [FLEX], Dak Prescott (QB) 15.40 [SUPER_FLEX].
    - Modeled incoming: Blake Corum (RB) 5.40 [not in modeled lineup]; lowest eligible actual starter Colston Loveland (TE) 0.00.
  - **Regular W2** · lineup points Δ **2.9** · H2H actual 1 / without 1 (164.64 vs 128.58 → 161.74 vs 128.58); Median actual 1 / without 1 (164.64 vs 147.24 → 161.74 vs 147.24).
    - Actual starters: Baker Mayfield (QB) 13.18 [QB], Ashton Jeanty (RB) 10.30 [RB], Omarion Hampton (RB) 17.50 [RB], Jaxon Smith-Njigba (WR) 42.50 [WR], Garrett Wilson (WR) 16.70 [WR], Jalen Coker (WR) 14.60 [WR], Colston Loveland (TE) 1.80 [TE], Luther Burden III (WR) 6.20 [FLEX], Travis Etienne Jr. (RB) 7.10 [FLEX], Jadarian Price (RB) 5.00 [FLEX], Dak Prescott (QB) 29.76 [SUPER_FLEX].
    - Modeled incoming: Blake Corum (RB) 10.20 [modeled FLEX] displaced Ryan Flournoy (WR) 7.30; lowest eligible actual starter Colston Loveland (TE) 1.80.
  - **Regular W3** · lineup points Δ **0** · H2H actual 1 / without 1 (167.48 vs 133.64 → 167.48 vs 133.64); Median actual 1 / without 1 (167.48 vs 152.45 → 167.48 vs 152.45).
    - Actual starters: Baker Mayfield (QB) 12.28 [QB], Ashton Jeanty (RB) 12.30 [RB], Omarion Hampton (RB) 5.60 [RB], Jaxon Smith-Njigba (WR) 35.36 [WR], Garrett Wilson (WR) 26.70 [WR], Jalen Coker (WR) 3.80 [WR], Colston Loveland (TE) 9.10 [TE], Parker Washington (WR) 13.00 [FLEX], Michael Wilson (WR) 25.90 [FLEX], Jaylin Noel (WR) 4.50 [FLEX], Dak Prescott (QB) 18.94 [SUPER_FLEX].
    - Modeled incoming: Blake Corum (RB) 3.50 [not in modeled lineup]; lowest eligible actual starter Jalen Coker (WR) 3.80.
  - **Regular W4** · lineup points Δ **0** · H2H actual 0 / without 0 (123.42 vs 138.48 → 123.42 vs 138.48); Median actual 0 / without 0 (123.42 vs 146.1 → 123.42 vs 146.1).
    - Actual starters: Dak Prescott (QB) 18.10 [QB], Ashton Jeanty (RB) 18.60 [RB], Bhayshul Tuten (RB) 11.10 [RB], Jaxon Smith-Njigba (WR) 12.60 [WR], Garrett Wilson (WR) 5.70 [WR], Parker Washington (WR) 2.00 [WR], Colston Loveland (TE) 14.70 [TE], Jalen Coker (WR) 0.00 [FLEX], Michael Wilson (WR) 16.50 [FLEX], Luther Burden III (WR) 11.40 [FLEX], Michael Penix Jr. (QB) 12.72 [SUPER_FLEX].
    - Modeled incoming: Blake Corum (RB) 3.10 [not in modeled lineup]; lowest eligible actual starter Jalen Coker (WR) 0.00.
  - **Regular W5** · lineup points Δ **5.5** · H2H actual 0 / without 0 (161.96 vs 193.46 → 156.46 vs 198.46); Median actual 0 / without 0 (161.96 vs 165.71 → 156.46 vs 165.05).
    - Actual starters: Dak Prescott (QB) 14.64 [QB], Ashton Jeanty (RB) 10.70 [RB], Bhayshul Tuten (RB) 11.60 [RB], Jaxon Smith-Njigba (WR) 22.80 [WR], Garrett Wilson (WR) 23.40 [WR], Parker Washington (WR) 30.40 [WR], Colston Loveland (TE) 4.90 [TE], Michael Wilson (WR) 7.28 [FLEX], Carnell Tate (WR) 1.60 [FLEX], Luther Burden III (WR) 8.90 [FLEX], Jameis Winston (QB) 25.74 [SUPER_FLEX].
    - Modeled incoming: Blake Corum (RB) 16.20 [modeled RB] displaced Ashton Jeanty (RB) 10.70; lowest eligible actual starter Carnell Tate (WR) 1.60.
  - **Regular W6** · lineup points Δ **0.98** · H2H actual 1 / without 1 (194.52 vs 73.72 → 193.54 vs 73.72); Median actual 1 / without 1 (194.52 vs 136.14 → 193.54 vs 136.14).
    - Actual starters: Dak Prescott (QB) 13.02 [QB], Ashton Jeanty (RB) 15.80 [RB], Bhayshul Tuten (RB) 24.70 [RB], Jaxon Smith-Njigba (WR) 25.40 [WR], Garrett Wilson (WR) 8.40 [WR], Parker Washington (WR) 10.40 [WR], Colston Loveland (TE) 21.50 [TE], Jalen Coker (WR) 15.70 [FLEX], Carnell Tate (WR) 19.00 [FLEX], Luther Burden III (WR) 17.50 [FLEX], Michael Penix Jr. (QB) 23.10 [SUPER_FLEX].
    - Modeled incoming: Blake Corum (RB) 14.00 [modeled FLEX] displaced Dak Prescott (QB) 13.02; lowest eligible actual starter Garrett Wilson (WR) 8.40.
  - **Regular W7** · lineup points Δ **14.4** · H2H actual 1 / without 1 (159.9 vs 131.54 → 145.5 vs 131.54); Median actual 0 / without 0 (159.9 vs 164.07 → 145.5 vs 164.07).
    - Actual starters: Dak Prescott (QB) 23.28 [QB], Ashton Jeanty (RB) 21.60 [RB], Blake Corum (RB) 17.10 [RB], Jaxon Smith-Njigba (WR) 31.30 [WR], Garrett Wilson (WR) 4.60 [WR], Jaylin Noel (WR) 1.70 [WR], Tyler Higbee (TE) 4.40 [TE], Jalen Coker (WR) 1.90 [FLEX], Carnell Tate (WR) 9.90 [FLEX], Luther Burden III (WR) 23.70 [FLEX], Michael Penix Jr. (QB) 20.42 [SUPER_FLEX].
    - Modeled incoming: Blake Corum (RB) 17.10 [actual starter] [modeled RB] displaced Jordan James (RB) 2.70.
  - **Regular W8** · lineup points Δ **3.7** · H2H actual 1 / without 1 (173.8 vs 145.1 → 170.1 vs 145.1); Median actual 1 / without 1 (173.8 vs 149.7 → 170.1 vs 149.7).
    - Actual starters: Dak Prescott (QB) 19.80 [QB], Ashton Jeanty (RB) 10.30 [RB], Bhayshul Tuten (RB) 29.90 [RB], Jaxon Smith-Njigba (WR) 23.80 [WR], Garrett Wilson (WR) 14.30 [WR], Jalen Coker (WR) 9.60 [WR], Colston Loveland (TE) 15.00 [TE], Michael Wilson (WR) 26.80 [FLEX], Luther Burden III (WR) 18.60 [FLEX], Parker Washington (WR) 3.60 [FLEX], Michael Penix Jr. (QB) 2.10 [SUPER_FLEX].
    - Modeled incoming: Blake Corum (RB) 13.30 [modeled RB] displaced Jalen Coker (WR) 9.60; lowest eligible actual starter Michael Penix Jr. (QB) 2.10.
  - **Regular W9** · lineup points Δ **2.9** · H2H actual 0 / without 0 (129.58 vs 132.84 → 126.68 vs 132.84); Median actual 0 / without 0 (129.58 vs 134.04 → 126.68 vs 134.04).
    - Actual starters: Dak Prescott (QB) 19.50 [QB], Ashton Jeanty (RB) 7.00 [RB], Bhayshul Tuten (RB) 8.90 [RB], Jaxon Smith-Njigba (WR) 12.10 [WR], Luther Burden III (WR) 20.70 [WR], Jalen Coker (WR) 6.60 [WR], Colston Loveland (TE) 11.40 [TE], Michael Wilson (WR) 12.00 [FLEX], Tyler Higbee (TE) 2.80 [FLEX], Parker Washington (WR) 14.10 [FLEX], Michael Penix Jr. (QB) 14.48 [SUPER_FLEX].
    - Modeled incoming: Blake Corum (RB) 11.80 [modeled RB] displaced Bhayshul Tuten (RB) 8.90; lowest eligible actual starter Tyler Higbee (TE) 2.80.
  - **Regular W10** · lineup points Δ **10.5** · H2H actual 1 / without 1 (199.16 vs 81.88 → 188.66 vs 81.88); Median actual 1 / without 1 (199.16 vs 159.73 → 188.66 vs 159.73).
    - Actual starters: Dak Prescott (QB) 35.42 [QB], Ashton Jeanty (RB) 10.40 [RB], Bhayshul Tuten (RB) 20.30 [RB], Jaxon Smith-Njigba (WR) 31.10 [WR], Garrett Wilson (WR) 15.60 [WR], Jalen Coker (WR) 0.30 [WR], Tyler Higbee (TE) 12.20 [TE], Blake Corum (RB) 20.90 [FLEX], Jadarian Price (RB) 11.40 [FLEX], Parker Washington (WR) 28.20 [FLEX], Michael Penix Jr. (QB) 13.34 [SUPER_FLEX].
    - Modeled incoming: Blake Corum (RB) 20.90 [actual starter] [modeled RB] displaced Ashton Jeanty (RB) 10.40.
  - **Regular W11** · lineup points Δ **0** · H2H actual 1 / without 1 (165.88 vs 147.78 → 165.88 vs 147.78); Median actual 1 / without 1 (165.88 vs 143.56 → 165.88 vs 143.56).
    - Actual starters: Dak Prescott (QB) 35.90 [QB], Ashton Jeanty (RB) 27.90 [RB], Bhayshul Tuten (RB) 8.30 [RB], Carnell Tate (WR) 13.80 [WR], Garrett Wilson (WR) 6.90 [WR], Jalen Coker (WR) 8.70 [WR], Colston Loveland (TE) 13.40 [TE], Luther Burden III (WR) 3.30 [FLEX], Omarion Hampton (RB) 10.30 [FLEX], Parker Washington (WR) 18.30 [FLEX], Baker Mayfield (QB) 19.08 [SUPER_FLEX].
    - Modeled incoming: Blake Corum (RB) 0.00 [not in modeled lineup]; lowest eligible actual starter Luther Burden III (WR) 3.30.
  - **Regular W12** · lineup points Δ **21** · H2H actual 1 / without 1 (180.06 vs 109.98 → 159.06 vs 109.98); Median actual 1 / without 1 (180.06 vs 149.73 → 159.06 vs 152.24).
    - Actual starters: Dak Prescott (QB) 26.54 [QB], Ashton Jeanty (RB) 13.80 [RB], Kimani Vidal (RB) 6.90 [RB], Carnell Tate (WR) 22.10 [WR], Garrett Wilson (WR) 11.40 [WR], Jaxon Smith-Njigba (WR) 26.80 [WR], Colston Loveland (TE) 0.00 [TE], Luther Burden III (WR) 7.50 [FLEX], Jalen Coker (WR) 28.20 [FLEX], Omarion Hampton (RB) 19.90 [FLEX], Baker Mayfield (QB) 16.92 [SUPER_FLEX].
    - Modeled incoming: Blake Corum (RB) 28.50 [modeled RB] displaced Luther Burden III (WR) 7.50; lowest eligible actual starter Colston Loveland (TE) 0.00.
  - **Regular W13** · lineup points Δ **11** · H2H actual 0 / without 0 (111.92 vs 204.08 → 100.92 vs 204.08); Median actual 0 / without 0 (111.92 vs 142.01 → 100.92 vs 142.01).
    - Actual starters: Dak Prescott (QB) 9.82 [QB], Blake Corum (RB) 13.00 [RB], Travis Etienne Jr. (RB) 13.40 [RB], Carnell Tate (WR) 30.70 [WR], Luther Burden III (WR) 8.50 [WR], Jaxon Smith-Njigba (WR) 5.20 [WR], AJ Barner (TE) 17.10 [TE], Ryan Flournoy (WR) 7.30 [FLEX], Jalen Coker (WR) 2.00 [FLEX], Omarion Hampton (RB) 4.90 [FLEX], Michael Penix Jr. (QB) 0.00 [SUPER_FLEX].
    - Modeled incoming: Blake Corum (RB) 13.00 [actual starter] [modeled RB] displaced Jalen Coker (WR) 2.00.
  - **Regular W14** · lineup points Δ **0.9** · H2H actual 1 / without 1 (189.14 vs 181.86 → 188.24 vs 181.86); Median actual 1 / without 1 (189.14 vs 158.64 → 188.24 vs 158.64).
    - Actual starters: Baker Mayfield (QB) 28.24 [QB], Blake Corum (RB) 12.10 [RB], Travis Etienne Jr. (RB) 14.90 [RB], Carnell Tate (WR) 23.20 [WR], Luther Burden III (WR) 14.10 [WR], Jaxon Smith-Njigba (WR) 42.10 [WR], AJ Barner (TE) 2.50 [TE], Ashton Jeanty (RB) 12.50 [FLEX], Jalen Coker (WR) 17.00 [FLEX], Omarion Hampton (RB) 12.90 [FLEX], Garrett Wilson (WR) 9.60 [SUPER_FLEX].
    - Modeled incoming: Blake Corum (RB) 12.10 [actual starter] [modeled FLEX] displaced Jalen McMillan (WR) 11.20.

### 2026-03-09 — Allen’s Creamy Surprise (A) vs Salt Factory — Lineup points changed, but no game result flipped

- Trade: `1336841458056970240` · Salt Factory acquired John Metchie III from Allen’s Creamy Surprise for Keenan Allen.
- Standalone estimate: **0.0** over 4 covered games (gained 0, lost 0). Allocated wins: 0.
- Received: Keenan Allen. Observed incoming: Keenan Allen 8 starts / 8 bench / 77.8 starter pts.
  - **Regular W1** · lineup points Δ **0.2** · H2H actual 1 / without 1 (185.76 vs 159.78 → 185.56 vs 159.98); Median actual 1 / without 1 (185.76 vs 161.21 → 185.56 vs 161.31).
    - Actual starters: Josh Allen (QB) 35.66 [QB], Chuba Hubbard (RB) 23.70 [RB], Quinshon Judkins (RB) 7.00 [RB], Khalil Shakir (WR) 9.00 [WR], Jordan Addison (WR) 0.00 [WR], DeVonta Smith (WR) 8.30 [WR], Tyler Warren (TE) 11.80 [TE], Javonte Williams (RB) 24.20 [FLEX], Isaiah Likely (TE) 31.80 [FLEX], Michael Mayer (TE) 12.20 [FLEX], Brock Purdy (QB) 22.10 [SUPER_FLEX].
    - Modeled incoming: Keenan Allen (WR) 9.20 [modeled FLEX] displaced Khalil Shakir (WR) 9.00; lowest eligible actual starter Jordan Addison (WR) 0.00.
    - Modeled outgoing: John Metchie III (WR) 0.00 [not in without-trade lineup] replaced by Keenan Allen (WR) 9.20.
  - **Regular W2** · lineup points Δ **0** · H2H actual 1 / without 1 (172.1 vs 147.78 → 172.1 vs 147.78); Median actual 1 / without 1 (172.1 vs 147.24 → 172.1 vs 147.24).
    - Actual starters: Josh Allen (QB) 40.82 [QB], Chuba Hubbard (RB) 14.40 [RB], Quinshon Judkins (RB) 9.80 [RB], Khalil Shakir (WR) 6.80 [WR], Malik Nabers (WR) 1.10 [WR], DeVonta Smith (WR) 27.70 [WR], Tyler Warren (TE) 17.40 [TE], Javonte Williams (RB) 8.00 [FLEX], Isaiah Likely (TE) 10.80 [FLEX], Michael Mayer (TE) 6.80 [FLEX], Brock Purdy (QB) 28.48 [SUPER_FLEX].
    - Modeled incoming: Keenan Allen (WR) 1.50 [not in modeled lineup]; lowest eligible actual starter Malik Nabers (WR) 1.10.
    - Modeled outgoing: John Metchie III (WR) 0.00 [not in without-trade lineup].

### 2026-03-09 — Salt Factory (B) vs Allen’s Creamy Surprise — Lineup points changed, but no game result flipped

- Trade: `1336841458056970240` · Salt Factory acquired John Metchie III from Allen’s Creamy Surprise for Keenan Allen.
- Standalone estimate: **0.0** over 4 covered games (gained 0, lost 0). Allocated wins: 0.
- Received: John Metchie III. Observed incoming: John Metchie III 0 starts / 2 bench / 0 starter pts.
  - **Regular W1** · lineup points Δ **-0.2** · H2H actual 0 / without 0 (159.78 vs 185.76 → 159.98 vs 185.56); Median actual 0 / without 0 (159.78 vs 161.21 → 159.98 vs 161.31).
    - Actual starters: Cam Ward (QB) 11.70 [QB], D'Andre Swift (RB) 32.40 [RB], De'Von Achane (RB) 10.60 [RB], CeeDee Lamb (WR) 15.40 [WR], Davante Adams (WR) 5.60 [WR], Zay Flowers (WR) 26.00 [WR], Kyle Pitts Sr. (TE) 0.00 [TE], MarShawn Lloyd (RB) 3.70 [FLEX], Deebo Samuel Sr. (WR) 18.00 [FLEX], Juwan Johnson (TE) 15.90 [FLEX], Jordan Love (QB) 20.48 [SUPER_FLEX].
    - Modeled incoming: John Metchie III (WR) 0.00 [not in modeled lineup]; lowest eligible actual starter Kyle Pitts Sr. (TE) 0.00.
    - Modeled outgoing: Keenan Allen (WR) 9.20 [would start without trade] replaced by Kendre Miller (RB) 9.00.
  - **Regular W2** · lineup points Δ **0** · H2H actual 1 / without 1 (183.84 vs 83.02 → 183.84 vs 83.02); Median actual 1 / without 1 (183.84 vs 147.24 → 183.84 vs 147.24).
    - Actual starters: Jayden Daniels (QB) 14.74 [QB], D'Andre Swift (RB) 12.90 [RB], De'Von Achane (RB) 12.30 [RB], CeeDee Lamb (WR) 35.30 [WR], Davante Adams (WR) 39.50 [WR], Stefon Diggs (WR) 21.70 [WR], Kyle Pitts Sr. (TE) 3.00 [TE], MarShawn Lloyd (RB) 8.60 [FLEX], Pat Freiermuth (TE) 9.40 [FLEX], Juwan Johnson (TE) 12.60 [FLEX], Jordan Love (QB) 13.80 [SUPER_FLEX].
    - Modeled incoming: John Metchie III (WR) 0.00 [not in modeled lineup]; lowest eligible actual starter Kyle Pitts Sr. (TE) 3.00.
    - Modeled outgoing: Keenan Allen (WR) 1.50 [not in without-trade lineup].

### 2026-03-06 — Skat Pack (A) vs Allen’s Creamy Surprise — Lineup points changed, but no game result flipped

- Trade: `1335552702263865344` · Skat Pack acquired Kyler Murray from Allen’s Creamy Surprise for Tyjae Spears and a 2026 3rd (Antonio Williams).
- Standalone estimate: **0.0** over 29 covered games (gained 0, lost 0). Allocated wins: 0.
- Received: Kyler Murray. Observed incoming: Kyler Murray 4 starts / 12 bench / 64.54 starter pts.
  - **Regular W1** · lineup points Δ **0** · H2H actual 1 / without 1 (205.82 vs 198.06 → 205.82 vs 198.06); Median actual 1 / without 1 (205.82 vs 161.21 → 205.82 vs 161.21).
    - Actual starters: Justin Herbert (QB) 14.26 [QB], Jonathan Taylor (RB) 25.10 [RB], Cam Skattebo (RB) 14.10 [RB], Ja'Marr Chase (WR) 3.20 [WR], Rashee Rice (WR) 9.90 [WR], Nico Collins (WR) 21.20 [WR], Trey McBride (TE) 29.00 [TE], Christian Watson (WR) 32.70 [FLEX], Chris Olave (WR) 28.20 [FLEX], Jeremiyah Love (RB) 13.00 [FLEX], Joe Burrow (QB) 15.16 [SUPER_FLEX].
    - Modeled incoming: Kyler Murray (QB) 0.62 [not in modeled lineup]; lowest eligible actual starter Ja'Marr Chase (WR) 3.20.
    - Modeled outgoing: Tyjae Spears (RB) 4.40 [not in without-trade lineup].
  - **Regular W2** · lineup points Δ **0** · H2H actual 1 / without 1 (172.66 vs 144.76 → 172.66 vs 144.76); Median actual 1 / without 1 (172.66 vs 147.24 → 172.66 vs 147.24).
    - Actual starters: Justin Herbert (QB) 9.88 [QB], Jonathan Taylor (RB) 29.20 [RB], Cam Skattebo (RB) 9.50 [RB], Ja'Marr Chase (WR) 26.50 [WR], Rashee Rice (WR) 12.30 [WR], Christian Watson (WR) 14.10 [WR], Trey McBride (TE) 22.10 [TE], Dallas Goedert (TE) 1.90 [FLEX], Chris Olave (WR) 22.60 [FLEX], Mike Evans (WR) 8.40 [FLEX], Joe Burrow (QB) 16.18 [SUPER_FLEX].
    - Modeled incoming: Kyler Murray (QB) 0.00 [not in modeled lineup]; lowest eligible actual starter Dallas Goedert (TE) 1.90.
    - Modeled outgoing: Tyjae Spears (RB) 9.00 [not in without-trade lineup].
  - **Regular W3** · lineup points Δ **0** · H2H actual 1 / without 1 (196.72 vs 107.4 → 196.72 vs 107.4); Median actual 1 / without 1 (196.72 vs 152.45 → 196.72 vs 152.45).
    - Actual starters: Justin Herbert (QB) 13.74 [QB], Jonathan Taylor (RB) 9.20 [RB], Cam Skattebo (RB) 13.00 [RB], Ja'Marr Chase (WR) 24.80 [WR], Rashee Rice (WR) 15.80 [WR], Christian Watson (WR) 22.60 [WR], Trey McBride (TE) 21.00 [TE], Jeremiyah Love (RB) 21.90 [FLEX], Chris Olave (WR) 19.70 [FLEX], Mike Evans (WR) 12.40 [FLEX], Joe Burrow (QB) 22.58 [SUPER_FLEX].
    - Modeled incoming: Kyler Murray (QB) 11.42 [not in modeled lineup]; lowest eligible actual starter Jonathan Taylor (RB) 9.20.
    - Modeled outgoing: Tyjae Spears (RB) 0.50 [not in without-trade lineup].
  - **Regular W4** · lineup points Δ **0** · H2H actual 1 / without 1 (151.4 vs 140.8 → 151.4 vs 140.8); Median actual 1 / without 1 (151.4 vs 146.1 → 151.4 vs 146.1).
    - Actual starters: Kyler Murray (QB) 11.48 [QB], Jonathan Taylor (RB) 22.70 [RB], Jeremiyah Love (RB) 6.50 [RB], Ja'Marr Chase (WR) 5.70 [WR], Nico Collins (WR) 30.80 [WR], Christian Watson (WR) 7.70 [WR], Trey McBride (TE) 13.60 [TE], Cam Skattebo (RB) 7.60 [FLEX], Rashee Rice (WR) 0.00 [FLEX], Chris Olave (WR) 19.60 [FLEX], Joe Burrow (QB) 25.72 [SUPER_FLEX].
    - Modeled incoming: Kyler Murray (QB) 11.48 [actual starter] [not in modeled lineup].
    - Modeled outgoing: Tyjae Spears (RB) 1.60 [not in without-trade lineup].
  - **Regular W5** · lineup points Δ **6.06** · H2H actual 1 / without 1 (193.46 vs 161.96 → 187.4 vs 161.96); Median actual 1 / without 1 (193.46 vs 165.71 → 187.4 vs 165.71).
    - Actual starters: Kyler Murray (QB) 18.26 [QB], Jonathan Taylor (RB) 11.20 [RB], Jeremiyah Love (RB) 2.20 [RB], Ja'Marr Chase (WR) 19.70 [WR], Nico Collins (WR) 10.60 [WR], Christian Watson (WR) 32.30 [WR], Trey McBride (TE) 26.10 [TE], Mike Evans (WR) 26.30 [FLEX], Denzel Boston (WR) 13.60 [FLEX], Chris Olave (WR) 8.60 [FLEX], Joe Burrow (QB) 24.60 [SUPER_FLEX].
    - Modeled incoming: Kyler Murray (QB) 18.26 [actual starter] [modeled SUPER_FLEX] displaced Deshaun Watson (QB) 12.20.
    - Modeled outgoing: Tyjae Spears (RB) 9.80 [not in without-trade lineup] replaced by Kyler Murray (QB) 18.26.
  - **Regular W6** · lineup points Δ **0** · H2H actual 0 / without 0 (120.72 vs 146.34 → 120.72 vs 146.34); Median actual 0 / without 0 (120.72 vs 136.14 → 120.72 vs 136.14).
    - Actual starters: Justin Herbert (QB) 9.76 [QB], Jonathan Taylor (RB) 21.10 [RB], Cam Skattebo (RB) 0.00 [RB], Denzel Boston (WR) 2.50 [WR], Nico Collins (WR) 10.90 [WR], Christian Watson (WR) 9.40 [WR], Trey McBride (TE) 15.80 [TE], Mike Evans (WR) 12.40 [FLEX], Dallas Goedert (TE) 15.10 [FLEX], Chris Olave (WR) 14.30 [FLEX], Deshaun Watson (QB) 9.46 [SUPER_FLEX].
    - Modeled incoming: Kyler Murray (QB) 0.00 [not in modeled lineup]; lowest eligible actual starter Cam Skattebo (RB) 0.00.
    - Modeled outgoing: Tyjae Spears (RB) 1.80 [not in without-trade lineup].
  - **Regular W7** · lineup points Δ **0** · H2H actual 0 / without 0 (173.08 vs 179.3 → 173.08 vs 179.3); Median actual 1 / without 1 (173.08 vs 164.07 → 173.08 vs 164.07).
    - Actual starters: Joe Burrow (QB) 28.88 [QB], Jonathan Taylor (RB) 19.00 [RB], Cam Skattebo (RB) 19.10 [RB], Ja'Marr Chase (WR) 17.20 [WR], Nico Collins (WR) 2.60 [WR], Christian Watson (WR) 10.70 [WR], Trey McBride (TE) 32.10 [TE], Denzel Boston (WR) 5.70 [FLEX], Dallas Goedert (TE) 12.30 [FLEX], Chris Olave (WR) 11.60 [FLEX], Kyler Murray (QB) 13.90 [SUPER_FLEX].
    - Modeled incoming: Kyler Murray (QB) 13.90 [actual starter] [not in modeled lineup].
    - Modeled outgoing: Tyjae Spears (RB) 0.00 [not in without-trade lineup].
  - **Regular W8** · lineup points Δ **9.74** · H2H actual 1 / without 1 (183.68 vs 157.42 → 173.94 vs 157.42); Median actual 1 / without 1 (183.68 vs 149.7 → 173.94 vs 155.13).
    - Actual starters: Joe Burrow (QB) 42.48 [QB], Jonathan Taylor (RB) 6.70 [RB], Jordan Mason (RB) 2.00 [RB], Ja'Marr Chase (WR) 31.10 [WR], Rashee Rice (WR) 18.30 [WR], Christian Watson (WR) 17.30 [WR], Trey McBride (TE) 23.70 [TE], Denzel Boston (WR) 9.70 [FLEX], Dallas Goedert (TE) 9.20 [FLEX], Jeremiyah Love (RB) 2.30 [FLEX], Kyler Murray (QB) 20.90 [SUPER_FLEX].
    - Modeled incoming: Kyler Murray (QB) 20.90 [actual starter] [modeled SUPER_FLEX] displaced Deshaun Watson (QB) 11.16.
    - Modeled outgoing: Tyjae Spears (RB) 0.00 [not in without-trade lineup] replaced by Kyler Murray (QB) 20.90.
    - Availability snapshots: Kyler Murray: Questionable.
  - **Regular W9** · lineup points Δ **0** · H2H actual 1 / without 1 (184.48 vs 145.94 → 184.48 vs 145.94); Median actual 1 / without 1 (184.48 vs 134.04 → 184.48 vs 134.04).
    - Actual starters: Joe Burrow (QB) 29.54 [QB], Jonathan Taylor (RB) 9.40 [RB], Kenny Gainwell (RB) 10.60 [RB], Ja'Marr Chase (WR) 31.50 [WR], Rashee Rice (WR) 9.90 [WR], Christian Watson (WR) 30.10 [WR], Trey McBride (TE) 15.90 [TE], Rome Odunze (WR) 16.00 [FLEX], Nico Collins (WR) 15.50 [FLEX], Chris Olave (WR) 16.80 [FLEX], Carson Wentz (QB) -0.76 [SUPER_FLEX].
    - Modeled incoming: Kyler Murray (QB) 0.00 [not in modeled lineup]; lowest eligible actual starter Carson Wentz (QB) -0.76.
    - Modeled outgoing: Tyjae Spears (RB) 0.00 [not in without-trade lineup].
    - Availability snapshots: Kyler Murray: Questionable/Out/Doubtful.
  - **Regular W10** · lineup points Δ **0** · H2H actual 1 / without 1 (193.14 vs 179.6 → 193.14 vs 179.6); Median actual 1 / without 1 (193.14 vs 159.73 → 193.14 vs 159.73).
    - Actual starters: Joe Burrow (QB) 33.16 [QB], Jonathan Taylor (RB) 12.30 [RB], Cam Skattebo (RB) 27.20 [RB], Ja'Marr Chase (WR) 34.10 [WR], Rashee Rice (WR) 13.20 [WR], Christian Watson (WR) 6.70 [WR], Trey McBride (TE) 11.20 [TE], Corey Kiner (RB) 2.50 [FLEX], Nico Collins (WR) 24.40 [FLEX], Chris Olave (WR) 6.00 [FLEX], Deshaun Watson (QB) 22.38 [SUPER_FLEX].
    - Modeled incoming: Kyler Murray (QB) 0.00 [not in modeled lineup]; lowest eligible actual starter Corey Kiner (RB) 2.50.
    - Modeled outgoing: Tyjae Spears (RB) 3.80 [not in without-trade lineup].
    - Availability snapshots: Kyler Murray: Doubtful/Out.
  - **Regular W11** · lineup points Δ **0** · H2H actual 1 / without 1 (141.34 vs 118.64 → 141.34 vs 118.64); Median actual 0 / without 0 (141.34 vs 143.56 → 141.34 vs 143.56).
    - Actual starters: Joe Burrow (QB) 19.90 [QB], Jonathan Taylor (RB) 6.70 [RB], Cam Skattebo (RB) 5.80 [RB], Ja'Marr Chase (WR) 8.10 [WR], Rashee Rice (WR) 11.30 [WR], Rome Odunze (WR) 8.50 [WR], Trey McBride (TE) 19.30 [TE], Dallas Goedert (TE) 5.30 [FLEX], Nico Collins (WR) 14.80 [FLEX], Chris Olave (WR) 19.20 [FLEX], Justin Herbert (QB) 22.44 [SUPER_FLEX].
    - Modeled incoming: Kyler Murray (QB) 0.00 [not in modeled lineup]; lowest eligible actual starter Dallas Goedert (TE) 5.30.
    - Modeled outgoing: Tyjae Spears (RB) 0.00 [not in without-trade lineup].
    - Availability snapshots: Kyler Murray: Out/Questionable.
  - **Regular W12** · lineup points Δ **0** · H2H actual 0 / without 0 (149.24 vs 150.22 → 149.24 vs 150.22); Median actual 0 / without 0 (149.24 vs 149.73 → 149.24 vs 149.73).
    - Actual starters: Joe Burrow (QB) 19.14 [QB], Jonathan Taylor (RB) 32.90 [RB], Cam Skattebo (RB) 7.30 [RB], Ja'Marr Chase (WR) 2.50 [WR], Rashee Rice (WR) 3.90 [WR], Mike Evans (WR) 5.90 [WR], Trey McBride (TE) 21.70 [TE], Dallas Goedert (TE) 2.40 [FLEX], Nico Collins (WR) 16.20 [FLEX], Chris Olave (WR) 19.90 [FLEX], Deshaun Watson (QB) 17.40 [SUPER_FLEX].
    - Modeled incoming: Kyler Murray (QB) 0.00 [not in modeled lineup]; lowest eligible actual starter Dallas Goedert (TE) 2.40.
    - Modeled outgoing: Tyjae Spears (RB) 0.00 [not in without-trade lineup].
    - Availability snapshots: Kyler Murray: Questionable.
  - **Regular W13** · lineup points Δ **0** · H2H actual 1 / without 1 (160.4 vs 123.34 → 160.4 vs 123.34); Median actual 1 / without 1 (160.4 vs 142.01 → 160.4 vs 142.01).
    - Actual starters: Joe Burrow (QB) 11.24 [QB], Zach Charbonnet (RB) 26.50 [RB], Ollie Gordon II (RB) 5.60 [RB], Ja'Marr Chase (WR) 29.20 [WR], Rome Odunze (WR) 29.90 [WR], Mike Evans (WR) 9.40 [WR], Trey McBride (TE) 14.90 [TE], Christian Watson (WR) 20.30 [FLEX], Nico Collins (WR) 4.50 [FLEX], Chris Olave (WR) 1.90 [FLEX], Justin Herbert (QB) 6.96 [SUPER_FLEX].
    - Modeled incoming: Kyler Murray (QB) 0.00 [not in modeled lineup]; lowest eligible actual starter Chris Olave (WR) 1.90.
    - Modeled outgoing: Tyjae Spears (RB) 0.00 [not in without-trade lineup].
  - **Regular W14** · lineup points Δ **0** · H2H actual 0 / without 0 (181.86 vs 189.14 → 181.86 vs 189.14); Median actual 1 / without 1 (181.86 vs 158.64 → 181.86 vs 158.64).
    - Actual starters: Joe Burrow (QB) 14.68 [QB], Zach Charbonnet (RB) 16.90 [RB], Jonathan Taylor (RB) 23.50 [RB], Ja'Marr Chase (WR) 15.00 [WR], Rome Odunze (WR) 10.30 [WR], Mike Evans (WR) 2.80 [WR], David Njoku (TE) 5.40 [TE], Christian Watson (WR) 16.80 [FLEX], Nico Collins (WR) 15.30 [FLEX], Chris Olave (WR) 27.60 [FLEX], Justin Herbert (QB) 33.58 [SUPER_FLEX].
    - Modeled incoming: Kyler Murray (QB) 0.00 [not in modeled lineup]; lowest eligible actual starter Mike Evans (WR) 2.80.
    - Modeled outgoing: Tyjae Spears (RB) 0.00 [not in without-trade lineup].
  - **Playoff W16** · lineup points Δ **0** · H2H actual 0 / without 0 (129.36 vs 170.38 → 129.36 vs 170.38).
    - Actual starters: Joe Burrow (QB) 21.48 [QB], Cam Skattebo (RB) 4.30 [RB], Jonathan Taylor (RB) 13.50 [RB], Ja'Marr Chase (WR) 14.00 [WR], Rome Odunze (WR) 9.60 [WR], Ted Hurst III (WR) 10.10 [WR], Trey McBride (TE) 5.20 [TE], Christian Watson (WR) 10.06 [FLEX], Nico Collins (WR) 4.30 [FLEX], Chris Olave (WR) 16.90 [FLEX], Justin Herbert (QB) 19.92 [SUPER_FLEX].
    - Modeled incoming: Kyler Murray (QB) 0.00 [not in modeled lineup]; lowest eligible actual starter Cam Skattebo (RB) 4.30.
    - Modeled outgoing: Tyjae Spears (RB) 0.00 [not in without-trade lineup].

### 2026-02-11 — Team 7 (A) vs Bye Week — No lineup change

- Trade: `1327100247960215552` · Bye Week acquired Jake Tonges from Team 7 for Will Howard.
- Standalone estimate: **0.0** over 28 covered games (gained 0, lost 0). Allocated wins: 0.
- Received: Will Howard. Observed incoming: Will Howard 0 starts / 16 bench / 0 starter pts.
  - **Regular W1** · lineup points Δ **0** · H2H actual 1 / without 1 (162.64 vs 86.24 → 162.64 vs 86.24); Median actual 1 / without 1 (162.64 vs 161.21 → 162.64 vs 161.21).
    - Actual starters: Baker Mayfield (QB) 11.64 [QB], Travis Etienne Jr. (RB) 14.80 [RB], Omarion Hampton (RB) 8.30 [RB], Jaxon Smith-Njigba (WR) 26.20 [WR], Garrett Wilson (WR) 13.90 [WR], Jalen Coker (WR) 33.80 [WR], Colston Loveland (TE) 0.00 [TE], Parker Washington (WR) 19.30 [FLEX], Luther Burden III (WR) 9.50 [FLEX], Bhayshul Tuten (RB) 9.80 [FLEX], Dak Prescott (QB) 15.40 [SUPER_FLEX].
    - Modeled incoming: Will Howard (QB) 0.00 [not in modeled lineup]; lowest eligible actual starter Colston Loveland (TE) 0.00.
    - Modeled outgoing: Jake Tonges (TE) 0.00 [not in without-trade lineup].
  - **Regular W2** · lineup points Δ **0** · H2H actual 1 / without 1 (164.64 vs 128.58 → 164.64 vs 128.58); Median actual 1 / without 1 (164.64 vs 147.24 → 164.64 vs 147.24).
    - Actual starters: Baker Mayfield (QB) 13.18 [QB], Ashton Jeanty (RB) 10.30 [RB], Omarion Hampton (RB) 17.50 [RB], Jaxon Smith-Njigba (WR) 42.50 [WR], Garrett Wilson (WR) 16.70 [WR], Jalen Coker (WR) 14.60 [WR], Colston Loveland (TE) 1.80 [TE], Luther Burden III (WR) 6.20 [FLEX], Travis Etienne Jr. (RB) 7.10 [FLEX], Jadarian Price (RB) 5.00 [FLEX], Dak Prescott (QB) 29.76 [SUPER_FLEX].
    - Modeled incoming: Will Howard (QB) 0.00 [not in modeled lineup]; lowest eligible actual starter Colston Loveland (TE) 1.80.
    - Modeled outgoing: Jake Tonges (TE) 0.00 [not in without-trade lineup].
  - **Regular W3** · lineup points Δ **0** · H2H actual 1 / without 1 (167.48 vs 133.64 → 167.48 vs 133.64); Median actual 1 / without 1 (167.48 vs 152.45 → 167.48 vs 152.45).
    - Actual starters: Baker Mayfield (QB) 12.28 [QB], Ashton Jeanty (RB) 12.30 [RB], Omarion Hampton (RB) 5.60 [RB], Jaxon Smith-Njigba (WR) 35.36 [WR], Garrett Wilson (WR) 26.70 [WR], Jalen Coker (WR) 3.80 [WR], Colston Loveland (TE) 9.10 [TE], Parker Washington (WR) 13.00 [FLEX], Michael Wilson (WR) 25.90 [FLEX], Jaylin Noel (WR) 4.50 [FLEX], Dak Prescott (QB) 18.94 [SUPER_FLEX].
    - Modeled incoming: Will Howard (QB) 0.00 [not in modeled lineup]; lowest eligible actual starter Jalen Coker (WR) 3.80.
    - Modeled outgoing: Jake Tonges (TE) 0.00 [not in without-trade lineup].
  - **Regular W4** · lineup points Δ **0** · H2H actual 0 / without 0 (123.42 vs 138.48 → 123.42 vs 138.48); Median actual 0 / without 0 (123.42 vs 146.1 → 123.42 vs 146.1).
    - Actual starters: Dak Prescott (QB) 18.10 [QB], Ashton Jeanty (RB) 18.60 [RB], Bhayshul Tuten (RB) 11.10 [RB], Jaxon Smith-Njigba (WR) 12.60 [WR], Garrett Wilson (WR) 5.70 [WR], Parker Washington (WR) 2.00 [WR], Colston Loveland (TE) 14.70 [TE], Jalen Coker (WR) 0.00 [FLEX], Michael Wilson (WR) 16.50 [FLEX], Luther Burden III (WR) 11.40 [FLEX], Michael Penix Jr. (QB) 12.72 [SUPER_FLEX].
    - Modeled incoming: Will Howard (QB) 0.00 [not in modeled lineup]; lowest eligible actual starter Jalen Coker (WR) 0.00.
    - Modeled outgoing: Jake Tonges (TE) 0.00 [not in without-trade lineup].
  - **Regular W5** · lineup points Δ **0** · H2H actual 0 / without 0 (161.96 vs 193.46 → 161.96 vs 193.46); Median actual 0 / without 0 (161.96 vs 165.71 → 161.96 vs 165.71).
    - Actual starters: Dak Prescott (QB) 14.64 [QB], Ashton Jeanty (RB) 10.70 [RB], Bhayshul Tuten (RB) 11.60 [RB], Jaxon Smith-Njigba (WR) 22.80 [WR], Garrett Wilson (WR) 23.40 [WR], Parker Washington (WR) 30.40 [WR], Colston Loveland (TE) 4.90 [TE], Michael Wilson (WR) 7.28 [FLEX], Carnell Tate (WR) 1.60 [FLEX], Luther Burden III (WR) 8.90 [FLEX], Jameis Winston (QB) 25.74 [SUPER_FLEX].
    - Modeled incoming: Will Howard (QB) 0.00 [not in modeled lineup]; lowest eligible actual starter Carnell Tate (WR) 1.60.
    - Modeled outgoing: Jake Tonges (TE) 0.00 [not in without-trade lineup].
  - **Regular W6** · lineup points Δ **0** · H2H actual 1 / without 1 (194.52 vs 73.72 → 194.52 vs 73.72); Median actual 1 / without 1 (194.52 vs 136.14 → 194.52 vs 136.14).
    - Actual starters: Dak Prescott (QB) 13.02 [QB], Ashton Jeanty (RB) 15.80 [RB], Bhayshul Tuten (RB) 24.70 [RB], Jaxon Smith-Njigba (WR) 25.40 [WR], Garrett Wilson (WR) 8.40 [WR], Parker Washington (WR) 10.40 [WR], Colston Loveland (TE) 21.50 [TE], Jalen Coker (WR) 15.70 [FLEX], Carnell Tate (WR) 19.00 [FLEX], Luther Burden III (WR) 17.50 [FLEX], Michael Penix Jr. (QB) 23.10 [SUPER_FLEX].
    - Modeled incoming: Will Howard (QB) 0.00 [not in modeled lineup]; lowest eligible actual starter Garrett Wilson (WR) 8.40.
    - Modeled outgoing: Jake Tonges (TE) 0.00 [not in without-trade lineup].
    - Availability snapshots: Will Howard: Out.
  - **Regular W7** · lineup points Δ **0** · H2H actual 1 / without 1 (159.9 vs 131.54 → 159.9 vs 131.54); Median actual 0 / without 0 (159.9 vs 164.07 → 159.9 vs 164.07).
    - Actual starters: Dak Prescott (QB) 23.28 [QB], Ashton Jeanty (RB) 21.60 [RB], Blake Corum (RB) 17.10 [RB], Jaxon Smith-Njigba (WR) 31.30 [WR], Garrett Wilson (WR) 4.60 [WR], Jaylin Noel (WR) 1.70 [WR], Tyler Higbee (TE) 4.40 [TE], Jalen Coker (WR) 1.90 [FLEX], Carnell Tate (WR) 9.90 [FLEX], Luther Burden III (WR) 23.70 [FLEX], Michael Penix Jr. (QB) 20.42 [SUPER_FLEX].
    - Modeled incoming: Will Howard (QB) 0.00 [not in modeled lineup]; lowest eligible actual starter Jaylin Noel (WR) 1.70.
    - Modeled outgoing: Jake Tonges (TE) 0.00 [not in without-trade lineup].
    - Availability snapshots: Will Howard: Out.
  - **Regular W8** · lineup points Δ **0** · H2H actual 1 / without 1 (173.8 vs 145.1 → 173.8 vs 145.1); Median actual 1 / without 1 (173.8 vs 149.7 → 173.8 vs 149.7).
    - Actual starters: Dak Prescott (QB) 19.80 [QB], Ashton Jeanty (RB) 10.30 [RB], Bhayshul Tuten (RB) 29.90 [RB], Jaxon Smith-Njigba (WR) 23.80 [WR], Garrett Wilson (WR) 14.30 [WR], Jalen Coker (WR) 9.60 [WR], Colston Loveland (TE) 15.00 [TE], Michael Wilson (WR) 26.80 [FLEX], Luther Burden III (WR) 18.60 [FLEX], Parker Washington (WR) 3.60 [FLEX], Michael Penix Jr. (QB) 2.10 [SUPER_FLEX].
    - Modeled incoming: Will Howard (QB) 0.00 [not in modeled lineup]; lowest eligible actual starter Michael Penix Jr. (QB) 2.10.
    - Modeled outgoing: Jake Tonges (TE) 0.00 [not in without-trade lineup].
    - Availability snapshots: Will Howard: Out.
  - **Regular W9** · lineup points Δ **0** · H2H actual 0 / without 0 (129.58 vs 132.84 → 129.58 vs 132.84); Median actual 0 / without 0 (129.58 vs 134.04 → 129.58 vs 134.04).
    - Actual starters: Dak Prescott (QB) 19.50 [QB], Ashton Jeanty (RB) 7.00 [RB], Bhayshul Tuten (RB) 8.90 [RB], Jaxon Smith-Njigba (WR) 12.10 [WR], Luther Burden III (WR) 20.70 [WR], Jalen Coker (WR) 6.60 [WR], Colston Loveland (TE) 11.40 [TE], Michael Wilson (WR) 12.00 [FLEX], Tyler Higbee (TE) 2.80 [FLEX], Parker Washington (WR) 14.10 [FLEX], Michael Penix Jr. (QB) 14.48 [SUPER_FLEX].
    - Modeled incoming: Will Howard (QB) 0.00 [not in modeled lineup]; lowest eligible actual starter Tyler Higbee (TE) 2.80.
    - Modeled outgoing: Jake Tonges (TE) 0.00 [not in without-trade lineup].
    - Availability snapshots: Will Howard: Out.
  - **Regular W10** · lineup points Δ **0** · H2H actual 1 / without 1 (199.16 vs 81.88 → 199.16 vs 81.88); Median actual 1 / without 1 (199.16 vs 159.73 → 199.16 vs 159.73).
    - Actual starters: Dak Prescott (QB) 35.42 [QB], Ashton Jeanty (RB) 10.40 [RB], Bhayshul Tuten (RB) 20.30 [RB], Jaxon Smith-Njigba (WR) 31.10 [WR], Garrett Wilson (WR) 15.60 [WR], Jalen Coker (WR) 0.30 [WR], Tyler Higbee (TE) 12.20 [TE], Blake Corum (RB) 20.90 [FLEX], Jadarian Price (RB) 11.40 [FLEX], Parker Washington (WR) 28.20 [FLEX], Michael Penix Jr. (QB) 13.34 [SUPER_FLEX].
    - Modeled incoming: Will Howard (QB) 0.00 [not in modeled lineup]; lowest eligible actual starter Jalen Coker (WR) 0.30.
    - Modeled outgoing: Jake Tonges (TE) 0.00 [not in without-trade lineup].
    - Availability snapshots: Will Howard: Out.
  - **Regular W11** · lineup points Δ **0** · H2H actual 1 / without 1 (165.88 vs 147.78 → 165.88 vs 147.78); Median actual 1 / without 1 (165.88 vs 143.56 → 165.88 vs 143.56).
    - Actual starters: Dak Prescott (QB) 35.90 [QB], Ashton Jeanty (RB) 27.90 [RB], Bhayshul Tuten (RB) 8.30 [RB], Carnell Tate (WR) 13.80 [WR], Garrett Wilson (WR) 6.90 [WR], Jalen Coker (WR) 8.70 [WR], Colston Loveland (TE) 13.40 [TE], Luther Burden III (WR) 3.30 [FLEX], Omarion Hampton (RB) 10.30 [FLEX], Parker Washington (WR) 18.30 [FLEX], Baker Mayfield (QB) 19.08 [SUPER_FLEX].
    - Modeled incoming: Will Howard (QB) 0.00 [not in modeled lineup]; lowest eligible actual starter Luther Burden III (WR) 3.30.
    - Modeled outgoing: Jake Tonges (TE) 0.00 [not in without-trade lineup].
    - Availability snapshots: Will Howard: Out.
  - **Regular W12** · lineup points Δ **0** · H2H actual 1 / without 1 (180.06 vs 109.98 → 180.06 vs 109.98); Median actual 1 / without 1 (180.06 vs 149.73 → 180.06 vs 149.73).
    - Actual starters: Dak Prescott (QB) 26.54 [QB], Ashton Jeanty (RB) 13.80 [RB], Kimani Vidal (RB) 6.90 [RB], Carnell Tate (WR) 22.10 [WR], Garrett Wilson (WR) 11.40 [WR], Jaxon Smith-Njigba (WR) 26.80 [WR], Colston Loveland (TE) 0.00 [TE], Luther Burden III (WR) 7.50 [FLEX], Jalen Coker (WR) 28.20 [FLEX], Omarion Hampton (RB) 19.90 [FLEX], Baker Mayfield (QB) 16.92 [SUPER_FLEX].
    - Modeled incoming: Will Howard (QB) 0.00 [not in modeled lineup]; lowest eligible actual starter Colston Loveland (TE) 0.00.
    - Modeled outgoing: Jake Tonges (TE) 0.00 [not in without-trade lineup].
  - **Regular W13** · lineup points Δ **0** · H2H actual 0 / without 0 (111.92 vs 204.08 → 111.92 vs 204.08); Median actual 0 / without 0 (111.92 vs 142.01 → 111.92 vs 142.01).
    - Actual starters: Dak Prescott (QB) 9.82 [QB], Blake Corum (RB) 13.00 [RB], Travis Etienne Jr. (RB) 13.40 [RB], Carnell Tate (WR) 30.70 [WR], Luther Burden III (WR) 8.50 [WR], Jaxon Smith-Njigba (WR) 5.20 [WR], AJ Barner (TE) 17.10 [TE], Ryan Flournoy (WR) 7.30 [FLEX], Jalen Coker (WR) 2.00 [FLEX], Omarion Hampton (RB) 4.90 [FLEX], Michael Penix Jr. (QB) 0.00 [SUPER_FLEX].
    - Modeled incoming: Will Howard (QB) 0.00 [not in modeled lineup]; lowest eligible actual starter Michael Penix Jr. (QB) 0.00.
    - Modeled outgoing: Jake Tonges (TE) 0.00 [not in without-trade lineup].
  - **Regular W14** · lineup points Δ **0** · H2H actual 1 / without 1 (189.14 vs 181.86 → 189.14 vs 181.86); Median actual 1 / without 1 (189.14 vs 158.64 → 189.14 vs 158.64).
    - Actual starters: Baker Mayfield (QB) 28.24 [QB], Blake Corum (RB) 12.10 [RB], Travis Etienne Jr. (RB) 14.90 [RB], Carnell Tate (WR) 23.20 [WR], Luther Burden III (WR) 14.10 [WR], Jaxon Smith-Njigba (WR) 42.10 [WR], AJ Barner (TE) 2.50 [TE], Ashton Jeanty (RB) 12.50 [FLEX], Jalen Coker (WR) 17.00 [FLEX], Omarion Hampton (RB) 12.90 [FLEX], Garrett Wilson (WR) 9.60 [SUPER_FLEX].
    - Modeled incoming: Will Howard (QB) 0.00 [not in modeled lineup]; lowest eligible actual starter AJ Barner (TE) 2.50.
    - Modeled outgoing: Jake Tonges (TE) 0.00 [not in without-trade lineup].

### 2026-02-11 — Bye Week (B) vs Team 7 — No lineup change

- Trade: `1327100247960215552` · Bye Week acquired Jake Tonges from Team 7 for Will Howard.
- Standalone estimate: **0.0** over 28 covered games (gained 0, lost 0). Allocated wins: 0.
- Received: Jake Tonges. Observed incoming: Jake Tonges 0 starts / 16 bench / 0 starter pts.
  - **Regular W1** · lineup points Δ **0** · H2H actual 0 / without 0 (111.6 vs 143.6 → 111.6 vs 143.6); Median actual 0 / without 0 (111.6 vs 161.21 → 111.6 vs 161.21).
    - Actual starters: C.J. Stroud (QB) 16.46 [QB], Bijan Robinson (RB) 31.30 [RB], Emanuel Wilson (RB) 0.30 [RB], Devaughn Vele (WR) 19.90 [WR], Jerry Jeudy (WR) 4.60 [WR], Kayshon Boutte (WR) 3.10 [WR], Brenton Strange (TE) 11.30 [TE], DeMario Douglas (WR) 7.00 [FLEX], Mason Taylor (TE) 2.80 [FLEX], Greg Dulcich (TE) 4.80 [FLEX], Daniel Jones (QB) 10.04 [SUPER_FLEX].
    - Modeled incoming: Jake Tonges (TE) 0.00 [not in modeled lineup]; lowest eligible actual starter Emanuel Wilson (RB) 0.30.
    - Modeled outgoing: Will Howard (QB) 0.00 [not in without-trade lineup].
  - **Regular W2** · lineup points Δ **0** · H2H actual 0 / without 0 (83.02 vs 183.84 → 83.02 vs 183.84); Median actual 0 / without 0 (83.02 vs 147.24 → 83.02 vs 147.24).
    - Actual starters: C.J. Stroud (QB) 17.02 [QB], Bijan Robinson (RB) 11.10 [RB], Emanuel Wilson (RB) 9.20 [RB], Devaughn Vele (WR) 11.40 [WR], Jerry Jeudy (WR) 0.00 [WR], Kayshon Boutte (WR) 6.70 [WR], Brenton Strange (TE) 4.70 [TE], DeMario Douglas (WR) 1.90 [FLEX], Caleb Douglas (WR) 3.90 [FLEX], Greg Dulcich (TE) 4.70 [FLEX], Daniel Jones (QB) 12.40 [SUPER_FLEX].
    - Modeled incoming: Jake Tonges (TE) 0.00 [not in modeled lineup]; lowest eligible actual starter Jerry Jeudy (WR) 0.00.
    - Modeled outgoing: Will Howard (QB) 0.00 [not in without-trade lineup].
  - **Regular W3** · lineup points Δ **0** · H2H actual 0 / without 0 (93.78 vs 152.84 → 93.78 vs 152.84); Median actual 0 / without 0 (93.78 vs 152.45 → 93.78 vs 152.45).
    - Actual starters: C.J. Stroud (QB) 11.68 [QB], Bijan Robinson (RB) 35.30 [RB], Emanuel Wilson (RB) 1.40 [RB], Devaughn Vele (WR) 6.90 [WR], Jerry Jeudy (WR) 0.00 [WR], Kayshon Boutte (WR) 4.10 [WR], Brenton Strange (TE) 7.70 [TE], DeMario Douglas (WR) 4.80 [FLEX], Caleb Douglas (WR) 0.00 [FLEX], Greg Dulcich (TE) 13.00 [FLEX], Daniel Jones (QB) 8.90 [SUPER_FLEX].
    - Modeled incoming: Jake Tonges (TE) 0.00 [not in modeled lineup]; lowest eligible actual starter Caleb Douglas (WR) 0.00.
    - Modeled outgoing: Will Howard (QB) 0.00 [not in without-trade lineup].
  - **Regular W4** · lineup points Δ **0** · H2H actual 0 / without 0 (140.8 vs 151.4 → 140.8 vs 151.4); Median actual 0 / without 0 (140.8 vs 146.1 → 140.8 vs 146.1).
    - Actual starters: C.J. Stroud (QB) 23.08 [QB], Bijan Robinson (RB) 27.70 [RB], Emanuel Wilson (RB) 27.00 [RB], Devaughn Vele (WR) 17.40 [WR], Jerry Jeudy (WR) 6.60 [WR], Kayshon Boutte (WR) 6.60 [WR], Brenton Strange (TE) 20.00 [TE], DeMario Douglas (WR) 3.50 [FLEX], Caleb Douglas (WR) 0.00 [FLEX], Greg Dulcich (TE) 0.00 [FLEX], Daniel Jones (QB) 8.92 [SUPER_FLEX].
    - Modeled incoming: Jake Tonges (TE) 0.00 [not in modeled lineup]; lowest eligible actual starter Caleb Douglas (WR) 0.00.
    - Modeled outgoing: Will Howard (QB) 0.00 [not in without-trade lineup].
  - **Regular W5** · lineup points Δ **0** · H2H actual 0 / without 0 (133.62 vs 175.64 → 133.62 vs 175.64); Median actual 0 / without 0 (133.62 vs 165.71 → 133.62 vs 165.71).
    - Actual starters: C.J. Stroud (QB) 20.94 [QB], Bijan Robinson (RB) 15.80 [RB], Emanuel Wilson (RB) 13.20 [RB], Devaughn Vele (WR) 6.60 [WR], Isaiah Williams (WR) 2.90 [WR], Kayshon Boutte (WR) 6.80 [WR], Brenton Strange (TE) 17.30 [TE], DeMario Douglas (WR) 22.50 [FLEX], TreVeyon Henderson (RB) 4.80 [FLEX], Greg Dulcich (TE) 11.70 [FLEX], Daniel Jones (QB) 11.08 [SUPER_FLEX].
    - Modeled incoming: Jake Tonges (TE) 0.00 [not in modeled lineup]; lowest eligible actual starter Isaiah Williams (WR) 2.90.
    - Modeled outgoing: Will Howard (QB) 0.00 [not in without-trade lineup].
  - **Regular W6** · lineup points Δ **0** · H2H actual 0 / without 0 (107.24 vs 130.74 → 107.24 vs 130.74); Median actual 0 / without 0 (107.24 vs 136.14 → 107.24 vs 136.14).
    - Actual starters: C.J. Stroud (QB) 23.98 [QB], Bijan Robinson (RB) 7.30 [RB], Emanuel Wilson (RB) 5.20 [RB], Devaughn Vele (WR) 7.20 [WR], Isaiah Williams (WR) 0.40 [WR], Kayshon Boutte (WR) 3.60 [WR], Brenton Strange (TE) 11.90 [TE], DeMario Douglas (WR) 19.60 [FLEX], TreVeyon Henderson (RB) 3.00 [FLEX], Mason Taylor (TE) 9.30 [FLEX], Daniel Jones (QB) 15.76 [SUPER_FLEX].
    - Modeled incoming: Jake Tonges (TE) 0.00 [not in modeled lineup]; lowest eligible actual starter Isaiah Williams (WR) 0.40.
    - Modeled outgoing: Will Howard (QB) 0.00 [not in without-trade lineup].
    - Availability snapshots: Jake Tonges: IR.
  - **Regular W7** · lineup points Δ **0** · H2H actual 0 / without 0 (131.54 vs 159.9 → 131.54 vs 159.9); Median actual 0 / without 0 (131.54 vs 164.07 → 131.54 vs 164.07).
    - Actual starters: C.J. Stroud (QB) 16.52 [QB], Bijan Robinson (RB) 17.20 [RB], Emanuel Wilson (RB) 18.50 [RB], Devaughn Vele (WR) 16.40 [WR], DeMario Douglas (WR) 5.30 [WR], Konata Mumpfield (WR) 2.50 [WR], Greg Dulcich (TE) 16.10 [TE], Jonnu Smith (TE) 2.40 [FLEX], TreVeyon Henderson (RB) 4.30 [FLEX], Mason Taylor (TE) 27.70 [FLEX], Daniel Jones (QB) 4.62 [SUPER_FLEX].
    - Modeled incoming: Jake Tonges (TE) 0.00 [not in modeled lineup]; lowest eligible actual starter Jonnu Smith (TE) 2.40.
    - Modeled outgoing: Will Howard (QB) 0.00 [not in without-trade lineup].
    - Availability snapshots: Jake Tonges: IR.
  - **Regular W8** · lineup points Δ **0** · H2H actual 0 / without 0 (86.56 vs 91.56 → 86.56 vs 91.56); Median actual 0 / without 0 (86.56 vs 149.7 → 86.56 vs 149.7).
    - Actual starters: Daniel Jones (QB) 8.46 [QB], Bijan Robinson (RB) 7.60 [RB], Emanuel Wilson (RB) 0.00 [RB], Caleb Douglas (WR) 8.30 [WR], DeMario Douglas (WR) 16.60 [WR], Jerry Jeudy (WR) 0.00 [WR], Brenton Strange (TE) 8.50 [TE], Jonah Coleman (RB) 20.40 [FLEX], TreVeyon Henderson (RB) 0.00 [FLEX], Mason Taylor (TE) 6.40 [FLEX], Greg Dulcich (TE) 10.30 [SUPER_FLEX].
    - Modeled incoming: Jake Tonges (TE) 0.00 [not in modeled lineup]; lowest eligible actual starter Emanuel Wilson (RB) 0.00.
    - Modeled outgoing: Will Howard (QB) 0.00 [not in without-trade lineup].
    - Availability snapshots: Jake Tonges: IR.
  - **Regular W9** · lineup points Δ **0** · H2H actual 1 / without 1 (135.24 vs 96.78 → 135.24 vs 96.78); Median actual 1 / without 1 (135.24 vs 134.04 → 135.24 vs 134.04).
    - Actual starters: J.J. McCarthy (QB) 7.28 [QB], Bijan Robinson (RB) 26.70 [RB], Emanuel Wilson (RB) 0.00 [RB], Caleb Douglas (WR) 13.00 [WR], DeMario Douglas (WR) 15.20 [WR], Jerry Jeudy (WR) 5.70 [WR], Brenton Strange (TE) 5.20 [TE], Jonah Coleman (RB) 18.80 [FLEX], Greg Dulcich (TE) 4.40 [FLEX], Mason Taylor (TE) 2.60 [FLEX], C.J. Stroud (QB) 36.36 [SUPER_FLEX].
    - Modeled incoming: Jake Tonges (TE) 0.00 [not in modeled lineup]; lowest eligible actual starter Emanuel Wilson (RB) 0.00.
    - Modeled outgoing: Will Howard (QB) 0.00 [not in without-trade lineup].
    - Availability snapshots: Jake Tonges: IR.
  - **Regular W10** · lineup points Δ **0** · H2H actual 0 / without 0 (114.86 vs 191.48 → 114.86 vs 191.48); Median actual 0 / without 0 (114.86 vs 159.73 → 114.86 vs 159.73).
    - Actual starters: J.J. McCarthy (QB) 18.12 [QB], Bijan Robinson (RB) 17.70 [RB], Seth McGowan (RB) 13.70 [RB], Caleb Douglas (WR) 10.10 [WR], DeMario Douglas (WR) 1.40 [WR], Devaughn Vele (WR) 3.40 [WR], Brenton Strange (TE) 9.90 [TE], Konata Mumpfield (WR) 11.10 [FLEX], Greg Dulcich (TE) 0.00 [FLEX], Mason Taylor (TE) 8.00 [FLEX], C.J. Stroud (QB) 21.44 [SUPER_FLEX].
    - Modeled incoming: Jake Tonges (TE) 0.00 [not in modeled lineup]; lowest eligible actual starter Greg Dulcich (TE) 0.00.
    - Modeled outgoing: Will Howard (QB) 0.00 [not in without-trade lineup].
    - Availability snapshots: Jake Tonges: IR.
  - **Regular W11** · lineup points Δ **0** · H2H actual 0 / without 0 (124.68 vs 145.78 → 124.68 vs 145.78); Median actual 0 / without 0 (124.68 vs 143.56 → 124.68 vs 143.56).
    - Actual starters: J.J. McCarthy (QB) 14.22 [QB], Jonah Coleman (RB) 34.90 [RB], Seth McGowan (RB) 1.80 [RB], Caleb Douglas (WR) 5.00 [WR], Kayshon Boutte (WR) 12.00 [WR], Devaughn Vele (WR) 14.60 [WR], Brenton Strange (TE) 6.10 [TE], Emari Demercado (RB) 4.90 [FLEX], Greg Dulcich (TE) 4.20 [FLEX], Mason Taylor (TE) 5.50 [FLEX], C.J. Stroud (QB) 21.46 [SUPER_FLEX].
    - Modeled incoming: Jake Tonges (TE) 0.00 [not in modeled lineup]; lowest eligible actual starter Seth McGowan (RB) 1.80.
    - Modeled outgoing: Will Howard (QB) 0.00 [not in without-trade lineup].
    - Availability snapshots: Jake Tonges: IR.
  - **Regular W12** · lineup points Δ **0** · H2H actual 0 / without 0 (154.26 vs 203.54 → 154.26 vs 203.54); Median actual 1 / without 1 (154.26 vs 149.73 → 154.26 vs 149.73).
    - Actual starters: J.J. McCarthy (QB) 13.62 [QB], Jonah Coleman (RB) 15.20 [RB], Bijan Robinson (RB) 26.30 [RB], Caleb Douglas (WR) 7.90 [WR], Kayshon Boutte (WR) 0.00 [WR], Devaughn Vele (WR) 11.70 [WR], Brenton Strange (TE) 13.30 [TE], Konata Mumpfield (WR) 10.90 [FLEX], Greg Dulcich (TE) 21.30 [FLEX], Mason Taylor (TE) 9.50 [FLEX], C.J. Stroud (QB) 24.54 [SUPER_FLEX].
    - Modeled incoming: Jake Tonges (TE) 0.00 [not in modeled lineup]; lowest eligible actual starter Kayshon Boutte (WR) 0.00.
    - Modeled outgoing: Will Howard (QB) 0.00 [not in without-trade lineup].
    - Availability snapshots: Jake Tonges: IR.
  - **Regular W13** · lineup points Δ **0** · H2H actual 0 / without 0 (123.34 vs 160.4 → 123.34 vs 160.4); Median actual 0 / without 0 (123.34 vs 142.01 → 123.34 vs 142.01).
    - Actual starters: J.J. McCarthy (QB) 16.02 [QB], Jonah Coleman (RB) 16.30 [RB], Bijan Robinson (RB) 15.20 [RB], Caleb Douglas (WR) 11.00 [WR], DeMario Douglas (WR) 12.60 [WR], Devaughn Vele (WR) 12.00 [WR], Darnell Washington (TE) 6.90 [TE], Konata Mumpfield (WR) 6.30 [FLEX], Greg Dulcich (TE) 5.00 [FLEX], Jerry Jeudy (WR) 9.20 [FLEX], C.J. Stroud (QB) 12.82 [SUPER_FLEX].
    - Modeled incoming: Jake Tonges (TE) 0.00 [not in modeled lineup]; lowest eligible actual starter Greg Dulcich (TE) 5.00.
    - Modeled outgoing: Will Howard (QB) 0.00 [not in without-trade lineup].
    - Availability snapshots: Jake Tonges: IR.
  - **Regular W14** · lineup points Δ **0** · H2H actual 0 / without 0 (109.8 vs 151.98 → 109.8 vs 151.98); Median actual 0 / without 0 (109.8 vs 158.64 → 109.8 vs 158.64).
    - Actual starters: J.J. McCarthy (QB) 13.14 [QB], Jonah Coleman (RB) 10.90 [RB], Bijan Robinson (RB) 14.40 [RB], Caleb Douglas (WR) 12.40 [WR], DeMario Douglas (WR) 8.10 [WR], Devaughn Vele (WR) 6.10 [WR], Greg Dulcich (TE) 9.40 [TE], Konata Mumpfield (WR) 9.70 [FLEX], Mason Taylor (TE) 11.40 [FLEX], Brenton Strange (TE) 0.00 [FLEX], C.J. Stroud (QB) 14.26 [SUPER_FLEX].
    - Modeled incoming: Jake Tonges (TE) 0.00 [not in modeled lineup]; lowest eligible actual starter Brenton Strange (TE) 0.00.
    - Modeled outgoing: Will Howard (QB) 0.00 [not in without-trade lineup].
    - Availability snapshots: Jake Tonges: IR.

### 2026-02-10 — Team 7 (A) vs Salt Factory — Lineup points changed, but no game result flipped

- Trade: `1327088105961828352` · Salt Factory acquired Marvin Mims Jr., a 2026 3rd (Carson Beck) and a 2026 4th (Oscar Delp) from Team 7 for a 2026 1st (Jadarian Price).
- Standalone estimate: **0.0** over 28 covered games (gained 0, lost 0). Allocated wins: 0.
- Received: 2026 1st (Jadarian Price). Observed incoming: no incoming players.
  - **Regular W1** · lineup points Δ **0** · H2H actual 1 / without 1 (162.64 vs 86.24 → 162.64 vs 86.24); Median actual 1 / without 1 (162.64 vs 161.21 → 162.64 vs 161.21).
    - Actual starters: Baker Mayfield (QB) 11.64 [QB], Travis Etienne Jr. (RB) 14.80 [RB], Omarion Hampton (RB) 8.30 [RB], Jaxon Smith-Njigba (WR) 26.20 [WR], Garrett Wilson (WR) 13.90 [WR], Jalen Coker (WR) 33.80 [WR], Colston Loveland (TE) 0.00 [TE], Parker Washington (WR) 19.30 [FLEX], Luther Burden III (WR) 9.50 [FLEX], Bhayshul Tuten (RB) 9.80 [FLEX], Dak Prescott (QB) 15.40 [SUPER_FLEX].
    - Modeled outgoing: Marvin Mims Jr. (WR) 0.00 [not in without-trade lineup].
  - **Regular W2** · lineup points Δ **0** · H2H actual 1 / without 1 (164.64 vs 128.58 → 164.64 vs 128.58); Median actual 1 / without 1 (164.64 vs 147.24 → 164.64 vs 147.24).
    - Actual starters: Baker Mayfield (QB) 13.18 [QB], Ashton Jeanty (RB) 10.30 [RB], Omarion Hampton (RB) 17.50 [RB], Jaxon Smith-Njigba (WR) 42.50 [WR], Garrett Wilson (WR) 16.70 [WR], Jalen Coker (WR) 14.60 [WR], Colston Loveland (TE) 1.80 [TE], Luther Burden III (WR) 6.20 [FLEX], Travis Etienne Jr. (RB) 7.10 [FLEX], Jadarian Price (RB) 5.00 [FLEX], Dak Prescott (QB) 29.76 [SUPER_FLEX].
    - Modeled outgoing: Marvin Mims Jr. (WR) 0.00 [not in without-trade lineup].
  - **Regular W3** · lineup points Δ **0** · H2H actual 1 / without 1 (167.48 vs 133.64 → 167.48 vs 133.64); Median actual 1 / without 1 (167.48 vs 152.45 → 167.48 vs 152.45).
    - Actual starters: Baker Mayfield (QB) 12.28 [QB], Ashton Jeanty (RB) 12.30 [RB], Omarion Hampton (RB) 5.60 [RB], Jaxon Smith-Njigba (WR) 35.36 [WR], Garrett Wilson (WR) 26.70 [WR], Jalen Coker (WR) 3.80 [WR], Colston Loveland (TE) 9.10 [TE], Parker Washington (WR) 13.00 [FLEX], Michael Wilson (WR) 25.90 [FLEX], Jaylin Noel (WR) 4.50 [FLEX], Dak Prescott (QB) 18.94 [SUPER_FLEX].
    - Modeled outgoing: Marvin Mims Jr. (WR) 0.00 [not in without-trade lineup].
  - **Regular W4** · lineup points Δ **0** · H2H actual 0 / without 0 (123.42 vs 138.48 → 123.42 vs 138.48); Median actual 0 / without 0 (123.42 vs 146.1 → 123.42 vs 146.1).
    - Actual starters: Dak Prescott (QB) 18.10 [QB], Ashton Jeanty (RB) 18.60 [RB], Bhayshul Tuten (RB) 11.10 [RB], Jaxon Smith-Njigba (WR) 12.60 [WR], Garrett Wilson (WR) 5.70 [WR], Parker Washington (WR) 2.00 [WR], Colston Loveland (TE) 14.70 [TE], Jalen Coker (WR) 0.00 [FLEX], Michael Wilson (WR) 16.50 [FLEX], Luther Burden III (WR) 11.40 [FLEX], Michael Penix Jr. (QB) 12.72 [SUPER_FLEX].
    - Modeled outgoing: Marvin Mims Jr. (WR) 0.00 [not in without-trade lineup].
  - **Regular W5** · lineup points Δ **0** · H2H actual 0 / without 0 (161.96 vs 193.46 → 161.96 vs 193.46); Median actual 0 / without 0 (161.96 vs 165.71 → 161.96 vs 165.71).
    - Actual starters: Dak Prescott (QB) 14.64 [QB], Ashton Jeanty (RB) 10.70 [RB], Bhayshul Tuten (RB) 11.60 [RB], Jaxon Smith-Njigba (WR) 22.80 [WR], Garrett Wilson (WR) 23.40 [WR], Parker Washington (WR) 30.40 [WR], Colston Loveland (TE) 4.90 [TE], Michael Wilson (WR) 7.28 [FLEX], Carnell Tate (WR) 1.60 [FLEX], Luther Burden III (WR) 8.90 [FLEX], Jameis Winston (QB) 25.74 [SUPER_FLEX].
    - Modeled outgoing: Marvin Mims Jr. (WR) 2.90 [not in without-trade lineup].
  - **Regular W6** · lineup points Δ **0** · H2H actual 1 / without 1 (194.52 vs 73.72 → 194.52 vs 73.72); Median actual 1 / without 1 (194.52 vs 136.14 → 194.52 vs 136.14).
    - Actual starters: Dak Prescott (QB) 13.02 [QB], Ashton Jeanty (RB) 15.80 [RB], Bhayshul Tuten (RB) 24.70 [RB], Jaxon Smith-Njigba (WR) 25.40 [WR], Garrett Wilson (WR) 8.40 [WR], Parker Washington (WR) 10.40 [WR], Colston Loveland (TE) 21.50 [TE], Jalen Coker (WR) 15.70 [FLEX], Carnell Tate (WR) 19.00 [FLEX], Luther Burden III (WR) 17.50 [FLEX], Michael Penix Jr. (QB) 23.10 [SUPER_FLEX].
    - Modeled outgoing: Marvin Mims Jr. (WR) 3.30 [not in without-trade lineup].
  - **Regular W7** · lineup points Δ **0** · H2H actual 1 / without 1 (159.9 vs 131.54 → 159.9 vs 131.54); Median actual 0 / without 0 (159.9 vs 164.07 → 159.9 vs 164.07).
    - Actual starters: Dak Prescott (QB) 23.28 [QB], Ashton Jeanty (RB) 21.60 [RB], Blake Corum (RB) 17.10 [RB], Jaxon Smith-Njigba (WR) 31.30 [WR], Garrett Wilson (WR) 4.60 [WR], Jaylin Noel (WR) 1.70 [WR], Tyler Higbee (TE) 4.40 [TE], Jalen Coker (WR) 1.90 [FLEX], Carnell Tate (WR) 9.90 [FLEX], Luther Burden III (WR) 23.70 [FLEX], Michael Penix Jr. (QB) 20.42 [SUPER_FLEX].
    - Modeled outgoing: Marvin Mims Jr. (WR) 7.60 [not in without-trade lineup].
  - **Regular W8** · lineup points Δ **0** · H2H actual 1 / without 1 (173.8 vs 145.1 → 173.8 vs 145.1); Median actual 1 / without 1 (173.8 vs 149.7 → 173.8 vs 149.7).
    - Actual starters: Dak Prescott (QB) 19.80 [QB], Ashton Jeanty (RB) 10.30 [RB], Bhayshul Tuten (RB) 29.90 [RB], Jaxon Smith-Njigba (WR) 23.80 [WR], Garrett Wilson (WR) 14.30 [WR], Jalen Coker (WR) 9.60 [WR], Colston Loveland (TE) 15.00 [TE], Michael Wilson (WR) 26.80 [FLEX], Luther Burden III (WR) 18.60 [FLEX], Parker Washington (WR) 3.60 [FLEX], Michael Penix Jr. (QB) 2.10 [SUPER_FLEX].
    - Modeled outgoing: Marvin Mims Jr. (WR) 4.90 [not in without-trade lineup].
  - **Regular W9** · lineup points Δ **0** · H2H actual 0 / without 0 (129.58 vs 132.84 → 129.58 vs 132.84); Median actual 0 / without 0 (129.58 vs 134.04 → 129.58 vs 134.04).
    - Actual starters: Dak Prescott (QB) 19.50 [QB], Ashton Jeanty (RB) 7.00 [RB], Bhayshul Tuten (RB) 8.90 [RB], Jaxon Smith-Njigba (WR) 12.10 [WR], Luther Burden III (WR) 20.70 [WR], Jalen Coker (WR) 6.60 [WR], Colston Loveland (TE) 11.40 [TE], Michael Wilson (WR) 12.00 [FLEX], Tyler Higbee (TE) 2.80 [FLEX], Parker Washington (WR) 14.10 [FLEX], Michael Penix Jr. (QB) 14.48 [SUPER_FLEX].
    - Modeled outgoing: Marvin Mims Jr. (WR) 1.50 [not in without-trade lineup].
  - **Regular W10** · lineup points Δ **0** · H2H actual 1 / without 1 (199.16 vs 81.88 → 199.16 vs 81.88); Median actual 1 / without 1 (199.16 vs 159.73 → 199.16 vs 159.73).
    - Actual starters: Dak Prescott (QB) 35.42 [QB], Ashton Jeanty (RB) 10.40 [RB], Bhayshul Tuten (RB) 20.30 [RB], Jaxon Smith-Njigba (WR) 31.10 [WR], Garrett Wilson (WR) 15.60 [WR], Jalen Coker (WR) 0.30 [WR], Tyler Higbee (TE) 12.20 [TE], Blake Corum (RB) 20.90 [FLEX], Jadarian Price (RB) 11.40 [FLEX], Parker Washington (WR) 28.20 [FLEX], Michael Penix Jr. (QB) 13.34 [SUPER_FLEX].
    - Modeled outgoing: Marvin Mims Jr. (WR) 0.00 [not in without-trade lineup].
  - **Regular W11** · lineup points Δ **0** · H2H actual 1 / without 1 (165.88 vs 147.78 → 165.88 vs 147.78); Median actual 1 / without 1 (165.88 vs 143.56 → 165.88 vs 143.56).
    - Actual starters: Dak Prescott (QB) 35.90 [QB], Ashton Jeanty (RB) 27.90 [RB], Bhayshul Tuten (RB) 8.30 [RB], Carnell Tate (WR) 13.80 [WR], Garrett Wilson (WR) 6.90 [WR], Jalen Coker (WR) 8.70 [WR], Colston Loveland (TE) 13.40 [TE], Luther Burden III (WR) 3.30 [FLEX], Omarion Hampton (RB) 10.30 [FLEX], Parker Washington (WR) 18.30 [FLEX], Baker Mayfield (QB) 19.08 [SUPER_FLEX].
    - Modeled outgoing: Marvin Mims Jr. (WR) 5.70 [not in without-trade lineup].
  - **Regular W12** · lineup points Δ **0** · H2H actual 1 / without 1 (180.06 vs 109.98 → 180.06 vs 109.98); Median actual 1 / without 1 (180.06 vs 149.73 → 180.06 vs 149.73).
    - Actual starters: Dak Prescott (QB) 26.54 [QB], Ashton Jeanty (RB) 13.80 [RB], Kimani Vidal (RB) 6.90 [RB], Carnell Tate (WR) 22.10 [WR], Garrett Wilson (WR) 11.40 [WR], Jaxon Smith-Njigba (WR) 26.80 [WR], Colston Loveland (TE) 0.00 [TE], Luther Burden III (WR) 7.50 [FLEX], Jalen Coker (WR) 28.20 [FLEX], Omarion Hampton (RB) 19.90 [FLEX], Baker Mayfield (QB) 16.92 [SUPER_FLEX].
    - Modeled outgoing: Marvin Mims Jr. (WR) -0.20 [not in without-trade lineup].
  - **Regular W13** · lineup points Δ **-0.9** · H2H actual 0 / without 0 (111.92 vs 204.08 → 112.82 vs 204.08); Median actual 0 / without 0 (111.92 vs 142.01 → 112.82 vs 142.01).
    - Actual starters: Dak Prescott (QB) 9.82 [QB], Blake Corum (RB) 13.00 [RB], Travis Etienne Jr. (RB) 13.40 [RB], Carnell Tate (WR) 30.70 [WR], Luther Burden III (WR) 8.50 [WR], Jaxon Smith-Njigba (WR) 5.20 [WR], AJ Barner (TE) 17.10 [TE], Ryan Flournoy (WR) 7.30 [FLEX], Jalen Coker (WR) 2.00 [FLEX], Omarion Hampton (RB) 4.90 [FLEX], Michael Penix Jr. (QB) 0.00 [SUPER_FLEX].
    - Modeled outgoing: Marvin Mims Jr. (WR) 5.80 [would start without trade] replaced by Omarion Hampton (RB) 4.90.
  - **Regular W14** · lineup points Δ **0** · H2H actual 1 / without 1 (189.14 vs 181.86 → 189.14 vs 181.86); Median actual 1 / without 1 (189.14 vs 158.64 → 189.14 vs 158.64).
    - Actual starters: Baker Mayfield (QB) 28.24 [QB], Blake Corum (RB) 12.10 [RB], Travis Etienne Jr. (RB) 14.90 [RB], Carnell Tate (WR) 23.20 [WR], Luther Burden III (WR) 14.10 [WR], Jaxon Smith-Njigba (WR) 42.10 [WR], AJ Barner (TE) 2.50 [TE], Ashton Jeanty (RB) 12.50 [FLEX], Jalen Coker (WR) 17.00 [FLEX], Omarion Hampton (RB) 12.90 [FLEX], Garrett Wilson (WR) 9.60 [SUPER_FLEX].
    - Modeled outgoing: Marvin Mims Jr. (WR) 0.00 [not in without-trade lineup].

### 2026-02-10 — Salt Factory (B) vs Team 7 — Lineup points changed, but no game result flipped

- Trade: `1327088105961828352` · Salt Factory acquired Marvin Mims Jr., a 2026 3rd (Carson Beck) and a 2026 4th (Oscar Delp) from Team 7 for a 2026 1st (Jadarian Price).
- Standalone estimate: **0.0** over 28 covered games (gained 0, lost 0). Allocated wins: 0.
- Received: Marvin Mims Jr., 2026 3rd (Carson Beck), 2026 4th (Oscar Delp). Observed incoming: Marvin Mims Jr. 0 starts / 16 bench / 0 starter pts.
  - **Regular W1** · lineup points Δ **0** · H2H actual 0 / without 0 (159.78 vs 185.76 → 159.78 vs 185.76); Median actual 0 / without 0 (159.78 vs 161.21 → 159.78 vs 161.21).
    - Actual starters: Cam Ward (QB) 11.70 [QB], D'Andre Swift (RB) 32.40 [RB], De'Von Achane (RB) 10.60 [RB], CeeDee Lamb (WR) 15.40 [WR], Davante Adams (WR) 5.60 [WR], Zay Flowers (WR) 26.00 [WR], Kyle Pitts Sr. (TE) 0.00 [TE], MarShawn Lloyd (RB) 3.70 [FLEX], Deebo Samuel Sr. (WR) 18.00 [FLEX], Juwan Johnson (TE) 15.90 [FLEX], Jordan Love (QB) 20.48 [SUPER_FLEX].
    - Modeled incoming: Marvin Mims Jr. (WR) 0.00 [not in modeled lineup]; lowest eligible actual starter Kyle Pitts Sr. (TE) 0.00.
  - **Regular W2** · lineup points Δ **0** · H2H actual 1 / without 1 (183.84 vs 83.02 → 183.84 vs 83.02); Median actual 1 / without 1 (183.84 vs 147.24 → 183.84 vs 147.24).
    - Actual starters: Jayden Daniels (QB) 14.74 [QB], D'Andre Swift (RB) 12.90 [RB], De'Von Achane (RB) 12.30 [RB], CeeDee Lamb (WR) 35.30 [WR], Davante Adams (WR) 39.50 [WR], Stefon Diggs (WR) 21.70 [WR], Kyle Pitts Sr. (TE) 3.00 [TE], MarShawn Lloyd (RB) 8.60 [FLEX], Pat Freiermuth (TE) 9.40 [FLEX], Juwan Johnson (TE) 12.60 [FLEX], Jordan Love (QB) 13.80 [SUPER_FLEX].
    - Modeled incoming: Marvin Mims Jr. (WR) 0.00 [not in modeled lineup]; lowest eligible actual starter Kyle Pitts Sr. (TE) 3.00.
  - **Regular W3** · lineup points Δ **0** · H2H actual 0 / without 0 (147.52 vs 163.04 → 147.52 vs 163.04); Median actual 0 / without 0 (147.52 vs 152.45 → 147.52 vs 152.45).
    - Actual starters: Cam Ward (QB) 10.44 [QB], D'Andre Swift (RB) 10.80 [RB], De'Von Achane (RB) 1.70 [RB], CeeDee Lamb (WR) 20.20 [WR], Davante Adams (WR) 20.70 [WR], Zay Flowers (WR) 15.40 [WR], Oronde Gadsden (TE) 0.00 [TE], Deebo Samuel Sr. (WR) 15.40 [FLEX], Pat Freiermuth (TE) 6.10 [FLEX], Juwan Johnson (TE) 27.30 [FLEX], Jordan Love (QB) 19.48 [SUPER_FLEX].
    - Modeled incoming: Marvin Mims Jr. (WR) 0.00 [not in modeled lineup]; lowest eligible actual starter Oronde Gadsden (TE) 0.00.
  - **Regular W4** · lineup points Δ **0** · H2H actual 1 / without 1 (186.96 vs 129.2 → 186.96 vs 129.2); Median actual 1 / without 1 (186.96 vs 146.1 → 186.96 vs 146.1).
    - Actual starters: Cam Ward (QB) 16.58 [QB], D'Andre Swift (RB) 7.40 [RB], Alvin Kamara (RB) 22.80 [RB], CeeDee Lamb (WR) 41.30 [WR], Davante Adams (WR) 7.20 [WR], Zay Flowers (WR) 25.80 [WR], Juwan Johnson (TE) 14.90 [TE], Pat Freiermuth (TE) 12.20 [FLEX], Jameson Williams (WR) 16.20 [FLEX], Stefon Diggs (WR) 8.50 [FLEX], Jordan Love (QB) 14.08 [SUPER_FLEX].
    - Modeled incoming: Marvin Mims Jr. (WR) 0.00 [not in modeled lineup]; lowest eligible actual starter Davante Adams (WR) 7.20.
  - **Regular W5** · lineup points Δ **0** · H2H actual 1 / without 1 (160.64 vs 111.46 → 160.64 vs 111.46); Median actual 0 / without 0 (160.64 vs 165.71 → 160.64 vs 165.71).
    - Actual starters: Jayden Daniels (QB) 32.26 [QB], D'Andre Swift (RB) 17.30 [RB], Alvin Kamara (RB) 2.60 [RB], CeeDee Lamb (WR) 2.90 [WR], Davante Adams (WR) 22.10 [WR], Zay Flowers (WR) 14.60 [WR], Juwan Johnson (TE) 7.60 [TE], Deebo Samuel Sr. (WR) 2.50 [FLEX], Jameson Williams (WR) 18.70 [FLEX], Ollie Gordon II (RB) 14.80 [FLEX], Jordan Love (QB) 25.28 [SUPER_FLEX].
    - Modeled incoming: Marvin Mims Jr. (WR) 2.90 [not in modeled lineup]; lowest eligible actual starter Deebo Samuel Sr. (WR) 2.50.
  - **Regular W6** · lineup points Δ **0** · H2H actual 1 / without 1 (146.34 vs 120.72 → 146.34 vs 120.72); Median actual 1 / without 1 (146.34 vs 136.14 → 146.34 vs 136.14).
    - Actual starters: Jayden Daniels (QB) 21.00 [QB], D'Andre Swift (RB) 23.00 [RB], Alvin Kamara (RB) 14.90 [RB], CeeDee Lamb (WR) 16.00 [WR], Davante Adams (WR) 6.90 [WR], Zay Flowers (WR) 12.70 [WR], Juwan Johnson (TE) 0.00 [TE], MarShawn Lloyd (RB) 1.00 [FLEX], Pat Freiermuth (TE) 4.10 [FLEX], Kyle Pitts Sr. (TE) 25.50 [FLEX], Jordan Love (QB) 21.24 [SUPER_FLEX].
    - Modeled incoming: Marvin Mims Jr. (WR) 3.30 [not in modeled lineup]; lowest eligible actual starter Juwan Johnson (TE) 0.00.
  - **Regular W7** · lineup points Δ **0** · H2H actual 1 / without 1 (199.94 vs 163.2 → 199.94 vs 163.2); Median actual 1 / without 1 (199.94 vs 164.07 → 199.94 vs 164.07).
    - Actual starters: Geno Smith (QB) 24.48 [QB], D'Andre Swift (RB) 19.00 [RB], Josh Jacobs (RB) 20.10 [RB], CeeDee Lamb (WR) 24.40 [WR], Jameson Williams (WR) 26.10 [WR], Zay Flowers (WR) 27.70 [WR], Juwan Johnson (TE) 2.20 [TE], Ollie Gordon II (RB) 17.30 [FLEX], Pat Freiermuth (TE) 5.00 [FLEX], Kyle Pitts Sr. (TE) 15.70 [FLEX], Jordan Love (QB) 17.96 [SUPER_FLEX].
    - Modeled incoming: Marvin Mims Jr. (WR) 7.60 [not in modeled lineup]; lowest eligible actual starter Juwan Johnson (TE) 2.20.
  - **Regular W8** · lineup points Δ **0** · H2H actual 1 / without 1 (154.3 vs 144.12 → 154.3 vs 144.12); Median actual 1 / without 1 (154.3 vs 149.7 → 154.3 vs 149.7).
    - Actual starters: Jayden Daniels (QB) 14.98 [QB], D'Andre Swift (RB) 27.90 [RB], Josh Jacobs (RB) 23.20 [RB], CeeDee Lamb (WR) 12.80 [WR], Jameson Williams (WR) 17.00 [WR], Zay Flowers (WR) 0.00 [WR], Pat Freiermuth (TE) 12.60 [TE], Ollie Gordon II (RB) 6.90 [FLEX], Stefon Diggs (WR) 12.80 [FLEX], Kyle Pitts Sr. (TE) 3.60 [FLEX], Jordan Love (QB) 22.52 [SUPER_FLEX].
    - Modeled incoming: Marvin Mims Jr. (WR) 4.90 [not in modeled lineup]; lowest eligible actual starter Zay Flowers (WR) 0.00.
    - Availability snapshots: Marvin Mims Jr.: Questionable.
  - **Regular W9** · lineup points Δ **0** · H2H actual 1 / without 1 (132.84 vs 129.58 → 132.84 vs 129.58); Median actual 0 / without 0 (132.84 vs 134.04 → 132.84 vs 134.04).
    - Actual starters: Jayden Daniels (QB) 14.56 [QB], D'Andre Swift (RB) 3.10 [RB], Josh Jacobs (RB) 0.50 [RB], CeeDee Lamb (WR) 33.50 [WR], Jameson Williams (WR) 5.00 [WR], Zay Flowers (WR) 5.30 [WR], Juwan Johnson (TE) 12.40 [TE], Ollie Gordon II (RB) 7.40 [FLEX], Kyle Pitts Sr. (TE) 6.80 [FLEX], Stefon Diggs (WR) 8.10 [FLEX], Jordan Love (QB) 36.18 [SUPER_FLEX].
    - Modeled incoming: Marvin Mims Jr. (WR) 1.50 [not in modeled lineup]; lowest eligible actual starter Josh Jacobs (RB) 0.50.
  - **Regular W10** · lineup points Δ **0** · H2H actual 0 / without 0 (144.86 vs 174.6 → 144.86 vs 174.6); Median actual 0 / without 0 (144.86 vs 159.73 → 144.86 vs 159.73).
    - Actual starters: Jayden Daniels (QB) 22.76 [QB], Zach Charbonnet (RB) 9.40 [RB], Rachaad White (RB) 6.20 [RB], CeeDee Lamb (WR) 20.20 [WR], Jameson Williams (WR) 9.00 [WR], Zay Flowers (WR) 11.40 [WR], Juwan Johnson (TE) 5.80 [TE], Ollie Gordon II (RB) 15.50 [FLEX], Stefon Diggs (WR) 20.30 [FLEX], Pat Freiermuth (TE) 12.50 [FLEX], Jordan Love (QB) 11.80 [SUPER_FLEX].
    - Modeled incoming: Marvin Mims Jr. (WR) 0.00 [not in modeled lineup]; lowest eligible actual starter Juwan Johnson (TE) 5.80.
  - **Regular W11** · lineup points Δ **0** · H2H actual 1 / without 1 (145.78 vs 124.68 → 145.78 vs 124.68); Median actual 1 / without 1 (145.78 vs 143.56 → 145.78 vs 143.56).
    - Actual starters: Jayden Daniels (QB) 17.06 [QB], D'Andre Swift (RB) 11.90 [RB], Rachaad White (RB) 0.00 [RB], CeeDee Lamb (WR) 30.20 [WR], Jameson Williams (WR) 19.30 [WR], Zay Flowers (WR) 16.40 [WR], Juwan Johnson (TE) 0.00 [TE], Ollie Gordon II (RB) 8.70 [FLEX], Stefon Diggs (WR) 8.50 [FLEX], Pat Freiermuth (TE) 11.50 [FLEX], Cam Ward (QB) 22.22 [SUPER_FLEX].
    - Modeled incoming: Marvin Mims Jr. (WR) 5.70 [not in modeled lineup]; lowest eligible actual starter Juwan Johnson (TE) 0.00.
  - **Regular W12** · lineup points Δ **0** · H2H actual 1 / without 1 (146.82 vs 145.9 → 146.82 vs 145.9); Median actual 0 / without 0 (146.82 vs 149.73 → 146.82 vs 149.73).
    - Actual starters: Jayden Daniels (QB) 8.10 [QB], Rachaad White (RB) 2.60 [RB], D'Andre Swift (RB) 29.20 [RB], CeeDee Lamb (WR) 20.40 [WR], Jameson Williams (WR) 14.00 [WR], Zay Flowers (WR) 22.00 [WR], Pat Freiermuth (TE) 1.60 [TE], Ollie Gordon II (RB) 18.30 [FLEX], Stefon Diggs (WR) 13.60 [FLEX], Kyle Pitts Sr. (TE) 6.40 [FLEX], Jordan Love (QB) 10.62 [SUPER_FLEX].
    - Modeled incoming: Marvin Mims Jr. (WR) -0.20 [not in modeled lineup]; lowest eligible actual starter Pat Freiermuth (TE) 1.60.
  - **Regular W13** · lineup points Δ **1.9** · H2H actual 1 / without 1 (111.66 vs 71.56 → 109.76 vs 71.56); Median actual 0 / without 0 (111.66 vs 142.01 → 109.76 vs 142.01).
    - Actual starters: Jayden Daniels (QB) 0.40 [QB], Josh Jacobs (RB) 10.70 [RB], D'Andre Swift (RB) 3.50 [RB], CeeDee Lamb (WR) 20.90 [WR], Jameson Williams (WR) 3.40 [WR], Stefon Diggs (WR) 6.00 [WR], Pat Freiermuth (TE) 14.80 [TE], Eli Raridon (TE) 15.10 [FLEX], Chris Rodriguez Jr. (RB) 3.20 [FLEX], Kyle Pitts Sr. (TE) 8.90 [FLEX], Jordan Love (QB) 24.76 [SUPER_FLEX].
    - Modeled incoming: Marvin Mims Jr. (WR) 5.80 [modeled WR] displaced Kevin Coleman Jr. (WR) 3.90; lowest eligible actual starter Jayden Daniels (QB) 0.40.
  - **Regular W14** · lineup points Δ **0** · H2H actual 0 / without 0 (153.52 vs 178.46 → 153.52 vs 178.46); Median actual 0 / without 0 (153.52 vs 158.64 → 153.52 vs 158.64).
    - Actual starters: Cam Ward (QB) 21.54 [QB], Josh Jacobs (RB) 18.10 [RB], Chris Rodriguez Jr. (RB) 0.00 [RB], Zay Flowers (WR) 18.80 [WR], Jameson Williams (WR) 31.50 [WR], Stefon Diggs (WR) 8.80 [WR], Pat Freiermuth (TE) 11.20 [TE], Eli Raridon (TE) 0.00 [FLEX], Rashee Rice (WR) 5.50 [FLEX], Kyle Pitts Sr. (TE) 8.80 [FLEX], Jordan Love (QB) 29.28 [SUPER_FLEX].
    - Modeled incoming: Marvin Mims Jr. (WR) 0.00 [not in modeled lineup]; lowest eligible actual starter Chris Rodriguez Jr. (RB) 0.00.

### 2026-10-09 — Skat Pack (A) vs The Gambler — Lineup points changed, but no game result flipped

- Trade: `1414399992222801920` · Skat Pack acquired Deshaun Watson from The Gambler for Kirk Cousins.
- Standalone estimate: **0.0** over 19 covered games (gained 0, lost 0). Allocated wins: 0.15952380952380985.
- Received: Deshaun Watson. Observed incoming: Deshaun Watson 3 starts / 9 bench / 49.24 starter pts.
  - **Regular W6** · lineup points Δ **-10.06** · H2H actual 0 / without 0 (120.72 vs 146.34 → 130.78 vs 146.34); Median actual 0 / without 0 (120.72 vs 136.14 → 130.78 vs 136.16).
    - Actual starters: Justin Herbert (QB) 9.76 [QB], Jonathan Taylor (RB) 21.10 [RB], Cam Skattebo (RB) 0.00 [RB], Denzel Boston (WR) 2.50 [WR], Nico Collins (WR) 10.90 [WR], Christian Watson (WR) 9.40 [WR], Trey McBride (TE) 15.80 [TE], Mike Evans (WR) 12.40 [FLEX], Dallas Goedert (TE) 15.10 [FLEX], Chris Olave (WR) 14.30 [FLEX], Deshaun Watson (QB) 9.46 [SUPER_FLEX].
    - Modeled incoming: Deshaun Watson (QB) 9.46 [actual starter] [modeled SUPER_FLEX] displaced Kirk Cousins (QB) 19.52.
    - Modeled outgoing: Kirk Cousins (QB) 19.52 [would start without trade] replaced by Deshaun Watson (QB) 9.46.
  - **Regular W7** · lineup points Δ **-1.18** · H2H actual 0 / without 0 (173.08 vs 179.3 → 174.26 vs 179.3); Median actual 1 / without 1 (173.08 vs 164.07 → 174.26 vs 164.07).
    - Actual starters: Joe Burrow (QB) 28.88 [QB], Jonathan Taylor (RB) 19.00 [RB], Cam Skattebo (RB) 19.10 [RB], Ja'Marr Chase (WR) 17.20 [WR], Nico Collins (WR) 2.60 [WR], Christian Watson (WR) 10.70 [WR], Trey McBride (TE) 32.10 [TE], Denzel Boston (WR) 5.70 [FLEX], Dallas Goedert (TE) 12.30 [FLEX], Chris Olave (WR) 11.60 [FLEX], Kyler Murray (QB) 13.90 [SUPER_FLEX].
    - Modeled incoming: Deshaun Watson (QB) 19.22 [modeled SUPER_FLEX] displaced Kirk Cousins (QB) 20.40; lowest eligible actual starter Nico Collins (WR) 2.60.
    - Modeled outgoing: Kirk Cousins (QB) 20.40 [would start without trade] replaced by Deshaun Watson (QB) 19.22.
  - **Regular W8** · lineup points Δ **-7.28** · H2H actual 1 / without 1 (183.68 vs 157.42 → 190.96 vs 140.4); Median actual 1 / without 1 (183.68 vs 149.7 → 190.96 vs 144.61).
    - Actual starters: Joe Burrow (QB) 42.48 [QB], Jonathan Taylor (RB) 6.70 [RB], Jordan Mason (RB) 2.00 [RB], Ja'Marr Chase (WR) 31.10 [WR], Rashee Rice (WR) 18.30 [WR], Christian Watson (WR) 17.30 [WR], Trey McBride (TE) 23.70 [TE], Denzel Boston (WR) 9.70 [FLEX], Dallas Goedert (TE) 9.20 [FLEX], Jeremiyah Love (RB) 2.30 [FLEX], Kyler Murray (QB) 20.90 [SUPER_FLEX].
    - Modeled incoming: Deshaun Watson (QB) 11.16 [not in modeled lineup]; lowest eligible actual starter Jordan Mason (RB) 2.00.
    - Modeled outgoing: Kirk Cousins (QB) 28.18 [would start without trade] replaced by Kyler Murray (QB) 20.90.
    - Availability snapshots: Deshaun Watson: Questionable.
  - **Regular W9** · lineup points Δ **-3.14** · H2H actual 1 / without 1 (184.48 vs 145.94 → 187.62 vs 145.94); Median actual 1 / without 1 (184.48 vs 134.04 → 187.62 vs 134.04).
    - Actual starters: Joe Burrow (QB) 29.54 [QB], Jonathan Taylor (RB) 9.40 [RB], Kenny Gainwell (RB) 10.60 [RB], Ja'Marr Chase (WR) 31.50 [WR], Rashee Rice (WR) 9.90 [WR], Christian Watson (WR) 30.10 [WR], Trey McBride (TE) 15.90 [TE], Rome Odunze (WR) 16.00 [FLEX], Nico Collins (WR) 15.50 [FLEX], Chris Olave (WR) 16.80 [FLEX], Carson Wentz (QB) -0.76 [SUPER_FLEX].
    - Modeled incoming: Deshaun Watson (QB) 0.00 [not in modeled lineup]; lowest eligible actual starter Carson Wentz (QB) -0.76.
    - Modeled outgoing: Kirk Cousins (QB) 15.64 [would start without trade] replaced by Dallas Goedert (TE) 12.50.
    - Availability snapshots: Deshaun Watson: Questionable/Out.
  - **Regular W10** · lineup points Δ **6** · H2H actual 1 / without 1 (193.14 vs 179.6 → 187.14 vs 179.6); Median actual 1 / without 1 (193.14 vs 159.73 → 187.14 vs 159.73).
    - Actual starters: Joe Burrow (QB) 33.16 [QB], Jonathan Taylor (RB) 12.30 [RB], Cam Skattebo (RB) 27.20 [RB], Ja'Marr Chase (WR) 34.10 [WR], Rashee Rice (WR) 13.20 [WR], Christian Watson (WR) 6.70 [WR], Trey McBride (TE) 11.20 [TE], Corey Kiner (RB) 2.50 [FLEX], Nico Collins (WR) 24.40 [FLEX], Chris Olave (WR) 6.00 [FLEX], Deshaun Watson (QB) 22.38 [SUPER_FLEX].
    - Modeled incoming: Deshaun Watson (QB) 22.38 [actual starter] [modeled SUPER_FLEX] displaced Kirk Cousins (QB) 16.38.
    - Modeled outgoing: Kirk Cousins (QB) 16.38 [would start without trade] replaced by Deshaun Watson (QB) 22.38.
  - **Regular W11** · lineup points Δ **0** · H2H actual 1 / without 1 (141.34 vs 118.64 → 141.34 vs 118.64); Median actual 0 / without 0 (141.34 vs 143.56 → 141.34 vs 143.56).
    - Actual starters: Joe Burrow (QB) 19.90 [QB], Jonathan Taylor (RB) 6.70 [RB], Cam Skattebo (RB) 5.80 [RB], Ja'Marr Chase (WR) 8.10 [WR], Rashee Rice (WR) 11.30 [WR], Rome Odunze (WR) 8.50 [WR], Trey McBride (TE) 19.30 [TE], Dallas Goedert (TE) 5.30 [FLEX], Nico Collins (WR) 14.80 [FLEX], Chris Olave (WR) 19.20 [FLEX], Justin Herbert (QB) 22.44 [SUPER_FLEX].
    - Modeled incoming: Deshaun Watson (QB) 0.00 [not in modeled lineup]; lowest eligible actual starter Dallas Goedert (TE) 5.30.
    - Modeled outgoing: Kirk Cousins (QB) 8.40 [not in without-trade lineup].
  - **Regular W12** · lineup points Δ **7.16** · H2H actual 0 / without 0 (149.24 vs 150.22 → 142.08 vs 150.22); Median actual 0 / without 0 (149.24 vs 149.73 → 142.08 vs 151.64).
    - Actual starters: Joe Burrow (QB) 19.14 [QB], Jonathan Taylor (RB) 32.90 [RB], Cam Skattebo (RB) 7.30 [RB], Ja'Marr Chase (WR) 2.50 [WR], Rashee Rice (WR) 3.90 [WR], Mike Evans (WR) 5.90 [WR], Trey McBride (TE) 21.70 [TE], Dallas Goedert (TE) 2.40 [FLEX], Nico Collins (WR) 16.20 [FLEX], Chris Olave (WR) 19.90 [FLEX], Deshaun Watson (QB) 17.40 [SUPER_FLEX].
    - Modeled incoming: Deshaun Watson (QB) 17.40 [actual starter] [modeled SUPER_FLEX] displaced Kirk Cousins (QB) 10.24.
    - Modeled outgoing: Kirk Cousins (QB) 10.24 [would start without trade] replaced by Deshaun Watson (QB) 17.40.
    - Availability snapshots: Deshaun Watson: Out/IR.
  - **Regular W13** · lineup points Δ **-11.44** · H2H actual 1 / without 1 (160.4 vs 123.34 → 171.84 vs 123.34); Median actual 1 / without 1 (160.4 vs 142.01 → 171.84 vs 142.01).
    - Actual starters: Joe Burrow (QB) 11.24 [QB], Zach Charbonnet (RB) 26.50 [RB], Ollie Gordon II (RB) 5.60 [RB], Ja'Marr Chase (WR) 29.20 [WR], Rome Odunze (WR) 29.90 [WR], Mike Evans (WR) 9.40 [WR], Trey McBride (TE) 14.90 [TE], Christian Watson (WR) 20.30 [FLEX], Nico Collins (WR) 4.50 [FLEX], Chris Olave (WR) 1.90 [FLEX], Justin Herbert (QB) 6.96 [SUPER_FLEX].
    - Modeled incoming: Deshaun Watson (QB) 0.00 [not in modeled lineup]; lowest eligible actual starter Chris Olave (WR) 1.90.
    - Modeled outgoing: Kirk Cousins (QB) 22.68 [would start without trade] replaced by Joe Burrow (QB) 11.24.
    - Availability snapshots: Deshaun Watson: IR.
  - **Regular W14** · lineup points Δ **0** · H2H actual 0 / without 0 (181.86 vs 189.14 → 181.86 vs 189.14); Median actual 1 / without 1 (181.86 vs 158.64 → 181.86 vs 158.64).
    - Actual starters: Joe Burrow (QB) 14.68 [QB], Zach Charbonnet (RB) 16.90 [RB], Jonathan Taylor (RB) 23.50 [RB], Ja'Marr Chase (WR) 15.00 [WR], Rome Odunze (WR) 10.30 [WR], Mike Evans (WR) 2.80 [WR], David Njoku (TE) 5.40 [TE], Christian Watson (WR) 16.80 [FLEX], Nico Collins (WR) 15.30 [FLEX], Chris Olave (WR) 27.60 [FLEX], Justin Herbert (QB) 33.58 [SUPER_FLEX].
    - Modeled incoming: Deshaun Watson (QB) 0.00 [not in modeled lineup]; lowest eligible actual starter Mike Evans (WR) 2.80.
    - Modeled outgoing: Kirk Cousins (QB) 6.54 [not in without-trade lineup].
    - Availability snapshots: Deshaun Watson: IR.
  - **Playoff W16** · lineup points Δ **0** · H2H actual 0 / without 0 (129.36 vs 170.38 → 129.36 vs 168.74).
    - Actual starters: Joe Burrow (QB) 21.48 [QB], Cam Skattebo (RB) 4.30 [RB], Jonathan Taylor (RB) 13.50 [RB], Ja'Marr Chase (WR) 14.00 [WR], Rome Odunze (WR) 9.60 [WR], Ted Hurst III (WR) 10.10 [WR], Trey McBride (TE) 5.20 [TE], Christian Watson (WR) 10.06 [FLEX], Nico Collins (WR) 4.30 [FLEX], Chris Olave (WR) 16.90 [FLEX], Justin Herbert (QB) 19.92 [SUPER_FLEX].
    - Modeled incoming: Deshaun Watson (QB) 0.00 [not in modeled lineup]; lowest eligible actual starter Cam Skattebo (RB) 4.30.
    - Modeled outgoing: Kirk Cousins (QB) 14.34 [not in without-trade lineup].
    - Availability snapshots: Deshaun Watson: IR.

### 2026-11-12 — Skat Pack (A) vs Bye Week — No lineup change

- Trade: `1425943777045921792` · Skat Pack acquired Tyreek Hill from Bye Week for Dohnte Meyers.
- Standalone estimate: **0.0** over 9 covered games (gained 0, lost 0). Allocated wins: 0.
- Received: Tyreek Hill. Observed incoming: Tyreek Hill 0 starts / 7 bench / 0 starter pts.
  - **Regular W11** · lineup points Δ **0** · H2H actual 1 / without 1 (141.34 vs 118.64 → 141.34 vs 118.64); Median actual 0 / without 0 (141.34 vs 143.56 → 141.34 vs 143.56).
    - Actual starters: Joe Burrow (QB) 19.90 [QB], Jonathan Taylor (RB) 6.70 [RB], Cam Skattebo (RB) 5.80 [RB], Ja'Marr Chase (WR) 8.10 [WR], Rashee Rice (WR) 11.30 [WR], Rome Odunze (WR) 8.50 [WR], Trey McBride (TE) 19.30 [TE], Dallas Goedert (TE) 5.30 [FLEX], Nico Collins (WR) 14.80 [FLEX], Chris Olave (WR) 19.20 [FLEX], Justin Herbert (QB) 22.44 [SUPER_FLEX].
    - Modeled incoming: Tyreek Hill (WR) 0.00 [not in modeled lineup]; lowest eligible actual starter Dallas Goedert (TE) 5.30.
    - Modeled outgoing: Dohnte Meyers (WR) 1.20 [not in without-trade lineup].
    - Availability snapshots: Tyreek Hill: Questionable.
  - **Regular W12** · lineup points Δ **0** · H2H actual 0 / without 0 (149.24 vs 150.22 → 149.24 vs 150.22); Median actual 0 / without 0 (149.24 vs 149.73 → 149.24 vs 149.73).
    - Actual starters: Joe Burrow (QB) 19.14 [QB], Jonathan Taylor (RB) 32.90 [RB], Cam Skattebo (RB) 7.30 [RB], Ja'Marr Chase (WR) 2.50 [WR], Rashee Rice (WR) 3.90 [WR], Mike Evans (WR) 5.90 [WR], Trey McBride (TE) 21.70 [TE], Dallas Goedert (TE) 2.40 [FLEX], Nico Collins (WR) 16.20 [FLEX], Chris Olave (WR) 19.90 [FLEX], Deshaun Watson (QB) 17.40 [SUPER_FLEX].
    - Modeled incoming: Tyreek Hill (WR) 0.00 [not in modeled lineup]; lowest eligible actual starter Dallas Goedert (TE) 2.40.
    - Modeled outgoing: Dohnte Meyers (WR) 2.30 [not in without-trade lineup].
    - Availability snapshots: Tyreek Hill: Questionable.
  - **Regular W13** · lineup points Δ **0** · H2H actual 1 / without 1 (160.4 vs 123.34 → 160.4 vs 123.34); Median actual 1 / without 1 (160.4 vs 142.01 → 160.4 vs 142.01).
    - Actual starters: Joe Burrow (QB) 11.24 [QB], Zach Charbonnet (RB) 26.50 [RB], Ollie Gordon II (RB) 5.60 [RB], Ja'Marr Chase (WR) 29.20 [WR], Rome Odunze (WR) 29.90 [WR], Mike Evans (WR) 9.40 [WR], Trey McBride (TE) 14.90 [TE], Christian Watson (WR) 20.30 [FLEX], Nico Collins (WR) 4.50 [FLEX], Chris Olave (WR) 1.90 [FLEX], Justin Herbert (QB) 6.96 [SUPER_FLEX].
    - Modeled incoming: Tyreek Hill (WR) 0.00 [not in modeled lineup]; lowest eligible actual starter Chris Olave (WR) 1.90.
    - Modeled outgoing: Dohnte Meyers (WR) 2.40 [not in without-trade lineup].
    - Availability snapshots: Tyreek Hill: Questionable/Sus.
  - **Regular W14** · lineup points Δ **0** · H2H actual 0 / without 0 (181.86 vs 189.14 → 181.86 vs 189.14); Median actual 1 / without 1 (181.86 vs 158.64 → 181.86 vs 158.64).
    - Actual starters: Joe Burrow (QB) 14.68 [QB], Zach Charbonnet (RB) 16.90 [RB], Jonathan Taylor (RB) 23.50 [RB], Ja'Marr Chase (WR) 15.00 [WR], Rome Odunze (WR) 10.30 [WR], Mike Evans (WR) 2.80 [WR], David Njoku (TE) 5.40 [TE], Christian Watson (WR) 16.80 [FLEX], Nico Collins (WR) 15.30 [FLEX], Chris Olave (WR) 27.60 [FLEX], Justin Herbert (QB) 33.58 [SUPER_FLEX].
    - Modeled incoming: Tyreek Hill (WR) 0.00 [not in modeled lineup]; lowest eligible actual starter Mike Evans (WR) 2.80.
    - Modeled outgoing: Dohnte Meyers (WR) 1.60 [not in without-trade lineup].
    - Availability snapshots: Tyreek Hill: Sus.
  - **Playoff W16** · lineup points Δ **0** · H2H actual 0 / without 0 (129.36 vs 170.38 → 129.36 vs 170.38).
    - Actual starters: Joe Burrow (QB) 21.48 [QB], Cam Skattebo (RB) 4.30 [RB], Jonathan Taylor (RB) 13.50 [RB], Ja'Marr Chase (WR) 14.00 [WR], Rome Odunze (WR) 9.60 [WR], Ted Hurst III (WR) 10.10 [WR], Trey McBride (TE) 5.20 [TE], Christian Watson (WR) 10.06 [FLEX], Nico Collins (WR) 4.30 [FLEX], Chris Olave (WR) 16.90 [FLEX], Justin Herbert (QB) 19.92 [SUPER_FLEX].
    - Modeled incoming: Tyreek Hill (WR) 0.00 [not in modeled lineup]; lowest eligible actual starter Cam Skattebo (RB) 4.30.
    - Modeled outgoing: Dohnte Meyers (WR) 1.50 [not in without-trade lineup].
    - Availability snapshots: Tyreek Hill: Sus.

### 2026-11-12 — Bye Week (B) vs Skat Pack — No lineup change

- Trade: `1425943777045921792` · Skat Pack acquired Tyreek Hill from Bye Week for Dohnte Meyers.
- Standalone estimate: **0.0** over 8 covered games (gained 0, lost 0). Allocated wins: 0.
- Received: Dohnte Meyers. Observed incoming: Dohnte Meyers 0 starts / 7 bench / 0 starter pts.
  - **Regular W11** · lineup points Δ **0** · H2H actual 0 / without 0 (124.68 vs 145.78 → 124.68 vs 145.78); Median actual 0 / without 0 (124.68 vs 143.56 → 124.68 vs 143.56).
    - Actual starters: J.J. McCarthy (QB) 14.22 [QB], Jonah Coleman (RB) 34.90 [RB], Seth McGowan (RB) 1.80 [RB], Caleb Douglas (WR) 5.00 [WR], Kayshon Boutte (WR) 12.00 [WR], Devaughn Vele (WR) 14.60 [WR], Brenton Strange (TE) 6.10 [TE], Emari Demercado (RB) 4.90 [FLEX], Greg Dulcich (TE) 4.20 [FLEX], Mason Taylor (TE) 5.50 [FLEX], C.J. Stroud (QB) 21.46 [SUPER_FLEX].
    - Modeled incoming: Dohnte Meyers (WR) 1.20 [not in modeled lineup]; lowest eligible actual starter Seth McGowan (RB) 1.80.
    - Modeled outgoing: Tyreek Hill (WR) 0.00 [not in without-trade lineup].
  - **Regular W12** · lineup points Δ **0** · H2H actual 0 / without 0 (154.26 vs 203.54 → 154.26 vs 203.54); Median actual 1 / without 1 (154.26 vs 149.73 → 154.26 vs 149.73).
    - Actual starters: J.J. McCarthy (QB) 13.62 [QB], Jonah Coleman (RB) 15.20 [RB], Bijan Robinson (RB) 26.30 [RB], Caleb Douglas (WR) 7.90 [WR], Kayshon Boutte (WR) 0.00 [WR], Devaughn Vele (WR) 11.70 [WR], Brenton Strange (TE) 13.30 [TE], Konata Mumpfield (WR) 10.90 [FLEX], Greg Dulcich (TE) 21.30 [FLEX], Mason Taylor (TE) 9.50 [FLEX], C.J. Stroud (QB) 24.54 [SUPER_FLEX].
    - Modeled incoming: Dohnte Meyers (WR) 2.30 [not in modeled lineup]; lowest eligible actual starter Kayshon Boutte (WR) 0.00.
    - Modeled outgoing: Tyreek Hill (WR) 0.00 [not in without-trade lineup].
  - **Regular W13** · lineup points Δ **0** · H2H actual 0 / without 0 (123.34 vs 160.4 → 123.34 vs 160.4); Median actual 0 / without 0 (123.34 vs 142.01 → 123.34 vs 142.01).
    - Actual starters: J.J. McCarthy (QB) 16.02 [QB], Jonah Coleman (RB) 16.30 [RB], Bijan Robinson (RB) 15.20 [RB], Caleb Douglas (WR) 11.00 [WR], DeMario Douglas (WR) 12.60 [WR], Devaughn Vele (WR) 12.00 [WR], Darnell Washington (TE) 6.90 [TE], Konata Mumpfield (WR) 6.30 [FLEX], Greg Dulcich (TE) 5.00 [FLEX], Jerry Jeudy (WR) 9.20 [FLEX], C.J. Stroud (QB) 12.82 [SUPER_FLEX].
    - Modeled incoming: Dohnte Meyers (WR) 2.40 [not in modeled lineup]; lowest eligible actual starter Greg Dulcich (TE) 5.00.
    - Modeled outgoing: Tyreek Hill (WR) 0.00 [not in without-trade lineup].
  - **Regular W14** · lineup points Δ **0** · H2H actual 0 / without 0 (109.8 vs 151.98 → 109.8 vs 151.98); Median actual 0 / without 0 (109.8 vs 158.64 → 109.8 vs 158.64).
    - Actual starters: J.J. McCarthy (QB) 13.14 [QB], Jonah Coleman (RB) 10.90 [RB], Bijan Robinson (RB) 14.40 [RB], Caleb Douglas (WR) 12.40 [WR], DeMario Douglas (WR) 8.10 [WR], Devaughn Vele (WR) 6.10 [WR], Greg Dulcich (TE) 9.40 [TE], Konata Mumpfield (WR) 9.70 [FLEX], Mason Taylor (TE) 11.40 [FLEX], Brenton Strange (TE) 0.00 [FLEX], C.J. Stroud (QB) 14.26 [SUPER_FLEX].
    - Modeled incoming: Dohnte Meyers (WR) 1.60 [not in modeled lineup]; lowest eligible actual starter Brenton Strange (TE) 0.00.
    - Modeled outgoing: Tyreek Hill (WR) 0.00 [not in without-trade lineup].

### 2026-11-21 — The Gambler (A) vs TURBONUTZ — Lineup points changed, but no game result flipped

- Trade: `1427820274018971648` · The Gambler acquired Justin Jefferson from TURBONUTZ for a 2027 1st and a 2028 1st.
- Standalone estimate: **0.0** over 7 covered games (gained 0, lost 0). Allocated wins: 1.4166666666666665.
- Received: Justin Jefferson. Observed incoming: Justin Jefferson 6 starts / 0 bench / 116.6 starter pts.
  - **Regular W12** · lineup points Δ **8.24** · H2H actual 0 / without 0 (145.9 vs 146.82 → 137.66 vs 146.82); Median actual 0 / without 0 (145.9 vs 149.73 → 137.66 vs 149.73).
    - Actual starters: Patrick Mahomes (QB) 7.16 [QB], Christian McCaffrey (RB) 19.10 [RB], Bucky Irving (RB) 29.70 [RB], Justin Jefferson (WR) 15.40 [WR], George Pickens (WR) 11.70 [WR], Matthew Golden (WR) 4.90 [WR], Dalton Schultz (TE) 13.10 [TE], David Montgomery (RB) 6.90 [FLEX], Jacory Croskey-Merritt (RB) 15.70 [FLEX], Jakobi Meyers (WR) 12.00 [FLEX], Kirk Cousins (QB) 10.24 [SUPER_FLEX].
    - Modeled incoming: Justin Jefferson (WR) 15.40 [actual starter] [modeled WR] displaced Patrick Mahomes (QB) 7.16.
  - **Regular W13** · lineup points Δ **30.8** · H2H actual 1 / without 1 (204.08 vs 111.92 → 173.28 vs 111.92); Median actual 1 / without 1 (204.08 vs 142.01 → 173.28 vs 142.01).
    - Actual starters: Patrick Mahomes (QB) 15.20 [QB], Christian McCaffrey (RB) 24.80 [RB], Bucky Irving (RB) 20.80 [RB], Justin Jefferson (WR) 40.90 [WR], Matthew Golden (WR) 25.60 [WR], George Pickens (WR) 5.30 [WR], Dalton Schultz (TE) 2.00 [TE], RJ Harvey (RB) 17.60 [FLEX], Jacory Croskey-Merritt (RB) 11.90 [FLEX], Jakobi Meyers (WR) 17.30 [FLEX], Kirk Cousins (QB) 22.68 [SUPER_FLEX].
    - Modeled incoming: Justin Jefferson (WR) 40.90 [actual starter] [modeled WR] displaced Dylan Sampson (RB) 10.10.
  - **Regular W14** · lineup points Δ **5.5** · H2H actual 1 / without 1 (163.76 vs 148.62 → 158.26 vs 148.62); Median actual 1 / without 1 (163.76 vs 158.64 → 158.26 vs 155.89).
    - Actual starters: Patrick Mahomes (QB) 15.92 [QB], Christian McCaffrey (RB) 13.60 [RB], Bucky Irving (RB) 9.80 [RB], Justin Jefferson (WR) 15.30 [WR], Matthew Golden (WR) 25.40 [WR], Tre Tucker (WR) 19.70 [WR], Brock Bowers (TE) 10.00 [TE], Jakobi Meyers (WR) 23.80 [FLEX], Dylan Sampson (RB) 16.10 [FLEX], Dalton Schultz (TE) 7.60 [FLEX], Kirk Cousins (QB) 6.54 [SUPER_FLEX].
    - Modeled incoming: Justin Jefferson (WR) 15.30 [actual starter] [modeled FLEX] displaced Austin Ekeler (RB) 9.80.
  - **Playoff W16** · lineup points Δ **0** · H2H actual 1 / without 1 (170.38 vs 129.36 → 170.38 vs 129.36).
    - Actual starters: Patrick Mahomes (QB) 14.84 [QB], Christian McCaffrey (RB) 9.70 [RB], Sean Tucker (RB) 21.90 [RB], Justin Jefferson (WR) 11.90 [WR], Matthew Golden (WR) 16.50 [WR], George Pickens (WR) 31.30 [WR], Brock Bowers (TE) 23.50 [TE], Harrison Wallace III (WR) 9.00 [FLEX], Tre Tucker (WR) 1.80 [FLEX], Jakobi Meyers (WR) 15.60 [FLEX], Kirk Cousins (QB) 14.34 [SUPER_FLEX].
    - Modeled incoming: Justin Jefferson (WR) 11.90 [actual starter] [not in modeled lineup].

### 2026-11-21 — TURBONUTZ (B) vs The Gambler — Lineup points changed, but no game result flipped

- Trade: `1427820274018971648` · The Gambler acquired Justin Jefferson from TURBONUTZ for a 2027 1st and a 2028 1st.
- Standalone estimate: **0.0** over 6 covered games (gained 0, lost 0). Allocated wins: 0.
- Received: 2027 1st, 2028 1st. Observed incoming: no incoming players.
  - **Regular W12** · lineup points Δ **-10.7** · H2H actual 0 / without 0 (103.84 vs 167.62 → 114.54 vs 167.62); Median actual 0 / without 0 (103.84 vs 149.73 → 114.54 vs 149.73).
    - Actual starters: Jacoby Brissett (QB) 14.44 [QB], Derrick Henry (RB) 9.60 [RB], Breece Hall (RB) 2.30 [RB], Courtland Sutton (WR) 1.40 [WR], Chris Godwin Jr. (WR) 8.90 [WR], Cooper Kupp (WR) 13.80 [WR], Travis Kelce (TE) 13.10 [TE], Mark Andrews (TE) 5.00 [FLEX], T.J. Hockenson (TE) 20.80 [FLEX], Ja'Kobi Lane (WR) 0.00 [FLEX], George Kittle (TE) 14.50 [SUPER_FLEX].
    - Modeled outgoing: Justin Jefferson (WR) 15.40 [would start without trade] replaced by Roman Wilson (WR) 4.70.
  - **Regular W13** · lineup points Δ **-36.8** · H2H actual 0 / without 0 (71.56 vs 111.66 → 108.36 vs 111.66); Median actual 0 / without 0 (71.56 vs 142.01 → 108.36 vs 142.01).
    - Actual starters: Spencer Rattler (QB) 14.06 [QB], DeeJay Dallas (RB) 1.90 [RB], Ray Davis (RB) 0.00 [RB], Courtland Sutton (WR) 0.00 [WR], Chris Godwin Jr. (WR) 5.40 [WR], Cooper Kupp (WR) 2.20 [WR], Travis Kelce (TE) 7.90 [TE], Darius Cooper (WR) 11.00 [FLEX], T.J. Hockenson (TE) 12.80 [FLEX], Brian Thomas Jr. (WR) 0.00 [FLEX], George Kittle (TE) 16.30 [SUPER_FLEX].
    - Modeled outgoing: Justin Jefferson (WR) 40.90 [would start without trade] replaced by Roman Wilson (WR) 4.10.
  - **Regular W14** · lineup points Δ **-9.8** · H2H actual 0 / without 0 (103.88 vs 167.32 → 113.68 vs 167.32); Median actual 0 / without 0 (103.88 vs 158.64 → 113.68 vs 155.89).
    - Actual starters: Spencer Rattler (QB) 32.88 [QB], DeeJay Dallas (RB) 2.20 [RB], Ray Davis (RB) 0.60 [RB], Courtland Sutton (WR) 5.50 [WR], Chris Godwin Jr. (WR) 0.00 [WR], Cooper Kupp (WR) 7.20 [WR], Travis Kelce (TE) 26.50 [TE], Darius Cooper (WR) 2.20 [FLEX], T.J. Hockenson (TE) 12.30 [FLEX], Brian Thomas Jr. (WR) 2.00 [FLEX], George Kittle (TE) 12.50 [SUPER_FLEX].
    - Modeled outgoing: Justin Jefferson (WR) 15.30 [would start without trade] replaced by Courtland Sutton (WR) 5.50.

### 2026-11-26 — Salt Factory (A) vs TURBONUTZ — No lineup change

- Trade: `1430027146935406592` · Salt Factory acquired Lamar Jackson from TURBONUTZ for Geno Smith and a 2028 1st.
- Standalone estimate: **0.0** over 4 covered games (gained 0, lost 0). Allocated wins: 0.
- Received: Lamar Jackson. Observed incoming: Lamar Jackson 0 starts / 5 bench / 0 starter pts.
  - **Regular W13** · lineup points Δ **0** · H2H actual 1 / without 1 (111.66 vs 71.56 → 111.66 vs 71.56); Median actual 0 / without 0 (111.66 vs 142.01 → 111.66 vs 142.01).
    - Actual starters: Jayden Daniels (QB) 0.40 [QB], Josh Jacobs (RB) 10.70 [RB], D'Andre Swift (RB) 3.50 [RB], CeeDee Lamb (WR) 20.90 [WR], Jameson Williams (WR) 3.40 [WR], Stefon Diggs (WR) 6.00 [WR], Pat Freiermuth (TE) 14.80 [TE], Eli Raridon (TE) 15.10 [FLEX], Chris Rodriguez Jr. (RB) 3.20 [FLEX], Kyle Pitts Sr. (TE) 8.90 [FLEX], Jordan Love (QB) 24.76 [SUPER_FLEX].
    - Modeled incoming: Lamar Jackson (QB) 0.00 [not in modeled lineup]; lowest eligible actual starter Jayden Daniels (QB) 0.40.
    - Modeled outgoing: Geno Smith (QB) 0.00 [not in without-trade lineup].
    - Availability snapshots: Lamar Jackson: IR.
  - **Regular W14** · lineup points Δ **0** · H2H actual 0 / without 0 (153.52 vs 178.46 → 153.52 vs 178.46); Median actual 0 / without 0 (153.52 vs 158.64 → 153.52 vs 158.64).
    - Actual starters: Cam Ward (QB) 21.54 [QB], Josh Jacobs (RB) 18.10 [RB], Chris Rodriguez Jr. (RB) 0.00 [RB], Zay Flowers (WR) 18.80 [WR], Jameson Williams (WR) 31.50 [WR], Stefon Diggs (WR) 8.80 [WR], Pat Freiermuth (TE) 11.20 [TE], Eli Raridon (TE) 0.00 [FLEX], Rashee Rice (WR) 5.50 [FLEX], Kyle Pitts Sr. (TE) 8.80 [FLEX], Jordan Love (QB) 29.28 [SUPER_FLEX].
    - Modeled incoming: Lamar Jackson (QB) 0.00 [not in modeled lineup]; lowest eligible actual starter Chris Rodriguez Jr. (RB) 0.00.
    - Modeled outgoing: Geno Smith (QB) 13.44 [not in without-trade lineup].
    - Availability snapshots: Lamar Jackson: IR.

### 2026-11-26 — TURBONUTZ (B) vs Salt Factory — No lineup change

- Trade: `1430027146935406592` · Salt Factory acquired Lamar Jackson from TURBONUTZ for Geno Smith and a 2028 1st.
- Standalone estimate: **0.0** over 4 covered games (gained 0, lost 0). Allocated wins: 0.
- Received: Geno Smith, 2028 1st. Observed incoming: Geno Smith 0 starts / 5 bench / 0 starter pts.
  - **Regular W13** · lineup points Δ **0** · H2H actual 0 / without 0 (71.56 vs 111.66 → 71.56 vs 111.66); Median actual 0 / without 0 (71.56 vs 142.01 → 71.56 vs 142.01).
    - Actual starters: Spencer Rattler (QB) 14.06 [QB], DeeJay Dallas (RB) 1.90 [RB], Ray Davis (RB) 0.00 [RB], Courtland Sutton (WR) 0.00 [WR], Chris Godwin Jr. (WR) 5.40 [WR], Cooper Kupp (WR) 2.20 [WR], Travis Kelce (TE) 7.90 [TE], Darius Cooper (WR) 11.00 [FLEX], T.J. Hockenson (TE) 12.80 [FLEX], Brian Thomas Jr. (WR) 0.00 [FLEX], George Kittle (TE) 16.30 [SUPER_FLEX].
    - Modeled incoming: Geno Smith (QB) 0.00 [not in modeled lineup]; lowest eligible actual starter Ray Davis (RB) 0.00.
    - Modeled outgoing: Lamar Jackson (QB) 0.00 [not in without-trade lineup].
  - **Regular W14** · lineup points Δ **0** · H2H actual 0 / without 0 (103.88 vs 167.32 → 103.88 vs 167.32); Median actual 0 / without 0 (103.88 vs 158.64 → 103.88 vs 158.64).
    - Actual starters: Spencer Rattler (QB) 32.88 [QB], DeeJay Dallas (RB) 2.20 [RB], Ray Davis (RB) 0.60 [RB], Courtland Sutton (WR) 5.50 [WR], Chris Godwin Jr. (WR) 0.00 [WR], Cooper Kupp (WR) 7.20 [WR], Travis Kelce (TE) 26.50 [TE], Darius Cooper (WR) 2.20 [FLEX], T.J. Hockenson (TE) 12.30 [FLEX], Brian Thomas Jr. (WR) 2.00 [FLEX], George Kittle (TE) 12.50 [SUPER_FLEX].
    - Modeled incoming: Geno Smith (QB) 13.44 [not in modeled lineup]; lowest eligible actual starter Chris Godwin Jr. (WR) 0.00.
    - Modeled outgoing: Lamar Jackson (QB) 0.00 [not in without-trade lineup].

### 2026-12-03 — Skat Pack (A) vs Bye Week — No lineup change

- Trade: `1433271862678278144` · Bye Week acquired Darnell Washington from Skat Pack for Brandon Aiyuk.
- Standalone estimate: **0.0** over 3 covered games (gained 0, lost 0). Allocated wins: 0.
- Received: Brandon Aiyuk. Observed incoming: Brandon Aiyuk 0 starts / 4 bench / 0 starter pts.
  - **Regular W14** · lineup points Δ **0** · H2H actual 0 / without 0 (181.86 vs 189.14 → 181.86 vs 189.14); Median actual 1 / without 1 (181.86 vs 158.64 → 181.86 vs 158.64).
    - Actual starters: Joe Burrow (QB) 14.68 [QB], Zach Charbonnet (RB) 16.90 [RB], Jonathan Taylor (RB) 23.50 [RB], Ja'Marr Chase (WR) 15.00 [WR], Rome Odunze (WR) 10.30 [WR], Mike Evans (WR) 2.80 [WR], David Njoku (TE) 5.40 [TE], Christian Watson (WR) 16.80 [FLEX], Nico Collins (WR) 15.30 [FLEX], Chris Olave (WR) 27.60 [FLEX], Justin Herbert (QB) 33.58 [SUPER_FLEX].
    - Modeled incoming: Brandon Aiyuk (WR) 0.00 [not in modeled lineup]; lowest eligible actual starter Mike Evans (WR) 2.80.
    - Modeled outgoing: Darnell Washington (TE) 2.10 [not in without-trade lineup].
  - **Playoff W16** · lineup points Δ **0** · H2H actual 0 / without 0 (129.36 vs 170.38 → 129.36 vs 170.38).
    - Actual starters: Joe Burrow (QB) 21.48 [QB], Cam Skattebo (RB) 4.30 [RB], Jonathan Taylor (RB) 13.50 [RB], Ja'Marr Chase (WR) 14.00 [WR], Rome Odunze (WR) 9.60 [WR], Ted Hurst III (WR) 10.10 [WR], Trey McBride (TE) 5.20 [TE], Christian Watson (WR) 10.06 [FLEX], Nico Collins (WR) 4.30 [FLEX], Chris Olave (WR) 16.90 [FLEX], Justin Herbert (QB) 19.92 [SUPER_FLEX].
    - Modeled incoming: Brandon Aiyuk (WR) 0.00 [not in modeled lineup]; lowest eligible actual starter Cam Skattebo (RB) 4.30.
    - Modeled outgoing: Darnell Washington (TE) 7.40 [not in without-trade lineup].
    - Availability snapshots: Brandon Aiyuk: Questionable/Out.

### 2026-12-03 — Bye Week (B) vs Skat Pack — No lineup change

- Trade: `1433271862678278144` · Bye Week acquired Darnell Washington from Skat Pack for Brandon Aiyuk.
- Standalone estimate: **0.0** over 2 covered games (gained 0, lost 0). Allocated wins: 0.
- Received: Darnell Washington. Observed incoming: Darnell Washington 1 starts / 3 bench / 6.9 starter pts.
  - **Regular W14** · lineup points Δ **0** · H2H actual 0 / without 0 (109.8 vs 151.98 → 109.8 vs 151.98); Median actual 0 / without 0 (109.8 vs 158.64 → 109.8 vs 158.64).
    - Actual starters: J.J. McCarthy (QB) 13.14 [QB], Jonah Coleman (RB) 10.90 [RB], Bijan Robinson (RB) 14.40 [RB], Caleb Douglas (WR) 12.40 [WR], DeMario Douglas (WR) 8.10 [WR], Devaughn Vele (WR) 6.10 [WR], Greg Dulcich (TE) 9.40 [TE], Konata Mumpfield (WR) 9.70 [FLEX], Mason Taylor (TE) 11.40 [FLEX], Brenton Strange (TE) 0.00 [FLEX], C.J. Stroud (QB) 14.26 [SUPER_FLEX].
    - Modeled incoming: Darnell Washington (TE) 2.10 [not in modeled lineup]; lowest eligible actual starter Brenton Strange (TE) 0.00.
    - Modeled outgoing: Brandon Aiyuk (WR) 0.00 [not in without-trade lineup].

### 2026-12-06 — Skat Pack (A) vs Salt Factory — Lineup points changed, but no game result flipped

- Trade: `1435045049179045888` · Salt Factory acquired Kenny Gainwell and Rashee Rice from Skat Pack for Zach Charbonnet, a 2027 3rd and a 2028 2nd.
- Standalone estimate: **0.0** over 3 covered games (gained 0, lost 0). Allocated wins: 0.038461538461538464.
- Received: Zach Charbonnet, 2027 3rd, 2028 2nd. Observed incoming: Zach Charbonnet 3 starts / 1 bench / 51.1 starter pts.
  - **Regular W14** · lineup points Δ **4** · H2H actual 0 / without 0 (181.86 vs 189.14 → 177.86 vs 189.14); Median actual 1 / without 1 (181.86 vs 158.64 → 177.86 vs 164.19).
    - Actual starters: Joe Burrow (QB) 14.68 [QB], Zach Charbonnet (RB) 16.90 [RB], Jonathan Taylor (RB) 23.50 [RB], Ja'Marr Chase (WR) 15.00 [WR], Rome Odunze (WR) 10.30 [WR], Mike Evans (WR) 2.80 [WR], David Njoku (TE) 5.40 [TE], Christian Watson (WR) 16.80 [FLEX], Nico Collins (WR) 15.30 [FLEX], Chris Olave (WR) 27.60 [FLEX], Justin Herbert (QB) 33.58 [SUPER_FLEX].
    - Modeled incoming: Zach Charbonnet (RB) 16.90 [actual starter] [modeled RB] displaced Justice Hill (RB) 12.90.
    - Modeled outgoing: Kenny Gainwell (RB) 0.00 [not in without-trade lineup] replaced by Zach Charbonnet (RB) 16.90; Rashee Rice (WR) 5.50 [not in without-trade lineup] replaced by Zach Charbonnet (RB) 16.90.
  - **Playoff W16** · lineup points Δ **-9.5** · H2H actual 0 / without 0 (129.36 vs 170.38 → 138.86 vs 170.38).
    - Actual starters: Joe Burrow (QB) 21.48 [QB], Cam Skattebo (RB) 4.30 [RB], Jonathan Taylor (RB) 13.50 [RB], Ja'Marr Chase (WR) 14.00 [WR], Rome Odunze (WR) 9.60 [WR], Ted Hurst III (WR) 10.10 [WR], Trey McBride (TE) 5.20 [TE], Christian Watson (WR) 10.06 [FLEX], Nico Collins (WR) 4.30 [FLEX], Chris Olave (WR) 16.90 [FLEX], Justin Herbert (QB) 19.92 [SUPER_FLEX].
    - Modeled incoming: Zach Charbonnet (RB) 0.00 [not in modeled lineup]; lowest eligible actual starter Cam Skattebo (RB) 4.30.
    - Modeled outgoing: Kenny Gainwell (RB) 0.00 [not in without-trade lineup] replaced by Ted Hurst III (WR) 10.10; Rashee Rice (WR) 19.60 [would start without trade] replaced by Ted Hurst III (WR) 10.10.
    - Availability snapshots: Zach Charbonnet: Questionable/Out.

### 2026-12-05 — Skat Pack (A) vs Salt Factory — Lineup points changed, but no game result flipped

- Trade: `1434719867117785088` · Skat Pack acquired Ollie Gordon II from Salt Factory for Eli Raridon.
- Standalone estimate: **0.0** over 3 covered games (gained 0, lost 0). Allocated wins: 0.
- Received: Ollie Gordon II. Observed incoming: Ollie Gordon II 1 starts / 3 bench / 5.6 starter pts.
  - **Regular W14** · lineup points Δ **0** · H2H actual 0 / without 0 (181.86 vs 189.14 → 181.86 vs 189.14); Median actual 1 / without 1 (181.86 vs 158.64 → 181.86 vs 158.64).
    - Actual starters: Joe Burrow (QB) 14.68 [QB], Zach Charbonnet (RB) 16.90 [RB], Jonathan Taylor (RB) 23.50 [RB], Ja'Marr Chase (WR) 15.00 [WR], Rome Odunze (WR) 10.30 [WR], Mike Evans (WR) 2.80 [WR], David Njoku (TE) 5.40 [TE], Christian Watson (WR) 16.80 [FLEX], Nico Collins (WR) 15.30 [FLEX], Chris Olave (WR) 27.60 [FLEX], Justin Herbert (QB) 33.58 [SUPER_FLEX].
    - Modeled incoming: Ollie Gordon II (RB) 0.00 [not in modeled lineup]; lowest eligible actual starter Mike Evans (WR) 2.80.
    - Modeled outgoing: Eli Raridon (TE) 0.00 [not in without-trade lineup].
    - Availability snapshots: Ollie Gordon II: Doubtful/Out/Questionable.
  - **Playoff W16** · lineup points Δ **5.74** · H2H actual 0 / without 0 (129.36 vs 170.38 → 123.62 vs 170.38).
    - Actual starters: Joe Burrow (QB) 21.48 [QB], Cam Skattebo (RB) 4.30 [RB], Jonathan Taylor (RB) 13.50 [RB], Ja'Marr Chase (WR) 14.00 [WR], Rome Odunze (WR) 9.60 [WR], Ted Hurst III (WR) 10.10 [WR], Trey McBride (TE) 5.20 [TE], Christian Watson (WR) 10.06 [FLEX], Nico Collins (WR) 4.30 [FLEX], Chris Olave (WR) 16.90 [FLEX], Justin Herbert (QB) 19.92 [SUPER_FLEX].
    - Modeled incoming: Ollie Gordon II (RB) 15.80 [modeled RB] displaced Christian Watson (WR) 10.06; lowest eligible actual starter Cam Skattebo (RB) 4.30.
    - Modeled outgoing: Eli Raridon (TE) 0.00 [not in without-trade lineup] replaced by Ollie Gordon II (RB) 15.80.
    - Availability snapshots: Ollie Gordon II: Questionable.

### 2026-12-05 — Salt Factory (B) vs Skat Pack — No lineup change

- Trade: `1434719867117785088` · Skat Pack acquired Ollie Gordon II from Salt Factory for Eli Raridon.
- Standalone estimate: **0.0** over 2 covered games (gained 0, lost 0). Allocated wins: 0.
- Received: Eli Raridon. Observed incoming: Eli Raridon 3 starts / 1 bench / 15.1 starter pts.
  - **Regular W14** · lineup points Δ **0** · H2H actual 0 / without 0 (153.52 vs 178.46 → 153.52 vs 178.46); Median actual 0 / without 0 (153.52 vs 158.64 → 153.52 vs 158.64).
    - Actual starters: Cam Ward (QB) 21.54 [QB], Josh Jacobs (RB) 18.10 [RB], Chris Rodriguez Jr. (RB) 0.00 [RB], Zay Flowers (WR) 18.80 [WR], Jameson Williams (WR) 31.50 [WR], Stefon Diggs (WR) 8.80 [WR], Pat Freiermuth (TE) 11.20 [TE], Eli Raridon (TE) 0.00 [FLEX], Rashee Rice (WR) 5.50 [FLEX], Kyle Pitts Sr. (TE) 8.80 [FLEX], Jordan Love (QB) 29.28 [SUPER_FLEX].
    - Modeled incoming: Eli Raridon (TE) 0.00 [actual starter] [not in modeled lineup].
    - Modeled outgoing: Ollie Gordon II (RB) 0.00 [not in without-trade lineup].

### 2026-12-10 — Skat Pack (A) vs Scrooge McDucks — No lineup change

- Trade: `1436539727191769088` · Skat Pack acquired Darren Waller from Scrooge McDucks for a 2027 4th.
- Standalone estimate: **0.0** over 1 covered games (gained 0, lost 0). Allocated wins: unavailable.
- Received: Darren Waller. Observed incoming: Darren Waller 0 starts / 3 bench / 0 starter pts.
  - **Playoff W16** · lineup points Δ **0** · H2H actual 0 / without 0 (129.36 vs 170.38 → 129.36 vs 170.38).
    - Actual starters: Joe Burrow (QB) 21.48 [QB], Cam Skattebo (RB) 4.30 [RB], Jonathan Taylor (RB) 13.50 [RB], Ja'Marr Chase (WR) 14.00 [WR], Rome Odunze (WR) 9.60 [WR], Ted Hurst III (WR) 10.10 [WR], Trey McBride (TE) 5.20 [TE], Christian Watson (WR) 10.06 [FLEX], Nico Collins (WR) 4.30 [FLEX], Chris Olave (WR) 16.90 [FLEX], Justin Herbert (QB) 19.92 [SUPER_FLEX].
    - Modeled incoming: Darren Waller (TE) 0.00 [not in modeled lineup]; lowest eligible actual starter Cam Skattebo (RB) 4.30.
    - Availability snapshots: Darren Waller: Questionable/Doubtful/Out.

## Unavailable sides (insufficient evidence — never zero)

| Date | Team | Trade | Standalone games | Allocated regular | Reason | Observed incoming |
| --- | --- | --- | ---: | --- | --- | --- |
| 2026-07-03 | Skat Pack | `1378901354868649984` | 0 | unavailable | No complete regular-season ownership week (start week 1 > end week 0); player left before a full week accrued. | Cam Skattebo 10 starts/6 bench |
| 2026-07-03 | The Gambler | `1378901354868649984` | 0 | unavailable | No complete regular-season ownership week (start week 1 > end week 0); player left before a full week accrued. | Christian McCaffrey 15 starts/1 bench; Jordan Mason 0 starts/0 bench |
| 2026-05-06 | The Gambler | `1357887652245831680` | 0 | unavailable | No complete regular-season ownership week (start week 1 > end week 0); player left before a full week accrued. | Calvin Ridley 0 starts/10 bench; Bucky Irving 13 starts/3 bench; Marvin Harrison Jr. 2 starts/14 bench |
| 2026-05-06 | Bye Week | `1357887652245831680` | 0 | unavailable | No complete regular-season ownership week (start week 1 > end week 0); player left before a full week accrued. | Daniel Jones 8 starts/8 bench; Travis Etienne Jr. 0 starts/0 bench; Brenton Strange 14 starts/2 bench; Kayshon Boutte 8 starts/8 bench |
| 2026-05-03 | Skat Pack | `1356783234234478592` | 0 | unavailable | No players exchanged (picks only); no player lineup to replay. | — |
| 2026-05-03 | Scrooge McDucks | `1356783234234478592` | 0 | unavailable | No players exchanged (picks only); no player lineup to replay. | — |
| 2026-04-29 | Skat Pack | `1355017065781547008` | 0 | unavailable | No complete regular-season ownership week (start week 1 > end week 0); player left before a full week accrued. | Rome Odunze 6 starts/10 bench; TreVeyon Henderson 0 starts/0 bench |
| 2026-04-29 | The Gambler | `1355017065781547008` | 0 | unavailable | No complete regular-season ownership week (start week 1 > end week 0); player left before a full week accrued. | Travis Etienne Jr. 0 starts/0 bench; George Pickens 14 starts/2 bench |
| 2026-03-22 | Skat Pack | `1341274561504616448` | 0 | unavailable | No complete regular-season ownership week (start week 1 > end week 0); player left before a full week accrued. | Joe Burrow 15 starts/1 bench; Jerry Jeudy 0 starts/0 bench |
| 2026-03-22 | Team 3 | `1341274561504616448` | 0 | unavailable | No complete regular-season ownership week (start week 1 > end week 0); player left before a full week accrued. | Trevor Lawrence 14 starts/2 bench; Harold Fannin Jr. 15 starts/1 bench |
| 2026-03-01 | Skat Pack | `1333884259152171008` | 0 | unavailable | No complete regular-season ownership week (start week 1 > end week 0); player left before a full week accrued. | Jordan Mason 0 starts/0 bench |
| 2026-03-01 | Salt Factory | `1333884259152171008` | 0 | unavailable | No complete regular-season ownership week (start week 1 > end week 0); player left before a full week accrued. | Juwan Johnson 10 starts/6 bench |
| 2026-02-24 | Skat Pack | `1331823394726903808` | 0 | unavailable | No complete regular-season ownership week (start week 1 > end week 0); player left before a full week accrued. | Christian McCaffrey 0 starts/0 bench |
| 2026-02-24 | Super bo or bust | `1331823394726903808` | 0 | unavailable | No complete regular-season ownership week (start week 1 > end week 0); player left before a full week accrued. | J.K. Dobbins 2 starts/14 bench; Quentin Johnston 4 starts/12 bench |
| 2026-10-09 | Skat Pack | `1414021663351140352` | 0 | unavailable | No complete regular-season ownership week (start week 6 > end week 4); player left before a full week accrued. | Kirk Cousins 0 starts/0 bench |
| 2026-10-09 | Bye Week | `1414021663351140352` | 0 | unavailable | No complete regular-season ownership week (start week 6 > end week 4); player left before a full week accrued. | Jonah Coleman 8 starts/4 bench |
| 2026-12-10 | Scrooge McDucks | `1436539727191769088` | 0 | unavailable | No complete regular-season ownership week (start week 15 > end week 14); player left before a full week accrued. | — |

## Waller for a 2027 fourth — lineup-coverage case

- Trade `1436539727191769088` completed **2026-12-10T00:03:33.406Z** (displayed 2026-12-10): Skat Pack acquired Darren Waller from Scrooge McDucks for a 2027 4th.
- **Owner-provided rationale (labeled, not Sleeper-verified):** Skat Pack wanted TE insurance because Trey McBride was on bye and Dallas Goedert had been dealing with injuries. Waller was then out with an injury after the deal.
- **Trade-time need — verified:** Verified from Sleeper 2026 schedule: Arizona (Trey McBride) had its bye in Week 14, the week before this trade completed (Dec 9/10, 2026). Sleeper injury snapshots show Dallas Goedert Out/Doubtful across Dec 2–9, 2026, before completion; he was Out again Dec 18–22.
- **Later availability — verified:** Sleeper snapshots: Questionable Dec 9, then Out Dec 13–15; Questionable/Doubtful Dec 16–20; Out Dec 21–22. Injury record: Knee soreness; last played Week 13; estimated return 2027-01-10 (Week 18).
- **Actual starts:** Skat Pack acquired Darren Waller; observed Darren Waller: 0 starts, 3 bench, 0 starter points.
- **Win estimate (standalone):** 0.0 over 1 verified playoff game (Week 16). Zero over 1 verified playoff game (Week 16); the Week 15 first-round bye is no longer counted after the replay fix.
- **Regular lineup replay:** unavailable — no complete regular-season week after the transaction (trade week 14 excluded; Weeks 15–16 are playoffs).
- **Playoff coverage:** 1 verified week(s), record week(s) 1, weekly weeks [16]. Excluded: Week 15 — No verified scored game (first-round playoff bye for Skat Pack; excluded from coverage and win estimate)..
- **Allocated wins:** Skat Pack regular unavailable; Skat Pack regular allocated wins unavailable; playoff allocation is approximate 0.0 over 1 covered week. Never added to the standalone estimate.
- **Who could have started without Waller:** Week 16 actual TE starter was Trey McBride (5.20). Waller did not start and was not in the modeled lineup; removing Waller leaves the same optimal lineup and the same 129.36 score. Backup TEs did not enter the optimal lineup.
  - Week 16 (playoff): lineup Δ 0; actual starters: Joe Burrow (QB) 21.48 [QB], Cam Skattebo (RB) 4.30 [RB], Jonathan Taylor (RB) 13.50 [RB], Ja'Marr Chase (WR) 14.00 [WR], Rome Odunze (WR) 9.60 [WR], Ted Hurst III (WR) 10.10 [WR], Trey McBride (TE) 5.20 [TE], Christian Watson (WR) 10.06 [FLEX], Nico Collins (WR) 4.30 [FLEX], Chris Olave (WR) 16.90 [FLEX], Justin Herbert (QB) 19.92 [SUPER_FLEX].
    - Modeled incoming: Darren Waller (TE) 0.00 [did not start] [not in modeled lineup].

## Confirmed replay defect fixed in this review

- `realizedTradeImprovement` counted a first-round playoff bye week (no matchup) in `playoffImprovement.weeks` and weekly lineup totals. Waller/Scrooge showed 2 playoff weeks although only Week 16 was played; Week 15 was a bye. The standalone wins number was unchanged because the lineup delta happened to be 0, but coverage was overstated and a bye-week lineup change would have changed the modeled total.
- Fix: skip playoff weeks with no verified matchup before adding lineup coverage; added weekly detail (actual starters, modeled incoming/outgoing, replacements, points) and an independent worked-example regression in `scripts/check-trade-outcomes.js`. Commit `3c2e6dfd`.

## Remaining gaps and limits

- Weekly optimal-lineup replay is a retrospective counterfactual, not proof of manager lineup choices. Transaction weeks stay excluded; trade-week actual usage is separate.
- Confirmed Out/Questionable statuses are recorded as evidence context. A missing weekly score/unmapped player makes a week unavailable rather than zero; no projection was invented for injuries.
- Picks do not enter player lineup replay; pick-only sides are unavailable, not zero. Pick ownership/status is tracked in Trade Lineage.
- Scrooge McDucks (Waller’s counterparty) has no verified scored game in the playoff evidence, so its side is unavailable.
- No real iPhone/VoiceOver test was available in this environment; browser checks use hosted WebKit/Chromium.
