import type { Leg, LngLat2, ModeId, Place } from '../types';
// busca de lugares: veja ./geocode.ts
import { MODES } from './config';
import { greatCircle, measure } from './geo';

// Serviços públicos gratuitos (FOSSGIS). Principal: Valhalla; reserva: OSRM.
// Para produção com muito uso, troque por instâncias próprias — veja o README.
const VALHALLA = 'https://valhalla1.openstreetmap.de';
const OSRM = 'https://routing.openstreetmap.de';

/** Perfil do Valhalla por modo de transporte na estrada. */
const COSTING: Partial<Record<ModeId, string>> = {
  car: 'auto',
  moto: 'motorcycle',
  bus: 'bus',
  bike: 'bicycle',
  walk: 'pedestrian',
};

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

/** Decodifica polyline do Valhalla (precisão 6) em [lng, lat][]. */
export function decodePolyline6(str: string): LngLat2[] {
  const out: LngLat2[] = [];
  let i = 0;
  let lat = 0;
  let lng = 0;
  const next = () => {
    let shift = 0;
    let result = 0;
    let b: number;
    do {
      b = str.charCodeAt(i++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20 && i < str.length);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (i < str.length) {
    lat += next();
    lng += next();
    out.push([lng / 1e6, lat / 1e6]);
  }
  return out;
}

/** Fila simples: no máximo 2 pedidos de rota ao mesmo tempo (servidores públicos pedem moderação). */
let running = 0;
const waiting: (() => void)[] = [];
async function limited<T>(fn: () => Promise<T>): Promise<T> {
  if (running >= 2) await new Promise<void>((r) => waiting.push(r));
  running++;
  try {
    return await fn();
  } finally {
    running--;
    waiting.shift()?.();
  }
}

const legCache = new Map<string, Promise<Leg>>();

export function computeLeg(a: Place, b: Place, mode: ModeId): Promise<Leg> {
  const key = `${mode}|${a.lng.toFixed(5)},${a.lat.toFixed(5)}|${b.lng.toFixed(5)},${b.lat.toFixed(5)}`;
  let p = legCache.get(key);
  if (!p) {
    p = routeLeg([a.lng, a.lat], [b.lng, b.lat], mode).then((leg) => {
      // linha reta por falha: não guarda, para tentar de novo na próxima vez
      if (leg.approx) legCache.delete(key);
      return leg;
    });
    legCache.set(key, p);
  }
  return p;
}

async function valhalla(A: LngLat2, B: LngLat2, mode: ModeId): Promise<LngLat2[]> {
  const q = {
    locations: [
      { lon: A[0], lat: A[1] },
      { lon: B[0], lat: B[1] },
    ],
    costing: COSTING[mode] ?? 'auto',
    directions_type: 'none',
  };
  const j = await fetchJson<{ trip?: { legs: { shape: string }[] } }>(
    `${VALHALLA}/route?json=${encodeURIComponent(JSON.stringify(q))}`,
    20_000,
  );
  const coords = (j.trip?.legs ?? []).flatMap((l) => decodePolyline6(l.shape));
  if (coords.length < 2) throw new Error('sem rota');
  return coords;
}

async function osrm(A: LngLat2, B: LngLat2, mode: ModeId): Promise<LngLat2[]> {
  const j = await fetchJson<{ code: string; message?: string; routes?: { geometry: { coordinates: LngLat2[] } }[] }>(
    `${OSRM}/${MODES[mode].profile}/route/v1/driving/${A.join(',')};${B.join(',')}?overview=full&geometries=geojson`,
    10_000,
  );
  if (j.code !== 'Ok' || !j.routes?.length) throw new Error(j.message || 'sem rota');
  return j.routes[0].geometry.coordinates;
}

async function routeLeg(A: LngLat2, B: LngLat2, mode: ModeId): Promise<Leg> {
  const m = MODES[mode];
  if (m.kind !== 'road') return measure(greatCircle(A, B, m.kind === 'arc' ? 160 : 48), mode);
  for (const provider of [valhalla, osrm]) {
    try {
      const coords = await limited(() => provider(A, B, mode));
      return measure([A, ...coords, B], mode);
    } catch {
      /* tenta o próximo */
    }
  }
  return measure(greatCircle(A, B, 32), mode, true);
}
