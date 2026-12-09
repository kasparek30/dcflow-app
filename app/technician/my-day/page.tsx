// app/technician/my-day/page.tsx
"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  updateDoc,
  where,
} from "firebase/firestore";
import {
  Alert,
  Box,
  Button,
  Card,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Chip,
  Divider,
  FormControl,
  FormControlLabel,
  InputAdornment,
  InputLabel,
  MenuItem,
  Select,
  Snackbar,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import type { SelectChangeEvent } from "@mui/material/Select";
import SharedTripCard from "../../../components/trips/SharedTripCard";
import { alpha, useTheme } from "@mui/material/styles";
import TodayRoundedIcon from "@mui/icons-material/TodayRounded";
import CalendarMonthRoundedIcon from "@mui/icons-material/CalendarMonthRounded";
import AccessTimeFilledRoundedIcon from "@mui/icons-material/AccessTimeFilledRounded";
import EngineeringRoundedIcon from "@mui/icons-material/EngineeringRounded";
import CelebrationRoundedIcon from "@mui/icons-material/CelebrationRounded";
import CampaignRoundedIcon from "@mui/icons-material/CampaignRounded";
import WarningAmberRoundedIcon from "@mui/icons-material/WarningAmberRounded";
import NotesRoundedIcon from "@mui/icons-material/NotesRounded";
import LocationOnRoundedIcon from "@mui/icons-material/LocationOnRounded";
import PlayArrowRoundedIcon from "@mui/icons-material/PlayArrowRounded";
import SearchRoundedIcon from "@mui/icons-material/SearchRounded";
import BeachAccessRoundedIcon from "@mui/icons-material/BeachAccessRounded";
import ContentCopyRoundedIcon from "@mui/icons-material/ContentCopyRounded";
import ReceiptLongRoundedIcon from "@mui/icons-material/ReceiptLongRounded";
import GroupAddRoundedIcon from "@mui/icons-material/GroupAddRounded";
import PersonRemoveRoundedIcon from "@mui/icons-material/PersonRemoveRounded";
import AppShell from "../../../components/AppShell";
import AcademyReminder from "../../../components/academy/AcademyReminder";
import ProtectedPage from "../../../components/ProtectedPage";
import { useAuthContext } from "../../../src/context/auth-context";
import { db } from "../../../src/lib/firebase";
import { formatTimeRange12h } from "../../../src/lib/time-format";
import {
  addWorkerToActiveTrip,
  getWorkerTimerStatus,
  removeWorkerFromActiveTrip,
  switchWorkerToTrip,
  type TripParticipationRole,
  type WorkerTimersByUid,
} from "../../../src/lib/worker-trip-timers";
import AttachFileRoundedIcon from "@mui/icons-material/AttachFileRounded";
import {
  generatePurchaseOrderForProjectTrip,
  generatePurchaseOrderForTrip,
} from "../../../src/lib/purchase-orders";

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
  projectId?: string | null;
  projectStageKey?: string | null;
  serviceTicketId?: string | null;
};

type TripConfirmedEntry = {
  hours: number;
  note?: string | null;
  confirmedAt: string;
};

type Trip = {
  id: string;
  active: boolean;
  type?: "project" | "service" | string;
  status?: string;
  date?: string;
  timeWindow?: "am" | "pm" | "all_day" | "custom" | string;
  startTime?: string;
  endTime?: string;
  crew?: TripCrew;
  link?: TripLink;
  // Instructions from dispatch belong to the individual trip, not the ticket.
  notes?: string | null;
  dispatchNotesUpdatedAt?: string | null;
  dispatchNotesUpdatedByName?: string | null;
  dispatchNotesRevision?: number | null;
  cancelReason?: string | null;
  confirmedBy?: Record<string, TripConfirmedEntry> | null;
  completedAt?: string | null;
  completedByUid?: string | null;
  timerState?: string | null;
  workerTimers?: WorkerTimersByUid | null;
};

type DailyCrewOverride = {
  id: string;
  active: boolean;
  date: string;
  helperUid: string;
  assignedTechUid: string;
  note?: string | null;
};

type MyDayItem = {
  id: string;
  headerText: string;
  titleMeta?: string;
  subLine: string;
  techText: string;
  helperText?: string;
  secondaryTechText?: string;
  secondaryHelperText?: string;
  issueDetailsText?: string;
  // Trip-level dispatch instructions, independent of issue and follow-up notes.
  dispatchNotesText?: string;
  dispatchNotesUpdatedAt?: string | null;
  dispatchNotesUpdatedByName?: string | null;
  dispatchNotesRevision?: number;
  followUpText?: string;
  status: string;
  sortKey: string;
  href: string;
  tripType?: string;
  tripDate?: string;
  tripWindow?: string;
  tripStartTime?: string;
  tripEndTime?: string;
  projectId?: string | null;
  projectStageKey?: string | null;
  timerState?: string;
  workerTimerState?: string;
  isActive?: boolean;
  isPaused?: boolean;
  hasAttachments?: boolean;
  attachmentCount?: number;
  lastAttachmentPhase?: string | null;
  crew?: TripCrew;
  workerTimers?: WorkerTimersByUid | null;
};

type EmployeeOption = {
  uid: string;
  displayName: string;
  role: string;
  active: boolean;
};

type ServiceTicketLite = {
  id: string;
  issueSummary?: string;
  issueDetails?: string;
  status?: string;
  customerDisplayName?: string;
  customerPhone?: string;
  serviceAddressLabel?: string;
  serviceAddressLine1?: string;
  serviceAddressLine2?: string;
  serviceCity?: string;
  serviceState?: string;
  servicePostalCode?: string;
  hasAttachments?: boolean;
  attachmentCount?: number;
  lastAttachmentPhase?: string | null;
};

type ProjectLite = {
  id: string;
  projectName?: string;
  serviceAddressLabel?: string;
  serviceAddressLine1?: string;
  serviceAddressLine2?: string;
  serviceCity?: string;
  serviceState?: string;
  servicePostalCode?: string;
};

type CompanyHoliday = {
  id: string;
  holidayDate: string;
  name: string;
  active: boolean;
  scheduleBlocked?: boolean;
};

type CompanyEvent = {
  id: string;
  date: string;
  title: string;
  active: boolean;
  timeWindow?: "am" | "pm" | "all_day" | "custom" | string | null;
  startTime?: string | null;
  endTime?: string | null;
  location?: string | null;
  notes?: string | null;
  type?: string | null;
  appliesToRoles?: string[] | null;
  appliesToUids?: string[] | null;
  appliesToNames?: string[] | null;
};

type PtoRequestLite = {
  id: string;
  employeeId: string;
  employeeName?: string;
  startDate: string;
  endDate: string;
  status: string;
  hoursPerDay?: number | null;
  requestDayType?: "full_day" | "partial_day" | string | null;
  partialDayType?: "am" | "pm" | "custom" | string | null;
  partialStartTime?: string | null;
  partialEndTime?: string | null;
  notes?: string | null;
  active?: boolean;
};

type GeneratedPoDialogState = {
  open: boolean;
  poCode: string;
  tripId: string;
};

function isoTodayLocal() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function nowIso() {
  return new Date().toISOString();
}

function toDateTimeLocalValue(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  const offsetMs = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
}

function dateTimeLocalToIso(value: string) {
  const date = new Date(value);
  if (!value || !Number.isFinite(date.getTime())) {
    throw new Error("Enter a valid actual crew start time.");
  }
  return date.toISOString();
}

function formatCrewTimestamp(value?: string | null) {
  if (!value) return "now";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "now";
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function safeStr(x: unknown) {
  return typeof x === "string" ? x : "";
}

function uniqueTrimmedStrings(values: Array<string | null | undefined>) {
  return Array.from(
    new Set(
      values
        .map((value) => String(value || "").trim())
        .filter(Boolean)
    )
  );
}

function normalizeStatus(s?: string) {
  return (s || "").toLowerCase().trim();
}

function normalizeRole(role?: string | null) {
  return String(role || "")
    .trim()
    .toLowerCase();
}

function formatRoleLabel(role?: string | null) {
  const raw = normalizeRole(role);
  if (!raw) return "Employee";
  return raw
    .split("_")
    .map((part) => (part ? part.charAt(0).toUpperCase() + part.slice(1) : ""))
    .join(" ");
}

function eventAppliesToUid(e: CompanyEvent, uid?: string | null, role?: string | null) {
  const cleanUid = String(uid || "").trim();
  const attendeeUids = uniqueTrimmedStrings(e.appliesToUids || []);
  if (attendeeUids.length > 0) {
    if (!cleanUid) return false;
    return attendeeUids.includes(cleanUid);
  }

  const roles = uniqueTrimmedStrings(e.appliesToRoles || []).map((item) => normalizeRole(item));
  if (roles.length === 0) return true;
  return roles.includes(normalizeRole(role));
}

function formatWindow(window?: string) {
  const w = (window || "").toLowerCase();
  if (w === "am") return "Morning (8 AM–12 PM)";
  if (w === "pm") return "Afternoon (1 PM–5 PM)";
  if (w === "all_day") return "All Day (8 AM–5 PM)";
  return window || "—";
}

function formatTripTimeLine(timeWindow?: string, startTime?: string, endTime?: string) {
  const range = formatTimeRange12h(startTime, endTime);
  if (range) return range;
  return formatWindow(timeWindow);
}


function projectStageLabel(stageKey?: string | null) {
  const key = String(stageKey || "").trim();
  if (key === "roughIn") return "Rough-In";
  if (key === "topOutVent") return "Top-Out / Vent";
  if (key === "trimFinish") return "Trim / Finish";
  if (key === "tm_work") return "Current Billing Period";
  if (!key) return "";

  return key
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replaceAll("_", " ")
    .replaceAll("-", " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (match) => match.toUpperCase());
}

function formatType(type?: string) {
  const t = (type || "").toLowerCase();
  if (t === "project") return "Project";
  if (t === "service") return "Service";
  return type ? type : "Trip";
}

function buildHref(trip: Trip, viewerRole?: string | null) {
  const link = trip.link;
  if (!link) return "/trips";

  const role = normalizeRole(viewerRole);
  const isFieldCrewRole =
    role === "technician" || role === "helper" || role === "apprentice";

  if (String(trip.type || "").toLowerCase() === "project") {
    if (isFieldCrewRole) return `/technician/project-trips/${trip.id}`;
    if (link.projectId) return `/projects/${link.projectId}`;
    return `/trips/${trip.id}`;
  }

  if (link.serviceTicketId) return `/service-tickets/${link.serviceTicketId}`;
  if (link.projectId) return `/projects/${link.projectId}`;
  return "/trips";
}

function isUidInCrew(uid: string, crew?: TripCrew) {
  if (!uid) return false;
  return (
    crew?.primaryTechUid === uid ||
    crew?.helperUid === uid ||
    crew?.secondaryTechUid === uid ||
    crew?.secondaryHelperUid === uid
  );
}

function crewDisplay(crew?: TripCrew) {
  const primary = crew?.primaryTechName || crew?.primaryTechUid || "Unassigned";

  const helper =
    crew?.helperName || crew?.helperUid
      ? `Helper: ${crew?.helperName || crew?.helperUid}`
      : undefined;

  const secondaryTech =
    crew?.secondaryTechName || crew?.secondaryTechUid
      ? `2nd Tech: ${crew?.secondaryTechName || crew?.secondaryTechUid}`
      : undefined;

  const secondaryHelper =
    crew?.secondaryHelperName || crew?.secondaryHelperUid
      ? `2nd Helper: ${crew?.secondaryHelperName || crew?.secondaryHelperUid}`
      : undefined;

  return { primary, helper, secondaryTech, secondaryHelper };
}

function buildAddressLine(t: ServiceTicketLite) {
  const parts: string[] = [];
  const line1 = safeStr(t.serviceAddressLine1).trim();
  const line2 = safeStr(t.serviceAddressLine2).trim();
  const city = safeStr(t.serviceCity).trim();
  const state = safeStr(t.serviceState).trim();
  const zip = safeStr(t.servicePostalCode).trim();

  if (line1) parts.push(line1);
  if (line2) parts.push(line2);

  const cityStateZip = [city, state, zip].filter(Boolean).join(" ");
  if (cityStateZip) parts.push(cityStateZip);

  return parts.filter(Boolean).join(" • ");
}

function buildServiceTicketHeader(t?: ServiceTicketLite) {
  const customerName = safeStr(t?.customerDisplayName).trim();
  const summary = safeStr(t?.issueSummary).trim();

  if (customerName && summary) return `${customerName}: ${summary}`;
  if (customerName) return customerName;
  if (summary) return summary;
  return "Service Ticket";
}

function buildProjectAddressLine(p: ProjectLite) {
  const parts: string[] = [];
  const line1 = safeStr(p.serviceAddressLine1).trim();
  const line2 = safeStr(p.serviceAddressLine2).trim();
  const city = safeStr(p.serviceCity).trim();
  const state = safeStr(p.serviceState).trim();
  const zip = safeStr(p.servicePostalCode).trim();

  if (line1) parts.push(line1);
  if (line2) parts.push(line2);

  const cityStateZip = [city, state, zip].filter(Boolean).join(" ");
  if (cityStateZip) parts.push(cityStateZip);

  return parts.filter(Boolean).join(" • ");
}

function normalizeTimerState(timerState?: string | null, status?: string) {
  const ts = String(timerState || "").toLowerCase().trim();
  if (ts === "running" || ts === "paused" || ts === "complete") return ts;

  const s = normalizeStatus(status);
  if (s === "in_progress") return "running";
  if (s === "complete" || s === "completed" || s === "cancelled") return "complete";
  return "not_started";
}

function timeSortKey(startTime?: string, window?: string) {
  const st = safeStr(startTime);
  if (st) return st;

  const w = (window || "").toLowerCase();
  if (w === "am") return "08:00";
  if (w === "pm") return "13:00";
  if (w === "all_day") return "08:00";
  return "99:99";
}

function formatEventTime(e: CompanyEvent) {
  const w = String(e.timeWindow || "").toLowerCase();
  if (w === "all_day") return "All Day";
  if (w === "am") return "Morning (8 AM–12 PM)";
  if (w === "pm") return "Afternoon (1 PM–5 PM)";

  const range = formatTimeRange12h(e.startTime, e.endTime);
  if (range) return range;

  return "—";
}

function isoDateFallsInRange(targetIso: string, startIso?: string, endIso?: string) {
  const target = safeStr(targetIso);
  const start = safeStr(startIso);
  const end = safeStr(endIso) || start;

  if (!target || !start) return false;
  return target >= start && target <= end;
}

function formatPtoDateRange(startDate?: string, endDate?: string) {
  const start = safeStr(startDate);
  const end = safeStr(endDate) || start;
  if (!start) return "—";
  if (start === end) return start;
  return `${start} → ${end}`;
}

function timeToMinutes(hhmm?: string | null) {
  const raw = String(hhmm || "").trim();
  if (!/^\d{2}:\d{2}$/.test(raw)) return null;

  const [hh, mm] = raw.split(":").map(Number);
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return null;
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;

  return hh * 60 + mm;
}

function currentLocalMinutes() {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
}

function formatPtoTimeRangeForDisplay(pto: PtoRequestLite) {
  const range = getPtoMinutesRange(pto);

  if (!range) return "All Day";
  if (range.label) return range.label;

  return "Partial Day";
}

function getPtoMinutesRange(pto: PtoRequestLite): {
  startMinutes: number;
  endMinutes: number;
  label: string;
} | null {
  const requestDayType = String(pto.requestDayType || "").trim().toLowerCase();
  const partialDayType = String(pto.partialDayType || "").trim().toLowerCase();

  const hasExplicitPartial =
    requestDayType === "partial_day" ||
    partialDayType === "am" ||
    partialDayType === "pm" ||
    partialDayType === "custom" ||
    Boolean(String(pto.partialStartTime || "").trim() && String(pto.partialEndTime || "").trim());

  const hoursPerDay =
    typeof pto.hoursPerDay === "number" && Number.isFinite(pto.hoursPerDay)
      ? pto.hoursPerDay
      : null;

  const looksLikePartialByHours =
    hoursPerDay !== null && hoursPerDay > 0 && hoursPerDay < 8;

  if (!hasExplicitPartial && !looksLikePartialByHours) {
    return null;
  }

  if (partialDayType === "am") {
    return {
      startMinutes: 8 * 60,
      endMinutes: 12 * 60,
      label: "8AM–12PM",
    };
  }

  if (partialDayType === "pm") {
    return {
      startMinutes: 13 * 60,
      endMinutes: 17 * 60,
      label: "1PM–5PM",
    };
  }

  const start = String(pto.partialStartTime || "").trim();
  const end = String(pto.partialEndTime || "").trim();
  const startMinutes = timeToMinutes(start);
  const endMinutes = timeToMinutes(end);

  if (startMinutes !== null && endMinutes !== null && endMinutes > startMinutes) {
    return {
      startMinutes,
      endMinutes,
      label: `${formatTimeRange12h(start, end) || `${start}–${end}`}`,
    };
  }

  // Safe fallback for older 4-hour records that were intended as morning PTO.
  if (looksLikePartialByHours && hoursPerDay !== null && hoursPerDay <= 4) {
    return {
      startMinutes: 8 * 60,
      endMinutes: 12 * 60,
      label: "8AM–12PM",
    };
  }

  return null;
}

function isPtoActiveNow(pto: PtoRequestLite, todayIso: string) {
  if (!isoDateFallsInRange(todayIso, pto.startDate, pto.endDate)) return false;

  const range = getPtoMinutesRange(pto);

  // Full-day PTO remains active all day.
  if (!range) return true;

  const nowMinutes = currentLocalMinutes();

  return nowMinutes >= range.startMinutes && nowMinutes < range.endMinutes;
}

type CrewPositionForPtoGuard =
  | "primaryTech"
  | "helper"
  | "secondaryTech"
  | "secondaryHelper";

type CrewPtoGuardEntry = {
  uid: string;
  name: string;
  position: CrewPositionForPtoGuard;
  label: string;
};

type CrewPtoStartGuardResult = {
  cleanedCrew: TripCrew;
  changed: boolean;
  warnings: string[];
  blockingMessages: string[];
  removedUids: string[];
};

function getCrewEntriesForPtoGuard(crew?: TripCrew | null): CrewPtoGuardEntry[] {
  const entries: CrewPtoGuardEntry[] = [];

  const add = (args: {
    uid?: string | null;
    name?: string | null;
    position: CrewPositionForPtoGuard;
    label: string;
    fallbackName: string;
  }) => {
    const uid = String(args.uid || "").trim();
    if (!uid) return;

    entries.push({
      uid,
      name: String(args.name || "").trim() || args.fallbackName,
      position: args.position,
      label: args.label,
    });
  };

  add({
    uid: crew?.primaryTechUid,
    name: crew?.primaryTechName,
    position: "primaryTech",
    label: "lead tech",
    fallbackName: "Lead Tech",
  });

  add({
    uid: crew?.helperUid,
    name: crew?.helperName,
    position: "helper",
    label: "helper",
    fallbackName: "Helper",
  });

  add({
    uid: crew?.secondaryTechUid,
    name: crew?.secondaryTechName,
    position: "secondaryTech",
    label: "secondary tech",
    fallbackName: "Secondary Tech",
  });

  add({
    uid: crew?.secondaryHelperUid,
    name: crew?.secondaryHelperName,
    position: "secondaryHelper",
    label: "secondary helper",
    fallbackName: "Secondary Helper",
  });

  return entries;
}

function getApprovedPtoForDate(
  requests: PtoRequestLite[],
  employeeId: string,
  date: string
) {
  const uid = String(employeeId || "").trim();
  const targetDate = String(date || "").trim();

  if (!uid || !targetDate) return null;

  return (
    requests.find(
      (request) =>
        request.active !== false &&
        String(request.employeeId || "").trim() === uid &&
        String(request.status || "").trim().toLowerCase() === "approved" &&
        isoDateFallsInRange(targetDate, request.startDate, request.endDate)
    ) || null
  );
}

function clearCrewPositionForPtoGuard(
  crew: TripCrew,
  position: CrewPositionForPtoGuard
): TripCrew {
  const next = { ...crew };

  if (position === "primaryTech") {
    next.primaryTechUid = null;
    next.primaryTechName = null;
  }

  if (position === "helper") {
    next.helperUid = null;
    next.helperName = null;
  }

  if (position === "secondaryTech") {
    next.secondaryTechUid = null;
    next.secondaryTechName = null;
  }

  if (position === "secondaryHelper") {
    next.secondaryHelperUid = null;
    next.secondaryHelperName = null;
  }

  return next;
}

function hasLeadTechForPtoGuard(crew?: TripCrew | null) {
  return Boolean(
    String(crew?.primaryTechUid || "").trim() ||
      String(crew?.secondaryTechUid || "").trim()
  );
}

async function loadApprovedPtoRequestsForCrewOnTrip(trip: Trip) {
  const crewEntries = getCrewEntriesForPtoGuard(trip.crew);
  const uniqueCrewUids = Array.from(new Set(crewEntries.map((entry) => entry.uid)));

  if (!trip.date || uniqueCrewUids.length === 0) return [] as PtoRequestLite[];

  const snaps = await Promise.all(
    uniqueCrewUids.map((uid) =>
      getDocs(query(collection(db, "ptoRequests"), where("employeeId", "==", uid))).catch(
        () => null
      )
    )
  );

  const rows: PtoRequestLite[] = [];

  for (const snap of snaps) {
    if (!snap) continue;

    for (const ds of snap.docs) {
      const d = ds.data() as any;

      const request: PtoRequestLite = {
        id: ds.id,
        employeeId: String(d.employeeId || "").trim(),
        employeeName: String(d.employeeName || "").trim() || undefined,
        startDate: String(d.startDate || "").trim(),
        endDate: String(d.endDate || d.startDate || "").trim(),
        status: String(d.status || "").trim().toLowerCase(),
        hoursPerDay:
          typeof d.hoursPerDay === "number" && Number.isFinite(d.hoursPerDay)
            ? d.hoursPerDay
            : null,
        requestDayType: d.requestDayType ?? null,
        partialDayType: d.partialDayType ?? null,
        partialStartTime: d.partialStartTime ?? null,
        partialEndTime: d.partialEndTime ?? null,
        notes: d.notes ?? null,
        active: typeof d.active === "boolean" ? d.active : true,
      };

      if (
        request.active !== false &&
        request.status === "approved" &&
        isPtoActiveNow(request, String(trip.date || ""))
      ) {
        rows.push(request);
      }
    }
  }

  return rows;
}

async function resolveCrewPtoStartGuard(trip: Trip): Promise<CrewPtoStartGuardResult> {
  const originalCrew = trip.crew || {};
  let cleanedCrew: TripCrew = { ...originalCrew };
  const warnings: string[] = [];
  const blockingMessages: string[] = [];
  const removedUids: string[] = [];

  const tripDate = String(trip.date || "").trim();
  if (!tripDate) {
    return { cleanedCrew, changed: false, warnings, blockingMessages, removedUids };
  }

  const approvedRequests = await loadApprovedPtoRequestsForCrewOnTrip(trip);
  const crewEntries = getCrewEntriesForPtoGuard(originalCrew);

  for (const entry of crewEntries) {
    const approvedPto = getApprovedPtoForDate(approvedRequests, entry.uid, tripDate);
    if (!approvedPto) continue;

    const dateRange = formatPtoDateRange(approvedPto.startDate, approvedPto.endDate);

    if (entry.position === "primaryTech") {
      blockingMessages.push(
        `${entry.name} is assigned as the lead tech but has approved PTO (${dateRange}). Assign an available lead tech before starting this trip.`
      );
      continue;
    }

    if (entry.position === "secondaryTech") {
      cleanedCrew = clearCrewPositionForPtoGuard(cleanedCrew, entry.position);
      removedUids.push(entry.uid);
      warnings.push(
        `${entry.name} was removed as secondary tech because they have approved PTO (${dateRange}).`
      );
      continue;
    }

    cleanedCrew = clearCrewPositionForPtoGuard(cleanedCrew, entry.position);
    removedUids.push(entry.uid);
    warnings.push(
      `${entry.name} was removed as ${entry.label} because they have approved PTO (${dateRange}).`
    );
  }

  if (!hasLeadTechForPtoGuard(cleanedCrew)) {
    blockingMessages.push(
      "This trip has no available lead tech assigned. Dispatch must assign a lead tech before work can start."
    );
  }

  return {
    cleanedCrew,
    changed: removedUids.length > 0,
    warnings,
    blockingMessages,
    removedUids,
  };
}

function buildPtoGuardedTripFromSnapshot(tripId: string, data: any): Trip {
  return {
    id: tripId,
    active: typeof data.active === "boolean" ? data.active : true,
    type: data.type ?? undefined,
    status: data.status ?? undefined,
    date: data.date ?? undefined,
    timeWindow: data.timeWindow ?? undefined,
    startTime: data.startTime ?? undefined,
    endTime: data.endTime ?? undefined,
    crew: data.crew ?? undefined,
    link: data.link ?? undefined,
    notes: data.notes ?? null,
    dispatchNotesUpdatedAt: data.dispatchNotesUpdatedAt ?? null,
    dispatchNotesUpdatedByName: data.dispatchNotesUpdatedByName ?? null,
    dispatchNotesRevision: typeof data.dispatchNotesRevision === "number" ? data.dispatchNotesRevision : 0,
    cancelReason: data.cancelReason ?? null,
    confirmedBy: (data.confirmedBy ?? null) as any,
    completedAt: data.completedAt ?? null,
    completedByUid: data.completedByUid ?? null,
    timerState: data.timerState ?? null,
    workerTimers: data.workerTimers ?? null,
  };
}

async function startProjectTripFromMyDay(args: {
  tripId: string;
  workerUid: string;
  startedByUid: string;
}) {
  const { tripId, workerUid, startedByUid } = args;
  if (!tripId) throw new Error("Missing tripId.");
  if (!workerUid) throw new Error("Missing workerUid.");

  const stamp = nowIso();
  const tripRef = doc(db, "trips", tripId);
  const guardSnap = await getDoc(tripRef);
  if (!guardSnap.exists()) throw new Error("Trip not found.");

  const guardTrip = buildPtoGuardedTripFromSnapshot(tripId, guardSnap.data() as any);
  const ptoGuard = await resolveCrewPtoStartGuard(guardTrip);
  if (ptoGuard.blockingMessages.length > 0) {
    throw new Error(ptoGuard.blockingMessages[0]);
  }

  if (ptoGuard.changed) {
    await updateDoc(tripRef, {
      crew: ptoGuard.cleanedCrew,
      crewConfirmed: ptoGuard.cleanedCrew,
      startCrewAvailabilityWarnings: ptoGuard.warnings,
      updatedAt: stamp,
      updatedByUid: startedByUid || null,
    });
  }

  const result = await switchWorkerToTrip({
    db,
    tripId,
    workerUid,
    actorUid: startedByUid || workerUid,
    startWholeCrewWhenTripNotStarted: false,
  });

  const projectId = String(guardTrip.link?.projectId || "").trim() || null;
  const projectStageKey = String(guardTrip.link?.projectStageKey || "").trim() || null;
  if (
    projectId &&
    (projectStageKey === "roughIn" ||
      projectStageKey === "topOutVent" ||
      projectStageKey === "trimFinish")
  ) {
    try {
      await updateDoc(doc(db, "projects", projectId), {
        [`${projectStageKey}.status`]: "in_progress",
        updatedAt: stamp,
      });
    } catch {
      // Non-blocking stage status update.
    }
  }

  return {
    ...result,
    alreadyStarted: normalizeStatus(guardTrip.status) === "in_progress",
    projectId,
    projectStageKey,
    crewWarnings: ptoGuard.warnings,
  };
}

async function startServiceTripFromMyDay(args: {
  tripId: string;
  workerUid: string;
  startedByUid: string;
}) {
  const { tripId, workerUid, startedByUid } = args;
  if (!tripId) throw new Error("Missing tripId.");
  if (!workerUid) throw new Error("Missing workerUid.");

  const stamp = nowIso();
  const tripRef = doc(db, "trips", tripId);
  const guardSnap = await getDoc(tripRef);
  if (!guardSnap.exists()) throw new Error("Trip not found.");

  const guardTrip = buildPtoGuardedTripFromSnapshot(tripId, guardSnap.data() as any);
  const ptoGuard = await resolveCrewPtoStartGuard(guardTrip);
  if (ptoGuard.blockingMessages.length > 0) {
    throw new Error(ptoGuard.blockingMessages[0]);
  }

  if (ptoGuard.changed) {
    await updateDoc(tripRef, {
      crew: ptoGuard.cleanedCrew,
      crewConfirmed: ptoGuard.cleanedCrew,
      startCrewAvailabilityWarnings: ptoGuard.warnings,
      updatedAt: stamp,
      updatedByUid: startedByUid || null,
    });
  }

  const result = await switchWorkerToTrip({
    db,
    tripId,
    workerUid,
    actorUid: startedByUid || workerUid,
    startWholeCrewWhenTripNotStarted: false,
  });

  return {
    ...result,
    alreadyStarted: normalizeStatus(guardTrip.status) === "in_progress",
    serviceTicketId: String(guardTrip.link?.serviceTicketId || "").trim() || null,
    crewWarnings: ptoGuard.warnings,
  };
}

function canGeneratePoForTrip(item: MyDayItem) {
  const tripType = String(item.tripType || "").toLowerCase().trim();
  if (tripType !== "service" && tripType !== "project") return false;

  const status = String(item.status || "").toLowerCase().trim();
  return status !== "complete" && status !== "completed" && status !== "cancelled";
}

function canGeneratePoForServiceTrip(item: MyDayItem) {
  return String(item.tripType || "").toLowerCase().trim() === "service" && canGeneratePoForTrip(item);
}

function canGeneratePoForProjectTrip(item: MyDayItem) {
  return String(item.tripType || "").toLowerCase().trim() === "project" && canGeneratePoForTrip(item);
}

function SectionHeader({
  title,
  subtitle,
  icon,
}: {
  title: string;
  subtitle?: string;
  icon?: React.ReactElement;
}) {
  return (
    <Stack
      direction={{ xs: "column", sm: "row" }}
      spacing={1.25}
      alignItems={{ xs: "flex-start", sm: "center" }}
      justifyContent="space-between"
    >
      <Stack direction="row" spacing={1} alignItems="center">
        {icon ? (
          <Box sx={{ display: "grid", placeItems: "center", color: "primary.light" }}>{icon}</Box>
        ) : null}

        <Box sx={{ minWidth: 0 }}>
          <Typography
            variant="h6"
            sx={{
              fontSize: { xs: "1rem", md: "1.05rem" },
              fontWeight: 800,
              letterSpacing: "-0.02em",
            }}
          >
            {title}
          </Typography>

          {subtitle ? (
            <Typography sx={{ mt: 0.35, color: "text.secondary", fontSize: 13, fontWeight: 500 }}>
              {subtitle}
            </Typography>
          ) : null}
        </Box>
      </Stack>
    </Stack>
  );
}

function SectionSurface({ children }: { children: React.ReactNode }) {
  return (
    <Card
      elevation={0}
      sx={{
        borderRadius: 4,
        overflow: "hidden",
      }}
    >
      {children}
    </Card>
  );
}

export default function TechnicianMyDayPage() {
  const theme = useTheme();
  const { appUser } = useAuthContext();

  const [loading, setLoading] = useState(true);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [override, setOverride] = useState<DailyCrewOverride | null>(null);
  const [error, setError] = useState("");
  const [startWarning, setStartWarning] = useState("");

  const [employeesLoading, setEmployeesLoading] = useState(true);
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [selectedEmployeeUid, setSelectedEmployeeUid] = useState<string>("");
  const [employeeSearch, setEmployeeSearch] = useState("");

  const [ticketById, setTicketById] = useState<Record<string, ServiceTicketLite>>({});
  const [projectById, setProjectById] = useState<Record<string, ProjectLite>>({});
  const [followUpByTicketId, setFollowUpByTicketId] = useState<Record<string, string>>({});

  const [startBusyTripId, setStartBusyTripId] = useState<string>("");
  const [crewDialogTripId, setCrewDialogTripId] = useState("");
  const [crewEmployeeUid, setCrewEmployeeUid] = useState("");
  const [crewParticipationRole, setCrewParticipationRole] =
    useState<TripParticipationRole>("helper");
  const [crewStartMode, setCrewStartMode] =
    useState<"now" | "earlier">("now");
  const [crewEffectiveStartLocal, setCrewEffectiveStartLocal] = useState("");
  const [crewSaving, setCrewSaving] = useState(false);
  const [crewError, setCrewError] = useState("");
  const [crewSuccess, setCrewSuccess] = useState("");

  const [showCompleted, setShowCompleted] = useState(false);

  const [holiday, setHoliday] = useState<CompanyHoliday | null>(null);
  const [companyEvents, setCompanyEvents] = useState<CompanyEvent[]>([]);
  const [currentPto, setCurrentPto] = useState<PtoRequestLite | null>(null);
  const [poBusyTripId, setPoBusyTripId] = useState("");
  const [generatedPoDialog, setGeneratedPoDialog] = useState<GeneratedPoDialogState>({
    open: false,
    poCode: "",
    tripId: "",
  });
  const [poSnackbar, setPoSnackbar] = useState("");
  const [notesDialogTripId, setNotesDialogTripId] = useState("");
  const [notesDraft, setNotesDraft] = useState("");
  const [notesOriginal, setNotesOriginal] = useState("");
  const [notesSaving, setNotesSaving] = useState(false);
  const [notesError, setNotesError] = useState("");
  const [notesSuccess, setNotesSuccess] = useState("");

  const [todayIso, setTodayIso] = useState(isoTodayLocal);

  // Keep My Day on the correct date if the app stays open overnight.
  useEffect(() => {
    const refreshDate = () => setTodayIso(isoTodayLocal());
    const timer = window.setInterval(refreshDate, 30_000);
    window.addEventListener("focus", refreshDate);
    document.addEventListener("visibilitychange", refreshDate);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshDate);
      document.removeEventListener("visibilitychange", refreshDate);
    };
  }, []);
  const myUid = appUser?.uid || "";
  const myRole = appUser?.role || "";
  const myName = (appUser as any)?.displayName || (appUser as any)?.name || "Me";

  const isFieldCrewRole =
    myRole === "technician" || myRole === "helper" || myRole === "apprentice";
  const isHelperRole = myRole === "helper" || myRole === "apprentice";

  const canViewOtherEmployees =
    myRole === "admin" || myRole === "dispatcher" || myRole === "manager";

  const whoUid = useMemo(() => {
    return canViewOtherEmployees ? (selectedEmployeeUid || myUid) : myUid;
  }, [canViewOtherEmployees, selectedEmployeeUid, myUid]);

  useEffect(() => {
    if (!selectedEmployeeUid && myUid) {
      setSelectedEmployeeUid(myUid);
    }
  }, [selectedEmployeeUid, myUid]);

  useEffect(() => {
    async function loadEmployees() {
      setEmployeesLoading(true);
      try {
        const snap = await getDocs(collection(db, "users"));
        const items: EmployeeOption[] = snap.docs
          .map((d) => {
            const data = d.data() as any;
            return {
              uid: String(data.uid ?? d.id),
              displayName: String(data.displayName ?? "Unnamed"),
              role: String(data.role ?? ""),
              active: Boolean(data.active ?? false),
            };
          })
          .filter((user) => user.active)
          .filter((user) => ["technician", "helper", "apprentice"].includes(normalizeRole(user.role)));

        items.sort((a, b) => a.displayName.localeCompare(b.displayName));
        setEmployees(items);
      } catch {
        setEmployees([]);
      } finally {
        setEmployeesLoading(false);
      }
    }

    loadEmployees();
  }, []);

  const filteredEmployees = useMemo(() => {
    const q = employeeSearch.trim().toLowerCase();
    if (!q) return employees;
    return employees.filter((employee) => {
      const haystack = `${employee.displayName} ${employee.role} ${formatRoleLabel(employee.role)}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [employees, employeeSearch]);

  function getSelectedEmployeeInfo(uid: string) {
    if (!uid) return { uid: "", displayName: "Employee", role: "technician" };

    if (uid === myUid) {
      return { uid, displayName: myName, role: myRole || "technician" };
    }

    const match = employees.find((employee) => employee.uid === uid);
    if (match) return { uid, displayName: match.displayName, role: match.role || "technician" };

    return { uid, displayName: uid, role: "technician" };
  }

  const selectedEmployeeInfo = useMemo(
    () => getSelectedEmployeeInfo(whoUid),
    [whoUid, employees, myUid, myName, myRole]
  );

  useEffect(() => {
    setLoading(true);
    setError("");

    const unsubs: Array<() => void> = [];

    const holidayQ = query(
      collection(db, "companyHolidays"),
      where("holidayDate", "==", todayIso),
      where("active", "==", true)
    );

    unsubs.push(
      onSnapshot(
        holidayQ,
        (snap) => {
          if (!snap.empty) {
            const hdoc = snap.docs[0];
            const d = hdoc.data() as any;

            setHoliday({
              id: hdoc.id,
              holidayDate: String(d.holidayDate ?? todayIso),
              name: String(d.name ?? d.title ?? "Holiday"),
              active: typeof d.active === "boolean" ? d.active : true,
              scheduleBlocked: typeof d.scheduleBlocked === "boolean" ? d.scheduleBlocked : undefined,
            });
          } else {
            setHoliday(null);
          }
        },
        () => {
          setHoliday(null);
        }
      )
    );

    const eventsQ = query(
      collection(db, "companyEvents"),
      where("date", "==", todayIso),
      where("active", "==", true)
    );

    unsubs.push(
      onSnapshot(
        eventsQ,
        (snap) => {
          const events: CompanyEvent[] = snap.docs
            .map((ds) => {
              const d = ds.data() as any;
              return {
                id: ds.id,
                date: String(d.date ?? todayIso),
                title: String(d.title ?? d.name ?? "Meeting"),
                active: typeof d.active === "boolean" ? d.active : true,
                timeWindow: d.timeWindow ?? null,
                startTime: d.startTime ?? null,
                endTime: d.endTime ?? null,
                location: d.location ?? null,
                notes: d.notes ?? d.description ?? null,
                type: d.type ?? null,
                appliesToRoles: Array.isArray(d.appliesToRoles) ? d.appliesToRoles : null,
                appliesToUids: Array.isArray(d.appliesToUids) ? d.appliesToUids : null,
                appliesToNames: Array.isArray(d.appliesToNames) ? d.appliesToNames : null,
              };
            })
            .filter((event) => event.active)
            .filter((event) => eventAppliesToUid(event, selectedEmployeeInfo.uid, selectedEmployeeInfo.role));

          events.sort((a, b) =>
            String(a.startTime || "99:99").localeCompare(String(b.startTime || "99:99"))
          );

          setCompanyEvents(events);
        },
        () => {
          setCompanyEvents([]);
        }
      )
    );

    const tripsQ = query(collection(db, "trips"), where("date", "==", todayIso));

    unsubs.push(
      onSnapshot(
        tripsQ,
        (snap) => {
          const todayTripItems: Trip[] = snap.docs.map((docSnap) => {
            const d = docSnap.data() as any;
            return {
              id: docSnap.id,
              active: typeof d.active === "boolean" ? d.active : true,
              type: d.type ?? undefined,
              status: d.status ?? undefined,
              date: d.date ?? undefined,
              timeWindow: d.timeWindow ?? undefined,
              startTime: d.startTime ?? undefined,
              endTime: d.endTime ?? undefined,
              crew: d.crew ?? undefined,
              link: d.link ?? undefined,
              notes: d.notes ?? null,
              dispatchNotesUpdatedAt: d.dispatchNotesUpdatedAt ?? null,
              dispatchNotesUpdatedByName: d.dispatchNotesUpdatedByName ?? null,
              dispatchNotesRevision:
                typeof d.dispatchNotesRevision === "number" ? d.dispatchNotesRevision : 0,
              cancelReason: d.cancelReason ?? null,
              confirmedBy: (d.confirmedBy ?? null) as any,
              completedAt: d.completedAt ?? null,
              completedByUid: d.completedByUid ?? null,
              timerState: d.timerState ?? null,
              workerTimers: d.workerTimers ?? null,
            };
          });

          setTrips(todayTripItems);
          setLoading(false);
        },
        (err) => {
          setError(err instanceof Error ? err.message : "Failed to load My Day.");
          setLoading(false);
        }
      )
    );

    if (whoUid) {
      const ptoQ = query(collection(db, "ptoRequests"), where("employeeId", "==", whoUid));

      unsubs.push(
        onSnapshot(
          ptoQ,
          (snap) => {
            const matches = snap.docs
              .map((ds) => {
                const d = ds.data() as any;
return {
  id: ds.id,
  employeeId: String(d.employeeId || "").trim(),
  employeeName: String(d.employeeName || "").trim() || undefined,
  startDate: String(d.startDate || "").trim(),
  endDate: String(d.endDate || d.startDate || "").trim(),
  status: String(d.status || "").trim().toLowerCase(),
  hoursPerDay:
    typeof d.hoursPerDay === "number" && Number.isFinite(d.hoursPerDay)
      ? d.hoursPerDay
      : null,
  requestDayType: d.requestDayType ?? null,
  partialDayType: d.partialDayType ?? null,
  partialStartTime: d.partialStartTime ?? null,
  partialEndTime: d.partialEndTime ?? null,
  notes: d.notes ?? null,
  active: typeof d.active === "boolean" ? d.active : true,
} as PtoRequestLite;
              })
              .filter((pto) => pto.active !== false)
              .filter((pto) => pto.status === "approved")
              .filter((pto) => isPtoActiveNow(pto, todayIso))
              .sort((a, b) => {
                const aKey = `${a.startDate}_${a.endDate}_${a.id}`;
                const bKey = `${b.startDate}_${b.endDate}_${b.id}`;
                return bKey.localeCompare(aKey);
              });

            setCurrentPto(matches[0] || null);
          },
          () => {
            setCurrentPto(null);
          }
        )
      );
    } else {
      setCurrentPto(null);
    }

    if (!canViewOtherEmployees && isHelperRole && whoUid) {
      const overrideQ = query(
        collection(db, "dailyCrewOverrides"),
        where("date", "==", todayIso),
        where("helperUid", "==", whoUid),
        where("active", "==", true)
      );

      unsubs.push(
        onSnapshot(
          overrideQ,
          (snap) => {
            if (!snap.empty) {
              const docSnap = snap.docs[0];
              const d = docSnap.data() as any;
              setOverride({
                id: docSnap.id,
                active: typeof d.active === "boolean" ? d.active : true,
                date: d.date ?? todayIso,
                helperUid: d.helperUid ?? "",
                assignedTechUid: d.assignedTechUid ?? "",
                note: d.note ?? null,
              });
            } else {
              setOverride(null);
            }
          },
          () => {
            setOverride(null);
          }
        )
      );
    } else {
      setOverride(null);
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [todayIso, whoUid, isHelperRole, canViewOtherEmployees, selectedEmployeeInfo.uid, selectedEmployeeInfo.role]);

  const visibleTrips = useMemo(() => {
    if (!whoUid) return [];

    const explicitCrewTrips = trips
      .filter((trip) => trip.active !== false)
      .filter((trip) => isUidInCrew(whoUid, trip.crew));

    if (!canViewOtherEmployees && isHelperRole && override?.assignedTechUid) {
      const overrideTechTrips = trips
        .filter((trip) => trip.active !== false)
        .filter((trip) => (trip.crew?.primaryTechUid || "") === override.assignedTechUid);

      const merged = [...explicitCrewTrips, ...overrideTechTrips];
      const byId = new Map<string, Trip>();
      for (const trip of merged) byId.set(trip.id, trip);
      return Array.from(byId.values());
    }

    return explicitCrewTrips;
  }, [trips, whoUid, isHelperRole, override, canViewOtherEmployees]);

  const visibleServiceTicketIds = useMemo(
    () =>
      Array.from(
        new Set(
          visibleTrips.map((trip) => String(trip.link?.serviceTicketId || "").trim()).filter(Boolean)
        )
      ),
    [visibleTrips]
  );

  const visibleProjectIds = useMemo(
    () =>
      Array.from(
        new Set(
          visibleTrips.map((trip) => String(trip.link?.projectId || "").trim()).filter(Boolean)
        )
      ),
    [visibleTrips]
  );

  useEffect(() => {
    if (visibleServiceTicketIds.length === 0) {
      setTicketById({});
      return;
    }

    setTicketById({});
    const unsubs: Array<() => void> = [];

    for (const tid of visibleServiceTicketIds) {
      const ref = doc(db, "serviceTickets", tid);
      unsubs.push(
        onSnapshot(
          ref,
          (snap) => {
            if (!snap.exists()) return;
            const d = snap.data() as any;

            setTicketById((prev) => ({
              ...prev,
              [tid]: {
                id: tid,
                issueSummary: d.issueSummary ?? "",
                issueDetails: d.issueDetails ?? "",
                status: d.status ?? "",
                customerDisplayName: d.customerDisplayName ?? "",
                customerPhone: d.customerPhone ?? d.phone ?? "",
                serviceAddressLabel: d.serviceAddressesLabel ?? d.serviceAddressLabel ?? "",
                serviceAddressLine1: d.serviceAddressLine1 ?? "",
                serviceAddressLine2: d.serviceAddressLine2 ?? "",
                serviceCity: d.serviceCity ?? "",
                serviceState: d.serviceState ?? "",
                servicePostalCode: d.servicePostalCode ?? "",
                hasAttachments: Boolean(d.hasAttachments),
                attachmentCount:
                  typeof d.attachmentCount === "number" ? d.attachmentCount : 0,
                lastAttachmentPhase: d.lastAttachmentPhase ?? null,
              },
            }));
          },
          () => {
            // ignore live ticket errors for now
          }
        )
      );
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [visibleServiceTicketIds]);

  useEffect(() => {
    if (visibleProjectIds.length === 0) {
      setProjectById({});
      return;
    }

    setProjectById({});
    const unsubs: Array<() => void> = [];

    for (const pid of visibleProjectIds) {
      const ref = doc(db, "projects", pid);

      unsubs.push(
        onSnapshot(
          ref,
          (snap) => {
            if (!snap.exists()) return;
            const d = snap.data() as any;

            setProjectById((prev) => ({
              ...prev,
              [pid]: {
                id: pid,
                projectName: d.projectName ?? "",
                serviceAddressLabel: d.serviceAddressLabel ?? "",
                serviceAddressLine1: d.serviceAddressLine1 ?? "",
                serviceAddressLine2: d.serviceAddressLine2 ?? "",
                serviceCity: d.serviceCity ?? "",
                serviceState: d.serviceState ?? "",
                servicePostalCode: d.servicePostalCode ?? "",
                hasAttachments: Boolean(d.hasAttachments),
                attachmentCount:
                  typeof d.attachmentCount === "number" ? d.attachmentCount : 0,
                lastAttachmentPhase: d.lastAttachmentPhase ?? null,
              },
            }));
          },
          () => {
            // ignore live project errors for now
          }
        )
      );
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [visibleProjectIds]);

  useEffect(() => {
    async function loadFollowUpNotes() {
      if (visibleServiceTicketIds.length === 0) {
        setFollowUpByTicketId({});
        return;
      }

      const followUpMap: Record<string, string> = {};

      await Promise.all(
        visibleServiceTicketIds.map(async (tid) => {
          try {
            const ticket = ticketById[tid];
            if (!ticket) return;
            if (normalizeStatus(ticket.status) !== "follow_up") return;

            const qTrip = query(
              collection(db, "trips"),
              where("link.serviceTicketId", "==", tid),
              where("outcome", "==", "follow_up"),
              orderBy("updatedAt", "desc")
            );

            const snap = await getDocs(qTrip);
            if (snap.empty) return;

            const d = snap.docs[0].data() as any;
            const note = String(d.followUpNotes ?? "").trim();
            if (note) followUpMap[tid] = note;
          } catch {
            // ignore
          }
        })
      );

      setFollowUpByTicketId(followUpMap);
    }

    loadFollowUpNotes();
  }, [visibleServiceTicketIds, ticketById]);

  const items = useMemo(() => {
    const mapped: MyDayItem[] = visibleTrips
      .filter((trip) => {
        const s = normalizeStatus(trip.status);
        if (!showCompleted && (s === "complete" || s === "completed")) return false;
        return true;
      })
      .map((trip) => {
        const crew = crewDisplay(trip.crew);
        const href = buildHref(trip, myRole);

        const timeText = formatTripTimeLine(trip.timeWindow, trip.startTime, trip.endTime);

        const status = normalizeStatus(trip.status) || "planned";
        const timerState = normalizeTimerState(trip.timerState, trip.status);
        const workerTimerState = getWorkerTimerStatus(trip, whoUid);
        const isPaused = workerTimerState === "paused";
        const isActive = workerTimerState === "running" || workerTimerState === "paused";

        const serviceTicketId = trip.link?.serviceTicketId || "";
        const st = serviceTicketId ? ticketById[serviceTicketId] : undefined;

        const projectId = trip.link?.projectId || "";
        const projectInfo = projectId ? projectById[projectId] : undefined;

        let headerText = "";
        let titleMeta = "";

        if ((trip.type || "").toLowerCase() === "service") {
          headerText = buildServiceTicketHeader(st);
          titleMeta = st ? buildAddressLine(st) : "";
        } else if ((trip.type || "").toLowerCase() === "project") {
          const projectName = safeStr(projectInfo?.projectName).trim() || "Untitled Job";
          const projectAddress = projectInfo ? buildProjectAddressLine(projectInfo) : "";
          headerText = projectName;
          titleMeta = projectAddress;
        } else {
          headerText = `${formatType(trip.type)} • ${((trip.type || "") as string) || "Trip"}`;
        }

        const subLine = timeText;

        const issueDetailsText =
          (trip.type || "").toLowerCase() === "service"
            ? safeStr(st?.issueDetails).trim() || safeStr(st?.issueSummary).trim() || ""
            : "";

        // Dispatch notes are stored on this specific trip, so they never
        // accidentally inherit instructions from another trip on the ticket.
        const dispatchNotesText = safeStr(trip.notes).trim();

        const followUpText =
          (trip.type || "").toLowerCase() === "service" && serviceTicketId
            ? safeStr(followUpByTicketId[serviceTicketId]).trim() || ""
            : "";

        const activeBoost = isActive ? (isPaused ? "1" : "0") : "2";
        const tKey = timeSortKey(trip.startTime, trip.timeWindow);
        const sortKey = `${activeBoost}_${tKey}_${trip.id}`;

        return {
          id: trip.id,
          headerText,
          titleMeta,
          subLine,
          techText: `Tech: ${crew.primary}`,
          helperText: crew.helper,
          secondaryTechText: crew.secondaryTech,
          secondaryHelperText: crew.secondaryHelper,
          issueDetailsText,
          dispatchNotesText,
          dispatchNotesUpdatedAt: trip.dispatchNotesUpdatedAt ?? null,
          dispatchNotesUpdatedByName: trip.dispatchNotesUpdatedByName ?? null,
          dispatchNotesRevision: Number(trip.dispatchNotesRevision || 0),
          followUpText,
          status,
          sortKey,
          href,
          tripType: trip.type || "",
          tripDate: trip.date || "",
          tripWindow: trip.timeWindow || "",
          tripStartTime: trip.startTime || "",
          tripEndTime: trip.endTime || "",
          projectId: trip.link?.projectId ?? null,
          projectStageKey: trip.link?.projectStageKey ?? null,
          timerState,
          workerTimerState,
          isActive,
          isPaused,
          hasAttachments: Boolean(st?.hasAttachments),
          attachmentCount:
            typeof st?.attachmentCount === "number" ? st.attachmentCount : 0,
          lastAttachmentPhase: st?.lastAttachmentPhase ?? null,
          crew: trip.crew,
          workerTimers: trip.workerTimers ?? null,
        };
      });

    mapped.sort((a, b) => a.sortKey.localeCompare(b.sortKey));
    return mapped;
  }, [visibleTrips, ticketById, projectById, followUpByTicketId, showCompleted, myRole, whoUid]);

  // A daily reassignment is a notice for the affected helper/apprentice only.
  // Do not show a stale notice when the date or signed-in employee changes.
  const assignedTechUid =
    !canViewOtherEmployees &&
    isHelperRole &&
    whoUid &&
    override?.active &&
    override.date === todayIso &&
    override.helperUid === whoUid
      ? safeStr(override.assignedTechUid).trim()
      : "";

  const [overrideTechProfile, setOverrideTechProfile] = useState<{
    uid: string;
    displayName: string;
  } | null>(null);

  useEffect(() => {
    setOverrideTechProfile(null);
    if (!assignedTechUid) return;

    // A targeted lookup also works when the technician has no trips today.
    // The existing employee directory and matching trip names remain fallbacks
    // if the profile is unavailable to the signed-in employee.
    return onSnapshot(
      doc(db, "users", assignedTechUid),
      (snap) => {
        const data = snap.data();
        setOverrideTechProfile({
          uid: assignedTechUid,
          displayName: safeStr(data?.displayName).trim() || safeStr(data?.name).trim(),
        });
      },
      () => setOverrideTechProfile(null),
    );
  }, [assignedTechUid]);

  const banner = useMemo(() => {
    if (!assignedTechUid) return null;

    const usableName = (value: unknown) => {
      const name = safeStr(value).trim();
      return name && name !== assignedTechUid && name.toLowerCase() !== "unnamed"
        ? name
        : "";
    };

    const profileName =
      overrideTechProfile?.uid === assignedTechUid
        ? usableName(overrideTechProfile.displayName)
        : "";
    const directoryName = usableName(
      employees.find((employee) => employee.uid === assignedTechUid)?.displayName,
    );
    let tripName = "";
    for (const trip of trips) {
      if (trip.active === false || trip.date !== todayIso) continue;
      const crew = trip.crew;
      if (crew?.primaryTechUid === assignedTechUid) {
        tripName = usableName(crew.primaryTechName);
      } else if (crew?.secondaryTechUid === assignedTechUid) {
        tripName = usableName(crew.secondaryTechName);
      }
      if (tripName) break;
    }

    return {
      title: "Crew reassignment",
      technicianName: profileName || directoryName || tripName,
      note: safeStr(override?.note).trim(),
    };
  }, [assignedTechUid, overrideTechProfile, employees, trips, todayIso, override?.note]);

  async function handleStartProjectFromCard(item: MyDayItem) {
    if (String(item.tripType || "").toLowerCase() !== "project") return;

    const allowed = whoUid === myUid || canViewOtherEmployees;
    if (!allowed) return;

    setStartBusyTripId(item.id);
    setError("");
    setStartWarning("");

    try {
      const res = await startProjectTripFromMyDay({
        tripId: item.id,
        workerUid: whoUid,
        startedByUid: myUid || whoUid,
      });

      if (res.crewWarnings?.length) {
        setStartWarning(res.crewWarnings.join(" "));
      }
    } catch (e: any) {
      setError(e?.message || "Failed to start project work.");
    } finally {
      setStartBusyTripId("");
    }
  }

  async function handleStartServiceFromCard(item: MyDayItem) {
    if (String(item.tripType || "").toLowerCase() !== "service") return;

    const allowed = whoUid === myUid || canViewOtherEmployees;
    if (!allowed) return;

    setStartBusyTripId(item.id);
    setError("");
    setStartWarning("");

    try {
      const res = await startServiceTripFromMyDay({
        tripId: item.id,
        workerUid: whoUid,
        startedByUid: myUid || whoUid,
      });

      if (res.crewWarnings?.length) {
        setStartWarning(res.crewWarnings.join(" "));
      }
    } catch (e: any) {
      setError(e?.message || "Failed to start service work.");
    } finally {
      setStartBusyTripId("");
    }
  }

  async function copyPoCode(poCode: string) {
    const clean = String(poCode || "").trim().toUpperCase();
    if (!clean) return;

    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(clean);
        setPoSnackbar(`Copied PO #${clean}`);
      }
    } catch {
      setPoSnackbar(`PO #${clean}`);
    }
  }

async function handleGeneratePo(item: MyDayItem) {
  if (!canGeneratePoForTrip(item)) return;

  const allowed = whoUid === myUid || canViewOtherEmployees;
  if (!allowed) return;

  const tripType = String(item.tripType || "").toLowerCase().trim();

  setPoBusyTripId(item.id);
  setError("");

  try {
    const record =
      tripType === "project"
        ? await generatePurchaseOrderForProjectTrip({
            db,
            tripId: item.id,
            requestedByUid: myUid || null,
            requestedByName: myName || null,
          })
        : await generatePurchaseOrderForTrip({
            db,
            tripId: item.id,
            requestedByUid: myUid || null,
            requestedByName: myName || null,
          });

    setGeneratedPoDialog({
      open: true,
      poCode: record.poCode,
      tripId: item.id,
    });

    void copyPoCode(record.poCode);
  } catch (e: any) {
    setError(e?.message || "Failed to generate PO number.");
  } finally {
    setPoBusyTripId("");
  }
}

  const notesDialogItem = useMemo(
    () => items.find((item) => item.id === notesDialogTripId) || null,
    [items, notesDialogTripId],
  );

  function openNotesDialog(item: MyDayItem) {
    setNotesDialogTripId(item.id);
    setNotesDraft(item.dispatchNotesText || "");
    setNotesOriginal(item.dispatchNotesText || "");
    setNotesError("");
    setNotesSuccess("");
  }

  function closeNotesDialog() {
    if (notesSaving) return;
    setNotesDialogTripId("");
    setNotesDraft("");
    setNotesOriginal("");
    setNotesError("");
    setNotesSuccess("");
  }

  async function saveTripNotes() {
    if (!notesDialogItem || !myUid || notesSaving) return;
    const tripId = notesDialogItem.id;
    const nextNotes = notesDraft.trim();
    const priorNotes = notesOriginal.trim();
    if (nextNotes === priorNotes) {
      closeNotesDialog();
      return;
    }

    setNotesSaving(true);
    setNotesError("");
    setNotesSuccess("");
    try {
      await runTransaction(db, async (transaction) => {
        const tripRef = doc(db, "trips", tripId);
        const snapshot = await transaction.get(tripRef);
        if (!snapshot.exists()) throw new Error("This trip no longer exists.");
        const current = snapshot.data() as Trip;
        const allowed = canViewOtherEmployees || isUidInCrew(myUid, current.crew);
        if (!allowed) throw new Error("You are not assigned to this trip.");
        if (safeStr(current.notes).trim() !== priorNotes) {
          throw new Error("These notes were updated by someone else. Close and reopen the editor to see the latest version.");
        }
        transaction.update(tripRef, {
          notes: nextNotes,
          dispatchNotesUpdatedAt: nowIso(),
          dispatchNotesUpdatedByName: myName,
          dispatchNotesRevision: Number(current.dispatchNotesRevision || 0) + 1,
        });
      });
      setNotesOriginal(nextNotes);
      setNotesSuccess("Trip notes saved.");
    } catch (error) {
      setNotesError(error instanceof Error ? error.message : "Unable to save trip notes.");
    } finally {
      setNotesSaving(false);
    }
  }

  const crewDialogItem = useMemo(
    () => items.find((item) => item.id === crewDialogTripId) || null,
    [items, crewDialogTripId],
  );

  const activeCrewMembers = useMemo(() => {
    const crew = crewDialogItem?.crew || {};
    return [
      {
        uid: String(crew.primaryTechUid || ""),
        name: String(crew.primaryTechName || "Primary technician"),
        participationRole: "technician" as TripParticipationRole,
        primary: true,
      },
      {
        uid: String(crew.helperUid || ""),
        name: String(crew.helperName || "Helper"),
        participationRole: "helper" as TripParticipationRole,
        primary: false,
      },
      {
        uid: String(crew.secondaryTechUid || ""),
        name: String(crew.secondaryTechName || "Secondary technician"),
        participationRole: "technician" as TripParticipationRole,
        primary: false,
      },
      {
        uid: String(crew.secondaryHelperUid || ""),
        name: String(crew.secondaryHelperName || "Secondary helper"),
        participationRole: "helper" as TripParticipationRole,
        primary: false,
      },
    ].filter((member) => member.uid);
  }, [crewDialogItem]);

  const activeCrewUidSet = useMemo(
    () => new Set(activeCrewMembers.map((member) => member.uid)),
    [activeCrewMembers],
  );

  const eligibleCrewEmployees = useMemo(
    () => employees.filter((employee) => !activeCrewUidSet.has(employee.uid)),
    [employees, activeCrewUidSet],
  );

  function canManageCrewForItem(item: MyDayItem) {
    if (item.status !== "in_progress" || !item.isActive) return false;
    if (canViewOtherEmployees) return true;
    return myRole === "technician" && whoUid === myUid;
  }

  function openCrewDialog(item: MyDayItem) {
    setCrewDialogTripId(item.id);
    setCrewEmployeeUid("");
    setCrewParticipationRole("helper");
    setCrewStartMode("now");
    setCrewEffectiveStartLocal(toDateTimeLocalValue(nowIso()));
    setCrewError("");
    setCrewSuccess("");
  }

  function closeCrewDialog() {
    if (crewSaving) return;
    setCrewDialogTripId("");
    setCrewEmployeeUid("");
    setCrewStartMode("now");
    setCrewEffectiveStartLocal("");
    setCrewError("");
    setCrewSuccess("");
  }

  function selectCrewEmployee(uid: string) {
    setCrewEmployeeUid(uid);
    const employee = employees.find((option) => option.uid === uid);
    const employeeRole = normalizeRole(employee?.role);
    setCrewParticipationRole(
      employeeRole === "helper" || employeeRole === "apprentice"
        ? "helper"
        : "technician",
    );
  }

  async function handleAddCrewMember() {
    if (!crewDialogItem || !crewEmployeeUid) return;
    const employee = employees.find((option) => option.uid === crewEmployeeUid);
    if (!employee) {
      setCrewError("Select an active field employee.");
      return;
    }

    setCrewSaving(true);
    setCrewError("");
    setCrewSuccess("");
    try {
      const effectiveStartAt =
        crewStartMode === "earlier"
          ? dateTimeLocalToIso(crewEffectiveStartLocal)
          : null;
      const result = await addWorkerToActiveTrip({
        db,
        tripId: crewDialogItem.id,
        workerUid: employee.uid,
        workerName: employee.displayName,
        participationRole: crewParticipationRole,
        actorUid: myUid || null,
        actorName: myName || null,
        actorRole: myRole || null,
        effectiveStartAt,
      });
      setCrewEmployeeUid("");
      setCrewParticipationRole("helper");
      setCrewStartMode("now");
      setCrewEffectiveStartLocal(toDateTimeLocalValue(nowIso()));
      setCrewSuccess(
        `${employee.displayName} joined as ${crewParticipationRole === "helper" ? "a helper" : "a technician"}. Payroll starts ${effectiveStartAt ? formatCrewTimestamp(result.effectiveStartAt) : "now"}.`,
      );
    } catch (error) {
      setCrewError(error instanceof Error ? error.message : "Failed to add crew member.");
    } finally {
      setCrewSaving(false);
    }
  }

  async function handleRemoveCrewMember(member: {
    uid: string;
    name: string;
    participationRole: TripParticipationRole;
  }) {
    if (!crewDialogItem) return;
    setCrewSaving(true);
    setCrewError("");
    setCrewSuccess("");
    try {
      await removeWorkerFromActiveTrip({
        db,
        tripId: crewDialogItem.id,
        workerUid: member.uid,
        actorUid: myUid || null,
        actorName: myName || null,
        actorRole: myRole || null,
      });
      setCrewSuccess(`${member.name}'s trip time stopped now.`);
    } catch (error) {
      setCrewError(error instanceof Error ? error.message : "Failed to remove crew member.");
    } finally {
      setCrewSaving(false);
    }
  }

  function renderServiceFooter(item: MyDayItem, isCompleted: boolean, canStartService: boolean) {
    const canGeneratePo = canGeneratePoForServiceTrip(item);

    if (isCompleted) {
      return (
        <Typography variant="caption" color="text.secondary">
          Service trip complete — open the service ticket for full details if needed.
        </Typography>
      );
    }

    if (canStartService) {
      return (
        <Stack spacing={1.25}>
          <Button
            variant="contained"
            fullWidth
            startIcon={<PlayArrowRoundedIcon />}
            disabled={startBusyTripId === item.id}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              handleStartServiceFromCard(item);
            }}
            sx={{ borderRadius: 2, minHeight: 44, fontWeight: 800 }}
          >
            {startBusyTripId === item.id
              ? "Switching..."
              : item.workerTimerState === "paused"
                ? "Resume Work"
                : "Start Work"}
          </Button>

          {canGeneratePo ? (
            <Button
              type="button"
              variant="outlined"
              fullWidth
              startIcon={<ReceiptLongRoundedIcon />}
              disabled={poBusyTripId === item.id}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                handleGeneratePo(item);
              }}
              sx={{ borderRadius: 2, minHeight: 44, fontWeight: 800 }}
            >
              {poBusyTripId === item.id ? "Generating..." : "Generate PO#"}
            </Button>
          ) : null}
        </Stack>
      );
    }

    if (canGeneratePo) {
      return (
        <Stack spacing={1.25}>
          <Typography variant="caption" color="text.secondary">
            {item.isPaused
              ? "Paused trip — generate a PO if materials are needed."
              : item.isActive
                ? "Active trip — generate a PO if materials are needed."
                : "Scheduled trip — generate a PO before the supply run if materials are needed."}
          </Typography>

          <Button
            type="button"
            variant="contained"
            fullWidth
            startIcon={<ReceiptLongRoundedIcon />}
            disabled={poBusyTripId === item.id}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              handleGeneratePo(item);
            }}
            sx={{ borderRadius: 2, minHeight: 44, fontWeight: 800 }}
          >
            {poBusyTripId === item.id ? "Generating..." : "Generate PO#"}
          </Button>
        </Stack>
      );
    }

    return (
      <Typography variant="caption" color="text.secondary">
        Open the service ticket for full details and workflow actions.
      </Typography>
    );
  }

  function renderProjectFooter(item: MyDayItem, isCompleted: boolean, canStartProject: boolean) {
  const canGeneratePo = canGeneratePoForProjectTrip(item);

  if (isCompleted) {
    return (
      <Typography variant="body2" color="text.secondary">
        Project trip complete — hours are saved during closeout and will appear in{" "}
        <strong>Time Entries</strong>.
      </Typography>
    );
  }

  if (canStartProject) {
    return (
      <Stack spacing={1.25}>
        <Button
          variant="contained"
          fullWidth
          startIcon={<PlayArrowRoundedIcon />}
          disabled={startBusyTripId === item.id}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            handleStartProjectFromCard(item);
          }}
        >
          {startBusyTripId === item.id
            ? "Switching..."
            : item.workerTimerState === "paused"
              ? "Resume Work"
              : "Start Work"}
        </Button>

        {canGeneratePo ? (
          <Button
            type="button"
            variant="outlined"
            fullWidth
            startIcon={<ReceiptLongRoundedIcon />}
            disabled={poBusyTripId === item.id}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              handleGeneratePo(item);
            }}
            sx={{ borderRadius: 2, minHeight: 44, fontWeight: 800 }}
          >
            {poBusyTripId === item.id ? "Generating..." : "Generate PO#"}
          </Button>
        ) : null}
      </Stack>
    );
  }

  if (canGeneratePo) {
    return (
      <Stack spacing={1.25}>
        <Typography variant="caption" color="text.secondary">
          {item.isPaused
            ? "Paused project trip — generate a PO if materials are needed."
            : item.isActive
              ? "Active project trip — generate a PO if materials are needed."
              : "Project trip — generate a PO before the supply run if materials are needed."}
        </Typography>

        <Button
          type="button"
          variant="contained"
          fullWidth
          startIcon={<ReceiptLongRoundedIcon />}
          disabled={poBusyTripId === item.id}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            handleGeneratePo(item);
          }}
          sx={{ borderRadius: 2, minHeight: 44, fontWeight: 800 }}
        >
          {poBusyTripId === item.id ? "Generating..." : "Generate PO#"}
        </Button>
      </Stack>
    );
  }

  return (
    <Typography variant="caption" color="text.secondary">
      Open the project for full details and workflow actions.
    </Typography>
  );
}

  const holidayBlocks = Boolean(holiday?.scheduleBlocked);

  return (
    <ProtectedPage
      fallbackTitle="My Day"
      allowedRoles={[
        "admin",
        "dispatcher",
        "manager",
        "technician",
        "helper",
        "apprentice",
      ]}
    >
      <AppShell appUser={appUser}>
        <Dialog open={Boolean(notesDialogTripId)} onClose={closeNotesDialog} fullWidth maxWidth="sm">
          <DialogTitle>Trip Notes — This Visit</DialogTitle>
          <DialogContent dividers>
            <Stack spacing={2} sx={{ pt: 1 }}>
              <Typography variant="body2" color="text.secondary">
                {notesDialogItem?.headerText || "Trip"}. Notes are saved to this visit, not the overall project or service ticket.
              </Typography>
              <TextField
                label="Trip Notes"
                multiline
                minRows={4}
                fullWidth
                value={notesDraft}
                onChange={(event) => setNotesDraft(event.target.value)}
                disabled={notesSaving}
                placeholder="Instructions or notes for this visit..."
              />
              {notesError ? <Alert severity="error">{notesError}</Alert> : null}
              {notesSuccess ? <Alert severity="success">{notesSuccess}</Alert> : null}
            </Stack>
          </DialogContent>
          <DialogActions sx={{ p: 2 }}>
            <Button onClick={closeNotesDialog} disabled={notesSaving}>Done</Button>
            <Button variant="contained" onClick={saveTripNotes} disabled={notesSaving || notesDraft.trim() === notesOriginal.trim()}>
              {notesSaving ? "Saving..." : "Save Notes"}
            </Button>
          </DialogActions>
        </Dialog>
        <Dialog
          open={Boolean(crewDialogTripId)}
          onClose={closeCrewDialog}
          fullWidth
          maxWidth="sm"
        >
          <DialogTitle>Manage Active Crew</DialogTitle>
          <DialogContent dividers>
            <Stack spacing={2.25}>
              <Alert severity="info" variant="outlined">
                Each person receives payroll time only from when they join until they
                leave. Helper time is tracked as labor cost and does not add customer
                billable hours.
              </Alert>

              <Box>
                <Typography variant="subtitle2" sx={{ mb: 1, fontWeight: 800 }}>
                  Crew working now
                </Typography>
                <Stack spacing={1}>
                  {activeCrewMembers.map((member) => (
                    <Stack
                      key={member.uid}
                      direction="row"
                      spacing={1}
                      alignItems="center"
                      justifyContent="space-between"
                      sx={{
                        p: 1.25,
                        borderRadius: 2,
                        border: `1px solid ${alpha(theme.palette.divider, 0.9)}`,
                      }}
                    >
                      <Box sx={{ minWidth: 0 }}>
                        <Typography variant="body2" sx={{ fontWeight: 800 }} noWrap>
                          {member.name}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {member.primary
                            ? "Primary technician"
                            : member.participationRole === "helper"
                              ? "Helper · payroll only"
                              : "Additional technician"}
                        </Typography>
                      </Box>
                      {!member.primary ? (
                        <Button
                          type="button"
                          color="error"
                          size="small"
                          variant="outlined"
                          startIcon={<PersonRemoveRoundedIcon />}
                          disabled={crewSaving}
                          onClick={() => handleRemoveCrewMember(member)}
                        >
                          Remove
                        </Button>
                      ) : null}
                    </Stack>
                  ))}
                </Stack>
              </Box>

              <Divider />

              <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>
                Add someone now
              </Typography>
              <FormControl fullWidth disabled={crewSaving || employeesLoading}>
                <InputLabel id="mid-trip-employee-label">Employee</InputLabel>
                <Select
                  labelId="mid-trip-employee-label"
                  value={crewEmployeeUid}
                  label="Employee"
                  onChange={(event) => selectCrewEmployee(String(event.target.value))}
                >
                  {eligibleCrewEmployees.map((employee) => (
                    <MenuItem key={employee.uid} value={employee.uid}>
                      {employee.displayName} ({formatRoleLabel(employee.role)})
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>

              <FormControl fullWidth disabled={crewSaving}>
                <InputLabel id="mid-trip-role-label">Participation role</InputLabel>
                <Select
                  labelId="mid-trip-role-label"
                  value={crewParticipationRole}
                  label="Participation role"
                  onChange={(event) =>
                    setCrewParticipationRole(event.target.value as TripParticipationRole)
                  }
                >
                  <MenuItem value="helper">Helper — payroll/labor cost only</MenuItem>
                  <MenuItem value="technician">Technician — billable participant</MenuItem>
                </Select>
              </FormControl>

              <FormControl fullWidth disabled={crewSaving}>
                <InputLabel id="mid-trip-start-mode-label">
                  Actual start time
                </InputLabel>
                <Select
                  labelId="mid-trip-start-mode-label"
                  value={crewStartMode}
                  label="Actual start time"
                  onChange={(event) => {
                    const mode = event.target.value as "now" | "earlier";
                    setCrewStartMode(mode);
                    if (mode === "earlier" && !crewEffectiveStartLocal) {
                      setCrewEffectiveStartLocal(toDateTimeLocalValue(nowIso()));
                    }
                  }}
                >
                  <MenuItem value="now">Start now</MenuItem>
                  <MenuItem value="earlier">Started earlier</MenuItem>
                </Select>
              </FormControl>

              {crewStartMode === "earlier" ? (
                <TextField
                  fullWidth
                  type="datetime-local"
                  label="When did they actually start?"
                  value={crewEffectiveStartLocal}
                  onChange={(event) =>
                    setCrewEffectiveStartLocal(event.target.value)
                  }
                  InputLabelProps={{ shrink: true }}
                  inputProps={{ max: toDateTimeLocalValue(nowIso()) }}
                  helperText="The recorded add time remains in the audit history; payroll uses this actual start time."
                  disabled={crewSaving}
                />
              ) : null}

              {crewError ? <Alert severity="error">{crewError}</Alert> : null}
              {crewSuccess ? <Alert severity="success">{crewSuccess}</Alert> : null}
            </Stack>
          </DialogContent>
          <DialogActions sx={{ p: 2 }}>
            <Button type="button" onClick={closeCrewDialog} disabled={crewSaving}>
              Done
            </Button>
            <Button
              type="button"
              variant="contained"
              startIcon={<GroupAddRoundedIcon />}
              disabled={crewSaving || !crewEmployeeUid}
              onClick={handleAddCrewMember}
            >
              {crewSaving ? "Saving..." : "Add to Trip Now"}
            </Button>
          </DialogActions>
        </Dialog>

        <Dialog
          open={generatedPoDialog.open}
          onClose={() =>
            setGeneratedPoDialog({ open: false, poCode: "", tripId: "" })
          }
          fullWidth
          maxWidth="xs"
        >
          <DialogTitle>Generated PO#</DialogTitle>
          <DialogContent dividers>
            <Stack spacing={2} alignItems="center" sx={{ py: 1 }}>
              <Typography variant="body2" color="text.secondary" textAlign="center">
                Give this code to the supplier. It has already been copied when supported by this device.
              </Typography>

              <Box
                sx={{
                  width: "100%",
                  borderRadius: 3,
                  p: 2.25,
                  textAlign: "center",
                  bgcolor: alpha(theme.palette.primary.main, 0.08),
                  border: `1px solid ${alpha(theme.palette.primary.main, 0.18)}`,
                }}
              >
                <Typography
                  sx={{
                    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
                    fontSize: { xs: 34, sm: 40 },
                    fontWeight: 900,
                    letterSpacing: "0.12em",
                    lineHeight: 1.05,
                  }}
                >
                  {generatedPoDialog.poCode}
                </Typography>
              </Box>
            </Stack>
          </DialogContent>
          <DialogActions sx={{ p: 2 }}>
            <Button
              type="button"
              variant="outlined"
              startIcon={<ContentCopyRoundedIcon />}
              onClick={() => copyPoCode(generatedPoDialog.poCode)}
            >
              Copy
            </Button>
            <Button
              type="button"
              variant="contained"
              onClick={() =>
                setGeneratedPoDialog({ open: false, poCode: "", tripId: "" })
              }
            >
              Done
            </Button>
          </DialogActions>
        </Dialog>

        <Snackbar
          open={Boolean(poSnackbar)}
          autoHideDuration={2400}
          message={poSnackbar}
          onClose={() => setPoSnackbar("")}
        />

        <Box sx={{ width: "100%", maxWidth: 1240, mx: "auto" }}>
          <Stack spacing={3}>
            <Box sx={{ px: { xs: 0.25, md: 0.5 }, pt: { xs: 0.5, md: 0.75 } }}>
              <Stack spacing={1.5}>
                <Typography
                  variant="h4"
                  sx={{
                    fontSize: { xs: "1.85rem", md: "2.15rem" },
                    lineHeight: 1.04,
                    fontWeight: 800,
                    letterSpacing: "-0.035em",
                  }}
                >
                  My Day
                </Typography>

                <Stack
                  direction="row"
                  spacing={0.75}
                  flexWrap="wrap"
                  useFlexGap
                  alignItems="center"
                >
                  <Chip
                    size="small"
                    icon={<TodayRoundedIcon sx={{ fontSize: 16 }} />}
                    label={todayIso}
                    variant="outlined"
                    sx={{ borderRadius: 1.5, fontWeight: 500 }}
                  />

                  <FormControlLabel
                    sx={{ m: 0, ml: 0.25 }}
                    control={
                      <Checkbox
                        size="small"
                        checked={showCompleted}
                        onChange={(e) => setShowCompleted(e.target.checked)}
                      />
                    }
                    label={
                      <Typography variant="body2" sx={{ color: "text.secondary", fontWeight: 500 }}>
                        Show completed trips
                      </Typography>
                    }
                  />
                </Stack>

                {canViewOtherEmployees ? (
                  <Stack spacing={1} sx={{ width: "100%", maxWidth: 360 }}>
                    <TextField
                      size="small"
                      label="Search employees"
                      value={employeeSearch}
                      onChange={(e) => setEmployeeSearch(e.target.value)}
                      disabled={employeesLoading}
                      placeholder="Search by name or role…"
                      InputProps={{
                        startAdornment: (
                          <InputAdornment position="start">
                            <SearchRoundedIcon fontSize="small" />
                          </InputAdornment>
                        ),
                      }}
                    />

                    <FormControl size="small" sx={{ width: "100%" }}>
                      <InputLabel>Employee</InputLabel>
                      <Select
                        label="Employee"
                        value={selectedEmployeeUid || myUid}
                        onChange={(e: SelectChangeEvent) => setSelectedEmployeeUid(e.target.value)}
                        disabled={employeesLoading}
                      >
                        <MenuItem value={myUid}>Me ({formatRoleLabel(myRole)})</MenuItem>
                        {filteredEmployees.map((employee) => (
                          <MenuItem key={employee.uid} value={employee.uid}>
                            {employee.displayName} ({formatRoleLabel(employee.role)})
                          </MenuItem>
                        ))}
                      </Select>
                    </FormControl>
                  </Stack>
                ) : null}

                <Box
                  sx={{
                    display: "grid",
                    gap: 1,
                    gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                    width: "100%",
                  }}
                >
                  <Button
                    component={Link}
                    href="/schedule"
                    variant="outlined"
                    startIcon={<CalendarMonthRoundedIcon />}
                    fullWidth
                  >
                    Weekly Schedule
                  </Button>

                  <Button
                    component={Link}
                    href="/time-entries"
                    variant="outlined"
                    startIcon={<AccessTimeFilledRoundedIcon />}
                    fullWidth
                  >
                    Time Entries
                  </Button>
                </Box>
              </Stack>
            </Box>

            {myUid && (selectedEmployeeUid === myUid || !selectedEmployeeUid) ? <AcademyReminder /> : null}

            {banner ? (
              <Alert
                severity="info"
                variant="outlined"
                sx={{
                  borderRadius: 3,
                  py: 0.25,
                  bgcolor: alpha(theme.palette.info.main, 0.06),
                  alignItems: "center",
                  "& .MuiAlert-message": { minWidth: 0, py: 0.75 },
                  "& .MuiAlert-icon": { mr: 1.25 },
                }}
              >
                <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>
                  {banner.title}
                </Typography>
                <Typography variant="body2" sx={{ mt: 0.25, overflowWrap: "anywhere" }}>
                  {banner.technicianName ? (
                    <>You're working with <strong>{banner.technicianName}</strong> today.</>
                  ) : (
                    "Your crew assignment changed for today. Check your trips or contact dispatch to confirm who you're working with."
                  )}
                </Typography>
                {banner.note ? (
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ display: "block", mt: 0.5, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
                  >
                    Note from the office: {banner.note}
                  </Typography>
                ) : null}
              </Alert>
            ) : null}

            {currentPto ? (
              <SectionSurface>
                <Box
                  sx={{
                    px: { xs: 2, md: 2.5 },
                    py: 2,
                    borderBottom: `1px solid ${alpha(theme.palette.warning.main, 0.2)}`,
                    bgcolor: alpha(theme.palette.warning.main, 0.08),
                  }}
                >
                  <SectionHeader
                    title="Approved PTO"
                    subtitle={`This employee is currently out on approved PTO${
  currentPto ? ` (${formatPtoTimeRangeForDisplay(currentPto)})` : ""
}.`}
                    icon={<BeachAccessRoundedIcon color="warning" />}
                  />
                </Box>

                <Box sx={{ px: { xs: 2, md: 2.5 }, py: 2 }}>
                  <Stack spacing={1.5}>
                    <Stack
                      direction={{ xs: "column", sm: "row" }}
                      spacing={1}
                      alignItems={{ xs: "flex-start", sm: "center" }}
                      justifyContent="space-between"
                    >
                      <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                        {selectedEmployeeInfo.displayName || currentPto.employeeName || "Employee"}
                      </Typography>

                      <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                        <Chip
                          size="small"
                          color="warning"
                          variant="filled"
                          label="Approved"
                          sx={{ fontWeight: 700 }}
                        />
                        <Chip
                          size="small"
                          variant="outlined"
                          label={formatPtoDateRange(currentPto.startDate, currentPto.endDate)}
                          sx={{ fontWeight: 500 }}
                        />
                      </Stack>
                    </Stack>

                    <Typography variant="body2" color="text.secondary">
PTO coverage is active right now.
                    </Typography>

                    {currentPto.notes ? (
                      <Box
                        sx={{
                          pl: 1.25,
                          borderLeft: `3px solid ${alpha(theme.palette.warning.main, 0.45)}`,
                        }}
                      >
                        <Typography
                          variant="caption"
                          sx={{ fontWeight: 700, color: "warning.dark" }}
                        >
                          PTO notes
                        </Typography>
                        <Typography
                          variant="body2"
                          sx={{ mt: 0.35, color: "text.secondary", whiteSpace: "pre-wrap" }}
                        >
                          {currentPto.notes}
                        </Typography>
                      </Box>
                    ) : null}
                  </Stack>
                </Box>
              </SectionSurface>
            ) : null}

            {holiday ? (
              <Alert
                severity="warning"
                variant="outlined"
                icon={<CelebrationRoundedIcon />}
                sx={{ borderRadius: 4 }}
              >
                <Typography sx={{ fontWeight: 700 }}>{holiday.name}</Typography>
                <Typography variant="body2" sx={{ mt: 0.5 }}>
                  {holiday.holidayDate}
                </Typography>
                <Typography variant="caption" sx={{ display: "block", mt: 0.5 }}>
                  {holidayBlocks
                    ? "Scheduling is blocked today."
                    : "If any work is scheduled today, it will still appear below."}
                </Typography>
              </Alert>
            ) : null}

            {!loading && companyEvents.length > 0 ? (
              <Stack spacing={1.25}>
                <SectionHeader
                  title={`Company event${companyEvents.length > 1 ? "s" : ""}`}
                  subtitle="Today’s meetings and schedule events for this employee."
                  icon={<CampaignRoundedIcon color="success" />}
                />

                <SectionSurface>
                  <Stack divider={<Divider flexItem />}>
                    {companyEvents.map((event) => (
                      <Box key={event.id} sx={{ px: { xs: 2, md: 2.5 }, py: 1.75 }}>
                        <Stack spacing={1}>
                          <Stack
                            direction={{ xs: "column", sm: "row" }}
                            spacing={1}
                            alignItems={{ xs: "flex-start", sm: "center" }}
                            justifyContent="space-between"
                          >
                            <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                              {event.title}
                            </Typography>

                            <Chip
                              size="small"
                              icon={<TodayRoundedIcon sx={{ fontSize: 16 }} />}
                              label={formatEventTime(event)}
                              color="success"
                              variant="outlined"
                              sx={{ borderRadius: 1.5, fontWeight: 500 }}
                            />
                          </Stack>

                          {event.location ? (
                            <Stack direction="row" spacing={0.75} alignItems="center">
                              <LocationOnRoundedIcon sx={{ fontSize: 16, color: "text.secondary" }} />
                              <Typography variant="body2" color="text.secondary">
                                {event.location}
                              </Typography>
                            </Stack>
                          ) : null}

                          {event.notes ? (
                            <Typography
                              variant="body2"
                              color="text.secondary"
                              sx={{ whiteSpace: "pre-wrap" }}
                            >
                              {event.notes}
                            </Typography>
                          ) : null}
                        </Stack>
                      </Box>
                    ))}
                  </Stack>
                </SectionSurface>
              </Stack>
            ) : null}

            {loading ? (
              <SectionSurface>
                <Box sx={{ p: { xs: 2, md: 2.5 } }}>
                  <Typography variant="body2" color="text.secondary">
                    Loading your day...
                  </Typography>
                </Box>
              </SectionSurface>
            ) : null}

            {error ? (
              <Alert severity="error" sx={{ borderRadius: 4 }}>
                {error}
              </Alert>
            ) : null}

            {startWarning ? (
              <Alert severity="warning" sx={{ borderRadius: 4 }}>
                {startWarning}
              </Alert>
            ) : null}

            {!loading && !error ? (
              items.length === 0 ? (
                <Alert severity={currentPto ? "warning" : "info"} variant="outlined" sx={{ borderRadius: 4 }}>
                  {currentPto
                    ? `${selectedEmployeeInfo.displayName || "This employee"} is on approved PTO today.`
                    : holiday
                      ? `No trips scheduled. Today is a company holiday: ${holiday.name}.`
                      : "No trips scheduled for this employee today."}
                </Alert>
              ) : (
                <Stack spacing={1.5}>
                  {items.map((item) => {
                    const isProject = String(item.tripType || "").toLowerCase() === "project";
                    const isService = String(item.tripType || "").toLowerCase() === "service";
                    const isCompleted =
                      item.status === "complete" || item.status === "completed";

                    const canStartProject =
                      isProject &&
                      !currentPto &&
                      item.workerTimerState !== "running" &&
                      !isCompleted &&
                      item.status !== "cancelled" &&
                      (canViewOtherEmployees || whoUid === myUid);

                    const canStartService =
                      isService &&
                      !currentPto &&
                      item.workerTimerState !== "running" &&
                      !isCompleted &&
                      item.status !== "cancelled" &&
                      (canViewOtherEmployees || whoUid === myUid);

                    const activeBadge = item.isActive ? (
                      <Chip
                        size="small"
                        label={item.isPaused ? "Paused Trip" : "Active Trip"}
                        sx={{
                          height: 24,
                          borderRadius: 1.5,
                          fontSize: 11,
                          fontWeight: 700,
                          color: item.isPaused ? "warning.dark" : "success.dark",
                          backgroundColor: item.isPaused
                            ? alpha(theme.palette.warning.main, 0.14)
                            : alpha(theme.palette.success.main, 0.14),
                          border: "none",
                        }}
                      />
                    ) : null;

                    const attachmentCount = Number(item.attachmentCount || 0);
                    const attachmentChip =
                      item.hasAttachments && attachmentCount > 0 ? (
                        <Chip
                          size="small"
                          icon={<AttachFileRoundedIcon sx={{ fontSize: 15 }} />}
                          label={
                            attachmentCount === 1
                              ? "1 Attachment"
                              : `${attachmentCount} Attachments`
                          }
                          color="info"
                          variant="outlined"
                          sx={{
                            height: 24,
                            borderRadius: 1.5,
                            fontSize: 11,
                            fontWeight: 800,
                          }}
                        />
                      ) : null;

                    return (
                      <Box
                        key={item.id}
                        sx={
                          item.isActive
                            ? {
                                position: "relative",
                                borderRadius: 3,
                                "&::before": {
                                  content: '""',
                                  position: "absolute",
                                  left: 10,
                                  top: 16,
                                  bottom: 16,
                                  width: 4,
                                  borderRadius: 999,
                                  backgroundColor: item.isPaused
                                    ? alpha(theme.palette.warning.main, 0.72)
                                    : alpha(theme.palette.success.main, 0.72),
                                  pointerEvents: "none",
                                  zIndex: 1,
                                },
                              }
                            : undefined
                        }
                      >
                        <Box sx={item.isActive ? { position: "relative", zIndex: 2 } : undefined}>
                          <SharedTripCard
                            title={item.headerText}
                            titleMeta={item.titleMeta}
                            status={item.status}
                            tripType={item.tripType}
                            subtitle={item.subLine}
                            projectStageLabel={
                              isProject ? projectStageLabel(item.projectStageKey) : undefined
                            }
                            crewChips={
                              <Stack
                                direction="row"
                                spacing={0.6}
                                flexWrap="wrap"
                                useFlexGap
                                sx={{ rowGap: 0.6 }}
                              >
                                <Chip
                                  size="small"
                                  icon={<EngineeringRoundedIcon sx={{ fontSize: 16 }} />}
                                  label={item.techText}
                                  variant="outlined"
                                  sx={{ borderRadius: 1.5 }}
                                />
                                {item.helperText ? (
                                  <Chip
                                    size="small"
                                    label={item.helperText}
                                    variant="outlined"
                                    sx={{ borderRadius: 1.5 }}
                                  />
                                ) : null}
                                {item.secondaryTechText ? (
                                  <Chip
                                    size="small"
                                    label={item.secondaryTechText}
                                    variant="outlined"
                                    sx={{ borderRadius: 1.5 }}
                                  />
                                ) : null}
                                {item.secondaryHelperText ? (
                                  <Chip
                                    size="small"
                                    label={item.secondaryHelperText}
                                    variant="outlined"
                                    sx={{ borderRadius: 1.5 }}
                                  />
                                ) : null}
                              </Stack>
                            }
                            detailBlock={
                              item.issueDetailsText || item.dispatchNotesText ? (
                                <Stack spacing={1.5}>
                                  {item.issueDetailsText ? (
                                    <Box
                                      sx={{
                                        pl: 1.25,
                                        borderLeft: `3px solid ${alpha(theme.palette.primary.main, 0.34)}`,
                                      }}
                                    >
                                      <Stack direction="row" spacing={1} alignItems="flex-start">
                                        <NotesRoundedIcon
                                          sx={{ fontSize: 18, color: "primary.light", mt: 0.1 }}
                                        />
                                        <Box sx={{ minWidth: 0 }}>
                                          <Typography
                                            variant="caption"
                                            sx={{ fontWeight: 700, color: "primary.light" }}
                                          >
                                            Issue
                                          </Typography>
                                          <Typography
                                            variant="body2"
                                            sx={{ mt: 0.25, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
                                          >
                                            {item.issueDetailsText}
                                          </Typography>
                                        </Box>
                                      </Stack>
                                    </Box>
                                  ) : null}

                                  {item.dispatchNotesText ? (
                                    <Box
                                      sx={{
                                        p: 1.5,
                                        borderRadius: 2,
                                        bgcolor: alpha(theme.palette.info.main, 0.07),
                                        border: `1px solid ${alpha(theme.palette.info.main, 0.42)}`,
                                      }}
                                    >
                                      <Stack direction="row" spacing={1} alignItems="flex-start">
                                        <CampaignRoundedIcon
                                          sx={{ fontSize: 19, color: "info.main", mt: 0.1 }}
                                        />
                                        <Box sx={{ minWidth: 0, flex: 1 }}>
                                          <Typography
                                            variant="subtitle2"
                                            sx={{ fontWeight: 800, color: "info.light" }}
                                          >
                                            Trip Notes — This Visit
                                          </Typography>
                                          <Typography
                                            variant="body2"
                                            sx={{ mt: 0.55, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
                                          >
                                            {item.dispatchNotesText}
                                          </Typography>
                                          {Number(item.dispatchNotesRevision || 0) > 0 &&
                                          item.dispatchNotesUpdatedAt ? (
                                            <Typography
                                              variant="caption"
                                              color="text.secondary"
                                              sx={{ display: "block", mt: 1 }}
                                            >
                                              Updated by {item.dispatchNotesUpdatedByName || "Dispatch"}
                                              {` · ${formatCrewTimestamp(item.dispatchNotesUpdatedAt)}`}
                                            </Typography>
                                          ) : (
                                            <Typography
                                              variant="caption"
                                              color="text.secondary"
                                              sx={{ display: "block", mt: 0.75 }}
                                            >
                                              Instructions for this scheduled visit only
                                            </Typography>
                                          )}
                                        </Box>
                                      </Stack>
                                    </Box>
                                  ) : null}
                                </Stack>
                              ) : undefined
                            }
                            followUpBlock={
                              item.followUpText ? (
                                <Box
                                  sx={{
                                    pl: 1.25,
                                    borderLeft: `3px solid ${alpha(theme.palette.warning.main, 0.45)}`,
                                  }}
                                >
                                  <Stack direction="row" spacing={1} alignItems="flex-start">
                                    <WarningAmberRoundedIcon
                                      sx={{ fontSize: 18, color: "warning.dark", mt: 0.1 }}
                                    />
                                    <Box sx={{ minWidth: 0 }}>
                                      <Typography
                                        variant="caption"
                                        sx={{ fontWeight: 700, color: "warning.dark" }}
                                      >
                                        Follow-up notes
                                      </Typography>
                                      <Typography
                                        variant="body2"
                                        sx={{
                                          mt: 0.25,
                                          color: "text.secondary",
                                          whiteSpace: "pre-wrap",
                                        }}
                                      >
                                        {item.followUpText}
                                      </Typography>
                                    </Box>
                                  </Stack>
                                </Box>
                              ) : undefined
                            }
                            trailingContent={
                              activeBadge || attachmentChip ? (
                                <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap">
                                  {attachmentChip}
                                  {activeBadge}
                                </Stack>
                              ) : undefined
                            }
                            footer={
                              <Stack spacing={1.25}>
                                {(isProject || isService) && (canViewOtherEmployees || whoUid === myUid) ? (
                                  <Button
                                    type="button"
                                    variant="outlined"
                                    fullWidth
                                    startIcon={<NotesRoundedIcon />}
                                    onClick={(event) => {
                                      event.preventDefault();
                                      event.stopPropagation();
                                      openNotesDialog(item);
                                    }}
                                    sx={{ borderRadius: 2, minHeight: 44, fontWeight: 800 }}
                                  >
                                    {item.dispatchNotesText ? "Edit Trip Notes" : "Add Trip Notes"}
                                  </Button>
                                ) : null}
                                {isProject
                                  ? renderProjectFooter(item, isCompleted, canStartProject)
                                  : isService
                                    ? renderServiceFooter(item, isCompleted, canStartService)
                                    : null}
                                {canManageCrewForItem(item) ? (
                                  <Button
                                    type="button"
                                    variant="outlined"
                                    fullWidth
                                    startIcon={<GroupAddRoundedIcon />}
                                    onClick={(event) => {
                                      event.preventDefault();
                                      event.stopPropagation();
                                      openCrewDialog(item);
                                    }}
                                    sx={{ borderRadius: 2, minHeight: 44, fontWeight: 800 }}
                                  >
                                    Manage Active Crew
                                  </Button>
                                ) : null}
                              </Stack>
                            }
                            onClick={() => {
                              window.location.href = item.href;
                            }}
                          />
                        </Box>
                      </Box>
                    );
                  })}
                </Stack>
              )
            ) : null}
          </Stack>
        </Box>
      </AppShell>
    </ProtectedPage>
  );
}
