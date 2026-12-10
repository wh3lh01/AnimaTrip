import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/**
 * Cliente Supabase, ou null quando o projeto roda sem nuvem
 * (sem .env). Toda a app funciona offline/local nesse caso.
 */
export const supabase: SupabaseClient | null = url && key ? createClient(url, key) : null;

export const PHOTO_BUCKET = 'photos';
