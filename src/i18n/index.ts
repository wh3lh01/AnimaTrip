import { EN } from './en';

// Idioma do app. As chaves são o próprio texto em português (o idioma original),
// então t('Reproduzir') devolve "Reproduzir" em PT e "Play" em EN.
// Variáveis entre chaves: t('{n} paradas', { n: 4 }).

export type Lang = 'pt' | 'en';
export const LANGS: { id: Lang; label: string; flag: string }[] = [
  { id: 'pt', label: 'Português (BR)', flag: '🇧🇷' },
  { id: 'en', label: 'English', flag: '🇺🇸' },
];

/** Primeira visita: português (o app é pensado para o Brasil); a troca fica salva. */
export const detectLang = (): Lang => 'pt';

let current: Lang = 'pt';
export const getLang = () => current;
export function applyLang(l: Lang) {
  current = l;
  if (typeof document !== 'undefined') document.documentElement.lang = l === 'en' ? 'en' : 'pt-BR';
}
/** Locale para datas e números. */
export const locale = () => (current === 'en' ? 'en-US' : 'pt-BR');

export function t(pt: string, vars?: Record<string, string | number>): string {
  let s = current === 'en' ? (EN[pt] ?? pt) : pt;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

/** Singular/plural: tn(n, '{n} parada', '{n} paradas'). */
export const tn = (n: number, one: string, many: string) => t(n === 1 ? one : many, { n });
