// Run from DCFlow root: node scripts/test-tps-automation.cjs
// Uses installed TypeScript and in-memory fakes; no Firebase, QBO or network.
const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');
const ts=require('typescript');
function load(relative,deps){const filename=path.resolve(__dirname,'..',relative);const {outputText}=ts.transpileModule(fs.readFileSync(filename,'utf8'),{fileName:filename,compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS}});const mod={exports:{}};new Function('require','module','exports',outputText)(id=>{if(!(id in deps))throw new Error('Unexpected dependency '+id);return deps[id];},mod,mod.exports);return mod.exports;}
const validId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]+$/.test(x);const clean=x=>typeof x==='string'?x.trim():'';
const actor={uid:'u',role:'dispatcher',name:'Test'};
let called=[],failId='',failRead=false,links=['anchor','other','other'],orig='original';
const db={collection(name){return {doc(){return {async get(){if(failRead)throw new Error('unavailable');return {data:()=>name==='serviceTickets'?{billing:{qboInvoiceId:'42'}}:{originalTicketId:orig}};}};},where(){return {limit(){return {async get(){return {size:links.length,docs:links.map(id=>({id}))};}};}};}};}};
const {refreshTPSAfterBilling}=load('app/api/qbo/invoices/_tps-automation.ts',{'./_billing-shared':{clean,validId},'./_tps-server':{autoSaveTPS:async(_db,_actor,id)=>{called.push(id);assert.equal(_actor,actor);if(id===failId)throw new Error('mock failure');}}});
(async()=>{
const warn=console.warn;console.warn=()=>{};
try{
 await refreshTPSAfterBilling(db,actor,'anchor');assert.deepEqual(called.sort(),['anchor','original','other']);console.log('PASS linked invoice and original callback are deduplicated');
 called=[];failId='anchor';await refreshTPSAfterBilling(db,actor,'anchor');assert.deepEqual(called.sort(),['anchor','original','other']);console.log('PASS scoring failure does not reject committed billing or stop other tickets');
 called=[];failId='';failRead=true;await refreshTPSAfterBilling(db,actor,'anchor');assert.deepEqual(called,[]);console.log('PASS failed related lookup does not reject committed billing');
 called=[];await refreshTPSAfterBilling(db,actor,'anchor',false);assert.deepEqual(called,['anchor']);console.log('PASS target-review refresh is limited to the reviewed ticket');
 called=[];failRead=false;links=Array.from({length:21},(_,i)=>'ticket'+i);orig='';await refreshTPSAfterBilling(db,actor,'anchor');assert.deepEqual(called,['anchor']);console.log('PASS oversized related set does not trigger unbounded scoring');
 const {handleTPS,autoSaveTPS}=load('app/api/qbo/invoices/_tps-server.ts',{'./_billing-shared':{clean,validId,RouteError:class extends Error{constructor(status,message){super(message);this.status=status;}}},'./_allocation-server':{},'../../../../src/lib/tps-invoice-allocation':{},'../../../../src/lib/tps-score':{TPS_ENGINE_VERSION:'6.1'},'../../../../src/lib/tps-source-inputs':{validPolicy:()=>false},'../../../../src/lib/tps-callbacks':{},'../../../../src/lib/tps-equipment':{},'../../../../src/lib/tps-bulk-refresh':{},'../_lib':{getQboCookieValues:async()=>{throw new Error('Unexpected DB access');}}});
 await assert.rejects(()=>handleTPS({},actor,{action:'ticket_view',ticketId:'anchor'}),e=>e.status===403);console.log('PASS dispatcher cannot read management TPS API');
 await assert.rejects(()=>handleTPS({},{...actor,role:'admin'},{action:'auto_save',ticketId:'anchor'}),e=>e.status===400);console.log('PASS private auto-save cannot be invoked through public TPS action');
 await assert.rejects(()=>autoSaveTPS({},{...actor,role:'technician'},'anchor'),e=>e.status===403);console.log('PASS field staff cannot invoke internal scoring with their role');
 console.log('8 automation/authorization mock checks passed.');
}finally{console.warn=warn;}
})().catch(e=>{console.error(e);process.exitCode=1;});
