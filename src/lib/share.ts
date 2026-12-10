import type { ConvoyVehicle, ModeId, Stop, Traveler, Trip, VideoSettings } from '../types';
import { MODES, STYLES, ASPECTS, clampDuration } from './config';
import { t } from '../i18n';
import { LIMITS, sanitizeTrip } from './sanitize';

// Link compartilhável sem servidor: a viagem vai codificada no hash da URL.
// Fotos não entram (ficariam enormes) — para compartilhar com fotos, use a nuvem.

function toB64Url(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromB64Url(s: string): string {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

type Packed = {
  v: 1;
  n: string;
  s: [string, number, number, string, string, string][];
  m: string[];
  d: number;
  st: string;
  a: string;
  t: 0 | 1;
  /** viajantes: [nome, emoji, cor] (fotos não entram no link) */
  tv?: [string, string, string][];
  /** comboio por trecho: [modo, índices dos viajantes][] */
  cv?: [string, number[]][][];
  /** sugestões de passeio */
  sg?: 0 | 1;
  /** por parada: índices dos viajantes que não aparecem nela */
  aw?: number[][];
  /** índices das paradas ocultas */
  hd?: number[];
  /** passeios por parada: [nome, foto, descrição][] */
  to?: [string, string, string][][];
};

export function encodeTrip(trip: Trip, settings: VideoSettings): string {
  const data: Packed = {
    v: 1,
    n: trip.title,
    s: trip.stops.map((s) => [s.name, +s.lng.toFixed(5), +s.lat.toFixed(5), s.sub ?? '', s.date ?? '', s.note ?? '']),
    m: trip.modes,
    d: settings.duration,
    st: settings.style,
    a: settings.aspect,
    t: settings.tilt ? 1 : 0,
    sg: settings.suggestions ? 1 : 0,
  };
  const tv = trip.travelers ?? [];
  if (tv.length) {
    data.tv = tv.map((t) => [t.name, t.emoji ?? '', t.color]);
    const idx = new Map(tv.map((t, i) => [t.id, i]));
    const cv = trip.modes.map((_, i) =>
      (trip.convoy?.[i] ?? []).map((v): [string, number[]] => [v.mode, v.riders.map((r) => idx.get(r)!).filter((n) => n != null)]),
    );
    if (cv.some((c) => c.length)) data.cv = cv;
    const aw = trip.stops.map((s) => (s.away ?? []).map((r) => idx.get(r)!).filter((n) => n != null));
    if (aw.some((a) => a.length)) data.aw = aw;
  } else if (trip.convoy?.some((c) => c.length)) {
    data.cv = trip.modes.map((_, i) => (trip.convoy?.[i] ?? []).map((v): [string, number[]] => [v.mode, []]));
  }
  if (trip.stops.some((s) => s.tours?.length)) {
    data.to = trip.stops.map((s) => (s.tours ?? []).map((a): [string, string, string] => [a.name, a.img ?? '', a.desc ?? '']));
  }
  const hd = trip.stops.flatMap((s, i) => (s.hidden ? [i] : []));
  if (hd.length) data.hd = hd;
  return toB64Url(JSON.stringify(data));
}

/** Tamanho máximo do código no link (~200 paradas com notas cabem com folga). */
const MAX_CODE = 300_000;

export function decodeTrip(code: string, newId: () => string): { trip: Trip; settings: Partial<VideoSettings> } {
  if (code.length > MAX_CODE) throw new Error('link inválido');
  const d = JSON.parse(fromB64Url(code)) as Packed;
  if (!d || typeof d !== 'object' || !Array.isArray(d.s) || !Array.isArray(d.m)) throw new Error('link inválido');
  const stops: Stop[] = d.s.slice(0, LIMITS.stops).map(([name, lng, lat, sub, date, note]) => ({
    id: newId(),
    name,
    lng,
    lat,
    ...(sub && { sub }),
    ...(date && { date }),
    ...(note && { note }),
  }));
  const modes = d.m.filter((m): m is keyof typeof MODES => m in MODES).slice(0, Math.max(0, stops.length - 1));
  if (modes.length !== Math.max(0, stops.length - 1)) throw new Error('link inválido');
  const isMode = (m: string): m is ModeId => m in MODES;
  const travelers: Traveler[] = (Array.isArray(d.tv) ? d.tv : []).slice(0, LIMITS.travelers).map(([name, emoji, color]) => ({
    id: newId(),
    name: String(name).slice(0, 40),
    ...(emoji && { emoji: String(emoji).slice(0, 16) }),
    color: /^#[0-9a-f]{3,8}$/i.test(color) ? color : '#1f1d1a',
  }));
  const convoy: ConvoyVehicle[][] = modes.map((_, i) =>
    (d.cv?.[i] ?? [])
      .filter(([m]) => isMode(m))
      .map(([m, riders]) => ({
        id: newId(),
        mode: m as ModeId,
        riders: (riders ?? []).map((k) => travelers[k]?.id).filter((x): x is string => !!x),
      })),
  );
  const settings: Partial<VideoSettings> = { tilt: d.t === 1 };
  if (d.sg != null) settings.suggestions = d.sg === 1;
  if (typeof d.d === 'number' && Number.isFinite(d.d)) settings.duration = clampDuration(d.d);
  if (d.st in STYLES) settings.style = d.st as VideoSettings['style'];
  if (d.a in ASPECTS) settings.aspect = d.a as VideoSettings['aspect'];
  const trip: Trip = { title: d.n || t('Minha viagem'), stops, modes };
  if (travelers.length) trip.travelers = travelers;
  if (convoy.some((c) => c.length)) trip.convoy = convoy;
  d.to?.forEach((list, i) => {
    const tours = (list ?? []).slice(0, 20).map(([name, img, desc], k) => ({
      id: `l${i}-${k}`,
      name: String(name).slice(0, 120),
      ...(img && { img }),
      ...(desc && { desc: String(desc).slice(0, 200) }),
    }));
    if (stops[i] && tours.length) stops[i].tours = tours;
  });
  d.hd?.forEach((i) => stops[i] && (stops[i].hidden = true));
  d.aw?.forEach((a, i) => {
    const away = (a ?? []).map((k) => travelers[k]?.id).filter((x): x is string => !!x);
    if (stops[i] && away.length) stops[i].away = away;
  });
  // validação final: tipos, tamanhos, coordenadas e origens das imagens
  return { trip: sanitizeTrip(trip, newId, t('Minha viagem')), settings };
}
