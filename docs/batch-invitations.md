# Mekalista batch invitations: deployment and testing

## What changed

- **Two invitation kinds.** `individual` is the existing single-use link, and every existing invitation stays individual. `batch` is a reusable campaign link with an optional registration limit and an optional expiry date. Both use the same `/register/<token>` URL.
- **Migration:** `supabase/migrations/20261203090000_batch_invitations.sql`. It is additive: it adds three columns to `player_invitations`, adds `players.submission_key` and adds one function. It also recreates `open_player_invitation` and replaces the one-player-per-invitation unique index.
- **Admin CLI:** `npm run invite` now also handles `--batch`, `--limit`, `--expires`, `--submissions` and `--reopen`.

## How validation and usage tracking work

All checks run in `security definer` database functions. Only the server's secret key (`service_role`) can call them; `anon` and `authenticated` cannot.

1. `open_player_invitation` reports the link status for the page (`valid`, `invalid`, `expired`, `used`, `revoked`, `closed` or `full`) plus its kind. It never returns player data, so a shared link exposes nothing about other registrants. Individual links still start their 24-hour window the first time they are opened. Batch links use only their configured expiry.
2. `register_player_submission(token_hash, player, submission_key)` handles each submission in four steps, all in one transaction:
   - It locks the invitation row (`for update`). Concurrent submissions on the same link therefore run one at a time. With one slot left, the second submission waits, then sees the updated count and fails with `invitation_full`.
   - If a player already exists for this invitation and `submission_key`, it returns that player with `created = false` and uses no slot. This makes repeated clicks, network retries and duplicate requests idempotent.
   - It checks status: `revoked`/`used`/`expired` for individual links, and `closed`/`expired`/`full` for batch links.
   - It inserts the player as `pending` and `is_published = false` (the same approval rules as before), then increments `registration_count`. Individual links also get `used_at` and `player_id`, as before.

   Any error rolls back the whole transaction, so a failed submission never consumes a slot. The API also deletes the uploaded photo if the call fails, or if the request turns out to be a retry.
3. A check constraint guarantees that `registration_count` never exceeds `max_registrations`, and that an individual invitation never counts more than one player.
4. The client generates the `submission_key` once per draft and keeps it with the draft until the submission succeeds.
5. Abuse protection uses the existing `hit_rate_limit` and adds a second limit per invitation: 60 submissions per hour per link, shared by all IP addresses. The existing per-IP limits are unchanged.

The old `submit_player_registration(token_hash, player)` still exists as a thin wrapper with the same rules. An API version deployed before this one therefore keeps working.

## Deployment (manual, for your review)

1. Review the migration and `supabase/tests/mekalista_creator.sql`.
2. Take a backup or snapshot of the production database.
3. Apply the migration (it is not applied automatically):
   ```
   supabase db push
   ```
   You can also paste the migration file into the SQL editor.
4. Run the database checks. The script runs inside a transaction that always rolls back, so it leaves no data behind:
   ```
   npm run test:db
   ```
   Expect both notices: `mekalista creator database checks passed` and `batch invitation database checks passed`.
5. Deploy the site and API (Vercel). Deploy only after the migration, because the new API calls `register_player_submission`.
6. Optional: run `npm run test:e2e` against a preview deployment.

## Admin commands

```
npm run invite -- --label "Arif"                               # single-use, as before
npm run invite -- --batch "Trial day Dec" --limit 25 --expires 2026-12-31
npm run invite -- --list                                       # kind, status, registrations/limit, created, expiry
npm run invite -- --submissions <link|token|id>                # who registered through a link
npm run invite -- --revoke <link|token|id>                     # revoke an unused link, or close a batch link
npm run invite -- --reopen <link|token|id>                     # reactivate a closed batch link
```

## Known limitations

- Links are shown only when they are created. Only the token hash is stored, so a lost batch link cannot be shown again: close it and create a new one.
- A batch link's limit and expiry cannot be edited after creation. To change them, close the link and create a new one.
- The per-IP limit of 8 submissions per hour still applies. A large group registering from one shared Wi-Fi network at the same moment could hit it; mobile data avoids this.
- Batch drafts are kept only in the current browser tab (`sessionStorage`), so that one person's details are never shown to the next person on a shared device. Individual drafts still persist on the device, as before.
- I couldn't run the concurrency guarantee as a parallel test here; it rests on the row lock and the check constraint. `npm run test:db` covers the sequential cases.

## Manual testing checklist

- [ ] An existing individual link opens, registers once, then shows "already in". It still expires 24 hours after first opening.
- [ ] A batch link with no limit: two different browsers or devices each register, and both players appear in `--submissions`.
- [ ] A batch link with `--limit 1`: the first registration succeeds and the next visitor sees "This invitation is full".
- [ ] A batch link with a past or near expiry shows the expired message, and a closed link shows "Registration is closed". `--reopen` restores it.
- [ ] Double-clicking Submit or retrying after airplane mode creates only one player.
- [ ] New players are pending and not public until approved and published.
- [ ] Identity: Photo is marked optional. If background removal fails, the original photo is kept and you can retry.
- [ ] Position: on a phone, preferred foot and shirt number appear above the pitch. Primary and secondary positions look different.
- [ ] Build: attributes and playstyles are on one page. The points bar stays below the header. "Playstyles n/6" jumps to the playstyles list. Locked playstyles show what they need.
- [ ] Review: card, name, position chips, foot, number, attributes and playstyles are all shown. Each Edit link returns to its step with all data intact.
- [ ] Success screen says "Pending approval". Batch links add that teammates can still use the link. Registration does not restart.
- [ ] No horizontal scrolling at 360px width.
