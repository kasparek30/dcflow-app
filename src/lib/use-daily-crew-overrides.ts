"use client";

import { useEffect, useState } from "react";
import { collection, getDocsFromServer, onSnapshot, query, where } from "firebase/firestore";
import { db } from "./firebase";
import type { DailyCrewOverride } from "../types/daily-crew-override";

function overridesQuery(date: string) {
  return query(collection(db, "dailyCrewOverrides"), where("date", "==", date));
}
function parseOverride(id: string, data: Record<string, unknown>): DailyCrewOverride {
  return { id, date: String(data.date ?? ""), helperUid: String(data.helperUid ?? ""),
    assignedTechUid: String(data.assignedTechUid ?? ""), active: Boolean(data.active ?? true) };
}
export async function fetchDailyCrewOverrides(date: string): Promise<DailyCrewOverride[]> {
  if (!date) return [];
  const snap = await getDocsFromServer(overridesQuery(date));
  return snap.docs.map(d => parseOverride(d.id, d.data()));
}
type State = { date: string; rows: DailyCrewOverride[]; ready: boolean; error: string };
const empty: State = { date: "", rows: [], ready: false, error: "" };
export function useDailyCrewOverrides(date: string, enabled: boolean) {
  const [state, setState] = useState<State>(empty);
  useEffect(() => {
    if (!enabled || !date) { setState(empty); return; }
    setState({ ...empty, date });
    return onSnapshot(overridesQuery(date), { includeMetadataChanges: true }, snap => {
      setState({ date, rows: snap.docs.map(d => parseOverride(d.id, d.data())),
        ready: !snap.metadata.fromCache && !snap.metadata.hasPendingWrites, error: "" });
    }, err => setState({ ...empty, date, error: err.message || "Unable to load daily crew." }));
  }, [date, enabled]);
  return enabled && state.date === date ? state : empty;
}
