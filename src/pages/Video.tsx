import { useEffect, useState } from 'react';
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
    const onTimeChange = (time: number) => {
      if (!active || !player) return;
      const duration = player.duration();
      setShowStore(Number.isFinite(duration) && duration > 0 && time >= Math.max(0, duration - 10));
    };
    const queueItem: WistiaQueueItem = {
      id: video.id,
      onReady: (readyPlayer) => {
        if (!active) return;
        player = readyPlayer;
        player.bind('timechange', onTimeChange);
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
    };
  }, [video.id]);

  return (
    <main className="video-page" aria-label={video.title}>
      <div className="video-page__player">
        <div
          className={`wistia_embed wistia_async_${video.id} autoPlay=true silentAutoPlay=allow playsinline=true videoFoam=true fullscreenButton=false endVideoBehavior=default`}
          aria-label={video.title}
        />
        {showStore && (
          <a className="video-page__store" href="https://lojadoaafloraatelier.lojavirtualnuvem.com.br/">
            Conheça a loja
          </a>
        )}
      </div>
    </main>
  );
}
