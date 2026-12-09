// TPS 6.4: deterministic scoring inputs; never write to trip, payroll or invoice records.
import type { TPSInput, TPSPolicy } from './tps-score';
import type { AllocationRow, AllocationTotal } from './tps-invoice-allocation';
const n = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const nonneg = (v: unknown): v is number => n(v) && v >= 0;
const record = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);
const complete = (t: Record<string, any>) => ['complete','completed'].includes(t.status);
const ignored = (t: Record<string, any>) => t.active === false || t.status === 'cancelled';
const uid = (v: unknown): v is string => typeof v === 'string' && !!v.trim();
export const validPolicy = (v: unknown): v is TPSPolicy => {
  if (!v || typeof v !== 'object') return false;
  const p = v as TPSPolicy;
  return nonneg(p.callbackPenalty) && p.callbackPenalty <= 20 && nonneg(p.callbackReworkPenalty) && p.callbackReworkPenalty <= 20;
};

// Closed timestamps only: never use Date.now(), scheduled windows, billable hours
// or rounded actualMinutes to reconstruct the net timer.
const ms = (v: unknown) => typeof v === 'string' && v.trim() ? Date.parse(v) : NaN;
type Interval = [number, number];
function union(intervals: Interval[]): Interval[] {
  const out: Interval[] = [];
  for (const [a,b] of [...intervals].sort((x,y)=>x[0]-y[0])) {
    const last = out[out.length-1];
    if (last && a <= last[1]) last[1] = Math.max(last[1],b);
    else out.push([a,b]);
  }
  return out;
}
function netIntervals(start: unknown, end: unknown, pauses: unknown): Interval[] | null {
  const a=ms(start), b=ms(end);
  if (!n(a)||!n(b)||b<a|| (pauses!=null&&!Array.isArray(pauses))) return null;
  let active:Interval[]=a===b?[]:[[a,b]];
  for (const p of (pauses??[]) as any[]) {
    if (!record(p)) return null;
    const x=ms(p.startAt), y=p.endAt==null?b:ms(p.endAt);
    if (!n(x)||!n(y)||y<x) return null;
    active=active.flatMap(([l,r]):Interval[]=>x>=r||y<=l?[[l,r]]:[...(l<x?[[l,x] as Interval]:[]),...(y<r?[[y,r] as Interval]:[])]);
  }
  return active;
}
const duration = (intervals: Interval[]) => Math.round(union(intervals).reduce((s,[a,b])=>s+b-a,0)/60000);
function workerIntervals(timer: Record<string,any>, technicianOnly=false): Interval[] | null {
  if (timer.status!=='complete' && timer.status!=='completed') return null;
  const end=timer.endedAt||timer.leftAt;
  if (!n(ms(timer.startedAt))||!n(ms(end))||ms(end)<ms(timer.startedAt)) return null;
  const windows=timer.participationWindows;
  if (windows!=null&&!Array.isArray(windows)) return null;
  // Legacy rejoin records without closed windows cannot establish the first stint.
  if (timer.addedMidTrip && timer.removedByUid && (!windows||windows.length<2)) return null;
  if (!windows?.length) return technicianOnly&&timer.participationRole==='helper'?[]:netIntervals(timer.joinedAt||timer.startedAt,end,timer.pauseBlocks);
  const out:Interval[]=[];
  for (const w of windows) {
    if (!record(w)||!n(ms(w.joinedAt))||!n(ms(w.leftAt))||ms(w.leftAt)<ms(w.joinedAt)||ms(w.joinedAt)<ms(timer.startedAt)||ms(w.leftAt)>ms(end)) return null;
    if (technicianOnly&&w.participationRole!=='technician'&&w.participationRole!=='helper') return null;
    if (technicianOnly&&w.participationRole==='helper') continue;
    const pieces=netIntervals(w.joinedAt,w.leftAt,timer.pauseBlocks);
    if (pieces===null) return null;
    out.push(...pieces);
  }
  // A missing first window is ambiguous. Do not silently omit work before a rejoin.
  if (Math.min(...windows.map((w:any)=>ms(w.joinedAt)))>ms(timer.startedAt)) return null;
  return out;
}
function historicalRawSchema(t:Record<string,any>):boolean {
  // September 2026 closeout stored unrounded trip timer in actualMinutes.
  // Modern closeouts instead store rounded worked hours there, so require the
  // legacy shape and corroborate it with closed timer records.
  return complete(t)&&t.timerState==='complete'&&t.submittedHoursAuthoritative==null&&t.closeoutHours==null&&t.crewHoursByUid==null&&t.timerElapsedMinutes==null&&n(t.actualMinutes)&&t.actualMinutes>0&&uid(t.crewConfirmed?.primaryTechUid);
}
function legacyPrimaryMinutes(t:Record<string,any>):number|null {
  const lead=(t.crewConfirmed||t.crew||{}).primaryTechUid;
  const timers=record(t.workerTimers)?t.workerTimers:{};
  if(!uid(lead))return null;
  if(record(timers[lead])){const intervals=workerIntervals(timers[lead]);return intervals===null?null:duration(intervals);}
  if(Object.keys(timers).length||(Array.isArray(t.crewChangeHistory)&&t.crewChangeHistory.length))return null;
  const intervals=netIntervals(t.actualStartAt||t.startedAt,t.actualEndAt||t.completedAt,t.pauseBlocks);
  return intervals===null?null:duration(intervals);
}
function corroboratedLegacyDuration(t:Record<string,any>, value:number|null):number|null {
  if(value===null)return null;
  // The historical closeout stored the longest active worker timer (not summed
  // employee hours). Allow one minute of rounding difference; otherwise review.
  if(historicalRawSchema(t)&&Math.abs(t.actualMinutes-value)>1)return null;
  return value;
}
export function readLegacyNetMinutes(t: Record<string,any>): number | null {
  if (!complete(t)) return null;
  const crew=t.crewConfirmed||t.crew||{}, lead=crew.primaryTechUid;
  const timers=record(t.workerTimers)?t.workerTimers:{};
  const changes=Array.isArray(t.crewChangeHistory)?t.crewChangeHistory:[];
  const transfer=Object.values(timers).some((v:any)=>v?.transferredLeadToUid)||changes.some((v:any)=>v?.transferredLeadToUid);
  if (transfer) {
    const required=new Set<string>([lead,crew.secondaryTechUid].filter(uid));
    for (const change of changes) if (uid(change?.transferredLeadToUid)) { required.add(change.transferredLeadToUid); if(uid(change.workerUid)) required.add(change.workerUid); }
    for (const [id, timer] of Object.entries(timers)) if (uid(timer?.transferredLeadToUid)) {required.add(id);required.add(timer.transferredLeadToUid);}
    if (!required.size||[...required].some(id=>!record(timers[id]))) return null;
    const intervals:Interval[]=[];
    for (const [id,timer] of Object.entries(timers)) {
      if (!record(timer)) return null;
      const role=timer.participationRole||(required.has(id)?'technician':null);
      const hasTechWindow=Array.isArray(timer.participationWindows)&&timer.participationWindows.some((w:any)=>w?.participationRole==='technician');
      if(role==='helper'&&!hasTechWindow&&!required.has(id)) continue;
      if(role!=='technician'&&!hasTechWindow) return null;
      const parts=workerIntervals({...timer,participationRole:role},true);
      if(parts===null) return null;
      intervals.push(...parts);
    }
    return corroboratedLegacyDuration(t,duration(intervals));
  }
  if (!uid(lead)) return null;
  if (Object.keys(timers).length) {
    if(!record(timers[lead]))return null;
    const minutes:number[]=[];
    for(const timer of Object.values(timers)){
      if(!record(timer))return null;
      const parts=workerIntervals(timer);if(parts===null)return null;
      minutes.push(duration(parts));
    }
    return corroboratedLegacyDuration(t,Math.max(...minutes));
  }
  return corroboratedLegacyDuration(t,legacyPrimaryMinutes(t));
}
export function readNetCrewDuration(trips: Record<string, any>[]): number | null {
  let minutes=0,count=0;
  for(const t of trips){
    if(ignored(t))continue;
    if(!complete(t))return null;
    const value=t.timerElapsedMinutes==null?readLegacyNetMinutes(t):t.timerElapsedMinutes;
    if(!n(value)||value<=0)return null;
    count++;minutes+=value;
  }
  return count&&n(minutes)?minutes/60:null;
}

// Only old completed records qualify. A contradictory newer authoritative closeout
// must stay pending rather than being silently replaced with payroll data.
export function needsLegacyPayroll(t: Record<string,any>): boolean {
  return !ignored(t)&&complete(t)&&t.submittedHoursAuthoritative==null&&!historicalRawSchema(t);
}
export type LegacyPayroll = {ticketId:string; byTrip:Record<string,Record<string,any>[]>};
function legacyHours(t:Record<string,any>, members:Set<string>, payroll?:LegacyPayroll): Record<string,number> | null {
  if(!payroll||!uid(t.id)||!Array.isArray(payroll.byTrip[t.id]))return null;
  const entries=payroll.byTrip[t.id];
  const hours:Record<string,number>=Object.create(null);
  const seen=new Set<string>();
  for(const e of entries){
    if(!record(e)||e.tripId!==t.id||e.serviceTicketId!==payroll.ticketId||e.category!=='service_ticket'||e.source!=='trip_completion'||!uid(e.employeeId)||!members.has(e.employeeId)||seen.has(e.employeeId)||e.active===false||['cancelled','deleted','void'].includes(e.entryStatus))return null;
    seen.add(e.employeeId);
    // Numeric hoursSource is the generated closeout amount in current DCFlow.
    // Old entries may only have hours. A locked/adjusted entry without the original
    // generated value is not proof of original working time.
    const value=nonneg(e.hoursSource)?e.hoursSource:(e.hoursSource==null&&e.hoursLocked!==true?e.hours:null);
    if(!nonneg(value))continue;
    hours[e.employeeId]=value;
  }
  return hours;
}
export function readTripHours(trips: Record<string, any>[], payroll?:LegacyPayroll) {
  let primary=0,crew=0,completed=0,legacyRecoveredTrips=0,primaryValid=true,crewValid=true,noMaterials=true;
  const warnings=new Set<string>();
  for(const t of trips){
    if(ignored(t))continue;
    if(!complete(t)){primaryValid=false;crewValid=false;noMaterials=false;warnings.add('Some linked trips are not complete.');continue;}
    completed++;
    const c=t.crewConfirmed||t.crew||{},lead=c.primaryTechUid;
    const members=new Set<string>([lead,c.helperUid,c.secondaryTechUid,c.secondaryHelperUid].filter(uid));
    for(const [id,timer] of Object.entries(t.workerTimers||{}) as [string,any][])if(timer?.addedMidTrip||timer?.removedByUid)members.add(id);
    const h=t.crewHoursByUid;
    let verified:Record<string,any>|null=null;
    if(t.submittedHoursAuthoritative===true){
      if(nonneg(t.closeoutHours)&&uid(lead)&&record(h)&&nonneg(h[lead])&&Math.abs(h[lead]-t.closeoutHours)<=0.000001)verified=h;
    } else if(t.submittedHoursAuthoritative==null&&uid(lead)&&!Object.values(t.workerTimers||{}).some((v:any)=>v?.transferredLeadToUid)&&!(Array.isArray(t.crewChangeHistory)&&t.crewChangeHistory.some((v:any)=>v?.transferredLeadToUid))) {
      if(historicalRawSchema(t)) {
        // Historical payroll was generated using a minimum billable hour. It is
        // not equivalent to elapsed work. Use closed historical timers instead.
        const leadMinutes=legacyPrimaryMinutes(t), net=readLegacyNetMinutes(t);
        if(n(leadMinutes)&&leadMinutes>0&&n(net)&&net>0&&leadMinutes<=net+1){
          verified=Object.create(null) as Record<string,number>;
          verified[lead]=leadMinutes/60;
          const timers=record(t.workerTimers)?t.workerTimers:{};
          // Do not guess that a helper worked the lead's entire visit.
          for(const id of members)if(id!==lead&&record(timers[id])){
            const parts=workerIntervals(timers[id]);if(parts!==null)verified[id]=duration(parts)/60;
          }
          if(Object.keys(timers).some(id=>!members.has(id)))crewValid=false;
          legacyRecoveredTrips++;
        }
      } else {
        const old=legacyHours(t,members,payroll);
        // Only corroborated submitted closeout hours qualify here. Older
        // billing-rounded payroll without a submitted closeout is not proof.
        if(old&&nonneg(old[lead])&&nonneg(t.closeoutHours)&&Math.abs(old[lead]-t.closeoutHours)<=0.000001&&(!record(h)||Object.entries(h).every(([id,value])=>nonneg(value)&&nonneg(old[id])&&Math.abs(value-old[id])<=0.000001))) {
          verified=old;legacyRecoveredTrips++;
        }
      }
    }
    if(!verified){primaryValid=false;crewValid=false;warnings.add('A trip lacks consistent authoritative primary closeout or verified historical worked hours.');}
    else {
      primary+=verified[lead];
      if([...members].some(id=>!Object.prototype.hasOwnProperty.call(verified,id)||!nonneg(verified[id]))||Object.entries(verified).some(([id,v])=>!members.has(id)||!nonneg(v))){crewValid=false;warnings.add('Per-worker hours are incomplete; informational revenue per employee-hour is unavailable.');}
      else crew+=Object.values(verified as Record<string,number>).reduce((a,b)=>a+b,0);
    }
    if(t.noMaterialsUsed!==true||(Array.isArray(t.materials)&&t.materials.length>0)||String(t.manualMaterialsNotes||'').trim()||t.additionalMaterialsDeclaration==='yes')noMaterials=false;
  }
  if(!completed){primaryValid=false;crewValid=false;noMaterials=false;warnings.add('No completed trips found.');}
  return {actualPrimaryHours:primaryValid?primary:null,actualCrewHours:primaryValid&&crewValid?crew:null,noMaterialsEvidence:noMaterials,legacyRecoveredTrips,warnings:[...warnings]};
}

// Use the positive invoice labor rate, not today's price. Convert negative labor
// dollars to equivalent hours at that rate. Keep shared-invoice allocation shares
// and cents unchanged. Multiple incompatible rates require review, not guessing.
export function prepareTpsLaborRows(rows:AllocationRow[]) {
  const labor=rows.filter(r=>r.kind==='labor');
  const positive=labor.filter(r=>r.cents>0&&r.laborMicros>0);
  const rate=(r:AllocationRow)=>r.cents*1e6/r.laborMicros; // cents per hour
  const same=(a:number,b:number)=>Math.abs(a-b)<=0.01;
  const rates:number[]=[];
  for(const row of positive)if(!rates.some(r=>same(r,rate(row))))rates.push(rate(row));
  let hoursVerified=true;
  const corrected=rows.map(row=>{
    if(row.kind!=='labor')return row;
    if(row.cents>0){if(row.laborMicros<=0)hoursVerified=false;return row;}
    if(row.cents===0){if(row.laborMicros!==0)hoursVerified=false;return row;}
    const matching=row.laborMicros<0?rates.filter(r=>same(r,rate(row))):[];
    const reference=rates.length===1?rates[0]:matching.length===1?matching[0]:null;
    if(reference===null||!n(reference)||reference<=0){hoursVerified=false;return row;}
    const equivalent=Math.round(row.cents*1e6/reference);
    if(!Number.isSafeInteger(equivalent)||Math.abs(equivalent)>Math.floor(Number.MAX_SAFE_INTEGER/10000)){hoursVerified=false;return row;}
    return {...row,laborMicros:equivalent};
  });
  return {rows:corrected,hoursVerified,referenceRate:rates.length===1?rates[0]/100:null};
}
export function readFinancialTotals(total: AllocationTotal | null): Pick<TPSInput,'netBilledLaborHours'|'netBilledLaborRevenue'|'billedMaterialRevenue'|'revenueExcludingTax'> {
  if(!total||![total.laborMicros,total.laborCents,total.materialCents,total.revenueCents].every(Number.isSafeInteger))return {netBilledLaborHours:null,netBilledLaborRevenue:null,billedMaterialRevenue:null,revenueExcludingTax:null};
  return {netBilledLaborHours:total.laborMicros/1e6,netBilledLaborRevenue:total.laborCents/100,billedMaterialRevenue:total.materialCents/100,revenueExcludingTax:total.revenueCents/100};
}
/** Defaults remain ambiguous. Management may confirm the original estimate. */
export function resolveEstimate(minutes: number | null, explicitReview: boolean | null): boolean {
  if(!n(minutes)||minutes<=0)return false;
  return explicitReview!==null?explicitReview:minutes!==240&&minutes!==60;
}
export function resolveNoMaterials(evidence: boolean, expectedSell: number | null, billedSell: number | null, verified: boolean, explicitReview: boolean | null): boolean {
  return explicitReview!==false&&evidence&&(expectedSell===null||expectedSell===0)&&verified&&billedSell===0;
}
