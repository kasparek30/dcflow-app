import type { DailyCrewOverride } from "../types/daily-crew-override";

export type CrewHelper = { uid: string; defaultPairedTechUid?: string | null };

// Incoming daily assignments first, then unaffected regular/project helpers.
// A reassigned helper is removed from the original crew on that date only.
export function resolveDailyHelpers<T extends CrewHelper>(args: {
  date: string;
  primaryUid: string;
  secondaryUid?: string;
  helpers: readonly T[];
  overrides: readonly DailyCrewOverride[];
  baselineIds?: readonly string[];
}): T[] {
  if (!args.primaryUid) return [];
  const leads = new Set([args.primaryUid, args.secondaryUid].filter(Boolean));
  const byUid = new Map(args.helpers.map(h => [h.uid, h]));
  const assignments = new Map<string, Set<string>>();
  for (const row of args.overrides) {
    if (!row.active || row.date !== args.date || !row.helperUid || !row.assignedTechUid) continue;
    const targets = assignments.get(row.helperUid) || new Set<string>();
    targets.add(row.assignedTechUid);
    assignments.set(row.helperUid, targets);
  }
  const result: T[] = [];
  const add = (uid: string) => {
    const helper = byUid.get(uid);
    if (!helper || leads.has(uid) || result.some(h => h.uid === uid)) return;
    const targets = assignments.get(uid);
    if (targets && (targets.size !== 1 || ![...targets].some(t => leads.has(t)))) return;
    result.push(helper);
  };
  for (const lead of [args.primaryUid, args.secondaryUid]) {
    if (!lead) continue;
    for (const helper of args.helpers) {
      if (assignments.get(helper.uid)?.has(lead)) add(helper.uid);
    }
  }
  const defaults = args.baselineIds ?? [args.primaryUid, args.secondaryUid].flatMap(lead =>
    lead ? args.helpers.filter(h => h.defaultPairedTechUid === lead).map(h => h.uid) : []);
  defaults.forEach(add);
  return result;
}

export function sameHelperSlots(expected: readonly CrewHelper[], first: string, second: string) {
  return (expected[0]?.uid || "") === first && (expected[1]?.uid || "") === second;
}
