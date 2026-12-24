/* ============================================================
   PULL LEAGUE DELTAS
   Whole-league data for judging trades: rosters, records, matchups, picks, which contending
   status and team archetypes come from. The crawl only keeps trades, so this fills the gap
   from GitHub Actions, with no computer left on (user, 2026-11-04).

   Only what changed: each NFL week it reads every league with trades for the weeks since
   the last pass, plus current rosters and picks, about 10 calls a league instead of 44. A
   league it hasn't seen in full gets everything once, with or without trades on file.

   Team data is never published (user, 2026-10-08), and a public repo can't keep a secret, so
   each run's output is sealed to a public key before it leaves this job: AES-256-GCM with a
   fresh key, that key wrapped with RSA-OAEP to scripts/keys/league-pull.pub.pem. The private key
   exists only on the research computer, which downloads and merges these (VaultValues
   apply-league-pulls.js). Logs carry counts only, never an id.

   Reads .crawl/sleeper-state.json (the crawl's list, restored from its cache) and
   data/sleeper-trades/<season>.json.gz (to put leagues with trades first). Progress
   is hashes only, in .league-pull/state.json (its own cache).

   Sleeper stores offseason transactions in week 1, not week 0: direct checks
   of two existing leagues on 2026-12-24 returned no week-0 rows and week-1
   rows dated from the prior February through September. Requests therefore
   start at week 1 even while NFL state reports week 0. Keep the reported leg
   value exactly, including zero when a source reports it.
     node scripts/pull-league-deltas.js                  one run (RUN_MINUTES)
     LEAGUE_LIST=ids.json OUT_FILE=x.bin ...             a test on a few leagues
   ============================================================ */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const checkpoint = require('./sleeper-historical-checkpoint.js');

const API = 'https://api.sleeper.app/v1';
const CALLS_PER_MIN = +process.env.CALLS_PER_MIN || 450;
const RUN_MINUTES = +process.env.RUN_MINUTES || 42;
const STARTED = Date.now();
let DEADLINE = STARTED + RUN_MINUTES * 60000;
const FIRST_WEEK = +process.env.FIRST_WEEK || 6; // the last full pull ended around week 7
const ROOT = path.join(__dirname, '..');
const STATE = path.join(ROOT, '.league-pull', 'state.json');
const KNOWN = path.join(ROOT, 'data', 'league-pull-known.txt.gz');
const OUT = process.env.OUT_FILE || path.join(ROOT, '.league-pull', 'pull.bin');
const UA = 'TheVault-trade-research/1.0 (non-commercial; github.com/jacobpalmer60-coder/vault)';

const hash = id => crypto.createHash('sha1').update(String(id)).digest('hex').slice(0, 12);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const loadJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch(e) { if(e.code==='ENOENT')return d; throw Error('Invalid league checkpoint or input'); } };
let calls = 0, lastCall = 0, stopped = '', pauseUntil = 0;
let inFlight=0,peakInFlight=0,responseCount=0,responseMs=0,latencyMs=300,networkProblems=0;
let windowLimit=4;
const maxWindow=12;
function throughput(){const seconds=Math.max(0.001,(Date.now()-STARTED)/1000);return {collectionSeconds:Math.round(seconds),callsPerMinute:Math.round(calls*60/seconds),peakInFlight,meanResponseMs:responseCount?Math.round(responseMs/responseCount):null,networkProblems,windowLimit,rateCeiling:rate};}
function observeLatency(ms){responseCount++;responseMs+=ms;latencyMs=0.85*latencyMs+0.15*ms;const desired=Math.max(2,Math.min(maxWindow,Math.ceil(latencyMs*rate/60000)+2));if(desired>windowLimit)windowLimit++;else if(desired<windowLimit)windowLimit--;}
const outOfTime = () => Date.now() >= DEADLINE || !!stopped;
const rate = Math.max(1,Math.min(800,CALLS_PER_MIN));
// Single collector, shared paced start gate. Only independent endpoints overlap.
// No request can start after a stop or deadline; retries use the same gate.
let startGate = Promise.resolve();
async function acquire(start){
  const turn=startGate.then(async()=>{
    while(!outOfTime()){
      const wait=Math.max(lastCall+Math.ceil(60000/rate),pauseUntil)-Date.now();
      if(wait<=0){
        // Pace actual dispatch, including synchronous fetch / signal setup.
        // Return a wrapper so the gate never waits for the HTTP response.
        calls++;
        try{return {request:start()};}finally{lastCall=Date.now();}
      }
      await sleep(Math.min(wait,1000));
    }
    return false;
  });
  startGate=turn.then(()=>{},()=>{});
  return turn;
}
async function get(p, retry = true) {
  let res, problem = '', value=null, began;
  try {
    const ticket=await acquire(()=>{
      began=Date.now();inFlight++;peakInFlight=Math.max(peakInFlight,inFlight);
      return fetch(API+p,{signal:AbortSignal.timeout(20000),headers:{'User-Agent':UA,Accept:'application/json'}});
    });
    if(!ticket)return null;
    res=await ticket.request;
    if(res.ok)value=await res.json().catch(()=>null);
  } catch { problem='network error'; }
  finally{
    if(began!=null)inFlight--;
    if(res?.ok&&value!==null)observeLatency(Date.now()-began);
  }
  if (res?.status === 429) { if(!stopped){require('./sleeper-rate-safety.js').recordRateLimit(res);} stopped = 'Sleeper answered 429; stopping to be safe'; return null; }
  if (!problem && res.status >= 500) problem = `Sleeper answered ${res.status}`;
  if (problem) {
    networkProblems++;windowLimit=2;
    if(!retry){stopped = `${problem} after a retry; stopping to be safe`;return null;}
    pauseUntil=Math.max(pauseUntil,Date.now()+60000);
    return get(p,false);
  }
  return res.ok ? value : null;
}
// Rolling bounded window: a slow endpoint does not stall its peers. Keep one
// league/checkpoint in flight and return results in original week order.
// Drain all started work on failure before the checkpoint can be cleared.
async function readWeeks(read,id,kind,weeks){
 const rows=new Array(weeks.length),pending=new Set();let next=0,failed=false;
 function launch(i){
  let task;
  task=Promise.resolve().then(()=>read(`/league/${id}/${kind}/${weeks[i]}`))
   .then(v=>{if(!Array.isArray(v))failed=true;else rows[i]=[weeks[i],v];},()=>{failed=true;})
   .finally(()=>pending.delete(task));
  pending.add(task);
 }
 while(next<weeks.length||pending.size){
  if(outOfTime())failed=true;
  while(!failed&&next<weeks.length&&pending.size<windowLimit)launch(next++);
  if(!pending.size)break;
  await Promise.race(pending);
 }
 return failed||stopped||next!==weeks.length?null:rows;
}

// A global cycle rollover must not skip an unfinished league's pages.
// Week 0 is an NFL offseason state, but the first Sleeper transaction and
// matchup bucket is week 1. Cursors therefore stay in 1..18.
function resumeFrom(cursors,h,fallback,week){
 const prior=cursors[h];
 const last=Math.max(1,week), base=Math.max(1,fallback);
 if(prior===undefined)return Math.min(last,base);
 if(!Number.isInteger(prior)||prior<0||prior>week)throw Error('Invalid league week cursor');
 return Math.min(base,Math.max(1,prior-1));
}
function regularRows(rows,ids){
 if(rows.length!==ids.size||new Set(rows.map(x=>x?.roster_id)).size!==ids.size)return false;
 const pairs=new Map();
 for(const row of rows){
  if(!ids.has(row?.roster_id)||!Number.isFinite(row.custom_points??row.points))return false;
  const m=row.matchup_id;
  if(m==null)continue; // Some leagues have explicit byes.
  pairs.set(m,(pairs.get(m)||0)+1);
 }
 return [...pairs.values()].every(n=>n===2);
}
// All league drafts and selections. Pending drafts stay flagged so a later
// current pull refreshes them after the draft runs. Older archives keep the
// same drafts / draft_picks structure; the flags are additive metadata.
async function readDrafts(read,id,league){
 const drafts=await read(`/league/${id}/drafts`);
 if(!Array.isArray(drafts))return null;
 const draft_picks={};
 for(const d of drafts){
  if(!d.draft_id)return null;
  const p=await read(`/draft/${d.draft_id}/picks`);
  if(!Array.isArray(p))return null;
  draft_picks[d.draft_id]=p;
 }
 const pending=drafts.some(d=>d.status!=='complete')||(!drafts.length&&['pre_draft','drafting'].includes(league?.status));
 return {drafts,draft_picks,pending};
}
// Null unless every part of the league arrived, so a half-read league is tried again next run.
async function pullLeague(id, from, week, full, expectedSeason = null, read = get, includeDrafts = false) {
  const endpointCapturedAt={};
  const readTimed=async p=>{const v=await read(p);if(v!==null&&v!==undefined)endpointCapturedAt[p]=Date.now();return v;};
  const league = await readTimed(`/league/${id}`);
  if (!league) return null;
  if (league.settings?.type !== 2) return { skip: true };
  if(expectedSeason!==null && String(league.season)!==String(expectedSeason))return {skip:true};
  const rosters = await readTimed(`/league/${id}/rosters`);
  const traded = await readTimed(`/league/${id}/traded_picks`);
  if (!Array.isArray(rosters) || !rosters.length || !Array.isArray(traded)) return null;
  const throughWeek=Math.max(1,Math.min(18,week));
  const start = full ? 1 : Math.max(1,from), transactions = [], matchups = {};
  const weeks=end=>Array.from({length:Math.max(0,Math.min(end,throughWeek)-start+1)},(_,i)=>start+i);
  const txRows=await readWeeks(readTimed,id,'transactions',weeks(18));
  if(!txRows)return null;
  for(const [w,t] of txRows)t.forEach(x=>transactions.push({...x,leg:x.leg??w}));
  const matchRows=await readWeeks(readTimed,id,'matchups',weeks(17));
  if(!matchRows)return null;
  const ids=new Set(rosters.map(r=>r.roster_id));
  if(ids.size!==rosters.length||league.total_rosters&&ids.size!==league.total_rosters)return null;
  for(const [w,m] of matchRows){
    if(w<week&&w>=(league.settings.start_week||1)&&w<league.settings.playoff_week_start&&!regularRows(m,ids))return null;
    matchups[w]=m;
  }
  const out = { h: hash(id), full, from: start, league, rosters, traded_picks: traded, transactions, matchups };
  const brackets=full||league.status==='post_season'||league.status==='complete';
  if (brackets) {
    const winners = await readTimed(`/league/${id}/winners_bracket`), losers = await readTimed(`/league/${id}/losers_bracket`);
    if(!Array.isArray(winners)||!Array.isArray(losers))return null;
    out.winners_bracket=winners;out.losers_bracket=losers;
  }
  if (full) {
    const users = await readTimed(`/league/${id}/users`);
    if (!Array.isArray(users)) return null;
    out.users = users.map(u => ({ user_id: u.user_id, is_owner: u.is_owner }));
  }
  if (full || includeDrafts) {
    const d = await readDrafts(readTimed,id,league);
    if (!d) return null;
    out.drafts=d.drafts;out.draft_picks=d.draft_picks;
    out.drafts_complete=!d.pending;out.draft_refresh_required=!!d.pending;
  }
  out.captured_at=new Date().toISOString();
  out.endpoint_captured_at=endpointCapturedAt;
  out.endpoint_coverage={transactions:[start,Math.min(18,throughWeek)],matchups:[start,Math.min(17,throughWeek)],drafts:full||includeDrafts,draft_picks:full||includeDrafts,users:full,rosters:true,traded_picks:true,brackets};
  return stopped ? null : out;
}

function seal(plain, pubPem) {
  const key = crypto.randomBytes(32), iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  const wrapped = crypto.publicEncrypt({ key: pubPem, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, key);
  const len = Buffer.alloc(4);
  len.writeUInt32BE(wrapped.length);
  return Buffer.concat([len, wrapped, iv, cipher.getAuthTag(), body]);
}

// Historical recovery alternates with current league maintenance while work is ready.
// A successful repair phase can hand off the remaining window to trade discovery.
// Historical work uses the existing crawl's private raw IDs, matched against
// actual annual market league hashes, and never logs individual IDs.
function marketTargets(doc){const m=new Map();for(const t of Object.values(doc.trades||{}))if(Array.isArray(t)&&typeof t[1]==='string')m.set(t[1],(m.get(t[1])||0)+1);return m;}
// A reconciliation plan is opt-in evidence of missing endpoints. Without
// it, never blindly backfill historical leagues already present locally.
const PLAN=process.env.LEAGUE_REPAIR_PLAN || path.join(ROOT,'data','league-repair-plan.json.gz');
const F={league:1,rosters:2,traded_picks:4,drafts:8,draft_picks:16,winners_bracket:32,losers_bracket:64};
const weekList=m=>Array.from({length:18},(_,i)=>i+1).filter(w=>m&(1<<(w-1)));
function validTask(x){return Array.isArray(x)&&x.length===5&&x.every(Number.isSafeInteger)&&x[0]>=0&&x[0]<=127&&x[1]>=0&&x[1]<2**18&&x[2]>=0&&x[2]<2**17&&x[3]>0&&[0,1].includes(x[4]);}
async function pullRepair(id,y,task,read=get){
 const [fields,txMask,matchMask,,full]=task;
 if(full)return pullLeague(id,1,18,true,y,read);
 const out={h:hash(id),league_id:id,repair:true,full:false,captured_at:new Date().toISOString()};
 if(fields&F.league){const lg=await read('/league/'+id);if(!lg)return null;if(lg.settings?.type!==2||String(lg.season)!==String(y))return {skip:true};out.league=lg;}
 for(const k of ['rosters','traded_picks','winners_bracket','losers_bracket']){
  if(!(fields&F[k]))continue;
  const v=await read('/league/'+id+'/'+k);if(!Array.isArray(v)||(k==='rosters'&&!v.length))return null;out[k]=v;
 }
 if(fields&(F.drafts|F.draft_picks)){
  const drafts=await read('/league/'+id+'/drafts');if(!Array.isArray(drafts))return null;
  out.drafts=drafts;
  if(fields&F.draft_picks){out.draft_picks={};for(const d of drafts){if(!d.draft_id)return null;const v=await read('/draft/'+d.draft_id+'/picks');if(!Array.isArray(v))return null;out.draft_picks[d.draft_id]=v;}}
 }
 if(txMask){out.transactions=[];out.transaction_weeks=[];const rows=await readWeeks(read,id,'transactions',weekList(txMask));if(!rows)return null;for(const [w,v] of rows){out.transactions.push(...v.map(t=>({...t,leg:t.leg??w})));out.transaction_weeks.push(w);}}
 if(matchMask){out.matchups={};const rows=await readWeeks(read,id,'matchups',weekList(matchMask));if(!rows)return null;for(const [w,v] of rows)out.matchups[w]=v;}
 out.endpoint_coverage={
  league:!!(fields&F.league),rosters:!!(fields&F.rosters),traded_picks:!!(fields&F.traded_picks),
  drafts:!!(fields&(F.drafts|F.draft_picks)),draft_picks:!!(fields&F.draft_picks),
  winners_bracket:!!(fields&F.winners_bracket),losers_bracket:!!(fields&F.losers_bracket),
  transactions:txMask?weekList(txMask):[],matchups:matchMask?weekList(matchMask):[]
 };
 return stopped?null:out;
}
async function historical(state,currentSeason,known){
 if(!fs.existsSync(PLAN))return {empty:true,reason:'waiting for offline reconciliation plan'};
 const bytes=fs.readFileSync(PLAN),digest=crypto.createHash('sha256').update(bytes).digest('hex'),plan=JSON.parse(zlib.gunzipSync(bytes));
 if(plan.schemaVersion!==1||!plan.seasons||Object.entries(F).some(([k,v])=>plan.fields?.[k]!==v))throw Error('Invalid reconciliation plan schema');
 const crawl=loadJson(path.join(ROOT,'.crawl','sleeper-state.json'),null);if(!crawl)return null;
 const ids=new Map(),collisions=new Set();
 for(const id of [...Object.keys(crawl.seenLeagues||{}),...(crawl.leagues||[]),...Object.keys(crawl.revisit||{}),...Object.keys(crawl.currentLeagues||{})]){
  const h=hash(id);if(ids.has(h)&&ids.get(h)!==id)collisions.add(h);else ids.set(h,id);
 }
 for(const h of collisions)ids.delete(h);
 if(state.repairPlan?.digest!==digest)state.repairPlan={digest,history:{},year:2020};
 const history=state.repairPlan.history,stats={},choices=[];
 const keyHex=process.env.SLEEPER_CHECKPOINT_KEY;
 const checkpointArgs=y=>({file:path.join(path.dirname(STATE),'historical-partial-'+y+'.bin'),keyHex,digest,season:y});
 for(const [year,tasks] of Object.entries(plan.seasons).sort()){
  const y=Number(year);if(!Number.isInteger(y)||y<2024||y>=currentSeason)continue;
  const file=path.join(ROOT,'data','sleeper-trades',y+'.json.gz');if(!fs.existsSync(file))continue;
  const targets=marketTargets(JSON.parse(zlib.gunzipSync(fs.readFileSync(file))));
  const old=history[y]||{done:[],retry:{},skip:[]},done=new Set(old.done||[]),skip=new Set(old.skip||[]),retry=old.retry||{};
  const target=plan.coverageTargets?.[year];
  if(target&&(!Number.isSafeInteger(target.additional)||target.additional<0||Object.values(tasks).some(t=>!validTask(t)||t[4]!==1)))throw Error('Invalid coverage-target plan');
  // Expand the original 90% plan to the entire frozen market cohort, without resetting its digest or checkpoints.
  const quota=target?Math.max(0,target.marketLeagues-target.baseline):Object.keys(tasks).length;
  if(!Number.isSafeInteger(quota)||quota<0)throw Error('Invalid full coverage target');
  const queue=[];let unknown=0,completed=0,deferred=0,unresolved=0,notInMarket=0;
  for(const [h,t] of Object.entries(tasks)){
   if(!/^[0-9a-f]{12}$/.test(h)||!validTask(t))throw Error('Invalid endpoint repair task');
   if(!targets.has(h)){notInMarket++;continue;}
   if(done.has(h)){completed++;continue;}
   if(skip.has(h)){unresolved++;continue;}
   if(!ids.has(h)){unknown++;continue;}
   if(retry[h]?.after>Date.now()){deferred++;continue;}
   queue.push({h,id:ids.get(h),t,n:targets.get(h)});
  }
  // Rank eligible work by estimated trade coverage per call.
  const pending=checkpoint.pending(checkpointArgs(y));
  const estimatedCalls=t=>{if(t[4])return 44;const fields=t[0];return Math.max(1,weekList(t[1]).length+weekList(t[2]).length+[F.league,F.rosters,F.traded_picks,F.winners_bracket,F.losers_bracket].filter(f=>fields&f).length+Number(!!(fields&(F.drafts|F.draft_picks)))+Number(!!(fields&F.draft_picks)));};
  // Pending checkpoint first; across repair classes
  // prioritize evidence recovered per estimated API call. No completed task is
  // made eligible based on an advisory or stale Cloudflare record.
  queue.sort((a,b)=>Number(b.id===pending)-Number(a.id===pending)||(b.n/estimatedCalls(b.t)-a.n/estimatedCalls(a.t))||a.t[4]-b.t[4]||b.n-a.n||a.h.localeCompare(b.h));
  stats[y]={planned:Object.keys(tasks).length,completed,missingRawId:unknown,unresolved,deferred,notInMarket,ready:queue.length,...(target?{baseline:target.baseline,marketLeagues:target.marketLeagues,additionalTarget:quota,remainingTarget:Math.max(0,quota-completed)}:{})};
  if(queue.length&&completed<quota)choices.push({y,queue,done,skip,retry,remaining:quota-completed});
 }
 if(!choices.length){
  const rows=Object.values(stats);
  const complete=rows.length>0&&rows.length===Object.keys(plan.seasons).filter(y=>Number(y)>=2024&&Number(y)<currentSeason).length&&rows.every(r=>r.completed>=(r.additionalTarget??r.planned));
  const receipt={schemaVersion:3,mode:'targeted-historical-repair',cycle:'historical',generated:new Date().toISOString(),historical:stats,pulled:0,full:0,calls,reusedResponses:0,throughput:throughput(),stopped:!!stopped,status:complete?'archive-target-met':'no-ready-work',scope:'Frozen planned cohort; collected endpoints require local verification'};
  if(process.env.HISTORICAL_COVERAGE_FILE&&rows.length){fs.mkdirSync(path.dirname(process.env.HISTORICAL_COVERAGE_FILE),{recursive:true});fs.writeFileSync(process.env.HISTORICAL_COVERAGE_FILE,JSON.stringify(receipt));}
  return {empty:true,stats,complete};
 }
 const prev=Number(state.repairPlan.year)||2020,choice=choices.find(c=>c.y>prev)||choices[0],{y,queue,done,skip,retry,remaining}=choice;
 const pulled=[];let attempted=0,fulls=0,reusedResponses=0;
 for(const x of queue){
  if(pulled.length>=remaining||outOfTime()||DEADLINE-Date.now()<20000)break;
  attempted++;
  const cp=checkpoint.open({...checkpointArgs(y),id:x.id,fetchEndpoint:get});
  const r=await pullRepair(x.id,y,x.t,cp?.read??get);
  reusedResponses+=cp?.reused??0;
  if(!r){if(stopped||outOfTime()){cp?.persist();break;}cp?.clear();const attempts=(retry[x.h]?.attempts||0)+1;retry[x.h]={attempts,after:Date.now()+Math.min(7,attempts)*86400000};continue;}
  cp?.clear();
  if(r.skip){skip.add(x.h);delete retry[x.h];continue;}
  if(cp)r.endpoint_captured_at=cp.at;
  pulled.push(r);if(r.full)fulls++;done.add(x.h);delete retry[x.h];
 }
 history[y]={done:[...done],skip:[...skip],retry};state.repairPlan.year=y;state.lastCollectionPhase='historical';
 const cycle=y+'-w18';
 if(pulled.length){
  fs.mkdirSync(path.dirname(OUT),{recursive:true});
  const pub=fs.readFileSync(path.join(ROOT,'scripts','keys','league-pull.pub.pem'),'utf8');
  fs.writeFileSync(OUT,seal(zlib.gzipSync(JSON.stringify({cycle,season:y,week:18,kind:'targeted-repair-v1',planDigest:digest,leagues:pulled}),{level:3}),pub));
 }
 stats[y].collectedThisRun=pulled.length;stats[y].attemptedThisRun=attempted;stats[y].completed+=pulled.length;if(Number.isFinite(remaining))stats[y].remainingTarget=Math.max(0,remaining-pulled.length);
 if(process.env.GITHUB_OUTPUT)fs.appendFileSync(process.env.GITHUB_OUTPUT,'more=no\nfile='+(pulled.length?OUT:'')+'\ncycle='+cycle+'\n');
 const receipt={schemaVersion:3,mode:'targeted-historical-repair',cycle,season:y,week:18,generated:new Date().toISOString(),historical:stats,pulled:pulled.length,full:fulls,calls,reusedResponses,throughput:throughput(),stopped:!!stopped,scope:'Offline missing endpoint plan, resolved against current market and private crawler IDs; success means requested responses collected, not verified reconstruction'};
 receipt.status='collecting';
 for(const file of [process.env.COVERAGE_FILE,process.env.HISTORICAL_COVERAGE_FILE].filter(Boolean)){fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,JSON.stringify(receipt));}
 fs.mkdirSync(path.dirname(STATE),{recursive:true});fs.writeFileSync(STATE,JSON.stringify(state));
 console.log('Historical repair '+y+': '+pulled.length+' requests completed ('+fulls+' full leagues), '+calls+' API calls, '+reusedResponses+' reused endpoint responses');
 return {completed:true};
}
(async () => {
  const nfl = await get('/state/nfl');
  if (!nfl) throw new Error('no NFL state from Sleeper');
  const season = +nfl.league_season || +nfl.season, week = +nfl.week || 0;
  const offseason=!(week>=1)||nfl.season_type==='off';
  const test = process.env.LEAGUE_LIST ? loadJson(process.env.LEAGUE_LIST, []) : null;
  const state = test ? { done: [], known: [] } : loadJson(STATE, { done: [], known: [] });
  state.pendingDrafts ||= {};
  const cycle = `${season}-w${week}`;
  // Sleeper keeps one offseason state for months. A new pass on each UTC day
  // during the offseason lets current rosters, drafts and pick ledgers refresh;
  // in season a pass still changes only when the NFL week changes.
  const pass = offseason ? `${cycle}:${new Date().toISOString().slice(0,10)}` : cycle;
  // A new NFL week starts a new pass, from the week before the last one ended (it may have been partial).
  if (state.cycle !== cycle) Object.assign(state, { from: Math.max(1, state.week != null ? state.week - 1 : FIRST_WEEK), cycle, week, done: [], currentRetry: {} });
  if(state.cursorSeason!==season){state.cursorSeason=season;state.lastSuccessfulWeek={};state.from=1}
  if (state.pass === undefined) state.pass = state.cycle === cycle && !offseason ? cycle : pass;
  if (state.pass !== pass) Object.assign(state, { pass, done: [], currentRetry: {} });
  const done = new Set(state.done);
  const known = new Set(state.known);
  if (fs.existsSync(KNOWN)) zlib.gunzipSync(fs.readFileSync(KNOWN)).toString('utf8').split('\n').filter(Boolean).forEach(h => known.add(h));

  if(!test){
    // Preserve the historical checkpoint while giving current league histories a turn.
    // Offseason current collection also needs turns so drafts, renewals and
    // roster/owner snapshots do not wait until Week 1.
    const currentTurn=state.lastCollectionPhase==='historical';
    const backfill=currentTurn?null:await historical(state,season,known);
    if(backfill?.completed){
      // A separate sequential process gets the reserved discovery window.
      // A rate-limit/network stop never hands off additional API work.
      if(!stopped&&process.env.HISTORICAL_DISCOVERY_MINUTES==='12'&&process.env.GITHUB_OUTPUT){
        fs.appendFileSync(process.env.GITHUB_OUTPUT,'discovery=yes\ndiscovery_minutes=12\ndiscovery_mode=current-priority\n');
        console.log('Historical phase complete; reserving 12 minutes for current-priority market collection.');
      }
      return;
    }
    if(stopped||outOfTime())return;
    // Current context receives up to 30 minutes. Discovery gets unused capacity
    // when the ready context queue is exhausted.
    DEADLINE=Math.min(DEADLINE,STARTED+30*60000);
    console.log(currentTurn?'Reserved current-season context turn':backfill?.complete?'Historical archive target met; current maintenance':'No ready historical work; current maintenance (coverage may remain incomplete)');
  }
  let ids = test;
  if (!ids) {
    const crawl = loadJson(path.join(ROOT, '.crawl', 'sleeper-state.json'), null);
    if (!crawl) throw new Error('no crawl list in the cache');
    const trades = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(ROOT, 'data', 'sleeper-trades', `${season}.json.gz`))).toString('utf8')).trades;
    const tradeCounts=marketTargets({trades});
    const traded=new Set(tradeCounts.keys());
    // A league the crawl knows but this pull has never read in full goes last, once: the 2026-11-04 loss
    // took the earlier trades of about 30,000 leagues, and the crawl only revisits their new weeks.
    // Revisit excludes leagues after their trade deadline. Include trade-bearing
    // current-season leagues even after that deadline so standings and playoffs
    // can be tracked. Never request every seen historical ID for current updates.
    const pendingHashes=new Set(Object.entries(state.pendingDrafts||{}).filter(([,y])=>y===season).map(([h])=>h));
    const crawlIds=[...new Set([
      ...Object.keys(crawl.seenLeagues||{}),...Object.keys(crawl.currentLeagues||{}),
      ...Object.keys(crawl.revisit||{}),...(crawl.leagues||[])
    ])];
    const pendingIds=pendingHashes.size?crawlIds.filter(id=>pendingHashes.has(hash(id))):[];
    const all = [...new Set([
      ...pendingIds,
      ...Object.keys(crawl.revisit || {}),
      ...Object.keys(crawl.currentLeagues || {}).filter(id => traded.has(hash(id)) || !known.has(hash(id))),
      ...Object.keys(crawl.seenLeagues || {}).filter(id => traded.has(hash(id)) && !known.has(hash(id))),
      ...(crawl.leagues || []).filter(id => !known.has(hash(id)) && traded.has(hash(id)))
    ])];
    // Missing full snapshots first, then live updates. Already-known
    // nontrading current leagues are not repeatedly requested, except a
    // league whose draft was not complete at its last check.
    // Prioritize trade-rich leagues within each evidence class.
    ids=all.map(id=>{const h=hash(id),n=tradeCounts.get(h)||0,k=known.has(h),p=pendingHashes.has(h);return {id,h,n,pending:p,group:p?0:(n?(k?1:0):(k?3:2))};})
      .filter(x=>x.group!==3||x.pending)
      .sort((a,b)=>a.group-b.group||b.n-a.n||a.h.localeCompare(b.h)).map(x=>x.id);
  }
  ids=[...new Set(ids)];
  const currentRetry=state.currentRetry||{};
  const todo=ids.filter(id=>{const h=hash(id);return !done.has(h)&&!(currentRetry[h]?.after>Date.now());});
  const knownBefore=ids.filter(id=>known.has(hash(id))).length;
  const pulled = [];
  let fulls = 0;
  for (const id of todo) {
    if (outOfTime()) break;
    const h = hash(id), refreshDraft=state.pendingDrafts[h]===season;
    const r = await pullLeague(id, resumeFrom(state.lastSuccessfulWeek,h,state.from,week), week, !known.has(h), season, get, refreshDraft);
    if (!r) {
      if(outOfTime())break;
      const attempts=(currentRetry[h]?.attempts||0)+1;
      currentRetry[h]={attempts,after:Date.now()+Math.min(360,30*2**Math.min(attempts-1,4))*60000};
      continue;
    }
    delete currentRetry[h];
    done.add(h);
    if (r.skip) { delete state.pendingDrafts[h]; continue; }
    state.lastSuccessfulWeek[h]=week;
    known.add(h);
    if (r.draft_refresh_required) state.pendingDrafts[h]=season;
    else if (r.drafts_complete) delete state.pendingDrafts[h];
    if (r.full) fulls++;
    pulled.push(r);
  }
  const remainingIds=ids.filter(id=>!done.has(hash(id)));
  const left=remainingIds.length;
  const deferred=remainingIds.filter(id=>currentRetry[hash(id)]?.after>Date.now()).length;
  const readyRemaining=left-deferred;
  if (pulled.length) {
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    const pub = fs.readFileSync(path.join(ROOT, 'scripts', 'keys', 'league-pull.pub.pem'), 'utf8');
    fs.writeFileSync(OUT, seal(zlib.gzipSync(JSON.stringify({ cycle, season, week, leagues: pulled }), { level: 3 }), pub));
  }
  const receipt={schemaVersion:1,cycle,season,week,generated:new Date().toISOString(),queue:ids.length,knownBefore,knownAfter:ids.filter(id=>known.has(hash(id))).length,remaining:left,deferred,readyRemaining,priorityPolicy:'trade-weighted-context-v1',pulled:pulled.length,full:fulls,calls,throughput:throughput(),stopped:!!stopped,scope:'Selected current collector queue only; not all Sleeper leagues or verified historical roster coverage'};
  if(process.env.COVERAGE_FILE){fs.mkdirSync(path.dirname(process.env.COVERAGE_FILE),{recursive:true});fs.writeFileSync(process.env.COVERAGE_FILE,JSON.stringify(receipt));}
  if (!test) {
    fs.mkdirSync(path.dirname(STATE), { recursive: true });
    fs.writeFileSync(STATE, JSON.stringify({ ...state, done: [...done], known: [...known], currentRetry, lastCollectionPhase:'current' }));
    if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `more=${readyRemaining && !stopped ? 'yes' : 'no'}\nfile=${pulled.length ? OUT : ''}\ncycle=${cycle}\n`);
    if(!stopped&&process.env.GITHUB_OUTPUT)fs.appendFileSync(process.env.GITHUB_OUTPUT,readyRemaining?'discovery=yes\ndiscovery_minutes=12\ndiscovery_mode=current-priority\n':'discovery=yes\ndiscovery_minutes=29\ndiscovery_mode=normal\n');
  }
  console.log(`${cycle}: from week ${state.from}, ${pulled.length} leagues (${fulls} in full), ${calls} calls, ${left} left${stopped ? `, ${stopped}` : ''}`);
})().catch(e => { console.error(e.message); process.exit(1); });
