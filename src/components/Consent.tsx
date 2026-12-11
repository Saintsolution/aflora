import { useState, useSyncExternalStore } from 'react';
import { getConsent, setConsent, subscribeConsent } from '../lib/analytics/metrics';
import './Consent.css';
export function Consent() {
  const [editing, setEditing] = useState(false);
  const consent = useSyncExternalStore(subscribeConsent, getConsent);
  if (consent !== null && !editing) return <button className="consent-settings" onClick={() => setEditing(true)}>Preferências de privacidade</button>;
  return <aside className="consent-banner" aria-label="Preferências de privacidade"><p>Usamos dados de navegação para entender como o site é visitado, somente com sua autorização. <a href="/privacidade">Política de privacidade</a></p><div><button onClick={() => { setConsent('accepted'); setEditing(false); }}>Aceitar</button><button onClick={() => { setConsent('rejected'); setEditing(false); }}>Recusar</button></div></aside>;
}
