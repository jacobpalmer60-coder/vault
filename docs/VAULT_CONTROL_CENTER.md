# Vault Control Center

The existing Data status page now includes a continuously scheduled, bounded
public-evidence audit. The separate Cloudflare Worker `vault-control-audit`
uses only the dedicated `vault-control-audit` D1 database. Neither private
registry nor calculator research is bound to this Worker.

## Schedule and boundaries

The single Cron Trigger is `7,22,37,52 * * * *` (UTC). It rotates through
nine fixed checks, one per invocation, so each check is scheduled every
135 minutes. There are 96 scheduled invocations and at most 96 origin
requests per day. Normal successful invocations write two logical audit
records; primary-key index maintenance and platform operations may count
as additional writes. No Sleeper requests, full-history downloads, new
crawler jobs, or automatic release tests are initiated. Requests have
a seven-second timeout; JSON parsing is capped at 64 KiB. Larger assets
are checked by HEAD only. The Free CPU budget can still cause a failure;
the UI explicitly marks missing or overdue observations.

Latest results occupy at most nine rows. Daily history is keyed by
check and rolling 30-day slot (at most 270 rows). The public fixed
GET /v1/status endpoint reads latest results and up to 72 recent daily
observations, using a five-minute per-edge cache. Daily rows retain
only the latest observation, not every incident. Writes occur only
from scheduled invocations. No league, roster, manager, IP, trade
evaluation or other private records are collected here.

## Audits

| Check | Meaning |
| --- | --- |
| Trade crawl | Published season trade totals reconcile, source within 6h |
| Historical recovery | Planned = collected + remaining, source within 6h; collected is not verified reconstruction |
| Market pricing | Six-format counts reconcile, published exclusion reasons reconcile when complete, source within 24h |
| Grade-price publication | HTTP reachability only |
| Historical lookup | Current-season HTTP publication only |
| Comparable research | Current-season HTTP publication only |
| Team outcomes | Aggregate JSON HTTP publication only |
| Website publication | Status page HTTP reachability only |
| Model checks | Latest completed existing GitHub code-check workflow and commit; not proof of live deployment or model accuracy |

The page distinguishes reconciled/passed checks, reachable publications,
stale sources, missing publications, unavailable sources, integrity
issues, and overdue/never-run audits. It prioritizes recorded issues
without auto-repairing data, changing grades, reranking Coach offers,
or scheduling additional release tests. Reloading the dashboard reads
stored results; it does not rerun checks. Existing device metrics,
job history, and data status panels remain available.

## Operations and limitations

The dedicated D1 tables are initialized and the Worker and Cron Trigger
are deployed. First observations depend on normal scheduled invocations.
There is no synthetic initial success record and no manual live run.
The new resources use products with Free allowances; no plan upgrade,
paid product or read replication was enabled. Actual account plan,
aggregate quotas and billing cannot be verified by these reports;
the Cloudflare dashboard remains authoritative. Account-wide limits
are shared with existing services. CPU or quota failures must not
cause a plan upgrade.

Future audit inputs can include compact, explicitly published provenance
manifests, private aggregate outcome reports, independently validated
model research and coverage summaries. Full raw record integrity,
predictive accuracy, actual account-wide usage, and exact deployment
parity are not established by this first control layer. Keep all private
data on its existing authenticated path. No automatic formula change
or repair is authorized by the audit.
