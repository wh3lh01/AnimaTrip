import { describe, expect, it } from 'vitest';
import { isUuid, safeLink, safePhoto, sanitizeSettings, sanitizeTrip } from './sanitize';

let n = 0;
const nid = () => `id${++n}`;

describe('sanitizeTrip', () => {
  it('descarta paradas sem nome ou com coordenadas inválidas e corrige os modos', () => {
    const t = sanitizeTrip(
      {
        title: 'x'.repeat(500),
        stops: [
          { name: 'A', lng: 0, lat: 0 },
          { name: 'B', lng: 999, lat: 0 },
          { name: '', lng: 1, lat: 1 },
          { name: 'C', lng: '1', lat: 1 },
          { name: 'D', lng: 2, lat: 2, date: '2027-02-31x' },
        ],
        modes: ['rocket'],
      },
      nid,
    );
    expect(t.title).toHaveLength(120);
    expect(t.stops.map((s) => s.name)).toEqual(['A', 'D']);
    expect(t.stops[1].date).toBeUndefined();
    expect(t.modes).toEqual(['car']);
  });

  it('bloqueia javascript:, http e hosts desconhecidos em links e imagens', () => {
    const t = sanitizeTrip(
      {
        stops: [
          {
            name: 'Rio',
            lng: -43,
            lat: -22,
            photo: 'https://evil.example/track.gif',
            tours: [
              { name: 'Cristo', url: 'javascript:alert(1)', img: 'http://upload.wikimedia.org/a.jpg' },
              { name: 'Pão', url: 'https://pt.wikipedia.org/wiki/P', img: 'https://upload.wikimedia.org/a.jpg' },
              { name: '<img src=x onerror=alert(1)>' },
            ],
          },
        ],
      },
      nid,
    );
    const [a, b, c] = t.stops[0].tours!;
    expect(t.stops[0].photo).toBeUndefined();
    expect(a.url).toBeUndefined();
    expect(a.img).toBeUndefined();
    expect(b.url).toBe('https://pt.wikipedia.org/wiki/P');
    expect(b.img).toBe('https://upload.wikimedia.org/a.jpg');
    expect(c.name).toBe('<img src=x onerror=alert(1)>'); // texto puro: o React escapa ao mostrar
  });

  it('limita quantidades e só mantém viajantes que existem', () => {
    const stops = Array.from({ length: 500 }, (_, i) => ({ name: `S${i}`, lng: 0, lat: 0, away: ['t1', 'ghost'] }));
    const t = sanitizeTrip({ stops, travelers: [{ id: 't1', name: 'Ana', color: 'red;}' }] }, nid);
    expect(t.stops).toHaveLength(200);
    expect(t.stops[0].away).toEqual(['t1']);
    expect(t.travelers![0].color).toBe('#1f1d1a');
  });

  it('aguenta lixo sem quebrar', () => {
    for (const raw of [null, 1, 'x', [], { stops: 'x' }, { stops: [null, 1, []] }]) {
      expect(sanitizeTrip(raw, nid).stops).toEqual([]);
    }
  });
});

describe('fotos, links, ajustes e ids', () => {
  it('fotos: data URL de imagem comum ou host permitido', () => {
    expect(safePhoto('data:image/jpeg;base64,AAAA')).toBeTruthy();
    expect(safePhoto('data:image/svg+xml;base64,AAAA')).toBeUndefined();
    expect(safePhoto('data:text/html;base64,AAAA')).toBeUndefined();
    expect(safeLink('https://user:pw@pt.wikipedia.org/')).toBeUndefined();
    expect(safeLink('https://pt.wikipedia.org.evil.com/')).toBeUndefined();
  });
  it('ajustes: só chaves e valores conhecidos', () => {
    expect(sanitizeSettings({ duration: 1e9, style: '__proto__', quality: '720', tilt: 'yes', evil: 1 })).toEqual({ quality: '720' });
  });
  it('uuid', () => {
    expect(isUuid('3f2b8c1e-0a4d-4e2f-9b1a-7c6d5e4f3a2b')).toBe(true);
    expect(isUuid("1' or '1'='1")).toBe(false);
  });
});

describe('duração', () => {
  it('aceita até 10 min e recusa além disso', () => {
    expect(sanitizeSettings({ duration: 600 })).toEqual({ duration: 600 });
    expect(sanitizeSettings({ duration: 601 })).toEqual({});
  });
});
