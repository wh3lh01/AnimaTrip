import { useEffect } from 'react';
import { allRoutes, getApp, routeKey, useApp } from '../store';
import { activeTrip } from '../lib/active';
import { computeFleet } from '../lib/fleet';
import type { Leg } from '../types';

/** Calcula (com cache de trechos) as rotas que não estão abertas: aparecem no mapa e no vídeo vinculado. */
export function useOtherRoutes() {
  const key = useApp((s) =>
    s.routes.length
      ? s.routes.map((r, i) => (i === s.routeIdx ? '*' : `${r.id}:${routeKey(activeTrip(r))}`)).join('|')
      : '',
  );

  useEffect(() => {
    const s = getApp();
    const others = allRoutes(s).filter((_, i) => i !== s.routeIdx && s.routes.length > 0);
    if (!others.length) return void s.setOtherFleets({});
    let cancelled = false;
    Promise.all(
      others.map(async (r): Promise<[string, Leg[][]]> => {
        try {
          return [r.id ?? '', await computeFleet(activeTrip(r))];
        } catch {
          return [r.id ?? '', []];
        }
      }),
    ).then((pairs) => !cancelled && getApp().setOtherFleets(Object.fromEntries(pairs)));
    return () => {
      cancelled = true;
    };
  }, [key]);
}
