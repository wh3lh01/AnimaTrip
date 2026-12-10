import { describe, expect, it } from 'vitest';
import { decodeTrip, encodeTrip } from './share';
import { DEFAULT_SETTINGS } from './config';
import type { Trip } from '../types';

let n = 0;
const id = () => `id${++n}`;

const trip: Trip = {
  title: 'Férias no Nordeste — São Luís',
  stops: [
    { id: 'a', name: 'Fortaleza', sub: 'CE', lng: -38.5267, lat: -3.7319, date: '2026-01-10', note: 'Praia de Iracema ☀️' },
    { id: 'b', name: 'Jericoacoara', lng: -40.5137, lat: -2.7975, photo: 'data:image/jpeg;base64,AAAA' },
  ],
  modes: ['bus'],
};

describe('encodeTrip / decodeTrip', () => {
  it('ida e volta preserva título, paradas, datas, notas e modos (com acentos e emoji)', () => {
    const code = encodeTrip(trip, { ...DEFAULT_SETTINGS, duration: 300, style: 'satelite', tilt: false });
    expect(code).toMatch(/^[\w-]+$/);
    const out = decodeTrip(code, id);
    expect(out.trip.title).toBe(trip.title);
    expect(out.trip.modes).toEqual(['bus']);
    expect(out.trip.stops[0]).toMatchObject({ name: 'Fortaleza', sub: 'CE', date: '2026-01-10', note: 'Praia de Iracema ☀️' });
    expect(out.settings).toMatchObject({ duration: 300, style: 'satelite', tilt: false });
  });
  it('não leva fotos no link', () => {
    const out = decodeTrip(encodeTrip(trip, DEFAULT_SETTINGS), id);
    expect(out.trip.stops[1].photo).toBeUndefined();
  });
  it('rejeita lixo', () => {
    expect(() => decodeTrip('nao-e-um-link', id)).toThrow();
  });
  it('leva viajantes e comboio (sem fotos), com novos ids coerentes', () => {
    const t: Trip = {
      ...trip,
      stops: [...trip.stops, { id: 'c', name: 'Camocim', lng: -40.84, lat: -2.9 }],
      modes: ['car', 'bus'],
      travelers: [
        { id: 'ana', name: 'Ana', emoji: '👩', color: '#e4572e' },
        { id: 'beto', name: 'Beto', photo: 'data:image/jpeg;base64,BBBB', color: '#1f5eff' },
      ],
      convoy: [[{ id: 'm', mode: 'moto', riders: ['beto'] }], []],
    };
    const out = decodeTrip(encodeTrip(t, DEFAULT_SETTINGS), id).trip;
    expect(out.travelers?.map((x) => [x.name, x.emoji, x.photo])).toEqual([['Ana', '👩', undefined], ['Beto', undefined, undefined]]);
    const beto = out.travelers![1].id;
    expect(beto).not.toBe('beto');
    expect(out.convoy?.[0]).toEqual([{ id: expect.any(String), mode: 'moto', riders: [beto] }]);
    expect(out.convoy?.[1]).toEqual([]);
  });
});

describe('quem aparece em cada parada no link', () => {
  it('preserva os viajantes ausentes por parada', () => {
    let n = 0;
    const id = () => 'id' + n++;
    const trip = {
      title: 'T',
      modes: ['car' as const],
      stops: [
        { id: 'a', name: 'A', lng: 0, lat: 0 },
        { id: 'b', name: 'B', lng: 1, lat: 1, away: ['t2'] },
      ],
      travelers: [
        { id: 't1', name: 'Ana', emoji: '👩', color: '#e4572e' },
        { id: 't2', name: 'Beto', emoji: '🧔', color: '#1f5eff' },
      ],
    };
    const { trip: out } = decodeTrip(encodeTrip(trip, DEFAULT_SETTINGS), id);
    const beto = out.travelers!.find((t) => t.name === 'Beto')!.id;
    expect(out.stops[0].away).toBeUndefined();
    expect(out.stops[1].away).toEqual([beto]);
  });
});

describe('passeios no link', () => {
  it('preserva nome, foto e descrição dos passeios de cada parada', () => {
    const trip = {
      title: 'T',
      modes: ['car' as const],
      stops: [
        { id: 'a', name: 'A', lng: 0, lat: 0 },
        { id: 'b', name: 'Rio', lng: 1, lat: 1, tours: [{ id: 'x', name: 'Cristo Redentor', img: 'https://upload.wikimedia.org/a.jpg', desc: 'estátua' }, { id: 'y', name: 'Praia X' }] },
      ],
    };
    const { trip: out } = decodeTrip(encodeTrip(trip, DEFAULT_SETTINGS), () => 'id');
    expect(out.stops[0].tours).toBeUndefined();
    expect(out.stops[1].tours!.map((a) => [a.name, a.img, a.desc])).toEqual([
      ['Cristo Redentor', 'https://upload.wikimedia.org/a.jpg', 'estátua'],
      ['Praia X', undefined, undefined],
    ]);
  });
});
