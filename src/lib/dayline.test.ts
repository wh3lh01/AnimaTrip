import { describe, expect, it } from 'vitest';
import { arrivalDays, buildDayline } from './dayline';

describe('arrivalDays', () => {
  it('sem datas: um dia por parada', () => {
    expect(arrivalDays([undefined, undefined, undefined], 10)).toEqual([10, 11, 12]);
  });
  it('interpola paradas sem data e nunca volta no tempo', () => {
    const d = arrivalDays(['2026-03-01', undefined, '2026-03-05', '2026-03-04'], 0);
    expect(d[1] - d[0]).toBe(2);
    expect(d[3]).toBe(d[2]);
  });
});

describe('buildDayline', () => {
  it('duas rotas no mesmo calendário: cada trecho anda no dia de chegada', () => {
    const dl = buildDayline(
      [{ dates: ['2026-03-01', '2026-03-02', '2026-03-04'] }, { dates: ['2026-03-02', '2026-03-04'] }],
      20,
    );
    expect(dl.days).toBe(4);
    expect(dl.dateOf(0)).toBe('2026-03-01');
    // rota A chega no dia 1 e no dia 3; rota B chega no dia 3 → os trechos que chegam no dia 3 andam juntos
    const [a, b] = dl.legs;
    expect(dl.dayAt((a[0].start + a[0].end) / 2)).toBe(1);
    expect(dl.dayAt((a[1].start + a[1].end) / 2)).toBe(3);
    expect(b[0].start).toBeCloseTo(a[1].start);
    // B só entra no dia 1 (2 de março)
    expect(dl.starts[0]).toBe(0);
    expect(dl.dayAt(dl.starts[1] + 0.01)).toBe(1);
    expect(a[1].end).toBeLessThanOrEqual(20);
  });
  it('dia sem movimento passa mais rápido', () => {
    const dl = buildDayline([{ dates: ['2026-03-01', '2026-03-02', '2026-03-10'] }], 30);
    const len = (d: number) => {
      let a = -1, b = -1;
      for (let t = 0; t <= 30; t += 0.01) {
        if (dl.dayAt(t) === d && a < 0) a = t;
        if (dl.dayAt(t) === d) b = t;
      }
      return b - a;
    };
    expect(len(5)).toBeLessThan(len(1) * 0.5);
  });
  it('vários trechos no mesmo dia dividem o dia sem se sobrepor', () => {
    const dl = buildDayline([{ dates: ['2026-03-01', '2026-03-02', '2026-03-02', '2026-03-02'] }], 10);
    const l = dl.legs[0];
    expect(l[0].end).toBeLessThanOrEqual(l[1].start);
    expect(l[1].end).toBeLessThanOrEqual(l[2].start);
  });
});
