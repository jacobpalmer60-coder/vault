# Vault Control Center

The existing Data status page now includes a continuously scheduled, bounded
public-evidence audit. The separate Cloudflare Worker `vault-control-audit`
uses only the dedicated `vault-control-audit` D1 database. Neither private
registry nor calculator research is bound to this Worker.

## Schedule and boundaries

The single Cron Trigger is `7,22,37,52 * * * *` (UTC). It rotates through
sixteen fixed checks, one per invocation, so each check is scheduled every
240 minutes. There are 96 scheduled invocations and at most 192 origin
requests per day (two per invocation for byte comparisons). Normal successful invocations write two logical audit
records; primary-key index maintenance and platform operations may count
as additional writes. No Sleeper requests, full-history downloads, new
crawler jobs, or automatic release tests are initiated. Requests have
a seven-second timeout; JSON parsing is capped at 64 KiB. Larger assets
are checked by HEAD only. The Free CPU budget can still cause a failure;
the UI explicitly marks missing or overdue observations.

Latest results occupy at most sixteen rows. Daily history is keyed by
check and rolling 30-day slot (at most 480 rows). The public fixed
GET /v1/status endpoint reads latest results and up to 128 recent daily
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
| Grade-price integrity | Six format tables, finite premiums, positive multipliers, freshness; absolute adjustments >=100% are review leads, not invalidity |
| Historical lookup | Current-season HTTP publication only |
| Comparable research | Current-season HTTP publication only |
| Team outcomes | Aggregate JSON HTTP publication only |
| Website publication | Status page HTTP reachability only |
| Model checks | Latest completed existing GitHub code-check workflow and commit; not proof of live deployment or model accuracy |
| Prospective price shadow | Sealed price-parity and package gates in existing SF/1QB shadow research; no automatic promotion |
| Research coverage | Compact six-format historical sample and mature outcome coverage; missing or weak evidence flagged |
| Deployment parity (four checks) | SHA-256 of published core, calculator HTML, Coach and grade-price file against GitHub main; bounded 1 MiB per file; temporary propagation differences are review leads |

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
The expanded checks reuse the existing audit Worker and D1 tables. The new resources use products with Free allowances; no plan upgrade,
paid product or read replication was enabled. Actual account plan,
aggregate quotas and billing cannot be verified by these reports;
the Cloudflare dashboard remains authoritative. Account-wide limits
are shared with existing services. CPU or quota failures must not
cause a plan upgrade.

The existing confidence-shadow workflow publishes an allowlisted compact
price research summary. The existing weekly Market history workflow publishes
historical pricing/outcome coverage and the largest descriptive gap-change
cohorts. Missing publications remain pending rather than passing. Private
team-outcome aggregates must be exported locally and reviewed before
publication; raw databases are never public. The local outcome exporter uses
indexed roster routes and history primary-key lookups and reports progress.

A read-only account analytics query can retrieve estimated Workers requests
and D1 row activity for an explicit period via the authorized connector.
The public Worker does not hold an account analytics or billing credential.
Billing read permission is unavailable, so no account-wide quota or spend
claim is made; the dashboard shows configured audit budgets separately.

Full raw-record integrity, held-out production roster/timeline accuracy,
full deployment parity, and live account-wide quota monitoring are not
established. Byte comparisons cover four selected resources, not browser
caches, all assets, or an atomic deployed release. The published research
gates address their stated targets only. Existing workflows may run on
push; no extra manual live testing or heavy research run was initiated.
No automatic formula change or repair is authorized by the audit.

## Model research backlog (December 8 expansion)

The compact `control-model-priorities.json` is generated from published pricing exclusions, six premium tables, and historical collection counts. It identifies review leads by format and year, includes up to five large premium examples per format, and flags missing research inputs. Counts of exclusion reasons overlap; a negligible-value-side exclusion is not automatically erroneous. The report preserves source timestamps and is rebuilt by existing market repricing and history jobs. One rotating audit checks report integrity and freshness; the 96 invocations/day schedule is unchanged. The market audit now distinguishes fetch, content type, and parse problems, with a bounded GitHub main fallback explicitly reported as a publication issue. No successful re-audit is claimed yet.

Private `VaultValues/scripts/vault-control-strategy-audit.cjs` produces an aggregate scoring diagnostic for held-out strict-v1 judgments (late trade weeks, hashed league holdout, complete four-week outcome observations), with progress reporting. It compares predicted change to observed team PPG change and a no-change baseline by competitive mode and predicted change band, requiring at least 100 sides and 50 league keys. Review and publish only the aggregate JSON as `data/market-history/control-strategy-validation.json` after running against private local data. No causal attribution or timeline forecast validation; no automatic model promotion. The frontend shows pending until the report is available.

The owner-local research bundle can run team outcome, roster calibration and Coach
ranking processors in sequence and records each job outcome. It never uploads
data. Roster calibration additionally reports held-out pretrade playoff/title
probabilities against explicit season outcomes when sample thresholds are met.
This is not validation of the trade-induced multi-year timeline model. Publication
of private aggregate reports and scheduled comparable and shadow research remains
necessary.

## Priority startup and bounded retries

The scheduler now ticks every five minutes at UTC minutes 2, 7, 12, and so on.
The regular rotation remains at :07/:22/:37/:52 (96 checks/day; four hours per
category). Missing observations and legacy immediate execution failures are
processed in batches of up to four per tick; each result is committed separately.
A full startup normally takes four ticks, subject to runtime and trigger delays.
Once initialized, spare ticks only read the queue unless a transient failure is
eligible for a retry. Two retries per audit cycle, with five- and fifteen-minute
backoff eligibility, are permitted; actual execution may occur later. Missing
optional publications and validated source inconsistencies are not retried in a
loop. The public report distinguishes audit execution errors, source failures,
missing publications and integrity issues, and provides regular schedule and
retry eligibility timestamps. Public GET remains read-only and cached for 60s.
The audit_retry table holds at most 16 entries. Configured upper workload bounds
are 288 scheduler ticks/day, 96 regular checks/day, up to 192 spare retry checks,
plus up to 16 initial bootstrap observations, three logical writes per check.
These are design bounds under nonoverlapping normal scheduling, not measured
account usage or a billing guarantee. No additional Sleeper calls or live grading
tests are introduced.

## Event-driven source monitoring (supersedes fixed rotation policy)

`control-source-receipts.yml` publishes an allowlisted manifest of public Git blob
identities and the latest completed main-branch code-check receipt. It runs after
relevant existing publication jobs or direct source changes, not as another
Sleeper collector or live testing job. No source data beyond identities and the
existing CI receipt is included. Changes are committed only when the manifest
changes; concurrent publication conflicts are retried against current main.

The Worker polls the compact receipt at most every fifteen minutes, with the
existing five-minute scheduler handling startup, changed sources and bounded
retries. It retains the last usable receipt for one hour if retrieval fails,
then falls back to time-based auditing. Old healthy observations are not falsely
bound to a new version: an unverified watch baseline is recorded until their
next actual observation. Changed identities reset the per-version retry cycle;
failed attempts are recorded so an unchanged failed version cannot bypass retry
limits. Small JSON files and source-side parity bytes are matched to expected
Git blob identities when available; HEAD checks establish reachability only.
Healthy unchanged checks are parked until source evidence expires, and unchanged
research/structural findings receive a daily fallback check. Known missing optional
publications wait for a changed manifest while source monitoring is available.

The public dashboard separates active findings, waiting evidence, and healthy
systems. Related observations are grouped with dependency context; grouping is
not a definitive root-cause diagnosis. Healthy details are collapsed by default.
The system does not rewrite models, delete data, or change billing. Source
receipts are an eventually consistent publication signal, not an instantaneous
webhook or proof of live deployment. No public write or administrative endpoint
is exposed.
