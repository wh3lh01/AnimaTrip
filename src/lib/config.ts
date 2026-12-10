import type { AspectId, ModeId, Place, StyleId, Trip, VideoSettings } from '../types';
import { hav } from './geo';

export interface ModeDef {
  label: string;
  emoji: string;
  color: string;
  /** road = segue ruas (OSRM); straight = linha geodésica; arc = voo */
  kind: 'road' | 'straight' | 'arc';
  profile?: 'routed-car' | 'routed-bike' | 'routed-foot';
}

export const MODES: Record<ModeId, ModeDef> = {
  car: { label: 'Carro', emoji: '🚗', color: '#e4572e', kind: 'road', profile: 'routed-car' },
  moto: { label: 'Moto', emoji: '🏍️', color: '#8e44ad', kind: 'road', profile: 'routed-car' },
  bus: { label: 'Ônibus', emoji: '🚌', color: '#f3a712', kind: 'road', profile: 'routed-car' },
  bike: { label: 'Bicicleta', emoji: '🚲', color: '#1f9d55', kind: 'road', profile: 'routed-bike' },
  walk: { label: 'A pé', emoji: '🚶', color: '#7b61ff', kind: 'road', profile: 'routed-foot' },
  train: { label: 'Trem', emoji: '🚆', color: '#1f5eff', kind: 'straight' },
  ferry: { label: 'Barco', emoji: '⛴️', color: '#0fa3b1', kind: 'straight' },
  plane: { label: 'Avião', emoji: '✈️', color: '#d81b60', kind: 'arc' },
};
export const MODE_IDS = Object.keys(MODES) as ModeId[];

const OFM = 'https://tiles.openfreemap.org';
export const GLYPHS = `${OFM}/fonts/{fontstack}/{range}.pbf`;

/** Estilos de mapa. Strings são URLs de estilo; o satélite é um estilo raster montado aqui. */
export const STYLES: Record<StyleId, { label: string; style: unknown; attribution: string }> = {
  colorido: { label: 'Colorido', style: `${OFM}/styles/liberty`, attribution: '© OpenStreetMap · OpenFreeMap · OpenMapTiles' },
  claro: { label: 'Claro', style: `${OFM}/styles/positron`, attribution: '© OpenStreetMap · OpenFreeMap · OpenMapTiles' },
  vivo: { label: 'Vivo', style: `${OFM}/styles/bright`, attribution: '© OpenStreetMap · OpenFreeMap · OpenMapTiles' },
  escuro: { label: 'Escuro', style: `${OFM}/styles/dark`, attribution: '© OpenStreetMap · OpenFreeMap · OpenMapTiles' },
  // Esri World Imagery: gratuito com atribuição — revisar os termos antes de uso comercial.
  satelite: {
    label: 'Satélite',
    attribution: 'Imagens © Esri, Maxar, Earthstar Geographics · dados © OpenStreetMap',
    style: {
      version: 8,
      glyphs: GLYPHS,
      sources: {
        sat: {
          type: 'raster',
          tileSize: 256,
          maxzoom: 19,
          tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
        },
      },
      layers: [{ id: 'sat', type: 'raster', source: 'sat' }],
    },
  },
};

export const ASPECTS: Record<AspectId, { label: string; ratio: number | null }> = {
  '16:9': { label: '16:9 paisagem', ratio: 16 / 9 },
  '9:16': { label: '9:16 stories', ratio: 9 / 16 },
  '1:1': { label: '1:1 quadrado', ratio: 1 },
  livre: { label: 'Tela cheia', ratio: null },
};

export const DEFAULT_SETTINGS: VideoSettings = {
  duration: 20,
  style: 'colorido',
  aspect: '16:9',
  quality: '1080',
  tilt: true,
  overlays: true,
  suggestions: true,
  videoMode: 'route',
};

/** Cores das rotas (várias rotas na mesma viagem). */
export const ROUTE_COLORS = ['#1f5eff', '#e4572e', '#1f9d55', '#8e44ad', '#f3a712', '#0fa3b1', '#d81b60'];

/** Avatares prontos para escolher (ou o usuário envia uma foto). */
export const AVATAR_EMOJIS = ['👩', '👨', '🧑', '👧', '👦', '👵', '👴', '🧔', '👱‍♀️', '👩🏽', '🧕', '🐶', '🐱', '🦊'];
export const AVATAR_COLORS = ['#e4572e', '#1f5eff', '#1f9d55', '#d81b60', '#f3a712', '#7b61ff', '#0fa3b1', '#1f1d1a'];
export const MAX_TRAVELERS = 6;
export const MAX_VEHICLES_PER_LEG = 4;

export function defaultMode(a: Place, b: Place): ModeId {
  const d = hav([a.lng, a.lat], [b.lng, b.lat]);
  return d > 700_000 ? 'plane' : d < 3_000 ? 'walk' : 'car';
}

export const EXAMPLE_TRIP: Omit<Trip, 'stops'> & { stops: Omit<Trip['stops'][number], 'id'>[] } = {
  title: 'Do Brasil a Portugal',
  stops: [
    { name: 'Avenida Paulista', sub: 'São Paulo, Brasil', lng: -46.6559, lat: -23.5614, date: '2026-03-02', note: 'Partida de São Paulo, mochila pronta.' },
    { name: 'Rio de Janeiro', sub: 'RJ, Brasil', lng: -43.1729, lat: -22.9068, date: '2026-03-04', note: 'Dois dias de praia antes do voo.' },
    { name: 'Lisboa', sub: 'Portugal', lng: -9.1393, lat: 38.7223, date: '2026-03-06', note: 'Pastel de nata e elétrico 28.' },
    { name: 'Sintra', sub: 'Lisboa, Portugal', lng: -9.3817, lat: 38.8029, date: '2026-03-09', note: 'Bate-volta de trem até os palácios.' },
  ],
  modes: ['car', 'plane', 'train'],
  travelers: [
    { id: 'ana', name: 'Ana', emoji: '👩', color: '#e4572e' },
    { id: 'beto', name: 'Beto', emoji: '🧔', color: '#1f5eff' },
  ],
  // São Paulo → Rio: Ana de carro, Beto de moto
  convoy: [[{ id: 'moto-beto', mode: 'moto', riders: ['beto'] }], [], []],
};

/** Duração do trajeto: de 6 s a 10 min. */
export const MIN_DURATION = 6;
export const MAX_DURATION = 600;
/** Valores do controle deslizante: passos finos no começo, maiores nos vídeos longos. */
export const DURATION_STEPS: number[] = [
  ...Array.from({ length: 28 }, (_, i) => 6 + i * 2), // 6..60 s, de 2 em 2
  75, 90, 105, 120, 150, 180, 210, 240, 270, 300, 360, 420, 480, 540, 600,
];
/** Índice do passo mais próximo de uma duração qualquer. */
export const durationStep = (sec: number) =>
  DURATION_STEPS.reduce((best, v, i) => (Math.abs(v - sec) < Math.abs(DURATION_STEPS[best] - sec) ? i : best), 0);
export const clampDuration = (sec: number) => Math.min(MAX_DURATION, Math.max(MIN_DURATION, Math.round(sec)));
