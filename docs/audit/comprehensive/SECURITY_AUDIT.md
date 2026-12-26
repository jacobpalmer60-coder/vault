# Security audit

Audit step: 4 · Production `main` `986dec069c35aea61ae56ec7e0af5a2ae707fe1b` · Candidate PR #90 `01e3824c7cb5633fae63fec98a3087e74e755a87` · Evidence: source read of `.github/workflows/*.yml`, `worker/**`, `vault-core.js` helpers, `vault-public-data.js`, `vault-sw.js`, `calculator-research.js`, `docs/CLOUD_OPERATIONS.md`; `probes/results/step4-architecture-main.json`; test `check-workflow-security-441.js` (pass, 639 assertions, 57 pinned action uses, 18 workflows).

## 1. Scope and limits

This is a static/code-review security audit plus local synthetic tests. No live Cloudflare account,
D1 database, Worker secrets, GitHub token, production Pages headers, DNS/TLS, or network endpoints were
probed; no penetration test or load/abuse test was executed. Worker deployment parity, live IAM, branch
protection, environment protection and actual quotas are **unverified** (register A11).

## 2. Secrets and credential handling

| Check | Result | Evidence |
|---|---|---|
| Secret-like strings in repository files (private keys, `ghp_`, `sk-`, AWS keys, Google API keys, `api_key=`) | **None found** (scan excluding JSON/lock/probes/node_modules) | grep regex scan over working tree `main`; no false positives reviewed |
| GitHub Actions secrets referenced | Only two: `LEAGUE_REPAIR_PLAN_KEY` (crawl-sleeper.yml, three steps), `ROSTER_AUDIT_API` (update-data.yml auth check) | Workflow probe `secrets: [LEAGUE_REPAIR_PLAN_KEY, ROSTER_AUDIT_API]` |
| Secrets passed via env, not interpolated in shell/logs | Yes: env vars `REPAIR_PLAN_KEY`, `SLEEPER_CHECKPOINT_KEY`, `REGISTRY_PLAN_KEY`, `ROSTER_AUDIT_API`; plan decrypted in Node, key length/envelope validated; file mode 0600 | `crawl-sleeper.yml:164-190,308-315`, `update-data.yml:68-70` |
| Worker secrets | `RA_KEY` (Roster Audit) read from env, never in page; Turnstile `TURNSTILE_SECRET`, `TURNSTILE_SITE_KEY` env; `COLLECTION_ENABLED`/`MATCHING_ENABLED`/`REGISTRY_ENABLED`/`ARCHIVE_ENABLED` env flags | `worker/roster-audit-verdict.js`, `worker/calculator-research/index.mjs`, `worker/research-matcher/index.mjs`, coordinators |
| Public release content | `sleeper-trades` keeps player IDs and 12-hex SHA-1 hashes of league IDs, no usernames; sealed `*.bin` encrypted AES-256-GCM with RSA-wrapped key; private key not in repo | `crawl-sleeper-trades.js` header/code; `pull-league-deltas.js`; `docs/CLOUD_OPERATIONS.md` |
| OIDC tokens | Coordinators validate RS256 signature via GitHub JWKS, issuer, audience, repository id/name, branch `refs/heads/main`, `workflow_ref`, allowed `event_name`, exp/nbf/iat windows, run IDs; keys cached 1 h | `worker/historical-registry/index.mjs:7-45`, `worker/calculator-archive/index.mjs` (additionally requires `repository_visibility === 'private'`) |
| `.gitignore` / generated dirs | `.crawl`, `.league-pull`, `.registry-sync`, `.sleeper-cooldown` are cache/transient dirs; endpoint cache written 0600 and removed at job end; no raw endpoints persisted in cache | `crawl-sleeper.yml` "Remove transient raw endpoint cache"; `sleeper-endpoint-cache.js` |

No credential exposure was found in tracked files. Residual risk: GitHub Actions secrets and Cloudflare env
configuration are outside this repository's review; rotation/least-privilege is unverified.

## 3. GitHub Actions security

- **Pinned dependencies:** every `uses:` is pinned to a full 40-hex commit SHA (`actions/checkout`,
  `setup-node`, `cache/restore`, `cache/save`, `upload-artifact`; probe `unpinnedActionUses: []`).
  `check-workflow-security-441.js` passes with 639 assertions across 18 workflows / 57 action uses.
- **Permissions:** top-level is `contents: read` in every workflow; job-level `write` scopes exist only in
  8 workflows with push/schedule/Workflow-run triggers and are limited to `contents: write` (crawl-sleeper
  adds `actions: write` to self-dispatch and `id-token: write` for the OIDC registry sync; both are used by
  `gh workflow run` and `scripts/historical-registry-sync.cjs`). No `write-all`.
- **PR trigger safety:** `pull_request` is used only by `check-site.yml`, `browser-smoke.yml` and
  `live-league-smoke.yml`; all have read-only permissions and **no secrets**. No `pull_request_target`
  anywhere. PR code cannot read `LEAGUE_REPAIR_PLAN_KEY` or `ROSTER_AUDIT_API`. The only PR-controlled
  runtime value in `live-league-smoke.yml` is `VAULT_LIVE_LEAGUE_ID` via `env` (Sleeper public league id
  default), not shell-interpolated.
- **`workflow_run` boundary:** `control-source-receipts.yml` runs with job-level `contents: write` but
  gates on `github.event.workflow_run.head_repository.full_name == github.repository && head_branch ==
  'main' && event != 'pull_request'`; a fork/PR run cannot cause a write. It rebuilds manifests from
  `origin/main` after `git reset --hard origin/main` on each retry; does not check out untrusted code.
- **Untrusted input in `run:`** — grep for `${{ github.event.* }}` / `github.head_ref` / `inputs.` finds
  only safe boolean `if:` conditions and env assignments (`VAULT_LIVE_LEAGUE_ID` via env). No shell
  interpolation of PR titles/branch names. `crawl-restore` branch code path: workflow fetches the branch,
  extracts to `RUNNER_TEMP/restore`, and `scripts/crawl-guard.js merge` copies/handles trade JSON data
  only (no execution of branch scripts); after merge it validates with `crawl-guard.js same` and
  republishes the release. Writing to `crawl-restore` requires repository write access; no PR path.
- **Self-dispatch and write loops:** `crawl-sleeper.yml` uses `actions: write` to dispatch
  `reprice-market.yml`, `refresh-projections.yml` and itself after success. A push to main touching
  crawler paths also triggers it; it skips runs whose commit message contains `[scheduled-ingestion]` to
  avoid chaining bot commits. `update-data.yml` push trigger is path-filtered to its own scripts/workflow.
  Write-scope workflows on push are all restricted to `main` (except read-only `market-reprice-shadow.yml`
  whose push trigger points at an obsolete chatgpt branch).
- **Third-party action risk:** only GitHub-authored actions at pinned SHAs; no `curl | bash`/untrusted
  installs; Node 20/22 setup. `npm ci` is used only in browser workflows? `browser-smoke.yml` installs
  pinned dependencies from lockfile (check-workflow-security asserts no unpinned installs). No `npm` in
  data-writing workflows (site runtime has no deps).
- **Least privilege observations:** `crawl-sleeper.yml` has job-level `contents: write`, `actions: write`,
  `id-token: write` for all steps including the long crawl; a compromise of any executed script in that
  job gets those tokens (needed for release uploads/dispatch/registry, but could be split into separate
  jobs if hardened). `control-source-receipts` and push-triggered research workflows also have
  `contents: write`. Not a vulnerability, a hardening opportunity.

Findings: **SEC-01 (P3)** workflow hardening/least-privilege opportunity (job-level broad write scopes in
crawler; not split). **SEC-02 (P3)** `market-reprice-shadow.yml` push trigger on an archived non-main
branch is dead configuration and could run if that branch is updated; no write token.

## 4. Cloudflare Worker review

| Worker | Public surface | Auth / origin | Input hardening | Data / SQL | Findings |
|---|---|---|---|---|---|
| `control-audit` (`worker/control-audit/index.mjs`, 297 lines) | `GET /v1/status` only, CORS fixed to `https://jacobpalmer60-coder.github.io`; scheduled 5-min ticks | Rejects `Origin` present and ≠ ORIGIN (403); requests with **no Origin** (curl/bots) allowed and get public status (including D1 check states/metrics — public by design); no writes from HTTP; scheduled invocations only write | Fixed fetches to GitHub/Pages, 64 KB cap, content-type checks, 7 s timeout, blob SHA verification against manifest, JSON parse error handling; D1 prepared statements; HTTP GET path no query; cache 60 s | Reads `audit_latest` (≤16), `audit_daily` (≤128), version/manifest tables; writes on schedule via fixed SQL | Sound. No auth needed for public status; potential scraping load bounded by cache/Cloudflare. `id-token`/secret not used here. |
| `public-data` (`worker/public-data/index.mjs`, 63 lines) | `GET /v1/status`, `GET /v1/data/{allowlisted}`; read-only | Fixed ORIGIN CORS; rejects Origin ≠ ORIGIN; no auth (public data); `u.search` rejected | Allowlist of 8 files + archive/comparable year regex 2024..current+1; redirect `error`; 12 s timeout; content-type `json` check; streams without parsing (CPU budget); prepared none | Cache API `caches.default` per colo | Sound for public static data. No cache poisoning: cache key is `u.origin+u.pathname`; upstream URL fixed. No request allows arbitrary URL. Query strings rejected. **SEC-03 (P3)** no-origin callers allowed by CORS (expected for public data; CORS is not access control). |
| `calculator-research` (`worker/calculator-research/index.mjs`, 121 lines) | `GET /v1/config`, `POST /v1/evaluations`, `POST /v1/erase`; opt-in research | Requires exact `Origin === env.ALLOWED_ORIGIN` for every request (403 otherwise, including no-Origin); Turnstile siteverify with hostname+action check; `COLLECTION_ENABLED` gate; erase allowed when disabled | 64 KB body cap enforced while streaming; content-type JSON; 4 records/batch; 24 KB/record; strict regex/type validators for IDs, keys, enums, finite bounds; 30-day timestamp window; rejects raw deletion key storage (stores SHA-256 owner hash); erasure table re-checked before/after insert; daily-allowance trigger error mapped to 429 with Retry-After | D1 prepared statements only; `INSERT OR IGNORE`; capacity trigger 250 MB/100k; no public read route | Good input validation and privacy design. Notes: `/v1/config` returns `siteKey` if `TURNSTILE_SECRET` is set (even if `TURNSTILE_SITE_KEY` missing; `ready` stays false); Turnstile is the only abuse gate (no per-IP/ASN rate limit in worker; Cloudflare edge limits apply). D1 triggers/allowance must be applied (SQL files present; live schema unverified). |
| `roster-audit-verdict.js` (51 lines) | `POST` only, proxy to Roster Audit API with secret `RA_KEY` | `ALLOWED_ORIGINS = ['https://jacobpalmer60-coder.github.io', 'http://localhost:5191']` (localhost included in production worker!); rejects other/missing Origin; CORS preflight handled; POST only | Validates side arrays (1–15 pieces), asset types/ids/pick fields; only sends cleaned fields to fixed `RA_URL`; memo Map 500 entries then clear (6 h TTL) | No DB; in-memory memo | **SEC-04 (P3 confirmed hardening):** `http://localhost:5191` is accepted in production, allowing any local web app on that port (or a user-run local page) to call the worker through a browser; non-browser clients can call directly regardless of CORS and consume the Roster Audit key quota (100 trades/hour per key). No body-size limit before `request.json()` (Cloudflare platform body limit only), no auth/rate limit/Turnstile. Secret itself stays server-side. Low exploitability but quota-exhaustion/abuse risk. |
| `historical-registry` (86 lines) | Private `POST` routes `/v1/state`, `/v1/records`, `/v1/archives`, `/v1/finish-archives`, `/v1/coverage`; no CORS; no public reads | Strict GitHub OIDC JWT (see §2); 401 on any auth failure; disabled unless `REGISTRY_ENABLED==='true'` and D1 bound | 64 KB body cap; strict tuple validators (lengths, ranges, regex, hex, asset name, timestamps); batch 1–100 rows; prepared statements; write-budget triggers (daily 15,000, per-run 2,500, batch ≤200); monotonic `source_order` guards; archive inventory reconciliation requires count match and ≤199 missing | D1 prepared; `json_each` with validated JSON; SQL file `schema.sql` | Sound design. **SEC-05 (P2 unverified):** schema/trigger deployment, live audience/branch policy, and `REGISTRY_ENABLED` state not verifiable from repo. |
| `calculator-archive` (63 lines) | Private OIDC coordinator for **Vault Values** repo; `/v1/start`, `/v1/page`, `/v1/confirm` | OIDC requires repository `jacobpalmer60-coder/vaultvalues` id `1408032758`, `repository_visibility === 'private'`, workflow `calculator-archive.yml@refs/heads/main`, events schedule/workflow_dispatch; `ARCHIVE_ENABLED` gate | 64 KB cap; cutoff within 1 h; revision consistency (409 if erasure changed); cursor hex/empty validated; page sizes 20 evaluations / 100 erasures; query binds cutoff/cursor; prepared | D1 prepared; returns rows including `owner_hash` and payload to OIDC holder | Sound; secrets/payload only to private-repo workflow. Deployment/cron unverified. |
| `research-matcher` (106 lines) | No public route (`fetch` returns 404); scheduled only | Private Worker (`workers.dev` disabled per docs); `MATCHING_ENABLED==='true'` + D1 | League id regex 10–24 digits; up to 4 Sleeper legs per call; payload validated; transaction signature exact (adds + draft picks, 2 sides, ids); only matches completions within 7 days after evaluation; 3 attempts; `next_at` advanced before network to avoid retry loops; outcome snapshots later (0/14/28/56 days, 21-day window) and `OUTCOMES_ENABLED`; roster validation ≤40 entries, integer stats | D1 prepared; queue state transitions guarded by attempts/state | Sound bounds; team/league IDs and player assets stored in private D1; no player names/usernames; documented limits 96 records/day / 384 Sleeper calls. Lives outside repo config (cron unverified). |

**Worker deployment parity (SEC-06, P2 unverified):** there is no `wrangler.toml`, CI deploy workflow, or
version pin for any Worker in the repository (only `worker/calculator-research/wrangler.example.toml`);
cron schedules, bindings, secrets, D1 schema versions, and deployed code revision are not auditable here.
`docs/CLOUD_OPERATIONS.md` records owner confirmation that Workers Free is active with no payment method
and deployment API acknowledgements were received; it also states automated exports and erasure propagation
across archived copies are **not implemented**. This is a known gap, not a new defect.

## 5. Client-side and static-site security

- **No Content-Security-Policy or security headers in repo:** no `_headers`/`_redirects`, no CSP meta tags
  found in any HTML. GitHub Pages serves pages without custom headers, so CSP, `X-Content-Type-Options`,
  `Referrer-Policy`, framing protection and HSTS cannot be set from this repo. This leaves XSS impact
  unmitigated by CSP and permits framing/clickjacking. **SEC-07 (P2 confirmed hardening gap).**
- **DOM XSS surface:** many `innerHTML` sites: `player-card.js` 22, `draft-center.js` 22, `vault-core.js` 7,
  `market.js` 7, `season-report.js` 6, `activity.js` 5, `timeline.js` 4, `negotiation.js` 4,
  `strategy-ui.js` 3, `coach.js` 3, `vault-nav.js` 2, `roster-plan.js` 2, `asset-lifecycle.js` 1,
  `calculator-research.js` 1. Mitigations exist: `Vault.escapeHtml` is used in numerous templates,
  `DynastyIntelligence`/asset-lifecycle define local `esc`, and `Vault.teamLabel` strips `<`, `>`, `"`
  (leaving `&` and `'`; quotes are safe inside double-quoted attributes because `"` is removed). Samples
  reviewed show escaping in player-card trade history, draft-center summaries, and team labels; some
  templates interpolate numeric/vault-internal values directly. **SEC-08 (P2 suspected, unverified):** no
  systematic DOM-XSS fixture exists; a league/team name or imported scenario containing HTML/entity
  payloads should be tested in a browser with CSP absent. In particular `draft-center.js:110` passes
  `subject.teamName` into `DynastyIntelligence.renderAdvisorBriefHtml` (renderer likely escapes via its
  `esc`, not confirmed here), and `vault-core.js` popovers set `innerHTML` from HTML returned by
  glossary/term handlers (`el.dataset.tip`, `glossaryHtml`) — dataset is developer-controlled, but any
  user-controlled string reaching `Vault.info`/glossary titles should be checked. Mark as suspected until
  a browser payload test confirms or clears.
- **Third-party resources:** Google Fonts stylesheet on pages (external CSS/font requests; privacy/GDPR
  consideration, no SRI possible for Google Fonts CSS), Cloudflare Turnstile script loaded on demand by
  `calculator-research.js`, Cloudflare Web Analytics beacon on clean URLs only with privacy signals
  respected per docs. No third-party ad/tracker scripts. **SEC-09 (P3):** Google Fonts request leaks
  visitor IP to Google; optional self-host fonts. External links use `rel="noopener"` in sampled HTML.
- **Service worker:** registered only on `https://jacobpalmer60-coder.github.io` (guarded by protocol and
  hostname), scope `./`; caches only `offline.html` + 2 icons in `vault-app-shell-v4`; never caches API/data
  responses; navigation network-first with offline fallback; old shell caches deleted on activate; message
  handler only activates update or clears offline shell. Sound privacy/offline design; no cache poisoning.
- **Storage/PII:** localStorage holds Sleeper league id, optional user id/team, watchlist, scenarios (last
  200), theme prefs; research submission is opt-in with Turnstile and hash-based deletion key; no
  username/email/IP stored in D1 per code/docs. Public release assets contain hashed league IDs and raw
  trades (by design, public leagues); no usernames/user IDs in raw trade files. Team names can appear in
  user-imported scenarios/league data on the user's own browser; not sent to Cloudflare except when opt-in
  research submission includes roster/player data (documented). 

## 6. Public data exposure review

- Public: `data/**` (KTC values, grades, research aggregates, market history, league-pull coverage counts),
  release `sleeper-trades` (raw trades keyed by transaction id with hashed league id/format), weekly sealed
  shards (encrypted), `league-pull-known.txt.gz` (46,990 12-hex hashed ids), `data/ktc-trades*.json`.
  Hashed league IDs are truncated SHA-1 of numeric IDs; preimage over 64-bit numeric space is infeasible.
- Private: sealed league shards (RSA/AES key offline), D1 tables (research submissions, registry,
  calculator archive), Actions secrets, worker secrets. The raw public archive is deliberately public
  (Sleeper leagues are public by ID); privacy relies on hashing IDs and not collecting user IDs.
- `health-summary.json`/status page expose aggregate counts only; no private D1 data is proxied to visitors
  (`control-audit` reads its own D1 audit tables and returns status/metrics, public by design).

## 7. Security findings summary

| ID | Priority | Class | Finding | Acceptance criteria |
|---|---|---|---|---|
| SEC-01 | P3 | hardening | Crawler job holds contents+actions+id-token write for entire long job; push write workflows broadly scoped to main. | Split release-publish/dispatch/registry into narrower jobs or accept documented risk; re-run workflow security check. |
| SEC-02 | P3 | obsolete config | `market-reprice-shadow.yml` push trigger references archived branch `chatgpt/vault-market-pipeline-recovery-20261124`. | Remove trigger or repoint; verify no unexpected runs. |
| SEC-03 | P3 | intentional | Public workers allow requests with no `Origin` header (CORS is not auth); only affects public data/status. | Confirm this is intended; no change required for public data. |
| SEC-04 | P3 | confirmed hardening | `roster-audit-verdict.js` allows `http://localhost:5191` in production and has no size limit/auth/rate limit before proxying to the Roster Audit key (100/hr). | Remove localhost origin in prod, cap body size, add Turnstile/rate limit or memo-only abuse bound, restrict method/headers; add tests. |
| SEC-05 | P2 | unverified | Worker D1 schemas/triggers/deployment state not in repo; live configuration unverified (A11). | Add versioned wrangler configs/migrations/deploy receipts; verify live bindings and secrets. |
| SEC-06 | P2 | missing evidence | No worker deploy workflow/version rollback evidence; docs say exports/erasure propagation not implemented. | Document deployment + rollback + backup/erasure procedure; verify with receipt. |
| SEC-07 | P2 | confirmed hardening | No CSP/security headers possible via repo (GitHub Pages, no `_headers`, no CSP meta). | Add CSP via meta or move to header-capable host / document residual risk; add clickjacking/referrer policy. |
| SEC-08 | P2 | suspected/unverified | No systematic DOM-XSS test for user-controlled league/team names in `innerHTML` templates despite escaping helpers; no CSP defense in depth. | Add browser payload fixtures (team names with HTML/entities into all import/render paths); confirm escaping; document. |
| SEC-09 | P3 | privacy | Third-party Google Fonts CSS on pages; Turnstile/analytics beacons third-party by design. | Self-host fonts or accept privacy tradeoff; confirm analytics consent handling (Step 5). |

Independent checks run: `check-workflow-security-441.js` passed (639 assertions); manual secret/pattern scan
clean; workflow `uses` pinning verified (0 unpinned); no `pull_request_target`; worker SQL injection review
(prepared statements throughout); synthetic unit tests for worker handlers are **not present** in repo and
were not run (no live D1/Turnstile). Existing client checks (`check-production-resilience-441.js`,
`check-site-assets.js`) passed in Step 3/4.

## 8. Deferred security tests

1. Run worker handlers in Miniflare/`wrangler dev --local` with synthetic D1 schemas: auth failures, CORS,
   malformed/oversized bodies, replay, erasure, budget triggers, OIDC bad audience/repo/branch/exp; verify
   deployed code matches repo (SEC-05/SEC-06).
2. Browser XSS payload matrix for team/league names (Sleeper team names are user-controlled) across
   draft-center, player-card, managers, trade, today, activity, timeline, negotiation, research opt-in
   (SEC-08), with CSP absent/present.
3. Check response headers on the deployed Pages site (CSP, X-Content-Type-Options, Referrer-Policy,
   Permissions-Policy, HSTS) — not possible in this environment.
4. Confirm live Workers Free quotas, secret rotation, D1 size/rows, Turnstile keys, and Roster Audit
   upstream key limits.
