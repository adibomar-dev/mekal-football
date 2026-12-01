# Mekal XI — Manual Testing

## Routes
- `/squad?view=xi`: squad builder. "Play match" opens the match centre overlay.
- `/lab/match-renderer`: Phase 1 scripted Phaser prototype (development only).

## Starting a match
1. Run `npm run dev` and open `/squad?view=xi`.
2. Build an XI with:
   - 11 different players;
   - a registered goalkeeper in the GK slot;
   - a captain (tap a player on the pitch → Make captain).
3. Press **Play match** → choose an opponent → **Scout** → check the tabs → choose how to watch → **Kick off**.

> **The published roster can't start a match yet.** It has no registered goalkeeper and fewer than 11 players.
> - Locally (dev only), the temporary placeholder squad can fill the XI and the GK slot; the pre-match screen labels it "Development test squad".
> - In a production build, placeholders are blocked.

## Scenarios
| # | Steps | Expected |
| --- | --- | --- |
| 1 | Open the match centre without a valid XI | You can browse opponents and scouting. Kick off is disabled with specific reasons. |
| 2 | Kick off in Key highlights | The kick-off clip plays, then the pitch dims and the clock runs quickly. Clips start about 10 s before goals and big chances. Score and commentary change only when the ball goes in. Total is about 1–3 minutes at 1×. |
| 3 | During a clip: Pause, Resume, Skip, 1×/2×/4×, Follow/Tactical, Fullscreen | Playback responds. Skipping reveals the skipped events. The camera follows the ball, or shows the whole pitch in Tactical. |
| 4 | Goal | A banner shows the scorer and assist, the scorer celebrates, opponents look dejected, and the camera focuses on the scorer (Follow). The Timeline gains a Replay button. |
| 5 | Manage → Tactics → change the preset → Apply | The match pauses while the drawer is open. A message shows "Takes effect from X'". Earlier highlights are unchanged. |
| 6 | Manage → Substitutions | Choose who comes off, then who comes on. The change is queued and applied at the next stoppage, and the commentary announces it. The player who came off can't be chosen again. Limits: 5 substitutions and 3 in-play windows. |
| 7 | Half-time | The match stops at HT with stats and buttons for substitutions and tactics. Changes made here don't use a window. Start second half resumes. |
| 8 | Manage → Formation | Players are re-assigned automatically. Position penalties match the squad builder. |
| 9 | Manage → Set pieces | Change the takers. The chosen player takes corners and free kicks while on the pitch. |
| 10 | Switch mode mid-match (Extended or Full) | Extended shows more clips (about 4–5 minutes). Full match plays continuously at 9× visual speed. |
| 11 | Instant result | Goes to full-time within seconds; the report is available. |
| 12 | Full-time → Match report | Overview, Players and Analysis tabs. Stats match the timeline, and POTM is the best rating. |
| 13 | Share / Download image / Copy caption | A branded PNG of the result. Share is available on devices with Web Share. |
| 14 | Rematch | A new match with a new result, same squad and tactics. |
| 15 | History | The latest result is listed. You can open it, replay its highlights (latest 8 only), delete it, and clear all with a second tap. |
| 16 | ✕ during a live match | A confirmation appears; leaving stops everything. Re-opening starts fresh. |
| 17 | Mobile width | The pitch is on top, the info tabs below, and the Manage drawer opens as a bottom sheet. Controls wrap. |
| 18 | Switch to another tab mid-match | Playback pauses; press Resume when you return. |

## Known limitations
- **Not modelled by the engine:** offside and woodwork (hitting the post).
- **Ball height** is derived only for display. Headers occur only in goal-kick aerial duels.
- **Dimmed pitch:** during ordinary periods in Key and Extended modes, the pitch shows the last clip (dimmed) rather than fast-forwarded motion.
- **Tactical timing:** changes apply from the worker's simulated time, which can be up to about 40 match-seconds ahead of what is shown.
- **Calibration** (Malaysian League mirror): about 2 goals, 28 shots, 1,140 passes at 69% completion, 36 tackles and 40 interceptions per match. Pass completion is below professional levels. Extreme mismatches (World XI vs Amateur) can be lopsided.
- **Visual details:**
  - The keeper dive direction is mapped heuristically from the sprite metadata.
  - Labels and names are drawn as smooth text, not pixel art.
- **History** is per browser and device, and is not synced.
- **Placeholders:** the temporary placeholder squad still exists (dev-only for matches) until you ask to remove it.

## Remaining bugs / unverified
- Nothing in this queue was visually verified in a browser, so layout, animation feel and camera behaviour need your manual check.
- Unfinished matches cannot be resumed after a refresh (by design; nothing is persisted mid-match).

## Recommended next steps
- **Aerial duels:** add them for crosses and corners so Aerial Threat and The Wall get chances.
- **Restrict Maestro** to progressive passes.
- **Animate ordinary periods:** add a lightweight tactical-dots view for ordinary periods if a non-dimmed pitch is wanted.
- **Mobile performance:** test performance on mid-range phones (the engine takes about 5 s per match on a laptop).
