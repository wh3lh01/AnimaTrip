// Rota Animada — protótipo
// Mapa: MapLibre GL + OpenFreeMap (tiles grátis, sem chave)
// Rotas: OSRM da FOSSGIS (routing.openstreetmap.de) — carro, bike, a pé
// Busca: Photon (komoot) com fallback para Nominatim
// Vídeo: canvas.captureStream() + MediaRecorder, tudo no navegador

const $ = (s) => document.querySelector(s);

// ---------------------------------------------------------------- config
const MODES = {
  car:   { label: 'Carro',     emoji: '🚗', color: '#e4572e', kind: 'road', profile: 'routed-car' },
  bus:   { label: 'Ônibus',    emoji: '🚌', color: '#f3a712', kind: 'road', profile: 'routed-car' },
  bike:  { label: 'Bicicleta', emoji: '🚲', color: '#1f9d55', kind: 'road', profile: 'routed-bike' },
  walk:  { label: 'A pé',      emoji: '🚶', color: '#7b61ff', kind: 'road', profile: 'routed-foot' },
  train: { label: 'Trem',      emoji: '🚆', color: '#1f5eff', kind: 'straight' },
  ferry: { label: 'Barco',     emoji: '⛴️', color: '#0fa3b1', kind: 'straight' },
  plane: { label: 'Avião',     emoji: '✈️', color: '#d81b60', kind: 'arc' },
};
const STYLES = {
  colorido: 'https://tiles.openfreemap.org/styles/liberty',
  claro:    'https://tiles.openfreemap.org/styles/positron',
  vivo:     'https://tiles.openfreemap.org/styles/bright',
  escuro:   'https://tiles.openfreemap.org/styles/dark',
  // Satélite: Esri World Imagery (gratuito com atribuição; revisar termos antes de uso comercial)
  satelite: {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: { sat: { type: 'raster', tileSize: 256, maxzoom: 19,
      tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'] } },
    layers: [{ id: 'sat', type: 'raster', source: 'sat' }],
  },
};
const ASPECTS = { '16:9': 16 / 9, '9:16': 9 / 16, '1:1': 1, livre: null };
const STORE_KEY = 'rota-animada:v1';

const EXAMPLE = {
  title: 'Do Brasil a Portugal',
  stops: [
    { name: 'Avenida Paulista', sub: 'São Paulo, Brasil', lng: -46.6559, lat: -23.5614, date: '2026-03-02', note: 'Partida de São Paulo, mochila pronta.' },
    { name: 'Rio de Janeiro', sub: 'RJ, Brasil', lng: -43.1729, lat: -22.9068, date: '2026-03-04', note: 'Dois dias de praia antes do voo.' },
    { name: 'Lisboa', sub: 'Portugal', lng: -9.1393, lat: 38.7223, date: '2026-03-06', note: 'Pastel de nata e elétrico 28.' },
    { name: 'Sintra', sub: 'Lisboa, Portugal', lng: -9.3817, lat: 38.8029, date: '2026-03-09', note: 'Bate-volta de trem até os palácios.' },
  ],
  modes: ['bus', 'plane', 'train'],
};

// ---------------------------------------------------------------- state
const state = {
  title: 'Minha viagem',
  overlays: true,
  stops: [],          // {id, name, sub, lng, lat, date?, note?, photo? (dataURL)}
  modes: [],          // modes[i] = trecho entre stops[i] e stops[i+1]
  duration: 20,
  style: 'colorido',
  aspect: '16:9',
  quality: '1080',
  tilt: true,
};
let legs = [];        // trechos calculados (mesmo índice de modes)
const legCache = new Map();
let routeSeq = 0;
let anim = null;
let busy = false;
let nextId = 1;

// ---------------------------------------------------------------- geo helpers
const R = 6371008.8;
const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;

function hav(a, b) {
  const dLat = rad(b[1] - a[1]), dLng = rad(b[0] - a[0]);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}
function bearingDeg(a, b) {
  const p1 = rad(a[1]), p2 = rad(b[1]), dl = rad(b[0] - a[0]);
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return (deg(Math.atan2(y, x)) + 360) % 360;
}
// Grande círculo (arco de voo) com longitudes "desembrulhadas" para atravessar o antimeridiano.
function greatCircle(a, b, n = 64) {
  const toV = ([lng, lat]) => [Math.cos(rad(lat)) * Math.cos(rad(lng)), Math.cos(rad(lat)) * Math.sin(rad(lng)), Math.sin(rad(lat))];
  const v1 = toV(a), v2 = toV(b);
  const dot = Math.min(1, Math.max(-1, v1[0] * v2[0] + v1[1] * v2[1] + v1[2] * v2[2]));
  const w = Math.acos(dot);
  if (w < 1e-6) return [a, b];
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const s1 = Math.sin((1 - t) * w) / Math.sin(w), s2 = Math.sin(t * w) / Math.sin(w);
    const x = s1 * v1[0] + s2 * v2[0], y = s1 * v1[1] + s2 * v2[1], z = s1 * v1[2] + s2 * v2[2];
    let lng = deg(Math.atan2(y, x));
    const lat = deg(Math.atan2(z, Math.hypot(x, y)));
    if (out.length) {
      const prev = out[out.length - 1][0];
      while (lng - prev > 180) lng -= 360;
      while (lng - prev < -180) lng += 360;
    }
    out.push([lng, lat]);
  }
  return out;
}
function measure(coords) {
  const cum = [0];
  for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1] + hav(coords[i - 1], coords[i]));
  return { coords, cum, length: cum[cum.length - 1] };
}
function along(leg, d) {
  const { coords, cum } = leg;
  if (d <= 0) return { pt: coords[0], idx: 0 };
  if (d >= leg.length) return { pt: coords[coords.length - 1], idx: coords.length - 1 };
  let lo = 0, hi = cum.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= d) lo = m; else hi = m; }
  const seg = cum[hi] - cum[lo] || 1, t = (d - cum[lo]) / seg;
  const a = coords[lo], b = coords[hi];
  return { pt: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], idx: lo };
}
function sliceTo(leg, d) {
  const { pt, idx } = along(leg, d);
  return leg.coords.slice(0, idx + 1).concat([pt]);
}
const fmtKm = (m) => (m < 1000 ? `${Math.round(m)} m` : m < 100000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m / 1000)} km`);

// ---------------------------------------------------------------- services
async function fetchJson(url, ms = 12000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctrl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally { clearTimeout(t); }
}

async function geocode(q) {
  const c = map.getCenter();
  try {
    const j = await fetchJson(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=6&lat=${c.lat}&lon=${c.lng}`, 6000);
    return (j.features || []).map((f) => {
      const p = f.properties;
      const name = p.name || [p.street, p.housenumber].filter(Boolean).join(', ') || p.city || 'Lugar';
      const sub = [p.city, p.state, p.country].filter((x) => x && x !== name).join(', ');
      return { name, sub, lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] };
    });
  } catch {
    // Fallback: Nominatim (respeitar 1 req/s — a busca já tem debounce)
    const j = await fetchJson(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=jsonv2&limit=6&accept-language=pt-BR`);
    return j.map((r) => {
      const parts = r.display_name.split(', ');
      return { name: r.name || parts[0], sub: parts.slice(1, 4).join(', '), lng: +r.lon, lat: +r.lat };
    });
  }
}

async function reverseGeocode(lng, lat) {
  try {
    const j = await fetchJson(`https://photon.komoot.io/reverse?lon=${lng}&lat=${lat}`, 5000);
    const p = j.features?.[0]?.properties;
    if (p) return { name: p.name || p.street || p.city || 'Ponto no mapa', sub: [p.city, p.country].filter(Boolean).join(', ') };
  } catch { /* segue com fallback */ }
  return { name: 'Ponto no mapa', sub: `${lat.toFixed(4)}, ${lng.toFixed(4)}` };
}

async function computeLeg(a, b, mode) {
  const m = MODES[mode];
  const key = `${mode}|${a.lng.toFixed(5)},${a.lat.toFixed(5)}|${b.lng.toFixed(5)},${b.lat.toFixed(5)}`;
  if (legCache.has(key)) return legCache.get(key);
  const A = [a.lng, a.lat], B = [b.lng, b.lat];
  let coords, approx = false;
  if (m.kind === 'road') {
    try {
      const j = await fetchJson(`https://routing.openstreetmap.de/${m.profile}/route/v1/driving/${A.join(',')};${B.join(',')}?overview=full&geometries=geojson`, 20000);
      if (j.code !== 'Ok' || !j.routes?.length) throw new Error(j.message || 'sem rota');
      coords = [A, ...j.routes[0].geometry.coordinates, B];
    } catch {
      coords = greatCircle(A, B, 32);
      approx = true;
    }
  } else {
    coords = greatCircle(A, B, m.kind === 'arc' ? 160 : 48);
  }
  const leg = { ...measure(coords), mode, approx };
  legCache.set(key, leg);
  return leg;
}

// ---------------------------------------------------------------- map
const map = new maplibregl.Map({
  container: 'map',
  style: STYLES[state.style],
  center: [-30, 10],
  zoom: 1.6,
  preserveDrawingBuffer: true, // necessário para exportar imagem/vídeo do canvas
  attributionControl: false,   // a atribuição é desenhada na sobreposição (e entra no vídeo)
});
map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');

function makeIcon(emoji, color) {
  const s = 96, c = document.createElement('canvas');
  c.width = c.height = s;
  const x = c.getContext('2d');
  x.shadowColor = 'rgba(0,0,0,0.3)'; x.shadowBlur = 8; x.shadowOffsetY = 3;
  x.beginPath(); x.arc(s / 2, s / 2, s / 2 - 10, 0, Math.PI * 2);
  x.fillStyle = '#fff'; x.fill();
  x.shadowColor = 'transparent';
  x.lineWidth = 6; x.strokeStyle = color; x.stroke();
  x.font = `${Math.round(s * 0.42)}px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif`;
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(emoji, s / 2, s / 2 + 3);
  return x.getImageData(0, 0, s, s);
}

const EMPTY = { type: 'FeatureCollection', features: [] };

function addLayers() {
  for (const [k, m] of Object.entries(MODES)) {
    if (!map.hasImage(`veh-${k}`)) map.addImage(`veh-${k}`, makeIcon(m.emoji, m.color), { pixelRatio: 2 });
  }
  for (const id of ['route', 'trail', 'stops', 'vehicle']) {
    if (!map.getSource(id)) map.addSource(id, { type: 'geojson', data: EMPTY });
  }
  const line = { 'line-join': 'round', 'line-cap': 'round' };
  map.addLayer({ id: 'route-casing', type: 'line', source: 'route', layout: line,
    paint: { 'line-color': '#fff', 'line-width': 8, 'line-opacity': 0.9 } });
  map.addLayer({ id: 'route-solid', type: 'line', source: 'route', layout: line, filter: ['!', ['get', 'dashed']],
    paint: { 'line-color': ['get', 'color'], 'line-width': 4.5 } });
  map.addLayer({ id: 'route-dashed', type: 'line', source: 'route', layout: line, filter: ['get', 'dashed'],
    paint: { 'line-color': ['get', 'color'], 'line-width': 4, 'line-dasharray': [1.2, 1.6] } });
  map.addLayer({ id: 'trail-casing', type: 'line', source: 'trail', layout: line,
    paint: { 'line-color': '#fff', 'line-width': 10 } });
  map.addLayer({ id: 'trail', type: 'line', source: 'trail', layout: line,
    paint: { 'line-color': ['get', 'color'], 'line-width': 6 } });
  map.addLayer({ id: 'stops-circle', type: 'circle', source: 'stops',
    paint: { 'circle-radius': 7, 'circle-color': '#fff', 'circle-stroke-color': '#1f1d1a', 'circle-stroke-width': 3.5 } });
  map.addLayer({ id: 'stops-label', type: 'symbol', source: 'stops',
    layout: { 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Bold'], 'text-size': 14,
      'text-offset': [0, 1.1], 'text-anchor': 'top', 'text-max-width': 12 },
    paint: { 'text-color': '#1f1d1a', 'text-halo-color': '#fff', 'text-halo-width': 2.2 } });
  map.addLayer({ id: 'vehicle', type: 'symbol', source: 'vehicle',
    layout: { 'icon-image': ['get', 'icon'], 'icon-size': 1, 'icon-allow-overlap': true, 'icon-ignore-placement': true } });
}

map.on('style.load', () => { addLayers(); renderMapData(); });

function setRouteOpacity(playing) {
  if (!map.getLayer('route-solid')) return;
  const o = playing ? 0.28 : 1;
  for (const id of ['route-solid', 'route-dashed']) map.setPaintProperty(id, 'line-opacity', o);
  map.setPaintProperty('route-casing', 'line-opacity', playing ? 0.35 : 0.9);
}

function renderMapData() {
  if (!map.getSource('route')) return;
  map.getSource('route').setData({
    type: 'FeatureCollection',
    features: legs.filter(Boolean).map((l) => ({
      type: 'Feature',
      properties: { color: MODES[l.mode].color, dashed: MODES[l.mode].kind !== 'road' || l.approx },
      geometry: { type: 'LineString', coordinates: l.coords },
    })),
  });
  map.getSource('stops').setData({
    type: 'FeatureCollection',
    features: state.stops.map((s, i) => {
      // alinha a parada à cópia do mundo usada pelo trecho (voos que cruzam o antimeridiano)
      const c = i === 0 ? legs[0]?.coords[0] : legs[i - 1]?.coords.at(-1);
      return { type: 'Feature', properties: { label: s.name, idx: i },
        geometry: { type: 'Point', coordinates: c || [s.lng, s.lat] } };
    }),
  });
  if (!anim) {
    map.getSource('trail').setData(EMPTY);
    map.getSource('vehicle').setData(EMPTY);
    setRouteOpacity(false);
  }
}

// ---------------------------------------------------------------- routing
async function recompute({ fit = false } = {}) {
  const seq = ++routeSeq;
  if (state.stops.length < 2) { legs = []; renderMapData(); renderList(); return; }
  setStatus('Calculando rotas…');
  const out = await Promise.all(state.modes.map((m, i) => computeLeg(state.stops[i], state.stops[i + 1], m)));
  if (seq !== routeSeq) return;
  // encadeia as cópias do mundo para que um trecho comece onde o anterior terminou
  let prevEnd = null;
  legs = out.map((l) => {
    if (!prevEnd) { prevEnd = l.coords.at(-1); return l; }
    const shift = Math.round((prevEnd[0] - l.coords[0][0]) / 360) * 360;
    const leg = shift ? { ...l, coords: l.coords.map(([x, y]) => [x + shift, y]) } : l;
    prevEnd = leg.coords.at(-1);
    return leg;
  });
  renderMapData();
  renderList();
  const approx = legs.filter((l) => l.approx).length;
  setStatus(approx ? `${approx} trecho(s) sem rota viária — desenhado em linha reta.` : `Pronto · ${fmtKm(legs.reduce((s, l) => s + l.length, 0))} no total`);
  if (fit) fitAll();
}

function bboxOf(coords) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of coords) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return [[x0, y0], [x1, y1]];
}
function padding() {
  const { width, height } = map.getContainer().getBoundingClientRect();
  return Math.round(Math.min(width, height) * 0.14);
}
function cameraFor(coords, extraPad = 0) {
  const cam = map.cameraForBounds(bboxOf(coords), { padding: padding() + extraPad, maxZoom: 16, bearing: 0 });
  return { center: [cam.center.lng, cam.center.lat], zoom: cam.zoom };
}
function fitAll() {
  const coords = legs.length ? legs.flatMap((l) => l.coords) : state.stops.map((s) => [s.lng, s.lat]);
  if (!coords.length) return;
  if (coords.length === 1) { map.easeTo({ center: coords[0], zoom: 12, duration: 800 }); return; }
  const c = cameraFor(coords);
  map.easeTo({ center: c.center, zoom: c.zoom, bearing: 0, pitch: 0, duration: 900 });
}

// ---------------------------------------------------------------- stops
function defaultMode(a, b) {
  const d = hav([a.lng, a.lat], [b.lng, b.lat]);
  return d > 700000 ? 'plane' : d < 3000 ? 'walk' : 'car';
}
function addStop(place) {
  stopAnimation();
  const s = { id: nextId++, ...place };
  const prev = state.stops.at(-1);
  state.stops.push(s);
  if (prev) state.modes.push(defaultMode(prev, s));
  changed({ fit: true });
}
function removeStop(i) {
  state.stops.splice(i, 1);
  if (state.modes.length) state.modes.splice(Math.min(i, state.modes.length - 1), 1);
  changed({ fit: true });
}
function moveStop(i, dir) {
  const j = i + dir;
  [state.stops[i], state.stops[j]] = [state.stops[j], state.stops[i]];
  changed({ fit: true });
}
function changed(opts) {
  stopAnimation();
  save();
  renderList();
  recompute(opts);
}

// ---------------------------------------------------------------- UI list
function renderList() {
  const box = $('#stops');
  $('#empty').hidden = state.stops.length > 0;
  const n = state.stops.length;
  let html = '';
  state.stops.forEach((s, i) => {
    const meta = [s.date ? fmtDate(s.date) : '', s.note ? '📝' : ''].filter(Boolean).join(' ');
    html += `<div class="stop">
      <span class="num">${i + 1}</span>
      ${s.photo ? `<img class="thumb" src="${s.photo}" alt="" />` : ''}
      <span class="name" data-act="toggle" data-i="${i}" title="Data, nota e foto">${esc(s.name)}<small>${esc(s.sub || '')}${meta ? ` · <span class="has-meta">${esc(meta)}</span>` : ''}</small></span>
      <button class="icon-btn" data-act="up" data-i="${i}" title="Subir" ${i === 0 ? 'disabled' : ''}>↑</button>
      <button class="icon-btn" data-act="down" data-i="${i}" title="Descer" ${i === n - 1 ? 'disabled' : ''}>↓</button>
      <button class="icon-btn" data-act="del" data-i="${i}" title="Remover">✕</button>
      ${openStop === s.id ? `<div class="details">
        <input type="date" data-field="date" data-i="${i}" value="${esc(s.date || '')}" aria-label="Data" />
        <textarea data-field="note" data-i="${i}" rows="2" placeholder="Uma nota sobre essa parada…">${esc(s.note || '')}</textarea>
        <div class="photo-row">
          ${s.photo ? `<img src="${s.photo}" alt="" />` : ''}
          <label class="file-btn">📷 ${s.photo ? 'Trocar foto' : 'Adicionar foto'}<input type="file" accept="image/*" data-field="photo" data-i="${i}" /></label>
          ${s.photo ? `<button class="icon-btn" data-act="rmphoto" data-i="${i}" title="Remover foto">✕</button>` : ''}
        </div>
      </div>` : ''}
    </div>`;
    if (i < n - 1) {
      const mode = state.modes[i];
      const leg = legs[i];
      const info = leg && leg.mode === mode
        ? `${fmtKm(leg.length)}${leg.approx ? '<span class="warn">linha reta</span>' : ''}`
        : '…';
      html += `<div class="leg" style="--legc:${MODES[mode].color}">
        <div class="modes">${Object.entries(MODES).map(([k, m]) =>
          `<button class="mode ${k === mode ? 'on' : ''}" data-act="mode" data-i="${i}" data-mode="${k}" title="${m.label}">${m.emoji}</button>`).join('')}
        </div>
        <span class="info">${info}</span>
      </div>`;
    }
  });
  box.innerHTML = html;
  renderTrip();
}

let openStop = null;
const fmtDate = (d) => new Date(`${d}T12:00`).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' });

function tripSubtitle() {
  const parts = [`${state.stops.length} paradas`];
  const total = legs.reduce((s, l) => s + l.length, 0);
  if (total) parts.push(fmtKm(total));
  const dates = state.stops.map((s) => s.date).filter(Boolean).sort();
  if (dates.length) {
    const days = Math.round((new Date(dates.at(-1)) - new Date(dates[0])) / 864e5) + 1;
    parts.push(dates.length > 1 ? `${fmtDate(dates[0])} – ${fmtDate(dates.at(-1))} · ${days} dias` : fmtDate(dates[0]));
  }
  return parts.join(' · ');
}
function renderTrip() {
  $('#summary').textContent = state.stops.length ? tripSubtitle() : 'Adicione paradas para montar o roteiro.';
  const used = [...new Set(state.modes)];
  $('#legend').innerHTML = used.map((m) => `<span><i style="background:${MODES[m].color}"></i>${MODES[m].emoji} ${MODES[m].label}</span>`).join('');
  drawOverlay();
}

// ---------------------------------------------------------------- stop details (diário)
$('#stops').addEventListener('input', (e) => {
  const f = e.target.dataset.field;
  if (!f || f === 'photo') return;
  state.stops[+e.target.dataset.i][f] = e.target.value;
  save(); renderTrip();
});
$('#stops').addEventListener('change', async (e) => {
  if (e.target.dataset.field !== 'photo' || !e.target.files[0]) return;
  const i = +e.target.dataset.i;
  try {
    state.stops[i].photo = await downscale(e.target.files[0], 640);
    save(); renderList();
  } catch { setStatus('Não consegui ler essa imagem.'); }
});
function downscale(file, max) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const r = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * r); c.height = Math.round(img.height * r);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

function showPopup(i) {
  const s = state.stops[i];
  const c = i === 0 ? legs[0]?.coords[0] : legs[i - 1]?.coords.at(-1);
  new maplibregl.Popup({ offset: 14, maxWidth: '260px' })
    .setLngLat(c || [s.lng, s.lat])
    .setHTML(`<div class="pop">${s.photo ? `<img src="${s.photo}" alt="" />` : ''}<div>
      <b>${i + 1}. ${esc(s.name)}</b><small>${esc([s.date ? fmtDate(s.date) : '', s.sub].filter(Boolean).join(' · '))}</small>
      ${s.note ? `<p>${esc(s.note)}</p>` : ''}</div></div>`)
    .addTo(map);
}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

$('#stops').addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b || busy) return;
  const i = +b.dataset.i;
  if (b.dataset.act === 'toggle') { const id = state.stops[i].id; openStop = openStop === id ? null : id; renderList(); return; }
  if (b.dataset.act === 'rmphoto') { delete state.stops[i].photo; save(); renderList(); return; }
  if (b.dataset.act === 'del') removeStop(i);
  if (b.dataset.act === 'up') moveStop(i, -1);
  if (b.dataset.act === 'down') moveStop(i, 1);
  if (b.dataset.act === 'mode') { state.modes[i] = b.dataset.mode; changed(); }
});

// ---------------------------------------------------------------- search
let searchTimer = null, results = [], activeIdx = -1;
const input = $('#search'), list = $('#results');
input.addEventListener('input', () => {
  clearTimeout(searchTimer);
  const q = input.value.trim();
  if (q.length < 3) { list.hidden = true; return; }
  searchTimer = setTimeout(async () => {
    try {
      results = await geocode(q);
      if (input.value.trim() !== q) return;
      activeIdx = -1;
      list.innerHTML = results.length
        ? results.map((r, i) => `<li data-i="${i}">${esc(r.name)}<small>${esc(r.sub)}</small></li>`).join('')
        : '<li>Nada encontrado</li>';
      list.hidden = false;
    } catch { setStatus('Busca indisponível no momento.'); }
  }, 350);
});
input.addEventListener('keydown', (e) => {
  if (list.hidden || !results.length) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    activeIdx = (activeIdx + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length;
    [...list.children].forEach((li, i) => li.classList.toggle('active', i === activeIdx));
  } else if (e.key === 'Enter') {
    pick(results[Math.max(activeIdx, 0)]);
  } else if (e.key === 'Escape') list.hidden = true;
});
list.addEventListener('mousedown', (e) => {
  const li = e.target.closest('li[data-i]');
  if (li) pick(results[+li.dataset.i]);
});
input.addEventListener('blur', () => setTimeout(() => (list.hidden = true), 150));
function pick(r) {
  if (!r) return;
  addStop(r);
  input.value = ''; list.hidden = true; results = [];
}

map.on('mouseenter', 'stops-circle', () => (map.getCanvas().style.cursor = 'pointer'));
map.on('mouseleave', 'stops-circle', () => (map.getCanvas().style.cursor = ''));
map.on('click', async (e) => {
  if (busy || anim) return;
  const hit = map.getLayer('stops-circle') && map.queryRenderedFeatures(e.point, { layers: ['stops-circle'] })[0];
  if (hit) { showPopup(hit.properties.idx); return; }
  const { lng, lat } = e.lngLat.wrap();
  const info = await reverseGeocode(lng, lat);
  addStop({ ...info, lng, lat });
});

// ---------------------------------------------------------------- overlay (título, legenda, cartões — entra no vídeo)
const overlay = $('#overlay');
const octx = overlay.getContext('2d');
const FONT = '"Inter", system-ui, "Segoe UI", sans-serif';
let card = null; // { idx, alpha } — cartão da parada durante a animação
const photoCache = new Map();

function photoImg(src) {
  if (!src) return null;
  let im = photoCache.get(src);
  if (!im) { im = new Image(); im.onload = () => drawOverlay(); im.src = src; photoCache.set(src, im); }
  return im.complete && im.naturalWidth ? im : null;
}
function rr(x, y, w, h, r) { octx.beginPath(); octx.roundRect(x, y, w, h, r); }
function wrapText(text, maxW, maxLines) {
  const words = String(text).split(/\s+/).filter(Boolean), lines = [];
  let line = '';
  for (const w of words) {
    const t = line ? `${line} ${w}` : w;
    if (octx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t;
    if (lines.length === maxLines) break;
  }
  if (line && lines.length < maxLines) lines.push(line);
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) lines[maxLines - 1] += '…';
  return lines;
}
function panel(x, y, w, h, s) {
  octx.save();
  octx.shadowColor = 'rgba(0,0,0,0.22)'; octx.shadowBlur = 20 * s; octx.shadowOffsetY = 5 * s;
  octx.fillStyle = 'rgba(255,253,249,0.95)'; rr(x, y, w, h, 14 * s); octx.fill();
  octx.restore();
}

function drawOverlay() {
  const c = map.getCanvas();
  if (overlay.width !== c.width || overlay.height !== c.height) { overlay.width = c.width; overlay.height = c.height; }
  const W = overlay.width, H = overlay.height;
  octx.clearRect(0, 0, W, H);
  const s = Math.min(W, H) / 720, pad = 22 * s;
  octx.textBaseline = 'alphabetic'; octx.textAlign = 'left';

  if (state.overlays && state.stops.length) {
    // cartão de título + estatísticas + legenda dos modos (como o cabeçalho de um diário de viagem)
    const title = state.title || 'Minha viagem', sub = tripSubtitle();
    const used = [...new Set(state.modes)];
    octx.font = `700 ${26 * s}px ${FONT}`; const tw = octx.measureText(title).width;
    octx.font = `500 ${14 * s}px ${FONT}`; const sw = octx.measureText(sub).width;
    octx.font = `500 ${13 * s}px ${FONT}`;
    const items = used.map((m) => ({ m, w: octx.measureText(MODES[m].label).width + 38 * s }));
    const lw = items.reduce((a, b) => a + b.w, 0);
    const w = Math.min(W - 2 * pad, Math.max(tw, sw, lw) + 34 * s), h = (used.length ? 100 : 76) * s;
    panel(pad, pad, w, h, s);
    octx.fillStyle = '#1f1d1a'; octx.font = `700 ${26 * s}px ${FONT}`; octx.fillText(title, pad + 17 * s, pad + 38 * s);
    octx.fillStyle = '#6f6a62'; octx.font = `500 ${14 * s}px ${FONT}`; octx.fillText(sub, pad + 17 * s, pad + 61 * s);
    let x = pad + 17 * s; const y = pad + 85 * s;
    octx.font = `500 ${13 * s}px ${FONT}`;
    for (const it of items) {
      octx.fillStyle = MODES[it.m].color; rr(x, y - 6 * s, 20 * s, 5 * s, 2.5 * s); octx.fill();
      octx.fillStyle = '#1f1d1a'; octx.fillText(MODES[it.m].label, x + 27 * s, y);
      x += it.w;
    }
  }

  if (state.overlays && card && card.alpha > 0.01 && state.stops[card.idx]) drawCard(state.stops[card.idx], card.idx, card.alpha, s, pad, W, H);

  // atribuição sempre visível (exigência das licenças dos dados)
  const attr = state.style === 'satelite' ? 'Imagens © Esri, Maxar, Earthstar Geographics · dados © OpenStreetMap' : '© OpenStreetMap · OpenFreeMap · OpenMapTiles';
  octx.font = `500 ${Math.max(10, 11 * s)}px ${FONT}`; octx.textAlign = 'right';
  octx.lineWidth = 3 * s; octx.strokeStyle = 'rgba(255,255,255,0.85)'; octx.lineJoin = 'round';
  octx.strokeText(attr, W - 10 * s, H - 9 * s); octx.fillStyle = '#333'; octx.fillText(attr, W - 10 * s, H - 9 * s);
  octx.textAlign = 'left';
}

function drawCard(st, idx, alpha, s, pad, W, H) {
  const img = photoImg(st.photo);
  const cw = Math.min(W - 2 * pad, (img ? 470 : 360) * s);
  const imgW = img ? 150 * s : 0;
  const tx0 = img ? imgW + 26 * s : 18 * s;
  octx.font = `400 ${14 * s}px ${FONT}`;
  const lines = st.note ? wrapText(st.note, cw - tx0 - 16 * s, 3) : [];
  const ch = Math.max(img ? 116 * s : 0, (66 + lines.length * 20) * s);
  const x = pad, y = H - pad - ch - 18 * s + 10 * s * (1 - alpha);
  octx.save();
  octx.globalAlpha = alpha;
  panel(x, y, cw, ch, s);
  if (img) {
    const bx = x + 10 * s, by = y + 10 * s, bw = imgW, bh = ch - 20 * s;
    const r = Math.max(bw / img.naturalWidth, bh / img.naturalHeight);
    const sw = bw / r, sh = bh / r;
    octx.save(); rr(bx, by, bw, bh, 10 * s); octx.clip();
    octx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, bx, by, bw, bh);
    octx.restore();
  }
  const tx = x + tx0;
  octx.fillStyle = '#1f1d1a'; octx.font = `700 ${19 * s}px ${FONT}`;
  octx.fillText(`${idx + 1}. ${st.name}`, tx, y + 32 * s, cw - tx0 - 14 * s);
  octx.fillStyle = '#6f6a62'; octx.font = `500 ${13 * s}px ${FONT}`;
  octx.fillText([st.date ? fmtDate(st.date) : '', st.sub].filter(Boolean).join(' · '), tx, y + 52 * s, cw - tx0 - 14 * s);
  octx.fillStyle = '#2b2925'; octx.font = `400 ${14 * s}px ${FONT}`;
  lines.forEach((l, k) => octx.fillText(l, tx, y + (76 + k * 20) * s));
  octx.restore();
}
map.on('resize', () => drawOverlay());

// ---------------------------------------------------------------- animation
const easeInOut = (u) => (u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2);
const lerpK = (rate, dt) => 1 - Math.exp(-rate * dt);
function angleDelta(a, b) { return ((b - a + 540) % 360) - 180; }

function buildTimeline() {
  const n = legs.length;
  // paradas com foto/nota ganham mais tempo para o cartão ser lido
  const dwellOf = (i) => (state.overlays && (state.stops[i]?.photo || state.stops[i]?.note) ? 1.6 : 0.7);
  const dwell = n > 1 ? 0.7 : 0;
  const travel = Math.max(state.duration - dwell * (n - 1), n * 1.2);
  const sq = legs.map((l) => Math.sqrt(Math.max(l.length, 1)));
  const S = sq.reduce((a, b) => a + b, 0);
  const tl = [{ type: 'intro', dur: 1.2 }, { type: 'hold', leg: 0, atEnd: false, dur: 1.1 }];
  legs.forEach((l, i) => {
    tl.push({ type: 'leg', leg: i, dur: travel * (0.35 / n + 0.65 * sq[i] / S) });
    if (i < n - 1) tl.push({ type: 'hold', leg: i, atEnd: true, dur: dwellOf(i + 1) });
  });
  tl[1].dur = Math.max(tl[1].dur, dwellOf(0));
  tl.push({ type: 'hold', leg: n - 1, atEnd: true, dur: Math.max(0.9, dwellOf(n)) }, { type: 'outro', dur: 2.4 });
  return tl;
}

function waitIdle(ms) {
  return new Promise((res) => {
    const t = setTimeout(res, ms);
    map.once('idle', () => { clearTimeout(t); res(); });
    map.triggerRepaint();
  });
}

async function play() {
  if (legs.length === 0 || legs.length !== state.modes.length) { setStatus('Adicione pelo menos 2 paradas.'); return false; }
  stopAnimation();
  map.jumpTo({ pitch: 0, bearing: 0 });
  const all = legs.flatMap((l) => l.coords);
  const ov = cameraFor(all);
  const zooms = legs.map((l) => Math.min(cameraFor(l.coords, 30).zoom - (state.tilt ? 0.35 : 0), 15.5));
  const tl = buildTimeline();
  const total = tl.reduce((s, x) => s + x.dur, 0);
  const tiltP = state.tilt ? 52 : 0;
  const cam = { lng: ov.center[0], lat: ov.center[1], zoom: ov.zoom, bearing: 0, pitch: 0 };
  map.jumpTo({ center: ov.center, zoom: ov.zoom, bearing: 0, pitch: 0 });

  const token = (anim = { raf: 0, stopped: false });
  setRouteOpacity(true);
  map.getSource('trail').setData(EMPTY);
  await waitIdle(5000);
  if (token.stopped) return false;

  return new Promise((resolve) => {
    token.resolve = resolve;
    let t = 0, last = null, arrival = null;
    const step = (now) => {
      if (token.stopped) return resolve(false);
      const dt = last == null ? 0 : Math.min((now - last) / 1000, 0.1);
      last = now; t += dt;

      // segmento atual
      let acc = 0, seg = tl[tl.length - 1], u = 1;
      for (const s of tl) { if (t < acc + s.dur) { seg = s; u = (t - acc) / s.dur; break; } acc += s.dur; }

      // cartão da parada: aparece na chegada e some ~1 s depois da partida
      if (seg.type === 'hold') {
        const idx = seg.atEnd ? seg.leg + 1 : 0;
        if (!arrival || arrival.idx !== idx) arrival = { idx, t0: t, until: acc + seg.dur + 1.0 };
      }
      if (arrival) {
        const ct = t - arrival.t0, left = arrival.until - t;
        card = { idx: arrival.idx, alpha: Math.min(1, ct / 0.35) * Math.max(0, Math.min(1, left / 0.4)) };
      }

      let pos, legIdx = 0, doneLegs = 0, partial = null, target, heading = null, centerRate = 2.8;
      if (seg.type === 'intro') {
        pos = legs[0].coords[0];
        target = { c: ov.center, z: ov.zoom, p: 0, b: 0 };
      } else if (seg.type === 'hold') {
        const i = seg.leg; legIdx = seg.atEnd && i + 1 < legs.length ? i + 1 : i;
        pos = seg.atEnd ? legs[i].coords.at(-1) : legs[i].coords[0];
        doneLegs = seg.atEnd ? i + 1 : i;
        target = { c: pos, z: zooms[legIdx], p: tiltP, b: null };
      } else if (seg.type === 'leg') {
        const L = legs[seg.leg]; legIdx = seg.leg; doneLegs = seg.leg;
        const d = easeInOut(u) * L.length;
        pos = along(L, d).pt;
        partial = { coords: sliceTo(L, d), color: MODES[L.mode].color };
        if (state.tilt) {
          const look = Math.max(L.length * 0.08, 250);
          const ahead = along(L, Math.min(L.length, d + look)).pt;
          if (hav(pos, ahead) > 5) heading = bearingDeg(pos, ahead);
        }
        target = { c: pos, z: zooms[legIdx], p: tiltP, b: heading };
        centerRate = 8;
      } else {
        legIdx = legs.length - 1; doneLegs = legs.length;
        pos = legs.at(-1).coords.at(-1);
        target = { c: ov.center, z: ov.zoom, p: 0, b: 0 };
        centerRate = 2.2;
      }

      // em zoom baixo (continentes) inclinar/girar mostra a borda do mundo: reduz progressivamente
      const tiltFactor = Math.min(1, Math.max(0, (cam.zoom - 3.5) / 4));
      target.p *= tiltFactor;
      if (target.b != null && tiltFactor < 0.5) target.b = 0;

      // câmera suavizada (segue o veículo com atraso natural)
      const kc = lerpK(centerRate, dt);
      cam.lng += (target.c[0] - cam.lng) * kc;
      cam.lat += (target.c[1] - cam.lat) * kc;
      cam.zoom += (target.z - cam.zoom) * lerpK(1.7, dt);
      cam.pitch += (target.p - cam.pitch) * lerpK(1.5, dt);
      if (target.b != null) cam.bearing += angleDelta(cam.bearing, target.b) * lerpK(seg.type === 'outro' ? 1.8 : 0.9, dt);
      map.jumpTo({ center: [cam.lng, cam.lat], zoom: cam.zoom, pitch: cam.pitch, bearing: cam.bearing });

      const feats = legs.slice(0, doneLegs).map((l) => ({
        type: 'Feature', properties: { color: MODES[l.mode].color }, geometry: { type: 'LineString', coordinates: l.coords } }));
      if (partial && partial.coords.length > 1) feats.push({
        type: 'Feature', properties: { color: partial.color }, geometry: { type: 'LineString', coordinates: partial.coords } });
      map.getSource('trail').setData({ type: 'FeatureCollection', features: feats });
      map.getSource('vehicle').setData({ type: 'FeatureCollection', features: [{
        type: 'Feature', properties: { icon: `veh-${legs[legIdx].mode}` }, geometry: { type: 'Point', coordinates: pos } }] });
      drawOverlay();

      if (t >= total) { anim = null; card = null; return resolve(true); }
      token.raf = requestAnimationFrame(step);
    };
    token.raf = requestAnimationFrame(step);
  });
}

function stopAnimation() {
  if (!anim) return;
  anim.stopped = true;
  cancelAnimationFrame(anim.raf);
  anim.resolve?.(false);
  anim = null;
  card = null;
  renderMapData();
  drawOverlay();
}

// ---------------------------------------------------------------- export
function download(href, name) {
  const a = document.createElement('a');
  a.href = href; a.download = name; document.body.appendChild(a); a.click(); a.remove();
}
const stamp = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');

async function recordVideo() {
  if (legs.length === 0) { setStatus('Adicione pelo menos 2 paradas.'); return; }
  if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) { setStatus('Este navegador não grava vídeo do canvas.'); return; }
  setBusy(true);
  const rect = map.getContainer().getBoundingClientRect();
  const prevPR = map.getPixelRatio();
  const longSide = state.quality === '1080' ? 1920 : 1280;
  map.setPixelRatio(longSide / Math.max(rect.width, rect.height));
  const mime = ['video/mp4;codecs=avc1.640028', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm']
    .find((t) => MediaRecorder.isTypeSupported(t));
  // o vídeo sai de um canvas composto: mapa (WebGL) + sobreposição (título, cartões, atribuição)
  await waitIdle(3000);
  const comp = compositeCanvas();
  const paint = () => comp.paint();
  map.on('render', paint);
  const stream = comp.canvas.captureStream(30);
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: state.quality === '1080' ? 12e6 : 6e6 });
  const chunks = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const stopped = new Promise((r) => (rec.onstop = r));
  $('#rec-badge').hidden = false;
  setStatus('Gravando… não troque de aba.');
  try {
    rec.start(500);
    const ok = await play();
    await new Promise((r) => setTimeout(r, 500));
    rec.stop();
    await stopped;
    if (ok) {
      const ext = mime.startsWith('video/mp4') ? 'mp4' : 'webm';
      const blob = new Blob(chunks, { type: mime.split(';')[0] });
      download(URL.createObjectURL(blob), `rota-animada-${stamp()}.${ext}`);
      setStatus(`Vídeo salvo (${ext.toUpperCase()}, ${(blob.size / 1e6).toFixed(1)} MB).`);
    } else setStatus('Gravação cancelada.');
  } catch (err) {
    setStatus(`Falha na gravação: ${err.message}`);
  } finally {
    map.off('render', paint);
    $('#rec-badge').hidden = true;
    map.setPixelRatio(prevPR);
    setBusy(false);
  }
}

function compositeCanvas() {
  const src = map.getCanvas();
  const canvas = document.createElement('canvas');
  canvas.width = src.width - (src.width % 2); // H.264 exige dimensões pares
  canvas.height = src.height - (src.height % 2);
  const ctx = canvas.getContext('2d');
  const paint = () => {
    drawOverlay();
    ctx.drawImage(src, 0, 0);
    ctx.drawImage(overlay, 0, 0);
  };
  paint();
  return { canvas, paint };
}

function saveImage() {
  map.once('render', () => {
    const { canvas } = compositeCanvas();
    download(canvas.toDataURL('image/png'), `rota-animada-${stamp()}.png`);
    setStatus('Imagem salva.');
  });
  map.triggerRepaint();
}

// ---------------------------------------------------------------- share & persistence
function encodeState() {
  // fotos ficam fora do link (só no navegador); título, datas e notas vão junto
  const data = { s: state.stops.map((s) => [s.name, +s.lng.toFixed(5), +s.lat.toFixed(5), s.sub || '', s.date || '', s.note || '']),
    m: state.modes, d: state.duration, st: state.style, a: state.aspect, t: state.tilt ? 1 : 0, n: state.title };
  return btoa(unescape(encodeURIComponent(JSON.stringify(data)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function decodeState(str) {
  const d = JSON.parse(decodeURIComponent(escape(atob(str.replace(/-/g, '+').replace(/_/g, '/')))));
  return {
    stops: d.s.map(([name, lng, lat, sub, date, note]) => ({ id: nextId++, name, lng, lat, sub, date, note })),
    modes: d.m.filter((m) => MODES[m]), duration: d.d, style: d.st, aspect: d.a, tilt: !!d.t, title: d.n || 'Minha viagem',
  };
}
function save() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({ ...state, stops: state.stops.map(({ id, ...s }) => s) }));
  } catch {
    setStatus('Armazenamento do navegador cheio — remova algumas fotos.');
  }
}
function load() {
  try {
    const m = location.hash.match(/#r=([\w-]+)/);
    if (m) { Object.assign(state, decodeState(m[1])); history.replaceState(null, '', location.pathname); return; }
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const s = JSON.parse(raw);
      Object.assign(state, s, { stops: (s.stops || []).map((x) => ({ id: nextId++, ...x })) });
    }
  } catch { /* estado inválido: começa vazio */ }
  if (state.modes.length !== Math.max(0, state.stops.length - 1)) state.modes = state.stops.slice(1).map((s, i) => defaultMode(state.stops[i], s));
}

async function shareLink() {
  const url = `${location.origin}${location.pathname}#r=${encodeState()}`;
  try { await navigator.clipboard.writeText(url); setStatus('Link copiado para a área de transferência.'); }
  catch { prompt('Copie o link:', url); }
}

// ---------------------------------------------------------------- layout & controls
function layoutFrame() {
  const stage = $('#stage').getBoundingClientRect();
  const frame = $('#frame');
  const ar = ASPECTS[state.aspect];
  frame.classList.toggle('full', !ar);
  let W = stage.width, H = stage.height;
  if (ar) {
    W -= 48; H -= 48;
    if (W / H > ar) W = H * ar; else H = W / ar;
  }
  frame.style.width = `${Math.floor(W / 2) * 2}px`;
  frame.style.height = `${Math.floor(H / 2) * 2}px`;
  map.resize();
}
window.addEventListener('resize', layoutFrame);

function setStatus(msg) { $('#status').textContent = msg; }
function setBusy(b) {
  busy = b;
  document.body.classList.toggle('busy', b);
  $('#record').disabled = b;
  $('#play').disabled = b;
}

$('#play').addEventListener('click', async () => {
  if (anim) { stopAnimation(); $('#play').textContent = '▶ Reproduzir'; return; }
  $('#play').textContent = '■ Parar';
  await play();
  $('#play').textContent = '▶ Reproduzir';
});
$('#record').addEventListener('click', recordVideo);
$('#image').addEventListener('click', saveImage);
$('#share').addEventListener('click', shareLink);
$('#clear').addEventListener('click', () => {
  if (!state.stops.length || !confirm('Remover todas as paradas?')) return;
  state.stops = []; state.modes = []; changed();
});
$('#example').addEventListener('click', () => {
  state.stops = EXAMPLE.stops.map((s) => ({ id: nextId++, ...s }));
  state.modes = [...EXAMPLE.modes];
  state.title = EXAMPLE.title; $('#title').value = state.title;
  changed({ fit: true });
});

const dur = $('#duration');
dur.addEventListener('input', () => { state.duration = +dur.value; $('#durOut').textContent = `${dur.value} s`; save(); });
$('#style').addEventListener('change', (e) => { stopAnimation(); state.style = e.target.value; map.setStyle(STYLES[state.style], { diff: false }); save(); drawOverlay(); });
$('#aspect').addEventListener('change', (e) => { state.aspect = e.target.value; layoutFrame(); save(); setTimeout(fitAll, 50); });
$('#quality').addEventListener('change', (e) => { state.quality = e.target.value; save(); });
$('#tilt').addEventListener('change', (e) => { state.tilt = e.target.checked; save(); });
$('#overlays').addEventListener('change', (e) => { state.overlays = e.target.checked; save(); drawOverlay(); });
$('#title').addEventListener('input', (e) => { state.title = e.target.value; save(); drawOverlay(); });

// ---------------------------------------------------------------- boot
load();
$('#title').value = state.title;
$('#overlays').checked = state.overlays;
dur.value = state.duration; $('#durOut').textContent = `${state.duration} s`;
$('#style').value = state.style; $('#aspect').value = state.aspect;
$('#quality').value = state.quality; $('#tilt').checked = state.tilt;
if (state.style !== 'colorido') map.setStyle(STYLES[state.style], { diff: false });
layoutFrame();
renderList();
map.once('load', () => recompute({ fit: true }));
window.__rota = { state, map, play, get legs() { return legs; } }; // depuração
