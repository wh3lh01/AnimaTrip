// Política de segurança de conteúdo (CSP): só os serviços que a app realmente usa.
// Usada no build (meta tag em index.html, vale também dentro do APK) e em public/_headers.

export function buildCsp(supabaseUrl?: string): string {
  let sb: string[] = [];
  try {
    if (supabaseUrl) {
      const u = new URL(supabaseUrl);
      sb = [u.origin, `wss://${u.host}`];
    }
  } catch {
    /* sem nuvem */
  }
  const map = ['https://tiles.openfreemap.org', 'https://server.arcgisonline.com'];
  const apis = [
    'https://valhalla1.openstreetmap.de',
    'https://routing.openstreetmap.de',
    'https://photon.komoot.io',
    'https://nominatim.openstreetmap.org',
    'https://geocoding-api.open-meteo.com',
    'https://brasilapi.com.br',
    'https://viacep.com.br',
    'https://query.wikidata.org',
    'https://www.wikidata.org',
    'https://*.wikipedia.org',
  ];
  return [
    "default-src 'self'",
    "script-src 'self'",
    // MapLibre cria o worker a partir de blob:
    "worker-src 'self' blob:",
    "child-src 'self' blob:",
    // estilos inline: atributos style do React e do MapLibre
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: https://upload.wikimedia.org ${map.join(' ')} ${sb[0] ?? ''}`.trim(),
    `connect-src 'self' blob: ${[...map, ...apis, ...sb].join(' ')}`,
    "font-src 'self' data:",
    "media-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    'upgrade-insecure-requests',
  ].join('; ');
}
