// Pure allocation math, used by both browser and server. No Firebase imports.
export type AllocationKind = "labor" | "materials" | "other" | "discount" | "tax";
export type AllocationRow = { id: string; label: string; kind: AllocationKind; cents: number; laborMicros: number };
export type AllocationTicket = { id: string; code: string; issue: string; expectedHours: number | null; expectedMaterials: number | null };
export type AllocationShares = Record<string, number[]>;
export type AllocationTotal = { ticketId: string; laborMicros: number; laborCents: number; materialCents: number; otherCents: number; discountCents: number; taxCents: number; revenueCents: number; totalCents: number };
export type AllocationView = { docNumber: string; status: "pending" | "allocated"; revision: string; tickets: AllocationTicket[]; rows: AllocationRow[]; shares: AllocationShares | null; lastSavedAt: string | null; reviewNote: string | null };

export function parseShare(value: string): number | null {
  if (!/^\d{1,3}(?:\.\d{1,2})?$/.test(value.trim())) return null;
  const result = Math.round(Number(value) * 100);
  return result >= 0 && result <= 10000 ? result : null;
}

// Largest-remainder allocation in integer cents or millionths of an hour.
// Negative values are apportioned by magnitude, then their sign is restored.
export function splitUnits(total: number, shares: number[]): number[] {
  if (!Number.isSafeInteger(total) || Math.abs(total) > Math.floor(Number.MAX_SAFE_INTEGER / 10000) ||
      !shares.length || shares.some(x => !Number.isInteger(x) || x < 0 || x > 10000) ||
      shares.reduce((a,b) => a+b, 0) !== 10000) throw new Error("Every line must be allocated exactly 100%.");
  const magnitude = Math.abs(total);
  const base = shares.map(x => Math.floor(magnitude * x / 10000));
  const remaining = magnitude - base.reduce((a,b) => a+b, 0);
  const order = shares.map((x,i) => ({ i, remainder: (magnitude * x) % 10000 })).sort((a,b) => b.remainder-a.remainder || a.i-b.i);
  for (let i=0; i<remaining; i++) base[order[i].i]++;
  return base.map(x => x === 0 ? 0 : Math.sign(total) * x);
}
export function calculateAllocation(rows: AllocationRow[], ids: string[], shares: AllocationShares): AllocationTotal[] {
  if (ids.length < 2 || ids.length > 20 || new Set(ids).size !== ids.length || !rows.length || rows.length > 100 || new Set(rows.map(r => r.id)).size !== rows.length) throw new Error("Invalid allocation rows or linked tickets.");
  if (!shares || typeof shares !== "object" || Array.isArray(shares) || Object.keys(shares).length !== rows.length) throw new Error("Allocate every invoice line.");
  const result: AllocationTotal[] = ids.map(ticketId => ({ ticketId, laborMicros: 0, laborCents: 0, materialCents: 0, otherCents: 0, discountCents: 0, taxCents: 0, revenueCents: 0, totalCents: 0 }));
  for (const row of rows) {
    const values = shares[row.id];
    if (!Array.isArray(values) || values.length !== ids.length) throw new Error(`Allocate every ticket on ${row.label}.`);
    const cents = splitUnits(row.cents, values), hours = splitUnits(row.laborMicros, values);
    result.forEach((r,i) => {
      if (row.kind === "labor") { r.laborCents += cents[i]; r.laborMicros += hours[i]; }
      else if (row.kind === "materials") r.materialCents += cents[i];
      else if (row.kind === "other") r.otherCents += cents[i];
      else if (row.kind === "discount") r.discountCents += cents[i];
      else if (row.kind === "tax") r.taxCents += cents[i];
    });
  }
  for (const r of result) {
    r.revenueCents = r.laborCents + r.materialCents + r.otherCents + r.discountCents;
    r.totalCents = r.revenueCents + r.taxCents;
    if (Object.values(r).some(v => typeof v === "number" && !Number.isSafeInteger(v))) throw new Error("Allocation exceeds safe numeric precision.");
  }
  return result;
}
