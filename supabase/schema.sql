-- Jeux de société : comptes et parties enregistrées.
-- À exécuter une fois dans Supabase : SQL Editor > New query > coller > Run.

-- Profils : un pseudo par compte, visible des autres joueurs connectés
-- (utile pour le jeu à distance).
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  pseudo text not null check (char_length(pseudo) between 2 and 24),
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

drop policy if exists "profils lisibles par les joueurs connectés" on public.profiles;
create policy "profils lisibles par les joueurs connectés" on public.profiles
  for select to authenticated using (true);
drop policy if exists "chacun modifie son profil" on public.profiles;
create policy "chacun modifie son profil" on public.profiles
  for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

-- Création automatique du profil à l'inscription (pseudo choisi, sinon début de l'e-mail).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare p text;
begin
  p := left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'pseudo'), ''), split_part(new.email, '@', 1)), 24);
  if char_length(p) < 2 then p := 'Joueur'; end if;
  insert into public.profiles (id, pseudo) values (new.id, p);
  return new;
end;
$$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Parties enregistrées : une par jeu et par compte, visible seulement par son propriétaire.
create table if not exists public.saved_games (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  game text not null check (char_length(game) <= 40),
  data jsonb not null,
  summary text check (char_length(summary) <= 200),
  updated_at timestamptz not null default now(),
  primary key (user_id, game)
);
alter table public.saved_games enable row level security;

drop policy if exists "voir ses parties" on public.saved_games;
create policy "voir ses parties" on public.saved_games
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "ajouter ses parties" on public.saved_games;
create policy "ajouter ses parties" on public.saved_games
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "modifier ses parties" on public.saved_games;
create policy "modifier ses parties" on public.saved_games
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "supprimer ses parties" on public.saved_games;
create policy "supprimer ses parties" on public.saved_games
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Accès par l'API : le projet n'ouvre pas les nouvelles tables automatiquement.
-- Les règles RLS ci-dessus limitent ensuite chaque joueur à ses propres lignes.
grant usage on schema public to anon, authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.saved_games to authenticated;

-- Bilan contre l'IA, suivi d'un appareil à l'autre (un objet JSON par compte).
create table if not exists public.player_stats (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.player_stats enable row level security;
drop policy if exists "voir son bilan" on public.player_stats;
create policy "voir son bilan" on public.player_stats
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "créer son bilan" on public.player_stats;
create policy "créer son bilan" on public.player_stats
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "modifier son bilan" on public.player_stats;
create policy "modifier son bilan" on public.player_stats
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
grant select, insert, update on public.player_stats to authenticated;

-- ============================================================
-- Jeu à distance : une salle par partie, deux joueurs connectés.
-- Les coups passent uniquement par les fonctions ci-dessous,
-- qui vérifient le joueur, son tour et la version de la partie.
-- ============================================================
create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  game text not null check (char_length(game) <= 40),
  host uuid not null references auth.users on delete cascade,
  host_name text not null default '' check (char_length(host_name) <= 24),
  host_color text not null default 'w' check (host_color in ('w', 'b')),
  guest uuid references auth.users on delete set null,
  guest_name text not null default '' check (char_length(guest_name) <= 24),
  state jsonb not null default '{}'::jsonb,
  ply integer not null default 0,
  turn text not null default 'w' check (turn in ('w', 'b')),
  status text not null default 'waiting' check (status in ('waiting', 'playing', 'over')),
  result text not null default '' check (char_length(result) <= 40),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists rooms_host_idx on public.rooms (host);
create index if not exists rooms_guest_idx on public.rooms (guest);
alter table public.rooms enable row level security;

drop policy if exists "voir ses salles" on public.rooms;
create policy "voir ses salles" on public.rooms
  for select to authenticated using ((select auth.uid()) in (host, guest));
drop policy if exists "supprimer sa salle" on public.rooms;
create policy "supprimer sa salle" on public.rooms
  for delete to authenticated using ((select auth.uid()) = host);
grant select, delete on public.rooms to authenticated;

create or replace function public.create_room(p_game text, p_color text, p_state jsonb, p_turn text)
returns public.rooms language plpgsql security definer set search_path = public as $$
declare r public.rooms; v_name text;
begin
  if auth.uid() is null then raise exception 'connexion requise'; end if;
  if pg_column_size(p_state) > 200000 then raise exception 'partie trop grande'; end if;
  select pseudo into v_name from public.profiles where id = auth.uid();
  insert into public.rooms (game, host, host_name, host_color, state, turn)
  values (p_game, auth.uid(), coalesce(v_name, ''), p_color, coalesce(p_state, '{}'::jsonb), p_turn)
  returning * into r;
  return r;
end $$;

create or replace function public.join_room(p_id uuid)
returns public.rooms language plpgsql security definer set search_path = public as $$
declare r public.rooms; v_name text;
begin
  if auth.uid() is null then raise exception 'connexion requise'; end if;
  select * into r from public.rooms where id = p_id for update;
  if not found then raise exception 'salle introuvable'; end if;
  if auth.uid() in (r.host, r.guest) then return r; end if;
  if r.guest is not null then raise exception 'salle complète'; end if;
  select pseudo into v_name from public.profiles where id = auth.uid();
  update public.rooms set guest = auth.uid(), guest_name = coalesce(v_name, ''), status = 'playing', updated_at = now()
  where id = p_id returning * into r;
  return r;
end $$;

create or replace function public.push_state(p_id uuid, p_ply integer, p_state jsonb, p_turn text, p_over boolean)
returns public.rooms language plpgsql security definer set search_path = public as $$
declare r public.rooms; v_color text;
begin
  select * into r from public.rooms where id = p_id for update;
  if not found then raise exception 'salle introuvable'; end if;
  if auth.uid() is null or r.guest is null or auth.uid() not in (r.host, r.guest) then raise exception 'non autorisé'; end if;
  if p_ply <> r.ply + 1 then raise exception 'version'; end if;
  if pg_column_size(p_state) > 200000 then raise exception 'partie trop grande'; end if;
  v_color := case when auth.uid() = r.host then r.host_color when r.host_color = 'w' then 'b' else 'w' end;
  if r.status = 'playing' and r.turn <> v_color then raise exception 'pas ton tour'; end if;
  update public.rooms set state = p_state, ply = p_ply, turn = p_turn,
    status = case when p_over then 'over' else 'playing' end, result = '', updated_at = now()
  where id = p_id returning * into r;
  return r;
end $$;

create or replace function public.resign_room(p_id uuid)
returns public.rooms language plpgsql security definer set search_path = public as $$
declare r public.rooms; v_color text;
begin
  select * into r from public.rooms where id = p_id for update;
  if not found then raise exception 'salle introuvable'; end if;
  if auth.uid() is null or r.guest is null or auth.uid() not in (r.host, r.guest) then raise exception 'non autorisé'; end if;
  if r.status <> 'playing' then return r; end if;
  v_color := case when auth.uid() = r.host then r.host_color when r.host_color = 'w' then 'b' else 'w' end;
  update public.rooms set status = 'over', result = 'abandon:' || v_color, ply = ply + 1, updated_at = now()
  where id = p_id returning * into r;
  return r;
end $$;

revoke execute on function public.create_room(text, text, jsonb, text) from public, anon;
revoke execute on function public.join_room(uuid) from public, anon;
revoke execute on function public.push_state(uuid, integer, jsonb, text, boolean) from public, anon;
revoke execute on function public.resign_room(uuid) from public, anon;
grant execute on function public.create_room(text, text, jsonb, text) to authenticated;
grant execute on function public.join_room(uuid) to authenticated;
grant execute on function public.push_state(uuid, integer, jsonb, text, boolean) to authenticated;
grant execute on function public.resign_room(uuid) to authenticated;

-- Temps réel : chaque joueur reçoit les coups de l'autre dès qu'ils sont joués.
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'rooms') then
    alter publication supabase_realtime add table public.rooms;
  end if;
end $$;
