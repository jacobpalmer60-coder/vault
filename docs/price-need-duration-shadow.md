# Price–Need–Duration: live comparison (research only)
Trade Calculator team cards show an expandable experimental price–need–duration section alongside the existing grade. Shared team impact assessment also renders the scenario in Coach where used. No legacy grading or recommendation gates are changed.

Inputs: the exact active market edge already used by the calculator; need = net projected optimal-lineup change / prior optimal-lineup projection ×100. Duration is unknown. Scenario utility = signed price percentage + relative lineup gain percentage × effective seasons × exchange rate (illustrative 1, not calibrated). Scenarios 0,1,2,3 are not forecasts. The model deliberately does not add age, pick or depth bonuses. It cannot yet grade rebuilding utility, future picks, or durability. Compare direction rather than numerically subtracting legacy scores, since units differ.

Local live comparison reuses the existing all-roster Coach audit, preserving original gates and evaluating the identical offers with both models. It does not discover new offers under the candidate or reconstruct historical league states. No offers are submitted. Reports are local and may contain asset names.
```powershell
node scripts/check-price-need-duration.js
node scripts/audit-price-need-duration.cjs 1313454100225990656 | Set-Content -Encoding UTF8 "$env:USERPROFILE\Desktop\vault-price-need-duration-league.json"
```
Requires existing Playwright/Chromium setup. Run against a separate checkout or clean worktree. Read live report before proposing calibration or production promotion.
