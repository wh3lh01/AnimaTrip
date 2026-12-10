import type { ConvoyVehicle, ModeId, Traveler, Trip } from '../types';

export interface LegVehicle {
  /** 0 = veículo principal */
  k: number;
  mode: ModeId;
  riders: Traveler[];
}

export const convoyAt = (trip: Trip, i: number): ConvoyVehicle[] => trip.convoy?.[i] ?? [];

/** Veículos do trecho i (principal + comboio) com quem vai em cada um. */
export function vehiclesOf(trip: Trip, i: number): LegVehicle[] {
  const travelers = trip.travelers ?? [];
  const extra = convoyAt(trip, i);
  const taken = new Set(extra.flatMap((v) => v.riders));
  return [
    { k: 0, mode: trip.modes[i], riders: travelers.filter((t) => !taken.has(t.id)) },
    ...extra.map((v, j) => ({
      k: j + 1,
      mode: v.mode,
      riders: v.riders.map((id) => travelers.find((t) => t.id === id)).filter((t): t is Traveler => !!t),
    })),
  ];
}

/** Todos os modos usados na viagem (para a legenda). */
export const modesUsed = (trip: Trip): ModeId[] => [
  ...new Set([...trip.modes, ...(trip.convoy ?? []).flatMap((c) => c.map((v) => v.mode))]),
];

/** Garante convoy com o mesmo tamanho de modes. */
export const normConvoy = (trip: Trip): ConvoyVehicle[][] => trip.modes.map((_, i) => convoyAt(trip, i));

/** Esse viajante aparece (desce do veículo) na parada i? */
export const isAtStop = (trip: Trip, stop: number, travelerId: string) =>
  !trip.stops[stop]?.away?.includes(travelerId);
