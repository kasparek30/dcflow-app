import type { Cursor, ReportPage, ReportRow } from './tps-report';

/** Collect a complete reporting cohort before publishing any totals. Display
 * pagination is deliberately independent from API pagination. */
export async function loadFullTPSReport(
  fetchPage: (cursor: Cursor|null, policy: string|null) => Promise<ReportPage>,
  onProgress: (scanned: number) => void = () => {},
  active: () => boolean = () => true,
) {
  const rows = new Map<string, ReportRow>();
  const seen = new Set<string>();
  let cursor: Cursor|null = null, policy: string|null = null, approved = false;
  let scanned = 0, asOf = '', pages = 0;
  do {
    if (!active()) throw new Error('Report cancelled.');
    const page = await fetchPage(cursor, policy);
    if (!active()) throw new Error('Report cancelled.');
    if (pages && (page.policyVersion !== policy || page.approved !== approved))
      throw new Error('Scoring policy changed. Start a new report.');
    if (!Number.isSafeInteger(page.scanned) || page.scanned < 0 || !Array.isArray(page.rows))
      throw new Error('Invalid TPS report page.');
    if (page.next) {
      const key = JSON.stringify([page.next.date,page.next.id]);
      if (!page.scanned || seen.has(key) || !page.next.date || !page.next.id)
        throw new Error('TPS report pagination did not advance. Start a new report.');
      seen.add(key);
    }
    for (const row of page.rows) rows.set(row.ticketId,row);
    scanned += page.scanned; policy = page.policyVersion; approved = page.approved;
    asOf = page.asOf; cursor = page.next; pages++;
    onProgress(scanned);
  } while (cursor);
  return {rows:[...rows.values()],policy,approved,scanned,asOf};
}
export const TPS_DISPLAY_PAGE_SIZE = 8;
export const displayedTPSRows = <T>(rows: readonly T[], limit: number): T[] => rows.slice(0,limit);
