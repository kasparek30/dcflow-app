/** Phase 3A: pure, versioned TPS engine. No database, browser or Firebase dependencies. */
export const TPS_ENGINE_VERSION = '3A.1' as const;
export const TPS_WEIGHTS = { time: 25, labor: 20, materials: 20, revenue: 15, quality: 20 } as const;
export type TPSComponent = keyof typeof TPS_WEIGHTS;
export type TPSStatus = 'scored' | 'provisional' | 'pending' | 'excluded';
export type TPSPolicy = {
  /** Management-selected target, NOT necessarily the customer hourly labor rate. */
  revenuePerCrewHourTarget: number | null;
  /** Configurable draft penalty per manager-confirmed original-work callback. */
  callbackPenalty: number | null;
};
export type TPSCallback = { id: string; decision: 'original_work' | 'product_defect' | 'unrelated' | 'unsure' };
export type TPSInput = {
  eligibility: 'billable' | 'no_charge' | 'not_ready' | 'unknown';
  /** Confirmed job duration; unconfirmed defaults must never be scored. */
  expectedHours: number | null;
  estimateConfirmed: boolean;
  /** Sum of confirmed primary tech working hours across completed trips, not rounded billable hours. */
  actualPrimaryHours: number | null;
  /** All participating employees' confirmed hours, helpers included. */
  actualCrewHours: number | null;
  billingStatus: 'verified' | 'missing' | 'allocation_pending' | 'classification_pending';
  netBilledLaborHours: number | null;
  netBilledLaborRevenue: number | null;
  expectedMaterialSell: number | null;
  billedMaterialRevenue: number | null;
  /** Explicitly confirmed no-materials job (not inferred from missing rows). */
  noMaterialsConfirmed: boolean;
  revenueExcludingTax: number | null;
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
  metrics: { timeEfficiency: number | null; laborRealization: number | null; materialRecovery: number | null; revenuePerCrewHour: number | null; confirmedCallbacks: number | null; unresolvedCallbacks: number | null };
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
  const metrics: TPSResult['metrics'] = { timeEfficiency: null, laborRealization: null, materialRecovery: null, revenuePerCrewHour: null, confirmedCallbacks: null, unresolvedCallbacks: null };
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
  if (!input.estimateConfirmed || !positive(input.expectedHours)) add('time',null,'Confirm a positive expected duration before scoring time.');
  else if (!positive(primary) || !consistentHours) add('time',null,'Primary technician hours are missing, zero or inconsistent with crew hours.');
  else {
    metrics.timeEfficiency = ratio(input.expectedHours, primary);
    add('time',metrics.timeEfficiency === null ? null : pointsFor(metrics.timeEfficiency,25), 'Expected duration divided by confirmed primary working hours, capped at 25.');
  }
  const billingProblem = input.billingStatus === 'allocation_pending' ? 'Shared invoice allocation requires review.' : input.billingStatus === 'classification_pending' ? 'Invoice line classification requires review.' : 'Verified invoice data is missing.';
  if (input.billingStatus !== 'verified') {
    add('labor',null,billingProblem); add('materials',null,billingProblem); add('revenue',null,billingProblem);
  } else {
    if (!positive(primary) || !consistentHours || !finite(input.netBilledLaborHours) || !finite(input.netBilledLaborRevenue)) add('labor',null,'Verified net billed labor or actual primary hours are missing or inconsistent.');
    else {
      metrics.laborRealization = ratio(input.netBilledLaborHours, primary);
      add('labor',metrics.laborRealization === null ? null : pointsFor(metrics.laborRealization,20),'Net billed labor hours divided by actual primary hours, capped at 20. Credits reduce net hours.');
    }
    if (!nonnegative(input.expectedMaterialSell) || !finite(input.billedMaterialRevenue)) add('materials',null,'Verified expected material sell or billed material revenue is missing.');
    else if (input.expectedMaterialSell === 0) {
      if (input.noMaterialsConfirmed && input.billedMaterialRevenue === 0) add('materials',20,'Confirmed no-materials job: no material revenue to recover.');
      else add('materials',null,'Zero material expectation requires explicit review of actual material use and billing.');
    } else if (input.noMaterialsConfirmed) add('materials',null,'Confirmed no-materials flag conflicts with a positive material expectation.');
    else {
      metrics.materialRecovery = ratio(input.billedMaterialRevenue,input.expectedMaterialSell);
      add('materials',metrics.materialRecovery === null ? null : pointsFor(metrics.materialRecovery,20),'Billed material revenue divided by expected material sell, capped at 20.');
    }
    if (!positive(crew) || !consistentHours || !finite(input.revenueExcludingTax)) add('revenue',null,'Verified total crew hours or tax-exclusive revenue are missing or inconsistent.');
    else {
      metrics.revenuePerCrewHour = ratio(input.revenueExcludingTax,crew);
      if (!positive(policy.revenuePerCrewHourTarget)) add('revenue',null,'Management must set a positive revenue-per-crew-hour target.');
      else {
        const r = metrics.revenuePerCrewHour === null ? null : ratio(metrics.revenuePerCrewHour,policy.revenuePerCrewHourTarget);
        add('revenue',r === null ? null : pointsFor(r,15),'Tax-exclusive revenue per total crew hour divided by the selected target, capped at 15.');
      }
    }
  }
  if (!Array.isArray(input.callbacks) || input.callbacks.some(c => !c || typeof c.id !== 'string' || !c.id.trim() || !decisions.has(c.decision)) || new Set(input.callbacks.map(c=>c.id)).size !== input.callbacks.length) add('quality',null,'Callback links/reviews are missing, invalid or duplicated.');
  else {
    metrics.confirmedCallbacks = input.callbacks.filter(c=>c.decision==='original_work').length;
    metrics.unresolvedCallbacks = input.callbacks.filter(c=>c.decision==='unsure').length;
    if (metrics.unresolvedCallbacks > 0) add('quality',null,'One or more callbacks await management determination.');
    else if (metrics.confirmedCallbacks > 0 && (!finite(policy.callbackPenalty) || policy.callbackPenalty < 0 || policy.callbackPenalty > 20)) add('quality',null,'Management must select a callback penalty between 0 and 20 points.');
    else add('quality',round(Math.max(0,20 - (metrics.confirmedCallbacks === 0 ? 0 : metrics.confirmedCallbacks * (policy.callbackPenalty ?? 0)))),'20 points less the selected penalty per confirmed original-work callback; product defects and unrelated issues are not penalized.');
  }
  // Deduplicate reasons, retaining their original order. No normalization of partial scores.
  blockers.splice(0,blockers.length,...new Set(blockers));
  return finish();
}
