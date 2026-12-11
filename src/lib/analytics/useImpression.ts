import { useEffect, useRef } from 'react';
import { getConsent, subscribeConsent, trackImpressionOnce, type MetricsData } from './metrics';
import { useSyncExternalStore } from 'react';

export function useImpression(id: string, data: MetricsData) {
  const ref = useRef<HTMLElement | null>(null);
  const consent = useSyncExternalStore(subscribeConsent, getConsent, () => null);
  const payload = JSON.stringify(data);
  useEffect(() => {
    const element = ref.current;
    if (!element || consent !== 'accepted' || !('IntersectionObserver' in window)) return;
    let timer: number | undefined;
    const observer = new IntersectionObserver(([entry]) => {
      if (timer !== undefined) { clearTimeout(timer); timer = undefined; }
      if (entry.isIntersecting && entry.intersectionRatio >= 0.5 && document.visibilityState === 'visible') {
        timer = window.setTimeout(() => trackImpressionOnce(id, JSON.parse(payload)), 1000);
      }
    }, { threshold: [0, 0.5] });
    const hide = () => { if (document.visibilityState !== 'visible' && timer !== undefined) { clearTimeout(timer); timer = undefined; } };
    document.addEventListener('visibilitychange', hide);
    observer.observe(element);
    return () => { observer.disconnect(); document.removeEventListener('visibilitychange', hide); if (timer !== undefined) clearTimeout(timer); };
  }, [id, payload, consent]);
  return ref;
}
