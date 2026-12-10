import { useEffect } from 'react';
import { getApp, routeKey, useApp } from '../store';
import { computeFleet } from '../lib/fleet';
import { fmtKm } from '../lib/geo';
import { t } from '../i18n';
import { activeTrip } from '../lib/active';

/** Recalcula os trechos (de todos os veículos) sempre que paradas ou modos mudam. */
export function useRouting() {
  const key = useApp((s) => routeKey(activeTrip(s.trip)));

  useEffect(() => {
    const { setFleet, setRouting, setStatus } = getApp();
    const trip = activeTrip(getApp().trip);
    if (trip.stops.length < 2) {
      setFleet([]);
      setRouting(false);
      return;
    }
    let cancelled = false;
    setRouting(true);
    setStatus(t('Calculando rotas…'));
    computeFleet(trip)
      .then((fleet) => {
        if (cancelled) return;
        const lead = fleet.map((f) => f[0]);
        setFleet(fleet);
        const approx = fleet.flat().filter((l) => l.approx).length;
        setStatus(
          approx
            ? t('{n} trecho(s) sem rota viária — desenhado em linha reta.', { n: approx })
            : t('Pronto · {km} no total', { km: fmtKm(lead.reduce((s, l) => s + l.length, 0)) }),
        );
      })
      .catch((e: Error) => !cancelled && setStatus(t('Erro ao calcular rotas: {msg}', { msg: e.message })))
      .finally(() => !cancelled && setRouting(false));
    return () => {
      cancelled = true;
    };
  }, [key]);
}
