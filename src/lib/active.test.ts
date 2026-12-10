import { describe, expect, it } from 'vitest';
import { activeTrip, legFromStop } from './active';
import type { Trip } from '../types';

const st = (id: string, hidden = false) => ({ id, name: id, lng: 0, lat: 0, ...(hidden && { hidden }) });

describe('paradas ocultas', () => {
  it('sem ocultas devolve a mesma viagem', () => {
    const trip: Trip = { title: '', stops: [st('a'), st('b')], modes: ['car'] };
    expect(activeTrip(trip)).toBe(trip);
  });
  it('tira a oculta e o trecho a → c usa o transporte que sai de a', () => {
    const trip: Trip = {
      title: '',
      stops: [st('a'), st('b', true), st('c'), st('d')],
      modes: ['plane', 'bus', 'train'],
      convoy: [[{ id: 'm', mode: 'moto', riders: [] }], [], []],
    };
    const a = activeTrip(trip);
    expect(a.stops.map((s) => s.id)).toEqual(['a', 'c', 'd']);
    expect(a.modes).toEqual(['plane', 'train']);
    expect(a.convoy![0][0].mode).toBe('moto');
    expect(legFromStop(trip)).toEqual([0, null, 1, null]);
  });
  it('última parada oculta: o trecho anterior some', () => {
    const trip: Trip = { title: '', stops: [st('a'), st('b'), st('c', true)], modes: ['car', 'bus'] };
    expect(activeTrip(trip).modes).toEqual(['car']);
    expect(legFromStop(trip)).toEqual([0, null, null]);
  });
});
