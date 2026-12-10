import type { LngLat2, Place } from '../types';
import { getLang, t } from '../i18n';

// Busca de lugares.
// • Enquanto digita, duas fontes em paralelo (o que chegar primeiro já aparece):
//   – Open-Meteo (GeoNames): só cidades, ~1 s, ordenadas por tamanho — acha as cidades grandes;
//   – Photon (komoot): ruas, bairros e pontos turísticos, mais lento (3–5 s).
//   Sem viés pelo centro do mapa: com o mapa longe, o viés escondia as cidades grandes.
// • Endereço (Enter): Nominatim no mundo todo, favorecendo o Brasil (viewbox) — rápido e bom com
//   rua + número, mas a política dele proíbe autocompletar: só numa ação explícita, máx. 1/s.
// Em todas as buscas os resultados do Brasil vêm primeiro, sem esconder os do resto do mundo.
// • CEP: BrasilAPI (traz coordenadas) → ViaCEP + Nominatim como reserva.
// • Coordenadas digitadas ("-23.55, -46.63") viram parada direto.

const PHOTON = 'https://photon.komoot.io';
const OPEN_METEO = 'https://geocoding-api.open-meteo.com/v1/search';
const NOMINATIM = 'https://nominatim.openstreetmap.org';
const BRASILAPI = 'https://brasilapi.com.br/api/cep/v2';
const VIACEP = 'https://viacep.com.br/ws';

const UF: Record<string, string> = {
  Acre: 'AC', Alagoas: 'AL', Amapá: 'AP', Amazonas: 'AM', Bahia: 'BA', Ceará: 'CE', 'Distrito Federal': 'DF',
  'Espírito Santo': 'ES', Goiás: 'GO', Maranhão: 'MA', 'Mato Grosso': 'MT', 'Mato Grosso do Sul': 'MS',
  'Minas Gerais': 'MG', Pará: 'PA', Paraíba: 'PB', Paraná: 'PR', Pernambuco: 'PE', Piauí: 'PI',
  'Rio de Janeiro': 'RJ', 'Rio Grande do Norte': 'RN', 'Rio Grande do Sul': 'RS', Rondônia: 'RO', Roraima: 'RR',
  'Santa Catarina': 'SC', 'São Paulo': 'SP', Sergipe: 'SE', Tocantins: 'TO',
};
/** "São Paulo" → "SP" (só para estados brasileiros). */
const uf = (state?: string, cc?: string) => (state && (cc ?? '').toUpperCase() === 'BR' ? (UF[state] ?? state) : state);

async function getJson<T>(url: string, signal?: AbortSignal, ms = 8000): Promise<T> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  const stop = () => ctrl.abort();
  signal?.addEventListener('abort', stop);
  try {
    const r = await fetch(url, { signal: ctrl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return (await r.json()) as T;
  } finally {
    clearTimeout(t);
    signal?.removeEventListener('abort', stop);
  }
}

// ------------------------------------------------------------------ entradas especiais

/** "01304-001", "01304001" ou "CEP 01304 001" → "01304001". */
export function parseCep(q: string): string | null {
  const m = q.trim().match(/^(?:cep\s*)?(\d{5})[\s.-]?(\d{3})$/i);
  return m ? m[1] + m[2] : null;
}

/** "-23.55, -46.63" → Place (lat, lng — a ordem do Google Maps). */
export function parseLatLng(q: string): Place | null {
  const m = q.trim().match(/^(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (!m) return null;
  const lat = +m[1];
  const lng = +m[2];
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { name: t('Ponto no mapa'), sub: `${lat}, ${lng}`, lat, lng };
}

// ------------------------------------------------------------------ Photon (autocompletar)

interface PhotonFeature {
  geometry: { coordinates: LngLat2 };
  properties: Record<string, string | undefined>;
}

export function photonToPlace(f: PhotonFeature): Place {
  const p = f.properties;
  const street = [p.street, p.housenumber].filter(Boolean).join(', ');
  const name = p.name || street || p.city || 'Lugar';
  const city = p.city || p.county;
  const sub = [p.name && street ? street : '', p.district, city, uf(p.state, p.countrycode), p.countrycode?.toUpperCase() === 'BR' ? '' : p.country]
    .filter((x, i, a) => x && x !== name && a.indexOf(x) === i)
    .join(', ');
  return { name, sub, lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] };
}

/** Caixa aproximada do Brasil (oeste, norte, leste, sul) para favorecer resultados de lá. */
const BRAZIL_VIEWBOX = '-74.1,5.4,-34.6,-33.9';

/** Ordem estável com o Brasil primeiro (a viagem é quase toda no Brasil, mas o mundo continua valendo). */
export function brazilFirst<T>(list: T[], isBr: (x: T) => boolean): T[] {
  return [...list.filter(isBr), ...list.filter((x) => !isBr(x))];
}

const acceptLang = () => (getLang() === 'en' ? 'en,pt-BR' : 'pt-BR');

const photonCache = new Map<string, Promise<Place[]>>();

export function photonSearch(q: string, signal?: AbortSignal): Promise<Place[]> {
  const url = `${PHOTON}/api/?q=${encodeURIComponent(q)}&limit=8`;
  let p = photonCache.get(url);
  if (!p) {
    p = getJson<{ features: PhotonFeature[] }>(url, undefined, 10_000).then((j) =>
      dedupe(brazilFirst(j.features, (f) => f.properties.countrycode?.toUpperCase() === 'BR').map(photonToPlace)),
    );
    // falha não fica no cache
    p.catch(() => photonCache.delete(url));
    photonCache.set(url, p);
  }
  // a requisição continua para o cache, mas quem cancelou não espera por ela
  return signal ? abortable(p, signal) : p;
}

// ------------------------------------------------------------------ Open-Meteo (cidades)

interface CityResult {
  name: string;
  latitude: number;
  longitude: number;
  country?: string;
  country_code?: string;
  admin1?: string;
  admin2?: string;
}

export function cityToPlace(c: CityResult): Place {
  const br = c.country_code === 'BR';
  const sub = [br ? uf(c.admin1, 'BR') : c.admin1, br ? 'Brasil' : c.country]
    .filter((x, i, a) => x && x !== c.name && a.indexOf(x) === i)
    .join(', ');
  return { name: c.name, sub, lat: c.latitude, lng: c.longitude };
}

const cityCache = new Map<string, Promise<Place[]>>();

/** Cidades pelo nome (GeoNames via Open-Meteo): rápido e bom com cidades grandes. */
export function citySearch(q: string, signal?: AbortSignal): Promise<Place[]> {
  const url = `${OPEN_METEO}?name=${encodeURIComponent(q)}&count=6&language=${getLang()}&format=json`;
  let p = cityCache.get(url);
  if (!p) {
    p = getJson<{ results?: CityResult[] }>(url, undefined, 6000).then((j) => (j.results ?? []).map(cityToPlace));
    p.catch(() => cityCache.delete(url));
    cityCache.set(url, p);
  }
  return signal ? abortable(p, signal) : p;
}

/** Junta listas sem repetir o mesmo lugar (mesmo nome a menos de ~30 km). */
export function mergePlaces(...lists: Place[][]): Place[] {
  const out: Place[] = [];
  for (const p of lists.flat()) {
    const n = p.name.toLocaleLowerCase();
    const dup = out.some((o) => o.name.toLocaleLowerCase() === n && Math.abs(o.lat - p.lat) < 0.3 && Math.abs(o.lng - p.lng) < 0.3);
    if (!dup) out.push(p);
  }
  return out;
}

/**
 * Sugestões enquanto digita: cidades + Photon em paralelo. `onPartial` recebe a lista
 * parcial assim que a primeira fonte responde; a promessa termina com a lista completa.
 */
export async function suggest(q: string, signal: AbortSignal, onPartial: (items: Place[]) => void): Promise<Place[]> {
  let cities: Place[] = [];
  let places: Place[] = [];
  const merged = () => mergePlaces(cities, places).slice(0, 10);
  const c = citySearch(q, signal).then((r) => {
    cities = r;
    if (!signal.aborted) onPartial(merged());
  });
  const p = photonSearch(q, signal).then((r) => {
    places = r;
    if (!signal.aborted) onPartial(merged());
  });
  const res = await Promise.allSettled([c, p]);
  if (signal.aborted) throw new DOMException('cancelada', 'AbortError');
  if (res.every((r) => r.status === 'rejected')) throw (res[0] as PromiseRejectedResult).reason;
  return merged();
}

function abortable<T>(p: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new DOMException('cancelada', 'AbortError'));
    signal.addEventListener('abort', () => reject(new DOMException('cancelada', 'AbortError')), { once: true });
    p.then(resolve, reject);
  });
}

const dedupe = (list: Place[]) =>
  list.filter((x, i) => list.findIndex((y) => y.name === x.name && y.sub === x.sub) === i);

// ------------------------------------------------------------------ Nominatim (endereços, ação explícita)

interface NominatimResult {
  name?: string;
  display_name: string;
  lat: string;
  lon: string;
  address?: Record<string, string | undefined>;
}

export function nominatimToPlace(r: NominatimResult): Place {
  const a = r.address ?? {};
  const street = [a.road, a.house_number].filter(Boolean).join(', ');
  const city = a.city || a.town || a.village || a.municipality || a.county;
  const name = r.name || street || city || r.display_name.split(', ')[0];
  const cc = a.country_code;
  const sub = [r.name && street ? street : '', a.suburb || a.neighbourhood, city, uf(a.state, cc), cc === 'br' ? '' : a.country]
    .filter((x, i, arr) => x && x !== name && arr.indexOf(x) === i)
    .join(', ');
  return { name, sub, lng: +r.lon, lat: +r.lat };
}

// política do Nominatim: no máximo 1 requisição por segundo
let nominatimSlot = Promise.resolve();
function nominatim<T>(path: string, signal?: AbortSignal): Promise<T> {
  const run = nominatimSlot.then(() => getJson<T>(`${NOMINATIM}${path}`, signal));
  nominatimSlot = run.then(
    () => new Promise((r) => setTimeout(r, 1000)),
    () => new Promise((r) => setTimeout(r, 1000)),
  );
  return run;
}

/** Endereços no mundo todo, favorecendo o Brasil (uma só requisição). */
export async function searchAddress(q: string, signal?: AbortSignal): Promise<Place[]> {
  const list = await nominatim<NominatimResult[]>(
    `/search?q=${encodeURIComponent(q)}&format=jsonv2&addressdetails=1&limit=10&accept-language=${acceptLang()}&viewbox=${BRAZIL_VIEWBOX}&bounded=0`,
    signal,
  );
  return dedupe(brazilFirst(list, (r) => r.address?.country_code === 'br').map(nominatimToPlace)).slice(0, 8);
}

// ------------------------------------------------------------------ CEP

export async function searchCep(cep: string, signal?: AbortSignal): Promise<Place[]> {
  try {
    const j = await getJson<{
      street?: string; neighborhood?: string; city: string; state: string;
      location?: { coordinates?: { longitude?: string; latitude?: string } };
    }>(`${BRASILAPI}/${cep}`, signal, 5000);
    const c = j.location?.coordinates;
    const name = j.street || j.neighborhood || j.city;
    const sub = [j.street ? j.neighborhood : '', j.city, j.state, `CEP ${cep.slice(0, 5)}-${cep.slice(5)}`].filter(Boolean).join(', ');
    if (c?.latitude && c.longitude) return [{ name, sub, lat: +c.latitude, lng: +c.longitude }];
    // sem coordenadas: localiza a rua pelo endereço
    const found = await searchAddress([j.street, j.neighborhood, j.city, j.state].filter(Boolean).join(', '), signal);
    return found.slice(0, 1).map((p) => ({ ...p, name, sub }));
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    const v = await getJson<{ erro?: boolean; logradouro?: string; bairro?: string; localidade: string; uf: string }>(
      `${VIACEP}/${cep}/json/`,
      signal,
      5000,
    );
    if (v.erro) return [];
    const found = await searchAddress([v.logradouro, v.bairro, v.localidade, v.uf].filter(Boolean).join(', '), signal);
    const name = v.logradouro || v.bairro || v.localidade;
    const sub = [v.logradouro ? v.bairro : '', v.localidade, v.uf, `CEP ${cep.slice(0, 5)}-${cep.slice(5)}`].filter(Boolean).join(', ');
    return found.slice(0, 1).map((p) => ({ ...p, name, sub }));
  }
}

// ------------------------------------------------------------------ reverso (clique no mapa)

/** Nome do ponto clicado: Nominatim (rápido, ação explícita) → Photon → genérico. */
export async function reverseGeocode(lng: number, lat: number): Promise<Place> {
  try {
    const r = await nominatim<NominatimResult & { error?: string }>(
      `/reverse?lat=${lat}&lon=${lng}&format=jsonv2&addressdetails=1&zoom=18&accept-language=${acceptLang()}`,
    );
    if (!r.error) return { ...nominatimToPlace(r), lng, lat };
  } catch {
    /* tenta o Photon */
  }
  try {
    const j = await getJson<{ features: PhotonFeature[] }>(`${PHOTON}/reverse?lon=${lng}&lat=${lat}`, undefined, 4000);
    if (j.features[0]) return { ...photonToPlace(j.features[0]), lng, lat };
  } catch {
    /* segue com o nome genérico */
  }
  return { name: t('Ponto no mapa'), sub: `${lat.toFixed(4)}, ${lng.toFixed(4)}`, lng, lat };
}
