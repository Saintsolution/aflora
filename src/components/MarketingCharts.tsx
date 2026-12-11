import { useState } from 'react';
import type { MarketingSummary } from '../lib/marketing';

type Metric = 'visitors' | 'sessions' | 'views';
const labels: Record<Metric, string> = { visitors: 'Visitantes', sessions: 'Sessões', views: 'Visualizações' };
const colors = ['#758b63', '#c2aa79', '#87a0a6', '#ba8069', '#a49bb9', '#aebca6', '#c7b8a1', '#879480', '#bb9687', '#cccfc0'];
const day = (d: string) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(4, 6)) - 1, Number(d.slice(6, 8))) / 86400000;
const date = (d: string) => `${d.slice(6, 8)}/${d.slice(4, 6)}/${d.slice(0, 4)}`;
const number = (v: number) => v.toLocaleString('pt-BR');

export function TrafficChart({ daily }: { daily: MarketingSummary['daily'] }) {
  const [metric, setMetric] = useState<Metric>('sessions');
  const [selected, setSelected] = useState<string | null>(null);
  const max = Math.max(1, ...daily.map(d => d[metric]));
  const ceiling = Math.ceil(max / 4) * 4;
  const first = daily.length ? day(daily[0].date) : 0;
  const span = daily.length ? Math.max(1, day(daily[daily.length - 1].date) - first) : 1;
  const x = (d: string) => daily.length === 1 ? 320 : 55 + 520 * (day(d) - first) / span;
  const y = (v: number) => 180 - 150 * v / ceiling;
  const segments: typeof daily[] = [];
  daily.forEach((point, i) => { if (i === 0 || day(point.date) - day(daily[i - 1].date) !== 1) segments.push([]); segments[segments.length - 1].push(point); });
  const active = daily.find(d => d.date === selected);
  return <section className="marketing-chart-card"><h3>Evolução do tráfego</h3>
    <div className="marketing-chart-choices" role="group" aria-label="Escolher indicador do gráfico">{(Object.keys(labels) as Metric[]).map(key => <button key={key} type="button" aria-pressed={metric === key} onClick={() => { setMetric(key); setSelected(null); }}>{labels[key]}</button>)}</div>
    {daily.length === 0 ? <p>Nenhum registro neste período.</p> : <>
      <svg viewBox="0 0 620 220" className="marketing-area" role="group" aria-label={`Evolução diária: ${labels[metric]}`}>
        {[0, 1, 2, 3, 4].map(i => <g key={i}><line x1="55" x2="575" y1={180-i*37.5} y2={180-i*37.5} stroke="#dfe2d8" strokeDasharray="4 5" /><text x="46" y={184-i*37.5} textAnchor="end" className="marketing-axis">{number(ceiling*i/4)}</text></g>)}
        {segments.map((segment, index) => segment.length > 1 && <g key={index}><polygon points={`${x(segment[0].date)},180 ${segment.map(d => `${x(d.date)},${y(d[metric])}`).join(' ')} ${x(segment[segment.length-1].date)},180`} fill="#b7c5a8" opacity=".32" /><polyline points={segment.map(d => `${x(d.date)},${y(d[metric])}`).join(' ')} fill="none" stroke="#678259" strokeWidth="3" /></g>)}
        {daily.map(d => <g key={d.date} tabIndex={0} role="button" aria-label={`${date(d.date)}: ${number(d[metric])} ${labels[metric]}`} onFocus={() => setSelected(d.date)} onBlur={() => setSelected(null)} onMouseEnter={() => setSelected(d.date)} onMouseLeave={() => setSelected(null)}><circle cx={x(d.date)} cy={y(d[metric])} r="11" fill="transparent" /><circle cx={x(d.date)} cy={y(d[metric])} r="4.5" fill="#fffdf8" stroke="#678259" strokeWidth="2" /></g>)}
        <text x="55" y="207" className="marketing-axis">{date(daily[0].date)}</text><text x="575" y="207" textAnchor="end" className="marketing-axis">{date(daily[daily.length-1].date)}</text>
      </svg>
      <p className="marketing-chart-tooltip" role="status">{active ? `${date(active.date)} · ${labels[metric]}: ${number(active[metric])}` : 'Passe o cursor ou use o teclado para ver cada dia.'}</p>
      <p className="marketing-chart-note">Dias sem registros aparecem como intervalos.</p>
      <details><summary>Ver dados diários</summary><ul>{daily.map(d => <li key={d.date}>{date(d.date)}: {number(d[metric])} {labels[metric].toLowerCase()}</li>)}</ul></details>
    </>}
  </section>;
}

export function SourceChart({ sources }: { sources: MarketingSummary['sources'] }) {
  const total = sources.reduce((sum, row) => sum + row.sessions, 0);
  let offset = 0;
  return <section className="marketing-chart-card"><h3>Origem dos acessos</h3>
    {sources.length === 0 || total === 0 ? <p>Nenhuma sessão entre as origens retornadas.</p> : <>
      <div className="marketing-donut"><svg viewBox="0 0 160 160" role="img" aria-label={`Distribuição das ${number(total)} sessões nas origens listadas`}>
        <circle cx="80" cy="80" r="58" fill="none" stroke="#eceee7" strokeWidth="23" />
        {sources.map((row, i) => { const portion = row.sessions / total; const previous = offset; offset += portion; return <circle key={i} cx="80" cy="80" r="58" fill="none" stroke={colors[i % colors.length]} strokeWidth="23" pathLength="100" strokeDasharray={`${portion * 100} ${100 - portion * 100}`} strokeDashoffset={-previous * 100} transform="rotate(-90 80 80)"><title>{row.source} / {row.medium}: {number(row.sessions)} sessões</title></circle>; })}
        <text x="80" y="77" textAnchor="middle" className="marketing-donut-total">{number(total)}</text><text x="80" y="96" textAnchor="middle" className="marketing-axis">sessões listadas</text>
      </svg></div>
      <ul className="marketing-legend">{sources.map((row, i) => <li key={i}><span><i style={{ background: colors[i % colors.length] }} />{row.source === '(direct)' && row.medium === '(none)' ? 'Acesso direto' : `${row.source} / ${row.medium}`}</span><strong>{(row.sessions / total * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% <small>({number(row.sessions)})</small></strong></li>)}</ul>
      <p className="marketing-chart-note">Percentuais entre as até 10 origens listadas, não do total de acessos.</p>
    </>}
  </section>;
}

export function CollectionChart({ collections }: { collections: MarketingSummary['collections'] }) {
  const max = Math.max(1, ...(collections ?? []).map(c => c.views));
  return <section className="marketing-chart-card"><h3>Coleções mais visitadas</h3>
    {collections === null ? <p>Não foi possível obter os dados das coleções agora.</p> : collections.length === 0 ? <p>Nenhum registro neste período.</p> : <ol className="marketing-bars">{collections.map((c, i) => <li key={c.id}><div><span>{c.name}</span><strong>{number(c.views)}</strong></div><div className="marketing-bar-track"><div style={{ width: `${c.views / max * 100}%`, background: colors[(i + 2) % colors.length] }} title={`${c.name}: ${number(c.views)} visitas`} /></div></li>)}</ol>}
  </section>;
}
