import type { Trip } from '../types';

// Paradas ocultas ficam na lista, mas saem do mapa, da rota e do vídeo.
// O trecho entre duas paradas visíveis a → b usa o transporte (e o comboio) que sai de a.

const cache = new WeakMap<Trip, Trip>();

/** A viagem só com as paradas visíveis (mesmo objeto quando nada está oculto). */
export function activeTrip(trip: Trip): Trip {
  if (!trip.stops.some((s) => s.hidden)) return trip;
  let out = cache.get(trip);
  if (out) return out;
  const idx = visibleIndices(trip);
  out = {
    ...trip,
    stops: idx.map((i) => trip.stops[i]),
    modes: idx.slice(0, -1).map((i) => trip.modes[i] ?? trip.modes[trip.modes.length - 1] ?? 'car'),
    convoy: idx.slice(0, -1).map((i) => trip.convoy?.[i] ?? []),
  };
  cache.set(trip, out);
  return out;
}

/** Índices (na lista completa) das paradas visíveis. */
export const visibleIndices = (trip: Trip) => trip.stops.flatMap((s, i) => (s.hidden ? [] : [i]));

/**
 * Para cada parada i da lista completa: índice do trecho ativo que sai dela
 * (ou null se ela está oculta ou não há parada visível depois).
 */
export function legFromStop(trip: Trip): (number | null)[] {
  const idx = visibleIndices(trip);
  const out: (number | null)[] = trip.stops.map(() => null);
  idx.slice(0, -1).forEach((i, k) => (out[i] = k));
  return out;
}
