import type { MapController } from './MapController';

// Uma única instância de mapa por página; a UI acessa por aqui.
let current: MapController | null = null;

export const setController = (c: MapController | null) => {
  current = c;
};
export const getController = () => current;
