import { NextRequest, NextResponse } from 'next/server';
import {createHash} from 'node:crypto';
import { adminAuth, adminDb } from '../../../src/lib/firebase-admin';
import { centralDate, validDate, isWeekday, shiftDate, selectCycle, publicQuestions, grade, parseQuestions, PARTICIPANT_ROLES, MANAGEMENT_ROLES, eligiblePeople, initialParticipantIds, enrolledPeople, type Question, type Result } from '../../../src/lib/academy/core';
export const runtime='nodejs';
export const dynamic='force-dynamic';
class ApiError extends Error {constructor(message:string,public status=400){super(message);}}
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
export async function POST(request:NextRequest){
 try{
  const token=request.headers.get('authorization')||'';if(!token.startsWith('Bearer '))throw new ApiError('Sign in again.',401);
  let uid:string;try{uid=(await adminAuth().verifyIdToken(token.slice(7).trim(),true)).uid;}catch{throw new ApiError('Sign in again.',401);}
  const db=adminDb();const user=await db.collection('users').doc(uid).get();const role=String(user.get('role')||'');if(!user.exists||user.get('active')===false||!PARTICIPANT_ROLES.includes(role))throw new ApiError('Academy access denied.',403);
  const manager=MANAGEMENT_ROLES.includes(role);const admin=role==='admin';
  const body=await request.json();const action=body?.action;const root=db.collection('academyPrivate').doc('v1');const config=root.collection('settings').doc('main');const questions=root.collection('questions');const quizzes=root.collection('quizzes');const attempts=root.collection('attempts');const feedback=root.collection('feedback');const today=centralDate();
  const person=(d:FirebaseFirestore.QueryDocumentSnapshot)=>({uid:d.id,name:String(d.get('displayName')||d.id),role:String(d.get('role')||''),active:d.get('active')!==false});
  // Initialize exactly once, including when the chosen list is empty. New accounts are opt-in.
  const enrollment=async():Promise<string[]>=>{
   const existing=(await config.get()).get('participantIds');if(Array.isArray(existing))return existing.filter((id):id is string=>typeof id==='string');
   return db.runTransaction(async t=>{const c=await t.get(config);const ids=c.get('participantIds');if(Array.isArray(ids))return ids.filter((id):id is string=>typeof id==='string');const people=await t.get(db.collection('users'));const defaults=initialParticipantIds(people.docs.map(person));t.set(config,{participantIds:defaults},{merge:true});return defaults;});
  };
  const settings=async()=>{const d=(await config.get()).data();return {enabled:d?.enabled===true,count:[3,4,5].includes(d?.count)?Number(d?.count):5};};
  const requireManager=()=>{if(!manager)throw new ApiError('Management access required.',403);};const requireAdmin=()=>{if(!admin)throw new ApiError('Administrator access required.',403);};
  if(action==='access'){return reply({enrolled:(await enrollment()).includes(uid)});}
  if(action==='participants'){requireAdmin();const [people,ids]=await Promise.all([db.collection('users').get(),enrollment()]);const selected=new Set(ids);return reply({people:eligiblePeople(people.docs.map(person)).map(p=>({...p,enrolled:selected.has(p.uid)}))});}
  if(action==='saveParticipants'){requireAdmin();if(!Array.isArray(body.ids)||body.ids.length>500||body.ids.some((id:unknown)=>typeof id!=='string'||!id||id.length>128||id.includes('/')))throw new ApiError('Choose valid active employees.');const ids=[...new Set<string>(body.ids)];await db.runTransaction(async t=>{const people=await t.get(db.collection('users'));const eligible=new Set(eligiblePeople(people.docs.map(person)).map(p=>p.uid));if(ids.some(id=>!eligible.has(id)))throw new ApiError('An employee is no longer eligible. Refresh the participant list and try again.',409);t.set(config,{participantIds:ids,participantsUpdatedBy:uid,participantsUpdatedAt:new Date().toISOString()},{merge:true});});return reply({ok:true});}
  if(action==='settings'){requireAdmin();if(typeof body.enabled!=='boolean'||![3,4,5].includes(body.count))throw new ApiError('Choose 3–5 questions and an enabled status.');if(body.enabled){const n=(await questions.where('published','==',true).limit(25).get()).size;if(n<25)throw new ApiError('Publish at least 25 reviewed questions before enabling.');}await config.set({enabled:body.enabled,count:body.count,updatedBy:uid,updatedAt:new Date().toISOString()},{merge:true});return reply({ok:true});}
  if(action==='import'){requireAdmin();let rows:Question[];try{rows=parseQuestions(body.questions);}catch(e){throw new ApiError((e as Error).message);}const batch=db.batch();for(const q of rows)batch.set(questions.doc(q.id),{...q,published:false,updatedBy:uid,updatedAt:new Date().toISOString()});await batch.commit();return reply({ok:true,count:rows.length});}
  if(action==='publish'){requireAdmin();if(body.reviewed!==true||!Array.isArray(body.ids)||body.ids.length<1||body.ids.length>250||body.ids.some((id:unknown)=>typeof id!=='string'||!/^[A-Za-z0-9_-]{1,80}$/.test(id)))throw new ApiError('Select reviewed questions.');const ids=[...new Set<string>(body.ids)];const batch=db.batch();for(const id of ids)batch.update(questions.doc(id),{published:body.published!==false,reviewedBy:uid,reviewedAt:new Date().toISOString()});await batch.commit();return reply({ok:true});}
  if(action==='saveQuestion'){
   requireAdmin();let q:Question;try{[q]=parseQuestions([body.question]);}catch(e){throw new ApiError((e as Error).message);}
   if(typeof body.create!=='boolean')throw new ApiError('Specify whether this is a new question.');
   const ref=questions.doc(q.id);await db.runTransaction(async t=>{const old=await t.get(ref);if(body.create&&old.exists)throw new ApiError('Question ID already exists.',409);if(!body.create&&(!old.exists||(old.get('updatedAt')??null)!==(body.expectedUpdatedAt??null)))throw new ApiError('Question changed. Refresh and reopen the editor.',409);t.set(ref,{...q,published:false,updatedBy:uid,updatedAt:new Date().toISOString()});});return reply({ok:true});
  }
  if(action==='resolveFeedback'){
   requireAdmin();if(typeof body.id!=='string'||!/^[a-f0-9]{64}$/.test(body.id)||!['resolved','dismissed'].includes(body.status))throw new ApiError('Invalid feedback action.');
   await db.runTransaction(async t=>{const ref=feedback.doc(body.id);const old=await t.get(ref);if(!old.exists)throw new ApiError('Feedback not found.',404);if(old.get('status')!=='open')throw new ApiError('Feedback was already closed. Refresh.',409);t.update(ref,{status:body.status,closedBy:uid,closedAt:new Date().toISOString()});});return reply({ok:true});
  }
  if(action==='bank'){requireAdmin();const [snap,issues,s]=await Promise.all([questions.get(),feedback.where('status','==','open').limit(101).get(),settings()]);return reply({settings:s,questions:snap.docs.map(d=>({...d.data(),id:d.id})),feedback:issues.docs.slice(0,100).map(d=>({...d.data(),id:d.id})),moreFeedback:issues.size>100});}
  if(action==='dashboard'){
   requireManager();
   const days=[1,7,30,90].includes(body.days)?Number(body.days):30;
   const start=shiftDate(today.date,1-days);
   const [people,results,dates]=await Promise.all([
    db.collection('users').get(),
    attempts.where('date','>=',start).where('date','<=',today.date).get(),
    quizzes.where('date','>=',start).where('date','<=',today.date).get()
   ]);
   // Current active, explicitly enrolled people only. Historical attempts are retained.
   const activePeople=enrolledPeople(people.docs.map(person),await enrollment());
   const activeIds=new Set(activePeople.map(d=>d.uid));
   return reply({
    today:today.date,
    dates:dates.docs.map(d=>d.id).sort(),
    people:activePeople,
    results:results.docs.filter(d=>activeIds.has(d.get('uid'))).map(d=>d.data()),
    settings:await settings(),admin
   });
  }
  if(!(await enrollment()).includes(uid))throw new ApiError('You are not enrolled in Academy.',403);
  if(action==='reportQuestion'){
   const {date,questionId,reason}=body;const note=typeof body.note==='string'?body.note.trim():'';
   if(!validDate(date)||date>today.date||typeof questionId!=='string'||!/^[A-Za-z0-9_-]{1,80}$/.test(questionId)||!['Incorrect answer','Unclear wording','Source or code edition','Other'].includes(reason)||note.length>1000)throw new ApiError('Choose a reason and enter up to 1,000 characters.');
   const reportId=createHash('sha256').update(JSON.stringify([uid,date,questionId])).digest('hex');
   await db.runTransaction(async t=>{const ref=feedback.doc(reportId);const [attempt,old,currentUser,currentConfig]=await Promise.all([t.get(attempts.doc(`${uid}_${date}`)),t.get(ref),t.get(db.collection('users').doc(uid)),t.get(config)]);const ids=currentConfig.get('participantIds');if(!currentUser.exists||currentUser.get('active')===false||!PARTICIPANT_ROLES.includes(String(currentUser.get('role')||''))||!Array.isArray(ids)||!ids.includes(uid))throw new ApiError('Academy access denied.',403);const r=attempt.data() as Result|undefined;const q=r?.uid===uid&&r.date===date?r.items?.find(q=>q.id===questionId):undefined;if(!q)throw new ApiError('Report a question from your own completed quiz.',403);if(old.exists)return;const {selectedIndex,...question}=q;void selectedIndex;t.create(ref,{uid,employeeName:String(currentUser.get('displayName')||uid),date,questionId,question,reason,note,status:'open',createdAt:new Date().toISOString()});});return reply({ok:true});
  }
  if(action==='history'){const [r,q]=await Promise.all([attempts.where('uid','==',uid).get(),quizzes.where('date','>=',shiftDate(today.date,-90)).where('date','<=',today.date).get()]);return reply({results:r.docs.map(d=>d.data()).sort((a,b)=>String(b.date).localeCompare(String(a.date))),available:q.docs.map(d=>d.id).sort().reverse()});}
  if(action!=='quiz'&&action!=='submit')throw new ApiError('Unknown Academy action.');
  const date=body.date??today.date;if(!validDate(date)||date>today.date||!isWeekday(date))return reply({state:'unavailable',date:today.date,message:'New quizzes are available Monday–Friday.'});
  const attempt=attempts.doc(`${uid}_${date}`);const existing=await attempt.get();if(existing.exists)return reply({state:'completed',date,result:existing.data()});
  const s=await settings();if(!s.enabled)return reply({state:'unavailable',date,message:'Academy is not enabled yet.'});if(date===today.date&&today.hour<6)return reply({state:'unavailable',date,message:'Today’s quiz opens at 6:00 AM Central.'});
  const quizRef=quizzes.doc(date);let snapshot=await quizRef.get();
  if(!snapshot.exists){if(date!==today.date)return reply({state:'unavailable',date,message:'No quiz was generated for that day.'});const cycleRef=root.collection('settings').doc('rotation');
  const created=await db.runTransaction(async t=>{
   if((await t.get(quizRef)).exists)return true;
   const [cycle,bankSnap]=await Promise.all([t.get(cycleRef),t.get(questions.where('published','==',true).limit(5001))]);
   if(bankSnap.size>5000)throw new ApiError('The published library exceeds the current 5,000-question limit.',409);
   const bank=bankSnap.docs.map(d=>d.data() as Question);
   const used=cycle.get('used');
   const chosen=selectCycle(bank,Array.isArray(used)?used.filter((id):id is string=>typeof id==='string'):[],s.count,date);
   if(chosen.questions.length!==s.count)return false;
   t.create(quizRef,{date,questions:chosen.questions,createdAt:new Date().toISOString()});
   t.set(cycleRef,{used:chosen.used,updatedAt:new Date().toISOString()});return true;
  });if(!created)return reply({state:'unavailable',date,message:'Not enough approved questions yet.'});snapshot=await quizRef.get();}
  const qs=snapshot.get('questions') as Question[];if(action==='quiz')return reply({state:'available',date,questions:publicQuestions(qs,uid,date)});
  let result:Result;try{result=grade(qs,uid,date,body.answers);}catch(e){throw new ApiError((e as Error).message);}
  const saved=await db.runTransaction(async t=>{const [prev,currentConfig,currentUser]=await Promise.all([t.get(attempt),t.get(config),t.get(db.collection('users').doc(uid))]);const ids=currentConfig.get('participantIds');if(!currentUser.exists||currentUser.get('active')===false||!PARTICIPANT_ROLES.includes(String(currentUser.get('role')||''))||!Array.isArray(ids)||!ids.includes(uid))throw new ApiError('Academy access denied.',403);if(prev.exists)return prev.data();if(currentConfig.get('enabled')!==true)throw new ApiError('Academy is not enabled.',403);t.create(attempt,result);return result;});return reply({state:'completed',date,result:saved});
 }catch(e){if(e instanceof ApiError)return reply({error:e.message},e.status);console.error('Academy request failed',e);return reply({error:'Academy could not complete the request. Try again.'},500);}
}
