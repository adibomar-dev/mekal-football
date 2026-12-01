-- Mekalista Creator: invitations, publication, build metadata, private photos and atomic submissions.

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
