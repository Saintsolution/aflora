// Fixed destinations and report prevent the endpoint from becoming a generic proxy.
const PROJECT = 'https://pgzxphalazwsgizfsvkz.supabase.co';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REPORT_URL = 'https://analyticsdata.googleapis.com/v1beta/properties/567750520:runReport';
const REALTIME_URL = 'https://analyticsdata.googleapis.com/v1beta/properties/567750520:runRealtimeReport';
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
    let period, mode;
    try {
      const body = JSON.parse(event.body || '{}');
      if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(key => !['period', 'mode'].includes(key))) return reply(400, { error: 'invalid_request' });
      mode = body.mode ?? 'historical';
      if (!['historical', 'realtime'].includes(mode) || (mode === 'realtime' && body.period !== undefined)) return reply(400, { error: 'invalid_request' });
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
      if (mode === 'realtime') {
        try {
          const realtime = async (dimensions, metrics) => {
            const response = await fetchImpl(REALTIME_URL, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
              body: JSON.stringify({ minuteRanges: [{ startMinutesAgo: 29, endMinutesAgo: 0 }], dimensions: dimensions.map(name => ({ name })), metrics: metrics.map(name => ({ name })), limit: '1000' }),
              signal: AbortSignal.timeout(15000), redirect: 'error' });
            console.info('[analytics-summary] realtime', response.status);
            if (!response.ok) throw new Error('upstream');
            const data = await response.json();
            if (!Array.isArray(data.metricHeaders) || data.metricHeaders.length !== metrics.length || !data.metricHeaders.every((h, i) => h.name === metrics[i])
              || (dimensions.length && (!Array.isArray(data.dimensionHeaders) || data.dimensionHeaders.length !== dimensions.length || !data.dimensionHeaders.every((h, i) => h.name === dimensions[i])))
              || (data.rows !== undefined && !Array.isArray(data.rows))) throw new Error('invalid');
            const rows = data.rows ?? [];
            if (!Number.isSafeInteger(data.rowCount ?? 0) || (data.rowCount ?? 0) !== rows.length || rows.length > 1000) throw new Error('incomplete');
            return rows.map(row => {
              const dims = row.dimensionValues?.map(d => d.value) ?? [], values = row.metricValues?.map(v => v.value);
              if (dims.length !== dimensions.length || dims.some(v => typeof v !== 'string' || v.length > 500) || !Array.isArray(values) || values.length !== metrics.length || values.some(v => typeof v !== 'string' || !/^\d+$/.test(v) || !Number.isSafeInteger(Number(v)))) throw new Error('invalid');
              return { dims, values: values.map(Number) };
            });
          };
          const [totals, events] = await Promise.all([realtime([], ['activeUsers', 'screenPageViews']), realtime(['eventName'], ['eventCount'])]);
          if (totals.length > 1) throw new Error('invalid');
          const counts = { item_impression: 0, collection_view: 0, store_click: 0 };
          for (const row of events) if (Object.hasOwn(counts, row.dims[0])) {
            counts[row.dims[0]] += row.values[0];
            if (!Number.isSafeInteger(counts[row.dims[0]])) throw new Error('invalid');
          }
          return reply(200, { ok: true, activeUsers: totals[0]?.values[0] ?? 0, views: totals[0]?.values[1] ?? 0,
            impressions: counts.item_impression, collections: counts.collection_view, storeClicks: counts.store_click });
        } catch { console.info('[analytics-summary] realtime unavailable'); return reply(502, { error: 'analytics_upstream_failed' }); }
      }
      const runReport = async (stage, dimensions, metrics, limit, eventNames, dateRange = { startDate: start, endDate: 'today' }) => {
        const response = await fetchImpl(REPORT_URL, {
          method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ dateRanges: [dateRange], metrics: metrics.map(name => ({ name })),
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
        let malformed = 0;
        const parsed = [];
        for (const row of rows) {
          const values = Array.isArray(row?.metricValues) ? row.metricValues.map(item => item?.value) : null;
          const dims = Array.isArray(row?.dimensionValues) ? row.dimensionValues.map(item => item?.value) : [];
          if (!Array.isArray(values) || values.length !== metrics.length || values.some(v => typeof v !== 'string' || !/^\d+$/.test(v) || !Number.isSafeInteger(Number(v)))
            || dims.length !== dimensions.length || dims.some(v => typeof v !== 'string' || v.length > 500)) {
            if (stage !== 'videos') throw new Error('invalid_report');
            malformed++; continue;
          }
          parsed.push({ dims, values: values.map(Number) });
        }
        return { data, rows: parsed, malformed };
      };
      const [total, daily, sources] = await Promise.all([
        runReport('totals', [], METRICS),
        runReport('daily', ['date'], METRICS),
        runReport('sources', ['sessionSource', 'sessionMedium'], ['sessions'], 10),
      ]);
      if (total.rows.length > 1 || daily.rows.length > 90 || daily.rows.some(row => !/^\d{8}$/.test(row.dims[0]))) throw new Error('invalid_report');
      const values = total.rows[0]?.values ?? [0, 0, 0];
      let previous = null;
      if (period !== 'today' && total.rows.length === 1 && !total.data.metadata?.subjectToThresholding) {
        const days = Number(period);
        try {
          const report = await runReport('previous', [], METRICS, undefined, undefined, { startDate: `${2 * days - 1}daysAgo`, endDate: `${days}daysAgo` });
          if (report.rows.length === 1 && !report.data.metadata?.subjectToThresholding) {
            const [visitors, sessions, views] = report.rows[0].values;
            previous = { visitors, sessions, views };
          }
        } catch { console.info('[analytics-summary] previous unavailable'); }
      }
      // Custom dimensions must be registered in GA4. A missing dimension must not
      // make the existing overview unavailable or be represented as zero.
      const optional = async (stage, dims, events) => {
        try {
          const report = await runReport(stage, dims, ['eventCount'], 10000, events);
          if (report.data.rowCount > report.rows.length + report.malformed) throw new Error('incomplete_report');
          return report;
        } catch { console.info('[analytics-summary]', stage, 'unavailable'); return null; }
      };
      const acquisitionDimensions = ['sessionSource', 'sessionMedium', 'sessionCampaignName', 'sessionManualAdContent'];
      const optionalAcquisition = async (stage, metrics, events) => {
        try {
          const report = await runReport(stage, acquisitionDimensions, metrics, 10000, events);
          if (report.data.rowCount > report.rows.length) throw new Error('incomplete_report');
          return report;
        } catch { console.info('[analytics-summary]', stage, 'unavailable'); return null; }
      };
      const [productReport, collectionReport, storeReport, videoReport, acquisitionReport, acquisitionClicks] = await Promise.all([
        optional('products', ['eventName', 'customEvent:item_id', 'customEvent:item_name'], ['item_impression', 'item_click']),
        optional('collections', ['eventName', 'customEvent:collection_id', 'customEvent:collection_name'], ['collection_view']),
        optional('store_clicks', ['eventName'], ['store_click']),
        optional('videos', ['eventName', 'customEvent:video_id', 'customEvent:video_title', 'customEvent:video_percent'], ['video_start', 'video_progress', 'video_complete', 'cta_impression', 'cta_click']),
        optionalAcquisition('acquisition', ['totalUsers', 'sessions', 'engagedSessions']),
        optionalAcquisition('acquisition_clicks', ['eventCount'], ['store_click']),
      ]);
      const productsById = new Map();
      let productsAccepted = 0;
      for (const row of productReport?.rows ?? []) {
        const [event, id, name] = row.dims;
        if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) || !['item_impression', 'item_click'].includes(event)) continue;
        productsAccepted++;
        const key = id.toLowerCase(), product = productsById.get(key) ?? { id: key, name, impressions: 0, clicks: 0 };
        product[event === 'item_impression' ? 'impressions' : 'clicks'] += row.values[0];
        productsById.set(key, product);
      }
      if (productReport) console.info('[analytics-summary] products rows', { received: productReport.data.rows?.length ?? 0, accepted: productsAccepted, discarded: (productReport.data.rows?.length ?? 0) - productsAccepted });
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
      const videoEvents = { video_start: 'plays', video_complete: 'completions', cta_impression: 'ctaImpressions', cta_click: 'ctaClicks' };
      const videosById = new Map();
      let videosDiscarded = videoReport?.malformed ?? 0;
      let videosAccepted = 0;
      for (const row of videoReport?.rows ?? []) {
        const [event, id, title, percent] = row.dims;
        if (!id || id === '(not set)' || !title || title === '(not set)' || (event === 'video_progress' && !['25', '50', '75'].includes(percent))) { videosDiscarded++; continue; }
        if (!(event in videoEvents) && event !== 'video_progress') { videosDiscarded++; continue; }
        const video = videosById.get(id) ?? { id, title, plays: 0, progress25: 0, progress50: 0, progress75: 0, completions: 0, ctaImpressions: 0, ctaClicks: 0 };
        const field = event === 'video_progress' ? `progress${percent}` : videoEvents[event];
        const next = video[field] + row.values[0];
        if (!Number.isSafeInteger(next)) { videosDiscarded++; continue; }
        video[field] = next; videosAccepted++;
        videosById.set(id, video);
      }
      if (videoReport) console.info('[analytics-summary] videos rows', { received: videoReport.data.rows?.length ?? 0, accepted: videosAccepted, discarded: videosDiscarded });
      const videoPartial = Boolean(videoReport && videosDiscarded);
      const videos = videoReport ? [...videosById.values()].map(video => ({ ...video,
        completionRate: video.plays ? video.completions / video.plays : null,
        clickRate: video.ctaImpressions ? video.ctaClicks / video.ctaImpressions : null,
      })).sort((a, b) => b.plays - a.plays) : null;
      const clicksUsable = acquisitionClicks && !acquisitionClicks.data.metadata?.subjectToThresholding;
      const clickCounts = new Map();
      if (clicksUsable) for (const row of acquisitionClicks.rows) {
        const key = JSON.stringify(row.dims);
        clickCounts.set(key, (clickCounts.get(key) ?? 0) + row.values[0]);
      }
      const acquisition = acquisitionReport ? acquisitionReport.rows.map(({ dims, values: v }) => ({
        source: dims[0], medium: dims[1], campaign: dims[2], content: dims[3],
        visitors: v[0], sessions: v[1], engagedSessions: v[2], engagementRate: v[1] ? v[2] / v[1] : null,
        storeClicks: clicksUsable ? (clickCounts.get(JSON.stringify(dims)) ?? 0) : null,
      })) : null;
      return reply(200, { ok: true, period: { start, end: 'today', timeZone: total.data.metadata?.timeZone ?? null },
        visitors: values[0], sessions: values[1], views: values[2],
        daily: daily.rows.map(({ dims, values: v }) => ({ date: dims[0], visitors: v[0], sessions: v[1], views: v[2] })).sort((a, b) => a.date.localeCompare(b.date)),
        sources: sources.rows.map(({ dims, values: v }) => ({ source: dims[0], medium: dims[1], sessions: v[0] })),
        products, collections, storeClicks, videos, videoPartial, acquisition, previous,
        subjectToThresholding: [total, daily, sources, productReport, collectionReport, storeReport, videoReport, acquisitionReport, acquisitionClicks].some(report => report?.data.metadata?.subjectToThresholding === true) });
    } catch { console.info('[analytics-summary] report error'); return reply(502, { error: 'analytics_upstream_failed' }); }
  };
}

export const handler = createAnalyticsSummary();
