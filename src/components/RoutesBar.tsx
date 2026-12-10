import { allRoutes, routeColor, useApp } from '../store';
import { ROUTE_COLORS } from '../lib/config';
import { t } from '../i18n';

/** Rotas da viagem: alternar, criar, cor, vínculo com o vídeo e excluir. */
export function RoutesBar() {
  // seletores estáveis (allRoutes cria objetos novos; calcular aqui evita laço de renderização)
  const trip = useApp((s) => s.trip);
  const stored = useApp((s) => s.routes);
  const idx = useApp((s) => s.routeIdx);
  const routes = allRoutes({ trip, routes: stored, routeIdx: idx });
  const disabled = useApp((s) => !!s.busy);
  const { addRoute, switchRoute, removeRoute, setRouteProps } = useApp.getState();
  const many = routes.length > 1;
  const cur = routes[idx] ?? routes[0];

  return (
    <section className="routes" aria-label={t('Rotas')}>
      <div className="route-tabs" role="tablist">
        {many &&
          routes.map((r, i) => (
            <button
              key={r.id ?? i}
              role="tab"
              aria-selected={i === idx}
              className={`route-tab ${i === idx ? 'on' : ''} ${r.linked === false ? 'unlinked' : ''}`}
              style={{ '--rc': routeColor(r, i) } as React.CSSProperties}
              disabled={disabled}
              title={r.linked === false ? t('Fora do vídeo vinculado') : t('Vinculada ao vídeo')}
              onClick={() => switchRoute(i)}
            >
              <i aria-hidden />
              <span>{r.title || t('Rota {n}', { n: i + 1 })}</span>
              {r.linked !== false && <span aria-hidden>🔗</span>}
            </button>
          ))}
        <button className="route-tab add" disabled={disabled} onClick={addRoute} title={t('Criar outra rota, independente desta')}>
          ＋ {many ? t('Rota') : t('Nova rota')}
        </button>
      </div>
      {many && (
        <div className="route-opts">
          <label className="check">
            <input
              type="checkbox"
              checked={cur.linked !== false}
              disabled={disabled}
              onChange={(e) => setRouteProps({ linked: e.target.checked })}
            />{' '}
            {t('Vincular no vídeo (anima junto, pelos dias)')}
          </label>
          <div className="route-colors" role="radiogroup" aria-label={t('Cor da rota')}>
            {ROUTE_COLORS.map((c) => (
              <button
                key={c}
                role="radio"
                aria-checked={routeColor(cur, idx) === c}
                aria-label={c}
                className={routeColor(cur, idx) === c ? 'on' : ''}
                style={{ background: c }}
                disabled={disabled}
                onClick={() => setRouteProps({ color: c })}
              />
            ))}
          </div>
          <button
            className="link-btn danger"
            disabled={disabled}
            onClick={() => window.confirm(t('Excluir a rota “{name}”?', { name: cur.title })) && removeRoute(idx)}
          >
            🗑 {t('Excluir rota')}
          </button>
        </div>
      )}
    </section>
  );
}
