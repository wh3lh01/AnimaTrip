import { useEffect } from 'react';
import { MapStage } from './components/MapStage';
import { TripHeader } from './components/TripHeader';
import { SearchBox } from './components/SearchBox';
import { StopList } from './components/StopList';
import { SettingsPanel } from './components/SettingsPanel';
import { ActionsBar } from './components/ActionsBar';
import { AccountPanel } from './components/AccountPanel';
import { useRouting } from './hooks/useRouting';
import { useAttractions } from './hooks/useAttractions';
import { TravelersPanel } from './components/TravelersPanel';
import { getApp, newId, useApp } from './store';
import { decodeTrip } from './lib/share';
import { loadTrip } from './lib/cloud';
import { supabase } from './lib/supabase';
import { t } from './i18n';
import { LangSwitch } from './components/LangSwitch';
import { useOtherRoutes } from './hooks/useOtherRoutes';
import { RoutesBar } from './components/RoutesBar';
import { isUuid } from './lib/sanitize';

/** Abre viagens vindas de link: #r=<código> (sem servidor) ou ?viagem=<id> (nuvem). */
function useSharedLinks() {
  useEffect(() => {
    const { replaceTrip, setStatus } = getApp();
    const hash = location.hash.match(/^#r=([\w-]{1,300000})$/);
    if (hash) {
      try {
        const { trip, settings } = decodeTrip(hash[1], newId);
        replaceTrip(trip, { settings });
        setStatus(t('Viagem aberta a partir do link.'));
      } catch {
        setStatus(t('Link de viagem inválido.'));
      }
      history.replaceState(null, '', location.pathname);
      return;
    }
    const id = new URLSearchParams(location.search).get('viagem');
    if (isUuid(id) && supabase) {
      loadTrip(id)
        .then(({ trip, settings, mine }) => {
          replaceTrip(trip, { cloudId: mine ? id : null, settings });
          setStatus(t('Viagem “{title}” aberta.', { title: trip.title }));
        })
        .catch(() => setStatus(t('Não foi possível abrir essa viagem (privada ou removida).')));
    }
  }, []);
}

export default function App() {
  useRouting();
  useAttractions();
  useOtherRoutes();
  useSharedLinks();
  const busy = useApp((s) => s.busy);
  // ao trocar o idioma, tudo abaixo renderiza de novo com os novos textos
  useApp((s) => s.lang);

  return (
    <div className={`app ${busy ? 'busy' : ''}`}>
      <aside className="panel">
        <header className="brand">
          <div className="logo" aria-hidden>◆</div>
          <div className="brand-text">
            <h1>Rota Animada</h1>
            <p>{t('Monte a viagem, aperte play, grave o vídeo.')}</p>
          </div>
          <LangSwitch />
        </header>
        {/* busca sempre à mão, fora da rolagem; só o miolo (rota e paradas) rola */}
        <div className="panel-search">
          <SearchBox />
        </div>
        <div className="panel-body">
          <RoutesBar />
          <TripHeader />
          <TravelersPanel />
          <StopList />
          <SettingsPanel />
          <AccountPanel />
        </div>
        <ActionsBar />
      </aside>
      <MapStage />
    </div>
  );
}
