'use strict';
// Crawler lifecycle-readiness regression. Mocked Sleeper only; no real archives or keys.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const cp = require('node:child_process');
const root = path.resolve(__dirname, '..');

const sha = id => crypto.createHash('sha1').update(String(id)).digest('hex').slice(0, 12);
const unseal = (payload, privateKey) => {
  const wrappedLen = payload.readUInt32BE(0);
  const key = crypto.privateDecrypt({ key: privateKey, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' },
    payload.subarray(4, 4 + wrappedLen));
  const iv = payload.subarray(4 + wrappedLen, 16 + wrappedLen);
  const tag = payload.subarray(16 + wrappedLen, 32 + wrappedLen);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return JSON.parse(zlib.gunzipSync(Buffer.concat([decipher.update(payload.subarray(32 + wrappedLen)), decipher.final()])).toString());
};
const copyScripts = (dir, names) => {
  const scripts = path.join(dir, 'scripts');
  fs.mkdirSync(path.join(scripts, 'keys'), { recursive: true });
  for (const name of names) fs.copyFileSync(path.join(root, 'scripts', name), path.join(scripts, name));
  return scripts;
};
const run = (dir, script, env = {}, timeout = 20000) => {
  const { NODE_OPTIONS: nodeOptions, ...clean } = env;
  const preload = nodeOptions?.match(/^--require\s+(.+)$/)?.[1];
  const result = cp.spawnSync(process.execPath, [...(preload ? ['--require', preload] : []), path.join(dir, 'scripts', script)], {
    cwd: dir, encoding: 'utf8', timeout,
    env: { ...process.env, CALLS_PER_MIN: '400', RUN_MINUTES: '1', ...clean }
  });
  if (result.status !== 0) {
    let requests = '', files = '', coverage = '';
    try { requests = fs.readFileSync(path.join(dir, 'requests.log'), 'utf8'); } catch { /* no requests yet */ }
    try { files = fs.readdirSync(dir).join(', '); } catch { /* no listing */ }
    try { coverage = fs.readFileSync(path.join(dir, 'historical-coverage.json'), 'utf8'); } catch { /* no repair receipt */ }
    throw Error(`${script} failed (status=${result.status}, signal=${result.signal}, error=${result.error?.message}):\n${result.stderr}\n${result.stdout}\nfiles: ${files}\nrequests:\n${requests}\ncoverage:\n${coverage}`);
  }
};

// 1. Private collector: offseason, pending drafts, seals, repair metadata and legacy state.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vault-lifecycle-'));
const crawlDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vault-crawl-offseason-'));
try {
  const scripts = copyScripts(dir, ['pull-league-deltas.js', 'sleeper-rate-safety.js',
    'sleeper-endpoint-cache.js', 'sleeper-historical-checkpoint.js']);
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
  });
  fs.writeFileSync(path.join(scripts, 'keys/league-pull.pub.pem'), publicKey);
  const currentId = 'lifecycle2027', historicalId = 'lifecycle2024', draftDoneFile = path.join(dir, 'control.json');
  fs.writeFileSync(draftDoneFile, JSON.stringify({ draftDone: false, nfl: { season: '2026', league_season: '2027', week: 0, season_type: 'off' } }));
  const mock = `
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const dir=__dirname, currentId='${currentId}', historicalId='${historicalId}', ctlFile=${JSON.stringify(draftDoneFile)};
const sha=id=>crypto.createHash('sha1').update(String(id)).digest('hex').slice(0,12);
const tx=(id,type,extra={})=>({transaction_id:id,type,status:'complete',roster_ids:[1,2],
  adds:{p1:1,p2:2},drops:{},draft_picks:[],leg:1,created:1767225600123,status_updated:1767225600456,...extra});
const trade=tx('tx-trade','trade',{draft_picks:[
  {season:'2027',round:1,roster_id:2,previous_owner_id:2,owner_id:1},
  {season:'2028',round:2,roster_id:1,previous_owner_id:1,owner_id:2}]});
const txs=[trade,tx('tx-waiver','waiver',{roster_ids:[1],adds:{p3:1},drops:{p4:1}}),
  tx('tx-fa','free_agent',{roster_ids:[2],adds:{p5:2},drops:{p6:2}}),
  tx('tx-comm','commissioner',{roster_ids:[1,2],adds:{p7:1},drops:{p8:2}}),
  tx('tx-leg-zero','free_agent',{roster_ids:[1],adds:{p9:1},drops:{},leg:0})];
const sk=id=>({draft_id:id,league_id:currentId,season:'2027',type:'linear',status:'complete',
  start_time:1767225500000,last_picked:1767225700000,settings:{rounds:2,teams:2},
  draft_order:{user1:1,user2:2},slot_to_roster_id:{1:1,2:2}});
const pick=(draft,no,round,slot,roster,pickedBy,pid,at)=>({draft_id:draft,draft_slot:slot,round,pick_no:no,
  roster_id:roster,original_owner:roster,owner_id:roster,picked_by:pickedBy,player_id:pid,picked_at:at,is_keeper:false,metadata:{}});
const startup=[pick('draft-startup',1,1,1,1,'user1','p1',1767225600000),pick('draft-startup',2,1,2,2,'user2','p2',1767225600500),
  pick('draft-startup',3,2,2,2,'user2','p3',1767225601000),pick('draft-startup',4,2,1,1,'user1','p4',1767225601500)];
const rookie=[pick('draft-rookie',1,1,2,2,'user2','r1',1770000000000),pick('draft-rookie',2,1,1,1,'user1','r2',1770000000500)];
const roster=[{roster_id:1,owner_id:'user1',players:['p1','p3'],starters:['p1'],settings:{wins:1,losses:0},metadata:{}},
  {roster_id:2,owner_id:'user2',players:['p2','p5'],starters:['p2'],settings:{wins:0,losses:1},metadata:{}}];
const traded=[{season:'2028',round:2,roster_id:1,previous_owner_id:1,owner_id:2},
  {season:'2027',round:1,roster_id:2,previous_owner_id:2,owner_id:1}];
const brackets=[{r:1,m:1,t1:1,t2:2,w:1,l:2,p:1}];
const users=[{user_id:'user1',is_owner:true,display_name:'One',metadata:{team_name:'Alpha'}},
  {user_id:'user2',is_owner:true,display_name:'Two',metadata:{team_name:'Beta'}}];
const league=id=>id===historicalId?{league_id:id,season:'2024',status:'complete',previous_league_id:'0',
  draft_id:'draft-hist',settings:{type:2,trade_deadline:14,start_week:1,playoff_week_start:15,playoff_teams:4,playoff_round_type:0},
  scoring_settings:{rec:1,bonus_rec_te:0},roster_positions:['QB','BN'],total_rosters:2}:
  {league_id:id,season:'2027',status:JSON.parse(fs.readFileSync(ctlFile)).draftDone?'in_season':'pre_draft',
   previous_league_id:'renewed-from-2026',draft_id:'draft-startup',
   settings:{type:2,trade_deadline:99,start_week:1,playoff_week_start:15,playoff_teams:4,playoff_round_type:0},
   scoring_settings:{rec:1,bonus_rec_te:0.5},roster_positions:['QB','RB','WR','TE','SUPER_FLEX','BN'],total_rosters:2};
global.fetch=async url=>{
  fs.appendFileSync(path.join(dir,'requests.log'),'enter '+String(url)+'\\n');
  const ctl=JSON.parse(fs.readFileSync(ctlFile,'utf8'));
  const p=new URL(url).pathname.replace(/^\\/v1/,'');
  fs.appendFileSync(path.join(dir,'requests.log'),p+'\\n');
  let data;
  if(p==='/state/nfl') data=ctl.nfl;
  else if(p==='/league/'+currentId) data=league(currentId);
  else if(p==='/league/'+historicalId) data=league(historicalId);
  else if(p==='/league/'+currentId+'/rosters'||p==='/league/'+historicalId+'/rosters') data=roster;
  else if(p==='/league/'+currentId+'/traded_picks'||p==='/league/'+historicalId+'/traded_picks') data=traded;
  else if(p==='/league/'+currentId+'/transactions/1'||p==='/league/'+historicalId+'/transactions/1') data=txs;
  else if(p==='/league/'+currentId+'/matchups/1'||p==='/league/'+historicalId+'/matchups/1')
    data=[{roster_id:1,matchup_id:1,points:101.2,players:['p1','p3'],starters:['p1'],players_points:{p1:22.5,p3:4.2},custom_points:null},
      {roster_id:2,matchup_id:1,points:98.4,players:['p2','p5'],starters:['p2'],players_points:{p2:18.1,p5:3.3},custom_points:null}];
  else if(p.endsWith('/winners_bracket')) data=brackets;
  else if(p.endsWith('/losers_bracket')) data=[];
  else if(p==='/league/'+currentId+'/users') data=users;
  else if(p==='/league/'+currentId+'/drafts') data=[sk('draft-startup'),
    {...sk('draft-rookie'),type:'snake',status:ctl.draftDone?'complete':'drafting',draft_order:{user1:2,user2:1},slot_to_roster_id:{1:2,2:1}}];
  else if(p==='/league/'+historicalId+'/drafts') data=[{...sk('draft-hist'),league_id:historicalId,season:'2024'}];
  else if(p==='/draft/draft-startup/picks') data=startup;
  else if(p==='/draft/draft-rookie/picks') data=ctl.draftDone?rookie:[rookie[0]];
  else if(p==='/draft/draft-hist/picks') data=[pick('draft-hist',1,1,1,1,'user1','h1',1700000000000)];
  else if(p==='/dynasty/trade-database/trades') data=[];
  else if(p==='/user/mock-user/leagues/nfl/2027') data=[];
  else throw Error('Unexpected mock Sleeper endpoint: '+p);
  return {ok:true,status:200,json:async()=>data};
};
`;
  fs.writeFileSync(path.join(dir, 'mock-api.cjs'), mock);
  fs.mkdirSync(path.join(dir, 'data/sleeper-trades'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'data/market-history'), { recursive: true });
  const writeGz = (y, doc) => fs.writeFileSync(path.join(dir, 'data/sleeper-trades', `${y}.json.gz`), zlib.gzipSync(JSON.stringify(doc)));
  writeGz(2027, { season: 2027, leagues: {}, trades: {} });
  writeGz(2024, { season: 2024, leagues: {}, trades: { legacy: ['2024-01-01', sha(historicalId), ['p'], ['q']] } });
  const oldArchive = fs.readFileSync(path.join(dir, 'data/sleeper-trades/2024.json.gz'));
  fs.mkdirSync(path.join(dir, '.crawl'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.crawl/sleeper-state.json'), JSON.stringify({
    leagues: [], users: [], seenLeagues: { [historicalId]: 1, legacyhash1234: 1 }, seenUsers: {},
    currentLeagues: { [currentId]: 1 }, revisit: { [currentId]: { week: 1, at: '2026-12-24', dl: 99 } }
  }));
  fs.mkdirSync(path.join(dir, '.league-pull'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.league-pull/state.json'), JSON.stringify({
    done: [], known: ['aaaaaaaaaaaa'], lastSuccessfulWeek: {}, currentRetry: {},
    cycle: '2026-w16', week: 16, from: 15, cursorSeason: '2026'
  }));
  const runCollector = (out, env = {}) => run(dir, 'pull-league-deltas.js', {
    OUT_FILE: path.join(dir, out), COVERAGE_FILE: path.join(dir, 'coverage.json'),
    NODE_OPTIONS: `--require ${path.join(dir, 'mock-api.cjs')}`,
    ...env
  }, 20000);
  const requestFile = path.join(dir, 'requests.log');
  const readRequests = () => fs.existsSync(requestFile) ? fs.readFileSync(requestFile, 'utf8').trim().split('\n').filter(Boolean) : [];

  // Run 1: NFL week 0, offseason, full snapshot, pending rookie draft.
  runCollector('pull1.bin', { NODE_OPTIONS: `--require ${path.join(dir, 'mock-api.cjs')}` });
  const req1 = readRequests();
  assert(req1.includes('/league/' + currentId + '/transactions/1'), 'week 1 offseason bucket fetched');
  assert(req1.includes('/league/' + currentId + '/matchups/1'), 'week 1 matchup fetched');
  assert(!req1.some(p => /\/transactions\/0$/.test(p)), 'week 0 is not requested');
  assert(!req1.some(p => /\/matchups\/0$/.test(p)), 'matchup week 0 is not requested');
  const pull1 = unseal(fs.readFileSync(path.join(dir, 'pull1.bin')), privateKey);
  assert.equal(pull1.season, 2027); assert.equal(pull1.week, 0);
  const item1 = pull1.leagues.find(x => x.league_id === undefined && x.league?.league_id === currentId);
  assert(item1, 'full league payload present'); assert.equal(item1.full, true);
  assert.equal(item1.league.previous_league_id, 'renewed-from-2026');
  assert.equal(item1.league.season, '2027'); assert.equal(item1.league.status, 'pre_draft');
  assert.deepEqual(item1.rosters.map(r => [r.roster_id, r.owner_id]), [[1, 'user1'], [2, 'user2']]);
  assert.deepEqual(item1.users.map(u => u.user_id), ['user1', 'user2']);
  assert.equal(item1.transactions.length, 5);
  assert.deepEqual([...new Set(item1.transactions.map(t => t.type))].sort(), ['commissioner', 'free_agent', 'trade', 'waiver']);
  const trade1 = item1.transactions.find(t => t.transaction_id === 'tx-trade');
  assert.equal(trade1.created, 1767225600123); assert.equal(trade1.status_updated, 1767225600456);
  assert.deepEqual(trade1.draft_picks.map(p => [p.season, p.round, p.roster_id, p.previous_owner_id, p.owner_id]),
    [['2027', 1, 2, 2, 1], ['2028', 2, 1, 1, 2]]);
  assert.equal(item1.transactions.find(t => t.transaction_id === 'tx-leg-zero').leg, 0, 'reported leg 0 preserved');
  assert.deepEqual(item1.traded_picks.map(p => [p.season, p.round, p.roster_id, p.previous_owner_id, p.owner_id]),
    [['2028', 2, 1, 1, 2], ['2027', 1, 2, 2, 1]]);
  assert.equal(item1.drafts.length, 2, 'startup and rookie drafts both retained');
  const startupPicks = item1.draft_picks['draft-startup'];
  assert.equal(startupPicks.length, 4);
  assert.deepEqual([startupPicks[0].draft_slot, startupPicks[0].roster_id, startupPicks[0].picked_by, startupPicks[0].picked_at],
    [1, 1, 'user1', 1767225600000]);
  assert.equal(item1.draft_picks['draft-rookie'].length, 1);
  assert.equal(item1.drafts_complete, false); assert.equal(item1.draft_refresh_required, true);
  const m1 = item1.matchups['1'].find(r => r.roster_id === 1);
  assert.deepEqual(m1.players, ['p1', 'p3']); assert.deepEqual(m1.starters, ['p1']); assert.equal(m1.players_points.p1, 22.5);
  assert.equal(m1.points, 101.2);
  assert.deepEqual(item1.winners_bracket, [{ r: 1, m: 1, t1: 1, t2: 2, w: 1, l: 2, p: 1 }]);
  assert.deepEqual(item1.losers_bracket, []);
  assert.deepEqual(item1.endpoint_coverage.transactions, [1, 1]);
  assert.deepEqual(item1.endpoint_coverage.matchups, [1, 1]);
  assert.equal(item1.endpoint_coverage.drafts, true); assert.equal(item1.endpoint_coverage.draft_picks, true);
  assert.equal(item1.endpoint_coverage.users, true); assert.equal(item1.endpoint_coverage.rosters, true);
  assert.equal(item1.endpoint_coverage.traded_picks, true); assert.equal(item1.endpoint_coverage.brackets, true);
  assert(Number.isFinite(Date.parse(item1.captured_at)), 'payload capture time is valid');
  assert(Number.isFinite(item1.endpoint_captured_at['/league/' + currentId + '/transactions/1']), 'per-endpoint capture time retained');
  assert(!fs.readFileSync(path.join(dir, 'pull1.bin')).toString('utf8').includes('tx-trade'), 'sealed payload does not leak plaintext');
  let state1 = JSON.parse(fs.readFileSync(path.join(dir, '.league-pull/state.json'), 'utf8'));
  assert.equal(state1.pendingDrafts[sha(currentId)], 2027, 'pending draft is tracked');
  assert(state1.known.includes('aaaaaaaaaaaa'), 'legacy known checkpoint is preserved');
  assert.equal(state1.lastSuccessfulWeek[sha(currentId)], 0);

  // Run 2: next offseason pass after draft completion; known league refreshes drafts only.
  fs.writeFileSync(draftDoneFile, JSON.stringify({ draftDone: true, nfl: { season: '2026', league_season: '2027', week: 0, season_type: 'off' } }));
  state1.pass = 'previous-pass'; fs.writeFileSync(path.join(dir, '.league-pull/state.json'), JSON.stringify(state1));
  fs.writeFileSync(requestFile, ''); runCollector('pull2.bin');
  const req2 = readRequests();
  assert(!req2.some(p => /\/transactions\/0$/.test(p)), 'refresh also skips week 0');
  const pull2 = unseal(fs.readFileSync(path.join(dir, 'pull2.bin')), privateKey);
  const item2 = pull2.leagues.find(x => x.h === sha(currentId));
  assert(item2, 'delta payload present'); assert.equal(item2.full, false);
  assert.equal(item2.drafts_complete, true); assert.equal(item2.draft_refresh_required, false);
  assert.equal(item2.draft_picks['draft-rookie'].length, 2, 'completed rookie draft picks refreshed');
  assert.equal(item2.draft_picks['draft-rookie'][1].draft_slot, 1);
  assert.equal(item2.draft_picks['draft-rookie'][1].roster_id, 1);
  assert.deepEqual(item2.endpoint_coverage.transactions, [1, 1]);
  const state2 = JSON.parse(fs.readFileSync(path.join(dir, '.league-pull/state.json'), 'utf8'));
  assert.equal(Object.keys(state2.pendingDrafts).length, 0, 'completed draft clears pending flag');

  // Run 3: historical repair payload keeps raw fields, masks and checkpoint capture times.
  fs.writeFileSync(draftDoneFile, JSON.stringify({ draftDone: true, nfl: { season: '2026', league_season: '2026', week: 16, season_type: 'regular' } }));
  const plan = { schemaVersion: 1, fields: { league: 1, rosters: 2, traded_picks: 4, drafts: 8, draft_picks: 16, winners_bracket: 32, losers_bracket: 64 },
    seasons: { 2024: { [sha(historicalId)]: [127, 1, 1, 1, 0] } } };
  const planFile = path.join(dir, 'data/league-repair-plan.json.gz');
  const planBytes = zlib.gzipSync(JSON.stringify(plan));
  fs.writeFileSync(planFile, planBytes);
  fs.mkdirSync(path.join(dir, '.league-pull'), { recursive: true });
  fs.writeFileSync(requestFile, ''); runCollector('repair.bin', {
    LEAGUE_REPAIR_PLAN: planFile, SLEEPER_CHECKPOINT_KEY: 'ab'.repeat(32),
    HISTORICAL_COVERAGE_FILE: path.join(dir, 'historical-coverage.json')
  });
  const req3 = readRequests();
  assert(req3.includes('/league/' + historicalId + '/transactions/1'), 'repair mask fetches week 1');
  assert(!req3.some(p => /\/transactions\/0$/.test(p)), 'repair does not request week 0');
  const repair = unseal(fs.readFileSync(path.join(dir, 'repair.bin')), privateKey);
  assert.equal(repair.kind, 'targeted-repair-v1'); assert.equal(repair.season, 2024); assert.equal(repair.planDigest, crypto.createHash('sha256').update(planBytes).digest('hex'));
  const ritem = repair.leagues[0];
  assert.equal(ritem.repair, true); assert.equal(ritem.full, false); assert.equal(ritem.league_id, historicalId);
  assert.deepEqual(ritem.transaction_weeks, [1]);
  assert.equal(ritem.transactions.find(t => t.transaction_id === 'tx-leg-zero').leg, 0);
  assert.equal(ritem.drafts[0].draft_id, 'draft-hist');
  assert.equal(ritem.draft_picks['draft-hist'][0].draft_slot, 1);
  assert.equal(ritem.draft_picks['draft-hist'][0].picked_by, 'user1');
  assert.deepEqual(ritem.endpoint_coverage.transactions, [1]);
  assert.deepEqual(ritem.endpoint_coverage.matchups, [1]);
  assert.equal(ritem.endpoint_coverage.drafts, true); assert.equal(ritem.endpoint_coverage.draft_picks, true);
  assert.equal(ritem.endpoint_coverage.winners_bracket, true);
  assert(Number.isFinite(ritem.endpoint_captured_at['/league/' + historicalId + '/transactions/1']), 'repair capture timestamp retained');
  assert.deepEqual(fs.readFileSync(path.join(dir, 'data/sleeper-trades/2024.json.gz')), oldArchive, 'existing archive untouched');
  const state3 = JSON.parse(fs.readFileSync(path.join(dir, '.league-pull/state.json'), 'utf8'));
  assert.equal(state3.repairPlan.digest, repair.planDigest); assert(state3.known.includes('aaaaaaaaaaaa'));

  // 2. Public crawler: NFL week 0 still requests week 1 and stores offseason trade + rookie draft.
  const cscripts = copyScripts(crawlDir, ['crawl-sleeper-trades.js', 'sleeper-rate-safety.js', 'sleeper-endpoint-cache.js']);
  const crawlId = 'crawl2027';
  const cmock = `
const fs=require('fs');
const dir=__dirname, id='${crawlId}', tx={transaction_id:'tx-offseason',type:'trade',status:'complete',roster_ids:[1,2],
  adds:{p1:1,p2:2},drops:{},draft_picks:[],created:1767225600123,status_updated:1767225600456,leg:1};
global.fetch=async url=>{
  const p=new URL(url).pathname.replace(/^\\/v1/,'');
  fs.appendFileSync(dir+'/requests.log',p+'\\n');
  let data;
  if(p==='/dynasty/trade-database/trades') data=[];
  else if(p==='/state/nfl') data={season:'2026',league_season:'2027',week:0,season_type:'off'};
  else if(p==='/league/'+id) data={league_id:id,season:'2027',previous_league_id:'0',status:'pre_draft',settings:{type:2,trade_deadline:99},
    roster_positions:['QB','BN'],scoring_settings:{rec:1},total_rosters:2};
  else if(p==='/league/'+id+'/users') data=[{user_id:'u1',is_owner:true}];
  else if(p==='/league/'+id+'/transactions/1') data=[tx];
  else if(p==='/league/'+id+'/drafts') data=[{draft_id:'drook',status:'complete',last_picked:1770000000000,settings:{rounds:1,teams:2}}];
  else if(p==='/draft/drook/picks') data=[{player_id:'9001',pick_no:1,round:1}];
  else if(p.startsWith('/league/'+id+'/transactions/')) data=[];
  else if(p==='/user/u1/leagues/nfl/2027') data=[];
  else throw Error('Unexpected mock Sleeper endpoint: '+p);
  return {ok:true,status:200,json:async()=>data};
};
`;
  fs.writeFileSync(path.join(crawlDir, 'mock-api.cjs'), cmock);
  fs.mkdirSync(path.join(crawlDir, '.crawl'), { recursive: true });
  fs.writeFileSync(path.join(crawlDir, '.crawl/sleeper-state.json'), JSON.stringify({
    leagues: [crawlId], users: [], seenLeagues: {}, seenUsers: {}, revisit: {}, season: 2026
  }));
  run(crawlDir, 'crawl-sleeper-trades.js', { NODE_OPTIONS: `--require ${path.join(crawlDir, 'mock-api.cjs')}` });
  const creq = fs.readFileSync(path.join(crawlDir, 'requests.log'), 'utf8').trim().split('\n');
  assert(creq.includes('/league/' + crawlId + '/transactions/1'), 'public crawler fetches week 1 in offseason');
  assert(!creq.some(p => /\/transactions\/0$/.test(p)), 'public crawler does not request week 0');
  const doc = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(crawlDir, 'data/sleeper-trades/2027.json.gz'))));
  assert.deepEqual(doc.trades['tx-offseason'], ['2026-01-01', sha(crawlId), ['p1'], ['p2']]);
  assert.equal(Object.keys(doc.drafts).length, 1, 'completed rookie draft stored in the existing public shape');
  console.log('PASS: offseason week-1 collection, draft refresh, sealed-field round-trip, repair metadata and legacy archive compatibility');
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(crawlDir, { recursive: true, force: true });
}
