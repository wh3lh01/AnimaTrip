import { describe, expect, it } from 'vitest';
import { buildTimeline, locate, totalDuration } from './timeline';
import { greatCircle, measure } from '../lib/geo';

const short = measure([[0, 0], [0.01, 0]], 'walk');
const long = measure(greatCircle([-46, -23], [-9, 38]), 'plane');

describe('buildTimeline', () => {
  it('tem abertura, trechos, pausas e fechamento na ordem certa', () => {
    const tl = buildTimeline([short, long], 20, () => 0.7);
    expect(tl.map((s) => s.type)).toEqual(['intro', 'hold', 'leg', 'hold', 'leg', 'hold', 'outro']);
  });
  it('a duração dos trechos soma a duração pedida (menos as pausas)', () => {
    const tl = buildTimeline([short, long], 20, () => 0.7);
    const travel = tl.filter((s) => s.type === 'leg').reduce((a, s) => a + s.dur, 0);
    expect(travel).toBeCloseTo(20 - 0.7, 6);
  });
  it('o voo longo ganha mais tempo que a caminhada, mas não tudo', () => {
    const tl = buildTimeline([short, long], 20, () => 0.7);
    const [a, b] = tl.filter((s) => s.type === 'leg');
    expect(b.dur).toBeGreaterThan(a.dur);
    expect(a.dur).toBeGreaterThan(2);
  });
  it('paradas com conteúdo ficam mais tempo', () => {
    const tl = buildTimeline([short, long], 20, (i) => (i === 1 ? 1.6 : 0.7));
    expect(tl[3]).toMatchObject({ type: 'hold', dur: 1.6 });
  });
});

describe('locate', () => {
  it('encontra o segmento e o progresso', () => {
    const tl = buildTimeline([short], 10, () => 0.7);
    const { seg, u } = locate(tl, 1.2 + 1.1 + 5);
    expect(seg.type).toBe('leg');
    expect(u).toBeGreaterThan(0.4);
    expect(locate(tl, totalDuration(tl) + 10).u).toBe(1);
  });
});
