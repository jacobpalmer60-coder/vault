# Price, need and duration: next research pass

Use every archived 2024–2026 trade that passes strict prior-day price checks; no sampling. Join to local private context records using hashed transaction ID, hashed league, date, and reciprocal package identity. Output counts and price concessions by format, continuous competitiveness bins and relative roster gain. Legacy context is explicitly separate from strict context. Existing aggregate count is a target, not an input assertion.

Run from Vault checkout with local release season files and history:
```powershell
node --max-old-space-size=12288 scripts/research-price-need-duration.js "C:\path\to\VaultValues" | Set-Content -Encoding UTF8 "$env:USERPROFILE\Desktop\vault-price-need-duration.json"
```

Price is the baseline market edge. Need is marginal legal lineup/roster improvement. Duration should modify the value of that need by projecting the incremental benefit across seasons relative to the no-trade roster and the team's competitive window. Do not simply add a youth or draft-pick bonus. Do not use the existing legacy timeline score as duration; its age/pick/lineup inputs overlap the other pillars.

Candidate decision utility: signed market edge + season-weighted incremental roster utility converted into comparable units. Compare against independent additive and nonlinear three-axis models. Include explicit adverse future effects and keep liquidity/value growth separately identified to avoid double counting. Fit price-equivalent utility and discount curves from historical concessions, with separate tests on outcomes and independent preferences. Current reports do not estimate duration or a final formula. No production changes.
