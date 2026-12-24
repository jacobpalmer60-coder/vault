'use strict';
// Exercise the actual paced reader, without contacting Sleeper or touching real archives.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const src=fs.readFileSync(path.join(__dirname,'pull-league-deltas.js'),'utf8');
const a=src.indexOf('let calls = 0, lastCall'),b=src.indexOf('// Null unless every part',a);
assert(a>=0&&b>a);
function fixture({reject=false,slowFirst=false,badWeek=0}={}){
 const starts=[];let active=0,peak=0,limited=0;
 const context={Date,Math,Promise,Array,AbortSignal,API:'https://example.invalid',UA:'fixture',CALLS_PER_MIN:800,STARTED:Date.now(),DEADLINE:Date.now()+5000,
 sleep:ms=>new Promise(r=>setTimeout(r,ms)),require:()=>({recordRateLimit:()=>limited++}),
 fetch:async url=>{
  starts.push(Date.now());active++;peak=Math.max(peak,active);
  if(reject){active--;return {status:429,ok:false};}
  const week=Number(url.split('/').pop());await new Promise(r=>setTimeout(r,slowFirst&&week===1?900:300));active--;
  return {status:200,ok:true,json:async()=>week===badWeek?null:[week]};
 }};
 vm.createContext(context);
 vm.runInContext(src.slice(a,b)+'\nthis.read=get; this.weeks=readWeeks; this.state=()=>({calls,stopped,metrics:throughput()});',context);
 return {context,starts,peak:()=>peak,limited:()=>limited};
}
(async()=>{
 const x=fixture(),rows=await x.context.weeks(x.context.read,'1','transactions',[1,2,3,4,5,6,7,8]);
 assert.deepEqual(JSON.parse(JSON.stringify(rows)),Array.from({length:8},(_,i)=>[i+1,[i+1]]));
 assert.equal(x.starts.length,8);assert(x.peak()>1&&x.peak()<=12);assert.equal(x.context.state().metrics.rateCeiling,800);assert.equal(x.context.state().metrics.peakInFlight,x.peak());
 for(let i=1;i<x.starts.length;i++)assert(x.starts[i]-x.starts[i-1]>=75,'request start spacing below 800/min ceiling');
 // The gate used to timestamp a reservation before constructing the request.
 const setup=fixture();let first=true;
 setup.context.AbortSignal={timeout(){if(first){first=false;const until=Date.now()+35;while(Date.now()<until){/* synchronous setup */}}}};
 await Promise.all([setup.context.read('/1'),setup.context.read('/2')]);
 assert(setup.starts[1]-setup.starts[0]>=75,'request setup must not consume the next pacing interval');
 const rolling=fixture({slowFirst:true});
 const ordered=await rolling.context.weeks(rolling.context.read,'1','transactions',[1,2,3,4,5,6,7,8]);
 assert.deepEqual(JSON.parse(JSON.stringify(ordered)),Array.from({length:8},(_,i)=>[i+1,[i+1]]));
 assert(rolling.starts[4]-rolling.starts[0]<900,'rolling window must not await the slowest initial request');
 const bad=fixture({badWeek:2});
 assert.equal(await bad.context.weeks(bad.context.read,'1','matchups',[1,2,3,4,5,6,7,8]),null);
 const count=bad.starts.length;await new Promise(r=>setTimeout(r,350));assert.equal(bad.starts.length,count,'all launched work must drain before return');
 const y=fixture({reject:true});
 assert.equal(await y.context.weeks(y.context.read,'1','matchups',[1,2,3,4]),null);
 assert.equal(y.starts.length,1);assert.equal(y.limited(),1);assert.match(y.context.state().stopped,/429/);
 assert.equal(await y.context.read('/league/1'),null);assert.equal(y.starts.length,1);
 console.log('PASS: adaptive rolling reads, ordered results, paced requests, drain on failure, immediate 429 stop');
})().catch(e=>{console.error(e);process.exitCode=1;});
const check={};
vm.runInNewContext(src.slice(src.indexOf('function resumeFrom'),b)+'\nthis.cursor=resumeFrom;this.valid=regularRows;',check);
assert.equal(check.cursor({x:5},'x',10,12),4);
assert.equal(check.cursor({},'x',10,12),10);
assert.equal(check.cursor({},'x',1,0),1,'week 0 starts at week 1 bucket');
assert.equal(check.cursor({x:0},'x',1,0),1,'saved week 0 cursor resumes at week 1 bucket');
assert.throws(()=>check.cursor({x:14},'x',10,12));
assert.throws(()=>check.cursor({x:-1},'x',10,12));
const players=new Set([1,2]);
const week=[{roster_id:1,matchup_id:1,points:0},{roster_id:2,matchup_id:1,points:122}];
assert(check.valid(week,players));
assert(!check.valid(week.slice(0,1),players));
assert(!check.valid([week[0],week[0]],players));
assert(!check.valid([week[0],{...week[1],points:null}],players));
