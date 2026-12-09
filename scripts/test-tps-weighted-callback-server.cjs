// Run from repo root. Uses TypeScript and in-memory Firestore fakes, no credentials.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const root=path.resolve(__dirname,'..');
function load(file,deps){const filename=path.join(root,file);const {outputText}=ts.transpileModule(fs.readFileSync(filename,'utf8'),{fileName:filename,compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS}});const m={exports:{}};new Function('require','module','exports',outputText)(id=>{if(!(id in deps))throw Error('Unexpected dependency '+id);return deps[id];},m,m.exports);return m.exports;}
const score=load('src/lib/tps-score.ts',{}),inputs=load('src/lib/tps-source-inputs.ts',{}),bulk=load('src/lib/tps-bulk-refresh.ts',{}),allocation=load('src/lib/tps-invoice-allocation.ts',{});let realmId=null;
const clean=x=>typeof x==='string'?x.trim():'';const validId=x=>typeof x==='string'&&/^[\w-]+$/.test(x);const finite=x=>typeof x==='number'&&Number.isFinite(x)?x:null;
const hash=x=>require('node:crypto').createHash('sha256').update(JSON.stringify(x)).digest('hex');
const {handleTPS}=load('app/api/qbo/invoices/_tps-server.ts',{'./_billing-shared':{clean,validId,finite,hash,RouteError:class extends Error{constructor(status,message){super(message);this.status=status;} }},'./_allocation-server':{allocationRows:invoice=>invoice.rows},'../../../../src/lib/tps-invoice-allocation':allocation,'../../../../src/lib/tps-bulk-refresh':bulk,'../../../../src/lib/tps-score':score,'../../../../src/lib/tps-source-inputs':inputs,'../../../../src/lib/tps-equipment':{parseEquipmentIds:v=>Array.isArray(v)?v:null,reviewEquipment:()=>({pending:false,unknown:[]})},'../../../../src/lib/tps-callbacks':{CALLBACK_DECISIONS:{original_work:1,product_defect:1,unrelated:1,unsure:1}},'../_lib':{getQboCookieValues:async()=>({realmId})}});
const actor={uid:'manager',role:'manager',name:'Manager'};
const data=new Map(),revs=new Map();let seq=0;
function put(p,v){data.set(p,v);revs.set(p,++seq);}
const ref=p=>({path:p,id:p.split('/').at(-1),collection:n=>collection(p+'/'+n)});
const snap=p=>({id:p.split('/').at(-1),ref:ref(p),exists:data.has(p),data:()=>data.get(p),updateTime:data.has(p)?{seconds:revs.get(p),nanoseconds:0}:null});
function collection(p){return {doc:id=>ref(p+'/'+(id??('new'+(++seq)))),where:(field,op,value)=>({limit:n=>({query:p,field,value,limit:n})})};}
const db={collection,runTransaction:async f=>f({set:(r,v)=>put(r.path,v),create:(r,v)=>{assert.ok(!data.has(r.path));put(r.path,v);},get:async r=>{if(r.path)return snap(r.path);const docs=[...data.keys()].filter(p=>p.startsWith(r.query+'/')&&p.split('/').length===r.query.split('/').length+1&&r.field.split('.').reduce((v,k)=>v?.[k],data.get(p))===r.value).slice(0,r.limit).map(snap);return {docs,size:docs.length};}})};
const closed={active:true,status:'invoiced',billing:{status:'invoiced'},customerId:'customer'};
const trip=(id,minutes,employeeHours)=>({status:'complete',link:{serviceTicketId:id},timerElapsedMinutes:minutes,submittedHoursAuthoritative:true,closeoutHours:employeeHours,crewConfirmed:{primaryTechUid:'p',helperUid:'h'},crewHoursByUid:{p:employeeHours,h:employeeHours},noMaterialsUsed:true});
put('users/manager',{active:true,role:'manager'});put('tpsSettings/current',{engineVersion:score.TPS_ENGINE_VERSION,policy:{callbackPenalty:2,callbackReworkPenalty:10},policyVersion:'policy'});
put('serviceTickets/orig',{...closed,estimatedDurationMinutes:480});put('ticketBillingRecords/orig',{ticketId:'orig',customerId:'customer',method:'qbo_created'});put('trips/original',trip('orig',480,8));
function callback(id,minutes,decision){put('serviceTickets/'+id,{...closed,manualCloseout:{method:'no_charge',reason:'callback',originalTicketId:'orig'}});put('ticketBillingRecords/'+id,{ticketId:id,customerId:'customer',method:'no_charge',invoiceRecordId:null,actualRevenue:0,noChargeReason:'callback',originalTicketId:'orig'});put('callbackReviews/'+id,{callbackTicketId:id,originalTicketId:'orig',customerId:'customer',decision});put('trips/'+id,trip(id,minutes,1));}
callback('cb1',60,'original_work');callback('defect',600,'product_defect');
const view=async()=> (await handleTPS(db,actor,{action:'ticket_view',ticketId:'orig'})).view;
(async()=>{const a=await view();assert.equal(a.result.metrics.qualityPenalty,3.25);assert.equal(a.input.actualCrewDurationHours,8);assert.equal(a.input.actualCrewHours,16);assert.equal(a.result.metrics.reworkHours,1);assert.ok(a.input.callbacks.some(c=>c.id==='defect'&&c.crewDurationHours===null));console.log('PASS confirmed callbacks use raw linked trip timer, exclude product defect');
put('tpsScores/orig',{sourceRevision:a.revision,snapshotId:'old'});put('trips/cb1',trip('cb1',120,2));const b=await view();assert.equal(b.result.metrics.qualityPenalty,4.5);assert.equal(b.previousSnapshot.stale,true);assert.notEqual(a.revision,b.revision);console.log('PASS callback timer change invalidates prior snapshot');
callback('cb2',60,'unsure');const c=await view();assert.equal(c.result.parts.find(p=>p.key==='quality').points,null);console.log('PASS unresolved callback prevents final quality');
put('callbackReviews/cb2',{callbackTicketId:'cb2',originalTicketId:'orig',customerId:'customer',decision:'original_work'});put('trips/cb2',trip('cb2',undefined,1));const d=await view();assert.equal(d.result.metrics.reworkHours,null);assert.equal(d.result.parts.find(p=>p.key==='quality').points,null);console.log('PASS missing timer cannot award a complete score');
console.log('4 weighted callback server mock checks passed.');
const admin={uid:'admin',role:'admin',name:'Admin'};put('users/admin',{active:true,role:'admin'});
const adminView=async()=> (await handleTPS(db,admin,{action:'ticket_view',ticketId:'orig'})).view;
const before=await adminView();assert.equal(before.canEditMaterialCost,true);assert.equal(before.input.companyMaterialCost,null);
const save=(actor,body)=>handleTPS(db,actor,{action:'save_material_cost',ticketId:'orig',revision:before.revision,...body});
await assert.rejects(()=>save(actor,{costCents:5000}),e=>e.status===403);
await assert.rejects(()=>save({...admin,role:'admin',uid:'manager'},{costCents:5000}),e=>e.status===403);
console.log('PASS only current admins may write material cost');
for(const bad of [null,-1,1.5,'5000',Infinity])await assert.rejects(()=>save(admin,{costCents:bad}),e=>e.status===400);
await assert.rejects(()=>save(admin,{costCents:0}),e=>e.status===400);console.log('PASS invalid and unconfirmed zero costs rejected');
await save(admin,{costCents:5000});const after=await adminView();assert.equal(after.input.companyMaterialCost,50);assert.equal(after.materialCostRecord.updatedByName,'Admin');assert.notEqual(after.revision,before.revision);assert.equal([...data.keys()].filter(k=>k.startsWith('tpsMaterialCosts/orig/history/')).length,1);assert.equal(data.get('serviceTickets/orig').status,'invoiced');console.log('PASS private audited cost record changes scoring revision without modifying service ticket');
await assert.rejects(()=>save(admin,{costCents:100}),e=>e.status===409);console.log('PASS outdated revision cannot overwrite cost');
await handleTPS(db,admin,{action:'save_material_cost',ticketId:'orig',revision:after.revision,costCents:0,confirmZero:true});assert.equal((await adminView()).input.companyMaterialCost,0);assert.equal([...data.keys()].filter(k=>k.startsWith('tpsMaterialCosts/orig/history/')).length,2);console.log('PASS explicit zero and cost correction preserved in history');
console.log('5 material cost server mock checks passed.');
// Real scoring engine and allocation, with only QBO/Firestore I/O mocked.
realmId='realm';const ticket='migration', invoiceId='invoice', key=hash([realmId,invoiceId]);
put('serviceTickets/'+ticket,{...closed,billing:{status:'invoiced',qboInvoiceId:invoiceId},estimatedDurationMinutes:120});
put('ticketBillingRecords/'+ticket,{ticketId:ticket,customerId:'customer',method:'qbo_created',invoiceRecordId:key});
put('customers/customer',{qboCustomerId:'qcustomer'});
put('qboInvoiceRecords/'+key,{realmId,invoiceId,linkedTicketIds:[ticket],allocationStatus:'single_ticket',currentSnapshot:{invoiceId,customerId:'qcustomer',lines:[],rows:[{id:'labor',label:'Labor',kind:'labor',cents:30000,laborMicros:2000000},{id:'materials',label:'Materials',kind:'materials',cents:7000,laborMicros:0}]}});
put('trips/migration',trip(ticket,120,2));put('tpsMaterialCosts/'+ticket,{ticketId:ticket,customerId:'customer',costCents:5000});
const old={ticketId:ticket,customerId:'customer',snapshotId:'old',sourceRevision:'6.3-old',engineVersion:'6.3',result:{status:'scored',score:91}};
put('tpsScores/'+ticket,old);put('tpsScores/'+ticket+'/history/old',old);
const refresh=(who=actor,policyVersion='policy')=>handleTPS(db,who,{action:'refresh_saved_score',ticketId:ticket,policyVersion});
const sourceBefore=JSON.stringify([...data].filter(([p])=>!p.startsWith('tpsScores/')));
const result=await refresh();assert.equal(result.bulkStatus,'updated');assert.equal(data.get('tpsScores/'+ticket).result.score,100);assert.equal(data.get('tpsScores/'+ticket).calculationSource,'bulk_refresh');assert.deepEqual(data.get('tpsScores/'+ticket+'/history/old'),old);assert.equal(JSON.stringify([...data].filter(([p])=>!p.startsWith('tpsScores/'))),sourceBefore);console.log('PASS bulk refresh restores score and preserves old history and source records');
const historyCount=()=>[...data.keys()].filter(k=>k.startsWith('tpsScores/'+ticket+'/history/')).length;
assert.equal(historyCount(),2);assert.equal((await refresh()).bulkStatus,'current');assert.equal(historyCount(),2);console.log('PASS rerun does not duplicate history');
await assert.rejects(()=>refresh(actor,'different-policy'),e=>e.status===409);await assert.rejects(()=>refresh({...actor,role:'dispatcher'}),e=>e.status===403);assert.equal(historyCount(),2);console.log('PASS policy changes and unauthorized roles cannot refresh');
const saved=data.get('tpsScores/'+ticket);put('tpsMaterialCosts/'+ticket,{ticketId:ticket,customerId:'customer',costCents:null});assert.equal((await refresh()).bulkStatus,'review');assert.deepEqual(data.get('tpsScores/'+ticket),saved);assert.equal(historyCount(),2);console.log('PASS incomplete recalculation does not overwrite prior score');
// A compatible approved policy survives engine maintenance; report refresh uses the same verified snapshot writer.
put('tpsMaterialCosts/'+ticket,{ticketId:ticket,customerId:'customer',costCents:5000});
put('tpsScores/'+ticket,{...old,policyVersion:'old-policy'});
const automaticView=await handleTPS(db,actor,{action:'ticket_view',ticketId:ticket,autoRefreshSaved:true,policyVersion:'policy'});
assert.equal(automaticView.view.previousSnapshot.stale,false);assert.equal(automaticView.view.result.score,100);assert.equal(data.get('tpsScores/'+ticket).calculationSource,'automatic_report_refresh');
const afterAuto=historyCount();await handleTPS(db,actor,{action:'ticket_view',ticketId:ticket,autoRefreshSaved:true,policyVersion:'policy'});assert.equal(historyCount(),afterAuto);
await assert.rejects(()=>handleTPS(db,actor,{action:'ticket_view',ticketId:ticket,autoRefreshSaved:true,policyVersion:'wrong'}),e=>e.status===409);
console.log('PASS automatic report migration is complete, idempotent and policy-checked');
put('tpsScores/'+ticket,{...old,policyVersion:'old-policy'});
const {refreshSavedTPSFromScheduler}=load('app/api/qbo/invoices/_tps-server.ts',{'./_billing-shared':{clean,validId,finite,hash,RouteError:class extends Error{constructor(status,message){super(message);this.status=status;}}},'./_allocation-server':{allocationRows:invoice=>invoice.rows},'../../../../src/lib/tps-invoice-allocation':allocation,'../../../../src/lib/tps-bulk-refresh':bulk,'../../../../src/lib/tps-score':score,'../../../../src/lib/tps-source-inputs':inputs,'../../../../src/lib/tps-equipment':{parseEquipmentIds:v=>Array.isArray(v)?v:null,reviewEquipment:()=>({pending:false,unknown:[]})},'../../../../src/lib/tps-callbacks':{CALLBACK_DECISIONS:{original_work:1,product_defect:1,unrelated:1,unsure:1}},'../_lib':{getQboCookieValues:async()=>({realmId})}});
assert.equal(await refreshSavedTPSFromScheduler(db,ticket,'policy'),'updated');assert.equal(data.get('tpsScores/'+ticket).calculationSource,'scheduled_migration');assert.equal(await refreshSavedTPSFromScheduler(db,ticket,'policy'),'current');console.log('PASS internal scheduled migration is idempotent');
})().catch(e=>{console.error(e);process.exitCode=1;});
