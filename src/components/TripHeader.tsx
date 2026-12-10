import { useApp } from '../store';
import { MODES } from '../lib/config';
import { tripSubtitle } from '../lib/format';
import { GOOGLE_MAX_WAYPOINTS, googleMapsRoute } from '../lib/navlinks';
import { t } from '../i18n';
import { activeTrip } from '../lib/active';

export function TripHeader() {
  const trip = useApp((s) => activeTrip(s.trip));
  const legs = useApp((s) => s.legs);
  const setTitle = useApp((s) => s.setTitle);
  const collapsed = useApp((s) => !!s.trip.collapsed);
  const total = useApp((s) => s.trip.stops.length);
  const setRouteProps = useApp((s) => s.setRouteProps);
  const used = [...new Set(trip.modes)];
  const gmaps = googleMapsRoute(trip.stops, trip.modes[0]);

  return (
    <section className="trip">
      <div className="title-row">
        <input
          className="title-input"
          value={trip.title}
          maxLength={60}
          placeholder={t('Nome da viagem')}
          aria-label={t('Nome da viagem')}
          onChange={(e) => setTitle(e.target.value)}
        />
        {total > 0 && (
          <button
            className="icon-btn collapse-btn"
            aria-expanded={!collapsed}
            title={collapsed ? t('Expandir rota (mostrar paradas)') : t('Minimizar rota (esconder paradas)')}
            onClick={() => setRouteProps({ collapsed: !collapsed || undefined })}
          >
            {collapsed ? '▸' : '▾'}
          </button>
        )}
      </div>
      <p className="summary">{trip.stops.length ? tripSubtitle(trip, legs) : t('Adicione paradas para montar o roteiro.')}</p>
      {used.length > 0 && (
        <div className="legend">
          {used.map((m) => (
            <span key={m}>
              <i style={{ background: MODES[m].color }} />
              {MODES[m].emoji} {t(MODES[m].label)}
            </span>
          ))}
        </div>
      )}
      {gmaps && (
        <a className="nav-link" href={gmaps.url} target="_blank" rel="noreferrer">
          {t('Abrir rota no Google Maps ↗')}
          {gmaps.truncated && <small> {t('(só as {n} primeiras paradas)', { n: GOOGLE_MAX_WAYPOINTS + 2 })}</small>}
        </a>
      )}
    </section>
  );
}
