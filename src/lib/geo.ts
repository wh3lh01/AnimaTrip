import type { Leg, LngLat2, ModeId } from '../types';
import { locale } from '../i18n';

const R = 6371008.8;
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

/** Distância em metros (haversine). */
export function hav(a: LngLat2, b: LngLat2): number {
  const dLat = rad(b[1] - a[1]);
  const dLng = rad(b[0] - a[0]);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

/** Rumo inicial de a para b, em graus [0, 360). */
export function bearingDeg(a: LngLat2, b: LngLat2): number {
  const p1 = rad(a[1]);
  const p2 = rad(b[1]);
  const dl = rad(b[0] - a[0]);
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return (deg(Math.atan2(y, x)) + 360) % 360;
}

/**
 * Grande círculo de a até b com n segmentos. As longitudes são "desembrulhadas"
 * (podem passar de ±180) para a linha atravessar o antimeridiano sem saltar.
 */
export function greatCircle(a: LngLat2, b: LngLat2, n = 64): LngLat2[] {
  const toV = ([lng, lat]: LngLat2) => [
    Math.cos(rad(lat)) * Math.cos(rad(lng)),
    Math.cos(rad(lat)) * Math.sin(rad(lng)),
    Math.sin(rad(lat)),
  ];
  const v1 = toV(a);
  const v2 = toV(b);
  const dot = Math.min(1, Math.max(-1, v1[0] * v2[0] + v1[1] * v2[1] + v1[2] * v2[2]));
  const w = Math.acos(dot);
  if (w < 1e-9) return [a, b];
  const out: LngLat2[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const s1 = Math.sin((1 - t) * w) / Math.sin(w);
    const s2 = Math.sin(t * w) / Math.sin(w);
    const x = s1 * v1[0] + s2 * v2[0];
    const y = s1 * v1[1] + s2 * v2[1];
    const z = s1 * v1[2] + s2 * v2[2];
    let lng = deg(Math.atan2(y, x));
    const lat = deg(Math.atan2(z, Math.hypot(x, y)));
    if (out.length) {
      const prev = out[out.length - 1][0];
      while (lng - prev > 180) lng -= 360;
      while (lng - prev < -180) lng += 360;
    } else {
      lng = a[0]; // mantém a cópia do mundo do ponto de partida
    }
    out.push([lng, lat]);
  }
  return out;
}

export function measure(coords: LngLat2[], mode: ModeId, approx = false): Leg {
  const cum = [0];
  for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1] + hav(coords[i - 1], coords[i]));
  return { coords, cum, length: cum[cum.length - 1], mode, approx };
}

/** Ponto a d metros do início do trecho e índice do vértice anterior. */
export function along(leg: Leg, d: number): { pt: LngLat2; idx: number } {
  const { coords, cum } = leg;
  if (d <= 0) return { pt: coords[0], idx: 0 };
  if (d >= leg.length) return { pt: coords[coords.length - 1], idx: coords.length - 1 };
  let lo = 0;
  let hi = cum.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (cum[m] <= d) lo = m;
    else hi = m;
  }
  const seg = cum[hi] - cum[lo] || 1;
  const t = (d - cum[lo]) / seg;
  const a = coords[lo];
  const b = coords[hi];
  return { pt: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], idx: lo };
}

/** Linha do início até d metros. */
export function sliceTo(leg: Leg, d: number): LngLat2[] {
  const { pt, idx } = along(leg, d);
  return leg.coords.slice(0, idx + 1).concat([pt]);
}

/**
 * Desloca cada trecho em múltiplos de 360° para que comece onde o anterior terminou
 * (necessário quando um voo cruza o antimeridiano).
 */
export function chainWorldCopies(legs: Leg[]): Leg[] {
  let prevEnd: LngLat2 | null = null;
  return legs.map((l) => {
    const shift: number = prevEnd ? Math.round((prevEnd[0] - l.coords[0][0]) / 360) * 360 : 0;
    const leg = shift ? { ...l, coords: l.coords.map(([x, y]): LngLat2 => [x + shift, y]) } : l;
    prevEnd = leg.coords[leg.coords.length - 1];
    return leg;
  });
}

/** Desloca o trecho em múltiplos de 360° para começar perto da longitude dada. */
export function alignTo(leg: Leg, lng: number): Leg {
  const shift = Math.round((lng - leg.coords[0][0]) / 360) * 360;
  return shift ? { ...leg, coords: leg.coords.map(([x, y]): LngLat2 => [x + shift, y]) } : leg;
}

export function bboxOf(coords: LngLat2[]): [LngLat2, LngLat2] {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of coords) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return [[x0, y0], [x1, y1]];
}

export const fmtKm = (m: number) =>
  m < 1000
    ? `${Math.round(m)} m`
    : m < 100_000
      ? `${(m / 1000).toLocaleString(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`
      : `${Math.round(m / 1000).toLocaleString(locale())} km`;
