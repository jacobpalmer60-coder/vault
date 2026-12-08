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
async function fetchRound(league,round){
  const r=await fetch('https://api.sleeper.app/v1/league/'+league+'/transactions/'+round,{signal:AbortSignal.timeout(8000)});
  if(!r.ok||Number(r.headers.get('content-length'))>LIMIT)throw Error('source unavailable');
  const reader=r.body?.getReader();if(!reader)throw Error('missing body');
  let n=0,body='',decoder=new TextDecoder();
  for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>LIMIT){await reader.cancel();throw Error('oversize')}body+=decoder.decode(value,{stream:true})}
  const data=JSON.parse(body+decoder.decode());if(!Array.isArray(data))throw Error('invalid response');return data;
}
async function run(env){
  if(!env.DB||env.MATCHING_ENABLED!=='true')return;
  const now=Date.now(),row=await env.DB.prepare("SELECT q.evaluation_id,q.attempts,e.payload FROM research_match_queue q JOIN evaluations e ON e.id=q.evaluation_id WHERE q.state='waiting' AND q.next_at<=? ORDER BY q.next_at LIMIT 1").bind(now).first();
  if(!row)return;
  const id=row.evaluation_id;
  // Move due date before the network call, so CPU/network interruptions do
  // not create an unlimited retry loop.
  if(row.attempts>=3){await env.DB.prepare("UPDATE research_match_queue SET state='unavailable',checked_at=? WHERE evaluation_id=?").bind(now,id).run();return}
  const claim=await env.DB.prepare("UPDATE research_match_queue SET attempts=attempts+1,next_at=? WHERE evaluation_id=? AND state='waiting' AND next_at<=?").bind(now+DAY,id,now).run();
  if(!claim.meta?.changes)return;
  const p=JSON.parse(row.payload),legs=rounds(p);
  const finish=async(state,tx=null)=>env.DB.prepare('UPDATE research_match_queue SET state=?,checked_rounds=?,checked_at=?,completed_tx_id=?,completed_at=? WHERE evaluation_id=?').bind(state,JSON.stringify(legs),Date.now(),tx?String(tx.transaction_id):null,tx?Number(tx.status_updated):null,id).run();
  if(!/^\d{10,24}$/.test(p.league)||!Number.isSafeInteger(p.at)||!legs.length){await finish('unavailable');return}
  const key=signature(p.sides.map(s=>({id:s.id,keys:s.received.map(a=>a.key)}))),matches=new Map();
  try{
    for(const leg of legs){
      for(const tx of await fetchRound(p.league,leg)){
        const at=Number(tx.status_updated);
        if(!tx.transaction_id||!Number.isSafeInteger(at)||at<p.at||at-p.at>7*DAY)continue;
        if(transactionSignature(tx)===key)matches.set(String(tx.transaction_id),tx);
      }
    }
  }catch{return} // next day, at most three attempts
  if(matches.size===1)await finish('matched',matches.values().next().value);
  else await finish(matches.size>1?'ambiguous':'not_found_in_checked_rounds');
}
export default {
  async fetch(){return new Response('Not found',{status:404})},
  async scheduled(event,env,ctx){ctx.waitUntil(run(env))}
};
