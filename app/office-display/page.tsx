// app/office-display/page.tsx
"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  where,
} from "firebase/firestore";
import {
  Alert,
  Box,
  Button,
  Chip,
  Paper,
  Stack,
  Typography,
} from "@mui/material";
import { alpha, useTheme } from "@mui/material/styles";
import CalendarMonthRoundedIcon from "@mui/icons-material/CalendarMonthRounded";
import ChevronLeftRoundedIcon from "@mui/icons-material/ChevronLeftRounded";
import ChevronRightRoundedIcon from "@mui/icons-material/ChevronRightRounded";
import GroupsRoundedIcon from "@mui/icons-material/GroupsRounded";
import HandymanRoundedIcon from "@mui/icons-material/HandymanRounded";
import LocationOnRoundedIcon from "@mui/icons-material/LocationOnRounded";
import RefreshRoundedIcon from "@mui/icons-material/RefreshRounded";
import ScheduleRoundedIcon from "@mui/icons-material/ScheduleRounded";
import CampaignRoundedIcon from "@mui/icons-material/CampaignRounded";
import AssignmentLateRoundedIcon from "@mui/icons-material/AssignmentLateRounded";
import BeachAccessRoundedIcon from "@mui/icons-material/BeachAccessRounded";
import CelebrationRoundedIcon from "@mui/icons-material/CelebrationRounded";
import FiberManualRecordRoundedIcon from "@mui/icons-material/FiberManualRecordRounded";
import PauseCircleRoundedIcon from "@mui/icons-material/PauseCircleRounded";
import ProtectedPage from "../../components/ProtectedPage";
import { useAuthContext } from "../../src/context/auth-context";
import { db } from "../../src/lib/firebase";
import {
  getWorkerTimer,
  type CrewChangeHistoryEntry,
  type WorkerTimersByUid,
} from "../../src/lib/worker-trip-timers";

type TechRow = { uid: string; name: string };

type TripCrew = {
  primaryTechUid?: string | null;
  primaryTechName?: string | null;
  helperUid?: string | null;
  helperName?: string | null;
  secondaryTechUid?: string | null;
  secondaryTechName?: string | null;
  secondaryHelperUid?: string | null;
  secondaryHelperName?: string | null;
};

type TripLink = {
  serviceTicketId?: string | null;
  projectId?: string | null;
  projectStageKey?: string | null;
};

type TripDoc = {
  id: string;
  active: boolean;
  type?: "service" | "project" | string;
  status?: string;
  date?: string;
  timeWindow?: "am" | "pm" | "all_day" | "custom" | string;
  startTime?: string;
  endTime?: string;
  crew?: TripCrew | null;
  crewConfirmed?: TripCrew | null;
  link?: TripLink | null;
  timerState?: string | null;
  workerTimers?: WorkerTimersByUid | null;
  crewChangeHistory?: CrewChangeHistoryEntry[] | null;
  actualStartAt?: string | null;
  actualEndAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
};

type CompanyEvent = {
  id: string;
  active: boolean;
  type: "meeting" | string;
  title: string;
  date: string;
  timeWindow?: "am" | "pm" | "all_day" | "custom" | string;
  startTime?: string | null;
  endTime?: string | null;
  location?: string | null;
  notes?: string | null;
  blocksSchedule?: boolean;
};

type CompanyHoliday = {
  id: string;
  date: string;
  name: string;
  active: boolean;
};

type TicketSummary = {
  id: string;
  issueSummary: string;
  customerDisplayName: string;
  serviceAddressLine1: string;
  serviceCity: string;
  status?: string;
  outcome?: string;
};

type ProjectSummary = {
  id: string;
  name: string;
  serviceAddressLine1?: string;
  serviceCity?: string;
};

type PtoDay = {
  uid: string;
  employeeName: string;
  date: string;
  hours?: number | null;
  requestId: string;
  reason?: string | null;
  timeWindow?: "am" | "pm" | "all_day" | "custom" | string | null;
  startTime?: string | null;
  endTime?: string | null;
};

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

function toIsoDate(d: Date) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function fromIsoDate(iso: string) {
  const [y, m, day] = iso.split("-").map((x) => Number(x));
  return new Date(y, (m || 1) - 1, day || 1);
}

function startOfWorkWeek(d: Date) {
  const wd = d.getDay();
  const diffToMon = (wd + 6) % 7;
  const out = new Date(d);
  out.setHours(0, 0, 0, 0);
  out.setDate(out.getDate() - diffToMon);
  return out;
}

function addDays(d: Date, days: number) {
  const out = new Date(d);
  out.setDate(out.getDate() + days);
  return out;
}

function formatIsoMDY(iso?: string) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "—";
  const [y, m, d] = iso.split("-");
  return `${m}-${d}-${y}`;
}

function formatDowShort(d: Date) {
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getDay()];
}

function formatTime12h(hhmm?: string) {
  if (!hhmm || !/^\d{2}:\d{2}$/.test(hhmm)) return "—";
  const [hhRaw, mmRaw] = hhmm.split(":").map((x) => Number(x));
  if (!Number.isFinite(hhRaw) || !Number.isFinite(mmRaw)) return "—";
  let hh = hhRaw;
  const mm = mmRaw;
  const ampm = hh >= 12 ? "PM" : "AM";
  hh = hh % 12;
  if (hh === 0) hh = 12;
  if (mm === 0) return `${hh}${ampm}`;
  return `${hh}:${pad2(mm)}${ampm}`;
}

function normalizeStatus(s?: string) {
  return String(s || "").trim().toLowerCase();
}

function firstNameOnly(name?: string) {
  const trimmed = String(name || "").trim();
  if (!trimmed) return "";
  return trimmed.split(/\s+/)[0] || trimmed;
}

function latestCrewChange(t: TripDoc, uid: string) {
  // The writer appends audit events in transaction order. Do not sort by
  // effectiveAt: a backdated join is still the most recent membership change.
  const events = (t.crewChangeHistory || []).filter((event) => event.workerUid === uid);
  return events[events.length - 1];
}

function assignedCrewUids(t: TripDoc) {
  const crew = t.crewConfirmed || t.crew;
  return [crew?.primaryTechUid, crew?.secondaryTechUid, crew?.helperUid, crew?.secondaryHelperUid]
    .map((uid) => String(uid || "").trim()).filter(Boolean);
}

function hasLeftTrip(t: TripDoc, uid: string) {
  const last = latestCrewChange(t, uid);
  if (last?.action === "removed") return true;
  if (last?.action === "added") return false;
  const timer = t.workerTimers?.[uid];
  // Legacy records may retain a completed timer without the audit event.
  return !assignedCrewUids(t).includes(uid) && Boolean(timer) &&
    normalizeStatus(timer?.status) === "complete" && Boolean(timer?.leftAt || timer?.endedAt);
}

function tripTimerStatusForRow(t: TripDoc, workerUid: string | null) {
  if (workerUid) {
    if (hasLeftTrip(t, workerUid)) return "left";
    const status = normalizeStatus(t.status);
    if (status === "complete" || status === "completed" || status === "cancelled") return "complete";
    const workerStatus = normalizeStatus(t.workerTimers?.[workerUid]?.status);
    if (workerStatus === "running" || workerStatus === "paused" || workerStatus === "complete") {
      return workerStatus;
    }
  }
  // Office Display represents the shared trip state. A running signal from
  // either the top-level timerState or any crew worker timer must win over an
  // older/stale paused worker entry.
  const tripTimerState = normalizeStatus(t.timerState || "");
  const workerStatuses = Object.values(t.workerTimers || {}).map((timer) =>
    normalizeStatus(timer?.status),
  );

  if (
    tripTimerState === "running" ||
    workerStatuses.includes("running")
  ) {
    return "running";
  }

  if (
    tripTimerState === "paused" ||
    workerStatuses.includes("paused")
  ) {
    return "paused";
  }

  if (
    tripTimerState === "complete" ||
    tripTimerState === "completed" ||
    (workerStatuses.length > 0 &&
      workerStatuses.every(
        (status) => status === "complete" || status === "completed",
      ))
  ) {
    return "complete";
  }

  const status = normalizeStatus(t.status);
  if (status === "in_progress") return "running";
  if (status === "complete" || status === "completed") return "complete";
  return "not_started";
}

function statusTone(status?: string) {
  const s = normalizeStatus(status);

  if (s === "in_progress") {
    return {
      label: "In progress",
      bg: "rgba(71,184,255,0.12)",
      border: "rgba(71,184,255,0.24)",
      color: "#D8F0FF",
    };
  }

  if (s === "planned") {
    return {
      label: "Planned",
      bg: "rgba(13,126,242,0.10)",
      border: "rgba(13,126,242,0.22)",
      color: "#DCEBFF",
    };
  }

  if (s === "complete" || s === "completed") {
    return {
      label: "Completed",
      bg: "rgba(148,163,184,0.12)",
      border: "rgba(148,163,184,0.20)",
      color: "#E2E8F0",
    };
  }

  if (s === "cancelled") {
    return {
      label: "Cancelled",
      bg: "rgba(255,42,54,0.10)",
      border: "rgba(255,42,54,0.20)",
      color: "#FFE1E4",
    };
  }

  return {
    label: status ? status.replaceAll("_", " ") : "Unknown",
    bg: "rgba(245,158,11,0.10)",
    border: "rgba(245,158,11,0.20)",
    color: "#FFEDD5",
  };
}

function tripDisplayTitle(t: TripDoc, ticket?: TicketSummary, project?: ProjectSummary) {
  const type = normalizeStatus(t.type);
  if (type === "service") return ticket?.issueSummary || "Service Trip";
  if (type === "project") return project?.name || "Project Trip";
  return "Trip";
}

function tripDisplaySubtitle(t: TripDoc, ticket?: TicketSummary) {
  const type = normalizeStatus(t.type);
  if (type === "service") return ticket?.customerDisplayName || "";
  return "";
}

function tripDisplayLocation(t: TripDoc, ticket?: TicketSummary, project?: ProjectSummary) {
  const type = normalizeStatus(t.type);
  if (type === "service") {
    const a1 = ticket?.serviceAddressLine1 || "";
    const c = ticket?.serviceCity || "";
    return [a1, c].filter(Boolean).join(", ");
  }
  if (type === "project") {
    const a1 = project?.serviceAddressLine1 || "";
    const c = project?.serviceCity || "";
    return [a1, c].filter(Boolean).join(", ");
  }
  return "";
}

function tripTimeText(t: TripDoc) {
  const w = String(t.timeWindow || "").toLowerCase();
  if (w === "all_day") return "All day";
  if (w === "am") return "AM";
  if (w === "pm") return "PM";
  const st = t.startTime ? formatTime12h(t.startTime) : "—";
  const et = t.endTime ? formatTime12h(t.endTime) : "—";
  return `${st}–${et}`;
}

function tripRowUids(t: TripDoc): string[] {
  const uids = [
    t.crew?.primaryTechUid,
    t.crew?.secondaryTechUid,
    t.crewConfirmed?.primaryTechUid,
    t.crewConfirmed?.secondaryTechUid,
    // Preserve technician participation even after the worker's crew slot is cleared.
    ...Object.entries(t.workerTimers || {})
      .filter(([, timer]) => timer.participationRole === "technician" ||
        timer.participationWindows?.some((window) => window.participationRole === "technician"))
      .map(([uid]) => uid),
    ...(t.crewChangeHistory || [])
      .filter((event) => event.participationRole === "technician")
      .map((event) => event.workerUid),
  ].map((uid) => String(uid || "").trim()).filter(Boolean);
  return Array.from(new Set(uids));
}

function looksApprovedPto(d: any) {
  const status = String(d.status ?? d.requestStatus ?? "").toLowerCase().trim();
  const approvedBool = Boolean(d.approved ?? d.isApproved ?? false);
  return approvedBool || status === "approved";
}

function extractEmployeeUid(d: any) {
  return String(d.employeeId ?? d.employeeUid ?? d.uid ?? d.userId ?? "").trim();
}

function extractEmployeeName(d: any) {
  return String(d.employeeName ?? d.displayName ?? d.name ?? "").trim();
}

function extractPtoTimeWindow(d: any) {
  const partialDayType = String(d.partialDayType ?? "")
    .trim()
    .toLowerCase();
  const requestDayType = String(d.requestDayType ?? "")
    .trim()
    .toLowerCase();

  if (
    requestDayType === "partial_day" &&
    (partialDayType === "am" ||
      partialDayType === "pm" ||
      partialDayType === "custom")
  ) {
    return partialDayType;
  }

  return String(
    d.timeWindow ??
      d.ptoTimeWindow ??
      d.dayPart ??
      d.period ??
      partialDayType ??
      ""
  )
    .trim()
    .toLowerCase();
}

function extractPtoStartTime(d: any) {
  const value = String(
    d.partialStartTime ??
      d.startTime ??
      d.ptoStartTime ??
      d.startAtTime ??
      d.fromTime ??
      ""
  ).trim();
  return /^\d{2}:\d{2}$/.test(value) ? value : null;
}

function extractPtoEndTime(d: any) {
  const value = String(
    d.partialEndTime ??
      d.endTime ??
      d.ptoEndTime ??
      d.endAtTime ??
      d.toTime ??
      ""
  ).trim();
  return /^\d{2}:\d{2}$/.test(value) ? value : null;
}

function ptoIsFullDay(pto: PtoDay) {
  const window = normalizeStatus(pto.timeWindow || "");
  if (window === "all_day" || window === "full_day") return true;
  if (window === "am" || window === "pm" || window === "custom") return false;
  if (pto.startTime || pto.endTime) return false;
  return !pto.hours || pto.hours >= 8;
}

function ptoTimeText(pto: PtoDay) {
  const window = normalizeStatus(pto.timeWindow || "");
  if (window === "all_day" || window === "full_day") return "All day";
  if (window === "am") return "8AM–12PM";
  if (window === "pm") return "1PM–5PM";
  if (pto.startTime && pto.endTime) {
    return `${formatTime12h(pto.startTime)}–${formatTime12h(pto.endTime)}`;
  }
  if (pto.startTime) return `From ${formatTime12h(pto.startTime)}`;
  if (pto.endTime) return `Until ${formatTime12h(pto.endTime)}`;
  if (pto.hours) return `${pto.hours}h`;
  return "All day";
}

function extractPtoDates(d: any): string[] {
  const single = String(d.date ?? d.ptoDate ?? d.day ?? d.requestDate ?? "").trim();
  if (single && /^\d{4}-\d{2}-\d{2}$/.test(single)) return [single];

  const start = String(d.startDate ?? d.fromDate ?? d.start ?? "").trim();
  const end = String(d.endDate ?? d.toDate ?? d.end ?? "").trim();

  if (start && /^\d{4}-\d{2}-\d{2}$/.test(start)) {
    const s = fromIsoDate(start);
    const e = end && /^\d{4}-\d{2}-\d{2}$/.test(end) ? fromIsoDate(end) : s;

    const out: string[] = [];
    const cur = new Date(s);
    cur.setHours(0, 0, 0, 0);
    const endDt = new Date(e);
    endDt.setHours(0, 0, 0, 0);

    while (cur <= endDt) {
      out.push(toIsoDate(cur));
      cur.setDate(cur.getDate() + 1);
    }
    return out;
  }

  return [];
}

function extractHolidayDate(d: any) {
  return String(d.date ?? d.holidayDate ?? d.day ?? "").trim();
}

function extractHolidayName(d: any) {
  return String(d.name ?? d.title ?? d.holidayName ?? "Holiday").trim();
}

function holidayIsActive(d: any) {
  if (typeof d.active === "boolean") return d.active;
  if (typeof d.isActive === "boolean") return d.isActive;
  return true;
}

function meetingTimeText(e: CompanyEvent) {
  const w = String(e.timeWindow || "").toLowerCase();
  if (w === "all_day") return "All day";
  if (w === "am") return "AM";
  if (w === "pm") return "PM";
  if (e.startTime && e.endTime) {
    return `${formatTime12h(String(e.startTime))}–${formatTime12h(String(e.endTime))}`;
  }
  if (e.startTime) return formatTime12h(String(e.startTime));
  return "Custom";
}

function meetingChipLabel(e: CompanyEvent) {
  const time = meetingTimeText(e);
  return `${e.title} ${time ? `• ${time}` : ""}`;
}

function MaterialSymbolIcon({
  name,
  size = 14,
}: {
  name: "plumbing" | "square_foot";
  size?: number;
}) {
  return (
    <Box
      component="span"
      className="material-symbols-outlined"
      sx={{
        fontSize: `${size}px`,
        lineHeight: 1,
        display: "block",
        fontVariationSettings: '"FILL" 0, "wght" 500, "GRAD" 0, "opsz" 24',
      }}
    >
      {name}
    </Box>
  );
}

export default function OfficeDisplayPage() {
  const theme = useTheme();
  const { appUser } = useAuthContext();

  const [weekOffset, setWeekOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [techs, setTechs] = useState<TechRow[]>([]);
  const [workerNames, setWorkerNames] = useState<Record<string, string>>({});
  const [trips, setTrips] = useState<TripDoc[]>([]);
  const [eventsByDate, setEventsByDate] = useState<Record<string, CompanyEvent[]>>({});
  const [holidaysByDate, setHolidaysByDate] = useState<Record<string, CompanyHoliday[]>>({});
  const [ticketMap, setTicketMap] = useState<Record<string, TicketSummary>>({});
  const [projectMap, setProjectMap] = useState<Record<string, ProjectSummary>>({});
  const [ptoByUidByDate, setPtoByUidByDate] = useState<Record<string, Record<string, PtoDay>>>({});
  const [lastUpdated, setLastUpdated] = useState<string>("");

  const anchor = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const wk = startOfWorkWeek(today);
    return addDays(wk, weekOffset * 7);
  }, [weekOffset]);

  const days = useMemo(() => {
    return [0, 1, 2, 3, 4].map((i) => {
      const d = addDays(anchor, i);
      const iso = toIsoDate(d);
      return { d, iso };
    });
  }, [anchor]);

  const weekStartIso = days[0]?.iso || "";
  const weekEndIso = days[days.length - 1]?.iso || "";

  useEffect(() => {
    const prevOverflow = document.documentElement.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    return () => {
      document.documentElement.style.overflow = prevOverflow;
      document.body.style.overflow = prevBodyOverflow;
    };
  }, []);

  useEffect(() => {
    setLoading(true);
    setError("");

    const unsubs: Array<() => void> = [];

    const qUsers = query(collection(db, "users"));
    unsubs.push(
      onSnapshot(
        qUsers,
        (snap) => {
          const users = snap.docs
            .map((ds) => {
              const d = ds.data() as any;
              return {
                uid: String(d.uid ?? ds.id),
                name: String(d.displayName ?? "Unnamed"),
                role: String(d.role ?? ""),
                active: Boolean(d.active ?? false),
              };
            });
          setWorkerNames(Object.fromEntries(users.map((u) => [u.uid, u.name])));
          const items = users
            .filter((u) => u.active && u.role === "technician")
            .map((u) => ({ uid: u.uid, name: u.name }))
            .sort((a, b) => a.name.localeCompare(b.name));

          setTechs(items);
          setLastUpdated(new Date().toLocaleTimeString());
        },
        (e) => {
          setError(e?.message || "Failed to load technicians.");
        }
      )
    );

    const qTrips = query(
      collection(db, "trips"),
      where("active", "==", true),
      where("date", ">=", weekStartIso),
      where("date", "<=", weekEndIso),
      orderBy("date", "asc"),
      orderBy("startTime", "asc")
    );

    unsubs.push(
      onSnapshot(
        qTrips,
        (snap) => {
          const items: TripDoc[] = snap.docs.map((ds) => {
            const d = ds.data() as any;
            return {
              id: ds.id,
              active: typeof d.active === "boolean" ? d.active : true,
              type: d.type ?? undefined,
              status: d.status ?? undefined,
              date: d.date ?? undefined,
              timeWindow: d.timeWindow ?? undefined,
              startTime: d.startTime ?? undefined,
              endTime: d.endTime ?? undefined,
              crew: d.crew ?? null,
              crewConfirmed: d.crewConfirmed ?? null,
              link: d.link ?? null,
              timerState: d.timerState ?? null,
              workerTimers:
                d.workerTimers && typeof d.workerTimers === "object"
                  ? d.workerTimers
                  : null,
              crewChangeHistory: Array.isArray(d.crewChangeHistory) ? d.crewChangeHistory : [],
              actualStartAt: d.actualStartAt ?? d.startedAt ?? null,
              actualEndAt: d.actualEndAt ?? d.completedAt ?? null,
              createdAt: d.createdAt ?? undefined,
              updatedAt: d.updatedAt ?? undefined,
            };
          });

          setTrips(items);
          setLastUpdated(new Date().toLocaleTimeString());
          setLoading(false);
        },
        (e) => {
          setError(e?.message || "Failed to load trips.");
          setLoading(false);
        }
      )
    );

    const qEvents = query(
      collection(db, "companyEvents"),
      where("active", "==", true),
      where("date", ">=", weekStartIso),
      where("date", "<=", weekEndIso),
      orderBy("date", "asc")
    );

    unsubs.push(
      onSnapshot(
        qEvents,
        (snap) => {
          const map: Record<string, CompanyEvent[]> = {};
          for (const day of days) map[day.iso] = [];

          for (const ds of snap.docs) {
            const d = ds.data() as any;
            const date = String(d.date || "").trim();
            if (!date || !map[date]) continue;

            const ev: CompanyEvent = {
              id: ds.id,
              active: typeof d.active === "boolean" ? d.active : true,
              type: String(d.type ?? "meeting"),
              title: String(d.title ?? d.name ?? "Meeting"),
              date,
              timeWindow: d.timeWindow ?? "am",
              startTime: d.startTime ?? null,
              endTime: d.endTime ?? null,
              location: d.location ?? null,
              notes: d.notes ?? null,
              blocksSchedule:
                typeof d.blocksSchedule === "boolean" ? d.blocksSchedule : true,
            };

            if (!ev.active) continue;
            map[date].push(ev);
          }

          for (const k of Object.keys(map)) {
            map[k].sort((a, b) => {
              const aKey = `${String(a.startTime || "99:99")}_${String(a.timeWindow || "")}_${a.title}`;
              const bKey = `${String(b.startTime || "99:99")}_${String(b.timeWindow || "")}_${b.title}`;
              return aKey.localeCompare(bKey);
            });
          }

          setEventsByDate(map);
          setLastUpdated(new Date().toLocaleTimeString());
        },
        (e) => {
          setError(e?.message || "Failed to load meetings.");
        }
      )
    );

    return () => {
      for (const u of unsubs) u();
    };
  }, [weekStartIso, weekEndIso, days]);

  useEffect(() => {
    let cancelled = false;

    async function loadHolidays() {
      try {
        const snap = await getDocs(collection(db, "companyHolidays"));
        const map: Record<string, CompanyHoliday[]> = {};
        for (const day of days) map[day.iso] = [];

        for (const ds of snap.docs) {
          const d = ds.data() as any;
          const date = extractHolidayDate(d);
          if (!date) continue;
          if (date < weekStartIso || date > weekEndIso) continue;
          if (!holidayIsActive(d)) continue;

          const holiday: CompanyHoliday = {
            id: ds.id,
            date,
            name: extractHolidayName(d),
            active: true,
          };

          if (!map[date]) map[date] = [];
          map[date].push(holiday);
        }

        for (const k of Object.keys(map)) {
          map[k].sort((a, b) => a.name.localeCompare(b.name));
        }

        if (!cancelled) {
          setHolidaysByDate(map);
          setLastUpdated(new Date().toLocaleTimeString());
        }
      } catch (e: any) {
        if (!cancelled) {
          setError((prev) => prev || e?.message || "Failed to load company holidays.");
        }
      }
    }

    loadHolidays();
    return () => {
      cancelled = true;
    };
  }, [weekStartIso, weekEndIso, days]);

  useEffect(() => {
    let cancelled = false;

    async function loadPto() {
      try {
        const [unavailabilitySnap, requestSnap] = await Promise.all([
          getDocs(collection(db, "employeeUnavailability")),
          getDocs(collection(db, "ptoRequests")),
        ]);

        const byUid: Record<string, Record<string, PtoDay>> = {};

        const requestById = new Map<string, any>();
        for (const requestDoc of requestSnap.docs) {
          requestById.set(requestDoc.id, requestDoc.data() as any);
        }

        function storePtoDay(pto: PtoDay, overwrite: boolean) {
          if (!byUid[pto.uid]) byUid[pto.uid] = {};
          if (!overwrite && byUid[pto.uid][pto.date]) return;
          byUid[pto.uid][pto.date] = pto;
        }

        // Approved PTO creates a date-specific employeeUnavailability document.
        // This is the most accurate source because it carries the exact approved
        // partial-day block for each individual date.
        for (const ds of unavailabilitySnap.docs) {
          const d = ds.data() as any;
          const active = typeof d.active === "boolean" ? d.active : true;
          const type = normalizeStatus(d.type);
          if (!active || type !== "pto") continue;

          const uid = String(d.uid ?? d.employeeId ?? "").trim();
          const date = String(d.date ?? "").trim();
          if (!uid || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
          if (date < weekStartIso || date > weekEndIso) continue;

          const source = normalizeStatus(d.source);
          const linkedRequestId = String(d.ptoRequestId ?? "").trim();

          // Approval creates employeeUnavailability as a separate document. If the
          // PTO request is later deleted, that generated document can remain behind.
          // Do not display an orphaned or no-longer-approved generated PTO block.
          if (linkedRequestId) {
            const linkedRequest = requestById.get(linkedRequestId);
            if (!linkedRequest || !looksApprovedPto(linkedRequest)) continue;
          } else if (source === "pto_request_approved") {
            continue;
          }

          const employeeName = String(
            d.displayName ?? d.employeeName ?? d.name ?? uid
          ).trim();
          const hours = d.hours ?? d.hoursPerDay ?? null;
          const requestDayType = normalizeStatus(d.requestDayType);
          const partialDayType = normalizeStatus(d.partialDayType);

          const timeWindow =
            requestDayType === "partial_day"
              ? partialDayType || "custom"
              : requestDayType === "full_day"
                ? "all_day"
                : extractPtoTimeWindow(d) || null;

          storePtoDay(
            {
              uid,
              employeeName,
              date,
              hours: Number.isFinite(Number(hours)) ? Number(hours) : null,
              requestId: String(d.ptoRequestId ?? ds.id),
              reason: d.reason ? String(d.reason) : null,
              timeWindow,
              startTime: extractPtoStartTime(d),
              endTime: extractPtoEndTime(d),
            },
            true
          );
        }

        // Backward-compatible fallback for approved requests that predate the
        // employeeUnavailability records. Never overwrite the date-specific
        // approved block loaded above.
        for (const ds of requestSnap.docs) {
          const d = ds.data() as any;
          if (!looksApprovedPto(d)) continue;

          const uid = extractEmployeeUid(d);
          if (!uid) continue;

          const dates = extractPtoDates(d);
          if (!dates.length) continue;

          const employeeName = extractEmployeeName(d) || uid;
          const hours =
            d.hoursPerDay ??
            d.hours ??
            d.hoursPaid ??
            d.requestedHours ??
            null;
          const reason = d.reason ?? d.notes ?? d.note ?? null;
          const requestDayType = normalizeStatus(d.requestDayType);
          const partialDayType = normalizeStatus(d.partialDayType);

          const timeWindow =
            requestDayType === "partial_day"
              ? partialDayType || "custom"
              : requestDayType === "full_day"
                ? "all_day"
                : extractPtoTimeWindow(d) || null;
          const startTime = extractPtoStartTime(d);
          const endTime = extractPtoEndTime(d);

          for (const date of dates) {
            if (date < weekStartIso || date > weekEndIso) continue;

            storePtoDay(
              {
                uid,
                employeeName,
                date,
                hours: Number.isFinite(Number(hours)) ? Number(hours) : null,
                requestId: ds.id,
                reason: reason ? String(reason) : null,
                timeWindow,
                startTime,
                endTime,
              },
              false
            );
          }
        }

        if (!cancelled) {
          setPtoByUidByDate(byUid);
          setLastUpdated(new Date().toLocaleTimeString());
        }
      } catch (e: any) {
        if (!cancelled) {
          setError((prev) => prev || e?.message || "Failed to load PTO.");
        }
      }
    }

    loadPto();
    return () => {
      cancelled = true;
    };
  }, [weekStartIso, weekEndIso]);

  const idsKey = useMemo(() => {
    const st = new Set<string>();
    const pj = new Set<string>();
    for (const t of trips) {
      const sid = String(t.link?.serviceTicketId || "").trim();
      if (sid) st.add(sid);
      const pid = String(t.link?.projectId || "").trim();
      if (pid) pj.add(pid);
    }
    return {
      service: Array.from(st).sort().join("|"),
      project: Array.from(pj).sort().join("|"),
    };
  }, [trips]);

  useEffect(() => {
    let cancelled = false;

    async function run() {
      const serviceIds = idsKey.service ? idsKey.service.split("|").filter(Boolean) : [];
      const projectIds = idsKey.project ? idsKey.project.split("|").filter(Boolean) : [];

      if (serviceIds.length) {
        const missing = serviceIds.filter((id) => !ticketMap[id]);
        if (missing.length) {
          const next: Record<string, TicketSummary> = {};
          await Promise.all(
            missing.map(async (id) => {
              try {
                const snap = await getDoc(doc(db, "serviceTickets", id));
                if (!snap.exists()) return;
                const d = snap.data() as any;
                next[id] = {
                  id,
                  issueSummary: String(d.issueSummary ?? "Service Ticket"),
                  customerDisplayName: String(d.customerDisplayName ?? ""),
                  serviceAddressLine1: String(d.serviceAddressLine1 ?? ""),
                  serviceCity: String(d.serviceCity ?? ""),
                  status: String(d.status ?? ""),
                  outcome: String(d.outcome ?? d.closeoutOutcome ?? d.resolutionOutcome ?? ""),
                };
              } catch {}
            })
          );
          if (!cancelled && Object.keys(next).length) {
            setTicketMap((prev) => ({ ...prev, ...next }));
          }
        }
      }

      if (projectIds.length) {
        const missing = projectIds.filter((id) => !projectMap[id]);
        if (missing.length) {
          const next: Record<string, ProjectSummary> = {};
          await Promise.all(
            missing.map(async (id) => {
              try {
                const snap = await getDoc(doc(db, "projects", id));
                if (!snap.exists()) return;
                const d = snap.data() as any;
                next[id] = {
                  id,
                  name: String(d.name ?? d.projectName ?? d.title ?? "Project"),
                  serviceAddressLine1: String(d.serviceAddressLine1 ?? ""),
                  serviceCity: String(d.serviceCity ?? ""),
                };
              } catch {}
            })
          );
          if (!cancelled && Object.keys(next).length) {
            setProjectMap((prev) => ({ ...prev, ...next }));
          }
        }
      }
    }

    run();
    return () => {
      cancelled = true;
    };
  }, [idsKey.service, idsKey.project, projectMap, ticketMap]);

  const rows = useMemo(() => {
    const out: Array<{ key: string; label: string; uid: string | null }> = [];
    const unassignedHasTrips = trips.some(
      (t) =>
        t.date &&
        t.date >= weekStartIso &&
        t.date <= weekEndIso &&
        tripRowUids(t).length === 0
    );

    if (unassignedHasTrips) {
      out.push({ key: "UNASSIGNED", label: "Unassigned", uid: null });
    }

    const byUid = new Map(techs.map((t) => [t.uid, t.name]));
    for (const trip of trips) {
      for (const uid of tripRowUids(trip)) {
        if (byUid.has(uid)) continue;
        const name = workerNames[uid] || trip.workerTimers?.[uid]?.workerName ||
          latestCrewChange(trip, uid)?.workerName ||
          (trip.crewConfirmed?.primaryTechUid === uid ? trip.crewConfirmed.primaryTechName : null) ||
          (trip.crewConfirmed?.secondaryTechUid === uid ? trip.crewConfirmed.secondaryTechName : null) ||
          (trip.crew?.primaryTechUid === uid ? trip.crew.primaryTechName : null) ||
          (trip.crew?.secondaryTechUid === uid ? trip.crew.secondaryTechName : null) || "Unknown worker";
        byUid.set(uid, name);
      }
    }
    for (const [uid, name] of Array.from(byUid.entries()).sort((a, b) => a[1].localeCompare(b[1]))) {
      out.push({ key: uid, label: name, uid });
    }
    return out;
  }, [techs, workerNames, trips, weekStartIso, weekEndIso]);

  const grid = useMemo(() => {
    const out = new Map<string, Map<string, TripDoc[]>>();

    for (const t of trips) {
      const dateIso = String(t.date || "").trim();
      if (!dateIso) continue;
      if (dateIso < weekStartIso || dateIso > weekEndIso) continue;

      const rowUids = tripRowUids(t);
      const targets = rowUids.length ? rowUids : ["UNASSIGNED"];

      for (const uid of targets) {
        if (!out.has(uid)) out.set(uid, new Map());
        const byDate = out.get(uid)!;
        if (!byDate.has(dateIso)) byDate.set(dateIso, []);
        byDate.get(dateIso)!.push(t);
      }
    }

    for (const [, byDate] of out) {
      for (const [d, list] of byDate) {
        list.sort((a, b) => {
          const aKey = `${a.startTime || "99:99"}_${a.endTime || "99:99"}_${a.id}`;
          const bKey = `${b.startTime || "99:99"}_${b.endTime || "99:99"}_${b.id}`;
          return aKey.localeCompare(bKey);
        });
        byDate.set(d, list);
      }
    }

    return out;
  }, [trips, weekStartIso, weekEndIso]);

  const weekLabel = useMemo(() => {
    return `Week • ${formatIsoMDY(weekStartIso)} – ${formatIsoMDY(weekEndIso)}`;
  }, [weekStartIso, weekEndIso]);

  const canControlWeek =
    appUser?.role === "admin" ||
    appUser?.role === "dispatcher" ||
    appUser?.role === "manager" ||
    appUser?.role === "office_display";

  function renderTripCard(t: TripDoc, workerUid: string | null) {
    const sid = String(t.link?.serviceTicketId || "").trim();
    const pid = String(t.link?.projectId || "").trim();
    const ticket = sid ? ticketMap[sid] : undefined;
    const project = pid ? projectMap[pid] : undefined;

    const title = tripDisplayTitle(t, ticket, project);
    const subtitle = tripDisplaySubtitle(t, ticket);
    const location = tripDisplayLocation(t, ticket, project);
    const timeText = tripTimeText(t);
    const tripType = normalizeStatus(t.type);
    const ticketStatus = normalizeStatus(ticket?.status);
    const ticketOutcome = normalizeStatus(ticket?.outcome);
    const isFollowUp =
      tripType === "service" &&
      (ticketStatus === "follow_up" ||
        ticketStatus === "follow-up" ||
        ticketOutcome === "follow_up" ||
        ticketOutcome === "follow-up");
    const rowTimerStatus = tripTimerStatusForRow(t, workerUid);
    const hasLeft = rowTimerStatus === "left";
    const workerTimer = workerUid && t.workerTimers?.[workerUid] ? getWorkerTimer(t, workerUid) : null;
    const windows = workerTimer?.participationWindows || [];
    const lastChange = workerUid ? latestCrewChange(t, workerUid) : undefined;
    const formatStamp = (value?: string | null) => {
      if (!value) return "";
      const date = new Date(value);
      return Number.isFinite(date.getTime()) ? date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/Chicago" }) : "";
    };
    const participationText = hasLeft
      ? `Left ${formatStamp(workerTimer?.leftAt || workerTimer?.endedAt || lastChange?.at)}`.trim()
      : windows.length > 1
        ? `Rejoined ${formatStamp(windows[windows.length - 1]?.joinedAt)}`.trim()
        : lastChange?.action === "added"
          ? `Joined ${formatStamp(lastChange.effectiveAt || lastChange.at)}`.trim()
          : "";
    const tone = hasLeft
      ? { label: "Left trip", bg: "rgba(148,163,184,0.12)", border: "rgba(148,163,184,0.24)", color: "#E2E8F0" }
      : isFollowUp
      ? {
          label: "Follow-Up",
          bg: "rgba(168,85,247,0.12)",
          border: "rgba(168,85,247,0.28)",
          color: "#E9D5FF",
        }
      : rowTimerStatus === "complete" && normalizeStatus(t.status) === "in_progress"
        ? statusTone("complete")
        : statusTone(t.status);
    const isCompleted =
      normalizeStatus(t.status) === "complete" ||
      normalizeStatus(t.status) === "completed";
    const isActiveNow = rowTimerStatus === "running";
    const isPausedNow = rowTimerStatus === "paused";

    const activePalette =
      tripType === "project"
        ? {
            glow: "rgba(245, 158, 11, 0.28)",
            border: "rgba(245, 158, 11, 0.48)",
            bgTop: "rgba(245, 158, 11, 0.16)",
            bgBottom: "rgba(245, 158, 11, 0.08)",
            iconBg: "rgba(245, 158, 11, 0.22)",
            iconColor: "#FFD89C",
            liveBg: "rgba(245, 158, 11, 0.16)",
            liveBorder: "rgba(245, 158, 11, 0.32)",
            liveColor: "#FFE6B7",
          }
        : {
            glow: "rgba(71, 184, 255, 0.28)",
            border: "rgba(71, 184, 255, 0.46)",
            bgTop: "rgba(71, 184, 255, 0.16)",
            bgBottom: "rgba(71, 184, 255, 0.08)",
            iconBg: "rgba(71, 184, 255, 0.22)",
            iconColor: "#D8F0FF",
            liveBg: "rgba(71, 184, 255, 0.14)",
            liveBorder: "rgba(71, 184, 255, 0.28)",
            liveColor: "#E5F7FF",
          };

    const pausedPalette = {
      border: "rgba(245, 158, 11, 0.42)",
      bgTop: "rgba(245, 158, 11, 0.11)",
      bgBottom: "rgba(245, 158, 11, 0.045)",
      iconBg: "rgba(245, 158, 11, 0.18)",
      iconColor: "#FFD89C",
      chipBg: "rgba(245, 158, 11, 0.14)",
      chipBorder: "rgba(245, 158, 11, 0.30)",
      chipColor: "#FFE6B7",
    };

    return (
      <Paper
        key={t.id}
        elevation={0}
        sx={{
          px: 0.9,
          py: isCompleted || hasLeft ? 0.7 : 0.9,
          borderRadius: 1.75,
          minHeight: 0,
          position: "relative",
          overflow: "hidden",
          background: isActiveNow
            ? `linear-gradient(180deg, ${activePalette.bgTop} 0%, ${activePalette.bgBottom} 100%)`
            : isPausedNow
              ? `linear-gradient(180deg, ${pausedPalette.bgTop} 0%, ${pausedPalette.bgBottom} 100%)`
              : "background.paper",
          border: isActiveNow
            ? `1px solid ${activePalette.border}`
            : isPausedNow
              ? `1px solid ${pausedPalette.border}`
              : `1px solid ${alpha("#FFFFFF", 0.08)}`,
          boxShadow: isActiveNow
            ? `0 0 0 1px ${alpha(activePalette.glow, 0.32)}, 0 0 20px ${alpha(
                activePalette.glow,
                0.28
              )}`
            : "none",
          animation: isActiveNow ? "officeTripPulse 2.2s ease-in-out infinite" : "none",
          "@keyframes officeTripPulse": {
            "0%": {
              boxShadow: `0 0 0 1px ${alpha(activePalette.glow, 0.20)}, 0 0 0px ${alpha(
                activePalette.glow,
                0.0
              )}`,
              transform: "scale(1)",
            },
            "50%": {
              boxShadow: `0 0 0 1px ${alpha(activePalette.glow, 0.38)}, 0 0 22px ${alpha(
                activePalette.glow,
                0.42
              )}`,
              transform: "scale(1.005)",
            },
            "100%": {
              boxShadow: `0 0 0 1px ${alpha(activePalette.glow, 0.20)}, 0 0 0px ${alpha(
                activePalette.glow,
                0.0
              )}`,
              transform: "scale(1)",
            },
          },
          "&::after": isActiveNow
            ? {
                content: '""',
                position: "absolute",
                inset: 0,
                pointerEvents: "none",
                background: `linear-gradient(135deg, ${alpha(
                  "#FFFFFF",
                  0.06
                )} 0%, transparent 45%, transparent 100%)`,
              }
            : undefined,
        }}
      >
        <Stack spacing={isCompleted ? 0.45 : 0.5}>
          <Stack direction="row" spacing={0.75} justifyContent="space-between" alignItems="flex-start">
            <Stack direction="row" spacing={0.75} sx={{ minWidth: 0, flex: 1 }}>
              <Box
                sx={{
                  width: 24,
                  height: 24,
                  borderRadius: 1,
                  display: "grid",
                  placeItems: "center",
                  flexShrink: 0,
                  backgroundColor: isActiveNow
                    ? activePalette.iconBg
                    : isPausedNow
                      ? pausedPalette.iconBg
                      : tripType === "project"
                        ? alpha(theme.palette.warning.main, 0.14)
                        : alpha(theme.palette.primary.main, 0.14),
                  color: isActiveNow
                    ? activePalette.iconColor
                    : isPausedNow
                      ? pausedPalette.iconColor
                      : tripType === "project"
                        ? "#FFD89C"
                        : theme.palette.primary.light,
                }}
              >
                {tripType === "project" ? (
                  <MaterialSymbolIcon name="square_foot" size={14} />
                ) : (
                  <MaterialSymbolIcon name="plumbing" size={14} />
                )}
              </Box>

              <Box sx={{ minWidth: 0, flex: 1 }}>
                <Stack
                  direction="row"
                  spacing={0.75}
                  alignItems="flex-start"
                  justifyContent="space-between"
                  sx={{ minWidth: 0 }}
                >
                  <Typography
                    variant="subtitle2"
                    sx={{
                      lineHeight: 1.2,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      display: "-webkit-box",
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: "vertical",
                      minWidth: 0,
                      flex: 1,
                    }}
                  >
                    {title}
                  </Typography>

                  {isActiveNow ? (
                    <Chip
                      icon={
                        <FiberManualRecordRoundedIcon
                          sx={{
                            fontSize: "10px !important",
                            color: `${activePalette.liveColor} !important`,
                          }}
                        />
                      }
                      label="Live"
                      size="small"
                      sx={{
                        height: 20,
                        ml: 0.25,
                        borderRadius: 999,
                        color: activePalette.liveColor,
                        backgroundColor: activePalette.liveBg,
                        border: `1px solid ${activePalette.liveBorder}`,
                        flexShrink: 0,
                        "& .MuiChip-label": {
                          px: 0.75,
                          fontSize: 10,
                          fontWeight: 700,
                          letterSpacing: "0.02em",
                        },
                      }}
                    />
                  ) : isPausedNow ? (
                    <Chip
                      icon={
                        <PauseCircleRoundedIcon
                          sx={{
                            fontSize: "13px !important",
                            color: `${pausedPalette.chipColor} !important`,
                          }}
                        />
                      }
                      label="Paused"
                      size="small"
                      sx={{
                        height: 20,
                        ml: 0.25,
                        borderRadius: 999,
                        color: pausedPalette.chipColor,
                        backgroundColor: pausedPalette.chipBg,
                        border: `1px solid ${pausedPalette.chipBorder}`,
                        flexShrink: 0,
                        "& .MuiChip-label": {
                          px: 0.75,
                          fontSize: 10,
                          fontWeight: 700,
                          letterSpacing: "0.02em",
                        },
                      }}
                    />
                  ) : null}
                </Stack>

                {subtitle ? (
                  <Typography
                    variant="caption"
                    sx={{
                      display: "block",
                      mt: 0.1,
                      color: "text.secondary",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {subtitle}
                  </Typography>
                ) : null}
              </Box>
            </Stack>

            {!isActiveNow && !isPausedNow ? (
              <Chip
                label={tone.label}
                size="small"
                sx={{
                  height: 20,
                  borderRadius: 1,
                  color: tone.color,
                  backgroundColor: tone.bg,
                  border: `1px solid ${tone.border}`,
                  "& .MuiChip-label": {
                    px: 0.75,
                    fontSize: 10,
                    fontWeight: 500,
                  },
                }}
              />
            ) : null}
          </Stack>

          {participationText ? (
            <Typography variant="caption" color="text.secondary" sx={{ lineHeight: 1.2 }}>
              {participationText}
              {windows.length > 1 ? ` • ${windows.length} visits` : ""}
            </Typography>
          ) : null}
          {!isCompleted && !hasLeft ? (
            <Stack spacing={0.35}>
              <Stack direction="row" spacing={0.5} alignItems="center">
                <ScheduleRoundedIcon
                  sx={{
                    fontSize: 13,
                    color: isActiveNow
                      ? activePalette.iconColor
                      : isPausedNow
                        ? pausedPalette.iconColor
                        : "text.secondary",
                  }}
                />
                <Typography
                  variant="caption"
                  sx={{
                    color: isActiveNow
                      ? activePalette.liveColor
                      : isPausedNow
                        ? pausedPalette.chipColor
                        : "text.secondary",
                  }}
                >
                  {timeText}
                </Typography>
              </Stack>

              {location ? (
                <Stack direction="row" spacing={0.5} alignItems="center">
                  <LocationOnRoundedIcon
                    sx={{
                      fontSize: 13,
                      color: isActiveNow
                      ? activePalette.iconColor
                      : isPausedNow
                        ? pausedPalette.iconColor
                        : "text.secondary",
                    }}
                  />
                  <Typography
                    variant="caption"
                    sx={{
                      color: isActiveNow
                        ? activePalette.liveColor
                        : isPausedNow
                          ? pausedPalette.chipColor
                          : "text.secondary",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {location}
                  </Typography>
                </Stack>
              ) : null}
            </Stack>
          ) : null}
        </Stack>
      </Paper>
    );
  }

  const headerH = 96;
  const outerPad = 16;
  const gridH = `calc(100vh - ${headerH}px - ${outerPad * 2}px - 12px)`;

  return (
    <ProtectedPage fallbackTitle="Office Display">
      <Box
        component="main"
        sx={{
          minHeight: "100vh",
          height: "100vh",
          overflow: "hidden",
          p: `${outerPad}px`,
          backgroundColor: "background.default",
          color: "text.primary",
          display: "flex",
          flexDirection: "column",
          gap: 1.5,
          boxSizing: "border-box",
        }}
      >
        <Box
          sx={{
            height: `${headerH}px`,
            px: 0.5,
            pb: 1,
            display: "flex",
            alignItems: "center",
            flexShrink: 0,
          }}
        >
          <Stack
            direction="row"
            alignItems="center"
            justifyContent="space-between"
            spacing={2}
            sx={{ width: "100%" }}
          >
            <Stack direction="row" spacing={2.25} alignItems="center" minWidth={0}>
              <Box
                sx={{
                  position: "relative",
                  width: 300,
                  height: 82,
                  flexShrink: 0,
                }}
              >
                <Image
                  src="/brand/dcflow-logo.png"
                  alt="DCFlow"
                  fill
                  priority
                  sizes="300px"
                  style={{ objectFit: "contain" }}
                />
              </Box>

              <Stack spacing={0.5} minWidth={0}>
                <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap">
                  <Chip
                    icon={<CalendarMonthRoundedIcon />}
                    label="Office Display"
                    size="small"
                    sx={{
                      backgroundColor: alpha(theme.palette.primary.main, 0.12),
                      border: `1px solid ${alpha(theme.palette.primary.main, 0.20)}`,
                    }}
                  />
                  <Chip
                    icon={<RefreshRoundedIcon />}
                    label={`Live • ${lastUpdated || "—"}`}
                    size="small"
                    sx={{
                      backgroundColor: alpha("#FFFFFF", 0.04),
                      border: `1px solid ${alpha("#FFFFFF", 0.08)}`,
                    }}
                  />
                </Stack>

                <Typography
                  variant="h5"
                  sx={{
                    lineHeight: 1.1,
                    fontWeight: 800,
                    letterSpacing: "-0.02em",
                  }}
                >
                  {weekLabel}
                </Typography>

                <Typography variant="body2" color="text.secondary">
                  Technician schedule overview with meetings, company holidays, approved PTO, and weekly visibility
                </Typography>
              </Stack>
            </Stack>

            {canControlWeek ? (
              <Stack direction="row" spacing={1} alignItems="center" flexShrink={0}>
                <Button
                  variant="outlined"
                  color="primary"
                  startIcon={<ChevronLeftRoundedIcon />}
                  onClick={() => setWeekOffset((p) => p - 1)}
                  sx={{ minWidth: 108, borderRadius: 999 }}
                >
                  Prev
                </Button>

                <Button
                  variant="contained"
                  onClick={() => setWeekOffset(0)}
                  sx={{ minWidth: 118, borderRadius: 999 }}
                >
                  This Week
                </Button>

                <Button
                  variant="outlined"
                  color="primary"
                  endIcon={<ChevronRightRoundedIcon />}
                  onClick={() => setWeekOffset((p) => p + 1)}
                  sx={{ minWidth: 108, borderRadius: 999 }}
                >
                  Next
                </Button>
              </Stack>
            ) : null}
          </Stack>
        </Box>

        <Paper
          elevation={0}
          sx={{
            height: gridH,
            minHeight: 0,
            overflow: "hidden",
            borderRadius: 1.5,
            border: `1px solid ${alpha("#FFFFFF", 0.08)}`,
            backgroundColor: alpha("#FFFFFF", 0.02),
            display: "flex",
            flexDirection: "column",
          }}
        >
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: `252px repeat(${days.length}, 1fr)`,
              borderBottom: `1px solid ${alpha("#FFFFFF", 0.08)}`,
              backgroundColor: alpha("#FFFFFF", 0.015),
              flexShrink: 0,
            }}
          >
            <Box
              sx={{
                px: 1.5,
                py: 1.25,
                display: "flex",
                alignItems: "center",
                gap: 0.75,
              }}
            >
              <GroupsRoundedIcon sx={{ color: "primary.light", fontSize: 18 }} />
              <Typography variant="subtitle2">Technician</Typography>
            </Box>

            {days.map(({ d, iso }) => {
              const ptoEntries = Object.values(ptoByUidByDate)
                .map((byDate) => byDate[iso])
                .filter((pto): pto is PtoDay => Boolean(pto));
              const holidays = holidaysByDate[iso] || [];
              const meetings = eventsByDate[iso] || [];

              const holidayLabel =
                holidays.length === 1 ? holidays[0].name : `${holidays.length} Holidays`;

              const ptoLabel =
                ptoEntries.length === 1
                  ? `PTO: ${firstNameOnly(ptoEntries[0].employeeName)} • ${ptoTimeText(ptoEntries[0])}`
                  : `PTO: ${ptoEntries.length} employees`;

              const visibleMeetings = meetings.slice(0, 1);
              const extraMeetings = Math.max(0, meetings.length - visibleMeetings.length);

              return (
                <Box
                  key={iso}
                  sx={{
                    px: 1.2,
                    py: 1.1,
                    borderLeft: `1px solid ${alpha("#FFFFFF", 0.08)}`,
                    overflow: "hidden",
                  }}
                >
                  <Stack spacing={0.5}>
                    <Stack
                      direction="row"
                      justifyContent="space-between"
                      spacing={1}
                      alignItems="center"
                    >
                      <Stack
                        direction="row"
                        spacing={0.75}
                        alignItems="center"
                        sx={{
                          minWidth: 0,
                          flex: 1,
                          overflow: "hidden",
                        }}
                      >
                        <Typography
                          variant="subtitle2"
                          sx={{ flexShrink: 0 }}
                        >
                          {formatDowShort(d)}
                        </Typography>

                        {holidays.length ? (
                          <Chip
                            size="small"
                            icon={<CelebrationRoundedIcon sx={{ fontSize: 15 }} />}
                            label={holidayLabel}
                            variant="outlined"
                            sx={{
                              maxWidth: "100%",
                              borderRadius: 1.25,
                              fontWeight: 600,
                              color: "#FFE6A7",
                              backgroundColor: "rgba(245,158,11,0.10)",
                              border: "1px solid rgba(245,158,11,0.24)",
                              "& .MuiChip-label": {
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                                whiteSpace: "nowrap",
                              },
                            }}
                          />
                        ) : null}

                        {ptoEntries.length ? (
                          <Chip
                            size="small"
                            icon={<BeachAccessRoundedIcon sx={{ fontSize: 15 }} />}
                            label={ptoLabel}
                            color="secondary"
                            variant="outlined"
                            sx={{
                              maxWidth: "100%",
                              borderRadius: 1.25,
                              fontWeight: 500,
                              "& .MuiChip-label": {
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                                whiteSpace: "nowrap",
                              },
                            }}
                          />
                        ) : null}

                        {visibleMeetings.map((e) => (
                          <Chip
                            key={e.id}
                            size="small"
                            icon={<CampaignRoundedIcon sx={{ fontSize: 15 }} />}
                            label={meetingChipLabel(e)}
                            variant="outlined"
                            sx={{
                              maxWidth: "100%",
                              borderRadius: 1.25,
                              fontWeight: 500,
                              color: "#DDFBE8",
                              backgroundColor: alpha(theme.palette.success.main, 0.10),
                              border: `1px solid ${alpha(theme.palette.success.main, 0.24)}`,
                              "& .MuiChip-label": {
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                                whiteSpace: "nowrap",
                              },
                              "& .MuiChip-icon": {
                                color: "#B8F5CC",
                              },
                            }}
                          />
                        ))}

                        {extraMeetings > 0 ? (
                          <Chip
                            size="small"
                            label={`+${extraMeetings} more`}
                            variant="outlined"
                            sx={{
                              borderRadius: 1.25,
                              fontWeight: 500,
                              color: "#DDFBE8",
                              backgroundColor: alpha(theme.palette.success.main, 0.06),
                              border: `1px solid ${alpha(theme.palette.success.main, 0.18)}`,
                            }}
                          />
                        ) : null}
                      </Stack>

                      <Typography variant="caption" color="text.secondary" sx={{ flexShrink: 0 }}>
                        {formatIsoMDY(iso)}
                      </Typography>
                    </Stack>
                  </Stack>
                </Box>
              );
            })}
          </Box>

          <Box
            sx={{
              flex: 1,
              minHeight: 0,
              display: "grid",
              gridTemplateRows: `repeat(${Math.max(1, rows.length)}, minmax(0, 1fr))`,
              overflow: "hidden",
            }}
          >
            {rows.map((r) => (
              <Box
                key={r.key}
                sx={{
                  display: "grid",
                  gridTemplateColumns: `252px repeat(${days.length}, 1fr)`,
                  borderTop: `1px solid ${alpha("#FFFFFF", 0.06)}`,
                  minHeight: 0,
                  overflow: "hidden",
                }}
              >
                <Box
                  sx={{
                    px: 1.5,
                    py: 1.2,
                    borderRight: `1px solid ${alpha("#FFFFFF", 0.08)}`,
                    backgroundColor: alpha("#FFFFFF", 0.015),
                    display: "flex",
                    alignItems: "center",
                    gap: 0.75,
                    minWidth: 0,
                  }}
                >
                  <Box
                    sx={{
                      width: 24,
                      height: 24,
                      borderRadius: 1,
                      display: "grid",
                      placeItems: "center",
                      backgroundColor:
                        r.key === "UNASSIGNED"
                          ? alpha(theme.palette.warning.main, 0.12)
                          : alpha(theme.palette.primary.main, 0.12),
                      color:
                        r.key === "UNASSIGNED"
                          ? "#FFD89C"
                          : theme.palette.primary.light,
                      flexShrink: 0,
                    }}
                  >
                    {r.key === "UNASSIGNED" ? (
                      <AssignmentLateRoundedIcon sx={{ fontSize: 14 }} />
                    ) : (
                      <HandymanRoundedIcon sx={{ fontSize: 14 }} />
                    )}
                  </Box>

                  <Typography
                    variant="subtitle2"
                    sx={{
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {r.label}
                  </Typography>
                </Box>

                {days.map(({ iso }) => {
                  const rowKey = r.key === "UNASSIGNED" ? "UNASSIGNED" : r.key;
                  const cellTrips = grid.get(rowKey)?.get(iso) || [];
                  const pto = rowKey !== "UNASSIGNED" ? ptoByUidByDate[rowKey]?.[iso] : null;
                  const isFullDayPto = pto ? ptoIsFullDay(pto) : false;
                  const holidays = holidaysByDate[iso] || [];
                  const isHoliday = holidays.length > 0;

                  return (
                    <Box
                      key={`${r.key}_${iso}`}
                      sx={{
                        p: 1,
                        borderLeft: `1px solid ${alpha("#FFFFFF", 0.06)}`,
                        minHeight: 0,
                        overflow: "hidden",
                        display: "flex",
                        flexDirection: "column",
                        gap: 0.7,
                        backgroundColor: isFullDayPto
                          ? alpha(theme.palette.secondary.main, 0.08)
                          : isHoliday
                            ? "rgba(245,158,11,0.06)"
                            : "transparent",
                      }}
                    >
                      {pto ? (
                        <Chip
                          size="small"
                          icon={<BeachAccessRoundedIcon sx={{ fontSize: 15 }} />}
                          label={`PTO • ${ptoTimeText(pto)}`}
                          color="secondary"
                          variant="outlined"
                          sx={{
                            width: "fit-content",
                            borderRadius: 1.25,
                            fontWeight: 500,
                            flexShrink: 0,
                          }}
                        />
                      ) : null}

                      {cellTrips.length === 0 ? (
                        <Paper
                          elevation={0}
                          sx={{
                            minHeight: 64,
                            borderRadius: 1.5,
                            border: `1px dashed ${alpha("#FFFFFF", 0.12)}`,
                            backgroundColor: "transparent",
                            display: "grid",
                            placeItems: "center",
                            color: "text.secondary",
                            flexShrink: 0,
                          }}
                        >
                          <Typography variant="caption">
                            {pto
                              ? isFullDayPto
                                ? "PTO"
                                : `Available outside ${ptoTimeText(pto)}`
                              : isHoliday
                                ? "Holiday"
                                : "—"}
                          </Typography>
                        </Paper>
                      ) : (
                        <Box
                          sx={{
                            minHeight: 0,
                            overflowY: "auto",
                            overflowX: "hidden",
                            display: "grid",
                            alignContent: "start",
                            gap: 0.7,
                            pr: 0.25,
                            "&::-webkit-scrollbar": {
                              width: 6,
                            },
                            "&::-webkit-scrollbar-thumb": {
                              backgroundColor: alpha("#FFFFFF", 0.16),
                              borderRadius: 999,
                            },
                            "&::-webkit-scrollbar-track": {
                              backgroundColor: "transparent",
                            },
                          }}
                        >
                          {cellTrips.map((trip) =>
                            renderTripCard(
                              trip,
                              rowKey === "UNASSIGNED" ? null : rowKey
                            )
                          )}
                        </Box>
                      )}
                    </Box>
                  );
                })}
              </Box>
            ))}
          </Box>
        </Paper>

        {loading ? (
          <Alert
            severity="info"
            variant="outlined"
            sx={{
              borderRadius: 1.5,
              flexShrink: 0,
            }}
          >
            Loading office display…
          </Alert>
        ) : null}

        {error ? (
          <Alert
            severity="error"
            variant="outlined"
            sx={{
              borderRadius: 1.5,
              flexShrink: 0,
            }}
          >
            {error}
          </Alert>
        ) : null}
      </Box>
    </ProtectedPage>
  );
}