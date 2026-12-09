import { NextResponse } from 'next/server';
import { FieldPath } from 'firebase-admin/firestore';
import { adminDb } from '../../admin-db';
import { requireBillingUser, RouteError, clean, validId } from '../_billing-shared';
import { handleTPS } from '../_tps-server';
import { emptyBulkRefreshCounts } from '../../../../../src/lib/tps-bulk-refresh';
import { dateBounds, type Cursor, type ReportRow, type ReportPage } from '../../../../../src/lib/tps-report';
export const runtime='nodejs';
const PAGE=8;
const headers={'Cache-Control':'no-store'};
export async function POST(req:Request){
 try{
  const db=adminDb(),actor=await requireBillingUser(req,db);
  if(!['admin','manager'].includes(actor.role))throw new RouteError(403,'TPS reports are restricted to administrators and managers.');
  const body=await req.json().catch(()=>null);
  let bounds:ReturnType<typeof dateBounds>;
  try{bounds=dateBounds(clean(body?.from),clean(body?.to));}catch(e){throw new RouteError(400,e instanceof Error?e.message:'Invalid report dates.');}
  const policy=await handleTPS(db,actor,{action:'settings_view'});
  const policyVersion=policy.policyVersion??null,approved=policy.approved===true;
  const bulk=body?.bulkRefresh===true;
  if(bulk&&(!approved||!policyVersion||body.policyVersion!==policyVersion))throw new RouteError(409,'Scoring policy changed or is not approved. Start a new report.');
  if(body?.cursor&&body.policyVersion!==policyVersion)throw new RouteError(409,'Scoring policy changed. Start a new report.');
  let q=db.collection('serviceTickets').where('firstInvoicedAt','>=',bounds.start).where('firstInvoicedAt','<',bounds.end).orderBy('firstInvoicedAt').orderBy(FieldPath.documentId());
  if(body?.cursor){const c=body.cursor as Cursor;if(typeof c.date!=='string'||c.date<bounds.start||c.date>=bounds.end||!validId(clean(c.id)))throw new RouteError(400,'Invalid report cursor.');q=q.startAfter(c.date,c.id);}
  const pageSize=bulk?4:PAGE;
  const batch=await q.limit(pageSize+1).get(),docs=batch.docs.slice(0,pageSize);
  const rows:ReportRow[]=[];
  const refresh=emptyBulkRefreshCounts();
  // Bounded, sequential evaluation prevents unbounded concurrent Firestore transactions.
  for(const d of docs){
   const t=d.data();if(t.active===false||t.status!=='invoiced')continue;
   if(bulk){
    try{
     const result=await handleTPS(db,actor,{action:'refresh_saved_score',ticketId:d.id,policyVersion});
     const outcome=result.bulkStatus;
     if(!outcome||!Object.prototype.hasOwnProperty.call(refresh,outcome))refresh.failed++;
     else refresh[outcome]++;
    }catch(e){
     if(e instanceof RouteError&&([401,403,503].includes(e.status)||e.message.startsWith('Scoring policy changed')))throw e;
     refresh.failed++;
     console.warn('[tps-bulk-refresh] ticket failed',d.id,(e as {code?:unknown}|null)?.code??'unknown');
    }
    continue;
   }
   const base={ticketId:d.id,ticketCode:clean(t.ticketCode)||d.id,firstInvoicedAt:clean(t.firstInvoicedAt),issue:clean(t.issueSummary),primaryLeads:[],input:null,result:null,policyVersion,snapshot:'unknown' as const,calculatedAt:null,invoiceSyncedAt:null,error:null};
   try{
    const response=await handleTPS(db,actor,{action:'ticket_view',ticketId:d.id,autoRefreshSaved:approved,policyVersion});const v=response.view;
    if(!v)throw new Error('Missing score response.');
    if(v.policyVersion!==policyVersion)throw new RouteError(409,'Scoring policy changed. Start a new report.');
    if(!v.reportMeta.active||v.reportMeta.status!=='invoiced'||v.reportMeta.firstInvoicedAt<bounds.start||v.reportMeta.firstInvoicedAt>=bounds.end)continue;
    rows.push({...base,ticketCode:v.ticketCode,firstInvoicedAt:v.reportMeta.firstInvoicedAt,issue:v.reportMeta.issue,primaryLeads:v.reportMeta.primaryLeads,input:v.input,result:v.result,policyVersion:v.policyVersion,snapshot:v.previousSnapshot?v.previousSnapshot.stale?'stale':'current':'unsaved',calculatedAt:v.previousSnapshot?.calculatedAt??null,invoiceSyncedAt:v.invoiceSyncedAt});
   }catch(e){if(e instanceof RouteError&&([401,403,503].includes(e.status)||e.message==='Scoring policy changed. Start a new report.'))throw e;rows.push({...base,error:e instanceof RouteError?e.message:'Unable to evaluate this ticket. Open the ticket to review.'});}
  }
  const endPolicy=await handleTPS(db,actor,{action:'settings_view'});
  if((endPolicy.policyVersion??null)!==policyVersion)throw new RouteError(409,'Scoring policy changed. Start a new report.');
  const last=docs[docs.length-1];
  const next=batch.size>pageSize&&last?{date:clean(last.data().firstInvoicedAt),id:last.id}:null;
  const result:ReportPage={ok:true,rows,next,scanned:docs.length,policyVersion,approved,asOf:new Date().toISOString(),...(bulk?{refresh}:{})};
  return NextResponse.json(result,{headers});
 }catch(e){if(e instanceof RouteError)return NextResponse.json({ok:false,error:e.message},{status:e.status,headers});console.error('[tps-reports] failed:',(e as {code?:unknown}|null)?.code??'unknown');return NextResponse.json({ok:false,error:'TPS report failed. Check the server log and retry.'},{status:500,headers});}
}
