import { useEffect, useState } from 'react';
import { fetchPublicProducts } from '../lib/catalog';
import { supabase } from '../integrations/supabase/client';
import { fetchMarketingSummary, type MarketingSummary, type MarketingPeriod } from '../lib/marketing';

const dayNumber = (date: string) => Date.UTC(Number(date.slice(0, 4)), Number(date.slice(4, 6)) - 1, Number(date.slice(6, 8))) / 86400000;
const messages: Record<string, string> = {
  session: 'Sua sessão expirou. Entre novamente para consultar os dados.',
  access: 'Somente a administração pode consultar os dados de marketing.',
  unavailable: 'Não foi possível carregar os dados de marketing agora. Tente novamente em instantes.',
};

export function MarketingPanel() {
  const [summary, setSummary] = useState<MarketingSummary | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [images, setImages] = useState<Record<string, string>>({});
  const [ranking, setRanking] = useState<'impressions' | 'clicks' | 'ctr'>('impressions');
  const [period, setPeriod] = useState<MarketingPeriod>('7');

  useEffect(() => {
    let active = true;
    fetchPublicProducts().then(products => { if (active) setImages(Object.fromEntries(products.filter(p => p.catalog_id && p.image_url).map(p => [p.catalog_id!.toLowerCase(), p.image_url!]))); }).catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setState('loading'); setSummary(null); setMessage('');
      try {
        const { data, error } = await supabase.auth.getSession();
        if (controller.signal.aborted) return;
        if (error || !data.session?.access_token) throw new Error('session');
        const result = await fetchMarketingSummary(data.session.access_token, AbortSignal.any([controller.signal, AbortSignal.timeout(40000)]), period);
        if (!controller.signal.aborted) { setSummary(result); setState('ready'); }
      } catch (error) {
        if (!controller.signal.aborted) {
          setMessage(messages[error instanceof Error ? error.message : ''] || messages.unavailable);
          setState('error');
        }
      }
    }
    void load();
    return () => controller.abort();
  }, [attempt, period]);

  const metrics = summary && [
    { label: 'Visitantes', value: summary.visitors, detail: 'Pessoas únicas' },
    { label: 'Sessões', value: summary.sessions, detail: 'Visitas ao site' },
    { label: 'Visualizações', value: summary.views, detail: 'Páginas visualizadas' },
  ];

  return (
    <section aria-labelledby="marketing-title" style={{ marginTop: 32, padding: '28px', background: '#f8f4ec', border: '1px solid rgba(38,50,31,.14)' }}>
      <p style={{ margin: '0 0 8px', color: '#8a7b58', fontSize: 11, letterSpacing: '.18em', textTransform: 'uppercase' }}>Aflora em números</p>
      <h2 id="marketing-title" style={{ fontFamily: '"Cormorant Garamond", serif', fontSize: 32, fontWeight: 400, margin: '0 0 8px' }}>Marketing</h2>
      <p style={{ color: '#66705f', lineHeight: 1.6, margin: '0 0 16px' }}>Os dados de hoje ainda podem mudar.</p>
      <label style={{ display: 'block', color: '#66705f', marginBottom: 20 }}>Período{' '}
        <select value={period} onChange={event => setPeriod(event.target.value as MarketingPeriod)} style={{ padding: '8px', background: '#fffdf8', border: '1px solid #a8ae9e', color: '#26321f' }}>
          <option value="today">Hoje</option><option value="7">Últimos 7 dias</option><option value="30">Últimos 30 dias</option><option value="90">Últimos 90 dias</option>
        </select>
      </label>
      {state === 'loading' && <p role="status" style={{ color: '#66705f' }}>Carregando dados de marketing…</p>}
      {state === 'error' && <div><p role="alert" style={{ color: '#9b3f34', lineHeight: 1.6 }}>{message}</p>
        <button type="button" onClick={() => setAttempt(value => value + 1)} style={{ marginTop: 12, padding: '11px 16px', border: '1px solid rgba(38,50,31,.3)', background: 'transparent', color: '#26321f', cursor: 'pointer' }}>Tentar novamente</button></div>}
      {state === 'ready' && metrics && <>
        <dl style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: 12, margin: 0 }}>
          {metrics.map(metric => <div key={metric.label} style={{ background: '#fffdf8', padding: '20px', border: '1px solid rgba(38,50,31,.1)' }}>
            <dt style={{ color: '#66705f', fontSize: 12, letterSpacing: '.08em', textTransform: 'uppercase' }}>{metric.label}</dt>
            <dd style={{ margin: '10px 0 4px', color: '#26321f', fontFamily: '"Cormorant Garamond", serif', fontSize: 38, lineHeight: 1 }}>{metric.value.toLocaleString('pt-BR')}</dd>
            <dd style={{ margin: 0, color: '#66705f', fontSize: 12 }}>{metric.detail}</dd>
          </div>)}
        </dl>
        {summary && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: 12, marginTop: 16 }}>
          <div style={{ background: '#fffdf8', padding: 20, minWidth: 0 }}>
            <h3 style={{ fontFamily: '"Cormorant Garamond", serif', fontSize: 24, fontWeight: 400, margin: '0 0 8px' }}>Sessões por dia</h3>
            {summary.daily.length === 0 ? <p>Sem dados no período.</p> : <>
              <svg viewBox="0 0 600 180" role="img" aria-label="Gráfico de sessões por dia" style={{ width: '100%', height: 'auto', display: 'block' }}>
                <line x1="10" y1="165" x2="590" y2="165" stroke="#d4d9ce" />
                {summary.daily.slice(1).map((d, i, all) => {
                  const previous = summary.daily[i];
                  if (dayNumber(d.date) - dayNumber(previous.date) !== 1) return null;
                  const first = dayNumber(summary.daily[0].date), span = Math.max(1, dayNumber(summary.daily[summary.daily.length - 1].date) - first);
                  const max = Math.max(1, ...summary.daily.map(x => x.sessions));
                  return <line key={d.date} x1={10 + (dayNumber(previous.date) - first) * 580 / span} x2={10 + (dayNumber(d.date) - first) * 580 / span} y1={165 - previous.sessions / max * 145} y2={165 - d.sessions / max * 145} stroke="#657952" strokeWidth="3" />;
                })}
                {summary.daily.map((d, i, all) => <circle key={d.date} cx={all.length === 1 ? 300 : 10 + (dayNumber(d.date) - dayNumber(all[0].date)) * 580 / Math.max(1, dayNumber(all[all.length - 1].date) - dayNumber(all[0].date))} cy={165 - d.sessions / Math.max(1, ...all.map(x => x.sessions)) * 145} r="3" fill="#657952"><title>{`${d.date.slice(6, 8)}/${d.date.slice(4, 6)}/${d.date.slice(0, 4)}: ${d.sessions} sessões`}</title></circle>)}
              </svg>
              <p style={{ color: '#66705f', fontSize: 12, display: 'flex', justifyContent: 'space-between' }}><span>{summary.daily[0].date.slice(6, 8)}/{summary.daily[0].date.slice(4, 6)}</span><span>{summary.daily[summary.daily.length - 1].date.slice(6, 8)}/{summary.daily[summary.daily.length - 1].date.slice(4, 6)}</span></p>
              <p style={{ color: '#66705f', fontSize: 12 }}>Dias sem registros aparecem como intervalos.</p><details><summary>Ver dados diários</summary><ul>{summary.daily.map(d => <li key={d.date}>{d.date.slice(6, 8)}/{d.date.slice(4, 6)}/{d.date.slice(0, 4)}: {d.sessions.toLocaleString('pt-BR')} sessões</li>)}</ul></details>
            </>}
          </div>
          <div style={{ background: '#fffdf8', padding: 20, minWidth: 0 }}>
            <h3 style={{ fontFamily: '"Cormorant Garamond", serif', fontSize: 24, fontWeight: 400, margin: '0 0 12px' }}>Origens das sessões</h3>
            {summary.sources.length === 0 ? <p>Sem dados no período.</p> : <ol style={{ paddingLeft: 22, margin: 0 }}>{summary.sources.map((source, i) => <li key={i} style={{ padding: '8px 0', overflowWrap: 'anywhere', color: '#44523b' }}>{source.source === '(direct)' && source.medium === '(none)' ? 'Acesso direto' : `${source.source} / ${source.medium}`} <strong style={{ float: 'right', marginLeft: 8 }}>{source.sessions.toLocaleString('pt-BR')}</strong></li>)}</ol>}
          </div>
        </div>}
        {summary && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: 12, marginTop: 16 }}>
          <div style={{ background: '#fffdf8', padding: 20, minWidth: 0 }}>
            <h3>Peças</h3>
            <label>Ordenar por <select value={ranking} onChange={e => setRanking(e.target.value as typeof ranking)}><option value="impressions">Impressões</option><option value="clicks">Cliques</option><option value="ctr">CTR</option></select></label>
            {summary.products === null ? <p>Dados de peças indisponíveis no GA4.</p> : summary.products.length === 0 ? <p>Sem dados no período.</p> : <ol style={{ paddingLeft: 22 }}>{[...summary.products].sort((a, b) => (b[ranking] ?? -1) - (a[ranking] ?? -1)).map(p => <li key={p.id} style={{ padding: '8px 0' }}>
              {images[p.id] && <img src={images[p.id]} alt="" style={{ width: 48, height: 48, objectFit: 'cover', float: 'left', marginRight: 10 }} />}
              <strong>{p.name}</strong><br /><small>{p.impressions.toLocaleString('pt-BR')} impressões · {p.clicks.toLocaleString('pt-BR')} cliques · CTR {p.ctr === null ? '—' : `${(p.ctr * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`}</small><div style={{ clear: 'both' }} />
            </li>)}</ol>}
            <small>CTR = cliques na peça / impressões. Eventos podem ocorrer em momentos diferentes.</small>
          </div>
          <div style={{ background: '#fffdf8', padding: 20 }}><h3>Coleções visitadas</h3>
            {summary.collections === null ? <p>Dados de coleções indisponíveis no GA4.</p> : summary.collections.length === 0 ? <p>Sem dados no período.</p> : <ol>{summary.collections.map(c => <li key={c.id}>{c.name}: {c.views.toLocaleString('pt-BR')}</li>)}</ol>}
            <h3>Cliques para a Nuvemshop</h3><p>{summary.storeClicks === null ? 'Dados indisponíveis no GA4.' : summary.storeClicks.toLocaleString('pt-BR')}</p>
          </div>
        </div>}
        {summary?.subjectToThresholding && <p role="status" style={{ marginTop: 16, color: '#8a5d30', lineHeight: 1.5 }}>O Google Analytics aplicou limites de privacidade; alguns dados podem não aparecer.</p>}
      </>}
    </section>
  );
}
