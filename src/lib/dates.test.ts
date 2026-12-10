import { describe, expect, it } from 'vitest';
import { addDays, baseDate, datedAfter, diffDays, prevDate, shiftAfter } from './dates';

const st = (date?: string) => ({ id: Math.random().toString(), name: 'x', lng: 0, lat: 0, ...(date && { date }) });

describe('datas', () => {
  it('soma e diferença de dias atravessando mês e ano', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
    expect(diffDays('2026-12-30', '2027-01-02')).toBe(3);
  });
  it('base: a parada anterior com data; sem nenhuma, a última data usada', () => {
    const stops = [st('2027-07-10'), st(), st()];
    expect(prevDate(stops, 2)).toBe('2027-07-10');
    expect(baseDate(stops, 2, '2026-01-01')).toBe('2027-07-10');
    expect(baseDate([st(), st()], 1, '2027-08-01')).toBe('2027-08-01');
    expect(baseDate([st()], 0)).toBeUndefined();
  });
  it('move só as paradas seguintes que têm data', () => {
    const stops = [st('2027-07-10'), st('2027-07-12'), st(), st('2027-07-20')];
    expect(datedAfter(stops, 0)).toBe(2);
    expect(shiftAfter(stops, 0, 3).map((s) => s.date)).toEqual(['2027-07-10', '2027-07-15', undefined, '2027-07-23']);
  });
});
