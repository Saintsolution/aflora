import { isPublicAnalyticsPath, sanitizeAnalyticsUrl, sanitizePublicBrowserUrl } from './sanitize';

type Value = string | number | null;
export type MetricsData = Record<string, Value>;
type DataLayerEntry = Record<string, unknown> | IArguments;
declare global { interface Window { dataLayer?: DataLayerEntry[]; [key: `ga-disable-${string}`]: unknown } }
const key = 'aflora_analytics_consent';
const fields = ['collection_id','collection_name','item_id','item_name','item_list_name','video_id','video_title','video_percent','cta_id'];
const titles: Record<string, string> = { '/': 'Aflora', '/historia':'História', '/caderno':'Caderno', '/colecoes':'Coleções', '/contato':'Contato', '/video01':'Modelo Negra', '/video02':'Canoa', '/video03':'Modelo Branca', '/video04':'Presente', '/privacidade':'Privacidade' };
let loaded = false;
let baseReady = false;
const pending: Record<string, unknown>[] = [];
let lastPage = '';
let previousPage = '';
let lastCollection = '';
const impressions = new Set<string>();
const eventName = 'aflora-consent-change';

export function getConsent(): 'accepted' | 'rejected' | null {
  try { const value = localStorage.getItem(key); return value === 'accepted' || value === 'rejected' ? value : null; } catch { return null; }
}
export function subscribeConsent(callback: () => void) { window.addEventListener(eventName, callback); return () => window.removeEventListener(eventName, callback); }
export function isMetricsLoaded() { return loaded; }
export function isolatePrivateContext() {
  if (!loaded) return;
  window['ga-disable-G-6BSG28MYMM'] = true;
  location.reload();
}
function layer(...args: unknown[]) {
  window.dataLayer = window.dataLayer || [];
  void args;
  // Google Tag Manager expects the gtag arguments object.
  // eslint-disable-next-line prefer-rest-params
  window.dataLayer.push(arguments);
}
function validContext() {
  const safe = sanitizeAnalyticsUrl(location.href, location.origin);
  // Tag Assistant uses a numeric gtm_debug parameter; it is not sent as page_location.
  const candidate = new URL(location.href);
  if (candidate.searchParams.has('gtm_debug')) {
    const debug = candidate.searchParams.getAll('gtm_debug');
    if (debug.length !== 1 || !/^\d{1,20}$/.test(debug[0])) return false;
    candidate.searchParams.delete('gtm_debug');
  }
  return safe !== null && safe === candidate.href;
}
function cleanPublicLocation() {
  const safe = sanitizePublicBrowserUrl(location.href, location.origin);
  if (!safe) return false;
  try {
    if (safe !== location.href) window.history.replaceState(window.history.state, '', safe);
    return validContext();
  } catch { return false; }
}
export function startMetrics() {
  if (loaded || getConsent() !== 'accepted' || !cleanPublicLocation()) return false;
  const locationValue = sanitizeAnalyticsUrl(location.href, location.origin)!;
  const context = { page_location: locationValue, page_title: titles[location.pathname] || 'Aflora', page_referrer: '', page_id: location.pathname };
  window['ga-disable-G-6BSG28MYMM'] = false;
  layer('consent', 'default', { analytics_storage:'denied', ad_storage:'denied', ad_user_data:'denied', ad_personalization:'denied' });
  layer('consent', 'update', { analytics_storage:'granted', ad_storage:'denied', ad_user_data:'denied', ad_personalization:'denied' });
  layer('set', context);
  window.dataLayer!.push(context);
  window.dataLayer!.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
  window.dataLayer!.push({ ...context, event:'aflora_analytics_ready', eventCallback: () => { baseReady = true; if (getConsent() === 'accepted' && validContext()) for (const item of pending.splice(0)) window.dataLayer!.push(item); else pending.length = 0; } });
  const script = document.createElement('script'); script.async = true; script.src = 'https://www.googletagmanager.com/gtm.js?id=GTM-PR98J939'; document.head.appendChild(script);
  loaded = true;
  return true;
}
export function setConsent(value: 'accepted' | 'rejected') {
  try { localStorage.setItem(key, value); } catch { /* consent cannot persist */ }
  if (value === 'rejected' && loaded) {
    window['ga-disable-G-6BSG28MYMM'] = true;
    layer('consent','update',{ analytics_storage:'denied', ad_storage:'denied', ad_user_data:'denied', ad_personalization:'denied' });
    location.reload();
    return;
  }
  window.dispatchEvent(new Event(eventName));
}
export function track(event: string, data: MetricsData = {}) {
  if (!loaded && getConsent() === 'accepted') trackPage();
  if (!loaded || getConsent() !== 'accepted' || !validContext() || !isPublicAnalyticsPath(location.pathname)) return false;
  const clean: MetricsData = Object.fromEntries(fields.map(field => [field, null]));
  for (const [field, value] of Object.entries(data)) if (fields.includes(field)) clean[field] = value;
  const entry = { ...clean, page_location: sanitizeAnalyticsUrl(location.href, location.origin), page_title: titles[location.pathname] || 'Aflora', page_referrer: previousPage, page_id: location.pathname, event: `aflora_${event}` };
  if (baseReady) window.dataLayer!.push(entry); else pending.push(entry);
  return true;
}
export function trackPage() {
  if (!startMetrics() && !loaded) return;
  if (!validContext()) return;
  const page = location.pathname;
  if (page === lastPage) return;
  previousPage = lastPage ? new URL(lastPage, location.origin).href : '';
  lastPage = page; lastCollection = ''; impressions.clear();
  layer('set', { page_location: sanitizeAnalyticsUrl(location.href, location.origin), page_title: titles[page] || 'Aflora', page_referrer: previousPage });
  track('page_view');
}
export function trackImpressionOnce(id: string, data: MetricsData) {
  if (impressions.has(id)) return;
  if (track('item_impression', data)) impressions.add(id);
}

// Back/forward can enter a private or unsanitized URL without using navigateTo.
if (typeof window !== 'undefined') {
  const isolateUnsafeLocation = () => {
    if (loaded && !validContext()) {
      window['ga-disable-G-6BSG28MYMM'] = true;
      // A private URL (including recovery credentials) must never be rewritten.
      // A dirty public history entry is cleaned before reloading into a fresh context.
      cleanPublicLocation();
      location.reload();
    }
  };
  window.addEventListener('popstate', isolateUnsafeLocation);
  window.addEventListener('hashchange', isolateUnsafeLocation);
}

export function trackCollection(id: string, name: string) {
  // Child effects may run before the App's page effect on navigation.
  // Establish the new page before checking or recording its collection.
  trackPage();
  if (id === lastCollection) return;
  if (track('collection_view', { collection_id: id, collection_name: name })) lastCollection = id;
}
