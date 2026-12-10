import type { ModeId, Place } from '../types';

// Links para abrir a viagem nos apps de navegação (sem chave de API; o app abre no celular).
// Google Maps URLs: https://developers.google.com/maps/documentation/urls/get-started
// Waze deep links: https://developers.google.com/waze/deeplinks

/** A API de URL do Google aceita até 9 paradas intermediárias. */
export const GOOGLE_MAX_WAYPOINTS = 9;

const ll = (p: Place) => `${+p.lat.toFixed(6)},${+p.lng.toFixed(6)}`;

const TRAVEL_MODE: Partial<Record<ModeId, string>> = {
  car: 'driving',
  moto: 'two-wheeler',
  bus: 'transit',
  train: 'transit',
  bike: 'bicycling',
  walk: 'walking',
};

/** Rota com todas as paradas no Google Maps. O modo vem do primeiro trecho (o Google usa um só). */
export function googleMapsRoute(stops: Place[], firstMode?: ModeId): { url: string; truncated: boolean } | null {
  if (stops.length < 2) return null;
  const mid = stops.slice(1, -1);
  const truncated = mid.length > GOOGLE_MAX_WAYPOINTS;
  const q = new URLSearchParams({ api: '1', origin: ll(stops[0]), destination: ll(stops[stops.length - 1]) });
  if (mid.length) q.set('waypoints', mid.slice(0, GOOGLE_MAX_WAYPOINTS).map(ll).join('|'));
  const mode = firstMode && TRAVEL_MODE[firstMode];
  if (mode) q.set('travelmode', mode);
  return { url: `https://www.google.com/maps/dir/?${q}`, truncated };
}

/** Um lugar no Google Maps. */
export const googleMapsPlace = (p: Place) => `https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query: ll(p) })}`;

/** Navegar até o lugar no Waze (o Waze só aceita um destino por vez). */
export const wazeNavigate = (p: Place) => `https://waze.com/ul?${new URLSearchParams({ ll: ll(p), navigate: 'yes' })}`;
