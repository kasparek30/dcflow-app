/** Phase 3A: pure, versioned TPS engine. No database, browser or Firebase dependencies. */
export const TPS_ENGINE_VERSION = '6.4' as const;
export const MATERIAL_TARGET_MARKUP = 0.30;
export const MATERIAL_MIN_MARKUP = 0.10;
export const TPS_WEIGHTS = { time: 25, labor: 30, materials: 25, quality: 20 } as const;
export type TPSComponent = keyof typeof TPS_WEIGHTS;
export type TPSStatus = 'scored' | 'provisional' | 'pending' | 'excluded';
export type TPSPolicy = {
  /** Base points per confirmed original-work callback and points per 100% rework ratio. */
  callbackPenalty: number | null;
  callbackReworkPenalty: number | null;
};
export type TPSCallback = { id: string; decision: 'original_work' | 'product_defect' | 'unrelated' | 'unsure'; crewDurationHours: number | null };
export type TPSInput = {
  eligibility: 'billable' | 'no_charge' | 'not_ready' | 'unknown';
  /** Confirmed job duration; unconfirmed defaults must never be scored. */
  expectedHours: number | null;
  estimateConfirmed: boolean;
  /** Sum of confirmed primary tech working hours across completed trips, not rounded billable hours. */
  actualPrimaryHours: number | null;
  /** All participating employees' confirmed hours, helpers included. */
  actualCrewHours: number | null;
  /** Net recorded trip timer duration, summed once per completed trip; never employee or billable hours. */
  actualCrewDurationHours: number | null;
  billingStatus: 'verified' | 'missing' | 'allocation_pending' | 'classification_pending';
  /** Credit-adjusted labor hours at the invoice labor rate(s), not raw signed quantities. */
  netBilledLaborHours: number | null;
  grossBilledLaborHours?: number | null;
  laborCreditAmount?: number | null;
  laborReferenceRate?: number | null;
  legacyRecoveredTrips?: number;
  netBilledLaborRevenue: number | null;
  expectedMaterialSell: number | null;
  companyMaterialCost: number | null;
  billedMaterialRevenue: number | null;
  /** Explicitly confirmed no-materials job (not inferred from missing rows). */
  noMaterialsConfirmed: boolean;
  revenueExcludingTax: number | null;
  equipmentRevenue?: number | null; // informational, excluded from material and labor scoring
  /** Null means the callback query/link verification has not completed. Empty means verified, none found. */
  callbacks: TPSCallback[] | null;
};
export type TPSPart = { key: TPSComponent; max: number; points: number | null; reason: string };
export type TPSResult = {
  engineVersion: typeof TPS_ENGINE_VERSION;
  status: TPSStatus;
  /** Only supplied for a fully scored ticket; never rank pending or provisional totals. */
  score: number | null;
  knownPoints: number;
  evaluatedMax: number;
  parts: TPSPart[];
  blockers: string[];
  metrics: { timeEfficiency: number | null; laborRealization: number | null; materialRecovery: number | null; materialMarkup: number | null; materialGrossProfit: number | null; revenuePerCrewHour: number | null; confirmedCallbacks: number | null; unresolvedCallbacks: number | null; reworkHours: number | null; reworkRatio: number | null; qualityPenalty: number | null };
};
const finite = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const nonnegative = (x: unknown): x is number => finite(x) && x >= 0;
const positive = (x: unknown): x is number => finite(x) && x > 0;
const round = (x: number) => Math.round(x * 100) / 100;
const ratio = (a: number, b: number): number | null => { const v = a / b; return finite(v) ? v : null; };
const pointsFor = (r: number, weight: number) => round(Math.max(0, Math.min(1, r)) * weight);
const decisions = new Set(['original_work','product_defect','unrelated','unsure']);

export function calculateTPS(input: TPSInput, policy: TPSPolicy): TPSResult {
  const parts: TPSPart[] = [];
  const blockers: string[] = [];
  const metrics: TPSResult['metrics'] = { timeEfficiency: null, laborRealization: null, materialRecovery: null, materialMarkup: null, materialGrossProfit: null, revenuePerCrewHour: null, confirmedCallbacks: null, unresolvedCallbacks: null, reworkHours: null, reworkRatio: null, qualityPenalty: null };
  const add = (key: TPSComponent, points: number | null, reason: string, block = points === null) => {
    parts.push({ key, max: TPS_WEIGHTS[key], points, reason });
    if (block) blockers.push(reason);
  };
  const finish = (status?: TPSStatus): TPSResult => {
    const evaluatedMax = parts.reduce((s,p)=>s + (p.points === null ? 0 : p.max),0);
    const knownPoints = round(parts.reduce((s,p)=>s+(p.points ?? 0),0));
    const resolved = status ?? (blockers.length ? (evaluatedMax > 0 ? 'provisional' : 'pending') : 'scored');
    return { engineVersion: TPS_ENGINE_VERSION, status: resolved, score: resolved === 'scored' ? knownPoints : null, knownPoints, evaluatedMax, parts, blockers, metrics };
  };
  if (input.eligibility !== 'billable') {
    const excluded = input.eligibility === 'no_charge';
    const reason = excluded ? 'No-charge recovery/courtesy/warranty/internal work: track separately, do not rank as a billable ticket.' : 'Ticket is not verified as eligible for scoring.';
    for (const key of Object.keys(TPS_WEIGHTS) as TPSComponent[]) add(key,null,reason,false);
    blockers.push(reason);
    return finish(excluded ? 'excluded' : 'pending');
  }
  const primary = input.actualPrimaryHours;
  const crew = input.actualCrewHours;
  const consistentHours = !(nonnegative(primary) && nonnegative(crew) && crew + 0.000001 < primary);
  if (!input.estimateConfirmed || !positive(input.expectedHours)) add('time',null,'Recorded estimate is missing or ambiguous; review the original expected duration.');
  else if (!positive(primary) || !consistentHours) add('time',null,'Primary technician hours are missing, zero or inconsistent with crew hours.');
  else {
    metrics.timeEfficiency = ratio(input.expectedHours, primary);
    add('time',metrics.timeEfficiency === null ? null : pointsFor(metrics.timeEfficiency,25), 'Expected duration divided by confirmed primary working hours, capped at 25.');
  }
  const billingProblem = input.billingStatus === 'allocation_pending' ? 'Shared invoice allocation requires review.' : input.billingStatus === 'classification_pending' ? 'Invoice line classification requires review.' : 'Verified invoice data is missing.';
  if (input.billingStatus !== 'verified') {
    add('labor',null,billingProblem); add('materials',null,billingProblem);
  } else {
    if (!positive(primary) || !consistentHours || !finite(input.netBilledLaborHours) || !finite(input.netBilledLaborRevenue)) add('labor',null,'Verified net billed labor or actual primary hours are missing or inconsistent.');
    else {
      metrics.laborRealization = ratio(input.netBilledLaborHours, primary);
      add('labor',metrics.laborRealization === null ? null : pointsFor(metrics.laborRealization,30),'Credit-adjusted labor-equivalent hours divided by confirmed primary working hours, capped at 30. Pricing credits reduce ticket revenue recovery, not recorded work.');
    }
    const cost=input.companyMaterialCost, billed=input.billedMaterialRevenue;
    if (!nonnegative(cost) || !finite(billed)) add('materials',null,'Company material cost or verified billed material revenue is missing.');
    else {
      metrics.materialGrossProfit=round(billed-cost);
      if(cost===0) {
        if(billed===0) add('materials',25,'Explicit zero company cost and zero billed materials.');
        else add('materials',null,'Zero company cost with nonzero billed materials requires cost review.');
      } else {
        metrics.materialMarkup=ratio(billed-cost,cost);
        metrics.materialRecovery=ratio(billed,cost*(1+MATERIAL_TARGET_MARKUP));
        add('materials',metrics.materialRecovery===null?null:pointsFor(metrics.materialRecovery,25),'Actual billed material revenue divided by company cost plus 30% target markup, capped at 25.');
      }
    }
    // Informational only: helper participation and revenue per employee-hour do not award points.
    if (positive(crew) && consistentHours && finite(input.revenueExcludingTax)) metrics.revenuePerCrewHour = ratio(input.revenueExcludingTax,crew);
  }
  if (!Array.isArray(input.callbacks) || input.callbacks.some(c => !c || typeof c.id !== 'string' || !c.id.trim() || !decisions.has(c.decision)) || new Set(input.callbacks.map(c=>c.id)).size !== input.callbacks.length) add('quality',null,'Callback links/reviews are missing, invalid or duplicated.');
  else {
    const attributable = input.callbacks.filter(c=>c.decision==='original_work');
    metrics.confirmedCallbacks = attributable.length;
    metrics.unresolvedCallbacks = input.callbacks.filter(c=>c.decision==='unsure').length;
    // Never substitute payroll, rounded closeout, billable hours or missing durations.
    if (attributable.every(c=>positive(c.crewDurationHours))) {
      const total = attributable.reduce((s,c)=>s+c.crewDurationHours!,0);
      if (finite(total)) metrics.reworkHours = total;
    }
    if (metrics.reworkHours !== null && positive(input.actualCrewDurationHours)) metrics.reworkRatio = ratio(metrics.reworkHours,input.actualCrewDurationHours);
    if (metrics.unresolvedCallbacks > 0) add('quality',null,'One or more callbacks await management determination.');
    else if (!attributable.length) {
      metrics.qualityPenalty=0;
      add('quality',20,'No confirmed workmanship callbacks.');
    } else if (metrics.reworkHours === null || metrics.reworkRatio === null) add('quality',null,'Original or attributable callback net trip timer duration is missing or invalid; review trip records.');
    else if (!nonnegative(policy.callbackPenalty) || policy.callbackPenalty > 20 || !nonnegative(policy.callbackReworkPenalty) || policy.callbackReworkPenalty > 20) add('quality',null,'Management must approve both callback penalty weights (0–20 points each).');
    else {
      const deduction=Math.min(20,attributable.length*policy.callbackPenalty+metrics.reworkRatio*policy.callbackReworkPenalty);
      const quality=round(20-deduction);
      metrics.qualityPenalty=round(20-quality);
      add('quality',quality,'20 points less the base penalty per confirmed workmanship callback and the rework-duration ratio penalty, capped at 20 deducted.');
    }
  }
  // Deduplicate reasons, retaining their original order. No normalization of partial scores.
  blockers.splice(0,blockers.length,...new Set(blockers));
  return finish();
}
