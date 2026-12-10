import { useEffect } from 'react';
import { attrKey, getApp, useApp } from '../store';
import { fetchAttractions } from '../lib/attractions';

/**
 * Busca (uma por vez, para não sobrecarregar os serviços) os passeios famosos de cada parada.
 * Sempre busca — servem para escolher os passeios; o ajuste só decide se entram sozinhos no vídeo.
 */
export function useAttractions() {
  const keys = useApp((s) => s.trip.stops.map(attrKey).join(';'));
  const lang = useApp((s) => s.lang);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      for (const st of getApp().trip.stops) {
        const key = attrKey(st);
        if (cancelled) return;
        if (getApp().attractions[key]) continue;
        try {
          const items = await fetchAttractions(key, st.lng, st.lat, st.name);
          if (!cancelled) getApp().setAttractions(key, items);
        } catch {
          /* sem sugestões para essa parada */
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [keys, lang]);
}
