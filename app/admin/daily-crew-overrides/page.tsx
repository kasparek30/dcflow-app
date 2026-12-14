// app/admin/daily-crew-overrides/page.tsx
"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  addDoc,
  collection,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
} from "firebase/firestore";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  CircularProgress,
  Divider,
  FormControlLabel,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { alpha, useTheme } from "@mui/material/styles";
import GroupAddRoundedIcon from "@mui/icons-material/GroupAddRounded";
import TodayRoundedIcon from "@mui/icons-material/TodayRounded";
import EngineeringRoundedIcon from "@mui/icons-material/EngineeringRounded";
import SearchRoundedIcon from "@mui/icons-material/SearchRounded";
import AppShell from "../../../components/AppShell";
import ProtectedPage from "../../../components/ProtectedPage";
import { useAuthContext } from "../../../src/context/auth-context";
import { db } from "../../../src/lib/firebase";
import type { AppUser } from "../../../src/types/app-user";
import type { DailyCrewOverride } from "../../../src/types/daily-crew-override";

export const dynamic = "force-dynamic";

type UserOption = {
  uid: string;
  displayName: string;
  role: AppUser["role"];
  active: boolean;
};

type OverrideStatus = "today" | "upcoming" | "expired" | "inactive";
type StatusFilter = "all" | OverrideStatus;

function isoTodayLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function normalizeRole(role?: string) {
  return (role || "").trim().toLowerCase();
}

function formatDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return "Date unavailable";
  const date = new Date(`${value}T12:00:00`);
  if (!Number.isFinite(date.getTime())) return "Date unavailable";
  return date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
}

function getStatus(item: DailyCrewOverride, today: string): OverrideStatus {
  if (!item.active) return "inactive";
  if (item.date === today) return "today";
  if (item.date > today) return "upcoming";
  return "expired";
}

function hasConflict(items: DailyCrewOverride[], date: string, helperUid: string, exceptId?: string) {
  return items.some((item) => item.active && item.date === date && item.helperUid === helperUid && item.id !== exceptId);
}

function readOverride(id: string, d: Record<string, unknown>): DailyCrewOverride {
  return {
    id,
    date: (d.date ?? "") as string,
    helperUid: (d.helperUid ?? "") as string,
    assignedTechUid: (d.assignedTechUid ?? "") as string,
    note: (d.note ?? undefined) as string | undefined,
    active: Boolean(d.active ?? true),
    createdAt: (d.createdAt ?? undefined) as string | undefined,
    createdByUid: (d.createdByUid ?? undefined) as string | undefined,
    updatedAt: (d.updatedAt ?? undefined) as string | undefined,
    updatedByUid: (d.updatedByUid ?? undefined) as string | undefined,
  };
}

const statusLabels: Record<OverrideStatus, string> = {
  today: "Active today",
  upcoming: "Upcoming",
  expired: "Expired",
  inactive: "Inactive",
};

export default function AdminDailyCrewOverridesPage() {
  const theme = useTheme();
  const { appUser } = useAuthContext();
  // Preserve the existing page's admin-only access boundary.
  const canEdit = appUser?.role === "admin";
  const actorUid = appUser?.uid || null;

  const [today, setToday] = useState(isoTodayLocal);
  const [date, setDate] = useState(isoTodayLocal);
  const [helperUid, setHelperUid] = useState("");
  const [assignedTechUid, setAssignedTechUid] = useState("");
  const [note, setNote] = useState("");
  const [users, setUsers] = useState<UserOption[]>([]);
  const [usersLoading, setUsersLoading] = useState(true);
  const [usersError, setUsersError] = useState("");
  const [usersRetry, setUsersRetry] = useState(0);
  const [items, setItems] = useState<DailyCrewOverride[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState("");
  const [listRetry, setListRetry] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [saveSuccess, setSaveSuccess] = useState("");
  const [actionBusy, setActionBusy] = useState("");
  const [actionError, setActionError] = useState("");
  const [actionSuccess, setActionSuccess] = useState("");
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [showHistory, setShowHistory] = useState(false);
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(30);

  useEffect(() => {
    const refresh = () => {
      const next = isoTodayLocal();
      setToday(next);
      // Keep a deliberately selected date; only advance yesterday's default.
      setDate((current) => current === today ? next : current);
    };
    const interval = window.setInterval(refresh, 30_000);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", refresh);
    };
  }, [today]);

  useEffect(() => {
    if (!canEdit) return;
    let cancelled = false;
    setUsersLoading(true);
    setUsersError("");
    getDocs(collection(db, "users"))
      .then((snap) => {
        if (cancelled) return;
        const rows: UserOption[] = snap.docs.map((ds) => {
          const d = ds.data();
          return {
            uid: String(d.uid ?? ds.id),
            displayName: String(d.displayName ?? "").trim() || "Unnamed employee",
            role: (d.role ?? "technician") as AppUser["role"],
            active: Boolean(d.active ?? false),
          };
        });
        rows.sort((a, b) => a.displayName.localeCompare(b.displayName));
        setUsers(rows);
      })
      .catch(() => {
        if (!cancelled) setUsersError("Unable to load employees. Please try again.");
      })
      .finally(() => {
        if (!cancelled) setUsersLoading(false);
      });
    return () => { cancelled = true; };
  }, [canEdit, actorUid, usersRetry]);

  useEffect(() => {
    if (!canEdit) return;
    setListLoading(true);
    setListError("");
    return onSnapshot(
      query(collection(db, "dailyCrewOverrides"), orderBy("date", "desc")),
      (snap) => {
        setItems(snap.docs.map((ds) => readOverride(ds.id, ds.data())));
        setListLoading(false);
        setListError("");
      },
      () => {
        setListError("Unable to load crew reassignments. Please try again.");
        setListLoading(false);
      },
    );
  }, [canEdit, actorUid, listRetry]);

  const names = useMemo(() => new Map(users.map((user) => [user.uid, user.displayName])), [users]);
  const helperOptions = useMemo(() => users.filter((u) => u.active && ["helper", "apprentice"].includes(normalizeRole(u.role))), [users]);
  const techOptions = useMemo(() => users.filter((u) => u.active && normalizeRole(u.role) === "technician"), [users]);
  const helperName = names.get(helperUid);
  const techName = names.get(assignedTechUid);
  const conflict = Boolean(date && helperUid && hasConflict(items, date, helperUid));
  const ready = canEdit && !usersLoading && !usersError && !listLoading && !listError;
  const busy = saving || Boolean(actionBusy);

  const counts = useMemo(() => ({
    today: items.filter((item) => getStatus(item, today) === "today").length,
    upcoming: items.filter((item) => getStatus(item, today) === "upcoming").length,
    history: items.filter((item) => ["expired", "inactive"].includes(getStatus(item, today))).length,
  }), [items, today]);

  const visibleItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const priority: Record<OverrideStatus, number> = { today: 0, upcoming: 1, expired: 2, inactive: 3 };
    return items.filter((item) => {
      const status = getStatus(item, today);
      if (!showHistory && (status === "expired" || status === "inactive")) return false;
      if (filter !== "all" && status !== filter) return false;
      return !q || [names.get(item.helperUid), names.get(item.assignedTechUid), item.note, item.date]
        .some((value) => String(value || "").toLowerCase().includes(q));
    }).sort((a, b) => {
      const sa = getStatus(a, today);
      const sb = getStatus(b, today);
      return priority[sa] - priority[sb] || (sa === "upcoming" ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date));
    });
  }, [items, today, filter, search, names, showHistory]);

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || busy) return;
    setSaveError("");
    setSaveSuccess("");
    const d = date.trim();
    const h = helperUid.trim();
    const t = assignedTechUid.trim();
    if (!d || !helperOptions.some((u) => u.uid === h) || !techOptions.some((u) => u.uid === t)) {
      setSaveError("Choose a date, an active helper or apprentice, and an active technician.");
      return;
    }
    if (hasConflict(items, d, h)) {
      setSaveError("This employee already has an active reassignment for that date. Cancel it before creating another.");
      return;
    }
    setSaving(true);
    try {
      const stamp = new Date().toISOString();
      await addDoc(collection(db, "dailyCrewOverrides"), {
        date: d,
        helperUid: h,
        assignedTechUid: t,
        note: note.trim() || null,
        active: true,
        createdAt: stamp,
        createdByUid: actorUid,
        updatedAt: stamp,
        updatedByUid: actorUid,
      });
      setSaveSuccess(`${helperName || "Employee"} assigned to ${techName || "technician"} for ${formatDate(d)}.`);
      setHelperUid("");
      setAssignedTechUid("");
      setNote("");
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Unable to save reassignment.");
    } finally {
      setSaving(false);
    }
  }

  async function setActive(item: DailyCrewOverride, nextActive: boolean) {
    if (!canEdit || busy || listLoading || listError) return;
    setActionError("");
    setActionSuccess("");
    if (nextActive && hasConflict(items, item.date, item.helperUid, item.id)) {
      setActionError("Another active reassignment already exists for this employee and date. Cancel it first.");
      return;
    }
    setActionBusy(item.id);
    try {
      await updateDoc(doc(db, "dailyCrewOverrides", item.id), {
        active: nextActive,
        updatedAt: new Date().toISOString(),
        updatedByUid: actorUid,
      });
      setActionSuccess(nextActive ? "Reassignment reactivated." : "Reassignment cancelled.");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Unable to update reassignment.");
    } finally {
      setActionBusy("");
    }
  }

  const surfaceSx = { borderRadius: 3, bgcolor: "background.paper", backgroundImage: "none" };
  const controlsDisabled = !ready || busy;

  return (
    <ProtectedPage fallbackTitle="Daily Crew Reassignments" allowedRoles={["admin"]}>
      <AppShell appUser={appUser}>
        <Box sx={{ width: "100%", maxWidth: 1240, mx: "auto", pb: 3 }}>
          <Stack spacing={2.5}>
            <Box>
              <Typography variant="h4" sx={{ fontWeight: 800, letterSpacing: "-0.035em", fontSize: { xs: "1.85rem", md: "2.15rem" } }}>
                Daily Crew Reassignments
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75, maxWidth: 780 }}>
                Temporarily pair a helper or apprentice with a different technician for a specific day. Existing ticket and project crew assignments are not changed.
              </Typography>
            </Box>

            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "repeat(2, minmax(0, 1fr))", sm: "repeat(3, minmax(0, 1fr))" }, gap: 1.5 }}>
              {[
                { label: "Active today", value: counts.today, color: theme.palette.success.main },
                { label: "Upcoming", value: counts.upcoming, color: theme.palette.info.main },
                { label: "Past / inactive", value: counts.history, color: theme.palette.text.secondary },
              ].map((stat) => (
                <Card key={stat.label} variant="outlined" sx={surfaceSx}>
                  <CardContent sx={{ p: 2, "&:last-child": { pb: 2 } }}>
                    <Typography variant="body2" color="text.secondary">{stat.label}</Typography>
                    <Typography variant="h4" sx={{ mt: 0.5, fontWeight: 800, color: stat.color }}>{listLoading || listError ? "—" : stat.value}</Typography>
                  </CardContent>
                </Card>
              ))}
            </Box>

            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", lg: "minmax(0, 0.85fr) minmax(0, 1.15fr)" }, gap: 2, alignItems: "start" }}>
              <Card variant="outlined" sx={surfaceSx}>
                <CardContent sx={{ p: { xs: 2, sm: 2.5 }, "&:last-child": { pb: { xs: 2, sm: 2.5 } } }}>
                  <Stack spacing={2}>
                    <Stack direction="row" spacing={1.25} alignItems="center">
                      <GroupAddRoundedIcon color="primary" />
                      <Box>
                        <Typography variant="h6" sx={{ fontWeight: 800 }}>New reassignment</Typography>
                        <Typography variant="body2" color="text.secondary">Choose the employee and their temporary lead.</Typography>
                      </Box>
                    </Stack>
                    <Divider />
                    {usersLoading ? <Stack direction="row" alignItems="center" spacing={1}><CircularProgress size={18} /><Typography variant="body2" color="text.secondary">Loading employees…</Typography></Stack> : null}
                    {usersError ? <Alert severity="error" action={<Button color="inherit" size="small" onClick={() => setUsersRetry((n) => n + 1)}>Retry</Button>}>{usersError}</Alert> : null}
                    <Box component="form" onSubmit={handleCreate}>
                      <Stack spacing={2}>
                        <TextField type="date" label="Assignment date" fullWidth required value={date} onChange={(e) => setDate(e.target.value)} disabled={controlsDisabled} InputLabelProps={{ shrink: true }} sx={{ "& input": { colorScheme: theme.palette.mode } }} />
                        <TextField select label="Helper / apprentice" fullWidth required value={helperUid} onChange={(e) => setHelperUid(e.target.value)} disabled={controlsDisabled}>
                          <MenuItem value=""><em>Select employee</em></MenuItem>
                          {helperOptions.map((user) => <MenuItem key={user.uid} value={user.uid}>{user.displayName}</MenuItem>)}
                        </TextField>
                        <TextField select label="Assigned technician" fullWidth required value={assignedTechUid} onChange={(e) => setAssignedTechUid(e.target.value)} disabled={controlsDisabled}>
                          <MenuItem value=""><em>Select technician</em></MenuItem>
                          {techOptions.map((user) => <MenuItem key={user.uid} value={user.uid}>{user.displayName}</MenuItem>)}
                        </TextField>
                        <TextField label="Note (optional)" fullWidth multiline minRows={2} value={note} onChange={(e) => setNote(e.target.value)} disabled={controlsDisabled} placeholder="Instructions for the reassigned employee…" helperText="This note may appear on the employee’s My Day page." />
                        {helperName && techName && date ? (
                          <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: alpha(theme.palette.info.main, 0.08), border: `1px solid ${alpha(theme.palette.info.main, 0.3)}` }}>
                            <Typography variant="caption" sx={{ color: "text.secondary" }}>Assignment preview · {formatDate(date)}</Typography>
                            <Typography variant="body2" sx={{ mt: 0.5, overflowWrap: "anywhere" }}><strong>{helperName}</strong> will work with <strong>{techName}</strong>.</Typography>
                          </Box>
                        ) : null}
                        {conflict ? <Alert severity="warning">This employee already has an active reassignment on this date. Cancel the existing assignment first.</Alert> : null}
                        {saveError ? <Alert severity="error">{saveError}</Alert> : null}
                        {saveSuccess ? <Alert severity="success">{saveSuccess}</Alert> : null}
                        <Button type="submit" variant="contained" fullWidth startIcon={saving ? <CircularProgress color="inherit" size={18} /> : <GroupAddRoundedIcon />} disabled={controlsDisabled || !date || !helperUid || !assignedTechUid || conflict} sx={{ minHeight: 44, fontWeight: 800 }}>
                          {saving ? "Saving…" : "Create Reassignment"}
                        </Button>
                      </Stack>
                    </Box>
                  </Stack>
                </CardContent>
              </Card>

              <Card variant="outlined" sx={surfaceSx}>
                <CardContent sx={{ p: { xs: 2, sm: 2.5 }, "&:last-child": { pb: { xs: 2, sm: 2.5 } } }}>
                  <Stack spacing={2}>
                    <Stack direction="row" spacing={1.25} alignItems="center">
                      <TodayRoundedIcon color="primary" />
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography variant="h6" sx={{ fontWeight: 800 }}>Crew reassignments</Typography>
                        <Typography variant="body2" color="text.secondary">{showHistory ? "Current, upcoming and past assignments." : "Active today and upcoming assignments."}</Typography>
                      </Box>
                      {!listLoading && !listError ? <Chip size="small" variant="outlined" label={`${visibleItems.length}`} /> : null}
                    </Stack>
                    <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "minmax(0, 1fr) 155px" }, gap: 1 }}>
                      <TextField size="small" label="Search names or notes" value={search} onChange={(e) => { setSearch(e.target.value); setLimit(30); }} InputProps={{ startAdornment: <SearchRoundedIcon sx={{ mr: 1, color: "text.secondary", fontSize: 20 }} /> }} />
                      <TextField select size="small" label="Status" value={filter} onChange={(e) => { setFilter(e.target.value as StatusFilter); setLimit(30); }}>
                        <MenuItem value="all">{showHistory ? "All assignments" : "Current & upcoming"}</MenuItem>
                        <MenuItem value="today">Active today</MenuItem>
                        <MenuItem value="upcoming">Upcoming</MenuItem>
                        {showHistory ? <MenuItem value="expired">Expired</MenuItem> : null}
                        {showHistory ? <MenuItem value="inactive">Inactive</MenuItem> : null}
                      </TextField>
                    </Box>
                    <FormControlLabel
                      sx={{ alignSelf: "flex-start", m: 0 }}
                      control={<Checkbox size="small" checked={showHistory} onChange={(event) => {
                        const checked = event.target.checked;
                        setShowHistory(checked);
                        if (!checked) setFilter((current) => current === "expired" || current === "inactive" ? "all" : current);
                        setLimit(30);
                      }} />}
                      label={<Typography variant="body2" color="text.secondary">Show history{!listLoading && !listError ? ` (${counts.history})` : ""}</Typography>}
                    />
                    {listLoading ? <Stack direction="row" spacing={1} alignItems="center"><CircularProgress size={18} /><Typography variant="body2" color="text.secondary">Loading reassignments…</Typography></Stack> : null}
                    {listError ? <Alert severity="error" action={<Button color="inherit" size="small" onClick={() => setListRetry((n) => n + 1)}>Retry</Button>}>{listError}</Alert> : null}
                    {actionError ? <Alert severity="error" onClose={() => setActionError("")}>{actionError}</Alert> : null}
                    {actionSuccess ? <Alert severity="success" onClose={() => setActionSuccess("")}>{actionSuccess}</Alert> : null}
                    {!listLoading && !listError && visibleItems.length === 0 ? <Box sx={{ p: 3, textAlign: "center", border: "1px dashed", borderColor: "divider", borderRadius: 2 }}><Typography variant="body2" color="text.secondary">{search.trim() || filter !== "all" ? "No reassignments match your filters." : !showHistory ? "No active or upcoming reassignments." : "No crew reassignments yet."}</Typography></Box> : null}
                    {!listLoading && !listError ? visibleItems.slice(0, limit).map((item) => {
                      const status = getStatus(item, today);
                      const duplicate = item.active && hasConflict(items, item.date, item.helperUid, item.id);
                      return (
                        <Box key={item.id} sx={{ p: 1.75, borderRadius: 2, border: "1px solid", borderColor: status === "today" ? alpha(theme.palette.success.main, 0.5) : "divider", bgcolor: status === "today" ? alpha(theme.palette.success.main, 0.045) : "transparent" }}>
                          <Stack spacing={1.2}>
                            <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1} flexWrap="wrap" useFlexGap>
                              <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>{formatDate(item.date)}</Typography>
                              <Chip size="small" variant="outlined" color={status === "today" ? "success" : status === "upcoming" ? "info" : "default"} label={statusLabels[status]} />
                            </Stack>
                            <Stack direction="row" alignItems="flex-start" spacing={1}>
                              <EngineeringRoundedIcon sx={{ color: "primary.main", mt: 0.2, fontSize: 20 }} />
                              <Box sx={{ flex: 1, minWidth: 0 }}>
                                <Typography variant="subtitle1" sx={{ fontWeight: 800, overflowWrap: "anywhere" }}>{names.get(item.helperUid) || "Employee name unavailable"}</Typography>
                                <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>Working with <Box component="span" sx={{ color: "text.primary", fontWeight: 700 }}>{names.get(item.assignedTechUid) || "Technician name unavailable"}</Box></Typography>
                              </Box>
                            </Stack>
                            {item.note ? <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", pl: 1, borderLeft: "2px solid", borderColor: "divider" }}>{item.note}</Typography> : null}
                            {duplicate ? <Alert severity="warning" sx={{ py: 0 }}>Multiple active assignments for this employee and date.</Alert> : null}
                            <Stack direction="row" justifyContent="flex-end">
                              <Button size="small" variant="outlined" color={item.active ? "inherit" : "primary"} disabled={!canEdit || busy} onClick={() => setActive(item, !item.active)}>
                                {actionBusy === item.id ? "Saving…" : item.active ? (status === "expired" ? "Mark inactive" : "Cancel reassignment") : "Reactivate"}
                              </Button>
                            </Stack>
                          </Stack>
                        </Box>
                      );
                    }) : null}
                    {!listLoading && !listError && visibleItems.length > limit ? <Button variant="outlined" onClick={() => setLimit((n) => n + 30)}>Show more ({visibleItems.length - limit} remaining)</Button> : null}
                  </Stack>
                </CardContent>
              </Card>
            </Box>
          </Stack>
        </Box>
      </AppShell>
    </ProtectedPage>
  );
}
