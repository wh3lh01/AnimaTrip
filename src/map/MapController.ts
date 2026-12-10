import { Map as MLMap, NavigationControl, Popup, setWorkerUrl, type GeoJSONSource } from 'maplibre-gl';
import type { Feature, FeatureCollection, LineString, Point } from 'geojson';
import 'maplibre-gl/dist/maplibre-gl.css';
// MapLibre 6 acha o worker por import.meta.url, o que quebra com o pré-bundle do Vite.
// O Vite empacota o worker (e suas dependências) e nos dá a URL final.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import type { Attraction, Leg, LngLat2, StopCard, Traveler, Trip, VideoSettings } from '../types';
import { MODES, STYLES } from '../lib/config';
import { along, bboxOf, sliceTo } from '../lib/geo';
import { fmtDate } from '../lib/format';
import { isAtStop, vehiclesOf, type LegVehicle } from '../lib/crew';
import { attrKey } from '../store';
import { OverlayRenderer, type AvatarSprite, type Banner, type VehicleSprite } from './overlay';
import { buildDayline } from '../lib/dayline';
import { buildTimeline, easeInOut, locate, totalDuration } from './timeline';
import { avatarAlpha, avatarPhase, crewDwell, rideSlot, standSlot, vehicleDx } from './crewMotion';
import { t } from '../i18n';

setWorkerUrl(workerUrl);

/** O que a cena precisa saber da viagem. */
export interface Scene {
  trip: Trip;
  /** fleet[i][k] = trecho do veículo k na perna i */
  fleet: Leg[][];
  settings: VideoSettings;
  attractions: Record<string, Attraction[]>;
  /** outras rotas (aparecem mais claras no mapa enquanto se edita) */
  others?: OtherRoute[];
}

export interface OtherRoute {
  trip: Trip;
  legs: Leg[];
  color: string;
}

/** Rota que entra no vídeo das rotas vinculadas. */
export type LinkedRoute = OtherRoute;

/** Quadro das rotas vinculadas, em coordenadas do mapa (projetado a cada desenho). */
interface LinkedFrame {
  vehicles: { mode: LegVehicle['mode']; at: LngLat2 }[];
  avatars: { traveler: Traveler; at: LngLat2; j: number; alpha: number }[];
}

/** Veículo desenhado num quadro: posição no mapa e deslocamento em px (comboio lado a lado). */
interface VehicleFrame {
  mode: LegVehicle['mode'];
  riders: Traveler[];
  at: LngLat2;
  dx: number;
}

/** Avatares num quadro: em que veículos estão, onde ficam ao descer e quanto já desceram. */
interface CrewFrame {
  vehicles: VehicleFrame[];
  anchor: LngLat2;
  /** 0 = dentro do veículo, 1 = a pé ao lado */
  p: number;
  /** parada onde estão (para esconder quem não vai a essa parada) */
  stop: number;
}

type StyleInput = NonNullable<Parameters<MLMap['setStyle']>[0]>;
type Cam = { center: LngLat2; zoom: number };

const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] };
const lerpK = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/**
 * Dono da instância MapLibre. A UI React só chama métodos daqui;
 * o estado da viagem chega por `sync()`.
 */
export class MapController {
  readonly map: MLMap;
  private overlay: OverlayRenderer;
  private trip: Trip = { title: '', stops: [], modes: [] };
  private fleet: Leg[][] = [];
  private settings: VideoSettings;
  private attractions: Record<string, Attraction[]> = {};
  private card: StopCard | null = null;
  private crew: CrewFrame | null = null;
  private run: { stopped: boolean; raf: number; resolve?: (ok: boolean) => void } | null = null;
  private others: OtherRoute[] = [];
  private linkedFrame: LinkedFrame | null = null;
  private banner: Banner | null = null;

  /** Clique em área vazia do mapa (para adicionar parada). */
  onEmptyClick: ((lng: number, lat: number) => void) | null = null;

  constructor(container: HTMLElement, overlayCanvas: HTMLCanvasElement, settings: VideoSettings) {
    this.settings = settings;
    this.map = new MLMap({
      container,
      style: STYLES[settings.style].style as StyleInput,
      center: [-30, 10],
      zoom: 1.6,
      // necessário para exportar imagem/vídeo do canvas WebGL
      canvasContextAttributes: { preserveDrawingBuffer: true, antialias: true },
      attributionControl: false, // a atribuição é desenhada na sobreposição (entra no vídeo)
    });
    this.map.addControl(new NavigationControl({ showCompass: false }), 'top-right');
    // orientação fixa: sem girar nem inclinar com mouse/toque
    this.map.dragRotate.disable();
    this.map.touchZoomRotate.disableRotation();
    this.map.keyboard.disableRotation();
    this.overlay = new OverlayRenderer(overlayCanvas, () => this.drawOverlay());

    this.map.on('style.load', () => {
      this.addLayers();
      this.renderRoute();
    });
    this.map.on('resize', () => this.drawOverlay());
    // fora da animação os avatares ficam na primeira parada e acompanham o mapa
    this.map.on('move', () => !this.run && this.drawOverlay());
    this.map.on('mouseenter', 'stops-circle', () => (this.map.getCanvas().style.cursor = 'pointer'));
    this.map.on('mouseleave', 'stops-circle', () => (this.map.getCanvas().style.cursor = ''));
    this.map.on('click', (e) => {
      if (this.run) return;
      const hit = this.map.getLayer('stops-circle')
        ? this.map.queryRenderedFeatures(e.point, { layers: ['stops-circle'] })[0]
        : undefined;
      if (hit) return this.showPopup(Number(hit.properties.idx));
      const { lng, lat } = e.lngLat.wrap();
      this.onEmptyClick?.(lng, lat);
    });
  }

  destroy() {
    this.stop();
    this.map.remove();
  }

  get playing() {
    return this.run !== null;
  }

  /** Trechos dos veículos principais. */
  private get legs(): Leg[] {
    return this.fleet.map((f) => f[0]);
  }

  // ------------------------------------------------------------------ estado

  sync({ trip, fleet, settings, attractions, others = [] }: Scene) {
    const styleChanged = settings.style !== this.settings.style;
    const routeChanged = fleet !== this.fleet || trip.stops !== this.trip.stops || others !== this.others;
    this.others = others;
    this.trip = trip;
    this.fleet = fleet;
    this.settings = settings;
    this.attractions = attractions;
    for (const list of Object.values(attractions)) for (const a of list) this.overlay.preload(a.img);
    for (const t of trip.travelers ?? []) this.overlay.preload(t.photo);
    for (const s of trip.stops) for (const a of s.tours ?? []) this.overlay.preload(a.img);
    if (styleChanged) {
      this.stop();
      // diff:false garante 'style.load' e a recriação das nossas camadas
      this.map.setStyle(STYLES[settings.style].style as StyleInput, { diff: false });
    }
    if (routeChanged && !this.run) this.renderRoute();
    this.drawOverlay();
  }

  // ------------------------------------------------------------------ camadas

  private addLayers() {
    const map = this.map;
    for (const id of ['route', 'trail', 'stops', 'others', 'others-stops']) {
      if (!map.getSource(id)) map.addSource(id, { type: 'geojson', data: EMPTY });
    }
    const layout = { 'line-join': 'round', 'line-cap': 'round' } as const;
    // outras rotas: mais claras, na cor de cada rota
    map.addLayer({ id: 'others-line', type: 'line', source: 'others', layout, paint: { 'line-color': ['get', 'color'], 'line-width': 3.5, 'line-opacity': ['get', 'opacity'] } });
    map.addLayer({ id: 'others-stops', type: 'circle', source: 'others-stops', paint: { 'circle-radius': 5, 'circle-color': '#fff', 'circle-stroke-color': ['get', 'color'], 'circle-stroke-width': 3, 'circle-opacity': ['get', 'opacity'], 'circle-stroke-opacity': ['get', 'opacity'] } });
    map.addLayer({
      id: 'others-label', type: 'symbol', source: 'others-stops',
      layout: { 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Regular'], 'text-size': 12, 'text-offset': [0, 0.9], 'text-anchor': 'top', 'text-max-width': 10 },
      paint: { 'text-color': '#444', 'text-halo-color': '#fff', 'text-halo-width': 1.8, 'text-opacity': ['get', 'opacity'] },
    });
    map.addLayer({ id: 'route-casing', type: 'line', source: 'route', layout, paint: { 'line-color': '#fff', 'line-width': 8, 'line-opacity': 0.9 } });
    map.addLayer({ id: 'route-solid', type: 'line', source: 'route', layout, filter: ['!', ['get', 'dashed']], paint: { 'line-color': ['get', 'color'], 'line-width': 4.5 } });
    map.addLayer({ id: 'route-dashed', type: 'line', source: 'route', layout, filter: ['==', ['get', 'dashed'], true], paint: { 'line-color': ['get', 'color'], 'line-width': 4, 'line-dasharray': [1.2, 1.6] } });
    map.addLayer({ id: 'trail-casing', type: 'line', source: 'trail', layout, paint: { 'line-color': '#fff', 'line-width': 10 } });
    map.addLayer({ id: 'trail', type: 'line', source: 'trail', layout, paint: { 'line-color': ['get', 'color'], 'line-width': 6 } });
    map.addLayer({ id: 'stops-circle', type: 'circle', source: 'stops', paint: { 'circle-radius': 7, 'circle-color': '#fff', 'circle-stroke-color': '#1f1d1a', 'circle-stroke-width': 3.5 } });
    map.addLayer({
      id: 'stops-label', type: 'symbol', source: 'stops',
      layout: { 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Bold'], 'text-size': 14, 'text-offset': [0, 1.1], 'text-anchor': 'top', 'text-max-width': 12 },
      paint: { 'text-color': '#1f1d1a', 'text-halo-color': '#fff', 'text-halo-width': 2.2 },
    });
  }

  private source(id: string) {
    return this.map.getSource(id) as GeoJSONSource | undefined;
  }

  /** Coordenada de cada parada na cópia do mundo usada pelos trechos. */
  private stopCoord(i: number): LngLat2 {
    const s = this.trip.stops[i];
    const c = i === 0 ? this.legs[0]?.coords[0] : this.legs[i - 1]?.coords[this.legs[i - 1].coords.length - 1];
    return c ?? [s.lng, s.lat];
  }

  private renderRoute() {
    if (!this.source('route')) return;
    this.source('route')!.setData({
      type: 'FeatureCollection',
      features: this.fleet.flat().map((l): Feature<LineString> => ({
        type: 'Feature',
        properties: { color: MODES[l.mode].color, dashed: MODES[l.mode].kind !== 'road' || l.approx },
        geometry: { type: 'LineString', coordinates: l.coords },
      })),
    });
    this.source('stops')!.setData({
      type: 'FeatureCollection',
      features: this.trip.stops.map((s, i): Feature<Point> => ({
        type: 'Feature',
        properties: { label: s.name, idx: i },
        geometry: { type: 'Point', coordinates: this.stopCoord(i) },
      })),
    });
    this.source('trail')!.setData(EMPTY);
    this.setOthers(this.others, 0.55);
    this.setRouteFaded(false);
  }

  /** Desenha rotas na camada "outras" (linhas e paradas na cor de cada rota). */
  private setOthers(list: OtherRoute[], opacity: number) {
    this.source('others')?.setData({
      type: 'FeatureCollection',
      features: list.flatMap((r) =>
        r.legs.map((l): Feature<LineString> => ({
          type: 'Feature',
          properties: { color: r.color, opacity },
          geometry: { type: 'LineString', coordinates: l.coords },
        })),
      ),
    });
    this.source('others-stops')?.setData({
      type: 'FeatureCollection',
      features: list.flatMap((r) =>
        r.trip.stops.map((s, i): Feature<Point> => {
          const c = i === 0 ? r.legs[0]?.coords[0] : r.legs[i - 1]?.coords[r.legs[i - 1].coords.length - 1];
          return {
            type: 'Feature',
            properties: { color: r.color, opacity, label: s.name },
            geometry: { type: 'Point', coordinates: c ?? [s.lng, s.lat] },
          };
        }),
      ),
    });
  }

  private setRouteFaded(faded: boolean) {
    if (!this.map.getLayer('route-solid')) return;
    for (const id of ['route-solid', 'route-dashed']) this.map.setPaintProperty(id, 'line-opacity', faded ? 0.28 : 1);
    this.map.setPaintProperty('route-casing', 'line-opacity', faded ? 0.35 : 0.9);
  }

  private showPopup(i: number) {
    const s = this.trip.stops[i];
    if (!s) return;
    const meta = [s.date ? fmtDate(s.date) : '', s.sub].filter(Boolean).join(' · ');
    new Popup({ offset: 14, maxWidth: '260px' })
      .setLngLat(this.stopCoord(i))
      .setHTML(
        `<div class="pop">${s.photo ? `<img src="${escapeHtml(s.photo)}" alt="" />` : ''}<div>` +
          `<b>${i + 1}. ${escapeHtml(s.name)}</b><small>${escapeHtml(meta)}</small>` +
          `${s.note ? `<p>${escapeHtml(s.note)}</p>` : ''}</div></div>`,
      )
      .addTo(this.map);
  }

  drawOverlay() {
    const c = this.map.getCanvas();
    const card = this.card;
    const st = card ? this.trip.stops[card.idx] : undefined;
    // passeios escolhidos na parada; sem escolha, os famosos automáticos (se ligados)
    const picked = st?.tours ?? [];
    const suggestions = !card || !st ? [] : picked.length ? picked
      : this.settings.suggestions && card.idx > 0 ? (this.attractions[attrKey(st)] ?? []).slice(0, 4) : [];
    this.overlay.draw(c.width, c.height, {
      trip: this.trip,
      legs: this.legs,
      settings: this.settings,
      card,
      suggestions,
      suggestionsPicked: picked.length > 0,
      banner: this.banner,
      ...(this.linkedFrame ? this.linkedSprites(c.width / (c.clientWidth || c.width)) : this.crewSprites(c.width / (c.clientWidth || c.width))),
    });
  }

  private linkedSprites(pr: number): { vehicles: VehicleSprite[]; avatars: AvatarSprite[] } {
    const f = this.linkedFrame!;
    const vehicles = f.vehicles.map((v) => {
      const P = this.map.project(v.at);
      return { mode: v.mode, x: P.x * pr, y: P.y * pr, scale: pr };
    });
    const avatars = f.avatars
      .filter((a) => a.alpha > 0.02)
      .map((a) => {
        const P = this.map.project(a.at);
        const st = standSlot(P.x, P.y, a.j, 1);
        return { traveler: a.traveler, x: st.x * pr, y: (st.y - (1 - a.alpha) * 10) * pr, scale: st.scale * pr, label: a.alpha > 0.85, alpha: a.alpha };
      });
    return { vehicles, avatars };
  }

  /**
   * Veículos e avatares em pixels do canvas, projetados com a câmera atual do mapa —
   * assim o avatar nunca fica à frente nem atrás do veículo.
   */
  private crewSprites(pr: number): { vehicles: VehicleSprite[]; avatars: AvatarSprite[] } {
    const vehicles: VehicleSprite[] = (this.crew?.vehicles ?? []).map((v) => {
      const V = this.map.project(v.at);
      return { mode: v.mode, x: (V.x + v.dx) * pr, y: V.y * pr, scale: pr };
    });
    return { vehicles, avatars: this.avatarSprites(pr) };
  }

  /** Avatares em pixels do canvas: no veículo (pequenos) ou ao lado dele (a pé). */
  private avatarSprites(pr: number): AvatarSprite[] {
    const travelers = this.trip.travelers ?? [];
    if (!travelers.length || !this.trip.stops.length) return [];
    // parado: todos de pé na primeira parada
    const crew: CrewFrame = this.crew ?? {
      vehicles: [{ mode: this.trip.modes[0] ?? 'car', riders: travelers, at: this.stopCoord(0), dx: 0 }],
      anchor: this.stopCoord(0),
      p: 1,
      stop: 0,
    };
    const A = this.map.project(crew.anchor);
    const nVeh = crew.vehicles.length;
    const sprites: AvatarSprite[] = [];
    // dentro do veículo (no trajeto) os avatares não aparecem
    const alpha = avatarAlpha(crew.p);
    if (!alpha) return sprites;
    let j = 0;
    for (const v of crew.vehicles) {
      const V = this.map.project(v.at);
      v.riders.filter((t) => isAtStop(this.trip, crew.stop, t.id)).forEach((t) => {
        const ride = rideSlot(V.x + v.dx, V.y);
        const stand = standSlot(A.x, A.y, j++, nVeh);
        const e = easeInOut(crew.p);
        const hop = Math.sin(Math.PI * crew.p) * 16;
        sprites.push({
          traveler: t,
          x: (ride.x + (stand.x - ride.x) * e) * pr,
          y: (ride.y + (stand.y - ride.y) * e - hop) * pr,
          scale: (ride.scale + (stand.scale - ride.scale) * e) * pr,
          label: crew.p > 0.85,
          alpha,
        });
      });
    }
    return sprites;
  }

  // ------------------------------------------------------------------ câmera

  private padding() {
    const { width, height } = this.map.getContainer().getBoundingClientRect();
    return Math.round(Math.min(width, height) * 0.14);
  }

  cameraFor(coords: LngLat2[], extraPad = 0): Cam {
    const cam = this.map.cameraForBounds(bboxOf(coords), { padding: this.padding() + extraPad, maxZoom: 16, bearing: 0 });
    const c = cam?.center as { lng: number; lat: number } | undefined;
    return { center: c ? [c.lng, c.lat] : coords[0], zoom: cam?.zoom ?? 2 };
  }

  /** Desliza até o ponto (sem mudar o zoom) se ele estiver fora da área visível. */
  reveal(lng: number, lat: number) {
    if (this.run) return;
    const { width, height } = this.map.getContainer().getBoundingClientRect();
    const p = this.map.project([lng, lat]);
    const m = 40;
    if (p.x >= m && p.y >= m && p.x <= width - m && p.y <= height - m) return;
    this.map.easeTo({ center: [lng, lat], duration: 700 });
  }

  fitAll() {
    const coords = this.legs.length ? this.legs.flatMap((l) => l.coords) : this.trip.stops.map((s): LngLat2 => [s.lng, s.lat]);
    if (!coords.length || this.run) return;
    if (coords.length === 1) return void this.map.easeTo({ center: coords[0], zoom: 12, duration: 800 });
    const c = this.cameraFor(coords);
    this.map.easeTo({ center: c.center, zoom: c.zoom, bearing: 0, pitch: 0, duration: 900 });
  }

  private waitIdle(ms: number) {
    return new Promise<void>((resolve) => {
      const t = setTimeout(resolve, ms);
      this.map.once('idle', () => {
        clearTimeout(t);
        resolve();
      });
      this.map.triggerRepaint();
    });
  }

  // ------------------------------------------------------------------ animação

  stop() {
    if (!this.run) return;
    this.run.stopped = true;
    cancelAnimationFrame(this.run.raf);
    this.run.resolve?.(false);
    this.run = null;
    this.card = null;
    this.crew = null;
    this.linkedFrame = null;
    this.banner = null;
    this.renderRoute();
    this.drawOverlay();
  }

  /** Reproduz a viagem. Resolve true se chegou ao fim, false se foi interrompida. */
  async play(): Promise<boolean> {
    const legs = this.legs;
    const fleet = this.fleet;
    const trip = this.trip;
    const { stops } = trip;
    if (!legs.length) return false;
    this.stop();
    const settings = this.settings;
    const map = this.map;
    map.jumpTo({ pitch: 0, bearing: 0 });

    const ov = this.cameraFor(fleet.flat().flatMap((l) => l.coords));
    const zooms = legs.map((l) => Math.min(this.cameraFor(l.coords, 30).zoom, 15.5));
    const crewOf = legs.map((_, i) => vehiclesOf(trip, i));
    const hasCrew = (trip.travelers ?? []).length > 0;
    const dwellOf = (i: number) => {
      let d = settings.overlays && (stops[i]?.photo || stops[i]?.note) ? 1.6 : 0.7;
      if (hasCrew) d = Math.max(d, crewDwell(i > 0 && i < legs.length));
      const sug = i > 0 && stops[i] ? this.attractions[attrKey(stops[i])] : undefined;
      const picked = stops[i]?.tours?.length ?? 0;
      // tempo para ler a lista: mais passeios, pausa maior
      if (picked) d = Math.max(d, 2.4 + 0.55 * Math.min(picked, 6));
      else if (settings.suggestions && sug?.length) d = Math.max(d, 3.2);
      return d;
    };
    /** veículos da perna i, parados no início (at='start') ou no fim, ou andando até a distância d (fração u) */
    const vehiclesAt = (i: number, where: 'start' | 'end' | number): VehicleFrame[] =>
      crewOf[i].map((v, k) => {
        const L = fleet[i][k] ?? fleet[i][0];
        const at =
          where === 'start' ? L.coords[0] : where === 'end' ? L.coords[L.coords.length - 1] : along(L, where * L.length).pt;
        return { mode: v.mode, riders: v.riders, at, dx: vehicleDx(k, crewOf[i].length) };
      });
    const tl = buildTimeline(legs, settings.duration, dwellOf);
    const total = totalDuration(tl);
    // mapa sempre plano e com o norte para cima: a câmera só anda e dá zoom
    const cam = { lng: ov.center[0], lat: ov.center[1], zoom: ov.zoom };
    map.jumpTo({ center: ov.center, zoom: ov.zoom, bearing: 0, pitch: 0 });

    const run: { stopped: boolean; raf: number; resolve?: (ok: boolean) => void } = { stopped: false, raf: 0 };
    this.run = run;
    this.setRouteFaded(true);
    this.source('trail')?.setData(EMPTY);
    await this.waitIdle(5000);
    if (run.stopped) return false;

    return new Promise<boolean>((resolve) => {
      run.resolve = resolve;
      let t = 0;
      let last: number | null = null;
      let arrival: { idx: number; t0: number; until: number } | null = null;

      const step = (now: number) => {
        if (run.stopped) return;
        const dt = last == null ? 0 : Math.min((now - last) / 1000, 0.1);
        last = now;
        t += dt;
        const { seg, u, start } = locate(tl, t);

        let pos: LngLat2;
        let legIdx = 0;
        let doneLegs = 0;
        let partial: LngLat2[] | null = null;
        let partials: { coords: LngLat2[]; mode: LegVehicle['mode'] }[] = [];
        let shown: VehicleFrame[];
        let anchor: LngLat2;
        const p = avatarPhase(seg, t - start, legs.length);
        let target: { c: LngLat2; z: number };
        let centerRate = 2.8;
        let atStop = 0;

        if (seg.type === 'intro') {
          pos = legs[0].coords[0];
          shown = vehiclesAt(0, 'start');
          anchor = pos;
          target = { c: ov.center, z: ov.zoom };
        } else if (seg.type === 'hold') {
          const i = seg.leg;
          legIdx = seg.atEnd && i + 1 < legs.length ? i + 1 : i;
          pos = seg.atEnd ? legs[i].coords[legs[i].coords.length - 1] : legs[i].coords[0];
          anchor = pos;
          // troca de veículo no meio da pausa, quando todo mundo já desceu
          const swap = seg.atEnd && i + 1 < legs.length && t - start >= seg.dur / 2;
          shown = !seg.atEnd ? vehiclesAt(i, 'start') : swap ? vehiclesAt(i + 1, 'start') : vehiclesAt(i, 'end');
          doneLegs = seg.atEnd ? i + 1 : i;
          // chegada no zoom do trecho que terminou; na segunda metade, prepara o próximo
          target = { c: pos, z: zooms[seg.atEnd && !swap ? i : legIdx] };
          const idx = seg.atEnd ? i + 1 : 0;
          atStop = seg.atEnd ? i + 1 : i;
          if (!arrival || arrival.idx !== idx) arrival = { idx, t0: t, until: start + seg.dur + 1.0 };
        } else if (seg.type === 'leg') {
          const L = legs[seg.leg];
          legIdx = doneLegs = seg.leg;
          const e = easeInOut(u);
          const d = e * L.length;
          pos = along(L, d).pt;
          partial = sliceTo(L, d);
          shown = vehiclesAt(seg.leg, e);
          anchor = pos;
          partials = fleet[seg.leg].slice(1).map((Lk) => ({ coords: sliceTo(Lk, e * Lk.length), mode: Lk.mode }));
          target = { c: pos, z: zooms[legIdx] };
          centerRate = 8;
        } else {
          legIdx = legs.length - 1;
          doneLegs = legs.length;
          pos = legs[legIdx].coords[legs[legIdx].coords.length - 1];
          shown = vehiclesAt(legIdx, 'end');
          anchor = pos;
          atStop = legs.length;
          target = { c: ov.center, z: ov.zoom };
          centerRate = 2.2;
        }
        // veículos e avatares vão juntos na sobreposição, no mesmo quadro do mapa
        this.crew = { vehicles: shown, anchor, p: hasCrew ? p : 0, stop: atStop };

        // Câmera suavizada: segue o veículo com atraso natural.
        const kc = lerpK(centerRate, dt);
        cam.lng += (target.c[0] - cam.lng) * kc;
        cam.lat += (target.c[1] - cam.lat) * kc;
        cam.zoom += (target.z - cam.zoom) * lerpK(1.7, dt);
        map.jumpTo({ center: [cam.lng, cam.lat], zoom: cam.zoom, pitch: 0, bearing: 0 });

        const line = (coords: LngLat2[], mode: LegVehicle['mode']): Feature<LineString> => ({
          type: 'Feature', properties: { color: MODES[mode].color }, geometry: { type: 'LineString', coordinates: coords },
        });
        const feats = fleet.slice(0, doneLegs).flat().map((l) => line(l.coords, l.mode));
        if (partial && partial.length > 1) feats.push(line(partial, legs[legIdx].mode));
        for (const pk of partials) if (pk.coords.length > 1) feats.push(line(pk.coords, pk.mode));
        this.source('trail')?.setData({ type: 'FeatureCollection', features: feats });


        // Cartão da parada: entra na chegada, sai ~1 s depois da partida.
        if (arrival) {
          const ct = t - arrival.t0;
          const left = arrival.until - t;
          this.card = { idx: arrival.idx, alpha: Math.min(1, ct / 0.35) * Math.max(0, Math.min(1, left / 0.4)) };
        }
        this.drawOverlay();

        if (t >= total) {
          this.run = null;
          this.card = null;
          this.crew = null;
          resolve(true);
          return;
        }
        run.raf = requestAnimationFrame(step);
      };
      run.raf = requestAnimationFrame(step);
    });
  }

  /**
   * Rotas vinculadas: todas andam juntas numa linha do tempo de dias.
   * Cada trecho anda no dia de chegada da parada; a câmera enquadra quem está em movimento.
   */
  async playLinked(routes: LinkedRoute[], title: string): Promise<boolean> {
    const list = routes.filter((r) => r.legs.length && r.legs.length === r.trip.stops.length - 1);
    if (!list.length) return false;
    this.stop();
    const map = this.map;
    const settings = this.settings;
    const dl = buildDayline(list.map((r) => ({ dates: r.trip.stops.map((s) => s.date) })), settings.duration);
    const INTRO = 1.4;
    const OUTRO = 2.2;
    const total = INTRO + dl.total + OUTRO;
    const FADE = 0.35;
    const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
    const endOf = (l: Leg) => l.coords[l.coords.length - 1];
    const legend = list.map((r) => ({ label: r.trip.title || t('Rota'), color: r.color }));
    const allCoords = list.flatMap((r) => r.legs.flatMap((l) => l.coords));
    const ov = this.cameraFor(allCoords);

    // base: todas as rotas claras; o rastro colorido vai sendo desenhado
    this.source('route')?.setData(EMPTY);
    this.source('stops')?.setData(EMPTY);
    this.setOthers(list, 0.35);
    this.source('trail')?.setData(EMPTY);
    map.jumpTo({ center: ov.center, zoom: ov.zoom, bearing: 0, pitch: 0 });

    const run: { stopped: boolean; raf: number; resolve?: (ok: boolean) => void } = { stopped: false, raf: 0 };
    this.run = run;
    await this.waitIdle(5000);
    if (run.stopped) return false;

    const cam = { lng: ov.center[0], lat: ov.center[1], zoom: ov.zoom };
    return new Promise<boolean>((resolve) => {
      run.resolve = resolve;
      let tt = 0;
      let last: number | null = null;

      const step = (now: number) => {
        if (run.stopped) return;
        const dt = last == null ? 0 : Math.min((now - last) / 1000, 0.1);
        last = now;
        tt += dt;
        const u = tt - INTRO;

        const frame: LinkedFrame = { vehicles: [], avatars: [] };
        const trail: Feature<LineString>[] = [];
        const focus: LngLat2[] = [];
        let moving = 0;
        list.forEach((r, ri) => {
          // a rota só aparece a partir do dia da primeira parada
          if (dl.starts[ri] > 0 && u < dl.starts[ri]) return;
          const enter = dl.starts[ri] > 0 ? clamp01((u - dl.starts[ri]) / FADE) : 1;
          const win = dl.legs[ri];
          const k = win.findIndex((w) => u >= w.start && u < w.end);
          const done = win.filter((w) => u >= w.end).length;
          for (let i = 0; i < done; i++) {
            trail.push({ type: 'Feature', properties: { color: r.color }, geometry: { type: 'LineString', coordinates: r.legs[i].coords } });
          }
          let at: LngLat2;
          let mode = r.legs[Math.min(done, r.legs.length - 1)].mode;
          if (k >= 0) {
            const L = r.legs[k];
            const e = easeInOut((u - win[k].start) / (win[k].end - win[k].start));
            at = along(L, e * L.length).pt;
            mode = L.mode;
            const part = sliceTo(L, e * L.length);
            if (part.length > 1) trail.push({ type: 'Feature', properties: { color: r.color }, geometry: { type: 'LineString', coordinates: part } });
            focus.push(at, endOf(L));
            moving++;
          } else {
            at = done === 0 ? r.legs[0].coords[0] : endOf(r.legs[done - 1]);
            focus.push(at);
            // a pé na parada: aparecem depois de chegar e somem antes de partir
            const arrived = done === 0 ? -Infinity : win[done - 1].end;
            const next = win[done]?.start ?? Infinity;
            const alpha = Math.min(clamp01((u - arrived) / FADE), clamp01((next - u) / FADE), enter);
            (r.trip.travelers ?? [])
              .filter((tv) => isAtStop(r.trip, done, tv.id))
              .forEach((traveler, j) => frame.avatars.push({ traveler, at, j, alpha }));
          }
          frame.vehicles.push({ mode, at });
        });
        this.linkedFrame = frame;
        this.source('trail')?.setData({ type: 'FeatureCollection', features: trail });

        const day = dl.dayAt(Math.min(Math.max(u, 0), dl.total - 1e-6));
        const date = dl.dateOf(day);
        this.banner = {
          title,
          sub: [t('Dia {n}', { n: day + 1 }), date ? fmtDate(date) : ''].filter(Boolean).join(' · '),
          legend,
        };

        // câmera: enquadra quem está se movendo (ou todas as rotas na abertura/fechamento)
        const target = u < 0 || u > dl.total || !moving ? ov : this.cameraFor(focus, 40);
        const z = Math.min(target.zoom, 12);
        const kc = lerpK(moving ? 2.4 : 1.6, dt);
        cam.lng += (target.center[0] - cam.lng) * kc;
        cam.lat += (target.center[1] - cam.lat) * kc;
        cam.zoom += (z - cam.zoom) * lerpK(1.4, dt);
        map.jumpTo({ center: [cam.lng, cam.lat], zoom: cam.zoom, pitch: 0, bearing: 0 });
        this.drawOverlay();

        if (tt >= total) {
          this.run = null;
          this.linkedFrame = null;
          this.banner = null;
          resolve(true);
          // volta ao mapa de edição depois que a gravação fecha o último quadro
          setTimeout(() => !this.run && (this.renderRoute(), this.drawOverlay()), 900);
          return;
        }
        run.raf = requestAnimationFrame(step);
      };
      run.raf = requestAnimationFrame(step);
    });
  }

  // ------------------------------------------------------------------ exportação

  /** Canvas 2D = mapa (WebGL) + sobreposição. É a fonte do vídeo e da imagem. */
  private composite() {
    const src = this.map.getCanvas();
    const canvas = document.createElement('canvas');
    canvas.width = src.width - (src.width % 2); // H.264 exige dimensões pares
    canvas.height = src.height - (src.height % 2);
    const ctx = canvas.getContext('2d')!;
    const paint = () => {
      this.drawOverlay();
      ctx.drawImage(src, 0, 0);
      ctx.drawImage(this.overlay.canvas, 0, 0);
    };
    paint();
    return { canvas, paint };
  }

  snapshot(): Promise<Blob> {
    return new Promise((resolve, reject) => {
      this.map.once('render', () => {
        this.composite().canvas.toBlob((b) => (b ? resolve(b) : reject(new Error(t('falha ao gerar imagem')))), 'image/png');
      });
      this.map.triggerRepaint();
    });
  }

  /** Grava a animação em tempo real. Devolve null se foi cancelada. */
  async record(onStart?: () => void, player: () => Promise<boolean> = () => this.play()): Promise<{ blob: Blob; ext: 'mp4' | 'webm' } | null> {
    if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) {
      throw new Error(t('Este navegador não grava vídeo do canvas.'));
    }
    const mime = ['video/mp4;codecs=avc1.640028', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((t) =>
      MediaRecorder.isTypeSupported(t),
    );
    if (!mime) throw new Error(t('Nenhum formato de vídeo suportado.'));
    const rect = this.map.getContainer().getBoundingClientRect();
    const prevPR = this.map.getPixelRatio();
    const longSide = this.settings.quality === '1080' ? 1920 : 1280;
    this.map.setPixelRatio(longSide / Math.max(rect.width, rect.height));
    await this.waitIdle(3000);

    const comp = this.composite();
    const paint = () => comp.paint();
    this.map.on('render', paint);
    // vídeos longos: bitrate menor para o arquivo (que fica na memória até o fim) não passar de ~450 MB
    const base = this.settings.quality === '1080' ? 12e6 : 6e6;
    const estSec = this.settings.duration + 40; // trajeto + paradas + abertura/fechamento (estimativa)
    const rec = new MediaRecorder(comp.canvas.captureStream(30), {
      mimeType: mime,
      videoBitsPerSecond: Math.round(Math.max(2.5e6, Math.min(base, (450e6 * 8) / estSec))),
    });
    // não deixa a tela apagar no meio de uma gravação longa
    const lock = await navigator.wakeLock?.request('screen').catch(() => null);
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const stopped = new Promise((r) => (rec.onstop = r));
    try {
      rec.start(500);
      onStart?.();
      const ok = await player();
      await sleep(500);
      rec.stop();
      await stopped;
      if (!ok) return null;
      return { blob: new Blob(chunks, { type: mime.split(';')[0] }), ext: mime.startsWith('video/mp4') ? 'mp4' : 'webm' };
    } finally {
      if (rec.state !== 'inactive') rec.stop();
      lock?.release().catch(() => {});
      this.map.off('render', paint);
      this.map.setPixelRatio(prevPR);
    }
  }
}
