// Usage: node scripts/test-tps-source-inputs.cjs <compiled tps-source-inputs.js>
const assert=require('node:assert/strict');
const {readTripHours,readNetCrewDuration,readFinancialTotals,validPolicy,resolveEstimate,resolveNoMaterials}=require(require('node:path').resolve(process.argv[2]));
const base={status:'complete',submittedHoursAuthoritative:true,closeoutHours:2.5,actualMinutes:150,billableHours:3,crewConfirmed:{primaryTechUid:'p',helperUid:'h'},crewHoursByUid:{p:2.5,h:1},noMaterialsUsed:true,materials:[]};
let count=0;function test(name,fn){fn();console.log('PASS',name);count++;}
test('confirmed primary, partial helper, no billable minimum',()=>{const r=readTripHours([base]);assert.equal(r.actualPrimaryHours,2.5);assert.equal(r.actualCrewHours,3.5);assert.equal(r.noMaterialsEvidence,true);});
test('removed helper retained through timer',()=>{const r=readTripHours([{...base,crewConfirmed:{primaryTechUid:'p'},workerTimers:{h:{removedByUid:'p'}}}]);assert.equal(r.actualCrewHours,3.5);});
test('missing helper hour blocks employee-hour metric only',()=>{const r=readTripHours([{...base,crewHoursByUid:{p:2.5}}]);assert.equal(r.actualCrewHours,null);assert.equal(r.actualPrimaryHours,2.5);});
test('extra unknown crew hour blocks score',()=>assert.equal(readTripHours([{...base,crewHoursByUid:{p:2.5,h:1,x:3}}]).actualCrewHours,null));
test('unapproved timer cannot substitute',()=>assert.equal(readTripHours([{...base,submittedHoursAuthoritative:false}]).actualPrimaryHours,null));
test('inconsistent primary closeout blocks score',()=>assert.equal(readTripHours([{...base,closeoutHours:2}]).actualPrimaryHours,null));
test('open trip blocks hours',()=>assert.equal(readTripHours([base,{status:'planned'}]).actualCrewHours,null));
test('cancelled trip excluded',()=>assert.equal(readTripHours([base,{status:'cancelled'}]).actualCrewHours,3.5));
test('missing trips not zero',()=>assert.equal(readTripHours([]).actualCrewHours,null));
test('material notes block zero material evidence',()=>assert.equal(readTripHours([{...base,manualMaterialsNotes:'coupling'}]).noMaterialsEvidence,false));
test('signed allocation quantities and cents',()=>assert.deepEqual(readFinancialTotals({laborMicros:10000000,laborCents:150000,materialCents:10000,revenueCents:159999}),{netBilledLaborHours:10,netBilledLaborRevenue:1500,billedMaterialRevenue:100,revenueExcludingTax:1599.99}));
test('missing allocation not zero',()=>assert.equal(readFinancialTotals(null).revenueExcludingTax,null));
test('policy requires both callback weights',()=>{assert.equal(validPolicy({callbackPenalty:2,callbackReworkPenalty:10}),true);assert.equal(validPolicy({callbackPenalty:2}),false);assert.equal(validPolicy({callbackPenalty:2,callbackReworkPenalty:21}),false);});
test('non-default estimate automatically accepted; default or missing flagged',()=>{assert.equal(resolveEstimate(180,null),true);assert.equal(resolveEstimate(240,null),false);assert.equal(resolveEstimate(60,null),false);assert.equal(resolveEstimate(null,null),false);assert.equal(resolveEstimate(240,true),true);assert.equal(resolveEstimate(180,false),false);});
test('no materials automatic only with verified zero invoice and closeout evidence',()=>{assert.equal(resolveNoMaterials(true,null,0,true,null),true);assert.equal(resolveNoMaterials(true,0,0,true,null),true);assert.equal(resolveNoMaterials(false,0,0,true,null),false);assert.equal(resolveNoMaterials(true,0,1,true,null),false);assert.equal(resolveNoMaterials(true,0,0,false,null),false);assert.equal(resolveNoMaterials(true,0,0,true,false),false);assert.equal(resolveNoMaterials(true,1,0,true,null),false);});
test('raw net timer not closeout, billed or employee hours',()=>assert.equal(readNetCrewDuration([{...base,timerElapsedMinutes:28,closeoutHours:.5,actualMinutes:30,billableHours:1}]),28/60));
test('multiple completed trips sum once each; cancelled and inactive ignored',()=>assert.equal(readNetCrewDuration([{...base,timerElapsedMinutes:30},{...base,timerElapsedMinutes:90},{status:'cancelled'},{active:false,status:'planned'}]),2));
test('missing, zero or open timers block duration; no rounded fallback',()=>{for(const x of [undefined,0,-5,NaN,Infinity])assert.equal(readNetCrewDuration([{...base,timerElapsedMinutes:x}]),null);assert.equal(readNetCrewDuration([{...base,timerElapsedMinutes:60},{status:'planned'}]),null);assert.equal(readNetCrewDuration([]),null);});
console.log(`${count} source input tests passed.`);
