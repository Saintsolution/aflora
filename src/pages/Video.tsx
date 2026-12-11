import { useEffect, useState } from 'react';
import { track } from '../lib/analytics/metrics';
import './Video.css';

type WistiaVideo = {
  duration: () => number;
  bind: (event: string, callback: (time: number) => void) => void;
  unbind: (event: string, callback: (time: number) => void) => void;
};

type WistiaQueueItem = {
  id: string;
  onReady: (video: WistiaVideo) => void;
};

declare global {
  interface Window {
    _wq?: WistiaQueueItem[];
  }
}

export function Video({ video }: { video: { id: string; title: string } }) {
  const [showStore, setShowStore] = useState(false);

  useEffect(() => {
    let active = true;
    let player: WistiaVideo | undefined;
    let started = false;
    let completed = false;
    let ctaSeen = false;
    const milestones = new Set<number>();
    const data = { video_id: video.id, video_title: video.title };
    const onPlay = () => {
      if (completed) { started = false; completed = false; ctaSeen = false; milestones.clear(); }
      if (!started && track('video_start', data)) started = true;
    };
    const onEnd = () => { if (!completed && track('video_complete', { ...data, video_percent: 100 })) completed = true; };
    const onTimeChange = (time: number) => {
      if (!active || !player) return;
      const duration = player.duration();
      const show = Number.isFinite(duration) && duration > 0 && time >= Math.max(0, duration - 15);
      setShowStore(show);
      if (show && !ctaSeen && track('cta_impression', { ...data, cta_id: 'conheca_loja' })) ctaSeen = true;
      if (started && duration > 0) for (const percent of [25, 50, 75]) {
        if (time / duration >= percent / 100 && !milestones.has(percent) && track('video_progress', { ...data, video_percent: percent })) milestones.add(percent);
      }
    };
    const queueItem: WistiaQueueItem = {
      id: video.id,
      onReady: (readyPlayer) => {
        if (!active) return;
        player = readyPlayer;
        player.bind('timechange', onTimeChange);
        player.bind('play', onPlay);
        player.bind('end', onEnd);
      },
    };
    window._wq = window._wq || [];
    window._wq.push(queueItem);

    if (!document.getElementById('wistia-player-script')) {
      const script = document.createElement('script');
      script.id = 'wistia-player-script';
      script.src = 'https://fast.wistia.com/assets/external/E-v1.js';
      script.async = true;
      document.head.appendChild(script);
    }

    return () => {
      active = false;
      player?.unbind('timechange', onTimeChange);
      player?.unbind('play', onPlay);
      player?.unbind('end', onEnd);
    };
  }, [video.id, video.title]);

  return (
    <main className="video-page" aria-label={video.title}>
      <div className="video-page__player">
        <div
          className={`wistia_embed wistia_async_${video.id} autoPlay=true silentAutoPlay=allow playsinline=true videoFoam=true fullscreenButton=false endVideoBehavior=default`}
          aria-label={video.title}
        />
        {showStore && (
          <a className="video-page__store" href="https://aflorapreservada.com.br/" onClick={() => track('cta_click', { video_id: video.id, video_title: video.title, cta_id: 'conheca_loja' })}>
            Conheça a loja
          </a>
        )}
      </div>
    </main>
  );
}
