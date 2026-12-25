# Vault 4.4.1 Security, Dependency and Release-Permission Audit

Date: 2026-12-25. Branch: `feature/vault-4-4-1-hardening` (baseline `main` @ `c9e6c4f40a999ef000c44f35905e4a176e2c00d3`).
Automated guard: `node scripts/check-workflow-security-441.js` (638 assertions; also runs in `check-site.yml`).

## Browser-testing dependencies and reproducible installs

- Added root `package.json` and `package-lock.json` (lockfileVersion 3) for CI browser tests only. Runtime site code still has no npm dependencies.
- Exact pins: `axe-core@4.14.1`, `playwright@1.66.1`, `puppeteer-core@26.3.0`. No `^`, `~` or range specifiers.
- Every lock entry resolves to `https://registry.npmjs.org/` and carries a `sha512-` integrity hash; git/file/alternate sources are rejected by the check.
- `engines.node` is `>=22.12.0`, matching `puppeteer-core@26.3.0` (`>=22.12.0`); both npm workflows use Node 22.
- `browser-smoke.yml` and `live-league-smoke.yml` install only with `npm ci --ignore-scripts`; `npm install`, bare `npm ci` and lockfile drift fail the security check.

## GitHub Actions supply chain

- All 57 `uses:` references across 18 workflows are pinned to full 40-character commit SHAs; movable tags (`@v4`, `@main`) fail the check.
- Only official first-party actions are approved:
  - `actions/checkout` → `11d5960a326750d5838078e36cf38b85af677262`
  - `actions/setup-node` → `49933ea5288caeca8642d1e84afbd3f7d6820020`
  - `actions/cache/restore` and `actions/cache/save` → `0057852bfaa89a56745cba8c7296529d2fc39830`
  - `actions/upload-artifact` → `ea165f8d65b6e75b540449e92b4886f43607fa02`
- No `pull_request_target`; untrusted issue/PR text is not interpolated into shell; repository secrets are passed through `env:` and are never inlined into `run:` scripts.
- `browser-smoke.yml` trigger paths now include the new long-session browser script.

## Least-privilege permissions

Every workflow declares top-level `permissions: contents: read`. Write scopes exist only on the specific jobs that need them, and the check pins the exact reviewed map:

| Workflow | Job | Job-level permissions |
| --- | --- | --- |
| `confidence-shadow.yml` | `capture`, `evaluate` | `contents: write` |
| `control-source-receipts.yml` | `publish` | `contents: write`, `actions: read` |
| `crawl-sleeper.yml` | `crawl` | `contents: write`, `actions: write`, `id-token: write` (private registry OIDC + self-chain only) |
| `historical-archive-lookup.yml` | `build` | `contents: write` |
| `market-history.yml` | `build` | `contents: write` |
| `prospective-prices.yml` | `capture` | `contents: write` |
| `refresh-projections.yml` | `refresh` | `contents: write` |
| `reprice-market.yml` | `reprice` | `contents: write` |
| `update-data.yml` | `update` | `contents: write` |

All other jobs (including `browser-smoke`, `check-site`, `live-league-smoke`, research/tournament workflows, and read-only evaluators) inherit read-only `contents`. No `write-all` exists. The `crawl-sleeper` job is the only workflow with `actions: write` or `id-token: write`, and shadow evaluation cannot dispatch workflows.

## Preserved schedules

Exact cron cadence is asserted by the security check; no schedule was removed or changed:

- `confidence-shadow`: `45 13 * * *`
- `crawl-sleeper`: `5 * * * *`
- `live-league-smoke`: `25 11 * * *`
- `market-history`: `0 10 * * 1`
- `prospective-prices`: `15 12 * * *`, `15 14 * * 1`
- `provider-benchmark`: `30 10 * * *`
- `refresh-projections`: `20 */3 * * *`
- `reprice-market`: `20 */6 * * *`
- `research-validation`: `35 7 * * 1`
- `update-data`: `0 7 * * *`

## External data and archive/release integrity

- All external URLs in root scripts and `scripts/**` are HTTPS; only loopback HTTP (`127.0.0.1`/`localhost`) and the SVG XML namespace are exempt. Checked by the security script.
- External sources remain read-only public feeds (Sleeper API, KTC public pages, Dynasty Daddy, GitHub Pages/raw data, Vault public-data Worker). No API limits were increased and no new crawler/collection job was added.
- Mutable data fetches revalidate with `cache: 'no-cache'`; the research content cache verifies downloaded bytes against the `public-manifest.json` SHA-1 before storing and evicts prior hashes. The service worker caches only the offline shell, never data or live league responses.
- Optional injury files are fetched only through `data/history/injuries-index.json`; absent historical logs (for example `injuries-2025.jsonl`) are never requested, eliminating the 404 path in replay and market loading. Injury JSONL parsing is per-line guarded.
- Crawler archive releases use `scripts/archive-release.cjs` pin/check/one/publish before publishing; backups are verified and repaired before publication. Existing `check-archive-release.cjs` regression remains in CI.
- Release-capable jobs are limited to the nine jobs listed above. Shadow research release assets are aggregate forecasts only; private league shards remain sealed and the release notes state the private key stays on the research computer.
- Scheduled data workflows do not edit HTML asset stamps or restamp assets; refresh commits use `scripts/publish-refresh.sh`, which preserves competing upstream data and fails rather than overwrite a concurrent refresh.

## Residual limitations

- Action pins are enforced against the reviewed SHA list; this offline audit does not query GitHub for upstream tag movement (changing a pin requires an explicit code change and review).
- Playwright browser binaries are downloaded at CI time by `playwright install`; the package version is pinned, but browser downloads rely on Playwright's HTTPS/checksum mechanism rather than a separately vendored binary hash.
- Private importer/database authorization and test execution remain unavailable on this machine (documented for the crawler handoff).
- GitHub repository settings (branch protection, environment secrets, Actions allow-list) are outside repository files and are not audited here.
