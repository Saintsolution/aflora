import { isMetricsLoaded } from '../lib/analytics/metrics';
import { sanitizePublicBrowserUrl } from '../lib/analytics/sanitize';
export function scrollToId(id: string) {
  document
    .getElementById(id)
    ?.scrollIntoView({
      behavior: 'smooth',
    });
}

export function navigateTo(target: string) {
  if (target.startsWith('#')) {
    scrollToId(target.slice(1));
    return;
  }

  const absolute = new URL(target, window.location.href);
  const safe = sanitizePublicBrowserUrl(absolute.href, window.location.origin);
  if (isMetricsLoaded() && !safe) {
    window.location.assign(target);
    return;
  }
  // Avoid exposing unsanitized public navigation to already-loaded tags.
  const destination = isMetricsLoaded() && safe ? safe : target;
  window.history.pushState(
    {},
    '',
    destination
  );

  window.dispatchEvent(
    new PopStateEvent('popstate')
  );
}
