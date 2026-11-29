'use strict';
const assert=require('node:assert/strict');
const {calibrate}=require('../research/calibrate-pnd');
const rows=[];for(let i=0;i<3000;i++){const k=i%13-6,n=i%11-5,d=i%4;for(const [date,outcomeDate] of [['2024-01-01','2024-12-01'],['2025-01-01','2025-12-01']])rows.push({tradeId:'t'+i+date,side:'A',leagueFamily:'f'+i,objective:'weeklyProduction',date,outcomeDate,price:k,need:n,duration:d,outcome:0.4*k+2*n*d,provenance:'strict-pnd-v1',featuresAsOf:date,durationProvenance:'validated-asof'});}
const r=calibrate(rows),m=r.objectives.weeklyProduction.models;
assert.ok(m&&m.duration.test.mae<m.priceOnly.test.mae);
const changed=calibrate(rows.map(x=>x.date.startsWith('2025')?{...x,outcome:x.outcome+100}:x));
assert.deepEqual(m.duration.coefficients,changed.objectives.weeklyProduction.models.duration.coefficients);
assert.equal(calibrate([{...rows[0],duration:null}]).coverage.missingDuration,1);
assert.equal(calibrate([{...rows[0],durationProvenance:'realized'}]).coverage.unverified,1);
assert.equal(calibrate([rows[0],rows[0]]).coverage.duplicate,1);
console.log('PASS candidate fit, outcome-specific holdout, provenance and missing-duration fixtures');
