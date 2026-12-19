'use strict';
// Read the existing six slim books and the catalog. Emit coverage only.
const {ROOT,readSleeperPlayers,normalizeName}=require('./market-history/ktc-book');
const {loadVault}=require('./lib-market');
const {identityIndex,quotePrior}=require('./market-history/historical-identity.cjs');
const catalog=readSleeperPlayers(),V=loadVault();
const indexes=[normalizeName,x=>V.normalizeName(x)].map(normalize=>identityIndex(catalog,normalize));
const date=process.argv[2];
if(!/^\d{4}-\d{2}-\d{2}$/.test(date||'')||new Date(date).toISOString().slice(0,10)!==date)throw Error('Supply a UTC date as YYYY-MM-DD');
for(const format of ['sf','sf_tep','sf_tepp','oneQB','oneQB_tep','oneQB_tepp']){
  const history=require(ROOT+'/data/history/players-'+format+'.json');
  const totals=indexes.map(resolve=>{
    const counts={priced:0,ambiguous:0,unpriced:0};
    for(const id of Object.keys(catalog)){
      const {name,reason}=resolve(id);
      if(reason==='ambiguous-name')counts.ambiguous++;
      else if(name&&quotePrior(history,name,date))counts.priced++;
      else if(name)counts.unpriced++;
    }
    return counts;
  });
  console.log(JSON.stringify({format,date,exactName:totals[0],siteAliases:totals[1]}));
}
