import { describe, expect, it } from 'vitest';
import { decodePolyline6 } from './services';

describe('decodePolyline6', () => {
  it('decodifica o exemplo de referência (precisão 6) em [lng, lat]', () => {
    // pontos (38.5,-120.2) (40.7,-120.95) (43.252,-126.453)
    const pts = decodePolyline6('_izlhA~rlgdF_{geC~ywl@_kwzCn`{nI');
    expect(pts.map(([lng, lat]) => [+lng.toFixed(3), +lat.toFixed(3)])).toEqual([
      [-120.2, 38.5],
      [-120.95, 40.7],
      [-126.453, 43.252],
    ]);
  });
});
