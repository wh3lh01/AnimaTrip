import type { Leg, Trip } from '../types';
import { activeTrip } from './active';
import { allRoutes, routeColor, type AppState } from '../store';

export interface RouteView {
  trip: Trip;
  legs: Leg[];
  color: string;
}

type S = Pick<AppState, 'trip' | 'routes' | 'routeIdx' | 'fleet' | 'otherFleets'>;

/** Rotas (só paradas visíveis) com os trechos já calculados e a cor de cada uma. */
export function routeViews(s: S, filter: (r: Trip, i: number) => boolean): RouteView[] {
  return allRoutes(s).flatMap((r, i) => {
    if (!filter(r, i)) return [];
    const fleet = i === s.routeIdx || !s.routes.length ? s.fleet : (s.otherFleets[r.id ?? ''] ?? []);
    return [{ trip: activeTrip(r), legs: fleet.map((f) => f[0]), color: routeColor(r, i) }];
  });
}

/** Rotas vinculadas prontas para o vídeo (com trechos calculados). */
export const linkedViews = (s: S) =>
  routeViews(s, (r) => r.linked !== false).filter((v) => v.legs.length > 0 && v.legs.length === v.trip.stops.length - 1);

/** Título do vídeo das rotas vinculadas. */
export const linkedTitle = (views: RouteView[]) => views.map((v) => v.trip.title).filter(Boolean).join(' & ');
