import type { Attraction, ConvoyVehicle, ModeId, Stop, Traveler, Trip, VideoSettings } from '../types';
import { ASPECTS, MAX_DURATION, MIN_DURATION, MODES, STYLES } from './config';

// Toda viagem que vem de fora (link #r=, viagem pública da nuvem, localStorage) passa por aqui.
// Regra: só sai o que tem o tipo, o tamanho e a origem esperados; o resto é descartado.

export const LIMITS = { stops: 200, travelers: 12, tours: 20, convoy: 6, title: 120, name: 120, note: 2000, desc: 200 } as const;

const supabaseHost = (() => {
  try {
    const u = import.meta.env.VITE_SUPABASE_URL as string | undefined;
    return u ? new URL(u).host : null;
  } catch {
    return null;
  }
})();

/** Hosts de onde a app aceita carregar imagens remotas. */
const IMG_HOSTS = ['upload.wikimedia.org', ...(supabaseHost ? [supabaseHost] : [])];
/** Hosts aceitos em links de passeio (abrem numa aba nova). */
const LINK_HOST = /^([a-z-]+\.)?(m\.)?wikipedia\.org$|^www\.wikidata\.org$/;

const str = (v: unknown, max: number): string | undefined => {
  if (typeof v !== 'string') return undefined;
  // remove caracteres de controle (exceto quebra de linha) e corta no tamanho
  // eslint-disable-next-line no-control-regex -- remover caracteres de controle é o objetivo
  const s = v.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').trim().slice(0, max);
  return s || undefined;
};
const num = (v: unknown, min: number, max: number): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : undefined;
const id = (v: unknown, fallback: () => string) => (typeof v === 'string' && /^[\w-]{1,64}$/.test(v) ? v : fallback());

function httpsUrl(v: unknown): URL | null {
  if (typeof v !== 'string' || v.length > 2048) return null;
  try {
    const u = new URL(v);
    return u.protocol === 'https:' && !u.username && !u.password ? u : null;
  } catch {
    return null;
  }
}

/** Imagem remota: https e de um host conhecido. */
export function safeImgUrl(v: unknown): string | undefined {
  const u = httpsUrl(v);
  return u && IMG_HOSTS.includes(u.host) ? u.href : undefined;
}

/** Foto: JPEG/PNG/WebP local (data URL, até ~4 MB) ou imagem remota permitida. */
export function safePhoto(v: unknown): string | undefined {
  if (typeof v === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(v) && v.length < 4_000_000) return v;
  return safeImgUrl(v);
}

/** Link externo: https, só Wikipédia/Wikidata. */
export function safeLink(v: unknown): string | undefined {
  const u = httpsUrl(v);
  return u && LINK_HOST.test(u.host) ? u.href : undefined;
}

const safeColor = (v: unknown, fallback: string) => (typeof v === 'string' && /^#[0-9a-f]{3,8}$/i.test(v) ? v : fallback);
const isMode = (m: unknown): m is ModeId => typeof m === 'string' && Object.hasOwn(MODES, m);
const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

export function sanitizeTour(raw: unknown, newId: () => string): Attraction | null {
  const a = obj(raw);
  const name = str(a.name, LIMITS.name);
  if (!name) return null;
  const desc = str(a.desc, LIMITS.desc);
  const img = safeImgUrl(a.img);
  const url = safeLink(a.url);
  return { id: id(a.id, newId), name, ...(desc && { desc }), ...(img && { img }), ...(url && { url }) };
}

/** Valida uma viagem inteira vinda de fonte não confiável. Lança erro se não houver o mínimo. */
export function sanitizeTrip(raw: unknown, newId: () => string, fallbackTitle = ''): Trip {
  const r = obj(raw);
  const travelers: Traveler[] = arr(r.travelers)
    .slice(0, LIMITS.travelers)
    .flatMap((x): Traveler[] => {
      const t = obj(x);
      const name = str(t.name, 40);
      if (!name) return [];
      const emoji = str(t.emoji, 16);
      const photo = safePhoto(t.photo);
      return [{ id: id(t.id, newId), name, color: safeColor(t.color, '#1f1d1a'), ...(emoji && { emoji }), ...(photo && { photo }) }];
    });
  const tids = new Set(travelers.map((t) => t.id));
  const riders = (v: unknown) => [...new Set(arr(v).filter((x): x is string => typeof x === 'string' && tids.has(x)))];

  const stops: Stop[] = arr(r.stops)
    .slice(0, LIMITS.stops)
    .flatMap((x): Stop[] => {
      const s = obj(x);
      const name = str(s.name, LIMITS.name);
      const lng = num(s.lng, -180, 180);
      const lat = num(s.lat, -90, 90);
      if (!name || lng == null || lat == null) return [];
      const sub = str(s.sub, LIMITS.name);
      const note = str(s.note, LIMITS.note);
      const photo = safePhoto(s.photo);
      const away = riders(s.away);
      const tours = arr(s.tours)
        .slice(0, LIMITS.tours)
        .map((t) => sanitizeTour(t, newId))
        .filter((t): t is Attraction => !!t);
      return [
        {
          id: id(s.id, newId),
          name,
          lng,
          lat,
          ...(sub && { sub }),
          ...(isDate(s.date) && { date: s.date }),
          ...(note && { note }),
          ...(photo && { photo }),
          ...(away.length && { away }),
          ...(s.hidden === true && { hidden: true }),
          ...(tours.length && { tours }),
        },
      ];
    });

  const legs = Math.max(0, stops.length - 1);
  const rawModes = arr(r.modes);
  const modes: ModeId[] = Array.from({ length: legs }, (_, i) => (isMode(rawModes[i]) ? rawModes[i] : 'car'));
  const rawConvoy = arr(r.convoy);
  const convoy: ConvoyVehicle[][] = modes.map((_, i) =>
    arr(rawConvoy[i])
      .slice(0, LIMITS.convoy)
      .flatMap((x): ConvoyVehicle[] => {
        const v = obj(x);
        return isMode(v.mode) ? [{ id: id(v.id, newId), mode: v.mode, riders: riders(v.riders) }] : [];
      }),
  );

  const trip: Trip = { title: str(r.title, LIMITS.title) ?? fallbackTitle, stops, modes };
  if (travelers.length) trip.travelers = travelers;
  if (convoy.some((c) => c.length)) trip.convoy = convoy;
  if (typeof r.id === 'string') trip.id = id(r.id, newId);
  if (r.color != null) trip.color = safeColor(r.color, '#1f5eff');
  if (r.linked === false) trip.linked = false;
  if (r.collapsed === true) trip.collapsed = true;
  return trip;
}

/** id de viagem na nuvem (uuid). */
export const isUuid = (v: unknown): v is string =>
  typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

/** Ajustes de vídeo vindos de fora: só chaves conhecidas, com valores válidos. */
export function sanitizeSettings(raw: unknown): Partial<VideoSettings> {
  const r = obj(raw);
  const out: Partial<VideoSettings> = {};
  const d = num(r.duration, MIN_DURATION, MAX_DURATION);
  if (d != null) out.duration = d;
  if (typeof r.style === 'string' && Object.hasOwn(STYLES, r.style)) out.style = r.style as VideoSettings['style'];
  if (typeof r.aspect === 'string' && Object.hasOwn(ASPECTS, r.aspect)) out.aspect = r.aspect as VideoSettings['aspect'];
  if (r.quality === '720' || r.quality === '1080') out.quality = r.quality;
  if (r.videoMode === 'route' || r.videoMode === 'linked') out.videoMode = r.videoMode;
  for (const k of ['tilt', 'overlays', 'suggestions'] as const) if (typeof r[k] === 'boolean') out[k] = r[k];
  return out;
}
