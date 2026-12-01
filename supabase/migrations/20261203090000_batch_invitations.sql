-- Mekalista batch invitations: reusable campaign links with optional limits and expiry,
-- plus idempotent submissions. Additive only: existing invitations stay individual and behave as before.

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
