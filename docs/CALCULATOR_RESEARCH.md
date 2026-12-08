# Accountless calculator research (free-only)
 
The website remains on GitHub Pages; the existing crawler, grading engine, local scenario history and owner PC bridge are unchanged. This dedicated Cloudflare Worker and D1 database are the optional ingestion service. No R2, Render, paid plans, user accounts, or public database reads are required. Do not upgrade any plan; Free limits must fail closed.
 
## Owner activation
 
Use the dedicated Worker on the existing Cloudflare account. Confirm the account's Workers plan is Free and create a free Managed Turnstile widget for hostname `jacobpalmer60-coder.github.io` at https://dash.cloudflare.com/?to=/:account/turnstile . Do not enable paid products. The owner needs a Cloudflare account; calculator users do not.
 
On Windows, from the existing Vault repository:
 
```powershell
git pull --ff-only
powershell -NoProfile -ExecutionPolicy Bypass -File .\worker\calculator-research\setup.ps1
```
 
Requires Node 20+ and an interactive Cloudflare login. The script creates/reuses only the dedicated D1 database, installs the schema, deploys the Worker disabled, prompts for the secret through Wrangler, and asks for explicit confirmation before enabling. Public site key and database UUID go into an ignored local config. Never commit the secret. The expected Worker hostname is `vault-calculator-research.jacob-palmer60.workers.dev` (inferred from the existing Roster Audit Worker); if the account reports a different subdomain, update the client endpoint before enabling. No collection occurs until setup is complete and a visitor opts in.
 
## Data and privacy
 
- Off by default. Explicit consent explains that league and roster IDs are included for research linkage; records are pseudonymous, not anonymous. No names, emails, credentials, free text, IP addresses or manager accounts are written to D1. Cloudflare may process network and challenge information separately.
- Capture settled, two-sided, priced trade evaluations after 3.5 seconds; unchanged signatures within 15 minutes are suppressed. Preserve received asset keys and selected numeric values, roster player IDs and selected projection/availability inputs, plans, displayed grade components, season/lineup-week context, and a grade-engine revision marker. No old browser history is uploaded automatically. Version-three captures compute a runtime SHA-256 fingerprint from loaded core functions, configuration, trade-page inline scripts, policy/package function sources and local asset URL stamps. Loaded KTC, projection and grade sheets receive separate SHA-256 fingerprints; these are fingerprints of parsed data, not raw HTTP bytes. A captured-input fingerprint distinguishes changed roster/decision context. This is not full source or complete input replay; closure internals and unstamped external code can escape the runtime fingerprint. This is audit evidence, not yet a complete frozen replay of every model input; the exact valuation feed version and all league settings are not captured.
- Store a random browser deletion key locally. Only its hash is stored server-side. Anyone with the original key can request deletion, so keep browser data if you wish to retain that control. No cross-device identity. Stopping sharing clears unsent research; explicit deletion removes submitted records from D1 and records an erasure marker. Local calculator history is separate. Cloudflare backup retention may delay complete removal from backups.
- Requests are size bounded, fields allowlisted, and Turnstile tokens server-verified. Collection is disabled until both configuration and secret are present. CORS is not an authentication mechanism; the public endpoint can still receive abuse. Treat all client-reported grades as unverified research intent, not accepted market trades.
- Queue is bounded to 120 records and 30 days on the same browser. Unsent records remain on device if backend is unavailable; queue-full, storage errors and expired records can prevent collection. New captures have stable submission IDs, per-record acceptance/rejection receipts, persisted exponential backoff (up to one hour plus jitter), and Web Locks coordination where available. Older browsers without Web Locks use best-effort single-tab coordination. Rejected invalid records are counted and removed so they cannot block valid records. Acknowledged writes are deduplicated on retry. The database stops accepting new rows before 250 MB of payload or 100,000 records; underlying provider quotas may stop collection earlier. The calculator remains available independently.
 
## Owner audit and archival
 
Read records only from the Cloudflare authenticated dashboard or Wrangler CLI (no public API). Example query:
 
```powershell
cd worker\calculator-research
npx wrangler@4 d1 execute vault-calculator-research --remote --config wrangler.local.toml --command "SELECT id,received_at,payload FROM evaluations ORDER BY received_at DESC LIMIT 20"
```
 
Do not paste private evaluations into public issues, commits, releases, or workflow logs. The dedicated archive Worker and private VaultValues backup workflow are now implemented; see [RESEARCH_ARCHIVE.md](RESEARCH_ARCHIVE.md). Scheduled execution remains gated pending confirmation of private GitHub Actions free usage and a zero-spend budget. No D1 purge is permitted based on an archive. A successful replacement removes the previous release snapshot; old backups and provider recovery copies may retain erased records until refresh/retention expires. Do not restore without reconciliation against the latest erasure ledger.
 
To disable new collection, set `COLLECTION_ENABLED = "false"` in the ignored local config and deploy it. Deletion remains available as long as the Worker, D1 binding and Turnstile are configured. Keep the plan Free; if provider quotas are reached, accept delayed or missed research rather than upgrading.
