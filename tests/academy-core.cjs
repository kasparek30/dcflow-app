const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');
const ts=require('typescript');
const file=path.join(__dirname,'../src/lib/academy/core.ts');
const src=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS}}).outputText;
const m={exports:{}};new Function('exports','module',src)(m.exports,m);const c=m.exports;
const bank=c.parseQuestions(JSON.parse(fs.readFileSync(path.join(__dirname,'../starter-questions-DRAFT.json'),'utf8')));
assert.equal(bank.length,30);
let used=[],seen=new Set();for(let d=0;d<6;d++){const result=c.selectCycle(bank,used,5,c.shiftDate('2026-12-02',d));for(const q of result.questions){assert(!seen.has(q.id));seen.add(q.id);}assert.equal(result.questions.length,5);used=result.used;}assert.equal(seen.size,30);assert.equal(used.length,30);
const cycle=c.selectCycle(bank,used,5,'2026-12-09');assert.equal(cycle.used.length,5);assert.equal(new Set(cycle.questions.map(q=>q.id)).size,5);
const odd=bank.slice(0,27);used=[];for(let d=0;d<8;d++){const result=c.selectCycle(odd,used,d%2===0?3:5,c.shiftDate('2026-12-02',d));assert.equal(new Set(result.questions.map(q=>q.id)).size,result.questions.length);used=result.used;}
const big=Array.from({length:5000},(_,i)=>({...bank[i%bank.length],id:'q'+String(i).padStart(5,'0')}));used=[];seen=new Set();for(let d=0;d<1000;d++){const r=c.selectCycle(big,used,5,c.shiftDate('2026-12-02',d));for(const q of r.questions){assert(!seen.has(q.id));seen.add(q.id);}used=r.used;}assert.equal(seen.size,5000);
const qs=bank.slice(0,5);const publicQs=c.publicQuestions(qs,'uid','2026-12-02');assert(!('correctIndex' in publicQs[0]));const answers=Object.fromEntries(qs.map((q,i)=>[q.id,publicQs[i].choices.indexOf(q.choices[q.correctIndex])]));const result=c.grade(qs,'uid','2026-12-02',answers);assert.equal(result.score,5);assert.equal(c.topicResults([result]).reduce((n,t)=>n+t.total,0),5);assert(c.topicResults([result]).every(t=>t.accuracy===100));assert.throws(()=>c.grade(qs,'uid','2026-12-02',{}));assert.equal(c.centralDate(new Date('2026-12-02T12:00:00Z')).hour,6);console.log('PASS: draft schema, 30/5,000-question cycles, variable counts, public answer redaction, grading, topic aggregation, Central time');
