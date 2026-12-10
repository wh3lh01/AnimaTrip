import { LANGS, t } from '../i18n';
import { useApp } from '../store';

/** PT-BR ⇄ EN no topo do menu. */
export function LangSwitch() {
  const lang = useApp((s) => s.lang);
  const setLang = useApp((s) => s.setLang);
  return (
    <div className="lang-switch" role="radiogroup" aria-label={t('Idioma')}>
      {LANGS.map((l) => (
        <button
          key={l.id}
          role="radio"
          aria-checked={lang === l.id}
          className={lang === l.id ? 'on' : ''}
          title={l.label}
          onClick={() => setLang(l.id)}
        >
          {l.id === 'pt' ? 'PT' : 'EN'}
        </button>
      ))}
    </div>
  );
}
