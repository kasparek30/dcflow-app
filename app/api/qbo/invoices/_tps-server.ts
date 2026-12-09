import { RouteError, clean, finite, hash, validId, normalizeInvoice } from './_billing-shared';
import { allocationFingerprint, allocationRows } from './_allocation-server';
import { calculateAllocation, type AllocationTotal } from '../../../../src/lib/tps-invoice-allocation';
import { calculateTPS, TPS_ENGINE_VERSION, type TPSInput, type TPSPolicy, type TPSCallback } from '../../../../src/lib/tps-score';
import { validPolicy, readTripHours, readNetCrewDuration, readFinancialTotals, resolveEstimate, resolveNoMaterials, needsLegacyPayroll, prepareTpsLaborRows, type LegacyPayroll } from '../../../../src/lib/tps-source-inputs';
import { parseEquipmentIds, reviewEquipment } from '../../../../src/lib/tps-equipment';
import { CALLBACK_DECISIONS } from '../../../../src/lib/tps-callbacks';
import { getQboCookieValues } from '../_lib';
import { decideSavedScoreRefresh, isCurrentTPSPolicySchema, TPS_POLICY_SCHEMA_VERSION } from '../../../../src/lib/tps-bulk-refresh';
type Actor = {uid:string; role:string; name:string};
const manage = (role:unknown) => role==='admin'||role==='manager';
const ver = (s:FirebaseFirestore.DocumentSnapshot) => s.updateTime ? `${s.updateTime.seconds}:${s.updateTime.nanoseconds}` : 'missing';
const revisions = (docs:FirebaseFirestore.DocumentSnapshot[]) => docs.map(d=>({path:d.ref.path,revision:ver(d)})).sort((a,b)=>a.path.localeCompare(b.path));
const emptyPolicy:TPSPolicy = {callbackPenalty:null,callbackReworkPenalty:null};
const actions = ['settings_view','save_settings','ticket_view','confirm_targets','save_material_cost','calculate_save','refresh_saved_score'];
const biller = (role:unknown) => manage(role)||role==='dispatcher'||role==='billing';
export async function handleTPS(db:FirebaseFirestore.Firestore, actor:Actor, body:any) {
  return evaluateTPS(db,actor,body,false);
}
// Internal calls only, after an authenticated billing/review transaction commits.
export async function autoSaveTPS(db:FirebaseFirestore.Firestore, actor:Actor, ticketId:string) {
  await evaluateTPS(db,actor,{action:'auto_save',ticketId},true);
}
// Only the secret-authenticated server-side scheduler calls this entry point.
// No client request can set the internal scheduled flag.
export async function refreshSavedTPSFromScheduler(db:FirebaseFirestore.Firestore,ticketId:string,policyVersion:string) {
 const response=await evaluateTPS(db,{uid:'system:tps-migration',role:'admin',name:'TPS scheduled migration'},{action:'refresh_saved_score',ticketId,policyVersion},false,true);
 return response.bulkStatus;
}
async function evaluateTPS(db:FirebaseFirestore.Firestore, actor:Actor, body:any, automatic:boolean, scheduled=false) {
  const allowed=automatic?biller:manage;
  if (!allowed(actor.role)) throw new RouteError(403,'TPS is restricted to administrators and managers.');
  const action=clean(body?.action);
  if (automatic ? action!=='auto_save' : !actions.includes(action)) throw new RouteError(400,'Invalid TPS action.');
  if(action==='save_material_cost'&&actor.role!=='admin') throw new RouteError(403,'Only administrators can enter material cost.');
  const settingsAction=action==='settings_view'||action==='save_settings';
  const ticketId=clean(body?.ticketId);
  if (!settingsAction&&!validId(ticketId)) throw new RouteError(400,'Select a valid ticket.');
  // Saved invoice records are keyed by QBO realm. Read connection only for ticket actions.
  const realmId=settingsAction?null:(await getQboCookieValues()).realmId;
  return db.runTransaction(async tx=>{
    if(scheduled&&action!=='refresh_saved_score')throw new RouteError(403,'Invalid scheduled action.');
    const u=scheduled?null:await tx.get(db.collection('users').doc(actor.uid));
    if (!scheduled&&(!u?.exists||(u.data()?.active??true)!==true||!allowed(u.data()?.role)||(action==='save_material_cost'&&u.data()?.role!=='admin'))) throw new RouteError(403,'Management access is no longer available.');
    const policyRef=db.collection('tpsSettings').doc('current');
    const policySnap=await tx.get(policyRef);
    const savedPolicy=policySnap.data();
    const equipmentItemIds=parseEquipmentIds(savedPolicy?.equipmentItemIds??[])??[];
    const approved=!!savedPolicy&&isCurrentTPSPolicySchema(savedPolicy)&&validPolicy(savedPolicy.policy)&&!!clean(savedPolicy.policyVersion);
    const policy:TPSPolicy=approved?{callbackPenalty:savedPolicy!.policy.callbackPenalty,callbackReworkPenalty:savedPolicy!.policy.callbackReworkPenalty}:emptyPolicy;
    const policyVersion=approved?clean(savedPolicy!.policyVersion):null;
    if (settingsAction) {
      if (action==='settings_view') return {ok:true,equipmentItemIds,policy:!approved&&savedPolicy&&validPolicy(savedPolicy.policy)?{callbackPenalty:savedPolicy.policy.callbackPenalty,callbackReworkPenalty:savedPolicy.policy.callbackReworkPenalty}:policy,approved,policyVersion,revision:ver(policySnap),approvedAt:approved?savedPolicy!.approvedAt:null,approvedByName:approved?savedPolicy!.approvedByName:null,engineVersion:TPS_ENGINE_VERSION};
      if (body.revision!==ver(policySnap)) throw new RouteError(409,'Settings changed. Reload before saving.');
      const next:TPSPolicy={callbackPenalty:finite(body.callbackPenalty),callbackReworkPenalty:finite(body.callbackReworkPenalty)};
      const nextEquipment=body.equipmentItemIds===undefined?equipmentItemIds:parseEquipmentIds(body.equipmentItemIds);
      if(nextEquipment===null) throw new RouteError(400,'Enter unique numeric equipment item IDs; labor (7) and materials (6) are reserved.');
      const note=clean(body.note);
      if (!validPolicy(next)||body.approve!==true||!note||note.length>2000) throw new RouteError(400,'Approve both callback weights (0–20 points each) and enter an approval note.');
      const now=new Date().toISOString(), audit=policyRef.collection('history').doc();
      const data={schemaVersion:1,engineVersion:TPS_ENGINE_VERSION,policySchemaVersion:TPS_POLICY_SCHEMA_VERSION,policy:next,equipmentItemIds:nextEquipment,policyVersion:audit.id,approvedAt:now,approvedByUid:actor.uid,approvedByName:actor.name,approvalNote:note};
      tx.set(policyRef,data);tx.create(audit,data);return {ok:true,policyVersion:audit.id};
    }
    if(automatic&&!approved) return {ok:true,skipped:true};
    const bulk=action==='refresh_saved_score';
    if(bulk&&(!approved||!policyVersion||body.policyVersion!==policyVersion)) throw new RouteError(409,'Scoring policy changed or is not approved. Start a new report.');
    const ticketRef=db.collection('serviceTickets').doc(ticketId), recordRef=db.collection('ticketBillingRecords').doc(ticketId);
    const targetRef=db.collection('tpsTicketTargets').doc(ticketId), scoreRef=db.collection('tpsScores').doc(ticketId);
    const costRef=db.collection('tpsMaterialCosts').doc(ticketId);
    const [ticketSnap,recordSnap,targetSnap,scoreSnap,tripSnap,costSnap]=await Promise.all([tx.get(ticketRef),tx.get(recordRef),tx.get(targetRef),tx.get(scoreRef),tx.get(db.collection('trips').where('link.serviceTicketId','==',ticketId).limit(101)),tx.get(costRef)]);
    const t=ticketSnap.data(), r=recordSnap.data(), target=targetSnap.data();
    if (!t) throw new RouteError(404,'Service ticket not found.');
    if (tripSnap.size>100) throw new RouteError(409,'More than 100 linked trips; administrative review required.');
    const tripDocs=tripSnap.docs;
    const sources:FirebaseFirestore.DocumentSnapshot[]=[ticketSnap,recordSnap,targetSnap,policySnap,costSnap,...tripDocs];
    const tripData=tripDocs.map(d=>({...d.data(),id:d.id}));
    const legacyPayroll:LegacyPayroll={ticketId,byTrip:Object.create(null)};
    // Read matching historical entries only. Never write payroll or backfill trips.
    // Limit per trip; oversized results remain unverified. Include every fetched
    // entry revision in the assessment fingerprint so changes invalidate snapshots.
    for(const tr of tripData.filter(needsLegacyPayroll)){
      const entries=await tx.get(db.collection('timeEntries').where('tripId','==',tr.id).limit(25));
      sources.push(...entries.docs);
      if(entries.size<25)legacyPayroll.byTrip[tr.id]=entries.docs.map(d=>d.data());
    }
    const hours=readTripHours(tripData,legacyPayroll);
    const actualCrewDurationHours=readNetCrewDuration(tripData);
    const warnings=[...hours.warnings];
    const customerId=clean(t.customerId);
    const closed=t.active!==false&&t.status==='invoiced'&&t.billing?.status==='invoiced'&&validId(customerId);
    const recordMatches=!!r&&r.ticketId===ticketId&&r.customerId===customerId;
    const noCharge=closed&&recordMatches&&r!.method==='no_charge'&&r!.invoiceRecordId===null&&r!.actualRevenue===0&&t.manualCloseout?.method==='no_charge'&&t.manualCloseout?.reason===r!.noChargeReason;
    const billed=closed&&recordMatches&&['qbo_created','existing_qbo_invoice'].includes(r!.method)&&t.manualCloseout?.method!=='no_charge';
    const expectedMinutes=finite(t.estimatedDurationMinutes);
    const expectedSell=recordMatches?finite(r!.expectedMaterialSell):null;
    const tripRevision=hash(revisions(tripDocs));
    const targetFingerprint=hash([ticketId,expectedMinutes,expectedSell,ver(recordSnap),tripRevision]);
    const targetValid=target?.fingerprint===targetFingerprint;
    const estimateConfirmed=resolveEstimate(expectedMinutes,targetValid&&typeof target?.estimateConfirmed==='boolean'?target.estimateConfirmed:null);
    let billingStatus:TPSInput['billingStatus']='missing';
    let totals:AllocationTotal|null=null;
    let laborHoursVerified=false;
    let laborDetails:Pick<TPSInput,'grossBilledLaborHours'|'laborCreditAmount'|'laborReferenceRate'>={grossBilledLaborHours:null,laborCreditAmount:null,laborReferenceRate:null};
    let invoiceSyncedAt:string|null=null;
    const invoiceId=clean(t.billing?.qboInvoiceId);
    if (billed&&realmId&&validId(invoiceId)&&r!.invoiceRecordId===hash([realmId,invoiceId])) {
      const invoiceSnap=await tx.get(db.collection('qboInvoiceRecords').doc(r!.invoiceRecordId));
      const customerSnap=await tx.get(db.collection('customers').doc(customerId));
      const linked=await tx.get(db.collection('serviceTickets').where('billing.qboInvoiceId','==',invoiceId).limit(21));
      sources.push(invoiceSnap,customerSnap,...linked.docs);
      const canonical=invoiceSnap.data(), invoice=canonical?.currentSnapshot as ReturnType<typeof normalizeInvoice>|undefined;
      const ids=linked.docs.map(d=>d.id).sort();
      const identity=!!canonical&&!!invoice&&canonical.realmId===realmId&&canonical.invoiceId===invoiceId&&invoice.invoiceId===invoiceId&&!!invoice.customerId&&String(customerSnap.data()?.qboCustomerId??'').trim()===invoice.customerId;
      if (identity) {
        invoiceSyncedAt=clean(canonical!.lastSyncedAt)||null;
        const savedIds=Array.isArray(canonical!.linkedTicketIds)?[...canonical!.linkedTicketIds].sort():[];
        const linksOK=ids.length<=20&&ids.includes(ticketId)&&JSON.stringify(ids)===JSON.stringify(savedIds)&&linked.docs.every(d=>{const v=d.data();return v.customerId===customerId&&v.active!==false&&v.status==='invoiced'&&v.billing?.status==='invoiced'&&v.manualCloseout?.method!=='no_charge';});
        if (!linksOK) billingStatus='allocation_pending';
        else if (!Array.isArray(invoice!.lines)) billingStatus='classification_pending';
        else if (reviewEquipment(invoice!,equipmentItemIds).pending) {
          billingStatus='classification_pending';
          for(const line of reviewEquipment(invoice!,equipmentItemIds).unknown) warnings.push(`Unrecognized QBO item: ${line.itemName||'Unnamed item'} (ID: ${line.itemId||'missing'}). Review in TPS Settings.`);
        }
        else {
          try {
            const originalRows=allocationRows(invoice!); // validates invoice amounts and reconciliation
            const normalized=prepareTpsLaborRows(originalRows);
            const rows=normalized.rows;
            // Separate original positive hours and signed labor credits, using the
            // exact same saved allocation shares. These are informational only.
            const infoRows=originalRows.map(row=>({...row,
              laborMicros:row.kind==='labor'&&row.cents>0?Math.max(0,row.laborMicros):0,
              cents:row.kind==='labor'?Math.min(0,row.cents):0}));
            const assignLaborDetails=(info:AllocationTotal|null)=>{
              if(!info)return;
              laborHoursVerified=normalized.hoursVerified;
              laborDetails={grossBilledLaborHours:originalRows.some(r=>r.kind==='labor'&&r.cents>0&&r.laborMicros<=0)?null:info.laborMicros/1e6,laborCreditAmount:Math.abs(info.laborCents/100),laborReferenceRate:normalized.referenceRate};
              if(!laborHoursVerified)warnings.push('Labor credit or quantity cannot be reconciled to a verified invoice labor rate. Review labor lines; revenue and materials remain available.');
            };
            if (ids.length===1&&canonical!.allocationStatus==='single_ticket') {
              // Reuse exact signed line amounts; never read duplicated per-ticket revenue.
              const temp='__tps_unused__';
              const shares=Object.fromEntries(rows.map(row=>[row.id,[10000,0]]));
              totals=calculateAllocation(rows,[ticketId,temp],shares)[0];
              assignLaborDetails(calculateAllocation(infoRows,[ticketId,temp],shares)[0]);
              billingStatus='verified';
            } else if(ids.length>1&&canonical!.allocationStatus==='allocated'&&canonical!.allocation?.fingerprint===allocationFingerprint(invoice,ids)&&JSON.stringify(canonical!.allocation?.ticketIds)===JSON.stringify(ids)) {
              // Recalculate from saved shares, not an unchecked cached total.
              totals=calculateAllocation(rows,ids,canonical!.allocation.shares).find(x=>x.ticketId===ticketId)??null;
              if(totals)assignLaborDetails(calculateAllocation(infoRows,ids,canonical!.allocation.shares).find(x=>x.ticketId===ticketId)??null);
              billingStatus=totals?'verified':'allocation_pending';
            } else billingStatus='allocation_pending';
          } catch { billingStatus='classification_pending'; totals=null; warnings.push('Saved invoice or allocation cannot be reconciled. Review billing data.'); }
        }
      }
    }
    let callbacks:TPSCallback[]|null=[];
    let remainingCallbackTrips=200;
    const cbRecords=await tx.get(db.collection('ticketBillingRecords').where('originalTicketId','==',ticketId).limit(51));
    sources.push(...cbRecords.docs);
    if (cbRecords.size>50) {callbacks=null;warnings.push('More than 50 linked callbacks; review required.');}
    else for (const cbRecord of cbRecords.docs) {
      const cr=cbRecord.data(), id=cbRecord.id;
      const [cbSnap,reviewSnap]=await Promise.all([tx.get(db.collection('serviceTickets').doc(id)),tx.get(db.collection('callbackReviews').doc(id))]);
      sources.push(cbSnap,reviewSnap);
      const cb=cbSnap.data(), review=reviewSnap.data();
      if (id===ticketId||cr.ticketId!==id||cr.method!=='no_charge'||cr.invoiceRecordId!==null||cr.actualRevenue!==0||cr.noChargeReason!=='callback'||cr.customerId!==customerId||!cb||cb.active===false||cb.customerId!==customerId||cb.status!=='invoiced'||cb.billing?.status!=='invoiced'||cb.manualCloseout?.method!=='no_charge'||cb.manualCloseout?.reason!=='callback'||cb.manualCloseout?.originalTicketId!==ticketId|| (review&&(review.originalTicketId!==ticketId||review.callbackTicketId!==id||review.customerId!==customerId||!Object.prototype.hasOwnProperty.call(CALLBACK_DECISIONS,review.decision)))) {callbacks=null;warnings.push('A callback link or review is inconsistent.');}
      else if(callbacks) {
        const decision=review?.decision??'unsure';
        let crewDurationHours:number|null=null;
        if(decision==='original_work') {
          // Bound reads per assessment; never use a partial duration to award points.
          const limit=Math.min(100,remainingCallbackTrips);
          if(limit>0){
            const cbTrips=await tx.get(db.collection('trips').where('link.serviceTicketId','==',id).limit(limit+1));
            sources.push(...cbTrips.docs);
            remainingCallbackTrips=Math.max(0,remainingCallbackTrips-cbTrips.size);
            if(cbTrips.size<=limit) crewDurationHours=readNetCrewDuration(cbTrips.docs.map(d=>d.data()));
          }
          if(crewDurationHours===null)warnings.push(`Callback ${id}: complete net timer duration is unavailable or exceeds the assessment read limit.`);
        }
        callbacks.push({id,decision,crewDurationHours});
      }
    }
    if (callbacks) callbacks.sort((a,b)=>a.id.localeCompare(b.id));
    const financial=readFinancialTotals(totals);
    if(!laborHoursVerified)financial.netBilledLaborHours=null;
    const noMaterialsConfirmed=resolveNoMaterials(hours.noMaterialsEvidence,expectedSell,financial.billedMaterialRevenue,billingStatus==='verified',targetValid&&typeof target?.noMaterialsConfirmed==='boolean'?target.noMaterialsConfirmed:null);
    const savedCost=costSnap.data();
    const costValid=savedCost?.ticketId===ticketId&&savedCost?.customerId===customerId&&Number.isSafeInteger(savedCost?.costCents)&&savedCost!.costCents>=0;
    const companyMaterialCost=costValid?savedCost!.costCents/100:null;
    const input:TPSInput={eligibility:noCharge?'no_charge':billed?'billable':closed?'unknown':'not_ready',expectedHours:expectedMinutes!==null&&expectedMinutes>0?expectedMinutes/60:null,estimateConfirmed,actualPrimaryHours:hours.actualPrimaryHours,actualCrewHours:hours.actualCrewHours,actualCrewDurationHours,billingStatus,...financial,...laborDetails,legacyRecoveredTrips:hours.legacyRecoveredTrips,equipmentRevenue:billingStatus==='verified'&&totals?totals.otherCents/100:null,companyMaterialCost,expectedMaterialSell:noMaterialsConfirmed?0:expectedSell,noMaterialsConfirmed,callbacks};
    const result=calculateTPS(input,policy);
    // Require explicit policy approval even when no attributable callbacks exist.
    if (!approved&&result.status==='scored') {result.status='provisional';result.score=null;result.blockers.push('Management must approve scoring settings.');}
    if (!approved&&result.status!=='excluded') warnings.push('Management scoring policy is not approved.');
    const sourceRevisions=revisions(sources);
    const revision=hash([TPS_ENGINE_VERSION,sourceRevisions,realmId,input,policyVersion]);
    let prior=scoreSnap.data();
    if(action==='save_material_cost') {
      if(body.revision!==revision) throw new RouteError(409,'Scoring inputs changed. Reload before saving material cost.');
      if(!billed) throw new RouteError(409,'Only verified billable closed tickets can receive a material cost.');
      const cents=body.costCents;
      if(!Number.isSafeInteger(cents)||cents<0||cents>10000000000) throw new RouteError(400,'Enter a valid nonnegative material cost with at most two decimal places.');
      if(cents===0&&body.confirmZero!==true) throw new RouteError(400,'Explicitly confirm zero company cost.');
      const data={schemaVersion:1,ticketId,customerId,costCents:cents,source:'manual_admin',updatedAt:new Date().toISOString(),updatedByUid:actor.uid,updatedByName:actor.name};
      tx.set(costRef,data);tx.create(costRef.collection('history').doc(),data);return {ok:true};
    }
    if (action==='confirm_targets') {
      if (body.revision!==revision) throw new RouteError(409,'Ticket or source data changed. Reload before confirming.');
      if(!billed) throw new RouteError(409,'Only verified billable ticket records can receive scoring targets.');
      const note=clean(body.note);
      if(typeof body.estimateConfirmed!=='boolean'||typeof body.noMaterialsConfirmed!=='boolean'||!note||note.length>2000) throw new RouteError(400,'Confirm targets and enter a review note.');
      if(body.estimateConfirmed&&!(expectedMinutes!==null&&expectedMinutes>0)) throw new RouteError(409,'No positive recorded estimate is available.');
      if(body.noMaterialsConfirmed&&(!hours.noMaterialsEvidence||(expectedSell!==null&&expectedSell!==0)||financial.billedMaterialRevenue!==0)) throw new RouteError(409,'No-materials confirmation conflicts with trip or invoice records.');
      const data={schemaVersion:1,ticketId,fingerprint:targetFingerprint,estimateConfirmed:body.estimateConfirmed,noMaterialsConfirmed:body.noMaterialsConfirmed,expectedMinutes,expectedSell,note,confirmedAt:new Date().toISOString(),confirmedByUid:actor.uid,confirmedByName:actor.name};
      tx.set(targetRef,data);tx.create(targetRef.collection('history').doc(),data);return {ok:true};
    }
    // Management report/dashboard loads can update a previously saved score
    // atomically with its evaluation. Never save a new or incomplete score.
    // This is deliberately opt-in from the management reports endpoint.
    if(action==='ticket_view'&&body.autoRefreshSaved===true&&approved){
      if(body.policyVersion!==policyVersion)throw new RouteError(409,'Scoring policy changed. Start a new report.');
      const decision=decideSavedScoreRefresh({closed,billed,noCharge,ticketId,customerId,prior,revision,resultStatus:result.status,score:result.score});
      if(decision==='updated'){
        const history=scoreRef.collection('history').doc();
        const data={schemaVersion:1,ticketId,customerId,engineVersion:TPS_ENGINE_VERSION,sourceRevision:revision,sourceRevisions,policyVersion,policy,input,result,warnings,invoiceSyncedAt,calculatedAt:new Date().toISOString(),calculatedByUid:actor.uid,calculatedByName:actor.name,calculationSource:'automatic_report_refresh',snapshotId:history.id};
        tx.set(scoreRef,data);tx.create(history,data);prior=data;
      }
    }
    if(bulk) {
      // Only previously saved, fully evaluable billable tickets are migrated.
      // Never overwrite a historical score with a provisional assessment.
      const bulkStatus=decideSavedScoreRefresh({closed,billed,noCharge,ticketId,customerId,prior,revision,resultStatus:result.status,score:result.score});
      if(bulkStatus!=='updated') return {ok:true,bulkStatus};
    }
    if(action==='calculate_save'||automatic||bulk) {
      if(automatic&&(!approved||!closed||(!billed&&!noCharge))) return {ok:true,skipped:true};
      if(!automatic&&!bulk&&body.revision!==revision) throw new RouteError(409,'Scoring inputs changed. Reload before saving.');
      if(!approved) throw new RouteError(409,'Approve TPS settings before saving scores.');
      if(!closed||(!billed&&!noCharge)) throw new RouteError(409,'Only verified closed billing records can be scored.');
      if(prior?.sourceRevision===revision) return {ok:true,unchanged:true,snapshotId:prior.snapshotId};
      const history=scoreRef.collection('history').doc();
      const data={schemaVersion:1,ticketId,customerId,engineVersion:TPS_ENGINE_VERSION,sourceRevision:revision,sourceRevisions,policyVersion,policy,input,result,warnings,invoiceSyncedAt,calculatedAt:new Date().toISOString(),calculatedByUid:actor.uid,calculatedByName:actor.name,calculationSource:scheduled?'scheduled_migration':bulk?'bulk_refresh':automatic?'billing_event':'manual',snapshotId:history.id};
      tx.set(scoreRef,data);tx.create(history,data);return bulk?{ok:true,bulkStatus:'updated' as const,snapshotId:history.id}:{ok:true,snapshotId:history.id};
    }
    // Report metadata is derived from the same transaction as the score, not current scheduling assignments.
    const leadNames=new Map<string,string>();let missingLead=false;
    for(const d of tripDocs){const tr=d.data();if(tr.active===false||!['complete','completed'].includes(tr.status))continue;const c=tr.crewConfirmed||tr.crew||{};const uid=clean(c.primaryTechUid);if(uid)leadNames.set(uid,clean(c.primaryTechName)||uid);else missingLead=true;}
    const reportMeta={active:t.active!==false,status:clean(t.status),firstInvoicedAt:clean(t.firstInvoicedAt),issue:clean(t.issueSummary),primaryLeads:(missingLead?[]:[...leadNames]).map(([uid,name])=>({uid,name}))};
    return {ok:true,view:{ticketId,ticketCode:clean(t.ticketCode)||ticketId,reportMeta,revision,input,result,canEditMaterialCost:actor.role==='admin'&&u?.data()?.role==='admin'&&billed,materialCostRecord:costValid?{updatedAt:savedCost!.updatedAt,updatedByName:savedCost!.updatedByName}:null,warnings,policy,policyVersion,policyApproved:approved,expectedMinutes,expectedSell,noMaterialsEvidence:hours.noMaterialsEvidence,invoiceSyncedAt,targetConfirmation:targetValid?target:null,previousSnapshot:prior?{snapshotId:prior.snapshotId,calculatedAt:prior.calculatedAt,status:prior.result?.status??null,score:prior.result?.score??null,stale:prior.sourceRevision!==revision}:null}};
  });
}
