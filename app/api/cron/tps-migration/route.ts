import { NextResponse } from 'next/server';
import { FieldPath } from 'firebase-admin/firestore';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { adminDb } from '../../qbo/admin-db';
import { TPS_ENGINE_VERSION } from '../../../../src/lib/tps-score';
import { validPolicy } from '../../../../src/lib/tps-source-inputs';
import { isCurrentTPSPolicySchema, emptyBulkRefreshCounts } from '../../../../src/lib/tps-bulk-refresh';
import { refreshSavedTPSFromScheduler } from '../../qbo/invoices/_tps-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const PAGE=4, LEASE_MS=180_000, SWEEP_PAUSE_MS=6*60*60*1000;
const headers={'Cache-Control':'no-store'};
const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers});
function authorized(req:Request,secret:string){
 const a=Buffer.from(req.headers.get('authorization')||'');
 const b=Buffer.from('Bearer '+secret);
 return a.length===b.length&&timingSafeEqual(a,b);
}
/** One bounded, resumable pass over saved score documents. No new ticket
 * scores, no QBO refresh, no policy edits. A later sweep retries failures. */
export async function POST(req:Request){
 const secret=process.env.CRON_SECRET;
 if(!secret)return json({ok:false,error:'Missing CRON_SECRET.'},500);
 if(!authorized(req,secret))return json({ok:false,error:'Unauthorized.'},401);
 const db=adminDb(),settings=db.collection('tpsSettings').doc('current');
 const job=settings.collection('maintenance').doc('versionMigration');
 const owner=randomUUID();
 let lease:{generation:string;policyVersion:string;cursor:string|null}|null=null;
 try{
  lease=await db.runTransaction(async tx=>{
   const [policySnap,jobSnap]=await Promise.all([tx.get(settings),tx.get(job)]);
   const p=policySnap.data(),j=jobSnap.data(),now=Date.now();
   if(!p||!isCurrentTPSPolicySchema(p)||!validPolicy(p.policy)||typeof p.policyVersion!=='string'||!p.policyVersion.trim())return null;
   if(typeof j?.leaseExpiresAt==='number'&&j.leaseExpiresAt>now)return null;
   const generation=JSON.stringify([TPS_ENGINE_VERSION,p.policyVersion]);
   const same=j?.generation===generation;
   if(same&&typeof j?.nextSweepAt==='number'&&j.nextSweepAt>now)return null;
   const cursor=same&&typeof j?.cursor==='string'&&j.cursor?j.cursor:null;
   tx.set(job,{generation,policyVersion:p.policyVersion,cursor,leaseOwner:owner,leaseExpiresAt:now+LEASE_MS,nextSweepAt:0,updatedAt:new Date(now).toISOString()},{merge:true});
   return {generation,policyVersion:p.policyVersion as string,cursor};
  });
  if(!lease)return json({ok:true,skipped:true});
  const work=lease;
  let query=db.collection('tpsScores').orderBy(FieldPath.documentId());
  if(work.cursor)query=query.startAfter(work.cursor);
  const batch=await query.limit(PAGE+1).get(),docs=batch.docs.slice(0,PAGE);
  const counts=emptyBulkRefreshCounts();
  for(const doc of docs){
   const saved=doc.data();
   if(saved.engineVersion===TPS_ENGINE_VERSION&&saved.policyVersion===work.policyVersion){counts.current++;continue;}
   try{
    const outcome=await refreshSavedTPSFromScheduler(db,doc.id,work.policyVersion);
    if(outcome&&Object.prototype.hasOwnProperty.call(counts,outcome))counts[outcome]++;
    else counts.failed++;
   }catch(e){counts.failed++;console.warn('[tps-migration] ticket failed',doc.id,(e as {code?:unknown}|null)?.code??'unknown');}
  }
  const next=batch.size>PAGE&&docs.length?docs[docs.length-1].id:null;
  const committed=await db.runTransaction(async tx=>{
   const snap=await tx.get(job);const j=snap.data();
   if(j?.leaseOwner!==owner||j?.generation!==work.generation)return false;
   tx.set(job,{cursor:next,leaseOwner:null,leaseExpiresAt:0,nextSweepAt:next?0:Date.now()+SWEEP_PAUSE_MS,lastBatch:counts,lastScanned:docs.length,updatedAt:new Date().toISOString()},{merge:true});
   return true;
  });
  return json({ok:true,committed,scanned:docs.length,more:!!next,counts});
 }catch(e){
  if(lease){try{await db.runTransaction(async tx=>{const s=await tx.get(job);if(s.data()?.leaseOwner===owner)tx.set(job,{leaseOwner:null,leaseExpiresAt:0,updatedAt:new Date().toISOString()},{merge:true});});}catch{/* lease expires and cursor is retained */}}
  console.error('[tps-migration] failed',(e as {code?:unknown}|null)?.code??'unknown');
  return json({ok:false,error:'TPS migration batch failed; retry is safe.'},500);
 }
}
