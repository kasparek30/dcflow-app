import { NextResponse } from "next/server";
import { adminDb } from "../../admin-db";
import { getQboApiBaseUrl, getQboCookieValues, qboFetchWithAutoRefresh } from "../../_lib";

import { RouteError, clean, finite, hash, validId, requireBillingUser, normalizeInvoice } from "../_billing-shared";

import { allocationFingerprint, manageAllocation } from "../_allocation-server";

import { refreshTPSAfterBilling } from "../_tps-automation";
import { manageCallbacks } from "../_callback-server";

export const runtime = "nodejs";
const NO_CHARGE_REASONS = new Set(["callback", "warranty", "courtesy", "internal_error", "other"]);
const ATTRIBUTIONS = new Set(["original_work", "unrelated", "unsure"]);
const version = (snap: FirebaseFirestore.DocumentSnapshot) => snap.updateTime ? `${snap.updateTime.seconds}:${snap.updateTime.nanoseconds}` : "";

function assertReady(ticket: FirebaseFirestore.DocumentData | undefined) {
  if (!ticket) throw new RouteError(404, "Service ticket not found.");
  if (ticket.active === false || ticket.status !== "completed" || !["ready_to_bill", "invoice_failed"].includes(ticket.billing?.status)) {
    throw new RouteError(409, "Complete the ticket and set it Ready to Bill before marking it invoiced. If it is already invoiced, refresh the page.");
  }
  if (!validId(clean(ticket.customerId))) throw new RouteError(409, "Ticket has no valid customer.");
}

async function findInvoice(docNumber: string) {
  // Exact match, intentionally limited to safe common invoice-number characters.
  if (!/^[A-Za-z0-9 ._/#-]{1,100}$/.test(docNumber)) throw new RouteError(400, "Enter a valid invoice number (letters, digits, spaces, ., _, /, # or -).");
  const { realmId } = await getQboCookieValues();
  if (!realmId) throw new RouteError(409, "QuickBooks is not connected.");
  const query = encodeURIComponent(`select * from Invoice where DocNumber = '${docNumber}' maxresults 10`);
  const url = `${getQboApiBaseUrl()}/v3/company/${encodeURIComponent(realmId)}/query?query=${query}`;
  const { res, body } = await qboFetchWithAutoRefresh(url);
  if (!res.ok) throw new RouteError(502, "QuickBooks invoice lookup failed. Try again or check the connection.");
  const raw = body?.QueryResponse?.Invoice;
  const invoices = (Array.isArray(raw) ? raw : raw ? [raw] : []).filter((i: any) => String(i?.DocNumber ?? "") === docNumber);
  if (!invoices.length) throw new RouteError(404, "No QuickBooks invoice with that exact number was found.");
  if (invoices.length !== 1) throw new RouteError(409, "More than one QuickBooks invoice has this number. Resolve the duplicate in QBO before linking.");
  const invoice = normalizeInvoice(invoices[0]);
  if (!invoice.invoiceId || !invoice.customerId || invoice.total === null) throw new RouteError(502, "QuickBooks returned incomplete invoice information.");
  return { realmId, invoice, key: hash([realmId, invoice.invoiceId]) };
}

function linkedIds(record: FirebaseFirestore.DocumentData | undefined, legacy: FirebaseFirestore.QuerySnapshot, currentId: string) {
  const stored = Array.isArray(record?.linkedTicketIds) ? record.linkedTicketIds.filter((id: unknown) => typeof id === "string") as string[] : [];
  return Array.from(new Set([...stored, ...legacy.docs.map(d => d.id)])).filter(id => id !== currentId).sort();
}

// Phase 1B.1: refresh existing QBO invoices only. No QBO writes, no new invoices.
async function refreshExistingInvoice(
  db: FirebaseFirestore.Firestore,
  ticketRef: FirebaseFirestore.DocumentReference,
  ticket: FirebaseFirestore.DocumentData | undefined,
  actor: { uid: string; role: string; name: string },
) {
  if (!["admin", "manager"].includes(actor.role)) {
    throw new RouteError(403, "Only administrators and managers can refresh TPS billing data.");
  }
  if (!ticket) throw new RouteError(404, "Service ticket not found.");
  const ticketId = ticketRef.id;
  const invoiceId = clean(ticket.billing?.qboInvoiceId);
  const customerId = clean(ticket.customerId);
  if (ticket.status !== "invoiced" || ticket.billing?.status !== "invoiced" ||
      ticket.active === false || ticket.manualCloseout?.method === "no_charge" ||
      !validId(invoiceId) || !validId(customerId)) {
    throw new RouteError(409, "Only invoiced tickets linked to an existing QuickBooks invoice can be refreshed.");
  }
  const { realmId } = await getQboCookieValues();
  if (!realmId) throw new RouteError(409, "QuickBooks is not connected.");
  const key = hash([realmId, invoiceId]);
  const invoiceRef = db.collection("qboInvoiceRecords").doc(key);
  const recordRef = db.collection("ticketBillingRecords").doc(ticketId);
  const customerRef = db.collection("customers").doc(customerId);
  const legacyQuery = db.collection("serviceTickets").where("billing.qboInvoiceId", "==", invoiceId);
  // Reject a mismatched realm/link before contacting QBO, then re-check inside the transaction.
  const priorRecord = (await recordRef.get()).data();
  if (priorRecord && priorRecord.invoiceRecordId !== key) {
    throw new RouteError(409, "The existing billing record belongs to a different invoice or QuickBooks connection. Review the link before refreshing.");
  }
  const url = `${getQboApiBaseUrl()}/v3/company/${encodeURIComponent(realmId)}/invoice/${encodeURIComponent(invoiceId)}`;
  const { res, body } = await qboFetchWithAutoRefresh(url);
  if (!res.ok) {
    throw new RouteError(502, "QuickBooks could not retrieve the linked invoice. It may be unavailable or deleted. Previous billing data has not been replaced.");
  }
  const invoice = normalizeInvoice(body?.Invoice || body);
  if (invoice.invoiceId !== invoiceId || !invoice.docNumber || !invoice.customerId || invoice.total === null) {
    throw new RouteError(502, "QuickBooks returned incomplete or mismatched invoice information. Previous billing data has not been replaced.");
  }
  const result = await db.runTransaction(async tx => {
    const live = (await tx.get(ticketRef)).data();
    const customer = (await tx.get(customerRef)).data();
    const canonical = (await tx.get(invoiceRef)).data();
    const record = (await tx.get(recordRef)).data();
    const legacy = await tx.get(legacyQuery);
    const liveActor = (await tx.get(db.collection("users").doc(actor.uid))).data();
    if (!liveActor || (liveActor.active ?? true) !== true || !["admin", "manager"].includes(liveActor.role)) {
      throw new RouteError(403, "Management access is no longer available.");
    }
    if (!live || live.active === false || live.status !== "invoiced" || live.billing?.status !== "invoiced" ||
        live.manualCloseout?.method === "no_charge" || clean(live.customerId) !== customerId || clean(live.billing?.qboInvoiceId) !== invoiceId) {
      throw new RouteError(409, "Ticket or invoice link changed. Refresh the page and try again.");
    }
    if (!customer || String(customer.qboCustomerId ?? "").trim() !== invoice.customerId) {
      throw new RouteError(409, "QuickBooks invoice customer does not match the linked DCFlow customer.");
    }
    if (record && record.invoiceRecordId !== key) throw new RouteError(409, "The billing record points to a different invoice. Review before refreshing.");
    if (canonical && (canonical.realmId !== realmId || canonical.invoiceId !== invoiceId ||
        canonical.currentSnapshot?.customerId !== invoice.customerId)) {
      throw new RouteError(409, "The saved invoice identity changed. Review before refreshing.");
    }
    if (canonical && !["pending", "single_ticket", "allocated"].includes(canonical.allocationStatus)) {
      throw new RouteError(409, "The saved allocation must be reviewed before refreshing this invoice.");
    }
    // A pre-existing same-number invoice from another realm or an unexpected
    // customer must be reviewed rather than silently combined.
    if (legacy.docs.some(d => clean(d.data().customerId) !== customerId)) {
      throw new RouteError(409, "Another ticket linked to this invoice has a different DCFlow customer. Review the links before refreshing.");
    }
    const previous = canonical?.currentSnapshot;
    const previousVersion = String(previous?.syncToken ?? "");
    const nextVersion = invoice.syncToken;
    const previousTime = Date.parse(String(previous?.lastUpdatedAt ?? ""));
    const nextTime = Date.parse(String(invoice.lastUpdatedAt ?? ""));
    if ((/^\d+$/.test(previousVersion) && /^\d+$/.test(nextVersion) && Number(nextVersion) < Number(previousVersion)) ||
        (Number.isFinite(previousTime) && Number.isFinite(nextTime) && nextTime < previousTime)) {
      throw new RouteError(409, "A newer invoice version is already saved. Refresh again to retrieve the latest version.");
    }
    const others = linkedIds(canonical, legacy, ticketId);
    const now = new Date().toISOString();
    const linkedTicketIds = [...others, ticketId].sort();
    const allocationStatus = others.length
      ? (canonical?.allocationStatus === "allocated" && canonical.allocation?.fingerprint === allocationFingerprint(invoice, linkedTicketIds) ? "allocated" : "pending")
      : "single_ticket";
    tx.set(invoiceRef, {
      schemaVersion: 1, realmId, invoiceId,
      originalSnapshot: canonical?.originalSnapshot ?? invoice,
      currentSnapshot: invoice,
      firstLinkedAt: canonical?.firstLinkedAt ?? now,
      ...(!canonical?.originalSnapshot ? { firstSnapshotSource: "first_refresh" } : {}),
      lastSyncedAt: now, lastSyncedByUid: actor.uid,
      linkedTicketIds, allocationStatus,
    }, { merge: true });
    if (!record) {
      tx.create(recordRef, {
        schemaVersion: 1, ticketId, customerId,
        method: live.billing?.invoiceSource === "qbo" ? "qbo_created" : "existing_qbo_invoice",
        invoiceRecordId: key, noChargeReason: null, note: null, originalTicketId: null, attribution: null,
        actualRevenue: null, actualBilledLaborHours: null, actualBilledLaborRevenue: null,
        actualBilledMaterialRevenue: null, actualTax: null,
        expectedBillableHours: finite(live.billing?.labor?.totalHours), expectedMaterialSell: finite(live.billing?.materialsAmount),
        createdAt: now, createdByUid: actor.uid, createdByName: actor.name, createdByRole: actor.role,
        expectedInputsSource: "first_refresh",
      });
    }
    // Only ordinary invoice metadata is written to the publicly readable ticket.
    // Do not change payroll, ticket status, billing expectations, or service notes.
    tx.update(ticketRef, { "billing.qboDocNumber": invoice.docNumber, "billing.qboSyncedAt": now });
    return { invoice, allocationStatus, linkedTicketCount: others.length + 1, syncedAt: now };
  });
  await refreshTPSAfterBilling(db, actor, ticketId);
  return NextResponse.json({ ok: true, ...result });
}

export async function POST(req: Request) {
  try {
    const db = adminDb();
    const actor = await requireBillingUser(req, db);
    const body = await req.json().catch(() => null);
    const ticketId = clean(body?.ticketId);
    const action = clean(body?.action);
    if (!validId(ticketId) || !["preview", "history", "confirm_invoice", "confirm_no_charge", "refresh_invoice", "allocation_view", "save_allocation", "callback_view", "save_callback_review"].includes(action)) throw new RouteError(400, "Invalid ticket or action.");
    if (action === "allocation_view" || action === "save_allocation") { const result=await manageAllocation(db, ticketId, actor, body); if(action==="save_allocation") await refreshTPSAfterBilling(db,actor,ticketId); return NextResponse.json(result); }
    if (action === "callback_view" || action === "save_callback_review") { const result=await manageCallbacks(db, ticketId, actor, body); if(action==="save_callback_review") await refreshTPSAfterBilling(db,actor,ticketId); return NextResponse.json(result); }
    const ticketRef = db.collection("serviceTickets").doc(ticketId);
    const first = await ticketRef.get();
    const ticket = first.data();
    if (action === "refresh_invoice") return await refreshExistingInvoice(db, ticketRef, ticket, actor);
    assertReady(ticket);
    if (!ticket) throw new RouteError(404, "Service ticket not found.");
    const customerId = clean(ticket.customerId);

    if (action === "history") {
      const history = await db.collection("serviceTickets").where("customerId", "==", customerId).get();
      const options = history.docs.filter(d => d.id !== ticketId && d.data().active !== false && ["completed", "invoiced"].includes(d.data().status) && d.data().manualCloseout?.reason !== "callback")
        .map(d => ({ id: d.id, code: String(d.data().ticketCode || d.id), issue: String(d.data().issueSummary || "Service ticket"), date: String(d.data().createdAt || "") }))
        .sort((a,b) => b.date.localeCompare(a.date));
      return NextResponse.json({ ok: true, options, ticketVersion: version(first) });
    }

    const isInvoice = action === "preview" || action === "confirm_invoice";
    const found = isInvoice ? await findInvoice(clean(body?.docNumber)) : null;
    const customerRef = db.collection("customers").doc(customerId);
    const invoiceRef = found ? db.collection("qboInvoiceRecords").doc(found.key) : null;
    const legacyQuery = found ? db.collection("serviceTickets").where("billing.qboInvoiceId", "==", found.invoice.invoiceId) : null;
    if (found) {
      const customer = (await customerRef.get()).data();
      if (!customer || String(customer.qboCustomerId ?? "").trim() !== found.invoice.customerId) throw new RouteError(409, "This invoice does not belong to the ticket's linked QuickBooks customer.");
    }
    if (action === "preview" && found && invoiceRef && legacyQuery) {
      const [canonical, legacy] = await Promise.all([invoiceRef.get(), legacyQuery.get()]);
      const others = linkedIds(canonical.data(), legacy, ticketId);
      return NextResponse.json({ ok: true, invoice: found.invoice, linkedTicketCount: others.length,
        previewKey: hash([found.realmId, found.invoice, others]), ticketVersion: version(first) });
    }

    const reason = clean(body?.reason);
    const note = clean(body?.note);
    const originalTicketId = clean(body?.originalTicketId);
    const attribution = clean(body?.attribution);
    if (!found && (!NO_CHARGE_REASONS.has(reason) || note.length > 2000 || (reason === "other" && !note))) throw new RouteError(400, "Select a no-charge reason; Other requires a note (max 2,000 characters).");
    if (!found && reason === "callback" && (!validId(originalTicketId) || originalTicketId === ticketId || !ATTRIBUTIONS.has(attribution))) throw new RouteError(400, "Select the original ticket and callback attribution.");
    if (!clean(body?.ticketVersion)) throw new RouteError(409, "Reopen the dialog to refresh ticket information.");
    const originalRef = !found && reason === "callback" ? db.collection("serviceTickets").doc(originalTicketId) : null;
    const recordRef = db.collection("ticketBillingRecords").doc(ticketId);
    const activityRef = ticketRef.collection("activity").doc();
    const result = await db.runTransaction(async tx => {
      // All reads happen before writes; a concurrent closeout or invoice link must be reviewed again.
      const live = await tx.get(ticketRef);
      const current = live.data();
      assertReady(current);
      if (!current || version(live) !== body.ticketVersion) throw new RouteError(409, "Ticket changed since you opened the dialog. Close it, refresh the ticket and try again.");
      const tripSnap = await tx.get(db.collection("trips").where("link.serviceTicketId", "==", ticketId));
      if (tripSnap.docs.some(d => d.data().active !== false && ["planned", "in_progress"].includes(String(d.data().status)))) throw new RouteError(409, "Finish or cancel open trips before closing billing.");
      const creationLockRef = db.collection("qboInvoiceCreationLocks").doc(ticketId);
      const creationLock = (await tx.get(creationLockRef)).data();
      if (creationLock) {
        if (creationLock.state !== "uncertain") throw new RouteError(409, "An automatic invoice creation is still in progress. Refresh the ticket before closing billing.");
        if (!found) throw new RouteError(409, "A previous automatic invoice may exist in QuickBooks. Verify and link that invoice before closing this ticket. Contact an administrator if no invoice exists.");
        if (creationLock.realmId !== found.realmId || (creationLock.invoiceId && creationLock.invoiceId !== found.invoice.invoiceId)) {
          throw new RouteError(409, "This invoice does not match the previous automatic invoice attempt. Review in QuickBooks before linking.");
        }
        if (!creationLock.invoiceId && creationLock.docNumber && creationLock.docNumber !== found.invoice.docNumber) {
          throw new RouteError(409, "Use the invoice number from the previous automatic invoice attempt. Contact an administrator if it was changed.");
        }
      }
      const priorRecord = await tx.get(recordRef);
      if (priorRecord.exists) throw new RouteError(409, "A billing record already exists for this ticket. Review it before relinking.");
      const canonical = invoiceRef ? await tx.get(invoiceRef) : null;
      const legacy = legacyQuery ? await tx.get(legacyQuery) : null;
      const liveCustomer = found ? (await tx.get(customerRef)).data() : null;
      const original = originalRef ? (await tx.get(originalRef)).data() : null;
      const liveActor = (await tx.get(db.collection("users").doc(actor.uid))).data();
      if (!liveActor || (liveActor.active ?? true) !== true || !["admin", "manager", "dispatcher", "billing"].includes(liveActor.role)) throw new RouteError(403, "Billing access is no longer available.");
      let others: string[] = [];
      if (found && canonical && legacy) {
        if (String(liveCustomer?.qboCustomerId ?? "").trim() !== found.invoice.customerId) throw new RouteError(409, "Customer link changed; preview again.");
        const saved = canonical.data();
        if (saved && (saved.realmId !== found.realmId || saved.invoiceId !== found.invoice.invoiceId || saved.currentSnapshot?.customerId !== found.invoice.customerId)) throw new RouteError(409, "The saved invoice identity differs. Review the link.");
        if (legacy.docs.some(d => clean(d.data().customerId) !== customerId)) throw new RouteError(409, "Another linked ticket has a different customer.");
        const prior = saved?.currentSnapshot;
        const priorVersion = String(prior?.syncToken ?? ""), nextVersion = found.invoice.syncToken;
        const priorTime = Date.parse(String(prior?.lastUpdatedAt ?? "")), nextTime = Date.parse(String(found.invoice.lastUpdatedAt ?? ""));
        if ((/^\d+$/.test(priorVersion) && /^\d+$/.test(nextVersion) && Number(nextVersion) < Number(priorVersion)) || (Number.isFinite(priorTime) && Number.isFinite(nextTime) && nextTime < priorTime)) throw new RouteError(409, "A newer invoice snapshot exists. Look up the invoice again.");
        others = linkedIds(saved, legacy, ticketId);
        if (hash([found.realmId, found.invoice, others]) !== body.previewKey) throw new RouteError(409, "Invoice or linked tickets changed. Look up the invoice again.");
      }
      if (originalRef && (!original || original.active === false || original.customerId !== current.customerId || !["completed", "invoiced"].includes(original.status) || original.manualCloseout?.reason === "callback")) throw new RouteError(409, "Select a completed original ticket for the same customer.");
      const now = new Date().toISOString();
      const manualCloseout = found ? { method: "existing_qbo_invoice", reason: null, originalTicketId: null, attribution: null } : {
        method: "no_charge", reason, originalTicketId: originalRef ? originalTicketId : null, attribution: originalRef ? attribution : null,
      };
      const billing = { ...current.billing, status: "invoiced", invoiceSource: "manual", qboInvoiceId: found?.invoice.invoiceId ?? null,
        qboDocNumber: found?.invoice.docNumber ?? null, qboInvoiceUrl: found ? `https://qbo.intuit.com/app/invoice?txnId=${encodeURIComponent(found.invoice.invoiceId)}` : null,
        qboSyncedAt: found ? now : null, qboInvoiceStatus: found ? "linked" : "manual_no_charge", invoiceError: null, updatedAt: now };
      if (found && invoiceRef && canonical) {
        const previous = canonical.data();
        tx.set(invoiceRef, { schemaVersion: 1, realmId: found.realmId, invoiceId: found.invoice.invoiceId,
          originalSnapshot: previous?.originalSnapshot ?? found.invoice, currentSnapshot: found.invoice,
          linkedTicketIds: [...others, ticketId].sort(), allocationStatus: others.length ? "pending" : "single_ticket",
          firstLinkedAt: previous?.firstLinkedAt ?? now, lastSyncedAt: now, lastLinkedByUid: actor.uid }, { merge: true });
      }
      tx.create(recordRef, { schemaVersion: 1, ticketId, customerId: current.customerId, method: manualCloseout.method,
        invoiceRecordId: found?.key ?? null, noChargeReason: manualCloseout.reason, note: found ? null : note || null,
        originalTicketId: manualCloseout.originalTicketId, attribution: manualCloseout.attribution,
        actualRevenue: found ? null : 0, actualBilledLaborHours: found ? null : 0, actualBilledLaborRevenue: found ? null : 0,
        actualBilledMaterialRevenue: found ? null : 0, actualTax: found ? null : 0,
        expectedBillableHours: finite(current.billing?.labor?.totalHours), expectedMaterialSell: finite(current.billing?.materialsAmount),
        createdAt: now, createdByUid: actor.uid, createdByName: actor.name, createdByRole: actor.role });
      const audit = { updatedAt: now, updatedByUid: actor.uid, updatedByName: actor.name, updatedByRole: actor.role };
      tx.update(ticketRef, { billing, status: "invoiced", manualCloseout, firstInvoicedAt: current.firstInvoicedAt || now, closedAt: now, ...audit });
      if (creationLock) tx.delete(creationLockRef);
      tx.create(activityRef, { type: "billing_marked_invoiced", title: "Ticket Marked Invoiced", description: found ? "Existing QuickBooks invoice linked." : "Closed without a customer invoice.",
        details: found ? [`Invoice number: ${found.invoice.docNumber}`] : [`No-charge reason: ${reason}`, ...(originalRef ? [`Original ticket: ${originalTicketId}`, `Attribution: ${attribution}`] : [])],
        createdAt: now, createdByUid: actor.uid, createdByName: actor.name, createdByRole: actor.role });
      return { updatedBilling: billing, manualCloseout, ...audit, activityId: activityRef.id };
    });
    await refreshTPSAfterBilling(db,actor,ticketId);
    return NextResponse.json({ ok: true, ...result });
  } catch (err: unknown) {
    if (err instanceof RouteError) return NextResponse.json({ error: err.message }, { status: err.status });
    // Avoid returning QBO payloads, token details, or other private server data.
    console.error("[manual-service-ticket] request failed", err instanceof Error ? err.name : "Unknown error");
    return NextResponse.json({ error: "Billing could not be saved or retrieved. Refresh and check the ticket before retrying." }, { status: 500 });
  }
}
