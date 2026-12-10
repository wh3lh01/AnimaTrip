import { getApp, useApp } from '../store';
import { getController } from '../map/instance';
import { encodeTrip } from '../lib/share';
import { canShareLinks, copyText, saveFile, siteUrl } from '../lib/platform';
import { t } from '../i18n';
import { activeTrip } from '../lib/active';
import { linkedTitle, linkedViews } from '../lib/linked';

const stamp = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');

const download = (blob: Blob, name: string) =>
  saveFile(blob, name).catch((e: Error) => getApp().setStatus(t('Não foi possível salvar: {msg}', { msg: e.message })));

export function ActionsBar() {
  const busy = useApp((s) => s.busy);
  const status = useApp((s) => s.status);
  const multi = useApp((s) => s.routes.length > 1);
  const mode = useApp((s) => (s.routes.length > 1 ? s.settings.videoMode : 'route'));
  const linkedCount = useApp((s) => (s.routes.length > 1 ? linkedViews(s).length : 0));
  const hasRoute = useApp((s) =>
    mode === 'linked' ? linkedCount > 0 && !s.routing : s.legs.length > 0 && s.legs.length === activeTrip(s.trip).modes.length && !s.routing,
  );
  const setSettings = useApp((s) => s.setSettings);
  /** o que o Reproduzir/Gravar executa: a rota aberta ou as rotas vinculadas juntas */
  const player = (ctrl: NonNullable<ReturnType<typeof getController>>) => {
    if (mode !== 'linked') return () => ctrl.play();
    const views = linkedViews(getApp());
    return () => ctrl.playLinked(views, linkedTitle(views) || t('Minha viagem'));
  };
  const hasStops = useApp((s) => s.trip.stops.length > 0);
  const { setBusy, setStatus, clearTrip } = getApp();

  const play = async () => {
    const ctrl = getController();
    if (!ctrl) return;
    if (busy === 'playing') return ctrl.stop();
    setBusy('playing');
    try {
      await player(ctrl)();
    } finally {
      setBusy(false);
    }
  };

  const record = async () => {
    const ctrl = getController();
    if (!ctrl) return;
    if (busy === 'recording') return ctrl.stop();
    setBusy('recording');
    setStatus(t('Preparando gravação…'));
    try {
      const out = await ctrl.record(() => setStatus(t('Gravando… mantenha esta aba visível.')), player(ctrl));
      if (!out) return setStatus(t('Gravação cancelada.'));
      download(out.blob, `rota-animada-${stamp()}.${out.ext}`);
      setStatus(t('Vídeo salvo ({ext}, {mb} MB).', { ext: out.ext.toUpperCase(), mb: (out.blob.size / 1e6).toFixed(1) }));
    } catch (e) {
      setStatus(t('Falha na gravação: {msg}', { msg: (e as Error).message }));
    } finally {
      setBusy(false);
    }
  };

  const image = async () => {
    const ctrl = getController();
    if (!ctrl) return;
    download(await ctrl.snapshot(), `rota-animada-${stamp()}.png`);
    setStatus(t('Imagem salva.'));
  };

  const share = async () => {
    const { trip, settings } = getApp();
    if (!canShareLinks()) {
      setStatus(t('Links precisam do endereço do site (VITE_SITE_URL) no build do app.'));
      return;
    }
    await copyText(`${siteUrl()}#r=${encodeTrip(trip, settings)}`, t('Copie o link:'));
    setStatus(t('Link copiado (sem fotos — para incluir fotos, publique pela nuvem).'));
  };

  return (
    <footer className="actions">
      {multi && (
        <div className="video-mode" role="radiogroup" aria-label={t('O que entra no vídeo')}>
          <button role="radio" aria-checked={mode === 'route'} className={mode === 'route' ? 'on' : ''} disabled={!!busy} onClick={() => setSettings({ videoMode: 'route' })}>
            {t('Só esta rota')}
          </button>
          <button role="radio" aria-checked={mode === 'linked'} className={mode === 'linked' ? 'on' : ''} disabled={!!busy} onClick={() => setSettings({ videoMode: 'linked' })}>
            🔗 {t('Vinculadas ({n})', { n: linkedCount })}
          </button>
        </div>
      )}
      <button className="primary" disabled={!hasRoute || busy === 'recording'} onClick={play}>
        {busy === 'playing' ? t('■ Parar') : t('▶ Reproduzir')}
      </button>
      <button className="accent" disabled={!hasRoute || busy === 'playing'} onClick={record}>
        {busy === 'recording' ? t('■ Cancelar gravação') : t('● Gravar vídeo')}
      </button>
      <div className="row small">
        <button className="ghost" disabled={!!busy || !hasStops} onClick={image}>{t('Salvar imagem')}</button>
        <button className="ghost" disabled={!!busy || !hasStops} onClick={share}>{t('Copiar link')}</button>
        <button
          className="ghost danger"
          disabled={!!busy || !hasStops}
          onClick={() => window.confirm(t('Remover todas as paradas?')) && clearTrip()}
        >
          {t('Limpar')}
        </button>
      </div>
      <p className="status" role="status">{status}</p>
    </footer>
  );
}
