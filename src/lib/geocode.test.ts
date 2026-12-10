import { describe, expect, it } from 'vitest';
import { brazilFirst, cityToPlace, mergePlaces, nominatimToPlace, parseCep, parseLatLng, photonToPlace } from './geocode';

describe('entradas especiais', () => {
  it('reconhece CEP em vários formatos', () => {
    expect(parseCep('01304-001')).toBe('01304001');
    expect(parseCep('01304001')).toBe('01304001');
    expect(parseCep('CEP 01304 001')).toBe('01304001');
    expect(parseCep('rua 01304')).toBeNull();
    expect(parseCep('Avenida Paulista 1578')).toBeNull();
  });
  it('reconhece coordenadas (lat, lng)', () => {
    expect(parseLatLng('-23.5505, -46.6333')).toMatchObject({ lat: -23.5505, lng: -46.6333 });
    expect(parseLatLng('-23.5505 -46.6333')).toMatchObject({ lat: -23.5505 });
    expect(parseLatLng('95, 10')).toBeNull();
    expect(parseLatLng('rua 10, 20')).toBeNull();
  });
});

describe('formatação de endereços', () => {
  it('Nominatim: rua e número como nome, bairro/cidade/UF no subtítulo', () => {
    const p = nominatimToPlace({
      display_name: '1500, Rua Augusta, Consolação, São Paulo, Região Sudeste, 01304-001, Brasil',
      lat: '-23.55',
      lon: '-46.65',
      address: { road: 'Rua Augusta', house_number: '1500', suburb: 'Consolação', city: 'São Paulo', state: 'São Paulo', country: 'Brasil', country_code: 'br' },
    });
    expect(p).toEqual({ name: 'Rua Augusta, 1500', sub: 'Consolação, São Paulo, SP', lat: -23.55, lng: -46.65 });
  });
  it('Nominatim fora do Brasil mostra o país', () => {
    const p = nominatimToPlace({
      name: 'Torre de Belém',
      display_name: 'Torre de Belém, Lisboa, Portugal',
      lat: '38.69',
      lon: '-9.21',
      address: { city: 'Lisboa', state: 'Lisboa', country: 'Portugal', country_code: 'pt' },
    });
    expect(p.sub).toBe('Lisboa, Portugal');
  });
  it('Photon: lugar com nome e endereço', () => {
    const p = photonToPlace({
      geometry: { coordinates: [-43.21, -22.95] },
      properties: { name: 'Cristo Redentor', street: 'Estrada do Corcovado', city: 'Rio de Janeiro', state: 'Rio de Janeiro', countrycode: 'BR', country: 'Brasil' },
    });
    expect(p).toEqual({ name: 'Cristo Redentor', sub: 'Estrada do Corcovado, Rio de Janeiro, RJ', lng: -43.21, lat: -22.95 });
  });
});

describe('brazilFirst', () => {
  it('põe o Brasil primeiro sem perder o resto do mundo, mantendo a ordem', () => {
    const l = [{ c: 'pt', n: 1 }, { c: 'br', n: 2 }, { c: 'us', n: 3 }, { c: 'br', n: 4 }];
    expect(brazilFirst(l, (x) => x.c === 'br').map((x) => x.n)).toEqual([2, 4, 1, 3]);
  });
});

describe('cidades (Open-Meteo)', () => {
  it('cidade brasileira mostra UF e Brasil; estrangeira mostra região e país', () => {
    expect(cityToPlace({ name: 'Salvador', latitude: -12.97, longitude: -38.5, country: 'Brasil', country_code: 'BR', admin1: 'Bahia' }))
      .toEqual({ name: 'Salvador', sub: 'BA, Brasil', lat: -12.97, lng: -38.5 });
    expect(cityToPlace({ name: 'Paris', latitude: 48.85, longitude: 2.35, country: 'França', country_code: 'FR', admin1: 'Ilha de França' }).sub)
      .toBe('Ilha de França, França');
  });
  it('mergePlaces tira o mesmo lugar vindo de duas fontes, mas mantém homônimos distantes', () => {
    const a = [{ name: 'Curitiba', sub: 'PR', lat: -25.43, lng: -49.27 }];
    const b = [
      { name: 'Curitiba', sub: 'Paraná, Brasil', lat: -25.44, lng: -49.28 },
      { name: 'Curitiba', sub: 'Puebla', lat: 19.0, lng: -98.0 },
      { name: 'Jardim Botânico', sub: 'Curitiba', lat: -25.44, lng: -49.24 },
    ];
    expect(mergePlaces(a, b).map((p) => p.sub)).toEqual(['PR', 'Puebla', 'Curitiba']);
  });
});
