'use strict';
function calibrate(rows,{trainThrough='2024-12-31',testFrom='2025-01-01',minRows=200,minLeagues=50,ridge=10}={}){
 const finite=x=>typeof x==='number'&&Number.isFinite(x);
 const validDate=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x));
 const hash=s=>{let h=2166136261;for(const c of s){h^=c.charCodeAt(0);h=Math.imul(h,16777619)}return h>>>0};
 if(!validDate(trainThrough)||!validDate(testFrom)||trainThrough>=testFrom||!Number.isInteger(minRows)||minRows<2||!Number.isInteger(minLeagues)||minLeagues<2||!finite(ridge)||ridge<=0)throw Error('Invalid calibration configuration');
 const defs={priceOnly:r=>[r.price],needOnly:r=>[r.need],priceNeed:r=>[r.price,r.need],duration:r=>[r.price,r.need*r.duration],full:r=>[r.price,r.need,r.need*r.duration],nonlinear:r=>[r.price,r.need,r.need*r.duration,Math.sign(r.price)*r.price**2,Math.sign(r.need*r.duration)*(r.need*r.duration)**2]};
 const coverage={total:0,invalid:0,duplicate:0,missingDuration:0,unverified:0,excludedSplit:0,train:0,test:0};
 const groups=new Map(),seen=new Set();
 for(const r of rows){
  coverage.total++;
  if(!r||typeof r.tradeId!=='string'||!r.tradeId||!['A','B'].includes(r.side)||typeof r.leagueFamily!=='string'||!r.leagueFamily||!['weeklyProduction','futureAssetValue','playoffResidual','titleResidual','expertUtility'].includes(r.objective)||!validDate(r.date)||!validDate(r.outcomeDate)||r.outcomeDate<=r.date||!finite(r.price)||Math.abs(r.price)>200||!finite(r.need)||!finite(r.outcome)){coverage.invalid++;continue;}
  const key=[r.tradeId,r.side,r.objective].join('|');if(seen.has(key)){coverage.duplicate++;continue;}seen.add(key);
  if(r.provenance!=='strict-pnd-v1'||r.featuresAsOf!==r.date||r.durationProvenance!=='validated-asof'){coverage.unverified++;continue;}
  if(!finite(r.duration)||r.duration<0||r.duration>10){coverage.missingDuration++;continue;}
  const held=hash(r.leagueFamily)%5===0;
  const split=!held&&r.outcomeDate<=trainThrough?'train':held&&r.date>=testFrom?'test':null;
  if(!split){coverage.excludedSplit++;continue;}
  if(!groups.has(r.objective))groups.set(r.objective,{train:[],test:[]});
  groups.get(r.objective)[split].push(r);coverage[split]++;
 }
 const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
 const leagues=rs=>new Set(rs.map(r=>r.leagueFamily)).size;
 function fit(rs,features){
  const x=rs.map(features),d=x[0].length,mu=Array.from({length:d},(_,i)=>mean(x.map(v=>v[i]))),sd=mu.map((m,i)=>Math.sqrt(mean(x.map(v=>(v[i]-m)**2)))||1),ym=mean(rs.map(r=>r.outcome));
  const z=x.map(v=>v.map((q,i)=>(q-mu[i])/sd[i]));
  const A=Array.from({length:d},(_,i)=>Array.from({length:d+1},(_,j)=>j===d?z.reduce((s,v,k)=>s+v[i]*(rs[k].outcome-ym),0):z.reduce((s,v)=>s+v[i]*v[j],0)+(i===j?ridge:0)));
  for(let i=0;i<d;i++){const pivot=A[i][i];for(let j=i;j<=d;j++)A[i][j]/=pivot;for(let k=0;k<d;k++)if(k!==i){const f=A[k][i];for(let j=i;j<=d;j++)A[k][j]-=f*A[i][j];}}
  const coefficients=A.map((row,i)=>row[d]/sd[i]),intercept=ym-coefficients.reduce((s,v,i)=>s+v*mu[i],0);
  return {coefficients,intercept,predict:r=>intercept+features(r).reduce((s,v,i)=>s+v*coefficients[i],0)};
 }
 function metric(rs,predict){const e=rs.map(r=>predict(r)-r.outcome);return {mae:mean(e.map(Math.abs)),rmse:Math.sqrt(mean(e.map(v=>v*v)))};}
 const objectives={};
 for(const [objective,{train,test}] of groups){
  const enough=rs=>rs.length>=minRows&&leagues(rs)>=minLeagues;
  const result={train:{n:train.length,leagues:leagues(train)},test:{n:test.length,leagues:leagues(test)},models:null};
  if(enough(train)&&enough(test)){
   const ym=mean(train.map(r=>r.outcome));
   const models={constant:{test:metric(test,()=>ym)}};
   for(const [name,features] of Object.entries(defs)){const m=fit(train,features);models[name]={coefficients:m.coefficients,intercept:m.intercept,test:metric(test,m.predict)};}
   result.models=models;
  }
  objectives[objective]=result;
 }
 return {coverage,objectives,decision:'research only; outcome-specific predictive coefficients are not unified utility weights; no deployment',notes:['League family must be stable across seasons; train outcomes must finish before holdout starts.','All candidates use identical complete-duration rows; availability selection bias remains.','Duration must be a validated trade-date forecast, never realized future duration.','Outcome units differ; do not average coefficients across objectives or claim causal benefit.']};
}
module.exports={calibrate};
