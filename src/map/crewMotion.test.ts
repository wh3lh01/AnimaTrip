import { describe, expect, it } from 'vitest';
import { avatarAlpha, avatarPhase, rideSlot, standSlot, vehicleDx } from './crewMotion';

const hold = (atEnd: boolean, leg = 0) => ({ type: 'hold' as const, leg, atEnd, dur: 2.4 });

describe('avatarPhase', () => {
  it('a pé na abertura e no fim; dentro do veículo no trecho', () => {
    expect(avatarPhase({ type: 'intro', dur: 1 }, 0.5, 2)).toBe(1);
    expect(avatarPhase({ type: 'leg', leg: 0, dur: 5 }, 2, 2)).toBe(0);
    expect(avatarPhase({ type: 'outro', dur: 2 }, 1, 2)).toBe(1);
  });
  it('na partida, sobem no veículo no fim da pausa', () => {
    expect(avatarPhase(hold(false), 0.2, 2)).toBe(1);
    expect(avatarPhase(hold(false), 2.4, 2)).toBe(0);
  });
  it('numa parada do meio: descem, ficam a pé e sobem de novo', () => {
    expect(avatarPhase(hold(true, 0), 0, 2)).toBe(0);
    expect(avatarPhase(hold(true, 0), 1.2, 2)).toBe(1);
    expect(avatarPhase(hold(true, 0), 2.4, 2)).toBe(0);
  });
  it('na última parada, descem e ficam', () => {
    expect(avatarPhase(hold(true, 1), 2.4, 2)).toBe(1);
  });
});

describe('posições', () => {
  it('comboio fica centrado', () => {
    expect([0, 1, 2].map((k) => vehicleDx(k, 3))).toEqual([-46, 0, 46]);
    expect(vehicleDx(0, 1)).toBe(0);
  });
  it('a pé fica à direita dos veículos, em tamanho cheio; sai do centro do veículo, pequeno', () => {
    const st = standSlot(100, 100, 0, 2);
    expect(st.x).toBeGreaterThan(100 + 46);
    expect(st.scale).toBe(1);
    expect(rideSlot(100, 100)).toMatchObject({ x: 100, scale: 0.25 });
  });
  it('no trajeto (dentro do veículo) o avatar fica invisível', () => {
    expect(avatarAlpha(0)).toBe(0);
    expect(avatarAlpha(0.2)).toBeGreaterThan(0);
    expect(avatarAlpha(1)).toBe(1);
  });
});
