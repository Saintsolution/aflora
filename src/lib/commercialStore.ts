import type { SupabaseClient } from '@supabase/supabase-js';
export type CommercialTable = 'marketing_sales' | 'marketing_investments';
export async function readCommercial<T>(client: SupabaseClient, table: CommercialTable, dateField: 'sale_date' | 'investment_date', start: string, end: string): Promise<T[]> {
  const rows: T[] = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await client.from(table).select('*').gte(dateField, start).lte(dateField, end).order(dateField, { ascending: false }).order('id', { ascending: false }).range(offset, offset + 499);
    if (error || !data) throw new Error('read_failed');
    rows.push(...data as T[]);
    if (data.length < 500) return rows;
  }
}
export async function saveCommercial(client: SupabaseClient, table: CommercialTable, payload: Record<string, unknown>, id: string | null) {
  const request = id ? client.from(table).update(payload).eq('id', id) : client.from(table).insert(payload);
  const { data, error } = await request.select('id');
  if (error || data?.length !== 1) throw new Error('write_failed');
}
export async function deleteCommercial(client: SupabaseClient, table: CommercialTable, id: string) {
  const { data, error } = await client.from(table).delete().eq('id', id).select('id');
  if (error || data?.length !== 1) throw new Error('delete_failed');
}
