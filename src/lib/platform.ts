import { Capacitor } from '@capacitor/core';

/** true dentro do APK (Capacitor), false no navegador. */
export const isNative = () => Capacitor.isNativePlatform();

/**
 * Endereço público do site, usado nos links compartilhados e no login.
 * No APK a origem é https://localhost, então é obrigatório definir VITE_SITE_URL no build.
 */
export function siteUrl(): string {
  const env = (import.meta.env.VITE_SITE_URL as string | undefined)?.trim();
  if (env && /^https:\/\/[^\s/]+/.test(env)) return env.replace(/\/+$/, '') + '/';
  return `${location.origin}${location.pathname}`;
}

/** Os links do app só funcionam se houver um site público para abri-los. */
export const canShareLinks = () => !isNative() || !!import.meta.env.VITE_SITE_URL;

async function blobToBase64(blob: Blob): Promise<string> {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Salva um arquivo: no navegador baixa; no APK grava no cache do app e abre o menu de compartilhar. */
export async function saveFile(blob: Blob, name: string): Promise<void> {
  const safeName = name.replace(/[^\w.-]/g, '_');
  if (isNative()) {
    const [{ Filesystem, Directory }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')]);
    const { uri } = await Filesystem.writeFile({ path: safeName, data: await blobToBase64(blob), directory: Directory.Cache });
    await Share.share({ title: safeName, files: [uri] });
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Copia texto; se o navegador não deixar, mostra para copiar à mão. */
export async function copyText(text: string, promptLabel: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    window.prompt(promptLabel, text);
  }
}
