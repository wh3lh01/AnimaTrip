import { describe, expect, it } from 'vitest';
import { clampView, coverScale, initialView, rotatedSize, zoomAt } from './crop';

describe('recorte do avatar', () => {
  it('cobre o quadrado pelo lado menor, considerando a rotação', () => {
    expect(coverScale(1000, 500, 0, 250)).toBe(0.5);
    expect(rotatedSize(1000, 500, 90)).toEqual([500, 1000]);
    expect(coverScale(1000, 500, 90, 250)).toBe(0.5);
  });
  it('não deixa arrastar a ponto de sobrar borda vazia', () => {
    // 1000x500 em 250 → 500x250: sobra 125 px de cada lado na horizontal, nada na vertical
    expect(clampView({ x: 999, y: 50, zoom: 1, rot: 0 }, 1000, 500, 250)).toEqual({ x: 125, y: 0, zoom: 1, rot: 0 });
    expect(clampView({ x: -999, y: 0, zoom: 9, rot: 0 }, 1000, 500, 250).zoom).toBe(5);
  });
  it('foto em pé começa mostrando a parte de cima', () => {
    const v = initialView(600, 1200, 300);
    expect(v.x).toBe(0);
    expect(v.y).toBeGreaterThan(0); // imagem desce → aparece o topo
    expect(clampView(v, 600, 1200, 300)).toEqual(v);
  });
  it('depois de girar, continua mostrando o alto original da foto', () => {
    // 600x1000 girada 90° vira 1000x600: o alto original fica à direita → imagem vai para a esquerda
    const v = initialView(600, 1000, 300, 90);
    expect(v.y).toBe(0);
    expect(v.x).toBeLessThan(0);
    expect(initialView(600, 1000, 300, 180).y).toBeLessThan(0);
  });
  it('zoom com a roda mantém fixo o ponto sob o cursor', () => {
    const v = zoomAt({ x: 0, y: 0, zoom: 1, rot: 0 }, 2, 50, 0);
    expect(v).toEqual({ x: -50, y: 0, zoom: 2, rot: 0 });
  });
});
