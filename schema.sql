-- Bunker: esquema, RLS e Storage (Supabase / PostgreSQL 15+).
-- Execute inteiro no SQL Editor. Nunca use a service_role no frontend.

-- ============ Tabelas ============
create table if not exists public.bunker_profiles (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date timestamptz,
  payload jsonb not null,
  constraint profile_id_is_user check (id = user_id::text),
  constraint profile_tag_format check (payload ->> 'tag' ~ '^[a-z0-9]{1,12}#[0-9]{4}$'),
  constraint profile_size check (octet_length(payload::text) <= 32768),
  constraint profile_no_secrets check (not (payload ?| array['email', 'password', 'access_token', 'refresh_token', 'token', 'secret']))
);
create unique index if not exists bunker_profiles_tag_key on public.bunker_profiles ((payload ->> 'tag'));

create table if not exists public.bunker_workouts (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date timestamptz not null,
  payload jsonb not null,
  constraint workout_shape check (jsonb_typeof(payload -> 'exercises') = 'array'),
  constraint workout_size check (octet_length(payload::text) <= 65536),
  constraint workout_no_secrets check (not (payload ?| array['email', 'password', 'access_token', 'refresh_token', 'token', 'secret'])),
  -- limites fisiológicos: carga 0 a 1000 kg, repetições 1 a 100
  constraint workout_sets_in_bounds check (not jsonb_path_exists(payload, '$.exercises[*].sets[*] ? (@.kg < 0 || @.kg > 1000 || @.reps < 1 || @.reps > 100)'))
);
create index if not exists bunker_workouts_user_date on public.bunker_workouts (user_id, date desc);

create table if not exists public.bunker_rounds (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date timestamptz not null,
  payload jsonb not null,
  constraint rounds_size check (octet_length(payload::text) <= 8192)
);

create table if not exists public.friendships (
  requester uuid not null default auth.uid() references auth.users (id) on delete cascade,
  addressee uuid not null references auth.users (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  primary key (requester, addressee),
  check (requester <> addressee)
);
create unique index if not exists friendships_pair on public.friendships (least(requester, addressee), greatest(requester, addressee));

-- A tag só pode mudar enquanto o perfil não estiver travado (primeiro salvamento no app).
create or replace function public.bunker_guard_profile() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.user_id <> old.user_id then raise exception 'user_id é imutável'; end if;
  if (old.payload ->> 'tag') is distinct from (new.payload ->> 'tag')
     and coalesce((old.payload ->> 'tag_locked')::boolean, false) then
    raise exception 'tag é imutável';
  end if;
  return new;
end $$;
drop trigger if exists bunker_guard_profile on public.bunker_profiles;
create trigger bunker_guard_profile before update on public.bunker_profiles
  for each row execute function public.bunker_guard_profile();

-- Amizade aceita entre o usuário logado e outro. SECURITY DEFINER evita recursão de RLS.
create or replace function public.bunker_is_friend(other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.friendships f
    where f.status = 'accepted'
      and ((f.requester = auth.uid() and f.addressee = other) or (f.addressee = auth.uid() and f.requester = other)));
$$;
revoke all on function public.bunker_is_friend(uuid) from public, anon;
grant execute on function public.bunker_is_friend(uuid) to authenticated;

-- ============ RLS ============
alter table public.bunker_profiles enable row level security;
alter table public.bunker_workouts enable row level security;
alter table public.bunker_rounds enable row level security;
alter table public.friendships enable row level security;

revoke all on public.bunker_profiles, public.bunker_workouts, public.bunker_rounds, public.friendships from anon;
grant select, insert, update, delete on public.bunker_profiles, public.bunker_workouts, public.bunker_rounds, public.friendships to authenticated;

-- Perfis: leitura para usuários logados (necessária para buscar por tag). O payload nunca contém e-mail
-- (constraint profile_no_secrets) e auth.users não é exposto pela API.
create policy profiles_read on public.bunker_profiles for select to authenticated using (true);
create policy profiles_insert on public.bunker_profiles for insert to authenticated with check (auth.uid() = user_id);
create policy profiles_update on public.bunker_profiles for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy profiles_delete on public.bunker_profiles for delete to authenticated using (auth.uid() = user_id);

-- Treinos: o dono faz tudo; amigos aceitos só leem (feed e ranking).
create policy workouts_own on public.bunker_workouts for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy workouts_friends_read on public.bunker_workouts for select to authenticated using (public.bunker_is_friend(user_id));

-- Rounds: o dono faz tudo; amigos aceitos só leem (minutos de cardio na comparação direta).
create policy rounds_own on public.bunker_rounds for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy rounds_friends_read on public.bunker_rounds for select to authenticated using (public.bunker_is_friend(user_id));

-- Amizades: cada lado vê as suas; só o solicitante cria (sempre pendente); só o destinatário aceita.
create policy friendships_read on public.friendships for select to authenticated using (auth.uid() in (requester, addressee));
create policy friendships_send on public.friendships for insert to authenticated with check (auth.uid() = requester and status = 'pending');
create policy friendships_accept on public.friendships for update to authenticated using (auth.uid() = addressee) with check (auth.uid() = addressee and status = 'accepted');
create policy friendships_delete on public.friendships for delete to authenticated using (auth.uid() in (requester, addressee));

-- ============ Storage: avatares ============
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 102400, array['image/webp', 'image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = 102400, allowed_mime_types = array['image/webp', 'image/jpeg'];

create policy avatars_read on storage.objects for select to authenticated using (
  bucket_id = 'avatars'
  and ((storage.foldername(name))[1] = auth.uid()::text
       or ((storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$' and public.bunker_is_friend(((storage.foldername(name))[1])::uuid))));
create policy avatars_insert on storage.objects for insert to authenticated with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text and name = auth.uid()::text || '/avatar.webp');
create policy avatars_update on storage.objects for update to authenticated using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text) with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy avatars_delete on storage.objects for delete to authenticated using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
