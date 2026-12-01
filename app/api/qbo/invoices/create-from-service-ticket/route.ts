// app/api/qbo/invoices/create-from-service-ticket/route.ts
import { NextResponse } from "next/server";
import {
  qboFetchWithAutoRefresh,
  getQboApiBaseUrl,
  getQboCookieValues,
} from "../../_lib";
import { adminDb } from "../../admin-db";
import { refreshTPSAfterBilling } from "../_tps-automation";
import { randomUUID } from "node:crypto";
import { RouteError, clean, finite, hash, validId, requireBillingUser, normalizeInvoice } from "../_billing-shared";

export const runtime = "nodejs";

const QBO_LABOR_ITEM_LABEL = "Labor N/T";
const QBO_LABOR_ITEM_ID_OVERRIDE = "7";
const QBO_MATERIALS_ITEM_LABEL = "Materials";
const QBO_MATERIALS_ITEM_ID_OVERRIDE = "6";
const USE_MATERIALS_ITEM = true;

type TripMaterial = {
  name: string;
  qty: number;
  unit?: string;
  notes?: string;
};

type QboItem = {
  Id?: string;
  Name?: string;
  FullyQualifiedName?: string;
  Active?: boolean;
  UnitPrice?: number;
  SalesPrice?: number;
};

type QboInvoiceLite = {
  Id?: string;
  DocNumber?: string;
  MetaData?: {
    CreateTime?: string;
  };
};

function normalize(value: unknown) {
  return String(value ?? "")
    .trim()
    .toLowerCase();
}

function asArray<T>(x: unknown): T[] {
  if (!x) return [];
  return Array.isArray(x) ? (x as T[]) : [x as T];
}

function nowIso() {
  return new Date().toISOString();
}

function buildMaterialsSummaryFromLines(materials?: TripMaterial[] | null) {
  const items = Array.isArray(materials) ? materials : [];
  return items
    .filter((m) => String(m?.name || "").trim())
    .map((m) => {
      const qty = Number(m.qty || 0);
      const unit = String(m.unit || "").trim();
      return `${qty > 0 ? `${qty} of ` : ""}${String(m.name || "").trim()}${
        unit ? ` (${unit})` : ""
      }`;
    })
    .join(", ");
}

function incrementDocNumber(docNumber: string) {
  const trimmed = String(docNumber || "").trim();
  if (!trimmed) return null;

  const match = trimmed.match(/^(.*?)(\d+)$/);
  if (!match) return null;

  const prefix = match[1] || "";
  const digits = match[2] || "";
  const nextValue = String(Number(digits) + 1).padStart(digits.length, "0");

  return `${prefix}${nextValue}`;
}

async function qboQuery(realmId: string, queryStr: string) {
  const base = getQboApiBaseUrl();
  const q = encodeURIComponent(queryStr);
  const url = `${base}/v3/company/${realmId}/query?query=${q}`;
  return qboFetchWithAutoRefresh(url);
}

async function getQboItemById(realmId: string, itemId: string) {
  const base = getQboApiBaseUrl();
  const url = `${base}/v3/company/${realmId}/item/${encodeURIComponent(itemId)}`;

  const { res, body } = await qboFetchWithAutoRefresh(url);
  if (!res.ok) return null;

  const item = (body?.Item ?? body) as any;
  if (!item?.Id) return null;

  return item as QboItem;
}

function pickBestItemMatch(items: QboItem[], label: string) {
  const want = normalize(label);
  const actives = items.filter((i) => i?.Active !== false);
  const pool = actives.length ? actives : items;

  const scored = pool
    .filter((i) => String(i?.Id || "").trim())
    .map((i) => {
      const name = normalize(i.Name);
      const fqn = normalize(i.FullyQualifiedName);
      let score = 999;

      if (name === want) score = 0;
      else if (fqn === want) score = 1;
      else if (name.includes(want)) score = 2;
      else if (fqn.includes(want)) score = 3;

      return { i, score };
    })
    .filter((x) => x.score < 999)
    .sort((a, b) => a.score - b.score);

  return scored.length ? scored[0].i : null;
}

async function findQboItemFlexible(realmId: string, label: string) {
  const escaped = label.replace(/"/g, '\\"');

  {
    const { res, body } = await qboQuery(
      realmId,
      `select * from Item where Name = "${escaped}" maxresults 50`
    );
    if (res.ok) {
      const items = asArray<QboItem>(body?.QueryResponse?.Item);
      const best = pickBestItemMatch(items, label);
      if (best) return { item: best, candidates: items };
    }
  }

  {
    const { res, body } = await qboQuery(
      realmId,
      `select * from Item where FullyQualifiedName = "${escaped}" maxresults 50`
    );
    if (res.ok) {
      const items = asArray<QboItem>(body?.QueryResponse?.Item);
      const best = pickBestItemMatch(items, label);
      if (best) return { item: best, candidates: items };
    }
  }

  {
    const { res, body } = await qboQuery(
      realmId,
      `select * from Item where Name LIKE "%${escaped}%" maxresults 50`
    );
    if (res.ok) {
      const items = asArray<QboItem>(body?.QueryResponse?.Item);
      const best = pickBestItemMatch(items, label);
      if (best) return { item: best, candidates: items };
    }
  }

  {
    const { res, body } = await qboQuery(
      realmId,
      `select * from Item where FullyQualifiedName LIKE "%${escaped}%" maxresults 50`
    );
    if (res.ok) {
      const items = asArray<QboItem>(body?.QueryResponse?.Item);
      const best = pickBestItemMatch(items, label);
      if (best) return { item: best, candidates: items };
    }
  }

  return { item: null, candidates: [] as QboItem[] };
}

function getItemRate(item: QboItem) {
  const unitPrice =
    typeof item.UnitPrice === "number"
      ? item.UnitPrice
      : typeof item.SalesPrice === "number"
        ? item.SalesPrice
        : null;

  return unitPrice && unitPrice > 0 ? unitPrice : null;
}

async function getLaborItemAndRate(realmId: string) {
  if (QBO_LABOR_ITEM_ID_OVERRIDE) {
    const byId = await getQboItemById(realmId, QBO_LABOR_ITEM_ID_OVERRIDE);
    if (!byId?.Id) {
      throw new Error(
        `Labor item override Id "${QBO_LABOR_ITEM_ID_OVERRIDE}" not found in QBO for this realm.`
      );
    }

    const unitPrice = getItemRate(byId);
    if (!unitPrice) {
      throw new Error(
        `Found QBO labor item by Id (${byId.Id}) but it has no UnitPrice/SalesPrice.`
      );
    }

    return {
      laborItemId: String(byId.Id),
      laborItemName: byId.Name || QBO_LABOR_ITEM_LABEL,
      laborUnitPrice: unitPrice,
    };
  }

  const { item, candidates } = await findQboItemFlexible(
    realmId,
    QBO_LABOR_ITEM_LABEL
  );

  if (!item?.Id) {
    throw new Error(
      `Could not find QBO labor item "${QBO_LABOR_ITEM_LABEL}". Candidates: ${JSON.stringify(
        (candidates || []).slice(0, 10)
      )}`
    );
  }

  const unitPrice = getItemRate(item);
  if (!unitPrice) {
    throw new Error(
      `Found QBO labor item (Id: ${item.Id}) but it has no UnitPrice/SalesPrice.`
    );
  }

  return {
    laborItemId: String(item.Id),
    laborItemName: item.Name || QBO_LABOR_ITEM_LABEL,
    laborUnitPrice: unitPrice,
  };
}

async function getMaterialsItem(realmId: string) {
  if (QBO_MATERIALS_ITEM_ID_OVERRIDE) {
    const byId = await getQboItemById(realmId, QBO_MATERIALS_ITEM_ID_OVERRIDE);
    if (!byId?.Id) {
      throw new Error(
        `Materials item override Id "${QBO_MATERIALS_ITEM_ID_OVERRIDE}" not found in QBO for this realm.`
      );
    }

    return {
      id: String(byId.Id),
      name: byId.Name || QBO_MATERIALS_ITEM_LABEL,
    };
  }

  const { item } = await findQboItemFlexible(realmId, QBO_MATERIALS_ITEM_LABEL);
  if (!item?.Id) return null;

  return {
    id: String(item.Id),
    name: item.Name || QBO_MATERIALS_ITEM_LABEL,
  };
}

async function getNextInvoiceDocNumber(realmId: string) {
  const { res, body } = await qboQuery(
    realmId,
    `select * from Invoice order by MetaData.CreateTime desc maxresults 25`
  );

  if (!res.ok) {
    throw new Error("Failed to query QBO invoices for next DocNumber.");
  }

  const invoices = asArray<QboInvoiceLite>(body?.QueryResponse?.Invoice);

  if (invoices.length === 0) {
    return "1";
  }

  for (const invoice of invoices) {
    const next = incrementDocNumber(String(invoice?.DocNumber || ""));
    if (next) return next;
  }

  const numericDocNumbers = invoices
    .map((invoice) => String(invoice?.DocNumber || "").trim())
    .filter(Boolean)
    .map((docNumber) => Number(docNumber))
    .filter((n) => Number.isFinite(n));

  if (numericDocNumbers.length > 0) {
    return String(Math.max(...numericDocNumbers) + 1);
  }

  throw new Error(
    "Could not determine the next sequential QBO invoice number from recent invoices."
  );
}

// Phase 1B.2: create QBO invoice and persist a single canonical snapshot.
// A private lock prevents duplicate invoices after an ambiguous external write.
export async function POST(req: Request) {
  let db: FirebaseFirestore.Firestore | null = null;
  let ticketRef: FirebaseFirestore.DocumentReference | null = null;
  let lockRef: FirebaseFirestore.DocumentReference | null = null;
  const attemptId = randomUUID();
  let reserved = false;
  let postMayHaveSucceeded = false;
  let knownInvoiceId: string | null = null;
  let nextDocNumber = "";
  try {
    const store = adminDb();
    db = store;
    const actor = await requireBillingUser(req, store);
    const { realmId } = await getQboCookieValues();
    if (!realmId) throw new RouteError(409, "QuickBooks is not connected.");
    const body = await req.json().catch(() => null);
    const serviceTicketId = clean(body?.serviceTicketId);
    if (!validId(serviceTicketId)) throw new RouteError(400, "Missing or invalid serviceTicketId.");
    const ref = store.collection("serviceTickets").doc(serviceTicketId);
    const lock = store.collection("qboInvoiceCreationLocks").doc(serviceTicketId);
    const recordRef = store.collection("ticketBillingRecords").doc(serviceTicketId);
    ticketRef = ref;
    lockRef = lock;
    const actorRef = store.collection("users").doc(actor.uid);
    // All preconditions and the creation reservation are checked atomically.
    const prep = await store.runTransaction(async tx => {
      const snap = await tx.get(ref);
      const liveLock = await tx.get(lock);
      const record = await tx.get(recordRef);
      const liveActor = (await tx.get(actorRef)).data();
      const ticket = snap.data();
      if (!ticket) throw new RouteError(404, "Service ticket not found.");
      if (!liveActor || (liveActor.active ?? true) !== true || !["admin", "manager", "dispatcher", "billing"].includes(liveActor.role)) throw new RouteError(403, "Billing access is no longer available.");
      if (liveLock.exists) throw new RouteError(409, "An earlier invoice creation is in progress or needs review. Do not create another invoice. Check QuickBooks and link the existing invoice if one was created.");
      if (record.exists || ticket.active === false || ticket.status !== "completed" || !["ready_to_bill", "invoice_failed"].includes(ticket.billing?.status) || ticket.billing?.qboInvoiceId) throw new RouteError(409, "Complete the ticket and set Ready to Bill before creating an invoice. Already invoiced tickets cannot be billed again.");
      const customerId = clean(ticket.customerId);
      if (!validId(customerId)) throw new RouteError(409, "Ticket has no valid customer.");
      const customerRef = store.collection("customers").doc(customerId);
      const customer = (await tx.get(customerRef)).data();
      const qboCustomerId = String(customer?.qboCustomerId ?? "").trim();
      if (!qboCustomerId) throw new RouteError(409, "Customer is missing qboCustomerId. Import/link the QBO customer first.");
      const tripSnap = await tx.get(store.collection("trips").where("link.serviceTicketId", "==", serviceTicketId));
      if (tripSnap.docs.some(d => d.data().active !== false && ["planned", "in_progress"].includes(String(d.data().status)))) throw new RouteError(409, "Finish or cancel open trips before creating an invoice.");
      const existingBilling = ticket.billing;
      const laborHours = finite(existingBilling?.labor?.totalHours);
      if (laborHours === null || laborHours <= 0) throw new RouteError(400, "Billing packet labor.totalHours must be greater than zero.");
      const materialValue = existingBilling.materialsAmount;
      const materialsAmount = materialValue == null ? 0 : finite(materialValue);
      if (materialsAmount === null || materialsAmount < 0) throw new RouteError(400, "Materials amount must be blank or a nonnegative number.");
      const materialsSummary = String(existingBilling.materialsSummary || "").trim() || buildMaterialsSummaryFromLines(existingBilling.materials || []);
      if (materialsAmount > 0 && !materialsSummary) throw new RouteError(400, "Enter a materials summary before creating the invoice.");
      const creatingAt = nowIso();
      tx.create(lock, { attemptId, state: "preparing", realmId, customerId, qboCustomerId, createdAt: creatingAt, createdByUid: actor.uid });
      tx.update(ref, { "billing.status": "creating_invoice", "billing.invoiceError": null, "billing.updatedAt": creatingAt, updatedAt: creatingAt });
      return { ticket, existingBilling, customerId, customerRef, qboCustomerId, laborHours, materialsAmount, materialsSummary };
    });
    reserved = true;
    const { ticket, existingBilling, customerId, customerRef, qboCustomerId, laborHours, materialsAmount, materialsSummary } = prep;
    const resolutionNotes = String(existingBilling.resolutionNotes || "").trim();
    const workNotes = String(existingBilling.workNotes || "").trim();
    const issueSummary = String(ticket.issueSummary || "").trim();

    nextDocNumber = await getNextInvoiceDocNumber(realmId);

    const { laborItemId, laborItemName, laborUnitPrice } =
      await getLaborItemAndRate(realmId);

    const laborAmount = Number((laborHours * laborUnitPrice).toFixed(2));

    const laborDescriptionParts = [
      `Labor (${laborHours.toFixed(2)} hr)`,
      issueSummary || "Service Ticket",
      resolutionNotes || "",
    ].filter(Boolean);

    const laborLine = {
      DetailType: "SalesItemLineDetail",
      Amount: laborAmount,
      Description: laborDescriptionParts.join(" — "),
      SalesItemLineDetail: {
        ItemRef: { value: laborItemId, name: laborItemName },
        Qty: laborHours,
        UnitPrice: laborUnitPrice,
      },
    };

    const lines: any[] = [laborLine];

    if (materialsAmount > 0) {
      if (!USE_MATERIALS_ITEM) {
        throw new Error(
          "Materials amount exists, but USE_MATERIALS_ITEM is false."
        );
      }

      const matItem = await getMaterialsItem(realmId);
      if (!matItem) {
        throw new Error(
          `Could not find QBO materials item "${QBO_MATERIALS_ITEM_LABEL}".`
        );
      }

      lines.push({
        DetailType: "SalesItemLineDetail",
        Amount: Number(materialsAmount.toFixed(2)),
        Description: materialsSummary
          ? `Materials: ${materialsSummary}`
          : "Materials",
        SalesItemLineDetail: {
          ItemRef: { value: matItem.id, name: matItem.name },
          Qty: 1,
          UnitPrice: Number(materialsAmount.toFixed(2)),
        },
      });
    } else if (materialsSummary) {
      lines.push({
        DetailType: "DescriptionOnly",
        Description: `Materials: ${materialsSummary}`,
      });
    }

    const privateNoteParts = [
      `DCFlow Ticket ${serviceTicketId}`,
      existingBilling.readyToBillTripId
        ? `Ready Trip ${existingBilling.readyToBillTripId}`
        : "",
      workNotes || "",
    ].filter(Boolean);

    const invoicePayload = {
      CustomerRef: { value: qboCustomerId },
      DocNumber: nextDocNumber,
      PrivateNote: privateNoteParts.join(" • "),
      Line: lines,
    };

    // Recheck the inputs just before the external write. Once posting starts,
    // a network or database failure must not automatically release the lock.
    await store.runTransaction(async tx => {
      const live = (await tx.get(ref)).data();
      const currentLock = (await tx.get(lock)).data();
      const customer = (await tx.get(customerRef)).data();
      const user = (await tx.get(actorRef)).data();
      const currentRecord = await tx.get(recordRef);
      if (!user || (user.active ?? true) !== true || !["admin", "manager", "dispatcher", "billing"].includes(user.role)) throw new RouteError(403, "Billing access is no longer available.");
      if (!live || live.active === false || live.status !== "completed" || live.billing?.status !== "creating_invoice" || currentLock?.attemptId !== attemptId || currentRecord.exists ||
          live.customerId !== customerId || String(customer?.qboCustomerId ?? "").trim() !== qboCustomerId ||
          finite(live.billing?.labor?.totalHours) !== laborHours || (live.billing?.materialsAmount ?? null) !== (existingBilling.materialsAmount ?? null) ||
          (String(live.billing?.materialsSummary || "").trim() || buildMaterialsSummaryFromLines(live.billing?.materials || [])) !== materialsSummary ||
          String(live.billing?.resolutionNotes || "").trim() !== resolutionNotes || String(live.billing?.workNotes || "").trim() !== workNotes || String(live.issueSummary || "").trim() !== issueSummary) {
        throw new RouteError(409, "Ticket or billing details changed. Refresh and review before creating an invoice.");
      }
      const trips = await tx.get(store.collection("trips").where("link.serviceTicketId", "==", serviceTicketId));
      if (trips.docs.some(d => d.data().active !== false && ["planned", "in_progress"].includes(String(d.data().status)))) throw new RouteError(409, "An open trip was added. Finish or cancel it before billing.");
      tx.update(lock, { state: "posting", docNumber: nextDocNumber, postingAt: nowIso() });
    });
    postMayHaveSucceeded = true;
    const url = `${getQboApiBaseUrl()}/v3/company/${encodeURIComponent(realmId)}/invoice`;
    const { res, body: qboBody } = await qboFetchWithAutoRefresh(url, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(invoicePayload),
    });
    if (!res.ok) {
      // Only a definite QBO validation rejection is considered safe to retry.
      if (res.status === 400 && Array.isArray(qboBody?.Fault?.Error) && qboBody.Fault.Error.length && !qboBody?.Invoice?.Id) {
        postMayHaveSucceeded = false;
        throw new RouteError(422, "QuickBooks rejected the invoice. Review the billing details or QuickBooks settings before retrying.");
      }
      throw new RouteError(502, "QuickBooks did not confirm whether the invoice was created.");
    }
    let invoice = normalizeInvoice(qboBody?.Invoice || qboBody);
    knownInvoiceId = validId(invoice.invoiceId) ? invoice.invoiceId : null;
    if (!knownInvoiceId) throw new RouteError(502, "QuickBooks returned success without an invoice ID.");
    const qboInvoiceId = knownInvoiceId;
    // Create responses are normally complete; if not, try a read of this exact ID.
    // Never repeat the create call to obtain missing financial lines.
    const complete = (i: ReturnType<typeof normalizeInvoice>) => i.invoiceId === qboInvoiceId && i.customerId === qboCustomerId && !!i.docNumber && i.total !== null && i.lines.some(l => l.type === "SalesItemLineDetail");
    if (!complete(invoice)) {
      if (invoice.customerId && invoice.customerId !== qboCustomerId) throw new RouteError(502, "QuickBooks returned a different invoice customer.");
      const lookup = await qboFetchWithAutoRefresh(`${url}/${encodeURIComponent(qboInvoiceId)}`).catch(() => null);
      if (lookup?.res.ok) {
        const fetched = normalizeInvoice(lookup.body?.Invoice || lookup.body);
        if (fetched.invoiceId !== qboInvoiceId || (fetched.customerId && fetched.customerId !== qboCustomerId)) throw new RouteError(502, "QuickBooks invoice identity could not be verified.");
        if (complete(fetched)) invoice = fetched;
      }
    }
    if (invoice.customerId !== qboCustomerId) throw new RouteError(502, "QuickBooks invoice customer could not be verified.");
    const snapshotCaptured = complete(invoice);
    const qboDocNumber = invoice.docNumber || nextDocNumber;
    const qboInvoiceUrl = `https://qbo.intuit.com/app/invoice?txnId=${encodeURIComponent(qboInvoiceId)}`;
    const invoiceRecordId = hash([realmId, qboInvoiceId]);
    const invoiceRef = store.collection("qboInvoiceRecords").doc(invoiceRecordId);
    const result = await store.runTransaction(async tx => {
      const live = (await tx.get(ref)).data();
      const liveLock = (await tx.get(lock)).data();
      const record = await tx.get(recordRef);
      const canonical = (await tx.get(invoiceRef)).data();
      const legacy = await tx.get(store.collection("serviceTickets").where("billing.qboInvoiceId", "==", qboInvoiceId));
      const customer = (await tx.get(customerRef)).data();
      if (!live || liveLock?.attemptId !== attemptId || live.status !== "completed" || live.billing?.status !== "creating_invoice" || live.customerId !== customerId || String(customer?.qboCustomerId ?? "").trim() !== qboCustomerId || record.exists) throw new RouteError(409, "Ticket changed after the invoice was created; link the existing invoice after review.");
      if (canonical && (canonical.realmId !== realmId || canonical.invoiceId !== qboInvoiceId || canonical.currentSnapshot?.customerId !== qboCustomerId || !["pending", "single_ticket"].includes(canonical.allocationStatus))) throw new RouteError(409, "Existing invoice record needs review.");
      if (legacy.docs.some(d => clean(d.data().customerId) !== customerId)) throw new RouteError(409, "Another ticket linked to this invoice has a different customer.");
      const stored = Array.isArray(canonical?.linkedTicketIds) ? canonical.linkedTicketIds.filter((id: unknown) => typeof id === "string") as string[] : [];
      const linkedTicketIds = Array.from(new Set([...stored, ...legacy.docs.map(d => d.id), serviceTicketId])).sort();
      const syncedAt = nowIso();
      if (snapshotCaptured || canonical) {
        tx.set(invoiceRef, {
          schemaVersion: 1, realmId, invoiceId: qboInvoiceId,
          originalSnapshot: canonical?.originalSnapshot ?? invoice,
          currentSnapshot: canonical?.currentSnapshot ?? invoice,
          firstLinkedAt: canonical?.firstLinkedAt ?? syncedAt,
          ...(!canonical?.originalSnapshot ? { firstSnapshotSource: "qbo_create" } : {}),
          lastSyncedAt: canonical?.lastSyncedAt ?? syncedAt,
          lastLinkedByUid: actor.uid,
          linkedTicketIds, allocationStatus: linkedTicketIds.length > 1 ? "pending" : "single_ticket",
        }, { merge: true });
      }
      tx.create(recordRef, {
        schemaVersion: 1, ticketId: serviceTicketId, customerId, method: "qbo_created", invoiceRecordId,
        noChargeReason: null, note: null, originalTicketId: null, attribution: null,
        actualRevenue: null, actualBilledLaborHours: null, actualBilledLaborRevenue: null, actualBilledMaterialRevenue: null, actualTax: null,
        expectedBillableHours: laborHours, expectedMaterialSell: finite(existingBilling.materialsAmount),
        expectedInputsSource: "qbo_create", expectedLaborRate: laborUnitPrice,
        createdAt: syncedAt, createdByUid: actor.uid, createdByName: actor.name, createdByRole: actor.role,
      });
      const captured = snapshotCaptured || !!canonical;
      const nextBilling = { ...live.billing, status: "invoiced", invoiceSource: "qbo", qboInvoiceId,
        qboDocNumber, qboInvoiceUrl, qboSyncedAt: captured ? syncedAt : null, qboInvoiceStatus: "created", invoiceError: null, updatedAt: syncedAt };
      tx.update(ref, { status: "invoiced", billing: nextBilling, firstInvoicedAt: live.firstInvoicedAt || syncedAt, closedAt: syncedAt,
        updatedAt: syncedAt, updatedByUid: actor.uid, updatedByName: actor.name, updatedByRole: actor.role });
      tx.create(ref.collection("activity").doc(), { type: "billing_marked_invoiced", title: "Ticket Marked Invoiced", description: "Invoice created in QuickBooks.", details: [`Invoice number: ${qboDocNumber}`],
        createdAt: syncedAt, createdByUid: actor.uid, createdByName: actor.name, createdByRole: actor.role });
      tx.delete(lock);
      return { updatedAt: syncedAt, updatedBilling: nextBilling, snapshotCaptured: captured };
    });
    await refreshTPSAfterBilling(store,actor,serviceTicketId);
    return NextResponse.json({ ok: true, message: "Invoice created in QBO.", serviceTicketId, qboInvoiceId, qboDocNumber, qboInvoiceUrl, updatedTicketStatus: "invoiced", ...result });
  } catch (err: unknown) {
    let message = err instanceof RouteError ? err.message : "Invoice creation failed. Check the server log and billing details.";
    let status = err instanceof RouteError ? err.status : 500;
    if (reserved && db && ticketRef && lockRef) {
      const store = db, ref = ticketRef, lock = lockRef;
      if (postMayHaveSucceeded) {
        status = 409;
        message = `QuickBooks may already have created invoice${nextDocNumber ? ` #${nextDocNumber}` : ""}. Do not create another invoice. Check QBO and link the existing invoice using Mark Invoiced Manually. If no invoice exists, an administrator must review the creation lock.`;
      }
      try {
        await store.runTransaction(async tx => {
          const currentLock = (await tx.get(lock)).data();
          const live = (await tx.get(ref)).data();
          if (currentLock?.attemptId !== attemptId) return;
          if (postMayHaveSucceeded) tx.update(lock, { state: "uncertain", invoiceId: knownInvoiceId, docNumber: nextDocNumber || null, reviewRequiredAt: nowIso() });
          else tx.delete(lock);
          // Never overwrite an already invoiced ticket or someone else's new state.
          if (live?.status === "completed" && live.billing?.status === "creating_invoice") {
            tx.update(ref, { "billing.status": "invoice_failed", "billing.invoiceSource": "qbo", "billing.invoiceError": message, "billing.updatedAt": nowIso(), updatedAt: nowIso() });
          }
        });
      } catch {
        console.error("[create-from-service-ticket] could not resolve invoice creation lock", attemptId);
        message = "Invoice status could not be saved. Do not retry invoice creation until QuickBooks and the ticket have been checked by an administrator.";
        status = 503;
      }
    }
    if (!(err instanceof RouteError)) console.error("[create-from-service-ticket] failed", err instanceof Error ? err.name : "Unknown error");
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
