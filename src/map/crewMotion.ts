import type { Segment } from './timeline';

// Coreografia dos avatares. Tudo em px CSS relativos ao mapa; funções puras (testadas).

/** distância (px) entre veículos do comboio, lado a lado */
export const CONVOY_GAP = 46;
/** tempo para descer/subir do veículo (s) */
const HOP = 0.6;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

export const vehicleDx = (k: number, n: number) => (k - (n - 1) / 2) * CONVOY_GAP;

/**
 * 0 = avatares dentro do veículo, 1 = a pé ao lado dele.
 * Começam a pé na primeira parada, sobem antes de partir, descem a cada chegada
 * e sobem de novo (talvez em outro veículo) antes do próximo trecho.
 */
export function avatarPhase(seg: Segment, ht: number, nLegs: number): number {
  switch (seg.type) {
    case 'intro':
    case 'outro':
      return 1;
    case 'leg':
      return 0;
    case 'hold': {
      const boarding = clamp01((seg.dur - ht) / HOP);
      if (!seg.atEnd) return boarding;
      const out = clamp01(ht / HOP);
      return seg.leg + 1 < nLegs ? Math.min(out, boarding) : out;
    }
  }
}

/** Pausa mínima numa parada com avatares: descer, (trocar de veículo) e subir. */
export const crewDwell = (arriveAndLeave: boolean) => (arriveAndLeave ? 2.4 : 1.4);

/**
 * Ponto de onde o avatar sai (e para onde volta): o centro do veículo, bem pequeno.
 * No trajeto ele fica escondido — só aparece a pé, antes da partida e na chegada.
 */
export function rideSlot(vx: number, vy: number) {
  return { x: vx, y: vy + 12, scale: 0.25 };
}

/** Avatar visível só fora do veículo; some/surge rápido no começo da descida. */
export const avatarAlpha = (p: number) => (p <= 0.02 ? 0 : Math.min(1, p * 2.5));

/** Lugar do avatar j a pé: em fila, à direita dos veículos parados. */
export function standSlot(ax: number, ay: number, j: number, nVehicles: number) {
  return { x: ax + (nVehicles * CONVOY_GAP) / 2 + 24 + j * 40, y: ay + 18, scale: 1 };
}
