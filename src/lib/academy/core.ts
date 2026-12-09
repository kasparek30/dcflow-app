export type Question = { id:string; category:string; prompt:string; choices:string[]; correctIndex:number; explanation:string; source:string };
export type PublicQuestion = Omit<Question,'correctIndex'|'explanation'|'source'>;
export type Result = { date:string; uid:string; submittedAt:string; score:number; total:number; items: (Question & {selectedIndex:number})[] };
export const FIELD_ROLES = ['technician','helper','apprentice'];
export const MANAGEMENT_ROLES = ['admin','manager'];
export const PARTICIPANT_ROLES = [...FIELD_ROLES,...MANAGEMENT_ROLES,'dispatcher','billing'];
export type EnrollmentPerson = {uid:string;role:string;active:boolean};
export function eligiblePeople<T extends EnrollmentPerson>(people:T[]):T[]{return people.filter(p=>p.active&&PARTICIPANT_ROLES.includes(p.role));}
export function initialParticipantIds(people:EnrollmentPerson[]):string[]{return eligiblePeople(people).filter(p=>FIELD_ROLES.includes(p.role)).map(p=>p.uid);}
export function enrolledPeople<T extends EnrollmentPerson>(people:T[],ids:string[]):T[]{const selected=new Set(ids);return eligiblePeople(people).filter(p=>selected.has(p.uid));}
export function centralDate(now = new Date()) { const p = new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'}).formatToParts(now); const get=(k:string)=>p.find(x=>x.type===k)?.value||''; return {date:`${get('year')}-${get('month')}-${get('day')}`,hour:Number(get('hour'))}; }
export function validDate(s:unknown):s is string { if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false; const d=new Date(s+'T00:00:00Z'); return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s; }
export function dayIndex(s:string){return Math.floor(Date.parse(s+'T00:00:00Z')/86400000);}
export function isWeekday(s:string){const d=new Date(s+'T00:00:00Z').getUTCDay();return d>=1&&d<=5;}
export function shiftDate(s:string,n:number){return new Date((dayIndex(s)+n)*86400000).toISOString().slice(0,10);}
export function workdayIndex(s:string){const n=dayIndex(s)+3;return Math.floor(n/7)*5+Math.min(5,((n%7)+7)%7);}
export function selectQuestions(bank:Question[],date:string,count:number){const sorted=[...bank].sort((a,b)=>a.id.localeCompare(b.id));if(sorted.length<count)return [];const offset=((workdayIndex(date)*count)%sorted.length+sorted.length)%sorted.length;return Array.from({length:count},(_,i)=>sorted[(offset+i)%sorted.length]);}
export function publicQuestions(qs:Question[],uid:string,date:string):PublicQuestion[]{return qs.map(q=>{let h=2166136261;for(const c of uid+date+q.id)h=Math.imul(h^c.charCodeAt(0),16777619); const choices=[...q.choices];for(let i=choices.length-1;i>0;i--){h=(Math.imul(h,1664525)+1013904223)>>>0;const j=h%(i+1);[choices[i],choices[j]]=[choices[j],choices[i]];}return {id:q.id,category:q.category,prompt:q.prompt,choices};});}
export function grade(qs:Question[],uid:string,date:string,answers:unknown,now=new Date()):Result{if(!answers||typeof answers!=='object'||Array.isArray(answers))throw new Error('Answer every question.');const a=answers as Record<string,unknown>;const shuffled=publicQuestions(qs,uid,date);if(Object.keys(a).length!==qs.length)throw new Error('Answer every question.');const items=qs.map((q,i)=>{const selected=a[q.id];if(typeof selected!=='number'||!Number.isInteger(selected)||selected<0||selected>3)throw new Error('Answer every question.');const choices=shuffled[i].choices;return {...q,choices,correctIndex:choices.indexOf(q.choices[q.correctIndex]),selectedIndex:selected};});return {date,uid,submittedAt:now.toISOString(),score:items.filter(i=>i.correctIndex===i.selectedIndex).length,total:items.length,items};}
export function parseQuestions(raw:unknown):Question[]{if(!Array.isArray(raw)||raw.length<1||raw.length>250)throw new Error('Import 1–250 questions at a time.');const ids=new Set<string>();return raw.map((v,i)=>{const q=v as Question;const ok=(s:unknown,max:number)=>typeof s==='string'&&s.trim().length>0&&s.length<=max;if(!q||!ok(q.id,80)||!/^[a-zA-Z0-9_-]+$/.test(q.id)||ids.has(q.id)||!ok(q.category,80)||!ok(q.prompt,1200)||!Array.isArray(q.choices)||q.choices.length!==4||q.choices.some(c=>!ok(c,400))||new Set(q.choices.map(c=>c.trim().toLowerCase())).size!==4||!Number.isInteger(q.correctIndex)||q.correctIndex<0||q.correctIndex>3||!ok(q.explanation,1500)||!ok(q.source,500))throw new Error(`Invalid or duplicate question at row ${i+1}.`);ids.add(q.id);return {id:q.id,category:q.category.trim(),prompt:q.prompt.trim(),choices:q.choices.map(c=>c.trim()),correctIndex:q.correctIndex,explanation:q.explanation.trim(),source:q.source.trim()};});}

// Company-wide cycle, not per-person: all employees receive the same daily set.
// Never reuse an active question until every other active question has appeared.
export function selectCycle(bank:Question[], previous:string[], count:number, date:string) {
  const pool=[...bank].sort((a,b)=>a.id.localeCompare(b.id));
  if(pool.length<count)return {questions:[],used:previous};
  const active=new Set(pool.map(q=>q.id));
  const used=new Set(previous.filter(id=>active.has(id)));
  const picked:Question[]=[];const topicCounts=new Map<string,number>();
  const offset=((workdayIndex(date)%pool.length)+pool.length)%pool.length;
  const rotated=pool.slice(offset).concat(pool.slice(0,offset));
  while(picked.length<count){
    let candidates=rotated.filter(q=>!used.has(q.id)&&!picked.some(p=>p.id===q.id));
    if(!candidates.length){used.clear();candidates=rotated.filter(q=>!picked.some(p=>p.id===q.id));}
    const next=candidates.reduce((best,q)=>(topicCounts.get(q.category)||0)<(topicCounts.get(best.category)||0)?q:best);
    picked.push(next);used.add(next.id);topicCounts.set(next.category,(topicCounts.get(next.category)||0)+1);
  }
  return {questions:picked,used:[...used]};
}
export function topicResults(results:Result[]){
  const totals=new Map<string,{correct:number;total:number}>();
  for(const r of results)for(const q of r.items){const v=totals.get(q.category)||{correct:0,total:0};v.total++;v.correct+=Number(q.correctIndex===q.selectedIndex);totals.set(q.category,v);}
  return [...totals].map(([category,v])=>({category,...v,accuracy:100*v.correct/v.total})).sort((a,b)=>a.accuracy-b.accuracy||a.category.localeCompare(b.category));
}
