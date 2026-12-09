// Private bounded scheduled intent matcher. No public route, no account for visitors.
const DAY=86400000, LIMIT=262144;
const signature=sides=>JSON.stringify(sides.map(s=>[String(s.id),s.keys.map(String).sort()]).sort((a,b)=>a[0].localeCompare(b[0])));
function transactionSignature(t){
  const ids=t.roster_ids?.map(String);
  if(t.type!=='trade'||t.status!=='complete'||ids?.length!==2||ids[0]===ids[1])return null;
  const sides=ids.map(id=>({id,keys:Object.entries(t.adds||{}).filter(([,v])=>String(v)===id).map(([p])=>'p_'+p)}));
  for(const p of t.draft_picks||[]){const s=sides.find(x=>x.id===String(p.owner_id));if(!s||!p.season||!p.round||p.roster_id==null)return null;s.keys.push('k_'+p.season+'-'+p.round+'-'+p.roster_id)}
  if(sides.some(x=>!x.keys.length)||sides.reduce((n,x)=>n+x.keys.length,0)!==Object.keys(t.adds||{}).length+(t.draft_picks||[]).length)return null;
  return signature(sides);
}
function rounds(p){
  // Sleeper leg denotes the transaction log/proposal week, not completion.
  // Limit search to four adjacent plausible legs. Offseason: leg 1.
  const year=Number(p.season);
  if(!Number.isInteger(year)||year<2021||year>2100)return [];
  const sept=new Date(Date.UTC(year,8,1)),kickoff=Date.UTC(year,8,1+(8-sept.getUTCDay())%7+3);
  const inferred=Math.max(1,Math.min(18,1+Math.floor((p.at-kickoff)/(7*DAY))));
  const w=Number.isInteger(p.week)&&p.week>=1&&p.week<=18?p.week:inferred;
  return [...new Set([Math.max(1,w-1),w,Math.min(18,w+1),inferred])].sort((a,b)=>a-b);
}
async function fetchArray(league,route){
  const r=await fetch('https://api.sleeper.app/v1/league/'+league+'/'+route,{signal:AbortSignal.timeout(8000)});
  if(!r.ok||Number(r.headers.get('content-length'))>LIMIT)throw Error('source unavailable');
  const reader=r.body?.getReader();if(!reader)throw Error('missing body');
  let n=0,body='',decoder=new TextDecoder();
  for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>LIMIT){await reader.cancel();throw Error('oversize')}body+=decoder.decode(value,{stream:true})}
  const data=JSON.parse(body+decoder.decode());if(!Array.isArray(data))throw Error('invalid response');return data;
}
async function runMatch(env){
  const now=Date.now(),row=await env.DB.prepare("SELECT q.evaluation_id,q.attempts,e.payload FROM research_match_queue q JOIN evaluations e ON e.id=q.evaluation_id WHERE q.state='waiting' AND q.next_at<=? ORDER BY q.next_at LIMIT 1").bind(now).first();
  if(!row)return false;
  const id=row.evaluation_id;
  // Move due date before the network call, so CPU/network interruptions do
  // not create an unlimited retry loop.
  if(row.attempts>=3){await env.DB.prepare("UPDATE research_match_queue SET state='unavailable',checked_at=? WHERE evaluation_id=?") .bind(now,id).run();return true}
  const claim=await env.DB.prepare("UPDATE research_match_queue SET attempts=attempts+1,next_at=? WHERE evaluation_id=? AND state='waiting' AND next_at<=?").bind(now+DAY,id,now).run();
  if(!claim.meta?.changes)return true;
  const p=JSON.parse(row.payload),legs=rounds(p);
  const finish=async(state,tx=null)=>env.DB.prepare('UPDATE research_match_queue SET state=?,checked_rounds=?,checked_at=?,completed_tx_id=?,completed_at=? WHERE evaluation_id=?').bind(state,JSON.stringify(legs),Date.now(),tx?String(tx.transaction_id):null,tx?Number(tx.status_updated):null,id).run();
  if(!/^\d{10,24}$/.test(p.league)||!Number.isSafeInteger(p.at)||!legs.length){await finish('unavailable');return true}
  const key=signature(p.sides.map(s=>({id:s.id,keys:s.received.map(a=>a.key)}))),matches=new Map();
  try{
    for(const leg of legs){
      for(const tx of await fetchArray(p.league,'transactions/'+leg)){
        const at=Number(tx.status_updated);
        if(!tx.transaction_id||!Number.isSafeInteger(at)||at<p.at||at-p.at>7*DAY)continue;
        if(transactionSignature(tx)===key)matches.set(String(tx.transaction_id),tx);
      }
    }
  }catch{return true} // next day, at most three attempts
  if(matches.size===1)await finish('matched',matches.values().next().value);
  else await finish(matches.size>1?'ambiguous':'not_found_in_checked_rounds');
  return true;
}
// One roster read per follow-up, sharing the existing matcher schedule.
// Snapshot dates are observed dates, never reconstructed pre-trade results.
const OFFSETS=[0,14,28,56];
function snapshot(rosters,ids){
  if(rosters.length>40)return null;
  const sides=ids.map(id=>{
    const matches=rosters.filter(r=>String(r.roster_id)===id);
    if(matches.length!==1)return null;
    const x=matches[0].settings||{},keys=['wins','losses','ties','fpts','fpts_decimal'];
    if(!keys.every(k=>Number.isSafeInteger(x[k]))||x.wins<0||x.losses<0||x.ties<0||x.fpts_decimal<0||x.fpts_decimal>99)return null;
    return {id,wins:x.wins,losses:x.losses,ties:x.ties,pointsWhole:x.fpts,pointsHundredths:x.fpts_decimal};
  });
  return sides.every(Boolean)?sides:null;
}
async function runOutcome(env){
  if(env.OUTCOMES_ENABLED!=='true')return false;
  const db=env.DB,now=Date.now();
  const row=await db.prepare("SELECT q.evaluation_id,q.phase,q.attempts,q.baseline_at,e.payload,m.completed_at FROM research_outcome_queue q JOIN evaluations e ON e.id=q.evaluation_id JOIN research_match_queue m ON m.evaluation_id=q.evaluation_id WHERE q.state='waiting' AND q.next_at<=? AND m.state='matched' ORDER BY q.next_at LIMIT 1").bind(now).first();
  if(!row)return false;
  const id=row.evaluation_id,phase=row.phase,base=row.baseline_at;
  const stop=async state=>db.prepare("UPDATE research_outcome_queue SET state=? WHERE evaluation_id=? AND state='waiting' AND phase=?").bind(state,id,phase).run();
  const p=JSON.parse(row.payload),ids=p.sides?.map(s=>String(s.id));
  if(p.outcomeConsent!==true||!/^\d{10,24}$/.test(p.league)||ids?.length!==2||ids[0]===ids[1]||!ids.every(x=>/^\d{1,24}$/.test(x))||!Number.isSafeInteger(row.completed_at)||!Number.isInteger(phase)||phase<0||phase>3){await stop('unavailable');return true}
  if(phase===0&&now-row.completed_at>21*DAY){await stop('unavailable');return true}
  if(phase>0&&(!Number.isSafeInteger(base)||now>base+(OFFSETS[phase]+7)*DAY)){await stop('partial');return true}
  if(row.attempts>=3){await stop(phase?'partial':'unavailable');return true}
  const claim=await db.prepare("UPDATE research_outcome_queue SET attempts=attempts+1,next_at=? WHERE evaluation_id=? AND state='waiting' AND phase=? AND attempts=? AND next_at<=?").bind(now+DAY,id,phase,row.attempts,now).run();
  if(!claim.meta?.changes)return true;
  let sides;
  try{sides=snapshot(await fetchArray(p.league,'rosters'),ids)}catch{return true}
  if(!sides)return true;
  const at=Date.now(),anchor=phase===0?at:base;
  const payload=JSON.stringify({schema:1,kind:'post-match-season-totals',season:p.season,completedAt:row.completed_at,observedAt:at,daysSinceCompletion:(at-row.completed_at)/DAY,daysSinceBaseline:(at-anchor)/DAY,nominalDaysSinceBaseline:OFFSETS[phase],sides});
  await db.batch([
    db.prepare("INSERT OR IGNORE INTO research_outcome_observations(evaluation_id,phase,observed_at,payload) SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM research_outcome_queue WHERE evaluation_id=? AND state='waiting' AND phase=? AND attempts=?)").bind(id,phase,at,payload,id,phase,row.attempts+1),
    db.prepare("UPDATE research_outcome_queue SET state=?,phase=?,baseline_at=?,attempts=0,next_at=? WHERE evaluation_id=? AND state='waiting' AND phase=? AND attempts=?").bind(phase===3?'complete':'waiting',Math.min(3,phase+1),anchor,phase===3?at:anchor+OFFSETS[phase+1]*DAY,id,phase,row.attempts+1)
  ]);
  return true;
}
async function run(env,scheduledTime){
  if(!env.DB||env.MATCHING_ENABLED!=='true')return;
  const minute=new Date(scheduledTime).getUTCMinutes();
  // Alternate priority without adding a second Sleeper job or exceeding four
  // requests in any invocation. If the preferred queue is empty, use the other.
  if(minute===15||minute===45){if(!await runOutcome(env))await runMatch(env)}
  else if(!await runMatch(env))await runOutcome(env);
}
export default {
  async fetch(){return new Response('Not found',{status:404})},
  async scheduled(event,env,ctx){ctx.waitUntil(run(env,event.scheduledTime))}
};
