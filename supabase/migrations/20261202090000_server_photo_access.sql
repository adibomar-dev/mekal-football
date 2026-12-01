-- The photo endpoint (api/player-photo.ts) checks publication before serving a private upload.
-- Server keys map to service_role, which needs read access to players for that check.
grant select on public.players to service_role;
