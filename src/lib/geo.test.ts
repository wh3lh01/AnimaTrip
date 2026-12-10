import { describe, expect, it } from 'vitest';
import { along, bearingDeg, chainWorldCopies, greatCircle, hav, measure, sliceTo } from './geo';
import type { LngLat2 } from '../types';

const SP: LngLat2 = [-46.6559, -23.5614];
const LIS: LngLat2 = [-9.1393, 38.7223];

describe('hav', () => {
  it('mede São Paulo → Lisboa em ~7.900 km', () => {
    expect(hav(SP, LIS) / 1000).toBeGreaterThan(7850);
    expect(hav(SP, LIS) / 1000).toBeLessThan(7980);
  });
  it('é zero para o mesmo ponto', () => expect(hav(SP, SP)).toBe(0));
});

describe('bearingDeg', () => {
  it('norte é 0° e leste é 90°', () => {
    expect(bearingDeg([0, 0], [0, 1])).toBeCloseTo(0, 5);
    expect(bearingDeg([0, 0], [1, 0])).toBeCloseTo(90, 5);
  });
});

describe('greatCircle', () => {
  it('começa e termina nos pontos dados', () => {
    const line = greatCircle(SP, LIS, 50);
    expect(line).toHaveLength(51);
    expect(line[0][0]).toBeCloseTo(SP[0], 6);
    expect(line[50][0]).toBeCloseTo(LIS[0], 6);
    expect(line[50][1]).toBeCloseTo(LIS[1], 6);
  });
  it('atravessa o antimeridiano sem saltar', () => {
    const line = greatCircle([170, 0], [-170, 0], 20);
    for (let i = 1; i < line.length; i++) expect(Math.abs(line[i][0] - line[i - 1][0])).toBeLessThan(5);
    expect(line[20][0]).toBeCloseTo(190, 6);
  });
});

describe('along / sliceTo', () => {
  const leg = measure([[0, 0], [0, 1], [1, 1]], 'car');
  it('interpola no meio do primeiro segmento', () => {
    const { pt, idx } = along(leg, leg.cum[1] / 2);
    expect(idx).toBe(0);
    expect(pt[1]).toBeCloseTo(0.5, 6);
  });
  it('limita aos extremos', () => {
    expect(along(leg, -5).pt).toEqual([0, 0]);
    expect(along(leg, leg.length + 5).pt).toEqual([1, 1]);
  });
  it('corta a linha até a distância', () => {
    const part = sliceTo(leg, leg.cum[1] + 1);
    expect(part).toHaveLength(3);
    expect(part[1]).toEqual([0, 1]);
  });
});

describe('chainWorldCopies', () => {
  it('desloca o trecho seguinte para a cópia do mundo onde o anterior terminou', () => {
    const flight = measure(greatCircle([170, 0], [-170, 0], 8), 'plane'); // termina em 190
    const bus = measure([[-170, 0], [-169, 0]], 'bus');
    const [, b] = chainWorldCopies([flight, bus]);
    expect(b.coords[0][0]).toBeCloseTo(190, 6);
    expect(b.coords[1][0]).toBeCloseTo(191, 6);
  });
});
