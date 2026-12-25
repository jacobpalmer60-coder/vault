#!/usr/bin/env node
'use strict';
// Compact aggregate only, allowlisted fields from existing research output.
const fs=require('node:fs'),path=require('node:path');
const input=process.argv[2],out=process.argv[3]||'data/market-history/control-price-shadow.json';
if(!input)throw Error('Usage: node scripts/publish-control-research.js <confidence-shadow.json> [output]');
const d=JSON.parse(fs.readFileSync(input,'utf8')),finite=x=>typeof x==='number'&&Number.isFinite(x),count=x=>Number.isSafeInteger(x)&&x>=0;
if(!d||d.kind!=='confidence-shadow-evaluation'||!Number.isFinite(Date.parse(d.generated))||!/^\d{4}-\d\d-\d\d$/.test(d.start)||!/^\d{4}-\d\d-\d\d$/.test(d.end))throw Error('Invalid research report');
if(!Number.isFinite(Date.parse(d.start))||!Number.isFinite(Date.parse(d.end))||d.start>d.end)throw Error('Invalid research report date range');
const paired=x=>x&&count(x.n)&&x.n>0&&count(x.leagues)&&x.leagues>0&&finite(x.delta)&&Array.isArray(x.approximate95CI)&&x.approximate95CI.length===2&&x.approximate95CI.every(finite)?{n:x.n,leagues:x.leagues,delta:x.delta,ci:x.approximate95CI}:null;
const formats={};
for(const f of ['sf','oneQB']){
 const a=d.formats?.[f],c=d.coverage?.[f];
 if(!a||!c||![a.n,a.days,c.sampled,c.noSnapshot,c.missingPrice,c.complete].every(count)||a.n!==c.complete||c.sampled!==c.noSnapshot+c.missingPrice+c.complete)throw Error('Invalid coverage '+f);
 if(a.n<=0||c.sampled<=0)throw Error('Zero-row research report for '+f);
 if(!a.days||!a.versusRaw||!a.versusLive)throw Error('Missing paired evaluation '+f);
 const raw=paired(a.versusRaw),live=paired(a.versusLive),pkg=a.package;
 const eligible=a.n>=500&&a.days>=14&&raw?.leagues>=50&&raw.ci[1]<0&&live?.ci[1]<0;
 const packageComparisons=Object.fromEntries(['raw-additive','archived-vault-additive','confidence-additive','estimated-vba','raw-power-2'].map(k=>[k,paired(pkg?.comparisons?.[k])]));
 if(pkg&&!(count(pkg.n)&&pkg.n>0))throw Error('Zero-row package report for '+f);
 const packageEligible=!!(pkg&&pkg.n>=500&&pkg.days>=14&&pkg.leagues>=50&&Object.values(packageComparisons).every(x=>x&&x.ci[1]<0));
 formats[f]={n:a.n,days:a.days,coverage:{sampled:c.sampled,noSnapshot:c.noSnapshot,missingPrice:c.missingPrice,complete:c.complete},versusRaw:raw,versusLive:live,eligible:!!eligible,package:{n:count(pkg?.n)?pkg.n:0,days:count(pkg?.days)?pkg.days:0,leagues:count(pkg?.leagues)?pkg.leagues:0,comparisons:packageComparisons,eligible:packageEligible}};
}
const result={schema:1,kind:'control-price-shadow',generated:d.generated,start:d.start,end:d.end,formats,scope:'Prospective completed-trade price parity only; not fairness, team outcomes, or acceptance. No automatic promotion.'};
fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out+'.tmp',JSON.stringify(result));fs.renameSync(out+'.tmp',out);console.log('Published aggregate shadow report: '+out);
