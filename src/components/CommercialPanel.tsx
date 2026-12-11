import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { supabase } from '../integrations/supabase/client';
import { COLLECTION_OPTIONS } from '../lib/collections';
import { money, parseMoney, periodBounds, summarize, todayBrazil, type Investment, type Sale } from '../lib/commercial';
import type { MarketingPeriod } from '../lib/marketing';
import { readCommercial, saveCommercial, deleteCommercial } from '../lib/commercialStore';
import './CommercialPanel.css';

type Kind = 'sales' | 'investments';
type Form = { date: string; collection: string; channel: string; quantity: string; amount: string; platform: string; campaign: string; note: string };
const emptyForm = (): Form => ({ date: todayBrazil(), collection: 'agua', channel: '', quantity: '1', amount: '', platform: '', campaign: '', note: '' });
const names: Record<string, string> = Object.fromEntries([...COLLECTION_OPTIONS, { value: 'sem_colecao', label: 'Sem coleção' }].map(c => [c.value, c.label]));
const formattedDate = (value: string) => value.split('-').reverse().join('/');

export function CommercialPanel({ period }: { period: MarketingPeriod }) {
  const [sales, setSales] = useState<Sale[]>([]);
  const [investments, setInvestments] = useState<Investment[]>([]);
  const [kind, setKind] = useState<Kind>('sales');
  const [form, setForm] = useState<Form>(emptyForm);
  const [editing, setEditing] = useState<string | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const [activePeriod, setActivePeriod] = useState('');
  const { start, end } = periodBounds(period);

  useEffect(() => {
    let active = true;
    setState('loading');
    const load = async () => {
      const { data, error } = await supabase.rpc('is_admin');
      if (error || data !== true) throw new Error('admin_required');
      return Promise.all([readCommercial<Sale>(supabase, 'marketing_sales', 'sale_date', start, end), readCommercial<Investment>(supabase, 'marketing_investments', 'investment_date', start, end)]);
    };
    load()
      .then(([nextSales, nextInvestments]) => { if (active) { setSales(nextSales); setInvestments(nextInvestments); setActivePeriod(`${start}/${end}`); setState('ready'); } })
      .catch(() => { if (active) setState('error'); });
    return () => { active = false; };
  }, [start, end, version]);

  const reset = useCallback(() => { setEditing(null); setForm(emptyForm()); }, []);
  const switchKind = (next: Kind) => { setKind(next); reset(); setNotice(''); };
  const set = (field: keyof Form, value: string) => setForm(current => ({ ...current, [field]: value }));
  const editSale = (sale: Sale) => { setKind('sales'); setEditing(sale.id); setNotice(''); setForm({ ...emptyForm(), date: sale.sale_date, collection: sale.collection, channel: sale.sales_channel, quantity: String(sale.quantity), amount: (sale.total_cents / 100).toFixed(2), note: sale.note ?? '' }); };
  const editInvestment = (investment: Investment) => { setKind('investments'); setEditing(investment.id); setNotice(''); setForm({ ...emptyForm(), date: investment.investment_date, platform: investment.platform, campaign: investment.campaign ?? '', amount: (investment.amount_cents / 100).toFixed(2), note: investment.note ?? '' }); };
  async function save(event: FormEvent) {
    event.preventDefault();
    const cents = parseMoney(form.amount);
    const quantity = Number(form.quantity);
    if (!form.date || cents === null || (kind === 'sales' && (!form.channel.trim() || !Number.isInteger(quantity) || quantity < 1 || quantity > 1000000)) || (kind === 'investments' && !form.platform.trim())) { setNotice('Confira a data, os campos obrigatórios e o valor em reais (até duas casas decimais).'); return; }
    if (!window.confirm(editing ? 'Confirmar a alteração deste registro?' : 'Confirmar o cadastro deste registro?')) return;
    setBusy(true); setNotice('');
    const table = kind === 'sales' ? 'marketing_sales' : 'marketing_investments';
    const payload = kind === 'sales'
      ? { sale_date: form.date, collection: form.collection, sales_channel: form.channel.trim(), quantity, total_cents: cents, note: form.note.trim() || null }
      : { investment_date: form.date, platform: form.platform.trim(), campaign: form.campaign.trim() || null, amount_cents: cents, note: form.note.trim() || null };
    try {
      await saveCommercial(supabase, table, payload, editing);
      reset(); setNotice('Registro salvo.'); setVersion(value => value + 1);
    } catch { setNotice('Não foi possível salvar. Confira a permissão administrativa e se as tabelas foram criadas.'); }
    finally { setBusy(false); }
  }
  async function remove(table: 'marketing_sales' | 'marketing_investments', id: string) {
    if (!window.confirm('Excluir este registro? Esta ação não pode ser desfeita.')) return;
    setBusy(true); setNotice('');
    try {
      await deleteCommercial(supabase, table, id);
      if (editing === id) reset(); setNotice('Registro excluído.'); setVersion(value => value + 1);
    } catch { setNotice('Não foi possível excluir o registro. Confira sua permissão e tente novamente.'); }
    finally { setBusy(false); }
  }
  const totals = summarize(sales, investments);
  const showData = state === 'ready' && activePeriod === `${start}/${end}`;
  return <section className="commercial-panel" aria-labelledby="commercial-title">
    <h3 id="commercial-title">Controle comercial</h3>
    <p>Registros manuais de {formattedDate(start)} a {formattedDate(end)}. Não inclua dados de clientes ou peças individuais nas observações.</p>
    {state === 'loading' && <p role="status">Buscando registros…</p>}
    {state === 'error' && <p role="alert">Não foi possível carregar os registros. Verifique a permissão administrativa e se as tabelas já foram criadas. <button type="button" onClick={() => setVersion(v => v + 1)}>Tentar novamente</button></p>}
    {showData && <>
      <dl className="commercial-metrics">{([
        ['Faturamento', money(totals.revenue)], ['Peças vendidas', totals.quantity.toLocaleString('pt-BR')], ['Valor médio por peça', totals.average === null ? '—' : money(totals.average)], ['Investimentos', money(totals.spent)], ['Faturamento / investimento', totals.ratio === null ? '—' : `${totals.ratio.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}×`],
      ] as const).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      <p className="commercial-note">A relação compara os totais registrados no período. Ela não atribui vendas aos anúncios e não representa lucro.</p>
      <div className="commercial-summaries">
        {([['Vendas por coleção', totals.collections], ['Vendas por canal', totals.channels]] as const).map(([title, groups]) => <div className="commercial-card" key={title}><h4>{title}</h4>{Object.keys(groups).length === 0 ? <p>Nenhum registro no período.</p> : <ul>{Object.entries(groups).sort((a,b) => b[1].cents - a[1].cents).map(([name, data]) => <li key={name}><span>{title === 'Vendas por coleção' ? names[name] ?? name : name}</span><strong>{data.quantity} peças · {money(data.cents)}</strong></li>)}</ul>}</div>)}
        <div className="commercial-card"><h4>Evolução mensal</h4><p className="commercial-note">Valores apenas das datas dentro do período selecionado.</p>{Object.keys(totals.months).length === 0 ? <p>Nenhum registro no período.</p> : <ul>{Object.entries(totals.months).sort(([a],[b])=>a.localeCompare(b)).map(([month, data]) => <li key={month}><span>{month.slice(5)}/{month.slice(0,4)}</span><span>Vendas {money(data.revenue)} · Investimento {money(data.spent)}</span></li>)}</ul>}</div>
      </div>
    </>}
    {showData && <div className="commercial-card commercial-form"><h4>{editing ? 'Editar registro' : 'Novo registro'}</h4>
      <div className="commercial-switch"><button type="button" aria-pressed={kind === 'sales'} onClick={() => switchKind('sales')}>Venda</button><button type="button" aria-pressed={kind === 'investments'} onClick={() => switchKind('investments')}>Investimento</button></div>
      <form onSubmit={save}><div className="commercial-fields">
        <label>Data<input type="date" required value={form.date} onChange={e => set('date', e.target.value)} /></label>
        {kind === 'sales' ? <><label>Coleção<select value={form.collection} onChange={e => set('collection', e.target.value)}>{[...COLLECTION_OPTIONS, { value: 'sem_colecao', label: 'Sem coleção' }].map(c => <option key={c.value} value={c.value}>{c.label}</option>)}</select></label>
          <label>Canal de venda<input required maxLength={100} value={form.channel} onChange={e => set('channel', e.target.value)} /></label>
          <label>Quantidade de peças<input required type="number" min="1" max="1000000" step="1" value={form.quantity} onChange={e => set('quantity', e.target.value)} /></label></> : <><label>Plataforma<input required maxLength={100} value={form.platform} onChange={e => set('platform', e.target.value)} /></label><label>Campanha (opcional)<input maxLength={200} value={form.campaign} onChange={e => set('campaign', e.target.value)} /></label></>}
        <label>{kind === 'sales' ? 'Valor total (R$)' : 'Valor investido (R$)'}<input required inputMode="decimal" placeholder="0,00" maxLength={11} value={form.amount} onChange={e => set('amount', e.target.value)} /></label>
        <label className="commercial-note-field">Observação (opcional)<textarea maxLength={1000} value={form.note} onChange={e => set('note', e.target.value)} /></label>
      </div><button type="submit" disabled={busy}>{editing ? 'Salvar alterações' : 'Cadastrar'}</button>{editing && <button type="button" onClick={reset} disabled={busy}>Cancelar edição</button>}</form>
      {notice && <p role="status">{notice}</p>}
    </div>}
    {showData && <div className="commercial-summaries"><div className="commercial-card"><h4>Vendas registradas</h4>{sales.length === 0 ? <p>Nenhuma venda no período.</p> : <ul>{sales.map(s => <li key={s.id}><span>{formattedDate(s.sale_date)} · {names[s.collection] ?? s.collection} · {s.sales_channel}<br />{s.quantity} peças · {money(s.total_cents)}{s.note && <><br />{s.note}</>}</span><span><button type="button" disabled={busy} onClick={() => editSale(s)}>Editar</button><button type="button" disabled={busy} onClick={() => void remove('marketing_sales', s.id)}>Excluir</button></span></li>)}</ul>}</div>
      <div className="commercial-card"><h4>Investimentos registrados</h4>{investments.length === 0 ? <p>Nenhum investimento no período.</p> : <ul>{investments.map(i => <li key={i.id}><span>{formattedDate(i.investment_date)} · {i.platform}{i.campaign && ` · ${i.campaign}`}<br />{money(i.amount_cents)}{i.note && <><br />{i.note}</>}</span><span><button type="button" disabled={busy} onClick={() => editInvestment(i)}>Editar</button><button type="button" disabled={busy} onClick={() => void remove('marketing_investments', i.id)}>Excluir</button></span></li>)}</ul>}</div></div>}
  </section>;
}
