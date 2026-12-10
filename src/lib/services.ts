import type { Leg, LngLat2, ModeId, Place } from '../types';
// busca de lugares: veja ./geocode.ts
import { MODES } from './config';
import { greatCircle, measure } from './geo';

// Serviços públicos gratuitos. Para produção, troque por instâncias próprias
// (Valhalla/OSRM self-hosted) ou provedores pagos — veja o README.
const OSRM = 'https://routing.openstreetmap.de';

async function fetchJson<T>(url: string, ms = 12_000): Promise<T> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctrl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return (await r.json()) as T;
  } finally {
    clearTimeout(t);
  }
}

const legCache = new Map<string, Promise<Leg>>();

export function computeLeg(a: Place, b: Place, mode: ModeId): Promise<Leg> {
  const key = `${mode}|${a.lng.toFixed(5)},${a.lat.toFixed(5)}|${b.lng.toFixed(5)},${b.lat.toFixed(5)}`;
  let p = legCache.get(key);
  if (!p) {
    p = routeLeg([a.lng, a.lat], [b.lng, b.lat], mode);
    legCache.set(key, p);
  }
  return p;
}

async function routeLeg(A: LngLat2, B: LngLat2, mode: ModeId): Promise<Leg> {
  const m = MODES[mode];
  if (m.kind !== 'road') return measure(greatCircle(A, B, m.kind === 'arc' ? 160 : 48), mode);
  try {
    const j = await fetchJson<{ code: string; message?: string; routes?: { geometry: { coordinates: LngLat2[] } }[] }>(
      `${OSRM}/${m.profile}/route/v1/driving/${A.join(',')};${B.join(',')}?overview=full&geometries=geojson`,
      20_000,
    );
    if (j.code !== 'Ok' || !j.routes?.length) throw new Error(j.message || 'sem rota');
    return measure([A, ...j.routes[0].geometry.coordinates, B], mode);
  } catch {
    return measure(greatCircle(A, B, 32), mode, true);
  }
}
