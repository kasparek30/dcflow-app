import { dateBounds, finalScore, type ReportRow } from '../../src/lib/tps-report';

// First deployment cohort; never automatically roll the review queue forward.
export const TPS_REVIEW_START = '2026-11-30';
export function shiftDate(day:string, offset:number) {
  return new Date(Date.parse(`${day}T00:00:00Z`) + offset*86400000).toISOString().slice(0,10);
}
export function dashboardTPSDates(now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now).map(x => [x.type, x.value]));
  const to = `${p.year}-${p.month}-${p.day}`;
  return { from: shiftDate(to,-29), sevenFrom:shiftDate(to,-6), to };
}
// Recent period first; then older backlog in bounded API date ranges.
export function dashboardTPSRanges(dates:ReturnType<typeof dashboardTPSDates>) {
  const ranges=[{from:dates.from,to:dates.to}];
  const olderEnd=shiftDate(dates.from,-1);
  for(let from=TPS_REVIEW_START;from<=olderEnd;){
    const to=shiftDate(from,365)<olderEnd?shiftDate(from,365):olderEnd;
    ranges.push({from,to}); from=shiftDate(to,1);
  }
  return ranges;
}
export function dashboardTPSReason(row: ReportRow): string {
  if (row.error) return 'Unable to evaluate';
  if (row.input?.eligibility==='billable'&&row.input.companyMaterialCost==null) return 'Company material cost missing';
  if (row.result?.status === 'provisional') return 'Provisional score';
  if (row.result?.status !== 'scored') return 'Scoring pending';
  if (row.snapshot === 'stale') return 'Score needs updating';
  return 'Score not saved';
}
export function summarizeDashboardTPS(rows: ReportRow[], policy: string | null, dates=dashboardTPSDates()) {
  const unique = [...new Map(rows.map(r => [r.ticketId, r])).values()];
  const eligible = unique.filter(r => r.error || r.result?.status !== 'excluded');
  const isCurrent=(r:ReportRow)=>r.snapshot==='current'&&finalScore(r,policy)!==null;
  const period=(from:string,to:string)=>{
    const {start,end}=dateBounds(from,to);
    const inPeriod=(r:ReportRow)=>r.firstInvoicedAt>=start&&r.firstInvoicedAt<end;
    const cohort=eligible.filter(inPeriod), scored=cohort.filter(isCurrent);
    return {average:scored.length?scored.reduce((n,r)=>n+finalScore(r,policy)!,0)/scored.length:null,scored:scored.length,eligible:cohort.length,excluded:unique.filter(r=>inPeriod(r)&&!eligible.includes(r)).length};
  };
  const start=dateBounds(TPS_REVIEW_START,TPS_REVIEW_START).start;
  const queue=eligible.filter(r=>r.firstInvoicedAt>=start&&!isCurrent(r)).sort((a,b)=>a.firstInvoicedAt.localeCompare(b.firstInvoicedAt)||a.ticketId.localeCompare(b.ticketId));
  return { ...period(dates.from,dates.to), seven:period(dates.sevenFrom,dates.to), queue };
}
