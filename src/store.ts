import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { Attraction, ConvoyVehicle, Leg, ModeId, Place, Stop, Traveler, Trip, VideoSettings } from './types';
import { AVATAR_COLORS, AVATAR_EMOJIS, DEFAULT_SETTINGS, MAX_TRAVELERS, ROUTE_COLORS, MAX_VEHICLES_PER_LEG, defaultMode } from './lib/config';
import { normConvoy } from './lib/crew';
import { applyLang, detectLang, t, type Lang } from './i18n';
import { shiftAfter } from './lib/dates';
import { isUuid, sanitizeSettings, sanitizeTrip } from './lib/sanitize';

const initialLang = detectLang();
applyLang(initialLang);

export const newId = () => crypto.randomUUID();

const emptyTrip = (): Trip => ({ title: t('Minha viagem'), stops: [], modes: [] });

export interface AppState {
  trip: Trip;
  settings: VideoSettings;
  /** id da viagem na nuvem (Supabase), quando salva */
  cloudId: string | null;
  /** idioma da interface e do vídeo */
  lang: Lang;
  setLang: (l: Lang) => void;

  // estado efêmero (não persistido)
  /** trecho do veículo principal de cada perna (= fleet[i][0]) */
  legs: Leg[];
  /** fleet[i][k] = trecho do veículo k na perna i (0 = principal) */
  fleet: Leg[][];
  /** passeios sugeridos por chave de parada (attrKey) */
  attractions: Record<string, Attraction[]>;
  routing: boolean;
  status: string;
  busy: false | 'playing' | 'recording';
  openStopId: string | null;
  /** parada cujo nome está sendo editado (abre o campo já focado) */
  renameStopId: string | null;
  /** viajante aberto para edição no painel Viajantes */
  editTravelerId: string | null;
  editTraveler: (id: string | null) => void;
  /** incrementa quando a câmera deve enquadrar a viagem inteira */
  fitToken: number;
  /** leva o mapa até um ponto (sem mudar o zoom), quando ele está fora da tela */
  focus: { lng: number; lat: number; n: number } | null;

  setTitle: (title: string) => void;
  /** rename: abre a parada nova já com o campo de nome em edição (pontos do mapa) */
  addStop: (place: Place, opts?: { rename?: boolean }) => void;
  startRename: (id: string) => void;
  endRename: () => void;
  removeStop: (i: number) => void;
  moveStop: (i: number, dir: -1 | 1) => void;
  setMode: (i: number, mode: ModeId) => void;
  updateStop: (i: number, patch: Partial<Omit<Stop, 'id'>>) => void;
  toggleStop: (id: string) => void;
  setSettings: (patch: Partial<VideoSettings>) => void;
  replaceTrip: (trip: Trip, opts?: { cloudId?: string | null; settings?: Partial<VideoSettings> }) => void;
  clearTrip: () => void;
  addTraveler: () => void;
  updateTraveler: (id: string, patch: Partial<Omit<Traveler, 'id'>>) => void;
  removeTraveler: (id: string) => void;
  addVehicle: (leg: number) => void;
  setVehicleMode: (leg: number, vehicleId: string, mode: ModeId) => void;
  removeVehicle: (leg: number, vehicleId: string) => void;
  /** põe o viajante no veículo extra (ou devolve ao principal se já estiver nele) */
  toggleRider: (leg: number, vehicleId: string, travelerId: string) => void;
  /** várias rotas: as outras ficam aqui (a aberta é `trip`; a posição dela em routes pode estar desatualizada) */
  routes: Trip[];
  routeIdx: number;
  /** trechos já calculados das outras rotas, por id da rota */
  otherFleets: Record<string, Leg[][]>;
  setOtherFleets: (f: Record<string, Leg[][]>) => void;
  addRoute: () => void;
  switchRoute: (i: number) => void;
  removeRoute: (i: number) => void;
  /** cor/vínculo da rota aberta */
  setRouteProps: (patch: Partial<Pick<Trip, 'color' | 'linked' | 'collapsed'>>) => void;
  /** última data escolhida em qualquer parada (base do calendário das próximas) */
  lastDate: string | null;
  /** move em `delta` dias as datas das paradas depois de i */
  shiftDatesAfter: (i: number, delta: number) => void;
  /** põe/tira um passeio da parada i */
  toggleTour: (i: number, tour: Attraction) => void;
  /** move o passeio k da parada i uma posição (-1 sobe, +1 desce) */
  moveTour: (i: number, k: number, dir: -1 | 1) => void;
  /** mostra/oculta a parada i no mapa, na rota e no vídeo */
  toggleHidden: (i: number) => void;
  /** marca/desmarca se o viajante aparece na parada i */
  toggleAtStop: (stop: number, travelerId: string) => void;
  setFleet: (fleet: Leg[][]) => void;
  setAttractions: (key: string, items: Attraction[]) => void;
  setRouting: (routing: boolean) => void;
  setStatus: (status: string) => void;
  setBusy: (busy: AppState['busy']) => void;
  setCloudId: (id: string | null) => void;
}

export const useApp = create<AppState>()(
  persist(
    (set) => ({
      trip: emptyTrip(),
      settings: DEFAULT_SETTINGS,
      cloudId: null,
      lang: initialLang,
      setLang: (lang) => {
        applyLang(lang);
        // passeios vêm no idioma escolhido: busca de novo
        set({ lang, attractions: {}, status: '' });
      },
      legs: [],
      fleet: [],
      attractions: {},
      routing: false,
      status: '',
      busy: false,
      openStopId: null,
      renameStopId: null,
      editTravelerId: null,
      routes: [],
      routeIdx: 0,
      otherFleets: {},
      setOtherFleets: (otherFleets) => set({ otherFleets }),
      addRoute: () =>
        set((s) => {
          const all = allRoutes(s).map(withRouteId);
          const used = new Set(all.map((r, i) => routeColor(r, i)));
          const color = ROUTE_COLORS.find((c) => !used.has(c)) ?? ROUTE_COLORS[all.length % ROUTE_COLORS.length];
          const trip: Trip = {
            ...emptyTrip(),
            title: t('Rota {n}', { n: all.length + 1 }),
            travelers: s.trip.travelers,
            id: newId(),
            color,
            linked: true,
          };
          // a primeira rota ganha cor e vínculo explícitos quando nasce a segunda
          all[s.routeIdx] = { ...all[s.routeIdx], color: routeColor(all[s.routeIdx], s.routeIdx), linked: all[s.routeIdx].linked ?? true };
          return { routes: [...all, trip], routeIdx: all.length, trip, legs: [], fleet: [], openStopId: null, cloudId: null };
        }),
      switchRoute: (i) =>
        set((s) => {
          const all = allRoutes(s);
          if (i === s.routeIdx || !all[i]) return {};
          return {
            routes: all,
            routeIdx: i,
            trip: { ...all[i], travelers: s.trip.travelers },
            legs: [],
            fleet: [],
            openStopId: null,
            cloudId: null,
            fitToken: s.fitToken + 1,
          };
        }),
      removeRoute: (i) =>
        set((s) => {
          const all = allRoutes(s);
          if (all.length < 2) return {};
          const routes = all.filter((_, k) => k !== i);
          const routeIdx = Math.min(i === s.routeIdx ? Math.max(0, i - 1) : s.routeIdx - (i < s.routeIdx ? 1 : 0), routes.length - 1);
          const changed = i === s.routeIdx;
          return {
            routes: routes.length > 1 ? routes : [],
            routeIdx: routes.length > 1 ? routeIdx : 0,
            trip: { ...routes[routeIdx], travelers: s.trip.travelers },
            ...(changed && { legs: [], fleet: [], openStopId: null, fitToken: s.fitToken + 1 }),
          };
        }),
      setRouteProps: (patch) => set((s) => ({ trip: { ...s.trip, ...patch } })),
      editTraveler: (editTravelerId) => set({ editTravelerId }),
      fitToken: 0,
      focus: null,

      setTitle: (title) => set((s) => ({ trip: { ...s.trip, title } })),

      addStop: (place, opts) =>
        set((s) => {
          const stop: Stop = { id: newId(), ...place };
          const prev = s.trip.stops[s.trip.stops.length - 1];
          return {
            trip: {
              ...s.trip,
              stops: [...s.trip.stops, stop],
              modes: prev ? [...s.trip.modes, defaultMode(prev, stop)] : s.trip.modes,
              convoy: prev ? [...normConvoy(s.trip), []] : normConvoy(s.trip),
            },
            // não reenquadra a viagem toda: só leva o mapa até a parada nova se estiver fora da tela
            ...(prev ? { focus: { lng: stop.lng, lat: stop.lat, n: (s.focus?.n ?? 0) + 1 } } : { fitToken: s.fitToken + 1 }),
            ...(opts?.rename && { openStopId: stop.id, renameStopId: stop.id }),
          };
        }),

      startRename: (id) => set({ openStopId: id, renameStopId: id }),
      endRename: () => set({ renameStopId: null }),

      removeStop: (i) =>
        set((s) => {
          const stops = s.trip.stops.filter((_, k) => k !== i);
          const modes = [...s.trip.modes];
          const convoy = normConvoy(s.trip);
          if (modes.length) {
            const j = Math.min(i, modes.length - 1);
            modes.splice(j, 1);
            convoy.splice(j, 1);
          }
          return { trip: { ...s.trip, stops, modes, convoy }, openStopId: null };
        }),

      moveStop: (i, dir) =>
        set((s) => {
          const j = i + dir;
          if (j < 0 || j >= s.trip.stops.length) return {};
          const stops = [...s.trip.stops];
          [stops[i], stops[j]] = [stops[j], stops[i]];
          return { trip: { ...s.trip, stops } };
        }),

      setMode: (i, mode) =>
        set((s) => {
          const modes = [...s.trip.modes];
          modes[i] = mode;
          return { trip: { ...s.trip, modes } };
        }),

      // Edições de diário (data/nota/foto) não mudam `stops` de identidade das coordenadas,
      // mas criam um novo array — o roteamento usa uma chave só de coordenadas.
      updateStop: (i, patch) =>
        set((s) => ({
          trip: { ...s.trip, stops: s.trip.stops.map((st, k) => (k === i ? { ...st, ...patch } : st)) },
          ...(patch.date && { lastDate: patch.date }),
        })),

      toggleStop: (id) => set((s) => ({ openStopId: s.openStopId === id ? null : id })),

      setSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),

      replaceTrip: (trip, opts) =>
        set((s) => ({
          // a rota aberta troca de conteúdo, mas mantém sua identidade (cor, vínculo)
          trip: { ...trip, id: s.trip.id, color: s.trip.color, linked: s.trip.linked },
          cloudId: opts?.cloudId ?? null,
          settings: { ...s.settings, ...opts?.settings },
          openStopId: null,
          fitToken: s.fitToken + 1,
        })),

      // mantém título e viajantes (os avatares costumam se repetir entre viagens)
      clearTrip: () =>
        set((s) => ({
          trip: { ...emptyTrip(), title: s.trip.title, travelers: s.trip.travelers, id: s.trip.id, color: s.trip.color, linked: s.trip.linked },
          cloudId: null,
          legs: [],
          fleet: [],
          openStopId: null,
        })),

      addTraveler: () =>
        set((s) => {
          const list = s.trip.travelers ?? [];
          if (list.length >= MAX_TRAVELERS) return {};
          const n = list.length;
          const t: Traveler = {
            id: newId(),
            name: `Viajante ${n + 1}`,
            emoji: AVATAR_EMOJIS[n % AVATAR_EMOJIS.length],
            color: AVATAR_COLORS[n % AVATAR_COLORS.length],
          };
          return { trip: { ...s.trip, travelers: [...list, t] } };
        }),

      updateTraveler: (id, patch) =>
        set((s) => ({
          trip: { ...s.trip, travelers: (s.trip.travelers ?? []).map((t) => (t.id === id ? { ...t, ...patch } : t)) },
        })),

      removeTraveler: (id) =>
        set((s) => ({
          trip: {
            ...s.trip,
            travelers: (s.trip.travelers ?? []).filter((t) => t.id !== id),
            convoy: normConvoy(s.trip).map((c) => c.map((v) => ({ ...v, riders: v.riders.filter((r) => r !== id) }))),
            stops: s.trip.stops.map((st) => (st.away?.includes(id) ? { ...st, away: st.away.filter((a) => a !== id) } : st)),
          },
        })),

      addVehicle: (leg) =>
        set((s) => {
          const convoy = normConvoy(s.trip);
          if (convoy[leg].length + 1 >= MAX_VEHICLES_PER_LEG) return {};
          const lead = s.trip.modes[leg];
          const v: ConvoyVehicle = { id: newId(), mode: lead === 'car' ? 'moto' : 'car', riders: [] };
          convoy[leg] = [...convoy[leg], v];
          return { trip: { ...s.trip, convoy } };
        }),

      setVehicleMode: (leg, vehicleId, mode) =>
        set((s) => {
          const convoy = normConvoy(s.trip);
          convoy[leg] = convoy[leg].map((v) => (v.id === vehicleId ? { ...v, mode } : v));
          return { trip: { ...s.trip, convoy } };
        }),

      removeVehicle: (leg, vehicleId) =>
        set((s) => {
          const convoy = normConvoy(s.trip);
          convoy[leg] = convoy[leg].filter((v) => v.id !== vehicleId);
          return { trip: { ...s.trip, convoy } };
        }),

      toggleRider: (leg, vehicleId, travelerId) =>
        set((s) => {
          const convoy = normConvoy(s.trip);
          const inIt = convoy[leg].find((v) => v.id === vehicleId)?.riders.includes(travelerId);
          convoy[leg] = convoy[leg].map((v) => {
            const riders = v.riders.filter((r) => r !== travelerId);
            return v.id === vehicleId && !inIt ? { ...v, riders: [...riders, travelerId] } : { ...v, riders };
          });
          return { trip: { ...s.trip, convoy } };
        }),

      lastDate: null,
      shiftDatesAfter: (i, delta) => set((s) => ({ trip: { ...s.trip, stops: shiftAfter(s.trip.stops, i, delta) } })),

      toggleTour: (i, tour) =>
        set((s) => ({
          trip: {
            ...s.trip,
            stops: s.trip.stops.map((st, k) => {
              if (k !== i) return st;
              const has = st.tours?.some((x) => x.id === tour.id);
              const tours = has ? st.tours!.filter((x) => x.id !== tour.id) : [...(st.tours ?? []), tour];
              return { ...st, tours: tours.length ? tours : undefined };
            }),
          },
        })),
      moveTour: (i, k, dir) =>
        set((s) => ({
          trip: {
            ...s.trip,
            stops: s.trip.stops.map((st, n) => {
              const list = st.tours ? [...st.tours] : [];
              const j = k + dir;
              if (n !== i || j < 0 || j >= list.length) return st;
              [list[k], list[j]] = [list[j], list[k]];
              return { ...st, tours: list };
            }),
          },
        })),

      toggleHidden: (i) =>
        set((s) => ({
          trip: {
            ...s.trip,
            stops: s.trip.stops.map((st, k) => (k === i ? { ...st, hidden: st.hidden ? undefined : true } : st)),
          },
        })),

      toggleAtStop: (stop, travelerId) =>
        set((s) => ({
          trip: {
            ...s.trip,
            stops: s.trip.stops.map((st, i) => {
              if (i !== stop) return st;
              const away = st.away?.includes(travelerId)
                ? st.away.filter((a) => a !== travelerId)
                : [...(st.away ?? []), travelerId];
              return { ...st, away: away.length ? away : undefined };
            }),
          },
        })),

      setFleet: (fleet) => set({ fleet, legs: fleet.map((f) => f[0]) }),
      setAttractions: (key, items) => set((s) => ({ attractions: { ...s.attractions, [key]: items } })),
      setRouting: (routing) => set({ routing }),
      setStatus: (status) => set({ status }),
      setBusy: (busy) => set({ busy }),
      setCloudId: (cloudId) => set({ cloudId }),
    }),
    {
      name: 'rota-animada:v2',
      partialize: (s) => ({ trip: s.trip, settings: s.settings, cloudId: s.cloudId, lang: s.lang, routes: s.routes, routeIdx: s.routeIdx, lastDate: s.lastDate }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<AppState>;
        applyLang(p.lang === 'en' || p.lang === 'pt' ? p.lang : current.lang);
        // o que está no navegador também é validado (pode ter sido alterado por fora)
        const routes = Array.isArray(p.routes) ? p.routes.slice(0, 20).map((r) => sanitizeTrip(r, newId)) : [];
        const routeIdx = typeof p.routeIdx === 'number' && p.routeIdx >= 0 && p.routeIdx < routes.length ? p.routeIdx : 0;
        return {
          ...current,
          ...(p.trip && { trip: sanitizeTrip(p.trip, newId, current.trip.title) }),
          routes,
          routeIdx: routes.length ? routeIdx : 0,
          cloudId: isUuid(p.cloudId) ? p.cloudId : null,
          lang: p.lang === 'en' ? 'en' : 'pt',
          lastDate: typeof p.lastDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.lastDate) ? p.lastDate : null,
          settings: { ...DEFAULT_SETTINGS, ...sanitizeSettings(p.settings) },
        };
      },
      // localStorage tem ~5 MB; fotos grandes podem estourar — avisa em vez de quebrar.
      storage: createJSONStorage(() => ({
        getItem: (k) => localStorage.getItem(k),
        removeItem: (k) => localStorage.removeItem(k),
        setItem: (k, v) => {
          try {
            localStorage.setItem(k, v);
          } catch {
            queueMicrotask(() =>
              useApp.getState().setStatus(t('Armazenamento do navegador cheio — remova fotos ou salve na nuvem.')),
            );
          }
        },
      })),
    },
  ),
);

/** Chave que muda só quando o roteamento precisa ser refeito. */
export const routeKey = (trip: Trip) =>
  trip.stops.map((s) => `${s.lng.toFixed(5)},${s.lat.toFixed(5)}`).join(';') +
  '|' +
  trip.modes.join(',') +
  '|' +
  (trip.convoy ?? []).map((c) => c.map((v) => v.mode).join('+')).join(',');

/** Chave das sugestões de passeio (região ~1 km). */
export const attrKey = (p: { lng: number; lat: number }) => `${p.lat.toFixed(2)},${p.lng.toFixed(2)}`;

export const getApp = useApp.getState;

/** Todas as rotas, com a aberta atualizada e os viajantes (compartilhados) em todas. */
export function allRoutes(s: Pick<AppState, 'trip' | 'routes' | 'routeIdx'>): Trip[] {
  if (!s.routes.length) return [s.trip];
  return s.routes.map((r, i) => (i === s.routeIdx ? s.trip : { ...r, travelers: s.trip.travelers }));
}
const withRouteId = (r: Trip): Trip => (r.id ? r : { ...r, id: newId() });
/** Cor da rota (a primeira, sem cor definida, usa a primeira da paleta). */
export const routeColor = (r: Trip, i: number) => r.color ?? ROUTE_COLORS[i % ROUTE_COLORS.length];
