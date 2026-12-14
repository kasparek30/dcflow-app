// app/service-tickets/[ticketId]/page.tsx
"use client";

import { resolveDailyHelpers, sameHelperSlots } from "../../../src/lib/resolve-daily-crew";
import { fetchDailyCrewOverrides, useDailyCrewOverrides } from "../../../src/lib/use-daily-crew-overrides";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CardHeader,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  FormControlLabel,
  Radio,
  RadioGroup,
  IconButton,
  InputLabel,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Paper,
  Select,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { alpha, useTheme } from "@mui/material/styles";
import useMediaQuery from "@mui/material/useMediaQuery";
import AddHomeRoundedIcon from "@mui/icons-material/AddHomeRounded";
import ArrowBackRoundedIcon from "@mui/icons-material/ArrowBackRounded";
import AssignmentTurnedInRoundedIcon from "@mui/icons-material/AssignmentTurnedInRounded";
import BuildRoundedIcon from "@mui/icons-material/BuildRounded";
import ContentCopyRoundedIcon from "@mui/icons-material/ContentCopyRounded";
import DeleteOutlineRoundedIcon from "@mui/icons-material/DeleteOutlineRounded";
import EditRoundedIcon from "@mui/icons-material/EditRounded";
import NoteAltOutlinedIcon from "@mui/icons-material/NoteAltOutlined";
import PauseRoundedIcon from "@mui/icons-material/PauseRounded";
import PlayArrowRoundedIcon from "@mui/icons-material/PlayArrowRounded";
import ReceiptLongRoundedIcon from "@mui/icons-material/ReceiptLongRounded";
import ShoppingCartRoundedIcon from "@mui/icons-material/ShoppingCartRounded";
import ScheduleRoundedIcon from "@mui/icons-material/ScheduleRounded";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import AddPhotoAlternateRoundedIcon from "@mui/icons-material/AddPhotoAlternateRounded";
import AttachFileRoundedIcon from "@mui/icons-material/AttachFileRounded";
import ImageRoundedIcon from "@mui/icons-material/ImageRounded";
import MovieRoundedIcon from "@mui/icons-material/MovieRounded";
import GroupAddRoundedIcon from "@mui/icons-material/GroupAddRounded";
import PersonRemoveRoundedIcon from "@mui/icons-material/PersonRemoveRounded";
import RefreshRoundedIcon from "@mui/icons-material/RefreshRounded";
import AppShell from "../../../components/AppShell";
import ProtectedPage from "../../../components/ProtectedPage";
import AddressAutocompleteField from "../../../components/AddressAutocompleteField";
import { useAuthContext } from "../../../src/context/auth-context";
import { auth, db } from "../../../src/lib/firebase";
import { getPayrollWeekBounds } from "../../../src/lib/payroll";
import { CALLBACK_DECISIONS, type CallbackDecision, type CallbackView, type CallbackCase } from "../../../src/lib/tps-callbacks";
import { calculateAllocation, parseShare, type AllocationView, type AllocationShares, type AllocationTotal } from "../../../src/lib/tps-invoice-allocation";
import {
  addWorkerToActiveTrip,
  applyWorkerParticipationAdjustment,
  completeAllWorkerTimers,
  getWorkerTimer,
  getWorkerTimerMinutesAt,
  getTripActiveMinutesAt,
  getWorkerTimerStatus,
  sumWorkerPausedMinutes,
  pauseWorkerOnTrip,
  pauseAllWorkersOnTrip,
  resumeWorkerOnTrip,
  resumeAllWorkersOnTrip,
  removeWorkerFromActiveTrip,
  switchWorkerToTrip,
  type TripParticipationRole,
  type CrewChangeHistoryEntry,
  type WorkerTimersByUid,
} from "../../../src/lib/worker-trip-timers";
import PictureAsPdfRoundedIcon from "@mui/icons-material/PictureAsPdfRounded";
import OpenInNewRoundedIcon from "@mui/icons-material/OpenInNewRounded";
import CloudDownloadRoundedIcon from "@mui/icons-material/CloudDownloadRounded";
import { getDownloadURL, getStorage, ref, uploadBytes } from "firebase/storage";
import {
  type CompanyHolidayLite,
  type CrewMemberSelection,
  type PtoRequestLite,
  type TripDocLite,
  getHolidayNamesForDate,
  normalizeCompanyHoliday,
  windowToTimes as availabilityWindowToTimes,
} from "../../../src/lib/trip-availability";
import {
  canCancelTrip,
  canEditTripSchedule,
  canFinishTrip,
  canPauseTrip,
  canResumeTrip,
  canStartTrip,
  formatLifecycleTripStatus,
  hasInProgressTrips,
  hasOpenTrips,
  isTicketTerminal,
  normalizeTripStatus,
} from "../../../src/lib/service-ticket-lifecycle";
import type { AppUser } from "../../../src/types/app-user";
import { generatePurchaseOrderForTrip } from "../../../src/lib/purchase-orders";
import type {
  ServiceTicket,
  ServiceTicketStatus,
} from "../../../src/types/service-ticket";
import { priorityInfo, normalizePriority } from "../../../src/lib/service-ticket-priority";
import useRememberedExpansion from "../../../src/lib/use-remembered-expansion";
import ExpandMoreRoundedIcon from "@mui/icons-material/ExpandMoreRounded";
import ExpandLessRoundedIcon from "@mui/icons-material/ExpandLessRounded";
import HistoryRoundedIcon from "@mui/icons-material/HistoryRounded";
import TicketDispatchPanel from "../../../components/service-tickets/TicketDispatchPanel";
import ServiceTicketLocationCard from "../../../components/service-tickets/ServiceTicketLocationCard";
import TicketPerformanceCard from "../../../components/service-tickets/TicketPerformanceCard";

type Props = {
  params: Promise<{ ticketId: string }>;
};

type TicketStatus = ServiceTicketStatus;

type TripTimeWindow = "am" | "pm" | "all_day" | "custom";

type FieldWorkerRole = "manager" | "technician" | "helper" | "apprentice";

type TripCrew = {
  primaryTechUid?: string | null;
  primaryTechName?: string | null;
  primaryTechRole?: FieldWorkerRole | null;
  helperUid?: string | null;
  helperName?: string | null;
  helperRole?: FieldWorkerRole | null;
  secondaryTechUid?: string | null;
  secondaryTechName?: string | null;
  secondaryTechRole?: FieldWorkerRole | null;
  secondaryHelperUid?: string | null;
  secondaryHelperName?: string | null;
  secondaryHelperRole?: FieldWorkerRole | null;
};

type PauseBlock = {
  startAt: string;
  endAt: string | null;
};

type TripMaterial = {
  id?: string;
  name: string;
  qty: number;
  unit?: string;
  notes?: string;
  imported?: boolean;
  source?: "manual" | "supplier_invoice";
  poCode?: string;
  supplierName?: string | null;
  supplierInvoiceNumber?: string | null;
  supplierInvoiceId?: string;
  supplierLineKey?: string;
  supplierSku?: string | null;
  unitCost?: number | null;
  lineTotal?: number | null;
  reviewStatus?: "pending" | "edited" | "approved";
  importedAt?: string;
  qtyUsed?: number;
  purchasedQty?: number;
};

type DispatchOverrideInfo = {
  enabled: boolean;
  reason: string | null;
  createdAt: string;
  createdByUid: string | null;
  createdByName: string | null;
  conflictTypes: string[];
  conflictTripIds: string[];
};

type TripDoc = {
  id: string;
  active: boolean;
  type: "service" | "project";
  status: string;
  date: string;
  timeWindow: TripTimeWindow | string;
  startTime: string;
  endTime: string;
  crew?: TripCrew | null;
  crewConfirmed?: TripCrew | null;
  dispatchOverride?: DispatchOverrideInfo | null;
  link?: {
    serviceTicketId?: string | null;
    projectId?: string | null;
    projectStageKey?: string | null;
  };
  notes?: string | null;
  cancelReason?: string | null;
  timerState?: string | null;
  actualStartAt?: string | null;
  actualEndAt?: string | null;
  startedByUid?: string | null;
  endedByUid?: string | null;
  pauseBlocks?: PauseBlock[];
  workerTimers?: WorkerTimersByUid | null;
  crewChangeHistory?: CrewChangeHistoryEntry[] | null;
  actualMinutes?: number | null;
  billableHours?: number | null;
  // Confirmed service closeout time drives timesheets; keep raw timer for audit.
  closeoutHours?: number | null;
  timerElapsedMinutes?: number | null;
  submittedHoursAuthoritative?: boolean | null;
  hoursSource?: string | null;
  hoursAdjusted?: boolean | null;
  crewHoursByUid?: Record<string, number> | null;
  workNotes?: string | null;
  resolutionNotes?: string | null;
  followUpNotes?: string | null;
  materials?: TripMaterial[] | null;
  // Technician-entered text is independent of supplier OCR materials.
  manualMaterialsNotes?: string | null;
  noMaterialsUsed?: boolean | null;
  importedMaterialUsage?: Record<string, number> | null;
  poMaterialsReviewedAtCloseout?: boolean;
  additionalMaterialsDeclaration?: "yes" | "none" | null;
  outcome?: "resolved" | "follow_up" | string | null;
  readyToBillAt?: string | null;
  createdAt?: string;
  createdByUid?: string | null;
  createdByName?: string | null;
  createdByRole?: string | null;
  updatedAt?: string;
  updatedByUid?: string | null;
};

type BillingPacket = {
  status:
    | "not_ready"
    | "ready_to_bill"
    | "creating_invoice"
    | "invoice_failed"
    | "invoiced";
  readyToBillAt: string | null;
  readyToBillTripId: string | null;
  resolutionNotes: string | null;
  workNotes: string | null;
  labor: {
    totalHours: number;
    byCrew: Array<{
      uid: string;
      name: string;
      role: "technician";
      hours: number;
    }>;
  };
  materials: TripMaterial[];
  materialsSummary?: string | null;
  materialsAmount?: number | null;
  photos: Array<{ url: string; caption?: string }>;
  invoiceSource?: "manual" | "qbo" | null;
  qboInvoiceId?: string | null;
  qboDocNumber?: string | null;
  qboInvoiceUrl?: string | null;
  qboSyncedAt?: string | null;
  qboInvoiceStatus?: string | null;
  invoiceError?: string | null;
  updatedAt: string;
};

type FollowUpClosure = {
  status: "closed_without_return_visit";
  reasonCode: string;
  reasonLabel: string;
  note: string;
  sourceTripId: string | null;
  closedAt: string;
  closedByUid: string | null;
  closedByName: string | null;
  closedByRole: string | null;
};

type ManualCloseout = {
  method: "existing_qbo_invoice" | "no_charge";
  reason: string | null;
  originalTicketId: string | null;
  attribution: string | null;
};

type ManualInvoicePreview = {
  invoice: {
    docNumber: string; customerName: string | null; date: string | null; currency: string | null;
    laborHours: number | null; laborRevenue: number | null; materialRevenue: number | null;
    otherRevenue: number | null; discountAmount: number | null; tax: number | null;
    total: number | null; revenueExcludingTax: number | null; needsClassificationReview: boolean;
  };
  linkedTicketCount: number;
  previewKey: string;
  ticketVersion: string;
};
const MANUAL_NO_CHARGE_REASONS: Record<string, string> = {
  callback: "Callback", warranty: "Warranty", courtesy: "Courtesy", internal_error: "Internal error", other: "Other",
};
function manualInvoiceMoney(value: number | null, currency?: string | null) {
  if (value === null) return "Not supplied";
  const code = /^[A-Z]{3}$/.test(currency || "") ? currency! : "USD";
  return value.toLocaleString("en-US", { style: "currency", currency: code });
}

type TicketWithBilling = ServiceTicket & {
  manualCloseout?: ManualCloseout | null;
  serviceAddressId?: string | null;
  requestedByUid?: string | null;
  requestedByName?: string | null;
  requestedByRole?: string | null;
  createdByUid?: string | null;
  createdByName?: string | null;
  createdByRole?: string | null;
  updatedByUid?: string | null;
  updatedByName?: string | null;
  updatedByRole?: string | null;
  billing?: BillingPacket | null;
  followUpClosure?: FollowUpClosure | null;
};

type PurchaseOrderAttachment = {
  id: string;
  filename: string;
  contentType?: string;
  size?: number;
  storagePath?: string;
  downloadUrl?: string;
  uploadedAt?: string;
};

type PurchaseOrderLite = {
  id: string;
  poCode: string;
  poIndex?: number;
  poSuffix?: string;
  status: "open" | "matched" | "cancelled" | "closed" | string;
  serviceTicketId: string;
  tripId: string;
  requestedByUid?: string | null;
  requestedByName?: string | null;
  createdAt?: string;
  updatedAt?: string;
  vendorName?: string | null;
  matchedInvoiceId?: string | null;
  matchedAttachmentIds?: string[];
  invoiceEmailMessageId?: string | null;
  invoiceEmailSubject?: string | null;
  invoiceEmailFrom?: string | null;
  invoiceEmailMatchedAt?: string | null;
  invoiceAttachmentCount?: number;
  invoicePdfAttachmentCount?: number;
  matchedAttachments?: PurchaseOrderAttachment[];
};

type TechnicianOption = {
  preferredTechnicianId?: string | null;
  uid: string;
  displayName: string;
  active: boolean;
  role: AppUser["role"];
};

type EmployeeProfileOption = {
  id: string;
  userUid?: string | null;
  displayName?: string;
  employmentStatus?: string;
  laborRole?: string;
  defaultPairedTechUid?: string | null;
};

type CustomerServiceAddressOption = {
  id: string;
  label?: string;
  addressLine1: string;
  addressLine2?: string | null;
  city: string;
  state: string;
  postalCode: string;
  notes?: string | null;
  active?: boolean;
  isPrimary?: boolean;
  source?: string | null;
  createdAt?: string;
  updatedAt?: string;
};

type GoogleAddressSelectionLike = {
  placeId?: string;
  formattedAddress: string;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  state: string;
  postalCode: string;
  source?: string;
};

type FinishMode = "none" | "follow_up" | "resolved";

type ExistingTimeEntry = {
  hours?: number;
  hoursLocked?: boolean;
  createdAt?: string;
  createdByUid?: string | null;
};

type DispatchConflictSummary = {
  hardMessages: string[];
  softMessages: string[];
  softTripIds: string[];
  softConflictTypes: string[];
};

type ServiceTicketActivityEntry = {
  id: string;
  type?: string;
  title?: string;
  description?: string | null;
  details?: string[];
  createdAt?: string;
  createdByUid?: string | null;
  createdByName?: string | null;
  createdByRole?: string | null;
};

type ServiceTicketAttachmentPhase =
  "customer_sent" | "before_visit" | "during_visit" | "after_visit";

type ServiceTicketAttachmentFileType = "image" | "video" | "pdf" | "other";

type ServiceTicketAttachment = {
  id: string;
  fileName: string;
  originalFileName?: string | null;
  fileType: ServiceTicketAttachmentFileType;
  contentType?: string | null;
  size?: number | null;
  storagePath?: string | null;
  downloadUrl?: string | null;
  note?: string | null;
  phase: ServiceTicketAttachmentPhase;
  tripId?: string | null;
  active?: boolean;
  uploadedAt?: string;
  uploadedByUid?: string | null;
  uploadedByName?: string | null;
  uploadedByRole?: string | null;
  deletedAt?: string | null;
  deletedByUid?: string | null;
};

type SeparateServiceRequestChoice = "no" | "yes";

type CrewTimeAdjustmentDraft = {
  startLocal: string;
  endLocal: string;
};

type MobileCompletionResult = {
  mode: "resolved" | "follow_up";
  originalTicketId: string;
  newTicketId?: string | null;
  newTicketSummary?: string | null;
};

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
    throw new Error("Enter a valid crew time.");
  }
  return date.toISOString();
}

function formatCrewTimestamp(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "—";
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function normalizeDateLike(value: any): string | null {
  if (!value) return null;

  if (typeof value === "string") return value;

  if (value instanceof Date) {
    const time = value.getTime();
    return Number.isFinite(time) ? value.toISOString() : null;
  }

  if (typeof value === "number") {
    const date = new Date(value);
    const time = date.getTime();
    return Number.isFinite(time) ? date.toISOString() : null;
  }

  if (typeof value?.toDate === "function") {
    try {
      const date = value.toDate();
      const time = date?.getTime?.();
      return Number.isFinite(time) ? date.toISOString() : null;
    } catch {
      return null;
    }
  }

  const seconds = Number(value?.seconds);
  const nanoseconds = Number(value?.nanoseconds || 0);
  if (Number.isFinite(seconds)) {
    const date = new Date(seconds * 1000 + Math.floor(nanoseconds / 1000000));
    const time = date.getTime();
    return Number.isFinite(time) ? date.toISOString() : null;
  }

  return null;
}

function normalizeBillingPacket(value: any): BillingPacket | null {
  if (!value || typeof value !== "object") return null;

  return {
    ...value,
    readyToBillAt: normalizeDateLike(value.readyToBillAt),
    qboSyncedAt: normalizeDateLike(value.qboSyncedAt),
    updatedAt: normalizeDateLike(value.updatedAt) || nowIso(),
  } as BillingPacket;
}

const FOLLOW_UP_CLOSURE_REASONS = [
  {
    code: "customer_declined",
    label: "Customer declined additional service",
  },
  {
    code: "other_contractor",
    label: "Customer had another contractor complete work",
  },
  {
    code: "issue_no_longer_requires_service",
    label: "Customer reports issue no longer requires service",
  },
  {
    code: "unable_to_proceed",
    label: "Unable to proceed / customer unresponsive",
  },
  {
    code: "other",
    label: "Other",
  },
] as const;

function normalizeFollowUpClosure(value: any): FollowUpClosure | null {
  if (!value || typeof value !== "object") return null;
  if (String(value.status || "").trim() !== "closed_without_return_visit")
    return null;

  return {
    status: "closed_without_return_visit",
    reasonCode: String(value.reasonCode || "other"),
    reasonLabel: String(value.reasonLabel || "Other"),
    note: String(value.note || ""),
    sourceTripId: value.sourceTripId ? String(value.sourceTripId) : null,
    closedAt: normalizeDateLike(value.closedAt) || nowIso(),
    closedByUid: value.closedByUid ? String(value.closedByUid) : null,
    closedByName: value.closedByName ? String(value.closedByName) : null,
    closedByRole: value.closedByRole ? String(value.closedByRole) : null,
  };
}

function isoTodayLocal() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatActivityDate(value?: string) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;

  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function hhmmLocal(d: Date) {
  return `${String(d.getHours()).padStart(2, "0")}:${String(
    d.getMinutes(),
  ).padStart(2, "0")}`;
}

function addMinutes(date: Date, mins: number) {
  const d = new Date(date);
  d.setMinutes(d.getMinutes() + mins);
  return d;
}

function roundToHalf(hours: number) {
  return Math.ceil(hours * 2) / 2;
}

function normalizeRole(role?: string | null) {
  return String(role || "")
    .trim()
    .toLowerCase();
}

function safeStr(x: unknown) {
  return String(x ?? "").trim();
}

function getAttachmentFileType(
  contentType?: string | null,
  fileName?: string | null,
): ServiceTicketAttachmentFileType {
  const type = String(contentType || "").toLowerCase();
  const name = String(fileName || "").toLowerCase();

  if (type.startsWith("image/")) return "image";
  if (type.startsWith("video/")) return "video";
  if (type === "application/pdf" || name.endsWith(".pdf")) return "pdf";
  return "other";
}

function formatAttachmentPhase(value?: string | null) {
  switch (
    String(value || "")
      .trim()
      .toLowerCase()
  ) {
    case "customer_sent":
      return "Customer Sent";
    case "before_visit":
      return "Before Visit";
    case "during_visit":
      return "During Visit";
    case "after_visit":
      return "After Visit";
    default:
      return "Attachment";
  }
}

function formatBytes(value?: number | null) {
  const bytes = Number(value || 0);
  if (!Number.isFinite(bytes) || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function sanitizeStorageFileName(fileName: string) {
  const clean = String(fileName || "attachment")
    .replace(/[^a-zA-Z0-9._ -]/g, "_")
    .replace(/\s+/g, " ")
    .trim();

  return clean.slice(0, 120) || "attachment";
}

function createId() {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }

  return `id_${Math.random().toString(36).slice(2, 11)}`;
}

function buildInlineAddress(
  line1?: string | null,
  line2?: string | null,
  city?: string | null,
  state?: string | null,
  postal?: string | null,
) {
  return [line1, line2, city, state, postal]
    .map((x) => safeStr(x))
    .filter(Boolean)
    .join(", ");
}

function stripUndefined<T>(obj: T): T {
  if (obj === null || obj === undefined) return obj;
  if (Array.isArray(obj))
    return obj.map((x) => stripUndefined(x)) as unknown as T;
  if (typeof obj === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      if (v === undefined) continue;
      out[k] = stripUndefined(v);
    }
    return out as unknown as T;
  }
  return obj;
}

function formatTicketStatus(value?: string) {
  switch (String(value || "").toLowerCase()) {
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
      return value || "—";
  }
}

function formatBillingPacketStatus(value?: string) {
  switch (String(value || "").toLowerCase()) {
    case "not_ready":
      return "Not Ready";
    case "ready_to_bill":
      return "Ready to Bill";
    case "creating_invoice":
      return "Creating Invoice";
    case "invoice_failed":
      return "Invoice Failed";
    case "invoiced":
      return "Invoiced";
    default:
      return value || "—";
  }
}

function formatPurchaseOrderStatus(value?: string) {
  switch (String(value || "open").toLowerCase()) {
    case "matched":
      return "Matched";
    case "closed":
      return "Closed";
    case "cancelled":
      return "Cancelled";
    case "open":
    default:
      return "Open";
  }
}

function getPurchaseOrderTone(
  value?: string,
): "default" | "success" | "warning" | "error" | "info" {
  const v = String(value || "open").toLowerCase();
  if (v === "matched" || v === "closed") return "success";
  if (v === "cancelled") return "error";
  return "warning";
}

function formatPurchaseOrderDate(value?: string) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;

  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function canGeneratePoForTripDetail(trip?: TripDoc | null) {
  if (!trip) return false;
  if (String(trip.type || "").toLowerCase() !== "service") return false;

  const status = String(trip.status || "")
    .toLowerCase()
    .trim();
  return (
    status !== "complete" && status !== "completed" && status !== "cancelled"
  );
}

function getBillingTone(
  value?: string,
): "default" | "success" | "warning" | "error" | "info" {
  const v = String(value || "").toLowerCase();
  if (v === "invoiced") return "success";
  if (v === "ready_to_bill") return "warning";
  if (v === "creating_invoice") return "info";
  if (v === "invoice_failed") return "error";
  return "default";
}

function formatSingleMaterialLine(material?: TripMaterial | null) {
  const name = String(material?.name || "").trim();
  if (!name) return "";

  const qty = Number(material?.qty ?? 0);
  const unit = String(material?.unit || "").trim();
  const notes = String(material?.notes || "").trim();

  let line = name;

  if ((Number.isFinite(qty) && qty > 1) || unit) {
    const qtyPrefix = Number.isFinite(qty) && qty > 0 ? `${qty} of ` : "";
    line = `${qtyPrefix}${name}${unit ? ` (${unit})` : ""}`;
  }

  if (notes) {
    line = `${line} — ${notes}`;
  }

  return line;
}

function getImportedMaterialChips(materials?: TripMaterial[] | null) {
  const items = Array.isArray(materials) ? materials : [];

  return items.filter(
    (material) => material?.imported || material?.source === "supplier_invoice",
  );
}

function supplierUsageKey(m: TripMaterial, index: number): string {
  return String(m.supplierLineKey || m.id || [m.supplierInvoiceId || m.supplierInvoiceNumber || "", m.poCode || "", m.supplierSku || "", m.name, index].join("|"));
}
function getUsageMap(materials: TripMaterial[], changes: Record<string, number | string>, saved: Record<string, number>): Record<string, number> {
  const result: Record<string, number> = {};
  getImportedMaterialChips(materials).forEach((m, i) => {
    const key = supplierUsageKey(m, i);
    const value = Object.prototype.hasOwnProperty.call(changes, key) ? changes[key]
      : Object.prototype.hasOwnProperty.call(saved, key) ? saved[key] : m.qtyUsed ?? m.qty;
    const num = value === "" ? NaN : Number(value);
    if (!Number.isFinite(num) || num < 0 || num > Number(m.qty))
      throw new Error(`Quantity Used for "${m.name}" must be between 0 and ${m.qty}.`);
    result[key] = num;
  });
  return result;
}
function supplierReviewSignature(
  materials: TripMaterial[],
  draft: Record<string, number | string>,
  saved: Record<string, number> = {},
): string {
  return JSON.stringify(getImportedMaterialChips(materials).map((material, index) => {
    const key = supplierUsageKey(material, index);
    const quantity = Object.prototype.hasOwnProperty.call(draft, key)
      ? draft[key]
      : Object.prototype.hasOwnProperty.call(saved, key)
        ? saved[key] : material.qtyUsed ?? material.qty;
    return [key, material.name, material.qty, quantity];
  }));
}

function tagMaterialUsage(materials: TripMaterial[], usage: Record<string, number>): TripMaterial[] {
  let i = 0;
  return materials.map(m => {
    if (!m.imported && m.source !== "supplier_invoice") return m;
    const key = supplierUsageKey(m, i++);
    return { ...m, qtyUsed: usage[key] ?? m.qtyUsed ?? m.qty };
  });
}
function getUsedMaterialsForBilling(trip: TripDoc): TripMaterial[] {
  let i = 0;
  return (trip.materials || []).flatMap(m => {
    if (!m.imported && m.source !== "supplier_invoice") return m.qty > 0 ? [m] : [];
    const key = supplierUsageKey(m, i++);
    const used = Number(trip.importedMaterialUsage?.[key] ?? m.qtyUsed ?? m.qty);
    return Number.isFinite(used) && used > 0
      ? [{ ...m, purchasedQty: m.qty, qty: used, qtyUsed: used }] : [];
  });
}
function buildMaterialsSummaryFromLines(materials?: TripMaterial[] | null) {
  const items = Array.isArray(materials) ? materials : [];
  return items
    .map((m) => formatSingleMaterialLine(m))
    .filter(Boolean)
    .join(", ");
}

function materialLinesToText(materials?: TripMaterial[] | null) {
  const items = Array.isArray(materials) ? materials : [];
  return items
    .map((m) => formatSingleMaterialLine(m))
    .filter(Boolean)
    .join("\n");
}

// Only display manual lines in an editable technician field. Supplier OCR
// material items must never be editable text that could replace technician notes.
function manualMaterialsToText(materials?: TripMaterial[] | null) {
  const items = Array.isArray(materials) ? materials : [];
  return materialLinesToText(
    items.filter((material) =>
      !material?.imported && material?.source !== "supplier_invoice",
    ),
  );
}

function parseMaterialsText(
  value?: string,
  existingMaterials?: TripMaterial[] | null,
) {
  const existingImported = getImportedMaterialChips(existingMaterials);
  const manualMaterials = String(value || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => ({
      name: line,
      qty: 1,
      source: "manual" as const,
    } satisfies TripMaterial));

  // A tech can legitimately report the same item as a supplier invoice.
  // Preserve BOTH sources rather than dropping matching descriptions.
  return [...existingImported, ...manualMaterials];
}

function getHelperPayrollSummary(
  trip: Pick<TripDoc, "crew" | "crewConfirmed">,
) {
  const assignedHelpers = [
    String(trip.crew?.helperName || "").trim(),
    String(trip.crew?.secondaryHelperName || "").trim(),
  ].filter(Boolean);

  const confirmedHelpers = [
    String(trip.crewConfirmed?.helperName || "").trim(),
    String(trip.crewConfirmed?.secondaryHelperName || "").trim(),
  ].filter(Boolean);

  if (assignedHelpers.length === 0) {
    return "No helper assigned";
  }

  if (confirmedHelpers.length === 0) {
    return "No";
  }

  return `Yes — ${confirmedHelpers.join(", ")}`;
}

function mergeTripMaterials(trips: TripDoc[]) {
  return trips.flatMap(getUsedMaterialsForBilling).filter(item => String(item?.name || "").trim());
}

function nearestHalfHoursFromMinutes(actualMinutes: number) {
  const mins = Math.max(0, Math.round(Number(actualMinutes || 0)));
  return Math.floor((mins + 14) / 30) / 2;
}

function getDefaultServicePayrollHours(actualMinutes: number) {
  // Service payroll has a half-hour minimum, independent of customer billing.
  const mins = Math.max(0, Math.round(Number(actualMinutes || 0)));
  // Employee service trip midpoints round UP.
  return Math.max(0.5, Math.floor((mins + 15) / 30) / 2);
}

function getPartialServicePayrollHours(actualMinutes: number) {
  // A non-participant with zero net minutes does not earn the minimum.
  return actualMinutes > 0 ? getDefaultServicePayrollHours(actualMinutes) : 0;
}

function getDefaultBillableHours(actualMinutes: number) {
  // Billable time rounds to the nearest half-hour, with exact 15-minute
  // midpoints rounding DOWN: 5h00–5h15 => 5.0, 5h16–5h45 => 5.5.
  // The existing one-hour minimum for service calls is preserved.
  return Math.max(1, nearestHalfHoursFromMinutes(actualMinutes));
}

function getStoredOrComputedBillableHours(
  trip: Pick<TripDoc, "billableHours" | "actualMinutes">,
) {
  const stored = Number(trip.billableHours);
  if (Number.isFinite(stored) && stored > 0) {
    return roundToHalf(stored);
  }
  return getDefaultBillableHours(Number(trip.actualMinutes || 0));
}

function buildBillingPacketFromResolvedTrips(args: {
  trips: TripDoc[];
  fallbackUpdatedAt: string;
}) {
  const completedTrips = args.trips.filter(
    (trip) => normalizeTripStatus(trip.status) === "complete",
  );

  const resolvedTrips = completedTrips.filter(
    (trip) =>
      String(trip.outcome || "")
        .trim()
        .toLowerCase() === "resolved",
  );

  if (completedTrips.length === 0 || resolvedTrips.length === 0) {
    return null;
  }

  const totalHours = completedTrips.reduce(
    (sum, trip) => sum + getStoredOrComputedBillableHours(trip),
    0,
  );

  const materials = mergeTripMaterials(completedTrips);
  const materialsSummary = buildMaterialsSummaryFromLines(materials) || null;

  const uniqueResolutionNotes = Array.from(
    new Set(
      resolvedTrips
        .map((trip) => String(trip.resolutionNotes || "").trim())
        .filter(Boolean),
    ),
  );

  const uniqueWorkNotes = Array.from(
    new Set(
      completedTrips
        .map((trip) => String(trip.workNotes || "").trim())
        .filter(Boolean),
    ),
  );

  const latestResolvedTrip = [...resolvedTrips].sort((a, b) => {
    const timeDiff = getTripSortTime(b) - getTripSortTime(a);
    if (timeDiff !== 0) return timeDiff;

    const dateDiff = String(b.date || "").localeCompare(String(a.date || ""));
    if (dateDiff !== 0) return dateDiff;

    return String(b.id || "").localeCompare(String(a.id || ""));
  })[0];

  return {
    status: "ready_to_bill" as const,
    readyToBillAt:
      latestResolvedTrip?.readyToBillAt ||
      latestResolvedTrip?.updatedAt ||
      args.fallbackUpdatedAt,
    readyToBillTripId: latestResolvedTrip?.id || null,
    resolutionNotes: uniqueResolutionNotes.join("\n\n") || null,
    workNotes: uniqueWorkNotes.join("\n\n") || null,
    labor: {
      totalHours: roundToHalf(totalHours),
      byCrew: [],
    },
    materials,
    materialsSummary,
    materialsAmount: null,
    photos: [],
    invoiceSource: null,
    qboInvoiceId: null,
    qboDocNumber: null,
    qboInvoiceUrl: null,
    qboSyncedAt: null,
    qboInvoiceStatus: null,
    invoiceError: null,
    updatedAt: args.fallbackUpdatedAt,
  };
}

function buildBillingPacketFromClosedFollowUp(args: {
  trips: TripDoc[];
  fallbackUpdatedAt: string;
  reasonLabel: string;
  closureNote: string;
}) {
  const completedTrips = args.trips.filter(
    (trip) => normalizeTripStatus(trip.status) === "complete",
  );

  const latestCompletedTrip = getLatestCompletedTripForLifecycle(args.trips);
  const latestOutcome = String(latestCompletedTrip?.outcome || "")
    .trim()
    .toLowerCase();

  if (
    completedTrips.length === 0 ||
    !latestCompletedTrip ||
    latestOutcome !== "follow_up"
  ) {
    return null;
  }

  const totalHours = completedTrips.reduce(
    (sum, trip) => sum + getStoredOrComputedBillableHours(trip),
    0,
  );

  const materials = mergeTripMaterials(completedTrips);
  const materialsSummary = buildMaterialsSummaryFromLines(materials) || null;

  const uniqueWorkNotes = Array.from(
    new Set(
      completedTrips
        .map((trip) => String(trip.workNotes || "").trim())
        .filter(Boolean),
    ),
  );

  return {
    status: "ready_to_bill" as const,
    readyToBillAt: args.fallbackUpdatedAt,
    readyToBillTripId: latestCompletedTrip.id,
    resolutionNotes: [
      `Follow-up closed without return visit — ${args.reasonLabel}.`,
      args.closureNote.trim(),
    ]
      .filter(Boolean)
      .join("\n\n"),
    workNotes: uniqueWorkNotes.join("\n\n") || null,
    labor: {
      totalHours: roundToHalf(totalHours),
      byCrew: [],
    },
    materials,
    materialsSummary,
    materialsAmount: null,
    photos: [],
    invoiceSource: null,
    qboInvoiceId: null,
    qboDocNumber: null,
    qboInvoiceUrl: null,
    qboSyncedAt: null,
    qboInvoiceStatus: null,
    invoiceError: null,
    updatedAt: args.fallbackUpdatedAt,
  };
}

// Protect office-entered billing notes and older material lines whenever a
// billing packet is rebuilt. Supplier imports must add information, not erase
// the technician or office's previously recorded materials.
function preserveBillingMaterialsOnRebuild(
  proposed: BillingPacket,
  existing?: BillingPacket | null,
  excludedSupplierKeys: Set<string> = new Set(),
): BillingPacket {
  if (!existing) return proposed;
  const previous = Array.isArray(existing.materials) ? existing.materials : [];
  const current = Array.isArray(proposed.materials) ? proposed.materials : [];
  const identity = (item: TripMaterial) =>
    item.supplierLineKey
      ? `supplier:${item.supplierLineKey}`
      : JSON.stringify([
          item.source || "manual", item.id || "", item.name || "",
          Number(item.qty || 0), item.unit || "", item.notes || "",
        ]);
  const counts = new Map<string, number>();
  for (const item of current) counts.set(identity(item), (counts.get(identity(item)) || 0) + 1);
  const kept = [...current];
  for (const oldItem of previous) {
    if (oldItem.supplierLineKey && excludedSupplierKeys.has(String(oldItem.supplierLineKey))) continue;
    const key = identity(oldItem);
    const available = counts.get(key) || 0;
    if (available > 0) counts.set(key, available - 1);
    else if (String(oldItem.name || "").trim()) kept.push(oldItem);
  }

  const priorSummary = String(existing.materialsSummary || "").trim();
  const generatedPriorSummary = buildMaterialsSummaryFromLines(previous);
  let summary = buildMaterialsSummaryFromLines(kept) || null;
  if (priorSummary && priorSummary !== generatedPriorSummary) {
    const oldCounts = new Map<string, number>();
    for (const item of previous) oldCounts.set(identity(item), (oldCounts.get(identity(item)) || 0) + 1);
    const additions: string[] = [];
    for (const item of kept) {
      const key = identity(item);
      const remaining = oldCounts.get(key) || 0;
      if (remaining > 0) {
        oldCounts.set(key, remaining - 1);
        continue;
      }
      const line = formatSingleMaterialLine(item);
      if (line && !priorSummary.includes(line)) additions.push(line);
    }
    summary = [priorSummary, ...additions].join(", ") || null;
  }
  return {
    ...existing,
    ...proposed,
    materials: kept,
    materialsSummary: summary,
    materialsAmount: existing.materialsAmount ?? proposed.materialsAmount,
    photos: Array.isArray(existing.photos) ? existing.photos : proposed.photos,
    invoiceSource: existing.invoiceSource ?? proposed.invoiceSource,
    qboInvoiceId: existing.qboInvoiceId ?? proposed.qboInvoiceId,
    qboDocNumber: existing.qboDocNumber ?? proposed.qboDocNumber,
    qboInvoiceUrl: existing.qboInvoiceUrl ?? proposed.qboInvoiceUrl,
    qboSyncedAt: existing.qboSyncedAt ?? proposed.qboSyncedAt,
    qboInvoiceStatus: existing.qboInvoiceStatus ?? proposed.qboInvoiceStatus,
  };
}

function validateTripMaterialsCapture(args: {
  materials: TripMaterial[];
  noMaterialsUsed: boolean;
}) {
  const cleaned = (args.materials || [])
    .map((m) =>
      stripUndefined({
        ...m,
        name: String(m.name || "").trim(),
        qty: Number(m.qty),
        unit: String(m.unit || "").trim() || undefined,
        notes: String(m.notes || "").trim() || undefined,
      }),
    )
    .filter((m) => m.name);

  for (const m of cleaned) {
    if (!Number.isFinite(m.qty) || m.qty <= 0) {
      return {
        ok: false as const,
        message: `Material "${m.name}" must have qty > 0.`,
      };
    }
  }

  const hasUsed = cleaned.some(m => (m.imported || m.source === "supplier_invoice") ? Number(m.qtyUsed ?? m.qty) > 0 : m.qty > 0);
  if (args.noMaterialsUsed && hasUsed) return { ok: false as const, message: 'Set imported Quantity Used to 0 and clear manual materials, or uncheck No materials used.' };
  if (!args.noMaterialsUsed && !hasUsed) {
    return {
      ok: false as const,
      message: "Enter materials used or check No materials used.",
    };
  }

  return { ok: true as const, cleaned };
}

function formatTripWindow(value?: string) {
  if (value === "am") return "AM";
  if (value === "pm") return "PM";
  if (value === "all_day") return "All Day";
  if (value === "custom") return "Custom";
  return value || "—";
}

function windowToTimes(window: TripTimeWindow) {
  if (window === "am") return { start: "08:00", end: "12:00" };
  if (window === "pm") return { start: "13:00", end: "17:00" };
  if (window === "all_day") return { start: "08:00", end: "17:00" };
  return { start: "09:00", end: "10:00" };
}

function minutesBetweenIso(aIso: string, bIso: string) {
  const a = new Date(aIso).getTime();
  const b = new Date(bIso).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.max(0, Math.round((b - a) / 60000));
}

function sumPausedMinutes(blocks?: PauseBlock[], openPauseEndIso?: string) {
  if (!Array.isArray(blocks)) return 0;

  let total = 0;

  for (const block of blocks) {
    if (!block?.startAt) continue;

    const effectiveEnd = block.endAt || openPauseEndIso;
    if (!effectiveEnd) continue;

    total += minutesBetweenIso(block.startAt, effectiveEnd);
  }

  return total;
}

function isUidOnTripCrew(uid: string, crew?: TripCrew | null) {
  if (!uid || !crew) return false;
  return (
    crew.primaryTechUid === uid ||
    crew.helperUid === uid ||
    crew.secondaryTechUid === uid ||
    crew.secondaryHelperUid === uid
  );
}

function crewMembersFromTrip(trip: {
  crewConfirmed?: TripCrew | null;
  crew?: TripCrew | null;
  workerTimers?: WorkerTimersByUid | null;
}) {
  const crew = trip.crewConfirmed || trip.crew || {};
  const out: Array<{
    uid: string;
    name: string;
    role: FieldWorkerRole;
  }> = [];

  if (crew.primaryTechUid) {
    out.push({
      uid: crew.primaryTechUid,
      name: crew.primaryTechName || "Lead Field Worker",
      role: crew.primaryTechRole || "technician",
    });
  }

  if (crew.helperUid) {
    out.push({
      uid: crew.helperUid,
      name: crew.helperName || "Helper",
      role: crew.helperRole || "helper",
    });
  }

  if (crew.secondaryTechUid) {
    out.push({
      uid: crew.secondaryTechUid,
      name: crew.secondaryTechName || "Secondary Tech",
      role: crew.secondaryTechRole || "technician",
    });
  }

  if (crew.secondaryHelperUid) {
    out.push({
      uid: crew.secondaryHelperUid,
      name: crew.secondaryHelperName || "Secondary Helper",
      role: crew.secondaryHelperRole || "helper",
    });
  }

  const byUid = new Map<string, { uid: string; name: string; role: FieldWorkerRole }>();
  for (const member of out) {
    if (member.uid) byUid.set(member.uid, member);
  }

  // A person removed before closeout is no longer in the active crew slots,
  // but their completed worker timer remains the payroll source of truth.
  for (const [uid, timer] of Object.entries(trip.workerTimers || {})) {
    if (!uid || !timer) continue;
    const existing = byUid.get(uid);
    if (!existing && !timer.addedMidTrip && !timer.removedByUid) continue;
    const timerRole: FieldWorkerRole =
      timer.participationRole === "helper" ? "helper" : "technician";
    byUid.set(uid, {
      uid,
      name: String(timer.workerName || existing?.name || uid),
      role: timer.participationRole ? timerRole : existing?.role || timerRole,
    });
  }

  return Array.from(byUid.values());
}

function isOpenTripRecord(tripLike: {
  active?: boolean | null;
  status?: string | null;
}) {
  if (tripLike.active === false) return false;
  const status = normalizeTripStatus(tripLike.status);
  return status === "planned" || status === "in_progress";
}

function isRunningTripRecord(tripLike: {
  active?: boolean | null;
  status?: string | null;
  timerState?: string | null;
}) {
  if (tripLike.active === false) return false;
  const status = normalizeTripStatus(tripLike.status);
  const timerState = String(tripLike.timerState || "")
    .trim()
    .toLowerCase();
  return status === "in_progress" && timerState === "running";
}

function getTripSortTime(
  trip: Pick<
    TripDoc,
    | "actualEndAt"
    | "readyToBillAt"
    | "updatedAt"
    | "date"
    | "endTime"
    | "startTime"
    | "id"
  >,
) {
  const directTime = Date.parse(
    String(trip.actualEndAt || trip.readyToBillAt || trip.updatedAt || ""),
  );

  if (Number.isFinite(directTime)) {
    return directTime;
  }

  const date = String(trip.date || "").trim();
  const time = String(trip.endTime || trip.startTime || "00:00").trim();

  const dateTime = Date.parse(`${date}T${time || "00:00"}:00`);
  if (Number.isFinite(dateTime)) {
    return dateTime;
  }

  return 0;
}

function getLatestCompletedTripForLifecycle(trips: TripDoc[]) {
  const completedTrips = trips.filter(
    (trip) => normalizeTripStatus(trip.status) === "complete",
  );

  return (
    [...completedTrips].sort((a, b) => {
      const timeDiff = getTripSortTime(b) - getTripSortTime(a);
      if (timeDiff !== 0) return timeDiff;

      const dateDiff = String(b.date || "").localeCompare(String(a.date || ""));
      if (dateDiff !== 0) return dateDiff;

      const startDiff = String(b.startTime || "").localeCompare(
        String(a.startTime || ""),
      );
      if (startDiff !== 0) return startDiff;

      return String(b.id || "").localeCompare(String(a.id || ""));
    })[0] || null
  );
}

function getLocalManualTicketStatusError(args: {
  nextStatus: TicketStatus;
  currentStatus: TicketStatus;
  trips: TripDoc[];
}) {
  const nextStatus = String(args.nextStatus || "")
    .trim()
    .toLowerCase();

  if (nextStatus === "invoiced") {
    return "Use the billing packet to mark this ticket invoiced.";
  }

  if (nextStatus === "completed") {
    const openTrips = args.trips
      .filter((trip) => trip.active !== false)
      .filter((trip) => {
        const status = normalizeTripStatus(trip.status);
        return status === "planned" || status === "in_progress";
      });

    if (openTrips.length > 0) {
      return "Completed cannot be set while this ticket still has an open trip.";
    }

    const latestCompletedTrip = getLatestCompletedTripForLifecycle(args.trips);

    if (!latestCompletedTrip) {
      return "Completed cannot be set until this ticket has a completed trip.";
    }

    const latestOutcome = String(
      latestCompletedTrip.outcome ||
        (latestCompletedTrip.readyToBillAt ? "resolved" : ""),
    )
      .trim()
      .toLowerCase();

    if (latestOutcome === "follow_up") {
      return "The latest completed trip requires Follow Up. If the customer no longer needs a return visit, use “Close Follow-Up — Ready to Bill” in the Billing Packet section.";
    }
  }

  return "";
}

function normalizeTripTimerState(trip?: TripDoc | null) {
  const timer = String(trip?.timerState || "")
    .toLowerCase()
    .trim();
  const status = String(trip?.status || "")
    .toLowerCase()
    .trim();

  if (timer === "running" || timer === "paused" || timer === "complete")
    return timer;
  if (status === "in_progress") return "running";
  if (
    status === "complete" ||
    status === "completed" ||
    status === "cancelled"
  ) {
    return "complete";
  }

  return "not_started";
}

function isTripRunning(trip?: TripDoc | null) {
  return normalizeTripTimerState(trip) === "running";
}

function isTripPaused(trip?: TripDoc | null) {
  return normalizeTripTimerState(trip) === "paused";
}

function canCurrentUserQuickStartTrip(args: {
  trip: TripDoc;
  role?: AppUser["role"];
  uid: string;
  canStartTripRole: boolean;
}) {
  const { trip, role, uid, canStartTripRole } = args;

  if (!canStartTripRole || !uid) return false;
  if (isTripRunning(trip) || isTripPaused(trip)) return false;

  const status = String(trip.status || "")
    .toLowerCase()
    .trim();

  if (
    status === "cancelled" ||
    status === "complete" ||
    status === "completed"
  ) {
    return false;
  }

  if (
    role === "admin" ||
    role === "dispatcher" ||
    role === "manager"
  ) {
    return true;
  }

  return isUidOnTripCrew(uid, trip.crewConfirmed || trip.crew || null);
}

function crewUidsFromCrew(crew?: TripCrew | null) {
  return Array.from(
    new Set(
      [
        String(crew?.primaryTechUid || "").trim(),
        String(crew?.helperUid || "").trim(),
        String(crew?.secondaryTechUid || "").trim(),
        String(crew?.secondaryHelperUid || "").trim(),
      ].filter(Boolean),
    ),
  );
}

function dateFallsWithinPto(date: string, request: PtoRequestLite) {
  return (
    date >= String(request.startDate || "") &&
    date <= String(request.endDate || request.startDate || "")
  );
}

function oneMinuteAfterNow() {
  const date = new Date();
  date.setMinutes(date.getMinutes() + 1);
  const result = hhmmLocal(date);
  return result > hhmmLocal(new Date()) ? result : "24:00";
}

function getPtoTimeRange(request: PtoRequestLite) {
  const partialType = String(request.partialDayType || "").toLowerCase();
  const isPartial =
    request.requestDayType === "partial_day" ||
    ["am", "pm", "custom"].includes(partialType) ||
    Boolean(request.partialStartTime && request.partialEndTime) ||
    (typeof request.hoursPerDay === "number" &&
      request.hoursPerDay > 0 && request.hoursPerDay < 8);

  if (!isPartial) return { start: "00:00", end: "24:00" };
  if (partialType === "am") return { start: "08:00", end: "12:00" };
  if (partialType === "pm") return { start: "13:00", end: "17:00" };
  const start = String(request.partialStartTime || "").trim();
  const end = String(request.partialEndTime || "").trim();
  if (/^\d{2}:\d{2}$/.test(start) && /^\d{2}:\d{2}$/.test(end) && start < end) {
    return { start, end };
  }
  // Match the availability library's legacy four-hour morning fallback.
  if (typeof request.hoursPerDay === "number" && request.hoursPerDay > 0 && request.hoursPerDay <= 4) {
    return { start: "08:00", end: "12:00" };
  }
  // Unknown partial-day time: fail closed instead of allowing an unsafe assignment.
  return { start: "00:00", end: "24:00" };
}

function getApprovedPtoForEmployeeOnDate(
  employeeId: string,
  date: string,
  requests: PtoRequestLite[],
  startTime = "00:00",
  endTime = "24:00",
) {
  const uid = String(employeeId || "").trim();
  const targetDate = String(date || "").trim();
  if (!uid || !targetDate) return null;
  return requests.find((request) => {
    if (String(request.employeeId || "").trim() !== uid) return false;
    if (String(request.status || "").trim().toLowerCase() !== "approved") return false;
    if (!dateFallsWithinPto(targetDate, request)) return false;
    const pto = getPtoTimeRange(request);
    return rangesOverlap(startTime, endTime, pto.start, pto.end);
  }) || null;
}

function getPtoUnavailableMessage(name: string, request: PtoRequestLite) {
  const cleanName = String(name || "Employee").trim();
  const start = String(request.startDate || "").trim();
  const end = String(request.endDate || request.startDate || "").trim();
  const time = getPtoTimeRange(request);
  const timeLabel = time.start === "00:00" && time.end === "24:00"
    ? "all day" : `${formatTime12h(time.start)}–${formatTime12h(time.end)}`;
  return `${cleanName} has approved PTO ${start === end ? `on ${start}` : `from ${start} to ${end}`} (${timeLabel}).`;
}

function getCrewPtoStartBlockMessage(args: {
  crew: TripCrew | null;
  date: string;
  ptoRequests: PtoRequestLite[];
}) {
  const crew = args.crew || {};
  const members = [
    { uid: crew.primaryTechUid, name: crew.primaryTechName || "Lead Tech" },
    { uid: crew.helperUid, name: crew.helperName || "Helper" },
    { uid: crew.secondaryTechUid, name: crew.secondaryTechName || "Secondary Tech" },
    { uid: crew.secondaryHelperUid, name: crew.secondaryHelperName || "Secondary Helper" },
  ];
  // Starting/resuming now only conflicts with PTO that covers this moment.
  const now = hhmmLocal(new Date());
  const instantEnd = new Date();
  instantEnd.setMinutes(instantEnd.getMinutes() + 1);
  const end = hhmmLocal(instantEnd);
  for (const member of members) {
    const uid = String(member.uid || "").trim();
    if (!uid) continue;
    const pto = getApprovedPtoForEmployeeOnDate(uid, isoTodayLocal(), args.ptoRequests, now, end > now ? end : "24:00");
    if (pto) return `${getPtoUnavailableMessage(String(member.name), pto)} Update the crew before starting this trip.`;
  }
  return "";
}

function tripHasCrewUidGeneric(trip: any, uid: string) {
  if (!uid) return false;
  return (
    String(trip?.crew?.primaryTechUid || "").trim() === uid ||
    String(trip?.crew?.helperUid || "").trim() === uid ||
    String(trip?.crew?.secondaryTechUid || "").trim() === uid ||
    String(trip?.crew?.secondaryHelperUid || "").trim() === uid
  );
}

function isPlannedTripLikeStatus(status?: string | null) {
  return (
    String(status || "")
      .trim()
      .toLowerCase() === "planned"
  );
}

function isInProgressTripLikeStatus(status?: string | null) {
  return (
    String(status || "")
      .trim()
      .toLowerCase() === "in_progress"
  );
}

function getTripRangeLite(trip: any) {
  const timeWindow = String(trip?.timeWindow || "")
    .toLowerCase()
    .trim();
  if (timeWindow === "am") return { start: "08:00", end: "12:00" };
  if (timeWindow === "pm") return { start: "13:00", end: "17:00" };
  if (timeWindow === "all_day") return { start: "08:00", end: "17:00" };
  return {
    start: String(trip?.startTime || ""),
    end: String(trip?.endTime || ""),
  };
}

function rangesOverlap(
  aStart: string,
  aEnd: string,
  bStart: string,
  bEnd: string,
) {
  if (!aStart || !aEnd || !bStart || !bEnd) return false;
  return aStart < bEnd && bStart < aEnd;
}

function formatTime12h(hhmm?: string) {
  if (!hhmm || !/^\d{2}:\d{2}$/.test(hhmm)) return "—";
  const [hhRaw, mmRaw] = hhmm.split(":").map((x) => Number(x));
  let hh = hhRaw;
  const ampm = hh >= 12 ? "PM" : "AM";
  hh = hh % 12;
  if (hh === 0) hh = 12;
  if (mmRaw === 0) return `${hh}${ampm}`;
  return `${hh}:${String(mmRaw).padStart(2, "0")}${ampm}`;
}

function formatTripDateLabel(value?: string) {
  const clean = safeStr(value);
  if (!clean) return "No date";

  const parsed = new Date(`${clean}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return clean;

  const today = isoTodayLocal();

  const tomorrowDate = new Date();
  tomorrowDate.setDate(tomorrowDate.getDate() + 1);
  const tomorrow = `${tomorrowDate.getFullYear()}-${String(
    tomorrowDate.getMonth() + 1,
  ).padStart(2, "0")}-${String(tomorrowDate.getDate()).padStart(2, "0")}`;

  const displayDate = parsed.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });

  if (clean === today) return `Today · ${displayDate}`;
  if (clean === tomorrow) return `Tomorrow · ${displayDate}`;

  return displayDate;
}

function formatTripTimeDisplay(hhmm?: string) {
  if (!hhmm || !/^\d{2}:\d{2}$/.test(hhmm)) return "—";

  const [hhRaw, mmRaw] = hhmm.split(":").map((x) => Number(x));
  if (!Number.isFinite(hhRaw) || !Number.isFinite(mmRaw)) return "—";

  if (hhRaw === 12 && mmRaw === 0) return "12N";

  const ampm = hhRaw >= 12 ? "PM" : "AM";
  let hh = hhRaw % 12;
  if (hh === 0) hh = 12;

  if (mmRaw === 0) return `${hh}${ampm}`;
  return `${hh}:${String(mmRaw).padStart(2, "0")}${ampm}`;
}

function formatTripTimeRange(start?: string, end?: string) {
  const startLabel = formatTripTimeDisplay(start);
  const endLabel = formatTripTimeDisplay(end);

  if (startLabel === "—" && endLabel === "—") return "No time set";
  return `${startLabel} – ${endLabel}`;
}

function formatTimerStateLabel(value?: string | null) {
  switch (
    String(value || "")
      .trim()
      .toLowerCase()
  ) {
    case "running":
      return "Running";
    case "paused":
      return "Paused";
    case "complete":
      return "Complete";
    case "not_started":
      return "Not Started";
    default:
      return value ? String(value) : "Not Started";
  }
}

function formatMinutesDuration(value?: number | null) {
  const total = Math.max(0, Math.round(Number(value || 0)));

  if (total < 60) return `${total} min`;

  const hours = Math.floor(total / 60);
  const minutes = total % 60;

  if (minutes === 0) return `${hours}h`;
  return `${hours}h ${minutes}m`;
}

function collectDispatchOverrideConflicts(args: {
  members: CrewMemberSelection[];
  date: string;
  timeWindow: TripTimeWindow;
  startTime: string;
  endTime: string;
  dayTrips: TripDocLite[];
  ptoRequests: PtoRequestLite[];
  holidayNames: string[];
  holidayOverrideEnabled: boolean;
  excludeTripId?: string | null;
}) {
  const hard = new Set<string>();
  const soft = new Set<string>();
  const softTripIds = new Set<string>();
  const softConflictTypes = new Set<string>();

  const selectedRange =
    args.timeWindow === "custom"
      ? {
          start: String(args.startTime || ""),
          end: String(args.endTime || ""),
        }
      : availabilityWindowToTimes(args.timeWindow);

  if (args.holidayNames.length > 0 && !args.holidayOverrideEnabled) {
    hard.add(
      `Selected day is a company holiday (${args.holidayNames.join(", ")}).`,
    );
  }

  for (const member of args.members) {
    const approvedPto = getApprovedPtoForEmployeeOnDate(
      member.uid, args.date, args.ptoRequests, selectedRange.start, selectedRange.end,
    );
    if (approvedPto) hard.add(getPtoUnavailableMessage(member.name, approvedPto));

    for (const trip of args.dayTrips || []) {
      if (!trip || trip.active === false) continue;
      if (
        args.excludeTripId &&
        String((trip as any).id || "") === args.excludeTripId
      )
        continue;
      if (!tripHasCrewUidGeneric(trip, member.uid)) continue;

      const status = String((trip as any).status || "")
        .trim()
        .toLowerCase();
      if (status !== "planned" && status !== "in_progress") continue;

      const tripRange = getTripRangeLite(trip);
      if (
        !rangesOverlap(
          selectedRange.start,
          selectedRange.end,
          tripRange.start,
          tripRange.end,
        )
      ) {
        continue;
      }

      const detail = `${formatTime12h(tripRange.start)}–${formatTime12h(tripRange.end)}`;

      if (isInProgressTripLikeStatus((trip as any).status)) {
        soft.add(
          `${member.name} is currently on an in-progress trip (${detail}). Dispatch Override can schedule this as the next planned trip; it will not start until the current trip is completed or paused.`,
        );
        softTripIds.add(String((trip as any).id || ""));
        softConflictTypes.add("in_progress_overlap");
      } else if (isPlannedTripLikeStatus((trip as any).status)) {
        soft.add(
          `${member.name} already has a scheduled trip (${detail}). Dispatch Override can be used if needed.`,
        );
        softTripIds.add(String((trip as any).id || ""));
        softConflictTypes.add("scheduled_overlap");
      }
    }
  }

  return {
    hardMessages: Array.from(hard),
    softMessages: Array.from(soft),
    softTripIds: Array.from(softTripIds).filter(Boolean),
    softConflictTypes: Array.from(softConflictTypes),
  } satisfies DispatchConflictSummary;
}

function getOptionAvailabilityLabel(args: {
  baseLabel: string;
  uid: string;
  name: string;
  role: FieldWorkerRole;
  date: string;
  timeWindow: TripTimeWindow;
  startTime: string;
  endTime: string;
  holidayNames: string[];
  holidayOverrideEnabled: boolean;
  ptoRequests: PtoRequestLite[];
  dayTrips: TripDocLite[];
  excludeTripId?: string | null;
}) {
  const selectedRange =
    args.timeWindow === "custom"
      ? {
          start: String(args.startTime || ""),
          end: String(args.endTime || ""),
        }
      : availabilityWindowToTimes(args.timeWindow);

  if (args.holidayNames.length > 0 && !args.holidayOverrideEnabled) {
    return {
      label: `${args.baseLabel} — Holiday`,
      disabled: true,
    };
  }

  const approvedPto = getApprovedPtoForEmployeeOnDate(
    args.uid, args.date, args.ptoRequests, selectedRange.start, selectedRange.end,
  );
  if (approvedPto) {
    return { label: `${args.baseLabel} — PTO (${getPtoTimeRange(approvedPto).start}–${getPtoTimeRange(approvedPto).end})`, disabled: true };
  }

  for (const trip of args.dayTrips || []) {
    if (!trip || trip.active === false) continue;
    if (
      args.excludeTripId &&
      String((trip as any).id || "") === args.excludeTripId
    )
      continue;
    if (!tripHasCrewUidGeneric(trip, args.uid)) continue;

    const status = String((trip as any).status || "")
      .trim()
      .toLowerCase();
    if (status !== "planned" && status !== "in_progress") continue;

    const tripRange = getTripRangeLite(trip);
    if (
      !rangesOverlap(
        selectedRange.start,
        selectedRange.end,
        tripRange.start,
        tripRange.end,
      )
    ) {
      continue;
    }

    if (status === "in_progress") {
      return {
        label: `${args.baseLabel} — In Progress (override allowed)`,
        disabled: false,
      };
    }

    return {
      label: `${args.baseLabel} — Scheduled overlap (override allowed)`,
      disabled: false,
    };
  }

  return {
    label: args.baseLabel,
    disabled: false,
  };
}

async function findOpenTripsForTicketId(
  serviceTicketId: string,
  excludeTripId?: string,
) {
  if (!serviceTicketId) return [];

  const queriesToRun = [
    query(
      collection(db, "trips"),
      where("link.serviceTicketId", "==", serviceTicketId),
    ),
    query(
      collection(db, "trips"),
      where("serviceTicketId", "==", serviceTicketId),
    ),
  ];

  const snaps = await Promise.all(
    queriesToRun.map(async (qTrips) => {
      try {
        return await getDocs(qTrips);
      } catch {
        return null;
      }
    }),
  );

  const byId = new Map<
    string,
    {
      id: string;
      date: string;
      startTime: string;
      endTime: string;
      status: string;
      timerState: string;
    }
  >();

  for (const snap of snaps) {
    if (!snap) continue;

    for (const docSnap of snap.docs) {
      if (excludeTripId && docSnap.id === excludeTripId) continue;

      const data = docSnap.data() as any;
      if (!isOpenTripRecord(data)) continue;

      byId.set(docSnap.id, {
        id: docSnap.id,
        date: String(data.date || ""),
        startTime: String(data.startTime || ""),
        endTime: String(data.endTime || ""),
        status: String(data.status || ""),
        timerState: String(data.timerState || ""),
      });
    }
  }

  return Array.from(byId.values());
}

async function findRunningTripsForCrewUids(args: {
  crewUids: string[];
  excludeTripId?: string;
}) {
  const cleanUids = Array.from(new Set((args.crewUids || []).filter(Boolean)));
  if (cleanUids.length === 0) return [];

  const fieldPaths = [
    "crew.primaryTechUid",
    "crew.helperUid",
    "crew.secondaryTechUid",
    "crew.secondaryHelperUid",
    "primaryTechUid",
    "helperUid",
    "secondaryTechUid",
    "secondaryHelperUid",
  ];

  const queryPromises: Promise<any>[] = [];

  for (const uid of cleanUids) {
    for (const fieldPath of fieldPaths) {
      queryPromises.push(
        getDocs(
          query(collection(db, "trips"), where(fieldPath as any, "==", uid)),
        ).catch(() => null),
      );
    }
  }

  const snaps = await Promise.all(queryPromises);

  const byId = new Map<
    string,
    {
      id: string;
      date: string;
      startTime: string;
      endTime: string;
      status: string;
      timerState: string;
      primaryName: string;
      summary: string;
    }
  >();

  for (const snap of snaps) {
    if (!snap) continue;

    for (const docSnap of snap.docs) {
      if (args.excludeTripId && docSnap.id === args.excludeTripId) continue;

      const data = docSnap.data() as any;
      if (!isRunningTripRecord(data)) continue;

      const crew = (data.crew || {}) as TripCrew;
      const primaryName =
        crew.primaryTechName ||
        data.primaryTechName ||
        data.primaryTechnicianName ||
        "Assigned Tech";

      byId.set(docSnap.id, {
        id: docSnap.id,
        date: String(data.date || ""),
        startTime: String(data.startTime || ""),
        endTime: String(data.endTime || ""),
        status: String(data.status || ""),
        timerState: String(data.timerState || ""),
        primaryName,
        summary: `${String(data.date || "No date")} • ${String(
          data.startTime || "—",
        )}-${String(data.endTime || "—")} • ${primaryName} • Trip ${docSnap.id}`,
      });
    }
  }

  return Array.from(byId.values());
}

function buildWeeklyTimesheetId(employeeId: string, weekStartDate: string) {
  return `ws_${employeeId}_${weekStartDate}`;
}

async function upsertWeeklyTimesheetHeader(args: {
  employeeId: string;
  employeeName: string;
  employeeRole: string;
  weekStartDate: string;
  weekEndDate: string;
  createdByUid: string | null;
}) {
  const now = nowIso();
  const timesheetId = buildWeeklyTimesheetId(
    args.employeeId,
    args.weekStartDate,
  );

  await setDoc(
    doc(db, "weeklyTimesheets", timesheetId),
    stripUndefined({
      employeeId: args.employeeId,
      employeeName: args.employeeName,
      employeeRole: args.employeeRole,
      weekStartDate: args.weekStartDate,
      weekEndDate: args.weekEndDate,
      status: "draft",
      createdAt: now,
      createdByUid: args.createdByUid || null,
      updatedAt: now,
      updatedByUid: args.createdByUid || null,
    }),
    { merge: true },
  );

  return timesheetId;
}

async function upsertTimeEntryFromTrip(args: {
  trip: TripDoc;
  member: { uid: string; name: string; role: FieldWorkerRole };
  entryDate: string;
  hoursGenerated: number;
  weekStartDate: string;
  weekEndDate: string;
  timesheetId: string;
  createdByUid: string | null;
  displayTitle: string;
  displaySubtitle: string;
  outcomeLabel: string;
  addressShort?: string;
}) {
  const now = nowIso();
  const timeEntryId = `trip_${args.trip.id}_${args.member.uid}`;
  const ref = doc(db, "timeEntries", timeEntryId);
  const existingSnap = await getDoc(ref);
  const existing = existingSnap.exists()
    ? (existingSnap.data() as ExistingTimeEntry)
    : null;
  const hoursLocked = Boolean(existing?.hoursLocked);
  const hoursToWrite = hoursLocked
    ? Number(existing?.hours ?? args.hoursGenerated)
    : args.hoursGenerated;

  const noteLines: string[] = [];
  if (args.displayTitle) noteLines.push(`Title: ${args.displayTitle}`);
  if (args.displaySubtitle) noteLines.push(`Detail: ${args.displaySubtitle}`);
  if (args.addressShort) noteLines.push(`Address: ${args.addressShort}`);
  if (args.outcomeLabel) noteLines.push(`Outcome: ${args.outcomeLabel}`);
  noteLines.push(`Trip: ${args.trip.id}`);

  await setDoc(
    ref,
    stripUndefined({
      employeeId: args.member.uid,
      employeeName: args.member.name,
      employeeRole: args.member.role,
      entryDate: args.entryDate,
      weekStartDate: args.weekStartDate,
      weekEndDate: args.weekEndDate,
      timesheetId: args.timesheetId,
      category:
        args.trip.type === "project" ? "project_stage" : "service_ticket",
      payType: "regular",
      billable: true,
      source: "trip_completion",
      hours: hoursToWrite,
      hoursSource: args.hoursGenerated,
      hoursLocked,
      tripId: args.trip.id,
      serviceTicketId: args.trip.link?.serviceTicketId || null,
      projectId: args.trip.link?.projectId || null,
      projectStageKey: args.trip.link?.projectStageKey || null,
      displayTitle: args.displayTitle || null,
      displaySubtitle: args.displaySubtitle || null,
      outcome: args.outcomeLabel.toLowerCase().replaceAll(" ", "_"),
      entryStatus: "draft",
      notes: noteLines.join("\n"),
      createdAt: existingSnap.exists() ? (existing?.createdAt ?? now) : now,
      createdByUid: existingSnap.exists()
        ? (existing?.createdByUid ?? null)
        : args.createdByUid || null,
      updatedAt: now,
      updatedByUid: args.createdByUid || null,
    }),
    { merge: true },
  );
}

function getTicketTone(
  status?: string,
): "default" | "success" | "warning" | "error" | "info" {
  const s = String(status || "").toLowerCase();
  if (s === "invoiced") return "success";
  if (s === "completed") return "success";
  if (s === "in_progress") return "info";
  if (s === "scheduled" || s === "follow_up") return "warning";
  if (s === "cancelled") return "error";
  return "default";
}

function getTripTone(
  status?: string,
): "default" | "success" | "warning" | "error" | "info" {
  const s = normalizeTripStatus(status);
  if (s === "complete") return "success";
  if (s === "in_progress") return "info";
  if (s === "planned") return "warning";
  if (s === "cancelled") return "error";
  return "default";
}

// A missing creator is not proof that an automated process created the ticket.
function knownCreatorName(value?: string | null): string {
  const name = safeStr(value);
  return ["", "system", "system / legacy", "dc flow", "dcflow", "unknown", "unknown creator"].includes(name.toLowerCase())
    ? "" : name;
}

function isTicketCreationActivity(entry: ServiceTicketActivityEntry) {
  return ["service_ticket_created", "created_from_completed_service_ticket", "ticket_created"].includes(safeStr(entry.type).toLowerCase()) ||
    ["ticket created", "service ticket created"].includes(safeStr(entry.title).toLowerCase());
}

function resolveTicketCreator(
  ticket: TicketWithBilling | null,
  entry: ServiceTicketActivityEntry | null,
  names: Record<string, string>,
) {
  const eventUid = safeStr(entry?.createdByUid);
  const ticketUid = safeStr(ticket?.createdByUid);
  const requesterUid = safeStr(ticket?.requestedByUid);
  const uid = ticketUid || eventUid || requesterUid;
  const eventMatches = !eventUid || !uid || eventUid === uid;
  const requesterMatches = !requesterUid || !uid || requesterUid === uid;
  const name = knownCreatorName(ticket?.createdByName) ||
    (eventMatches ? knownCreatorName(entry?.createdByName) : "") ||
    (uid ? knownCreatorName(names[uid]) : "") ||
    (requesterMatches ? knownCreatorName(ticket?.requestedByName) : "");
  const role = safeStr(ticket?.createdByRole) ||
    (eventMatches ? safeStr(entry?.createdByRole) : "") ||
    (requesterMatches ? safeStr(ticket?.requestedByRole) : "");
  return {
    createdByUid: uid || null,
    createdByName: name || "Creator not recorded",
    createdByRole: role || null,
  };
}

function getActivityCategory(type?: string) {
  const value = String(type || "").toLowerCase();

  if (value.includes("trip")) return "trip";
  if (value.includes("billing") || value.includes("invoice")) return "billing";
  if (value.includes("purchase_order") || value.includes("po_")) return "po";
  if (value.includes("attachment")) return "attachment";
  if (value.includes("location") || value.includes("address"))
    return "location";
  return "ticket";
}

function getActivityTone(type?: string) {
  const value = String(type || "").toLowerCase();

  if (value.includes("completed") || value.includes("resolved"))
    return "success";
  if (value.includes("cancelled") || value.includes("deleted")) return "error";
  if (value.includes("paused") || value.includes("follow_up")) return "warning";
  if (value.includes("billing") || value.includes("invoice")) return "info";
  return "primary";
}

function getActivityIcon(type?: string) {
  const value = String(type || "").toLowerCase();

  if (value.includes("purchase_order") || value.includes("po_")) {
    return <ReceiptLongRoundedIcon fontSize="inherit" />;
  }

  if (value.includes("billing") || value.includes("invoice")) {
    return <ReceiptLongRoundedIcon fontSize="inherit" />;
  }

  if (value.includes("attachment")) {
    return <AttachFileRoundedIcon fontSize="inherit" />;
  }

  if (value.includes("scheduled") || value.includes("rescheduled")) {
    return <ScheduleRoundedIcon fontSize="inherit" />;
  }

  if (value.includes("started") || value.includes("resumed")) {
    return <PlayArrowRoundedIcon fontSize="inherit" />;
  }

  if (value.includes("paused")) {
    return <PauseRoundedIcon fontSize="inherit" />;
  }

  if (value.includes("completed") || value.includes("resolved")) {
    return <CheckRoundedIcon fontSize="inherit" />;
  }

  if (value.includes("cancelled") || value.includes("deleted")) {
    return <CloseRoundedIcon fontSize="inherit" />;
  }

  if (value.includes("location") || value.includes("address")) {
    return <AddHomeRoundedIcon fontSize="inherit" />;
  }

  return <NoteAltOutlinedIcon fontSize="inherit" />;
}

function getActivityFilterLabel(value: string) {
  switch (value) {
    case "ticket":
      return "Ticket";
    case "trip":
      return "Trips";
    case "attachment":
      return "Attachments";
    case "po":
      return "POs";
    case "billing":
      return "Billing";
    case "location":
      return "Location";
    default:
      return "All Activity";
  }
}


function deriveTicketStatusFromTrips(args: {
  trips: TripDoc[];
  currentStatus?: TicketStatus | null;
  lastCompletedOutcome?: string | null;
}): TicketStatus {
  const currentStatus = String(args.currentStatus || "new")
    .trim()
    .toLowerCase() as TicketStatus;

  if (currentStatus === "invoiced") return "invoiced";
  if (currentStatus === "cancelled") return "cancelled";

  /*
   * Follow Up is intentionally sticky.
   *
   * A ticket can be corrected by the office from Completed -> Follow Up after
   * a technician accidentally closes the trip as Resolved. Routine page loads,
   * note edits, attachment updates, etc. must not silently undo that correction
   * just because the historical trip previously said "resolved".
   *
   * Real lifecycle actions (for example finishTrip) pass lastCompletedOutcome,
   * which gives them permission to move the ticket out of Follow Up.
   */
  const hasExplicitCompletedOutcome =
    args.lastCompletedOutcome !== undefined &&
    args.lastCompletedOutcome !== null &&
    String(args.lastCompletedOutcome).trim() !== "";

  if (currentStatus === "follow_up" && !hasExplicitCompletedOutcome) {
    const activeTrips = args.trips.filter((trip) => trip.active !== false);
    const hasInProgressTrip = activeTrips.some(
      (trip) => normalizeTripStatus(trip.status) === "in_progress",
    );

    // Starting a return visit is an explicit lifecycle progression.
    if (hasInProgressTrip) return "in_progress";

    return "follow_up";
  }

  const activeTrips = args.trips.filter((trip) => trip.active !== false);

  if (activeTrips.length === 0) {
    return "new";
  }

  const sortedTrips = [...activeTrips].sort((a, b) => {
    const dateCompare = String(a.date || "").localeCompare(
      String(b.date || ""),
    );
    if (dateCompare !== 0) return dateCompare;

    const startCompare = String(a.startTime || "").localeCompare(
      String(b.startTime || ""),
    );
    if (startCompare !== 0) return startCompare;

    const updatedCompare = String(a.updatedAt || "").localeCompare(
      String(b.updatedAt || ""),
    );
    if (updatedCompare !== 0) return updatedCompare;

    return String(a.id || "").localeCompare(String(b.id || ""));
  });

  if (
    sortedTrips.some(
      (trip) => normalizeTripStatus(trip.status) === "in_progress",
    )
  ) {
    return "in_progress";
  }

  const openTrips = sortedTrips.filter((trip) => isOpenTripRecord(trip));

  if (openTrips.length > 0) {
    const hasCompletedFollowUpHistory = sortedTrips.some(
      (trip) =>
        normalizeTripStatus(trip.status) === "complete" &&
        String(trip.outcome || "")
          .trim()
          .toLowerCase() === "follow_up",
    );

    return hasCompletedFollowUpHistory || currentStatus === "follow_up"
      ? "follow_up"
      : "scheduled";
  }

  const completedTrips = sortedTrips.filter(
    (trip) => normalizeTripStatus(trip.status) === "complete",
  );

  if (completedTrips.length > 0) {
    const latestCompletedTrip = completedTrips[completedTrips.length - 1];
    const finalOutcome = String(
      args.lastCompletedOutcome ??
        latestCompletedTrip.outcome ??
        (latestCompletedTrip.readyToBillAt ? "resolved" : ""),
    )
      .trim()
      .toLowerCase();

    if (finalOutcome === "follow_up") return "follow_up";
    return "completed";
  }

  if (
    sortedTrips.some(
      (trip) => normalizeTripStatus(trip.status) === "cancelled",
    )
  ) {
    return "cancelled";
  }

  return currentStatus === "follow_up" ? "follow_up" : "scheduled";
}

function Section(props: {
  title: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Card
      variant="outlined"
      sx={{
        borderRadius: 1.2,
        minWidth: 0,
        maxWidth: "100%",
        overflow: "hidden",
      }}
    >
      <CardHeader
        avatar={props.icon}
        action={props.action}
        sx={{
          minWidth: 0,
          "& .MuiCardHeader-content": { minWidth: 0 },
          "& .MuiCardHeader-action": {
            minWidth: 0,
            ml: 1,
          },
        }}
        title={
          <Typography
            variant="h6"
            fontWeight={700}
            sx={{ overflowWrap: "anywhere" }}
          >
            {props.title}
          </Typography>
        }
      />
      <Divider />
      <CardContent sx={{ minWidth: 0 }}>{props.children}</CardContent>
    </Card>
  );
}

export default function ServiceTicketDetailPage({ params }: Props) {
  const { appUser, authUser, loading: authLoading } = useAuthContext();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("md"));
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();

  const canDispatch =
    appUser?.role === "admin" ||
    appUser?.role === "dispatcher" ||
    appUser?.role === "manager";

  // Office users can operate service trips without being assigned to the crew.
  // This is intentionally separate from admin-only payroll/TPS/account access.
  const canControlServiceCrew =
    appUser?.role === "admin" || appUser?.role === "dispatcher";

  const canWorkTrip =
    canControlServiceCrew ||
    appUser?.role === "manager" ||
    appUser?.role === "technician" ||
    appUser?.role === "helper" ||
    appUser?.role === "apprentice";

  const canStartTripRole =
    appUser?.role === "admin" ||
    appUser?.role === "dispatcher" ||
    appUser?.role === "manager" ||
    appUser?.role === "technician" ||
    appUser?.role === "helper" ||
    appUser?.role === "apprentice";

  const canBill =
    appUser?.role === "admin" ||
    appUser?.role === "manager" ||
    appUser?.role === "dispatcher" ||
    appUser?.role === "billing";

  const canAddTicketAttachments =
    appUser?.role === "admin" ||
    appUser?.role === "dispatcher" ||
    appUser?.role === "manager" ||
    appUser?.role === "technician" ||
    appUser?.role === "helper" ||
    appUser?.role === "apprentice";

  const canDeleteTicketAttachments =
    appUser?.role === "admin" ||
    appUser?.role === "dispatcher" ||
    appUser?.role === "manager";

  const isFieldUser =
    appUser?.role === "technician" ||
    appUser?.role === "helper" ||
    appUser?.role === "apprentice";

  const canClaimAndStartFromTicket =
    appUser?.role === "admin" || appUser?.role === "manager" || isFieldUser;

  const myUid = appUser?.uid || "";

  function getCurrentAuditName() {
    return String(appUser?.displayName || "").trim() || null;
  }

  function getTicketAuditFields(at: string) {
    return {
      updatedAt: at,
      updatedByUid: myUid || null,
      updatedByName: getCurrentAuditName(),
      updatedByRole: appUser?.role || null,
    };
  }

  function buildActivityEntry(args: {
    type: string;
    title: string;
    description?: string | null;
    details?: string[];
    createdAt?: string;
  }) {
    const createdAt = args.createdAt || nowIso();

    return {
      id: createId(),
      type: args.type,
      title: args.title,
      description: args.description || null,
      details: (args.details || [])
        .map((item) => String(item || "").trim())
        .filter(Boolean),
      createdAt,
      createdByUid: myUid || null,
      createdByName: getCurrentAuditName() || "System",
      createdByRole: appUser?.role || null,
    } satisfies ServiceTicketActivityEntry;
  }

  async function logServiceTicketActivity(args: {
    type: string;
    title: string;
    description?: string | null;
    details?: string[];
    createdAt?: string;
  }) {
    if (!ticket?.id) return;

    const entry = buildActivityEntry(args);
    const activityRef = doc(
      collection(db, "serviceTickets", ticket.id, "activity"),
    );
    entry.id = activityRef.id;

    await setDoc(
      activityRef,
      stripUndefined({
        type: entry.type,
        title: entry.title,
        description: entry.description,
        details: entry.details,
        createdAt: entry.createdAt,
        createdByUid: entry.createdByUid,
        createdByName: entry.createdByName,
        createdByRole: entry.createdByRole,
      }),
    );

    setActivityEntries((prev) => [entry, ...prev]);
  }

  const [mobileFinishTripId, setMobileFinishTripId] = useState<string | null>(
    null,
  );
  const [mobileFinishMode, setMobileFinishMode] = useState<FinishMode>("none");
  const [liveNowMs, setLiveNowMs] = useState(() => Date.now());

  const [loading, setLoading] = useState(true);
  const [reloadAttempt, setReloadAttempt] = useState(0);
  const [ticketId, setTicketId] = useState("");
  const [ticket, setTicket] = useState<TicketWithBilling | null>(null);
  const [error, setError] = useState("");
  const [activityEntries, setActivityEntries] = useState<
    ServiceTicketActivityEntry[]
  >([]);
  const [activityFilter, setActivityFilter] = useState("all");
  const [auditExpanded, setAuditExpanded] = useRememberedExpansion(myUid, "ticket-audit");
  const [liveAudit, setLiveAudit] = useState<{id:string; priority:ServiceTicket["priority"]; updatedAt?:string; updatedByUid?:string|null; updatedByName?:string|null; updatedByRole?:string|null} | null>(null);
  const [liveDispatchActivity, setLiveDispatchActivity] = useState<{id:string; entries:ServiceTicketActivityEntry[]} | null>(null);
  useEffect(() => {
    if (!ticketId || !authUser?.uid) return;
    return onSnapshot(doc(db, "serviceTickets", ticketId), snap => {
      if (!snap.exists()) return;
      const d = snap.data();
      setLiveAudit({id:snap.id, priority:normalizePriority(d.priority), updatedAt:normalizeDateLike(d.updatedAt) || undefined, updatedByUid:d.updatedByUid || null, updatedByName:d.updatedByName || null, updatedByRole:d.updatedByRole || null});
    }, e => console.warn("[DCFlow] Ticket audit live update unavailable", e));
  }, [ticketId, authUser?.uid]);
  useEffect(() => {
    if (!ticketId || !authUser?.uid) return;
    return onSnapshot(query(collection(db,"serviceTickets",ticketId,"activity"), where("type","==","service_priority_changed")), snap => {
      setLiveDispatchActivity({id:ticketId,entries:snap.docs.map(ds => {const d=ds.data();return {id:ds.id,type:d.type,title:d.title,description:d.description ?? null,details:Array.isArray(d.details)?d.details:[],createdAt:normalizeDateLike(d.createdAt)||undefined,createdByUid:d.createdByUid??null,createdByName:d.createdByName??null,createdByRole:d.createdByRole??null};})});
    }, e => console.warn("[DCFlow] Dispatch activity live update unavailable", e));
  }, [ticketId, authUser?.uid]);
  const currentAudit = liveAudit?.id === ticketId ? liveAudit : null;
  const currentPriority = currentAudit ? currentAudit.priority : ticket?.priority;
  const lastAudit = currentAudit && (Date.parse(currentAudit.updatedAt || "") || 0) >= (Date.parse(ticket?.updatedAt || "") || 0) ? currentAudit : ticket;
  const [userNameByUid, setUserNameByUid] = useState<Record<string, string>>(
    {},
  );
  const [attachments, setAttachments] = useState<ServiceTicketAttachment[]>([]);
  const [attachmentUploading, setAttachmentUploading] = useState(false);
  const [attachmentErr, setAttachmentErr] = useState("");
  const [attachmentOk, setAttachmentOk] = useState("");
  const [attachmentPhase, setAttachmentPhase] =
    useState<ServiceTicketAttachmentPhase>("customer_sent");
  const [attachmentNote, setAttachmentNote] = useState("");
  const [attachmentMenuAnchorEl, setAttachmentMenuAnchorEl] =
    useState<HTMLElement | null>(null);
  const attachmentCameraInputRef = useRef<HTMLInputElement | null>(null);
  const attachmentMediaInputRef = useRef<HTMLInputElement | null>(null);
  const attachmentFileInputRef = useRef<HTMLInputElement | null>(null);
  const [separateRequestChoiceByTrip, setSeparateRequestChoiceByTrip] =
    useState<Record<string, SeparateServiceRequestChoice>>({});
  const [
    separateRequestDescriptionByTrip,
    setSeparateRequestDescriptionByTrip,
  ] = useState<Record<string, string>>({});
  const [mobileCompletionResult, setMobileCompletionResult] =
    useState<MobileCompletionResult | null>(null);

  const isInvoicedTicket = ticket?.status === "invoiced";

  const [customerPhone, setCustomerPhone] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");

  const [technicians, setTechnicians] = useState<TechnicianOption[]>([]);
  const [employeeProfiles, setEmployeeProfiles] = useState<
    EmployeeProfileOption[]
  >([]);
  const [ptoRequests, setPtoRequests] = useState<PtoRequestLite[]>([]);
  const [companyHolidays, setCompanyHolidays] = useState<CompanyHolidayLite[]>(
    [],
  );
  const [availabilityTripsByDate, setAvailabilityTripsByDate] = useState<
    Record<string, TripDocLite[]>
  >({});
  const [tripHolidayOverride, setTripHolidayOverride] = useState(false);
  const [editTripHolidayOverride, setEditTripHolidayOverride] = useState(false);
  const [tripDispatchOverrideEnabled, setTripDispatchOverrideEnabled] =
    useState(false);
  const [tripDispatchOverrideReason, setTripDispatchOverrideReason] =
    useState("");
  const [editTripDispatchOverrideEnabled, setEditTripDispatchOverrideEnabled] =
    useState(false);
  const [editTripDispatchOverrideReason, setEditTripDispatchOverrideReason] =
    useState("");

  const [trips, setTrips] = useState<TripDoc[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrderLite[]>([]);
  const [linkedMaterialOrders, setLinkedMaterialOrders] = useState<Array<{
    id: string;
    status: string;
    requestSummary: string;
    receivedAt?: string | null;
    materialOrderCode?: string | null;
  }>>([]);

  const [poGenerating, setPoGenerating] = useState(false);
  const [poError, setPoError] = useState("");
  const [poOk, setPoOk] = useState("");
  const [tripActionSaving, setTripActionSaving] = useState<
    Record<string, boolean>
  >({});
  const [tripActionError, setTripActionError] = useState<
    Record<string, string>
  >({});
  const [tripActionSuccess, setTripActionSuccess] = useState<
    Record<string, string>
  >({});
  const [crewManagerTripId, setCrewManagerTripId] = useState("");
  const [crewManagerEmployeeUid, setCrewManagerEmployeeUid] = useState("");
  const [crewManagerParticipationRole, setCrewManagerParticipationRole] =
    useState<TripParticipationRole>("helper");
  const [crewManagerStartMode, setCrewManagerStartMode] =
    useState<"now" | "earlier">("now");
  const [crewManagerEffectiveStartLocal, setCrewManagerEffectiveStartLocal] =
    useState("");
  const [crewManagerSaving, setCrewManagerSaving] = useState(false);
  const [crewManagerError, setCrewManagerError] = useState("");
  const [crewManagerSuccess, setCrewManagerSuccess] = useState("");
  const [tripWorkNotes, setTripWorkNotes] = useState<Record<string, string>>(
    {},
  );
  const [tripResolutionNotes, setTripResolutionNotes] = useState<
    Record<string, string>
  >({});
  const [tripFollowUpNotes, setTripFollowUpNotes] = useState<
    Record<string, string>
  >({});
  const [tripMaterials, setTripMaterials] = useState<
    Record<string, TripMaterial[]>
  >({});
  const [tripMaterialsText, setTripMaterialsText] = useState<
    Record<string, string>
  >({});
  const [tripNoMaterialsUsed, setTripNoMaterialsUsed] = useState<
    Record<string, boolean>
  >({});
  const [tripImportedQtyUsed, setTripImportedQtyUsed] = useState<
    Record<string, Record<string, number | string>>
  >({});
  // Each trip closeout needs new affirmative decisions. No option is preselected.
  const [poReviewConfirmation, setPoReviewConfirmation] = useState<Record<string, string>>({});
  const [additionalMaterialChoice, setAdditionalMaterialChoice] = useState<
    Record<string, "yes" | "none">
  >({});
  const [finishModeByTrip, setFinishModeByTrip] = useState<
    Record<string, FinishMode>
  >({});
  const [hoursOverrideByTrip, setHoursOverrideByTrip] = useState<
    Record<string, number>
  >({});
  const [helperConfirmedByTrip, setHelperConfirmedByTrip] = useState<
    Record<string, boolean>
  >({});
  const [crewTimeAdjustmentsByTrip, setCrewTimeAdjustmentsByTrip] = useState<
    Record<string, Record<string, CrewTimeAdjustmentDraft>>
  >({});

  const [ticketStatusEdit, setTicketStatusEdit] = useState<TicketStatus>("new");
  const [ticketEstimatedHoursEdit, setTicketEstimatedHoursEdit] = useState("4");
  const [ticketIssueSummaryEdit, setTicketIssueSummaryEdit] = useState("");
  const [ticketIssueDetailsEdit, setTicketIssueDetailsEdit] = useState("");
  const [ticketEditSaving, setTicketEditSaving] = useState(false);
  const [ticketEditErr, setTicketEditErr] = useState("");
  const [ticketEditOk, setTicketEditOk] = useState("");

  const [customerServiceAddresses, setCustomerServiceAddresses] = useState<
    CustomerServiceAddressOption[]
  >([]);
  const [showEditLocationDialog, setShowEditLocationDialog] = useState(false);
  const [locationSaving, setLocationSaving] = useState(false);
  const [locationErr, setLocationErr] = useState("");
  const [locationOk, setLocationOk] = useState("");
  const [selectedServiceAddressId, setSelectedServiceAddressId] = useState("");
  const [quickAddMode, setQuickAddMode] = useState(false);
  const [quickServiceLabel, setQuickServiceLabel] = useState("");
  const [quickServiceAddressSearch, setQuickServiceAddressSearch] =
    useState("");
  const [quickServiceAddressLine1, setQuickServiceAddressLine1] = useState("");
  const [quickServiceAddressLine2, setQuickServiceAddressLine2] = useState("");
  const [quickServiceCity, setQuickServiceCity] = useState("");
  const [quickServiceState, setQuickServiceState] = useState("");
  const [quickServicePostalCode, setQuickServicePostalCode] = useState("");
  const [quickServiceNotes, setQuickServiceNotes] = useState("");
  const [quickServiceAddressSource, setQuickServiceAddressSource] =
    useState("manual");

  const [tripDate, setTripDate] = useState(isoTodayLocal());
  const [tripTimeWindow, setTripTimeWindow] = useState<TripTimeWindow>("am");
  const [tripStartTime, setTripStartTime] = useState("08:00");
  const [tripEndTime, setTripEndTime] = useState("12:00");
  const [tripPrimaryTechUid, setTripPrimaryTechUid] = useState("");
  const [tripSecondaryTechUid, setTripSecondaryTechUid] = useState("");
  const [tripUseDefaultHelper, setTripUseDefaultHelper] = useState(true);
  const [tripHelperUid, setTripHelperUid] = useState("");
  const [tripSecondaryHelperUid, setTripSecondaryHelperUid] = useState("");
  const [tripNotes, setTripNotes] = useState("");
  const [, setTripSaving] = useState(false);
  const [, setTripSaveError] = useState("");
  const [, setTripSaveSuccess] = useState("");

  const [editTripId, setEditTripId] = useState<string | null>(null);
  const [editTripDate, setEditTripDate] = useState(isoTodayLocal());
  const [editTripTimeWindow, setEditTripTimeWindow] =
    useState<TripTimeWindow>("am");
  const [editTripStartTime, setEditTripStartTime] = useState("08:00");
  const [editTripEndTime, setEditTripEndTime] = useState("12:00");
  const [editTripNotes, setEditTripNotes] = useState("");
  const [editTripSaving, setEditTripSaving] = useState(false);
  const [editTripErr, setEditTripErr] = useState("");
  const [editTripPrimaryTechUid, setEditTripPrimaryTechUid] = useState("");
  const [editTripSecondaryTechUid, setEditTripSecondaryTechUid] = useState("");
  const [editTripUseDefaultHelper, setEditTripUseDefaultHelper] =
    useState(true);
  const [editTripHelperUid, setEditTripHelperUid] = useState("");
  const [editTripSecondaryHelperUid, setEditTripSecondaryHelperUid] =
    useState("");

  const [billingSaving, setBillingSaving] = useState(false);
  const [callbackTicketId, setCallbackTicketId] = useState("");
  const [callbackView, setCallbackView] = useState<CallbackView | null>(null);
  const [callbackBusy, setCallbackBusy] = useState(false);
  const [callbackError, setCallbackError] = useState("");
  const [callbackSuccess, setCallbackSuccess] = useState("");
  const [callbackDraft, setCallbackDraft] = useState<Record<string, { decision: CallbackDecision; note: string }>>({});
  const [allocationTicketId, setAllocationTicketId] = useState("");
  const [allocationView, setAllocationView] = useState<AllocationView | null>(null);
  const [allocationDraft, setAllocationDraft] = useState<Record<string, string[]>>({});
  const [allocationBusy, setAllocationBusy] = useState(false);
  const [allocationError, setAllocationError] = useState("");
  const [allocationOk, setAllocationOk] = useState("");
  let allocationShares: AllocationShares | null = null;
  let allocationTotals: AllocationTotal[] | null = null;
  if (allocationView) {
    try {
      const candidate: AllocationShares = {};
      for (const row of allocationView.rows) {
        const values = (allocationDraft[row.id] || []).map(parseShare);
        if (values.some(v => v === null)) throw new Error("Incomplete shares");
        candidate[row.id] = values as number[];
      }
      allocationTotals = calculateAllocation(allocationView.rows, allocationView.tickets.map(t => t.id), candidate);
      allocationShares = candidate;
    } catch { /* Incomplete entries are expected while editing. */ }
  }
  const [manualTicketId, setManualTicketId] = useState("");
  const [manualMode, setManualMode] = useState<"invoice" | "no_charge">("invoice");
  const [manualNumber, setManualNumber] = useState("");
  const [manualPreview, setManualPreview] = useState<ManualInvoicePreview | null>(null);
  const [manualReason, setManualReason] = useState("");
  const [manualNote, setManualNote] = useState("");
  const [manualOriginal, setManualOriginal] = useState("");
  const [manualAttribution, setManualAttribution] = useState("unsure");
  const [manualHistory, setManualHistory] = useState<Array<{ id: string; code: string; issue: string; date: string }>>([]);
  const [manualVersion, setManualVersion] = useState("");
  const [manualBusy, setManualBusy] = useState(false);
  const [manualError, setManualError] = useState("");
  const [manualHistoryError, setManualHistoryError] = useState("");
  const [billingErr, setBillingErr] = useState("");
  const [billingOk, setBillingOk] = useState("");
  const [billingMaterialsSummaryEdit, setBillingMaterialsSummaryEdit] =
    useState("");
  const [billingMaterialsAmountEdit, setBillingMaterialsAmountEdit] =
    useState("");
  const [showCloseFollowUpDialog, setShowCloseFollowUpDialog] = useState(false);
  const [closeFollowUpReason, setCloseFollowUpReason] =
    useState("customer_declined");
  const [closeFollowUpNote, setCloseFollowUpNote] = useState("");
  const [closeFollowUpSaving, setCloseFollowUpSaving] = useState(false);
  const [closeFollowUpErr, setCloseFollowUpErr] = useState("");

  const helperCandidates = useMemo(() => {
    const profiles = new Map(employeeProfiles.map(p => [String(p.userUid || "").trim(), p]));
    return technicians.filter(u => u.active && ["helper", "apprentice"].includes(normalizeRole(u.role)))
      .map(u => ({ uid: u.uid, name: u.displayName, laborRole: normalizeRole(u.role),
        defaultPairedTechUid: String(u.preferredTechnicianId || "").trim() || profiles.get(u.uid)?.defaultPairedTechUid || null }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [employeeProfiles, technicians]);

  const createDailyCrew = useDailyCrewOverrides(tripDate, canDispatch);
  const editDailyCrew = useDailyCrewOverrides(editTripDate, canDispatch && Boolean(editTripId));
  const defaultHelpersForPrimary = useMemo(() => resolveDailyHelpers({ date: tripDate,
    primaryUid: tripPrimaryTechUid, secondaryUid: tripSecondaryTechUid, helpers: helperCandidates,
    overrides: createDailyCrew.rows }), [tripDate, tripPrimaryTechUid, tripSecondaryTechUid, helperCandidates, createDailyCrew.rows]);
  const defaultHelpersForEditPrimary = useMemo(() => resolveDailyHelpers({ date: editTripDate,
    primaryUid: editTripPrimaryTechUid, secondaryUid: editTripSecondaryTechUid, helpers: helperCandidates,
    overrides: editDailyCrew.rows }), [editTripDate, editTripPrimaryTechUid, editTripSecondaryTechUid, helperCandidates, editDailyCrew.rows]);

  const scheduleHolidayNames = useMemo(
    () => getHolidayNamesForDate(companyHolidays, tripDate),
    [companyHolidays, tripDate],
  );

  const editHolidayNames = useMemo(
    () => getHolidayNamesForDate(companyHolidays, editTripDate),
    [companyHolidays, editTripDate],
  );

  useEffect(() => {
    if (!editTripUseDefaultHelper || !editDailyCrew.ready || !editTripId) return;
    setEditTripHelperUid(defaultHelpersForEditPrimary[0]?.uid || "");
    setEditTripSecondaryHelperUid(defaultHelpersForEditPrimary[1]?.uid || "");
  }, [editTripUseDefaultHelper, editDailyCrew.ready, editTripId, defaultHelpersForEditPrimary]);

  useEffect(() => {
    if (!ticket?.billing) {
      setBillingMaterialsSummaryEdit("");
      setBillingMaterialsAmountEdit("");
      return;
    }

    const summary =
      String(ticket.billing.materialsSummary || "").trim() ||
      buildMaterialsSummaryFromLines(ticket.billing.materials);

    setBillingMaterialsSummaryEdit(summary);

    const amount =
      typeof ticket.billing.materialsAmount === "number" &&
      Number.isFinite(ticket.billing.materialsAmount)
        ? String(ticket.billing.materialsAmount)
        : "";

    setBillingMaterialsAmountEdit(amount);
  }, [ticket?.billing]);

  useEffect(() => {
    // Wait for Firebase Auth before attempting any protected Firestore reads.
    if (authLoading || !appUser) return;

    let active = true;
    let requestedTicketId = "";

    setLoading(true);
    setError("");
    setTicket(null);
    setTicketId("");
    setTrips([]);
    setLinkedMaterialOrders([]);

    // Firestore reads can hang during intermittent mobile connectivity.
    // This timeout controls the UI; stale requests cannot update state afterward.
    const timeoutId = window.setTimeout(() => {
      if (!active) return;
      active = false;
      console.error("[DCFlow] Service ticket load timed out", {
        ticketId: requestedTicketId,
        attempt: reloadAttempt + 1,
      });
      setError("This service ticket is taking too long to load. Please try again.");
      setLoading(false);
    }, 20_000);

    async function loadAll() {
      try {
        const resolved = await params;
        if (!active) return;
        const id = resolved.ticketId;
        requestedTicketId = id;
        setTicketId(id);

        const ticketSnap = await getDoc(doc(db, "serviceTickets", id));
        if (!active) return;
        if (!ticketSnap.exists()) {
          setError("Service ticket not found.");
          setLoading(false);
          return;
        }

        const d = ticketSnap.data() as any;
        const nextTicket: TicketWithBilling = {
          id: ticketSnap.id,
          customerId: d.customerId ?? "",
          customerDisplayName: d.customerDisplayName ?? "",
          ticketCode: typeof d.ticketCode === "string" ? d.ticketCode : undefined,
          ticketNumber: typeof d.ticketNumber === "number" ? d.ticketNumber : undefined,
          priority: normalizePriority(d.priority),
          serviceAddressId: d.serviceAddressId ?? null,
          requestedByUid: d.requestedByUid ?? null,
          requestedByName: d.requestedByName ?? null,
          requestedByRole: d.requestedByRole ?? null,
          serviceAddressLabel: d.serviceAddressLabel ?? undefined,
          serviceAddressLine1: d.serviceAddressLine1 ?? "",
          serviceAddressLine2: d.serviceAddressLine2 ?? undefined,
          serviceCity: d.serviceCity ?? "",
          serviceState: d.serviceState ?? "",
          servicePostalCode: d.servicePostalCode ?? "",
          issueSummary: d.issueSummary ?? "",
          issueDetails: d.issueDetails ?? undefined,
          status: (d.status ?? "new") as ServiceTicketStatus,
          estimatedDurationMinutes: d.estimatedDurationMinutes ?? 60,
          assignedTechnicianId: d.assignedTechnicianId ?? undefined,
          assignedTechnicianName: d.assignedTechnicianName ?? undefined,
          primaryTechnicianId: d.primaryTechnicianId ?? undefined,
          assignedTechnicianIds: Array.isArray(d.assignedTechnicianIds)
            ? d.assignedTechnicianIds
            : undefined,
          secondaryTechnicianId: d.secondaryTechnicianId ?? undefined,
          secondaryTechnicianName: d.secondaryTechnicianName ?? undefined,
          helperIds: Array.isArray(d.helperIds) ? d.helperIds : undefined,
          helperNames: Array.isArray(d.helperNames) ? d.helperNames : undefined,
          active: d.active ?? true,
          createdAt: normalizeDateLike(d.createdAt) ?? d.createdAt ?? undefined,
          createdByUid: d.createdByUid ?? null,
          createdByName: d.createdByName ?? null,
          createdByRole: d.createdByRole ?? null,
          updatedAt: normalizeDateLike(d.updatedAt) ?? d.updatedAt ?? undefined,
          updatedByUid: d.updatedByUid ?? null,
          updatedByName: d.updatedByName ?? null,
          updatedByRole: d.updatedByRole ?? null,
          billing: normalizeBillingPacket(d.billing),
          manualCloseout: d.manualCloseout ?? null,
          followUpClosure: normalizeFollowUpClosure(d.followUpClosure),
        };

        setTicket(nextTicket);
        setTicketStatusEdit((nextTicket.status || "new") as TicketStatus);
        setTicketEstimatedHoursEdit(
          String(
            Math.max(1, Number(nextTicket.estimatedDurationMinutes || 60) / 60),
          ),
        );
        setTicketIssueSummaryEdit(String(nextTicket.issueSummary || ""));
        setTicketIssueDetailsEdit(String(nextTicket.issueDetails || ""));

        const [
          usersSnap,
          profilesSnap,
          tripSnap,
          ptoSnap,
          holidaySnap,
          purchaseOrderSnap,
          linkedMaterialOrdersSnap,
          attachmentSnap,
          activitySnap,
        ] = await Promise.all([
          getDocs(collection(db, "users")),
          getDocs(collection(db, "employeeProfiles")),
          getDocs(
            query(
              collection(db, "trips"),
              where("link.serviceTicketId", "==", id),
              orderBy("date", "asc"),
              orderBy("startTime", "asc"),
            ),
          ),
          getDocs(collection(db, "ptoRequests")),
          getDocs(collection(db, "companyHolidays")),
          getDocs(
            query(
              collection(db, "purchaseOrders"),
              where("serviceTicketId", "==", id),
              orderBy("createdAt", "asc"),
            ),
          ),
          getDocs(query(collection(db, "materialOrders"), where("serviceTicketId", "==", id))),
          getDocs(
            query(
              collection(db, "serviceTickets", id, "attachments"),
              orderBy("uploadedAt", "desc"),
            ),
          ),
          getDocs(
            query(
              collection(db, "serviceTickets", id, "activity"),
              orderBy("createdAt", "desc"),
            ),
          ),
        ]);
        if (!active) return;

        const loadedUserNameByUid = new Map(
          usersSnap.docs.map((ds) => {
            const user = ds.data() as any;
            return [
              String(user.uid ?? ds.id),
              knownCreatorName(user.displayName) || knownCreatorName(user.email),
            ] as const;
          }),
        );
        // Some older user documents used the document ID rather than the uid field.
        for (const ds of usersSnap.docs) {
          const data = ds.data();
          const name = knownCreatorName(data.displayName) || knownCreatorName(data.email);
          if (name && !knownCreatorName(loadedUserNameByUid.get(ds.id))) loadedUserNameByUid.set(ds.id, name);
        }
        for (const ds of profilesSnap.docs) {
          const profile = ds.data();
          const uid = safeStr(profile.userUid);
          const name = knownCreatorName(profile.displayName);
          if (uid && name && !knownCreatorName(loadedUserNameByUid.get(uid))) {
            loadedUserNameByUid.set(uid, name);
          }
        }
        setUserNameByUid(Object.fromEntries(loadedUserNameByUid));

        setTechnicians(
          usersSnap.docs
            .map((ds) => {
              const user = ds.data() as any;
              return {
                uid: user.uid ?? ds.id,
                displayName: user.displayName ?? "Unnamed Technician",
                active: user.active ?? false,
                role: user.role ?? "technician",
                preferredTechnicianId: user.preferredTechnicianId ?? null,
              };
            })
            .filter(
              (u) =>
                u.active &&
                ["manager", "technician", "helper", "apprentice"].includes(
                  normalizeRole(u.role),
                ),
            )
            .sort((a, b) => a.displayName.localeCompare(b.displayName)),
        );

        const updatedByUid = String(nextTicket.updatedByUid || "").trim();

        setTicket((prev) =>
          prev?.id === nextTicket.id
            ? {
                ...prev,
                updatedByName:
                  prev.updatedByName ||
                  (updatedByUid
                    ? loadedUserNameByUid.get(updatedByUid) || null
                    : null),
              }
            : prev,
        );

        setEmployeeProfiles(
          profilesSnap.docs.map((ds) => {
            const p = ds.data() as any;
            return {
              id: ds.id,
              userUid: p.userUid ?? null,
              displayName: p.displayName ?? undefined,
              employmentStatus: p.employmentStatus ?? "current",
              laborRole: p.laborRole ?? "other",
              defaultPairedTechUid: p.defaultPairedTechUid ?? null,
            };
          }),
        );

        setPtoRequests(
          ptoSnap.docs.map((ds) => {
            const p = ds.data() as any;
            return {
              id: ds.id,
              employeeId: String(p.employeeId || "").trim(),
              employeeName: String(p.employeeName || "").trim(),
              startDate: String(p.startDate || "").trim(),
              endDate: String(p.endDate || p.startDate || "").trim(),
              status: String(p.status || "pending")
                .trim()
                .toLowerCase(),
              hoursPerDay: typeof p.hoursPerDay === "number" ? p.hoursPerDay : undefined,
              requestDayType: p.requestDayType ?? undefined,
              partialDayType: p.partialDayType ?? null,
              partialStartTime: p.partialStartTime ?? null,
              partialEndTime: p.partialEndTime ?? null,
              notes: p.notes ?? null,
            } as PtoRequestLite;
          }),
        );

        setCompanyHolidays(
          holidaySnap.docs
            .map((ds) => normalizeCompanyHoliday(ds.data(), ds.id))
            .filter((holiday): holiday is CompanyHolidayLite =>
              Boolean(holiday),
            ),
        );

        setLinkedMaterialOrders(linkedMaterialOrdersSnap.docs.map((ds) => {
          const data = ds.data();
          return {
            id: ds.id,
            status: String(data.status || "draft"),
            requestSummary: String(data.requestSummary || "Material order"),
            receivedAt: data.receivedAt || null,
            materialOrderCode: data.materialOrderCode || null,
          };
        }));

        setPurchaseOrders(
          purchaseOrderSnap.docs
            .map((ds) => {
              const po = ds.data() as any;
              return {
                id: ds.id,
                poCode: String(po.poCode || ds.id).toUpperCase(),
                poIndex:
                  typeof po.poIndex === "number" ? po.poIndex : undefined,
                poSuffix: po.poSuffix ?? undefined,
                status: po.status || "open",
                serviceTicketId: String(po.serviceTicketId || id),
                tripId: String(po.tripId || ""),
                requestedByUid: po.requestedByUid ?? null,
                requestedByName: po.requestedByName ?? null,
                createdAt: normalizeDateLike(po.createdAt) ?? undefined,
                updatedAt: normalizeDateLike(po.updatedAt) ?? undefined,
                vendorName: po.vendorName ?? null,
                matchedInvoiceId: po.matchedInvoiceId ?? null,
                matchedAttachmentIds: Array.isArray(po.matchedAttachmentIds)
                  ? po.matchedAttachmentIds
                  : [],
                invoiceEmailMessageId: po.invoiceEmailMessageId ?? null,
                invoiceEmailSubject: po.invoiceEmailSubject ?? null,
                invoiceEmailFrom: po.invoiceEmailFrom ?? null,
                invoiceEmailMatchedAt: normalizeDateLike(
                  po.invoiceEmailMatchedAt,
                ),
                invoiceAttachmentCount:
                  typeof po.invoiceAttachmentCount === "number"
                    ? po.invoiceAttachmentCount
                    : undefined,
                invoicePdfAttachmentCount:
                  typeof po.invoicePdfAttachmentCount === "number"
                    ? po.invoicePdfAttachmentCount
                    : undefined,
                matchedAttachments: Array.isArray(po.matchedAttachments)
                  ? po.matchedAttachments.map((attachment: any) => ({
                      id: String(attachment.id || ""),
                      filename: String(attachment.filename || "Invoice PDF"),
                      contentType: attachment.contentType ?? undefined,
                      size:
                        typeof attachment.size === "number"
                          ? attachment.size
                          : undefined,
                      storagePath: attachment.storagePath ?? undefined,
                      downloadUrl: attachment.downloadUrl ?? undefined,
                      uploadedAt:
                        normalizeDateLike(attachment.uploadedAt) ?? undefined,
                    }))
                  : [],
              } satisfies PurchaseOrderLite;
            })
            .sort((a, b) => {
              const ai = Number.isFinite(Number(a.poIndex))
                ? Number(a.poIndex)
                : 9999;
              const bi = Number.isFinite(Number(b.poIndex))
                ? Number(b.poIndex)
                : 9999;
              if (ai !== bi) return ai - bi;
              return String(a.createdAt || "").localeCompare(
                String(b.createdAt || ""),
              );
            }),
        );

        setAttachments(
          attachmentSnap.docs
            .map((ds) => {
              const attachment = ds.data() as any;

              return {
                id: ds.id,
                fileName: String(
                  attachment.fileName ||
                    attachment.originalFileName ||
                    "Attachment",
                ),
                originalFileName: attachment.originalFileName ?? null,
                fileType: getAttachmentFileType(
                  attachment.contentType,
                  attachment.fileName,
                ),
                contentType: attachment.contentType ?? null,
                size:
                  typeof attachment.size === "number" ? attachment.size : null,
                storagePath: attachment.storagePath ?? null,
                downloadUrl: attachment.downloadUrl ?? null,
                note: attachment.note ?? null,
                phase: (attachment.phase ||
                  "customer_sent") as ServiceTicketAttachmentPhase,
                tripId: attachment.tripId ?? null,
                active: attachment.active !== false,
                uploadedAt:
                  normalizeDateLike(attachment.uploadedAt) ?? undefined,
                uploadedByUid: attachment.uploadedByUid ?? null,
                uploadedByName: attachment.uploadedByName ?? null,
                uploadedByRole: attachment.uploadedByRole ?? null,
                deletedAt: normalizeDateLike(attachment.deletedAt),
                deletedByUid: attachment.deletedByUid ?? null,
              } satisfies ServiceTicketAttachment;
            })
            .filter((attachment) => attachment.active !== false),
        );

        setActivityEntries(
          activitySnap.docs.map((ds) => {
            const activity = ds.data() as any;

            return {
              id: ds.id,
              type: String(activity.type || ""),
              title: String(activity.title || "Activity"),
              description: activity.description ?? null,
              details: Array.isArray(activity.details)
                ? activity.details
                    .map((item: unknown) => String(item || "").trim())
                    .filter(Boolean)
                : [],
              createdAt: normalizeDateLike(activity.createdAt) ?? undefined,
              createdByUid: activity.createdByUid ?? null,
              createdByName: activity.createdByName ?? null,
              createdByRole: activity.createdByRole ?? null,
            };
          }),
        );

        const nextTrips = tripSnap.docs.map((ds) => mapTripLikeFromDoc(ds));

        const reconciledTicketStatus = deriveTicketStatusFromTrips({
          trips: nextTrips,
          currentStatus: nextTicket.status,
        });

        if (
          reconciledTicketStatus !== nextTicket.status &&
          nextTicket.status !== "invoiced" &&
          nextTicket.status !== "cancelled"
        ) {
          const reconciledAt = nowIso();

          await updateDoc(doc(db, "serviceTickets", id), {
            status: reconciledTicketStatus,
            updatedAt: reconciledAt,
            updatedByUid: appUser?.uid || null,
            updatedByName:
              String(appUser?.displayName || "").trim() || "System",
            updatedByRole: appUser?.role || null,
            lifecycleReconciledAt: reconciledAt,
          });
          if (!active) return;

          nextTicket.status = reconciledTicketStatus;
          nextTicket.updatedAt = reconciledAt;
          nextTicket.updatedByUid = appUser?.uid || null;
          nextTicket.updatedByName =
            String(appUser?.displayName || "").trim() || "System";
          nextTicket.updatedByRole = appUser?.role || null;

          setTicket(nextTicket);
          setTicketStatusEdit(reconciledTicketStatus);
        }

        setTrips(nextTrips);

        const nextWork: Record<string, string> = {};
        const nextResolution: Record<string, string> = {};
        const nextFollow: Record<string, string> = {};
        const nextMaterials: Record<string, TripMaterial[]> = {};
        const nextMaterialsText: Record<string, string> = {};
        const nextNoMaterials: Record<string, boolean> = {};
        const nextImportedUsage: Record<string, Record<string, number | string>> = {};
        const nextFinish: Record<string, FinishMode> = {};
        const nextHelperConfirmed: Record<string, boolean> = {};
        const nextSeparateRequestChoice: Record<
          string,
          SeparateServiceRequestChoice
        > = {};
        const nextSeparateRequestDescription: Record<string, string> = {};

        for (const trip of nextTrips) {
          const loadedMaterials = Array.isArray(trip.materials)
            ? trip.materials
            : [];
          nextWork[trip.id] = String(trip.workNotes || "");
          nextResolution[trip.id] = String(trip.resolutionNotes || "");
          nextFollow[trip.id] = String(trip.followUpNotes || "");
          nextMaterials[trip.id] = loadedMaterials;
          nextMaterialsText[trip.id] =
            trip.manualMaterialsNotes ?? manualMaterialsToText(loadedMaterials);
          nextNoMaterials[trip.id] = Boolean(trip.noMaterialsUsed);
          nextImportedUsage[trip.id] = { ...(trip.importedMaterialUsage || {}) };
          nextFinish[trip.id] = "none";
          nextHelperConfirmed[trip.id] = true;
          nextSeparateRequestChoice[trip.id] = "no";
          nextSeparateRequestDescription[trip.id] = "";
        }

        setTripWorkNotes(nextWork);
        setTripResolutionNotes(nextResolution);
        setTripFollowUpNotes(nextFollow);
        setTripMaterials(nextMaterials);
        setTripMaterialsText(nextMaterialsText);
        setTripNoMaterialsUsed(nextNoMaterials);
        setTripImportedQtyUsed(nextImportedUsage);
        setFinishModeByTrip(nextFinish);
        setHelperConfirmedByTrip(nextHelperConfirmed);
        setSeparateRequestChoiceByTrip(nextSeparateRequestChoice);
        setSeparateRequestDescriptionByTrip(nextSeparateRequestDescription);

        const customerId = String(nextTicket.customerId || "").trim();
        if (customerId) {
          const customerSnap = await getDoc(doc(db, "customers", customerId));
          if (!active) return;
          if (customerSnap.exists()) {
            const customer = customerSnap.data() as any;

            setCustomerPhone(
              String(customer.phonePrimary || customer.phone || "").trim(),
            );
            setCustomerEmail(String(customer.email || "").trim());

            const serviceAddresses = Array.isArray(customer.serviceAddresses)
              ? customer.serviceAddresses
                  .map((addr: any) => ({
                    id: String(addr.id || createId()),
                    label: addr.label ?? undefined,
                    addressLine1: String(addr.addressLine1 || ""),
                    addressLine2: addr.addressLine2 ?? null,
                    city: String(addr.city || ""),
                    state: String(addr.state || ""),
                    postalCode: String(addr.postalCode || ""),
                    notes: addr.notes ?? null,
                    active: addr.active ?? true,
                    isPrimary: Boolean(addr.isPrimary),
                    source: addr.source ?? null,
                    createdAt: addr.createdAt ?? undefined,
                    updatedAt: addr.updatedAt ?? undefined,
                  }))
                  .filter(
                    (addr: CustomerServiceAddressOption) =>
                      addr.active !== false,
                  )
              : [];

            serviceAddresses.sort(
              (
                a: CustomerServiceAddressOption,
                b: CustomerServiceAddressOption,
              ) =>
                Number(Boolean(b.isPrimary)) - Number(Boolean(a.isPrimary)) ||
                safeStr(a.label).localeCompare(safeStr(b.label)),
            );

            setCustomerServiceAddresses(serviceAddresses);
          }
        }

        if (nextTrips.length > 0) {
          const uniqueDates = Array.from(
            new Set(
              nextTrips
                .map((trip) => String(trip.date || "").trim())
                .filter(Boolean),
            ),
          );
          const byDate: Record<string, TripDocLite[]> = {};
          for (const date of uniqueDates) {
            byDate[date] = nextTrips.filter((trip) => trip.date === date);
          }
          setAvailabilityTripsByDate((prev) => ({ ...prev, ...byDate }));
        }
      } catch (err: unknown) {
        if (!active) return;
        console.error("[DCFlow] Failed to load service ticket", {
          ticketId: requestedTicketId,
          attempt: reloadAttempt + 1,
          error: err,
        });
        setError(
          err instanceof Error ? err.message : "Failed to load service ticket.",
        );
      } finally {
        if (active) {
          window.clearTimeout(timeoutId);
          setLoading(false);
        }
      }
    }

    void loadAll();
    return () => {
      active = false;
      window.clearTimeout(timeoutId);
    };
  }, [params, reloadAttempt, authLoading, appUser]);

  useEffect(() => {
    if (!ticketId) return;

    const tripsQuery = query(
      collection(db, "trips"),
      where("link.serviceTicketId", "==", ticketId),
      orderBy("date", "asc"),
      orderBy("startTime", "asc"),
    );

    const unsubscribe = onSnapshot(
      tripsQuery,
      (snapshot) => {
        const nextTrips = snapshot.docs.map((ds) => mapTripLikeFromDoc(ds));

        setTrips(nextTrips);

        setAvailabilityTripsByDate((prev) => {
          const nextByDate = { ...prev };
          const affectedDates = new Set(
            nextTrips
              .map((trip) => String(trip.date || "").trim())
              .filter(Boolean),
          );

          for (const date of affectedDates) {
            nextByDate[date] = nextTrips.filter((trip) => trip.date === date);
          }

          return nextByDate;
        });

        // Initialize editor state for newly observed trips without overwriting
        // notes or closeout fields the current user is actively editing.
        setTripWorkNotes((prev) => {
          const next = { ...prev };
          for (const trip of nextTrips) {
            if (!(trip.id in next)) next[trip.id] = String(trip.workNotes || "");
          }
          return next;
        });
        setTripResolutionNotes((prev) => {
          const next = { ...prev };
          for (const trip of nextTrips) {
            if (!(trip.id in next)) {
              next[trip.id] = String(trip.resolutionNotes || "");
            }
          }
          return next;
        });
        setTripFollowUpNotes((prev) => {
          const next = { ...prev };
          for (const trip of nextTrips) {
            if (!(trip.id in next)) next[trip.id] = String(trip.followUpNotes || "");
          }
          return next;
        });
        setTripMaterials((prev) => {
          const next = { ...prev };
          for (const trip of nextTrips) {
            if (!(trip.id in next)) {
              next[trip.id] = Array.isArray(trip.materials) ? trip.materials : [];
            }
          }
          return next;
        });
        setTripMaterialsText((prev) => {
          const next = { ...prev };
          for (const trip of nextTrips) {
            if (!(trip.id in next)) {
              next[trip.id] = trip.manualMaterialsNotes ??
                manualMaterialsToText(trip.materials || []);
            }
          }
          return next;
        });
        setTripNoMaterialsUsed((prev) => {
          const next = { ...prev };
          for (const trip of nextTrips) {
            if (!(trip.id in next)) next[trip.id] = Boolean(trip.noMaterialsUsed);
          }
          return next;
        });
        setFinishModeByTrip((prev) => {
          const next = { ...prev };
          for (const trip of nextTrips) {
            if (!(trip.id in next)) next[trip.id] = "none";
          }
          return next;
        });
        setHelperConfirmedByTrip((prev) => {
          const next = { ...prev };
          for (const trip of nextTrips) {
            if (!(trip.id in next)) next[trip.id] = true;
          }
          return next;
        });
      },
      (snapshotError) => {
        console.error("Failed to subscribe to service-ticket trips", snapshotError);
        setError((prev) => prev || snapshotError.message || "Failed to sync trip updates.");
      },
    );

    return unsubscribe;
  }, [ticketId]);

  useEffect(() => {
    if (tripTimeWindow !== "custom") {
      const times = windowToTimes(tripTimeWindow);
      setTripStartTime(times.start);
      setTripEndTime(times.end);
    }
  }, [tripTimeWindow]);

  useEffect(() => {
    if (editTripTimeWindow !== "custom") {
      const times = availabilityWindowToTimes(editTripTimeWindow);
      setEditTripStartTime(times.start);
      setEditTripEndTime(times.end);
    }
  }, [editTripTimeWindow]);

  useEffect(() => {
    if (!tripUseDefaultHelper || !createDailyCrew.ready) return;
    setTripHelperUid(defaultHelpersForPrimary[0]?.uid || "");
    setTripSecondaryHelperUid(defaultHelpersForPrimary[1]?.uid || "");
  }, [tripUseDefaultHelper, createDailyCrew.ready, defaultHelpersForPrimary]);

  useEffect(() => {
    let cancelled = false;

    async function run() {
      const dates = Array.from(
        new Set([tripDate, editTripDate].filter(Boolean)),
      );
      for (const date of dates) {
        if (!date || availabilityTripsByDate[date]) continue;
        try {
          await loadAvailabilityTripsForDate(date);
        } catch (err) {
          if (!cancelled) {
            console.error("Failed to load availability trips", err);
          }
        }
      }
    }

    run();
    return () => {
      cancelled = true;
    };
  }, [tripDate, editTripDate, availabilityTripsByDate]);

  function findTechName(uid: string) {
    return technicians.find((t) => t.uid === uid)?.displayName || "";
  }

  function findFieldWorkerRole(uid: string): FieldWorkerRole {
    const role = normalizeRole(technicians.find((t) => t.uid === uid)?.role);
    if (role === "manager" || role === "helper" || role === "apprentice") {
      return role;
    }
    return "technician";
  }

  function formatFieldWorkerRole(role?: string | null) {
    const normalized = normalizeRole(role);
    if (normalized === "manager") return "Manager";
    if (normalized === "helper") return "Helper";
    if (normalized === "apprentice") return "Apprentice";
    return "Technician";
  }

  function findHelperName(uid: string) {
    return helperCandidates.find((h) => h.uid === uid)?.name || "";
  }

  function mapTripLikeFromDoc(ds: any) {
    const trip = ds.data ? ds.data() : ds;
    return {
      id: ds.id ?? trip.id,
      active: trip.active ?? true,
      type: trip.type ?? "service",
      status: trip.status ?? "planned",
      date: trip.date ?? "",
      timeWindow: trip.timeWindow ?? "custom",
      startTime: trip.startTime ?? "",
      endTime: trip.endTime ?? "",
      crew: trip.crew ?? null,
      crewConfirmed: trip.crewConfirmed ?? null,
      dispatchOverride: trip.dispatchOverride ?? null,
      link: trip.link ?? undefined,
      notes: trip.notes ?? null,
      cancelReason: trip.cancelReason ?? null,
      timerState: trip.timerState ?? "not_started",
      actualStartAt: normalizeDateLike(trip.actualStartAt),
      actualEndAt: normalizeDateLike(trip.actualEndAt),
      startedByUid: trip.startedByUid ?? null,
      endedByUid: trip.endedByUid ?? null,
      pauseBlocks: Array.isArray(trip.pauseBlocks) ? trip.pauseBlocks : [],
      workerTimers: trip.workerTimers ?? null,
      crewChangeHistory: Array.isArray(trip.crewChangeHistory) ? trip.crewChangeHistory : [],
      actualMinutes:
        typeof trip.actualMinutes === "number" ? trip.actualMinutes : null,
      billableHours:
        typeof trip.billableHours === "number" ? trip.billableHours : null,
      closeoutHours:
        typeof trip.closeoutHours === "number" ? trip.closeoutHours : null,
      timerElapsedMinutes:
        typeof trip.timerElapsedMinutes === "number" ? trip.timerElapsedMinutes : null,
      submittedHoursAuthoritative: trip.submittedHoursAuthoritative === true,
      hoursSource: trip.hoursSource || null,
      hoursAdjusted: trip.hoursAdjusted === true,
      crewHoursByUid: trip.crewHoursByUid || null,
      workNotes: trip.workNotes ?? null,
      resolutionNotes: trip.resolutionNotes ?? null,
      followUpNotes: trip.followUpNotes ?? null,
      materials: Array.isArray(trip.materials) ? trip.materials : [],
      manualMaterialsNotes: trip.manualMaterialsNotes ?? null,
      noMaterialsUsed: Boolean(trip.noMaterialsUsed),
      importedMaterialUsage: trip.importedMaterialUsage ?? null,
      poMaterialsReviewedAtCloseout: Boolean(trip.poMaterialsReviewedAtCloseout),
      additionalMaterialsDeclaration: trip.additionalMaterialsDeclaration ?? null,
      outcome: trip.outcome ?? null,
      readyToBillAt: normalizeDateLike(trip.readyToBillAt),
      createdAt: normalizeDateLike(trip.createdAt) ?? undefined,
      createdByUid: trip.createdByUid ?? null,
      createdByName: trip.createdByName ?? null,
      createdByRole: trip.createdByRole ?? null,
      updatedAt: normalizeDateLike(trip.updatedAt) ?? undefined,
      updatedByUid: trip.updatedByUid ?? null,
    } as TripDoc;
  }

  function buildCrewSelections(args: {
    primaryTechUid?: string;
    secondaryTechUid?: string;
    helperUid?: string;
    secondaryHelperUid?: string;
  }) {
    const selections: CrewMemberSelection[] = [];

    const addUnique = (member: CrewMemberSelection | null) => {
      if (!member?.uid) return;
      if (selections.some((item) => item.uid === member.uid)) return;
      selections.push(member);
    };

    if (args.primaryTechUid?.trim()) {
      addUnique({
        uid: args.primaryTechUid.trim(),
        name: findTechName(args.primaryTechUid.trim()) || "Lead Field Worker",
        role:
          findFieldWorkerRole(args.primaryTechUid.trim()) === "helper" ||
          findFieldWorkerRole(args.primaryTechUid.trim()) === "apprentice"
            ? "helper"
            : "technician",
      });
    }

    if (args.secondaryTechUid?.trim()) {
      addUnique({
        uid: args.secondaryTechUid.trim(),
        name:
          findTechName(args.secondaryTechUid.trim()) || "Secondary Technician",
        role: "technician",
      });
    }

    if (args.helperUid?.trim()) {
      addUnique({
        uid: args.helperUid.trim(),
        name: findHelperName(args.helperUid.trim()) || "Helper",
        role: "helper",
      });
    }

    if (args.secondaryHelperUid?.trim()) {
      addUnique({
        uid: args.secondaryHelperUid.trim(),
        name:
          findHelperName(args.secondaryHelperUid.trim()) || "Secondary Helper",
        role: "helper",
      });
    }

    return selections;
  }

  async function loadAvailabilityTripsForDate(date: string) {
    if (!date?.trim()) return [] as TripDocLite[];

    const snap = await getDocs(
      query(collection(db, "trips"), where("date", "==", date.trim())),
    );

    const items = snap.docs.map((ds) => mapTripLikeFromDoc(ds));
    setAvailabilityTripsByDate((prev) => ({ ...prev, [date]: items }));
    return items;
  }

  function availabilityForOption(args: {
    uid: string;
    name: string;
    role: FieldWorkerRole;
    date: string;
    timeWindow: TripTimeWindow;
    startTime: string;
    endTime: string;
    holidayNames: string[];
    holidayOverrideEnabled: boolean;
    excludeTripId?: string | null;
  }) {
    return getOptionAvailabilityLabel({
      baseLabel:
        args.role === "helper"
          ? `${args.name} (${
              normalizeRole(
                helperCandidates.find((helper) => helper.uid === args.uid)
                  ?.laborRole,
              ) || "helper"
            })`
          : args.name,
      uid: args.uid,
      name: args.name,
      role: args.role,
      date: args.date,
      timeWindow: args.timeWindow,
      startTime: args.startTime,
      endTime: args.endTime,
      holidayNames: args.holidayNames,
      holidayOverrideEnabled: args.holidayOverrideEnabled,
      ptoRequests,
      dayTrips: availabilityTripsByDate[args.date] || [],
      excludeTripId: args.excludeTripId,
    });
  }

  function handleQuickPickPrimaryTech(uid: string, window: TripTimeWindow) {
    const times = availabilityWindowToTimes(window);
    setTripPrimaryTechUid(uid);
    setTripTimeWindow(window);
    setTripStartTime(times.start);
    setTripEndTime(times.end);
  }

  const scheduleCrewSelections = useMemo(
    () =>
      buildCrewSelections({
        primaryTechUid: tripPrimaryTechUid,
        secondaryTechUid: tripSecondaryTechUid,
        helperUid: tripHelperUid,
        secondaryHelperUid: tripSecondaryHelperUid,
      }),
    [
      tripPrimaryTechUid,
      tripSecondaryTechUid,
      tripHelperUid,
      tripSecondaryHelperUid,
    ],
  );

  const editCrewSelections = useMemo(
    () =>
      buildCrewSelections({
        primaryTechUid: editTripPrimaryTechUid,
        secondaryTechUid: editTripSecondaryTechUid,
        helperUid: editTripHelperUid,
        secondaryHelperUid: editTripSecondaryHelperUid,
      }),
    [
      editTripPrimaryTechUid,
      editTripSecondaryTechUid,
      editTripHelperUid,
      editTripSecondaryHelperUid,
    ],
  );

  const scheduleDispatchConflicts = useMemo(
    () =>
      collectDispatchOverrideConflicts({
        members: scheduleCrewSelections,
        date: tripDate,
        timeWindow: tripTimeWindow,
        startTime: tripStartTime,
        endTime: tripEndTime,
        dayTrips: availabilityTripsByDate[tripDate] || [],
        ptoRequests,
        holidayNames: scheduleHolidayNames,
        holidayOverrideEnabled: tripHolidayOverride,
      }),
    [
      scheduleCrewSelections,
      tripDate,
      tripTimeWindow,
      tripStartTime,
      tripEndTime,
      availabilityTripsByDate,
      ptoRequests,
      scheduleHolidayNames,
      tripHolidayOverride,
    ],
  );

  const editDispatchConflicts = useMemo(
    () =>
      collectDispatchOverrideConflicts({
        members: editCrewSelections,
        date: editTripDate,
        timeWindow: editTripTimeWindow,
        startTime: editTripStartTime,
        endTime: editTripEndTime,
        dayTrips: availabilityTripsByDate[editTripDate] || [],
        ptoRequests,
        holidayNames: editHolidayNames,
        holidayOverrideEnabled: editTripHolidayOverride,
        excludeTripId: editTripId,
      }),
    [
      editCrewSelections,
      editTripDate,
      editTripTimeWindow,
      editTripStartTime,
      editTripEndTime,
      availabilityTripsByDate,
      ptoRequests,
      editHolidayNames,
      editTripHolidayOverride,
      editTripId,
    ],
  );

  useEffect(() => {
    if (scheduleDispatchConflicts.softMessages.length === 0) {
      setTripDispatchOverrideEnabled(false);
      setTripDispatchOverrideReason("");
    }
  }, [scheduleDispatchConflicts.softMessages.length]);

  useEffect(() => {
    if (editDispatchConflicts.softMessages.length === 0) {
      setEditTripDispatchOverrideEnabled(false);
      setEditTripDispatchOverrideReason("");
    }
  }, [editDispatchConflicts.softMessages.length]);

  const scheduleCanSubmit = useMemo(() => {
    if (!tripDate.trim()) return false;
    if (!tripPrimaryTechUid.trim()) return false;
    if (!tripStartTime.trim() || !tripEndTime.trim()) return false;
    if (tripEndTime <= tripStartTime) return false;
    if (scheduleDispatchConflicts.hardMessages.length > 0) return false;
    if (scheduleDispatchConflicts.softMessages.length > 0) {
      return (
        tripDispatchOverrideEnabled &&
        Boolean(tripDispatchOverrideReason.trim())
      );
    }
    return true;
  }, [
    tripDate,
    tripPrimaryTechUid,
    tripStartTime,
    tripEndTime,
    scheduleDispatchConflicts,
    tripDispatchOverrideEnabled,
    tripDispatchOverrideReason,
  ]);

  const editCanSubmit = useMemo(() => {
    if (!editTripDate.trim()) return false;
    if (!editTripPrimaryTechUid.trim()) return false;
    if (!editTripStartTime.trim() || !editTripEndTime.trim()) return false;
    if (editTripEndTime <= editTripStartTime) return false;
    if (editDispatchConflicts.hardMessages.length > 0) return false;
    if (editDispatchConflicts.softMessages.length > 0) {
      return (
        editTripDispatchOverrideEnabled &&
        Boolean(editTripDispatchOverrideReason.trim())
      );
    }
    return true;
  }, [
    editTripDate,
    editTripPrimaryTechUid,
    editTripStartTime,
    editTripEndTime,
    editDispatchConflicts,
    editTripDispatchOverrideEnabled,
    editTripDispatchOverrideReason,
  ]);

  function deriveNextTicketStatus(
    nextTrips: TripDoc[],
    lastCompletedOutcome?: string | null,
  ): TicketStatus {
    return deriveTicketStatusFromTrips({
      trips: nextTrips,
      currentStatus: ticket?.status || "new",
      lastCompletedOutcome,
    });
  }

  async function persistTicketStatus(
    nextStatus: TicketStatus,
    now: string,
    billingOverride?: BillingPacket | null,
  ) {
    if (!ticket?.id) return;

    const payload: Record<string, unknown> = {
      status: nextStatus,
      ...getTicketAuditFields(now),
    };

    if (billingOverride !== undefined) {
      payload.billing = billingOverride;
    }

    await updateDoc(doc(db, "serviceTickets", ticket.id), payload);

    setTicket((prev) =>
      prev
        ? {
            ...prev,
            status: nextStatus,
            ...getTicketAuditFields(now),
            ...(billingOverride !== undefined
              ? { billing: billingOverride }
              : {}),
          }
        : prev,
    );

    setTicketStatusEdit(nextStatus);
  }

  function setTripSavingFlag(tripId: string, value: boolean) {
    setTripActionSaving((prev) => ({ ...prev, [tripId]: value }));
  }

  function setTripErr(tripId: string, value: string) {
    setTripActionError((prev) => ({ ...prev, [tripId]: value }));
  }

  function setTripOk(tripId: string, value: string) {
    setTripActionSuccess((prev) => ({ ...prev, [tripId]: value }));
  }

  function canCurrentUserActOnTrip(trip: TripDoc) {
    if (!myUid) return false;
    if (canControlServiceCrew) return true;

    return (
      isUidOnTripCrew(myUid, trip.crew || null) ||
      isUidOnTripCrew(myUid, trip.crewConfirmed || null)
    );
  }

  const crewManagerTrip = useMemo(
    () => trips.find((trip) => trip.id === crewManagerTripId) || null,
    [trips, crewManagerTripId],
  );

  const crewManagerCurrentMembers = useMemo(() => {
    const crew = crewManagerTrip?.crew || {};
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
  }, [crewManagerTrip]);

  const crewManagerCurrentUidSet = useMemo(
    () => new Set(crewManagerCurrentMembers.map((member) => member.uid)),
    [crewManagerCurrentMembers],
  );

  const crewManagerEligibleEmployees = useMemo(
    () =>
      technicians.filter(
        (employee) => !crewManagerCurrentUidSet.has(employee.uid),
      ),
    [technicians, crewManagerCurrentUidSet],
  );

  function canManageActiveCrew(trip: TripDoc) {
    if (isInvoicedTicket) return false;
    if (normalizeTripStatus(trip.status) !== "in_progress") return false;
    if (canDispatch) return true;
    return appUser?.role === "technician" && canCurrentUserActOnTrip(trip);
  }

  function openCrewManager(trip: TripDoc) {
    setCrewManagerTripId(trip.id);
    setCrewManagerEmployeeUid("");
    setCrewManagerParticipationRole("helper");
    setCrewManagerStartMode("now");
    setCrewManagerEffectiveStartLocal(toDateTimeLocalValue(nowIso()));
    setCrewManagerError("");
    setCrewManagerSuccess("");
  }

  function closeCrewManager() {
    if (crewManagerSaving) return;
    setCrewManagerTripId("");
    setCrewManagerEmployeeUid("");
    setCrewManagerStartMode("now");
    setCrewManagerEffectiveStartLocal("");
    setCrewManagerError("");
    setCrewManagerSuccess("");
  }

  function selectCrewManagerEmployee(uid: string) {
    setCrewManagerEmployeeUid(uid);
    const employee = technicians.find((option) => option.uid === uid);
    const employeeRole = normalizeRole(employee?.role);
    setCrewManagerParticipationRole(
      employeeRole === "helper" || employeeRole === "apprentice"
        ? "helper"
        : "technician",
    );
  }

  async function handleAddCrewFromTicket() {
    if (!crewManagerTrip || !crewManagerEmployeeUid) return;
    const employee = technicians.find(
      (option) => option.uid === crewManagerEmployeeUid,
    );
    if (!employee) {
      setCrewManagerError("Select an active field employee.");
      return;
    }

    setCrewManagerSaving(true);
    setCrewManagerError("");
    setCrewManagerSuccess("");
    try {
      const effectiveStartAt =
        crewManagerStartMode === "earlier"
          ? dateTimeLocalToIso(crewManagerEffectiveStartLocal)
          : null;
      const result = await addWorkerToActiveTrip({
        db,
        tripId: crewManagerTrip.id,
        workerUid: employee.uid,
        workerName: employee.displayName,
        participationRole: crewManagerParticipationRole,
        actorUid: myUid || null,
        actorName: appUser?.displayName || null,
        actorRole: appUser?.role || null,
        effectiveStartAt,
      });
      setTrips((previous) =>
        previous.map((trip) =>
          trip.id === crewManagerTrip.id
            ? {
                ...trip,
                crew: result.crew as TripCrew,
                crewConfirmed: result.crewConfirmed as TripCrew,
                workerTimers: result.workerTimers,
                timerState: normalizeTripTimerState({
                  ...trip,
                  workerTimers: result.workerTimers,
                }),
              }
            : trip,
        ),
      );
      setCrewManagerEmployeeUid("");
      setCrewManagerParticipationRole("helper");
      setCrewManagerStartMode("now");
      setCrewManagerEffectiveStartLocal(toDateTimeLocalValue(nowIso()));
      const joinedPausedTrip =
        normalizeTripTimerState(crewManagerTrip) === "paused";
      setCrewManagerSuccess(
        `${employee.displayName} joined as ${crewManagerParticipationRole === "helper" ? "a helper" : "a technician"}. ${joinedPausedTrip ? "Their timer follows the trip's paused time." : `Payroll starts ${effectiveStartAt ? formatCrewTimestamp(result.effectiveStartAt) : "now"}.`}`,
      );
    } catch (error) {
      setCrewManagerError(
        error instanceof Error ? error.message : "Failed to add crew member.",
      );
    } finally {
      setCrewManagerSaving(false);
    }
  }

  async function handleRemoveCrewFromTicket(member: {
    uid: string;
    name: string;
    participationRole: TripParticipationRole;
  }, transferTo?: { uid: string; name: string }) {
    if (!crewManagerTrip || crewManagerSaving || !canManageActiveCrew(crewManagerTrip)) return;
    if (transferTo) {
      if (!canDispatch || !myUid) return;
      if (!window.confirm(`Transfer the lead to ${transferTo.name} and release ${member.name} now? The remaining crew stays on this trip. Confirm required plumbing supervision is arranged.`)) return;
    }
    setCrewManagerSaving(true);
    setCrewManagerError("");
    setCrewManagerSuccess("");
    try {
      const result = await removeWorkerFromActiveTrip({
        db,
        tripId: crewManagerTrip.id,
        workerUid: member.uid,
        ...(transferTo ? { transferLeadToUid: transferTo.uid } : {}),
        actorUid: myUid || null,
        actorName: appUser?.displayName || null,
        actorRole: appUser?.role || null,
      });
      setTrips((previous) =>
        previous.map((trip) =>
          trip.id === crewManagerTrip.id
            ? {
                ...trip,
                crew: result.crew as TripCrew,
                crewConfirmed: result.crewConfirmed as TripCrew,
                workerTimers: result.workerTimers,
                timerState: result.timerState,
                updatedAt: result.stamp,
              }
            : trip,
        ),
      );
      setCrewManagerSuccess(transferTo
        ? `${transferTo.name} is now the primary technician. ${member.name}'s time stopped; the remaining crew keeps its current timer state.`
        : `${member.name}'s trip time stopped now.`);
    } catch (error) {
      setCrewManagerError(
        error instanceof Error ? error.message : "Failed to remove crew member.",
      );
    } finally {
      setCrewManagerSaving(false);
    }
  }

  function applyHelperConfirmation(
    crew: TripCrew | null,
    tripId: string,
  ): TripCrew | null {
    if (!crew) return crew;
    if (helperConfirmedByTrip[tripId] === false) {
      return {
        ...crew,
        helperUid: null,
        helperName: null,
        secondaryHelperUid: null,
        secondaryHelperName: null,
      };
    }
    return crew;
  }

  // Service closeout is the source of truth for the crew's WORKED hours.
  // A forgotten timer must not override a technician's manual correction.
  // Keep the 1-hour minimum only in customer billing, not in payroll.
  function getSubmittedServiceHours(tripId: string, computedMinutes: number) {
    const hasOverride = Object.prototype.hasOwnProperty.call(
      hoursOverrideByTrip,
      tripId,
    );
    const submittedHours = hasOverride
      ? hoursOverrideByTrip[tripId]
      : getDefaultServicePayrollHours(computedMinutes);

    if (computedMinutes > 10 * 60 && !hasOverride) {
      throw new Error(
        "The timer exceeds 10 hours. Enter the actual hours worked to confirm them before finishing this trip.",
      );
    }

    // Technicians enter a half-hour figure; reject rather than silently
    // rounding or replacing their entered number.
    if (
      !Number.isFinite(submittedHours) ||
      submittedHours < 0.5 ||
      Math.abs(submittedHours * 2 - Math.round(submittedHours * 2)) > 0.000001
    ) {
      throw new Error(
        "Enter actual hours worked in 0.50-hour increments (minimum 0.50).",
      );
    }

    return submittedHours;
  }

  function activeMinutesForCloseout(
    trip: TripDoc,
    workerUid: string | null,
    completedTimers: WorkerTimersByUid,
    completedAtMs: number,
  ) {
    const snapshot = { ...trip, workerTimers: completedTimers };
    return workerUid
      ? getWorkerTimerMinutesAt(snapshot, workerUid, completedAtMs)
      : getTripActiveMinutesAt(snapshot, completedAtMs);
  }

  function getPartialCrewRows(trip: TripDoc) {
    return Object.entries(trip.workerTimers || {})
      .filter(([, timer]) => Boolean(timer?.addedMidTrip || timer?.removedByUid))
      .map(([uid, rawTimer]) => {
        const timer = getWorkerTimer(trip, uid) || rawTimer;
        return {
        uid,
        timer,
        name: String(timer.workerName || userNameByUid[uid] || uid),
        role: timer.participationRole === "helper" ? "Helper" : "Technician",
        };
      });
  }

  function getCrewTimeDraft(
    trip: TripDoc,
    uid: string,
  ): CrewTimeAdjustmentDraft {
    const timer = trip.workerTimers?.[uid];
    const stored = crewTimeAdjustmentsByTrip[trip.id]?.[uid];
    if (stored) return stored;
    return {
      startLocal: toDateTimeLocalValue(
        timer?.effectiveJoinedAt || timer?.joinedAt || timer?.startedAt,
      ),
      endLocal: toDateTimeLocalValue(
        timer?.leftAt || timer?.endedAt || new Date(liveNowMs).toISOString(),
      ),
    };
  }

  function updateCrewTimeDraft(
    trip: TripDoc,
    uid: string,
    patch: Partial<CrewTimeAdjustmentDraft>,
  ) {
    const current = getCrewTimeDraft(trip, uid);
    setCrewTimeAdjustmentsByTrip((previous) => ({
      ...previous,
      [trip.id]: {
        ...(previous[trip.id] || {}),
        [uid]: { ...current, ...patch },
      },
    }));
  }

  function getPartialCrewPreview(trip: TripDoc, uid: string) {
    try {
      const draft = getCrewTimeDraft(trip, uid);
      const referenceIso = new Date(liveNowMs).toISOString();
      const workerTimers = applyWorkerParticipationAdjustment({
        trip,
        workerUid: uid,
        effectiveJoinedAt: dateTimeLocalToIso(draft.startLocal),
        effectiveLeftAt: dateTimeLocalToIso(draft.endLocal),
        adjustedAt: referenceIso,
        actorUid: myUid || null,
        actorName: appUser?.displayName || null,
        actorRole: appUser?.role || null,
      });
      const minutes = getWorkerTimerMinutesAt(
        { ...trip, workerTimers },
        uid,
        liveNowMs,
      );
      if (minutes == null) return null;
      return {
        minutes,
        hours: getPartialServicePayrollHours(minutes),
      };
    } catch {
      return null;
    }
  }

  function renderPartialCrewTimeReview(trip: TripDoc) {
    const rows = getPartialCrewRows(trip);
    if (!rows.length) return null;

    return (
      <Paper variant="outlined" sx={{ p: 1.25, borderRadius: 2 }}>
        <Stack spacing={1.25}>
          <Box>
            <Typography variant="subtitle2" sx={{ fontWeight: 850 }}>
              Partial crew time review
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Confirm the latest participation window. Earlier stints are included
              in the rounded payroll total; helper time remains nonbillable.
            </Typography>
          </Box>

          {rows.map(({ uid, timer, name, role }) => {
            const draft = getCrewTimeDraft(trip, uid);
            const preview = getPartialCrewPreview(trip, uid);
            return (
              <Box
                key={uid}
                sx={{
                  p: 1.25,
                  borderRadius: 1.5,
                  backgroundColor: alpha(theme.palette.info.main, 0.05),
                  border: `1px solid ${alpha(theme.palette.info.main, 0.22)}`,
                }}
              >
                <Stack spacing={1}>
                  <Box>
                    <Typography variant="body2" sx={{ fontWeight: 850 }}>
                      {name} · {role}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      Added in DCFlow: {formatCrewTimestamp(
                        timer.systemAddedAt || timer.updatedAt || timer.joinedAt,
                      )}
                    </Typography>
                  </Box>
                  {(timer.participationWindows || []).length > 1 ? (
                    <Stack spacing={0.5}>
                      <Typography variant="caption" sx={{ fontWeight: 700 }}>
                        Earlier participation (included in total payroll)
                      </Typography>
                      {(timer.participationWindows || []).slice(0, -1).map((window, index) => (
                        <Typography key={index} variant="caption" color="text.secondary">
                          {formatCrewTimestamp(window.joinedAt)} – {formatCrewTimestamp(window.leftAt)}
                        </Typography>
                      ))}
                      <Typography variant="caption" sx={{ fontWeight: 700 }}>
                        Latest participation (editable)
                      </Typography>
                    </Stack>
                  ) : null}
                  <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
                    <TextField
                      fullWidth
                      size="small"
                      type="datetime-local"
                      label="Actual start"
                      value={draft.startLocal}
                      onChange={(event) =>
                        updateCrewTimeDraft(trip, uid, {
                          startLocal: event.target.value,
                        })
                      }
                      InputLabelProps={{ shrink: true }}
                    />
                    <TextField
                      fullWidth
                      size="small"
                      type="datetime-local"
                      label="Actual end"
                      value={draft.endLocal}
                      onChange={(event) =>
                        updateCrewTimeDraft(trip, uid, {
                          endLocal: event.target.value,
                        })
                      }
                      InputLabelProps={{ shrink: true }}
                      inputProps={{ max: toDateTimeLocalValue(nowIso()) }}
                    />
                  </Stack>
                  {preview ? (
                    <Alert severity="info" variant="outlined" icon={false}>
                      {preview.minutes} actual minutes → {preview.hours.toFixed(1)} payroll hours
                      {role === "Helper" ? " · Nonbillable" : ""}
                    </Alert>
                  ) : (
                    <Alert severity="error" variant="outlined">
                      Enter a valid start and end within the trip.
                    </Alert>
                  )}
                </Stack>
              </Box>
            );
          })}
        </Stack>
      </Paper>
    );
  }

  const mobileFinishTrip = useMemo(
    () => trips.find((trip) => trip.id === mobileFinishTripId) || null,
    [trips, mobileFinishTripId],
  );

  const inProgressTrip = useMemo(
    () =>
      trips.find(
        (trip) => normalizeTripStatus(trip.status) === "in_progress",
      ) || null,
    [trips],
  );

  const mobileWorkPerformedMissing =
    Boolean(mobileFinishTrip) &&
    mobileFinishMode === "follow_up" &&
    !String(
      mobileFinishTrip ? tripWorkNotes[mobileFinishTrip.id] || "" : "",
    ).trim();

  const mobileResolutionNoteMissing =
    Boolean(mobileFinishTrip) &&
    mobileFinishMode === "resolved" &&
    !String(
      mobileFinishTrip ? tripResolutionNotes[mobileFinishTrip.id] || "" : "",
    ).trim();

  const mobileFollowUpNoteMissing =
    Boolean(mobileFinishTrip) &&
    mobileFinishMode === "follow_up" &&
    !String(
      mobileFinishTrip ? tripFollowUpNotes[mobileFinishTrip.id] || "" : "",
    ).trim();

  const mobileSeparateRequestDescriptionMissing =
    Boolean(mobileFinishTrip) &&
    mobileFinishMode === "resolved" &&
    separateRequestChoiceByTrip[mobileFinishTrip?.id || ""] === "yes" &&
    !String(
      mobileFinishTrip
        ? separateRequestDescriptionByTrip[mobileFinishTrip.id] || ""
        : "",
    ).trim();

  const mobileCompleteDisabled =
    !mobileFinishTrip ||
    !canWorkTrip ||
    !canCurrentUserActOnTrip(mobileFinishTrip) ||
    !canFinishTrip(mobileFinishTrip.status, mobileFinishTrip.timerState) ||
    mobileFinishMode === "none" ||
    mobileWorkPerformedMissing ||
    Boolean(mobileFinishTrip && getMaterialsCloseoutError(mobileFinishTrip)) ||
    mobileResolutionNoteMissing ||
    mobileFollowUpNoteMissing ||
    mobileSeparateRequestDescriptionMissing ||
    Boolean(mobileFinishTrip && tripActionSaving[mobileFinishTrip.id]) ||
    isInvoicedTicket;

  const eligibleTripForPo = useMemo(() => {
    const candidates = trips.filter((trip) => canGeneratePoForTripDetail(trip));

    const runningOrPaused = candidates.find((trip) => {
      const timerState = normalizeTripTimerState(trip);
      return timerState === "running" || timerState === "paused";
    });

    if (runningOrPaused) return runningOrPaused;

    return (
      [...candidates].sort((a, b) => {
        const aKey = `${a.date || "9999-99-99"}_${a.startTime || "99:99"}_${a.id}`;
        const bKey = `${b.date || "9999-99-99"}_${b.startTime || "99:99"}_${b.id}`;
        return aKey.localeCompare(bKey);
      })[0] || null
    );
  }, [trips]);

  const canGeneratePoFromTicket =
    Boolean(eligibleTripForPo) && !isInvoicedTicket;

  const latestCompletedTripForLifecycle = useMemo(
    () => getLatestCompletedTripForLifecycle(trips),
    [trips],
  );

  const latestCompletedOutcome = String(
    latestCompletedTripForLifecycle?.outcome ||
      (latestCompletedTripForLifecycle?.readyToBillAt ? "resolved" : ""),
  )
    .trim()
    .toLowerCase();

  const hasOpenTicketTrips = useMemo(
    () => trips.some((trip) => isOpenTripRecord(trip)),
    [trips],
  );

  const canCloseFollowUpWithoutReturnVisit =
    Boolean(ticket) &&
    canBill &&
    !isInvoicedTicket &&
    ticket?.status === "follow_up" &&
    latestCompletedOutcome === "follow_up" &&
    !hasOpenTicketTrips &&
    ticket?.billing?.status !== "ready_to_bill";

  useEffect(() => {
    if (!inProgressTrip) return;
    const id = window.setInterval(() => setLiveNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [inProgressTrip?.id]);

  const liveNowIso = useMemo(
    () => new Date(liveNowMs).toISOString(),
    [liveNowMs],
  );

  function resolveActivityActorName(args: {
    name?: string | null;
    uid?: string | null;
    fallback?: string;
  }) {
    const direct = String(args.name || "").trim();
    if (direct) return direct;

    const uid = String(args.uid || "").trim();
    if (uid && userNameByUid[uid]) return userNameByUid[uid];

    return args.fallback || "System";
  }

  function combineTripDateTime(date?: string | null, time?: string | null) {
    const d = String(date || "").trim();
    const t = String(time || "00:00").trim() || "00:00";
    if (!d) return undefined;
    const parsed = new Date(`${d}T${t}:00`);
    if (Number.isNaN(parsed.getTime())) return undefined;
    return parsed.toISOString();
  }

  function getTripCrewLabel(trip: TripDoc) {
    const crew = trip.crewConfirmed || trip.crew || {};
    return [
      crew.primaryTechName,
      crew.helperName,
      crew.secondaryTechName,
      crew.secondaryHelperName,
    ]
      .map((item) => String(item || "").trim())
      .filter(Boolean)
      .join(", ");
  }

  function isSimilarRealActivity(args: {
    type: string;
    createdAt?: string | null;
  }) {
    const targetTime = Date.parse(String(args.createdAt || ""));

    return activityEntries.some((entry) => {
      if (String(entry.type || "").toLowerCase() !== args.type.toLowerCase()) {
        return false;
      }

      if (!Number.isFinite(targetTime)) return true;

      const entryTime = Date.parse(String(entry.createdAt || ""));
      if (!Number.isFinite(entryTime)) return false;

      return Math.abs(entryTime - targetTime) <= 2 * 60 * 1000;
    });
  }

  function buildSyntheticTripActivityEntries() {
    const entries: ServiceTicketActivityEntry[] = [];

    for (const trip of trips) {
      const crewLabel = getTripCrewLabel(trip);
      const windowLabel = formatTripWindow(String(trip.timeWindow || ""));
      const scheduleWhen = [trip.date, windowLabel].filter(Boolean).join(" • ");
      const scheduledAt =
        trip.createdAt || combineTripDateTime(trip.date, trip.startTime);

      if (
        scheduledAt &&
        !isSimilarRealActivity({
          type: "service_trip_scheduled",
          createdAt: scheduledAt,
        })
      ) {
        entries.push({
          id: `synthetic_${trip.id}_scheduled`,
          type: "service_trip_scheduled",
          title: "Trip Scheduled",
          description: `Scheduled${scheduleWhen ? ` for ${scheduleWhen}` : ""}${crewLabel ? ` with ${crewLabel}` : ""}.`,
          details: [
            scheduleWhen ? `When: ${scheduleWhen}` : "",
            crewLabel ? `Crew: ${crewLabel}` : "",
            trip.notes ? `Notes: ${trip.notes}` : "",
          ].filter(Boolean),
          createdAt: scheduledAt,
          createdByUid: trip.createdByUid || null,
          createdByName: resolveActivityActorName({
            name: trip.createdByName,
            uid: trip.createdByUid,
            fallback: "System",
          }),
          createdByRole: trip.createdByRole || null,
        });
      }

      if (
        trip.actualStartAt &&
        !isSimilarRealActivity({
          type: "service_trip_started",
          createdAt: trip.actualStartAt,
        })
      ) {
        entries.push({
          id: `synthetic_${trip.id}_started`,
          type: "service_trip_started",
          title: "Trip Started",
          description: "Trip was started in the field.",
          details: crewLabel ? [`Crew: ${crewLabel}`] : [],
          createdAt: trip.actualStartAt,
          createdByUid: trip.startedByUid || null,
          createdByName: resolveActivityActorName({
            uid: trip.startedByUid,
            fallback: trip.crew?.primaryTechName || "System",
          }),
          createdByRole: null,
        });
      }

      for (const [index, block] of (trip.pauseBlocks || []).entries()) {
        if (
          block.startAt &&
          !isSimilarRealActivity({
            type: "service_trip_paused",
            createdAt: block.startAt,
          })
        ) {
          entries.push({
            id: `synthetic_${trip.id}_paused_${index}`,
            type: "service_trip_paused",
            title: "Trip Paused",
            description: "Trip was paused.",
            details: [],
            createdAt: block.startAt,
            createdByUid: trip.updatedByUid || trip.startedByUid || null,
            createdByName: resolveActivityActorName({
              uid: trip.updatedByUid || trip.startedByUid,
              fallback: trip.crew?.primaryTechName || "System",
            }),
            createdByRole: null,
          });
        }

        if (
          block.endAt &&
          !isSimilarRealActivity({
            type: "service_trip_resumed",
            createdAt: block.endAt,
          })
        ) {
          entries.push({
            id: `synthetic_${trip.id}_resumed_${index}`,
            type: "service_trip_resumed",
            title: "Trip Resumed",
            description: "Trip was resumed.",
            details: [],
            createdAt: block.endAt,
            createdByUid: trip.updatedByUid || trip.startedByUid || null,
            createdByName: resolveActivityActorName({
              uid: trip.updatedByUid || trip.startedByUid,
              fallback: trip.crew?.primaryTechName || "System",
            }),
            createdByRole: null,
          });
        }
      }

      const normalizedStatus = normalizeTripStatus(trip.status);
      const outcome = String(trip.outcome || "")
        .trim()
        .toLowerCase();
      const completeAt =
        trip.actualEndAt ||
        trip.readyToBillAt ||
        (normalizedStatus === "complete" ? trip.updatedAt : null);

      if (completeAt) {
        const type =
          outcome === "follow_up"
            ? "service_trip_completed_follow_up"
            : "service_trip_completed_resolved";
        if (!isSimilarRealActivity({ type, createdAt: completeAt })) {
          entries.push({
            id: `synthetic_${trip.id}_completed`,
            type,
            title:
              outcome === "follow_up"
                ? "Trip Completed — Follow Up Required"
                : "Trip Completed",
            description:
              outcome === "follow_up"
                ? "Completed with follow-up required."
                : "Completed as Resolved — Ready to Bill.",
            details: [
              trip.resolutionNotes ? `Resolution: ${trip.resolutionNotes}` : "",
              trip.followUpNotes ? `Follow-up: ${trip.followUpNotes}` : "",
              trip.workNotes ? `Field notes: ${trip.workNotes}` : "",
            ].filter(Boolean),
            createdAt: completeAt,
            createdByUid: trip.endedByUid || trip.updatedByUid || null,
            createdByName: resolveActivityActorName({
              uid: trip.endedByUid || trip.updatedByUid,
              fallback: trip.crew?.primaryTechName || "System",
            }),
            createdByRole: null,
          });
        }
      }
    }

    return entries;
  }

  const ticketCreator = useMemo(() => {
    const creationEntries = activityEntries.filter(isTicketCreationActivity);
    const originalUid = safeStr(ticket?.createdByUid || ticket?.requestedByUid);
    const creationEntry = creationEntries.find((entry) =>
      Boolean(originalUid && safeStr(entry.createdByUid) === originalUid),
    ) || creationEntries.find((entry) =>
      Boolean(knownCreatorName(entry.createdByName) || safeStr(entry.createdByUid)),
    ) || creationEntries[0] || null;
    return resolveTicketCreator(ticket, creationEntry, userNameByUid);
  }, [ticket, activityEntries, userNameByUid]);

  const allActivityEntriesForDisplay = useMemo(() => {
    const hasCreatedEntry = activityEntries.some(isTicketCreationActivity);
    const merged = new Map(activityEntries.map(entry => [entry.id,entry]));
    if(liveDispatchActivity?.id === ticketId) for(const entry of liveDispatchActivity.entries) merged.set(entry.id,entry);
    const resolvedActivityEntries = Array.from(merged.values()).map((entry) =>
      isTicketCreationActivity(entry)
        ? { ...entry, ...resolveTicketCreator(ticket, entry, userNameByUid) }
        : { ...entry, createdByName: knownCreatorName(entry.createdByName) || (entry.createdByUid ? knownCreatorName(userNameByUid[entry.createdByUid]) : "") || entry.createdByName },
    );

    const syntheticCreatedEntry: ServiceTicketActivityEntry | null =
      ticket?.createdAt && !hasCreatedEntry
        ? {
            id: "ticket_created_summary",
            type: "service_ticket_created",
            title: "Ticket Created",
            description: "Service ticket was created.",
            details: [],
            createdAt: ticket.createdAt,
            ...ticketCreator,
          }
        : null;

    const syntheticTripEntries = buildSyntheticTripActivityEntries();

    const entries = syntheticCreatedEntry
      ? [...resolvedActivityEntries, ...syntheticTripEntries, syntheticCreatedEntry]
      : [...resolvedActivityEntries, ...syntheticTripEntries];

    return entries
      .sort((a, b) => {
        const bTime = Date.parse(String(b.createdAt || ""));
        const aTime = Date.parse(String(a.createdAt || ""));
        return (
          (Number.isFinite(bTime) ? bTime : 0) -
          (Number.isFinite(aTime) ? aTime : 0)
        );
      });
  }, [activityEntries, liveDispatchActivity, ticketId, ticket, trips, userNameByUid, ticketCreator]);
  const activityEntriesForDisplay = useMemo(() => allActivityEntriesForDisplay.filter(entry => activityFilter === "all" || getActivityCategory(entry.type) === activityFilter), [allActivityEntriesForDisplay,activityFilter]);

  useEffect(() => {
    if (!ticket?.id || trips.length === 0) return;

    const action = String(searchParams.get("tripAction") || "")
      .trim()
      .toLowerCase();
    const targetTripId = String(searchParams.get("tripId") || "").trim();
    const attachmentAction = String(searchParams.get("attachmentAction") || "")
      .trim()
      .toLowerCase();
    const attachmentPhaseParam = String(
      searchParams.get("attachmentPhase") || "",
    )
      .trim()
      .toLowerCase();
    const hash =
      typeof window !== "undefined"
        ? decodeURIComponent(window.location.hash || "")
        : "";

    let consumed = false;

    if ((action === "resolved" || action === "follow_up") && isMobile) {
      const targetTrip =
        trips.find((trip) => trip.id === targetTripId) ||
        trips.find(
          (trip) => normalizeTripStatus(trip.status) === "in_progress",
        ) ||
        null;

      if (
        targetTrip &&
        normalizeTripStatus(targetTrip.status) === "in_progress"
      ) {
        setMobileFinishTripId(targetTrip.id);
        setMobileFinishMode(action === "resolved" ? "resolved" : "follow_up");
        consumed = true;
      }
    }

    if (hash.startsWith("#trip-work-notes-")) {
      const targetId = hash.replace("#trip-work-notes-", "");
      const el = document.getElementById(`trip-work-notes-${targetId}`);
      if (el) {
        setTimeout(() => {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
          if (
            el instanceof HTMLTextAreaElement ||
            el instanceof HTMLInputElement
          ) {
            el.focus();
          }
        }, 120);
        consumed = true;
      }
    }

    if (attachmentAction === "add") {
      const validPhase =
        attachmentPhaseParam === "customer_sent" ||
        attachmentPhaseParam === "before_visit" ||
        attachmentPhaseParam === "during_visit" ||
        attachmentPhaseParam === "after_visit"
          ? (attachmentPhaseParam as ServiceTicketAttachmentPhase)
          : "during_visit";

      setAttachmentPhase(validPhase);

      setTimeout(() => {
        document
          .getElementById("service-ticket-attachments")
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 180);

      consumed = true;
    }

    if (consumed && typeof window !== "undefined") {
      window.history.replaceState({}, "", pathname);
    }
  }, [isMobile, pathname, searchParams, ticket?.id, trips]);

  function closeMobileFinishSheet() {
    const closingTripId = mobileFinishTripId;
    setMobileFinishTripId(null);
    setMobileFinishMode("none");

    if (closingTripId) {
      setSeparateRequestChoiceByTrip((prev) => ({
        ...prev,
        [closingTripId]: "no",
      }));
      setSeparateRequestDescriptionByTrip((prev) => ({
        ...prev,
        [closingTripId]: "",
      }));
    }
  }

  function handleAttachmentMenuOpen(
    event: React.MouseEvent<HTMLButtonElement>,
  ) {
    setAttachmentMenuAnchorEl(event.currentTarget);
  }

  function handleAttachmentMenuClose() {
    setAttachmentMenuAnchorEl(null);
  }

  function triggerAttachmentInput(kind: "camera" | "media" | "file") {
    setAttachmentMenuAnchorEl(null);

    window.setTimeout(() => {
      if (kind === "camera") {
        attachmentCameraInputRef.current?.click();
        return;
      }

      if (kind === "media") {
        attachmentMediaInputRef.current?.click();
        return;
      }

      attachmentFileInputRef.current?.click();
    }, 0);
  }

  function handleAttachmentInputChange(
    event: React.ChangeEvent<HTMLInputElement>,
  ) {
    void handleUploadServiceTicketAttachments(event.currentTarget.files);
    event.currentTarget.value = "";
  }

  async function handleUploadServiceTicketAttachments(
    fileList: FileList | null,
  ) {
    if (!ticket?.id || !canAddTicketAttachments) return;

    const files = Array.from(fileList || []).filter((file) => file.size > 0);
    if (files.length === 0) return;

    setAttachmentUploading(true);
    setAttachmentErr("");
    setAttachmentOk("");

    try {
      const storage = getStorage();
      const uploaded: ServiceTicketAttachment[] = [];
      const uploadedAt = nowIso();
      const note = attachmentNote.trim() || null;
      const activeTripId =
        inProgressTrip?.id ||
        trips.find((trip) => normalizeTripStatus(trip.status) === "in_progress")
          ?.id ||
        null;

      for (const file of files) {
        const attachmentId = createId();
        const fileName = sanitizeStorageFileName(file.name);
        const contentType = file.type || "application/octet-stream";
        const storagePath = `serviceTickets/${ticket.id}/attachments/${attachmentId}/${fileName}`;
        const storageRef = ref(storage, storagePath);

        await uploadBytes(storageRef, file, {
          contentType,
          customMetadata: {
            serviceTicketId: ticket.id,
            uploadedByUid: myUid || "",
          },
        });

        let downloadUrl: string | null = null;
        try {
          downloadUrl = await getDownloadURL(storageRef);
        } catch {
          downloadUrl = null;
        }

        const attachment: ServiceTicketAttachment = {
          id: attachmentId,
          fileName,
          originalFileName: file.name,
          fileType: getAttachmentFileType(contentType, fileName),
          contentType,
          size: file.size,
          storagePath,
          downloadUrl,
          note,
          phase: attachmentPhase,
          tripId: activeTripId,
          active: true,
          uploadedAt,
          uploadedByUid: myUid || null,
          uploadedByName: appUser?.displayName || null,
          uploadedByRole: appUser?.role || null,
        };

        await setDoc(
          doc(db, "serviceTickets", ticket.id, "attachments", attachmentId),
          stripUndefined(attachment),
        );

        uploaded.push(attachment);
      }

      const now = nowIso();
      const batch = writeBatch(db);
      const nextAttachmentCount =
        attachments.filter((item) => item.active !== false).length +
        uploaded.length;

      batch.update(doc(db, "serviceTickets", ticket.id), {
        ...getTicketAuditFields(now),
        hasAttachments: nextAttachmentCount > 0,
        attachmentCount: nextAttachmentCount,
        lastAttachmentAt: now,
        lastAttachmentPhase: uploaded[0]?.phase || attachmentPhase,
      });

      const activityRef = doc(
        collection(db, "serviceTickets", ticket.id, "activity"),
      );
      const activityEntry: ServiceTicketActivityEntry = {
        id: activityRef.id,
        type: "service_ticket_attachment_added",
        title: uploaded.length === 1 ? "Attachment Added" : "Attachments Added",
        description:
          uploaded.length === 1
            ? `${uploaded[0].fileName} was added to this service ticket.`
            : `${uploaded.length} attachments were added to this service ticket.`,
        details: uploaded.map(
          (item) =>
            `${formatAttachmentPhase(item.phase)} • ${item.fileName}${
              item.note ? ` • ${item.note}` : ""
            }`,
        ),
        createdAt: now,
        createdByName: appUser?.displayName || "System",
        createdByRole: appUser?.role || null,
      };

      batch.set(activityRef, {
        type: activityEntry.type,
        title: activityEntry.title,
        description: activityEntry.description,
        details: activityEntry.details,
        createdAt: now,
        createdByUid: myUid || null,
        createdByName: activityEntry.createdByName,
        createdByRole: activityEntry.createdByRole,
      });

      await batch.commit();

      setAttachments((prev) => [...uploaded, ...prev]);
      setTicket((prev) =>
        prev
          ? {
              ...prev,
              updatedAt: now,
            }
          : prev,
      );
      setActivityEntries((prev) => [activityEntry, ...prev]);
      setAttachmentNote("");
      setAttachmentOk(
        uploaded.length === 1
          ? "Attachment added."
          : `${uploaded.length} attachments added.`,
      );
    } catch (err: unknown) {
      setAttachmentErr(
        err instanceof Error ? err.message : "Failed to upload attachment.",
      );
    } finally {
      setAttachmentUploading(false);
    }
  }

  async function openServiceTicketAttachment(
    attachment: ServiceTicketAttachment,
  ) {
    const directUrl = safeStr(attachment.downloadUrl);
    const storagePath = safeStr(attachment.storagePath);

    try {
      if (storagePath) {
        const storage = getStorage();
        const url = await getDownloadURL(ref(storage, storagePath));
        window.open(url, "_blank", "noopener,noreferrer");
        return;
      }

      if (directUrl) {
        window.open(directUrl, "_blank", "noopener,noreferrer");
        return;
      }

      alert("This attachment is missing its storage path.");
    } catch (err) {
      console.error("Failed to open attachment:", err);
      alert("Could not open attachment. Check Firebase Storage permissions.");
    }
  }

  async function handleSoftDeleteServiceTicketAttachment(
    attachment: ServiceTicketAttachment,
  ) {
    if (!ticket?.id || !canDeleteTicketAttachments) return;

    if (
      window.prompt(`Type DELETE to remove ${attachment.fileName}`, "") !==
      "DELETE"
    ) {
      return;
    }

    setAttachmentErr("");
    setAttachmentOk("");

    const nextAttachmentCount = Math.max(
      0,
      attachments.filter(
        (item) => item.id !== attachment.id && item.active !== false,
      ).length,
    );

    try {
      const now = nowIso();
      const batch = writeBatch(db);

      batch.update(
        doc(db, "serviceTickets", ticket.id, "attachments", attachment.id),
        {
          active: false,
          deletedAt: now,
          deletedByUid: myUid || null,
          updatedAt: now,
        },
      );

      const ticketAttachmentSummaryUpdate: Record<string, unknown> = {
        hasAttachments: nextAttachmentCount > 0,
        attachmentCount: nextAttachmentCount,
        updatedAt: now,
        updatedByUid: myUid || null,
      };

      if (nextAttachmentCount === 0) {
        ticketAttachmentSummaryUpdate.lastAttachmentAt = null;
        ticketAttachmentSummaryUpdate.lastAttachmentPhase = null;
      }

      batch.update(
        doc(db, "serviceTickets", ticket.id),
        ticketAttachmentSummaryUpdate,
      );

      await batch.commit();

      await logServiceTicketActivity({
        type: "service_ticket_attachment_deleted",
        title: "Attachment Removed",
        description: `${attachment.fileName} was removed from the active ticket view.`,
        details: [
          `${formatAttachmentPhase(attachment.phase)} • ${attachment.fileName}`,
          attachment.note ? `Note: ${attachment.note}` : "",
        ],
        createdAt: now,
      });

      setAttachments((prev) =>
        prev.filter((item) => item.id !== attachment.id),
      );
      setTicket((prev) =>
        prev
          ? {
              ...prev,
              updatedAt: now,
            }
          : prev,
      );
      setAttachmentOk("Attachment removed from the active ticket view.");
    } catch (err: unknown) {
      setAttachmentErr(
        err instanceof Error ? err.message : "Failed to remove attachment.",
      );
    }
  }

  function getMaterialsCloseoutError(trip: TripDoc): string {
    const imported = getImportedMaterialChips(trip.materials || tripMaterials[trip.id]);
    const manualText = String(tripMaterialsText[trip.id] ?? trip.manualMaterialsNotes ?? "").trim();
    const noMaterials = Boolean(tripNoMaterialsUsed[trip.id]);

    if (imported.length > 0) {
      const signature = supplierReviewSignature(
        imported, tripImportedQtyUsed[trip.id] || {}, trip.importedMaterialUsage || {},
      );
      if (poReviewConfirmation[trip.id] !== signature) {
        return "Review and confirm all supplier PO quantities used.";
      }
      const choice = additionalMaterialChoice[trip.id];
      if (!choice) return "Confirm whether any additional materials were used.";
      if (choice === "yes" && !manualText) {
        return "List the additional materials used.";
      }
      if (choice === "none" && manualText) {
        return "Additional materials are listed. Select Yes or clear those notes.";
      }
      try {
        getUsageMap(imported, tripImportedQtyUsed[trip.id] || {}, trip.importedMaterialUsage || {});
      } catch (error) {
        return error instanceof Error ? error.message : "Invalid PO quantity used.";
      }
      return "";
    }

    if (noMaterials && manualText) {
      return 'Clear the materials entered or uncheck "No materials used".';
    }
    if (!noMaterials && !manualText) {
      return 'Enter materials used or check "No materials used on this trip".';
    }
    return "";
  }

  function renderTripMaterialsEditor(tripId: string) {
    const latestTrip = trips.find((item) => item.id === tripId);
    const materialsText = tripMaterialsText[tripId] ??
      latestTrip?.manualMaterialsNotes ??
      manualMaterialsToText(latestTrip?.materials || tripMaterials[tripId]);
    const importedMaterials = getImportedMaterialChips(
      latestTrip?.materials || tripMaterials[tripId],
    );
    const noMaterialsUsed = Boolean(tripNoMaterialsUsed[tripId]);
    const importedDraft = tripImportedQtyUsed[tripId] || {};
    const savedUsage = latestTrip?.importedMaterialUsage || {};
    const hasImported = importedMaterials.length > 0;
    const reviewSignature = supplierReviewSignature(importedMaterials, importedDraft, savedUsage);
    const isReviewed = poReviewConfirmation[tripId] === reviewSignature;
    const extraChoice = additionalMaterialChoice[tripId];

    return (
      <Paper variant="outlined" sx={{ p: 1.25, borderRadius: 1 }}>
        <Stack spacing={1}>
          <Typography variant="subtitle1" fontWeight={700}>
            Materials Used
          </Typography>

          {importedMaterials.length > 0 ? (
            <Paper variant="outlined" sx={{ p: 1.25, borderRadius: 1 }}>
              <Stack spacing={0.75}>
                <Typography variant="subtitle2" fontWeight={700}>
                  Supplier PO Materials — Imported Automatically
                </Typography>
                {importedMaterials.map((material, index) => {
                  const key = supplierUsageKey(material, index);
                  const purchased = Number(material.qty);
                  const selected = Object.prototype.hasOwnProperty.call(importedDraft, key)
                    ? importedDraft[key] : Object.prototype.hasOwnProperty.call(savedUsage, key)
                    ? savedUsage[key] : material.qtyUsed ?? purchased;
                  const used = selected === "" ? NaN : Number(selected);
                  const invalid = !Number.isFinite(used) || used < 0 || used > purchased;
                  return (
                    <Box key={key}>
                      <Typography variant="body2" sx={{ overflowWrap: "anywhere" }}>
                        {formatSingleMaterialLine(material)}
                      </Typography>
                      <Chip
                        size="small"
                        color={material.reviewStatus === "pending" ? "warning" : "success"}
                        variant="outlined"
                        label={[material.supplierName || "Supplier", material.poCode ? `PO ${material.poCode}` : "", material.reviewStatus === "pending" ? "Needs Review" : ""].filter(Boolean).join(" • ")}
                      />
                      <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 1, mb: 1 }}>
                        <TextField label="Purchased" size="small" value={purchased} disabled sx={{ width: 100 }} />
                        <TextField label="Quantity Used" size="small" type="number" value={selected}
                          error={invalid} inputProps={{ min: 0, max: purchased, step: "any" }}
                          onChange={e => {
                            setTripImportedQtyUsed(prev => ({ ...prev,
                              [tripId]: { ...(prev[tripId] || {}), [key]: e.target.value },
                            }));
                            setPoReviewConfirmation(prev => ({ ...prev, [tripId]: "" }));
                          }} sx={{ width: 135 }} />
                        <TextField label="Unused" size="small" disabled
                          value={invalid ? "—" : Number((purchased - used).toFixed(4))} sx={{ width: 90 }} />
                      </Stack>
                    </Box>
                  );
                })}
                <Typography variant="caption" color="text.secondary">
                  Purchase quantities are locked. Only Quantity Used can be adjusted. Unused quantities stay on the purchase record.
                </Typography>
                <FormControlLabel
                  control={<Checkbox checked={isReviewed} onChange={(e) =>
                    setPoReviewConfirmation(prev => ({
                      ...prev,
                      [tripId]: e.target.checked ? reviewSignature : "",
                    }))
                  } />}
                  label="I reviewed the PO materials and confirmed the quantities actually used."
                />
              </Stack>
            </Paper>
          ) : null}

          {hasImported ? (
            <>
              <Divider sx={{ my: 1 }} />
              <Typography variant="subtitle2" fontWeight={700}>
                2. Additional Materials Used
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Did you use any additional materials not already listed on the PO?
              </Typography>
              <RadioGroup
                value={extraChoice || ""}
                onChange={(e) => {
                  setAdditionalMaterialChoice(prev => ({
                    ...prev, [tripId]: e.target.value as "yes" | "none",
                  }));
                }}
              >
                <FormControlLabel value="yes" control={<Radio />} label="Yes — I used additional materials" />
                <FormControlLabel value="none" control={<Radio />} label="No — No additional materials used" />
              </RadioGroup>
              {extraChoice === "yes" ? (
                <TextField
                  label="Additional Materials / Parts Used"
                  multiline
                  minRows={4}
                  value={materialsText}
                  onChange={(e) => setTripMaterialsText(prev => ({
                    ...prev, [tripId]: e.target.value,
                  }))}
                  placeholder={"Example: 2 angle stops from truck stock\n1 supply line"}
                  helperText="List only materials not already accounted for on the imported PO."
                  error={!materialsText.trim()}
                />
              ) : null}
              {extraChoice === "none" && materialsText.trim() ? (
                <Alert severity="warning" variant="outlined">
                  Additional materials are already listed. Select Yes to retain them,
                  or clear the list before confirming none were used.
                  <TextField
                    fullWidth multiline minRows={2} sx={{ mt: 1 }}
                    label="Existing additional materials"
                    value={materialsText}
                    onChange={(e) => setTripMaterialsText(prev => ({
                      ...prev, [tripId]: e.target.value,
                    }))}
                  />
                </Alert>
              ) : null}
              {!extraChoice ? (
                <Alert severity="info" variant="outlined">
                  Select Yes or No above before closing this trip.
                </Alert>
              ) : null}
            </>
          ) : (
            <>
              <Typography variant="subtitle2" fontWeight={700}>
                Materials Used
              </Typography>
              <FormControlLabel
                control={<Checkbox checked={noMaterialsUsed}
                  onChange={(e) => setTripNoMaterialsUsed(prev => ({
                    ...prev, [tripId]: e.target.checked,
                  }))} />}
                label="No materials used on this trip"
              />
              {noMaterialsUsed ? (
                <>
                  <Alert severity={materialsText.trim() ? "warning" : "success"} variant="outlined">
                    {materialsText.trim()
                      ? "Materials were already entered. Uncheck No materials used, or clear the list below."
                      : "You confirmed no materials were used on this trip."}
                  </Alert>
                  {materialsText.trim() ? (
                    <TextField
                      label="Existing materials (clear to confirm none)"
                      multiline minRows={2}
                      value={materialsText}
                      onChange={(e) => setTripMaterialsText(prev => ({
                        ...prev, [tripId]: e.target.value,
                      }))}
                    />
                  ) : null}
                </>
              ) : (
                <TextField
                  label="Materials / Parts Used"
                  multiline minRows={5}
                  value={materialsText}
                  onChange={(e) => setTripMaterialsText(prev => ({
                    ...prev, [tripId]: e.target.value,
                  }))}
                  placeholder={"Example:\nAngle stop\nWax ring\nPVC fittings"}
                  helperText="Enter materials used, or explicitly check No materials used."
                />
              )}
            </>
          )}
        </Stack>
      </Paper>
    );
  }

  function resetQuickAddServiceLocationForm() {
    setQuickServiceLabel("");
    setQuickServiceAddressSearch("");
    setQuickServiceAddressLine1("");
    setQuickServiceAddressLine2("");
    setQuickServiceCity("");
    setQuickServiceState("");
    setQuickServicePostalCode("");
    setQuickServiceNotes("");
    setQuickServiceAddressSource("manual");
  }

  function markQuickServiceAddressManual() {
    setQuickServiceAddressSource((current) =>
      current === "google_places" ? "manual" : current,
    );
  }

  function handleQuickServiceGoogleAddressSelected(
    selection: GoogleAddressSelectionLike,
  ) {
    setQuickServiceAddressSearch(selection.formattedAddress || "");
    setQuickServiceAddressLine1(selection.addressLine1 || "");
    setQuickServiceAddressLine2(selection.addressLine2 || "");
    setQuickServiceCity(selection.city || "");
    setQuickServiceState(selection.state || "");
    setQuickServicePostalCode(selection.postalCode || "");
    setQuickServiceAddressSource("google_places");
  }

  function openEditLocationDialog() {
    if (!ticket) return;

    setLocationErr("");
    setLocationOk("");
    setQuickAddMode(false);
    resetQuickAddServiceLocationForm();

    const currentServiceAddressId = safeStr(ticket.serviceAddressId);
    const fallbackMatch =
      customerServiceAddresses.find(
        (addr) =>
          safeStr(addr.addressLine1) === safeStr(ticket.serviceAddressLine1) &&
          safeStr(addr.city) === safeStr(ticket.serviceCity) &&
          safeStr(addr.state) === safeStr(ticket.serviceState) &&
          safeStr(addr.postalCode) === safeStr(ticket.servicePostalCode),
      ) || null;

    setSelectedServiceAddressId(
      currentServiceAddressId || fallbackMatch?.id || "",
    );

    setShowEditLocationDialog(true);
  }

  function applyServiceAddressToTicketState(
    address: CustomerServiceAddressOption,
    updatedAt: string,
  ) {
    setTicket((prev) =>
      prev
        ? {
            ...prev,
            serviceAddressId: address.id,
            serviceAddressLabel: address.label || "Service Address",
            serviceAddressLine1: address.addressLine1 || "",
            serviceAddressLine2: address.addressLine2 || undefined,
            serviceCity: address.city || "",
            serviceState: address.state || "",
            servicePostalCode: address.postalCode || "",
            updatedAt,
          }
        : prev,
    );
  }

  async function handleSaveTicketOverview() {
    if (!canDispatch || !ticket?.id) return;

    if (ticket.status === "invoiced") {
      setTicketEditErr("Invoiced tickets are locked and cannot be edited.");
      return;
    }

    setTicketEditErr("");
    setTicketEditOk("");
    setTicketEditSaving(true);

    try {
      const hours = Number(ticketEstimatedHoursEdit);

      if (!Number.isFinite(hours) || hours < 1) {
        setTicketEditErr("Estimated duration must be at least 1 hour.");
        return;
      }

      if (!Number.isInteger(hours * 2)) {
        setTicketEditErr("Estimated duration must use 0.5 hour increments.");
        return;
      }

      const estimatedDurationMinutes = Math.round(hours * 60);

      const summary = ticketIssueSummaryEdit.trim();
      if (!summary) {
        setTicketEditErr("Issue summary is required.");
        return;
      }

      const nextStatus = ticketStatusEdit as TicketStatus;
      const guard = getLocalManualTicketStatusError({
        nextStatus,
        currentStatus: ticket.status,
        trips,
      });

      if (guard) {
        setTicketEditErr(guard);
        return;
      }

      const now = nowIso();
      const overviewActivityDetails = [
        ticket.status !== nextStatus
          ? `Status: ${formatTicketStatus(ticket.status)} → ${formatTicketStatus(nextStatus)}`
          : "",
        Number(ticket.estimatedDurationMinutes || 0) !==
        estimatedDurationMinutes
          ? `Estimated duration: ${Math.max(1, Number(ticket.estimatedDurationMinutes || 60) / 60)} hr → ${hours} hr`
          : "",
        String(ticket.issueSummary || "").trim() !== summary
          ? "Issue summary updated"
          : "",
        String(ticket.issueDetails || "").trim() !==
        ticketIssueDetailsEdit.trim()
          ? "Issue details updated"
          : "",
      ].filter(Boolean);

      const ticketRef = doc(db, "serviceTickets", ticket.id);

      /*
       * Office lifecycle correction: Completed -> Follow Up.
       *
       * Do not only change the ticket status here. If the latest completed trip
       * still says outcome=resolved, the lifecycle reconciler can later decide
       * the ticket is Completed again. Keep the ticket and source trip aligned
       * in one batch so Follow Up remains authoritative until a real lifecycle
       * action resolves/closes it.
       */
      if (ticket.status === "completed" && nextStatus === "follow_up") {
        const latestCompletedTrip = getLatestCompletedTripForLifecycle(trips);

        if (!latestCompletedTrip) {
          setTicketEditErr(
            "This completed ticket does not have a completed trip to reopen as Follow Up.",
          );
          return;
        }

        if (hasOpenTrips(trips)) {
          setTicketEditErr(
            "This ticket already has an open trip. Finish or cancel that trip before correcting the completed ticket to Follow Up.",
          );
          return;
        }

        const batch = writeBatch(db);
        const activityRef = doc(
          collection(db, "serviceTickets", ticket.id, "activity"),
        );

        batch.update(doc(db, "trips", latestCompletedTrip.id), {
          outcome: "follow_up",
          readyToBillAt: null,
          updatedAt: now,
          updatedByUid: myUid || null,
        });

        batch.update(
          ticketRef,
          stripUndefined({
            status: "follow_up",
            issueSummary: summary,
            estimatedDurationMinutes,
            issueDetails: ticketIssueDetailsEdit.trim() || null,
            billing: null,
            followUpClosure: null,
            lifecycleReconciledAt: null,
            ...getTicketAuditFields(now),
          }),
        );

        const correctionActivityEntry: ServiceTicketActivityEntry = {
          id: activityRef.id,
          type: "service_ticket_reopened_follow_up",
          title: "Ticket Corrected to Follow Up",
          description:
            "Office corrected a completed service ticket to Follow Up. The latest completed trip outcome was updated to match so the ticket remains in Follow Up until explicitly resolved or closed.",
          details: [
            `Source trip: ${latestCompletedTrip.id}`,
            `Previous trip outcome: ${
              String(latestCompletedTrip.outcome || "resolved").trim() ||
              "resolved"
            }`,
            ...overviewActivityDetails.filter(
              (detail) => !String(detail).startsWith("Status:"),
            ),
          ],
          createdAt: now,
          createdByUid: myUid || null,
          createdByName: appUser?.displayName || "System",
          createdByRole: appUser?.role || null,
        };

        batch.set(activityRef, {
          type: correctionActivityEntry.type,
          title: correctionActivityEntry.title,
          description: correctionActivityEntry.description,
          details: correctionActivityEntry.details,
          createdAt: now,
          createdByUid: correctionActivityEntry.createdByUid,
          createdByName: correctionActivityEntry.createdByName,
          createdByRole: correctionActivityEntry.createdByRole,
        });

        await batch.commit();

        const nextTrips = trips.map((trip) =>
          trip.id === latestCompletedTrip.id
            ? {
                ...trip,
                outcome: "follow_up",
                readyToBillAt: null,
                updatedAt: now,
                updatedByUid: myUid || null,
              }
            : trip,
        );

        setTrips(nextTrips);
        setTicket((prev) =>
          prev
            ? {
                ...prev,
                status: "follow_up",
                issueSummary: summary,
                estimatedDurationMinutes,
                issueDetails: ticketIssueDetailsEdit.trim() || undefined,
                billing: null,
                followUpClosure: null,
                ...getTicketAuditFields(now),
              }
            : prev,
        );
        setTicketStatusEdit("follow_up");
        setTicketEstimatedHoursEdit(String(hours));
        setActivityEntries((prev) => [correctionActivityEntry, ...prev]);
        setTicketEditOk(
          "Ticket corrected to Follow Up. It will stay in Follow Up until the follow-up is explicitly resolved or closed.",
        );
        return;
      }

      if (nextStatus === "cancelled") {
        const today = isoTodayLocal();

        const linkedTripsById = new Map<string, TripDoc>();

        const linkedTripQueries = [
          query(
            collection(db, "trips"),
            where("link.serviceTicketId", "==", ticket.id),
          ),
          query(
            collection(db, "trips"),
            where("serviceTicketId", "==", ticket.id),
          ),
        ];

        const linkedTripSnaps = await Promise.all(
          linkedTripQueries.map(async (qTrips) => {
            try {
              return await getDocs(qTrips);
            } catch {
              return null;
            }
          }),
        );

        for (const snap of linkedTripSnaps) {
          if (!snap) continue;

          for (const tripDoc of snap.docs) {
            const data = tripDoc.data() as any;
            const mappedTrip = mapTripLikeFromDoc({
              id: tripDoc.id,
              data: () => data,
            });

            linkedTripsById.set(tripDoc.id, mappedTrip);
          }
        }

        const plannedTripsToDelete = Array.from(
          linkedTripsById.values(),
        ).filter((trip) => {
          const status = normalizeTripStatus(trip.status);
          const type = String(trip.type || "")
            .trim()
            .toLowerCase();
          const tripDate = String(trip.date || "").trim();

          return (
            type === "service" &&
            status === "planned" &&
            (!tripDate || tripDate >= today)
          );
        });

        const plannedTripIdsToDelete = new Set(
          plannedTripsToDelete.map((trip) => trip.id),
        );

        const batch = writeBatch(db);

        batch.update(
          ticketRef,
          stripUndefined({
            status: "cancelled",
            issueSummary: summary,
            estimatedDurationMinutes,
            issueDetails: ticketIssueDetailsEdit.trim() || null,
            assignedTechnicianId: null,
            assignedTechnicianName: null,
            primaryTechnicianId: null,
            secondaryTechnicianId: null,
            secondaryTechnicianName: null,
            helperIds: null,
            helperNames: null,
            assignedTechnicianIds: null,
            scheduledDate: null,
            scheduledStartTime: null,
            scheduledEndTime: null,
            scheduledTimeWindow: null,
            scheduledTripId: null,
            activeTripId: null,
            cancelledAt: now,
            cancelledByUid: myUid || null,
            ...getTicketAuditFields(now),
          }),
        );

        for (const plannedTrip of plannedTripsToDelete) {
          batch.delete(doc(db, "trips", plannedTrip.id));
        }

        const activityRef = doc(
          collection(db, "serviceTickets", ticket.id, "activity"),
        );

        const activityEntry: ServiceTicketActivityEntry = {
          id: activityRef.id,
          type: "service_ticket_cancelled",
          title: "Service Ticket Cancelled",
          description:
            plannedTripsToDelete.length > 0
              ? "Service ticket was cancelled and future planned service trips were removed from the schedule."
              : "Service ticket was cancelled.",
          details: [
            `Cancelled ticket: ${ticket.id}`,
            `Deleted planned trips: ${plannedTripsToDelete.length}`,
            ...plannedTripsToDelete.map(
              (trip) =>
                `${trip.date || "No date"} ${trip.startTime || "—"}-${
                  trip.endTime || "—"
                } • Trip ${trip.id}`,
            ),
          ],
          createdAt: now,
          createdByName: appUser?.displayName || "System",
          createdByRole: appUser?.role || null,
        };

        batch.set(activityRef, {
          type: activityEntry.type,
          title: activityEntry.title,
          description: activityEntry.description,
          details: activityEntry.details,
          createdAt: now,
          createdByUid: myUid || null,
          createdByName: activityEntry.createdByName,
          createdByRole: activityEntry.createdByRole,
        });

        await batch.commit();

        const nextTrips = trips.filter(
          (trip) => !plannedTripIdsToDelete.has(trip.id),
        );

        setTrips(nextTrips);

        setAvailabilityTripsByDate((prev) => {
          const nextByDate = { ...prev };

          for (const plannedTrip of plannedTripsToDelete) {
            const date = String(plannedTrip.date || "").trim();
            if (!date) continue;

            nextByDate[date] = (nextByDate[date] || []).filter(
              (item) => item.id !== plannedTrip.id,
            );
          }

          return nextByDate;
        });

        setTicket((prev) =>
          prev
            ? {
                ...prev,
                status: "cancelled",
                issueSummary: summary,
                estimatedDurationMinutes,
                issueDetails: ticketIssueDetailsEdit.trim() || undefined,
                assignedTechnicianId: undefined,
                assignedTechnicianName: undefined,
                primaryTechnicianId: undefined,
                secondaryTechnicianId: undefined,
                secondaryTechnicianName: undefined,
                helperIds: undefined,
                helperNames: undefined,
                assignedTechnicianIds: undefined,
                ...getTicketAuditFields(now),
              }
            : prev,
        );

        setActivityEntries((prev) => [activityEntry, ...prev]);
        setTicketEstimatedHoursEdit(String(hours));
        setTicketEditOk(
          plannedTripsToDelete.length > 0
            ? `Ticket cancelled. Removed ${plannedTripsToDelete.length} future planned trip${
                plannedTripsToDelete.length === 1 ? "" : "s"
              }.`
            : "Ticket cancelled.",
        );

        return;
      }

      await updateDoc(ticketRef, {
        status: nextStatus,
        issueSummary: summary,
        estimatedDurationMinutes,
        issueDetails: ticketIssueDetailsEdit.trim() || null,
        ...getTicketAuditFields(now),
      });

      setTicket((prev) =>
        prev
          ? {
              ...prev,
              status: nextStatus,
              issueSummary: summary,
              estimatedDurationMinutes,
              issueDetails: ticketIssueDetailsEdit.trim() || undefined,
              ...getTicketAuditFields(now),
            }
          : prev,
      );

      setTicketEstimatedHoursEdit(String(hours));

      if (overviewActivityDetails.length > 0) {
        await logServiceTicketActivity({
          type: "service_ticket_overview_updated",
          title: "Ticket Overview Updated",
          description:
            "Issue summary, details, status, or estimated duration was updated.",
          details: overviewActivityDetails,
          createdAt: now,
        });
      }

      setTicketEditOk("Ticket updated.");
    } catch (err: unknown) {
      setTicketEditErr(
        err instanceof Error ? err.message : "Failed to update ticket.",
      );
    } finally {
      setTicketEditSaving(false);
    }
  }

  async function handleSaveSelectedServiceLocation() {
    if (!ticket?.id || !ticket.customerId || !canDispatch) return;

    if (ticket.status === "invoiced") {
      setLocationErr(
        "Invoiced tickets are locked and location cannot be changed.",
      );
      return;
    }

    const selected = customerServiceAddresses.find(
      (addr) => addr.id === selectedServiceAddressId,
    );

    if (!selected) {
      setLocationErr("Select a service location.");
      return;
    }

    setLocationErr("");
    setLocationOk("");
    setLocationSaving(true);

    try {
      const now = nowIso();

      await updateDoc(doc(db, "serviceTickets", ticket.id), {
        serviceAddressId: selected.id,
        serviceAddressLabel: selected.label || "Service Address",
        serviceAddressLine1: selected.addressLine1 || "",
        serviceAddressLine2: selected.addressLine2 || null,
        serviceCity: selected.city || "",
        serviceState: selected.state || "",
        servicePostalCode: selected.postalCode || "",
        ...getTicketAuditFields(now),
      });

      applyServiceAddressToTicketState(selected, now);
      await logServiceTicketActivity({
        type: "service_location_updated",
        title: "Service Location Updated",
        description: "Service address was updated on this ticket.",
        details: [
          selected.label ? `Label: ${selected.label}` : "",
          buildInlineAddress(
            selected.addressLine1,
            selected.addressLine2,
            selected.city,
            selected.state,
            selected.postalCode,
          ),
        ],
        createdAt: now,
      });
      setLocationOk("Service location updated.");
      setShowEditLocationDialog(false);
    } catch (err: unknown) {
      setLocationErr(
        err instanceof Error
          ? err.message
          : "Failed to update service location.",
      );
    } finally {
      setLocationSaving(false);
    }
  }

  async function handleQuickAddAndUseServiceLocation() {
    if (!ticket?.id || !ticket.customerId || !canDispatch) return;

    if (ticket.status === "invoiced") {
      setLocationErr(
        "Invoiced tickets are locked and location cannot be changed.",
      );
      return;
    }

    const line1 = quickServiceAddressLine1.trim();
    const city = quickServiceCity.trim();
    const state = quickServiceState.trim();
    const postalCode = quickServicePostalCode.trim();

    if (!line1) {
      setLocationErr("Address line 1 is required.");
      return;
    }

    if (!city) {
      setLocationErr("City is required.");
      return;
    }

    if (!state) {
      setLocationErr("State is required.");
      return;
    }

    if (!postalCode) {
      setLocationErr("Postal code is required.");
      return;
    }

    setLocationErr("");
    setLocationOk("");
    setLocationSaving(true);

    try {
      const now = nowIso();

      const customerRef = doc(db, "customers", ticket.customerId);
      const customerSnap = await getDoc(customerRef);

      if (!customerSnap.exists()) {
        throw new Error("Customer not found.");
      }

      const customerData = customerSnap.data() as any;
      const existingAddresses: CustomerServiceAddressOption[] = Array.isArray(
        customerData.serviceAddresses,
      )
        ? customerData.serviceAddresses
        : [];

      const nextAddress: CustomerServiceAddressOption = {
        id: createId(),
        label: quickServiceLabel.trim() || undefined,
        addressLine1: line1,
        addressLine2: quickServiceAddressLine2.trim() || null,
        city,
        state,
        postalCode,
        notes: quickServiceNotes.trim() || null,
        active: true,
        isPrimary:
          existingAddresses.filter((addr) => addr.active !== false).length ===
          0,
        source: quickServiceAddressSource || "manual",
        createdAt: now,
        updatedAt: now,
      };

      const nextAddresses = [...existingAddresses, nextAddress];

      const nextAddressesForFirestore = nextAddresses.map((addr) => ({
        ...addr,
        label: addr.label ?? null,
        addressLine2: addr.addressLine2 ?? null,
        notes: addr.notes ?? null,
        source: addr.source ?? null,
      }));

      await updateDoc(customerRef, {
        serviceAddresses: nextAddressesForFirestore,
        updatedAt: now,
      });

      await updateDoc(doc(db, "serviceTickets", ticket.id), {
        serviceAddressId: nextAddress.id,
        serviceAddressLabel: nextAddress.label || "Service Address",
        serviceAddressLine1: nextAddress.addressLine1 || "",
        serviceAddressLine2: nextAddress.addressLine2 || null,
        serviceCity: nextAddress.city || "",
        serviceState: nextAddress.state || "",
        servicePostalCode: nextAddress.postalCode || "",
        ...getTicketAuditFields(now),
      });

      setCustomerServiceAddresses((prev) =>
        [...prev, nextAddress].sort(
          (a, b) =>
            Number(Boolean(b.isPrimary)) - Number(Boolean(a.isPrimary)) ||
            safeStr(a.label).localeCompare(safeStr(b.label)),
        ),
      );

      setSelectedServiceAddressId(nextAddress.id);
      applyServiceAddressToTicketState(nextAddress, now);

      await logServiceTicketActivity({
        type: "service_location_added",
        title: "Service Location Added",
        description:
          "A new customer service address was added and applied to this ticket.",
        details: [
          nextAddress.label ? `Label: ${nextAddress.label}` : "",
          buildInlineAddress(
            nextAddress.addressLine1,
            nextAddress.addressLine2,
            nextAddress.city,
            nextAddress.state,
            nextAddress.postalCode,
          ),
        ],
        createdAt: now,
      });

      resetQuickAddServiceLocationForm();
      setQuickAddMode(false);
      setShowEditLocationDialog(false);
      setLocationOk("Service location added and applied to ticket.");
    } catch (err: unknown) {
      setLocationErr(
        err instanceof Error ? err.message : "Failed to add service location.",
      );
    } finally {
      setLocationSaving(false);
    }
  }

  async function handleCreateTrip(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!ticket || !canDispatch) return;
    if (ticket.status === "invoiced") {
      setTripSaveError(
        "Invoiced tickets are locked and cannot receive new trips.",
      );
      return;
    }

    setTripSaveError("");
    setTripSaveSuccess("");

    if (isTicketTerminal(ticket.status)) {
      setTripSaveError(
        "Completed or cancelled tickets cannot receive new trips.",
      );
      return;
    }

    if (hasOpenTrips(trips)) {
      setTripSaveError(
        "This ticket already has an open trip. Complete or cancel it before scheduling another.",
      );
      return;
    }

    const remoteOpenTrips = await findOpenTripsForTicketId(ticket.id);
    if (remoteOpenTrips.length > 0) {
      setTripSaveError(
        `This ticket already has an open trip in Firestore (${remoteOpenTrips[0].date} ${remoteOpenTrips[0].startTime}-${remoteOpenTrips[0].endTime}). Refresh and use that trip instead.`,
      );
      return;
    }

    if (!tripDate.trim()) {
      setTripSaveError("Trip date is required.");
      return;
    }

    if (!tripPrimaryTechUid.trim()) {
      setTripSaveError("Lead field worker is required.");
      return;
    }

    if (
      !tripStartTime.trim() ||
      !tripEndTime.trim() ||
      tripEndTime <= tripStartTime
    ) {
      setTripSaveError("Enter a valid start and end time.");
      return;
    }

    if (tripUseDefaultHelper) {
      try {
        if (!createDailyCrew.ready) throw new Error("Daily crew is still loading.");
        const latest = resolveDailyHelpers({ date: tripDate, primaryUid: tripPrimaryTechUid,
          secondaryUid: tripSecondaryTechUid, helpers: helperCandidates, overrides: await fetchDailyCrewOverrides(tripDate) });
        if (latest.length > 2 || !sameHelperSlots(latest, tripHelperUid, tripSecondaryHelperUid))
          throw new Error("Daily crew changed or exceeds two helper slots. Review crew before saving.");
      } catch (e) { setTripSaveError(e instanceof Error ? e.message : "Could not verify daily crew."); return; }
    }
    const freshDayTrips = await loadAvailabilityTripsForDate(tripDate);

    const latestDispatchConflicts = collectDispatchOverrideConflicts({
      members: buildCrewSelections({
        primaryTechUid: tripPrimaryTechUid,
        secondaryTechUid: tripSecondaryTechUid,
        helperUid: tripHelperUid,
        secondaryHelperUid: tripSecondaryHelperUid,
      }),
      date: tripDate,
      timeWindow: tripTimeWindow,
      startTime: tripStartTime,
      endTime: tripEndTime,
      dayTrips: freshDayTrips,
      ptoRequests,
      holidayNames: getHolidayNamesForDate(companyHolidays, tripDate),
      holidayOverrideEnabled: tripHolidayOverride,
    });

    if (latestDispatchConflicts.hardMessages.length > 0) {
      setTripSaveError(latestDispatchConflicts.hardMessages[0]);
      return;
    }

    if (latestDispatchConflicts.softMessages.length > 0) {
      if (!tripDispatchOverrideEnabled) {
        setTripSaveError(
          "This selection overlaps another scheduled or in-progress trip. Enable Dispatch Override to save it as a planned trip.",
        );
        return;
      }

      if (!tripDispatchOverrideReason.trim()) {
        setTripSaveError("Dispatch Override reason is required.");
        return;
      }
    }

    setTripSaving(true);

    try {
      const now = nowIso();
      const helperUid = tripHelperUid.trim() || "";
      const secondaryTechUid = tripSecondaryTechUid.trim() || "";
      const secondaryHelperUid = tripSecondaryHelperUid.trim() || "";

      const primaryName =
        findTechName(tripPrimaryTechUid) || "Unnamed Field Worker";
      const primaryRole = findFieldWorkerRole(tripPrimaryTechUid);
      const helperName = helperUid
        ? findHelperName(helperUid) || "Unnamed Helper"
        : null;
      const secondaryTechName = secondaryTechUid
        ? findTechName(secondaryTechUid) || "Unnamed Technician"
        : null;
      const secondaryHelperName = secondaryHelperUid
        ? findHelperName(secondaryHelperUid) || "Unnamed Helper"
        : null;

      const dispatchOverride =
        latestDispatchConflicts.softMessages.length > 0
          ? ({
              enabled: true,
              reason: tripDispatchOverrideReason.trim(),
              createdAt: now,
              createdByUid: appUser?.uid || null,
              createdByName: appUser?.displayName || null,
              conflictTypes: latestDispatchConflicts.softConflictTypes,
              conflictTripIds: latestDispatchConflicts.softTripIds,
            } satisfies DispatchOverrideInfo)
          : null;

      const payload = {
        active: true,
        type: "service",
        status: "planned",
        date: tripDate,
        timeWindow: tripTimeWindow,
        startTime: tripStartTime,
        endTime: tripEndTime,
        billableHours: null,
        noMaterialsUsed: false,
        dispatchOverride,
        crew: {
          primaryTechUid: tripPrimaryTechUid,
          primaryTechName: primaryName,
          primaryTechRole: primaryRole,
          helperUid: helperUid || null,
          helperName,
          helperRole: helperUid
            ? ((helperCandidates.find((h) => h.uid === helperUid)?.laborRole ||
                "helper") as FieldWorkerRole)
            : null,
          secondaryTechUid: secondaryTechUid || null,
          secondaryTechName,
          secondaryTechRole: secondaryTechUid
            ? findFieldWorkerRole(secondaryTechUid)
            : null,
          secondaryHelperUid: secondaryHelperUid || null,
          secondaryHelperName,
          secondaryHelperRole: secondaryHelperUid
            ? ((helperCandidates.find((h) => h.uid === secondaryHelperUid)
                ?.laborRole || "helper") as FieldWorkerRole)
            : null,
        },
        crewConfirmed: null,
        link: {
          serviceTicketId: ticket.id,
          projectId: null,
          projectStageKey: null,
        },
        notes: tripNotes.trim() || null,
        cancelReason: null,
        timerState: "not_started",
        actualStartAt: null,
        actualEndAt: null,
        startedByUid: null,
        endedByUid: null,
        pauseBlocks: [],
        actualMinutes: null,
        workNotes: null,
        resolutionNotes: null,
        followUpNotes: null,
        materials: [],
        outcome: null,
        readyToBillAt: null,
        createdAt: now,
        createdByUid: appUser?.uid || null,
        updatedAt: now,
        updatedByUid: appUser?.uid || null,
      };

      const createdRef = await addDoc(collection(db, "trips"), payload as any);
      const createdTrip: TripDoc = { id: createdRef.id, ...(payload as any) };

      const nextTrips = [...trips, createdTrip].sort((a, b) => {
        const byDate = String(a.date || "").localeCompare(String(b.date || ""));
        if (byDate !== 0) return byDate;
        return String(a.startTime || "").localeCompare(
          String(b.startTime || ""),
        );
      });

      const helperIds = helperUid ? [helperUid] : [];
      const helperNames = helperName ? [helperName] : [];

      const assignedTechnicianIds = [tripPrimaryTechUid];
      if (secondaryTechUid && secondaryTechUid !== tripPrimaryTechUid) {
        assignedTechnicianIds.push(secondaryTechUid);
      }
      if (helperUid && !assignedTechnicianIds.includes(helperUid)) {
        assignedTechnicianIds.push(helperUid);
      }
      if (
        secondaryHelperUid &&
        !assignedTechnicianIds.includes(secondaryHelperUid)
      ) {
        assignedTechnicianIds.push(secondaryHelperUid);
      }

      const nextStatus = deriveNextTicketStatus(nextTrips);

      await updateDoc(doc(db, "serviceTickets", ticket.id), {
        status: nextStatus,
        assignedTechnicianId: tripPrimaryTechUid,
        assignedTechnicianName: primaryName,
        primaryTechnicianId: tripPrimaryTechUid,
        secondaryTechnicianId: secondaryTechUid || null,
        secondaryTechnicianName: secondaryTechUid ? secondaryTechName : null,
        helperIds: helperIds.length ? helperIds : null,
        helperNames: helperNames.length ? helperNames : null,
        assignedTechnicianIds,
        ...getTicketAuditFields(now),
      });

      await logServiceTicketActivity({
        type: "service_trip_scheduled",
        title: "Trip Scheduled",
        description: `Scheduled for ${formatTripDateLabel(tripDate)} (${formatTripWindow(tripTimeWindow)}) with ${primaryName}.`,
        details: [
          `Time: ${formatTripTimeRange(tripStartTime, tripEndTime)}`,
          helperName ? `Helper: ${helperName}` : "",
          secondaryTechName ? `Secondary tech: ${secondaryTechName}` : "",
          secondaryHelperName ? `Secondary helper: ${secondaryHelperName}` : "",
          dispatchOverride?.enabled
            ? `Dispatch override: ${dispatchOverride.reason || "Enabled"}`
            : "",
          tripNotes.trim() ? `Notes: ${tripNotes.trim()}` : "",
          `Trip: ${createdRef.id}`,
        ],
        createdAt: now,
      });

      setTicket((prev) =>
        prev
          ? {
              ...prev,
              status: nextStatus,
              assignedTechnicianId: tripPrimaryTechUid,
              assignedTechnicianName: primaryName,
              primaryTechnicianId: tripPrimaryTechUid,
              secondaryTechnicianId: secondaryTechUid || undefined,
              secondaryTechnicianName: secondaryTechName || undefined,
              helperIds: helperIds.length ? helperIds : undefined,
              helperNames: helperNames.length ? helperNames : undefined,
              assignedTechnicianIds,
              ...getTicketAuditFields(now),
            }
          : prev,
      );

      setTicketStatusEdit(nextStatus);
      setTrips(nextTrips);
      setAvailabilityTripsByDate((prev) => ({
        ...prev,
        [tripDate]: [...(prev[tripDate] || []), createdTrip],
      }));
      setTripWorkNotes((prev) => ({ ...prev, [createdTrip.id]: "" }));
      setTripResolutionNotes((prev) => ({ ...prev, [createdTrip.id]: "" }));
      setTripFollowUpNotes((prev) => ({ ...prev, [createdTrip.id]: "" }));
      setTripMaterials((prev) => ({ ...prev, [createdTrip.id]: [] }));
      setTripMaterialsText((prev) => ({ ...prev, [createdTrip.id]: "" }));
      setTripNoMaterialsUsed((prev) => ({ ...prev, [createdTrip.id]: false }));
      setFinishModeByTrip((prev) => ({ ...prev, [createdTrip.id]: "none" }));
      setHelperConfirmedByTrip((prev) => ({ ...prev, [createdTrip.id]: true }));
      setSeparateRequestChoiceByTrip((prev) => ({
        ...prev,
        [createdTrip.id]: "no",
      }));
      setSeparateRequestDescriptionByTrip((prev) => ({
        ...prev,
        [createdTrip.id]: "",
      }));
      setTripSaveSuccess(
        dispatchOverride
          ? `Trip scheduled with Dispatch Override. Ticket status is now ${formatTicketStatus(nextStatus)}.`
          : `Trip scheduled. Ticket status is now ${formatTicketStatus(nextStatus)}.`,
      );
      setTripNotes("");
      setTripHolidayOverride(false);
      setTripDispatchOverrideEnabled(false);
      setTripDispatchOverrideReason("");
    } catch (err: unknown) {
      setTripSaveError(
        err instanceof Error ? err.message : "Failed to create trip.",
      );
    } finally {
      setTripSaving(false);
    }
  }

async function handleStartTrip(trip: TripDoc) {
  if (!canStartTripRole || !myUid) return;

  const role = normalizeRole(appUser?.role);

  const canStartForCrew =
    role === "admin" ||
    role === "dispatcher" ||
    role === "manager";

  const isAssignedWorker = canCurrentUserActOnTrip(trip);

  if (!isAssignedWorker && !canStartForCrew) {
    setTripErr(trip.id, "You are not assigned to this trip.");
    return;
  }

  const startCrew = trip.crewConfirmed || trip.crew || null;
  const assignedCrewUids = crewUidsFromCrew(startCrew);

  if (assignedCrewUids.length === 0) {
    setTripErr(trip.id, "This trip does not have an assigned crew.");
    return;
  }

  /*
   * Field employees start their own worker timer.
   * Admin, dispatcher, and manager users who are not assigned to the trip
   * start the trip on behalf of the first assigned crew member.
   *
   * actorUid remains the logged-in user for audit history.
   */
  const workerUid =
    isAssignedWorker && isUidOnTripCrew(myUid, startCrew)
      ? myUid
      : assignedCrewUids[0];

  const workerState = getWorkerTimerStatus(trip, workerUid);
  const status = normalizeTripStatus(trip.status);

  if (
    status === "complete" ||
    status === "cancelled" ||
    workerState === "running"
  ) {
    setTripErr(trip.id, "This trip is not in a startable state.");
    return;
  }

  const ptoStartBlockMessage = getCrewPtoStartBlockMessage({
    crew: startCrew,
    date: trip.date || isoTodayLocal(),
    ptoRequests,
  });

  if (ptoStartBlockMessage) {
    setTripErr(trip.id, ptoStartBlockMessage);
    return;
  }

  setTripErr(trip.id, "");
  setTripOk(trip.id, "");
  setTripSavingFlag(trip.id, true);

  try {
    const result = await switchWorkerToTrip({
      db,
      tripId: trip.id,
      workerUid,
      actorUid: myUid,
      actorName: appUser?.displayName || null,
      actorRole: appUser?.role || null,
      startWholeCrewWhenTripNotStarted:
        canStartForCrew && !isAssignedWorker,
      syncLinkedServiceTicket: true,
    });

    const now = result.stamp;

    const nextTrips = trips.map((t) =>
      t.id === trip.id
        ? {
            ...t,
            status: "in_progress",
            timerState: result.timerState,
            workerTimers: result.workerTimers,
            actualStartAt: t.actualStartAt || now,
            actualEndAt: null,
            startedByUid: t.startedByUid || myUid,
            crewConfirmed: t.crewConfirmed || t.crew || null,
            updatedAt: now,
            updatedByUid: myUid,
          }
        : t,
    );

    setTrips(nextTrips);

    setAvailabilityTripsByDate((prev) => ({
      ...prev,
      [trip.date]: nextTrips.filter((t) => t.date === trip.date),
    }));

    setFinishModeByTrip((prev) => ({
      ...prev,
      [trip.id]: "none",
    }));

    const nextStatus = deriveNextTicketStatus(nextTrips);

    if (result.linkedServiceTicketUpdated) {
      setTicket((prev) =>
        prev
          ? {
              ...prev,
              status: "in_progress",
              activeTripId: trip.id,
              updatedAt: now,
              updatedByUid: myUid,
              updatedByName: getCurrentAuditName(),
              updatedByRole: appUser?.role || null,
            }
          : prev,
      );
      setTicketStatusEdit("in_progress");
    } else if (ticket?.id && nextStatus !== ticket.status) {
      await persistTicketStatus(nextStatus, now);
    }

    const startedForCrew = workerUid !== myUid;
    const crewLabel = getTripCrewLabel(trip);

    await logServiceTicketActivity({
      type:
        workerState === "paused"
          ? "service_trip_resumed"
          : "service_trip_started",
      title: workerState === "paused" ? "Trip Resumed" : "Trip Started",
      description:
        workerState === "paused"
          ? startedForCrew
            ? "Service trip was resumed for the assigned crew."
            : "Employee resumed this service trip."
          : startedForCrew
            ? "Service trip was started for the assigned crew."
            : "Trip was started in the field.",
      details: [
        `Started by: ${appUser?.displayName || myUid}`,
        startedForCrew && crewLabel ? `Crew: ${crewLabel}` : "",
        `Time: ${formatTripTimeRange(trip.startTime, trip.endTime)}`,
        `Trip: ${trip.id}`,
      ].filter(Boolean),
      createdAt: now,
    });

    setTripOk(
      trip.id,
      workerState === "paused"
        ? startedForCrew
          ? "Trip resumed for crew."
          : "Resumed."
        : startedForCrew
          ? "Trip started for crew."
          : "Trip started.",
    );
  } catch (err: unknown) {
    setTripErr(
      trip.id,
      err instanceof Error ? err.message : "Failed to start trip.",
    );
  } finally {
    setTripSavingFlag(trip.id, false);
  }
}

  async function handlePauseTrip(trip: TripDoc) {
    if (!canWorkTrip || !myUid) return;

    const controlsWholeCrew = canControlServiceCrew;

    if (!controlsWholeCrew && !canCurrentUserActOnTrip(trip)) {
      setTripErr(trip.id, "You are not assigned to this trip.");
      return;
    }

    setTripErr(trip.id, "");
    setTripOk(trip.id, "");
    setTripSavingFlag(trip.id, true);

    try {
      const result = controlsWholeCrew
        ? await pauseAllWorkersOnTrip({
            db,
            tripId: trip.id,
            actorUid: myUid,
            actorName: appUser?.displayName || null,
            actorRole: appUser?.role || null,
            syncLinkedServiceTicket: true,
          })
        : await pauseWorkerOnTrip({
            db,
            tripId: trip.id,
            workerUid: myUid,
            actorUid: myUid,
            actorName: appUser?.displayName || null,
            actorRole: appUser?.role || null,
            syncLinkedServiceTicket: true,
          });

      setTrips((prev) =>
        prev.map((t) =>
          t.id === trip.id
            ? {
                ...t,
                timerState: result.timerState,
                workerTimers: result.workerTimers,
                updatedAt: result.stamp || nowIso(),
                updatedByUid: myUid,
              }
            : t,
        ),
      );

      await logServiceTicketActivity({
        type: "service_trip_paused",
        title: "Trip Paused",
        description: controlsWholeCrew
          ? "The assigned crew's trip timers were paused by an administrator."
          : `${appUser?.displayName || "Employee"} paused their trip timer.`,
        details: [
          controlsWholeCrew
            ? `Paused by: ${appUser?.displayName || myUid}`
            : "",
          controlsWholeCrew ? `Crew: ${getTripCrewLabel(trip)}` : "",
          `Trip: ${trip.id}`,
        ].filter(Boolean),
        createdAt: result.stamp || nowIso(),
      });

      setTripOk(
        trip.id,
        controlsWholeCrew ? "Trip paused for crew." : "Paused.",
      );
    } catch (err: unknown) {
      setTripErr(
        trip.id,
        err instanceof Error ? err.message : "Failed to pause trip.",
      );
    } finally {
      setTripSavingFlag(trip.id, false);
    }
  }

  async function handleResumeTrip(trip: TripDoc) {
    if (!canWorkTrip || !myUid) return;

    const controlsWholeCrew = canControlServiceCrew;

    if (!controlsWholeCrew && !canCurrentUserActOnTrip(trip)) {
      setTripErr(trip.id, "You are not assigned to this trip.");
      return;
    }

    const resumeCrew = trip.crewConfirmed || trip.crew || null;
    const ptoResumeBlockMessage = getCrewPtoStartBlockMessage({
      crew: resumeCrew,
      date: trip.date || isoTodayLocal(),
      ptoRequests,
    });

    if (ptoResumeBlockMessage) {
      setTripErr(trip.id, ptoResumeBlockMessage);
      return;
    }

    setTripErr(trip.id, "");
    setTripOk(trip.id, "");
    setTripSavingFlag(trip.id, true);

    try {
      const result = await resumeAllWorkersOnTrip({
        db,
        tripId: trip.id,
        actorUid: myUid,
        actorName: appUser?.displayName || null,
        actorRole: appUser?.role || null,
        syncLinkedServiceTicket: true,
      });

      setTrips((prev) =>
        prev.map((t) =>
          t.id === trip.id
            ? {
                ...t,
                status: "in_progress",
                timerState: result.timerState,
                workerTimers: result.workerTimers,
                updatedAt: result.stamp,
                updatedByUid: myUid,
              }
            : t,
        ),
      );

      await logServiceTicketActivity({
        type: "service_trip_resumed",
        title: "Trip Resumed",
        description: `${appUser?.displayName || "Employee"} resumed the assigned crew's trip timers.`,
        details: [
          `Resumed by: ${appUser?.displayName || myUid}`,
          `Crew: ${getTripCrewLabel(trip)}`,
          `Timers started/resumed: ${
            Array.isArray(result.startedCrewUids)
              ? result.startedCrewUids.length
              : 0
          }`,
          `Trip: ${trip.id}`,
        ].filter(Boolean),
        createdAt: result.stamp,
      });

      setTripOk(trip.id, "Trip resumed for assigned crew.");
    } catch (err: unknown) {
      setTripErr(
        trip.id,
        err instanceof Error ? err.message : "Failed to resume trip.",
      );
    } finally {
      setTripSavingFlag(trip.id, false);
    }
  }

  async function handleSaveWorkNotes(trip: TripDoc) {
    if (!canWorkTrip || !myUid) return;

    if (!canCurrentUserActOnTrip(trip)) {
      setTripErr(trip.id, "You are not assigned to this trip.");
      return;
    }

    setTripSavingFlag(trip.id, true);
    setTripErr(trip.id, "");
    setTripOk(trip.id, "");

    try {
      const now = nowIso();
      const value = String(tripWorkNotes[trip.id] || "").trim();

      await updateDoc(doc(db, "trips", trip.id), {
        workNotes: value || null,
        updatedAt: now,
        updatedByUid: myUid,
      });

      setTrips((prev) =>
        prev.map((t) =>
          t.id === trip.id ? { ...t, workNotes: value || null } : t,
        ),
      );

      setTripOk(trip.id, "Notes saved.");
    } catch (err: unknown) {
      setTripErr(
        trip.id,
        err instanceof Error ? err.message : "Failed to save notes.",
      );
    } finally {
      setTripSavingFlag(trip.id, false);
    }
  }

  async function finishTrip(trip: TripDoc, mode: "resolved" | "follow_up") {
    if (!canWorkTrip || !myUid) return;

    if (!canCurrentUserActOnTrip(trip)) {
      setTripErr(trip.id, "You are not assigned to this trip.");
      return;
    }

    if (!canFinishTrip(trip.status, trip.timerState)) {
      setTripErr(trip.id, "This trip is not ready to finish.");
      return;
    }

    setTripSavingFlag(trip.id, true);
    setTripErr(trip.id, "");
    setTripOk(trip.id, "");

    try {
      const now = nowIso();
      const followNotes = String(tripFollowUpNotes[trip.id] || "").trim();
      const resolutionNotes = String(tripResolutionNotes[trip.id] || "").trim();
      const workPerformed = String(tripWorkNotes[trip.id] || "").trim();

      if (mode === "follow_up" && !workPerformed) {
        throw new Error("Describe the work performed on this visit before completing as Follow Up.");
      }

      if (mode === "follow_up" && !followNotes) {
        throw new Error("Follow Up requires follow-up notes.");
      }
      if (mode === "resolved" && !resolutionNotes) {
        throw new Error("Resolved requires resolution notes.");
      }

      const separateRequestChoice =
        separateRequestChoiceByTrip[trip.id] || "no";
      const separateRequestDescription = String(
        separateRequestDescriptionByTrip[trip.id] || "",
      ).trim();
      const shouldCreateSeparateServiceRequest =
        mode === "resolved" && separateRequestChoice === "yes";

      if (shouldCreateSeparateServiceRequest && !separateRequestDescription) {
        throw new Error(
          "Brief issue description is required for the new service ticket.",
        );
      }

      // A separate service request is another manual ticket creation path.
      // Validate before changing the original trip or writing payroll entries.
      const separateCreatorName = [
        appUser?.displayName,
        employeeProfiles.find((profile) => safeStr(profile.userUid) === myUid)?.displayName,
        authUser?.displayName,
        authUser?.email,
        appUser?.email,
      ].map(knownCreatorName).find(Boolean) || "";
      const separateCreatorRole = safeStr(appUser?.role);
      if (shouldCreateSeparateServiceRequest && (
        authLoading || !appUser || appUser.active === false ||
        authUser?.uid !== myUid || auth.currentUser?.uid !== myUid ||
        !separateCreatorName || !separateCreatorRole
      )) {
        throw new Error("Your signed-in identity could not be verified for the new service ticket. Refresh or sign in again before completing this visit.");
      }

      const materialsError = getMaterialsCloseoutError(trip);
      if (materialsError) throw new Error(materialsError);
      const materialsText = String(tripMaterialsText[trip.id] || "").trim();
      const hasImportedMaterials = getImportedMaterialChips(trip.materials || tripMaterials[trip.id]).length > 0;
      const extraChoice = additionalMaterialChoice[trip.id];
      const importedUsageChanges = tripImportedQtyUsed[trip.id] || {};
      const importedUsage = getUsageMap(tripMaterials[trip.id] || trip.materials || [],
        importedUsageChanges, trip.importedMaterialUsage || {});
      const noMaterialsUsed = hasImportedMaterials
        ? extraChoice === "none" && Object.values(importedUsage).every(qty => qty === 0)
        : Boolean(tripNoMaterialsUsed[trip.id]);
      if (noMaterialsUsed && materialsText) {
        throw new Error(
          'There are technician material notes entered. Uncheck "No materials used" or clear the notes intentionally before completing the trip.',
        );
      }
      // This initial check is only for immediate UI validation; the final
      // materials are re-evaluated from the live trip INSIDE the transaction.
      const materialCheck = validateTripMaterialsCapture({
        materials: tagMaterialUsage(parseMaterialsText(materialsText, tripMaterials[trip.id]), importedUsage),
        noMaterialsUsed,
      });

      // Read the latest pause history before finalizing. A stale React trip
      // snapshot can omit a pause/resume written from another device.
      const latestSnap = await getDoc(doc(db, "trips", trip.id));
      if (!latestSnap.exists()) throw new Error("Trip no longer exists.");
      const latestTrip = mapTripLikeFromDoc(latestSnap);
      if (!canDispatch && !canCurrentUserActOnTrip(latestTrip)) {
        throw new Error("You are no longer assigned to this trip. Refresh the page.");
      }
      // Do not reject a stale page snapshot here: the authoritative materials
      // validation happens in the transaction against the latest trip record.
      if (!canFinishTrip(latestTrip.status, latestTrip.timerState)) {
        throw new Error("Trip was already completed or its status changed. Refresh and try again.");
      }
      const pauseBlocks = (latestTrip.pauseBlocks || []).map((block) => ({
        ...block,
        endAt: block.endAt || now,
      }));
      let timerTripForCloseout = latestTrip;
      const crewTimeDrafts = crewTimeAdjustmentsByTrip[trip.id] || {};
      for (const [workerUid, draft] of Object.entries(crewTimeDrafts)) {
        const adjustedTimers = applyWorkerParticipationAdjustment({
          trip: timerTripForCloseout,
          workerUid,
          effectiveJoinedAt: dateTimeLocalToIso(draft.startLocal),
          effectiveLeftAt: dateTimeLocalToIso(draft.endLocal),
          adjustedAt: now,
          actorUid: myUid || null,
          actorName: appUser?.displayName || null,
          actorRole: appUser?.role || null,
        });
        timerTripForCloseout = {
          ...timerTripForCloseout,
          workerTimers: adjustedTimers,
        };
      }
      const completedWorkerTimers = completeAllWorkerTimers(
        timerTripForCloseout,
        now,
        myUid,
      );
      const completionMs = new Date(now).getTime();

      // Raw timer duration is retained for audit, but is NEVER the payroll
      // source after the technician confirms the service closeout hours.
      const timerElapsedMinutes = activeMinutesForCloseout(
        timerTripForCloseout,
        null,
        completedWorkerTimers,
        completionMs,
      );

      if (!trip.date) {
        throw new Error("Trip is missing date; cannot create time entries.");
      }
      if (!timerElapsedMinutes || timerElapsedMinutes <= 0) {
        throw new Error("Trip duration is 0 minutes; no time entry created.");
      }

      const closeoutHours = getSubmittedServiceHours(
        trip.id,
        timerElapsedMinutes,
      );
      // Canonical actual minutes follow the confirmed worked hours. The raw
      // timer remains available separately in timerElapsedMinutes/workerTimers.
      const actualMinutes = Math.round(closeoutHours * 60);
      const hoursToUse = Object.prototype.hasOwnProperty.call(hoursOverrideByTrip, trip.id)
        ? Math.max(1, closeoutHours)
        : getDefaultBillableHours(timerElapsedMinutes); // Preserve customer billing rounding.
      const hoursAdjusted =
        Math.abs(closeoutHours - getDefaultServicePayrollHours(timerElapsedMinutes)) >
        0.000001;

      const crewConfirmed = applyHelperConfirmation(
        (latestTrip?.crewConfirmed ??
          trip.crewConfirmed ??
          null) as TripCrew | null,
        trip.id,
      );
      const crewFallback = applyHelperConfirmation(
        (latestTrip?.crew ?? trip.crew ?? null) as TripCrew | null,
        trip.id,
      );
      const finalCrew = crewConfirmed || crewFallback || null;

      const crewMembers = crewMembersFromTrip({
        crewConfirmed: finalCrew,
        crew: finalCrew,
        workerTimers: completedWorkerTimers,
      });
      if (!crewMembers.length) {
        throw new Error("No crew members found on trip.");
      }

      // The lead's submitted closeout remains authoritative for the service
      // call. Mid-trip additions/removals use their own participation timer so
      // nobody is paid for time before joining or after leaving.
      const completedTimerSnapshot = {
        ...timerTripForCloseout,
        workerTimers: completedWorkerTimers,
        actualEndAt: now,
      };
      const payrollHoursByUid = Object.fromEntries(
        crewMembers.map((member) => {
          const timer = completedWorkerTimers[member.uid];
          const usesIndividualWindow = Boolean(
            timer?.addedMidTrip || (timer?.leftAt && timer.leftAt !== now),
          );
          const individualMinutes = usesIndividualWindow
            ? getWorkerTimerMinutesAt(
                completedTimerSnapshot,
                member.uid,
                completionMs,
              )
            : null;
          const payrollHours =
            individualMinutes == null
              ? closeoutHours
              : getPartialServicePayrollHours(individualMinutes);
          return [member.uid, payrollHours];
        }),
      ) as Record<string, number>;
      const participationTimerByUid = Object.fromEntries(
        crewMembers.map((member) => {
          const timer = completedWorkerTimers[member.uid];
          return [
            member.uid,
            Boolean(timer?.addedMidTrip || (timer?.leftAt && timer.leftAt !== now)),
          ];
        }),
      ) as Record<string, boolean>;
      const entryDate = trip.date;
      const { weekStartDate, weekEndDate } = getPayrollWeekBounds(entryDate);

      // Prepare billing and payroll BEFORE committing the completion. Core records
      // are committed together, or none are committed. Deterministic time-entry IDs
      // and a status guard prevent double-completion on concurrent devices.
      const committedTrips = trips.map((t) => t.id === trip.id ? {
        ...latestTrip,
        status: "complete", timerState: "complete", actualEndAt: now,
        endedByUid: myUid, pauseBlocks, workerTimers: completedWorkerTimers,
        actualMinutes, billableHours: hoursToUse, outcome: mode,
        closeoutHours, timerElapsedMinutes, submittedHoursAuthoritative: true,
        hoursSource: "submitted_closeout", hoursAdjusted,
        crewHoursByUid: payrollHoursByUid,
        workNotes: workPerformed,
        resolutionNotes: mode === "resolved" ? resolutionNotes : null,
        followUpNotes: mode === "follow_up" ? followNotes : null,
        readyToBillAt: mode === "resolved" ? now : null,
        materials: materialCheck.cleaned, manualMaterialsNotes: materialsText,
        noMaterialsUsed, importedMaterialUsage: importedUsage,
        poMaterialsReviewedAtCloseout: hasImportedMaterials,
        additionalMaterialsDeclaration: hasImportedMaterials ? extraChoice : null,
        crewConfirmed: finalCrew,
        updatedAt: now,
      } : t);
      let committedStatus = deriveNextTicketStatus(committedTrips, mode);
      let committedBilling: BillingPacket | null = mode === "resolved" && committedStatus === "completed"
        ? buildBillingPacketFromResolvedTrips({trips: committedTrips, fallbackUpdatedAt: now})
        : null;
      const addressShort = [ticket?.serviceAddressLine1 || "", ticket?.serviceCity || "",
        ticket?.serviceState || "", ticket?.servicePostalCode || ""].filter(Boolean).join(", ");
      const completionActivityRef = ticket?.id
        ? doc(collection(db, "serviceTickets", ticket.id, "activity")) : null;
      const completionActivity: ServiceTicketActivityEntry = {
        id: completionActivityRef?.id || "", type: mode === "resolved"
          ? "service_trip_completed_resolved" : "service_trip_completed_follow_up",
        title: mode === "resolved" ? "Trip Completed" : "Follow Up Required",
        description: mode === "resolved" ? "Trip was completed as Resolved — Ready to Bill."
          : "Trip was completed with Follow Up required.",
        details: [
          `Confirmed crew hours: ${closeoutHours}`,
          `Billable hours: ${hoursToUse}`,
          `Raw timer: ${timerElapsedMinutes} min`,
          `Trip: ${trip.id}`,
        ],
        createdAt: now, createdByUid: myUid || null,
        createdByName: appUser?.displayName || "System",
        createdByRole: appUser?.role || null,
      };
      const tripRef = doc(db, "trips", trip.id);
      const ticketRef = ticket?.id ? doc(db, "serviceTickets", ticket.id) : null;
      const payrollRefs = crewMembers.map(member => ({
        member,
        entryRef: doc(db, "timeEntries", `trip_${trip.id}_${member.uid}`),
        sheetRef: doc(db, "weeklyTimesheets", buildWeeklyTimesheetId(member.uid, weekStartDate)),
      }));
      const savedMaterials: TripMaterial[] = await runTransaction(db, async (tx) => {
        // Firestore requires all transaction reads to precede all writes.
        const liveTripSnap = await tx.get(tripRef);
        if (!liveTripSnap.exists()) throw new Error("Trip no longer exists.");
        const liveTrip = liveTripSnap.data() as TripDoc;
        const crewSignature = (value?: TripCrew | null) => JSON.stringify([
          value?.primaryTechUid || null, value?.secondaryTechUid || null,
          value?.helperUid || null, value?.secondaryHelperUid || null,
        ]);
        const timerSignature = (timers?: WorkerTimersByUid | null) => JSON.stringify(
          Object.entries(timers || {}).sort(([a], [b]) => a.localeCompare(b)).map(([uid, timer]) => [
            uid, timer.status, timer.startedAt, timer.endedAt || null, timer.updatedAt,
            timer.leftAt || null, timer.transferredLeadToUid || null,
          ]),
        );
        if (crewSignature(liveTrip.crew) !== crewSignature(latestTrip.crew) ||
            crewSignature(liveTrip.crewConfirmed) !== crewSignature(latestTrip.crewConfirmed) ||
            timerSignature(liveTrip.workerTimers) !== timerSignature(latestTrip.workerTimers)) {
          throw new Error("Crew or timers changed during closeout. Refresh and review payroll before completing.");
        }
        if (!canFinishTrip(liveTrip.status, liveTrip.timerState)) {
          throw new Error("Trip has already been completed or changed. Refresh the page.");
        }
        const liveTicketSnap = ticketRef ? await tx.get(ticketRef) : null;
        if (liveTicketSnap?.exists() && ["invoiced", "cancelled"].includes(String(liveTicketSnap.data().status))) {
          throw new Error("Ticket is locked or cancelled.");
        }
        const existingEntries = await Promise.all(payrollRefs.map(item => tx.get(item.entryRef)));
        const existingSheets = await Promise.all(payrollRefs.map(item => tx.get(item.sheetRef)));

        // OCR could finish at any time while this closeout is open. Merge its
        // latest imported rows INSIDE the same transaction as the closeout.
        const liveImported = getImportedMaterialChips(liveTrip.materials || []);
        if (liveImported.length !== (hasImportedMaterials ? getImportedMaterialChips(trip.materials || tripMaterials[trip.id]).length : 0)) {
          throw new Error("Supplier materials changed while closing. Review the updated PO quantities and try again.");
        }
        if (liveImported.length > 0) {
          const liveSignature = supplierReviewSignature(liveImported, importedUsageChanges, liveTrip.importedMaterialUsage || {});
          if (poReviewConfirmation[trip.id] !== liveSignature) {
            throw new Error("Supplier PO items changed. Reconfirm the quantities actually used.");
          }
        }
        const liveUsage = getUsageMap(liveTrip.materials || [],
          importedUsageChanges, liveTrip.importedMaterialUsage || {});
        const liveNoMaterialsUsed = liveImported.length > 0
          ? extraChoice === "none" && Object.values(liveUsage).every(qty => qty === 0)
          : noMaterialsUsed;
        const liveCheck = validateTripMaterialsCapture({
          materials: tagMaterialUsage(parseMaterialsText(materialsText, liveTrip.materials), liveUsage),
          noMaterialsUsed: liveNoMaterialsUsed,
        });
        if (!liveCheck.ok) throw new Error(liveCheck.message);
        const completedLiveTrip: TripDoc = {
          ...liveTrip,
          id: trip.id,
          status: "complete",
          timerState: "complete",
          outcome: mode,
          actualEndAt: now,
          readyToBillAt: mode === "resolved" ? now : null,
          materials: liveCheck.cleaned,
          manualMaterialsNotes: materialsText,
          noMaterialsUsed: liveNoMaterialsUsed,
          importedMaterialUsage: liveUsage,
          poMaterialsReviewedAtCloseout: liveImported.length > 0,
          additionalMaterialsDeclaration: liveImported.length > 0 ? extraChoice : null,
          billableHours: hoursToUse,
          actualMinutes,
          closeoutHours,
          workNotes: workPerformed,
          resolutionNotes: mode === "resolved" ? resolutionNotes : null,
          followUpNotes: mode === "follow_up" ? followNotes : null,
          updatedAt: now,
        };
        const finalTripList = trips.map((existingTrip) =>
          existingTrip.id === trip.id ? completedLiveTrip : existingTrip,
        );
        committedStatus = deriveNextTicketStatus(finalTripList, mode);
        committedBilling = mode === "resolved" && committedStatus === "completed"
          ? preserveBillingMaterialsOnRebuild(
              buildBillingPacketFromResolvedTrips({
                trips: finalTripList,
                fallbackUpdatedAt: now,
              })!,
              liveTicketSnap?.exists()
                ? normalizeBillingPacket(liveTicketSnap.data().billing)
                : null,
              new Set((completedLiveTrip.materials || [])
                .filter(m => (m.imported || m.source === "supplier_invoice") &&
                  Number(m.qtyUsed ?? m.qty) === 0 && m.supplierLineKey)
                .map(m => String(m.supplierLineKey))),
            )
          : null;

        tx.update(tripRef, stripUndefined({
          status: "complete",
          timerState: "complete",
          actualEndAt: now,
          endedByUid: myUid,
          pauseBlocks,
          workerTimers: completedWorkerTimers,
          actualMinutes,
          billableHours: hoursToUse,
          closeoutHours,
          timerElapsedMinutes,
          submittedHoursAuthoritative: true,
          hoursSource: "submitted_closeout",
          hoursAdjusted,
          crewHoursByUid: payrollHoursByUid,
          workNotes: workPerformed,
          resolutionNotes: mode === "resolved" ? resolutionNotes : null,
          followUpNotes: mode === "follow_up" ? followNotes : null,
          outcome: mode,
          readyToBillAt: mode === "resolved" ? now : null,
          materials: liveCheck.cleaned,
          manualMaterialsNotes: materialsText,
          noMaterialsUsed: liveNoMaterialsUsed,
          importedMaterialUsage: liveUsage,
          poMaterialsReviewedAtCloseout: liveImported.length > 0,
          additionalMaterialsDeclaration: liveImported.length > 0 ? extraChoice : null,
          crewConfirmed: finalCrew,
          updatedAt: now,
          updatedByUid: myUid,
        }));
        payrollRefs.forEach(({member, entryRef, sheetRef}, index) => {
          const oldEntry = existingEntries[index].exists() ? existingEntries[index].data() as ExistingTimeEntry : null;
          const oldSheet = existingSheets[index].exists() ? existingSheets[index].data() : null;
          const hoursGenerated = payrollHoursByUid[member.uid] ?? closeoutHours;
          const hoursLocked = Boolean(oldEntry?.hoursLocked);
          const hoursToWrite = hoursLocked ? Number(oldEntry?.hours ?? hoursGenerated) : hoursGenerated;
          const timesheetId = buildWeeklyTimesheetId(member.uid, weekStartDate);
          tx.set(sheetRef, stripUndefined({
            employeeId: member.uid, employeeName: member.name, employeeRole: member.role,
            weekStartDate, weekEndDate, status: oldSheet?.status || "draft",
            createdAt: oldSheet?.createdAt || now,
            createdByUid: oldSheet?.createdByUid || myUid || null,
            updatedAt: now, updatedByUid: myUid || null,
          }), {merge: true});
          tx.set(entryRef, stripUndefined({
            employeeId: member.uid, employeeName: member.name, employeeRole: member.role,
            entryDate, weekStartDate, weekEndDate, timesheetId,
            category: "service_ticket", payType: "regular",
            // A helper is paid and included in labor cost, but their time must
            // never inflate customer billable hours.
            billable: member.role !== "helper" && member.role !== "apprentice",
            source: "trip_completion", hours: hoursToWrite, hoursSource: hoursGenerated,
            hoursOrigin: participationTimerByUid[member.uid]
              ? "crew_participation_timer"
              : "submitted_closeout",
            closeoutHours,
            timerElapsedMinutes, hoursAdjusted,
            hoursLocked, tripId: trip.id, serviceTicketId: trip.link?.serviceTicketId || ticket?.id || null,
            projectId: trip.link?.projectId || null, projectStageKey: trip.link?.projectStageKey || null,
            displayTitle: ticket?.customerDisplayName || "Customer",
            displaySubtitle: ticket?.issueSummary || "Service Ticket",
            outcome: mode, entryStatus: "draft",
            notes: [`Title: ${ticket?.customerDisplayName || "Customer"}`,
              `Detail: ${ticket?.issueSummary || "Service Ticket"}`,
              `Address: ${addressShort}`, `Outcome: ${mode === "resolved" ? "Resolved" : "Follow Up"}`,
              `Trip: ${trip.id}`].join("\n"),
            createdAt: oldEntry?.createdAt || now,
            createdByUid: oldEntry?.createdByUid || myUid || null,
            updatedAt: now, updatedByUid: myUid || null,
          }), {merge: true});
        });
        if (ticketRef && liveTicketSnap?.exists()) {
          tx.update(ticketRef, stripUndefined({
            status: committedStatus, billing: committedBilling,
            ...getTicketAuditFields(now),
          }));
        }
        if (completionActivityRef) tx.set(completionActivityRef, stripUndefined(completionActivity));

        // Return the materials actually committed to Firestore. This is always
        // a TripMaterial[] because invalid closeout materials throw above.
        return liveCheck.cleaned;
      });
      if (ticketRef) {
        setTicket(prev => prev ? { ...prev, status: committedStatus,
          billing: committedBilling, ...getTicketAuditFields(now) } : prev);
        setTicketStatusEdit(committedStatus);
      }
      if (completionActivityRef) setActivityEntries(prev => [completionActivity, ...prev]);

      const nextTrips = trips.map((t) =>
        t.id === trip.id
          ? {
              ...t,
              status: "complete",
              timerState: "complete",
              actualEndAt: now,
              endedByUid: myUid,
              pauseBlocks,
              workerTimers: completedWorkerTimers,
              actualMinutes,
              billableHours: hoursToUse,
              closeoutHours,
              timerElapsedMinutes,
              submittedHoursAuthoritative: true,
              hoursSource: "submitted_closeout",
              hoursAdjusted,
              crewHoursByUid: payrollHoursByUid,
              workNotes: workPerformed,
              resolutionNotes: mode === "resolved" ? resolutionNotes : null,
              followUpNotes: mode === "follow_up" ? followNotes : null,
              outcome: mode,
              readyToBillAt: mode === "resolved" ? now : null,
              materials: savedMaterials,
              manualMaterialsNotes: materialsText,
              noMaterialsUsed,
              importedMaterialUsage: importedUsage,
              poMaterialsReviewedAtCloseout: hasImportedMaterials,
              additionalMaterialsDeclaration: hasImportedMaterials ? extraChoice : null,
              crewConfirmed: finalCrew,
            }
          : t,
      );

      setTrips(nextTrips);
      setTripMaterials((prev) => ({
        ...prev,
        [trip.id]: savedMaterials,
      }));
      setTripMaterialsText((prev) => ({
        ...prev,
        [trip.id]: materialsText,
      }));
      setAvailabilityTripsByDate((prev) => ({
        ...prev,
        [trip.date]: nextTrips.filter((t) => t.date === trip.date),
      }));
      setFinishModeByTrip((prev) => ({ ...prev, [trip.id]: "none" }));

      let createdSeparateTicket: { id: string; summary: string } | null = null;

      if (shouldCreateSeparateServiceRequest && ticket?.id) {
        const newTicketSummary =
          separateRequestDescription.length > 90
            ? `${separateRequestDescription.slice(0, 87).trimEnd()}…`
            : separateRequestDescription;

        const newTicketRef = await addDoc(
          collection(db, "serviceTickets"),
          stripUndefined({
            customerId: ticket.customerId || "",
            customerDisplayName: ticket.customerDisplayName || "Customer",
            serviceAddressId: ticket.serviceAddressId || null,
            serviceAddressLabel: ticket.serviceAddressLabel || null,
            serviceAddressLine1: ticket.serviceAddressLine1 || "",
            serviceAddressLine2: ticket.serviceAddressLine2 || null,
            serviceCity: ticket.serviceCity || "",
            serviceState: ticket.serviceState || "",
            servicePostalCode: ticket.servicePostalCode || "",
            issueSummary: newTicketSummary,
            issueDetails: separateRequestDescription,
            status: "new" satisfies TicketStatus,
            estimatedDurationMinutes: 60,
            assignedTechnicianId: null,
            assignedTechnicianName: null,
            primaryTechnicianId: null,
            secondaryTechnicianId: null,
            secondaryTechnicianName: null,
            helperIds: null,
            helperNames: null,
            assignedTechnicianIds: null,
            active: true,
            source: "field_separate_request",
            sourceLabel: "Requested on-site during completed service visit",
            requestedDuringServiceTicketId: ticket.id,
            requestedDuringTripId: trip.id,
            requestedByUid: myUid,
            requestedByName: separateCreatorName,
            requestedByRole: separateCreatorRole,
            createdAt: now,
            createdByUid: myUid,
            createdByName: separateCreatorName,
            createdByRole: separateCreatorRole,
            updatedAt: now,
            updatedByUid: myUid,
            updatedByName: separateCreatorName,
            updatedByRole: separateCreatorRole,
          }),
        );

        createdSeparateTicket = {
          id: newTicketRef.id,
          summary: newTicketSummary,
        };

        const originalActivityRef = doc(
          collection(db, "serviceTickets", ticket.id, "activity"),
        );
        const newTicketActivityRef = doc(
          collection(db, "serviceTickets", newTicketRef.id, "activity"),
        );

        const originalActivityEntry: ServiceTicketActivityEntry = {
          id: originalActivityRef.id,
          type: "separate_service_request_created",
          title: "Separate Service Request Created",
          description:
            "Customer requested future work for a different issue while this ticket was being completed.",
          details: [
            `New ticket: ${newTicketRef.id}`,
            `New issue: ${separateRequestDescription}`,
          ],
          createdAt: now,
          createdByUid: myUid,
          createdByName: separateCreatorName,
          createdByRole: separateCreatorRole,
        };

        await Promise.all([
          setDoc(originalActivityRef, {
            type: originalActivityEntry.type,
            title: originalActivityEntry.title,
            description: originalActivityEntry.description,
            details: originalActivityEntry.details,
            createdAt: now,
            createdByUid: myUid,
            createdByName: originalActivityEntry.createdByName,
            createdByRole: originalActivityEntry.createdByRole,
          }),
          setDoc(newTicketActivityRef, {
            type: "created_from_completed_service_ticket",
            title: "Created From Completed Service Visit",
            description:
              "This ticket was created from the field after the customer requested a future visit for a separate issue.",
            details: [
              `Original ticket: ${ticket.id}`,
              `Original trip: ${trip.id}`,
              `Issue: ${separateRequestDescription}`,
            ],
            createdAt: now,
            createdByUid: myUid,
            createdByName: separateCreatorName,
            createdByRole: separateCreatorRole,
          }),
        ]);

        setActivityEntries((prev) => [originalActivityEntry, ...prev]);
      }

      closeMobileFinishSheet();

      setTripOk(
        trip.id,
        `${mode === "resolved" ? "Resolved" : "Follow Up logged"}. Billable hours: ${hoursToUse}.${
          createdSeparateTicket ? " New service ticket created." : ""
        }`,
      );

      if (isMobile) {
        setMobileCompletionResult({
          mode,
          originalTicketId: ticket?.id || "",
          newTicketId: createdSeparateTicket?.id || null,
          newTicketSummary: createdSeparateTicket?.summary || null,
        });
      }
    } catch (err: unknown) {
      setTripErr(
        trip.id,
        err instanceof Error ? err.message : "Failed to finish trip.",
      );
    } finally {
      setTripSavingFlag(trip.id, false);
    }
  }

  function openEditTrip(trip: TripDoc) {
    if (ticket?.status === "invoiced") return;
    if (!canEditTripSchedule(trip.status, trip.timerState)) return;

    setEditTripPrimaryTechUid(String(trip.crew?.primaryTechUid || ""));
    setEditTripSecondaryTechUid(String(trip.crew?.secondaryTechUid || ""));
    setEditTripHelperUid(String(trip.crew?.helperUid || ""));
    setEditTripSecondaryHelperUid(String(trip.crew?.secondaryHelperUid || ""));
    setEditTripHolidayOverride(false);
    setEditTripDispatchOverrideEnabled(Boolean(trip.dispatchOverride?.enabled));
    setEditTripDispatchOverrideReason(
      String(trip.dispatchOverride?.reason || ""),
    );

    // Existing trips preserve their saved crew unless the dispatcher opts in.
    setEditTripUseDefaultHelper(false);

    setEditTripId(trip.id);
    setEditTripDate(trip.date || isoTodayLocal());
    setEditTripTimeWindow((trip.timeWindow as TripTimeWindow) || "custom");
    setEditTripStartTime(trip.startTime || "08:00");
    setEditTripEndTime(trip.endTime || "12:00");
    setEditTripNotes(String(trip.notes || ""));
    setEditTripErr("");
  }

  async function handleSaveTripEdit() {
    if (!canDispatch || !editTripId || !ticket?.id) return;
    if (ticket.status === "invoiced") {
      setEditTripErr(
        "Invoiced tickets are locked and trip schedule cannot be edited.",
      );
      return;
    }

    const trip = trips.find((t) => t.id === editTripId);
    if (!trip) return;

    setEditTripErr("");
    setEditTripSaving(true);

    try {
      if (!canEditTripSchedule(trip.status, trip.timerState)) {
        throw new Error("Only planned trips can be edited.");
      }

      if (!editTripDate.trim()) {
        throw new Error("Trip date is required.");
      }

      if (!editTripPrimaryTechUid.trim()) {
        throw new Error("Lead field worker is required.");
      }

      if (
        !editTripStartTime.trim() ||
        !editTripEndTime.trim() ||
        editTripEndTime <= editTripStartTime
      ) {
        throw new Error("Enter a valid start and end time.");
      }

      if (editTripUseDefaultHelper) {
        if (!editDailyCrew.ready) throw new Error("Daily crew is still loading.");
        const latest = resolveDailyHelpers({ date: editTripDate, primaryUid: editTripPrimaryTechUid,
          secondaryUid: editTripSecondaryTechUid, helpers: helperCandidates, overrides: await fetchDailyCrewOverrides(editTripDate) });
        if (latest.length > 2 || !sameHelperSlots(latest, editTripHelperUid, editTripSecondaryHelperUid))
          throw new Error("Daily crew changed or exceeds two helper slots. Review crew before saving.");
      }
      const freshDayTrips = await loadAvailabilityTripsForDate(editTripDate);

      const latestDispatchConflicts = collectDispatchOverrideConflicts({
        members: buildCrewSelections({
          primaryTechUid: editTripPrimaryTechUid,
          secondaryTechUid: editTripSecondaryTechUid,
          helperUid: editTripHelperUid,
          secondaryHelperUid: editTripSecondaryHelperUid,
        }),
        date: editTripDate,
        timeWindow: editTripTimeWindow,
        startTime: editTripStartTime,
        endTime: editTripEndTime,
        dayTrips: freshDayTrips,
        ptoRequests,
        holidayNames: getHolidayNamesForDate(companyHolidays, editTripDate),
        holidayOverrideEnabled: editTripHolidayOverride,
        excludeTripId: trip.id,
      });

      if (latestDispatchConflicts.hardMessages.length > 0) {
        throw new Error(latestDispatchConflicts.hardMessages[0]);
      }

      if (latestDispatchConflicts.softMessages.length > 0) {
        if (!editTripDispatchOverrideEnabled) {
          throw new Error(
            "This selection overlaps another scheduled or in-progress trip. Enable Dispatch Override to save it as a planned trip.",
          );
        }

        if (!editTripDispatchOverrideReason.trim()) {
          throw new Error("Dispatch Override reason is required.");
        }
      }

      const now = nowIso();

      const helperUid = editTripHelperUid.trim() || "";
      const secondaryTechUid = editTripSecondaryTechUid.trim() || "";
      const secondaryHelperUid = editTripSecondaryHelperUid.trim() || "";

      const primaryName =
        findTechName(editTripPrimaryTechUid) || "Unnamed Field Worker";
      const primaryRole = findFieldWorkerRole(editTripPrimaryTechUid);
      const helperName = helperUid
        ? findHelperName(helperUid) || "Unnamed Helper"
        : null;
      const secondaryTechName = secondaryTechUid
        ? findTechName(secondaryTechUid) || "Unnamed Technician"
        : null;
      const secondaryHelperName = secondaryHelperUid
        ? findHelperName(secondaryHelperUid) || "Unnamed Helper"
        : null;

      const nextCrew: TripCrew = {
        primaryTechUid: editTripPrimaryTechUid || null,
        primaryTechName: editTripPrimaryTechUid ? primaryName : null,
        primaryTechRole: editTripPrimaryTechUid ? primaryRole : null,
        helperUid: helperUid || null,
        helperName,
        helperRole: helperUid
          ? ((helperCandidates.find((h) => h.uid === helperUid)?.laborRole ||
              "helper") as FieldWorkerRole)
          : null,
        secondaryTechUid: secondaryTechUid || null,
        secondaryTechName,
        secondaryTechRole: secondaryTechUid
          ? findFieldWorkerRole(secondaryTechUid)
          : null,
        secondaryHelperUid: secondaryHelperUid || null,
        secondaryHelperName,
        secondaryHelperRole: secondaryHelperUid
          ? ((helperCandidates.find((h) => h.uid === secondaryHelperUid)
              ?.laborRole || "helper") as FieldWorkerRole)
          : null,
      };

      const dispatchOverride =
        latestDispatchConflicts.softMessages.length > 0
          ? ({
              enabled: true,
              reason: editTripDispatchOverrideReason.trim(),
              createdAt: now,
              createdByUid: appUser?.uid || null,
              createdByName: appUser?.displayName || null,
              conflictTypes: latestDispatchConflicts.softConflictTypes,
              conflictTripIds: latestDispatchConflicts.softTripIds,
            } satisfies DispatchOverrideInfo)
          : null;

      await updateDoc(doc(db, "trips", trip.id), {
        date: editTripDate,
        timeWindow: editTripTimeWindow,
        startTime: editTripStartTime,
        endTime: editTripEndTime,
        crew: nextCrew,
        crewConfirmed: null,
        dispatchOverride,
        notes: editTripNotes.trim() || null,
        updatedAt: now,
        updatedByUid: myUid || null,
      });

      const helperIds = helperUid ? [helperUid] : [];
      const helperNames = helperName ? [helperName] : [];

      const assignedTechnicianIds = [editTripPrimaryTechUid];
      if (secondaryTechUid && secondaryTechUid !== editTripPrimaryTechUid) {
        assignedTechnicianIds.push(secondaryTechUid);
      }
      if (helperUid && !assignedTechnicianIds.includes(helperUid)) {
        assignedTechnicianIds.push(helperUid);
      }
      if (
        secondaryHelperUid &&
        !assignedTechnicianIds.includes(secondaryHelperUid)
      ) {
        assignedTechnicianIds.push(secondaryHelperUid);
      }

      await updateDoc(doc(db, "serviceTickets", ticket.id), {
        assignedTechnicianId: editTripPrimaryTechUid,
        assignedTechnicianName: primaryName,
        primaryTechnicianId: editTripPrimaryTechUid,
        secondaryTechnicianId: secondaryTechUid || null,
        secondaryTechnicianName: secondaryTechUid ? secondaryTechName : null,
        helperIds: helperIds.length ? helperIds : null,
        helperNames: helperNames.length ? helperNames : null,
        assignedTechnicianIds,
        ...getTicketAuditFields(now),
      });

      setTrips((prev) =>
        prev.map((t) =>
          t.id === trip.id
            ? {
                ...t,
                date: editTripDate,
                timeWindow: editTripTimeWindow,
                startTime: editTripStartTime,
                endTime: editTripEndTime,
                crew: nextCrew,
                crewConfirmed: null,
                dispatchOverride,
                notes: editTripNotes.trim() || null,
                updatedAt: now,
                updatedByUid: myUid || null,
              }
            : t,
        ),
      );

      setAvailabilityTripsByDate((prev) => {
        const nextByDate = { ...prev };
        nextByDate[trip.date] = (nextByDate[trip.date] || []).filter(
          (item) => item.id !== trip.id,
        );
        nextByDate[editTripDate] = [
          ...(nextByDate[editTripDate] || []).filter(
            (item) => item.id !== trip.id,
          ),
          {
            ...trip,
            date: editTripDate,
            timeWindow: editTripTimeWindow,
            startTime: editTripStartTime,
            endTime: editTripEndTime,
            crew: nextCrew,
            dispatchOverride,
          },
        ];
        return nextByDate;
      });

      setTicket((prev) =>
        prev
          ? {
              ...prev,
              assignedTechnicianId: editTripPrimaryTechUid,
              assignedTechnicianName: primaryName,
              primaryTechnicianId: editTripPrimaryTechUid,
              secondaryTechnicianId: secondaryTechUid || undefined,
              secondaryTechnicianName: secondaryTechName || undefined,
              helperIds: helperIds.length ? helperIds : undefined,
              helperNames: helperNames.length ? helperNames : undefined,
              assignedTechnicianIds,
              updatedAt: now,
            }
          : prev,
      );

      await logServiceTicketActivity({
        type: "service_trip_rescheduled",
        title: "Trip Rescheduled",
        description: `Trip changed from ${formatTripDateLabel(trip.date)} (${formatTripWindow(String(trip.timeWindow) as TripTimeWindow)}) to ${formatTripDateLabel(editTripDate)} (${formatTripWindow(editTripTimeWindow)}).`,
        details: [
          `Old time: ${formatTripTimeRange(trip.startTime, trip.endTime)}`,
          `New time: ${formatTripTimeRange(editTripStartTime, editTripEndTime)}`,
          `Lead field worker: ${primaryName} (${formatFieldWorkerRole(primaryRole)})`,
          helperName ? `Helper: ${helperName}` : "",
          dispatchOverride?.enabled
            ? `Dispatch override: ${dispatchOverride.reason || "Enabled"}`
            : "",
          `Trip: ${trip.id}`,
        ],
        createdAt: now,
      });

      setEditTripId(null);
      setEditTripDispatchOverrideEnabled(false);
      setEditTripDispatchOverrideReason("");
    } catch (err: unknown) {
      setEditTripErr(
        err instanceof Error ? err.message : "Failed to update trip.",
      );
    } finally {
      setEditTripSaving(false);
    }
  }

  async function handleSoftDeleteTrip(trip: TripDoc) {
    if (!canDispatch) return;

    if (ticket?.status === "invoiced") {
      alert("Invoiced tickets are locked and trips cannot be removed.");
      return;
    }

    if (!canCancelTrip(trip.status, trip.timerState)) {
      alert("Only planned trips can be removed.");
      return;
    }

    if (
      window.prompt(
        `Type DELETE to remove ${trip.date} ${trip.startTime}-${trip.endTime}`,
        "",
      ) !== "DELETE"
    ) {
      return;
    }

    setTripSavingFlag(trip.id, true);
    setTripErr(trip.id, "");
    setTripOk(trip.id, "");

    try {
      const now = nowIso();
      const tripRef = doc(db, "trips", trip.id);
      const ticketRef = ticket?.id
        ? doc(db, "serviceTickets", ticket.id)
        : null;

      const nextTrips = trips.filter((t) => t.id !== trip.id);
      const nextStatus = deriveNextTicketStatus(nextTrips);
      const hasRemainingOpenTrips = nextTrips.some((item) =>
        isOpenTripRecord(item),
      );

      const batch = writeBatch(db);

      batch.delete(tripRef);

      if (ticketRef) {
        batch.update(
          ticketRef,
          stripUndefined({
            status: nextStatus,
            updatedAt: now,
            updatedByUid: myUid || null,

            // A deleted, never-started service trip should behave like scheduling never happened.
            // Clear the assignment/schedule fields so the ticket returns to the default Available Tickets queue.
            ...(hasRemainingOpenTrips
              ? {}
              : {
                  assignedTechnicianId: null,
                  assignedTechnicianName: null,
                  primaryTechnicianId: null,
                  secondaryTechnicianId: null,
                  secondaryTechnicianName: null,
                  helperIds: null,
                  helperNames: null,
                  assignedTechnicianIds: null,
                  scheduledDate: null,
                  scheduledStartTime: null,
                  scheduledEndTime: null,
                  scheduledTimeWindow: null,
                  scheduledTripId: null,
                  activeTripId: null,
                }),
          }),
        );
      }

      const activityRef = ticket?.id
        ? doc(collection(db, "serviceTickets", ticket.id, "activity"))
        : null;

      if (activityRef) {
        batch.set(activityRef, {
          type: "scheduled_trip_deleted",
          title: "Scheduled Trip Removed",
          description:
            "A planned service trip was deleted before work started. The ticket was returned to the available work queue.",
          details: [
            `Deleted trip: ${trip.id}`,
            `Previous schedule: ${trip.date} ${trip.startTime}-${trip.endTime}`,
            `Next ticket status: ${formatTicketStatus(nextStatus)}`,
          ],
          createdAt: now,
          createdByUid: myUid || null,
          createdByName: appUser?.displayName || "System",
          createdByRole: appUser?.role || null,
        });
      }

      await batch.commit();

      setTrips(nextTrips);
      setAvailabilityTripsByDate((prev) => ({
        ...prev,
        [trip.date]: (prev[trip.date] || []).filter(
          (item) => item.id !== trip.id,
        ),
      }));

      if (ticket?.id) {
        setTicket((prev) =>
          prev
            ? {
                ...prev,
                status: nextStatus,
                updatedAt: now,
                ...(hasRemainingOpenTrips
                  ? {}
                  : {
                      assignedTechnicianId: undefined,
                      assignedTechnicianName: undefined,
                      primaryTechnicianId: undefined,
                      secondaryTechnicianId: undefined,
                      secondaryTechnicianName: undefined,
                      helperIds: undefined,
                      helperNames: undefined,
                      assignedTechnicianIds: undefined,
                    }),
              }
            : prev,
        );
        setTicketStatusEdit(nextStatus);
      }

      setActivityEntries((prev) => [
        {
          id: activityRef?.id || `local_${trip.id}_${now}`,
          type: "scheduled_trip_deleted",
          title: "Scheduled Trip Removed",
          description:
            "A planned service trip was deleted before work started. The ticket was returned to the available work queue.",
          details: [
            `Deleted trip: ${trip.id}`,
            `Previous schedule: ${trip.date} ${trip.startTime}-${trip.endTime}`,
            `Next ticket status: ${formatTicketStatus(nextStatus)}`,
          ],
          createdAt: now,
          createdByName: appUser?.displayName || "System",
          createdByRole: appUser?.role || null,
        },
        ...prev,
      ]);

      setTripOk(
        trip.id,
        "Scheduled trip deleted. Ticket returned to the available queue.",
      );
    } catch (err: unknown) {
      setTripErr(
        trip.id,
        err instanceof Error ? err.message : "Failed to delete trip.",
      );
    } finally {
      setTripSavingFlag(trip.id, false);
    }
  }

  async function handleClaimAndStartTrip() {
    if (!ticket?.id || !myUid) return;

    if (ticket.status === "invoiced") {
      alert("Invoiced tickets are locked and cannot be claimed or started.");
      return;
    }

    const role = String(appUser?.role || "")
      .trim()
      .toLowerCase();
    const isAdminManagerClaimer = role === "admin" || role === "manager";
    const isTechnicianClaimer = role === "technician";
    const isHelperClaimer = role === "helper" || role === "apprentice";

    if (!isAdminManagerClaimer && !isTechnicianClaimer && !isHelperClaimer) {
      alert(
        "Claim & Start Trip is only available to admins, managers, technicians, helpers, and apprentices.",
      );
      return;
    }

    if (ticket.assignedTechnicianId) {
      alert("This ticket is already assigned.");
      return;
    }

    if (isTicketTerminal(ticket.status)) {
      alert("This ticket is not claimable.");
      return;
    }

    if (hasOpenTrips(trips)) {
      alert("This ticket already has an open trip.");
      return;
    }

    const remoteOpenTrips = await findOpenTripsForTicketId(ticket.id);
    if (remoteOpenTrips.length > 0) {
      alert(
        `This ticket already has an open trip in Firestore (${remoteOpenTrips[0].date} ${remoteOpenTrips[0].startTime}-${remoteOpenTrips[0].endTime}). Refresh and use that trip instead.`,
      );
      return;
    }

    const now = new Date();
    const nowString = now.toISOString();

    let primaryTechUid = "";
    let primaryTechName = "";
    let helperUid = "";
    let helperName: string | null = null;

    if (isAdminManagerClaimer) {
      primaryTechUid = myUid;
      primaryTechName =
        appUser?.displayName || (role === "manager" ? "Manager" : "Admin");

      const claimantPto = getApprovedPtoForEmployeeOnDate(
        myUid,
        isoTodayLocal(),
        ptoRequests,
        hhmmLocal(new Date()),
        oneMinuteAfterNow(),
      );

      if (claimantPto) {
        alert(
          `${getPtoUnavailableMessage(
            primaryTechName,
            claimantPto,
          )} You cannot claim and start a service ticket while marked unavailable.`,
        );
        return;
      }
    } else if (isTechnicianClaimer) {
      primaryTechUid = myUid;
      primaryTechName = appUser?.displayName || "Technician";

      const techPto = getApprovedPtoForEmployeeOnDate(
        myUid,
        isoTodayLocal(),
        ptoRequests,
        hhmmLocal(new Date()),
        oneMinuteAfterNow(),
      );

      if (techPto) {
        alert(
          `${getPtoUnavailableMessage(
            primaryTechName,
            techPto,
          )} You cannot claim and start a service ticket while marked unavailable.`,
        );
        return;
      }

      const defaultHelper =
        helperCandidates.find(
          (h) => String(h.defaultPairedTechUid || "").trim() === myUid,
        ) || null;

      if (defaultHelper?.uid) {
        const helperPto = getApprovedPtoForEmployeeOnDate(
          defaultHelper.uid,
          isoTodayLocal(),
          ptoRequests,
          hhmmLocal(new Date()),
          oneMinuteAfterNow(),
        );

        if (helperPto) {
          alert(
            `${getPtoUnavailableMessage(
              defaultHelper.name,
              helperPto,
            )} ${defaultHelper.name} was removed from this trip. The ticket will start with ${primaryTechName} only.`,
          );
          helperUid = "";
          helperName = null;
        } else {
          helperUid = defaultHelper.uid;
          helperName = defaultHelper.name || "Helper";
        }
      }
    } else {
      const claimantProfile = helperCandidates.find((h) => h.uid === myUid);
      const pairedTechUid = String(
        claimantProfile?.defaultPairedTechUid || "",
      ).trim();

      const claimantPto = getApprovedPtoForEmployeeOnDate(
        myUid,
        isoTodayLocal(),
        ptoRequests,
        hhmmLocal(new Date()),
        oneMinuteAfterNow(),
      );

      if (claimantPto) {
        alert(
          `${getPtoUnavailableMessage(
            appUser?.displayName || claimantProfile?.name || "You",
            claimantPto,
          )} You cannot claim and start a service ticket while marked unavailable.`,
        );
        return;
      }

      if (!pairedTechUid) {
        alert(
          "No default paired technician is set for your profile. Ask the office to set one before using Claim & Start.",
        );
        return;
      }

      if (pairedTechUid === myUid) {
        alert(
          "Your default paired technician setup is invalid. Ask the office to update your pairing.",
        );
        return;
      }

      const pairedTech = technicians.find(
        (tech) => tech.uid === pairedTechUid && tech.active,
      );

      if (!pairedTech) {
        alert(
          "Your default paired technician could not be found as an active technician. Ask the office to update your pairing.",
        );
        return;
      }

      const pairedTechPto = getApprovedPtoForEmployeeOnDate(
        pairedTech.uid,
        isoTodayLocal(),
        ptoRequests,
        hhmmLocal(new Date()),
        oneMinuteAfterNow(),
      );

      if (pairedTechPto) {
        alert(
          `${getPtoUnavailableMessage(
            pairedTech.displayName || "Technician",
            pairedTechPto,
          )} Ask the office to assign you to another available lead tech before using Claim & Start.`,
        );
        return;
      }

      primaryTechUid = pairedTech.uid;
      primaryTechName = pairedTech.displayName || "Technician";
      helperUid = myUid;
      helperName = appUser?.displayName || claimantProfile?.name || "Helper";
    }

    if (!primaryTechUid.trim()) {
      alert("Unable to determine the primary field worker for this trip.");
      return;
    }



    try {
      const ticketRef = doc(db, "serviceTickets", ticket.id);
      const tripsRef = collection(db, "trips");
      const newTripRef = doc(tripsRef);
      const activityRef = doc(
        collection(db, "serviceTickets", ticket.id, "activity"),
      );

      await runTransaction(db, async (tx) => {
        const liveTicket = await tx.get(ticketRef);
        if (!liveTicket.exists()) throw new Error("Ticket not found.");

        const live = liveTicket.data() as any;
        if (live.assignedTechnicianId)
          throw new Error("Already claimed by another user.");
        if (isTicketTerminal(live.status))
          throw new Error("Ticket is not claimable.");

        tx.set(newTripRef, {
          active: true,
          type: "service",
          status: "in_progress",
          date: isoTodayLocal(),
          timeWindow: "custom",
          startTime: hhmmLocal(now),
          endTime: hhmmLocal(addMinutes(now, 60)),
          billableHours: null,
          noMaterialsUsed: false,
          dispatchOverride: null,
          crew: {
            primaryTechUid,
            primaryTechName,
            helperUid: helperUid || null,
            helperName,
            secondaryTechUid: null,
            secondaryTechName: null,
            secondaryHelperUid: null,
            secondaryHelperName: null,
          },
          crewConfirmed: {
            primaryTechUid,
            primaryTechName,
            helperUid: helperUid || null,
            helperName,
            secondaryTechUid: null,
            secondaryTechName: null,
            secondaryHelperUid: null,
            secondaryHelperName: null,
          },
          link: {
            serviceTicketId: ticket.id,
            projectId: null,
            projectStageKey: null,
          },
          notes: isAdminManagerClaimer
            ? `Claimed and started from Service Ticket by ${primaryTechName}.`
            : null,
          cancelReason: null,
          timerState: "running",
          actualStartAt: nowString,
          actualEndAt: null,
          startedByUid: myUid,
          endedByUid: null,
          pauseBlocks: [],
          workerTimers: Object.fromEntries(
            [primaryTechUid, helperUid]
              .filter(Boolean)
              .map((uid) => [
                uid,
                {
                  status: "running",
                  startedAt: nowString,
                  endedAt: null,
                  pauseBlocks: [],
                  updatedAt: nowString,
                  updatedByUid: myUid,
                },
              ]),
          ),
          actualMinutes: null,
          workNotes: null,
          resolutionNotes: null,
          followUpNotes: null,
          materials: [],
          outcome: null,
          readyToBillAt: null,
          createdAt: nowString,
          createdByUid: myUid,
          createdByName: appUser?.displayName || null,
          createdByRole: appUser?.role || null,
          updatedAt: nowString,
          updatedByUid: myUid,
        });

        tx.update(ticketRef, {
          status: "in_progress",
          assignedTechnicianId: primaryTechUid,
          assignedTechnicianName: primaryTechName,
          primaryTechnicianId: primaryTechUid,
          secondaryTechnicianId: null,
          secondaryTechnicianName: null,
          helperIds: helperUid ? [helperUid] : null,
          helperNames: helperName ? [helperName] : null,
          assignedTechnicianIds: helperUid
            ? [primaryTechUid, helperUid]
            : [primaryTechUid],
          scheduledDate: isoTodayLocal(),
          scheduledStartTime: hhmmLocal(now),
          scheduledEndTime: hhmmLocal(addMinutes(now, 60)),
          scheduledTimeWindow: "custom",
          scheduledTripId: newTripRef.id,
          activeTripId: newTripRef.id,
          ...getTicketAuditFields(nowString),
        });

        tx.set(activityRef, {
          type: isAdminManagerClaimer
            ? "service_trip_claimed_started_admin_manager"
            : "service_trip_claimed_started",
          title: "Trip Claimed & Started",
          description: `${primaryTechName} claimed this service ticket and started the trip timer.`,
          details: [
            `Trip: ${newTripRef.id}`,
            `Lead: ${primaryTechName}`,
            helperName ? `Helper: ${helperName}` : "",
            `Started: ${formatActivityDate(nowString)}`,
          ].filter(Boolean),
          createdAt: nowString,
          createdByUid: myUid || null,
          createdByName: appUser?.displayName || "System",
          createdByRole: appUser?.role || null,
        });
      });

      for (const workerUid of [primaryTechUid, helperUid].filter(Boolean)) {
        await switchWorkerToTrip({
          db,
          tripId: newTripRef.id,
          workerUid,
          actorUid: myUid,
          startWholeCrewWhenTripNotStarted: false,
        });
      }

      window.location.reload();
    } catch (err: any) {
      alert(err?.message || "Failed to claim ticket.");
    }
  }

  async function copyPurchaseOrderCode(poCode: string) {
    const clean = String(poCode || "")
      .trim()
      .toUpperCase();
    if (!clean) return;

    try {
      await navigator.clipboard.writeText(clean);
    } catch {
      // Non-blocking clipboard fallback.
    }
  }

  async function openPurchaseOrderAttachment(
    attachment: PurchaseOrderAttachment,
  ) {
    const storagePath = String(attachment.storagePath || "").trim();

    if (!storagePath) {
      alert("This invoice PDF is missing its storage path.");
      return;
    }

    try {
      const storage = getStorage();
      const fileRef = ref(storage, storagePath);
      const url = await getDownloadURL(fileRef);

      window.open(url, "_blank", "noopener,noreferrer");
    } catch (err) {
      console.error("Failed to open invoice PDF:", err);
      alert("Could not open invoice PDF. Check Firebase Storage permissions.");
    }
  }

  async function handleGeneratePoFromTicket() {
    if (!eligibleTripForPo || !ticket?.id || !canGeneratePoFromTicket) return;

    setPoGenerating(true);
    setPoError("");
    setPoOk("");

    try {
      const record = await generatePurchaseOrderForTrip({
        db,
        tripId: eligibleTripForPo.id,
        requestedByUid: myUid || null,
        requestedByName: appUser?.displayName || null,
      });

      const nextPo: PurchaseOrderLite = {
        id: record.poCode,
        poCode: record.poCode,
        poIndex: record.poIndex,
        poSuffix: record.poSuffix,
        status: record.status,
        serviceTicketId: record.serviceTicketId || ticketId,
        tripId: record.tripId,
        requestedByUid: record.requestedByUid,
        requestedByName: record.requestedByName,
        createdAt: record.createdAt,
        updatedAt: record.updatedAt,
        vendorName: record.vendorName,
        matchedInvoiceId: record.matchedInvoiceId,
        matchedAttachmentIds: record.matchedAttachmentIds,
        invoiceEmailMessageId: record.invoiceEmailMessageId,
        invoiceEmailSubject: null,
        invoiceEmailFrom: null,
        invoiceEmailMatchedAt: null,
        invoiceAttachmentCount: 0,
        invoicePdfAttachmentCount: 0,
        matchedAttachments: [],
      };

      setPurchaseOrders((prev) =>
        [nextPo, ...prev.filter((po) => po.id !== nextPo.id)].sort((a, b) => {
          const ai = Number.isFinite(Number(a.poIndex))
            ? Number(a.poIndex)
            : 9999;
          const bi = Number.isFinite(Number(b.poIndex))
            ? Number(b.poIndex)
            : 9999;
          if (ai !== bi) return ai - bi;
          return String(a.createdAt || "").localeCompare(
            String(b.createdAt || ""),
          );
        }),
      );

      await logServiceTicketActivity({
        type: "purchase_order_generated",
        title: "PO Generated",
        description: `PO #${record.poCode} was generated.`,
        details: [
          `PO: ${record.poCode}`,
          eligibleTripForPo?.id ? `Trip: ${eligibleTripForPo.id}` : "",
        ],
        createdAt: record.createdAt || nowIso(),
      });

      await copyPurchaseOrderCode(record.poCode);
      setPoOk(`Generated PO #${record.poCode}.`);
    } catch (err: unknown) {
      setPoError(
        err instanceof Error ? err.message : "Failed to generate PO number.",
      );
    } finally {
      setPoGenerating(false);
    }
  }

  async function handleSaveBillingPacketDetails() {
    if (!ticket?.id || !canBill || !ticket.billing) return;
    if (ticket.status === "invoiced") {
      setBillingErr(
        "Invoiced tickets are locked and billing details cannot be changed.",
      );
      return;
    }

    setBillingErr("");
    setBillingOk("");
    setBillingSaving(true);

    try {
      const now = nowIso();

      const parsedAmount =
        billingMaterialsAmountEdit.trim() === ""
          ? null
          : Number(billingMaterialsAmountEdit);

      if (
        parsedAmount !== null &&
        (!Number.isFinite(parsedAmount) || parsedAmount < 0)
      ) {
        throw new Error(
          "Materials Amount must be blank or a number 0 or greater.",
        );
      }

      const ticketRef = doc(db, "serviceTickets", ticket.id);
      let nextBilling: BillingPacket | null = null;
      await runTransaction(db, async (tx) => {
        const liveSnap = await tx.get(ticketRef);
        if (!liveSnap.exists()) throw new Error("Service ticket no longer exists.");
        const liveData = liveSnap.data() as any;
        if (String(liveData.status || "") === "invoiced") {
          throw new Error("Invoiced ticket is locked.");
        }
        const liveBilling = normalizeBillingPacket(liveData.billing);
        if (!liveBilling) throw new Error("Billing packet no longer exists.");
        if (
          String(liveBilling.materialsSummary || "") !==
          String(ticket.billing?.materialsSummary || "")
        ) {
          throw new Error(
            "Materials changed since this page opened. Refresh the ticket and review technician/PO materials before saving.",
          );
        }
        nextBilling = {
          ...liveBilling,
          materialsSummary: billingMaterialsSummaryEdit.trim() || null,
          materialsAmount: parsedAmount,
          updatedAt: now,
        };
        tx.update(ticketRef, {
          "billing.materialsSummary": nextBilling.materialsSummary,
          "billing.materialsAmount": nextBilling.materialsAmount,
          "billing.updatedAt": now,
          ...getTicketAuditFields(now),
        });
      });

      setTicket((prev) =>
        prev && nextBilling
          ? { ...prev, billing: nextBilling, ...getTicketAuditFields(now) }
          : prev,
      );

      setBillingOk("Billing packet details saved.");
    } catch (err: unknown) {
      setBillingErr(
        err instanceof Error
          ? err.message
          : "Failed to save billing packet details.",
      );
    } finally {
      setBillingSaving(false);
    }
  }

  function openCloseFollowUpDialog() {
    setCloseFollowUpReason("customer_declined");
    setCloseFollowUpNote("");
    setCloseFollowUpErr("");
    setShowCloseFollowUpDialog(true);
  }

  function closeCloseFollowUpDialog() {
    if (closeFollowUpSaving) return;
    setShowCloseFollowUpDialog(false);
    setCloseFollowUpErr("");
  }

  async function handleCloseFollowUpWithoutReturnVisit() {
    if (!ticket?.id || !canBill) return;

    setCloseFollowUpErr("");
    setBillingErr("");
    setBillingOk("");

    if (ticket.status === "invoiced") {
      setCloseFollowUpErr("Invoiced tickets are locked and cannot be changed.");
      return;
    }

    const closureNote = closeFollowUpNote.trim();
    if (!closureNote) {
      setCloseFollowUpErr(
        "Office note is required before sending this ticket to billing.",
      );
      return;
    }

    const reason =
      FOLLOW_UP_CLOSURE_REASONS.find(
        (item) => item.code === closeFollowUpReason,
      ) || FOLLOW_UP_CLOSURE_REASONS[FOLLOW_UP_CLOSURE_REASONS.length - 1];

    const latestCompletedTrip = getLatestCompletedTripForLifecycle(trips);
    const latestOutcome = String(latestCompletedTrip?.outcome || "")
      .trim()
      .toLowerCase();

    if (!latestCompletedTrip || latestOutcome !== "follow_up") {
      setCloseFollowUpErr(
        "This action is only available when the latest completed trip outcome is Follow Up.",
      );
      return;
    }

    if (hasOpenTrips(trips)) {
      setCloseFollowUpErr(
        "An open follow-up trip exists. Complete or cancel that trip before sending this ticket to billing.",
      );
      return;
    }

    setCloseFollowUpSaving(true);

    try {
      const remoteOpenTrips = await findOpenTripsForTicketId(ticket.id);
      if (remoteOpenTrips.length > 0) {
        throw new Error(
          "An open follow-up trip exists in Firestore. Complete or cancel it before sending this ticket to billing.",
        );
      }

      const now = nowIso();
      const nextBilling = buildBillingPacketFromClosedFollowUp({
        trips,
        fallbackUpdatedAt: now,
        reasonLabel: reason.label,
        closureNote,
      });

      if (!nextBilling) {
        throw new Error(
          "Unable to create the billing packet because a completed Follow-Up trip could not be confirmed.",
        );
      }

      const followUpClosure: FollowUpClosure = {
        status: "closed_without_return_visit",
        reasonCode: reason.code,
        reasonLabel: reason.label,
        note: closureNote,
        sourceTripId: latestCompletedTrip.id,
        closedAt: now,
        closedByUid: myUid || null,
        closedByName: appUser?.displayName || null,
        closedByRole: appUser?.role || null,
      };

      const activityRef = doc(
        collection(db, "serviceTickets", ticket.id, "activity"),
      );
      const activityEntry: ServiceTicketActivityEntry = {
        id: activityRef.id,
        type: "follow_up_closed_without_return_visit",
        title: "Follow-Up Closed — Ready to Bill",
        description:
          "No return trip was performed. Existing completed trip labor and materials were sent to billing.",
        details: [
          `Reason: ${reason.label}`,
          `Office note: ${closureNote}`,
          `Source trip: ${latestCompletedTrip.id}`,
        ],
        createdAt: now,
        createdByName: appUser?.displayName || "System",
        createdByRole: appUser?.role || null,
      };

      const batch = writeBatch(db);
      batch.update(doc(db, "serviceTickets", ticket.id), {
        status: "completed",
        billing: nextBilling,
        followUpClosure,
        ...getTicketAuditFields(now),
      });
      batch.set(activityRef, {
        type: activityEntry.type,
        title: activityEntry.title,
        description: activityEntry.description,
        details: activityEntry.details,
        createdAt: now,
        createdByUid: myUid || null,
        createdByName: activityEntry.createdByName,
        createdByRole: activityEntry.createdByRole,
      });
      await batch.commit();

      setTicket((prev) =>
        prev
          ? {
              ...prev,
              status: "completed",
              billing: nextBilling,
              followUpClosure,
              updatedAt: now,
            }
          : prev,
      );
      setTicketStatusEdit("completed");
      setBillingMaterialsSummaryEdit(
        String(nextBilling.materialsSummary || "").trim() ||
          buildMaterialsSummaryFromLines(nextBilling.materials),
      );
      setBillingMaterialsAmountEdit("");
      setActivityEntries((prev) => [activityEntry, ...prev]);
      setShowCloseFollowUpDialog(false);
      setBillingOk(
        "Follow-up closed without a return visit. Ticket is Ready to Bill.",
      );
      setCloseFollowUpNote("");
      setCloseFollowUpReason("customer_declined");
    } catch (err: unknown) {
      setCloseFollowUpErr(
        err instanceof Error
          ? err.message
          : "Failed to close follow-up and send this ticket to billing.",
      );
    } finally {
      setCloseFollowUpSaving(false);
    }
  }

  async function handleResyncBillingPacket() {
    if (!ticket?.id || !canBill) return;

    if (ticket.status === "invoiced") {
      setBillingErr(
        "Invoiced tickets are locked and billing packet cannot be resynced.",
      );
      return;
    }

    setBillingErr("");
    setBillingOk("");
    setBillingSaving(true);

    try {
      const now = nowIso();
      const nextBilling =
        buildBillingPacketFromResolvedTrips({
          trips,
          fallbackUpdatedAt: now,
        }) ||
        (ticket.followUpClosure?.status === "closed_without_return_visit"
          ? buildBillingPacketFromClosedFollowUp({
              trips,
              fallbackUpdatedAt: now,
              reasonLabel: ticket.followUpClosure.reasonLabel,
              closureNote: ticket.followUpClosure.note,
            })
          : null);

      if (!nextBilling) {
        throw new Error(
          "No billing-ready lifecycle was found. Complete the latest trip as Resolved, or close a Follow-Up without a return visit first.",
        );
      }

      const ticketRef = doc(db, "serviceTickets", ticket.id);
      let safeBilling: BillingPacket = nextBilling;
      await runTransaction(db, async (tx) => {
        const liveSnap = await tx.get(ticketRef);
        if (!liveSnap.exists()) throw new Error("Service ticket no longer exists.");
        const liveData = liveSnap.data() as any;
        if (String(liveData.status || "") === "invoiced") {
          throw new Error("Ticket is already invoiced.");
        }
        safeBilling = preserveBillingMaterialsOnRebuild(
          nextBilling,
          normalizeBillingPacket(liveData.billing),
        );
        tx.update(ticketRef, {
          billing: safeBilling,
          status: "completed",
          ...getTicketAuditFields(now),
        });
      });

      setTicket((prev) => prev ? {
        ...prev,
        billing: safeBilling,
        status: "completed",
        ...getTicketAuditFields(now),
      } : prev);

      setTicketStatusEdit("completed");
      setBillingMaterialsSummaryEdit(
        String(safeBilling.materialsSummary || "").trim() ||
          buildMaterialsSummaryFromLines(safeBilling.materials),
      );
      setBillingMaterialsAmountEdit(
        typeof safeBilling.materialsAmount === "number" &&
          Number.isFinite(safeBilling.materialsAmount)
          ? String(safeBilling.materialsAmount)
          : "",
      );

      await logServiceTicketActivity({
        type: "billing_packet_resynced",
        title: "Billing Packet Resynced",
        description: "Billing packet was rebuilt from completed trip history.",
        details: [
          `Status: ${formatBillingPacketStatus(safeBilling.status)}`,
          `Ready trip: ${safeBilling.readyToBillTripId || "—"}`,
          `Labor hours: ${safeBilling.labor.totalHours}`,
          `Materials: ${safeBilling.materials.length}`,
        ],
        createdAt: now,
      });

      setBillingOk("Billing packet resynced and set to Ready to Bill.");
    } catch (err: unknown) {
      setBillingErr(
        err instanceof Error ? err.message : "Failed to resync billing packet.",
      );
    } finally {
      setBillingSaving(false);
    }
  }

  async function manualBillingRequest(id: string, payload: Record<string, unknown>) {
    const user = auth.currentUser;
    if (!user) throw new Error("Sign in again before using billing.");
    async function send(forceRefresh: boolean) {
      if (!user || auth.currentUser?.uid !== user.uid) throw new Error("Sign in again before using billing.");
      const token = await user.getIdToken(forceRefresh);
      if (auth.currentUser?.uid !== user.uid) throw new Error("Your signed-in account changed. Reopen the billing dialog.");
      return fetch("/api/qbo/invoices/manual-service-ticket", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ ...payload, ticketId: id }), cache: "no-store",
      });
    }
    let res = await send(false);
    // The server returns 401 before any billing changes. Retry only this explicit
    // authentication rejection, never a network error or an ambiguous save failure.
    if (res.status === 401) {
      res = await send(true);
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      const detail = typeof data.error === "string" && data.error.trim()
        ? data.error
        : res.status === 404
          ? "Manual billing API route not found. Check the route.ts installation and restart the development server."
          : "Manual billing request failed.";
      throw new Error(`${detail} (HTTP ${res.status})`);
    }
    return data;
  }

  async function loadCallbackReview(id: string) {
    if (!id || callbackBusy || !["admin", "manager"].includes(String(appUser?.role || ""))) return;
    setCallbackTicketId(id); setCallbackBusy(true); setCallbackError(""); setCallbackSuccess(""); setCallbackView(null); setCallbackDraft({});
    try {
      const data = await manualBillingRequest(id, { action: "callback_view" });
      const view = data.view as CallbackView;
      if (!view || !Array.isArray(view.cases)) throw new Error("Invalid callback review response.");
      setCallbackView(view);
      setCallbackDraft(Object.fromEntries(view.cases.map(c => [c.ticketId, { decision: c.decision, note: c.reviewNote }])));
    } catch (err: unknown) { setCallbackError(err instanceof Error ? err.message : "Unable to load callback review."); }
    finally { setCallbackBusy(false); }
  }
  async function saveCallbackReview(c: CallbackCase) {
    const draft = callbackDraft[c.ticketId];
    if (!callbackTicketId || callbackBusy || !draft?.note.trim()) return;
    setCallbackBusy(true); setCallbackError(""); setCallbackSuccess("");
    try {
      await manualBillingRequest(callbackTicketId, { action: "save_callback_review", callbackId: c.ticketId, revision: c.revision, decision: draft.decision, reviewNote: draft.note });
      // Refresh after a successful write, without overwriting unsaved edits for other cases.
      const data = await manualBillingRequest(callbackTicketId, { action: "callback_view" });
      const view = data.view as CallbackView;
      setCallbackView(prev => ({ ...view, cases: view.cases.map(item => item.ticketId === c.ticketId ? item : prev?.cases.find(old => old.ticketId === item.ticketId) ?? item) }));
      setCallbackDraft(prev => Object.fromEntries(view.cases.map(item => [item.ticketId, item.ticketId === c.ticketId ? { decision: item.decision, note: item.reviewNote } : prev[item.ticketId] ?? { decision: item.decision, note: item.reviewNote }])));
      setCallbackSuccess("Callback review saved. No payroll, invoice or TPS score was changed.");
    } catch (err: unknown) {
      // A save might have succeeded even if the subsequent read failed. Force a reload.
      setCallbackView(null); setCallbackError(`${err instanceof Error ? err.message : "Unable to save review."} Reload to verify the latest review before retrying.`);
    } finally { setCallbackBusy(false); }
  }

  async function openSharedAllocation(id: string) {
    if (!id || allocationBusy || !["admin", "manager"].includes(String(appUser?.role || ""))) return;
    setAllocationTicketId(id); setAllocationBusy(true); setAllocationError(""); setAllocationOk(""); setAllocationView(null); setAllocationDraft({});
    try {
      const data = await manualBillingRequest(id, { action: "allocation_view" });
      const view = data.view as AllocationView;
      if (!view || !Array.isArray(view.rows) || !Array.isArray(view.tickets) || !view.revision) throw new Error("Incomplete allocation response.");
      setAllocationView(view);
      setAllocationDraft(Object.fromEntries(view.rows.map(row => [row.id, view.tickets.map((_,i) => view.shares ? String(view.shares[row.id][i] / 100) : "")] )));
    } catch (err: unknown) { setAllocationError(err instanceof Error ? err.message : "Could not open allocation."); }
    finally { setAllocationBusy(false); }
  }
  async function saveSharedAllocation() {
    if (!allocationView || !allocationShares || allocationBusy || !allocationTicketId || ticket?.id !== allocationTicketId || !["admin", "manager"].includes(String(appUser?.role || ""))) return;
    const id = allocationTicketId;
    setAllocationBusy(true); setAllocationError(""); setAllocationOk("");
    try {
      await manualBillingRequest(id, { action: "save_allocation", revision: allocationView.revision, shares: allocationShares });
      setAllocationView(null); setAllocationDraft({}); setAllocationOk("Allocation saved. All linked tickets now share one reconciled invoice allocation. No changes were made in QuickBooks.");
      setBillingOk("Shared invoice allocation saved.");
    } catch (err: unknown) { setAllocationError(err instanceof Error ? err.message : "Could not save allocation. Reload before retrying."); }
    finally { setAllocationBusy(false); }
  }
  function setAllocationShare(rowId: string, index: number, value: string) {
    setAllocationDraft(prev => ({ ...prev, [rowId]: (prev[rowId] || []).map((old,i) => i === index ? value : old) }));
    setAllocationOk("");
  }
  function splitAllocationEvenly(rowId: string) {
    if (!allocationView) return;
    const count = allocationView.tickets.length, base = Math.floor(10000/count), remainder = 10000-base*count;
    setAllocationDraft(prev => ({ ...prev, [rowId]: Array.from({length: count}, (_,i) => String((base + (i < remainder ? 1 : 0))/100)) }));
  }

  // Phase 1B.1: read current invoice data from QuickBooks and save the protected
  // billing snapshot. This is independent of the invoice creation workflow.
  async function handleRefreshQboBillingData() {
    if (!ticket?.id || !ticket.billing?.qboInvoiceId || ticket.status !== "invoiced" ||
        !["admin", "manager"].includes(String(appUser?.role || "")) || billingSaving) return;
    const id = ticket.id;
    setBillingSaving(true); setBillingErr(""); setBillingOk("");
    try {
      const data = await manualBillingRequest(id, { action: "refresh_invoice" });
      const invoice = data.invoice;
      if (!invoice || typeof data.syncedAt !== "string") throw new Error("The refresh response was incomplete. Try again.");
      setTicket(prev => prev?.id === id && prev.billing ? {
        ...prev, billing: { ...prev.billing, qboDocNumber: invoice.docNumber, qboSyncedAt: data.syncedAt },
      } : prev);
      const parts = ["QBO billing data refreshed."];
      if (data.allocationStatus === "pending") {
        parts.push(`Shared invoice (${data.linkedTicketCount} tickets). Per-ticket revenue allocation is pending.`);
      } else if (data.allocationStatus === "allocated") {
        parts.push("Shared invoice allocation remains valid.");
      } else if (typeof invoice.laborHours === "number") {
        parts.push(`Net billed labor: ${invoice.laborHours.toFixed(2)} hrs.`);
        if (typeof invoice.laborCreditHours === "number" && invoice.laborCreditHours < 0) {
          parts.push(`Labor credits: ${invoice.laborCreditHours.toFixed(2)} hrs.`);
        }
      }
      if (invoice.needsClassificationReview || invoice.tax === null || invoice.laborHours === null) {
        parts.push("Some invoice data requires review before scoring.");
      }
      setBillingOk(parts.join(" "));
    } catch (err: unknown) {
      setBillingErr(err instanceof Error ? err.message : "Could not refresh QBO billing data.");
    } finally { setBillingSaving(false); }
  }

  async function openManualBilling() {
    if (!ticket?.id || !canBill || !ticket.billing || billingSaving || isInvoicedTicket) return;
    setBillingErr(""); setBillingOk("");
    if (ticket.status !== "completed" || !["ready_to_bill", "invoice_failed"].includes(ticket.billing.status)) {
      setBillingErr("Complete the ticket and set it Ready to Bill first."); return;
    }
    const storedSummary = String(ticket.billing.materialsSummary || "").trim() || buildMaterialsSummaryFromLines(ticket.billing.materials);
    const storedAmount = ticket.billing.materialsAmount ?? null;
    const draftAmount = billingMaterialsAmountEdit.trim() === "" ? null : Number(billingMaterialsAmountEdit);
    if (billingMaterialsSummaryEdit.trim() !== storedSummary || draftAmount !== storedAmount) {
      setBillingErr("Save Billing Details before marking the ticket invoiced."); return;
    }
    const id = ticket.id;
    setManualTicketId(id); setManualMode("invoice"); setManualNumber(""); setManualPreview(null);
    setManualReason(""); setManualNote(""); setManualOriginal(""); setManualAttribution("unsure");
    setManualHistory([]); setManualVersion(""); setManualError("");
    await loadManualBillingHistory(id);
  }

  async function loadManualBillingHistory(id: string) {
    setManualHistoryError(""); setManualError(""); setManualVersion(""); setManualHistory([]);
    setManualOriginal(""); setManualPreview(null);
    setManualBusy(true); setBillingSaving(true);
    try {
      const data = await manualBillingRequest(id, { action: "history" });
      const ticketVersion = typeof data.ticketVersion === "string" ? data.ticketVersion.trim() : "";
      if (!ticketVersion || !Array.isArray(data.options)) {
        throw new Error("The manual billing API did not return ticket history and a valid ticket version. Check that the correct API route is installed.");
      }
      setManualHistory(data.options); setManualVersion(ticketVersion);
    } catch (err: unknown) {
      setManualHistoryError(err instanceof Error ? err.message : "Could not load ticket history.");
    } finally { setManualBusy(false); setBillingSaving(false); }
  }

  async function previewManualInvoice() {
    if (!manualTicketId || manualBusy || !manualNumber.trim()) return;
    setManualPreview(null); setManualError(""); setManualBusy(true); setBillingSaving(true);
    try {
      const data = await manualBillingRequest(manualTicketId, { action: "preview", docNumber: manualNumber.trim() });
      setManualPreview(data as ManualInvoicePreview);
    } catch (err: unknown) { setManualError(err instanceof Error ? err.message : "Invoice lookup failed."); }
    finally { setManualBusy(false); setBillingSaving(false); }
  }

  async function confirmManualBilling() {
    if (!manualTicketId || manualBusy || !canBill || ticket?.id !== manualTicketId) return;
    if (manualMode === "invoice" && !manualPreview) return;
    if (manualMode === "no_charge" && (!manualVersion || !manualReason || (manualReason === "callback" && !manualOriginal))) return;
    setManualError(""); setManualBusy(true); setBillingSaving(true);
    try {
      const data = await manualBillingRequest(manualTicketId, manualMode === "invoice" ? {
        action: "confirm_invoice", docNumber: manualNumber.trim(), previewKey: manualPreview?.previewKey, ticketVersion: manualPreview?.ticketVersion,
      } : {
        action: "confirm_no_charge", reason: manualReason, note: manualNote, originalTicketId: manualOriginal, attribution: manualAttribution, ticketVersion: manualVersion,
      });
      setTicket(prev => prev?.id === manualTicketId ? { ...prev, status: "invoiced", billing: data.updatedBilling as BillingPacket,
        manualCloseout: data.manualCloseout as ManualCloseout, updatedAt: data.updatedAt, updatedByUid: data.updatedByUid,
        updatedByName: data.updatedByName, updatedByRole: data.updatedByRole } : prev);
      setTicketStatusEdit("invoiced"); setManualTicketId(""); setBillingOk(manualMode === "invoice" ? "Existing QBO invoice linked." : "Ticket closed as no charge.");
      setReloadAttempt(previous => previous + 1);
    } catch (err: unknown) { setManualError(err instanceof Error ? err.message : "Could not mark ticket invoiced."); }
    finally { setManualBusy(false); setBillingSaving(false); }
  }

  async function markBillingStatus(nextStatus: BillingPacket["status"]) {
    // Finalizing billing now requires the authenticated manual-invoice workflow.
    if (nextStatus === "invoiced") { await openManualBilling(); return; }
    if (!ticket?.id || !canBill) return;
    if (ticket.status === "invoiced") {
      setBillingErr("Invoiced tickets are locked and billing status cannot be changed.");
      return;
    }

    setBillingErr("");
    setBillingOk("");
    setBillingSaving(true);

    try {
      const now = nowIso();
      const parsedAmount = billingMaterialsAmountEdit.trim() === ""
        ? null
        : Number(billingMaterialsAmountEdit);
      if (parsedAmount !== null && (!Number.isFinite(parsedAmount) || parsedAmount < 0)) {
        throw new Error("Materials Amount must be blank or a number 0 or greater.");
      }

      // Read the CURRENT billing packet before changing its status. An OCR
      // import may have added PO lines after the user opened this page.
      const ticketRef = doc(db, "serviceTickets", ticket.id);
      let next: BillingPacket | null = null;
      let nextTicketStatus: TicketStatus = ticket.status;
      await runTransaction(db, async (tx) => {
        const liveSnap = await tx.get(ticketRef);
        if (!liveSnap.exists()) throw new Error("Service ticket no longer exists.");
        const liveData = liveSnap.data() as any;
        if (String(liveData.status || "") === "invoiced" || liveData.billing?.status === "creating_invoice") {
          throw new Error("Ticket is invoiced or invoice creation is in progress. Refresh before editing billing.");
        }
        const liveBilling = normalizeBillingPacket(liveData.billing);
        if (String(liveBilling?.materialsSummary || "") !==
            String(ticket.billing?.materialsSummary || "")) {
          throw new Error(
            "Materials changed since this page opened. Refresh the ticket and review all technician and PO materials before changing status.",
          );
        }
        const base: BillingPacket = liveBilling || {
          status: "not_ready",
          readyToBillAt: null,
          readyToBillTripId: null,
          resolutionNotes: null,
          workNotes: null,
          labor: { totalHours: 0, byCrew: [] },
          materials: [],
          materialsSummary: null,
          materialsAmount: null,
          photos: [],
          invoiceSource: null,
          qboInvoiceId: null,
          qboDocNumber: null,
          qboInvoiceUrl: null,
          qboSyncedAt: null,
          qboInvoiceStatus: null,
          invoiceError: null,
          updatedAt: now,
        };
        const candidate: BillingPacket = {
          ...base,
          status: nextStatus,
          materialsSummary: billingMaterialsSummaryEdit.trim() || null,
          materialsAmount: parsedAmount,
          updatedAt: now,
        };
        if (nextStatus === "not_ready") {
          candidate.readyToBillAt = null;
          candidate.readyToBillTripId = null;
          candidate.invoiceSource = null;
          candidate.invoiceError = null;
        } else if (nextStatus === "ready_to_bill") {
          candidate.invoiceSource = null;
          candidate.invoiceError = null;
        }
        next = candidate;
        nextTicketStatus = String(liveData.status || "new") as TicketStatus;
        tx.update(ticketRef, {
          billing: candidate,
          status: nextTicketStatus,
          ...getTicketAuditFields(now),
        });
      });

      if (!next) throw new Error("Billing status was not saved.");
      setTicket((prev) => prev ? {
        ...prev,
        billing: next,
        status: nextTicketStatus,
        ...getTicketAuditFields(now),
      } : prev);
      setTicketStatusEdit(nextTicketStatus);

      await logServiceTicketActivity({
        type: "billing_status_updated",
        title: "Billing Status Updated",
        description: `Billing status updated to ${formatBillingPacketStatus(nextStatus)}.`,
        details: [
          `Billing status: ${formatBillingPacketStatus(nextStatus)}`,
          `Ticket status: ${formatTicketStatus(nextTicketStatus)}`,
          parsedAmount !== null ? `Materials amount: ${parsedAmount}` : "",
        ],
        createdAt: now,
      });
      setBillingOk(`Billing status updated: ${formatBillingPacketStatus(nextStatus)}`);
    } catch (err: unknown) {
      setBillingErr(err instanceof Error ? err.message : "Failed to update billing status.");
    } finally {
      setBillingSaving(false);
    }
  }

  async function handleCreateQboInvoice() {
    if (!ticket?.id || !canBill || !ticket.billing || billingSaving) return;
    if (isInvoicedTicket) {
      setBillingErr("This ticket is already invoiced.");
      return;
    }

    if (
      ticket.billing.status !== "ready_to_bill" &&
      ticket.billing.status !== "invoice_failed"
    ) {
      setBillingErr(
        "Billing packet must be Ready to Bill before creating a QBO invoice.",
      );
      return;
    }

    setBillingErr("");
    setBillingOk("");
    setBillingSaving(true);

    const currentTicketId = ticket.id;
    const invoiceWindow = typeof window !== "undefined"
      ? window.open("", "_blank", "noopener,noreferrer") : null;

    try {
      const user = auth.currentUser;
      if (!user) throw new Error("Sign in again before using billing.");
      const token = await user.getIdToken();
      if (auth.currentUser?.uid !== user.uid) throw new Error("Your signed-in account changed. Reopen the ticket.");
      // Do not retry an external invoice write after a network error.
      const res = await fetch("/api/qbo/invoices/create-from-service-ticket", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ serviceTicketId: currentTicketId }), cache: "no-store",
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok || !data.ok) {
        throw new Error(
          String(
            data?.error ||
              data?.qboBody?.Fault?.Error?.[0]?.Message ||
              "Failed to create QBO invoice.",
          ),
        );
      }

      const updatedAt = String(data?.updatedAt || nowIso());
      const updatedBilling = (data?.updatedBilling ||
        null) as BillingPacket | null;
      const updatedTicketStatus = (data?.updatedTicketStatus ||
        "invoiced") as TicketStatus;
      const qboInvoiceUrl = String(data?.qboInvoiceUrl || "").trim();

      setTicket((prev) =>
        prev
          ? {
              ...prev,
              status: updatedTicketStatus,
              billing: updatedBilling || prev.billing || null,
              updatedAt,
            }
          : prev,
      );

      setTicketStatusEdit(updatedTicketStatus);
      setBillingOk(data.snapshotCaptured === true ? "QBO invoice created and billing data captured." : "QBO invoice created. Billing data is pending; an Admin or Manager can use Refresh QBO Billing Data.");

      if (qboInvoiceUrl) {
        if (invoiceWindow) {
          invoiceWindow.location.href = qboInvoiceUrl;
        } else if (typeof window !== "undefined") {
          window.open(qboInvoiceUrl, "_blank", "noopener,noreferrer");
        }
      } else if (invoiceWindow) {
        invoiceWindow.close();
      }
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Failed to create QBO invoice.";
      if (invoiceWindow) invoiceWindow.close();
      // The external write may have succeeded: reload authoritative state, not
      // an optimistic invoice_failed status that could encourage another create.
      try {
        const snap = await getDoc(doc(db, "serviceTickets", currentTicketId));
        if (snap.exists()) {
          const live = snap.data();
          setTicket(prev => prev?.id === currentTicketId ? {
            ...prev, billing: normalizeBillingPacket(live.billing),
            status: live.status as TicketStatus, updatedAt: normalizeDateLike(live.updatedAt) || prev.updatedAt,
          } : prev);
          setTicketStatusEdit(live.status as TicketStatus);
        }
      } catch { /* Error shown below; server reservation still protects create. */ }
      setBillingErr(`${message} Check the ticket and QuickBooks before retrying.`);
    } finally {
      setBillingSaving(false);
    }
  }

  return (
    <ProtectedPage fallbackTitle="Service Ticket Detail">
      <AppShell appUser={appUser}>
        {!loading && ticket?.manualCloseout?.method === "no_charge" ? (
          <Alert severity="info" variant="outlined" sx={{ mb: 2 }}>
            <strong>No charge — {MANUAL_NO_CHARGE_REASONS[ticket.manualCloseout.reason || ""] || "No customer invoice"}</strong>
            {ticket.manualCloseout.originalTicketId ? (
              <Box sx={{ mt: 0.5 }}>
                <Link href={`/service-tickets/${ticket.manualCloseout.originalTicketId}`}>Open original service ticket</Link>
                {ticket.manualCloseout.reason === "callback" ? " · Initial attribution recorded; management review is separate." : ""}
              </Box>
            ) : null}
          </Alert>
        ) : null}
        {loading ? (
          <Alert severity="info">Loading service ticket…</Alert>
        ) : null}
        {!loading && error ? (
          <Alert severity="error" sx={{ "& .MuiAlert-message": { width: "100%" } }}>
            <Stack spacing={1.5}>
              <Typography variant="body2" sx={{ overflowWrap: "anywhere" }}>
                {error}
              </Typography>
              <Box>
                <Button
                  variant="outlined"
                  color="inherit"
                  size="small"
                  startIcon={<RefreshRoundedIcon />}
                  onClick={() => setReloadAttempt((previous) => previous + 1)}
                >
                  Try Again
                </Button>
              </Box>
            </Stack>
          </Alert>
        ) : null}

        {!loading && !error && ticket ? (
          <Stack
            spacing={3}
            sx={{
              minWidth: 0,
              maxWidth: "100%",
              overflowX: "clip",
              "& .MuiPaper-root, & .MuiCard-root": {
                minWidth: 0,
                maxWidth: "100%",
              },
              "& .MuiChip-root": {
                maxWidth: "100%",
              },
              "& .MuiChip-label": {
                minWidth: 0,
                overflow: "hidden",
                textOverflow: "ellipsis",
              },
              "& .MuiTypography-root": {
                minWidth: 0,
              },
            }}
          >
            {isInvoicedTicket ? (
              <Alert severity="success" variant="outlined">
                This ticket has been invoiced and is now locked from dispatch,
                trip, and billing edits.
              </Alert>
            ) : null}

            <Dialog
              fullScreen={isMobile}
              open={Boolean(mobileFinishTrip)}
              onClose={closeMobileFinishSheet}
              fullWidth
              maxWidth="sm"
            >
              <DialogTitle sx={{ pb: 1 }}>
                <Stack
                  direction="row"
                  alignItems="flex-start"
                  justifyContent="space-between"
                  spacing={2}
                >
                  <Box sx={{ minWidth: 0 }}>
                    <Typography
                      variant="overline"
                      sx={{ color: "text.secondary", letterSpacing: "0.08em" }}
                    >
                      Finish Trip
                    </Typography>

                    <Typography
                      variant="h6"
                      fontWeight={800}
                      sx={{ mt: 0.25 }}
                      noWrap
                    >
                      {ticket.customerDisplayName || "Customer"}
                    </Typography>

                    <Typography
                      variant="body2"
                      color="text.secondary"
                      sx={{ mt: 0.5 }}
                    >
                      {ticket.issueSummary || "Service Ticket"}
                    </Typography>

                    <Chip
                      sx={{ mt: 1.25 }}
                      size="small"
                      color={
                        mobileFinishMode === "resolved" ? "success" : "warning"
                      }
                      icon={
                        mobileFinishMode === "resolved" ? (
                          <CheckRoundedIcon />
                        ) : undefined
                      }
                      label={
                        mobileFinishMode === "resolved"
                          ? "Resolved"
                          : "Follow-Up"
                      }
                    />
                  </Box>

                  <IconButton onClick={closeMobileFinishSheet}>
                    <CloseRoundedIcon />
                  </IconButton>
                </Stack>
              </DialogTitle>

              <DialogContent dividers>
                {mobileFinishTrip ? (
                  <Stack spacing={2}>
                    {getTripActiveMinutesAt(mobileFinishTrip, liveNowMs) > 600 ? (
                      <Alert severity="warning">
                        The timer exceeds 10 hours. Enter the actual hours worked
                        in the field below to confirm the correct crew time.
                      </Alert>
                    ) : null}
                    <TextField
                      label="Actual hours worked"
                      type="number"
                      size="small"
                      inputProps={{ min: 0.5, step: 0.5 }}
                      value={
                        typeof hoursOverrideByTrip[mobileFinishTrip.id] ===
                        "number"
                          ? hoursOverrideByTrip[mobileFinishTrip.id]
                          : getDefaultServicePayrollHours(
                              getTripActiveMinutesAt(mobileFinishTrip, liveNowMs),
                            )
                      }
                      onChange={(e) =>
                        setHoursOverrideByTrip((prev) => ({
                          ...prev,
                          [mobileFinishTrip.id]: Number(e.target.value),
                        }))
                      }
                      helperText="Confirm the lead/original crew hours. Anyone added or removed mid-trip uses their individual participation timer. Customer billing keeps its separate 1-hour minimum."
                    />

                    {renderPartialCrewTimeReview(mobileFinishTrip)}

                    <FormControlLabel
                      control={
                        <Checkbox
                          checked={
                            helperConfirmedByTrip[mobileFinishTrip.id] ?? true
                          }
                          onChange={(e) =>
                            setHelperConfirmedByTrip((prev) => ({
                              ...prev,
                              [mobileFinishTrip.id]: e.target.checked,
                            }))
                          }
                        />
                      }
                      label="Include helper in payroll"
                    />

                    {mobileFinishMode === "follow_up" ? (
                      <TextField
                        label="Work Performed (Required)"
                        multiline
                        minRows={4}
                        value={tripWorkNotes[mobileFinishTrip.id] ?? ""}
                        onChange={(e) =>
                          setTripWorkNotes((prev) => ({
                            ...prev,
                            [mobileFinishTrip.id]: e.target.value,
                          }))
                        }
                        error={mobileWorkPerformedMissing}
                        helperText={
                          mobileWorkPerformedMissing
                            ? "Document what was accomplished on this visit."
                            : "Keep completed work separate from what still needs follow-up."
                        }
                      />
                    ) : null}

                    {mobileFinishMode === "follow_up" ? (
                      <>
                        <TextField
                          label="Follow-Up Notes"
                          multiline
                          minRows={5}
                          autoFocus
                          value={tripFollowUpNotes[mobileFinishTrip.id] ?? ""}
                          onChange={(e) =>
                            setTripFollowUpNotes((prev) => ({
                              ...prev,
                              [mobileFinishTrip.id]: e.target.value,
                            }))
                          }
                          error={mobileFollowUpNoteMissing}
                          helperText={
                            mobileFollowUpNoteMissing
                              ? "Follow-up notes are required to complete as Follow-Up."
                              : undefined
                          }
                        />

                        {renderTripMaterialsEditor(mobileFinishTrip.id)}
                      </>
                    ) : null}

                    {mobileFinishMode === "resolved" ? (
                      <>
                        <TextField
                          label="Resolution Notes"
                          multiline
                          minRows={5}
                          autoFocus
                          value={tripResolutionNotes[mobileFinishTrip.id] ?? ""}
                          onChange={(e) =>
                            setTripResolutionNotes((prev) => ({
                              ...prev,
                              [mobileFinishTrip.id]: e.target.value,
                            }))
                          }
                          error={mobileResolutionNoteMissing}
                          helperText={
                            mobileResolutionNoteMissing
                              ? "Resolution notes are required to complete as Resolved."
                              : undefined
                          }
                        />

                        {renderTripMaterialsEditor(mobileFinishTrip.id)}

                        <Paper
                          variant="outlined"
                          sx={{
                            p: 1.5,
                            borderRadius: 2,
                            bgcolor: alpha(theme.palette.primary.main, 0.035),
                          }}
                        >
                          <Stack spacing={1.25}>
                            <Typography variant="subtitle1" fontWeight={800}>
                              Did the customer ask for a future visit for a
                              different issue?
                            </Typography>

                            <Stack direction="row" spacing={1}>
                              <Button
                                fullWidth
                                variant={
                                  (separateRequestChoiceByTrip[
                                    mobileFinishTrip.id
                                  ] || "no") === "no"
                                    ? "contained"
                                    : "outlined"
                                }
                                color="primary"
                                onClick={() => {
                                  setSeparateRequestChoiceByTrip((prev) => ({
                                    ...prev,
                                    [mobileFinishTrip.id]: "no",
                                  }));
                                  setSeparateRequestDescriptionByTrip(
                                    (prev) => ({
                                      ...prev,
                                      [mobileFinishTrip.id]: "",
                                    }),
                                  );
                                }}
                                sx={{ borderRadius: 999, fontWeight: 800 }}
                              >
                                No
                              </Button>

                              <Button
                                fullWidth
                                variant={
                                  separateRequestChoiceByTrip[
                                    mobileFinishTrip.id
                                  ] === "yes"
                                    ? "contained"
                                    : "outlined"
                                }
                                color="primary"
                                onClick={() =>
                                  setSeparateRequestChoiceByTrip((prev) => ({
                                    ...prev,
                                    [mobileFinishTrip.id]: "yes",
                                  }))
                                }
                                sx={{ borderRadius: 999, fontWeight: 800 }}
                              >
                                Yes
                              </Button>
                            </Stack>

                            {separateRequestChoiceByTrip[
                              mobileFinishTrip.id
                            ] === "yes" ? (
                              <Stack spacing={1}>
                                <Alert
                                  severity="success"
                                  variant="outlined"
                                  sx={{ borderRadius: 2 }}
                                >
                                  Customer and service location will be copied
                                  to a new unscheduled ticket.
                                </Alert>

                                <TextField
                                  label="Brief Issue Description"
                                  multiline
                                  minRows={3}
                                  value={
                                    separateRequestDescriptionByTrip[
                                      mobileFinishTrip.id
                                    ] || ""
                                  }
                                  onChange={(e) =>
                                    setSeparateRequestDescriptionByTrip(
                                      (prev) => ({
                                        ...prev,
                                        [mobileFinishTrip.id]: e.target.value,
                                      }),
                                    )
                                  }
                                  error={
                                    mobileSeparateRequestDescriptionMissing
                                  }
                                  helperText={
                                    mobileSeparateRequestDescriptionMissing
                                      ? "Required to create the new service ticket."
                                      : "Keep it brief. Dispatch can schedule and edit later."
                                  }
                                  placeholder="Example: Customer wants kitchen faucet replaced next week."
                                  fullWidth
                                />
                              </Stack>
                            ) : null}
                          </Stack>
                        </Paper>
                      </>
                    ) : null}
                  </Stack>
                ) : null}
              </DialogContent>

              <DialogActions
                sx={{ p: 2, pb: "calc(16px + env(safe-area-inset-bottom))" }}
              >
                <Button onClick={closeMobileFinishSheet}>Cancel</Button>

                {mobileFinishTrip ? (
                  <Button
                    variant="contained"
                    color={
                      mobileFinishMode === "resolved" ? "success" : "primary"
                    }
                    onClick={() =>
                      finishTrip(
                        mobileFinishTrip,
                        mobileFinishMode as "resolved" | "follow_up",
                      )
                    }
                    disabled={mobileCompleteDisabled}
                  >
                    {mobileFinishMode === "resolved"
                      ? "Complete as Resolved"
                      : "Complete as Follow-Up"}
                  </Button>
                ) : null}
              </DialogActions>
            </Dialog>

            <Dialog
              fullScreen={isMobile}
              open={Boolean(mobileCompletionResult)}
              onClose={() => setMobileCompletionResult(null)}
              fullWidth
              maxWidth="xs"
            >
              <DialogContent
                sx={{
                  pt: { xs: 7, sm: 4 },
                  pb: 2,
                }}
              >
                <Stack spacing={2.5} alignItems="center" textAlign="center">
                  <Box
                    sx={{
                      width: 86,
                      height: 86,
                      borderRadius: 999,
                      display: "grid",
                      placeItems: "center",
                      bgcolor: alpha(theme.palette.success.main, 0.14),
                      color: "success.main",
                    }}
                  >
                    <CheckRoundedIcon sx={{ fontSize: 52 }} />
                  </Box>

                  <Box>
                    <Typography variant="h5" fontWeight={900}>
                      {mobileCompletionResult?.mode === "resolved"
                        ? "Service Ticket Completed"
                        : "Follow-Up Saved"}
                    </Typography>
                    <Typography
                      variant="body1"
                      color="text.secondary"
                      sx={{ mt: 1 }}
                    >
                      Hours and materials were saved.
                      {mobileCompletionResult?.mode === "resolved"
                        ? " Original ticket is ready for billing."
                        : " Ticket is marked for follow-up."}
                    </Typography>
                  </Box>

                  {mobileCompletionResult?.newTicketId ? (
                    <Paper
                      variant="outlined"
                      sx={{
                        width: "100%",
                        p: 1.5,
                        borderRadius: 2,
                        bgcolor: alpha(theme.palette.success.main, 0.08),
                        borderColor: alpha(theme.palette.success.main, 0.24),
                        textAlign: "left",
                      }}
                    >
                      <Stack
                        direction="row"
                        spacing={1.25}
                        alignItems="flex-start"
                      >
                        <Box
                          sx={{
                            width: 44,
                            height: 44,
                            borderRadius: 2,
                            flexShrink: 0,
                            display: "grid",
                            placeItems: "center",
                            bgcolor: alpha(theme.palette.success.main, 0.14),
                            color: "success.main",
                          }}
                        >
                          <ScheduleRoundedIcon />
                        </Box>

                        <Box sx={{ minWidth: 0 }}>
                          <Typography
                            variant="subtitle2"
                            fontWeight={900}
                            color="success.main"
                          >
                            New service ticket created
                          </Typography>
                          <Typography variant="body2" sx={{ mt: 0.25 }}>
                            {ticket.customerDisplayName || "Customer"}
                          </Typography>
                          <Typography
                            variant="body2"
                            color="text.secondary"
                            sx={{ mt: 0.25 }}
                          >
                            {mobileCompletionResult.newTicketSummary ||
                              "Future service request"}
                          </Typography>
                        </Box>
                      </Stack>
                    </Paper>
                  ) : null}
                </Stack>
              </DialogContent>

              <DialogActions
                sx={{
                  p: 2,
                  pt: 0,
                  pb: "calc(16px + env(safe-area-inset-bottom))",
                  display: "grid",
                  gap: 1,
                }}
              >
                {mobileCompletionResult?.newTicketId ? (
                  <Button
                    variant="contained"
                    onClick={() => {
                      const nextId = mobileCompletionResult.newTicketId;
                      setMobileCompletionResult(null);
                      router.push(`/service-tickets/${nextId}`);
                    }}
                    sx={{ minHeight: 48, borderRadius: 999, fontWeight: 900 }}
                  >
                    View New Ticket
                  </Button>
                ) : null}

                <Button
                  variant={
                    mobileCompletionResult?.newTicketId
                      ? "outlined"
                      : "contained"
                  }
                  onClick={() => {
                    setMobileCompletionResult(null);
                    router.push("/technician/my-day");
                  }}
                  sx={{ minHeight: 48, borderRadius: 999, fontWeight: 900 }}
                >
                  Back to My Day
                </Button>
              </DialogActions>
            </Dialog>

            <Stack
              direction={{ xs: "column", md: "row" }}
              justifyContent="space-between"
              alignItems={{ xs: "stretch", md: "center" }}
              spacing={2}
              sx={{ minWidth: 0, maxWidth: "100%" }}
            >
              <Stack
                spacing={1}
                sx={{ minWidth: 0, maxWidth: "100%", flex: 1 }}
              >
                <Stack
                  direction="row"
                  spacing={1}
                  alignItems="center"
                  flexWrap="wrap"
                  useFlexGap
                  sx={{ minWidth: 0, maxWidth: "100%" }}
                >
                  <Typography
                    variant="h4"
                    fontWeight={800}
                    sx={{
                      minWidth: 0,
                      maxWidth: "100%",
                      overflowWrap: "anywhere",
                      wordBreak: "break-word",
                      fontSize: { xs: "1.8rem", sm: "2.125rem" },
                      lineHeight: 1.08,
                    }}
                  >
                    {ticket.issueSummary}
                  </Typography>
                  <Chip
                    label={formatTicketStatus(ticket.status)}
                    color={getTicketTone(ticket.status)}
                    size="small"
                  />
                  {currentPriority && <Chip size="small" variant="outlined" label={priorityInfo(currentPriority).label} sx={{color:priorityInfo(currentPriority).color,borderColor:priorityInfo(currentPriority).color,fontWeight:700}} />}
                </Stack>

                {!isFieldUser ? (
                  <Stack
                    direction="row"
                    spacing={0.75}
                    alignItems="center"
                    sx={{
                      minWidth: 0,
                      maxWidth: "100%",
                      overflow: "hidden",
                    }}
                  >
                    {(ticket.ticketCode || ticket.ticketNumber) ? <Typography variant="body2" color="text.secondary" fontWeight={700}>{ticket.ticketCode || `#${ticket.ticketNumber}`}</Typography> : null}
                    <Typography variant="caption" color="text.secondary">{["new","follow_up","scheduled","in_progress"].includes(ticket.status) && ticket.createdAt && Number.isFinite(Date.parse(ticket.createdAt)) ? `Open ${Math.max(0, Math.round((Date.UTC(new Date().getFullYear(),new Date().getMonth(),new Date().getDate())-Date.UTC(new Date(ticket.createdAt).getFullYear(),new Date(ticket.createdAt).getMonth(),new Date(ticket.createdAt).getDate()))/86400000))} days · ` : ""}Est. {ticket.estimatedDurationMinutes/60} hrs</Typography>
                    <IconButton
                      size="small"
                      aria-label="Copy internal service ticket ID" title="Copy internal ticket ID"
                      onClick={() =>
                        navigator.clipboard
                          .writeText(ticketId)
                          .catch(() => undefined)
                      }
                      sx={{ flexShrink: 0 }}
                    >
                      <ContentCopyRoundedIcon fontSize="small" />
                    </IconButton>
                  </Stack>
                ) : null}
              </Stack>

              <Stack
                direction={{ xs: "column", sm: "row" }}
                spacing={1}
                sx={{ width: { xs: "100%", md: "auto" }, minWidth: 0 }}
              >
                {canClaimAndStartFromTicket &&
                !ticket.assignedTechnicianId &&
                !hasOpenTrips(trips) ? (
                  <Button
                    variant="contained"
                    color="primary"
                    onClick={handleClaimAndStartTrip}
                    startIcon={<PlayArrowRoundedIcon />}
                    disabled={isInvoicedTicket}
                  >
                    Claim & Start Trip
                  </Button>
                ) : null}

                <Button
                  component={Link}
                  href="/service-tickets"
                  variant="outlined"
                  startIcon={<ArrowBackRoundedIcon />}
                  sx={{ width: { xs: "100%", sm: "auto" } }}
                >
                  Back to Tickets
                </Button>
              </Stack>
            </Stack>

            <Box
              sx={{
                display: "grid",
                gap: 2.5,
                minWidth: 0,
                maxWidth: "100%",
                overflowX: "clip",
                gridTemplateColumns: {
                  xs: "minmax(0, 1fr)",
                  lg: "minmax(0, 1.2fr) minmax(0, 0.95fr)",
                },
              }}
            >
              <Stack spacing={2.5} sx={{ minWidth: 0, maxWidth: "100%" }}>
                <Stack spacing={1} sx={{ minWidth: 0, maxWidth: "100%" }}>
                  <Box
                    sx={{
                      minWidth: 0,
                      maxWidth: "100%",
                      overflowX: "clip",
                      "& .MuiStack-root": { minWidth: 0 },
                      "& .MuiChip-root": { maxWidth: "100%" },
                      "& .MuiChip-label": {
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      },
                      "& .MuiTypography-root": {
                        minWidth: 0,
                        overflowWrap: "anywhere",
                      },
                    }}
                  >
                    <ServiceTicketLocationCard
                      customerDisplayName={ticket.customerDisplayName}
                      customerHref={
                        ticket.customerId
                          ? `/customers/${ticket.customerId}`
                          : undefined
                      }
                      serviceAddressLine1={ticket.serviceAddressLine1}
                      serviceAddressLine2={ticket.serviceAddressLine2}
                      serviceCity={ticket.serviceCity}
                      serviceState={ticket.serviceState}
                      servicePostalCode={ticket.servicePostalCode}
                      customerPhone={customerPhone}
                      customerEmail={customerEmail}
                      showEmail={!isFieldUser}
                      canEditServiceLocation={canDispatch}
                      editServiceLocationDisabled={isInvoicedTicket}
                      onEditServiceLocation={openEditLocationDialog}
                    />
                  </Box>

                  {locationOk ? (
                    <Alert severity="success">{locationOk}</Alert>
                  ) : null}
                </Stack>

                <Section
                  title="Job Details"
                  icon={<AssignmentTurnedInRoundedIcon color="primary" />}
                >
                  {canDispatch ? (
                    <Stack spacing={2}>
                      <Alert severity="info" variant="outlined">
                        Status changes are guarded by the trip lifecycle.
                        Customer cannot be changed from this page.
                      </Alert>

                      <Box
                        sx={{
                          display: "grid",
                          gap: 2,
                          gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" },
                        }}
                      >
                        <TextField
                          select
                          size="small"
                          label="Status"
                          value={ticketStatusEdit}
                          onChange={(e) =>
                            setTicketStatusEdit(e.target.value as TicketStatus)
                          }
                          disabled={isInvoicedTicket}
                        >
                          <MenuItem value="new">New</MenuItem>
                          <MenuItem value="scheduled">Scheduled</MenuItem>
                          <MenuItem value="in_progress">In Progress</MenuItem>
                          <MenuItem value="follow_up">Follow Up</MenuItem>
                          <MenuItem value="completed">Completed</MenuItem>
                          <MenuItem value="invoiced">Invoiced</MenuItem>
                          <MenuItem value="cancelled">Cancelled</MenuItem>
                        </TextField>

                        <TextField
                          size="small"
                          type="number"
                          label="Estimated Duration (hours)"
                          inputProps={{ min: 1, step: 0.5 }}
                          value={ticketEstimatedHoursEdit}
                          onChange={(e) =>
                            setTicketEstimatedHoursEdit(e.target.value)
                          }
                          disabled={isInvoicedTicket}
                          helperText="Minimum 1 hour. Use 0.5 hour increments."
                        />
                      </Box>

                      <TextField
                        size="small"
                        label="Issue Summary"
                        value={ticketIssueSummaryEdit}
                        onChange={(e) =>
                          setTicketIssueSummaryEdit(e.target.value)
                        }
                        disabled={isInvoicedTicket}
                      />

                      <TextField
                        multiline
                        minRows={4}
                        label="Issue Details"
                        value={ticketIssueDetailsEdit}
                        onChange={(e) =>
                          setTicketIssueDetailsEdit(e.target.value)
                        }
                        disabled={isInvoicedTicket}
                      />

                      <Stack
                        direction={{ xs: "column", sm: "row" }}
                        spacing={1}
                      >
                        <Button
                          variant="contained"
                          onClick={handleSaveTicketOverview}
                          disabled={ticketEditSaving || isInvoicedTicket}
                        >
                          {ticketEditSaving
                            ? "Saving..."
                            : "Save Ticket Overview"}
                        </Button>

                        {ticketEditErr ? (
                          <Alert severity="error">{ticketEditErr}</Alert>
                        ) : null}
                        {ticketEditOk ? (
                          <Alert severity="success">{ticketEditOk}</Alert>
                        ) : null}
                      </Stack>
                    </Stack>
                  ) : (
                    <Stack spacing={1}>
                      <Typography variant="body1">
                        <strong>Status:</strong>{" "}
                        {formatTicketStatus(ticket.status)}
                      </Typography>
                      <Typography variant="body1">
                        <strong>Issue Summary:</strong>{" "}
                        {ticket.issueSummary || "—"}
                      </Typography>
                      <Typography variant="body1">
                        <strong>Estimated Duration:</strong>{" "}
                        {Math.max(
                          1,
                          Number(ticket.estimatedDurationMinutes || 60) / 60,
                        )}{" "}
                        hour
                        {Math.max(
                          1,
                          Number(ticket.estimatedDurationMinutes || 60) / 60,
                        ) === 1
                          ? ""
                          : "s"}
                      </Typography>
                      <Typography
                        variant="body1"
                        sx={{ whiteSpace: "pre-wrap" }}
                      >
                        {ticket.issueDetails || "No additional issue details."}
                      </Typography>
                    </Stack>
                  )}
                </Section>

                {canDispatch ? (
                  <TicketDispatchPanel key={ticket.id} ticketId={ticket.id} variant="detail" />
                ) : null}

                <Box id="service-ticket-attachments">
                  <Section
                    title="Attachments"
                    icon={<AttachFileRoundedIcon color="primary" />}
                  >
                    <Stack spacing={2}>
                      {canAddTicketAttachments ? (
                        <Stack spacing={1.25}>
                          <Typography variant="body2" color="text.secondary">
                            Add customer-sent files before scheduling, capture a
                            new field photo, or attach photos/videos during the
                            visit.
                          </Typography>

                          <Box>
                            <Button
                              variant="contained"
                              startIcon={<AddPhotoAlternateRoundedIcon />}
                              disabled={attachmentUploading || isInvoicedTicket}
                              onClick={handleAttachmentMenuOpen}
                              fullWidth={isMobile}
                              sx={{ borderRadius: 999, fontWeight: 800 }}
                            >
                              {attachmentUploading
                                ? "Uploading..."
                                : "Add Attachment"}
                            </Button>

                            <input
                              ref={attachmentCameraInputRef}
                              hidden
                              type="file"
                              accept="image/*"
                              capture="environment"
                              onChange={handleAttachmentInputChange}
                            />
                            <input
                              ref={attachmentMediaInputRef}
                              hidden
                              type="file"
                              accept="image/*,video/*"
                              multiple
                              onChange={handleAttachmentInputChange}
                            />
                            <input
                              ref={attachmentFileInputRef}
                              hidden
                              type="file"
                              accept="image/*,video/*,application/pdf"
                              multiple
                              onChange={handleAttachmentInputChange}
                            />

                            <Menu
                              anchorEl={attachmentMenuAnchorEl}
                              open={Boolean(attachmentMenuAnchorEl)}
                              onClose={handleAttachmentMenuClose}
                              anchorOrigin={{
                                vertical: "bottom",
                                horizontal: "left",
                              }}
                              transformOrigin={{
                                vertical: "top",
                                horizontal: "left",
                              }}
                              PaperProps={{
                                sx: {
                                  mt: 1,
                                  minWidth: 260,
                                  borderRadius: 1,
                                  overflow: "hidden",
                                  boxShadow: theme.shadows[8],
                                },
                              }}
                            >
                              <MenuItem
                                onClick={() => triggerAttachmentInput("camera")}
                              >
                                <ListItemIcon>
                                  <AddPhotoAlternateRoundedIcon fontSize="small" />
                                </ListItemIcon>
                                <ListItemText
                                  primary="Camera"
                                  secondary="Take a new photo"
                                  primaryTypographyProps={{ fontWeight: 800 }}
                                />
                              </MenuItem>

                              <MenuItem
                                onClick={() => triggerAttachmentInput("media")}
                              >
                                <ListItemIcon>
                                  <ImageRoundedIcon fontSize="small" />
                                </ListItemIcon>
                                <ListItemText
                                  primary="Photos / Videos"
                                  secondary="Choose from this device"
                                  primaryTypographyProps={{ fontWeight: 800 }}
                                />
                              </MenuItem>

                              <MenuItem
                                onClick={() => triggerAttachmentInput("file")}
                              >
                                <ListItemIcon>
                                  <AttachFileRoundedIcon fontSize="small" />
                                </ListItemIcon>
                                <ListItemText
                                  primary="Files"
                                  secondary="Upload PDF, photo, or video"
                                  primaryTypographyProps={{ fontWeight: 800 }}
                                />
                              </MenuItem>
                            </Menu>
                          </Box>

                          <TextField
                            select
                            size="small"
                            label="Attachment Type"
                            value={attachmentPhase}
                            onChange={(e) =>
                              setAttachmentPhase(
                                e.target.value as ServiceTicketAttachmentPhase,
                              )
                            }
                            disabled={attachmentUploading || isInvoicedTicket}
                            fullWidth
                          >
                            <MenuItem value="customer_sent">
                              Customer Sent
                            </MenuItem>
                            <MenuItem value="before_visit">
                              Before Visit
                            </MenuItem>
                            <MenuItem value="during_visit">
                              During Visit
                            </MenuItem>
                            <MenuItem value="after_visit">After Visit</MenuItem>
                          </TextField>

                          <TextField
                            size="small"
                            label="Attachment Note (optional)"
                            value={attachmentNote}
                            onChange={(e) => setAttachmentNote(e.target.value)}
                            disabled={attachmentUploading || isInvoicedTicket}
                            placeholder="Example: Customer texted this photo before scheduling."
                            fullWidth
                          />
                        </Stack>
                      ) : (
                        <Alert severity="info" variant="outlined">
                          Attachments can be added by dispatch, admins,
                          managers, techs, and helpers.
                        </Alert>
                      )}

                      {attachmentErr ? (
                        <Alert severity="error">{attachmentErr}</Alert>
                      ) : null}
                      {attachmentOk ? (
                        <Alert severity="success">{attachmentOk}</Alert>
                      ) : null}

                      {attachments.length === 0 ? (
                        <Alert severity="info" variant="outlined">
                          No images, videos, or files have been added to this
                          service ticket yet.
                        </Alert>
                      ) : (
                        <Stack spacing={1}>
                          {attachments.map((attachment) => {
                            const isImage = attachment.fileType === "image";
                            const isVideo = attachment.fileType === "video";
                            const isPdf = attachment.fileType === "pdf";
                            const sizeLabel = formatBytes(attachment.size);

                            return (
                              <Paper
                                key={attachment.id}
                                variant="outlined"
                                sx={{
                                  p: 1,
                                  borderRadius: 2.25,
                                  bgcolor: alpha(
                                    theme.palette.primary.main,
                                    0.018,
                                  ),
                                }}
                              >
                                <Stack
                                  direction="row"
                                  spacing={1.25}
                                  alignItems="stretch"
                                  sx={{ minWidth: 0 }}
                                >
                                  <Box
                                    sx={{
                                      width: { xs: 96, sm: 106 },
                                      height: { xs: 128, sm: 142 },
                                      borderRadius: 1.75,
                                      overflow: "hidden",
                                      flexShrink: 0,
                                      display: "grid",
                                      placeItems: "center",
                                      bgcolor: alpha(
                                        theme.palette.primary.main,
                                        0.08,
                                      ),
                                      color: "primary.main",
                                      border: `1px solid ${alpha(theme.palette.primary.main, 0.18)}`,
                                    }}
                                  >
                                    {isImage && attachment.downloadUrl ? (
                                      <Box
                                        component="img"
                                        src={attachment.downloadUrl}
                                        alt={attachment.fileName}
                                        sx={{
                                          width: "100%",
                                          height: "100%",
                                          objectFit: "cover",
                                        }}
                                      />
                                    ) : isVideo && attachment.downloadUrl ? (
                                      <Box
                                        component="video"
                                        src={attachment.downloadUrl}
                                        muted
                                        playsInline
                                        preload="metadata"
                                        sx={{
                                          width: "100%",
                                          height: "100%",
                                          objectFit: "cover",
                                        }}
                                      />
                                    ) : isVideo ? (
                                      <MovieRoundedIcon sx={{ fontSize: 42 }} />
                                    ) : isImage ? (
                                      <ImageRoundedIcon sx={{ fontSize: 42 }} />
                                    ) : isPdf ? (
                                      <PictureAsPdfRoundedIcon
                                        sx={{ fontSize: 42 }}
                                      />
                                    ) : (
                                      <AttachFileRoundedIcon
                                        sx={{ fontSize: 42 }}
                                      />
                                    )}
                                  </Box>

                                  <Box
                                    sx={{
                                      minWidth: 0,
                                      flex: 1,
                                      display: "flex",
                                      flexDirection: "column",
                                      py: 0.25,
                                    }}
                                  >
                                    <Typography
                                      variant="subtitle2"
                                      fontWeight={900}
                                      sx={{
                                        overflow: "hidden",
                                        textOverflow: "ellipsis",
                                        whiteSpace: "nowrap",
                                        lineHeight: 1.2,
                                      }}
                                    >
                                      {attachment.fileName}
                                    </Typography>

                                    <Stack
                                      direction="row"
                                      spacing={0.75}
                                      flexWrap="wrap"
                                      useFlexGap
                                      sx={{ mt: 0.75 }}
                                    >
                                      <Chip
                                        size="small"
                                        label={formatAttachmentPhase(
                                          attachment.phase,
                                        )}
                                        variant="outlined"
                                        sx={{
                                          borderRadius: 1.5,
                                          fontWeight: 800,
                                        }}
                                      />
                                      {sizeLabel ? (
                                        <Chip
                                          size="small"
                                          label={sizeLabel}
                                          variant="outlined"
                                          sx={{ borderRadius: 1.5 }}
                                        />
                                      ) : null}
                                    </Stack>

                                    {attachment.note ? (
                                      <Typography
                                        variant="body2"
                                        color="text.secondary"
                                        sx={{
                                          mt: 0.75,
                                          whiteSpace: "pre-wrap",
                                          overflow: "hidden",
                                          display: "-webkit-box",
                                          WebkitLineClamp: 2,
                                          WebkitBoxOrient: "vertical",
                                        }}
                                      >
                                        {attachment.note}
                                      </Typography>
                                    ) : null}

                                    <Typography
                                      variant="caption"
                                      color="text.secondary"
                                      sx={{
                                        display: "block",
                                        mt: 0.75,
                                        lineHeight: 1.25,
                                      }}
                                    >
                                      Added{" "}
                                      {formatActivityDate(
                                        attachment.uploadedAt,
                                      )}
                                      {attachment.uploadedByName
                                        ? ` by ${attachment.uploadedByName}`
                                        : ""}
                                    </Typography>

                                    <Box sx={{ flex: 1 }} />

                                    <Stack
                                      direction="row"
                                      spacing={1}
                                      alignItems="center"
                                      flexWrap="wrap"
                                      useFlexGap
                                      sx={{ mt: 1 }}
                                    >
                                      <Button
                                        size="small"
                                        variant="outlined"
                                        startIcon={<OpenInNewRoundedIcon />}
                                        onClick={() =>
                                          openServiceTicketAttachment(
                                            attachment,
                                          )
                                        }
                                        sx={{
                                          borderRadius: 999,
                                          fontWeight: 800,
                                        }}
                                      >
                                        Open
                                      </Button>

                                      {canDeleteTicketAttachments ? (
                                        <IconButton
                                          size="small"
                                          color="error"
                                          onClick={() =>
                                            handleSoftDeleteServiceTicketAttachment(
                                              attachment,
                                            )
                                          }
                                        >
                                          <DeleteOutlineRoundedIcon />
                                        </IconButton>
                                      ) : null}
                                    </Stack>
                                  </Box>
                                </Stack>
                              </Paper>
                            );
                          })}
                        </Stack>
                      )}
                    </Stack>
                  </Section>
                </Box>
              </Stack>

              <Stack spacing={2.5} sx={{ minWidth: 0, maxWidth: "100%" }}>
                <Section
                  title="Trips"
                  icon={<ScheduleRoundedIcon color="primary" />}
                  action={
                    canDispatch ? (
                      <Button
                        component={Link}
                        href={`/service-tickets/${ticketId}/schedule`}
                        variant="contained"
                        disabled={isInvoicedTicket}
                      >
                        Schedule Trip
                      </Button>
                    ) : null
                  }
                >
                  <Stack spacing={1.5}>
                    {trips.length === 0 ? (
                      <Alert severity="info" variant="outlined">
                        No trips scheduled yet.
                      </Alert>
                    ) : null}

                    {trips.map((trip) => {
                      const canAct = canCurrentUserActOnTrip(trip);
                      const savingThis = Boolean(tripActionSaving[trip.id]);
                      const controlsWholeCrew = canControlServiceCrew;
                      const timerState = controlsWholeCrew
                        ? normalizeTripTimerState(trip)
                        : getWorkerTimerStatus(trip, myUid);
                      const pausedTrip = timerState === "paused";
                      const runningTrip = timerState === "running";
                      const timerDisplayUid =
                        String(
                          trip.crewConfirmed?.primaryTechUid ||
                            trip.crew?.primaryTechUid ||
                            Object.keys(trip.workerTimers || {})[0] ||
                            "",
                        ).trim();

                      const workerTimer = timerDisplayUid
                        ? getWorkerTimer(trip, timerDisplayUid, liveNowIso)
                        : null;

                      const isCompletedTrip =
                        normalizeTripStatus(trip.status) === "complete";

                      const legacyEndMs = trip.actualEndAt
                        ? Date.parse(trip.actualEndAt)
                        : liveNowMs;

                      const workerTimerEndMs =
                        workerTimer?.status === "complete" && workerTimer.endedAt
                          ? Date.parse(workerTimer.endedAt)
                          : isCompletedTrip && Number.isFinite(legacyEndMs)
                            ? legacyEndMs
                            : liveNowMs;

                      const workerTimerStartMs = workerTimer?.startedAt
                        ? Date.parse(workerTimer.startedAt)
                        : trip.actualStartAt
                          ? Date.parse(trip.actualStartAt)
                          : Number.NaN;

                      const hasCrewLeadTransfer = Object.values(trip.workerTimers || {}).some(timer => Boolean(timer.transferredLeadToUid));
                      const transferredNetMinutes = hasCrewLeadTransfer ? getTripActiveMinutesAt(trip, liveNowMs) : null;
                      const tripStartMs = Date.parse(trip.actualStartAt || "");
                      const transferGrossMinutes = Number.isFinite(tripStartMs) && Number.isFinite(legacyEndMs)
                        ? Math.max(0, Math.round((legacyEndMs - tripStartMs) / 60000)) : null;
                      const grossMinutes = hasCrewLeadTransfer && transferGrossMinutes !== null
                        ? transferGrossMinutes :
                        Number.isFinite(workerTimerStartMs) &&
                        Number.isFinite(workerTimerEndMs) &&
                        workerTimerEndMs >= workerTimerStartMs
                          ? Math.max(
                              0,
                              Math.round(
                                (workerTimerEndMs - workerTimerStartMs) / 60000,
                              ),
                            )
                          : Math.max(0, Number(trip.actualMinutes || 0));

                      const pausedMinutes = transferredNetMinutes !== null
                        ? Math.max(0, grossMinutes - transferredNetMinutes)
                        : workerTimer
                        ? sumWorkerPausedMinutes(
                            workerTimer.pauseBlocks,
                            workerTimerEndMs,
                          )
                        : Array.isArray(trip.pauseBlocks)
                          ? sumPausedMinutes(
                              trip.pauseBlocks,
                              new Date(workerTimerEndMs).toISOString(),
                            )
                          : 0;

                      const computedWorkerMinutes = timerDisplayUid
                        ? getWorkerTimerMinutesAt(
                            trip,
                            timerDisplayUid,
                            liveNowMs,
                          )
                        : 0;

                      const billableMinutes = transferredNetMinutes !== null
                        ? transferredNetMinutes
                        : computedWorkerMinutes !== null
                          ? Number(computedWorkerMinutes)
                          : Math.max(
                              0,
                              Number(
                                trip.actualMinutes ??
                                  grossMinutes - pausedMinutes,
                              ),
                            );
                      const finishMode = finishModeByTrip[trip.id] || "none";
                      const showFinishPanel =
                        normalizeTripStatus(trip.status) === "in_progress" &&
                        finishMode !== "none";
                      const anotherTripInProgress = hasInProgressTrips(
                        trips.filter((t) => t.id !== trip.id),
                      );
                      const canQuickStart =
                        canStartTripRole &&
                        canAct &&
                        timerState !== "running" &&
                        normalizeTripStatus(trip.status) !== "complete" &&
                        normalizeTripStatus(trip.status) !== "cancelled";
                      const workPerformedMissing =
                        finishMode === "follow_up" &&
                        !String(tripWorkNotes[trip.id] || "").trim();
                      const materialsCloseoutMissing = Boolean(getMaterialsCloseoutError(trip));
                      const followUpNoteMissing =
                        finishMode === "follow_up" &&
                        !String(tripFollowUpNotes[trip.id] || "").trim();
                      const resolutionNoteMissing =
                        finishMode === "resolved" &&
                        !String(tripResolutionNotes[trip.id] || "").trim();
                      // Display complete technician closeout notes. Do not
                      // truncate any saved text in the trip summary.
                      const completedResolutionNotes = String(
                        trip.resolutionNotes || "",
                      ).trim();
                      const completedFollowUpNotes = String(
                        trip.followUpNotes || "",
                      ).trim();
                      const completedMaterialsNotes = trip.noMaterialsUsed
                        ? "No materials used"
                        : materialLinesToText(getUsedMaterialsForBilling(trip));
                      const helperPayrollSummary =
                        getHelperPayrollSummary(trip);

                      return (
                        <Paper
                          key={trip.id}
                          variant="outlined"
                          sx={{
                            p: { xs: 1.25, sm: 1.5 },
                            borderRadius: 2.25,
                            borderColor: runningTrip
                              ? alpha(theme.palette.primary.main, 0.28)
                              : pausedTrip
                                ? alpha(theme.palette.warning.main, 0.3)
                                : alpha(theme.palette.divider, 0.72),
                            bgcolor: alpha(
                              theme.palette.background.paper,
                              0.96,
                            ),
                            boxShadow: "none",
                          }}
                        >
                          <Stack spacing={1.5}>
                            <Stack
                              direction="row"
                              justifyContent="space-between"
                              alignItems="flex-start"
                              flexWrap="wrap"
                            >
                              <Box sx={{ minWidth: 0, flex: 1 }}>
                                <Typography
                                  variant="caption"
                                  color="text.secondary"
                                  fontWeight={750}
                                  sx={{
                                    display: "block",
                                    lineHeight: 1.1,
                                    mb: 0.4,
                                    letterSpacing: "0.01em",
                                  }}
                                >
                                  Scheduled Visit
                                </Typography>

                                <Typography
                                  variant="h6"
                                  fontWeight={800}
                                  sx={{
                                    lineHeight: 1.15,
                                    overflowWrap: "anywhere",
                                    color: "text.primary",
                                  }}
                                >
                                  {formatTripDateLabel(trip.date)}
                                </Typography>

                                <Typography
                                  variant="h5"
                                  fontWeight={800}
                                  color="primary.main"
                                  sx={{
                                    mt: 0.35,
                                    lineHeight: 1.1,
                                    fontSize: { xs: "1.35rem", sm: "1.45rem" },
                                  }}
                                >
                                  {formatTripTimeRange(
                                    trip.startTime,
                                    trip.endTime,
                                  )}
                                </Typography>

                                <Stack
                                  direction="row"
                                  spacing={0.85}
                                  alignItems="center"
                                  flexWrap="wrap"
                                  useFlexGap
                                  sx={{ mt: 1 }}
                                >
                                  <Chip
                                    size="small"
                                    label={
                                      pausedTrip
                                        ? "Paused"
                                        : runningTrip
                                          ? "In Progress"
                                          : formatLifecycleTripStatus(
                                              trip.status,
                                            )
                                    }
                                    color={
                                      pausedTrip
                                        ? "warning"
                                        : runningTrip
                                          ? "info"
                                          : getTripTone(trip.status)
                                    }
                                    sx={{ borderRadius: 1.5, fontWeight: 800 }}
                                  />

                                  <Chip
                                    size="small"
                                    label={`Timer ${formatTimerStateLabel(timerState)}`}
                                    variant="outlined"
                                    sx={{ borderRadius: 1.5, fontWeight: 750 }}
                                  />

                                  {trip.dispatchOverride?.enabled ? (
                                    <Chip
                                      size="small"
                                      color="warning"
                                      variant="outlined"
                                      label="Dispatch Override"
                                      sx={{
                                        borderRadius: 1.5,
                                        fontWeight: 800,
                                      }}
                                    />
                                  ) : null}
                                </Stack>
                              </Box>

                              {canDispatch ? (
                                <Stack direction="row" spacing={1}>
                                  <IconButton
                                    onClick={() => openEditTrip(trip)}
                                    disabled={
                                      isInvoicedTicket ||
                                      !canEditTripSchedule(
                                        trip.status,
                                        trip.timerState,
                                      )
                                    }
                                  >
                                    <EditRoundedIcon />
                                  </IconButton>

                                  <IconButton
                                    color="error"
                                    onClick={() => handleSoftDeleteTrip(trip)}
                                    disabled={
                                      isInvoicedTicket ||
                                      !canCancelTrip(
                                        trip.status,
                                        trip.timerState,
                                      )
                                    }
                                  >
                                    <DeleteOutlineRoundedIcon />
                                  </IconButton>
                                </Stack>
                              ) : null}
                            </Stack>

                            <Stack spacing={1}>
                              {timerState === "not_started" ? (
                                <Button
                                  variant="contained"
                                  color="primary"
                                  size="large"
                                  startIcon={<PlayArrowRoundedIcon />}
                                  onClick={() => handleStartTrip(trip)}
                                  disabled={
                                    !canQuickStart ||
                                    savingThis ||
                                    isInvoicedTicket
                                  }
                                  fullWidth
                                  sx={{
                                    minHeight: 48,
                                    borderRadius: 999,
                                    fontWeight: 700,
                                  }}
                                >
                                  Start Trip
                                </Button>
                              ) : null}

                              <Stack
                                direction={{ xs: "column", sm: "row" }}
                                spacing={1}
                                useFlexGap
                                flexWrap="wrap"
                              >
                                {runningTrip ? (
                                  <Button
                                    variant="outlined"
                                    color="warning"
                                    startIcon={<PauseRoundedIcon />}
                                    onClick={() => handlePauseTrip(trip)}
                                    disabled={
                                      !canAct || savingThis || isInvoicedTicket
                                    }
                                    sx={{ minHeight: 44 }}
                                  >
                                    Pause Trip
                                  </Button>
                                ) : null}

                                {pausedTrip ? (
                                  <Button
                                    variant="contained"
                                    color="primary"
                                    startIcon={<PlayArrowRoundedIcon />}
                                    onClick={() => handleResumeTrip(trip)}
                                    disabled={
                                      !canAct || savingThis || isInvoicedTicket
                                    }
                                    sx={{ minHeight: 44 }}
                                  >
                                    Resume Trip
                                  </Button>
                                ) : null}

                                {canManageActiveCrew(trip) ? (
                                  <Button
                                    variant="outlined"
                                    color="primary"
                                    startIcon={<GroupAddRoundedIcon />}
                                    onClick={() => openCrewManager(trip)}
                                    disabled={savingThis || isInvoicedTicket}
                                    sx={{ minHeight: 44 }}
                                  >
                                    Manage Crew
                                  </Button>
                                ) : null}

                                {(!isMobile || canControlServiceCrew) &&
                                normalizeTripStatus(trip.status) ===
                                  "in_progress" ? (
                                  <>
                                    <Button
                                      variant="outlined"
                                      onClick={() => {
                                        if (isMobile) {
                                          setMobileFinishTripId(trip.id);
                                          setMobileFinishMode("follow_up");
                                        } else {
                                          setFinishModeByTrip((prev) => ({
                                            ...prev,
                                            [trip.id]: "follow_up",
                                          }));
                                        }
                                      }}
                                      disabled={
                                        !canAct ||
                                        savingThis ||
                                        !canFinishTrip(
                                          trip.status,
                                          trip.timerState,
                                        ) ||
                                        isInvoicedTicket
                                      }
                                    >
                                      Follow-Up
                                    </Button>

                                    <Button
                                      variant="outlined"
                                      onClick={() => {
                                        if (isMobile) {
                                          setMobileFinishTripId(trip.id);
                                          setMobileFinishMode("resolved");
                                        } else {
                                          setFinishModeByTrip((prev) => ({
                                            ...prev,
                                            [trip.id]: "resolved",
                                          }));
                                        }
                                      }}
                                      disabled={
                                        !canAct ||
                                        savingThis ||
                                        !canFinishTrip(
                                          trip.status,
                                          trip.timerState,
                                        ) ||
                                        isInvoicedTicket
                                      }
                                    >
                                      Resolved
                                    </Button>

                                    {finishMode !== "none" ? (
                                      <Button
                                        variant="outlined"
                                        onClick={() =>
                                          setFinishModeByTrip((prev) => ({
                                            ...prev,
                                            [trip.id]: "none",
                                          }))
                                        }
                                      >
                                        Clear
                                      </Button>
                                    ) : null}
                                  </>
                                ) : null}
                              </Stack>

                              {isMobile && !canControlServiceCrew &&
                              normalizeTripStatus(trip.status) ===
                                "in_progress" ? (
                                <Alert severity="info" variant="outlined">
                                  Finish actions still live in the trip finish
                                  sheet. Start, pause, and resume are available
                                  directly on this card.
                                </Alert>
                              ) : null}
                            </Stack>

                            <Paper
                              variant="outlined"
                              sx={{
                                p: 1,
                                borderRadius: 1,
                                bgcolor: alpha(
                                  theme.palette.background.default,
                                  0.16,
                                ),
                                borderColor: alpha(theme.palette.divider, 0.65),
                              }}
                            >
                              <Stack spacing={0.75}>
                                <Typography
                                  variant="caption"
                                  color="text.secondary"
                                  fontWeight={750}
                                >
                                  Crew
                                </Typography>

                                <Stack
                                  direction="row"
                                  spacing={0.75}
                                  flexWrap="wrap"
                                  useFlexGap
                                >
                                  <Chip
                                    size="small"
                                    variant="outlined"
                                    label={`${trip.crew?.primaryTechName || "Unassigned"} · Tech`}
                                    sx={{ borderRadius: 1.5, fontWeight: 700 }}
                                  />

                                  {trip.crew?.helperName ? (
                                    <Chip
                                      size="small"
                                      variant="outlined"
                                      label={`${trip.crew.helperName} · Helper`}
                                      sx={{
                                        borderRadius: 1.5,
                                        fontWeight: 700,
                                      }}
                                    />
                                  ) : null}

                                  {trip.crew?.secondaryTechName ? (
                                    <Chip
                                      size="small"
                                      variant="outlined"
                                      label={`${trip.crew.secondaryTechName} · 2nd Tech`}
                                      sx={{
                                        borderRadius: 1.5,
                                        fontWeight: 700,
                                      }}
                                    />
                                  ) : null}

                                  {trip.crew?.secondaryHelperName ? (
                                    <Chip
                                      size="small"
                                      variant="outlined"
                                      label={`${trip.crew.secondaryHelperName} · 2nd Helper`}
                                      sx={{
                                        borderRadius: 1.5,
                                        fontWeight: 700,
                                      }}
                                    />
                                  ) : null}
                                </Stack>
                              </Stack>
                            </Paper>

                            <Paper
                              variant="outlined"
                              sx={{
                                p: 1,
                                borderRadius: 1,
                                bgcolor: alpha(
                                  theme.palette.background.default,
                                  0.14,
                                ),
                                borderColor: alpha(theme.palette.divider, 0.6),
                              }}
                            >
                              <Stack
                                direction={{ xs: "column", sm: "row" }}
                                spacing={1}
                                divider={
                                  isMobile ? undefined : (
                                    <Divider
                                      orientation="vertical"
                                      flexItem
                                      sx={{
                                        borderColor: alpha(
                                          theme.palette.divider,
                                          0.55,
                                        ),
                                      }}
                                    />
                                  )
                                }
                              >
                                <Box sx={{ minWidth: 0, flex: 1 }}>
                                  <Typography
                                    variant="caption"
                                    color="text.secondary"
                                    fontWeight={750}
                                  >
                                    Net Time
                                  </Typography>
                                  <Typography variant="body2" fontWeight={800}>
                                    {formatMinutesDuration(billableMinutes)}
                                  </Typography>
                                </Box>

                                <Box sx={{ minWidth: 0, flex: 1 }}>
                                  <Typography
                                    variant="caption"
                                    color="text.secondary"
                                    fontWeight={750}
                                  >
                                    Gross
                                  </Typography>
                                  <Typography variant="body2" fontWeight={750}>
                                    {formatMinutesDuration(grossMinutes)}
                                  </Typography>
                                </Box>

                                <Box sx={{ minWidth: 0, flex: 1 }}>
                                  <Typography
                                    variant="caption"
                                    color="text.secondary"
                                    fontWeight={750}
                                  >
                                    Paused
                                  </Typography>
                                  <Typography variant="body2" fontWeight={750}>
                                    {formatMinutesDuration(pausedMinutes)}
                                  </Typography>
                                </Box>
                              </Stack>
                            </Paper>

                            {trip.dispatchOverride?.enabled ? (
                              <Alert
                                severity="warning"
                                variant="outlined"
                                sx={{
                                  borderRadius: 1.5,
                                  bgcolor: alpha(
                                    theme.palette.warning.main,
                                    0.055,
                                  ),
                                  borderColor: alpha(
                                    theme.palette.warning.main,
                                    0.38,
                                  ),
                                  py: 0.75,
                                  "& .MuiAlert-icon": {
                                    color: "warning.main",
                                  },
                                }}
                              >
                                <Typography variant="body2" fontWeight={750}>
                                  Dispatch Override:{" "}
                                  {trip.dispatchOverride.reason ||
                                    "No reason entered."}
                                </Typography>
                              </Alert>
                            ) : null}

                            {normalizeTripStatus(trip.status) === "complete" ? (
                              <>
                                <Typography
                                  variant="body2"
                                  color="text.secondary"
                                >
                                  Billable Hours:{" "}
                                  <strong>
                                    {getStoredOrComputedBillableHours(
                                      trip,
                                    ).toFixed(2)}
                                  </strong>
                                </Typography>

                                <Paper
                                  variant="outlined"
                                  sx={{
                                    p: 1.25,
                                    borderRadius: 1,
                                    backgroundColor: alpha(
                                      theme.palette.success.main,
                                      0.04,
                                    ),
                                  }}
                                >
                                  <Stack spacing={0.9}>
                                    <Typography
                                      variant="subtitle2"
                                      fontWeight={800}
                                    >
                                      Completed Summary
                                    </Typography>

                                    <Typography
                                      variant="body2"
                                      color="text.secondary"
                                    >
                                      <strong>Outcome:</strong>{" "}
                                      {String(trip.outcome || "")
                                        .trim()
                                        .toLowerCase() === "resolved"
                                        ? "Resolved"
                                        : String(trip.outcome || "")
                                              .trim()
                                              .toLowerCase() === "follow_up"
                                          ? "Follow-Up"
                                          : "Completed"}
                                    </Typography>

                                    <Typography
                                      variant="body2"
                                      color="text.secondary"
                                    >
                                      <strong>Helper in payroll:</strong>{" "}
                                      {helperPayrollSummary}
                                    </Typography>

                                    {completedResolutionNotes ? (
                                      <Box>
                                        <Typography
                                          variant="caption"
                                          color="text.secondary"
                                        >
                                          Resolution Notes (Full)
                                        </Typography>
                                        <Typography
                                          variant="body2"
                                          sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
                                        >
                                          {completedResolutionNotes}
                                        </Typography>
                                      </Box>
                                    ) : null}

                                    {completedFollowUpNotes ? (
                                      <Box>
                                        <Typography
                                          variant="caption"
                                          color="text.secondary"
                                        >
                                          Follow-Up Notes (Full)
                                        </Typography>
                                        <Typography
                                          variant="body2"
                                          sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
                                        >
                                          {completedFollowUpNotes}
                                        </Typography>
                                      </Box>
                                    ) : null}

                                    {completedMaterialsNotes ? (
                                      <Box>
                                        <Typography
                                          variant="caption"
                                          color="text.secondary"
                                        >
                                          Materials Used
                                        </Typography>
                                        <Typography
                                          variant="body2"
                                          sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
                                        >
                                          {completedMaterialsNotes}
                                        </Typography>
                                      </Box>
                                    ) : null}
                                  </Stack>
                                </Paper>
                              </>
                            ) : null}

                            <TextField
                              id={`trip-work-notes-${trip.id}`}
                              label={showFinishPanel && finishMode === "follow_up" ? "Work Performed (Required)" : "Field Notes (Optional)"}
                              multiline
                              minRows={3}
                              value={tripWorkNotes[trip.id] ?? ""}
                              error={showFinishPanel && workPerformedMissing}
                              helperText={
                                showFinishPanel && finishMode === "follow_up"
                                  ? "Describe what was completed before the return visit."
                                  : "For resolved trips, document completed work in Resolution Notes."
                              }
                              onChange={(e) =>
                                setTripWorkNotes((prev) => ({
                                  ...prev,
                                  [trip.id]: e.target.value,
                                }))
                              }
                              disabled={
                                !canAct ||
                                normalizeTripStatus(trip.status) ===
                                  "cancelled" ||
                                isInvoicedTicket
                              }
                            />

                            <Button
                              variant="outlined"
                              size="small"
                              startIcon={<NoteAltOutlinedIcon />}
                              onClick={() => handleSaveWorkNotes(trip)}
                              disabled={
                                !canAct ||
                                normalizeTripStatus(trip.status) ===
                                  "cancelled" ||
                                savingThis ||
                                isInvoicedTicket
                              }
                              sx={{
                                alignSelf: "flex-start",
                                borderRadius: 999,
                                fontWeight: 750,
                                px: 1.5,
                              }}
                            >
                              Save Field Notes
                            </Button>

                            {showFinishPanel && !isMobile ? (
                              <Paper
                                variant="outlined"
                                sx={{
                                  p: 1.25,
                                  borderRadius: 1,
                                  backgroundColor:
                                    finishMode === "resolved"
                                      ? alpha(theme.palette.success.main, 0.06)
                                      : alpha(theme.palette.warning.main, 0.08),
                                }}
                              >
                                <Stack spacing={1.25}>
                                  {billableMinutes > 600 ? (
                                    <Alert severity="warning">
                                      Timer exceeds 10 hours. Enter the actual
                                      worked hours below to confirm crew time.
                                    </Alert>
                                  ) : null}
                                  <TextField
                                    label="Actual hours worked"
                                    type="number"
                                    size="small"
                                    inputProps={{ min: 0.5, step: 0.5 }}
                                    value={
                                      typeof hoursOverrideByTrip[trip.id] ===
                                      "number"
                                        ? hoursOverrideByTrip[trip.id]
                                        : getDefaultServicePayrollHours(
                                            billableMinutes,
                                          )
                                    }
                                    onChange={(e) =>
                                      setHoursOverrideByTrip((prev) => ({
                                        ...prev,
                                        [trip.id]: Number(e.target.value),
                                      }))
                                    }
                                    helperText="Confirmed hours drive the lead/original crew timesheets. Anyone added or removed mid-trip uses their individual participation timer. Customer billing retains its separate 1-hour minimum."
                                  />

                                  {renderPartialCrewTimeReview(trip)}

                                  <FormControlLabel
                                    control={
                                      <Checkbox
                                        checked={
                                          helperConfirmedByTrip[trip.id] ?? true
                                        }
                                        onChange={(e) =>
                                          setHelperConfirmedByTrip((prev) => ({
                                            ...prev,
                                            [trip.id]: e.target.checked,
                                          }))
                                        }
                                      />
                                    }
                                    label="Include helper in payroll"
                                  />

                                  {finishMode === "follow_up" ? (
                                    <>
                                      <TextField
                                        label="Follow-Up Notes"
                                        multiline
                                        minRows={4}
                                        autoFocus
                                        value={tripFollowUpNotes[trip.id] ?? ""}
                                        onChange={(e) =>
                                          setTripFollowUpNotes((prev) => ({
                                            ...prev,
                                            [trip.id]: e.target.value,
                                          }))
                                        }
                                        error={followUpNoteMissing}
                                        helperText={
                                          followUpNoteMissing
                                            ? "Follow-up notes are required to complete as Follow-Up."
                                            : undefined
                                        }
                                      />

                                      {renderTripMaterialsEditor(trip.id)}

                                      <Button
                                        variant="contained"
                                        onClick={() =>
                                          finishTrip(trip, "follow_up")
                                        }
                                        disabled={
                                          !canAct ||
                                          savingThis ||
                                          isInvoicedTicket ||
                                          followUpNoteMissing ||
                                          workPerformedMissing ||
                                          materialsCloseoutMissing
                                        }
                                      >
                                        Complete as Follow-Up
                                      </Button>
                                    </>
                                  ) : null}

                                  {finishMode === "resolved" ? (
                                    <>
                                      <TextField
                                        label="Resolution Notes"
                                        multiline
                                        minRows={4}
                                        autoFocus
                                        value={
                                          tripResolutionNotes[trip.id] ?? ""
                                        }
                                        onChange={(e) =>
                                          setTripResolutionNotes((prev) => ({
                                            ...prev,
                                            [trip.id]: e.target.value,
                                          }))
                                        }
                                        error={resolutionNoteMissing}
                                        helperText={
                                          resolutionNoteMissing
                                            ? "Resolution notes are required to complete as Resolved."
                                            : undefined
                                        }
                                      />

                                      {renderTripMaterialsEditor(trip.id)}

                                      <Button
                                        variant="contained"
                                        color="success"
                                        onClick={() =>
                                          finishTrip(trip, "resolved")
                                        }
                                        disabled={
                                          !canAct ||
                                          savingThis ||
                                          isInvoicedTicket ||
                                          resolutionNoteMissing ||
                                          materialsCloseoutMissing
                                        }
                                      >
                                        Complete as Resolved — Ready to Bill
                                      </Button>
                                    </>
                                  ) : null}
                                </Stack>
                              </Paper>
                            ) : null}

                            {tripActionError[trip.id] ? (
                              <Alert severity="error">
                                {tripActionError[trip.id]}
                              </Alert>
                            ) : null}
                            {tripActionSuccess[trip.id] ? (
                              <Alert severity="success">
                                {tripActionSuccess[trip.id]}
                              </Alert>
                            ) : null}
                          </Stack>
                        </Paper>
                      );
                    })}
                  </Stack>
                </Section>

                <Section
                  title="Purchase Orders"
                  icon={<ReceiptLongRoundedIcon color="primary" />}
                >
                  <Stack spacing={2}>
                    {canDispatch && ticket?.id && !["cancelled", "invoiced"].includes(String(ticket.status)) && (
                      <Button
                        type="button"
                        color="primary"
                        variant="contained"
                        startIcon={<ShoppingCartRoundedIcon />}
                        onClick={() => router.push(`/material-orders/new?serviceTicketId=${encodeURIComponent(ticket.id)}`)}
                        sx={{ alignSelf: "flex-start", borderRadius: 2, minHeight: 44, fontWeight: 800 }}
                      >
                        Order Materials
                      </Button>
                    )}
                    {linkedMaterialOrders.length > 0 && (
                      <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 1 }}>
                        <Stack spacing={1}>
                          <Typography variant="subtitle2" fontWeight={800}>Linked Material Orders</Typography>
                          {linkedMaterialOrders.map((materialOrder) => (
                            <Stack key={materialOrder.id} direction={{ xs: "column", sm: "row" }} spacing={1} alignItems={{ xs: "flex-start", sm: "center" }} justifyContent="space-between">
                              <Box>
                                <Typography variant="body2" fontWeight={700}>{materialOrder.requestSummary}</Typography>
                                <Chip size="small" color={materialOrder.status === "received" || materialOrder.status === "picked_up" ? "success" : materialOrder.status === "cancelled" ? "error" : "warning"} label={materialOrder.status === "received" || materialOrder.status === "picked_up" ? "Materials Received — Ready to Schedule" : materialOrder.status.replaceAll("_", " ")} />
                              </Box>
                              <Button component={Link} href={`/material-orders/${materialOrder.id}`} variant="outlined" size="small">View Material Order</Button>
                            </Stack>
                          ))}
                        </Stack>
                      </Paper>
                    )}
                    <Stack
                      direction={{ xs: "column", sm: "row" }}
                      spacing={1.25}
                      alignItems={{ xs: "stretch", sm: "center" }}
                      justifyContent="space-between"
                    >
                      <Typography variant="body2" color="text.secondary">{purchaseOrders.length} purchase order{purchaseOrders.length === 1 ? "" : "s"}</Typography>

                      <Button
                        type="button"
                        variant="contained"
                        startIcon={<ReceiptLongRoundedIcon />}
                        onClick={handleGeneratePoFromTicket}
                        disabled={!canGeneratePoFromTicket || poGenerating}
                        sx={{
                          borderRadius: 2,
                          minHeight: 44,
                          fontWeight: 800,
                          whiteSpace: "nowrap",
                        }}
                      >
                        {poGenerating ? "Generating..." : "Generate PO#"}
                      </Button>
                    </Stack>

                    {!eligibleTripForPo && !isInvoicedTicket ? (
                      <Typography variant="caption" color="text.secondary">Schedule or open a trip to generate a PO number.</Typography>
                    ) : null}

                    {poError ? <Alert severity="error">{poError}</Alert> : null}
                    {poOk ? <Alert severity="success">{poOk}</Alert> : null}

                    {purchaseOrders.length === 0 ? (
                      null
                    ) : (
                      <Stack spacing={1.25}>
                        {purchaseOrders.map((po) => {
                          const invoiceAttachments = Array.isArray(
                            po.matchedAttachments,
                          )
                            ? po.matchedAttachments.filter((attachment) =>
                                String(attachment.downloadUrl || "").trim(),
                              )
                            : [];

                          const attachmentCount = invoiceAttachments.length;

                          const hasInvoice = Boolean(
                            po.matchedInvoiceId ||
                            po.invoiceEmailMessageId ||
                            attachmentCount > 0,
                          );

                          return (
                            <Paper
                              key={po.id}
                              variant="outlined"
                              sx={{
                                p: 1.5,
                                borderRadius: 2,
                                bgcolor: alpha(
                                  theme.palette.primary.main,
                                  0.025,
                                ),
                              }}
                            >
                              <Stack spacing={1.25}>
                                <Stack
                                  direction={{ xs: "column", sm: "row" }}
                                  spacing={1}
                                  alignItems={{
                                    xs: "flex-start",
                                    sm: "center",
                                  }}
                                  justifyContent="space-between"
                                >
                                  <Stack
                                    direction="row"
                                    spacing={1}
                                    alignItems="center"
                                    flexWrap="wrap"
                                    useFlexGap
                                  >
                                    <Typography
                                      sx={{
                                        fontFamily:
                                          "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
                                        fontWeight: 900,
                                        letterSpacing: "0.08em",
                                        fontSize: "1.05rem",
                                      }}
                                    >
                                      {po.poCode}
                                    </Typography>

                                    <Chip
                                      size="small"
                                      label={formatPurchaseOrderStatus(
                                        po.status,
                                      )}
                                      color={getPurchaseOrderTone(po.status)}
                                      variant="outlined"
                                      sx={{
                                        borderRadius: 1.5,
                                        fontWeight: 700,
                                      }}
                                    />

                                    {hasInvoice ? (
                                      <Chip
                                        size="small"
                                        label={
                                          attachmentCount > 0
                                            ? `Invoice matched • ${attachmentCount} attachment${attachmentCount === 1 ? "" : "s"}`
                                            : "Invoice matched"
                                        }
                                        color="success"
                                        variant="filled"
                                        sx={{
                                          borderRadius: 1.5,
                                          fontWeight: 700,
                                        }}
                                      />
                                    ) : null}
                                  </Stack>

                                  <Button
                                    type="button"
                                    size="small"
                                    variant="text"
                                    startIcon={<ContentCopyRoundedIcon />}
                                    onClick={() =>
                                      copyPurchaseOrderCode(po.poCode)
                                    }
                                    sx={{ borderRadius: 999, fontWeight: 700 }}
                                  >
                                    Copy
                                  </Button>
                                </Stack>

                                <Stack spacing={0.35}>
                                  <Typography
                                    variant="body2"
                                    color="text.secondary"
                                  >
                                    Generated{" "}
                                    {formatPurchaseOrderDate(po.createdAt)}
                                    {po.requestedByName
                                      ? ` by ${po.requestedByName}`
                                      : ""}
                                  </Typography>

                                  {po.vendorName ? (
                                    <Typography
                                      variant="body2"
                                      color="text.secondary"
                                    >
                                      Vendor: <strong>{po.vendorName}</strong>
                                    </Typography>
                                  ) : null}

                                  {po.tripId ? (
                                    <Typography
                                      variant="caption"
                                      color="text.secondary"
                                    >
                                      Trip: {po.tripId}
                                    </Typography>
                                  ) : null}
                                  {po.invoiceEmailSubject ? (
                                    <Typography
                                      variant="caption"
                                      color="text.secondary"
                                    >
                                      Email: {po.invoiceEmailSubject}
                                    </Typography>
                                  ) : null}

                                  {po.invoiceEmailMatchedAt ? (
                                    <Typography
                                      variant="caption"
                                      color="text.secondary"
                                    >
                                      Matched:{" "}
                                      {formatPurchaseOrderDate(
                                        po.invoiceEmailMatchedAt,
                                      )}
                                    </Typography>
                                  ) : null}
                                </Stack>

                                <Divider />

                                <Stack spacing={1}>
                                  <Stack
                                    direction="row"
                                    spacing={1}
                                    alignItems="center"
                                    flexWrap="wrap"
                                    useFlexGap
                                  >
                                    <PictureAsPdfRoundedIcon
                                      sx={{
                                        fontSize: 18,
                                        color:
                                          attachmentCount > 0
                                            ? "success.main"
                                            : "text.secondary",
                                      }}
                                    />

                                    <Typography
                                      variant="subtitle2"
                                      fontWeight={800}
                                    >
                                      Invoice PDF
                                    </Typography>

                                    <Chip
                                      size="small"
                                      color={
                                        attachmentCount > 0
                                          ? "success"
                                          : "default"
                                      }
                                      variant={
                                        attachmentCount > 0
                                          ? "filled"
                                          : "outlined"
                                      }
                                      label={
                                        attachmentCount > 0
                                          ? `${attachmentCount} PDF${attachmentCount === 1 ? "" : "s"} saved`
                                          : "No PDF saved yet"
                                      }
                                      sx={{
                                        borderRadius: 1.5,
                                        fontWeight: 700,
                                      }}
                                    />
                                  </Stack>

                                  {attachmentCount > 0 ? (
                                    <Stack spacing={1}>
                                      {invoiceAttachments.map(
                                        (attachment, index) => (
                                          <Paper
                                            key={
                                              attachment.id ||
                                              `${po.poCode}-attachment-${index}`
                                            }
                                            variant="outlined"
                                            sx={{
                                              p: 1.25,
                                              borderRadius: 1.5,
                                              bgcolor: alpha(
                                                theme.palette.success.main,
                                                0.045,
                                              ),
                                            }}
                                          >
                                            <Stack
                                              direction={{
                                                xs: "column",
                                                sm: "row",
                                              }}
                                              spacing={1}
                                              alignItems={{
                                                xs: "stretch",
                                                sm: "center",
                                              }}
                                              justifyContent="space-between"
                                            >
                                              <Box sx={{ minWidth: 0 }}>
                                                <Typography
                                                  variant="body2"
                                                  fontWeight={800}
                                                  sx={{
                                                    overflow: "hidden",
                                                    textOverflow: "ellipsis",
                                                    whiteSpace: "nowrap",
                                                  }}
                                                >
                                                  {attachment.filename ||
                                                    "Invoice PDF"}
                                                </Typography>

                                                <Typography
                                                  variant="caption"
                                                  color="text.secondary"
                                                >
                                                  {attachment.uploadedAt
                                                    ? `Uploaded ${formatPurchaseOrderDate(
                                                        attachment.uploadedAt,
                                                      )}`
                                                    : "Saved invoice attachment"}
                                                </Typography>
                                              </Box>

                                              <Stack
                                                direction="row"
                                                spacing={1}
                                              >
                                                <Button
                                                  type="button"
                                                  size="small"
                                                  variant="contained"
                                                  startIcon={
                                                    <OpenInNewRoundedIcon />
                                                  }
                                                  onClick={() =>
                                                    openPurchaseOrderAttachment(
                                                      attachment,
                                                    )
                                                  }
                                                  sx={{
                                                    borderRadius: 999,
                                                    fontWeight: 800,
                                                  }}
                                                >
                                                  Open PDF
                                                </Button>

                                                <Button
                                                  component="a"
                                                  href={attachment.downloadUrl}
                                                  target="_blank"
                                                  rel="noreferrer"
                                                  size="small"
                                                  variant="outlined"
                                                  startIcon={
                                                    <CloudDownloadRoundedIcon />
                                                  }
                                                  sx={{
                                                    borderRadius: 999,
                                                    fontWeight: 800,
                                                  }}
                                                >
                                                  Download
                                                </Button>
                                              </Stack>
                                            </Stack>
                                          </Paper>
                                        ),
                                      )}
                                    </Stack>
                                  ) : (
                                    <Alert severity="info" variant="outlined">
                                      No supplier invoice PDF has been attached
                                      to this PO yet.
                                    </Alert>
                                  )}
                                </Stack>
                              </Stack>
                            </Paper>
                          );
                        })}
                      </Stack>
                    )}
                  </Stack>
                </Section>

                <Section
                  title="Billing"
                  icon={<ReceiptLongRoundedIcon color="primary" />}
                >
                  {canCloseFollowUpWithoutReturnVisit ? (
                    <Alert
                      severity="warning"
                      variant="outlined"
                      sx={{ mb: 2 }}
                      action={
                        <Button
                          color="inherit"
                          size="small"
                          variant="outlined"
                          onClick={openCloseFollowUpDialog}
                          disabled={billingSaving || closeFollowUpSaving}
                          sx={{ fontWeight: 800, whiteSpace: "nowrap" }}
                        >
                          Close Follow-Up
                        </Button>
                      }
                    >
                      <strong>Customer no longer needs a return visit?</strong>{" "}
                      Close the follow-up and send the existing completed work
                      to Ready to Bill without changing the original trip
                      outcome.
                    </Alert>
                  ) : null}

                  {ticket.followUpClosure?.status ===
                  "closed_without_return_visit" ? (
                    <Alert severity="info" variant="outlined" sx={{ mb: 2 }}>
                      <strong>Follow-up closed without a return visit.</strong>{" "}
                      {ticket.followUpClosure.reasonLabel}. Note:{" "}
                      {ticket.followUpClosure.note}
                    </Alert>
                  ) : null}

                  {!ticket.billing ? (
                    <Stack spacing={1.5}>
                      <Typography variant="body2" color="text.secondary">Not ready to bill — complete a trip as Resolved to create the billing packet.</Typography>

                      {canBill ? (
                        <Stack
                          direction={{ xs: "column", sm: "row" }}
                          spacing={1}
                        >
                          <Button
                            variant="contained"
                            onClick={handleResyncBillingPacket}
                            disabled={billingSaving || isInvoicedTicket}
                          >
                            {billingSaving
                              ? "Resyncing..."
                              : "Resync Billing Packet"}
                          </Button>
                        </Stack>
                      ) : null}

                      {billingErr ? (
                        <Alert severity="error">{billingErr}</Alert>
                      ) : null}
                      {billingOk ? (
                        <Alert severity="success">{billingOk}</Alert>
                      ) : null}
                    </Stack>
                  ) : (
                    <Stack spacing={2}>
                      {ticket.billing.status === "creating_invoice" ? (
                        <Alert severity="info" variant="outlined">
                          Creating invoice in QuickBooks…
                        </Alert>
                      ) : null}

                      <Stack
                        direction={{ xs: "column", sm: "row" }}
                        justifyContent="space-between"
                        alignItems={{ xs: "flex-start", sm: "center" }}
                        spacing={1}
                      >
                        <Stack
                          direction="row"
                          spacing={1}
                          alignItems="center"
                          flexWrap="wrap"
                        >
                          <Typography variant="body1">Status:</Typography>
                          <Chip
                            size="small"
                            color={getBillingTone(ticket.billing.status)}
                            label={formatBillingPacketStatus(
                              ticket.billing.status,
                            )}
                          />
                          {ticket.billing.invoiceSource ? (
                            <Chip
                              size="small"
                              variant="outlined"
                              label={`Source: ${ticket.billing.invoiceSource}`}
                            />
                          ) : null}
                        </Stack>

                        {ticket.billing.readyToBillAt ? (
                          <Typography variant="body2" color="text.secondary">
                            Ready: {ticket.billing.readyToBillAt}
                          </Typography>
                        ) : null}
                      </Stack>

                      <Paper
                        variant="outlined"
                        sx={{ p: 1.5, borderRadius: 1 }}
                      >
                        <Stack spacing={1}>
                          <Typography variant="subtitle1" fontWeight={700}>
                            Labor Summary
                          </Typography>

                          <Typography variant="body1">
                            Expected billable hours:{" "}
                            <strong>
                              {Number(
                                ticket.billing.labor.totalHours || 0,
                              ).toFixed(2)}
                            </strong>
                          </Typography>

                          {ticket.billing.readyToBillTripId ? (
                            <Typography variant="body2" color="text.secondary">
                              Ready-to-bill trip:{" "}
                              {ticket.billing.readyToBillTripId}
                            </Typography>
                          ) : null}
                        </Stack>
                      </Paper>

                      <Paper
                        variant="outlined"
                        sx={{ p: 1.5, borderRadius: 1 }}
                      >
                        <Stack spacing={1.5}>
                          <Typography variant="subtitle1" fontWeight={700}>
                            Materials Billing
                          </Typography>

                          <TextField
                            label="Materials Summary"
                            multiline
                            minRows={4}
                            value={billingMaterialsSummaryEdit}
                            onChange={(e) =>
                              setBillingMaterialsSummaryEdit(e.target.value)
                            }
                            disabled={
                              !canBill || billingSaving || isInvoicedTicket
                            }
                            placeholder={`Example: Angle stop, wax ring, PVC fittings for drain reset`}
                            helperText="This will become the summarized materials line description for invoicing."
                          />

                          <TextField
                            label="Materials Amount"
                            type="number"
                            inputProps={{ min: 0, step: 0.01 }}
                            value={billingMaterialsAmountEdit}
                            onChange={(e) =>
                              setBillingMaterialsAmountEdit(e.target.value)
                            }
                            disabled={
                              !canBill || billingSaving || isInvoicedTicket
                            }
                            placeholder="0.00"
                            helperText="Enter the total billed materials amount."
                          />

                          {canBill ? (
                            <Stack
                              direction={{ xs: "column", sm: "row" }}
                              spacing={1}
                            >
                              <Button
                                variant="contained"
                                onClick={handleSaveBillingPacketDetails}
                                disabled={billingSaving || isInvoicedTicket}
                              >
                                {billingSaving
                                  ? "Saving..."
                                  : "Save Billing Details"}
                              </Button>
                            </Stack>
                          ) : null}
                        </Stack>
                      </Paper>

                      <Paper
                        variant="outlined"
                        sx={{ p: 1.5, borderRadius: 1 }}
                      >
                        <Stack spacing={1}>
                          <Typography variant="subtitle1" fontWeight={700}>
                            Invoice Details
                          </Typography>

                          <Typography variant="body2" color="text.secondary">
                            Resolution notes and work notes remain stored for
                            office reference, but the future QBO invoice flow
                            will use the service date range plus the summarized
                            labor/materials billing model.
                          </Typography>

                          {ticket.billing.qboDocNumber ? (
                            <Typography variant="body1">
                              Invoice Number:{" "}
                              <strong>{ticket.billing.qboDocNumber}</strong>
                            </Typography>
                          ) : null}

                          {ticket.billing.qboSyncedAt ? (
                            <Typography variant="body2" color="text.secondary">
                              Synced: {ticket.billing.qboSyncedAt}
                            </Typography>
                          ) : null}

                          {ticket.billing.qboInvoiceUrl ? (
                            <Button
                              component="a"
                              href={ticket.billing.qboInvoiceUrl}
                              target="_blank"
                              rel="noreferrer"
                              variant="outlined"
                            >
                              Open in QBO
                            </Button>
                          ) : null}

                          {isInvoicedTicket && ticket.billing.qboInvoiceId &&
                            ["admin", "manager"].includes(String(appUser?.role || "")) ? (
                            <>
                              <Button variant="outlined" startIcon={<RefreshRoundedIcon />}
                                onClick={handleRefreshQboBillingData} disabled={billingSaving}>
                                {billingSaving ? "Refreshing..." : "Refresh QBO Billing Data"}
                              </Button>
                              <Button variant="outlined" onClick={() => openSharedAllocation(ticket.id)} disabled={billingSaving || allocationBusy}>
                                Allocate Shared Invoice
                              </Button>
                            </>
                          ) : null}

                          {ticket.billing.invoiceError ? (
                            <Alert severity="error">
                              {ticket.billing.invoiceError}
                            </Alert>
                          ) : null}
                        </Stack>
                      </Paper>

                      {canBill ? (
                        <Stack
                          direction={{ xs: "column", sm: "row" }}
                          spacing={1}
                        >
                          {(ticket.billing.status === "ready_to_bill" ||
                            ticket.billing.status === "invoice_failed") &&
                          !isInvoicedTicket ? (
                            <Button
                              variant="contained"
                              onClick={handleCreateQboInvoice}
                              disabled={billingSaving}
                            >
                              {billingSaving
                                ? "Creating QBO Invoice..."
                                : ticket.billing.status === "invoice_failed"
                                  ? "Retry QBO Invoice"
                                  : "Create QBO Invoice"}
                            </Button>
                          ) : null}

                          <Button
                            variant="outlined"
                            onClick={openManualBilling}
                            disabled={billingSaving || isInvoicedTicket}
                          >
                            {billingSaving
                              ? "Working..."
                              : "Mark Invoiced Manually"}
                          </Button>

                          <Button
                            variant="outlined"
                            onClick={() => markBillingStatus("ready_to_bill")}
                            disabled={billingSaving || isInvoicedTicket}
                          >
                            Set Ready to Bill
                          </Button>

                          <Button
                            variant="outlined"
                            onClick={() => markBillingStatus("not_ready")}
                            disabled={billingSaving || isInvoicedTicket}
                          >
                            Set Not Ready
                          </Button>
                        </Stack>
                      ) : null}

                      {billingErr ? (
                        <Alert severity="error">{billingErr}</Alert>
                      ) : null}
                      {billingOk ? (
                        <Alert severity="success">{billingOk}</Alert>
                      ) : null}
                    </Stack>
                  )}
                </Section>

        {!loading && ticket && ticket.active !== false && ["completed", "invoiced"].includes(ticket.status) && ["admin", "manager"].includes(String(appUser?.role || "")) ? (
          <Paper variant="outlined" sx={{ p: 2, mb: 2 }}>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1} alignItems={{ xs: "stretch", sm: "center" }} justifyContent="space-between">
              <Box><Typography fontWeight={700}>Callback Management</Typography><Typography variant="body2" color="text.secondary">Review linked no-charge callbacks, attribution and recorded costs. Management only.</Typography></Box>
              <Button variant="outlined" disabled={callbackBusy} onClick={() => loadCallbackReview(ticket.id)}>Review Callbacks</Button>
            </Stack>
          </Paper>
        ) : null}
        {!authLoading && !loading && !error && authUser?.uid && ticket && ticket.active !== false && ["completed", "invoiced"].includes(ticket.status) && ["admin", "manager"].includes(String(appUser?.role || "")) ? (
          <TicketPerformanceCard
            key={JSON.stringify([authUser.uid, ticket.id, ticket.status, ticket.updatedAt, ticket.estimatedDurationMinutes, ticket.billing?.updatedAt, ticket.billing?.qboSyncedAt, billingSaving, allocationBusy, callbackBusy, ticketEditSaving, trips.map(t => [t.id,t.updatedAt,t.status])])}
            uid={authUser.uid}
            ticketId={ticket.id}
            invoiced={ticket.status === "invoiced" && ticket.billing?.status === "invoiced"}
            sourceBusy={billingSaving || allocationBusy || callbackBusy || ticketEditSaving}
          />
        ) : null}
                <Section
                  title="Ticket Audit & History"
                  icon={<HistoryRoundedIcon color="primary" />}
                  action={<IconButton aria-label={auditExpanded ? "Collapse ticket audit" : "Expand ticket audit"} aria-expanded={auditExpanded} onClick={()=>setAuditExpanded(!auditExpanded)}>{auditExpanded?<ExpandLessRoundedIcon/>:<ExpandMoreRoundedIcon/>}</IconButton>}
                >
                  {!auditExpanded ? <Stack spacing={.5}><Typography variant="body2" fontWeight={700}>Created by: {ticketCreator.createdByName}</Typography><Typography variant="caption" color="text.secondary">Created {formatActivityDate(ticket.createdAt)} · {allActivityEntriesForDisplay.length} events</Typography></Stack> : <Stack spacing={1.5}>
                    <Paper
                      variant="outlined"
                      sx={{
                        p: 1.5,
                        borderRadius: 1,
                        bgcolor: alpha(theme.palette.primary.main, 0.025),
                      }}
                    >
                      <Stack spacing={1}>
                        <Stack
                          direction="row"
                          spacing={1}
                          alignItems="center"
                          flexWrap="wrap"
                          useFlexGap
                        >
                          <Chip
                            size="small"
                            color={
                              ticket.active === false ? "default" : "success"
                            }
                            variant="outlined"
                            label={
                              ticket.active === false ? "Inactive" : "Active"
                            }
                            sx={{ borderRadius: 1, fontWeight: 800 }}
                          />
                        </Stack>

                        <Stack
                          direction={{ xs: "column", sm: "row" }}
                          spacing={1.25}
                          divider={
                            isMobile ? undefined : (
                              <Divider orientation="vertical" flexItem />
                            )
                          }
                        >
                          <Box sx={{ minWidth: 0, flex: 1 }}>
                            <Typography
                              variant="caption"
                              color="text.secondary"
                              fontWeight={800}
                            >
                              Created By
                            </Typography>
                            <Typography
                              variant="body2"
                              fontWeight={800}
                              sx={{ overflowWrap: "anywhere" }}
                            >
                              {ticketCreator.createdByName}
                            </Typography>
                            {ticketCreator.createdByRole ? (
                              <Typography
                                variant="caption"
                                color="text.secondary"
                              >
                                {ticketCreator.createdByRole}
                              </Typography>
                            ) : null}
                          </Box>

                          <Box sx={{ minWidth: 0, flex: 1 }}>
                            <Typography
                              variant="caption"
                              color="text.secondary"
                              fontWeight={800}
                            >
                              Created At
                            </Typography>
                            <Typography variant="body2" fontWeight={800}>
                              {formatActivityDate(ticket.createdAt)}
                            </Typography>
                          </Box>

                          <Box sx={{ minWidth: 0, flex: 1 }}>
                            <Typography
                              variant="caption"
                              color="text.secondary"
                              fontWeight={800}
                            >
                              Last Updated By
                            </Typography>
                            <Typography
                              variant="body2"
                              fontWeight={800}
                              sx={{ overflowWrap: "anywhere" }}
                            >
                              {knownCreatorName(lastAudit?.updatedByName) || (lastAudit?.updatedByUid ? knownCreatorName(userNameByUid[lastAudit.updatedByUid]) : "") || "Not recorded"}
                            </Typography>
                            {lastAudit?.updatedByRole ? (
                              <Typography
                                variant="caption"
                                color="text.secondary"
                              >
                                {lastAudit?.updatedByRole}
                              </Typography>
                            ) : null}
                          </Box>

                          <Box sx={{ minWidth: 0, flex: 1 }}>
                            <Typography
                              variant="caption"
                              color="text.secondary"
                              fontWeight={800}
                            >
                              Updated At
                            </Typography>
                            <Typography variant="body2" fontWeight={800}>
                              {formatActivityDate(lastAudit?.updatedAt)}
                            </Typography>
                          </Box>
                        </Stack>
                      </Stack>
                    </Paper>

                    <Divider />

                    <Stack
                      direction={{ xs: "column", sm: "row" }}
                      spacing={1.25}
                      justifyContent="space-between"
                      alignItems={{ xs: "stretch", sm: "center" }}
                    >
                      <Box>
                        <Typography variant="subtitle1" fontWeight={800}>
                          Activity Log
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          Timeline of meaningful ticket, trip, PO, attachment,
                          and billing events.
                        </Typography>
                      </Box>

                      <TextField
                        select
                        size="small"
                        label="Filter"
                        value={activityFilter}
                        onChange={(e) => setActivityFilter(e.target.value)}
                        sx={{ minWidth: { xs: "100%", sm: 170 } }}
                      >
                        {[
                          "all",
                          "ticket",
                          "trip",
                          "attachment",
                          "po",
                          "billing",
                          "location",
                        ].map((value) => (
                          <MenuItem key={value} value={value}>
                            {getActivityFilterLabel(value)}
                          </MenuItem>
                        ))}
                      </TextField>
                    </Stack>

                    {activityEntriesForDisplay.length === 0 ? (
                      <Alert severity="info" variant="outlined">
                        No activity matches this filter yet.
                      </Alert>
                    ) : (
                      <Stack spacing={0.9}>
                        {activityEntriesForDisplay.map((entry) => {
                          const tone = getActivityTone(entry.type);
                          const actor = entry.createdByName || "System";
                          const role = entry.createdByRole ||
                            (isTicketCreationActivity(entry) ? "Role not recorded" : "DC Flow");

                          return (
                            <Paper
                              key={entry.id}
                              variant="outlined"
                              sx={{
                                p: { xs: 1.15, sm: 1.35 },
                                borderRadius: 1.2,
                                minWidth: 0,
                                bgcolor: alpha(
                                  theme.palette.common.white,
                                  0.015,
                                ),
                                borderColor: alpha(theme.palette.divider, 0.9),
                                transition:
                                  "border-color 120ms ease, background-color 120ms ease",
                                "&:hover": {
                                  bgcolor: alpha(
                                    theme.palette.common.white,
                                    0.028,
                                  ),
                                  borderColor: alpha(
                                    theme.palette[tone].main,
                                    0.36,
                                  ),
                                },
                              }}
                            >
                              <Stack
                                direction="row"
                                spacing={1.25}
                                alignItems="flex-start"
                                sx={{ minWidth: 0 }}
                              >
                                <Box
                                  sx={{
                                    width: 32,
                                    height: 32,
                                    borderRadius: "999px",
                                    display: "grid",
                                    placeItems: "center",
                                    color: `${tone}.main`,
                                    bgcolor: alpha(
                                      theme.palette[tone].main,
                                      0.12,
                                    ),
                                    border: "1px solid",
                                    borderColor: alpha(
                                      theme.palette[tone].main,
                                      0.32,
                                    ),
                                    fontSize: 17,
                                    flexShrink: 0,
                                    mt: 0.15,
                                  }}
                                >
                                  {getActivityIcon(entry.type)}
                                </Box>

                                <Stack
                                  direction={{ xs: "column", md: "row" }}
                                  spacing={{ xs: 0.9, md: 1.5 }}
                                  justifyContent="space-between"
                                  alignItems={{
                                    xs: "stretch",
                                    md: "flex-start",
                                  }}
                                  sx={{ minWidth: 0, flex: 1 }}
                                >
                                  <Box sx={{ minWidth: 0, flex: 1 }}>
                                    <Typography
                                      variant="subtitle2"
                                      fontWeight={900}
                                      sx={{
                                        lineHeight: 1.2,
                                        overflowWrap: "anywhere",
                                      }}
                                    >
                                      {entry.title || "Activity"}
                                    </Typography>

                                    {entry.description ? (
                                      <Typography
                                        variant="body2"
                                        color="text.secondary"
                                        sx={{
                                          mt: 0.25,
                                          lineHeight: 1.35,
                                          overflowWrap: "anywhere",
                                        }}
                                      >
                                        {entry.description}
                                      </Typography>
                                    ) : null}

                                    {entry.details?.length ? (
                                      <Box
                                        sx={{
                                          mt: 0.85,
                                          pl: 1,
                                          borderLeft: "2px solid",
                                          borderColor: alpha(
                                            theme.palette[tone].main,
                                            0.38,
                                          ),
                                        }}
                                      >
                                        <Stack spacing={0.35}>
                                          {entry.details
                                            .slice(0, 8)
                                            .map((detail, detailIndex) => (
                                              <Typography
                                                key={`${entry.id}-detail-${detailIndex}`}
                                                variant="caption"
                                                color="text.secondary"
                                                sx={{
                                                  display: "block",
                                                  lineHeight: 1.35,
                                                  overflowWrap: "anywhere",
                                                }}
                                              >
                                                {detail}
                                              </Typography>
                                            ))}
                                        </Stack>
                                      </Box>
                                    ) : null}
                                  </Box>

                                  <Box
                                    sx={{
                                      minWidth: { xs: 0, md: 170 },
                                      textAlign: { xs: "left", md: "right" },
                                      flexShrink: 0,
                                      pt: { xs: 0.25, md: 0 },
                                    }}
                                  >
                                    <Typography
                                      variant="body2"
                                      fontWeight={900}
                                      sx={{
                                        lineHeight: 1.2,
                                        overflowWrap: "anywhere",
                                      }}
                                    >
                                      {actor}
                                    </Typography>
                                    <Typography
                                      variant="caption"
                                      color="text.secondary"
                                      display="block"
                                      sx={{ lineHeight: 1.25 }}
                                    >
                                      {role}
                                    </Typography>
                                    <Typography
                                      variant="caption"
                                      color="text.secondary"
                                      display="block"
                                      sx={{ lineHeight: 1.25, mt: 0.35 }}
                                    >
                                      {formatActivityDate(entry.createdAt)}
                                    </Typography>
                                  </Box>
                                </Stack>
                              </Stack>
                            </Paper>
                          );
                        })}
                      </Stack>
                    )}
                  </Stack>}
                </Section>
              </Stack>
            </Box>

            <Dialog
              open={Boolean(crewManagerTripId)}
              onClose={closeCrewManager}
              fullWidth
              maxWidth="sm"
            >
              <DialogTitle>Manage Active Crew</DialogTitle>
              <DialogContent dividers>
                <Stack spacing={2.25}>
                  <Alert severity="info" variant="outlined">
                    {crewManagerTrip &&
                    normalizeTripTimerState(crewManagerTrip) === "paused"
                      ? "This trip is paused. New crew will be assigned now, but their payroll timer will begin when the trip resumes."
                      : "Added crew begin earning payroll time when they join. Helper time is labor cost only and does not increase customer billable hours."}
                  </Alert>

                  {crewManagerTrip ? (
                    <Typography variant="body2" color="text.secondary">
                      Trip: {formatTripDateLabel(crewManagerTrip.date)} ·{" "}
                      {formatTripTimeRange(
                        crewManagerTrip.startTime,
                        crewManagerTrip.endTime,
                      )}
                    </Typography>
                  ) : null}

                  <Box>
                    <Typography
                      variant="subtitle2"
                      sx={{ mb: 1, fontWeight: 800 }}
                    >
                      Current crew
                    </Typography>
                    <Stack spacing={1}>
                      {crewManagerCurrentMembers.map((member) => (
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
                            <Typography
                              variant="body2"
                              sx={{ fontWeight: 800 }}
                              noWrap
                            >
                              {member.name}
                            </Typography>
                            <Typography variant="caption" color="text.secondary">
                              {member.primary
                                ? "Primary technician"
                                : member.participationRole === "helper"
                                  ? "Helper · payroll/labor cost only"
                                  : "Additional technician"}
                            </Typography>
                          </Box>

                          {/* DCFLOW_TRANSFER_CREW_LEAD_V1 */}
                          {!member.primary ? (
                            <Button
                              type="button"
                              color="error"
                              size="small"
                              variant="outlined"
                              startIcon={<PersonRemoveRoundedIcon />}
                              disabled={crewManagerSaving}
                              onClick={() => handleRemoveCrewFromTicket(member)}
                            >
                              Remove
                            </Button>
                          ) : canDispatch ? (
                            crewManagerCurrentMembers
                              .filter((candidate) => !candidate.primary && candidate.participationRole === "technician")
                              .map((candidate) => (
                                <Button
                                  key={candidate.uid}
                                  type="button"
                                  size="small"
                                  variant="outlined"
                                  disabled={crewManagerSaving}
                                  onClick={() => handleRemoveCrewFromTicket(member, candidate)}
                                >
                                  Transfer Lead
                                </Button>
                              ))
                          ) : null}
                        </Stack>
                      ))}
                    </Stack>
                  </Box>

                  <Divider />

                  <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>
                    Add someone to this trip
                  </Typography>

                  <FormControl fullWidth disabled={crewManagerSaving}>
                    <InputLabel id="ticket-mid-trip-employee-label">
                      Employee
                    </InputLabel>
                    <Select
                      labelId="ticket-mid-trip-employee-label"
                      value={crewManagerEmployeeUid}
                      label="Employee"
                      onChange={(event) =>
                        selectCrewManagerEmployee(String(event.target.value))
                      }
                    >
                      {crewManagerEligibleEmployees.map((employee) => (
                        <MenuItem key={employee.uid} value={employee.uid}>
                          {employee.displayName} ({formatFieldWorkerRole(employee.role)})
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>

                  <FormControl fullWidth disabled={crewManagerSaving}>
                    <InputLabel id="ticket-mid-trip-start-mode-label">
                      Actual start time
                    </InputLabel>
                    <Select
                      labelId="ticket-mid-trip-start-mode-label"
                      value={crewManagerStartMode}
                      label="Actual start time"
                      onChange={(event) => {
                        const mode = event.target.value as "now" | "earlier";
                        setCrewManagerStartMode(mode);
                        if (mode === "earlier" && !crewManagerEffectiveStartLocal) {
                          setCrewManagerEffectiveStartLocal(
                            toDateTimeLocalValue(nowIso()),
                          );
                        }
                      }}
                    >
                      <MenuItem value="now">Start now</MenuItem>
                      <MenuItem value="earlier">Started earlier</MenuItem>
                    </Select>
                  </FormControl>

                  {crewManagerStartMode === "earlier" ? (
                    <TextField
                      fullWidth
                      type="datetime-local"
                      label="When did they actually start?"
                      value={crewManagerEffectiveStartLocal}
                      onChange={(event) =>
                        setCrewManagerEffectiveStartLocal(event.target.value)
                      }
                      InputLabelProps={{ shrink: true }}
                      inputProps={{ max: toDateTimeLocalValue(nowIso()) }}
                      helperText="DCFlow keeps the time they were added for audit, but payroll uses this actual start time."
                      disabled={crewManagerSaving}
                    />
                  ) : null}

                  <FormControl fullWidth disabled={crewManagerSaving}>
                    <InputLabel id="ticket-mid-trip-role-label">
                      Participation role
                    </InputLabel>
                    <Select
                      labelId="ticket-mid-trip-role-label"
                      value={crewManagerParticipationRole}
                      label="Participation role"
                      onChange={(event) =>
                        setCrewManagerParticipationRole(
                          event.target.value as TripParticipationRole,
                        )
                      }
                    >
                      <MenuItem value="helper">
                        Helper — payroll/labor cost only
                      </MenuItem>
                      <MenuItem value="technician">
                        Technician — billable participant
                      </MenuItem>
                    </Select>
                  </FormControl>

                  {crewManagerError ? (
                    <Alert severity="error">{crewManagerError}</Alert>
                  ) : null}
                  {crewManagerSuccess ? (
                    <Alert severity="success">{crewManagerSuccess}</Alert>
                  ) : null}
                </Stack>
              </DialogContent>

              <DialogActions sx={{ p: 2 }}>
                <Button
                  type="button"
                  onClick={closeCrewManager}
                  disabled={crewManagerSaving}
                >
                  Done
                </Button>
                <Button
                  type="button"
                  variant="contained"
                  startIcon={<GroupAddRoundedIcon />}
                  disabled={crewManagerSaving || !crewManagerEmployeeUid}
                  onClick={handleAddCrewFromTicket}
                >
                  {crewManagerSaving ? "Saving..." : "Add to Trip"}
                </Button>
              </DialogActions>
            </Dialog>

            <Dialog
              open={showCloseFollowUpDialog}
              onClose={closeCloseFollowUpDialog}
              fullWidth
              maxWidth="sm"
            >
              <DialogTitle>Close Follow-Up — Ready to Bill</DialogTitle>

              <DialogContent dividers>
                <Stack spacing={2} sx={{ pt: 0.5 }}>
                  <Alert severity="info" variant="outlined">
                    The completed trip will remain recorded as{" "}
                    <strong>Follow-Up</strong>. This closes the outstanding
                    return visit and creates a billing packet for the completed
                    labor and materials already recorded.
                  </Alert>

                  <TextField
                    select
                    label="Reason"
                    value={closeFollowUpReason}
                    onChange={(e) => setCloseFollowUpReason(e.target.value)}
                    disabled={closeFollowUpSaving}
                    required
                    fullWidth
                  >
                    {FOLLOW_UP_CLOSURE_REASONS.map((reason) => (
                      <MenuItem key={reason.code} value={reason.code}>
                        {reason.label}
                      </MenuItem>
                    ))}
                  </TextField>

                  <TextField
                    label="Office Note"
                    value={closeFollowUpNote}
                    onChange={(e) => setCloseFollowUpNote(e.target.value)}
                    disabled={closeFollowUpSaving}
                    required
                    multiline
                    minRows={4}
                    fullWidth
                    placeholder="Customer called back and stated they no longer need us to return. Bill completed initial trip only."
                    helperText="Required. This note is preserved in the billing record and activity log."
                  />

                  {closeFollowUpErr ? (
                    <Alert severity="error">{closeFollowUpErr}</Alert>
                  ) : null}
                </Stack>
              </DialogContent>

              <DialogActions>
                <Button
                  onClick={closeCloseFollowUpDialog}
                  disabled={closeFollowUpSaving}
                >
                  Cancel
                </Button>
                <Button
                  variant="contained"
                  onClick={handleCloseFollowUpWithoutReturnVisit}
                  disabled={closeFollowUpSaving || !closeFollowUpNote.trim()}
                >
                  {closeFollowUpSaving
                    ? "Sending to Billing..."
                    : "Send to Ready to Bill"}
                </Button>
              </DialogActions>
            </Dialog>

            <Dialog
              open={showEditLocationDialog}
              onClose={() => {
                if (!locationSaving) {
                  setShowEditLocationDialog(false);
                  setLocationErr("");
                  setQuickAddMode(false);
                  resetQuickAddServiceLocationForm();
                }
              }}
              fullWidth
              maxWidth="md"
            >
              <DialogTitle>Edit Service Location</DialogTitle>

              <DialogContent dividers>
                <Stack spacing={2} sx={{ pt: 0.5 }}>
                  <Alert severity="info" variant="outlined">
                    Customer stays locked on this ticket. Choose one of this
                    customer&apos;s service locations, or quick add a new one
                    using Google address search.
                  </Alert>

                  <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 2 }}>
                    <Stack spacing={0.75}>
                      <Typography variant="body2" color="text.secondary">
                        Customer
                      </Typography>
                      <Typography variant="subtitle1" fontWeight={800}>
                        {ticket.customerDisplayName || "Customer"}
                      </Typography>
                    </Stack>
                  </Paper>

                  {!quickAddMode ? (
                    <Stack spacing={2}>
                      <TextField
                        select
                        label="Service Location"
                        value={selectedServiceAddressId}
                        onChange={(e) =>
                          setSelectedServiceAddressId(e.target.value)
                        }
                        disabled={locationSaving}
                        helperText={
                          customerServiceAddresses.length > 0
                            ? "Select an existing service location saved on the customer record."
                            : "No active service locations found. Quick add one below."
                        }
                      >
                        <MenuItem value="">Select service location…</MenuItem>
                        {customerServiceAddresses.map((addr) => (
                          <MenuItem key={addr.id} value={addr.id}>
                            {(addr.label || "Service Address") +
                              (addr.isPrimary ? " (Primary)" : "")}{" "}
                            — {addr.addressLine1}, {addr.city}
                          </MenuItem>
                        ))}
                      </TextField>

                      {selectedServiceAddressId
                        ? (() => {
                            const selected = customerServiceAddresses.find(
                              (addr) => addr.id === selectedServiceAddressId,
                            );

                            if (!selected) return null;

                            return (
                              <Paper
                                variant="outlined"
                                sx={{
                                  p: 1.5,
                                  borderRadius: 2,
                                  backgroundColor: alpha(
                                    theme.palette.primary.main,
                                    0.035,
                                  ),
                                }}
                              >
                                <Typography
                                  variant="body2"
                                  color="text.secondary"
                                >
                                  Selected location
                                </Typography>
                                <Typography
                                  variant="body1"
                                  fontWeight={800}
                                  sx={{ mt: 0.5 }}
                                >
                                  {selected.label || "Service Address"}
                                </Typography>
                                <Typography
                                  variant="body2"
                                  color="text.secondary"
                                  sx={{ mt: 0.5 }}
                                >
                                  {buildInlineAddress(
                                    selected.addressLine1,
                                    selected.addressLine2,
                                    selected.city,
                                    selected.state,
                                    selected.postalCode,
                                  )}
                                </Typography>
                              </Paper>
                            );
                          })()
                        : null}

                      <Button
                        variant="outlined"
                        startIcon={<AddHomeRoundedIcon />}
                        onClick={() => {
                          setLocationErr("");
                          resetQuickAddServiceLocationForm();
                          setQuickAddMode(true);
                        }}
                        disabled={locationSaving}
                        sx={{
                          alignSelf: "flex-start",
                          borderRadius: 999,
                          fontWeight: 700,
                        }}
                      >
                        Quick Add Service Location
                      </Button>
                    </Stack>
                  ) : (
                    <Stack spacing={2}>
                      <Typography variant="subtitle1" fontWeight={800}>
                        Quick Add Service Location
                      </Typography>

                      <TextField
                        label="Label"
                        value={quickServiceLabel}
                        onChange={(e) => setQuickServiceLabel(e.target.value)}
                        fullWidth
                        placeholder="Home, Rental House, Shop, Weekend House..."
                        disabled={locationSaving}
                      />

                      <AddressAutocompleteField
                        label="Search address"
                        value={quickServiceAddressSearch}
                        onChange={(value) => {
                          setQuickServiceAddressSearch(value);
                          markQuickServiceAddressManual();
                        }}
                        onSelectAddress={
                          handleQuickServiceGoogleAddressSelected
                        }
                        helperText="Start typing to search for a real address, or keep entering it manually below."
                        placeholder="Start typing a service address..."
                        disabled={locationSaving}
                      />

                      <Stack
                        direction="row"
                        spacing={1}
                        flexWrap="wrap"
                        useFlexGap
                      >
                        <Chip
                          size="small"
                          label={
                            quickServiceAddressSource === "google_places"
                              ? "Google suggested"
                              : "Manual entry"
                          }
                          color={
                            quickServiceAddressSource === "google_places"
                              ? "primary"
                              : "default"
                          }
                          variant={
                            quickServiceAddressSource === "google_places"
                              ? "filled"
                              : "outlined"
                          }
                          sx={{ borderRadius: 99, fontWeight: 700 }}
                        />
                      </Stack>

                      <TextField
                        label="Address line 1"
                        value={quickServiceAddressLine1}
                        onChange={(e) => {
                          setQuickServiceAddressLine1(e.target.value);
                          markQuickServiceAddressManual();
                        }}
                        required
                        fullWidth
                        disabled={locationSaving}
                      />

                      <TextField
                        label="Address line 2"
                        value={quickServiceAddressLine2}
                        onChange={(e) => {
                          setQuickServiceAddressLine2(e.target.value);
                          markQuickServiceAddressManual();
                        }}
                        fullWidth
                        disabled={locationSaving}
                      />

                      <Box
                        sx={{
                          display: "grid",
                          gridTemplateColumns: {
                            xs: "1fr",
                            sm: "repeat(3, minmax(0, 1fr))",
                          },
                          gap: 2,
                        }}
                      >
                        <TextField
                          label="City"
                          value={quickServiceCity}
                          onChange={(e) => {
                            setQuickServiceCity(e.target.value);
                            markQuickServiceAddressManual();
                          }}
                          required
                          fullWidth
                          disabled={locationSaving}
                        />

                        <TextField
                          label="State"
                          value={quickServiceState}
                          onChange={(e) => {
                            setQuickServiceState(e.target.value);
                            markQuickServiceAddressManual();
                          }}
                          required
                          fullWidth
                          disabled={locationSaving}
                        />

                        <TextField
                          label="Postal code"
                          value={quickServicePostalCode}
                          onChange={(e) => {
                            setQuickServicePostalCode(e.target.value);
                            markQuickServiceAddressManual();
                          }}
                          required
                          fullWidth
                          disabled={locationSaving}
                        />
                      </Box>

                      <TextField
                        label="Notes"
                        value={quickServiceNotes}
                        onChange={(e) => setQuickServiceNotes(e.target.value)}
                        multiline
                        minRows={3}
                        fullWidth
                        disabled={locationSaving}
                      />

                      <Button
                        variant="outlined"
                        onClick={() => {
                          setQuickAddMode(false);
                          resetQuickAddServiceLocationForm();
                          setLocationErr("");
                        }}
                        disabled={locationSaving}
                        sx={{
                          alignSelf: "flex-start",
                          borderRadius: 999,
                          fontWeight: 700,
                        }}
                      >
                        Back to Existing Locations
                      </Button>
                    </Stack>
                  )}

                  {locationErr ? (
                    <Alert severity="error">{locationErr}</Alert>
                  ) : null}
                </Stack>
              </DialogContent>

              <DialogActions>
                <Button
                  onClick={() => {
                    setShowEditLocationDialog(false);
                    setLocationErr("");
                    setQuickAddMode(false);
                    resetQuickAddServiceLocationForm();
                  }}
                  disabled={locationSaving}
                >
                  Cancel
                </Button>

                {quickAddMode ? (
                  <Button
                    variant="contained"
                    startIcon={<AddHomeRoundedIcon />}
                    onClick={handleQuickAddAndUseServiceLocation}
                    disabled={locationSaving || isInvoicedTicket}
                  >
                    {locationSaving ? "Saving..." : "Add & Use Location"}
                  </Button>
                ) : (
                  <Button
                    variant="contained"
                    onClick={handleSaveSelectedServiceLocation}
                    disabled={
                      locationSaving ||
                      isInvoicedTicket ||
                      !selectedServiceAddressId
                    }
                  >
                    {locationSaving ? "Saving..." : "Save Location"}
                  </Button>
                )}
              </DialogActions>
            </Dialog>

            <Dialog
              open={Boolean(editTripId)}
              onClose={() => setEditTripId(null)}
              fullWidth
              maxWidth="sm"
            >
              <DialogTitle>Edit / Reschedule Trip</DialogTitle>

              <DialogContent dividers>
                <Stack spacing={2} sx={{ pt: 0.5 }}>
                  <TextField
                    type="date"
                    label="Date"
                    value={editTripDate}
                    onChange={(e) => setEditTripDate(e.target.value)}
                    InputLabelProps={{ shrink: true }}
                  />

                  <TextField
                    select
                    label="Time Window"
                    value={editTripTimeWindow}
                    onChange={(e) =>
                      setEditTripTimeWindow(e.target.value as TripTimeWindow)
                    }
                  >
                    <MenuItem value="am">Morning (8:00–12:00)</MenuItem>
                    <MenuItem value="pm">Afternoon (1:00–5:00)</MenuItem>
                    <MenuItem value="all_day">All Day (8:00–5:00)</MenuItem>
                    <MenuItem value="custom">Custom</MenuItem>
                  </TextField>

                  <TextField
                    type="time"
                    label="Start Time"
                    value={editTripStartTime}
                    onChange={(e) => setEditTripStartTime(e.target.value)}
                    InputLabelProps={{ shrink: true }}
                  />

                  <TextField
                    type="time"
                    label="End Time"
                    value={editTripEndTime}
                    onChange={(e) => setEditTripEndTime(e.target.value)}
                    InputLabelProps={{ shrink: true }}
                  />

                  <TextField
                    select
                    label="Lead Field Worker"
                    value={editTripPrimaryTechUid}
                    onChange={(e) => setEditTripPrimaryTechUid(e.target.value)}
                  >
                    <MenuItem value="">Select a field worker…</MenuItem>
                    {technicians.map((tech) => {
                      const option = availabilityForOption({
                        uid: tech.uid,
                        name: tech.displayName,
                        role:
                          normalizeRole(tech.role) === "helper" ||
                          normalizeRole(tech.role) === "apprentice"
                            ? "helper"
                            : "technician",
                        date: editTripDate,
                        timeWindow: editTripTimeWindow,
                        startTime: editTripStartTime,
                        endTime: editTripEndTime,
                        holidayNames: editHolidayNames,
                        holidayOverrideEnabled: editTripHolidayOverride,
                        excludeTripId: editTripId,
                      });

                      return (
                        <MenuItem
                          key={tech.uid}
                          value={tech.uid}
                          disabled={option.disabled}
                        >
                          {option.label} ({formatFieldWorkerRole(tech.role)})
                        </MenuItem>
                      );
                    })}
                  </TextField>

                  <TextField
                    select
                    label="Secondary Technician (optional)"
                    value={editTripSecondaryTechUid}
                    onChange={(e) =>
                      setEditTripSecondaryTechUid(e.target.value)
                    }
                  >
                    <MenuItem value="">— None —</MenuItem>
                    {technicians
                      .filter((tech) => tech.uid !== editTripPrimaryTechUid)
                      .map((tech) => {
                        const option = availabilityForOption({
                          uid: tech.uid,
                          name: tech.displayName,
                          role: "technician",
                          date: editTripDate,
                          timeWindow: editTripTimeWindow,
                          startTime: editTripStartTime,
                          endTime: editTripEndTime,
                          holidayNames: editHolidayNames,
                          holidayOverrideEnabled: editTripHolidayOverride,
                          excludeTripId: editTripId,
                        });

                        return (
                          <MenuItem
                            key={tech.uid}
                            value={tech.uid}
                            disabled={option.disabled}
                          >
                            {option.label}
                          </MenuItem>
                        );
                      })}
                  </TextField>

                  <FormControlLabel
                    control={
                      <Checkbox
                        checked={editTripUseDefaultHelper}
                        onChange={(e) =>
                          setEditTripUseDefaultHelper(e.target.checked)
                        }
                      />
                    }
                    label="Auto-fill crew for selected date"
                  />

                  {editTripUseDefaultHelper && !editDailyCrew.ready ? <Alert severity={editDailyCrew.error ? "error" : "info"}>{editDailyCrew.error || "Loading daily crew…"}</Alert> : null}
                  {editTripUseDefaultHelper && defaultHelpersForEditPrimary.length > 2 ? <Alert severity="warning">More than two helpers assigned. Turn off auto-fill and choose two.</Alert> : null}
                  {editTripUseDefaultHelper && editDailyCrew.ready && editDailyCrew.rows.some(r => r.active && [editTripPrimaryTechUid, editTripSecondaryTechUid].includes(r.assignedTechUid)) ? <Alert severity="info">Daily crew reassignment applied for {editTripDate}.</Alert> : null}
                  <TextField
                    select
                    label="Helper / Apprentice (optional)"
                    value={editTripHelperUid}
                    onChange={(e) => {
                      setEditTripUseDefaultHelper(false);
                      setEditTripHelperUid(e.target.value);
                    }}
                  >
                    <MenuItem value="">— None —</MenuItem>
                    {helperCandidates.map((helper) => {
                      const option = availabilityForOption({
                        uid: helper.uid,
                        name: helper.name,
                        role: "helper",
                        date: editTripDate,
                        timeWindow: editTripTimeWindow,
                        startTime: editTripStartTime,
                        endTime: editTripEndTime,
                        holidayNames: editHolidayNames,
                        holidayOverrideEnabled: editTripHolidayOverride,
                        excludeTripId: editTripId,
                      });

                      return (
                        <MenuItem
                          key={helper.uid}
                          value={helper.uid}
                          disabled={option.disabled}
                        >
                          {option.label}
                        </MenuItem>
                      );
                    })}
                  </TextField>

                  <TextField
                    select
                    label="Secondary Helper (optional)"
                    value={editTripSecondaryHelperUid}
                    onChange={(e) => { setEditTripUseDefaultHelper(false); setEditTripSecondaryHelperUid(e.target.value); }}
                  >
                    <MenuItem value="">— None —</MenuItem>
                    {helperCandidates.map((helper) => {
                      const option = availabilityForOption({
                        uid: helper.uid,
                        name: helper.name,
                        role: "helper",
                        date: editTripDate,
                        timeWindow: editTripTimeWindow,
                        startTime: editTripStartTime,
                        endTime: editTripEndTime,
                        holidayNames: editHolidayNames,
                        holidayOverrideEnabled: editTripHolidayOverride,
                        excludeTripId: editTripId,
                      });

                      return (
                        <MenuItem
                          key={helper.uid}
                          value={helper.uid}
                          disabled={option.disabled}
                        >
                          {option.label}
                        </MenuItem>
                      );
                    })}
                  </TextField>

                  <TextField
                    multiline
                    minRows={3}
                    label="Trip Notes"
                    value={editTripNotes}
                    onChange={(e) => setEditTripNotes(e.target.value)}
                  />

                  {editHolidayNames.length > 0 ? (
                    <Alert
                      severity={editTripHolidayOverride ? "success" : "warning"}
                      variant="outlined"
                    >
                      {editTripHolidayOverride
                        ? `Holiday override enabled for ${editHolidayNames.join(", ")}.`
                        : `Selected day falls on ${editHolidayNames.join(", ")}. Save stays blocked until Holiday Override is enabled.`}
                    </Alert>
                  ) : null}

                  {editHolidayNames.length > 0 && canDispatch ? (
                    <FormControlLabel
                      control={
                        <Checkbox
                          checked={editTripHolidayOverride}
                          onChange={(e) =>
                            setEditTripHolidayOverride(e.target.checked)
                          }
                        />
                      }
                      label="Override holiday conflict for this trip"
                    />
                  ) : null}

                  {editDispatchConflicts.hardMessages.length > 0 ? (
                    <Alert severity="error" variant="outlined">
                      {editDispatchConflicts.hardMessages[0]}
                    </Alert>
                  ) : null}

                  {editDispatchConflicts.softMessages.length > 0 &&
                  editDispatchConflicts.hardMessages.length === 0 ? (
                    <Stack spacing={1.25}>
                      <Alert severity="warning" variant="outlined">
                        {editDispatchConflicts.softMessages[0]}
                      </Alert>

                      <FormControlLabel
                        control={
                          <Checkbox
                            checked={editTripDispatchOverrideEnabled}
                            onChange={(e) =>
                              setEditTripDispatchOverrideEnabled(
                                e.target.checked,
                              )
                            }
                          />
                        }
                        label="Dispatch Override — schedule this as a planned trip"
                      />

                      {editTripDispatchOverrideEnabled ? (
                        <TextField
                          label="Dispatch Override Reason"
                          value={editTripDispatchOverrideReason}
                          onChange={(e) =>
                            setEditTripDispatchOverrideReason(e.target.value)
                          }
                          placeholder="Example: Confirmed with Josh that he is wrapping up and proceeding directly to this customer."
                          multiline
                          minRows={2}
                        />
                      ) : null}
                    </Stack>
                  ) : null}

                  {editTripErr ? (
                    <Alert severity="error">{editTripErr}</Alert>
                  ) : null}

                  <Typography variant="body2" color="text.secondary">
                    Scheduled or in-progress trip overlaps can be saved with
                    Dispatch Override. The new trip remains planned and cannot
                    be started while another trip is running. PTO and holidays
                    remain blocked unless their separate override is enabled.
                  </Typography>
                </Stack>
              </DialogContent>

              <DialogActions>
                <Button onClick={() => setEditTripId(null)}>Close</Button>
                <Button
                  variant="contained"
                  onClick={handleSaveTripEdit}
                  disabled={
                    editTripSaving || isInvoicedTicket || !editCanSubmit || (editTripUseDefaultHelper && (!editDailyCrew.ready || defaultHelpersForEditPrimary.length > 2 || !sameHelperSlots(defaultHelpersForEditPrimary, editTripHelperUid, editTripSecondaryHelperUid)))
                  }
                >
                  {editTripSaving ? "Saving..." : "Save Changes"}
                </Button>
              </DialogActions>
            </Dialog>
          </Stack>
        ) : null}
        <Dialog open={!!callbackTicketId && ticket?.id === callbackTicketId && ["admin", "manager"].includes(String(appUser?.role || ""))}
          onClose={() => { if (!callbackBusy) setCallbackTicketId(""); }} fullWidth maxWidth="md">
          <DialogTitle>Callback Management <Typography component="span" variant="caption" color="text.secondary" sx={{ ml: 1 }}>Phase 2B</Typography></DialogTitle>
          <DialogContent dividers><Stack spacing={2}>
            {callbackBusy ? <Alert severity="info">Loading or saving callback review…</Alert> : null}
            {callbackError ? <Alert severity="error">{callbackError}</Alert> : null}
            {callbackSuccess ? <Alert severity="success">{callbackSuccess}</Alert> : null}
            {callbackView ? <>
              <Typography>Original ticket: <Link href={`/service-tickets/${callbackView.originalTicketId}`}>{callbackView.originalCode}</Link></Typography>
              <Alert severity="info">Confirmed original-work callbacks reduce the original ticket’s TPS quality score using the approved base and rework-duration weights. Net crew duration counts each trip once; combined employee hours are payroll-related information only. Material costs are known used-material costs only.</Alert>
              {!callbackView.cases.length ? <Typography>No linked no-charge callbacks found.</Typography> : null}
              {callbackView.cases.map(c => {
                const draft = callbackDraft[c.ticketId] ?? { decision: c.decision, note: c.reviewNote };
                return <Paper key={c.ticketId} variant="outlined" sx={{ p: 2 }}><Stack spacing={1.5}>
                  <Typography fontWeight={700}><Link href={`/service-tickets/${c.ticketId}`}>{c.code}</Link> — {c.issue}</Typography>
                  <Typography variant="body2">Initial attribution: {CALLBACK_DECISIONS[c.initialAttribution as CallbackDecision] || c.initialAttribution}</Typography>
                  {c.note ? <Typography variant="body2">Closeout note: {c.note}</Typography> : null}
                  <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                    <Box><Typography variant="caption" color="text.secondary">Completed trips</Typography><Typography fontWeight={700}>{c.cost.completedTrips}</Typography></Box>
                    <Box><Typography variant="caption" color="text.secondary">Combined employee hours (known)</Typography><Typography fontWeight={700}>{c.cost.knownCrewHours} hrs{c.cost.crewHoursComplete ? "" : " (partial)"}</Typography></Box>
                    <Box><Typography variant="caption" color="text.secondary">Net callback crew duration</Typography><Typography fontWeight={700}>{typeof c.cost.netCrewDurationHours === "number" ? `${c.cost.netCrewDurationHours.toFixed(2)} hrs` : "Not verified"}</Typography></Box>
                    <Box><Typography variant="caption" color="text.secondary">Known material cost</Typography><Typography fontWeight={700}>{manualInvoiceMoney(c.cost.knownMaterialCost)}{c.cost.materialCostComplete ? "" : " (partial)"}</Typography></Box>
                  </Stack>
                  {c.cost.warnings.length ? <Alert severity="warning">{c.cost.warnings.join(" ")}</Alert> : null}
                  <Typography variant="body2">Saved determination: {CALLBACK_DECISIONS[c.decision]}{c.reviewedAt ? ` · ${c.reviewedByName || "Manager"} · ${c.reviewedAt}` : " · Not yet reviewed"}</Typography>
                  <TextField select label="Manager determination" fullWidth size="small" value={draft.decision} disabled={callbackBusy} onChange={e => setCallbackDraft(prev => ({ ...prev, [c.ticketId]: { ...draft, decision: e.target.value as CallbackDecision } }))}>
                    {Object.entries(CALLBACK_DECISIONS).map(([value,label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
                  </TextField>
                  <TextField label="Review note (required)" multiline minRows={2} fullWidth value={draft.note} disabled={callbackBusy} inputProps={{ maxLength: 2000 }} onChange={e => setCallbackDraft(prev => ({ ...prev, [c.ticketId]: { ...draft, note: e.target.value } }))}/>
                  <Button variant="contained" disabled={callbackBusy || !draft.note.trim() || draft.note.length > 2000 || (!!c.reviewedAt && draft.decision === c.decision && draft.note.trim() === c.reviewNote)} onClick={() => saveCallbackReview(c)}>Save Callback Review</Button>
                </Stack></Paper>;
              })}
            </> : null}
          </Stack></DialogContent>
          <DialogActions><Button disabled={callbackBusy} onClick={() => loadCallbackReview(callbackTicketId)}>Reload</Button><Button disabled={callbackBusy} onClick={() => setCallbackTicketId("")}>Close</Button></DialogActions>
        </Dialog>
        <Dialog open={!!allocationTicketId && ticket?.id === allocationTicketId && ["admin", "manager"].includes(String(appUser?.role || ""))}
          onClose={() => { if (!allocationBusy) setAllocationTicketId(""); }} fullWidth maxWidth="lg">
          <DialogTitle>Allocate Shared Invoice <Typography component="span" variant="caption" color="text.secondary" sx={{ ml: 1 }}>Phase 2A</Typography></DialogTitle>
          <DialogContent dividers>
            <Stack spacing={2}>
              {allocationBusy ? <Alert severity="info">{allocationView ? "Verifying current invoice and saving..." : "Loading invoice allocation..."}</Alert> : null}
              {allocationError ? <Alert severity="error">{allocationError}</Alert> : null}
              {allocationOk ? <Alert severity="success">{allocationOk}</Alert> : null}
              {allocationView ? <>
                <Alert severity={allocationView.status === "allocated" ? "success" : "warning"}>
                  Invoice #{allocationView.docNumber} · {allocationView.status === "allocated" ? "Previously allocated — changes must be saved" : "Allocation pending"}. Enter a percentage for each ticket on every financial line. Each line must total 100%. Negative labor credits and discounts retain their signs. Saving changes DCFlow records only, not QuickBooks or payroll.
                </Alert>
                {allocationView.reviewNote ? <Alert severity="warning">{allocationView.reviewNote}</Alert> : null}
                {allocationView.lastSavedAt ? <Typography variant="caption" color="text.secondary">Last allocation: {allocationView.lastSavedAt}</Typography> : null}
                <Box sx={{ overflowX: "auto" }}>
                  <Box component="table" sx={{ width: "100%", borderCollapse: "collapse", "& th, & td": { p: 1, textAlign: "left", borderBottom: 1, borderColor: "divider", verticalAlign: "top" } }}>
                    <thead><tr><th>Invoice line</th>{allocationView.tickets.map(t => <th key={t.id} style={{ minWidth: 155 }}><Typography fontWeight={700}>{t.code}</Typography><Typography variant="caption" component="div">{t.issue}</Typography><Typography variant="caption" color="text.secondary">Expected: {t.expectedHours ?? "—"} hrs · {manualInvoiceMoney(t.expectedMaterials)}</Typography></th>)}<th>Allocated</th></tr></thead>
                    <tbody>{allocationView.rows.map(row => {
                      const values = (allocationDraft[row.id] || []).map(parseShare);
                      const sum = values.reduce<number>((n,v) => n + (v ?? 0),0);
                      const complete = values.length === allocationView.tickets.length && values.every(v => v !== null) && sum === 10000;
                      return <tr key={row.id}>
                        <td style={{ minWidth: 215 }}><Typography fontWeight={600} sx={{ overflowWrap: "anywhere" }}>{row.label}</Typography><Typography variant="body2">{manualInvoiceMoney(row.cents/100)}{row.kind === "labor" ? ` · ${row.laborMicros/1000000} hrs` : ""}</Typography><Button size="small" onClick={() => splitAllocationEvenly(row.id)} disabled={allocationBusy}>Split evenly</Button></td>
                        {allocationView.tickets.map((t,i) => <td key={t.id}><TextField size="small" fullWidth label={`${t.code} %`} value={allocationDraft[row.id]?.[i] ?? ""} onChange={e => setAllocationShare(row.id,i,e.target.value)} disabled={allocationBusy} error={!!allocationDraft[row.id]?.[i] && values[i] === null} inputProps={{ inputMode: "decimal", maxLength: 6 }} />
                          <Button size="small" disabled={allocationBusy} onClick={() => setAllocationDraft(prev => ({ ...prev, [row.id]: allocationView.tickets.map((_,j) => j === i ? "100" : "0") }))}>Assign all</Button></td>)}
                        <td><Typography color={complete ? "success.main" : "error.main"} fontWeight={600}>{(sum/100).toFixed(2)}%</Typography></td>
                      </tr>;
                    })}</tbody>
                  </Box>
                </Box>
                {allocationTotals ? <>
                  <Typography variant="subtitle1" fontWeight={700}>Reconciled allocation preview</Typography>
                  <Box sx={{ overflowX: "auto" }}><Box component="table" sx={{ width: "100%", borderCollapse: "collapse", "& th, & td": { p: 1, borderBottom: 1, borderColor: "divider", textAlign: "right", whiteSpace: "nowrap" }, "& th:first-of-type, & td:first-of-type": { textAlign: "left" } }}>
                    <thead><tr>{["Ticket", "Net labor hrs", "Labor", "Materials", "Other", "Discount", "Revenue (excl. tax)", "Tax", "Total"].map(h => <th key={h}>{h}</th>)}</tr></thead>
                    <tbody>{allocationTotals.map(t => <tr key={t.ticketId}><td>{allocationView.tickets.find(x => x.id === t.ticketId)?.code}</td><td>{t.laborMicros/1000000}</td>{[t.laborCents,t.materialCents,t.otherCents,t.discountCents,t.revenueCents,t.taxCents,t.totalCents].map((v,i) => <td key={i}>{manualInvoiceMoney(v/100)}</td>)}</tr>)}
                    <tr><td><strong>Invoice total</strong></td><td>{allocationTotals.reduce((n,t) => n+t.laborMicros,0)/1000000}</td>{(["laborCents","materialCents","otherCents","discountCents","revenueCents","taxCents","totalCents"] as const).map(k => <td key={k}><strong>{manualInvoiceMoney(allocationTotals.reduce((n,t) => n+t[k],0)/100)}</strong></td>)}</tr></tbody>
                  </Box></Box>
                  <Alert severity="success">Every line is fully allocated. The server will verify the current invoice again before saving.</Alert>
                </> : <Alert severity="info">Complete each row to exactly 100% to see the reconciled totals and enable Save.</Alert>}
              </> : null}
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => openSharedAllocation(allocationTicketId)} disabled={allocationBusy}>Reload</Button>
            <Button onClick={() => setAllocationTicketId("")} disabled={allocationBusy}>Close</Button>
            <Button variant="contained" onClick={saveSharedAllocation} disabled={allocationBusy || !allocationShares || !allocationView}>Save Allocation</Button>
          </DialogActions>
        </Dialog>
        <Dialog open={!!manualTicketId && ticket?.id === manualTicketId && canBill} onClose={() => { if (!manualBusy) setManualTicketId(""); }} fullWidth maxWidth="sm">
          <DialogTitle>Mark Invoiced Manually <Typography component="span" variant="caption" color="text.secondary" sx={{ ml: 1 }}>Phase 2B</Typography></DialogTitle>
          <DialogContent dividers>
            <Stack spacing={2}>
              <RadioGroup value={manualMode} onChange={e => { setManualMode(e.target.value as "invoice" | "no_charge"); setManualError(""); setManualPreview(null); }}>
                <FormControlLabel value="invoice" control={<Radio />} label="Existing QuickBooks invoice" disabled={manualBusy} />
                <FormControlLabel value="no_charge" control={<Radio />} label="No charge / no invoice" disabled={manualBusy} />
              </RadioGroup>
              {manualMode === "invoice" ? (
                <Stack spacing={2}>
                  <TextField label="QBO invoice number" value={manualNumber} onChange={e => { setManualNumber(e.target.value); setManualPreview(null); setManualError(""); }} disabled={manualBusy} fullWidth inputProps={{ maxLength: 100 }} />
                  <Button variant="outlined" onClick={previewManualInvoice} disabled={manualBusy || !manualNumber.trim()}>Look Up Invoice</Button>
                  {manualPreview ? (
                    <Paper variant="outlined" sx={{ p: 2 }}>
                      <Stack spacing={1}>
                        <Typography variant="subtitle1" fontWeight={800}>Invoice #{manualPreview.invoice.docNumber}</Typography>
                        <Typography variant="body2">{manualPreview.invoice.customerName || "Verified customer"} · {manualPreview.invoice.date || "Date not supplied"}</Typography>
                        <Divider />
                        {[
                          ["Labor hours", manualPreview.invoice.laborHours === null ? "Not supplied" : String(manualPreview.invoice.laborHours)],
                          ["Labor revenue", manualInvoiceMoney(manualPreview.invoice.laborRevenue, manualPreview.invoice.currency)],
                          ["Materials revenue", manualInvoiceMoney(manualPreview.invoice.materialRevenue, manualPreview.invoice.currency)],
                          ["Other sales items", manualInvoiceMoney(manualPreview.invoice.otherRevenue, manualPreview.invoice.currency)],
                          ["Discount amount", manualInvoiceMoney(manualPreview.invoice.discountAmount, manualPreview.invoice.currency)],
                          ["Sales tax", manualInvoiceMoney(manualPreview.invoice.tax, manualPreview.invoice.currency)],
                          ["Revenue excluding tax", manualInvoiceMoney(manualPreview.invoice.revenueExcludingTax, manualPreview.invoice.currency)],
                          ["Invoice total", manualInvoiceMoney(manualPreview.invoice.total, manualPreview.invoice.currency)],
                        ].map(([label, value]) => <Stack key={label} direction="row" justifyContent="space-between" spacing={2}><Typography variant="body2">{label}</Typography><Typography variant="body2" fontWeight={700}>{value}</Typography></Stack>)}
                        {manualPreview.linkedTicketCount > 0 ? <Alert severity="warning">Shared invoice: already linked to {manualPreview.linkedTicketCount} other ticket(s). Revenue allocation will remain pending; the full invoice will not be assigned to this ticket.</Alert> : null}
                        {manualPreview.invoice.needsClassificationReview ? <Alert severity="info">Some invoice lines need classification review before TPS can use them.</Alert> : null}
                      </Stack>
                    </Paper>
                  ) : null}
                </Stack>
              ) : (
                <Stack spacing={2}>
                  <Alert severity="info">Closes the ticket as invoiced without creating a QuickBooks invoice. Actual billed revenue is recorded as zero.</Alert>
                  <TextField select label="Reason" value={manualReason} onChange={e => { setManualReason(e.target.value); setManualOriginal(""); setManualAttribution("unsure"); }} disabled={manualBusy} fullWidth>
                    <MenuItem value="" disabled>Select a reason</MenuItem>
                    {Object.entries(MANUAL_NO_CHARGE_REASONS).map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
                  </TextField>
                  {manualReason === "callback" ? <>
                    <TextField select label="Original service ticket" value={manualOriginal} onChange={e => setManualOriginal(e.target.value)} disabled={manualBusy || !manualVersion} fullWidth SelectProps={{ MenuProps: { PaperProps: { sx: { maxHeight: 350 } } } }}>
                      <MenuItem value="" disabled>Select original ticket</MenuItem>
                      {manualHistory.map(item => <MenuItem key={item.id} value={item.id} sx={{ whiteSpace: "normal" }}>{item.code} — {item.issue} {item.date ? `(${item.date.slice(0, 10)})` : ""}</MenuItem>)}
                    </TextField>
                    {manualVersion && !manualHistory.length ? <Alert severity="warning">No eligible original service ticket found for this customer. Review the service history before closing this callback.</Alert> : null}
                    <TextField select label="Callback attribution" value={manualAttribution} onChange={e => setManualAttribution(e.target.value)} disabled={manualBusy} fullWidth>
                      <MenuItem value="original_work">Original work</MenuItem><MenuItem value="unrelated">Unrelated / new problem</MenuItem><MenuItem value="unsure">Unsure — manager review</MenuItem>
                    </TextField>
                  </> : null}
                  <TextField label={manualReason === "other" ? "Note (required)" : "Note (optional)"} multiline minRows={2} value={manualNote} onChange={e => setManualNote(e.target.value)} disabled={manualBusy} fullWidth inputProps={{ maxLength: 2000 }} />
                </Stack>
              )}
              {manualBusy ? <Typography variant="body2" color="text.secondary">Working…</Typography> : null}
              {manualHistoryError && (manualMode === "no_charge" || !manualPreview) ? (
                <Alert severity="error">
                  <Stack spacing={1}>
                    <Typography variant="body2">Unable to verify ticket history: {manualHistoryError}</Typography>
                    <Typography variant="body2">You can choose a no-charge reason, but confirmation requires verified ticket information.</Typography>
                    <Button variant="outlined" size="small" onClick={() => loadManualBillingHistory(manualTicketId)} disabled={manualBusy || !manualTicketId} sx={{ alignSelf: "flex-start" }}>Retry Ticket History</Button>
                  </Stack>
                </Alert>
              ) : null}
              {manualError ? <Alert severity="error">{manualError}</Alert> : null}
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setManualTicketId("")} disabled={manualBusy}>Cancel</Button>
            <Button variant="contained" onClick={confirmManualBilling} disabled={manualBusy || (manualMode === "invoice" ? !manualPreview : !manualVersion || !manualReason || (manualReason === "callback" && !manualOriginal) || (manualReason === "other" && !manualNote.trim()))}>
              {manualMode === "invoice" ? "Confirm & Mark Invoiced" : "Confirm No Charge"}
            </Button>
          </DialogActions>
        </Dialog>
      </AppShell>
    </ProtectedPage>
  );
}