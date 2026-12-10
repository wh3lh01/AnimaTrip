import { useApp } from '../store';
import { ASPECTS, STYLES } from '../lib/config';
import type { AspectId, Quality, StyleId } from '../types';
import { t } from '../i18n';

export function SettingsPanel() {
  const settings = useApp((s) => s.settings);
  const set = useApp((s) => s.setSettings);
  const disabled = useApp((s) => !!s.busy);

  return (
    <details className="settings">
      <summary>{t('Ajustes do vídeo')}</summary>
      <fieldset disabled={disabled}>
        <label className="range">
          <span>
            {t('Duração do trajeto')} <output>{settings.duration} s</output>
          </span>
          <input type="range" min={6} max={60} step={1} value={settings.duration} onChange={(e) => set({ duration: +e.target.value })} />
        </label>
        <div className="row">
          <label>
            {t('Estilo')}
            <select value={settings.style} onChange={(e) => set({ style: e.target.value as StyleId })}>
              {Object.entries(STYLES).map(([k, v]) => (
                <option key={k} value={k}>{t(v.label)}</option>
              ))}
            </select>
          </label>
          <label>
            {t('Formato')}
            <select value={settings.aspect} onChange={(e) => set({ aspect: e.target.value as AspectId })}>
              {Object.entries(ASPECTS).map(([k, v]) => (
                <option key={k} value={k}>{t(v.label)}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="row">
          <label>
            {t('Qualidade')}
            <select value={settings.quality} onChange={(e) => set({ quality: e.target.value as Quality })}>
              <option value="720">720p</option>
              <option value="1080">1080p</option>
            </select>
          </label>
        </div>
        <label className="check">
          <input type="checkbox" checked={settings.overlays} onChange={(e) => set({ overlays: e.target.checked })} /> {t('Título, cartões e legenda no vídeo')}
        </label>
        <label className="check">
          <input type="checkbox" checked={settings.suggestions} onChange={(e) => set({ suggestions: e.target.checked })} /> {t('Passeios famosos na chegada (quando a parada não tiver passeios escolhidos)')}
        </label>
      </fieldset>
    </details>
  );
}
