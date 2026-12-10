import { afterEach, describe, expect, it } from 'vitest';
import { applyLang, t, tn } from './index';
import { EN } from './en';

// código-fonte do app como texto (sem os testes)
const sources = import.meta.glob<string>(['../**/*.{ts,tsx}', '!../**/*.test.ts'], { query: '?raw', import: 'default', eager: true });

describe('i18n', () => {
  afterEach(() => applyLang('pt'));

  it('português devolve a chave; inglês traduz e preenche variáveis', () => {
    expect(t('Parada {n}', { n: 3 })).toBe('Parada 3');
    applyLang('en');
    expect(t('Parada {n}', { n: 3 })).toBe('Stop 3');
    expect(tn(1, '{n} parada', '{n} paradas')).toBe('1 stop');
    expect(tn(4, '{n} parada', '{n} paradas')).toBe('4 stops');
  });

  it('todo texto marcado com t()/tn() e todo rótulo de config tem tradução em inglês', () => {
    const keys = new Set<string>();
    for (const s of Object.values(sources)) {
      for (const m of s.matchAll(/\btr?\(\s*'([^']*)'/g)) keys.add(m[1]);
      for (const m of s.matchAll(/\btn\([^,]+,\s*'([^']*)',\s*'([^']*)'/g)) keys.add(m[1]).add(m[2]);
    }
    for (const m of sources['../lib/config.ts'].matchAll(/label: '([^']*)'/g)) keys.add(m[1]);
    const missing = [...keys].filter((k) => !(k in EN));
    expect(missing).toEqual([]);
    expect(keys.size).toBeGreaterThan(100);
  });
});

describe('números por idioma', () => {
  afterEach(() => applyLang('pt'));
  it('km com vírgula em PT e ponto em EN', async () => {
    const { fmtKm } = await import('../lib/geo');
    expect(fmtKm(12_345)).toBe('12,3 km');
    expect(fmtKm(8_175_000)).toBe('8.175 km');
    applyLang('en');
    expect(fmtKm(12_345)).toBe('12.3 km');
    expect(fmtKm(8_175_000)).toBe('8,175 km');
  });
});
