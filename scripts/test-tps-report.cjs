// Usage: node scripts/test-tps-report.cjs <compiled tps-report.js>
const assert=require('node:assert/strict'),path=require('node:path');
const p=path.resolve(process.argv[2]);
const {summarize,byLead,finalScore,dateBounds}=require(p),{calculateTPS}=require(path.join(path.dirname(p),'tps-score.js'));
const policy={callbackPenalty:8};
const base={eligibility:'billable',expectedHours:3,estimateConfirmed:true,actualPrimaryHours:2.5,actualCrewHours:5,billingStatus:'verified',netBilledLaborHours:3,netBilledLaborRevenue:450,expectedMaterialSell:100,billedMaterialRevenue:100,noMaterialsConfirmed:false,revenueExcludingTax:550,callbacks:[]};
function row(id,over={},r={}){const input={...base,...over};return {ticketId:id,ticketCode:id,firstInvoicedAt:'2026-12-01T12:00:00.000Z',issue:'',primaryLeads:[{uid:'a',name:'A'}],input,result:calculateTPS(input,policy),policyVersion:'p',snapshot:'unsaved',error:null,calculatedAt:null,invoiceSyncedAt:null,...r};}
let count=0;function test(n,f){f();count++;console.log('PASS',n);}
test('average includes complete scores only',()=>{const a=row('a'),b=row('b',{estimateConfirmed:false}),c=row('c',{eligibility:'no_charge'});const s=summarize([a,b,c],'p');assert.equal(s.scored,1);assert.equal(s.average,a.result.score);assert.equal(s.provisional,1);assert.equal(s.excluded,1);});
test('weighted labor realization uses signed net hours',()=>{const s=summarize([row('a'),row('b',{actualPrimaryHours:14,actualCrewHours:14,netBilledLaborHours:10})],'p');assert.equal(s.laborRealization,13/16.5);});
test('weighted crew revenue matches numerator and denominator',()=>{const s=summarize([row('a'),row('b',{actualCrewHours:10,revenueExcludingTax:1000}),row('c',{actualCrewHours:null,revenueExcludingTax:9000})],'p');assert.equal(s.revenuePerCrewHour,1550/15);assert.equal(s.revenueCount,2);});
test('weighted materials uses positive expectations only',()=>{const s=summarize([row('a'),row('b',{expectedMaterialSell:400,billedMaterialRevenue:300}),row('c',{expectedMaterialSell:0,billedMaterialRevenue:0,noMaterialsConfirmed:true})],'p');assert.equal(s.materialRecovery,400/500);assert.equal(s.matCount,2);});
test('unallocated shared invoice excluded from financial totals',()=>{const s=summarize([row('a',{billingStatus:'allocation_pending'})],'p');assert.equal(s.revenuePerCrewHour,null);assert.equal(s.laborRealization,null);assert.equal(s.materialRecovery,null);});
test('stale snapshot can have freshly recalculated final result',()=>{const r=row('a',{}, {snapshot:'stale'});assert.equal(finalScore(r,'p'),r.result.score);assert.equal(summarize([r],'p').stale,1);});
test('prior policy scores excluded',()=>{const r=row('a',{}, {policyVersion:'old'});assert.equal(finalScore(r,'p'),null);assert.equal(summarize([r],'p').revenueCount,0);});
test('no approved policy prevents numeric final rank',()=>{assert.equal(finalScore(row('a',{}, {policyVersion:null}),null),null);});
test('no approved policy can still display verified financial metrics',()=>{assert.equal(summarize([row('a',{}, {policyVersion:null})],null).revenuePerCrewHour,110);});
test('no charge and request errors do not enter financial ratios',()=>{const s=summarize([row('a',{eligibility:'no_charge'}),row('b',{}, {error:'blocked'})],'p');assert.equal(s.revenueCount,0);assert.equal(s.errors,1);});
test('multiple leads counted once in separate group',()=>{const rows=[row('a'),row('b',{}, {primaryLeads:[{uid:'a',name:'A'},{uid:'b',name:'B'}]}),row('c',{}, {primaryLeads:[]})];const groups=byLead(rows,'p');assert.equal(groups.reduce((s,g)=>s+g.count,0),3);assert.equal(groups.find(g=>g.key==='multiple').count,1);assert.equal(groups.find(g=>g.key==='unknown').count,1);});
test('callback known and pending are separate',()=>{const s=summarize([row('a',{callbacks:[{id:'1',decision:'original_work'},{id:'2',decision:'unsure'}]}),row('b',{callbacks:null})],'p');assert.equal(s.callbacks,1);assert.equal(s.callbackPending,1);assert.equal(s.callbackKnown,1);});
test('Central winter date range',()=>assert.deepEqual(dateBounds('2026-12-01','2026-12-01'),{start:'2026-12-01T06:00:00.000Z',end:'2026-12-02T06:00:00.000Z'}));
test('Central spring DST transition',()=>assert.deepEqual(dateBounds('2026-03-08','2026-03-08'),{start:'2026-03-08T06:00:00.000Z',end:'2026-03-09T05:00:00.000Z'}));
test('Central fall DST transition',()=>assert.deepEqual(dateBounds('2026-11-01','2026-11-01'),{start:'2026-11-01T05:00:00.000Z',end:'2026-11-02T06:00:00.000Z'}));
test('reject invalid, reversed and overlong dates',()=>{assert.throws(()=>dateBounds('2026-02-30','2026-03-01'));assert.throws(()=>dateBounds('2026-12-02','2026-12-01'));assert.throws(()=>dateBounds('2025-01-01','2026-12-01'));});
test('unrecovered hours never offset by another ticket rounded up',()=>{const s=summarize([row('a'),row('b',{actualPrimaryHours:14,actualCrewHours:14,netBilledLaborHours:10})],'p');assert.equal(s.unrecoveredHours,4);});
console.log(`${count} report tests passed.`);
