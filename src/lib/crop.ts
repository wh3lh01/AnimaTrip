// Contas do recorte do avatar: um quadrado de lado V (o círculo do avatar fica inscrito nele).
// A imagem é desenhada centrada em (V/2 + x, V/2 + y), girada `rot` graus e com escala
// coverScale * zoom — zoom 1 = a imagem cobre o quadrado exatamente no lado menor.

export interface CropView {
  /** deslocamento do centro da imagem em relação ao centro do quadrado (px do quadrado) */
  x: number;
  y: number;
  /** 1 a 5 */
  zoom: number;
  /** 0, 90, 180 ou 270 */
  rot: number;
}

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 5;

/** Largura/altura da imagem depois de girar. */
export const rotatedSize = (w: number, h: number, rot: number): [number, number] => (rot % 180 ? [h, w] : [w, h]);

/** Escala que faz a imagem cobrir o quadrado de lado V. */
export function coverScale(w: number, h: number, rot: number, V: number): number {
  const [rw, rh] = rotatedSize(w, h, rot);
  return V / Math.min(rw, rh);
}

/** Mantém o quadrado sempre coberto pela imagem (sem bordas vazias no avatar). */
export function clampView(v: CropView, w: number, h: number, V: number): CropView {
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.zoom));
  const s = coverScale(w, h, v.rot, V) * zoom;
  const [rw, rh] = rotatedSize(w, h, v.rot);
  const mx = Math.max(0, (rw * s - V) / 2);
  const my = Math.max(0, (rh * s - V) / 2);
  return { ...v, zoom, x: Math.min(mx, Math.max(-mx, v.x)), y: Math.min(my, Math.max(-my, v.y)) };
}

/**
 * Enquadramento inicial: imagem inteira cobrindo o quadrado e, em fotos em pé,
 * puxada para mostrar a parte de cima (onde costuma estar o rosto).
 */
export function initialView(w: number, h: number, V: number, rot = 0): CropView {
  const s = coverScale(w, h, rot, V);
  const [rw, rh] = rotatedSize(w, h, rot);
  const mx = Math.max(0, (rw * s - V) / 2);
  const my = Math.max(0, (rh * s - V) / 2);
  // "para cima" da foto original, girado junto com ela: 0° → baixo, 90° → esquerda, 180° → cima…
  const a = (rot * Math.PI) / 180;
  const fix = (n: number) => Math.round(n * 1e6) / 1e6 + 0; // evita -0 e resíduos de seno/cosseno
  return { x: fix(-Math.sin(a) * mx * 0.6), y: fix(Math.cos(a) * my * 0.6), zoom: 1, rot };
}

/** Zoom mantendo fixo o ponto (px, py) do quadrado (relativo ao centro), como no zoom com a roda. */
export function zoomAt(v: CropView, zoom: number, px: number, py: number): CropView {
  const k = zoom / v.zoom;
  return { ...v, zoom, x: px - (px - v.x) * k, y: py - (py - v.y) * k };
}

/** Desenha o recorte num contexto de lado `size` (preview ou saída final). */
export function drawCrop(ctx: CanvasRenderingContext2D, img: CanvasImageSource, w: number, h: number, v: CropView, V: number, size: number) {
  const f = size / V;
  const s = coverScale(w, h, v.rot, V) * v.zoom * f;
  ctx.save();
  ctx.clearRect(0, 0, size, size);
  ctx.translate(size / 2 + v.x * f, size / 2 + v.y * f);
  ctx.rotate((v.rot * Math.PI) / 180);
  ctx.scale(s, s);
  ctx.drawImage(img, -w / 2, -h / 2);
  ctx.restore();
}
