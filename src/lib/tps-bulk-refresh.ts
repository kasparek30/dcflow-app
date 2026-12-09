/** Bulk refresh only changes a TPS snapshot, never the underlying records. */
// This identifier describes the approved policy, not the calculation engine.
// Change it only when a scoring policy change truly requires management approval.
export const TPS_POLICY_SCHEMA_VERSION = '6.4';
export function isCurrentTPSPolicySchema(saved: Record<string,any>|null|undefined, schema=TPS_POLICY_SCHEMA_VERSION):boolean {
 if(!saved)return false;
 return saved.policySchemaVersion===schema || (saved.policySchemaVersion===undefined && schema==='6.4' && saved.engineVersion==='6.4');
}
export type BulkRefreshStatus='updated'|'current'|'review'|'unsaved'|'excluded';
export type BulkRefreshCounts=Record<BulkRefreshStatus|'failed',number>;
export const emptyBulkRefreshCounts=():BulkRefreshCounts=>({updated:0,current:0,review:0,unsaved:0,excluded:0,failed:0});
export function addBulkRefreshCounts(a:BulkRefreshCounts,b:BulkRefreshCounts):BulkRefreshCounts {
 const out=emptyBulkRefreshCounts();
 for(const key of Object.keys(out) as (keyof BulkRefreshCounts)[]){
  if(!Number.isSafeInteger(b[key])||b[key]<0)throw new Error('Invalid refresh counts.');
  out[key]=a[key]+b[key];
 }
 return out;
}
type RefreshInput={closed:boolean;billed:boolean;noCharge:boolean;ticketId:string;customerId:string;prior?:Record<string,any>;revision:string;resultStatus:string;score:number|null};
export function decideSavedScoreRefresh(i:RefreshInput):BulkRefreshStatus {
 if(i.closed&&i.noCharge&&i.resultStatus==='excluded')return 'excluded';
 if(!i.closed||!i.billed)return 'review';
 if(!i.prior)return 'unsaved';
 // No migration if the existing snapshot does not belong to this ticket/customer.
 if(i.prior.ticketId!==i.ticketId||i.prior.customerId!==i.customerId||typeof i.prior.snapshotId!=='string'||!i.prior.snapshotId.trim())return 'review';
 if(i.resultStatus!=='scored'||typeof i.score!=='number'||!Number.isFinite(i.score)||i.score<0||i.score>100)return 'review';
 if(i.prior.sourceRevision===i.revision)return 'current';
 return 'updated';
}
