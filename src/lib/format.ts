import type { Leg, Trip } from '../types';
import { fmtKm } from './geo';
import { locale, tn } from '../i18n';

export const fmtDate = (d: string) =>
  new Date(`${d}T12:00:00`).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' });

/** "4 paradas · 8.175 km · 2 de mar. – 9 de mar. · 8 dias" */
export function tripSubtitle(trip: Trip, legs: Leg[]): string {
  const parts = [tn(trip.stops.length, '{n} parada', '{n} paradas')];
  const total = legs.reduce((s, l) => s + l.length, 0);
  if (total) parts.push(fmtKm(total));
  const dates = trip.stops.map((s) => s.date).filter((d): d is string => !!d).sort();
  if (dates.length > 1) {
    const days = Math.round((Date.parse(dates[dates.length - 1]) - Date.parse(dates[0])) / 864e5) + 1;
    parts.push(`${fmtDate(dates[0])} – ${fmtDate(dates[dates.length - 1])}`, tn(days, '{n} dia', '{n} dias'));
  } else if (dates.length === 1) {
    parts.push(fmtDate(dates[0]));
  }
  return parts.join(' · ');
}

/** 45 → "45 s"; 150 → "2 min 30 s"; 600 → "10 min". */
export function fmtDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  if (!m) return `${s} s`;
  return s ? `${m} min ${s} s` : `${m} min`;
}
