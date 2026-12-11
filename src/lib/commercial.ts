import type { MarketingPeriod } from './marketing';

export type Sale = { id: string; sale_date: string; collection: string; sales_channel: string; quantity: number; total_cents: number; note: string | null };
export type Investment = { id: string; investment_date: string; platform: string; campaign: string | null; amount_cents: number; note: string | null };
export type SaleInput = Omit<Sale, 'id'>;
export type InvestmentInput = Omit<Investment, 'id'>;

export function todayBrazil(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const value = (type: string) => parts.find(part => part.type === type)?.value;
  return `${value('year')}-${value('month')}-${value('day')}`;
}
export function periodBounds(period: MarketingPeriod, now = new Date()) {
  const end = todayBrazil(now);
  const [year, month, date] = end.split('-').map(Number);
  const start = new Date(Date.UTC(year, month - 1, date - (period === 'today' ? 0 : Number(period) - 1))).toISOString().slice(0, 10);
  return { start, end };
}
export function parseMoney(value: string): number | null {
  const normalized = value.trim().replace(',', '.');
  if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(normalized)) return null;
  const [whole, fraction = ''] = normalized.split('.');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(cents) && cents <= 9999999999 ? cents : null;
}
export const money = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export function summarize(sales: Sale[], investments: Investment[]) {
  const revenue = sales.reduce((sum, s) => sum + s.total_cents, 0);
  const quantity = sales.reduce((sum, s) => sum + s.quantity, 0);
  const spent = investments.reduce((sum, i) => sum + i.amount_cents, 0);
  const collections: Record<string, { quantity: number; cents: number }> = Object.create(null);
  const channels: Record<string, { quantity: number; cents: number }> = Object.create(null);
  const months: Record<string, { revenue: number; spent: number }> = Object.create(null);
  for (const sale of sales) {
    for (const [map, key] of [[collections, sale.collection], [channels, sale.sales_channel]] as const) {
      map[key] ??= { quantity: 0, cents: 0 }; map[key].quantity += sale.quantity; map[key].cents += sale.total_cents;
    }
    const month = sale.sale_date.slice(0, 7); months[month] ??= { revenue: 0, spent: 0 }; months[month].revenue += sale.total_cents;
  }
  for (const investment of investments) {
    const month = investment.investment_date.slice(0, 7); months[month] ??= { revenue: 0, spent: 0 }; months[month].spent += investment.amount_cents;
  }
  return { revenue, quantity, spent, average: quantity ? revenue / quantity : null, ratio: spent ? revenue / spent : null, collections, channels, months };
}
