-- Runs inside a transaction that is always rolled back. Usage: npm run test:db
begin;

do $$
declare
    valid_hash text := repeat('a', 64);
    expired_hash text := repeat('b', 64);
    revoked_hash text := repeat('c', 64);
    result record;
    new_player uuid;
    visible integer;
    changed integer;
    player jsonb := jsonb_build_object(
        'slug', 'db-test-mekalista', 'name', 'DB Test', 'full_name', 'Database Test Player', 'shirt_number', 99,
        'position', 'ST', 'secondary_positions', jsonb_build_array('CF'), 'preferred_foot', 'right', 'state_of_origin', 'selangor',
        'avatar_path', null, 'pac', 80, 'sho', 85, 'pas', 60, 'dri', 75, 'def', 40, 'phy', 70, 'overall_rating', 80, 'rarity', 'gold',
        'traits', jsonb_build_array('clinical-finisher'), 'build_version', 1, 'points_budget', 500, 'attribute_points', 300, 'playstyle_points', 60
    );
begin
    insert into public.player_invitations (token_hash, label) values (valid_hash, 'db test valid');
    insert into public.player_invitations (token_hash, label, activated_at, expires_at) values (expired_hash, 'db test expired', now() - interval '25 hours', now() - interval '1 hour');
    insert into public.player_invitations (token_hash, label, revoked_at) values (revoked_hash, 'db test revoked', now());

    select * into result from public.open_player_invitation(repeat('f', 64), interval '24 hours');
    if result.status <> 'invalid' then raise exception 'unknown token should be invalid, got %', result.status; end if;

    select * into result from public.open_player_invitation(valid_hash, interval '24 hours');
    if result.status <> 'valid' or result.expires_at <= now() + interval '23 hours' then raise exception 'valid invitation should open for 24 hours'; end if;

    select * into result from public.open_player_invitation(expired_hash, interval '24 hours');
    if result.status <> 'expired' then raise exception 'expired invitation reported %', result.status; end if;

    select * into result from public.open_player_invitation(revoked_hash, interval '24 hours');
    if result.status <> 'revoked' then raise exception 'revoked invitation reported %', result.status; end if;

    begin
        perform public.submit_player_registration(valid_hash, player || jsonb_build_object('position', 'XX'));
        raise exception 'bad submission should fail';
    exception when others then
        if sqlerrm = 'bad submission should fail' then raise; end if;
    end;
    if (select used_at from public.player_invitations where token_hash = valid_hash) is not null then raise exception 'a failed submission consumed the invitation'; end if;

    new_player := public.submit_player_registration(valid_hash, player);
    if (select is_published from public.players where id = new_player) then raise exception 'new players must be unpublished'; end if;
    if (select used_at is null or player_id <> new_player from public.player_invitations where token_hash = valid_hash) then raise exception 'invitation was not consumed'; end if;

    begin
        perform public.submit_player_registration(valid_hash, player || jsonb_build_object('slug', 'db-test-second'));
        raise exception 'second use should fail';
    exception when others then
        if sqlerrm <> 'invitation_used' then raise exception 'second use failed with %', sqlerrm; end if;
    end;

    begin
        perform public.submit_player_registration(expired_hash, player || jsonb_build_object('slug', 'db-test-expired'));
        raise exception 'expired use should fail';
    exception when others then
        if sqlerrm <> 'invitation_expired' then raise exception 'expired use failed with %', sqlerrm; end if;
    end;

    begin
        perform public.submit_player_registration(revoked_hash, player || jsonb_build_object('slug', 'db-test-revoked'));
        raise exception 'revoked use should fail';
    exception when others then
        if sqlerrm <> 'invitation_revoked' then raise exception 'revoked use failed with %', sqlerrm; end if;
    end;

    begin
        insert into public.players (slug, name, position, pac, sho, pas, dri, def, phy, overall_rating, invitation_id)
        select 'db-test-duplicate', 'Dupe', 'ST', 50, 50, 50, 50, 50, 50, 50, id from public.player_invitations where token_hash = valid_hash;
        raise exception 'one invitation must map to one player';
    exception when unique_violation then null;
    end;

    execute 'set local role anon';
    select count(*) into visible from public.players where id = new_player;
    if visible <> 0 then raise exception 'unpublished player is visible to the public'; end if;
    begin
        update public.players set is_published = true where id = new_player;
        get diagnostics changed = row_count;
        if changed <> 0 then raise exception 'the public was able to publish a player'; end if;
    exception when insufficient_privilege then null;
    end;
    begin
        select count(*) into visible from public.player_invitations;
        raise exception 'the public can read invitations';
    exception when insufficient_privilege then null;
    end;
    execute 'reset role';

    update public.players set is_published = true where id = new_player;
    execute 'set local role anon';
    select count(*) into visible from public.players where id = new_player;
    if visible <> 1 then raise exception 'published player should be public'; end if;
    execute 'reset role';

    update public.players set is_published = false where id = new_player;
    execute 'set local role anon';
    select count(*) into visible from public.players where id = new_player;
    if visible <> 0 then raise exception 'unpublishing should hide the player again'; end if;
    select count(*) into visible from storage.objects where bucket_id = 'player-uploads';
    if visible <> 0 then raise exception 'private uploads are visible to the public'; end if;
    execute 'reset role';

    raise notice 'mekalista creator database checks passed';
end $$;

rollback;
