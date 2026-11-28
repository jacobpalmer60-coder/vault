'use strict';
// Pure historical outcome adapter for the same raw weekly data as Player Card.
// Missing rows are unknown, not zero. Caller supplies verified completed weeks.
function playerWindow(file,ids,weeks,scoring,scoreStats){
 if(!Array.isArray(file?.keys)||!Array.isArray(ids)||!Array.isArray(weeks)||!weeks.length||!scoring||typeof scoreStats!=='function')return null;
 if(new Set(ids).size!==ids.length||new Set(weeks).size!==weeks.length)return null;
 let total=0,known=0,expected=ids.length*weeks.length;
 for(const id of ids)for(const w of weeks){
  const row=file.players?.[id]?.w?.[w];
  if(!Array.isArray(row)||row.length<file.keys.length+3)continue;
  const stats=Object.fromEntries(file.keys.map((k,j)=>[k,row[j+3]]));
  const points=scoreStats(stats,scoring);
  if(!Number.isFinite(points))continue;
  total+=points;known++;
 }
 return {known,expected,coverage:expected?known/expected:1,total:known===expected?total:null,ppw:known===expected?total/weeks.length:null};
}
function comparePackages(file,given,received,weeks,scoring,scoreStats){
 const a=playerWindow(file,given,weeks,scoring,scoreStats),b=playerWindow(file,received,weeks,scoring,scoreStats);
 if(!a||!b)return null;
 return {given:a,received:b,change:a.ppw===null||b.ppw===null?null:b.ppw-a.ppw,basis:'player-production-only',researchOnly:true};
}
function timeline(seasons,given,received,windows,scoring,scoreStats){
 return windows.map(({season,weeks})=>({season,weeks:weeks.length,result:comparePackages(seasons[season],given,received,weeks,scoring,scoreStats)}));
}
module.exports={playerWindow,comparePackages,timeline};
