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
