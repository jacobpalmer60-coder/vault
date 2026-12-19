'use strict';
// Offline analysis. A normalized catalog collision never resolves by order.
function identityIndex(catalog, normalize) {
  const byId=new Map(),byName=new Map();
  for(const [id,player] of Object.entries(catalog)){
    if(!['QB','WR','RB','TE'].includes(player.position))continue;
    const name=normalize([player.first_name,player.last_name].filter(Boolean).join(' '));
    if(!name)continue;
    byId.set(id,name);
    byName.set(name,(byName.get(name)||0)+1);
  }
  return id=>{
    const name=byId.get(String(id));
    if(!name)return {reason:'no-catalog-match'};
    return byName.get(name)===1?{name}:{reason:'ambiguous-name'};
  };
}

function quotePrior(history,name,tradeDay) {
  const enc=history?.players?.[name];
  if(!enc||!/^\d{4}-\d{2}-\d{2}$/.test(tradeDay))return null;
  const end=Date.parse(tradeDay+'T00:00:00Z');
  if(!Number.isFinite(end))return null;
  let index=enc[0],value=enc[1],quote=null;
  for(let offset=1;offset<enc.length;offset++,index++){
    if(offset>1&&enc[offset]===null)continue;
    if(offset>1)value+=enc[offset];
    const date=history.dates[index],at=Date.parse(date+'T00:00:00Z');
    if(at>=end)break;
    if(at>=end-14*864e5&&Number.isFinite(value)&&value>0)quote={date,value};
  }
  return quote;
}
module.exports={identityIndex,quotePrior};
