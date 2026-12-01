import { RouteError, clean, finite, hash, validId, normalizeInvoice } from "./_billing-shared";
import { calculateAllocation, type AllocationRow, type AllocationShares, type AllocationTicket, type AllocationView } from "../../../../src/lib/tps-invoice-allocation";
import { getQboApiBaseUrl, getQboCookieValues, qboFetchWithAutoRefresh } from "../_lib";

type Invoice = ReturnType<typeof normalizeInvoice>;
type Actor = { uid: string; role: string; name: string };
function stable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0).map(([k,v]) => [k, stable(v)]));
  return value;
}
export const allocationFingerprint = (invoice: unknown, ids: string[]) => hash([stable(invoice), [...ids].sort()]);
const revisionOf = (s: FirebaseFirestore.DocumentSnapshot) => s.updateTime ? `${s.updateTime.seconds}:${s.updateTime.nanoseconds}` : "";
function units(x: unknown, multiplier: number, label: string) {
  if (typeof x !== "number" || !Number.isFinite(x)) throw new RouteError(409, `${label} is missing. Review the invoice in QuickBooks.`);
  const scaled = x * multiplier;
  const rounded = Math.round(scaled);
  if (Math.abs(scaled-rounded) > 0.0001 || !Number.isSafeInteger(rounded) || Math.abs(rounded) > Math.floor(Number.MAX_SAFE_INTEGER / 10000)) throw new RouteError(409, `${label} has unsupported precision or size.`);
  return rounded;
}
export function allocationRows(invoice: Invoice): AllocationRow[] {
  if (!invoice || !Array.isArray(invoice.lines) || invoice.hasGroupedLines || (invoice.currency && invoice.currency !== "USD")) throw new RouteError(409, "Grouped lines or non-USD invoices require manual review before allocation.");
  const rows: AllocationRow[] = [];
  invoice.lines.forEach((line, index) => {
    if (["DescriptionOnly", "SubTotalLineDetail"].includes(line.type)) return;
    const id = `line_${index}`;
    if (line.type === "DiscountLineDetail") {
      rows.push({ id, label: `Discount${line.description ? ` — ${line.description}` : ""}`, kind: "discount", cents: -units(line.amount,100,"Discount amount"), laborMicros: 0 });
      return;
    }
    if (line.type !== "SalesItemLineDetail") throw new RouteError(409, "This invoice contains an unsupported line type. Review it in QuickBooks.");
    const kind = line.itemId === "7" ? "labor" : line.itemId === "6" ? "materials" : "other";
    const label = `${line.itemName || (kind === "labor" ? "Labor" : kind === "materials" ? "Materials" : "Other sales item")}${line.description ? ` — ${line.description}` : ""}`;
    rows.push({ id, kind, label, cents: units(line.amount,100,"Line amount"), laborMicros: kind === "labor" ? units(line.quantity,1000000,"Labor quantity") : 0 });
  });
  const tax = units(invoice.tax,100,"Sales tax");
  const total = units(invoice.total,100,"Invoice total");
  if (rows.reduce((s,r) => s+r.cents,0) + tax !== total) throw new RouteError(409, "Invoice line amounts and tax do not reconcile to the QuickBooks total. Review before allocation.");
  // Zero tax needs no user input; all other rows, including credits, are split explicitly.
  if (tax !== 0) rows.push({ id: "tax", label: "Sales tax (allocate actual tax by ticket)", kind: "tax", cents: tax, laborMicros: 0 });
  if (!rows.length || rows.length > 100) throw new RouteError(409, "This version supports up to 100 financial lines per invoice.");
  return rows;
}

export async function manageAllocation(db: FirebaseFirestore.Firestore, ticketId: string, actor: Actor, body: any) {
  if (!["admin", "manager"].includes(actor.role)) throw new RouteError(403, "Only administrators and managers can allocate shared invoices.");
  const saving = body.action === "save_allocation";
  const { realmId } = await getQboCookieValues();
  if (!realmId) throw new RouteError(409, "QuickBooks is not connected.");
  const ticketRef = db.collection("serviceTickets").doc(ticketId);
  const first = (await ticketRef.get()).data();
  const invoiceId = clean(first?.billing?.qboInvoiceId);
  const customerId = clean(first?.customerId);
  if (!validId(invoiceId) || !validId(customerId) || first?.status !== "invoiced" || first.billing?.status !== "invoiced") throw new RouteError(409, "This ticket is not linked to a QuickBooks invoice.");
  const key = hash([realmId, invoiceId]);
  const invoiceRef = db.collection("qboInvoiceRecords").doc(key);
  const auditRef = invoiceRef.collection("allocationHistory").doc();
  // Read current QBO data before saving; no writes to QuickBooks. Refresh must
  // be performed explicitly if the saved snapshot differs from QBO.
  let fresh: Invoice | null = null;
  if (saving) {
    if (!clean(body.revision)) throw new RouteError(409, "Reload allocation before saving.");
    const url = `${getQboApiBaseUrl()}/v3/company/${encodeURIComponent(realmId)}/invoice/${encodeURIComponent(invoiceId)}`;
    const response = await qboFetchWithAutoRefresh(url);
    if (!response.res.ok) throw new RouteError(502, "Could not verify current QuickBooks invoice. No allocation was changed.");
    fresh = normalizeInvoice(response.body?.Invoice || response.body);
    if (fresh.invoiceId !== invoiceId) throw new RouteError(409, "QuickBooks returned a different invoice.");
  }
  return db.runTransaction(async tx => {
    const user = (await tx.get(db.collection("users").doc(actor.uid))).data();
    const canonicalSnap = await tx.get(invoiceRef);
    const canonical = canonicalSnap.data();
    const customer = (await tx.get(db.collection("customers").doc(customerId))).data();
    const legacy = await tx.get(db.collection("serviceTickets").where("billing.qboInvoiceId", "==", invoiceId));
    if (!user || (user.active ?? true) !== true || !["admin", "manager"].includes(user.role)) throw new RouteError(403, "Management access is no longer available.");
    if (!canonical || !canonical.currentSnapshot) throw new RouteError(409, "Use Refresh QBO Billing Data before allocating this invoice.");
    const invoice = canonical.currentSnapshot as Invoice;
    if (canonical.realmId !== realmId || canonical.invoiceId !== invoiceId || invoice.invoiceId !== invoiceId || String(customer?.qboCustomerId ?? "").trim() !== invoice.customerId || !invoice.customerId) throw new RouteError(409, "Invoice or customer identity does not match. Review before allocation.");
    const ids = Array.isArray(canonical.linkedTicketIds) ? [...canonical.linkedTicketIds].sort() as string[] : [];
    const liveIds = legacy.docs.map(d => d.id).sort();
    if (ids.some(id => typeof id !== "string" || !validId(id)) || JSON.stringify(ids) !== JSON.stringify(liveIds) || !ids.includes(ticketId)) throw new RouteError(409, "Linked tickets have changed. Refresh QBO Billing Data and reopen allocation.");
    if (ids.length < 2) throw new RouteError(409, "Only invoices linked to multiple service tickets require allocation.");
    if (ids.length > 20) throw new RouteError(409, "This version supports up to 20 linked tickets per invoice.");
    if (!['pending','allocated'].includes(canonical.allocationStatus)) throw new RouteError(409, "Refresh billing data before allocating this invoice.");
    const fingerprint = allocationFingerprint(invoice, ids);
    if (saving && (revisionOf(canonicalSnap) !== body.revision || !fresh || allocationFingerprint(fresh,ids) !== fingerprint)) throw new RouteError(409, "Invoice or allocation has changed. Refresh QBO Billing Data, then reopen the allocation dialog.");
    const rows = allocationRows(invoice);
    const tickets: AllocationTicket[] = [];
    const missing: { ref: FirebaseFirestore.DocumentReference; data: FirebaseFirestore.DocumentData }[] = [];
    const now = new Date().toISOString();
    for (const id of ids) {
      const live = legacy.docs.find(d => d.id === id)?.data();
      if (!live || live.active === false || live.status !== "invoiced" || live.billing?.status !== "invoiced" || live.manualCloseout?.method === "no_charge" || clean(live.customerId) !== customerId) throw new RouteError(409, "A linked ticket has a different customer or is no longer an active invoiced ticket. Review the links before allocation.");
      const ref = db.collection("ticketBillingRecords").doc(id);
      const record = (await tx.get(ref)).data();
      if (record && (record.invoiceRecordId !== key || record.customerId !== customerId)) throw new RouteError(409, "A linked ticket has a mismatched billing record.");
      const expectedHours = record ? finite(record.expectedBillableHours) : finite(live.billing?.labor?.totalHours);
      const expectedMaterials = record ? finite(record.expectedMaterialSell) : finite(live.billing?.materialsAmount);
      tickets.push({ id, code: String(live.ticketCode || id), issue: String(live.issueSummary || "Service ticket"), expectedHours, expectedMaterials });
      if (!record) missing.push({ ref, data: { schemaVersion: 1, ticketId: id, customerId, method: live.billing?.invoiceSource === "qbo" ? "qbo_created" : "existing_qbo_invoice", invoiceRecordId: key, noChargeReason: null, note: null, originalTicketId: null, attribution: null, actualRevenue: null, actualBilledLaborHours: null, actualBilledLaborRevenue: null, actualBilledMaterialRevenue: null, actualTax: null, expectedBillableHours: expectedHours, expectedMaterialSell: expectedMaterials, expectedInputsSource: "first_allocation", createdAt: now, createdByUid: actor.uid, createdByName: actor.name, createdByRole: actor.role } });
    }
    const valid = canonical.allocationStatus === "allocated" && canonical.allocation?.fingerprint === fingerprint;
    if (saving) {
      let totals;
      try { totals = calculateAllocation(rows, ids, body.shares as AllocationShares); }
      catch (error) { throw new RouteError(400, error instanceof Error ? error.message : "Invalid allocation."); }
      const allocation = { schemaVersion: 1, fingerprint, ticketIds: ids, shares: body.shares as AllocationShares, totals, savedAt: now, savedByUid: actor.uid, savedByName: actor.name, savedByRole: actor.role };
      for (const item of missing) tx.create(item.ref, item.data);
      tx.update(invoiceRef, { allocationStatus: "allocated", allocation });
      tx.create(auditRef, { ...allocation, rows, invoiceId, docNumber: invoice.docNumber, previousAllocationSavedAt: canonical.allocation?.savedAt ?? null });
      // Consumers must require allocationStatus === allocated AND matching fingerprint.
      // The canonical record, not individual ticket records, holds the allocated totals.
      return { ok: true, savedAt: now };
    }
    const view: AllocationView = { docNumber: invoice.docNumber, status: valid ? "allocated" : "pending", revision: revisionOf(canonicalSnap), tickets, rows, shares: valid ? canonical.allocation.shares : null, lastSavedAt: canonical.allocation?.savedAt ?? null, reviewNote: invoice.needsClassificationReview ? "Other sales items require classification review before TPS scoring. Allocate them as other revenue, not labor or materials." : null };
    return { ok: true, view };
  });
}
