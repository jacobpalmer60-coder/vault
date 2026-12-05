'use strict';
// Exercise the actual paced reader, without contacting Sleeper or touching real archives.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const src=fs.readFileSync(path.join(__dirname,'pull-league-deltas.js'),'utf8');
const a=src.indexOf('let calls = 0, lastCall'),b=src.indexOf('// Null unless every part',a);
assert(a>=0&&b>a);
function fixture({reject=false}={}){
 const starts=[];let active=0,peak=0,limited=0;
 const context={Date,Math,Promise,Array,AbortSignal,API:'https://example.invalid',UA:'fixture',CALLS_PER_MIN:800,DEADLINE:Date.now()+5000,
 sleep:ms=>new Promise(r=>setTimeout(r,ms)),require:()=>({recordRateLimit:()=>limited++}),
 fetch:async url=>{
  starts.push(Date.now());active++;peak=Math.max(peak,active);
  if(reject){active--;return {status:429,ok:false};}
  await new Promise(r=>setTimeout(r,300));active--;
  return {status:200,ok:true,json:async()=>[Number(url.split('/').pop())]};
 }};
 vm.createContext(context);
 vm.runInContext(src.slice(a,b)+'\nthis.read=get; this.weeks=readWeeks; this.state=()=>({calls,stopped});',context);
 return {context,starts,peak:()=>peak,limited:()=>limited};
}
(async()=>{
 const x=fixture(),rows=await x.context.weeks(x.context.read,'1','transactions',[1,2,3,4,5,6,7,8]);
 assert.deepEqual(JSON.parse(JSON.stringify(rows)),Array.from({length:8},(_,i)=>[i+1,[i+1]]));
 assert.equal(x.starts.length,8);assert(x.peak()>1&&x.peak()<=4);
 for(let i=1;i<x.starts.length;i++)assert(x.starts[i]-x.starts[i-1]>=75,'request start spacing below 800/min ceiling');
 const y=fixture({reject:true});
 assert.equal(await y.context.weeks(y.context.read,'1','matchups',[1,2,3,4]),null);
 assert.equal(y.starts.length,1);assert.equal(y.limited(),1);assert.match(y.context.state().stopped,/429/);
 assert.equal(await y.context.read('/league/1'),null);assert.equal(y.starts.length,1);
 console.log('PASS: bounded concurrent reads, ordered results, paced requests, immediate 429 stop');
})().catch(e=>{console.error(e);process.exitCode=1;});
