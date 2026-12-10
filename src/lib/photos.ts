/** Reduz a foto para no máximo `max` px no lado maior e devolve um data URL JPEG. */
export function downscale(file: File, max = 1280, quality = 0.82): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const r = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * r);
      c.height = Math.round(img.height * r);
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('imagem inválida'));
    };
    img.src = url;
  });
}

/** Converte data URL em Blob sem fetch (a CSP não precisa liberar data: em connect-src). */
export async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const m = /^data:([\w/+.-]+);base64,(.*)$/.exec(dataUrl);
  if (!m) throw new Error('imagem inválida');
  const bin = atob(m[2]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: m[1] });
}

/**
 * Abre a foto já na orientação certa (EXIF do celular) e reduzida a `max` px.
 * createImageBitmap com imageOrientation 'from-image' aplica a rotação gravada pela câmera.
 */
export async function loadOriented(file: Blob, max = 1600): Promise<HTMLCanvasElement> {
  let src: CanvasImageSource & { width: number; height: number };
  try {
    src = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    // navegadores antigos: <img> também respeita o EXIF por padrão (image-orientation: from-image)
    src = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => (URL.revokeObjectURL(url), resolve(img));
      img.onerror = () => (URL.revokeObjectURL(url), reject(new Error('imagem inválida')));
      img.src = url;
    });
  }
  const r = Math.min(1, max / Math.max(src.width, src.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(src.width * r));
  c.height = Math.max(1, Math.round(src.height * r));
  c.getContext('2d')!.drawImage(src, 0, 0, c.width, c.height);
  if ('close' in src && typeof src.close === 'function') src.close();
  return c;
}
