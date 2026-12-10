import { describe, expect, it } from 'vitest';
import { googleMapsPlace, googleMapsRoute, wazeNavigate } from './navlinks';

const p = (lat: number, lng: number) => ({ name: 'x', lat, lng });

describe('links de navegação', () => {
  it('rota do Google com origem, paradas, destino e modo', () => {
    const r = googleMapsRoute([p(-23.5, -46.6), p(-23, -45), p(-22.9, -43.17)], 'car')!;
    const u = new URL(r.url);
    expect(u.origin + u.pathname).toBe('https://www.google.com/maps/dir/');
    expect(u.searchParams.get('origin')).toBe('-23.5,-46.6');
    expect(u.searchParams.get('waypoints')).toBe('-23,-45');
    expect(u.searchParams.get('destination')).toBe('-22.9,-43.17');
    expect(u.searchParams.get('travelmode')).toBe('driving');
    expect(r.truncated).toBe(false);
  });
  it('avião não tem modo no Google; mais de 9 paradas no meio é cortado', () => {
    const many = Array.from({ length: 13 }, (_, i) => p(i, i));
    const r = googleMapsRoute(many, 'plane')!;
    const u = new URL(r.url);
    expect(u.searchParams.get('travelmode')).toBeNull();
    expect(u.searchParams.get('waypoints')!.split('|')).toHaveLength(9);
    expect(r.truncated).toBe(true);
    expect(googleMapsRoute([p(0, 0)])).toBeNull();
  });
  it('lugar no Google e navegação no Waze', () => {
    expect(googleMapsPlace(p(-3.73, -38.52))).toBe('https://www.google.com/maps/search/?api=1&query=-3.73%2C-38.52');
    expect(wazeNavigate(p(-3.73, -38.52))).toBe('https://waze.com/ul?ll=-3.73%2C-38.52&navigate=yes');
  });
});
