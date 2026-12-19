'use strict';
const fs=require('node:fs');
function check(market,league){
 const dict=x=>x&&typeof x==='object'&&!Array.isArray(x);
 if(!dict(market?.seenLeagues)||!Object.keys(market.seenLeagues).length||
    !dict(market.seenUsers)||!Array.isArray(market.leagues)||!Array.isArray(market.users)||
    !Array.isArray(league?.done)||!Array.isArray(league.known)){
  throw Error('Missing or invalid collection checkpoint. Restore the previous known good state before collecting.');
 }
}
module.exports=check;
if(require.main===module){
 const read=file=>{try{return JSON.parse(fs.readFileSync(file))}catch{return null}};
 check(read('.crawl/sleeper-state.json'),read('.league-pull/state.json'));
 const mem=fs.readFileSync('/proc/meminfo','utf8').match(/MemTotal:\s+(\d+)/);
 const disk=fs.statfsSync(process.env.RUNNER_TEMP);
 console.log('Runner MiB',Math.floor(Number(mem?.[1])/1024),'available scratch MiB',Math.floor(disk.bavail*disk.bsize/1048576));
}
