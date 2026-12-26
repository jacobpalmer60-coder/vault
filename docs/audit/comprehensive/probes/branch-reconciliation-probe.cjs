#!/usr/bin/env node
'use strict';
/* Read-only branch reconciliation register generator.
   Usage: node probes/branch-reconciliation-probe.cjs [repoRoot] [mainRef] [outFile]
   Computes divergence vs origin/main for every remote branch, patch equivalence,
   differing files, and a disposition. Never changes refs. */
const fs = require('fs'), path = require('path'), cp = require('child_process');
const ROOT = path.resolve(process.argv[2] || '.');
const MAIN = process.argv[3] || 'origin/main';
const OUT = process.argv[4] || path.join(__dirname, '..', 'BRANCH_RECONCILIATION_REGISTER.json');
const g = (...a) => { try { return cp.execFileSync('git', ['-C', ROOT, ...a], { encoding: 'utf8', maxBuffer: 1e8 }).trim(); } catch { return ''; } };
const mainSha = g('rev-parse', MAIN);
const localAuditTip = g('rev-parse', 'audit/comprehensive-system-baseline');
const refs = g('for-each-ref', '--format=%(refname:short)', 'refs/remotes/origin').split('\n').filter(n => n && n !== 'origin' && n !== 'origin/HEAD' && n !== MAIN);
const rows = [];
for (const name of refs) {
  const sha = g('rev-parse', name);
  const [date, ...subParts] = g('log', '-1', '--format=%cI|%s', sha).split('|'); const subject = subParts.join('|');
  const ahead = +(g('rev-list', '--count', `${MAIN}..${sha}`) || 0), behind = +(g('rev-list', '--count', `${sha}..${MAIN}`) || 0);
  const merged = ahead === 0;
  let patchEquivalent = 0, patchUnique = 0;
  if (!merged) for (const l of g('cherry', MAIN, sha).split('\n').filter(Boolean)) { if (l.startsWith('-')) patchEquivalent++; else patchUnique++; }
  const mb = g('merge-base', MAIN, sha);
  const changed = g('diff', '--name-only', mb, sha).split('\n').filter(Boolean);
  let sameOnMain = 0; const differing = [];
  for (const f of changed) { if (g('diff', '--name-only', sha, MAIN, '--', f) === '') sameOnMain++; else differing.push(f); }
  const diffFilesVsMain = g('diff', '--name-only', sha, MAIN).split('\n').filter(Boolean);
  const uniqueCommits = g('log', '--format=%h %s', '--no-merges', `${MAIN}..${sha}`).split('\n').filter(Boolean).slice(0, 6);
  let status = merged ? 'merged' : diffFilesVsMain.length === 0 ? 'content-identical' : patchUnique === 0 ? 'patch-equivalent' : 'unmerged';
  const short = name.replace(/^origin\//, '');
  let disposition, notes = '';
  if (short === 'audit/comprehensive-system-baseline') {
    disposition = 'keep-audit-record';
    notes = `Audit branch; origin ref at scan was ${sha.slice(0, 8)}, local audit tip was ${localAuditTip.slice(0, 8)} (includes Step 3 commit). Not for merge.`;
  } else if (short === 'pr-90' || short === 'freebuff/722f80bb0b06528553523aa6') {
    disposition = 'vault-5-candidate-review-only';
    notes = 'Draft PR #90 candidate (same SHA as ' + (short === 'pr-90' ? 'freebuff branch' : 'pr-90') + '). Do not merge or deploy in audit; 111 changed files, 163 differing files vs main; Step 1-2 findings open.';
  } else if (short === 'docs/vault-5-master-plan') {
    disposition = 'superseded-docs-only';
    notes = 'Single docs-only commit (docs/VAULT_5_MASTER_PLAN.md) based 46 commits behind main; PR #90 carries the Vault 5 plan and implementation. No unique code.';
  } else if (short === 'feature/crawler-lifecycle-readiness') {
    disposition = 'potentially-useful-unmerged';
    notes = '3 unique commits, 8 files; synthetic checker passes (leg=0 fix, draft refresh, exact timestamps, sealed field coverage). Not merged; requires private importer/DB tests 1-4 before any decision.';
  } else if (short === 'fix/reader-dispatch-clock') {
    disposition = 'small-old-unmerged-fix-review';
    notes = `1 unique commit, 2 files (pull-league-deltas.js, check-sleeper-paced-reader.cjs), ${behind} commits behind main. Compare with main/crawler branch dispatch logic; likely superseded but not proven equivalent.`;
  } else if (merged) {
    disposition = 'merged-no-action'; notes = 'Tip is an ancestor of origin/main.';
  } else if (status === 'patch-equivalent') {
    disposition = 'equivalent-superseded-archive-candidate';
    notes = `All ${patchEquivalent} non-merge commits are patch-equivalent in main (git cherry -); tree differs only because main advanced. Archive candidate after owner check.`;
  } else if (changed.length <= 8) {
    disposition = 'small-unmerged-snapshot-inspect-if-needed';
    notes = `Unmerged topic snapshot (${changed.length} files changed since merge-base, ${differing.length} differ from current main), ${behind} commits behind main. Low priority; verify owner intent before any reuse.`;
  } else {
    disposition = 'unmerged-superseded-snapshot';
    notes = `Large unmerged snapshot (${changed.length} files changed, ${differing.length} differ from current main), ${behind} commits behind main. Treat as obsolete unless owner identifies a unique change.`;
  }
  rows.push({ branch: short, tip: sha, date, subject, ahead, behind, merged, patchEquivalentCommits: patchEquivalent, patchUniqueCommits: patchUnique, status, filesChangedSinceMergeBase: changed.length, filesAlreadySameOnMain: sameOnMain, differingFiles: differing.length, differingSample: differing.slice(0, 15), diffFilesVsMain: diffFilesVsMain.length, uniqueCommits, disposition, notes });
}
rows.sort((a, b) => b.date.localeCompare(a.date) || a.branch.localeCompare(b.branch));
const countBy = (arr, fn) => arr.reduce((a, x) => { const k = fn(x); a[k] = (a[k] || 0) + 1; return a; }, {});
const register = {
  schema: 1, kind: 'vault-audit-branch-reconciliation-register', generatedAt: new Date().toISOString(),
  baseline: { mainRef: MAIN, mainSha, localAuditTip, totalRemoteBranchesExcludingMain: rows.length, note: 'Remote refs as present in the local clone at scan time; origin was not re-fetched. No branch was merged, deleted or modified.' },
  summary: { byStatus: countBy(rows, r => r.status), byDisposition: countBy(rows, r => r.disposition), byPrefix: countBy(rows, r => r.branch.split('/')[0]), byMonth: countBy(rows, r => r.date.slice(0, 7)) },
  keyBranches: rows.filter(r => !['unmerged-superseded-snapshot', 'merged-no-action', 'equivalent-superseded-archive-candidate'].includes(r.disposition)),
  branches: rows
};
fs.writeFileSync(OUT, JSON.stringify(register, null, 1) + '\n');
console.log(JSON.stringify({ out: OUT, mainSha, total: rows.length, byStatus: register.summary.byStatus, byDisposition: register.summary.byDisposition, keyBranches: register.keyBranches.map(r => r.branch + ' :: ' + r.disposition) }, null, 1));
