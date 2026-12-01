// Usage: node scripts/test-tps-source-inputs.cjs <compiled tps-source-inputs.js>
const assert=require('node:assert/strict');
const {readTripHours,readFinancialTotals,validPolicy}=require(require('node:path').resolve(process.argv[2]));
const base={status:'complete',submittedHoursAuthoritative:true,closeoutHours:2.5,actualMinutes:150,billableHours:3,crewConfirmed:{primaryTechUid:'p',helperUid:'h'},crewHoursByUid:{p:2.5,h:1},noMaterialsUsed:true,materials:[]};
let count=0;function test(name,fn){fn();console.log('PASS',name);count++;}
test('confirmed primary, partial helper, no billable minimum',()=>{const r=readTripHours([base]);assert.equal(r.actualPrimaryHours,2.5);assert.equal(r.actualCrewHours,3.5);assert.equal(r.noMaterialsEvidence,true);});
test('removed helper retained through timer',()=>{const r=readTripHours([{...base,crewConfirmed:{primaryTechUid:'p'},workerTimers:{h:{removedByUid:'p'}}}]);assert.equal(r.actualCrewHours,3.5);});
test('missing crew hour blocks score',()=>assert.equal(readTripHours([{...base,crewHoursByUid:{p:2.5}}]).actualCrewHours,null));
test('extra unknown crew hour blocks score',()=>assert.equal(readTripHours([{...base,crewHoursByUid:{p:2.5,h:1,x:3}}]).actualCrewHours,null));
test('unapproved timer cannot substitute',()=>assert.equal(readTripHours([{...base,submittedHoursAuthoritative:false}]).actualPrimaryHours,null));
test('inconsistent primary closeout blocks score',()=>assert.equal(readTripHours([{...base,closeoutHours:2}]).actualPrimaryHours,null));
test('open trip blocks hours',()=>assert.equal(readTripHours([base,{status:'planned'}]).actualCrewHours,null));
test('cancelled trip excluded',()=>assert.equal(readTripHours([base,{status:'cancelled'}]).actualCrewHours,3.5));
test('missing trips not zero',()=>assert.equal(readTripHours([]).actualCrewHours,null));
test('material notes block zero material evidence',()=>assert.equal(readTripHours([{...base,manualMaterialsNotes:'coupling'}]).noMaterialsEvidence,false));
test('signed allocation quantities and cents',()=>assert.deepEqual(readFinancialTotals({laborMicros:10000000,laborCents:150000,materialCents:10000,revenueCents:159999}),{netBilledLaborHours:10,netBilledLaborRevenue:1500,billedMaterialRevenue:100,revenueExcludingTax:1599.99}));
test('missing allocation not zero',()=>assert.equal(readFinancialTotals(null).revenueExcludingTax,null));
test('policy requires both valid fields',()=>{assert.equal(validPolicy({revenuePerCrewHourTarget:150,callbackPenalty:5}),true);assert.equal(validPolicy({revenuePerCrewHourTarget:150,callbackPenalty:null}),false);assert.equal(validPolicy({revenuePerCrewHourTarget:0,callbackPenalty:5}),false);assert.equal(validPolicy({revenuePerCrewHourTarget:150,callbackPenalty:21}),false);});
console.log(`${count} source input tests passed.`);
