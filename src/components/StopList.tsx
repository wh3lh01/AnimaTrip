import { useEffect, useState } from 'react';
import type { Attraction, Leg, ModeId, Stop, Traveler } from '../types';
import { searchSights, titleScore } from '../lib/attractions';
import { addDays, baseDate, datedAfter, diffDays, isIso, prevDate } from '../lib/dates';
import { attrKey, newId, useApp } from '../store';
import { EXAMPLE_TRIP, MAX_VEHICLES_PER_LEG, MODES, MODE_IDS } from '../lib/config';
import { vehiclesOf } from '../lib/crew';
import { googleMapsPlace, wazeNavigate } from '../lib/navlinks';
import { Avatar } from './Avatar';
import { fmtDate } from '../lib/format';
import { fmtKm } from '../lib/geo';
import { downscale } from '../lib/photos';
import { locale, t, t as tr, tn } from '../i18n';
import { activeTrip, legFromStop } from '../lib/active';

export function StopList() {
  const trip = useApp((s) => s.trip);
  const legs = useApp((s) => s.legs);
  const fleet = useApp((s) => s.fleet);
  const replaceTrip = useApp((s) => s.replaceTrip);
  const setRouteProps = useApp((s) => s.setRouteProps);

  if (!trip.stops.length) {
    return (
      <section className="empty">
        <p>{t('Nenhuma parada ainda.')}</p>
        <button
          className="ghost"
          onClick={() =>
            replaceTrip(structuredClone({ ...EXAMPLE_TRIP, stops: EXAMPLE_TRIP.stops.map((s) => ({ ...s, id: newId() })) }))
          }
        >
          {t('Carregar viagem de exemplo')}
        </button>
      </section>
    );
  }

  if (trip.collapsed) {
    return (
      <button className="link-btn collapsed-stops" onClick={() => setRouteProps({ collapsed: undefined })}>
        ▸ {tn(trip.stops.length, 'Mostrar {n} parada', 'Mostrar {n} paradas')}
      </button>
    );
  }

  const active = activeTrip(trip);
  const legsReady = legs.length === active.modes.length;
  const legOf = legFromStop(trip);
  return (
    <section className="stops" aria-label={t('Paradas')}>
      {trip.stops.map((s, i) => (
        <div key={s.id}>
          <StopItem stop={s} i={i} last={i === trip.stops.length - 1} num={s.hidden ? null : active.stops.indexOf(s) + 1} />
          {legOf[i] != null && <LegRow i={i} mode={trip.modes[i]} legs={legsReady ? fleet[legOf[i]!] : undefined} />}
        </div>
      ))}
    </section>
  );
}

function StopItem({ stop: s, i, last, num }: { stop: Stop; i: number; last: boolean; num: number | null }) {
  const open = useApp((st) => st.openStopId === s.id);
  const renaming = useApp((st) => st.renameStopId === s.id);
  const { toggleStop, moveStop, removeStop, updateStop, setStatus, startRename, endRename, toggleHidden } = useApp.getState();
  const disabled = useApp((st) => !!st.busy);
  const meta = [s.date ? fmtDate(s.date) : '', s.note ? '📝' : ''].filter(Boolean).join(' ');

  return (
    <div className={`stop ${s.hidden ? 'is-hidden' : ''}`}>
      <span className="num">{num ?? '–'}</span>
      {s.photo && <img className="thumb" src={s.photo} alt="" />}
      <button className="name" onClick={() => toggleStop(s.id)} title={t('Data, nota e foto')} aria-expanded={open}>
        {s.name}
        <small>
          {s.hidden && <span className="hidden-tag">{t('oculta')} · </span>}
          {s.sub}
          {meta && <span className="has-meta"> · {meta}</span>}
        </small>
      </button>
      <button className="icon-btn" title={t('Renomear parada')} disabled={disabled} onClick={() => startRename(s.id)}>✏️</button>
      <button className="icon-btn" title={t('Subir')} disabled={disabled || i === 0} onClick={() => moveStop(i, -1)}>↑</button>
      <button className="icon-btn" title={t('Descer')} disabled={disabled || last} onClick={() => moveStop(i, 1)}>↓</button>
      <button
        className={`icon-btn eye ${s.hidden ? 'off' : ''}`}
        title={s.hidden ? t('Parada oculta — toque para mostrar no mapa e no vídeo') : t('Parada visível — toque para ocultar do mapa e do vídeo')}
        aria-pressed={!s.hidden}
        disabled={disabled}
        onClick={() => toggleHidden(i)}
      >
        <EyeIcon off={!!s.hidden} />
      </button>
      {open && (
        <div className="details">
          <label className="field">
            {t('Nome da parada')}
            <input
              value={s.name}
              maxLength={80}
              placeholder={t('Ex.: Casa da vó, Mirante, Hotel…')}
              // foca e seleciona o texto quando veio do lápis ou de um clique no mapa
              ref={(el) => {
                if (el && renaming) {
                  el.focus();
                  el.select();
                  endRename();
                }
              }}
              onChange={(e) => updateStop(i, { name: e.target.value })}
              onBlur={(e) => !e.target.value.trim() && updateStop(i, { name: t('Parada {n}', { n: i + 1 }) })}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            />
          </label>
          <label className="field">
            {t('Local (opcional)')}
            <input
              value={s.sub ?? ''}
              maxLength={80}
              placeholder={t('Cidade, estado, país')}
              onChange={(e) => updateStop(i, { sub: e.target.value || undefined })}
            />
          </label>
          <DateField stop={s} i={i} />
          <textarea
            rows={2}
            value={s.note ?? ''}
            placeholder={t('Uma nota sobre essa parada…')}
            onChange={(e) => updateStop(i, { note: e.target.value || undefined })}
          />
          <div className="photo-row">
            {s.photo && <img src={s.photo} alt="" />}
            <label className="file-btn">
              📷 {s.photo ? t('Trocar foto') : t('Adicionar foto')}
              <input
                type="file"
                accept="image/*"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  try {
                    updateStop(i, { photo: await downscale(f, 1024, 0.8) });
                  } catch {
                    setStatus(t('Não consegui ler essa imagem.'));
                  }
                }}
              />
            </label>
            {s.photo && (
              <button className="icon-btn" title={t('Remover foto')} onClick={() => updateStop(i, { photo: undefined })}>✕</button>
            )}
          </div>
          <WhoIsHere stop={s} i={i} />
          <div className="nav-links">
            {t('Abrir no:')}
            <a href={googleMapsPlace(s)} target="_blank" rel="noreferrer">Google Maps ↗</a>
            <a href={wazeNavigate(s)} target="_blank" rel="noreferrer">Waze ↗</a>
          </div>
          <Tours stop={s} i={i} />
          <button className="ghost danger delete-stop" disabled={disabled} onClick={() => removeStop(i)}>
            🗑 {t('Excluir parada')}
          </button>
        </div>
      )}
    </div>
  );
}

/** Passeios da parada: os escolhidos vão para o vídeo; dá para buscar ou pegar das sugestões. */
function Tours({ stop, i }: { stop: Stop; i: number }) {
  const auto = useApp((s) => s.attractions[attrKey(stop)]);
  const { toggleTour, moveTour } = useApp.getState();
  const picked = stop.tours ?? NO_TOURS;
  const isPicked = (a: Attraction) => picked.some((x) => x.id === a.id || x.name === a.name);
  const rest = (auto ?? []).filter((a) => !isPicked(a));

  return (
    <div className="sugg tours">
      <b>
        {t('Passeios desta parada')}{' '}
        <span className="muted">· {picked.length ? tn(picked.length, '{n} no vídeo', '{n} no vídeo') : t('escolha os que aparecem no vídeo')}</span>
      </b>
      {picked.length > 0 && (
        <ul className="picked">
          {picked.map((a, k) => (
            <li key={a.id}>
              {a.img ? <img src={a.img} alt="" loading="lazy" /> : <span className="noimg">📍</span>}
              <span className="tour-name">
                {a.name}
                {a.desc && <small>{a.desc}</small>}
              </span>
              <span className="tour-tools">
                <button className="icon-btn" title={t('Subir')} disabled={k === 0} onClick={() => moveTour(i, k, -1)}>↑</button>
                <button className="icon-btn" title={t('Descer')} disabled={k === picked.length - 1} onClick={() => moveTour(i, k, 1)}>↓</button>
                <button className="icon-btn" title={t('Tirar do vídeo')} onClick={() => toggleTour(i, a)}>✕</button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <TourSearch stop={stop} i={i} isPicked={isPicked} />
      <span className="sugg-head">{t('Famosos por perto')}</span>
      {!auto ? (
        <span className="muted">{t('Buscando…')}</span>
      ) : !rest.length ? (
        <span className="muted">{auto.length ? t('Todos já estão na lista.') : t('Nada encontrado nesta região.')}</span>
      ) : (
        <ul>
          {rest.map((a) => (
            <li key={a.id}>
              {a.img ? <img src={a.img} alt="" loading="lazy" /> : <span className="noimg" />}
              <a href={a.url} target="_blank" rel="noreferrer">
                {a.name}
                {a.desc && <small>{a.desc}</small>}
              </a>
              <button className="add-tour" title={t('Pôr no vídeo')} onClick={() => toggleTour(i, a)}>＋</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const NO_TOURS: Attraction[] = [];

/** Busca de passeio pelo nome (Wikipédia, perto da parada primeiro) ou só o nome digitado. */
function TourSearch({ stop, i, isPicked }: { stop: Stop; i: number; isPicked: (a: Attraction) => boolean }) {
  const [q, setQ] = useState('');
  const [found, setFound] = useState<{ q: string; items: Attraction[] } | null>(null);
  const [loading, setLoading] = useState(false);
  const toggleTour = useApp((s) => s.toggleTour);
  const query = q.trim();

  useEffect(() => {
    if (query.length < 3) return;
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true);
      searchSights(query, stop, ctrl.signal)
        .then((items) => setFound({ q: query, items }))
        .catch(() => !ctrl.signal.aborted && setFound({ q: query, items: [] }))
        .finally(() => !ctrl.signal.aborted && setLoading(false));
    }, 350);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const add = (a: Attraction) => {
    if (!isPicked(a)) toggleTour(i, a);
    setQ('');
    setFound(null);
  };
  const items = found && found.q === query ? found.items.filter((a) => !isPicked(a)) : [];

  return (
    <div className="tour-search">
      <input
        type="search"
        value={q}
        placeholder={t('Adicionar passeio (ex.: Pão de Açúcar, praia…)')}
        aria-label={t('Adicionar passeio')}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          // Enter: o 1º resultado se o título bate com o digitado; senão, só o nome
          if (e.key === 'Enter' && query) add(items[0] && titleScore(query, items[0].name) === 0 ? items[0] : { id: `u${newId()}`, name: query });
          if (e.key === 'Escape') setQ('');
        }}
      />
      {query.length >= 3 && (
        <ul className="tour-results">
          {items.map((a) => (
            <li key={a.id}>
              <button onClick={() => add(a)}>
                {a.img ? <img src={a.img} alt="" loading="lazy" /> : <span className="noimg" />}
                <span>
                  {a.name}
                  {a.desc && <small>{a.desc}</small>}
                </span>
              </button>
            </li>
          ))}
          {loading && <li className="muted">{t('Buscando…')}</li>}
          <li>
            <button className="just-name" onClick={() => add({ id: `u${newId()}`, name: query })}>
              ＋ {t('Adicionar só o nome “{q}”', { q: query })}
            </button>
          </li>
        </ul>
      )}
    </div>
  );
}

function ModePicker({ value, onPick, label, disabled }: { value: ModeId; onPick: (m: ModeId) => void; label: string; disabled: boolean }) {
  return (
    <div className="modes" role="radiogroup" aria-label={label}>
      {MODE_IDS.map((m) => (
        <button
          key={m}
          role="radio"
          aria-checked={m === value}
          className={`mode ${m === value ? 'on' : ''}`}
          title={t(MODES[m].label)}
          disabled={disabled}
          onClick={() => onPick(m)}
        >
          {MODES[m].emoji}
        </button>
      ))}
    </div>
  );
}

/** Trecho entre duas paradas: veículo principal + comboio, e quem vai em cada um. */
function LegRow({ i, mode, legs }: { i: number; mode: ModeId; legs?: Leg[] }) {
  const trip = useApp((s) => s.trip);
  const disabled = useApp((s) => !!s.busy);
  const { setMode, addVehicle, setVehicleMode, removeVehicle, toggleRider } = useApp.getState();
  const color = MODES[mode].color;
  const vehicles = vehiclesOf(trip, i);
  const convoy = trip.convoy?.[i] ?? [];
  const travelers = trip.travelers ?? [];
  const lead = legs?.[0];

  return (
    <div className="leg" style={{ '--legc': color } as React.CSSProperties}>
      <div className="leg-body">
        <div className="leg-main">
          <ModePicker value={mode} onPick={(m) => setMode(i, m)} label={t('Transporte do trecho {n}', { n: i + 1 })} disabled={disabled} />
          <span className="info">
            {lead && lead.mode === mode ? (
              <>
                {fmtKm(lead.length)}
                {legs!.some((l) => l.approx) && <span className="warn">{t('linha reta')}</span>}
              </>
            ) : (
              '…'
            )}
          </span>
        </div>
        {(convoy.length > 0 || travelers.length > 0) && (
          <div className="fleet">
            <div className="veh">
              <span className="veh-icon" title={t('{mode} (principal)', { mode: t(MODES[mode].label) })}>{MODES[mode].emoji}</span>
              <span className="riders">
                {vehicles[0].riders.map((t) => <PresenceToggle key={t.id} t={t} stop={i} />)}
                {!vehicles[0].riders.length && <span className="muted">{t('vazio')}</span>}
              </span>
            </div>
            {convoy.map((v) => (
              <div className="veh extra" key={v.id}>
                <select
                  aria-label={t('Veículo extra')}
                  value={v.mode}
                  disabled={disabled}
                  onChange={(e) => setVehicleMode(i, v.id, e.target.value as ModeId)}
                >
                  {MODE_IDS.map((m) => (
                    <option key={m} value={m}>{`${MODES[m].emoji} ${t(MODES[m].label)}`}</option>
                  ))}
                </select>
                <span className="riders">
                  {travelers.map((t) => (
                    <button
                      key={t.id}
                      className="rider-toggle"
                      disabled={disabled}
                      aria-pressed={v.riders.includes(t.id)}
                      title={v.riders.includes(t.id) ? tr('Tirar {name} deste veículo', { name: t.name }) : tr('Pôr {name} neste veículo', { name: t.name })}
                      onClick={() => toggleRider(i, v.id, t.id)}
                    >
                      <Avatar t={t} size={22} dim={!v.riders.includes(t.id)} />
                    </button>
                  ))}
                </span>
                <button className="icon-btn" title={tr('Remover veículo')} disabled={disabled} onClick={() => removeVehicle(i, v.id)}>
                  ✕
                </button>
              </div>
            ))}
          </div>
        )}
        {convoy.length + 1 < MAX_VEHICLES_PER_LEG && (
          <button className="link-btn" disabled={disabled} onClick={() => addVehicle(i)}>
            {tr('＋ outro veículo neste trecho')}
          </button>
        )}
      </div>
    </div>
  );
}

const NO_ONE: never[] = [];

/** Quem desce do veículo nesta parada: toque no avatar para marcar ou desmarcar. */
function WhoIsHere({ stop, i }: { stop: Stop; i: number }) {
  const travelers = useApp((s) => s.trip.travelers ?? NO_ONE);
  const toggle = useApp((s) => s.toggleAtStop);
  if (!travelers.length) return null;
  const here = travelers.filter((t) => !stop.away?.includes(t.id)).length;
  return (
    <fieldset className="who-here">
      <legend>
        {tr('Quem aparece aqui')} <span className="muted">· {tr('{a} de {b}', { a: here, b: travelers.length })}</span>
      </legend>
      <div className="who-list">
        {travelers.map((t) => {
          const on = !stop.away?.includes(t.id);
          return (
            <button
              key={t.id}
              type="button"
              className={`who ${on ? 'on' : ''}`}
              aria-pressed={on}
              title={on ? tr('{name} aparece nesta parada — toque para tirar', { name: t.name }) : tr('{name} não aparece — toque para incluir', { name: t.name })}
              onClick={() => toggle(i, t.id)}
            >
              <Avatar t={t} size={26} dim={!on} />
              <small>{t.name}</small>
              <span className="check" aria-hidden>{on ? '✓' : ''}</span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

/**
 * Avatar no trecho: toque tira ou põe o viajante neste trajeto (mesma marcação de
 * "Quem aparece aqui" da parada de onde o trecho sai). Quem não vai fica apagado.
 */
function PresenceToggle({ t: who, stop }: { t: Traveler; stop: number }) {
  const on = useApp((s) => !s.trip.stops[stop]?.away?.includes(who.id));
  const disabled = useApp((s) => !!s.busy);
  const toggle = useApp((s) => s.toggleAtStop);
  return (
    <button
      className={`rider-toggle presence ${on ? 'on' : 'off'}`}
      disabled={disabled}
      aria-pressed={on}
      title={on ? tr('{name} vai neste trajeto — toque para tirar', { name: who.name }) : tr('{name} não vai neste trajeto — toque para incluir', { name: who.name })}
      onClick={() => toggle(stop, who.id)}
    >
      <Avatar t={who} size={22} dim={!on} />
    </button>
  );
}

function EyeIcon({ off }: { off: boolean }) {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
      {off && <path d="M3 3l18 18" />}
    </svg>
  );
}

/**
 * Data da parada. Sem data, o calendário abre no mês da parada anterior (ou da última data usada)
 * e há atalhos a partir dela. Ao mudar uma data, oferece mover junto as paradas seguintes.
 */
function DateField({ stop: s, i }: { stop: Stop; i: number }) {
  const stops = useApp((st) => st.trip.stops);
  const lastDate = useApp((st) => st.lastDate);
  const { updateStop, shiftDatesAfter } = useApp.getState();
  const [offer, setOffer] = useState<{ delta: number; n: number } | null>(null);
  const base = baseDate(stops, i, lastDate ?? undefined);
  const prev = prevDate(stops, i);

  const change = (date: string | undefined) => {
    const old = s.date;
    updateStop(i, { date });
    const n = datedAfter(stops, i);
    const delta = isIso(old) && isIso(date) ? diffDays(old, date) : 0;
    setOffer(delta && n ? { delta, n } : null);
  };
  const short = (d: string) =>
    new Date(`${d}T12:00:00`).toLocaleDateString(locale(), { day: 'numeric', month: 'short' });
  const chips: [string, string][] = base
    ? prev
      ? [
          [t('Mesmo dia ({d})', { d: short(base) }), base],
          [t('+1 dia'), addDays(base, 1)],
          [t('+2 dias'), addDays(base, 2)],
          [t('+1 semana'), addDays(base, 7)],
        ]
      : [[t('Última data ({d})', { d: short(base) }), base]]
    : [];

  return (
    <div className="date-field">
      <input
        type="date"
        value={s.date ?? ''}
        aria-label={t('Data')}
        // vazio: o calendário abre no mês da data-base (o mínimo puxa o mês inicial)
        min={!s.date && base ? base : undefined}
        onChange={(e) => change(e.target.value || undefined)}
      />
      {!s.date && chips.length > 0 && (
        <div className="date-chips">
          {chips.map(([label, d]) => (
            <button key={label} type="button" onClick={() => change(d)}>
              {label}
            </button>
          ))}
        </div>
      )}
      {offer && (
        <div className="shift-offer">
          <button
            type="button"
            onClick={() => {
              shiftDatesAfter(i, offer.delta);
              setOffer(null);
            }}
          >
            ↪ {tn(offer.n, 'Mover a próxima parada também ({d})', 'Mover as próximas {n} paradas também ({d})').replace(
              '{d}',
              (offer.delta > 0 ? '+' : '−') + tn(Math.abs(offer.delta), '{n} dia', '{n} dias'),
            )}
          </button>
          <button type="button" className="icon-btn" title={t('Não')} onClick={() => setOffer(null)}>✕</button>
        </div>
      )}
    </div>
  );
}
