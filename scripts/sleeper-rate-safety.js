'use strict';
const fs=require('fs'),path=require('path');
function recordRateLimit(res,now=Date.now()){
 const file=process.env.SLEEPER_COOLDOWN_FILE;if(!file)return;
 const value=res.headers?.get('retry-after');let delay=0;
 if(value&&/^\d+$/.test(value))delay=Number(value)*1000;
 else if(value)delay=Math.max(0,Date.parse(value)-now)||0;
 const until=now+Math.max(3600000,delay);
 fs.mkdirSync(path.dirname(file),{recursive:true});
 fs.writeFileSync(file+'.tmp',JSON.stringify({until,reduceUntil:until+86400000})+'\n');
 fs.renameSync(file+'.tmp',file);
}
module.exports={recordRateLimit};
