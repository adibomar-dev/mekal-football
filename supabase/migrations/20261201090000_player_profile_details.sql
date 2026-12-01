alter table public.players
    add column if not exists full_name text,
    add column if not exists secondary_positions public.player_position[] not null default '{}',
    add column if not exists height_cm smallint,
    add column if not exists joined_year smallint,
    add column if not exists favourite_club text,
    add column if not exists favourite_player text,
    add column if not exists quote text;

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
