import { describe, expect, it } from 'vitest';
import { isAtStop, modesUsed, vehiclesOf } from './crew';
import type { Trip } from '../types';

const trip: Trip = {
  title: 't',
  stops: [],
  modes: ['car', 'plane'],
  travelers: [
    { id: 'a', name: 'Ana', color: '#000' },
    { id: 'b', name: 'Beto', color: '#111' },
    { id: 'c', name: 'Caio', color: '#222' },
  ],
  convoy: [[{ id: 'v', mode: 'moto', riders: ['b', 'x-removido'] }], []],
};

describe('vehiclesOf', () => {
  it('quem não está no comboio vai no veículo principal', () => {
    const [lead, moto] = vehiclesOf(trip, 0);
    expect(lead.mode).toBe('car');
    expect(lead.riders.map((t) => t.id)).toEqual(['a', 'c']);
    expect(moto).toMatchObject({ k: 1, mode: 'moto' });
    expect(moto.riders.map((t) => t.id)).toEqual(['b']); // ignora viajante inexistente
  });
  it('trecho sem comboio tem só o principal com todos', () => {
    const v = vehiclesOf(trip, 1);
    expect(v).toHaveLength(1);
    expect(v[0].riders).toHaveLength(3);
  });
  it('funciona com viagens antigas (sem viajantes nem comboio)', () => {
    expect(vehiclesOf({ title: '', stops: [], modes: ['bus'] }, 0)).toEqual([{ k: 0, mode: 'bus', riders: [] }]);
  });
});

describe('modesUsed', () => {
  it('inclui os modos do comboio, sem repetir', () => expect(modesUsed(trip)).toEqual(['car', 'plane', 'moto']));
});

describe('isAtStop', () => {
  it('todos aparecem por padrão; quem está em away some só naquela parada', () => {
    const trip = {
      title: '',
      modes: ['car'],
      stops: [
        { id: 'a', name: 'A', lng: 0, lat: 0 },
        { id: 'b', name: 'B', lng: 1, lat: 1, away: ['beto'] },
      ],
    } as Trip;
    expect(isAtStop(trip, 0, 'beto')).toBe(true);
    expect(isAtStop(trip, 1, 'beto')).toBe(false);
    expect(isAtStop(trip, 1, 'ana')).toBe(true);
  });
});
