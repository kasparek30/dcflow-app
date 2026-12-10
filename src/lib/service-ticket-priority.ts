import type { ServiceTicketPriority } from "../types/service-ticket";
export const PRIORITIES = [
  {value:"p1", label:"P1 · Emergency", description:"Immediate attention", color:"#f87171"},
  {value:"p2", label:"P2 · High", description:"Same / next business day if possible", color:"#fb923c"},
  {value:"p3", label:"P3 · Standard", description:"Normal scheduling", color:"#facc15"},
  {value:"p4", label:"P4 · Flexible", description:"Routine / maintenance", color:"#94a3b8"},
] as const;
export function normalizePriority(value: unknown): ServiceTicketPriority | null {
  return PRIORITIES.find(p => p.value === value)?.value ?? null;
}
export function priorityInfo(value: unknown) {
  return PRIORITIES.find(p => p.value === value) || {value:null, label:"Unclassified", description:"Needs triage", color:"#a78bfa"};
}
export function priorityRank(value: unknown) { const i=PRIORITIES.findIndex(p=>p.value===value); return i<0?1.5:i; }
export function dispatchRole(role: unknown) { return ["admin","manager","dispatcher"].includes(String(role)); }
export function operationalTicket(ticket: {status?:string;active?:boolean}) { return ticket.active !== false && ["new","scheduled","in_progress","follow_up"].includes(String(ticket.status)); }
export function needsCustomerUpdate(ticket:{status?:string;active?:boolean;nextCustomerUpdateAt?:string|null}, now:number) {
  const time=Date.parse(ticket.nextCustomerUpdateAt||""); return operationalTicket(ticket)&&Number.isFinite(time)&&time<=now;
}
// Weekday 8 AM–5 PM, browser local time (office computers use Central Time).
// No holiday adjustment in this release; flags are internal review targets, not ETAs.
function businessHoursBetween(start:Date,end:number) {
  if(end<=start.getTime())return 0;
  // All thresholds are <=45 hours; a span of 14 days necessarily exceeds them.
  if(end-start.getTime()>14*86400000)return 90;
  const day=new Date(start.getTime());day.setHours(0,0,0,0);let ms=0;
  while(day.getTime()<=end){
    if(day.getDay()!==0&&day.getDay()!==6){const open=new Date(day);open.setHours(8);const close=new Date(day);close.setHours(17);ms+=Math.max(0,Math.min(end,close.getTime())-Math.max(start.getTime(),open.getTime()));}
    day.setDate(day.getDate()+1);
  }
  return ms/3600000;
}
export function needsAgingReview(ticket:{status?:string;active?:boolean;priority?:unknown}, opened:Date|null, now:number) {
  if(!opened||!operationalTicket(ticket)||ticket.status==="in_progress")return false;
  const priority=normalizePriority(ticket.priority);
  if(!priority)return false;
  if(priority==="p4")return now-opened.getTime()>=14*86400000;
  return businessHoursBetween(opened,now)>=({p1:2,p2:9,p3:45} as const)[priority];
}
export function contactCount(value:unknown) {return typeof value==="number"&&Number.isSafeInteger(value)&&value>=0?value:0;}
