// Fixed destinations and report prevent the endpoint from becoming a generic proxy.
const PROJECT = 'https://pgzxphalazwsgizfsvkz.supabase.co';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REPORT_URL = 'https://analyticsdata.googleapis.com/v1beta/properties/567750520:runReport';
const METRICS = ['totalUsers', 'sessions', 'screenPageViews'];
const reply = (statusCode, body) => ({ statusCode, headers: {
  'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
}, body: JSON.stringify(body) });
export function createAnalyticsSummary({ env = process.env, fetchImpl = fetch } = {}) {
  return async (event) => {
    if (event.httpMethod !== 'POST') return reply(405, { error: 'method_not_allowed' });
    const headers = Object.fromEntries(Object.entries(event.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
    const origins = new Set(['https://aflorapreservada.com.br', 'https://www.aflorapreservada.com.br', 'https://atelieaflora.netlify.app']);
    if (env.NETLIFY_DEV === 'true') for (const host of ['localhost', '127.0.0.1']) for (const port of [5173, 5174]) origins.add(`http://${host}:${port}`);
    if (!origins.has(headers.origin)) return reply(403, { error: 'forbidden_origin' });
    if (!/^Bearer [A-Za-z0-9_.-]+$/.test(headers.authorization ?? '')) return reply(401, { error: 'authentication_required' });
    if (!headers['content-type']?.startsWith('application/json') || event.isBase64Encoded || (event.body?.length ?? 0) > 100) return reply(400, { error: 'invalid_request' });
    try {
      const body = JSON.parse(event.body || '{}');
      if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length) return reply(400, { error: 'invalid_request' });
    } catch { return reply(400, { error: 'invalid_request' }); }
    const base = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
    const key = env.SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY;
    if (base?.replace(/\/$/, '') !== PROJECT || !key?.startsWith('sb_publishable_')) return reply(503, { error: 'analytics_not_configured' });

    try {
      const authHeaders = { apikey: key, Authorization: headers.authorization, 'Content-Type': 'application/json' };
      const authOptions = { headers: authHeaders, signal: AbortSignal.timeout(8000), redirect: 'error' };
      const userResponse = await fetchImpl(`${PROJECT}/auth/v1/user`, authOptions);
      if (userResponse.status === 401 || userResponse.status === 403) return reply(401, { error: 'authentication_required' });
      if (!userResponse.ok) return reply(503, { error: 'authorization_unavailable' });
      if (!(await userResponse.json())?.id) return reply(401, { error: 'authentication_required' });
      const roleResponse = await fetchImpl(`${PROJECT}/rest/v1/rpc/is_admin`, { ...authOptions, method: 'POST', body: '{}' });
      if (!roleResponse.ok) return reply(503, { error: 'authorization_unavailable' });
      if (await roleResponse.json() !== true) return reply(403, { error: 'admin_required' });
    } catch { return reply(503, { error: 'authorization_unavailable' }); }

    const clientId = env.AFLORA_GA_CLIENT_ID;
    const clientSecret = env.AFLORA_GA_CLIENT_SECRET;
    const refreshToken = env.AFLORA_GA_REFRESH_TOKEN;
    if (!clientId || !clientSecret || !refreshToken) return reply(503, { error: 'analytics_not_configured' });
    try {
      const tokenResponse = await fetchImpl(TOKEN_URL, {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'refresh_token', client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken }).toString(),
        signal: AbortSignal.timeout(10000), redirect: 'error',
      });
      if (!tokenResponse.ok) return reply(502, { error: 'analytics_upstream_failed' });
      const token = (await tokenResponse.json())?.access_token;
      if (typeof token !== 'string' || !token || /\s/.test(token)) return reply(502, { error: 'analytics_upstream_failed' });
      const reportResponse = await fetchImpl(REPORT_URL, {
        method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ dateRanges: [{ startDate: '6daysAgo', endDate: 'today' }], metrics: METRICS.map(name => ({ name })) }),
        signal: AbortSignal.timeout(15000), redirect: 'error',
      });
      if (!reportResponse.ok) return reply(502, { error: 'analytics_upstream_failed' });
      const report = await reportResponse.json();
      if (!Array.isArray(report.metricHeaders) || report.metricHeaders.length !== METRICS.length
        || !report.metricHeaders.every((header, index) => header.name === METRICS[index])
        || ![undefined, 0, 1].includes(report.rowCount)
        || (report.rows !== undefined && (!Array.isArray(report.rows) || report.rows.length > 1))) throw new Error('invalid_report');
      const rows = report.rows ?? [];
      if ((report.rowCount ?? 0) !== rows.length) throw new Error('invalid_report');
      const values = rows.length ? rows[0].metricValues?.map(item => item.value) : ['0', '0', '0'];
      if (!Array.isArray(values) || values.length !== 3 || values.some(v => typeof v !== 'string' || !/^\d+$/.test(v) || !Number.isSafeInteger(Number(v)))) throw new Error('invalid_report');
      return reply(200, { ok: true, period: { start: '6daysAgo', end: 'today', timeZone: report.metadata?.timeZone ?? null },
        visitors: Number(values[0]), sessions: Number(values[1]), views: Number(values[2]),
        subjectToThresholding: report.metadata?.subjectToThresholding === true });
    } catch { return reply(502, { error: 'analytics_upstream_failed' }); }
  };
}

export const handler = createAnalyticsSummary();
