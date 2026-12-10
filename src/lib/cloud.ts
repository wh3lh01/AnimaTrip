import type { Trip, VideoSettings } from '../types';
import { PHOTO_BUCKET, supabase } from './supabase';
import { dataUrlToBlob } from './photos';
import { t } from '../i18n';
import { siteUrl } from './platform';
import { isUuid, sanitizeSettings, sanitizeTrip } from './sanitize';

export interface TripRow {
  id: string;
  title: string;
  updated_at: string;
  is_public: boolean;
}

function client() {
  if (!supabase) throw new Error(t('Nuvem não configurada (veja o README).'));
  return supabase;
}

async function userId(): Promise<string> {
  const { data } = await client().auth.getUser();
  if (!data.user) throw new Error(t('Entre na sua conta para salvar na nuvem.'));
  return data.user.id;
}

/** Sobe fotos locais (data URL) de paradas e avatares para o Storage e troca pelo URL público. */
async function uploadPhotos(trip: Trip, uid: string): Promise<Trip> {
  const sb = client();
  const up = async <T extends { photo?: string }>(item: T): Promise<T> => {
    if (!item.photo?.startsWith('data:')) return item;
    const path = `${uid}/${crypto.randomUUID()}.jpg`;
    const { error } = await sb.storage.from(PHOTO_BUCKET).upload(path, await dataUrlToBlob(item.photo), {
      contentType: 'image/jpeg',
      cacheControl: '31536000',
    });
    if (error) throw error;
    return { ...item, photo: sb.storage.from(PHOTO_BUCKET).getPublicUrl(path).data.publicUrl };
  };
  const [stops, travelers] = await Promise.all([Promise.all(trip.stops.map(up)), Promise.all((trip.travelers ?? []).map(up))]);
  return { ...trip, stops, ...(trip.travelers && { travelers }) };
}

/** Cria ou atualiza a viagem. Devolve o id e a viagem com as fotos já na nuvem. */
export async function saveTrip(trip: Trip, settings: VideoSettings, id: string | null): Promise<{ id: string; trip: Trip }> {
  const uid = await userId();
  const uploaded = await uploadPhotos(trip, uid);
  const row = { title: uploaded.title, data: { stops: uploaded.stops, modes: uploaded.modes, travelers: uploaded.travelers, convoy: uploaded.convoy }, settings };
  const q = id
    ? client().from('trips').update(row).eq('id', id).select('id').single()
    : client().from('trips').insert({ ...row, user_id: uid }).select('id').single();
  const { data, error } = await q;
  if (error) throw error;
  return { id: data.id as string, trip: uploaded };
}

export async function listTrips(): Promise<TripRow[]> {
  const uid = await userId();
  const { data, error } = await client()
    .from('trips')
    .select('id,title,updated_at,is_public')
    .eq('user_id', uid)
    .order('updated_at', { ascending: false })
    .limit(50);
  if (error) throw error;
  return data as TripRow[];
}

export async function loadTrip(id: string): Promise<{ trip: Trip; settings: Partial<VideoSettings>; mine: boolean }> {
  if (!isUuid(id)) throw new Error('id inválido');
  const sb = client();
  const { data: auth } = await sb.auth.getUser();
  // minha: leitura direta (RLS só deixa o dono); de outra pessoa: só se pública, pela função
  let data: { title: string; data: unknown; settings: unknown; user_id?: string } | null = null;
  if (auth.user) {
    const own = await sb.from('trips').select('title,data,settings,user_id').eq('id', id).maybeSingle();
    if (own.error) throw own.error;
    data = own.data;
  }
  if (!data) {
    const pub = await sb.rpc('get_public_trip', { trip_id: id }).maybeSingle();
    if (pub.error) throw pub.error;
    data = pub.data as typeof data;
  }
  if (!data) throw new Error('viagem não encontrada');
  // viagem pública pode ser de outra pessoa: valida tudo antes de usar
  const d = (data.data ?? {}) as Record<string, unknown>;
  const owner = data.user_id;
  return {
    trip: sanitizeTrip({ title: data.title, stops: d.stops, modes: d.modes, travelers: d.travelers, convoy: d.convoy }, () => crypto.randomUUID(), t('Minha viagem')),
    settings: sanitizeSettings(data.settings),
    mine: !!owner && auth.user?.id === owner,
  };
}

export async function deleteTrip(id: string) {
  const { error } = await client().from('trips').delete().eq('id', id);
  if (error) throw error;
}

/** Torna a viagem pública e devolve o link de visualização (com fotos). */
export async function publishTrip(id: string): Promise<string> {
  const { error } = await client().from('trips').update({ is_public: true }).eq('id', id);
  if (error) throw error;
  return `${siteUrl()}?viagem=${id}`;
}
