/** Only known public paths are eligible for analytics. Unknown paths are private by default. */
const publicPaths = new Set(['/', '/historia', '/caderno', '/colecoes', '/contato', '/privacidade', '/video01', '/video02', '/video03', '/video04']);
const allowedCollections = new Set(['agua', 'terra', 'fogo', 'ar', 'fe', 'casa', 'sem_colecao']);
const utmKeys = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'] as const;

export function isPublicAnalyticsPath(pathname: string): boolean {
  return publicPaths.has(pathname);
}

/** Only predefined channel names and controlled Aflora campaign/video IDs are accepted. */
function safeCampaignValue(value: string): boolean {
  const normalized = value.toLowerCase();
  return /^(google|instagram|facebook|whatsapp|chatgpt\.com|qr|qrcode|email|social|organic|cpc|video|direct|none)$/.test(normalized)
    || /^video0[1-4]$/.test(normalized)
    || /^aflora_(video0[1-4]|campanha_[a-z]{1,16}_[0-9]{1,4})$/.test(normalized);
}

export function sanitizeAnalyticsUrl(raw: string, origin: string): string | null {
  let url: URL;
  try { url = new URL(raw, origin); } catch { return null; }
  if (url.origin !== origin || !isPublicAnalyticsPath(url.pathname)) return null;
  const result = new URL(url.pathname, origin);
  if (url.pathname === '/colecoes') {
    for (const key of ['colecao', 'elemento']) {
      const value = url.searchParams.get(key)?.toLowerCase();
      if (value && allowedCollections.has(value)) result.searchParams.set(key, value);
    }
  }
  if (url.pathname === '/colecoes' && url.hash === '#pecas-sem-colecao') result.hash = url.hash;
  for (const key of utmKeys) {
    const value = url.searchParams.get(key);
    if (value && safeCampaignValue(value)) result.searchParams.set(key, value);
  }
  return result.href;
}

/** Keep Tag Assistant's numeric marker in the browser only, never in analytics fields. */
export function sanitizePublicBrowserUrl(raw: string, origin: string): string | null {
  const safe = sanitizeAnalyticsUrl(raw, origin);
  if (!safe) return null;
  const original = new URL(raw, origin);
  const debug = original.searchParams.getAll('gtm_debug');
  const result = new URL(safe);
  if (debug.length === 1 && /^\d{1,20}$/.test(debug[0])) result.searchParams.set('gtm_debug', debug[0]);
  return result.href;
}
