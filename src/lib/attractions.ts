import type { Attraction } from '../types';
import { md5 } from './md5';
import { getLang } from '../i18n';

// Passeios famosos perto de um ponto.
// 1) Wikidata: itens com coordenada num raio de 15 km, ordenados pelo número de
//    Wikipédias que têm artigo sobre eles (bom indicador de fama), sem cidades,
//    pessoas, eventos, empresas, aeroportos etc.
// 2) Reserva: busca geográfica da Wikipédia em português (raio de 10 km).

const WDQS = 'https://query.wikidata.org/sparql';
const wiki = () => `https://${getLang()}.wikipedia.org`;
const CACHE_KEY = 'rota-animada:passeios:v3';
const TTL = 30 * 24 * 3600 * 1000;

// Q5 pessoa, aeroportos, metrô/estações, universidade, hospital, empresas, clubes, rios, países históricos, eventos
const EXCLUDED = [
  'Q5', 'Q1248784', 'Q644371', 'Q5503', 'Q928830', 'Q55488', 'Q3918', 'Q16917', 'Q1093829', 'Q4830453',
  'Q476028', 'Q1622272', 'Q4022', 'Q3024240', 'Q1656682', 'Q18608583', 'Q46970',
];

const sparql = (lng: number, lat: number, limit: number, lang = getLang()) => `
SELECT ?item (SAMPLE(?l) AS ?label) (SAMPLE(?d) AS ?desc) (SAMPLE(?i) AS ?img) (MAX(?s) AS ?sl) (SAMPLE(?a) AS ?article) WHERE {
  SERVICE wikibase:around { ?item wdt:P625 ?c. bd:serviceParam wikibase:center "Point(${lng} ${lat})"^^geo:wktLiteral; wikibase:radius "15". }
  ?item wikibase:sitelinks ?s. FILTER(?s >= 5)
  ?item wdt:P18 ?i.
  FILTER NOT EXISTS { ?item wdt:P1082 [] }
  FILTER NOT EXISTS { ?item wdt:P585 [] }
  FILTER NOT EXISTS { ?item wdt:P580 [] }
  FILTER NOT EXISTS { ?item wdt:P159 [] }
  FILTER NOT EXISTS { ?item wdt:P31 ?bad. VALUES ?bad { ${EXCLUDED.map((q) => `wd:${q}`).join(' ')} } }
  OPTIONAL { ?a schema:about ?item; schema:isPartOf <https://${lang}.wikipedia.org/> }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "${lang === 'en' ? 'en,pt' : 'pt,en'}". ?item rdfs:label ?l. ?item schema:description ?d. }
} GROUP BY ?item ORDER BY DESC(?sl) LIMIT ${limit}`;

type Binding = Record<string, { value: string } | undefined>;

async function getJson<T>(url: string, ms: number, headers?: Record<string, string>): Promise<T> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return (await r.json()) as T;
  } finally {
    clearTimeout(t);
  }
}

/**
 * Miniatura de 250 px (tamanho padrão) direto em upload.wikimedia.org, que libera CORS —
 * necessário para a imagem entrar no vídeo. O redirecionamento de Special:FilePath não libera.
 * Caminho: thumb/<md5[0]>/<md5[0..2]>/<arquivo>/250px-<arquivo>[.png para SVG].
 */
export function commonsThumb(fileUrl: string): string | undefined {
  const raw = decodeURIComponent(fileUrl.split('/Special:FilePath/').pop() ?? '').replace(/ /g, '_');
  if (!raw) return undefined;
  const name = raw[0].toUpperCase() + raw.slice(1);
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  if (!['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg'].includes(ext)) return undefined; // tif/pdf/djvu têm outro formato
  const h = md5(name);
  const enc = encodeURIComponent(name);
  return `https://upload.wikimedia.org/wikipedia/commons/thumb/${h[0]}/${h.slice(0, 2)}/${enc}/250px-${enc}${ext === 'svg' ? '.png' : ''}`;
}

export function parseWikidata(bindings: Binding[], excludeName?: string): Attraction[] {
  const seen = new Set<string>();
  const out: Attraction[] = [];
  for (const b of bindings) {
    const name = b.label?.value;
    const id = b.item?.value.split('/').pop();
    if (!name || !id || /^Q\d+$/.test(name)) continue;
    const norm = name.toLocaleLowerCase('pt-BR');
    if (seen.has(norm) || norm === excludeName?.toLocaleLowerCase('pt-BR')) continue;
    seen.add(norm);
    out.push({
      id,
      name,
      desc: b.desc?.value,
      img: b.img ? commonsThumb(b.img.value) : undefined,
      url: b.article?.value ?? `https://www.wikidata.org/wiki/${id}`,
    });
  }
  return out;
}

async function fromWikidata(lng: number, lat: number, excludeName?: string): Promise<Attraction[]> {
  const q = sparql(+lng.toFixed(4), +lat.toFixed(4), 8);
  const j = await getJson<{ results: { bindings: Binding[] } }>(`${WDQS}?format=json&query=${encodeURIComponent(q)}`, 20_000, {
    Accept: 'application/sparql-results+json',
  });
  return parseWikidata(j.results.bindings, excludeName);
}

async function fromWikipedia(lng: number, lat: number, excludeName?: string): Promise<Attraction[]> {
  const url =
    `${wiki()}/w/api.php?action=query&generator=geosearch&ggscoord=${lat}|${lng}&ggsradius=10000&ggslimit=40` +
    `&prop=pageimages|description|info&piprop=thumbnail&pithumbsize=250&format=json&formatversion=2&origin=*`;
  type Page = { pageid: number; title: string; description?: string; length: number; thumbnail?: { source: string } };
  const j = await getJson<{ query?: { pages: Page[] } }>(url, 10_000);
  const skip = /^(Embaixada|Hospital|Escola|Esta[çc][ãa]o|Aeroporto|R[áa]dio|Jornal|Assembleia|Freguesia|Edif[íi]cio|Embassy|School|Station|Airport|Radio|Newspaper|Building)/i;
  return (j.query?.pages ?? [])
    .filter((p) => p.thumbnail && !skip.test(p.title) && p.title !== excludeName)
    .sort((a, b) => b.length - a.length)
    .map((p) => ({
      id: `w${p.pageid}`,
      name: p.title,
      desc: p.description,
      img: p.thumbnail!.source,
      url: `${wiki()}/?curid=${p.pageid}`,
    }));
}

function readCache(): Record<string, { at: number; items: Attraction[] }> {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}');
  } catch {
    return {};
  }
}

/** Até `limit` passeios famosos perto do ponto (cache de 30 dias no navegador). */
export async function fetchAttractions(key: string, lng: number, lat: number, excludeName?: string, limit = 8): Promise<Attraction[]> {
  // cache separado por idioma (o português mantém a chave antiga)
  if (getLang() !== 'pt') key = `${getLang()}:${key}`;
  const cached = readCache()[key];
  if (cached && Date.now() - cached.at < TTL) return cached.items;
  let items: Attraction[];
  try {
    items = (await fromWikidata(lng, lat, excludeName)).slice(0, limit);
  } catch {
    // reserva mais fraca: não vai para o cache, para tentar o Wikidata de novo depois
    return (await fromWikipedia(lng, lat, excludeName)).slice(0, limit);
  }
  try {
    const all = readCache();
    all[key] = { at: Date.now(), items };
    localStorage.setItem(CACHE_KEY, JSON.stringify(all));
  } catch {
    /* cache é opcional */
  }
  return items;
}

/**
 * Busca um passeio pelo nome na Wikipédia: primeiro perto da parada (~30 km), depois em geral.
 * Traz foto e descrição quando há artigo.
 */
export async function searchSights(q: string, near: { lng: number; lat: number }, signal?: AbortSignal): Promise<Attraction[]> {
  type Page = { pageid: number; index: number; title: string; description?: string; thumbnail?: { source: string } };
  const run = async (query: string) => {
    const url =
      `${wiki()}/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(query)}&gsrlimit=6` +
      `&prop=pageimages|description&piprop=thumbnail&pithumbsize=250&format=json&formatversion=2&origin=*`;
    const r = await fetch(url, { signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j = (await r.json()) as { query?: { pages: Page[] } };
    return (j.query?.pages ?? []).sort((a, b) => a.index - b.index);
  };
  const [nearby, general] = await Promise.all([
    run(`${q} nearcoord:30km,${near.lat.toFixed(4)},${near.lng.toFixed(4)}`).catch(() => [] as Page[]),
    run(q).catch(() => [] as Page[]),
  ]);
  const seen = new Set<number>();
  const pages = [...nearby, ...general].filter(
    (p) => !seen.has(p.pageid) && seen.add(p.pageid) && !/desambigua|disambiguation/i.test(p.description ?? ''),
  );
  // perto e com o nome digitado no título primeiro; perto sem o nome depois do geral com o nome
  return pages
    .map((p, k) => ({ p, k, score: titleScore(q, p.title) * 2 + (k < nearby.length ? 0 : 1) }))
    .sort((a, b) => a.score - b.score || a.k - b.k)
    .map((x) => x.p)
    .slice(0, 7)
    .map((p) => ({
      id: `w${p.pageid}`,
      name: p.title,
      desc: p.description,
      img: p.thumbnail?.source,
      url: `${wiki()}/?curid=${p.pageid}`,
    }));
}

const norm = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/** 0 = título contém o texto todo; 1 = contém todas as palavras; 2 = não. */
export function titleScore(q: string, title: string): number {
  const nq = norm(q);
  const nt = norm(title);
  if (nt.includes(nq)) return 0;
  return nq.split(/\s+/).every((w) => nt.includes(w)) ? 1 : 2;
}
