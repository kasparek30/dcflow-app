// Phase 3B: deterministic translation of stored service closeout and invoice data.
import type { TPSInput, TPSPolicy } from './tps-score';
import type { AllocationTotal } from './tps-invoice-allocation';
const n = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const nonneg = (v: unknown): v is number => n(v) && v >= 0;
export const validPolicy = (v: unknown): v is TPSPolicy => {
  if (!v || typeof v !== 'object') return false;
  const p = v as TPSPolicy;
  return nonneg(p.callbackPenalty) && p.callbackPenalty <= 20 && nonneg(p.callbackReworkPenalty) && p.callbackReworkPenalty <= 20;
};
/** Service closeout retains net active minutes in timerElapsedMinutes separately
 * from actualMinutes (which is rounded closeout hours * 60). Do not guess from
 * scheduled, billed, payroll, or per-worker durations. Each trip counts once. */
export function readNetCrewDuration(trips: Record<string, any>[]): number | null {
  let minutes = 0, count = 0;
  for (const t of trips) {
    if (t.active === false || t.status === 'cancelled') continue;
    if (!['complete','completed'].includes(t.status) || !n(t.timerElapsedMinutes) || t.timerElapsedMinutes <= 0) return null;
    count++;
    minutes += t.timerElapsedMinutes;
  }
  return count && Number.isFinite(minutes) ? minutes / 60 : null;
}
export function readTripHours(trips: Record<string, any>[]) {
  let primary = 0, crew = 0, completed = 0, primaryValid = true, crewValid = true, noMaterials = true;
  const warnings = new Set<string>();
  for (const t of trips) {
    if (t.active === false || t.status === 'cancelled') continue;
    if (!['complete','completed'].includes(t.status)) { primaryValid=false; crewValid=false; noMaterials=false; warnings.add('Some linked trips are not complete.'); continue; }
    completed++;
    const c = t.crewConfirmed || t.crew || {};
    const lead = c.primaryTechUid;
    const members = new Set<string>([lead,c.helperUid,c.secondaryTechUid,c.secondaryHelperUid].filter((u):u is string=>typeof u==='string' && !!u));
    for (const [uid,timer] of Object.entries(t.workerTimers || {}) as [string,any][]) if (timer?.addedMidTrip || timer?.removedByUid) members.add(uid);
    const h = t.crewHoursByUid;
    // This is the confirmed, rounded worked/payroll time stored by DCFlow's closeout.
    // Do not substitute the customer billable minimum or raw unapproved timer.
    if (t.submittedHoursAuthoritative !== true || !nonneg(t.closeoutHours) || typeof lead !== 'string' || !lead || !h || typeof h !== 'object' || Array.isArray(h) || !nonneg(h[lead]) || Math.abs(h[lead]-t.closeoutHours)>0.000001) {
      primaryValid=false; crewValid=false; warnings.add('A trip lacks consistent authoritative primary closeout hours.');
    } else {
      primary += h[lead];
      if ([...members].some(uid=>!Object.prototype.hasOwnProperty.call(h,uid)||!nonneg(h[uid])) || Object.entries(h).some(([uid,v])=>!members.has(uid)||!nonneg(v))) {
        crewValid=false; warnings.add('Per-worker hours are incomplete; informational revenue per employee-hour is unavailable.');
      } else crew += Object.values(h as Record<string,number>).reduce((a,b)=>a+b,0);
    }
    // Conservative: zero-material confirmation requires unambiguous closeout declarations.
    if (t.noMaterialsUsed !== true || (Array.isArray(t.materials) && t.materials.length>0) || String(t.manualMaterialsNotes || '').trim() || t.additionalMaterialsDeclaration === 'yes') noMaterials=false;
  }
  if (!completed) { primaryValid=false; crewValid=false; noMaterials=false; warnings.add('No completed trips found.'); }
  return {actualPrimaryHours:primaryValid?primary:null, actualCrewHours:primaryValid&&crewValid?crew:null, noMaterialsEvidence:noMaterials, warnings:[...warnings]};
}
export function readFinancialTotals(total: AllocationTotal | null): Pick<TPSInput,'netBilledLaborHours'|'netBilledLaborRevenue'|'billedMaterialRevenue'|'revenueExcludingTax'> {
  if (!total || ![total.laborMicros,total.laborCents,total.materialCents,total.revenueCents].every(Number.isSafeInteger)) return {netBilledLaborHours:null,netBilledLaborRevenue:null,billedMaterialRevenue:null,revenueExcludingTax:null};
  return {netBilledLaborHours:total.laborMicros/1e6,netBilledLaborRevenue:total.laborCents/100,billedMaterialRevenue:total.materialCents/100,revenueExcludingTax:total.revenueCents/100};
}

/** Existing forms default to 240 minutes, and field-created separate requests to 60.
 * A non-default persisted positive duration is accepted as scheduling evidence,
 * not proof of when the estimate was set. Management can review exceptions. */
export function resolveEstimate(minutes: number | null, explicitReview: boolean | null): boolean {
  if (!n(minutes) || minutes <= 0) return false;
  return explicitReview !== null ? explicitReview : minutes !== 240 && minutes !== 60;
}
export function resolveNoMaterials(evidence: boolean, expectedSell: number | null, billedSell: number | null, verified: boolean, explicitReview: boolean | null): boolean {
  return explicitReview !== false && evidence && (expectedSell === null || expectedSell === 0) && verified && billedSell === 0;
}
