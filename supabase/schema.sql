-- Mekal Football Club: players table + player-avatars bucket
-- Run in the Supabase SQL editor (idempotent where possible).

create extension if not exists pgcrypto;

do $$ begin
  create type public.player_position as enum (
    'GK', 'CB', 'LB', 'RB', 'LWB', 'RWB', 'CDM', 'CM', 'CAM', 'LM', 'RM', 'LW', 'RW', 'CF', 'ST'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.card_rarity as enum ('bronze', 'silver', 'gold', 'special', 'og');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.preferred_foot as enum ('left', 'right', 'both');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.player_status as enum ('approved', 'pending');
exception when duplicate_object then null; end $$;

create table if not exists public.players (
  id              uuid primary key default gen_random_uuid(),
  slug            text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name            text not null check (char_length(name) between 2 and 40),
  nickname        text check (char_length(nickname) <= 24),
  shirt_number    smallint check (shirt_number between 1 and 99),
  position        public.player_position not null,
  nationality     char(2) not null default 'MY',
  avatar_path     text,

  pac             smallint not null check (pac between 0 and 99),
  sho             smallint not null check (sho between 0 and 99),
  pas             smallint not null check (pas between 0 and 99),
  dri             smallint not null check (dri between 0 and 99),
  def             smallint not null check (def between 0 and 99),
  phy             smallint not null check (phy between 0 and 99),
  overall_rating  smallint not null check (overall_rating between 0 and 99),

  rarity          public.card_rarity not null default 'bronze',
  preferred_foot  public.preferred_foot not null default 'right',
  playstyle       text check (char_length(playstyle) <= 28),
  traits          text[] not null default '{}',
  state_of_origin text,
  full_name       text,
  secondary_positions public.player_position[] not null default '{}',
  height_cm       smallint,
  joined_year     smallint,
  favourite_club  text,
  favourite_player text,
  quote           text,

  apps            integer not null default 0 check (apps >= 0),
  goals           integer not null default 0 check (goals >= 0),
  assists         integer not null default 0 check (assists >= 0),
  motm            integer not null default 0 check (motm >= 0),

  status          public.player_status not null default 'approved',
  submitted_by    uuid references auth.users (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),

  -- Point-buy budget for self-submitted cards. Keep in sync with POINT_BUY_BUDGET in src/utils/playerRating.ts
  constraint pending_within_budget check (
    status = 'approved' or (pac + sho + pas + dri + def + phy) <= 360
  )
);

-- Playstyle and state IDs: shape only. Registry membership is validated in the app (src/utils/playerMetadata.ts).
create or replace function public.is_slug_list(ids text[])
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(bool_and(id is not null and id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'), true)
    and count(*) = count(distinct id)
  from unnest(ids) as id
$$;

alter table public.players drop constraint if exists players_traits_shape;
alter table public.players add constraint players_traits_shape
  check (cardinality(traits) <= 30 and public.is_slug_list(traits));

alter table public.players drop constraint if exists players_state_of_origin_shape;
alter table public.players add constraint players_state_of_origin_shape
  check (state_of_origin ~ '^[a-z0-9]+(-[a-z0-9]+)*$');

alter table public.players drop constraint if exists players_profile_details_shape;
alter table public.players add constraint players_profile_details_shape check (
  (full_name is null or char_length(full_name) between 2 and 80)
  and cardinality(secondary_positions) <= 4
  and not (position = any (secondary_positions))
  and (height_cm is null or height_cm between 120 and 230)
  and (joined_year is null or joined_year between 2000 and 2100)
  and (favourite_club is null or char_length(favourite_club) between 1 and 48)
  and (favourite_player is null or char_length(favourite_player) between 1 and 48)
  and (quote is null or char_length(quote) between 1 and 140)
);

create index if not exists players_status_ovr_idx on public.players (status, overall_rating desc);
create index if not exists players_position_idx on public.players (position);

create or replace function public.touch_updated_at()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists players_touch_updated_at on public.players;
create trigger players_touch_updated_at
  before update on public.players
  for each row execute function public.touch_updated_at();

-- Self-submissions can never approve themselves or claim a premium tier.
create or replace function public.guard_player_submission()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if auth.role() in ('anon', 'authenticated') then
    new.status := 'pending';
    new.submitted_by := auth.uid();
    if new.rarity in ('special', 'og') then
      new.rarity := 'bronze';
    end if;
  end if;
  return new;
end $$;

revoke execute on function public.touch_updated_at() from public, anon, authenticated;
revoke execute on function public.guard_player_submission() from public, anon, authenticated;

drop trigger if exists players_guard_submission on public.players;
create trigger players_guard_submission
  before insert on public.players
  for each row execute function public.guard_player_submission();

-- API access: RLS filters rows, but the roles still need table privileges.
revoke all on public.players from anon, authenticated;
grant select on public.players to anon, authenticated;
grant insert on public.players to authenticated;

-- Row Level Security
alter table public.players enable row level security;

drop policy if exists "Approved players are public" on public.players;
drop policy if exists "Submitters see their own pending card" on public.players;
drop policy if exists "Approved players and own submissions are readable" on public.players;
create policy "Approved players and own submissions are readable"
  on public.players for select
  to anon, authenticated
  using (status = 'approved' or submitted_by = (select auth.uid()));

drop policy if exists "Signed-in users submit pending cards" on public.players;
create policy "Signed-in users submit pending cards"
  on public.players for insert
  to authenticated
  with check (status = 'pending' and submitted_by = (select auth.uid()));

-- No update/delete policies: approvals and edits go through the dashboard or service role.

-- Storage: player-avatars (public read, uploads scoped to the uploader's folder)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('player-avatars', 'player-avatars', true, 2097152, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Player avatars are public" on storage.objects;
create policy "Player avatars are public"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'player-avatars');

drop policy if exists "Users upload avatars to their own folder" on storage.objects;
create policy "Users upload avatars to their own folder"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'player-avatars'
    and (storage.foldername(name))[1] = 'submissions'
    and (storage.foldername(name))[2] = (select auth.uid())::text
  );

drop policy if exists "Users replace their own avatar" on storage.objects;
create policy "Users replace their own avatar"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'player-avatars' and owner_id = (select auth.uid())::text);

-- ---------------------------------------------------------------------------
-- Mekalista Creator (see supabase/migrations/20261201120000_mekalista_creator.sql)
-- ---------------------------------------------------------------------------


create table if not exists public.player_invitations (
    id uuid primary key default gen_random_uuid(),
    token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
    label text check (char_length(label) <= 60),
    created_at timestamptz not null default now(),
    activated_at timestamptz,
    expires_at timestamptz,
    used_at timestamptz,
    revoked_at timestamptz,
    player_id uuid references public.players (id) on delete set null
);

alter table public.player_invitations enable row level security;
revoke all on public.player_invitations from anon, authenticated;

do $$
begin
    if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'players' and column_name = 'is_published') then
        alter table public.players add column is_published boolean not null default false;
        update public.players set is_published = (status = 'approved');
    end if;
end $$;

alter table public.players
    add column if not exists player_type text generated always as (case when position = 'GK' then 'goalkeeper' else 'outfield' end) stored,
    add column if not exists invitation_id uuid references public.player_invitations (id) on delete set null,
    add column if not exists build_version smallint,
    add column if not exists points_budget smallint,
    add column if not exists attribute_points smallint,
    add column if not exists playstyle_points smallint,
    add column if not exists points_remaining smallint generated always as (points_budget - attribute_points - playstyle_points) stored,
    add column if not exists submitted_at timestamptz;

alter table public.players drop constraint if exists players_build_shape;
alter table public.players add constraint players_build_shape check (
    build_version is null
    or (points_budget > 0 and attribute_points >= 0 and playstyle_points >= 0 and attribute_points + playstyle_points <= points_budget)
);

alter table public.players drop constraint if exists pending_within_budget;
alter table public.players add constraint pending_within_budget check (
    status = 'approved' or build_version is not null or (pac + sho + pas + dri + def + phy) <= 360
);

create unique index if not exists players_invitation_idx on public.players (invitation_id) where invitation_id is not null;
create index if not exists players_published_ovr_idx on public.players (is_published, overall_rating desc);

drop policy if exists "Approved players and own submissions are readable" on public.players;
drop policy if exists "Published players are public" on public.players;
create policy "Published players are public"
    on public.players for select
    to anon, authenticated
    using (is_published);

drop policy if exists "Signed-in users submit pending cards" on public.players;
drop policy if exists "Users upload avatars to their own folder" on storage.objects;
drop policy if exists "Users replace their own avatar" on storage.objects;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('player-uploads', 'player-uploads', false, 5242880, array['image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create table if not exists public.request_limits (
    key text primary key,
    window_start timestamptz not null,
    hits integer not null
);

alter table public.request_limits enable row level security;
revoke all on public.request_limits from anon, authenticated;

create or replace function public.hit_rate_limit(p_key text, p_limit integer, p_window interval)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
    current_hits integer;
begin
    insert into public.request_limits as limits (key, window_start, hits)
    values (p_key, now(), 1)
    on conflict (key) do update set
        hits = case when limits.window_start < now() - p_window then 1 else limits.hits + 1 end,
        window_start = case when limits.window_start < now() - p_window then now() else limits.window_start end
    returning hits into current_hits;
    return current_hits <= p_limit;
end;
$$;

create or replace function public.open_player_invitation(p_token_hash text, p_duration interval)
returns table (status text, expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
    invitation public.player_invitations;
begin
    select * into invitation from public.player_invitations where token_hash = p_token_hash for update;
    if not found then
        return query select 'invalid'::text, null::timestamptz;
        return;
    end if;
    if invitation.revoked_at is not null then
        return query select 'revoked'::text, invitation.expires_at;
        return;
    end if;
    if invitation.used_at is not null then
        return query select 'used'::text, invitation.expires_at;
        return;
    end if;
    if invitation.activated_at is null then
        update public.player_invitations
        set activated_at = now(), expires_at = now() + p_duration
        where id = invitation.id
        returning * into invitation;
    end if;
    if invitation.expires_at <= now() then
        return query select 'expired'::text, invitation.expires_at;
        return;
    end if;
    return query select 'valid'::text, invitation.expires_at;
end;
$$;

create or replace function public.submit_player_registration(p_token_hash text, p_player jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    invitation public.player_invitations;
    new_id uuid;
begin
    select * into invitation from public.player_invitations where token_hash = p_token_hash for update;
    if not found then raise exception 'invitation_invalid'; end if;
    if invitation.revoked_at is not null then raise exception 'invitation_revoked'; end if;
    if invitation.used_at is not null then raise exception 'invitation_used'; end if;
    if invitation.expires_at is null or invitation.expires_at <= now() then raise exception 'invitation_expired'; end if;

    insert into public.players (
        slug, name, full_name, shirt_number, position, secondary_positions, preferred_foot, state_of_origin, avatar_path,
        pac, sho, pas, dri, def, phy, overall_rating, rarity, traits,
        status, is_published, invitation_id, build_version, points_budget, attribute_points, playstyle_points, submitted_at
    ) values (
        p_player->>'slug',
        p_player->>'name',
        p_player->>'full_name',
        nullif(p_player->>'shirt_number', '')::smallint,
        (p_player->>'position')::public.player_position,
        coalesce((select array_agg(value::public.player_position) from jsonb_array_elements_text(p_player->'secondary_positions') as value), '{}'),
        (p_player->>'preferred_foot')::public.preferred_foot,
        p_player->>'state_of_origin',
        nullif(p_player->>'avatar_path', ''),
        (p_player->>'pac')::smallint,
        (p_player->>'sho')::smallint,
        (p_player->>'pas')::smallint,
        (p_player->>'dri')::smallint,
        (p_player->>'def')::smallint,
        (p_player->>'phy')::smallint,
        (p_player->>'overall_rating')::smallint,
        (p_player->>'rarity')::public.card_rarity,
        coalesce((select array_agg(value) from jsonb_array_elements_text(p_player->'traits') as value), '{}'),
        'pending',
        false,
        invitation.id,
        (p_player->>'build_version')::smallint,
        (p_player->>'points_budget')::smallint,
        (p_player->>'attribute_points')::smallint,
        (p_player->>'playstyle_points')::smallint,
        now()
    ) returning id into new_id;

    update public.player_invitations set used_at = now(), player_id = new_id where id = invitation.id;
    return new_id;
end;
$$;

revoke execute on function public.hit_rate_limit(text, integer, interval) from public, anon, authenticated;
revoke execute on function public.open_player_invitation(text, interval) from public, anon, authenticated;
revoke execute on function public.submit_player_registration(text, jsonb) from public, anon, authenticated;
grant execute on function public.hit_rate_limit(text, integer, interval) to service_role;
grant execute on function public.open_player_invitation(text, interval) to service_role;
grant execute on function public.submit_player_registration(text, jsonb) to service_role;

-- Server photo access (20261202090000)
grant select on public.players to service_role;

-- Batch invitations and idempotent submissions (20261203090000)

alter table public.player_invitations
    add column if not exists kind text not null default 'individual',
    add column if not exists max_registrations integer,
    add column if not exists registration_count integer not null default 0;

-- Backfill usage for invitations that were consumed before this migration.
update public.player_invitations as invitation
set registration_count = greatest(
    (select count(*) from public.players as player where player.invitation_id = invitation.id),
    case when invitation.used_at is not null then 1 else 0 end
)
where invitation.registration_count = 0;

alter table public.player_invitations drop constraint if exists player_invitations_kind_check;
alter table public.player_invitations add constraint player_invitations_kind_check check (kind in ('individual', 'batch'));

alter table public.player_invitations drop constraint if exists player_invitations_usage_check;
alter table public.player_invitations add constraint player_invitations_usage_check check (
    registration_count >= 0
    and (max_registrations is null or max_registrations > 0)
    and (kind = 'batch' or (max_registrations is null and registration_count <= 1))
    and (max_registrations is null or registration_count <= max_registrations)
);

-- Idempotency key per submission attempt. Unique per invitation so a retried request returns the first result.
alter table public.players add column if not exists submission_key uuid;
create unique index if not exists players_invitation_submission_key_idx
    on public.players (invitation_id, submission_key)
    where invitation_id is not null and submission_key is not null;

-- A batch invitation maps to many players. Single use for individual invitations is now enforced by
-- register_player_submission under a row lock and by player_invitations_usage_check (count <= 1).
drop index if exists public.players_invitation_idx;
create index if not exists players_invitation_id_idx on public.players (invitation_id) where invitation_id is not null;

-- open_player_invitation gains a kind column, so it has to be recreated rather than replaced.
drop function if exists public.open_player_invitation(text, interval);
create function public.open_player_invitation(p_token_hash text, p_duration interval)
returns table (status text, expires_at timestamptz, kind text)
language plpgsql
security definer
set search_path = ''
as $$
declare
    invitation public.player_invitations;
begin
    select * into invitation from public.player_invitations where token_hash = p_token_hash for update;
    if not found then
        return query select 'invalid'::text, null::timestamptz, null::text;
        return;
    end if;

    if invitation.kind = 'batch' then
        if invitation.revoked_at is not null then
            return query select 'closed'::text, invitation.expires_at, invitation.kind;
        elsif invitation.expires_at is not null and invitation.expires_at <= now() then
            return query select 'expired'::text, invitation.expires_at, invitation.kind;
        elsif invitation.max_registrations is not null and invitation.registration_count >= invitation.max_registrations then
            return query select 'full'::text, invitation.expires_at, invitation.kind;
        else
            return query select 'valid'::text, invitation.expires_at, invitation.kind;
        end if;
        return;
    end if;

    if invitation.revoked_at is not null then
        return query select 'revoked'::text, invitation.expires_at, invitation.kind;
        return;
    end if;
    if invitation.used_at is not null then
        return query select 'used'::text, invitation.expires_at, invitation.kind;
        return;
    end if;
    if invitation.activated_at is null then
        update public.player_invitations
        set activated_at = now(), expires_at = now() + p_duration
        where id = invitation.id
        returning * into invitation;
    end if;
    if invitation.expires_at <= now() then
        return query select 'expired'::text, invitation.expires_at, invitation.kind;
        return;
    end if;
    return query select 'valid'::text, invitation.expires_at, invitation.kind;
end;
$$;

-- Creates one pending, unpublished player and records the invitation usage in the same transaction.
-- The invitation row lock serialises concurrent submissions, so a limit can never be exceeded.
-- A repeated p_submission_key for the same invitation returns the existing player (created = false)
-- without consuming another registration.
create or replace function public.register_player_submission(p_token_hash text, p_player jsonb, p_submission_key uuid)
returns table (player_id uuid, created boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
    invitation public.player_invitations;
    existing_id uuid;
    new_id uuid;
begin
    select * into invitation from public.player_invitations where token_hash = p_token_hash for update;
    if not found then raise exception 'invitation_invalid'; end if;

    if p_submission_key is not null then
        select player.id into existing_id
        from public.players as player
        where player.invitation_id = invitation.id and player.submission_key = p_submission_key;
        if found then
            return query select existing_id, false;
            return;
        end if;
    end if;

    if invitation.kind = 'batch' then
        if invitation.revoked_at is not null then raise exception 'invitation_closed'; end if;
        if invitation.expires_at is not null and invitation.expires_at <= now() then raise exception 'invitation_expired'; end if;
        if invitation.max_registrations is not null and invitation.registration_count >= invitation.max_registrations then raise exception 'invitation_full'; end if;
    else
        if invitation.revoked_at is not null then raise exception 'invitation_revoked'; end if;
        if invitation.used_at is not null or invitation.registration_count >= 1 then raise exception 'invitation_used'; end if;
        if invitation.expires_at is null or invitation.expires_at <= now() then raise exception 'invitation_expired'; end if;
    end if;

    insert into public.players (
        slug, name, full_name, shirt_number, position, secondary_positions, preferred_foot, state_of_origin, avatar_path,
        pac, sho, pas, dri, def, phy, overall_rating, rarity, traits,
        status, is_published, invitation_id, submission_key, build_version, points_budget, attribute_points, playstyle_points, submitted_at
    ) values (
        p_player->>'slug',
        p_player->>'name',
        p_player->>'full_name',
        nullif(p_player->>'shirt_number', '')::smallint,
        (p_player->>'position')::public.player_position,
        coalesce((select array_agg(value::public.player_position) from jsonb_array_elements_text(p_player->'secondary_positions') as value), '{}'),
        (p_player->>'preferred_foot')::public.preferred_foot,
        p_player->>'state_of_origin',
        nullif(p_player->>'avatar_path', ''),
        (p_player->>'pac')::smallint,
        (p_player->>'sho')::smallint,
        (p_player->>'pas')::smallint,
        (p_player->>'dri')::smallint,
        (p_player->>'def')::smallint,
        (p_player->>'phy')::smallint,
        (p_player->>'overall_rating')::smallint,
        (p_player->>'rarity')::public.card_rarity,
        coalesce((select array_agg(value) from jsonb_array_elements_text(p_player->'traits') as value), '{}'),
        'pending',
        false,
        invitation.id,
        p_submission_key,
        (p_player->>'build_version')::smallint,
        (p_player->>'points_budget')::smallint,
        (p_player->>'attribute_points')::smallint,
        (p_player->>'playstyle_points')::smallint,
        now()
    ) returning id into new_id;

    -- Qualified with an alias: player_id is also this function's output column.
    update public.player_invitations as target
    set registration_count = target.registration_count + 1,
        used_at = case when target.kind = 'individual' then now() else target.used_at end,
        player_id = case when target.kind = 'individual' then new_id else target.player_id end
    where target.id = invitation.id;

    return query select new_id, true;
end;
$$;

-- Keep the original entry point working (e.g. an API deployed before this migration) with the same rules.
create or replace function public.submit_player_registration(p_token_hash text, p_player jsonb)
returns uuid
language sql
security definer
set search_path = ''
as $$
    select submission.player_id from public.register_player_submission(p_token_hash, p_player, null) as submission;
$$;

revoke execute on function public.open_player_invitation(text, interval) from public, anon, authenticated;
revoke execute on function public.register_player_submission(text, jsonb, uuid) from public, anon, authenticated;
revoke execute on function public.submit_player_registration(text, jsonb) from public, anon, authenticated;
grant execute on function public.open_player_invitation(text, interval) to service_role;
grant execute on function public.register_player_submission(text, jsonb, uuid) to service_role;
grant execute on function public.submit_player_registration(text, jsonb) to service_role;
