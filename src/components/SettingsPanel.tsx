import { useApp } from '../store';
import { ASPECTS, DURATION_STEPS, STYLES, durationStep } from '../lib/config';
import { fmtDuration } from '../lib/format';
import type { AspectId, Quality, StyleId } from '../types';
import { t } from '../i18n';

const PRESETS = [20, 60, 120, 300, 600];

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
            {t('Duração do trajeto')} <output>{fmtDuration(settings.duration)}</output>
          </span>
          <input
            type="range"
            min={0}
            max={DURATION_STEPS.length - 1}
            step={1}
            value={durationStep(settings.duration)}
            aria-valuetext={fmtDuration(settings.duration)}
            onChange={(e) => set({ duration: DURATION_STEPS[+e.target.value] })}
          />
        </label>
        <div className="duration-presets" role="group" aria-label={t('Duração do trajeto')}>
          {PRESETS.map((sec) => (
            <button
              key={sec}
              type="button"
              className={settings.duration === sec ? 'on' : ''}
              aria-pressed={settings.duration === sec}
              onClick={() => set({ duration: sec })}
            >
              {fmtDuration(sec)}
            </button>
          ))}
        </div>
        {settings.duration >= 120 && (
          <p className="hint">
            {t('Vídeo longo: a gravação leva o mesmo tempo do vídeo (~{min} min). Mantenha a aba visível e o aparelho ligado na tomada.', {
              min: Math.ceil(settings.duration / 60),
            })}
          </p>
        )}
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
