import {
  useEffect,
  useState,
  useSyncExternalStore,
} from 'react';

import { Home } from './pages/Home';
import { Historia } from './pages/Historia';
import { Colecoes } from './pages/Colecoes';
import { Admin } from './pages/Admin';
import { PlaylistWelcome } from './components/PlaylistWelcome';
import { Caderno } from './pages/Caderno';
import { Contato } from './pages/Contato';
import { ResetPassword } from './pages/ResetPassword';
import { Video } from './pages/Video';
import { Privacidade } from './pages/Privacidade';
import { Consent } from './components/Consent';
import { getConsent, subscribeConsent, trackPage, isolatePrivateContext } from './lib/analytics/metrics';
import { isPublicAnalyticsPath } from './lib/analytics/sanitize';
import { videos } from './data/videos';
import { recoverySnapshot, subscribeRecovery } from './lib/passwordRecovery';


export default function App() {
  const recovery = useSyncExternalStore(subscribeRecovery, recoverySnapshot);
  const [path, setPath] = useState(
    `${window.location.pathname}${window.location.search}`
  );

  useEffect(() => {
    const handlePopState = () => {
      setPath(
        `${window.location.pathname}${window.location.search}`
      );
    };

    window.addEventListener(
      'popstate',
      handlePopState
    );

    return () => {
      window.removeEventListener(
        'popstate',
        handlePopState
      );
    };
  }, []);

  const consent = useSyncExternalStore(subscribeConsent, getConsent);

  const pathname =
    path.split('?')[0];

    let page;

  const showRecovery = pathname === '/redefinir-senha' || (recovery !== 'idle');

  useEffect(() => {
    if (showRecovery) isolatePrivateContext();
  }, [showRecovery]);

  useEffect(() => {
    if (!showRecovery && isPublicAnalyticsPath(pathname) && consent === 'accepted') trackPage();
  }, [pathname, path, consent, showRecovery]);

  if (showRecovery) {
    page = <ResetPassword />;
  } else if (videos[pathname]) {
    page = <Video key={pathname} video={videos[pathname]} />;
  } else if (pathname === '/privacidade') {
    page = <Privacidade />;
  } else if (pathname === '/historia') {
    page = <Historia />;
  } else if (pathname === '/caderno') {
    page = <Caderno />;
  } else if (pathname === '/colecoes') {
    page = <Colecoes key={path} />;
  } else if (pathname === '/contato') {
    page = <Contato />;
  } else if (pathname === '/admin') {
    page = <Admin />;
  } else {
    page = <Home />;
  }

  return (
    <>
      {page}
      {!showRecovery && isPublicAnalyticsPath(pathname) && <Consent />}

      {pathname !== '/admin' && !videos[pathname] && !showRecovery && (
        <PlaylistWelcome />
      )}
    </>
  );
}
