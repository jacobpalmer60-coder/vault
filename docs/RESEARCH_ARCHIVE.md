# Calculator research archival and recovery

The live research Worker was redeployed with inherited bindings and unchanged
Turnstile credentials. The D1 archive migration adds an indexed explicit
archive-consent flag and an erasure revision counter. Only new records with
the expanded backup consent are export eligible; older consent is not extended
retroactively. The migration is additive and was applied to the live D1.
Fresh installations must apply schema.sql, matching.sql, audit.sql and
archive-migration.sql before deploying the current Worker.

The dedicated `vault-calculator-archive` Worker accepts short-lived GitHub
OIDC only for the private `jacobpalmer60-coder/vaultvalues` repository (numeric
ID 1408032758), main branch, calculator-archive.yml workflow and expected
audience. It verifies signature, issuer, expiration, repository visibility and
workflow identity. No visitor authentication, Cloudflare API token or public
read endpoint is required. The Worker uses the existing D1 research database.

The private repository has a bounded workflow to export a consistent
consent-eligible snapshot, erasure ledger and recorded match metadata. It
uses paginated queries, a 4,000 evaluation/64 MiB plaintext and 20,000 erasure
cap, a 210-second export deadline and five-minute Actions job timeout. Any
exceeded cap or incomplete read preserves the previous snapshot. Changes to
the erasure revision during export/publication invalidate the candidate.
The workflow encrypts the snapshot in memory with AES-256-GCM and a random
key wrapped by RSA-OAEP/SHA-256 using the existing research public key.
Only ciphertext is uploaded to a rolling private release
`calculator-research-encrypted`. It uploads a unique candidate, checks
acknowledged size, rechecks erasures, then removes prior matching snapshots.
No raw records are committed to git. If removal fails, inspect and reconcile
the old private assets. This is not an immutable perpetual backup.

## Activation and recovery

Private GitHub Actions billing is independent of Cloudflare. The scheduled
job is gated by the private repo variable `VAULT_RESEARCH_ARCHIVE_AUTO=true`.
Do not set that variable or run a billable private job until the owner's
included minutes and zero-spend budget are confirmed. Manual dispatch is
available once the owner confirms those constraints. The initial archive
workflow has not run; there is not yet a verified private backup.
At one five-minute job/day, the theoretical scheduled runner maximum is
155 minutes in a 31-day month, excluding manual runs and other workflows.

The snapshot uses the existing sealed league format: 4-byte big-endian
wrapped-key length, RSA-wrapped AES key, 12-byte IV, 16-byte authentication
tag, gzip ciphertext. Restore needs the existing owner private key; it is
not on GitHub or Cloudflare. Decrypt and authenticate before parsing.
Reconcile against the newest available erasure ledger and exclude revoked
owner hashes. A stale snapshot may contain data erased after its cutoff;
do not restore it without a trustworthy later ledger. Deletion is immediately
reflected in live D1 and in the next successful replacement archive;
there is no claim of instant physical deletion from provider backups.
Do not purge D1 or promote a restored dataset automatically. Restore tooling
and end-to-end restore validation are not yet completed.

The 4,000-record cap is a deliberate free-tier first-stage bound, not the
capacity of the database. Larger volumes will need incremental owner-keyed
archive segmentation with deletion reconciliation. Keep all private data
inside the private repository; do not share archive exports publicly.
