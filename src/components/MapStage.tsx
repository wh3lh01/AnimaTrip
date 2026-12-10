import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { MapController } from '../map/MapController';
import { setController } from '../map/instance';
import { useApp, getApp } from '../store';
import { ASPECTS } from '../lib/config';
import { reverseGeocode } from '../lib/geocode';
import type { StyleId } from '../types';
import { t } from '../i18n';
import { activeTrip } from '../lib/active';
import { routeViews } from '../lib/linked';

const NO_OTHERS: never[] = [];

export function MapStage() {
  const stageRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const ctrlRef = useRef<MapController | null>(null);

  const trip = useApp((s) => activeTrip(s.trip));
  const fleet = useApp((s) => s.fleet);
  const attractions = useApp((s) => s.attractions);
  const settings = useApp((s) => s.settings);
  const busy = useApp((s) => s.busy);
  const fitToken = useApp((s) => s.fitToken);
  const focus = useApp((s) => s.focus);
  const fittedRef = useRef(-1);
  const routing = useApp((s) => s.routing);
  const routes = useApp((s) => s.routes);
  const routeIdx = useApp((s) => s.routeIdx);
  const otherFleets = useApp((s) => s.otherFleets);
  const travelers = useApp((s) => s.trip.travelers);
  // outras rotas aparecem mais claras no mapa (só as já calculadas)
  const others = useMemo(
    () =>
      routes.length > 1
        ? routeViews({ trip: getApp().trip, routes, routeIdx, fleet: [], otherFleets }, (_, i) => i !== routeIdx).filter((v) => v.legs.length)
        : NO_OTHERS,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [routes, routeIdx, otherFleets, travelers],
  );

  // cria o mapa uma vez
  useEffect(() => {
    const ctrl = new MapController(mapRef.current!, overlayRef.current!, getApp().settings);
    ctrl.onEmptyClick = async (lng, lat) => {
      if (getApp().busy) return;
      // ponto clicado: o nome vem do endereço, mas já abre para a pessoa renomear
      getApp().addStop(await reverseGeocode(lng, lat), { rename: true });
    };
    ctrlRef.current = ctrl;
    setController(ctrl);
    const s = getApp();
    ctrl.sync({ ...s, trip: activeTrip(s.trip) });
    return () => {
      setController(null);
      ctrl.destroy();
    };
  }, []);

  useEffect(() => {
    ctrlRef.current?.sync({ trip, fleet, settings, attractions, others });
  }, [trip, fleet, settings, attractions, others]);

  // enquadra a viagem inteira só quando pedido (abrir/carregar uma viagem), depois das rotas;
  // adicionar, mover ou remover parada não mexe no zoom
  useEffect(() => {
    if (routing || fittedRef.current === fitToken) return;
    fittedRef.current = fitToken;
    ctrlRef.current?.fitAll();
  }, [fitToken, routing]);

  // parada nova fora da tela: o mapa desliza até ela, mantendo o zoom
  useEffect(() => {
    if (focus) ctrlRef.current?.reveal(focus.lng, focus.lat);
  }, [focus]);

  // moldura no formato do vídeo (16:9, 9:16, 1:1 ou tela cheia)
  useLayoutEffect(() => {
    const stage = stageRef.current!;
    const frame = frameRef.current!;
    const layout = () => {
      const ratio = ASPECTS[settings.aspect].ratio;
      let W = stage.clientWidth;
      let H = stage.clientHeight;
      if (ratio) {
        W -= 48;
        H -= 48;
        if (W / H > ratio) W = H * ratio;
        else H = W / ratio;
      }
      frame.style.width = `${Math.floor(W / 2) * 2}px`;
      frame.style.height = `${Math.floor(H / 2) * 2}px`;
      frame.classList.toggle('full', !ratio);
      ctrlRef.current?.map.resize();
    };
    layout();
    const ro = new ResizeObserver(layout);
    ro.observe(stage);
    return () => ro.disconnect();
  }, [settings.aspect]);

  return (
    <main className="stage" ref={stageRef}>
      <div className="frame" ref={frameRef}>
        <div className="map" ref={mapRef} />
        <canvas className="overlay" ref={overlayRef} />
        {busy === 'recording' && <div className="rec-badge">● REC</div>}
        {!busy && <BaseToggle />}
      </div>
    </main>
  );
}

/** Atalho Mapa ⇄ Satélite em cima do mapa (lembra o último estilo de mapa usado). */
let lastMapStyle: StyleId = 'colorido';
function BaseToggle() {
  const style = useApp((s) => s.settings.style);
  const setSettings = useApp((s) => s.setSettings);
  const sat = style === 'satelite';
  return (
    <div className="base-toggle" role="radiogroup" aria-label={t('Tipo de mapa')}>
      <button role="radio" aria-checked={!sat} className={!sat ? 'on' : ''} onClick={() => setSettings({ style: lastMapStyle })}>
        🗺️ {t('Mapa')}
      </button>
      <button role="radio" aria-checked={sat} className={sat ? 'on' : ''} onClick={() => {
          if (!sat) lastMapStyle = style; // lembra o estilo para voltar do satélite
          setSettings({ style: 'satelite' });
        }}>
        🛰️ {t('Satélite')}
      </button>
    </div>
  );
}
