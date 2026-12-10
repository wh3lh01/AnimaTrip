-- Rota Animada: endurecimento de segurança
-- 1) viagens públicas só podem ser abertas pelo id (antes, um SELECT sem filtro listava
--    todas as viagens públicas de todo mundo, com o user_id de cada dono);
-- 2) limites de tamanho e de quantidade por usuário;
-- 3) search_path fixo nas funções.

-- 1. leitura direta: só o dono
drop policy if exists "trips_select" on public.trips;
create policy "trips_select" on public.trips
  for select to authenticated using (auth.uid() = user_id);

-- viagem pública: só pelo id exato, e sem expor user_id
create or replace function public.get_public_trip(trip_id uuid)
returns table (title text, data jsonb, settings jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  select t.title, t.data, t.settings
  from public.trips t
  where t.id = trip_id and t.is_public
$$;
revoke all on function public.get_public_trip(uuid) from public;
grant execute on function public.get_public_trip(uuid) to anon, authenticated;

-- 2. tamanhos (jsonb comprimido) e quantidade de viagens por usuário
alter table public.trips drop constraint if exists trips_data_size;
alter table public.trips add constraint trips_data_size check (pg_column_size(data) <= 1048576);
alter table public.trips drop constraint if exists trips_settings_size;
alter table public.trips add constraint trips_settings_size check (pg_column_size(settings) <= 8192);

create or replace function public.trips_limit_per_user() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.trips where user_id = new.user_id) >= 200 then
    raise exception 'limite de 200 viagens por conta';
  end if;
  return new;
end $$;
revoke all on function public.trips_limit_per_user() from public;

drop trigger if exists trips_limit on public.trips;
create trigger trips_limit before insert on public.trips
  for each row execute function public.trips_limit_per_user();

-- o dono não pode trocar o id nem a data de criação
create or replace function public.touch_updated_at() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.id = old.id;
  new.user_id = old.user_id;
  new.created_at = old.created_at;
  new.updated_at = now();
  return new;
end $$;

-- 3. fotos: só .jpg dentro da própria pasta (o app sempre envia JPEG)
drop policy if exists "photos_insert_own" on storage.objects;
create policy "photos_insert_own" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'photos'
    and (storage.foldername(name))[1] = auth.uid()::text
    and storage.extension(name) = 'jpg'
  );
update storage.buckets set allowed_mime_types = array['image/jpeg'], file_size_limit = 3145728 where id = 'photos';
