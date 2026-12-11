import { useEffect, useRef, useState } from 'react';
import './MarketingPanel.css';
import { fetchPublicProducts } from '../lib/catalog';
import { supabase } from '../integrations/supabase/client';
import { fetchMarketingSummary, fetchRealtimeSummary, type RealtimeSummary, type MarketingSummary, type MarketingPeriod } from '../lib/marketing';

const dayNumber = (date: string) => Date.UTC(Number(date.slice(0, 4)), Number(date.slice(4, 6)) - 1, Number(date.slice(6, 8))) / 86400000;
function acquisitionLabel(source: string, medium: string) {
  const src = source.toLowerCase(), med = medium.toLowerCase();
  const social = /(^|[.\s/])(instagram|instagr\.am)([.\s/]|$)/.test(src) ? 'Instagram'
    : /(^|[.\s/])(facebook|fb|fb\.com)([.\s/]|$)/.test(src) ? 'Facebook' : null;
  const kind = ['cpc', 'ppc', 'paid', 'paid_social', 'paidsocial', 'paid-social', 'cpm'].includes(med) ? 'Pago'
    : ['organic', 'organic_social', 'organic-social'].includes(med) ? 'Orgânico' : null;
  return [social, kind].filter(Boolean).join(' · ');
}
const tabs = [{ id: 'overview', label: 'Visão geral' }, { id: 'jewelry', label: 'Joias e coleções' }, { id: 'videos', label: 'Vídeos' }, { id: 'campaigns', label: 'Campanhas e redes sociais' }] as const;
type Tab = typeof tabs[number]['id'];
const messages: Record<string, string> = {
  session: 'Sua sessão expirou. Entre novamente para consultar os dados.',
  access: 'Somente a administração pode consultar os dados de marketing.',
  unavailable: 'Não foi possível carregar os dados de marketing agora. Tente novamente em instantes.',
};

export function MarketingPanel() {
  const [realtime, setRealtime] = useState<RealtimeSummary | null>(null);
  const [realtimeState, setRealtimeState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [realtimeMessage, setRealtimeMessage] = useState('');
  const [realtimeAttempt, setRealtimeAttempt] = useState(0);
  const [tab, setTab] = useState<Tab>('overview');
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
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
    async function loadRealtime() {
      setRealtimeState('loading'); setRealtime(null);
      try {
        const { data, error } = await supabase.auth.getSession();
        if (error || !data.session?.access_token) throw new Error('session');
        const value = await fetchRealtimeSummary(data.session.access_token, AbortSignal.any([controller.signal, AbortSignal.timeout(40000)]));
        if (!controller.signal.aborted) { setRealtime(value); setRealtimeState('ready'); }
      } catch (error) {
        if (!controller.signal.aborted) { setRealtimeMessage(messages[error instanceof Error ? error.message : ''] || messages.unavailable); setRealtimeState('error'); }
      }
    }
    void loadRealtime();
    return () => controller.abort();
  }, [realtimeAttempt]);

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
    <section aria-labelledby="marketing-title" className="marketing-panel">
      <p style={{ margin: '0 0 8px', color: '#8a7b58', fontSize: 11, letterSpacing: '.18em', textTransform: 'uppercase' }}>Aflora em números</p>
      <h2 id="marketing-title" style={{ fontFamily: '"Cormorant Garamond", serif', fontSize: 32, fontWeight: 400, margin: '0 0 8px' }}>Marketing</h2>
      <p style={{ color: '#66705f', lineHeight: 1.6, margin: '0 0 16px' }}>Os dados de hoje ainda podem mudar.</p>
      <label style={{ display: 'block', color: '#66705f', marginBottom: 20 }}>Período{' '}
        <select value={period} onChange={event => setPeriod(event.target.value as MarketingPeriod)} style={{ padding: '8px', background: '#fffdf8', border: '1px solid #a8ae9e', color: '#26321f' }}>
          <option value="today">Hoje</option><option value="7">Últimos 7 dias</option><option value="30">Últimos 30 dias</option><option value="90">Últimos 90 dias</option>
        </select>
      </label>
      <div className="marketing-tabs" role="tablist" aria-label="Áreas de marketing" onKeyDown={event => {
        const index = tabs.findIndex(item => item.id === tab);
        let next = index;
        if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
        else if (event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length;
        else if (event.key === 'Home') next = 0;
        else if (event.key === 'End') next = tabs.length - 1;
        else return;
        event.preventDefault(); setTab(tabs[next].id); tabRefs.current[next]?.focus();
      }}>
        {tabs.map((item, index) => <button key={item.id} ref={element => { tabRefs.current[index] = element; }} type="button" role="tab" id={`marketing-tab-${item.id}`} aria-selected={tab === item.id} aria-controls="marketing-tab-content" tabIndex={tab === item.id ? 0 : -1} onClick={() => setTab(item.id)}>{item.label}</button>)}
      </div>
      <div id="marketing-tab-content" role="tabpanel" aria-labelledby={`marketing-tab-${tab}`} tabIndex={0}>
      {tab === 'overview' && <section className="marketing-card" aria-labelledby="marketing-realtime" style={{ background: '#fffdf8', padding: 20, marginBottom: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}><h3 id="marketing-realtime" style={{ fontFamily: '"Cormorant Garamond", serif', fontSize: 24, fontWeight: 400, margin: 0 }}>Últimos 30 minutos</h3>
          <button type="button" disabled={realtimeState === 'loading'} onClick={() => setRealtimeAttempt(value => value + 1)}>Atualizar agora</button></div>
        <p style={{ color: '#66705f', fontSize: 12 }}>Tempo real, independente do período selecionado. Os dados podem levar alguns instantes para aparecer.</p>
        {realtimeState === 'loading' && <p role="status">Buscando dados recentes…</p>}
        {realtimeState === 'error' && <p role="alert">{realtimeMessage}</p>}
        {realtimeState === 'ready' && realtime && <dl style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 135px), 1fr))', gap: 12, margin: 0 }}>
          {([['Pessoas ativas', realtime.activeUsers], ['Visualizações', realtime.views], ['Exibições de joias', realtime.impressions], ['Visitas às coleções', realtime.collections], ['Cliques na loja', realtime.storeClicks]] as const).map(([label, value]) => <div key={label}><dt style={{ color: '#66705f', fontSize: 12 }}>{label}</dt><dd style={{ margin: '4px 0', fontFamily: '"Cormorant Garamond", serif', fontSize: 30 }}>{value.toLocaleString('pt-BR')}</dd></div>)}
        </dl>}
      </section>}
      {state === 'loading' && <p role="status" style={{ color: '#66705f' }}>Buscando os dados do período. As informações de hoje ainda podem estar sendo processadas…</p>}
      {state === 'error' && <div><p role="alert" style={{ color: '#9b3f34', lineHeight: 1.6 }}>{message}</p>
        <button type="button" onClick={() => setAttempt(value => value + 1)} style={{ marginTop: 12, padding: '11px 16px', border: '1px solid rgba(38,50,31,.3)', background: 'transparent', color: '#26321f', cursor: 'pointer' }}>Tentar novamente</button></div>}
      {state === 'ready' && metrics && <>
        {tab === 'overview' && <>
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
            {summary.daily.length === 0 ? <p>Nenhum registro neste período.</p> : <>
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
            {summary.sources.length === 0 ? <p>Nenhum registro neste período.</p> : <ol style={{ paddingLeft: 22, margin: 0 }}>{summary.sources.map((source, i) => <li key={i} style={{ padding: '8px 0', overflowWrap: 'anywhere', color: '#44523b' }}>{source.source === '(direct)' && source.medium === '(none)' ? 'Acesso direto' : `${source.source} / ${source.medium}`} <strong style={{ float: 'right', marginLeft: 8 }}>{source.sessions.toLocaleString('pt-BR')}</strong></li>)}</ol>}
          </div>
        </div>}
        </>}
        {tab === 'jewelry' && summary && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: 12, marginTop: 16 }}>
          <div style={{ background: '#fffdf8', padding: 20, minWidth: 0 }}>
            <h3>Peças</h3>
            <label>Ordenar por <select value={ranking} onChange={e => setRanking(e.target.value as typeof ranking)}><option value="impressions">Impressões</option><option value="clicks">Cliques</option><option value="ctr">Taxa de cliques</option></select></label>
            {summary.products === null ? <p>Não foi possível obter os dados das peças agora.</p> : summary.products.length === 0 ? <p>Nenhum registro neste período.</p> : <ol className="marketing-products" style={{ paddingLeft: 22 }}>{[...summary.products].sort((a, b) => (b[ranking] ?? -1) - (a[ranking] ?? -1)).map(p => <li key={p.id} style={{ padding: '8px 0' }}>
              {images[p.id] && <img src={images[p.id]} alt="" style={{ width: 72, height: 72, objectFit: 'cover', float: 'left', marginRight: 14, borderRadius: 3 }} />}
              <strong>{p.name}</strong><br /><small>{p.impressions.toLocaleString('pt-BR')} impressões · {p.clicks.toLocaleString('pt-BR')} cliques · Taxa de cliques {p.ctr === null ? '—' : `${(p.ctr * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`}</small><div style={{ clear: 'both' }} />
            </li>)}</ol>}
            <small>Taxa de cliques: cliques divididos por exibições da peça. Os eventos podem ocorrer em momentos diferentes.</small>
          </div>
          <div style={{ background: '#fffdf8', padding: 20 }}><h3>Coleções visitadas</h3>
            {summary.collections === null ? <p>Não foi possível obter os dados das coleções agora.</p> : summary.collections.length === 0 ? <p>Nenhum registro neste período.</p> : <ol>{summary.collections.map(c => <li key={c.id}>{c.name}: {c.views.toLocaleString('pt-BR')}</li>)}</ol>}
            <h3>Cliques para a Nuvemshop</h3><p>{summary.storeClicks === null ? 'Dado indisponível no momento.' : summary.storeClicks.toLocaleString('pt-BR')}</p>
          </div>
        </div>}
        {tab === 'videos' && summary && <div className="marketing-card" style={{ marginTop: 16, padding: 20, background: '#fffdf8' }}>
          <h3 style={{ fontFamily: '"Cormorant Garamond", serif', fontSize: 24, fontWeight: 400, margin: '0 0 12px' }}>Desempenho dos vídeos</h3>
          {summary.videoPartial && <p role="status">Dados parciais: alguns registros de vídeo não puderam ser identificados.</p>}
          {summary.videos === null ? <p>Não foi possível obter os dados dos vídeos agora.</p> : summary.videos.length === 0 ? <p>{summary.videoPartial ? 'Nenhum registro de vídeo pôde ser apresentado.' : 'Nenhum registro de vídeo neste período.'}</p> : <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap: 12 }}>
            {summary.videos.map(video => <article key={video.id} style={{ border: '1px solid rgba(38,50,31,.1)', padding: 16 }}>
              <h4 style={{ margin: '0 0 12px', fontFamily: '"Cormorant Garamond", serif', fontSize: 22, fontWeight: 400 }}>{video.title}</h4>
              <dl style={{ margin: 0, color: '#44523b', lineHeight: 1.7 }}>
                {([['Reproduções', video.plays], ['Progresso 25%', video.progress25], ['Progresso 50%', video.progress50], ['Progresso 75%', video.progress75], ['Conclusões', video.completions], ['Exibições do botão', video.ctaImpressions], ['Cliques no botão', video.ctaClicks]] as const).map(([label, value]) => <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}><dt>{label}</dt><dd style={{ margin: 0 }}>{value.toLocaleString('pt-BR')}</dd></div>)}
                <div>Taxa de conclusão: {video.completionRate === null ? '—' : `${(video.completionRate * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`}</div>
                <div>Taxa de clique no botão: {video.clickRate === null ? '—' : `${(video.clickRate * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`}</div>
              </dl>
            </article>)}
          </div>}
          <p style={{ color: '#66705f', fontSize: 12, marginBottom: 0 }}>Taxas: conclusões ÷ reproduções e cliques ÷ exibições do botão no período. Eventos podem ocorrer em visitas ou períodos diferentes.</p>
        </div>}
        {tab === 'campaigns' && summary && <div className="marketing-card" style={{ marginTop: 16, padding: 20, background: '#fffdf8', minWidth: 0 }}>
          <h3 style={{ fontFamily: '"Cormorant Garamond", serif', fontSize: 24, fontWeight: 400, margin: '0 0 12px' }}>Campanhas e aquisição</h3>
          {summary.acquisition === null ? <p>Não foi possível obter os dados das campanhas agora.</p> : summary.acquisition.length === 0 ? <p>Nenhum registro neste período.</p> : <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', minWidth: 850, borderCollapse: 'collapse', textAlign: 'left', color: '#44523b', fontSize: 13 }}>
            <thead><tr>{['Origem / mídia', 'Campanha', 'Conteúdo UTM', 'Visitantes', 'Sessões', 'Sessões engajadas', 'Engajamento', 'Cliques na loja'].map(label => <th key={label} style={{ padding: '8px', borderBottom: '1px solid #d4d9ce' }}>{label}</th>)}</tr></thead>
            <tbody>{summary.acquisition.map((row, i) => <tr key={i}>
              <td style={{ padding: 8, overflowWrap: 'anywhere' }}>{row.source === '(direct)' && row.medium === '(none)' ? 'Acesso direto' : `${row.source} / ${row.medium}`}{acquisitionLabel(row.source, row.medium) && <><br /><strong>{acquisitionLabel(row.source, row.medium)}</strong></>}</td>
              <td style={{ padding: 8, overflowWrap: 'anywhere' }}>{row.campaign}</td><td style={{ padding: 8, overflowWrap: 'anywhere' }}>{row.content}</td>
              <td style={{ padding: 8 }}>{row.visitors.toLocaleString('pt-BR')}</td><td style={{ padding: 8 }}>{row.sessions.toLocaleString('pt-BR')}</td><td style={{ padding: 8 }}>{row.engagedSessions.toLocaleString('pt-BR')}</td>
              <td style={{ padding: 8 }}>{row.engagementRate === null ? '—' : `${(row.engagementRate * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`}</td><td style={{ padding: 8 }}>{row.storeClicks === null ? 'Indisponível' : row.storeClicks.toLocaleString('pt-BR')}</td>
            </tr>)}</tbody>
          </table></div>}
          <p style={{ color: '#66705f', fontSize: 12, marginBottom: 0 }}>Dados atribuídos à sessão pelo GA4. Visitantes podem aparecer em mais de uma linha. Taxa de engajamento = sessões engajadas ÷ sessões. Cliques representam o evento de ida à loja, não vendas. A classificação de mídia depende dos parâmetros recebidos.</p>
        </div>}
        {summary?.subjectToThresholding && <p role="status" style={{ marginTop: 16, color: '#8a5d30', lineHeight: 1.5 }}>O Google Analytics aplicou limites de privacidade; alguns dados podem não aparecer.</p>}
      </>}
      </div>
    </section>
  );
}
