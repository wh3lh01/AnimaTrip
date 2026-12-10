import type { Leg } from '../types';

export type Segment =
  | { type: 'intro'; dur: number }
  | { type: 'hold'; leg: number; atEnd: boolean; dur: number }
  | { type: 'leg'; leg: number; dur: number }
  | { type: 'outro'; dur: number };

/**
 * Roteiro da animação: abertura na visão geral → parada inicial → trechos
 * (com pausas nas paradas) → chegada → visão geral final.
 * O tempo de cada trecho mistura parte fixa e parte ∝ √distância, para que
 * um voo longo não engula o vídeo e um trecho a pé não passe voando.
 */
export function buildTimeline(legs: Leg[], durationSec: number, dwellOf: (stopIdx: number) => number): Segment[] {
  const n = legs.length;
  if (!n) return [];
  const travel = Math.max(durationSec - 0.7 * (n - 1), n * 1.2);
  const sq = legs.map((l) => Math.sqrt(Math.max(l.length, 1)));
  const S = sq.reduce((a, b) => a + b, 0);
  const tl: Segment[] = [
    { type: 'intro', dur: 1.2 },
    { type: 'hold', leg: 0, atEnd: false, dur: Math.max(1.1, dwellOf(0)) },
  ];
  legs.forEach((_, i) => {
    tl.push({ type: 'leg', leg: i, dur: travel * (0.35 / n + (0.65 * sq[i]) / S) });
    if (i < n - 1) tl.push({ type: 'hold', leg: i, atEnd: true, dur: dwellOf(i + 1) });
  });
  tl.push({ type: 'hold', leg: n - 1, atEnd: true, dur: Math.max(0.9, dwellOf(n)) }, { type: 'outro', dur: 2.4 });
  return tl;
}

export const totalDuration = (tl: Segment[]) => tl.reduce((s, x) => s + x.dur, 0);

/** Segmento ativo no instante t, com progresso u ∈ [0,1] e início do segmento. */
export function locate(tl: Segment[], t: number): { seg: Segment; u: number; start: number } {
  let acc = 0;
  for (const seg of tl) {
    if (t < acc + seg.dur) return { seg, u: (t - acc) / seg.dur, start: acc };
    acc += seg.dur;
  }
  const seg = tl[tl.length - 1];
  return { seg, u: 1, start: acc - seg.dur };
}

export const easeInOut = (u: number) => (u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2);
