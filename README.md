# Mekal Football Club

Vue 3 + TypeScript + Vite site for [@mekalfootball](https://instagram.com/mekalfootball), backed by Supabase and deployed on Vercel.

## Setup

```bash
npm install
cp .env.example .env   # add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
npm run dev
```

Without keys the app runs on the demo roster in `src/data/demoPlayers.ts`.

### Supabase

1. Run `supabase/schema.sql` in the SQL editor (enums, `players`, RLS, `player-avatars` bucket + storage policies).
2. Run `supabase/seed.sql` for the starter squad. Regenerate it from the demo data with `npm run seed:sql`.
3. Upload portraits to `player-avatars` and set `players.avatar_path` to the object path (e.g. `squad/amirul-hakim.webp`).

### Vercel

Framework preset **Vite**, add both `VITE_*` env vars. `vercel.json` rewrites client routes such as `/players/:slug` to the SPA.

### Hero player cutouts

Drop transparent `player-*.png` files in the project root and run `npm run optimize:players`. It trims empty space with `sharp`, writes a 1400px and a 760px WebP per player into `src/assets/players/`, and leaves the originals untouched. Slide names, positions and numbers live in `src/data/heroSlides.ts`; the hero's quote and showcase card copy sit in `heroCopy` in the same file.

## Structure

```
src/
  theme/tokens.css         colors, type, radii, spacing — the only place visual values live
  theme/base.css           reset, type roles, buttons, chips
  config/sections.ts       homepage section order + visibility
  config/site.ts           club copy constants (handle, season, region)
  utils/playerRating.ts    position-weighted OVR, GK stat labels, point-buy budget
  composables/usePlayers.ts    Supabase queries + row normalization, filter/sort
  composables/useCardShare.ts  PNG export, Web Share API, copy link
  components/cards/PlayerCard.vue   variant: 'compact' | 'full' | 'export'
  components/sections/     Hero, Culture, Squad, JoinSteps, Contact
  views/                   Home, Squad, Player (/players/:slug), NotFound
supabase/schema.sql, seed.sql
scripts/generate-seed.ts
```

## Ratings

OVR is a weighted average of `pac sho pas dri def phy` with per-position weights (e.g. ST leans on SHO, CB on DEF/PHY), plus +1 for each of the position's two key stats at 90+. Goalkeepers reuse the same six columns, shown as DIV/HAN/KIC/REF/SPE/POS. The client always recomputes OVR from attributes; the stored `overall_rating` is for server-side sorting.

Pending self-submissions are capped at `POINT_BUY_BUDGET` (360) total points, enforced both in `playerRating.ts` and by the `pending_within_budget` check constraint. Keep the two in sync.
