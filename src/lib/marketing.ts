export type MarketingSummary = {
  visitors: number;
  sessions: number;
  views: number;
  subjectToThresholding: boolean;
  period: { start: '6daysAgo'; end: 'today'; timeZone: string | null };
};

export async function fetchMarketingSummary(token: string, signal: AbortSignal): Promise<MarketingSummary> {
  const response = await fetch('/.netlify/functions/analytics-summary', {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: '{}', signal,
  });
  if (response.status === 401) throw new Error('session');
  if (response.status === 403) throw new Error('access');
  if (!response.ok) throw new Error('unavailable');
  const data = await response.json();
  if (data?.ok !== true || !['visitors', 'sessions', 'views'].every(key => Number.isSafeInteger(data[key]) && data[key] >= 0)
    || typeof data.subjectToThresholding !== 'boolean' || data.period?.start !== '6daysAgo' || data.period?.end !== 'today'
    || (data.period.timeZone !== null && typeof data.period.timeZone !== 'string')) throw new Error('unavailable');
  return data as MarketingSummary;
}
