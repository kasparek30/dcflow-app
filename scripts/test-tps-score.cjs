// Usage: node scripts/test-tps-score.cjs <compiled tps-score.js path>
const assert = require('node:assert/strict');
const path = require('node:path');
const { calculateTPS } = require(path.resolve(process.argv[2] || 'tps-score-test-output/tps-score.js'));
const base = { eligibility:'billable',expectedHours:3,estimateConfirmed:true,actualPrimaryHours:2.5,actualCrewHours:2.5,billingStatus:'verified',netBilledLaborHours:3,netBilledLaborRevenue:450,expectedMaterialSell:100,billedMaterialRevenue:100,noMaterialsConfirmed:false,revenueExcludingTax:550,callbacks:[] };
// Illustrative targets ONLY, not management-approved defaults.
const policy = { callbackPenalty:8 };
const calc = (over={}, p=policy) => calculateTPS({...base,...over},p);
const component = (r,k) => r.parts.find(p=>p.key===k).points;
const cases = [];
function test(name, f) { f(); cases.push(name); console.log('PASS',name); }
test('2.5 actual, 3 billed: 120% labor realization, capped at 30; total 100',()=>{const r=calc();assert.equal(r.metrics.laborRealization,1.2);assert.equal(component(r,'labor'),30);assert.equal(r.score,100);});
test('14 actual, 10 net billed: credit reduces labor points',()=>{const r=calc({expectedHours:14,actualPrimaryHours:14,actualCrewHours:14,netBilledLaborHours:10,netBilledLaborRevenue:1500,revenueExcludingTax:1600});assert.equal(component(r,'labor'),21.43);assert.equal(component(r,'time'),25);});
test('helpers affect crew revenue, not labor realization',()=>{const r=calc({actualCrewHours:5});assert.equal(component(r,'labor'),30);assert.equal(r.metrics.revenuePerCrewHour,110);assert.equal(r.score,100);assert.equal(r.parts.length,4);});
test('unconfirmed estimate prevents complete score',()=>{const r=calc({estimateConfirmed:false});assert.equal(r.status,'provisional');assert.equal(r.score,null);assert.equal(component(r,'time'),null);});
test('missing allocation blocks financial components',()=>{const r=calc({billingStatus:'allocation_pending'});for(const k of ['labor','materials'])assert.equal(component(r,k),null);assert.equal(r.score,null);});
test('unmapped lines block financial components',()=>{assert.equal(calc({billingStatus:'classification_pending'}).score,null);});
test('no-charge recovery excluded',()=>{assert.equal(calc({eligibility:'no_charge'}).status,'excluded');assert.equal(calc({eligibility:'no_charge'}).score,null);});
test('not-ready ticket pending',()=>{assert.equal(calc({eligibility:'not_ready'}).status,'pending');});
test('no material job only full points when confirmed',()=>{assert.equal(component(calc({expectedMaterialSell:0,billedMaterialRevenue:0,noMaterialsConfirmed:true}),'materials'),25);assert.equal(component(calc({expectedMaterialSell:0,billedMaterialRevenue:0}),'materials'),null);});
test('material recovery capped and negative credits floored',()=>{assert.equal(component(calc({billedMaterialRevenue:105}),'materials'),25);assert.equal(component(calc({billedMaterialRevenue:-5}),'materials'),0);});
test('missing costs not inferred as zero expected sell',()=>{assert.equal(component(calc({expectedMaterialSell:null}),'materials'),null);});
test('one attributable callback gives 12 quality points, others do not penalize',()=>{const r=calc({callbacks:[{id:'a',decision:'original_work'},{id:'b',decision:'product_defect'},{id:'c',decision:'unrelated'}]});assert.equal(component(r,'quality'),12);assert.equal(r.score,92);});
test('multiple confirmed callbacks quality floors at zero',()=>{const r=calc({callbacks:['a','b','c'].map(id=>({id,decision:'original_work'}))});assert.equal(component(r,'quality'),0);});
test('unreviewed callback blocks final score',()=>{const r=calc({callbacks:[{id:'a',decision:'unsure'}]});assert.equal(component(r,'quality'),null);assert.equal(r.score,null);});
test('missing or duplicate callback records block quality',()=>{assert.equal(component(calc({callbacks:null}),'quality'),null);assert.equal(component(calc({callbacks:[{id:'a',decision:'original_work'},{id:'a',decision:'original_work'}]}),'quality'),null);});
test('no revenue target required; missing crew revenue does not block TPS',()=>{assert.equal(calc({revenueExcludingTax:null}).score,100);});
test('unset penalty blocks attributed callbacks',()=>{assert.equal(component(calc({callbacks:[{id:'a',decision:'original_work'}]}, {...policy,callbackPenalty:null}),'quality'),null);});
test('invalid penalty cannot poison zero-callback result',()=>{assert.equal(calc({}, {...policy,callbackPenalty:NaN}).score,100);});
test('inconsistent primary/crew hours block time and labor',()=>{const r=calc({actualCrewHours:1});for(const k of ['time','labor'])assert.equal(component(r,k),null);});
test('zero worked hours block score; invalid informational revenue does not',()=>{assert.equal(calc({actualPrimaryHours:0,actualCrewHours:0}).score,null);assert.equal(calc({revenueExcludingTax:Infinity}).score,100);});
test('negative labor hours floor points at zero; revenue metric retains signed value',()=>{const r=calc({netBilledLaborHours:-1,netBilledLaborRevenue:-150,revenueExcludingTax:-20});assert.equal(component(r,'labor'),0);assert.equal(r.metrics.revenuePerCrewHour,-8);});
test('time overrun 3 expected, 6 actual = 12.5 points',()=>{assert.equal(component(calc({actualPrimaryHours:6,actualCrewHours:6}),'time'),12.5);});
test('all complete scores bounded and sum rounded components',()=>{for(let i=1;i<=100;i++){const r=calc({actualPrimaryHours:i/10,actualCrewHours:i/5,netBilledLaborHours:i/20,billedMaterialRevenue:i-50});assert.ok(r.score>=0&&r.score<=100);assert.equal(r.score,Math.round(r.parts.reduce((s,p)=>s+p.points,0)*100)/100);}});
test('missing additional crew hours do not prevent an otherwise complete score',()=>{const r=calc({actualCrewHours:null});assert.equal(r.score,100);assert.equal(r.metrics.revenuePerCrewHour,null);});
console.log(`${cases.length} TPS tests passed.`);
