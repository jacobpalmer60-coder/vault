'use strict';
const formats=['sf','sf_tep','sf_tepp','oneQB','oneQB_tep','oneQB_tepp'];
function checkTable(t){
 if(!t||typeof t!=='object'||Array.isArray(t)||!Object.keys(t).length||
    Object.entries(t).some(([k,v])=>!/^(n:.+|k:20\d\d-\d+)$/.test(k)||!Number.isFinite(v)||v<=-100))
  throw Error('Invalid grade premium table');
}
function validate(data){
 if(!Number.isFinite(Date.parse(data.updated))||Object.keys(data.formats||{}).length!==formats.length)
  throw Error('Incomplete grade publication');
 for(const f of formats)checkTable(data.formats[f]);
}
// Keep the reporting period separate from the first usable day. Trades
// have day precision so even a noon build cannot grade that morning.
function append(h,updated,table){
 if(!Array.isArray(h.dates)||!Array.isArray(h.tables)||!h.dates.length||h.dates.length!==h.tables.length||
    h.dates.some((d,i)=>!/^20\d\d-\d\d-\d\d$/.test(d)||!Number.isFinite(Date.parse(d))||
     new Date(d).toISOString().slice(0,10)!==d||(i&&d<=h.dates[i-1])))throw Error('Invalid grade history');
 const today=new Date(updated).toISOString().slice(0,10);
 const period=today.slice(0,8)+(today.slice(8)>='16'?'16':'01');
 const last=h.lastPeriod??h.dates.at(-1);
 if(last>period)throw Error('Grade history regression');
 if(last===period)return false;
 const effective=new Date(Date.parse(today)+86400000).toISOString().slice(0,10);
 if(effective<=h.dates.at(-1))throw Error('Grade history regression');
 const rounded=Object.fromEntries(Object.entries(table).map(([k,v])=>[k,Math.round(v)]).filter(([,v])=>v!==0));
 checkTable(rounded);
 h.dates.push(effective);
 h.tables.push(rounded);
 h.lastPeriod=period;
 return true;
}
module.exports={validate,append};
