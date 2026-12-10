-- Rota Animada: viagens e fotos
-- Rode no SQL Editor do Supabase (ou `supabase db push` com a CLI).

create table if not exists public.trips (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title       text not null default 'Minha viagem' check (char_length(title) <= 120),
  data        jsonb not null,            -- { stops: Stop[], modes: ModeId[] }
  settings    jsonb not null default '{}'::jsonb,
  is_public   boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists trips_user_updated_idx on public.trips (user_id, updated_at desc);

create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists trips_touch on public.trips;
create trigger trips_touch before update on public.trips
  for each row execute function public.touch_updated_at();

alter table public.trips enable row level security;

-- leitura: dono, ou qualquer pessoa se a viagem for pública
create policy "trips_select" on public.trips
  for select using (auth.uid() = user_id or is_public);
create policy "trips_insert" on public.trips
  for insert to authenticated with check (auth.uid() = user_id);
create policy "trips_update" on public.trips
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "trips_delete" on public.trips
  for delete to authenticated using (auth.uid() = user_id);

-- Fotos: bucket público para leitura (as URLs entram no vídeo e no link público);
-- cada usuário só grava/apaga dentro da própria pasta <user_id>/...
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "photos_insert_own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "photos_delete_own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
