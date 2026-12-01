-- Player playstyles (traits) and state of origin.
-- Additive only: existing rows get an empty trait list and no state.
-- Display metadata (names, descriptions, icons, flags) lives in src/constants, not in the database.

alter table public.players
    add column if not exists traits text[] not null default '{}',
    add column if not exists state_of_origin text;

-- Shape check only: every trait is a kebab-case slug, no nulls, no duplicates.
-- Membership in the playstyle registry is validated in the app (src/utils/playerMetadata.ts).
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
