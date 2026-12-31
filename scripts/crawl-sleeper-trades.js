/* ============================================================
   CRAWL SLEEPER TRADES
   (Also each league-season's completed rookie drafts: fetchRookieDrafts.)
   KTC's trade database only goes back a few days, so this builds a longer
   history from Sleeper, where every league's trades are public by league
   id. Leagues come from two places:
   - Once a day, the Sleeper leagues linked in KTC's public trade feed (the
     same request fetch-ktc-trades.js makes): ~16,000 active dynasty leagues
     from all over, crawled first. Their managers shared those links with
     KTC; the site owner chose to include them (2026-10-01).
   - Walking outward from a seed league: a league's managers -> their other
     dynasty leagues this season -> those leagues' managers.
   Each league's previous seasons (previous_league_id) follow it, and every
   completed two-team trade is saved.

   Sleeper's terms (docs.sleeper.com): free for non-commercial use, and "stay
   under 1000 API calls per minute, otherwise, you risk being IP-blocked."
   This makes at most CALLS_PER_MIN (500 by default; the scheduled workflow sets
   795, or 395 during cooldown, below Sleeper's 1000/minute guidance; one call
   at a time, so slow responses can hold it lower), runs for
   RUN_MINUTES (the Action starts a run every hour, so it crawls nearly
   around the clock), never fetches a league twice, and stops on any 429.
   A server error (5xx) or network failure gets one retry after a minute's
   wait (a lone 502 is usually a hiccup on Sleeper's side); a second one in a
   row stops the run.

   Privacy: only trades are saved, never usernames or user ids. The crawl's
   to-do list (which managers and leagues to visit next) holds Sleeper ids,
   so it lives in .crawl/ (gitignored; kept between runs by the Action's
   cache), and the committed files only carry a short hash of each league id.

   Writes data/sleeper-trades/<season>.json.gz, gzipped JSON (not committed: at ~35,000 trades
   a day the raw files are kept as assets on the repo's "sleeper-trades"
   GitHub Release instead of in git history):
     { season, leagues: { leagueHash: [qbs, tepBonus, pprRec, teams] },
       trades: { transactionId: [date 'YYYY-MM-DD', leagueHash, sideA, sideB] } }
   where a side is what that team RECEIVED: Sleeper player ids, and picks as
   'p<season>-<round>'. Pricing and summaries happen downstream, at each
   trade's own date (data/history/ has player prices back to 2020, picks to
   2023).

   Also writes data/market-history/crawl-stats.json for the Data status page:
   counts only (leagues seen and queued, managers, trades and leagues per
   season, this run's calls, the last runs), never an id.

   node scripts/crawl-sleeper-trades.js                 one run (RUN_MINUTES)
   RUN_MINUTES=2 node scripts/crawl-sleeper-trades.js   a short test run
   ============================================================ */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');

const API = 'https://api.sleeper.app/v1';
const CALLS_PER_MIN = +process.env.CALLS_PER_MIN || 500;
const RUN_MINUTES = +process.env.RUN_MINUTES || 50;
const CALL_BUDGET = Math.floor(RUN_MINUTES * CALLS_PER_MIN);
const CURRENT_PRIORITY=process.env.DISCOVERY_MODE==='current-priority';
// Stop on the clock too: one call at a time, Sleeper's answers hold the real rate
// near 430 a minute, so the call budget alone ran ~58 minutes and hit the job's
// time limit before anything was saved (every run 2026-10-02 to 10-03).
const DEADLINE = Date.now() + RUN_MINUTES * 60000;
// Vault primary research scope: preserve existing pre-2024 files, but do not collect older league seasons.
const MIN_SEASON = 2024;
const SEEDS = ['1313454100225990656'];                  // The League of Gold
const ROOT = path.join(__dirname, '..');
const STATE = path.join(ROOT, '.crawl', 'sleeper-state.json');
const OUT = path.join(ROOT, 'data', 'sleeper-trades');
const UA = 'TheVault-trade-research/1.0 (non-commercial; github.com/jacobpalmer60-coder/vault)';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const hash = id => crypto.createHash('sha1').update(String(id)).digest('hex').slice(0, 12);
let calls = 0, lastCall = 0, stopped = '', retries = 0;
const budgetSpent = () => calls >= CALL_BUDGET || Date.now() >= DEADLINE; // out of calls or out of time

async function get(p, retry = true) {
  if (budgetSpent() || stopped) return null;
  const wait = lastCall + 60000 / CALLS_PER_MIN - Date.now();
  if (wait > 0) await sleep(wait);
  lastCall = Date.now();
  calls++;
  let res, problem = '';
  try { res = await fetch(API + p, { signal:AbortSignal.timeout(30000), headers: { 'User-Agent': UA, Accept: 'application/json' } }); }
  catch (e) { problem = `network error: ${e.message}`; }
  if (res?.status === 429) { require('./sleeper-rate-safety.js').recordRateLimit(res); stopped = 'Sleeper answered 429 (too many requests); stopping to be safe'; return null; }
  if (!problem && res.status >= 500) problem = `Sleeper answered ${res.status}`;
  if (problem) {
    // One retry after a minute (a lone 5xx is usually a hiccup on their side); twice in a row stops the run.
    if (retry) { await sleep(60000); retries++; return get(p, false); }
    stopped = `${problem}, again after a retry; stopping to be safe`;
    return null;
  }
  if (!res.ok) return null;
  const value=await res.json().catch(() => {throw Error('Incomplete Sleeper response')});
  require('./sleeper-endpoint-cache.js').write(p,value);
  return value;
}

function loadJson(file, fallback) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if(e.code==='ENOENT')return fallback;throw Error('Unusable saved crawl state'); } }
// Season files are gzipped: mostly repeated ids and dates, so they shrink several times over.
function loadGz(file, fallback) { try { return JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString('utf8')); } catch (e) { if(e.code==='ENOENT')return fallback;throw Error('Unusable saved crawl state'); } }
// Durable atomic file replacement for collector state and season archives:
// write a same-directory temp file, fsync it, then rename so a crash or full
// disk leaves the previous complete file intact (never a partial JSON/gzip).
function durableWrite(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = path.join(path.dirname(file), '.' + path.basename(file) + '.tmp-' + process.pid + '-' + crypto.randomBytes(6).toString('hex'));
  let fd = null;
  try {
    fd = fs.openSync(temp, 'wx', 0o644);
    fs.writeFileSync(fd, data);
    fs.fsyncSync(fd);
    fs.closeSync(fd); fd = null;
    fs.renameSync(temp, file);
    try { const dir = fs.openSync(path.dirname(file), 'r'); try { fs.fsyncSync(dir); } finally { fs.closeSync(dir); } } catch {}
  } catch (err) {
    if (fd != null) { try { fs.closeSync(fd); } catch {} }
    try { fs.rmSync(temp, { force: true }); } catch {}
    throw err;
  }
}
// Never retain every season's multi-million-trade JSON in the same V8 heap.
// Oldest seasons are flushed to disk before opening a new one.
const seasonFiles = new Map();
const MAX_OPEN_SEASONS = 2;
function writeSeason(season, doc, dir = OUT) {
  const file = path.join(dir, `${season}.json.gz`);
  // Serialize and compress before touching disk: a serialization error must
  // never truncate the previous known-good season archive.
  const payload = zlib.gzipSync(JSON.stringify(doc), { level: 6 });
  durableWrite(file, payload);
}
function seasonDoc(season) {
  if (seasonFiles.has(season)) {
    const doc = seasonFiles.get(season);
    seasonFiles.delete(season);
    seasonFiles.set(season, doc); // LRU
    return doc;
  }
  if (seasonFiles.size >= MAX_OPEN_SEASONS) {
    const [oldSeason, oldDoc] = seasonFiles.entries().next().value;
    writeSeason(oldSeason, oldDoc);
    seasonFiles.delete(oldSeason);
  }
  const file = path.join(OUT, `${season}.json.gz`);
  const doc = fs.existsSync(file) ? loadGz(file, null) : { season, leagues: {}, trades: {} };
  if (!doc) throw new Error(`Could not decode existing season ${season}; refusing to replace it`);
  seasonFiles.set(season, doc);
  return doc;
}

function format(league) {
  const rp = league.roster_positions || [];
  const qbs = rp.includes('SUPER_FLEX') || rp.filter(s => s === 'QB').length >= 2 ? 2 : 1;
  const sc = league.scoring_settings || {};
  return [qbs, +sc.bonus_rec_te || 0, +sc.rec || 0, league.total_rosters || 0];
}

// Two-team trades only: what each team received.
function tradeSides(tx) {
  if (tx.type !== 'trade' || tx.status !== 'complete' || (tx.roster_ids || []).length !== 2) return null;
  const [r1, r2] = tx.roster_ids, side = { [r1]: [], [r2]: [] };
  Object.entries(tx.adds || {}).forEach(([pid, rid]) => { if (side[rid]) side[rid].push(pid); });
  (tx.draft_picks || []).forEach(pk => { if (side[pk.owner_id]) side[pk.owner_id].push(`p${pk.season}-${pk.round}`); });
  if (!side[r1].length || !side[r2].length) return null;
  return [side[r1], side[r2]];
}

function validateLeagueSource(id,league){
  if(String(league.league_id)!==String(id)||!/^20\d\d$/.test(String(league.season)))throw Error('Mismatched league response');
  if(league.settings?.type===2&&Number(league.season)>=MIN_SEASON&&(
    !Array.isArray(league.roster_positions)||!league.roster_positions.length||
    !league.scoring_settings||typeof league.scoring_settings!=='object'||Array.isArray(league.scoring_settings)||
    !Object.keys(league.scoring_settings).length||!Number.isSafeInteger(league.total_rosters)||league.total_rosters<1))
    throw Error('Incomplete league format');
}

async function crawlLeague(state, id, nfl) {
  if (state.seenLeagues[id]) return;
  state.seenLeagues[id] = 1;
  const league = await get(`/league/${id}`);
  if (!league) { if (stopped || budgetSpent()) delete state.seenLeagues[id]; return; }
  validateLeagueSource(id,league);
  const season = +league.season;
  if (league.settings?.type !== 2 || season < MIN_SEASON) return;
  if (season === nfl.season) (state.currentLeagues ||= {})[id] = 1; // dynasty leagues only
  // Previous seasons of the same league go next, so each league's history fills in.
  if (league.previous_league_id && league.previous_league_id !== '0' && !state.seenLeagues[league.previous_league_id]) {
    if(CURRENT_PRIORITY)state.leagues.push(league.previous_league_id);else state.leagues.unshift(league.previous_league_id);
  }
  // This season's managers lead to their other dynasty leagues.
  if (season === nfl.season) {
    const users = await get(`/league/${id}/users`);
    (users || []).forEach(u => { if (u.user_id && !state.seenUsers[u.user_id]) { state.seenUsers[u.user_id] = 1; state.users.push(u.user_id); } });
  }
  seasonDoc(season).leagues[hash(id)] = format(league);
  // No trades after a league's trade deadline (99 = none), so those weeks are skipped.
  const deadline = +league.settings?.trade_deadline || 99;
  const lastWeek = Math.min(deadline, season < nfl.season ? 18 : Math.max(1, Math.min(18, nfl.week)));
  if (!(await fetchWeeks(id, season, 1, lastWeek))) {
    // Do not treat a 404 or malformed weekly page as a complete season.
    // Defer to the next run so a persistent failure cannot loop here.
    delete state.seenLeagues[id];
    deferredLeagues.add(id);
    return;
  }
  await fetchRookieDrafts(id, season);
  // This season's leagues keep trading: come back for the new weeks (revisitDue).
  if (season === nfl.season && nfl.week <= deadline) state.revisit[id] = { week: lastWeek, at: today(), dl: deadline };
}

/* The league's completed rookie drafts that season (ROOKIE_MAX_ROUNDS rounds or
   fewer, so startup drafts are skipped): who went where, for real rookie
   draft prices. Saved in the season file as
     drafts: { draftHash: [date 'YYYY-MM-DD', leagueHash, teams, [[pickNo, round, sleeperId], ...]] }
   Usually 2 calls (the draft list, then its picks). */
const ROOKIE_MAX_ROUNDS = 6;
async function fetchRookieDrafts(id, season) {
  const doc = seasonDoc(season), lh = hash(id);
  doc.drafts ||= {};
  const drafts = await get(`/league/${id}/drafts`);
  for (const d of drafts || []) {
    const dh = hash(d.draft_id);
    if (d.status !== 'complete' || !(+d.settings?.rounds <= ROOKIE_MAX_ROUNDS) || doc.drafts[dh]) continue;
    const picks = await get(`/draft/${d.draft_id}/picks`);
    if (!picks) return;
    const when = d.last_picked || d.start_time;
    const rows = picks.filter(p => p.player_id && p.pick_no && p.round).map(p => [p.pick_no, p.round, String(p.player_id)]);
    if (rows.length && when) doc.drafts[dh] = [new Date(when).toISOString().slice(0, 10), lh, +d.settings?.teams || rows.filter(r => r[1] === 1).length, rows];
  }
}

// One league's trades for weeks from..to; false if a call failed partway.
async function fetchWeeks(id, season, from, to) {
  const doc = seasonDoc(season), lh = hash(id);
  for (let week = from; week <= to; week++) {
    const txs = await get(`/league/${id}/transactions/${week}`);
    if (!Array.isArray(txs)||txs.some(t=>!t||t.type==='trade'&&t.status==='complete'&&
      (!t.transaction_id||!Number.isFinite(t.status_updated||t.created)))) return false;
    txs.forEach(tx => {
      const sides = tradeSides(tx);
      if (sides) doc.trades[tx.transaction_id] = [new Date(tx.status_updated || tx.created).toISOString().slice(0, 10), lh, ...sides];
    });
  }
  return true;
}

// This season's leagues crawled REVISIT_DAYS or more ago: fetch from the last
// week seen (it may have been partial) through this week. Up to a fifth of a run.
const REVISIT_DAYS = 7;
let deferredFormats=0;
const deferredLeagues=new Set();
function revisitRange(r,week){
  const dl=r.dl||99;
  return {from:Math.max(1,r.week-1),to:Math.min(dl,Math.max(1,Math.min(18,week))),done:week>dl};
}
const canRevisit=(doc,season,key)=>+doc.season===season&&Object.hasOwn(doc.leagues,key);
const today = () => new Date().toISOString().slice(0, 10);
async function revisitDue(state, nfl) {
  const cutoff = new Date(Date.now() - REVISIT_DAYS * 864e5).toISOString().slice(0, 10);
  // The short market window emphasizes overdue current-season updates;
  // leave the remaining call/time budget for discovery of new leagues.
  const share=CURRENT_PRIORITY?0.6:0.2,stopAt=calls+Math.floor(CALL_BUDGET*share),stopTime=Date.now()+Math.max(0,DEADLINE-Date.now())*share;
  const entries=Object.entries(state.revisit);
  if(CURRENT_PRIORITY)entries.sort((a,b)=>String(a[1].at).localeCompare(String(b[1].at)));
  for (const [id, r] of entries) {
    if (calls >= stopAt || stopped || budgetSpent() || (CURRENT_PRIORITY&&Date.now()>=stopTime)) break;
    if (r.at > cutoff) continue;
    const dl = r.dl || 99, {from,to,done}=revisitRange(r,nfl.week);
    // A surviving queue is not evidence for the missing league's settings.
    // Preserve its original cursor for offline reconciliation.
    if(!canRevisit(seasonDoc(nfl.season),nfl.season,hash(id))){deferredFormats++;continue}
    if (!(await fetchWeeks(id, nfl.season, from, to))) continue;
    if (done) delete state.revisit[id]; // past its trade deadline: done until next season
    else state.revisit[id] = { week: to, at: today(), dl };
  }
}

async function expandUser(state, uid, nfl) {
  const leagues = await get(`/user/${uid}/leagues/nfl/${nfl.season}`);
  if (leagues == null) { if (stopped || budgetSpent()) state.users.unshift(uid); return; }
  // The list carries each league's settings, so non-dynasty leagues are skipped for free.
  leagues.filter(l => l.settings?.type === 2 && !state.seenLeagues[l.league_id]).forEach(l => state.leagues.push(l.league_id));
}

function save(state, file = STATE) {
  // Flush trade documents first: a crash must never mark progress complete
  // while the trades it represents are missing.
  seasonFiles.forEach((doc, season) => writeSeason(season, doc));
  durableWrite(file, JSON.stringify(state));
}

// Once a day: the Sleeper leagues behind this week's trades in KTC's feed go to the front.
const KTC_FEED = 'https://keeptradecut.com/dynasty/trade-database/trades';
async function seedFromKtc(state) {
  if (state.ktcSeeded === today()) return;
  try {
    const res = await fetch(KTC_FEED, {
      method: 'POST', body: '{}',
      headers: { 'Content-Type': 'application/json;', Accept: 'application/json', Origin: 'https://keeptradecut.com', Referer: 'https://keeptradecut.com/dynasty/trade-database',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36' }
    });
    if (!res.ok) throw new Error(`KTC answered ${res.status}`);
    const ids = new Set();
    (await res.json()).forEach(t => { const m = String(t.settings?.leagueUrl || '').match(/sleeper\.app\/leagues\/(\d+)/); if (m) ids.add(m[1]); });
    const fresh = [...ids].filter(id => !state.seenLeagues[id]);
    state.leagues = [...fresh, ...state.leagues.filter(id => !ids.has(id))];
    state.ktcSeeded = today();
    console.log(`KTC feed: ${ids.size} Sleeper leagues, ${fresh.length} new to the crawl`);
  } catch (e) { console.log(`KTC seeding skipped: ${e.message}`); }
}

async function main() {
  const state = loadJson(STATE, null) || { leagues: [...SEEDS], users: [], seenLeagues: {}, seenUsers: {} };
  const st = await get('/state/nfl');
  if (!st) throw new Error('Could not read the NFL state from Sleeper: ' + stopped);
  const nfl = { season: +st.league_season || +st.season, week: +st.week || 1 };
  state.revisit ||= {};
  // New season: every manager seen so far gets looked up again (their leagues
  // roll over to new ids), and last season's leagues are done changing.
  if (state.season && state.season !== nfl.season) { state.users = Object.keys(state.seenUsers); state.revisit = {}; }
  state.season = nfl.season;
  const start = Date.now();
  await seedFromKtc(state);
  await revisitDue(state, nfl);
  let lastSave = Date.now();
  while (!budgetSpent() && !stopped) {
    if (state.leagues.length) await crawlLeague(state, state.leagues.shift(), nfl);
    else if (state.users.length) await expandUser(state, state.users.shift(), nfl);
    else break;
    // Every 15 minutes, not every 200 calls: with 5M trades a save takes a minute or more, and at
    // 200 calls most of each run went to saving (about 110 calls a minute, 2026-11-05).
    if (Date.now() - lastSave >= 900000) { save(state); lastSave = Date.now(); }
  }
  for(const id of deferredLeagues)state.leagues.push(id);
  save(state);
  writeStats(state, { calls, seconds: Math.round((Date.now() - start) / 1000), stopped, retries, startedAt: new Date(start).toISOString() });
  const counts = [...seasonFiles.values()].map(d => `${d.season}: ${Object.keys(d.trades).length} trades / ${Object.keys(d.leagues).length} leagues`);
  console.log(`${calls} calls in ${Math.round((Date.now() - start) / 1000)}s${stopped ? ` (stopped: ${stopped})` : ''}`);
  console.log(`Queue: ${state.leagues.length} leagues, ${state.users.length} managers; ${Object.keys(state.seenLeagues).length} leagues seen`);
  counts.forEach(c => console.log(c));
}

// Public crawl stats: counts only, never an id. Every season file on disk (the
// job downloads them all from the release first), plus this run and the last runs.
function writeStats(state, run, opts = {}) {
  const file = opts.file || path.join(ROOT, 'data', 'market-history', 'crawl-stats.json');
  const seasonsDir = opts.seasonsDir || OUT;
  const prev = loadJson(file, { runs: [] });
  const seasons = {};
  let trades = 0, leagues = 0;
  (fs.existsSync(seasonsDir) ? fs.readdirSync(seasonsDir).filter(f => f.endsWith('.json.gz')) : []).forEach(f => {
    const doc = seasonFiles.get(+f.slice(0, 4)) || loadGz(path.join(seasonsDir, f), null);
    if (!doc) return;
    const t = Object.keys(doc.trades).length, l = Object.keys(doc.leagues).length;
    seasons[doc.season] = { trades: t, leagues: l, rookieDrafts: Object.keys(doc.drafts || {}).length };
    trades += t; leagues += l;
  });
  const newTrades = trades - (prev.totals?.trades || 0);
  const out = {
    updated: new Date().toISOString(),
    totals: { trades, leagueSeasons: leagues, leaguesSeen: Object.keys(state.seenLeagues).length, managersSeen: Object.keys(state.seenUsers).length },
    deferredFormats,
    queue: { leagues: state.leagues.length, managers: state.users.length, revisits: Object.keys(state.revisit || {}).length },
    seasons,
    settings: { callsPerMinute: CALLS_PER_MIN, runMinutes: RUN_MINUTES, minSeason: MIN_SEASON, discoveryMode: CURRENT_PRIORITY?'current-priority':'normal' },
    ktcSeeded: state.ktcSeeded || null,
    runs: [{ at: run.startedAt, calls: run.calls, seconds: run.seconds, newTrades: Math.max(0, newTrades), stopped: run.stopped || '', retries: run.retries || 0 }, ...(prev.runs || [])].slice(0, 72)
  };
  // Atomic replace: readers never see a half-written stats JSON.
  durableWrite(file, JSON.stringify(out));
}

module.exports={revisitRange,canRevisit,loadJson,validateLeagueSource,writeSeason,writeStats,save};
if(require.main===module)main().catch(e => { console.error(e); process.exit(1); });
