// Callback management: separate net crew duration from employee labor hours.
import { readNetCrewDuration } from "./tps-source-inputs";
export const CALLBACK_DECISIONS = {
  unsure: "Pending review / unsure",
  original_work: "Attributable to original work",
  product_defect: "Product or manufacturer defect",
  unrelated: "Unrelated issue",
} as const;
export type CallbackDecision = keyof typeof CALLBACK_DECISIONS;
export type CallbackCost = { completedTrips: number; netCrewDurationHours: number | null; knownCrewHours: number; crewHoursComplete: boolean; knownMaterialCost: number; materialCostComplete: boolean; warnings: string[] };
export type CallbackCase = { ticketId: string; code: string; issue: string; initialAttribution: string; note: string; decision: CallbackDecision; reviewNote: string; reviewedAt: string | null; reviewedByName: string | null; revision: string; cost: CallbackCost };
export type CallbackView = { originalTicketId: string; originalCode: string; cases: CallbackCase[] };
const num = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x >= 0;
export function summarizeCallbackTrips(trips: Record<string, any>[]): CallbackCost {
  let completedTrips = 0, knownCrewHours = 0, knownMaterialCost = 0;
  let crewHoursComplete = true, materialCostComplete = true;
  const warnings = new Set<string>();
  const seenSupplier = new Set<string>();
  for (const t of trips) {
    if (t.active === false || t.status === "cancelled") continue;
    if (!["complete", "completed"].includes(t.status)) {
      crewHoursComplete = materialCostComplete = false; warnings.add("Some trips are not complete."); continue;
    }
    completedTrips++;
    const crew = t.crewConfirmed || t.crew || {};
    const expected = new Set<string>([crew.primaryTechUid, crew.helperUid, crew.secondaryTechUid, crew.secondaryHelperUid].filter((u): u is string => typeof u === "string" && !!u));
    for (const [uid, timer] of Object.entries(t.workerTimers || {}) as [string, any][]) if (timer?.addedMidTrip || timer?.removedByUid) expected.add(uid);
    const h = t.crewHoursByUid;
    if (!h || typeof h !== "object" || Array.isArray(h) || !Object.keys(h).length || [...expected].some(uid => !num(h[uid])) || Object.values(h).some(v => !num(v))) {
      crewHoursComplete = false; warnings.add("One or more trips have incomplete per-worker hours.");
    }
    if (h && typeof h === "object" && !Array.isArray(h)) for (const v of Object.values(h)) if (num(v)) knownCrewHours += v;
    const materials = Array.isArray(t.materials) ? t.materials : [];
    if (String(t.manualMaterialsNotes || "").trim() || t.additionalMaterialsDeclaration === "yes") {
      materialCostComplete = false; warnings.add("Manual/additional materials may have unrecorded costs.");
    }
    if (!materials.length && t.noMaterialsUsed !== true) {
      materialCostComplete = false; warnings.add("No confirmed material usage for a completed trip.");
    }
    let importedIndex = 0;
    for (const m of materials) {
      if (!m || typeof m !== "object") { materialCostComplete = false; continue; }
      const imported = m.imported || m.source === "supplier_invoice";
      const key = imported ? String(m.supplierLineKey || m.id || [m.supplierInvoiceId || m.supplierInvoiceNumber || "", m.poCode || "", m.supplierSku || "", m.name, importedIndex].join("|")) : "";
      if (imported) importedIndex++;
      const qty = imported ? t.importedMaterialUsage?.[key] ?? m.qtyUsed : m.qty;
      if (!num(qty) || (imported && (!num(m.qty) || qty > m.qty))) { materialCostComplete = false; warnings.add("Some material quantities are unverified."); continue; }
      if (!qty) continue;
      if (t.noMaterialsUsed === true || (imported && t.poMaterialsReviewedAtCloseout !== true)) { materialCostComplete = false; warnings.add("Material usage requires review."); }
      if (imported) {
        if (!m.supplierLineKey) { materialCostComplete = false; warnings.add("Some supplier lines lack a stable identity."); }
        else if (seenSupplier.has(String(m.supplierLineKey))) { materialCostComplete = false; warnings.add("Repeated supplier line excluded; review usage to avoid double counting."); continue; }
        else seenSupplier.add(String(m.supplierLineKey));
      }
      if (!num(m.unitCost)) { materialCostComplete = false; warnings.add("Some used materials have no recorded unit cost."); continue; }
      knownMaterialCost += qty * m.unitCost;
    }
  }
  if (!completedTrips) { crewHoursComplete = materialCostComplete = false; warnings.add("No completed callback trips found."); }
  const netCrewDurationHours=readNetCrewDuration(trips);
  if(netCrewDurationHours===null) warnings.add("Net crew timer duration is missing or incomplete; quality penalty may require review.");
  return { completedTrips, netCrewDurationHours, knownCrewHours: Math.round(knownCrewHours * 10000)/10000, crewHoursComplete, knownMaterialCost: Math.round(knownMaterialCost * 100)/100, materialCostComplete, warnings: [...warnings] };
}
