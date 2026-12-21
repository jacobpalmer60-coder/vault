// Run one release archive at a time. Each completed shard can be resumed independently.
'use strict';
const fs=require('node:fs'),zlib=require('node:zlib'),crypto=require('node:crypto');
const {slotsForDraft}=require('./market-history/rookie-slot');
const {draftYearEvidence,loadDraftIndex}=require('./market-history/rookie-evidence');
const [folder,yearText]=process.argv.slice(2),year=Number(yearText);
if(!folder||!Number.isInteger(year))throw Error('Usage: node scripts/rookie-production.cjs ARCHIVE_DIRECTORY CLASS');
const bytes=fs.readFileSync(folder+'/'+year+'.json.gz');
const archive=JSON.parse(zlib.gunzipSync(bytes));
const players=require('../data/sleeper-players.json'),registry=loadDraftIndex(folder+'/nfl-draft.csv');
if(!registry||archive.season!=year)throw Error('Missing registry or wrong archive');
const verified=new Map(),groups=new Map();
let eligible=0;
function rookie(id){
 if(!verified.has(id))verified.set(id,['sleeper','nflverse'].includes(draftYearEvidence(players[id],year,registry)));
 return verified.get(id);
}
for(const [date,league,size,selections] of Object.values(archive.drafts)){
 const fmt=archive.leagues[league];
 if(!fmt||![1,2].includes(fmt[0])||!Number.isFinite(fmt[1])||!Number.isFinite(fmt[2])||!date.startsWith(year+'-')||!Array.isArray(selections))continue;
 const {slots}=slotsForDraft(selections),first=slots.filter(p=>p.round===1);
 if(first.length!==size||!first.length||first.filter(p=>rookie(p.sid)).length<.8*size||new Set(selections.map(p=>p[2])).size!==selections.length)continue;
 eligible++;
 for(const p of slots.filter(p=>rookie(p.sid))){
  const key=[...fmt.slice(0,3),size,p.round].join('|');
  if(!groups.has(key))groups.set(key,new Map());
  const cohort=groups.get(key);
  cohort.set(p.sid,(cohort.get(p.sid)||0)+1);
 }
}
const results=[];
const seasons=require('../data/weekly/index.json').seasons.map(Number);
for(const y of seasons.filter(y=>y>=year&&y<year+3&&y<Math.max(...seasons))){
 const file=require('../data/weekly/'+y+'.json'),cache=new Map();
 for(const [key,cohort] of groups){
  const [qb,tep,ppr,size,round]=key.split('|').map(Number);
  const format=[qb,tep,ppr,size].join('|');
  if(!cache.has(format)){
   const scores=new Map(),weeks=new Map();
   const weights={pass_yd:.04,pass_td:4,pass_int:-2,rush_yd:.1,rush_td:6,rec_yd:.1,rec_td:6,rec:ppr,bonus_rec_te:tep,fum_lost:-2,pass_2pt:2,rush_2pt:2,rec_2pt:2};
   const fields=Object.entries(weights).map(([k,w])=>[file.keys.indexOf(k)+3,w]);
   for(const [id,p] of Object.entries(file.players)){
    if(!['QB','RB','WR','TE'].includes(p.p))continue;
    for(const [week,row] of Object.entries(p.w||{})){
     if(+week>14||row.length<file.keys.length+3||row[file.keys.indexOf('gp')+3]!==1)continue;
     const pts=fields.reduce((s,[i,w])=>s+(i>=3?row[i]*w:0),0);
     const k=week+p.p;
     if(!weeks.has(k))weeks.set(k,[]);
     weeks.get(k).push({id,pts,pos:p.p});
    }
   }
   for(const rows of weeks.values()){
    rows.sort((a,b)=>b.pts-a.pts);
    const cutoff=rows[size*({QB:qb,RB:2,WR:2,TE:1}[rows[0].pos])-1]?.pts;
    for(const {id,pts} of rows){
     if(!scores.has(id))scores.set(id,{points:0,games:0,useful:0});
     const s=scores.get(id);s.points+=pts;s.games++;if(pts>0&&pts>=cutoff)s.useful++;
    }
   }
   cache.set(format,scores);
  }
  const scores=cache.get(format);let selections=0,covered=0,points=0,games=0,useful=0;
  for(const [id,n] of cohort){
   selections+=n;const s=scores.get(id);if(!s)continue;
   covered+=n;points+=s.points*n;games+=s.games*n;useful+=s.useful*n;
  }
  results.push({qb,tep,ppr,size,round,year:y,selections,covered,players:cohort.size,ppg:games?+(points/games).toFixed(2):null,useful:covered?+(useful/covered).toFixed(2):null});
 }
}
const out={year,source:crypto.createHash('sha256').update(bytes).digest('hex'),drafts:Object.keys(archive.drafts).length,eligible,results};
const path='data/rookie-production/'+year+'.json';
fs.mkdirSync('data/rookie-production',{recursive:true});fs.writeFileSync(path+'.partial',JSON.stringify(out));fs.renameSync(path+'.partial',path);
console.log(year,out.drafts,eligible,results.length);
