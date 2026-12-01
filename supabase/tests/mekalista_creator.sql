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
        update public.player_invitations set registration_count = 2 where token_hash = valid_hash;
        raise exception 'an individual invitation must map to one player';
    exception when check_violation then null;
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

-- Batch invitations and idempotent submissions (20261203090000_batch_invitations.sql)
do $$
declare
    open_hash text := repeat('1', 64);
    capped_hash text := repeat('2', 64);
    expired_hash text := repeat('3', 64);
    closed_hash text := repeat('4', 64);
    single_hash text := repeat('5', 64);
    result record;
    first_key uuid := gen_random_uuid();
    outcome record;
    retry record;
    other record;
    visible integer;
    player jsonb := jsonb_build_object(
        'name', 'Batch Test', 'full_name', 'Batch Test Player', 'shirt_number', 7,
        'position', 'CM', 'secondary_positions', jsonb_build_array('CDM'), 'preferred_foot', 'left', 'state_of_origin', 'johor',
        'avatar_path', null, 'pac', 60, 'sho', 60, 'pas', 75, 'dri', 70, 'def', 60, 'phy', 65, 'overall_rating', 70, 'rarity', 'silver',
        'traits', jsonb_build_array(), 'build_version', 1, 'points_budget', 500, 'attribute_points', 300, 'playstyle_points', 0
    );
begin
    insert into public.player_invitations (token_hash, label, kind) values (open_hash, 'db batch unlimited', 'batch');
    insert into public.player_invitations (token_hash, label, kind, max_registrations) values (capped_hash, 'db batch capped', 'batch', 2);
    insert into public.player_invitations (token_hash, label, kind, expires_at) values (expired_hash, 'db batch expired', 'batch', now() - interval '1 minute');
    insert into public.player_invitations (token_hash, label, kind, revoked_at) values (closed_hash, 'db batch closed', 'batch', now());
    insert into public.player_invitations (token_hash, label) values (single_hash, 'db individual via v2');

    begin
        insert into public.player_invitations (token_hash, label, kind, max_registrations) values (repeat('6', 64), 'bad', 'individual', 3);
        raise exception 'individual invitations must not take a limit';
    exception when check_violation then null;
    end;

    select * into result from public.open_player_invitation(open_hash, interval '24 hours');
    if result.status <> 'valid' or result.kind <> 'batch' or result.expires_at is not null then raise exception 'unlimited batch should be valid with no expiry, got % %', result.status, result.expires_at; end if;
    if (select activated_at from public.player_invitations where token_hash = open_hash) is not null then raise exception 'opening a batch link must not start an expiry window'; end if;

    -- Many players through one link, each an independent pending submission.
    select * into outcome from public.register_player_submission(open_hash, player || jsonb_build_object('slug', 'db-batch-a'), first_key);
    select * into other from public.register_player_submission(open_hash, player || jsonb_build_object('slug', 'db-batch-b', 'name', 'Second'), gen_random_uuid());
    if not outcome.created or not other.created or outcome.player_id = other.player_id then raise exception 'two batch registrations should create two players'; end if;
    if (select registration_count from public.player_invitations where token_hash = open_hash) <> 2 then raise exception 'batch usage count should be 2'; end if;
    if (select used_at from public.player_invitations where token_hash = open_hash) is not null then raise exception 'a batch link must stay open after a registration'; end if;
    if exists (select 1 from public.players where id in (outcome.player_id, other.player_id) and (is_published or status <> 'pending')) then raise exception 'batch players must be pending and unpublished'; end if;

    -- Duplicate request (same key) returns the first player and does not consume usage.
    select * into retry from public.register_player_submission(open_hash, player || jsonb_build_object('slug', 'db-batch-a-retry'), first_key);
    if retry.created or retry.player_id <> outcome.player_id then raise exception 'a retried submission must return the original player'; end if;
    if (select registration_count from public.player_invitations where token_hash = open_hash) <> 2 then raise exception 'a retried submission consumed usage'; end if;
    if exists (select 1 from public.players where slug = 'db-batch-a-retry') then raise exception 'a retried submission created a duplicate player'; end if;

    -- Limit: two succeed, the third is refused, and a failed insert never consumes a slot.
    begin
        perform public.register_player_submission(capped_hash, player || jsonb_build_object('slug', 'db-cap-bad', 'position', 'XX'), gen_random_uuid());
        raise exception 'bad batch submission should fail';
    exception when others then
        if sqlerrm = 'bad batch submission should fail' then raise; end if;
    end;
    if (select registration_count from public.player_invitations where token_hash = capped_hash) <> 0 then raise exception 'a failed batch submission consumed usage'; end if;
    perform public.register_player_submission(capped_hash, player || jsonb_build_object('slug', 'db-cap-1'), gen_random_uuid());
    perform public.register_player_submission(capped_hash, player || jsonb_build_object('slug', 'db-cap-2'), gen_random_uuid());
    begin
        perform public.register_player_submission(capped_hash, player || jsonb_build_object('slug', 'db-cap-3'), gen_random_uuid());
        raise exception 'a full batch link should refuse';
    exception when others then
        if sqlerrm <> 'invitation_full' then raise exception 'full batch failed with %', sqlerrm; end if;
    end;
    select * into result from public.open_player_invitation(capped_hash, interval '24 hours');
    if result.status <> 'full' then raise exception 'full batch reported %', result.status; end if;
    begin
        update public.player_invitations set registration_count = 3 where token_hash = capped_hash;
        raise exception 'usage must never exceed the limit';
    exception when check_violation then null;
    end;

    select * into result from public.open_player_invitation(expired_hash, interval '24 hours');
    if result.status <> 'expired' then raise exception 'expired batch reported %', result.status; end if;
    begin
        perform public.register_player_submission(expired_hash, player || jsonb_build_object('slug', 'db-exp'), gen_random_uuid());
        raise exception 'expired batch should refuse';
    exception when others then
        if sqlerrm <> 'invitation_expired' then raise exception 'expired batch failed with %', sqlerrm; end if;
    end;

    select * into result from public.open_player_invitation(closed_hash, interval '24 hours');
    if result.status <> 'closed' then raise exception 'closed batch reported %', result.status; end if;
    begin
        perform public.register_player_submission(closed_hash, player || jsonb_build_object('slug', 'db-closed'), gen_random_uuid());
        raise exception 'closed batch should refuse';
    exception when others then
        if sqlerrm <> 'invitation_closed' then raise exception 'closed batch failed with %', sqlerrm; end if;
    end;
    update public.player_invitations set revoked_at = null where token_hash = closed_hash;
    select * into result from public.open_player_invitation(closed_hash, interval '24 hours');
    if result.status <> 'valid' then raise exception 'reopened batch reported %', result.status; end if;

    -- Individual invitations keep single-use behaviour through the new function, and retries are idempotent.
    perform public.open_player_invitation(single_hash, interval '24 hours');
    select * into outcome from public.register_player_submission(single_hash, player || jsonb_build_object('slug', 'db-single'), first_key);
    select * into retry from public.register_player_submission(single_hash, player || jsonb_build_object('slug', 'db-single-retry'), first_key);
    if retry.created or retry.player_id <> outcome.player_id then raise exception 'individual retry must return the original player'; end if;
    begin
        perform public.register_player_submission(single_hash, player || jsonb_build_object('slug', 'db-single-2'), gen_random_uuid());
        raise exception 'individual second use should fail';
    exception when others then
        if sqlerrm <> 'invitation_used' then raise exception 'individual second use failed with %', sqlerrm; end if;
    end;
    if (select player_id <> outcome.player_id or registration_count <> 1 from public.player_invitations where token_hash = single_hash) then raise exception 'individual invitation bookkeeping is wrong'; end if;

    execute 'set local role anon';
    select count(*) into visible from public.players where slug like 'db-batch-%' or slug like 'db-cap-%';
    if visible <> 0 then raise exception 'batch submissions are visible to the public'; end if;
    begin
        perform public.register_player_submission(open_hash, player || jsonb_build_object('slug', 'db-anon'), gen_random_uuid());
        raise exception 'the public can call the registration function directly';
    exception when insufficient_privilege then null;
    end;
    execute 'reset role';

    raise notice 'batch invitation database checks passed';
end $$;

rollback;
