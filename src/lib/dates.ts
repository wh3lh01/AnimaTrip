import type { Stop } from '../types';

// Datas yyyy-mm-dd, sempre em UTC (sem fuso: um dia é um dia).
const DAY = 864e5;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export const isIso = (d?: string): d is string => !!d && ISO.test(d);
const toMs = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));

export const addDays = (d: string, n: number) => new Date(toMs(d) + n * DAY).toISOString().slice(0, 10);
export const diffDays = (a: string, b: string) => Math.round((toMs(b) - toMs(a)) / DAY);

/** Data da parada com data mais próxima antes de i. */
export function prevDate(stops: Stop[], i: number): string | undefined {
  for (let k = i - 1; k >= 0; k--) if (isIso(stops[k].date)) return stops[k].date;
  return undefined;
}

/** Base para sugerir a data da parada i: a anterior com data; senão, a última data usada. */
export const baseDate = (stops: Stop[], i: number, lastUsed?: string) => prevDate(stops, i) ?? (isIso(lastUsed) ? lastUsed : undefined);

/** Quantas paradas depois de i têm data (as que andariam junto). */
export const datedAfter = (stops: Stop[], i: number) => stops.slice(i + 1).filter((s) => isIso(s.date)).length;

/** Move em `delta` dias as datas das paradas depois de i. */
export const shiftAfter = (stops: Stop[], i: number, delta: number): Stop[] =>
  stops.map((s, k) => (k > i && isIso(s.date) ? { ...s, date: addDays(s.date, delta) } : s));
