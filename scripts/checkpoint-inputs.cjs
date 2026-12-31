'use strict';
/* Collector checkpoint gate.
   Default behavior is unchanged: a missing, empty or malformed collection
   checkpoint aborts the job so collection cannot silently restart from zero.
   An owner can explicitly opt into a documented fresh-start recovery with
   `node scripts/checkpoint-inputs.cjs --recover-fresh` or by setting
   VAULT_ALLOW_FRESH_CHECKPOINT=1 for one run. Recovery never deletes raw
   releases or resets progress silently; it only lets the collector initialize
   new state from its configured seeds and report the restart in its log. */
const fs = require('node:fs');
const os = require('node:os');
const RECOVERY_FLAG = '--recover-fresh';
const RECOVERY_ENV = 'VAULT_ALLOW_FRESH_CHECKPOINT';
const dict = x => x && typeof x === 'object' && !Array.isArray(x);

function stateStatus(value, kind) {
  if (kind === 'market') {
    if (!dict(value)) return { ok: false, problem: 'sleeper-state.json is missing or not an object' };
    if (!dict(value.seenLeagues) || !Object.keys(value.seenLeagues).length) return { ok: false, problem: 'sleeper-state.json has missing or empty seenLeagues' };
    if (!dict(value.seenUsers) || !Array.isArray(value.leagues) || !Array.isArray(value.users)) return { ok: false, problem: 'sleeper-state.json has invalid seenUsers/leagues/users shape' };
    return { ok: true, problem: null };
  }
  if (!dict(value)) return { ok: false, problem: 'league-pull/state.json is missing or not an object' };
  if (!Array.isArray(value.done) || !Array.isArray(value.known)) return { ok: false, problem: 'league-pull/state.json has missing done/known arrays' };
  return { ok: true, problem: null };
}

function diagnose(market, league) {
  const m = stateStatus(market, 'market'), l = stateStatus(league, 'league');
  return { ok: m.ok && l.ok, market: m, league: l };
}

function recoveryRequested(argv = process.argv.slice(2), env = process.env) {
  return argv.includes(RECOVERY_FLAG) || env[RECOVERY_ENV] === '1';
}

function check(market, league) {
  const d = diagnose(market, league);
  if (!d.ok) {
    const problems = [d.market.problem, d.league.problem].filter(Boolean).join('; ');
    throw Error('Missing or invalid collection checkpoint (' + problems + '). Restore the previous known good state before collecting. ' +
      'For an owner-approved fresh-start recovery, read "Collector checkpoint recovery" in docs/cloud-operations.md and run with --recover-fresh or ' + RECOVERY_ENV + '=1 exactly once.');
  }
}

function readCheckpoint(file) {
  try { return JSON.parse(fs.readFileSync(file)); } catch { return null; }
}

function runnerInfo() {
  const mem = fs.readFileSync('/proc/meminfo', 'utf8').match(/MemTotal:\s+(\d+)/);
  const disk = fs.statfsSync(process.env.RUNNER_TEMP || os.tmpdir());
  return { mib: Math.floor(Number(mem?.[1]) / 1024), scratchMib: Math.floor(disk.bavail * disk.bsize / 1048576) };
}

check.diagnose = diagnose;
check.stateStatus = stateStatus;
check.recoveryRequested = recoveryRequested;
check.RECOVERY_FLAG = RECOVERY_FLAG;
check.RECOVERY_ENV = RECOVERY_ENV;
module.exports = check;

if (require.main === module) {
  const market = readCheckpoint('.crawl/sleeper-state.json');
  const league = readCheckpoint('.league-pull/state.json');
  const d = diagnose(market, league);
  if (!d.ok) {
    if (!recoveryRequested()) check(market, league); // throws the standard guided error
    const reset = [d.market.ok ? null : 'crawl (' + d.market.problem + ')', d.league.ok ? null : 'league-pull (' + d.league.problem + ')'].filter(Boolean);
    console.warn('RECOVERY MODE ENABLED via ' + (process.argv.includes(RECOVERY_FLAG) ? RECOVERY_FLAG : RECOVERY_ENV + '=1') + ': allowing fresh collection checkpoint(s): ' + reset.join(', ') + '.');
    console.warn('Collection will initialize from configured seeds and may revisit previously collected leagues. Existing raw release archives are not deleted. Record this owner-approved restart in the run log and follow docs/cloud-operations.md.');
  }
  const info = runnerInfo();
  console.log('Runner MiB', info.mib, 'available scratch MiB', info.scratchMib);
}
