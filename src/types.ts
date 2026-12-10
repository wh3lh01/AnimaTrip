export type LngLat2 = [number, number];

export type ModeId = 'car' | 'moto' | 'bus' | 'bike' | 'walk' | 'train' | 'ferry' | 'plane';
export type StyleId = 'colorido' | 'claro' | 'vivo' | 'escuro' | 'satelite';
export type AspectId = '16:9' | '9:16' | '1:1' | 'livre';
export type Quality = '720' | '1080';

export interface Place {
  name: string;
  sub?: string;
  lng: number;
  lat: number;
}

export interface Stop extends Place {
  id: string;
  /** ISO yyyy-mm-dd */
  date?: string;
  note?: string;
  /** data URL (local) ou URL pública (Supabase Storage) */
  photo?: string;
  /** viajantes que NÃO aparecem nesta parada (ids); vazio = todos aparecem */
  away?: string[];
  /** oculta: fica na lista, mas sai do mapa, da rota e do vídeo */
  hidden?: boolean;
  /** passeios escolhidos para esta parada (aparecem no vídeo na chegada) */
  tours?: Attraction[];
}

/** Avatar de quem viaja: emoji escolhido ou foto enviada. */
export interface Traveler {
  id: string;
  name: string;
  emoji?: string;
  /** data URL (local) ou URL pública (Supabase Storage) */
  photo?: string;
  color: string;
}

/** Veículo extra num trecho (comboio). Quem não está em nenhum extra vai no veículo principal. */
export interface ConvoyVehicle {
  id: string;
  mode: ModeId;
  riders: string[];
}

export interface Trip {
  title: string;
  stops: Stop[];
  /** modes[i] = veículo principal do trecho entre stops[i] e stops[i + 1] */
  modes: ModeId[];
  travelers?: Traveler[];
  /** convoy[i] = veículos extras do trecho i */
  convoy?: ConvoyVehicle[][];
  /** identidade da rota quando há várias */
  id?: string;
  /** cor da rota (destaque no mapa e no vídeo das rotas vinculadas) */
  color?: string;
  /** entra no vídeo das rotas vinculadas (padrão: sim) */
  linked?: boolean;
  /** lista de paradas recolhida no menu */
  collapsed?: boolean;
}

/** Passeio sugerido perto de uma parada (Wikidata/Wikipédia). */
export interface Attraction {
  id: string;
  name: string;
  desc?: string;
  img?: string;
  url?: string;
}

export interface VideoSettings {
  duration: number;
  style: StyleId;
  aspect: AspectId;
  quality: Quality;
  tilt: boolean;
  overlays: boolean;
  /** painel de passeios sugeridos na chegada */
  suggestions: boolean;
  /** 'route' = só a rota aberta; 'linked' = rotas vinculadas juntas, dia a dia */
  videoMode: 'route' | 'linked';
}

export interface Leg {
  coords: LngLat2[];
  /** distância acumulada em metros até cada vértice */
  cum: number[];
  length: number;
  mode: ModeId;
  /** true quando o roteador falhou e o trecho virou linha reta */
  approx: boolean;
}

/** Cartão da parada mostrado durante a animação. */
export interface StopCard {
  idx: number;
  alpha: number;
}
