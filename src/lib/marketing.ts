export type MarketingPeriod = 'today' | '7' | '30' | '90';
export type MarketingSummary = {
  visitors: number; sessions: number; views: number;
  daily: { date: string; visitors: number; sessions: number; views: number }[];
  sources: { source: string; medium: string; sessions: number }[];
  products: { id: string; name: string; impressions: number; clicks: number; ctr: number | null }[] | null;
  collections: { id: string; name: string; views: number }[] | null;
  storeClicks: number | null;
  videos: { id: string; title: string; plays: number; progress25: number; progress50: number; progress75: number; completions: number; ctaImpressions: number; ctaClicks: number; completionRate: number | null; clickRate: number | null }[] | null;
  acquisition: { source: string; medium: string; campaign: string; content: string; visitors: number; sessions: number; engagedSessions: number; engagementRate: number | null; storeClicks: number | null }[] | null;
  previous: { visitors: number; sessions: number; views: number } | null;
  videoPartial: boolean;
  subjectToThresholding: boolean;
  period: { start: string; end: 'today'; timeZone: string | null };
};
const starts: Record<MarketingPeriod, string> = { today: 'today', '7': '6daysAgo', '30': '29daysAgo', '90': '89daysAgo' };
const count = (n: unknown) => Number.isSafeInteger(n) && (n as number) >= 0;
export async function fetchMarketingSummary(token: string, signal: AbortSignal, period: MarketingPeriod = '7'): Promise<MarketingSummary> {
  const response = await fetch('/.netlify/functions/analytics-summary', {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ period }), signal,
  });
  if (response.status === 401) throw new Error('session');
  if (response.status === 403) throw new Error('access');
  if (!response.ok) throw new Error('unavailable');
  const data = await response.json();
  if (data?.ok !== true || !(data.previous === null || (data.previous && ['visitors', 'sessions', 'views'].every(key => count(data.previous[key])))) || typeof data.videoPartial !== 'boolean' || !['visitors', 'sessions', 'views'].every(key => count(data[key]))
    || typeof data.subjectToThresholding !== 'boolean' || data.period?.start !== starts[period] || data.period?.end !== 'today'
    || (data.period.timeZone !== null && typeof data.period.timeZone !== 'string')
    || !Array.isArray(data.daily) || data.daily.length > 90 || !data.daily.every((d: MarketingSummary['daily'][number]) => /^\d{8}$/.test(d.date) && count(d.visitors) && count(d.sessions) && count(d.views))
    || !(data.acquisition === null || (Array.isArray(data.acquisition) && data.acquisition.every((a: NonNullable<MarketingSummary['acquisition']>[number]) => a && ['source','medium','campaign','content'].every(k => typeof a[k as keyof typeof a] === 'string') && count(a.visitors) && count(a.sessions) && count(a.engagedSessions) && (a.storeClicks === null || count(a.storeClicks)) && (a.engagementRate === null || (typeof a.engagementRate === 'number' && Number.isFinite(a.engagementRate) && a.engagementRate >= 0)))))
    || !(data.videos === null || (Array.isArray(data.videos) && data.videos.every((v: MarketingSummary['videos'] extends (infer T)[] | null ? T : never) => v && typeof v.id === 'string' && typeof v.title === 'string' && ['plays','progress25','progress50','progress75','completions','ctaImpressions','ctaClicks'].every(k => count(v[k as keyof typeof v])) && [v.completionRate, v.clickRate].every(r => r === null || (typeof r === 'number' && Number.isFinite(r) && r >= 0)))))
    || !(data.storeClicks === null || count(data.storeClicks))
    || !(data.products === null || (Array.isArray(data.products) && data.products.every((p: MarketingSummary['products'] extends (infer T)[] | null ? T : never) => typeof p.id === 'string' && typeof p.name === 'string' && count(p.impressions) && count(p.clicks) && (p.ctr === null || (typeof p.ctr === 'number' && Number.isFinite(p.ctr) && p.ctr >= 0)))))
    || !(data.collections === null || (Array.isArray(data.collections) && data.collections.every((c: { id: unknown; name: unknown; views: unknown }) => typeof c.id === 'string' && typeof c.name === 'string' && count(c.views))))
    || !Array.isArray(data.sources) || data.sources.length > 10 || !data.sources.every((s: MarketingSummary['sources'][number]) => typeof s.source === 'string' && typeof s.medium === 'string' && count(s.sessions))) throw new Error('unavailable');
  return data as MarketingSummary;
}

export type RealtimeSummary = { activeUsers: number; views: number; impressions: number; collections: number; storeClicks: number };
export async function fetchRealtimeSummary(token: string, signal: AbortSignal): Promise<RealtimeSummary> {
  const response = await fetch('/.netlify/functions/analytics-summary', { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'realtime' }), signal });
  if (response.status === 401) throw new Error('session');
  if (response.status === 403) throw new Error('access');
  if (!response.ok) throw new Error('unavailable');
  const data = await response.json();
  if (data?.ok !== true || !['activeUsers', 'views', 'impressions', 'collections', 'storeClicks'].every(key => count(data[key]))) throw new Error('unavailable');
  return data as RealtimeSummary;
}
