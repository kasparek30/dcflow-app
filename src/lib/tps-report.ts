import { MATERIAL_TARGET_MARKUP, type TPSInput, type TPSResult } from './tps-score';
export type Lead={uid:string;name:string};
export type ReportRow={ticketId:string;ticketCode:string;firstInvoicedAt:string;issue:string;primaryLeads:Lead[];input:TPSInput|null;result:TPSResult|null;policyVersion:string|null;snapshot:'current'|'stale'|'unsaved'|'unknown';calculatedAt:string|null;invoiceSyncedAt:string|null;error:string|null};
export type Cursor={date:string;id:string};
import type { BulkRefreshCounts } from './tps-bulk-refresh';
export type ReportPage={ok:true;rows:ReportRow[];next:Cursor|null;scanned:number;policyVersion:string|null;approved:boolean;asOf:string;refresh?:BulkRefreshCounts};
const finite=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
export function finalScore(r:ReportRow,policyVersion:string|null):number|null {
  const score=r.result?.score;
  return !!policyVersion&&r.policyVersion===policyVersion&&!r.error&&r.result?.status==='scored'&&finite(score)&&score>=0&&score<=100?score:null;
}
export function summarize(rows:ReportRow[],policyVersion:string|null){
  let scored=0,scoreSum=0,provisional=0,pending=0,excluded=0,errors=0,stale=0,unsaved=0;
  let unrecoveredHours=0, reworkHours=0, reworkKnown=0, resolutionKnown=0, firstTimeResolved=0;
  let revenue=0,crew=0,revenueCount=0,netHours=0,primary=0,laborCount=0,matActual=0,matExpected=0,matCount=0,callbacks=0,callbackKnown=0,callbackPending=0;
  for(const r of rows){
    const score=finalScore(r,policyVersion),i=r.input,m=r.result?.metrics;
    if(r.error||!r.result)errors++;else if(score!==null){scored++;scoreSum+=score;}else if(r.result.status==='excluded')excluded++;else if(r.result.status==='provisional')provisional++;else pending++;
    if(r.snapshot==='stale')stale++;if(r.snapshot==='unsaved')unsaved++;
    if(r.error||!i||i.eligibility!=='billable'||r.policyVersion!==policyVersion)continue;
    if(i.billingStatus==='verified'){
      if(finite(i.revenueExcludingTax)&&finite(i.actualCrewHours)&&i.actualCrewHours>0){revenue+=i.revenueExcludingTax;crew+=i.actualCrewHours;revenueCount++;}
      if(finite(i.netBilledLaborHours)&&finite(i.actualPrimaryHours)&&i.actualPrimaryHours>0){netHours+=i.netBilledLaborHours;primary+=i.actualPrimaryHours;unrecoveredHours+=Math.max(0,i.actualPrimaryHours-i.netBilledLaborHours);laborCount++;}
      if(finite(i.billedMaterialRevenue)&&finite(i.companyMaterialCost)&&i.companyMaterialCost>0){matActual+=i.billedMaterialRevenue;matExpected+=i.companyMaterialCost*(1+MATERIAL_TARGET_MARKUP);matCount++;}
    }
    if(finite(m?.confirmedCallbacks)&&finite(m?.unresolvedCallbacks)){callbacks+=m.confirmedCallbacks;callbackPending+=m.unresolvedCallbacks;callbackKnown++;if(m.unresolvedCallbacks===0){resolutionKnown++;if(m.confirmedCallbacks===0)firstTimeResolved++;}if(finite(m.reworkHours)&&m.reworkHours>=0){reworkHours+=m.reworkHours;reworkKnown++;}}
  }
  return {reworkHours,reworkKnown,resolutionKnown,firstTimeResolved,firstTimeResolutionRate:resolutionKnown?firstTimeResolved/resolutionKnown:null,actualPrimaryHours:primary,netBilledLaborHours:netHours,unrecoveredHours,count:rows.length,scored,average:scored?scoreSum/scored:null,provisional,pending,excluded,errors,stale,unsaved,revenue,crew,revenueCount,revenuePerCrewHour:crew?revenue/crew:null,laborCount,laborRealization:primary?netHours/primary:null,matCount,materialRecovery:matExpected?matActual/matExpected:null,callbacks,callbackKnown,callbackPending};
}
export function byLead(rows:ReportRow[],policyVersion:string|null){
  const groups=new Map<string,{name:string;rows:ReportRow[]}>();
  for(const r of rows){const leads=r.primaryLeads;const key=leads.length===1?'uid:'+leads[0].uid:leads.length>1?'multiple':'unknown';const name=leads.length===1?leads[0].name:leads.length>1?'Multiple primary leads':'Unassigned / unknown';let g=groups.get(key);if(!g){g={name,rows:[]};groups.set(key,g);}g.rows.push(r);}
  return [...groups].map(([key,g])=>({key,name:g.name,...summarize(g.rows,policyVersion)})).sort((a,b)=>a.name.localeCompare(b.name));
}
const dayPattern=/^\d{4}-\d{2}-\d{2}$/;
function dayMs(day:string){if(!dayPattern.test(day))throw new Error('Use valid YYYY-MM-DD dates.');const ms=Date.parse(day+'T00:00:00Z');if(!Number.isFinite(ms)||new Date(ms).toISOString().slice(0,10)!==day||day<'2000-01-01'||day>'2099-12-31')throw new Error('Invalid report date.');return ms;}
const central=new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
function centralMidnight(ms:number){let guess=ms;for(let n=0;n<3;n++){const parts=Object.fromEntries(central.formatToParts(new Date(guess)).map(p=>[p.type,p.value]));const local=Date.UTC(+parts.year,+parts.month-1,+parts.day,+parts.hour,+parts.minute,+parts.second);guess+=ms-local;}return new Date(guess).toISOString();}
export function dateBounds(from:string,to:string){const a=dayMs(from),b=dayMs(to);if(b<a||b-a>365*86400000)throw new Error('Choose an ordered date range of at most 366 days.');return {start:centralMidnight(a),end:centralMidnight(b+86400000)};}
