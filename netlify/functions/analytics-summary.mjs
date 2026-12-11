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
    let period;
    try {
      const body = JSON.parse(event.body || '{}');
      if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(key => key !== 'period')) return reply(400, { error: 'invalid_request' });
      period = body.period ?? '7';
      if (!['today', '7', '30', '90'].includes(period)) return reply(400, { error: 'invalid_request' });
    } catch { return reply(400, { error: 'invalid_request' }); }
    const start = { today: 'today', '7': '6daysAgo', '30': '29daysAgo', '90': '89daysAgo' }[period];
    const base = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
    const key = env.SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY;
    if (base?.replace(/\/$/, '') !== PROJECT || !key?.startsWith('sb_publishable_')) return reply(503, { error: 'analytics_not_configured' });

    try {
      const authHeaders = { apikey: key, Authorization: headers.authorization, 'Content-Type': 'application/json' };
      const authOptions = { headers: authHeaders, signal: AbortSignal.timeout(8000), redirect: 'error' };
      const userResponse = await fetchImpl(`${PROJECT}/auth/v1/user`, authOptions);
      console.info('[analytics-summary] auth_user', userResponse.status);
      if (userResponse.status === 401 || userResponse.status === 403) return reply(401, { error: 'authentication_required' });
      if (!userResponse.ok) return reply(503, { error: 'authorization_unavailable' });
      if (!(await userResponse.json())?.id) return reply(401, { error: 'authentication_required' });
      const roleResponse = await fetchImpl(`${PROJECT}/rest/v1/rpc/is_admin`, { ...authOptions, method: 'POST', body: '{}' });
      console.info('[analytics-summary] auth_admin', roleResponse.status);
      if (!roleResponse.ok) return reply(503, { error: 'authorization_unavailable' });
      if (await roleResponse.json() !== true) return reply(403, { error: 'admin_required' });
    } catch { console.info('[analytics-summary] authorization error'); return reply(503, { error: 'authorization_unavailable' }); }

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
      console.info('[analytics-summary] oauth', tokenResponse.status);
      if (!tokenResponse.ok) return reply(502, { error: 'analytics_upstream_failed' });
      const token = (await tokenResponse.json())?.access_token;
      if (typeof token !== 'string' || !token || /\s/.test(token)) return reply(502, { error: 'analytics_upstream_failed' });
      const runReport = async (stage, dimensions, metrics, limit, eventNames) => {
        const response = await fetchImpl(REPORT_URL, {
          method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ dateRanges: [{ startDate: start, endDate: 'today' }], metrics: metrics.map(name => ({ name })),
            ...(dimensions.length ? { dimensions: dimensions.map(name => ({ name })) } : {}),
            ...(limit ? { limit: String(limit), orderBys: [{ metric: { metricName: metrics[0] }, desc: true }] } : {}),
            ...(eventNames ? { dimensionFilter: { filter: { fieldName: 'eventName', inListFilter: { values: eventNames } } } } : {}) }),
          signal: AbortSignal.timeout(15000), redirect: 'error',
        });
        console.info('[analytics-summary]', stage, response.status);
        if (!response.ok) throw new Error('upstream');
        const data = await response.json();
        if (!Array.isArray(data.metricHeaders) || data.metricHeaders.length !== metrics.length || !data.metricHeaders.every((h, i) => h.name === metrics[i])
          || (dimensions.length && (!Array.isArray(data.dimensionHeaders) || data.dimensionHeaders.length !== dimensions.length || !data.dimensionHeaders.every((h, i) => h.name === dimensions[i])))
          || (data.rows !== undefined && !Array.isArray(data.rows))) throw new Error('invalid_report');
        const rows = data.rows ?? [];
        if (!Number.isSafeInteger(data.rowCount ?? 0) || (data.rowCount ?? 0) < rows.length || (!limit && (data.rowCount ?? 0) !== rows.length) || (limit && rows.length > limit)) throw new Error('invalid_report');
        const parsed = rows.map(row => {
          const values = row.metricValues?.map(item => item.value);
          const dims = row.dimensionValues?.map(item => item.value) ?? [];
          if (!Array.isArray(values) || values.length !== metrics.length || values.some(v => typeof v !== 'string' || !/^\d+$/.test(v) || !Number.isSafeInteger(Number(v)))
            || dims.length !== dimensions.length || dims.some(v => typeof v !== 'string' || v.length > 500)) throw new Error('invalid_report');
          return { dims, values: values.map(Number) };
        });
        return { data, rows: parsed };
      };
      const [total, daily, sources] = await Promise.all([
        runReport('totals', [], METRICS),
        runReport('daily', ['date'], METRICS),
        runReport('sources', ['sessionSource', 'sessionMedium'], ['sessions'], 10),
      ]);
      if (total.rows.length > 1 || daily.rows.length > 90 || daily.rows.some(row => !/^\d{8}$/.test(row.dims[0]))) throw new Error('invalid_report');
      const values = total.rows[0]?.values ?? [0, 0, 0];
      // Custom dimensions must be registered in GA4. A missing dimension must not
      // make the existing overview unavailable or be represented as zero.
      const optional = async (stage, dims, events) => {
        try {
          const report = await runReport(stage, dims, ['eventCount'], 10000, events);
          if (report.data.rowCount > report.rows.length) throw new Error('incomplete_report');
          return report;
        } catch { console.info('[analytics-summary]', stage, 'unavailable'); return null; }
      };
      const [productReport, collectionReport, storeReport] = await Promise.all([
        optional('products', ['eventName', 'customEvent:item_id', 'customEvent:item_name'], ['item_impression', 'item_click']),
        optional('collections', ['eventName', 'customEvent:collection_id', 'customEvent:collection_name'], ['collection_view']),
        optional('store_clicks', ['eventName'], ['store_click']),
      ]);
      const productsById = new Map();
      for (const row of productReport?.rows ?? []) {
        const [event, id, name] = row.dims;
        if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) || !['item_impression', 'item_click'].includes(event)) continue;
        const key = id.toLowerCase(), product = productsById.get(key) ?? { id: key, name, impressions: 0, clicks: 0 };
        product[event === 'item_impression' ? 'impressions' : 'clicks'] += row.values[0];
        productsById.set(key, product);
      }
      const products = productReport ? [...productsById.values()].map(p => ({ ...p, ctr: p.impressions ? p.clicks / p.impressions : null })).sort ( (a,b) => b.impressions - a.impressions || b.clicks - a.clicks ) : null;
      const collectionsById = new Map();
      for (const row of collectionReport?.rows ?? []) {
        const [event, id, name] = row.dims;
        if (event !== 'collection_view' || !id || id === '(not set)') continue;
        const current = collectionsById.get(id) ?? { id, name, views: 0 };
        current.views += row.values[0]; collectionsById.set(id, current);
      }
      const collections = collectionReport ? [...collectionsById.values()].sort((a,b) => b.views - a.views) : null;
      const storeClicks = storeReport ? storeReport.rows.filter(row => row.dims[0] === 'store_click').reduce((sum, row) => sum + row.values[0], 0) : null;
      return reply(200, { ok: true, period: { start, end: 'today', timeZone: total.data.metadata?.timeZone ?? null },
        visitors: values[0], sessions: values[1], views: values[2],
        daily: daily.rows.map(({ dims, values: v }) => ({ date: dims[0], visitors: v[0], sessions: v[1], views: v[2] })).sort((a, b) => a.date.localeCompare(b.date)),
        sources: sources.rows.map(({ dims, values: v }) => ({ source: dims[0], medium: dims[1], sessions: v[0] })),
        products, collections, storeClicks,
        subjectToThresholding: [total, daily, sources, productReport, collectionReport, storeReport].some(report => report?.data.metadata?.subjectToThresholding === true) });
    } catch { console.info('[analytics-summary] report error'); return reply(502, { error: 'analytics_upstream_failed' }); }
  };
}

export const handler = createAnalyticsSummary();
