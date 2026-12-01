import { RouteError, clean, hash, validId } from "./_billing-shared";
import { CALLBACK_DECISIONS, summarizeCallbackTrips, type CallbackCase, type CallbackDecision, type CallbackView } from "../../../../src/lib/tps-callbacks";
type Actor = { uid: string; role: string; name: string };
const ver = (s: FirebaseFirestore.DocumentSnapshot) => s.updateTime ? `${s.updateTime.seconds}:${s.updateTime.nanoseconds}` : "missing";
const management = (role: unknown) => role === "admin" || role === "manager";
function validateOriginal(t: FirebaseFirestore.DocumentData | undefined) {
  if (!t || t.active === false || !["completed", "invoiced"].includes(t.status) || t.manualCloseout?.reason === "callback" || !validId(clean(t.customerId))) throw new RouteError(409,"Original ticket is not an eligible completed service ticket.");
}
function validateCallback(t: FirebaseFirestore.DocumentData | undefined, r: FirebaseFirestore.DocumentData | undefined, originalId: string, customerId: string) {
  if (!t || !r || t.active === false || t.status !== "invoiced" || t.billing?.status !== "invoiced" || t.customerId !== customerId || r.customerId !== customerId || t.manualCloseout?.method !== "no_charge" || t.manualCloseout?.reason !== "callback" || t.manualCloseout?.originalTicketId !== originalId || r.method !== "no_charge" || r.noChargeReason !== "callback" || r.originalTicketId !== originalId) throw new RouteError(409,"A callback link is inconsistent. Review the original billing record before proceeding.");
}
function decisionOf(x: unknown): x is CallbackDecision { return typeof x === "string" && Object.prototype.hasOwnProperty.call(CALLBACK_DECISIONS,x); }
export async function manageCallbacks(db: FirebaseFirestore.Firestore, ticketId: string, actor: Actor, body: any) {
  if (!management(actor.role)) throw new RouteError(403,"Only administrators and managers can review callbacks.");
  return db.runTransaction(async tx => {
    const user = (await tx.get(db.collection("users").doc(actor.uid))).data();
    if (!user || (user.active ?? true) !== true || !management(user.role)) throw new RouteError(403,"Management access is no longer available.");
    const anchor = await tx.get(db.collection("serviceTickets").doc(ticketId));
    const t = anchor.data();
    if (!t) throw new RouteError(404,"Ticket not found.");
    const isCallback = t.manualCloseout?.reason === "callback";
    const originalId = isCallback ? clean(t.manualCloseout.originalTicketId) : ticketId;
    if (!validId(originalId) || (isCallback && originalId === ticketId)) throw new RouteError(409,"The original callback link is missing or invalid.");
    const originalSnap = isCallback ? await tx.get(db.collection("serviceTickets").doc(originalId)) : anchor;
    const original = originalSnap.data();
    validateOriginal(original);
    const customerId = clean(original?.customerId);
    const saving = body.action === "save_callback_review";
    const callbackId = clean(body.callbackId);
    if (saving && (!validId(callbackId) || callbackId === originalId || (isCallback && callbackId !== ticketId) || !decisionOf(body.decision))) throw new RouteError(400,"Select a valid callback and review decision.");
    const note = clean(body.reviewNote);
    if (saving && (!note || note.length > 2000)) throw new RouteError(400,"Enter a review note (1–2,000 characters).");
    const records = saving ? [await tx.get(db.collection("ticketBillingRecords").doc(callbackId))] : isCallback ? [await tx.get(db.collection("ticketBillingRecords").doc(ticketId))] : (await tx.get(db.collection("ticketBillingRecords").where("originalTicketId", "==", originalId).limit(51))).docs;
    if (records.length > 50) throw new RouteError(409,"More than 50 linked callback records; use administrative review rather than a partial result.");
    const cases: CallbackCase[] = [];
    for (const record of records) {
      const r = record.data();
      const id = record.id;
      if (id === originalId) throw new RouteError(409,"A callback record points to itself.");
      const cb = id === ticketId ? anchor : await tx.get(db.collection("serviceTickets").doc(id));
      const current = cb.data();
      validateCallback(current,r,originalId,customerId);
      const reviewRef = db.collection("callbackReviews").doc(id);
      const reviewSnap = await tx.get(reviewRef);
      const review = reviewSnap.data();
      if (review && (review.originalTicketId !== originalId || review.callbackTicketId !== id || !decisionOf(review.decision))) throw new RouteError(409,"Stored review is inconsistent with the billing link.");
      const tripSnap = await tx.get(db.collection("trips").where("link.serviceTicketId","==",id).limit(101));
      if (tripSnap.size > 100) throw new RouteError(409,"More than 100 callback trips; administrative review required.");
      const cost = summarizeCallbackTrips(tripSnap.docs.map(d => d.data()));
      const revision = hash([id,ver(originalSnap),ver(cb),ver(record),ver(reviewSnap),tripSnap.docs.map(d => [d.id,ver(d)]).sort((a,b)=>a[0].localeCompare(b[0]))]);
      if (saving) {
        if (body.revision !== revision) throw new RouteError(409,"Callback, trip data or review changed. Reload before saving.");
        const now = new Date().toISOString();
        const update = { schemaVersion: 1, originalTicketId: originalId, callbackTicketId: id, customerId, decision: body.decision as CallbackDecision, reviewNote: note, reviewedAt: now, reviewedByUid: actor.uid, reviewedByName: actor.name, reviewedByRole: actor.role };
        tx.set(reviewRef,update);
        tx.create(reviewRef.collection("history").doc(), { ...update, previousDecision: review?.decision ?? null, previousReviewNote: review?.reviewNote ?? null, reviewedCosts: cost });
        return { ok: true };
      }
      cases.push({ ticketId: id, code: String(current?.ticketCode || id), issue: String(current?.issueSummary || "Service ticket"), initialAttribution: clean(r?.attribution) || "unsure", note: clean(r?.note), decision: review?.decision ?? "unsure", reviewNote: clean(review?.reviewNote), reviewedAt: review?.reviewedAt ?? null, reviewedByName: review?.reviewedByName ?? null, revision, cost });
    }
    const view: CallbackView = { originalTicketId: originalId, originalCode: String(original?.ticketCode || originalId), cases: cases.sort((a,b)=>a.code.localeCompare(b.code)) };
    return { ok: true, view };
  });
}
