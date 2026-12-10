// app/service-tickets/page.tsx
"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import {
  collection,
  onSnapshot,
  orderBy,
  query,
  where,
} from "firebase/firestore";
import {
  Alert,
  Drawer, IconButton, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, 
  Box,
  Button,
  Card,
  CardActionArea,
  CardContent,
  Chip,
  CircularProgress,
  Divider,
  FormControl,
  InputAdornment,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Switch,
  TextField,
  Typography,
} from "@mui/material";
import type { SelectChangeEvent } from "@mui/material/Select";
import { alpha, useTheme } from "@mui/material/styles";
import ConfirmationNumberRoundedIcon from "@mui/icons-material/ConfirmationNumberRounded";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import SearchRoundedIcon from "@mui/icons-material/SearchRounded";
import ScheduleRoundedIcon from "@mui/icons-material/ScheduleRounded";
import PlaceRoundedIcon from "@mui/icons-material/PlaceRounded";
import BuildCircleRoundedIcon from "@mui/icons-material/BuildCircleRounded";
import TuneRoundedIcon from "@mui/icons-material/TuneRounded";
import CheckCircleRoundedIcon from "@mui/icons-material/CheckCircleRounded";
import ErrorOutlineRoundedIcon from "@mui/icons-material/ErrorOutlineRounded";
import AssignmentIndRoundedIcon from "@mui/icons-material/AssignmentIndRounded";
import ArrowForwardRoundedIcon from "@mui/icons-material/ArrowForwardRounded";
import AccessTimeRoundedIcon from "@mui/icons-material/AccessTimeRounded";
import StarRoundedIcon from "@mui/icons-material/StarRounded";
import MapRoundedIcon from "@mui/icons-material/MapRounded";
import ViewListRoundedIcon from "@mui/icons-material/ViewListRounded";
import { ToggleButton, ToggleButtonGroup } from "@mui/material";
import AppShell from "../../components/AppShell";
import ProtectedPage from "../../components/ProtectedPage";
import { useAuthContext } from "../../src/context/auth-context";
import { db } from "../../src/lib/firebase";
import { formatDateTimeRange12h } from "../../src/lib/time-format";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import OpenInNewRoundedIcon from "@mui/icons-material/OpenInNewRounded";
import RegionalLocationPreview from "../../components/service-tickets/RegionalLocationPreview";
import TicketDispatchPanel from "../../components/service-tickets/TicketDispatchPanel";
import { PRIORITIES, normalizePriority, priorityInfo, priorityRank, dispatchRole, operationalTicket, needsAgingReview, contactCount } from "../../src/lib/service-ticket-priority";
import type { ServiceTicket } from "../../src/types/service-ticket";
const ServiceTicketMap = dynamic(() => import("../../components/service-tickets/ServiceTicketMap"), { ssr: false });
type StatusFilter =
  | "all"
  | "new"
  | "scheduled"
  | "in_progress"
  | "follow_up"
  | "completed"
  | "invoiced"
  | "cancelled";
type AgingTone =
  | "default"
  | "warning"
  | "critical"
  | "success"
  | "muted";
type ServiceTicketListItem = ServiceTicket & {
  status?: string;
  preferredCustomer?: boolean;
  phonePrimary?: string;
  openedAt?: unknown;
  firstDispatchedAt?: unknown;
  firstStartedAt?: unknown;
  firstCompletedAt?: unknown;
  firstReadyToBillAt?: unknown;
  firstInvoicedAt?: unknown;
  closedAt?: unknown;
  billing?: {
    status?: string | null;
    readyToBillAt?: unknown;
    qboSyncedAt?: unknown;
    qboInvoiceStatus?: string | null;
  } | null;
};
type ScheduledServiceTrip = {
  id: string;
  serviceTicketId: string;
  date: string;
  startTime: string;
  endTime: string;
  timeWindow: string;
  status: string;
  crewNames: string[];
};
function SectionHeader({
  title,
  subtitle,
}: {
  title: string;
  subtitle?: string;
}) {
  return (
    <Box>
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
        <Typography
          sx={{
            mt: 0.5,
            color: "text.secondary",
            fontSize: 13,
            fontWeight: 500,
            maxWidth: 920,
          }}
        >
          {subtitle}
        </Typography>
      ) : null}
    </Box>
  );
}
function SectionSurface({ children }: { children: React.ReactNode }) {
  return (
    <Card
      elevation={0}
      sx={{
        borderRadius: 1,
        overflow: "hidden",
        border: `1px solid ${alpha("#FFFFFF", 0.08)}`,
        backgroundColor: "background.paper",
      }}
    >
      {children}
    </Card>
  );
}
function normalize(value: unknown) {
  return String(value || "").trim().toLowerCase();
}
function safeStr(value: unknown) {
  return String(value ?? "");
}
function getStatusLabel(status?: string) {
  switch (normalize(status)) {
    case "new":
      return "New";
    case "scheduled":
      return "Scheduled";
    case "in_progress":
      return "In Progress";
    case "follow_up":
      return "Follow Up";
    case "completed":
      return "Completed";
    case "invoiced":
      return "Invoiced";
    case "cancelled":
      return "Cancelled";
    default:
      return "Unknown";
  }
}
function getScheduleText(ticket: ServiceTicketListItem) {
  return formatDateTimeRange12h(
    ticket.scheduledDate,
    ticket.scheduledStartTime,
    ticket.scheduledEndTime
  );
}
function formatEstimatedDurationHours(minutes?: number | null) {
  const rawMinutes = Number(minutes || 0);
  if (!Number.isFinite(rawMinutes) || rawMinutes <= 0) return "—";
  const hours = rawMinutes / 60;
  if (Number.isInteger(hours)) {
    return `${hours} ${hours === 1 ? "hr" : "hrs"}`;
  }
  const rounded = Math.round(hours * 100) / 100;
  const display = Number.isInteger(rounded)
    ? String(rounded)
    : String(rounded);
  return `${display} hrs`;
}
function isAssigned(ticket: ServiceTicketListItem) {
  return Boolean(
    ticket.assignedTechnicianId ||
      ticket.assignedTechnicianName
  );
}
function statusRankForSort(status: string) {
  const s = normalize(status);
  if (s === "new") return 0;
  if (s === "follow_up") return 1;
  if (s === "scheduled") return 2;
  if (s === "in_progress") return 3;
  if (s === "completed") return 4;
  if (s === "invoiced") return 5;
  if (s === "cancelled") return 6;
  return 99;
}
function dateFromUnknown(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isFinite(value.getTime()) ? value : null;
  }
  if (typeof value === "string") {
    const parsed = new Date(value);
    return Number.isFinite(parsed.getTime()) ? parsed : null;
  }
  if (typeof value === "number") {
    const parsed = new Date(value);
    return Number.isFinite(parsed.getTime()) ? parsed : null;
  }
  if (typeof value === "object") {
    const maybeTimestamp = value as {
      toDate?: () => Date;
      seconds?: number;
      _seconds?: number;
    };
    if (typeof maybeTimestamp.toDate === "function") {
      const parsed = maybeTimestamp.toDate();
      return Number.isFinite(parsed.getTime()) ? parsed : null;
    }
    const seconds =
      typeof maybeTimestamp.seconds === "number"
        ? maybeTimestamp.seconds
        : typeof maybeTimestamp._seconds === "number"
          ? maybeTimestamp._seconds
          : null;
    if (seconds !== null) {
      const parsed = new Date(seconds * 1000);
      return Number.isFinite(parsed.getTime()) ? parsed : null;
    }
  }
  return null;
}
function startOfLocalDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}
function daysBetweenLocal(start: Date, end: Date) {
  const startMs = startOfLocalDay(start).getTime();
  const endMs = startOfLocalDay(end).getTime();
  const oneDayMs = 24 * 60 * 60 * 1000;
  return Math.max(0, Math.floor((endMs - startMs) / oneDayMs));
}
function getTicketOpenedDate(ticket: ServiceTicketListItem) {
  return dateFromUnknown(ticket.openedAt) || dateFromUnknown(ticket.createdAt);
}
function getTicketLifecycleEndDate(ticket: ServiceTicketListItem) {
  const status = normalize(ticket.status);
  if (status === "invoiced") {
    return (
      dateFromUnknown(ticket.closedAt) ||
      dateFromUnknown(ticket.firstInvoicedAt) ||
      dateFromUnknown(ticket.billing?.qboSyncedAt) ||
      dateFromUnknown(ticket.updatedAt)
    );
  }
  if (status === "cancelled") {
    return dateFromUnknown(ticket.closedAt) || dateFromUnknown(ticket.updatedAt);
  }
  if (status === "completed") {
    return (
      dateFromUnknown(ticket.firstReadyToBillAt) ||
      dateFromUnknown(ticket.billing?.readyToBillAt) ||
      dateFromUnknown(ticket.firstCompletedAt) ||
      dateFromUnknown(ticket.updatedAt)
    );
  }
  return null;
}
function isNewUntouchedTicket(ticket: ServiceTicketListItem) {
  const status = normalize(ticket.status);
  const scheduled = Boolean(
    ticket.scheduledDate ||
      ticket.scheduledStartTime ||
      ticket.scheduledEndTime
  );
  return status === "new" && !isAssigned(ticket) && !scheduled;
}
function formatLifecycleDaysLabel(prefix: string, days: number) {
  if (prefix === "Waiting") {
    if (days === 0) return "Waiting today";
    if (days === 1) return "Waiting 1 day";
    return `Waiting ${days} days`;
  }
  if (prefix === "Open") {
    if (days === 0) return "Open today";
    if (days === 1) return "Open 1 day";
    return `Open ${days} days`;
  }
  if (prefix === "Ready after") {
    if (days === 0) return "Ready same day";
    if (days === 1) return "Ready after 1 day";
    return `Ready after ${days} days`;
  }
  if (prefix === "Closed in") {
    if (days === 0) return "Closed same day";
    if (days === 1) return "Closed in 1 day";
    return `Closed in ${days} days`;
  }
  if (days === 0) return `${prefix} today`;
  if (days === 1) return `${prefix} 1 day`;
  return `${prefix} ${days} days`;
}
function getTicketAgeInfo(ticket: ServiceTicketListItem) {
  const openedDate = getTicketOpenedDate(ticket);
  if (!openedDate) return null;
  const status = normalize(ticket.status);
  const endDate = getTicketLifecycleEndDate(ticket);
  const isClosedLike =
    status === "completed" ||
    status === "invoiced" ||
    status === "cancelled";
  const days = daysBetweenLocal(openedDate, endDate || new Date());
  let labelPrefix = "Open";
  if (isNewUntouchedTicket(ticket)) {
    labelPrefix = "Waiting";
  } else if (status === "completed") {
    labelPrefix = "Ready after";
  } else if (status === "invoiced" || status === "cancelled") {
    labelPrefix = "Closed in";
  }
  const critical = !isClosedLike && days >= 14;
  const warning = !isClosedLike && days >= 7;
  if (critical) {
    return {
      days,
      tone: "critical" as AgingTone,
      label: formatLifecycleDaysLabel(labelPrefix, days),
      chipSx: {
        color: "#FFE1E4",
        backgroundColor: "rgba(255,42,54,0.10)",
        border: "1px solid rgba(255,42,54,0.24)",
      },
      cardSx: {
        border: "1.5px solid rgba(255,42,54,0.46)",
        backgroundColor: "rgba(255,42,54,0.035)",
      },
    };
  }
  if (warning) {
    return {
      days,
      tone: "warning" as AgingTone,
      label: formatLifecycleDaysLabel(labelPrefix, days),
      chipSx: {
        color: "#FFEDD5",
        backgroundColor: "rgba(245,158,11,0.11)",
        border: "1px solid rgba(245,158,11,0.24)",
      },
      cardSx: {
        border: "1.5px solid rgba(245,158,11,0.40)",
        backgroundColor: "rgba(245,158,11,0.032)",
      },
    };
  }
  if (status === "completed") {
    return {
      days,
      tone: "success" as AgingTone,
      label: formatLifecycleDaysLabel(labelPrefix, days),
      chipSx: {
        color: "#DFF7E7",
        backgroundColor: "rgba(52,199,89,0.10)",
        border: "1px solid rgba(52,199,89,0.22)",
      },
      cardSx: {
        border: "1px solid rgba(52,199,89,0.24)",
        backgroundColor: "background.paper",
      },
    };
  }
  if (status === "invoiced" || status === "cancelled") {
    return {
      days,
      tone: "muted" as AgingTone,
      label: formatLifecycleDaysLabel(labelPrefix, days),
      chipSx: {
        color: "#E2E8F0",
        backgroundColor: "rgba(148,163,184,0.10)",
        border: "1px solid rgba(148,163,184,0.20)",
      },
      cardSx: {
        border: "1px solid rgba(148,163,184,0.22)",
        backgroundColor: "background.paper",
      },
    };
  }
  return {
    days,
    tone: "default" as AgingTone,
    label: formatLifecycleDaysLabel(labelPrefix, days),
    chipSx: {
      color: "#DCEBFF",
      backgroundColor: "rgba(13,126,242,0.08)",
      border: "1px solid rgba(13,126,242,0.20)",
    },
    cardSx: {
      border: "1px solid rgba(13,126,242,0.22)",
      backgroundColor: "background.paper",
    },
  };
}
function statusTone(status?: string) {
  const s = normalize(status);
  if (s === "new") {
    return {
      label: "New",
      sx: {
        color: "#DCEBFF",
        backgroundColor: "rgba(13,126,242,0.10)",
        border: "1px solid rgba(13,126,242,0.22)",
      },
    };
  }
  if (s === "scheduled") {
    return {
      label: "Scheduled",
      sx: {
        color: "#D8F0FF",
        backgroundColor: "rgba(71,184,255,0.12)",
        border: "1px solid rgba(71,184,255,0.24)",
      },
    };
  }
  if (s === "in_progress") {
    return {
      label: "In Progress",
      sx: {
        color: "#DFF7E7",
        backgroundColor: "rgba(52,199,89,0.12)",
        border: "1px solid rgba(52,199,89,0.24)",
      },
    };
  }
  if (s === "follow_up") {
    return {
      label: "Follow Up",
      sx: {
        color: "#FFEDD5",
        backgroundColor: "rgba(245,158,11,0.10)",
        border: "1px solid rgba(245,158,11,0.22)",
      },
    };
  }
  if (s === "completed") {
    return {
      label: "Completed",
      sx: {
        color: "#E2E8F0",
        backgroundColor: "rgba(148,163,184,0.12)",
        border: "1px solid rgba(148,163,184,0.20)",
      },
    };
  }
  if (s === "invoiced") {
    return {
      label: "Invoiced",
      sx: {
        color: "#DFF7E7",
        backgroundColor: "rgba(52,199,89,0.12)",
        border: "1px solid rgba(52,199,89,0.24)",
      },
    };
  }
  if (s === "cancelled") {
    return {
      label: "Cancelled",
      sx: {
        color: "#FFE1E4",
        backgroundColor: "rgba(255,42,54,0.10)",
        border: "1px solid rgba(255,42,54,0.20)",
      },
    };
  }
  return {
    label: getStatusLabel(status),
    sx: {
      color: "#E2E8F0",
      backgroundColor: "rgba(148,163,184,0.12)",
      border: "1px solid rgba(148,163,184,0.20)",
    },
  };
}
export default function ServiceTicketsPage() {
  const theme = useTheme();
  const { appUser } = useAuthContext();
  const role = String(appUser?.role || "");
  const isFieldUser =
    role === "technician" ||
    role === "helper" ||
    role === "apprentice";
  const defaultStatus: StatusFilter = "new";
  const defaultHideCompleted = isFieldUser ? true : false;
  const canManageDispatch = dispatchRole(role);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [quickFilter, setQuickFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [sortMode, setSortMode] = useState("priority");
  const [retry, setRetry] = useState(0);
  const [clock, setClock] = useState(Date.now());
  useEffect(() => {const id=window.setInterval(()=>setClock(Date.now()),30000);return()=>window.clearInterval(id);},[]);
  const [loading, setLoading] = useState(true);
  const [tickets, setTickets] = useState<ServiceTicketListItem[]>([]);
  const [scheduledTrips, setScheduledTrips] = useState<ScheduledServiceTrip[]>([]);
  const [error, setError] = useState("");
  const [viewMode, setViewMode] = useState<"list" | "map">("list");
  const [searchText, setSearchText] = useState("");
  const [statusFilter, setStatusFilter] =
    useState<StatusFilter>(defaultStatus);
  const [assignedFilter, setAssignedFilter] =
    useState<"all" | "assigned" | "unassigned">("all");
  const [scheduleFilter, setScheduleFilter] =
    useState<"all" | "scheduled" | "unscheduled">("all");
  const [hideCompleted, setHideCompleted] =
    useState<boolean>(defaultHideCompleted);
  const [availableOnly, setAvailableOnly] =
    useState<boolean>(true);
  const [preferredOnly, setPreferredOnly] =
    useState<boolean>(false);
  useEffect(() => {
    if (!appUser?.uid || appUser.active === false) return;
    setLoading(true); setError(""); setTickets([]); setScheduledTrips([]);
    let ticketDocs: import("firebase/firestore").QueryDocumentSnapshot[] = [];
    let customerLookup: Record<string, {preferredCustomer:boolean;phonePrimary:string}> = {};
    let ticketsReady=false, customersReady=false, tripsReady=false;
    function refresh() {
      if (!ticketsReady || !customersReady || !tripsReady) return;
        const items: ServiceTicketListItem[] =
          ticketDocs.map((docSnap) => {
            const data = docSnap.data() as any;
            const customerId = data.customerId ?? "";
            return {
              id: docSnap.id,
              customerId,
              ticketCode: data.ticketCode ?? undefined,
              ticketNumber: data.ticketNumber ?? undefined,
              phonePrimary: customerLookup[customerId]?.phonePrimary || "",
              priority: normalizePriority(data.priority),
              customerFollowUpCount: contactCount(data.customerFollowUpCount),
              lastCustomerContactAt: data.lastCustomerContactAt ?? null,
              lastCustomerContactByName: data.lastCustomerContactByName ?? null,
              customerDisplayName: data.customerDisplayName ?? "",
              preferredCustomer: Boolean(
                customerLookup[customerId]?.preferredCustomer
              ),
              serviceAddressId: data.serviceAddressId ?? undefined,
              serviceAddressLabel: data.serviceAddressLabel ?? undefined,
              serviceAddressLine1: data.serviceAddressLine1 ?? "",
              serviceAddressLine2: data.serviceAddressLine2 ?? undefined,
              serviceCity: data.serviceCity ?? "",
              serviceState: data.serviceState ?? "",
              servicePostalCode: data.servicePostalCode ?? "",
              issueSummary: data.issueSummary ?? "",
              issueDetails: data.issueDetails ?? undefined,
              status: data.status ?? "new",
              estimatedDurationMinutes:
                data.estimatedDurationMinutes ?? 0,
              scheduledDate: data.scheduledDate ?? undefined,
              scheduledStartTime: data.scheduledStartTime ?? undefined,
              scheduledEndTime: data.scheduledEndTime ?? undefined,
              assignedTechnicianId:
                data.assignedTechnicianId ?? undefined,
              assignedTechnicianName:
                data.assignedTechnicianName ?? undefined,
              internalNotes: data.internalNotes ?? undefined,
              active: data.active ?? true,
              createdAt: data.createdAt ?? undefined,
              updatedAt: data.updatedAt ?? undefined,
              openedAt: data.openedAt ?? undefined,
              firstDispatchedAt: data.firstDispatchedAt ?? undefined,
              firstStartedAt: data.firstStartedAt ?? undefined,
              firstCompletedAt: data.firstCompletedAt ?? undefined,
              firstReadyToBillAt: data.firstReadyToBillAt ?? undefined,
              firstInvoicedAt: data.firstInvoicedAt ?? undefined,
              closedAt: data.closedAt ?? undefined,
              billing: data.billing ?? null,
            };
          });
      setTickets(items); setLoading(false);
    }
    const fail=(e:Error)=>{setError(e.message);setLoading(false);};
    const stopTickets=onSnapshot(query(collection(db,"serviceTickets"),orderBy("createdAt","desc")),snap=>{ticketDocs=snap.docs;ticketsReady=true;refresh();},fail);
    const stopCustomers=onSnapshot(collection(db,"customers"),snap=>{customerLookup={};snap.docs.forEach(d=>{const v=d.data();customerLookup[d.id]={preferredCustomer:Boolean(v.preferredCustomer),phonePrimary:String(v.phonePrimary||v.phone||"")};});customersReady=true;refresh();},fail);
    const stopTrips=onSnapshot(query(collection(db,"trips"),where("status","in",["planned","in_progress"])),snap=>{
      setScheduledTrips(snap.docs.flatMap(tripDoc=>{
            const trip = tripDoc.data() as any;
            const serviceTicketId = String(trip.link?.serviceTicketId || trip.serviceTicketId || "").trim();
            if (!serviceTicketId || trip.active === false || String(trip.type || "service") !== "service") return [];
            const crew = trip.crewConfirmed || trip.crew || {};
            const crewNames = Array.from(new Set([
              crew.primaryTechName, crew.helperName, crew.secondaryTechName, crew.secondaryHelperName,
            ].map((value) => String(value || "").trim()).filter(Boolean)));
            return [{
              id: tripDoc.id, serviceTicketId,
              date: String(trip.date || ""),
              startTime: String(trip.startTime || ""),
              endTime: String(trip.endTime || ""),
              timeWindow: String(trip.timeWindow || "custom"),
              status: String(trip.status || ""),
              crewNames,
            } satisfies ScheduledServiceTrip];
      }));
      tripsReady=true;refresh();
    },e=>{setScheduledTrips([]);console.warn("[DCFlow] Active trip lookup failed",e);setError("Active trip information could not be loaded. Retry before scheduling.");setLoading(false);});
    return()=>{stopTickets();stopCustomers();stopTrips();};
  }, [appUser?.uid, appUser?.active, retry]);
  const selectedTicket=tickets.find(t=>t.id===selectedId);
  const selectedAddress = selectedTicket ? [
    selectedTicket.serviceAddressLine1, selectedTicket.serviceAddressLine2,
    selectedTicket.serviceCity, selectedTicket.serviceState, selectedTicket.servicePostalCode,
  ].map(part => String(part || "").trim()).filter(Boolean).join(", ") : "";
  const selectedMapUrl = selectedTicket?.serviceAddressLine1?.trim() && selectedTicket?.serviceCity?.trim() && selectedTicket?.serviceState?.trim()
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(selectedAddress)}`
    : "";
  const activeTripIds=useMemo(()=>new Set(scheduledTrips.map(t=>t.serviceTicketId)),[scheduledTrips]);
  const isWaiting=(t:ServiceTicketListItem)=>operationalTicket(t)&&!activeTripIds.has(t.id)&&(["new","follow_up"].includes(String(t.status)) || (t.status==="scheduled"&&!t.scheduledDate&&!isAssigned(t)));
  const isAging=(t:ServiceTicketListItem)=>isWaiting(t)&&needsAgingReview(t,getTicketOpenedDate(t),clock);
  const queue=tickets.filter(isWaiting);
  const openTickets=tickets.filter(operationalTicket);
  const stats=[
    {key:"p1",label:"Emergencies",detail:"Immediate attention",count:queue.filter(t=>t.priority==="p1").length,color:"#f87171"},
    {key:"p2",label:"High priority",detail:"Needs scheduling",count:queue.filter(t=>t.priority==="p2").length,color:"#fb923c"},
    {key:"unclassified",label:"Needs priority",detail:"Review unclassified",count:queue.filter(t=>!t.priority).length,color:"#a78bfa"},
    {key:"aging",label:"Aging",detail:"Waiting for service",count:queue.filter(isAging).length,color:"#facc15"},
    {key:"calls",label:"Repeated calls",detail:"3+ inbound contacts",count:openTickets.filter(t=>contactCount(t.customerFollowUpCount)>=3).length,color:"#60a5fa"},
  ];
  const preferredTicketCount = useMemo(() => {
    return tickets.filter((ticket) => ticket.preferredCustomer).length;
  }, [tickets]);
  const filteredTickets = useMemo(() => {
    const normalizedSearch = searchText.trim().toLowerCase();
    const base = tickets.filter((ticket) => {
      const status = normalize(ticket.status);
      if (ticket.active === false && availableOnly) return false;
      if (canManageDispatch) {
        if(priorityFilter!=="all" && (priorityFilter==="unclassified" ? !!ticket.priority : ticket.priority!==priorityFilter)) return false;
        if(quickFilter==="p1"||quickFilter==="p2") {if(!isWaiting(ticket)||ticket.priority!==quickFilter)return false;}
        if(quickFilter==="unclassified"&&(!isWaiting(ticket)||ticket.priority))return false;
        if(quickFilter==="aging"&&!isAging(ticket))return false;
        if(quickFilter==="calls"&&(!operationalTicket(ticket)||contactCount(ticket.customerFollowUpCount)<3))return false;
      }
      if (
        hideCompleted &&
        (
          status === "completed" ||
          status === "invoiced" ||
          status === "cancelled"
        )
      ) {
        return false;
      }
      if (preferredOnly && !ticket.preferredCustomer) {
        return false;
      }
      if (availableOnly) {
        if (canManageDispatch ? !isWaiting(ticket) : (isAssigned(ticket) || !(status === "new" || status === "scheduled"))) return false;
      }
      if (
        statusFilter !== "all" &&
        normalize(ticket.status) !== statusFilter
      ) {
        return false;
      }
      const assigned = isAssigned(ticket);
      if (assignedFilter === "assigned" && !assigned) {
        return false;
      }
      if (assignedFilter === "unassigned" && assigned) {
        return false;
      }
      const scheduled = Boolean(
        ticket.scheduledDate ||
          ticket.scheduledStartTime ||
          ticket.scheduledEndTime
      );
      if (scheduleFilter === "scheduled" && !scheduled) {
        return false;
      }
      if (scheduleFilter === "unscheduled" && scheduled) {
        return false;
      }
      if (!normalizedSearch) {
        return true;
      }
      const ageInfo = getTicketAgeInfo(ticket);
      const preferredSearchText = ticket.preferredCustomer
        ? "preferred preferred customer priority customer"
        : "";
      const haystack = [
        ticket.ticketCode,
        ticket.ticketNumber,
        priorityInfo(ticket.priority).label,
        ticket.issueSummary,
        ticket.issueDetails,
        ticket.customerDisplayName,
        ticket.serviceAddressLabel,
        ticket.serviceAddressLine1,
        ticket.serviceAddressLine2,
        ticket.serviceCity,
        ticket.serviceState,
        ticket.servicePostalCode,
        ticket.assignedTechnicianName,
        ticket.assignedTechnicianId,
        ticket.scheduledDate,
        ticket.scheduledStartTime,
        ticket.scheduledEndTime,
        ticket.internalNotes,
        ticket.status,
        ageInfo?.label,
        preferredSearchText,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(normalizedSearch);
    });
    return [...base].sort((a, b) => {
      if(canManageDispatch){
        const aOpen=operationalTicket(a),bOpen=operationalTicket(b);
        if(aOpen!==bOpen)return aOpen?-1:1;
        const age=(t:ServiceTicketListItem)=>getTicketOpenedDate(t)?.getTime()??Number.MAX_SAFE_INTEGER;
        if(sortMode==="newest")return age(b)-age(a);
        if(sortMode==="oldest")return age(a)-age(b);
        if(sortMode==="calls")return contactCount(b.customerFollowUpCount)-contactCount(a.customerFollowUpCount)||age(a)-age(b);
        return priorityRank(a.priority)-priorityRank(b.priority)||age(a)-age(b)||a.id.localeCompare(b.id);
      }
      const aAssigned = isAssigned(a);
      const bAssigned = isAssigned(b);
      if (aAssigned !== bAssigned) {
        return aAssigned ? 1 : -1;
      }
      const aStatus = normalize(a.status);
      const bStatus = normalize(b.status);
      const aIsNew = aStatus === "new";
      const bIsNew = bStatus === "new";
      if (aIsNew !== bIsNew) {
        return aIsNew ? -1 : 1;
      }
      const ra = statusRankForSort(aStatus);
      const rb = statusRankForSort(bStatus);
      if (ra !== rb) {
        return ra - rb;
      }
      const ac = safeStr(a.createdAt);
      const bc = safeStr(b.createdAt);
      return bc.localeCompare(ac);
    });
  }, [
    tickets,
    searchText,
    statusFilter,
    assignedFilter,
    scheduleFilter,
    hideCompleted,
    availableOnly,
    preferredOnly, canManageDispatch, quickFilter, priorityFilter, sortMode, activeTripIds, clock,
  ]);
  const tripByTicketId = useMemo(() => {
    const byTicket = new Map<string, ScheduledServiceTrip>();
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    for (const trip of scheduledTrips) {
      const existing = byTicket.get(trip.serviceTicketId);
      if (!existing) { byTicket.set(trip.serviceTicketId, trip); continue; }
      // Prefer the in-progress trip, otherwise the next upcoming planned trip.
      const rank = (item: ScheduledServiceTrip) =>
        item.status === "in_progress" ? `0_${item.date}_${item.startTime}` :
        item.date >= today ? `1_${item.date}_${item.startTime}` : `2_${item.date}_${item.startTime}`;
      if (rank(trip) < rank(existing)) byTicket.set(trip.serviceTicketId, trip);
    }
    return byTicket;
  }, [scheduledTrips]);
  const mappedTickets = useMemo(() => tickets.filter((ticket) =>
    ["new", "follow_up", "scheduled", "in_progress"].includes(normalize(ticket.status)) && ticket.active !== false
  ).map((ticket) => ({
    id: ticket.id,
    customerDisplayName: ticket.customerDisplayName || "",
    issueSummary: ticket.issueSummary || "",
    status: normalize(ticket.status),
    serviceAddressLine1: ticket.serviceAddressLine1 || "",
    serviceAddressLine2: ticket.serviceAddressLine2 || "",
    serviceCity: ticket.serviceCity || "",
    serviceState: ticket.serviceState || "",
    servicePostalCode: ticket.servicePostalCode || "",
    preferredCustomer: Boolean(ticket.preferredCustomer),
    priority: ticket.priority ?? null,
    estimatedDurationMinutes: ticket.estimatedDurationMinutes || 0,
    assignedTechnicianName: ticket.assignedTechnicianName || "",
    ageDays: getTicketAgeInfo(ticket)?.days ?? null,
    scheduledTrip: tripByTicketId.get(ticket.id) || null,
  })), [tickets, tripByTicketId]);
  function changeViewMode(next: "list" | "map") {
    setViewMode(next);
  }
  function clearFilters() {
    setSearchText("");
    setAssignedFilter("all");
    setScheduleFilter("all");
    setStatusFilter(defaultStatus);
    setHideCompleted(defaultHideCompleted);
    setAvailableOnly(false);
    setPreferredOnly(false);
    setQuickFilter("all"); setPriorityFilter("all"); setSortMode("priority");
  }
  return (
    <ProtectedPage fallbackTitle="Service Tickets">
      <AppShell appUser={appUser}>
        <Box sx={{ width: "100%", maxWidth: 1480, mx: "auto" }}>
          <Stack spacing={4}>
            <Stack
              direction={{ xs: "column", lg: "row" }}
              spacing={2}
              alignItems={{ xs: "flex-start", lg: "center" }}
              justifyContent="space-between"
            >
              <Box sx={{ minWidth: 0 }}>
                <Stack
                  direction="row"
                  spacing={1}
                  alignItems="center"
                  sx={{ mb: 1 }}
                >
                  <Chip
                    size="small"
                    icon={
                      <ConfirmationNumberRoundedIcon
                        sx={{ fontSize: 16 }}
                      />
                    }
                    label="Service Tickets"
                    sx={{
                      borderRadius: 1.5,
                      fontWeight: 600,
                      backgroundColor: alpha(
                        theme.palette.primary.main,
                        0.12
                      ),
                      border: `1px solid ${alpha(
                        theme.palette.primary.main,
                        0.22
                      )}`,
                    }}
                  />
                </Stack>
                <Typography
                  variant="h4"
                  sx={{
                    fontSize: { xs: "1.65rem", md: "2.1rem" },
                    lineHeight: 1.05,
                    fontWeight: 800,
                    letterSpacing: "-0.035em",
                  }}
                >
                  Service tickets
                </Typography>
                <Typography
                  sx={{
                    mt: 0.9,
                    color: "text.secondary",
                    fontSize: { xs: 13, md: 14 },
                    fontWeight: 500,
                    maxWidth: 960,
                  }}
                >
                  Search by customer, issue, address, technician, status,
                  schedule, open age, and preferred customer status to
                  manage the service work queue.
                </Typography>
              </Box>
              <Button
                component={Link}
                href="/service-tickets/new"
                variant="contained"
                startIcon={<AddRoundedIcon />}
                sx={{
                  minHeight: 40,
                  borderRadius: 2,
                }}
              >
                New Service Ticket
              </Button>
            </Stack>
            {canManageDispatch && viewMode === "list" && <Box sx={{display:"grid",gridTemplateColumns:{xs:"repeat(2,minmax(0,1fr))",md:"repeat(3,minmax(0,1fr))",xl:"repeat(5,minmax(0,1fr))"},gap:1}}>{stats.map(stat=><Card key={stat.key} variant="outlined" sx={{borderColor:alpha(stat.color,quickFilter===stat.key ? .8 : .25),bgcolor:alpha(stat.color,.055)}}><CardActionArea onClick={()=>{const next=quickFilter===stat.key?"all":stat.key;clearFilters();setQuickFilter(next);setStatusFilter(next==="all"?defaultStatus:"all");setAvailableOnly(next==="all");}} sx={{p:1.5}}><Stack spacing={.35}><Typography sx={{fontSize:26,fontWeight:800,color:stat.color,lineHeight:1}}>{stat.count}</Typography><Typography variant="body2" fontWeight={750}>{stat.label}</Typography><Typography variant="caption" color="text.secondary">{stat.detail}</Typography></Stack></CardActionArea></Card>)}</Box>}
            {viewMode === "list" ? <SectionSurface>
              <Box sx={{ p: { xs: 2, md: 2.5 } }}>
                <Stack spacing={2.25}>
                  <SectionHeader
                    title="Filters"
                    subtitle="Refine the work queue by search text, status, assignment state, scheduling state, preferred customer designation, and customer waiting age."
                  />
                  <Box
                    sx={{
                      display: "grid",
                      gridTemplateColumns: {
                        xs: "1fr",
                        md: "2fr 1fr",
                        xl: "2fr 1fr 1fr 1fr",
                      },
                      gap: 1.5,
                    }}
                  >
                    <TextField
                      label="Search"
                      value={searchText}
                      onChange={(e) => setSearchText(e.target.value)}
                      placeholder="Issue, customer, address, tech, preferred, waiting..."
                      size="small"
                      fullWidth
                      InputProps={{
                        startAdornment: (
                          <InputAdornment position="start">
                            <SearchRoundedIcon fontSize="small" />
                          </InputAdornment>
                        ),
                      }}
                    />
                    <FormControl size="small" fullWidth>
                      <InputLabel>Status</InputLabel>
                      <Select
                        label="Status"
                        value={statusFilter}
                        onChange={(e: SelectChangeEvent) =>
                          setStatusFilter(
                            e.target.value as StatusFilter
                          )
                        }
                      >
                        <MenuItem value="all">All Statuses</MenuItem>
                        <MenuItem value="new">New</MenuItem>
                        <MenuItem value="scheduled">Scheduled</MenuItem>
                        <MenuItem value="in_progress">In Progress</MenuItem>
                        <MenuItem value="follow_up">Follow Up</MenuItem>
                        <MenuItem value="completed">Completed</MenuItem>
                        <MenuItem value="invoiced">Invoiced</MenuItem>
                        <MenuItem value="cancelled">Cancelled</MenuItem>
                      </Select>
                    </FormControl>
                    <FormControl size="small" fullWidth>
                      <InputLabel>Assignment</InputLabel>
                      <Select
                        label="Assignment"
                        value={assignedFilter}
                        onChange={(e: SelectChangeEvent) =>
                          setAssignedFilter(
                            e.target.value as
                              | "all"
                              | "assigned"
                              | "unassigned"
                          )
                        }
                      >
                        <MenuItem value="all">All Tickets</MenuItem>
                        <MenuItem value="assigned">Assigned Only</MenuItem>
                        <MenuItem value="unassigned">Unassigned Only</MenuItem>
                      </Select>
                    </FormControl>
                    <FormControl size="small" fullWidth>
                      <InputLabel>Schedule</InputLabel>
                      <Select
                        label="Schedule"
                        value={scheduleFilter}
                        onChange={(e: SelectChangeEvent) =>
                          setScheduleFilter(
                            e.target.value as
                              | "all"
                              | "scheduled"
                              | "unscheduled"
                          )
                        }
                      >
                        <MenuItem value="all">All Tickets</MenuItem>
                        <MenuItem value="scheduled">Scheduled Only</MenuItem>
                        <MenuItem value="unscheduled">Unscheduled Only</MenuItem>
                      </Select>
                    </FormControl>
                  </Box>
                  {canManageDispatch && <Stack direction={{xs:"column",sm:"row"}} spacing={1.5} alignItems={{sm:"center"}}>
                    <TextField select size="small" label="Priority" value={priorityFilter} onChange={e=>setPriorityFilter(e.target.value)} sx={{minWidth:160}}><MenuItem value="all">All priorities</MenuItem><MenuItem value="unclassified">Unclassified</MenuItem>{PRIORITIES.map(p=><MenuItem key={p.value} value={p.value}>{p.label}</MenuItem>)}</TextField>
                    <TextField select size="small" label="Sort by" value={sortMode} onChange={e=>setSortMode(e.target.value)} sx={{minWidth:200}}><MenuItem value="priority">Priority · oldest first</MenuItem><MenuItem value="oldest">Oldest first</MenuItem><MenuItem value="newest">Newest first</MenuItem><MenuItem value="calls">Most follow-ups</MenuItem></TextField>
                    {quickFilter!=="all"&&<Chip label={stats.find(x=>x.key===quickFilter)?.label||quickFilter} onDelete={()=>setQuickFilter("all")} color="primary"/>}
                  </Stack>}
                  <Divider />
                  <Stack
                    direction={{ xs: "column", lg: "row" }}
                    spacing={1.5}
                    alignItems={{ xs: "flex-start", lg: "center" }}
                    justifyContent="space-between"
                  >
                    <Stack
                      direction={{ xs: "column", sm: "row" }}
                      spacing={1}
                      alignItems={{ xs: "stretch", sm: "center" }}
                      flexWrap="wrap"
                      useFlexGap
                    >
                      <Box
                        sx={{
                          px: 1.25,
                          py: 0.85,
                          borderRadius: 4,
                          border: `1px solid ${alpha("#FFFFFF", 0.08)}`,
                          backgroundColor: alpha("#FFFFFF", 0.02),
                        }}
                      >
                        <Stack direction="row" spacing={1} alignItems="center">
                          <TuneRoundedIcon
                            sx={{
                              fontSize: 18,
                              color: "text.secondary",
                            }}
                          />
                          <Typography
                            variant="body2"
                            sx={{ fontWeight: 600 }}
                          >
                            Available Tickets
                          </Typography>
                          <Switch
                            size="small"
                            checked={availableOnly}
                            onChange={(e) =>
                              setAvailableOnly(e.target.checked)
                            }
                          />
                        </Stack>
                      </Box>
                      <Box
                        sx={{
                          px: 1.25,
                          py: 0.85,
                          borderRadius: 4,
                          border: `1px solid ${alpha("#FFFFFF", 0.08)}`,
                          backgroundColor: alpha("#FFFFFF", 0.02),
                        }}
                      >
                        <Stack direction="row" spacing={1} alignItems="center">
                          <CheckCircleRoundedIcon
                            sx={{
                              fontSize: 18,
                              color: "text.secondary",
                            }}
                          />
                          <Typography
                            variant="body2"
                            sx={{ fontWeight: 600 }}
                          >
                            Hide Completed
                          </Typography>
                          <Switch
                            size="small"
                            checked={hideCompleted}
                            onChange={(e) =>
                              setHideCompleted(e.target.checked)
                            }
                          />
                        </Stack>
                      </Box>
                      <Box
                        sx={{
                          px: 1.25,
                          py: 0.85,
                          borderRadius: 4,
                          border: preferredOnly
                            ? `1px solid ${alpha(
                                theme.palette.success.main,
                                0.45
                              )}`
                            : `1px solid ${alpha("#FFFFFF", 0.08)}`,
                          backgroundColor: preferredOnly
                            ? alpha(theme.palette.success.main, 0.08)
                            : alpha("#FFFFFF", 0.02),
                        }}
                      >
                        <Stack direction="row" spacing={1} alignItems="center">
                          <StarRoundedIcon
                            sx={{
                              fontSize: 18,
                              color: preferredOnly
                                ? "#2CF27A"
                                : "text.secondary",
                            }}
                          />
                          <Typography
                            variant="body2"
                            sx={{ fontWeight: 600 }}
                          >
                            Preferred Customers Only
                          </Typography>
                          <Switch
                            size="small"
                            color="success"
                            checked={preferredOnly}
                            onChange={(e) =>
                              setPreferredOnly(e.target.checked)
                            }
                          />
                        </Stack>
                      </Box>
                    </Stack>
                    <Stack
                      direction={{ xs: "column", sm: "row" }}
                      spacing={1}
                      alignItems={{ xs: "stretch", sm: "center" }}
                    >
                      {preferredTicketCount > 0 ? (
                        <Chip
                          size="small"
                          icon={
                            <StarRoundedIcon
                              sx={{ fontSize: 15 }}
                            />
                          }
                          label={`${preferredTicketCount} preferred`}
                          sx={{
                            borderRadius: 1.5,
                            fontWeight: 800,
                            color: "#E8FFF1",
                            backgroundColor: "rgba(0,200,95,0.12)",
                            border: "1px solid rgba(0,255,120,0.38)",
                            "& .MuiChip-icon": {
                              color: "#39FF88",
                            },
                          }}
                        />
                      ) : null}
                      <Chip
                        size="small"
                        label={`Showing ${filteredTickets.length} of ${tickets.length}`}
                        variant="outlined"
                        sx={{
                          borderRadius: 1.5,
                          fontWeight: 700,
                        }}
                      />
                      <Button
                        type="button"
                        onClick={clearFilters}
                        variant="outlined"
                        sx={{
                          borderRadius: 2,
                          minHeight: 36,
                        }}
                      >
                        Clear Filters
                      </Button>
                    </Stack>
                  </Stack>
                </Stack>
              </Box>
            </SectionSurface> : null}
              <Stack direction={{ xs: "column", sm: "row" }} alignItems={{ xs: "stretch", sm: "center" }} justifyContent="space-between" spacing={1.5}>
                <Box>
                  <Typography variant="subtitle1" sx={{ fontWeight: 800 }}>
                    {viewMode === "map" ? "Pending service locations" : "Service ticket list"}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {viewMode === "map"
                      ? `${mappedTickets.length} open tickets available. Use the map filters below.`
                      : "Switch to Map to group calls by service location."}
                  </Typography>
                </Box>
                <ToggleButtonGroup size="small" exclusive value={viewMode} onChange={(_event, value) => { if (value) changeViewMode(value); }} aria-label="Service ticket view" sx={{ alignSelf: { xs: "flex-start", sm: "auto" } }}>
                  <ToggleButton value="list" aria-label="List view" sx={{ px: 2, gap: 1 }}><ViewListRoundedIcon fontSize="small" />List</ToggleButton>
                  <ToggleButton value="map" aria-label="Map view" sx={{ px: 2, gap: 1 }}><MapRoundedIcon fontSize="small" />Map</ToggleButton>
                </ToggleButtonGroup>
              </Stack>
            {error ? (
              <Alert
                severity="error"
                variant="outlined"
                icon={<ErrorOutlineRoundedIcon />}
                action={<Button color="inherit" onClick={()=>setRetry(n=>n+1)}>Try Again</Button>}
              >
                {error}
              </Alert>
            ) : null}
            {loading ? (
              <SectionSurface>
                <Box sx={{ p: 3 }}>
                  <Stack
                    direction="row"
                    spacing={1.25}
                    alignItems="center"
                  >
                    <CircularProgress size={20} thickness={5} />
                    <Typography
                      variant="body2"
                      color="text.secondary"
                    >
                      Loading service tickets...
                    </Typography>
                  </Stack>
                </Box>
              </SectionSurface>
            ) : null}
              {!loading && !error && viewMode === "map" ? (
                <ServiceTicketMap tickets={mappedTickets} />
              ) : null}
            {!loading && !error && viewMode === "list" && filteredTickets.length === 0 ? (
              <SectionSurface>
                <Box sx={{ p: 3 }}>
                  <Typography
                    variant="body2"
                    color="text.secondary"
                  >
                    No matching service tickets found.
                  </Typography>
                </Box>
              </SectionSurface>
            ) : null}
            {!loading && !error && viewMode === "list" && filteredTickets.length > 0 && canManageDispatch ? (
              <TableContainer
                component={Card}
                variant="outlined"
                sx={{ display: { xs: "none", lg: "block" }, width: "100%", minWidth: 0, overflow: "visible", borderRadius: 1 }}
              >
                <Table
                  size="small"
                  aria-label="Service ticket dispatch queue"
                  sx={{ width: "100%", tableLayout: "fixed", "& .MuiTableCell-root": { px: { lg: 1, xl: 1.2 }, py: 1.2, verticalAlign: "middle", overflowWrap: "anywhere" } }}
                >
                  <TableHead>
                    <TableRow sx={{ bgcolor: "background.paper" }}>
                      {[
                        { label: "Priority", width: "13%" },
                        { label: "Ticket / customer", width: "20%" },
                        { label: "Service request / location", width: "27%" },
                        { label: "Est.", width: "7%" },
                        { label: "Waiting / open", width: "12%" },
                        { label: "Contacts", width: "8%" },
                        { label: "Status / crew", width: "13%" },
                      ].map(h => (
                        <TableCell key={h.label} sx={{ width: h.width, fontWeight: 800, lineHeight: 1.35, position: "static", bgcolor: "background.paper" }}>
                          {h.label}
                        </TableCell>
                      ))}
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {filteredTickets.map(t => {
                      const info = priorityInfo(t.priority), age = getTicketAgeInfo(t), trip = tripByTicketId.get(t.id), count = contactCount(t.customerFollowUpCount);
                      const ticketLabel = t.ticketCode || (t.ticketNumber ? `#${t.ticketNumber}` : "");
                      return (
                        <TableRow key={t.id} hover selected={selectedId === t.id} sx={{ cursor: "pointer" }} onClick={() => setSelectedId(t.id)}>
                          <TableCell>
                            <Chip size="small" label={info.label} sx={{ color: info.color, bgcolor: alpha(info.color, .12), fontWeight: 800, maxWidth: "100%", height: "auto", minHeight: 24, "& .MuiChip-label": { whiteSpace: "normal", overflowWrap: "anywhere", px: .75, py: .25 } }} />
                          </TableCell>
                          <TableCell>
                            <Button
                              size="small"
                              aria-label={`Preview service ticket for ${t.customerDisplayName || "customer"}: ${t.issueSummary || "Service ticket"}`}
                              onClick={e => { e.stopPropagation(); setSelectedId(t.id); }}
                              sx={{ p: 0, minWidth: 0, maxWidth: "100%", textTransform: "none", justifyContent: "flex-start", textAlign: "left", color: "text.primary", fontWeight: 700, fontSize: "0.875rem", lineHeight: 1.4, overflowWrap: "anywhere", "&:hover": { bgcolor: "transparent", color: "primary.light" }, "&.Mui-focusVisible": { outline: `2px solid ${theme.palette.primary.main}`, outlineOffset: 2 } }}
                            >
                              {t.preferredCustomer && <StarRoundedIcon sx={{ fontSize: 14, color: "success.light", flexShrink: 0, mr: .5 }} />}
                              <Box component="span" sx={{ minWidth: 0, overflowWrap: "anywhere" }}>{t.customerDisplayName || "—"}</Box>
                            </Button>
                            {ticketLabel && <Typography variant="caption" display="block" color="text.secondary" sx={{ mt: .25 }}>{ticketLabel}</Typography>}
                          </TableCell>
                          <TableCell>
                            <Typography variant="body2" fontWeight={700} sx={{ overflowWrap: "anywhere" }}>{t.issueSummary || "Service ticket"}</Typography>
                            <Typography variant="caption" display="block" color="text.secondary">{t.serviceAddressLine1}{t.serviceCity ? `, ${t.serviceCity}` : ""}</Typography>
                          </TableCell>
                          <TableCell>{formatEstimatedDurationHours(t.estimatedDurationMinutes)}</TableCell>
                          <TableCell><Typography variant="body2" sx={{ color: isAging(t) ? "warning.light" : "text.secondary" }}>{age?.label || "—"}</Typography></TableCell>
                          <TableCell><Typography variant="body2" color={count >= 3 ? "warning.light" : "text.secondary"}>{count || "—"}{count >= 3 ? " · Review" : ""}</Typography></TableCell>
                          <TableCell>
                            <Chip size="small" label={getStatusLabel(t.status)} sx={{ ...statusTone(t.status).sx, maxWidth: "100%", height: "auto", minHeight: 24, "& .MuiChip-label": { whiteSpace: "normal", overflowWrap: "anywhere", px: .75, py: .25 } }} />
                            <Typography variant="caption" display="block" color="text.secondary" sx={{ mt: .25 }}>{trip ? `${trip.date} · ${trip.crewNames.join(", ") || "Unassigned"}` : t.assignedTechnicianName || "Unassigned"}</Typography>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </TableContainer>
            ) : null}
            {!loading && !error && viewMode === "list" && filteredTickets.length > 0 ? (
              <Box
                sx={{
                  display: canManageDispatch ? {xs:"grid",lg:"none"} : "grid",
                  gridTemplateColumns: {
                    xs: "minmax(0, 1fr)",
                    md: "repeat(2, minmax(0, 1fr))",
                    xl: "repeat(3, minmax(0, 1fr))",
                  },
                  gap: 1.5,
                  minWidth: 0,
                }}
              >
                {filteredTickets.map((ticket) => {
                  const assigned = isAssigned(ticket);
                  const tone = statusTone(ticket.status);
                  const ageInfo = getTicketAgeInfo(ticket);
                  const preferred = Boolean(ticket.preferredCustomer);
                  const agingOverridesPreferred =
                    ageInfo?.tone === "critical" ||
                    ageInfo?.tone === "warning";
                  const cardBorder = agingOverridesPreferred
                    ? ageInfo?.cardSx.border
                    : preferred
                      ? "1.5px solid rgba(0,255,120,0.58)"
                      : ageInfo?.cardSx.border ||
                        `1px solid ${alpha("#FFFFFF", 0.08)}`;
                  const cardBackground = agingOverridesPreferred
                    ? ageInfo?.cardSx.backgroundColor
                    : preferred
                      ? `linear-gradient(
                          145deg,
                          rgba(0,110,50,0.22) 0%,
                          rgba(0,180,85,0.09) 52%,
                          ${theme.palette.background.paper} 100%
                        )`
                      : ageInfo?.cardSx.backgroundColor ||
                        "background.paper";
                  return (
                    <Card
                      key={ticket.id}
                      elevation={0}
                      sx={{
                        height: "100%",
                        minWidth: 0,
                        borderRadius: 1,
                        overflow: "hidden",
                        position: "relative",
                        border: cardBorder,
                        background: cardBackground,
                        boxShadow:
                          preferred && !agingOverridesPreferred
                            ? "0 0 20px rgba(0,255,120,0.08)"
                            : "none",
                        transition:
                          "border-color 160ms ease, background-color 160ms ease, box-shadow 160ms ease, transform 160ms ease",
                        "&:hover": {
                          transform: "translateY(-1px)",
                          boxShadow:
                            ageInfo?.tone === "critical"
                              ? "0 0 0 1px rgba(255,42,54,0.18)"
                              : ageInfo?.tone === "warning"
                                ? "0 0 0 1px rgba(245,158,11,0.18)"
                                : preferred
                                  ? "0 0 0 1px rgba(0,255,120,0.26), 0 0 24px rgba(0,255,120,0.10)"
                                  : "0 0 0 1px rgba(255,255,255,0.06)",
                        },
                        ...(preferred
                          ? {
                              "&::before": {
                                content: '""',
                                position: "absolute",
                                top: 0,
                                left: 0,
                                width: 4,
                                height: "100%",
                                backgroundColor: "#18E86E",
                                zIndex: 2,
                              },
                            }
                          : {}),
                      }}
                    >
                      <CardActionArea
                        component={Link}
                        href={`/service-tickets/${ticket.id}`}
                        sx={{
                          height: "100%",
                          display: "block",
                        }}
                      >
                        <CardContent
                          sx={{
                            p: { xs: 2, md: 2.25 },
                            pl: preferred
                              ? { xs: 2.25, md: 2.5 }
                              : undefined,
                            height: "100%",
                            display: "flex",
                            flexDirection: "column",
                            "&:last-child": {
                              pb: { xs: 2, md: 2.25 },
                            },
                          }}
                        >
                          <Stack spacing={1.5} sx={{ height: "100%", minWidth: 0 }}>
                            {/* Keep identity and badges on separate rows: three chips
                                must never compete with the customer or issue title. */}
                            <Stack spacing={1.25} sx={{ minWidth: 0 }}>
                              <Stack
                                direction="row"
                                spacing={1.25}
                                alignItems="flex-start"
                                sx={{
                                  minWidth: 0,
                                  flex: 1,
                                }}
                              >
                                <Box
                                  sx={{
                                    width: 42,
                                    height: 42,
                                    borderRadius: 3,
                                    display: "grid",
                                    placeItems: "center",
                                    flexShrink: 0,
                                    backgroundColor: preferred
                                      ? "rgba(0,180,85,0.18)"
                                      : alpha(
                                          theme.palette.primary.main,
                                          0.12
                                        ),
                                    color: preferred
                                      ? "#2CF27A"
                                      : theme.palette.primary.light,
                                  }}
                                >
                                  {preferred ? (
                                    <StarRoundedIcon
                                      sx={{ fontSize: 22 }}
                                    />
                                  ) : (
                                    <BuildCircleRoundedIcon
                                      sx={{ fontSize: 22 }}
                                    />
                                  )}
                                </Box>
                                <Box sx={{ minWidth: 0, flex: 1 }}>
                                  <Typography
                                    variant="subtitle1"
                                    sx={{
                                      fontWeight: 800,
                                      lineHeight: 1.2,
                                      letterSpacing: "-0.01em",
                                      overflowWrap: "anywhere",
                                      whiteSpace: "normal",
                                    }}
                                  >
                                    {ticket.issueSummary || "Service Ticket"}
                                  </Typography>
                                  <Typography
                                    variant="body2"
                                    sx={{
                                      mt: 0.45,
                                      color: "text.secondary",
                                      overflowWrap: "anywhere",
                                      whiteSpace: "normal",
                                    }}
                                  >
                                    {ticket.customerDisplayName || "—"}
                                  </Typography>
                                </Box>
                              </Stack>
                              <Stack
                                direction="row"
                                spacing={0.75}
                                flexWrap="wrap"
                                useFlexGap
                                justifyContent="flex-start"
                                alignItems="center"
                                sx={{
                                  minWidth: 0,
                                  width: "100%",
                                  "& .MuiChip-root": { maxWidth: "100%", height: "auto", minHeight: 24 },
                                  "& .MuiChip-label": { whiteSpace: "normal", overflowWrap: "anywhere", py: 0.25 },
                                }}
                              >
                                {(canManageDispatch || !!ticket.priority) && (
                                  <Chip size="small" label={priorityInfo(ticket.priority).label}
                                    sx={{ borderRadius: 1.5, fontWeight: 800, color: priorityInfo(ticket.priority).color,
                                      bgcolor: alpha(priorityInfo(ticket.priority).color, 0.12) }} />
                                )}
                                {ageInfo ? (
                                  <Chip
                                    size="small"
                                    icon={
                                      <AccessTimeRoundedIcon
                                        sx={{ fontSize: 15 }}
                                      />
                                    }
                                    label={ageInfo.label}
                                    sx={{
                                      borderRadius: 1.5,
                                      fontWeight: 800,
                                      "& .MuiChip-icon": {
                                        color: "inherit",
                                      },
                                      ...ageInfo.chipSx,
                                    }}
                                  />
                                ) : null}
                                <Chip
                                  size="small"
                                  label={tone.label}
                                  sx={{
                                    borderRadius: 1.5,
                                    fontWeight: 700,
                                    ...tone.sx,
                                  }}
                                />
                              </Stack>
                            </Stack>
                            <Divider />
                            <Stack spacing={1.1}>
                              <Stack
                                direction="row"
                                spacing={0.75}
                                alignItems="center"
                              >
                                <PlaceRoundedIcon
                                  sx={{
                                    fontSize: 16,
                                    color: "text.secondary",
                                    flexShrink: 0,
                                  }}
                                />
                                <Typography
                                  variant="body2"
                                  sx={{
                                    color: "text.secondary",
                                    minWidth: 0,
                                    overflowWrap: "anywhere",
                                    whiteSpace: "normal",
                                  }}
                                >
                                  {ticket.serviceAddressLine1 || "—"}
                                </Typography>
                              </Stack>
                              <Typography
                                variant="body2"
                                sx={{
                                  pl: 3,
                                  color: "text.secondary",
                                  minWidth: 0,
                                  overflowWrap: "anywhere",
                                  whiteSpace: "normal",
                                }}
                              >
                                {ticket.serviceCity || "—"},{" "}
                                {ticket.serviceState || "—"}{" "}
                                {ticket.servicePostalCode || ""}
                              </Typography>
                              <Stack
                                direction="row"
                                spacing={0.75}
                                alignItems="center"
                              >
                                <ScheduleRoundedIcon
                                  sx={{
                                    fontSize: 16,
                                    color: "text.secondary",
                                    flexShrink: 0,
                                  }}
                                />
                                <Typography
                                  variant="body2"
                                  color="text.secondary"
                                >
                                  {getScheduleText(ticket)}
                                </Typography>
                              </Stack>
                              <Stack
                                direction="row"
                                spacing={0.75}
                                alignItems="center"
                              >
                                <BuildCircleRoundedIcon
                                  sx={{
                                    fontSize: 16,
                                    color: "text.secondary",
                                    flexShrink: 0,
                                  }}
                                />
                                <Typography
                                  variant="body2"
                                  color="text.secondary"
                                >
                                  Estimated Duration:{" "}
                                  <Typography
                                    component="span"
                                    variant="body2"
                                    sx={{
                                      color: "text.primary",
                                      fontWeight: 700,
                                    }}
                                  >
                                    {formatEstimatedDurationHours(
                                      ticket.estimatedDurationMinutes
                                    )}
                                  </Typography>
                                </Typography>
                              </Stack>
                              <Stack
                                direction="row"
                                spacing={0.75}
                                alignItems="center"
                              >
                                <AssignmentIndRoundedIcon
                                  sx={{
                                    fontSize: 16,
                                    color: "text.secondary",
                                    flexShrink: 0,
                                  }}
                                />
                                <Typography
                                  variant="body2"
                                  color="text.secondary"
                                  sx={{
                                    minWidth: 0,
                                    overflowWrap: "anywhere",
                                    whiteSpace: "normal",
                                  }}
                                >
                                  Assigned To:{" "}
                                  <Typography
                                    component="span"
                                    variant="body2"
                                    sx={{
                                      color: "text.primary",
                                      fontWeight: 700,
                                    }}
                                  >
                                    {ticket.assignedTechnicianName ||
                                      (assigned ? "Assigned" : "—")}
                                  </Typography>
                                </Typography>
                              </Stack>
                            </Stack>
                            <Box sx={{ flex: 1 }} />
                            <Divider />
                            <Stack
                              direction="row"
                              spacing={0.75}
                              alignItems="center"
                              sx={{
                                color: preferred
                                  ? "#70F7A4"
                                  : "primary.light",
                                pt: 0.25,
                              }}
                            >
                              <Typography
                                variant="caption"
                                sx={{
                                  fontWeight: 700,
                                  letterSpacing: "0.02em",
                                }}
                              >
                                Open ticket
                              </Typography>
                              <ArrowForwardRoundedIcon
                                sx={{ fontSize: 14 }}
                              />
                            </Stack>
                          </Stack>
                        </CardContent>
                      </CardActionArea>
                    </Card>
                  );
                })}
              </Box>
            ) : null}
          </Stack>
        </Box>
        {canManageDispatch && <Drawer anchor="right" open={!!selectedTicket} onClose={()=>setSelectedId(null)} PaperProps={{sx:{width:{xs:"100%",sm:480},maxWidth:"100vw",p:2,overflowY:"auto",pb:12}}}>
          {selectedTicket&&<Stack spacing={2}>
            <Stack direction="row" justifyContent="space-between" alignItems="center"><Typography variant="h6" fontWeight={800}>{selectedTicket.ticketCode||(selectedTicket.ticketNumber?`#${selectedTicket.ticketNumber}`:"Service ticket")}</Typography><IconButton aria-label="Close ticket preview" onClick={()=>setSelectedId(null)}><CloseRoundedIcon/></IconButton></Stack>
            <Typography variant="h6" fontWeight={800}>{selectedTicket.issueSummary||"Service ticket"}</Typography>
            <Stack direction="row" alignItems="center" spacing={.5}>
              {selectedTicket.preferredCustomer && <StarRoundedIcon sx={{ color: "success.light", fontSize: 17, flexShrink: 0 }} />}
              {selectedTicket.customerId ? (
                <Typography component={Link} href={`/customers/${encodeURIComponent(selectedTicket.customerId)}`} fontWeight={700} sx={{ color: "primary.light", textDecoration: "none", overflowWrap: "anywhere", display: "inline-flex", alignItems: "center", gap: .5, "&:hover": { textDecoration: "underline" } }}>
                  <Box component="span">{selectedTicket.customerDisplayName || "Customer"}</Box>
                  <ArrowForwardRoundedIcon sx={{ fontSize: 14, flexShrink: 0 }} />
                </Typography>
              ) : <Typography fontWeight={700}>{selectedTicket.customerDisplayName || "Customer"}</Typography>}
            </Stack>
            {selectedMapUrl ? (
              <Typography component="a" href={selectedMapUrl} target="_blank" rel="noopener noreferrer" variant="body2" title="Open service address in Google Maps (new tab)" sx={{ display: "flex", alignItems: "flex-start", gap: .75, color: "primary.light", textDecoration: "none", "&:hover": { textDecoration: "underline" } }}>
                <PlaceRoundedIcon sx={{ fontSize: 17, flexShrink: 0 }} />
                <Box component="span" sx={{ minWidth: 0, overflowWrap: "anywhere" }}>{selectedAddress}</Box>
                <OpenInNewRoundedIcon sx={{ fontSize: 14, flexShrink: 0, mt: .25 }} />
              </Typography>
            ) : <Typography variant="body2" color="text.secondary">{selectedAddress || "No service address recorded."}</Typography>}
            {selectedTicket.phonePrimary&&<Typography variant="body2"><Box component="a" href={`tel:${selectedTicket.phonePrimary.replace(/[^+0-9]/g,"")}`} sx={{color:"primary.light"}}>{selectedTicket.phonePrimary}</Box></Typography>}
            {selectedMapUrl && <RegionalLocationPreview key={selectedAddress} address={selectedAddress} href={selectedMapUrl}/>}
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap><Chip size="small" label={getStatusLabel(selectedTicket.status)} sx={statusTone(selectedTicket.status).sx}/><Chip size="small" label={getTicketAgeInfo(selectedTicket)?.label||"Age unavailable"}/><Chip size="small" label={formatEstimatedDurationHours(selectedTicket.estimatedDurationMinutes)}/></Stack>
            <Card variant="outlined" sx={{borderRadius:2}}>
              <CardContent sx={{p:2,"&:last-child":{pb:2}}}>
                <Stack spacing={1.5}>
                  <Stack direction="row" alignItems="center" spacing={1}>
                    <BuildCircleRoundedIcon color="primary" fontSize="small"/>
                    <Typography fontWeight={800}>Service ticket details</Typography>
                  </Stack>
                  <Box>
                    <Typography variant="caption" color="text.secondary" fontWeight={700}>Issue details</Typography>
                    <Typography variant="body2" sx={{mt:.5,whiteSpace:"pre-wrap",overflowWrap:"anywhere",lineHeight:1.65}}>{selectedTicket.issueDetails?.trim()||"No additional issue details recorded."}</Typography>
                  </Box>
                  <Divider/>
                  <Box>
                    <Typography variant="caption" color="text.secondary" fontWeight={700}>Internal notes</Typography>
                    <Typography variant="body2" sx={{mt:.5,whiteSpace:"pre-wrap",overflowWrap:"anywhere",lineHeight:1.65}}>{selectedTicket.internalNotes?.trim()||"No internal notes recorded."}</Typography>
                  </Box>
                  <Divider/>
                  <Box sx={{display:"grid",gridTemplateColumns:"minmax(0,1fr) minmax(0,1fr)",gap:1.5}}>
                    <Box>
                      <Typography variant="caption" color="text.secondary" fontWeight={700}>Estimated duration</Typography>
                      <Typography variant="body2" fontWeight={600}>{formatEstimatedDurationHours(selectedTicket.estimatedDurationMinutes)}</Typography>
                    </Box>
                    <Box>
                      <Typography variant="caption" color="text.secondary" fontWeight={700}>Assigned crew</Typography>
                      <Typography variant="body2" sx={{overflowWrap:"anywhere"}}>{tripByTicketId.get(selectedTicket.id)?.crewNames.join(", ")||selectedTicket.assignedTechnicianName||"Unassigned"}</Typography>
                    </Box>
                    <Box sx={{gridColumn:"1 / -1"}}>
                      <Typography variant="caption" color="text.secondary" fontWeight={700}>Schedule</Typography>
                      <Typography variant="body2">{(() => {
                        const trip=tripByTicketId.get(selectedTicket.id);
                        if(trip) return trip.timeWindow==="all_day"?`${trip.date} · All day`:trip.timeWindow==="am"?`${trip.date} · AM`:trip.timeWindow==="pm"?`${trip.date} · PM`:formatDateTimeRange12h(trip.date,trip.startTime,trip.endTime);
                        return getScheduleText(selectedTicket);
                      })()}</Typography>
                    </Box>
                  </Box>
                </Stack>
              </CardContent>
            </Card>
            <Stack direction="row" spacing={1}><Button component={Link} href={`/service-tickets/${encodeURIComponent(selectedTicket.id)}`} variant="contained" fullWidth>Open full ticket</Button>{operationalTicket(selectedTicket)&&<Button component={Link} href={`/service-tickets/${encodeURIComponent(selectedTicket.id)}/schedule`} variant="outlined" fullWidth>Schedule trip</Button>}</Stack>
            <TicketDispatchPanel key={selectedTicket.id} ticketId={selectedTicket.id}/>
          </Stack>}
        </Drawer>}
      </AppShell>
    </ProtectedPage>
  );
}
