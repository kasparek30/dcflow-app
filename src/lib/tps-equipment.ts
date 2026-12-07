// Exact QBO item IDs only. No description or name guessing.
export function parseEquipmentIds(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > 100 || value.some(x => typeof x !== 'string' || !/^[0-9]{1,30}$/.test(x) || x === '6' || x === '7')) return null;
  if (new Set(value).size !== value.length) return null;
  return [...value].sort();
}
type Invoice = { lines: { type: string; itemId: string | null; itemName: string | null }[]; hasGroupedLines: boolean; currency: string | null };
export function reviewEquipment(invoice: Invoice, ids: string[]) {
  const approved = new Set(ids);
  const unknown = invoice.lines.filter(l => l.type === 'SalesItemLineDetail' && l.itemId !== '6' && l.itemId !== '7' && (!l.itemId || !approved.has(l.itemId)));
  const unsupported = invoice.lines.some(l => !['SalesItemLineDetail','DescriptionOnly','SubTotalLineDetail','DiscountLineDetail'].includes(l.type));
  return { pending: invoice.hasGroupedLines || !!(invoice.currency && invoice.currency !== 'USD') || unsupported || unknown.length > 0, unknown };
}
