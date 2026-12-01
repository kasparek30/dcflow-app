// app/api/qbo/invoices/_billing-shared.ts
// Shared server-side invoice normalization and billing authorization.
import { getApps } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { createHash } from "node:crypto";

const BILLING_ROLES = new Set(["admin", "manager", "dispatcher", "billing"]);
const LABOR_ITEM_ID = "7";
const MATERIAL_ITEM_ID = "6";
export class RouteError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export const clean = (x: unknown) => typeof x === "string" ? x.trim() : "";
export const finite = (x: unknown): number | null => typeof x === "number" && Number.isFinite(x) ? x : null;
const cents = (x: number) => Math.round(x * 100) / 100;
export const hash = (x: unknown) => createHash("sha256").update(JSON.stringify(x)).digest("hex");
export const validId = (x: string) => !!x && x.length <= 500 && !x.includes("/") && x !== "." && x !== "..";
export async function requireBillingUser(req: Request, db: FirebaseFirestore.Firestore) {
  const match = req.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i);
  if (!match) throw new RouteError(401, "Sign in again before using billing.");
  let uid: string;
  try {
    uid = (await getAuth(getApps()[0]).verifyIdToken(match[1], true)).uid;
  } catch (err: unknown) {
    const code = typeof (err as { code?: unknown } | null)?.code === "string"
      ? (err as { code: string }).code : "unknown";
    // Never log the bearer token, credentials, or raw authentication response.
    console.error("[service-ticket-billing] Firebase authentication failed:", code);
    if (code === "auth/id-token-expired" || code === "auth/id-token-revoked" || code === "auth/user-not-found") {
      throw new RouteError(401, `Firebase session expired or revoked. Sign out and sign back in. (${code})`);
    }
    if (code === "auth/user-disabled") {
      throw new RouteError(403, "This Firebase account is disabled.");
    }
    if (code === "auth/argument-error" || code === "auth/invalid-id-token") {
      throw new RouteError(401, `Firebase rejected the ID token. Sign in again; if this persists, check that the browser and Firebase Admin use the same project. (${code})`);
    }
    throw new RouteError(503, `Firebase Admin could not verify your session. Check the development server's Firebase credentials and Auth permissions. (${code})`);
  }
  const snap = await db.collection("users").doc(uid).get();
  const user = snap.data();
  if (!user || (user.active ?? true) !== true || !BILLING_ROLES.has(user.role)) {
    throw new RouteError(403, "You do not have billing access.");
  }
  return { uid, role: String(user.role), name: clean(user.displayName) || uid };
}

export function normalizeInvoice(invoice: any) {
  const lines: Array<{ id: string | null; type: string; itemId: string | null; itemName: string | null; description: string | null; amount: number | null; quantity: number | null; unitPrice: number | null }> = [];
  let grouped = false;
  function collect(entries: any[]) {
    for (const line of entries) {
      const type = String(line?.DetailType || "Unknown");
      if (type === "GroupLineDetail") {
        grouped = true;
        const children = line?.GroupLineDetail?.Line;
        if (Array.isArray(children)) collect(children);
        continue;
      }
      const detail = line?.SalesItemLineDetail || {};
      lines.push({ id: clean(line?.Id) || null, type, itemId: String(detail?.ItemRef?.value ?? "") || null,
        itemName: clean(detail?.ItemRef?.name) || null, description: clean(line?.Description) || null,
        amount: finite(line?.Amount), quantity: finite(detail?.Qty), unitPrice: finite(detail?.UnitPrice) });
    }
  }
  collect(Array.isArray(invoice?.Line) ? invoice.Line : []);
  const sales = lines.filter(l => l.type === "SalesItemLineDetail");
  const labor = sales.filter(l => l.itemId === LABOR_ITEM_ID);
  const materials = sales.filter(l => l.itemId === MATERIAL_ITEM_ID);
  const other = sales.filter(l => l.itemId !== LABOR_ITEM_ID && l.itemId !== MATERIAL_ITEM_ID);
  const sum = (ls: typeof lines) => ls.some(l => l.amount === null) ? null : cents(ls.reduce((s,l) => s + (l.amount ?? 0), 0));
  const total = finite(invoice?.TotalAmt);
  const tax = finite(invoice?.TxnTaxDetail?.TotalTax);
  return {
    invoiceId: String(invoice?.Id ?? ""), docNumber: String(invoice?.DocNumber ?? ""),
    customerId: String(invoice?.CustomerRef?.value ?? ""), customerName: clean(invoice?.CustomerRef?.name) || null,
    date: clean(invoice?.TxnDate) || null, currency: clean(invoice?.CurrencyRef?.value) || null,
    syncToken: String(invoice?.SyncToken ?? ""), lastUpdatedAt: clean(invoice?.MetaData?.LastUpdatedTime) || null,
    laborHours: labor.some(l => l.quantity === null) ? null : labor.reduce((s,l) => s + (l.quantity ?? 0), 0),
    grossLaborHours: labor.some(l => l.quantity === null) ? null : labor.reduce((s,l) => s + Math.max(0, l.quantity ?? 0), 0),
    laborCreditHours: labor.some(l => l.quantity === null) ? null : labor.reduce((s,l) => s + Math.min(0, l.quantity ?? 0), 0),
    laborRevenue: sum(labor),
    grossLaborRevenue: sum(labor) === null ? null : sum(labor.filter(l => (l.amount ?? 0) >= 0)),
    laborCreditRevenue: sum(labor) === null ? null : sum(labor.filter(l => (l.amount ?? 0) < 0)),
    materialRevenue: sum(materials), otherRevenue: sum(other),
    discountAmount: sum(lines.filter(l => l.type === "DiscountLineDetail")),
    tax, total, revenueExcludingTax: total !== null && tax !== null ? cents(total - tax) : null,
    hasUnmappedSalesItems: other.length > 0, hasGroupedLines: grouped,
    needsClassificationReview: grouped || other.length > 0 || lines.some(l => !["SalesItemLineDetail", "DescriptionOnly", "SubTotalLineDetail", "DiscountLineDetail"].includes(l.type)),
    lines,
  };
}

