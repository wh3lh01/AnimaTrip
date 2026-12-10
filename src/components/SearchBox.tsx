import { useEffect, useRef, useState } from 'react';
import type { Place } from '../types';
import { parseCep, parseLatLng, searchAddress, searchCep, suggest } from '../lib/geocode';
import { useApp } from '../store';
import { t } from '../i18n';

type Source = 'lugares' | 'endereco' | 'cep' | 'coord';
interface Found {
  query: string;
  source: Source;
  items: Place[];
}

const isAbort = (e: unknown) => (e as Error)?.name === 'AbortError';

/**
 * Busca: enquanto digita, sugestões de lugares (Photon); Enter procura o endereço
 * no mundo todo, com o Brasil primeiro (Nominatim); CEP e coordenadas são reconhecidos na hora.
 */
export function SearchBox() {
  const addStop = useApp((s) => s.addStop);
  const disabled = useApp((s) => !!s.busy);
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Found | null>(null);
  const [loading, setLoading] = useState<Source | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const ctrl = useRef<AbortController | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const query = q.trim();
  const cep = parseCep(query);
  const coord = parseLatLng(query);

  const run = (source: Source, task: (signal: AbortSignal, partial: (items: Place[]) => void) => Promise<Place[]>) => {
    ctrl.current?.abort(); // cancela a busca anterior
    const c = new AbortController();
    ctrl.current = c;
    setLoading(source);
    setFailed(false);
    const show = (items: Place[]) => {
      if (c.signal.aborted) return;
      setFound({ query, source, items });
      // sugestões ficam sem marcação (Enter = procurar endereço); endereço/CEP já marcam o 1º (Enter = adicionar)
      setActive(items.length && source !== 'lugares' ? 0 : -1);
    };
    task(c.signal, show)
      .then(show)
      .catch((e) => !isAbort(e) && !c.signal.aborted && setFailed(true))
      .finally(() => ctrl.current === c && setLoading(null));
  };

  // enquanto digita
  useEffect(() => {
    if (query.length < 3 || coord) return;
    timer.current = setTimeout(
      () => {
        if (cep) run('cep', (s) => searchCep(cep, s));
        else run('lugares', (s, partial) => suggest(query, s, partial));
      },
      cep ? 100 : 220,
    );
    return () => clearTimeout(timer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  useEffect(() => () => ctrl.current?.abort(), []);

  const searchAddressNow = () => {
    if (query.length < 3) return;
    clearTimeout(timer.current); // a sugestão pendente não pode atropelar a busca de endereço
    run('endereco', (s) => searchAddress(query, s));
  };

  // resultados mostrados: coordenada digitada, ou a última busca desta mesma consulta
  const items: Place[] = coord ? [coord] : found && found.query === query ? found.items : [];
  const showList = open && query.length >= 3;
  const canAddress = !cep && !coord;

  const pick = (p?: Place) => {
    if (!p) return;
    addStop(p);
    setQ('');
    setFound(null);
    setOpen(false);
  };

  return (
    <section className="search">
      <input
        type="search"
        value={q}
        disabled={disabled}
        placeholder={t('Buscar lugar, endereço ou CEP…')}
        autoComplete="off"
        aria-label={t('Buscar lugar')}
        aria-expanded={showList}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            if (!items.length) return;
            e.preventDefault();
            const d = e.key === 'ArrowDown' ? 1 : -1;
            setActive((a) => (a + d + items.length) % items.length);
          } else if (e.key === 'Enter') {
            e.preventDefault();
            // Enter com um item marcado adiciona; sem item, procura o endereço
            if (active >= 0 && items[active]) pick(items[active]);
            else if (canAddress) searchAddressNow();
          } else if (e.key === 'Escape') setOpen(false);
        }}
      />
      {showList && (
        <ul className="results" role="listbox">
          {items.map((r, i) => (
            <li
              key={`${r.lng},${r.lat},${i}`}
              role="option"
              aria-selected={i === active}
              className={i === active ? 'active' : ''}
              onMouseDown={() => pick(r)}
            >
              {r.name}
              <small>{r.sub}</small>
            </li>
          ))}
          {loading && (
            <li className="none">
              <span className="spinner" aria-hidden /> {loading === 'endereco' ? t('Procurando endereço…') : loading === 'cep' ? t('Consultando CEP…') : t('Buscando…')}
            </li>
          )}
          {!loading && failed && <li className="none">{t('A busca não respondeu. Tente de novo.')}</li>}
          {!loading && !failed && found?.query === query && !items.length && (
            <li className="none">{found.source === 'cep' ? t('CEP não encontrado.') : t('Nada encontrado.')}</li>
          )}
          {canAddress && found?.source !== 'endereco' && (
            <li className="addr" onMouseDown={(e) => (e.preventDefault(), searchAddressNow())}>
              🔎 {t('Procurar endereço:')} <b>“{query}”</b>
              <small>{t('Rua e número, bairro, cidade (Brasil primeiro) — ou aperte Enter')}</small>
            </li>
          )}
        </ul>
      )}
      <p className="hint">{t('Ou clique no mapa para adicionar uma parada.')}</p>
    </section>
  );
}
