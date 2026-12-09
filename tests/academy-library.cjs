const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const root=path.join(__dirname,'..');
function compile(file,imports={}){const name=path.join(root,file);const src=ts.transpileModule(fs.readFileSync(name,'utf8'),{fileName:name,reportDiagnostics:true,compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,strict:true}});assert.deepEqual(src.diagnostics,[],file);const m={exports:{}};new Function('exports','module','require',src.outputText)(m.exports,m,id=>Object.prototype.hasOwnProperty.call(imports,id)?imports[id]:require(id));return m.exports;}
const core=compile('src/lib/academy/core.ts');
const docs=new Map();const prefix='academyPrivate/v1/';const date=core.centralDate().date;
const clone=x=>x===undefined?undefined:structuredClone(x);
function snap(p){const d=docs.get(p);return {id:p.split('/').pop(),exists:d!==undefined,get:k=>clone(d?.[k]),data:()=>clone(d)};}
function query(p,filters=[],max=Infinity){return {doc:id=>ref(p+'/'+id),where:(k,op,v)=>query(p,[...filters,[k,op,v]],max),limit:n=>query(p,filters,n),get:async()=>{const found=[...docs.keys()].filter(k=>k.startsWith(p+'/')&&!k.slice(p.length+1).includes('/')).map(snap).filter(d=>filters.every(([k,op,v])=>op==='=='?d.get(k)===v:op==='>='?d.get(k)>=v:d.get(k)<=v)).slice(0,max);return {docs:found,size:found.length};}};}
function ref(p){return {p,get:async()=>snap(p),collection:n=>query(p+'/'+n),set:async(d,o)=>docs.set(p,o?.merge?{...docs.get(p),...clone(d)}:clone(d))};}
const db={collection:query,runTransaction:async fn=>{const writes=[];const result=await fn({get:r=>r.get(),set:(r,d,o)=>writes.push(()=>r.set(d,o)),create:(r,d)=>writes.push(()=>{assert(!docs.has(r.p));docs.set(r.p,clone(d));}),update:(r,d)=>writes.push(()=>{assert(docs.has(r.p));docs.set(r.p,{...docs.get(r.p),...clone(d)});})});for(const w of writes)await w();return result;}};
const put=(p,d)=>docs.set(p,clone(d));
for(const [uid,role,active] of [['admin','admin',true],['manager','manager',true],['tech','technician',true],['other','dispatcher',true],['inactive','technician',false],['notEnrolled','technician',true],['display','office_display',true]])put('users/'+uid,{role,active,displayName:uid});
put(prefix+'settings/main',{participantIds:['tech','other','admin','inactive','display'],enabled:false,count:5});
const q={id:'q1',category:'Traps',prompt:'Sample question?',choices:['A','B','C','D'],correctIndex:0,explanation:'Explanation',source:'Reference'};
put(prefix+'questions/q1',{...q,published:true,updatedAt:'original'});
const history=core.grade([q],'tech',date,{q1:0});put(prefix+`attempts/tech_${date}`,history);
put(prefix+`quizzes/${date}`,{date,questions:[q]});
const route=compile('app/api/academy/route.ts',{'next/server':{NextResponse:{json:(body,init)=>({body,status:init.status})}},'../../../src/lib/firebase-admin':{adminAuth:()=>({verifyIdToken:async token=>{if(!token)throw Error('no token');return {uid:token};}}),adminDb:()=>db},'../../../src/lib/academy/core':core});
const call=(uid,action,p={})=>route.POST({headers:{get:()=>uid?'Bearer '+uid:null},json:async()=>({action,...p})});
(async()=>{
 assert.equal((await call(null,'bank')).status,401);
 for(const role of ['manager','tech','other','inactive','notEnrolled','display'])assert.equal((await call(role,'bank')).status,403);
 assert.equal((await call('tech','saveQuestion',{question:q,create:false,expectedUpdatedAt:'original'})).status,403);
 assert.equal((await call('admin','saveQuestion',{question:q,create:true})).status,409);
 assert.equal((await call('admin','saveQuestion',{question:q,create:false,expectedUpdatedAt:'stale'})).status,409);
 assert.equal((await call('admin','saveQuestion',{question:{...q,choices:['A','A','B','C']},create:false,expectedUpdatedAt:'original'})).status,400);
 assert.equal((await call('admin','saveQuestion',{question:{...q,prompt:'Revised question?'},create:false,expectedUpdatedAt:'original'})).status,200);
 assert.equal(docs.get(prefix+'questions/q1').published,false);
 assert.equal(docs.get(prefix+'questions/q1').prompt,'Revised question?');
 assert.deepEqual(docs.get(prefix+`attempts/tech_${date}`),history);
 assert.equal(docs.get(prefix+`quizzes/${date}`).questions[0].prompt,q.prompt);
 assert.equal((await call('admin','saveQuestion',{question:{...q,id:'q2'},create:true})).status,200);
 const report={date,questionId:'q1',reason:'Incorrect answer',note:'Please review.'};
 for(const uid of ['other','inactive','notEnrolled','display','manager'])assert.equal((await call(uid,'reportQuestion',report)).status,403);
 assert.equal((await call('tech','reportQuestion',{...report,questionId:'q2'})).status,403);
 assert.equal((await call('tech','reportQuestion',{...report,reason:'invalid'})).status,400);
 assert.equal((await call('tech','reportQuestion',{...report,note:'x'.repeat(1001)})).status,400);
 assert.equal((await call('tech','reportQuestion',report)).status,200);
 assert.equal((await call('tech','reportQuestion',report)).status,200);
 const bank=await call('admin','bank');assert.equal(bank.status,200);assert.equal(bank.body.feedback.length,1);const flag=bank.body.feedback[0];assert.equal(flag.question.prompt,q.prompt);assert.equal(flag.questionId,'q1');assert(!('selectedIndex'in flag.question));assert.equal(flag.employeeName,'tech');
 assert.equal((await call('manager','resolveFeedback',{id:flag.id,status:'resolved'})).status,403);
 assert.equal((await call('admin','resolveFeedback',{id:flag.id,status:'resolved'})).status,200);
 assert.equal((await call('admin','bank')).body.feedback.length,0);
 assert.equal(docs.get(prefix+'feedback/'+flag.id).status,'resolved');
 assert.equal((await call('tech','reportQuestion',report)).status,200);
 assert.equal((await call('admin','bank')).body.feedback.length,0);
 assert.equal((await call('admin','resolveFeedback',{id:flag.id,status:'dismissed'})).status,409);
 assert.deepEqual(docs.get(prefix+'settings/main'),{participantIds:['tech','other','admin','inactive','display'],enabled:false,count:5});
 for(const f of ['app/admin/academy/page.tsx','components/academy/AcademyLibrary.tsx','components/academy/QuestionFeedback.tsx','components/academy/DailyAcademyCard.tsx']){const t=ts.transpileModule(fs.readFileSync(path.join(root,f),'utf8'),{fileName:f,reportDiagnostics:true,compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}});assert.deepEqual(t.diagnostics,[],f);}
 console.log('PASS: mock API authorization, validated draft creation/edit, stale revision protection, historical snapshots, own-quiz feedback, duplicate prevention, report resolution, enrollment/settings preserved, TS/TSX syntax');
})().catch(e=>{console.error(e);process.exitCode=1;});
