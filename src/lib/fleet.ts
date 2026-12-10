import type { Leg, Trip } from '../types';
import { computeLeg } from './services';
import { alignTo, chainWorldCopies } from './geo';
import { convoyAt } from './crew';

/** Trechos de todos os veículos de uma viagem (já só com as paradas visíveis). */
export async function computeFleet(trip: Trip): Promise<Leg[][]> {
  if (trip.stops.length < 2) return [];
  const legOf = (i: number, m: (typeof trip.modes)[number]) => computeLeg(trip.stops[i], trip.stops[i + 1], m);
  const out = await Promise.all(
    trip.modes.map((m, i) => Promise.all([legOf(i, m), ...convoyAt(trip, i).map((v) => legOf(i, v.mode))])),
  );
  const lead = chainWorldCopies(out.map((f) => f[0]));
  // veículos do comboio ficam na mesma cópia do mundo que o principal
  return out.map((f, i) => [lead[i], ...f.slice(1).map((l) => alignTo(l, lead[i].coords[0][0]))]);
}
