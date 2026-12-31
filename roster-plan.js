// Read-only live roster scenarios and roster-construction analytics.
// No price or grade adjustments.
(function(root, factory) {
  if(typeof module==='object') module.exports=factory;
  else root.RosterPlan=factory(Vault,VAULT_CONFIG.POSITION_DECAY);
})(globalThis,function(V,decay){
  'use strict';
  const sum=a=>a.reduce((s,n)=>s+n,0);
  const median=a=>{
    const b=a.slice().sort((x,y)=>x-y),i=Math.floor(b.length/2);
    return b.length?(b.length%2?b[i]:(b[i-1]+b[i])/2):null;
  };
  const finite=n=>typeof n==='number'&&Number.isFinite(n);
  const round=(n,d=2)=>finite(n)?Math.round(n*Math.pow(10,d))/Math.pow(10,d):null;
  const age=p=>Number.isFinite(p.age)&&p.age>=18&&p.age<=50;
  const eligible=(p,slots)=>slots.some(s=>V.slotAllows(s).includes(p.pos));
  const same=(a,b)=>String(a.rosterId)===String(b.rosterId);
  const isFlexSlot=s=>V.slotAllows(s).length>1;
  const cleanSlots=slots=>Array.isArray(slots)?slots.filter(s=>typeof s==='string'&&s.length>0):[];
  const weeksNow=()=>Array.isArray(V._lineupWeeks)?V._lineupWeeks.filter(w=>Number.isInteger(w)&&w>=0):[];
  const LIMITATIONS=[
    'Market values are current model prices, not trade offers or realized cash.',
    'Replacement and single-absence scenarios hold all other projections fixed; they are stress cases, not injury probabilities.',
    'No future season is projected except the existing age scenarios in the four-season outlook.',
    'A player with non-contributing market value may still have trade value; this measure only describes projected lineup usefulness.'
  ];

  const unavailableAnalysis=(reason,basis,periods,weekly)=>{
    const weeks=weekly?weeksNow().length:0;
    return {schema:'vault-roster-analytics-v1',status:'unavailable',reason,basis,periods,weeks,
      lineup:null,players:[],value:null,depth:null,construction:[],
      flex:null,availability:null,concentration:null,ageExposure:null,capital:null,flexibility:null,limitations:LIMITATIONS};
  };

  // Shared optimal-lineup total for a specific roster and basis. Used where a
  // candidate changes the weekly/static basis trigger (see needs()).
  function lineTotal(plist,slots,weekly){
    const list=Array.isArray(plist)?plist.filter(p=>p&&typeof p==='object'):[];
    const weeks=weeksNow(), periods=weekly?weeks:[0];
    if(!periods.length||!slots.length)return null;
    let total=0;
    periods.forEach((w,i)=>{
      const score=weekly
        ?p=>{if(!p||p.projected===false)return NaN;const v=V.weekPpgs(p,weeks)[i];return finite(v)?v:NaN;}
        :p=>p&&p.projected!==false&&finite(p.ppg)?p.ppg:NaN;
      const best=V.bestSlotAssignment(list,slots,score);
      total+=finite(best.total)?best.total:0;
    });
    return total/periods.length;
  }

  function compute(t,slots,full){
    const slotList=cleanSlots(slots);
    const raw=Array.isArray(t?.plist)?t.plist:[];
    const pool=raw.filter(p=>p&&typeof p==='object');
    const weeks=weeksNow();
    const weekly=weeks.length>0&&pool.some(p=>p.avail);
    const periods=weekly?weeks:[0];
    const n=periods.length;
    const priced=pool.filter(p=>finite(p.value)&&p.value>0);
    const market=sum(priced.map(p=>p.value));
    const known=pool.filter(p=>eligible(p,slotList)&&p.projected!==false&&finite(p.ppg));
    const covered=known.length===pool.filter(p=>eligible(p,slotList)).length;
    const out={t,market,priced,known,covered,points:null,positions:{},usage:new Map(),loss:null,worst:null,weekly:0,status:'unavailable',reason:null,analysis:null};
    const identityOk=pool.every(p=>p.id!=null)&&new Set(pool.map(p=>String(p.id))).size===pool.length;
    const basis=weekly?'weekly-projections':'static-projections';
    if(!slotList.length||!pool.length||!known.length||t?.projectionSeasonMatches===false||!identityOk){
      out.reason=!slotList.length?'No legal lineup slots supplied.'
        :!pool.length?'Roster player list unavailable.'
        :t?.projectionSeasonMatches===false?'Projections do not match the selected season.'
        :!identityOk?'Roster player identities are missing or duplicated.'
        :'No eligible player has a usable projection.';
      out.analysis=unavailableAnalysis(out.reason,basis,n,weekly);
      return out;
    }

    const stats=pool.map(p=>{const projected=p.projected!==false&&finite(p.ppg);return {ref:p,id:p.id,name:p.name||'Player',pos:p.pos,value:finite(p.value)&&p.value>0?p.value:null,
      priced:finite(p.value)&&p.value>0,projectedPpg:projected?p.ppg:null,
      eligible:eligible(p,slotList),projected,
      starts:0,pointsSum:0,coverScenarios:0,coverWeekSet:new Set(),removalLossSum:0,removalLossMax:0};});
    const statsById=new Map(stats.map(st=>[String(st.id),st]));

    const periodTotals=[];
    const losses=[];
    const worst=[];
    let total=0,filledTotal=0,unfilledTotal=0,periodsWithStarters=0,fullLineupPeriods=0;
    let dedicatedOnlyTotal=0;
    const posLossSum={},posLossPeriods={};
    const slotLossSum=slotList.map(()=>0);
    const flexIndices=slotList.map((s,i)=>isFlexSlot(s)?i:-1).filter(i=>i>=0);
    const flexLossSum=flexIndices.map(()=>0);

    periods.forEach((w,i)=>{
      const score=weekly
        ?p=>{if(!p||p.projected===false)return NaN;const v=V.weekPpgs(p,weeks)[i];return finite(v)?v:NaN;}
        :p=>p&&p.projected!==false&&finite(p.ppg)?p.ppg:NaN;
      const best=V.bestSlotAssignment(pool,slotList,score);
      const baseTotal=finite(best.total)?best.total:0;
      const unfilled=Number.isInteger(best.unfilledSlots)?best.unfilledSlots:0;
      periodTotals.push(baseTotal);
      total+=baseTotal;
      filledTotal+=slotList.length-unfilled;
      unfilledTotal+=unfilled;
      if(unfilled===0)fullLineupPeriods++;
      if(full){
        flexIndices.forEach((slotIndex,k)=>{
          const withoutSlot=slotList.filter((_,j)=>j!==slotIndex);
          const alt=V.bestSlotAssignment(pool,withoutSlot,score);
          flexLossSum[k]+=Math.max(0,baseTotal-(finite(alt.total)?alt.total:0));
        });
        slotList.forEach((slot,slotIndex)=>{
          const withoutSlot=slotList.filter((_,j)=>j!==slotIndex);
          const alt=V.bestSlotAssignment(pool,withoutSlot,score);
          slotLossSum[slotIndex]+=Math.max(0,baseTotal-(finite(alt.total)?alt.total:0));
        });
        const dedicated=slotList.filter(s=>!isFlexSlot(s));
        const dBest=V.bestSlotAssignment(pool,dedicated,score);
        dedicatedOnlyTotal+=finite(dBest.total)?dBest.total:0;
      }
      const starters=best.starters.filter(s=>s.playerIndex!=null&&s.id!=null&&pool[s.playerIndex]);
      const baseIds=new Set(starters.map(s=>String(s.id)));
      if(!starters.length)return;
      periodsWithStarters++;
      const risks=[];
      starters.forEach(row=>{
        const p=pool[row.playerIndex],st=stats[row.playerIndex];
        const pts=finite(row.projectedPoints)?row.projectedPoints:0;
        st.starts++;
        st.pointsSum+=pts;
        const u=out.usage.get(p.id)||{starts:0,points:0,cover:0};
        u.starts++;u.points+=pts/n;
        out.usage.set(p.id,u);
        out.positions[p.pos]=(out.positions[p.pos]||0)+pts/n;
        const alt=V.bestSlotAssignment(pool.filter((_,j)=>j!==row.playerIndex),slotList,score);
        const loss=Math.max(0,baseTotal-(finite(alt.total)?alt.total:0));
        st.removalLossSum+=loss;
        st.removalLossMax=Math.max(st.removalLossMax,loss);
        risks.push(loss);
        // alt.starters playerIndex refers to the filtered pool, so join by the
        // roster-unique player id instead of reusing it as an original index.
        alt.starters.forEach(s=>{
          if(s.id==null||baseIds.has(String(s.id)))return;
          const qs=statsById.get(String(s.id));if(!qs)return;
          qs.coverScenarios++;qs.coverWeekSet.add(i);
          const qu=out.usage.get(qs.id)||{starts:0,points:0,cover:0};
          qu.cover++;out.usage.set(qs.id,qu);
        });
      });
      losses.push(sum(risks)/risks.length);
      worst.push(Math.max(...risks));
      if(full){
        const basePositions=[...new Set(starters.map(row=>pool[row.playerIndex].pos))];
        basePositions.forEach(pos=>{
          const remove=new Set(starters.filter(row=>pool[row.playerIndex].pos===pos).map(row=>row.playerIndex));
          const alt=V.bestSlotAssignment(pool.filter((_,j)=>!remove.has(j)),slotList,score);
          posLossSum[pos]=(posLossSum[pos]||0)+Math.max(0,baseTotal-(finite(alt.total)?alt.total:0));
          posLossPeriods[pos]=(posLossPeriods[pos]||0)+1;
        });
      }
    });

    if(known.length&&n>0){
      out.points=total/n;
      out.weekly=weekly?weeks.length:0;
    }
    // Mean absence loss over periods that have a legal filled starter. A week
    // with no available projected starter has no absence loss to average.
    out.loss=losses.length?sum(losses)/losses.length:null;
    out.worst=worst.length?sum(worst)/worst.length:null;
    out.status='ok';
    out.reason=null;

    if(!full)return out;

    const roleOrder={starter:0,cover:1,'no-lineup-path':2,'no-projection':3,'not-lineup-eligible':4};
    const players=stats.map(st=>{
      const p=st.ref;
      const avail=weekly?V.availShare(p,weeks):null;
      const role=!st.eligible?'not-lineup-eligible':!st.projected?'no-projection':st.starts>0?'starter':st.coverWeekSet.size>0?'cover':'no-lineup-path';
      return {
        id:st.id,name:st.name,pos:st.pos,age:age(p)?p.age:null,role,eligible:st.eligible,projected:st.projected,
        priced:st.priced,value:st.value,projectedPpg:st.projectedPpg,
        availabilityShare:avail,projectedAvailabilityPct:avail!=null?round(100*avail,1):null,
        missedProjectedPeriods:avail!=null?round((1-avail)*weeks.length,1):null,
        starts:st.starts,startSharePct:round(100*st.starts/n,1),
        pointsPerPeriod:round(st.pointsSum/n,3),
        pointsPerStart:st.starts?round(st.pointsSum/st.starts,3):null,
        marginalPpg:round(st.removalLossSum/n,4),
        absenceLossMeanPpg:st.starts?round(st.removalLossSum/st.starts,4):null,
        absenceLossWorstPpg:st.starts?round(st.removalLossMax,4):null,
        coverWeeks:st.coverWeekSet.size,coverScenarios:st.coverScenarios,
        reserve:!!(t.reserveIds&&typeof t.reserveIds.has==='function'&&t.reserveIds.has(p.id)),
        taxi:!!(t.taxiIds&&typeof t.taxiIds.has==='function'&&t.taxiIds.has(p.id))
      };
    }).sort((a,b)=>roleOrder[a.role]-roleOrder[b.role]||(b.value||0)-(a.value||0)||String(a.id).localeCompare(String(b.id)));

    const pricedPlayers=players.filter(p=>p.priced);
    const roleValue=roles=>sum(pricedPlayers.filter(p=>roles.includes(p.role)).map(p=>p.value));
    const starterValue=roleValue(['starter']);
    const usefulBenchValue=roleValue(['cover']);
    const nonContributingValue=roleValue(['no-lineup-path','no-projection','not-lineup-eligible']);
    const reserveTaxiValue=sum(pricedPlayers.filter(p=>p.role!=='starter'&&p.role!=='cover'&&(p.reserve||p.taxi)).map(p=>p.value));
    const accounting=round(starterValue+usefulBenchValue+nonContributingValue,6);
    const value={
      pricedMarketValue:out.market,starterValue:round(starterValue,2),usefulBenchValue:round(usefulBenchValue,2),
      nonContributingValue:round(nonContributingValue,2),reserveTaxiValue:round(reserveTaxiValue,2),
      nonContributingSharePct:out.market>0?round(100*nonContributingValue/out.market,1):null,
      pricedPlayers:pricedPlayers.length,unpricedPlayers:pool.length-pricedPlayers.length,
      accountingOk:Math.abs(accounting-out.market)<0.01,
      definition:'Current model market value grouped by modeled lineup path: starter, useful cover, or no projected lineup path. Not trade value or realized cash.'
    };

    const slotPositions=[...new Set(slotList.flatMap(s=>V.slotAllows(s)))];
    const allPositions=[...new Set([...slotPositions,...players.map(p=>p.pos).filter(Boolean)])];
    const construction=allPositions.map(pos=>{
      const list=players.filter(p=>p.pos===pos);
      const pricedList=list.filter(p=>p.priced);
      const val=sum(pricedList.map(p=>p.value));
      const starts=sum(list.map(p=>p.starts));
      const coverList=list.filter(p=>p.role==='cover');
      const noPathValue=sum(pricedList.filter(p=>p.role!=='starter'&&p.role!=='cover').map(p=>p.value));
      const reservePpg=list.filter(p=>p.starts===0&&p.projected&&finite(p.projectedPpg)).map(p=>p.projectedPpg);
      return {
        pos,playerCount:list.length,pricedCount:pricedList.length,value:round(val,2),
        valueSharePct:out.market>0?round(100*val/out.market,1):null,
        pointsPpg:round(out.positions[pos]||0,3),starts,startersPerPeriod:round(starts/n,2),
        absenceLossPpg:posLossPeriods[pos]?round(posLossSum[pos]/posLossPeriods[pos],4):null,
        absencePeriods:posLossPeriods[pos]||0,
        usefulBenchCount:coverList.length,usefulBenchNames:coverList.map(p=>p.name),
        nonContributingValue:round(noPathValue,2),
        bestReservePpg:reservePpg.length?round(Math.max(...reservePpg),2):null
      };
    });

    const slotMarginals=slotList.map((slot,i)=>({slot,index:i,flex:isFlexSlot(slot),marginalPpg:round(slotLossSum[i]/n,4)}));
    const flexSlotMarginals=flexIndices.map((slotIndex,k)=>({slot:slotList[slotIndex],index:slotIndex,marginalPpg:round(flexLossSum[k]/n,4)}));
    const flexPremiumPpg=round(Math.max(0,(total-dedicatedOnlyTotal)/n),4);
    const flex={
      slots:flexIndices.length,labels:flexIndices.map(i=>slotList[i]),
      premiumPpg:flexPremiumPpg,
      opportunityCostPpg:flexIndices.length?round(sum(flexLossSum)/n/flexIndices.length,4):null,
      dedicatedOnlyPointsPpg:round(dedicatedOnlyTotal/n,4),
      slotMarginalPpg:flexSlotMarginals,
      allSlotMarginalPpg:slotMarginals,
      definition:'Flex premium = mean optimal points with flex slots minus optimal points using dedicated slots only. Flex opportunity cost = mean points lost when one flex slot is removed, averaged over flex slots. Both are assignment-invariant; overlapping flex slots are not additive. Points assigned to flex slots in a particular optimal tie-break are not reported because interchangeable dedicated/flex positions make that split arbitrary.'
    };

    const meanTotal=sum(periodTotals)/n;
    const variance=n>1?sum(periodTotals.map(v=>(v-meanTotal)**2))/(n-1):null;
    const reduced=weekly?players.filter(p=>p.starts>0&&p.availabilityShare!=null&&p.availabilityShare<1):[];
    const flagged=players.filter(p=>p.ref&&p.ref.injury);
    const availability={
      status:weekly?'modeled-weekly':'not-modeled-no-weekly-availability',
      periods:n,weeks:weekly?weeks.length:0,
      filledSlotsMean:round(filledTotal/n,2),unfilledSlotsMean:round(unfilledTotal/n,2),
      fillRatePct:slotList.length*n>0?round(100*filledTotal/(slotList.length*n),1):null,
      fullLineupPeriods,periodsWithStarters,startersUsed:players.filter(p=>p.starts>0).length,
      reducedAvailabilityStarters:reduced.length,
      reducedAvailabilityNames:reduced.map(p=>p.name),
      exposedStarterValue:round(sum(reduced.filter(p=>p.priced).map(p=>p.value)),2),
      projectedMissedStarterPeriods:weekly?round(sum(players.filter(p=>p.starts>0).map(p=>p.missedProjectedPeriods||0)),1):null,
      injuryFlaggedPlayers:flagged.length,
      injuryFlaggedStarters:flagged.filter(p=>p.starts>0).length,
      definition:'Weekly availability comes from Sleeper weekly projection rows; missing weekly rows are unknown, not assumed healthy. Reduced-availability value covers players who start at least once and are projected to miss at least one modeled week (including byes).'
    };

    const lineup={
      meanPointsPpg:round(meanTotal,4),medianPointsPpg:round(median(periodTotals),4),
      floorPointsPpg:round(Math.min(...periodTotals),4),ceilingPointsPpg:round(Math.max(...periodTotals),4),
      sdPointsPpg:finite(variance)?round(Math.sqrt(variance),4):null,
      periods:n,weeks:weekly?weeks.length:0,basis,
      filledSlotsMean:availability.filledSlotsMean,unfilledSlotsMean:availability.unfilledSlotsMean,
      fillRatePct:availability.fillRatePct
    };

    // Per-position replacement depth: loss if the position's current base
    // starter(s) are unavailable together, not a sum of individual stress cases.
    const positionDepth={};
    construction.forEach(c=>{positionDepth[c.pos]={absenceLossPpg:c.absenceLossPpg,periodsWithStarter:c.absencePeriods,usefulBenchCount:c.usefulBenchCount,bestReservePpg:c.bestReservePpg};});
    const depth={meanStarterLossPpg:round(out.loss,4),worstStarterLossPpg:round(out.worst,4),
      periodsWithStarters,position:positionDepth,
      definition:'meanStarterLossPpg averages the loss from removing one base starter over periods with a filled lineup. Position absence loss removes all base starters at that position together and uses the best legal refill.'};

    const sortedValues=pricedPlayers.map(p=>p.value).sort((a,b)=>b-a);
    const share=k=>out.market>0?round(100*sum(sortedValues.slice(0,k))/out.market,1):null;
    const agedPriced=pricedPlayers.filter(p=>p.age!=null);
    const agedValue=sum(agedPriced.map(p=>p.value));
    const weightedAge=agedValue>0?sum(agedPriced.map(p=>p.age*p.value))/agedValue:null;
    const concentration={
      playerValue:round(out.market,2),top1SharePct:share(1),top3SharePct:share(3),top5SharePct:share(5),
      hhi:out.market>0?round(sum(sortedValues.map(v=>(v/out.market)**2)),4):null,
      weightedAge:weightedAge!=null?round(weightedAge,2):null,
      pricedAgeKnown:agedPriced.length,pricedAgeUnknown:pricedPlayers.length-agedPriced.length,
      top3Names:pricedPlayers.slice().sort((a,b)=>b.value-a.value).slice(0,3).map(p=>p.name),
      definition:'Concentration is measured on positive-priced players only; unpriced players are excluded rather than counted as zero.'
    };

    const bands=decay&&typeof decay==='object'?decay:null;
    let atRisk=[];
    if(bands){
      atRisk=players.filter(p=>p.age!=null&&Array.isArray(bands[p.pos])&&finite(bands[p.pos][0])&&p.age>=bands[p.pos][0]);
    }
    const ageExposure={
      status:bands?'descriptive':'thresholds-unavailable',
      atRiskCount:atRisk.length,
      atRiskPricedValue:round(sum(atRisk.filter(p=>p.priced).map(p=>p.value)),2),
      agingStarterCount:atRisk.filter(p=>p.starts>0).length,
      agingStarterValue:round(sum(atRisk.filter(p=>p.starts>0&&p.priced).map(p=>p.value)),2),
      unknownAgePlayers:players.filter(p=>p.age==null).length,
      players:atRisk.map(p=>({id:p.id,name:p.name,pos:p.pos,age:p.age,starts:p.starts,value:p.value})),
      definition:'Age flags use Vault position decline thresholds from shared configuration. They describe exposure, not a projected decline.'
    };

    const picksKnown=Array.isArray(t.picks);
    const picks=picksKnown?t.picks.filter(Boolean):[];
    const pricedPicks=picks.filter(k=>finite(Number(k?.value))&&Number(k.value)>0);
    const pricedPickSubtotal=sum(pricedPicks.map(k=>Number(k.value)));
    const pickValue=picksKnown?(picks.length===0?0:(pricedPicks.length===picks.length?pricedPickSubtotal:null)):null;
    const firsts=picks.filter(k=>Number(k?.round)===1);
    const pricedFirsts=firsts.filter(k=>finite(Number(k?.value))&&Number(k.value)>0);
    const firstRoundValue=firsts.length===0?0:(pricedFirsts.length===firsts.length?sum(pricedFirsts.map(k=>Number(k.value))):null);
    const totalValue=pickValue!=null?out.market+pickValue:null;
    const capital={
      picksKnown,pickCount:picksKnown?picks.length:null,
      pricedPicks:picksKnown?pricedPicks.length:null,
      unpricedPicks:picksKnown?picks.length-pricedPicks.length:null,
      pickValue:pickValue!=null?round(pickValue,2):null,
      pricedPickSubtotal:picksKnown&&pricedPicks.length?round(pricedPickSubtotal,2):null,
      firstRoundCount:picksKnown?firsts.length:null,
      firstRoundValue:firstRoundValue!=null?round(firstRoundValue,2):null,
      firstRoundSharePct:pickValue>0&&firstRoundValue!=null?round(100*firstRoundValue/pickValue,1):null,
      totalValue:totalValue!=null?round(totalValue,2):null,
      pickSharePct:totalValue>0&&pickValue!=null?round(100*pickValue/totalValue,1):null
    };

    const flexibility={
      status:'components-only',draftCapitalValue:capital.pickValue,pickCount:capital.pickCount,
      firstRoundPicks:capital.firstRoundCount,
      usefulBenchPlayers:players.filter(p=>p.role==='cover').length,
      nonContributingMarketValue:value.nonContributingValue,
      nonContributingSharePct:value.nonContributingSharePct,
      flexOpportunityCostPpg:flex.opportunityCostPpg,
      agingStarters:ageExposure.agingStarterCount,
      availabilityFillRatePct:availability.fillRatePct,
      note:'Separate flexibility components; no composite score or forecast.'
    };

    out.analysis={
      schema:'vault-roster-analytics-v1',status:'ok',reason:null,basis,periods:n,weeks:weekly?weeks.length:0,
      lineup,players,value,depth,construction,flex,availability,concentration,ageExposure,capital,flexibility,
      limitations:[
        ...LIMITATIONS,
        weekly?'Weekly lineups use Sleeper weekly projections where available; availability covers modeled weeks only.'
          :'Weekly availability is not modeled on this roster; lineups use static projections.',
        'Designated reserve/taxi players are flagged per player, but lineup calculations follow Vault\'s shared projected roster pool.'
      ]
    };
    return out;
  }

  function snapshot(t,slots,options={}){
    return compute(t,slots,options&&options.analytics===true);
  }
  function analyze(t,slots){
    return compute(t,slots,true).analysis;
  }

  function strategy(s,field){
    const t=s.t, r=t.record, games=r&&r.wins+r.losses+r.ties;
    const record=games>0?Math.sign(r.wins-r.losses):null;
    const peers=field.filter(x=>!same(x.t,t)&&x.points!=null&&x.loss!=null);
    const fallback={mode:null,reason:'Insufficient comparable projections or ownership evidence.'};
    if(!t.ownerId||s.points==null||s.loss==null||!peers.length||peers.length!==field.length-1)return fallback;
    const line=s.points-median(peers.map(x=>x.points));
    const depth=median(peers.map(x=>x.loss))-s.loss;
    const first=x=>x.t.picks.filter(p=>+p.round===1).length;
    const capital=field.every(x=>x.t.draftsAvailable!==false&&Array.isArray(x.t.picks))?
      first(s)-median(peers.map(first)):null;
    const out=t.playoffEliminated===true;
    const mode=!out&&line>0&&(depth>=0||record===1)&&record!==-1&&t.directionProfile?.direction!=='rebuild'?'contend':
      line<0&&(out||record===-1)&&(depth<0||capital>0||t.directionProfile?.direction==='rebuild')?'rebuild':'flexible';
    const rel=d=>d==null?'unknown':d>0?'above':d<0?'below':'at';
    return {mode,reason:'Versus peer medians, starters '+rel(line)+', injury cover '+rel(depth)+', firsts '+rel(capital)+'. '+
      (games?r.wins+'–'+r.losses+'–'+r.ties:'No games')+(out?' · eliminated':'')+(t.directionProfile?.direction==='rebuild'?' · recent rebuild activity':'')+'.'};
  }

  function outlook(s,field,slots,year){
    const rows=[0,1,2,3].map(y=>{
      const season=year+y;
      const picks=s.t.draftsAvailable===false?null:s.t.picks?.filter(p=>+p.season===season);
      const tracked=field.some(x=>x.t.picks?.some(p=>+p.season===season));
      const risk={}, exposed=[];
      for(const p of s.t.plist)if(s.usage.get(p.id)?.starts&&age(p)&&decay[p.pos]&&p.age+y>=decay[p.pos][0])
        risk[p.pos]=(risk[p.pos]||0)+1;
      for(const pos of Object.keys(risk)){
        const successors=s.known.filter(p=>p.pos===pos&&!s.usage.get(p.id)?.starts&&age(p)&&p.age+y<decay[pos][0]&&p.ppg>0);
        if(!successors.length)exposed.push(pos);
      }
      const score=x=>{
        if(x.points==null)return null;
        if(!y)return x.points;
        const pool=x.known.filter(p=>p.ppg>0);
        if(!pool.length||!pool.every(p=>!decay[p.pos]||age(p)))return null;
        return V.bestSlotAssignment(pool,slots,p=>decay[p.pos]?p.ppg*V.researchProductionFactor(p.pos,p.age,y,year):p.ppg).total;
      };
      const points=score(s),others=field.filter(x=>!same(x.t,s.t)).map(score);
      const rank=points!=null&&others.length&&others.every(Number.isFinite)?1+others.filter(v=>v>points+1e-7).length:null;
      return {season,picks:tracked?picks:null,risk,rank,exposed};
    });
    const [now,...future]=rows.map(x=>x.rank);
    const spots=Number(s.t.playoffTeams);
    const trend=rows.some(x=>!x.rank)||!(spots>0&&spots<field.length)?'uncertain':
      now>spots&&future.slice(-2).every(r=>r<=spots)?'opening':
      now<=spots&&future.slice(-2).every(r=>r>spots)?'declining':
      future.every(r=>(r<=spots)===(now<=spots))?'stable':'uncertain';
    return {rows,trend};
  }

  function needs(s,field,slots){
    if(s.points==null)return [];
    return [...new Set(slots.flatMap(V.slotAllows))].map(pos=>{
      const peers=field.filter(x=>!same(x.t,s.t)&&x.points!=null);
      const choices=peers.flatMap(x=>x.known.filter(p=>p.pos===pos&&p.ppg>0&&p.value>0&&!s.t.plist.some(q=>String(q.id)===String(p.id)))
        .map(p=>{
          // Compare baseline and addition on the same weekly/static basis. A
          // candidate with weekly availability can switch the basis trigger.
          const combined=[...s.t.plist,p];
          const weekly=weeksNow().length>0&&combined.some(q=>q&&q.avail);
          const base=lineTotal(s.t.plist,slots,weekly),added=lineTotal(combined,slots,weekly);
          return {p,team:x.t,gain:finite(base)&&finite(added)?added-base:null};
        }).filter(c=>c.gain!=null));
      // Representative actual player, one best addition per rival to avoid rewarding hoarding.
      const best=peers.map(x=>choices.filter(c=>same(c.team,x.t)).sort((a,b)=>b.gain-a.gain)[0])
        .filter(Boolean).sort((a,b)=>a.gain-b.gain);
      const target=best[Math.floor((best.length-1)/2)];
      if(target){
        const added=snapshot({...s.t,plist:[...s.t.plist,target.p]},slots);
        target.cover=s.loss==null||added.loss==null?null:s.loss-added.loss;
      }
      return {pos,target,improvers:choices.filter(c=>c.gain>1e-7).length,
        median:median(peers.map(x=>x.positions[pos]||0))};
    }).sort((a,b)=>(b.target?.gain??-1)-(a.target?.gain??-1));
  }

  const esc=x=>V.escapeHtml(String(x)), fmt=x=>Number.isFinite(x)?x.toFixed(1):'—';
  const money=x=>Number.isFinite(x)?Math.round(x).toLocaleString('en-US'):'—';
  const pctText=x=>Number.isFinite(x)?x.toFixed(1)+'%':'—';
  const capital=row=>row.picks?row.picks.map(p=>+p.round).sort((a,b)=>a-b).map(n=>'R'+n).join(' ')||'none':'outside coverage';
  const labels={contend:'Contender',rebuild:'Rebuilder',flexible:'Transition'};

  function analyticsBodyHtml(a){
    if(!a||a.status!=='ok'){
      return '<p class="text-zinc-400">Roster construction analytics unavailable'+(a?.reason?': '+esc(a.reason):'')+'.</p>';
    }
    const v=a.value,d=a.depth,f=a.flex,av=a.availability,c=a.concentration,ag=a.ageExposure,cap=a.capital,ln=a.lineup;
    const parts=[];
    parts.push('<p>Optimal lineup <strong>'+fmt(ln.meanPointsPpg)+' pts/week</strong> '+
      (a.basis==='weekly-projections'?'across '+a.weeks+' projected weeks':'on static projections')+
      ' (median '+fmt(ln.medianPointsPpg)+', range '+fmt(ln.floorPointsPpg)+'–'+fmt(ln.ceilingPointsPpg)+' per period). '+
      'Single-starter absence cost '+fmt(d.meanStarterLossPpg)+' pts/week on average, worst '+fmt(d.worstStarterLossPpg)+'.</p>');
    parts.push('<p><strong>Lineup usefulness of market value</strong> · starters '+money(v.starterValue)+
      ' · useful cover '+money(v.usefulBenchValue)+' · <span data-non-contributing-value="'+esc(String(v.nonContributingValue))+'">no projected lineup path '+money(v.nonContributingValue)+'</span>'+
      (v.nonContributingSharePct!=null?' ('+pctText(v.nonContributingSharePct)+' of priced player value)':'')+'. '+
      'Priced players '+v.pricedPlayers+', unpriced '+v.unpricedPlayers+'. Market value is not lineup strength and is not a trade quote.</p>');
    parts.push('<p><strong>Lineup availability</strong> · '+pctText(av.fillRatePct)+' of slots filled'+
      (av.weeks?' · '+av.fullLineupPeriods+'/'+av.periods+' full-lineup weeks':'')+
      ' · '+av.reducedAvailabilityStarters+' projected starter'+(av.reducedAvailabilityStarters===1?'':'s')+' with reduced availability'+
      (av.exposedStarterValue>0?' ('+money(av.exposedStarterValue)+' market value)':'')+
      '. '+(av.status==='modeled-weekly'?'Availability uses weekly projection rows; missing weeks stay unknown.':'Weekly availability data is not loaded for this roster.')+'</p>');
    if(f.slots){
      parts.push('<p><strong>Flex opportunity</strong> · '+f.slots+' flex slot'+(f.slots===1?'':'s')+' add '+fmt(f.premiumPpg)+
        ' pts/week over a dedicated-only lineup; mean value of one flex slot '+fmt(f.opportunityCostPpg)+' pts/week. '+
        'Both measures are assignment-invariant; overlapping flex slots are not additive.</p>');
    } else {
      parts.push('<p><strong>Flex opportunity</strong> · this league has no multi-position flex slot.</p>');
    }
    const positions=a.construction.filter(x=>x.playerCount>0).map(x=>
      esc(x.pos)+': '+fmt(x.pointsPpg)+' pts/wk, '+money(x.value)+' value'+(x.absenceLossPpg!=null?' · group absence −'+fmt(x.absenceLossPpg):'')+
      (x.usefulBenchCount?' · '+x.usefulBenchCount+' cover':'')).join('; ');
    parts.push('<p><strong>Positional construction</strong> · '+(positions||'No projected players')+'.</p>');
    parts.push('<p><strong>Concentration and capital</strong> · top-3 player value '+pctText(c.top3SharePct)+
      (c.weightedAge!=null?' · value-weighted age '+c.weightedAge.toFixed(1):'')+
      ' · '+ag.agingStarterCount+' aging starter'+(ag.agingStarterCount===1?'':'s')+
      (ag.agingStarterValue>0?' ('+money(ag.agingStarterValue)+' value)':'')+
      ' · draft capital '+(cap.pickCount==null?'unavailable':cap.pickCount+' pick'+(cap.pickCount===1?'':'s')+(cap.firstRoundCount?' ('+cap.firstRoundCount+' first-round)':''))+
      (cap.pickValue!=null?' worth '+money(cap.pickValue):cap.pricedPickSubtotal!=null?' with priced subtotal '+money(cap.pricedPickSubtotal):'')+'. '+
      (cap.pickSharePct!=null?'Picks are '+pctText(cap.pickSharePct)+' of priced player-plus-pick value.':'')+'</p>');
    const detail=(title,body)=>'<details class="mt-2"><summary class="cursor-pointer text-zinc-300" style="min-height:28px;display:flex;align-items:center;padding:3px 0">'+esc(title)+'</summary><div class="mt-1 space-y-1">'+body+'</div></details>';
    let detailHtml='';
    const noPath=a.players.filter(p=>p.priced&&p.role!=='starter'&&p.role!=='cover');
    if(noPath.length){
      detailHtml+=detail('Market value with no projected lineup path',
        '<p class="text-zinc-400">These priced assets do not start in the modeled lineup or any single-starter absence stress case. They can still have trade value.</p>'+
        '<p>'+noPath.slice(0,8).map(p=>esc(p.name)+' ('+esc(p.pos||'—')+', '+money(p.value)+(p.reserve?' · reserve':p.taxi?' · taxi':'')+')').join(' · ')+(noPath.length>8?' · +'+(noPath.length-8)+' more':'')+'</p>');
    }
    const coverPlayers=a.players.filter(p=>p.role==='cover');
    if(coverPlayers.length){
      detailHtml+=detail('Useful cover (projected to enter on a single-starter absence)',
        '<p>'+coverPlayers.slice(0,8).map(p=>esc(p.name)+' ('+esc(p.pos||'—')+', '+p.coverWeeks+' wk, '+(p.priced?money(p.value):'unpriced')+')').join(' · ')+(coverPlayers.length>8?' · +'+(coverPlayers.length-8)+' more':'')+'</p>');
    }
    const depthRows=Object.entries(d.position).filter(([,x])=>x.periodsWithStarter>0).map(([pos,x])=>
      esc(pos)+': absence loss '+fmt(x.absenceLossPpg)+' pts/wk'+(x.bestReservePpg!=null?' · best reserve '+fmt(x.bestReservePpg)+' PPG':' · no projected reserve')+(x.usefulBenchCount?' · '+x.usefulBenchCount+' cover':''));
    if(depthRows.length)detailHtml+=detail('Replacement depth by position','<p>'+depthRows.join('; ')+'.</p>');
    detailHtml+=detail('Method and limits',
      '<p>'+esc(a.limitations.join(' '))+'</p>'+
      '<p>'+esc('Basis: '+a.basis+'; periods modeled: '+a.periods+(a.weeks?' ('+a.weeks+' weeks)':'')+'.')+'</p>');
    return parts.join('')+detailHtml;
  }

  function analyticsHtml(t,slots,league){
    const a=analyze(t,slots);
    return '<section class="vault-panel" data-roster-analytics="standalone" aria-label="Roster construction analytics">'+
      '<div class="vault-panel-heading"><div><div class="vault-kicker">ROSTER ANALYTICS</div><h2>Lineup strength, depth and market value</h2></div></div>'+
      '<div class="mt-2 text-[13px] text-zinc-300 space-y-1 break-words">'+analyticsBodyHtml(a)+'</div>'+
      (league?.season?'<p class="vault-meta mt-2">League season '+esc(String(league.season))+'.</p>':'')+
      '</section>';
  }

  function decisionEvidence(a,b,grade){
    const signed=v=>Number.isFinite(v)?(v>=.05?'+':'')+(Math.abs(v)<.05?'0.0':fmt(v)):'—';
    const changes=[];
    if(a.points!=null&&b.points!=null){
      const gain=b.points-a.points;
      if(a.worst!=null&&b.worst!=null){
        const cover=a.worst-b.worst;
        changes.push('Net starters '+signed(gain)+' pts/week · worst absence loss reduction '+signed(cover)+'.');
        if(gain>=.05&&cover<=-.05)changes.push('The starting lineup improves but becomes more exposed to an absence.');
        if(gain<=-.05&&cover>=.05)changes.push('Lower absence losses come with a weaker starting lineup.');
      }
      const use=(x,p)=>x.usage.get(p.id);
      const lost=a.t.plist.filter(p=>use(a,p)?.cover&&!use(a,p)?.starts&&!b.t.plist.some(q=>q.id===p.id));
      if(lost.length)changes.push('First replacements leaving · '+lost.map(p=>p.name).join(', ')+'.');
    }
    if(!a.covered||!b.covered)changes.push('Some projections are missing. Scores and cover may be understated.');
    const plan=a.rows.flatMap((r,i)=>{
      const next=b.rows[i];
      const extra=next.exposed.filter(pos=>!r.exposed.includes(pos));
      const filled=r.exposed.filter(pos=>!next.exposed.includes(pos));
      const first=row=>row.picks?.filter(p=>+p.round===1).length;
      const net=first(next)-first(r);
      const notes=[];
      if(extra.length)notes.push('review succession at '+extra.join(', '));
      if(filled.length)notes.push('aging exposure cleared at '+filled.join(', '));
      if(net)notes.push((net>0?'+':'')+net+' first-round pick'+(Math.abs(net)===1?'':'s'));
      return notes.length?[r.season+' · '+notes.join(' · ')]:[];
    });
    const c=grade?.provisional,change=c?.productionChange;
    const rows=[];
    if(grade){
      rows.push('Trade objective · '+(V.MODE_LABEL[grade.mode]||'Unknown'));
      if(change)rows.push('Healthy starters '+signed(change.starters)+' · coverage credit '+signed(.25*change.cover)+' · reserve credit '+signed(change.reserve)+' → '+signed(change.total)+' production units.');
      if(grade.rosterComponents){
        const z=grade.rosterComponents;
        rows.push('Roster index · production '+signed(z.production)+' · talent and role '+signed(z.core)+' · draft '+signed(z.draft)+' → '+signed(grade.rosterCredit)+'.');
      }
      if(grade.pickTrade)rows.push('Timeline weighs delivery and player suitability. Picks add no projected rookie points.');
      else if(grade.timelineYears?.length)rows.push('Timeline uses '+grade.timelineYears.join(', ')+'.');
      else rows.push(grade.noProjectedWindow?'No season clears the competitive threshold.':'Timeline · '+(grade.timelineBasis||'insufficient evidence')+'.');
      if(grade.windowPartial)rows.push('Some competitive years are outside the forecast.');
      if(grade.rosterPartial)rows.push('Roster evidence is partial.');
      rows.push('The grade uses the pre-trade objective and window. Components are rounded separately. Ranks below reflect both changed teams.');
    }
    const group=(heading,items)=>items.length?'<div class="border-t border-white/10 py-2"><strong>'+heading+'</strong>'+items.map(x=>'<p>'+esc(x)+'</p>').join('')+'</div>':'';
    return group('Lineup and insurance',changes)+group('Succession and draft changes',plan)+group('How this affects the grade',rows);
  }

  function compare(before,after,id,slots,year,grade=null){
    const side=teams=>{
      const field=teams.map(t=>snapshot(t,slots)),s=field.find(x=>String(x.t.rosterId)===String(id));
      return {...s,...outlook(s,field,slots,year)};
    };
    const a=side(before),b=side(after);
    const at=before.find(t=>String(t.rosterId)===String(id)),bt=after.find(t=>String(t.rosterId)===String(id));
    a.analysis=at?analyze(at,slots):null;
    b.analysis=bt?analyze(bt,slots):null;
    const line=(label,x,y)=>'<div>'+esc(label)+' · '+esc(x)+' → '+esc(y)+'</div>';
    const price=x=>x.priced.length?Math.round(x.market)+' ('+x.priced.length+'/'+x.t.plist.length+')':'—';
    const pos=(x,k)=>fmt(x.points==null?null:x.positions[k]||0);
    const an=(x,fn)=>x.analysis&&x.analysis.status==='ok'?fn(x.analysis):null;
    const val=(x,key)=>an(x,a=>a.value[key]);
    const flex=(x,key)=>an(x,a=>a.flex&&a.flex[key]);
    const av=(x,key)=>an(x,a=>a.availability[key]);
    const conc=(x,key)=>an(x,a=>a.concentration[key]);
    const ageRisk=x=>an(x,a=>a.ageExposure.agingStarterCount);
    const cap=(x,key)=>an(x,a=>a.capital[key]);
    const capLine=x=>{const k=cap(x,'pickCount');return k==null?'—':k+' pick'+(k===1?'':'s')+(cap(x,'pickValue')!=null?' · '+money(cap(x,'pickValue')):'');};
    return '<div class="text-[13px] space-y-1 mt-3 break-words"><strong>Hold → scenario</strong>'+
      decisionEvidence(a,b,grade)+
      line('Starter points/week',fmt(a.points),fmt(b.points))+
      [...new Set([...Object.keys(a.positions),...Object.keys(b.positions)])].map(k=>line(k,pos(a,k),pos(b,k))).join('')+
      line('Mean loss per absence',fmt(a.loss),fmt(b.loss))+line('Worst loss, weekly average',fmt(a.worst),fmt(b.worst))+
      line('Useful cover market value',money(val(a,'usefulBenchValue')),money(val(b,'usefulBenchValue')))+
      line('Market value with no lineup path',money(val(a,'nonContributingValue')),money(val(b,'nonContributingValue')))+
      line('Flex premium (pts/week)',fmt(flex(a,'premiumPpg')),fmt(flex(b,'premiumPpg')))+
      line('Full-lineup rate',pctText(av(a,'fillRatePct')),pctText(av(b,'fillRatePct')))+
      line('Starters with reduced availability',av(a,'reducedAvailabilityStarters')??'—',av(b,'reducedAvailabilityStarters')??'—')+
      line('Top-3 value concentration',pctText(conc(a,'top3SharePct')),pctText(conc(b,'top3SharePct')))+
      line('Aging starters',ageRisk(a)??'—',ageRisk(b)??'—')+
      line('Draft capital',capLine(a),capLine(b))+
      line('Player market sum (priced)',price(a),price(b))+
      line('Priced pick sum',...[a,b].map(x=>x.t.draftsAvailable!==false&&x.t.picks?.every(p=>p.value>0)?Math.round(sum(x.t.picks.map(p=>p.value))):'—'))+line('Window',a.trend,b.trend)+
      a.rows.map((r,i)=>line(r.season+' lineup rank / picks', (r.rank||'—')+' / '+capital(r),(b.rows[i].rank||'—')+' / '+capital(b.rows[i]))).join('')+
      '<p class="text-zinc-400">Lower losses mean stronger cover. Useful cover value includes priced bench players who would enter the best legal lineup on a single-starter absence. Non-contributing value is priced market value with no projected lineup path in this model; those assets can still have trade value. Flex premium compares the optimal lineup with flex slots to a dedicated-slots-only lineup. Player sums exclude picks and package adjustments. Future ranks use age scenarios on held players only. Missing projections can understate totals. — means unavailable.</p></div>';
  }

  function render(box,t,teams,slots,league){
    const field=teams.map(x=>snapshot(x,slots)),s=field.find(x=>same(x.t,t)),year=+league.season;
    const analysis=analyze(t,slots);
    s.analysis=analysis;
    const plan=strategy(s,field),future=outlook(s,field,slots,year),rows=needs(s,field,slots);
    const chosen=V.planOverride[t.rosterId],mode=chosen||plan.mode;
    const coach=p=>'<a class="underline text-amber-200" href="'+esc(V.linkTo('trade.html')+'&coach=player&coach_for='+encodeURIComponent(t.rosterId)+'&player=p_'+encodeURIComponent(p.id))+'">'+esc(p.name)+'</a>';
    const share=(n,d)=>d>0?Math.round(100*n/d)+'%':'—';
    const top=arr=>arr.slice().sort((a,b)=>b-a).slice(0,3);
    const cover=t.plist.filter(p=>s.usage.get(p.id)?.cover&&!s.usage.get(p.id)?.starts);
    const spare=analysis&&analysis.status==='ok'
      ?analysis.players.filter(p=>p.priced&&p.role!=='starter'&&p.role!=='cover'&&!p.reserve&&!p.taxi&&p.projected&&p.projectedPpg>0&&(!s.weekly||p.starts===0)).sort((a,b)=>b.value-a.value).map(p=>({...p,id:p.id,name:p.name,pos:p.pos,value:p.value}))
      :s.known.filter(p=>!s.usage.has(p.id)&&p.value>0&&p.ppg>0&&!t.reserveIds?.has(p.id)&&!t.taxiIds?.has(p.id)&&
        (!s.weekly||V.weekPpgs(p,V._lineupWeeks).some(x=>x>0))).sort((a,b)=>b.value-a.value);
    const cap=(league.roster_positions||[]).filter(x=>!['IR','TAXI'].includes(x)).length;
    const used=t.plist.filter(p=>!t.reserveIds?.has(p.id)&&!t.taxiIds?.has(p.id)).length;
    const lead=rows.find(r=>r.target?.gain>1e-7);
    const thin=rows.filter(r=>r.target&&r.target.gain<1e-7&&r.target.cover>1e-7);
    const advice={
      contend:'Test '+(lead?lead.pos+' first':'injury cover first')+'. Require a net starter gain after payment and protect first replacements.'+(thin.length?' Depth-only help at '+thin.map(r=>r.pos).join(', ')+'.':''),
      rebuild:'Shop unused veterans for firsts or young starters. Keep developing reserves when a move only buys short-term points.',
      flexible:'Test a position swap'+(lead?' into '+lead.pos:'')+' before spending a first. Preserve injury cover and future choices.'
    };
    box.innerHTML='<div class="space-y-3 text-[13px] mt-3 break-words">'+
      '<p><strong>Planning read · '+(labels[plan.mode]||'Uncertain')+'</strong> · '+esc(plan.reason)+'</p>'+
      '<label>Shared trade objective <select class="bg-black rounded-lg p-2 max-w-full" data-mode><option value="">Auto · '+esc(V.MODE_LABEL[V.teamMode(t)])+'</option>'+
      Object.entries(labels).map(([k,v])=>'<option value="'+k+'" '+(chosen===k?'selected':'')+'>'+v+'</option>').join('')+'</select></label>'+
      '<p>'+esc(advice[mode]||'Check coverage and set an objective before acting.')+' Planning advice uses the selection or the evidence above. Auto keeps the existing calculator policy. Elimination limits current-season credit.</p>'+
      '<p><strong>'+fmt(s.points)+' points/week</strong> · '+(s.weekly?s.weekly+' projection weeks':'static lineup basis')+' · '+s.known.length+' eligible players with projections'+(!s.covered?' · partial coverage':'')+
      '. Removing one starter costs '+fmt(s.loss)+' on average, '+fmt(s.worst)+' for the worst absence each week. Top three supply '+share(sum(top([...s.usage.values()].map(u=>u.points))),s.points)+' of points and the three most valuable hold '+share(sum(top(s.priced.map(p=>p.value))),s.market)+' of priced player value.</p>'+
      '<div class="border-t border-white/10 pt-2" data-roster-analytics="plan"><strong>Roster construction analytics</strong>'+analyticsBodyHtml(analysis)+'</div>'+
      '<h3 class="font-semibold">Upgrade order · open a name in Coach</h3>'+
      '<p class="text-zinc-400">Best priced addition per rival at each position, then the lower median by lineup gain. Counts include all improving priced players. Loss reduction measures single-absence cover. Before trade cost or cuts. Availability to trade is unknown.</p>'+
      (rows.map(({pos,target,median,improvers})=>{
        const group=t.plist.filter(p=>p.pos===pos),ages=group.filter(age).map(p=>p.age).sort((a,b)=>a-b);
        return '<div class="border-t border-white/10 pt-2"><strong>'+esc(pos)+'</strong> · '+fmt(s.positions[pos]||0)+' vs '+fmt(median)+' peer median · '+improvers+' upgrades<br>'+
          (target?coach(target.p)+' · '+esc(target.team.teamName)+' · +'+fmt(target.gain)+' pts/week · loss reduction '+fmt(target.cover)+(target.gain<1e-7&&target.cover!=null&&target.cover<1e-7?' · little benefit':''):'No priced comparison')+
          '<br>Ages '+(ages.join(', ')||'—')+(ages.length<group.length?' · '+(group.length-ages.length)+' unknown':'')+'</div>';
      }).join('')||'<p>Comparable production unavailable.</p>')+
      '<p>Active roster '+used+'/'+cap+' · First replacements without starts · '+esc(cover.map(p=>p.name).join(', ')||'none identified')+'</p>'+
      '<p>Possible trade sources · '+(s.points!=null&&spare.length?spare.slice(0,4).map(p=>esc(p.pos)+' '+coach(p)).join(', '):'none established')+'. No starts or first replacement use in this test. Check development upside and multiple injuries before selling.</p>'+
      '<h3 class="font-semibold">Window · '+future.trend+'</h3>'+
      future.rows.map(r=>'<div>'+r.season+' · '+(r.rank?'#'+r.rank+' of '+field.length:'rank unavailable')+' · '+esc(capital(r))+'<br>Current starters at aging threshold · '+esc(Object.entries(r.risk).map(([p,n])=>p+' × '+n).join(', ')||'none identified')+(r.exposed.length?'<br>Review succession · '+esc(r.exposed.join(', ')):'')+'</div>').join('')+
      '<p class="text-zinc-400">Opening or declining means crossing the top '+esc(t.playoffTeams||'—')+' lineup cutoff in both final years. Stable stays on the same side. Other paths are uncertain. Future years reoptimize current players with calculator age factors, without future rookies or injury predictions. Age flags use Vault position thresholds. Review succession when no younger reserve with positive projections stays below the threshold. Unknown ages are excluded. Rounds reflect modeled inventory.</p>'+
      '<label>Compare releasing <select data-cut class="bg-black rounded-lg p-2 max-w-full"><option value="">Choose a player</option>'+
      t.plist.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name)+'</option>').join('')+'</select></label><div data-result></div></div>';
    box.querySelector('[data-mode]').onchange=e=>{
      if(e.target.value)V.planOverride[t.rosterId]=e.target.value;
      else delete V.planOverride[t.rosterId];
      try{localStorage.setItem('vault_timeline_'+V.getLeagueId(),JSON.stringify(V.planOverride));}catch{}
      if(typeof renderSingle==='function'){renderSingle(t);document.querySelector('#construction').open=true;}
      else render(box,t,teams,slots,league);
    };
    box.querySelector('[data-cut]').onchange=e=>{
      const id=e.target.value;
      box.querySelector('[data-result]').innerHTML=id?compare(teams,teams.map(x=>same(x,t)?{...t,plist:t.plist.filter(p=>String(p.id)!==id)}:x),t.rosterId,slots,year):'';
    };
  }
  return {snapshot,analyze,analyticsHtml,analyticsBodyHtml,lineTotal,needs,strategy,outlook,compare,render};
});
