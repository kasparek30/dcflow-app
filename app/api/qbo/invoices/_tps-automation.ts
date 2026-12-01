import { autoSaveTPS } from './_tps-server';
import { clean, validId } from './_billing-shared';
type Actor={uid:string;role:string;name:string};
/** Post-commit only. Failure cannot roll back or misreport a successful invoice.
 * Bounded linked ticket lookup; report recalculates on demand if any save fails.
 * No QBO invoice creation, network refresh, or changes to public ticket fields. */
export async function refreshTPSAfterBilling(db:FirebaseFirestore.Firestore, actor:Actor, ticketId:string, related=true):Promise<void>{
  try {
    const ids=new Set<string>([ticketId]);
    if(related){
      const [ticket,record]=await Promise.all([db.collection('serviceTickets').doc(ticketId).get(),db.collection('ticketBillingRecords').doc(ticketId).get()]);
      const original=clean(record.data()?.originalTicketId);
      if(validId(original))ids.add(original);
      const invoiceId=clean(ticket.data()?.billing?.qboInvoiceId);
      if(validId(invoiceId)){
        const linked=await db.collection('serviceTickets').where('billing.qboInvoiceId','==',invoiceId).limit(21).get();
        if(linked.size<=20)for(const d of linked.docs)ids.add(d.id);
      }
    }
    // Bounded concurrency rather than running all related transactions at once.
    const list=[...ids];
    for(let i=0;i<list.length;i+=4)await Promise.all(list.slice(i,i+4).map(async id=>{
      try{await autoSaveTPS(db,actor,id);}catch(e){console.warn('[tps-auto] score not saved',id,(e as {code?:unknown}|null)?.code??'unknown');}
    }));
  }catch(e){console.warn('[tps-auto] related score refresh failed',ticketId,(e as {code?:unknown}|null)?.code??'unknown');}
}
