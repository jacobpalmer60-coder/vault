'use strict';
const assert=require('node:assert/strict');
const {loadVault}=require('./lib-market');
const V=loadVault();
const row=(id,user,players=[],co_owners=[])=>({roster_id:id,owner_id:user,co_owners,players,settings:{wins:id,losses:10-id}});
const current={leagueId:'new',previousLeagueId:'prior',season:2026,rosters:[
  row(1,'replacement',['a','b','c'],['partner']),row(3,null),row(7,undefined),row(8,'moved',['x','y','z'])
]};
const prior={leagueId:'prior',previousLeagueId:'0',season:2025,rosters:[
  row(1,'moved',['x','y','z']),row(2,'former',['a','b','c']),row(3,null),row(7,'departed')
]};
const index=V.franchiseIndex([current,prior]);
const rows=index.byLeague.get('new'),old=index.byLeague.get('prior');
assert.equal(rows.get(3).handle,3);
assert.equal(rows.get(7).handle,7);
assert.equal(index.franchises.size,6);
assert.equal(old.get(1).handle,8);
assert.equal(old.get(2).handle,1);
assert.notEqual(old.get(3).handle,3);
assert.notEqual(old.get(7).handle,7);
assert.equal(index.franchises.get(1).franchiseId,'prior:2');
const isolated=V.franchiseIndex([{...current,previousLeagueId:null},prior]);
assert.equal(isolated.franchises.size,8);
const action=(user,at,id=1)=>({status:'complete',type:'waiver',roster_ids:[id],creator:user,status_updated:at});
const resolve=V.ownershipEvidence(rows,[action('former',1),action('replacement',5),action('partner',6)]);
const trade=(creator,at)=>({transaction_id:String(at),roster_ids:[1,3],creator,status_updated:at});
const make=(user,at)=>({...trade(user,at),attribution:resolve(trade(user,at))});
const orphan=make('former',2),before=make('replacement',4),after=make('replacement',7),co=make('partner',8);
assert.equal(orphan.attribution[0].managerId,null);
assert.equal(orphan.attribution[0].actorId,'former');
assert.equal(before.attribution[0].managerId,null);
assert.equal(after.attribution[0].managerId,'replacement');
assert.equal(after.attribution[1].managerId,null);
assert.equal(co.attribution[0].role,'co-owner');
const teams=current.rosters.map(r=>({rosterId:r.roster_id,ownerId:r.owner_id,rosterPlayers:r.players,teamName:'Team '+r.roster_id,record:r.settings}));
const counts=scope=>V.buildManagerStats([],teams,[orphan,before,after,co],scope);
assert.equal(counts('manager').find(t=>t.rosterId===1).trades,1);
assert.equal(counts('manager').find(t=>t.rosterId===3).trades,0);
assert.equal(counts('franchise').find(t=>t.rosterId===3).trades,4);
const records=V.buildOverallRecords(teams,[prior],{league_id:'new',previous_league_id:'prior',season:2026});
assert.equal(records.get(1).wins,3);
assert.equal(records.get(3).wins,3);
assert.equal(records.get(7).wins,7);
assert.equal(records.get(8).wins,9);
const ambiguous=V.franchiseIndex([{leagueId:'x',rosters:[row(1,'same'),row(3,'same')]}]);
const unknown=V.ownershipEvidence(ambiguous.byLeague.get('x'),[action('same',1)]);
assert.ok(unknown(trade('same',2)).every(x=>!x.managerId));
const result=V.allocateTradeMarginals(13,mask=>({points:100-mask.toString(2).replaceAll('0','').length,head:mask?0:1,median:0}));
assert.equal(result.delta.points,13);
assert.ok(Math.abs(result.alloc.reduce((n,x)=>n+x.head,0)-1)<1e-8);
console.log('PASS vacant seats, renewals, manager changes, co-owners, ambiguous identities, standings and 13-trade weeks');

// The reference league has two vacant seats. Reproduce its participant
// pattern without storing any real user IDs or private roster files.
const pairs=[[7,9],[7,9],[3,5],[1,7],[1,3],[7,9],[7,8]];
const season={leagueId:'test',season:2026,rosters:Array.from({length:10},(_,i)=>row(i+1,[3,7].includes(i+1)?null:'person'+i))};
const seats=V.franchiseIndex([season]).byLeague.get('test');
const classify=V.ownershipEvidence(seats,[]);
const ledger=pairs.map((ids,i)=>{
  const tx={transaction_id:'trade-'+i,roster_ids:ids,creator:'former',created:1};
  return {...tx,attribution:classify(tx),roster_ids:ids.map(id=>seats.get(id).handle)};
});
const franchises=season.rosters.map(x=>({rosterId:x.roster_id,ownerId:x.owner_id,teamName:'Team '+x.roster_id}));
const stats=V.buildManagerStats([],franchises,ledger,'franchise');
for(const [id,count] of [[3,2],[7,5]]){
  assert.equal(stats.find(t=>t.rosterId===id).trades,count);
  assert.equal(V.buildManagerStats([],franchises,ledger).find(t=>t.rosterId===id).trades,0);
}
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const history=fs.readFileSync(path.join(__dirname,'..','league_history.html'),'utf8');
const build=vm.runInNewContext(history.slice(history.indexOf('function build(seasons)'),history.indexOf('function render({ people'))+';build',{Vault:V});
const standings=build([{...season,users:[],weeks:[[{roster_id:3,points:91,matchup_id:1},{roster_id:7,points:89,matchup_id:1}]],bracket:[]}]);
assert.equal(standings.people.get('test:3').vs.get('test:7').rec.w,1);
assert.equal(standings.people.get('test:7').rec.w,7);
console.log('PASS reference seat pattern and unowned head-to-head history');
