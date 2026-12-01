# Mekal XI — Implementation Log

## Phase 1 — Phaser prototype (done)
- Assets in `public/assets/mekal-xi/` (subset of the Pixel Football pack, CC0). Phaser 3.90.0.
- Prototype at `/lab/match-renderer` (dev only), with code under `src/highlights/`. Its outcomes are scripted; it is kept as a reference.

## Phase 2 — Engine audit (done)
- See `MEKAL_XI_ENGINE_AUDIT.md`.
- **Decision:** keep `@bleckert/football-simulator` and the `MekalEngine` hooks, replace the whole-match runner with an incremental session, and recalibrate passes and interceptions.

## Phase 3 — Engine stabilisation (done)
- **Incremental session:** `src/simulation/live/liveMatch.ts` (`LiveMatch`) drives `MekalEngine` tick by tick (0.25 s).
  - `advance(until)` returns a chunk containing canonical events, frames and a snapshot.
  - The session stops at half-time until `resumeSecondHalf()`.
  - Commands: tactics, formation (re-applies the squad-builder fit multiplier to engine attributes), substitutions (max 5, 3 in-play windows, applied at the next stoppage, half-time free) and set-piece takers.
- **Canonical events** (`live/types.ts`): unique ids, match time, clock, participants, outcome, position, score and linked playstyles.
  - Assists come from the last completed pass to the scorer within the same possession (≤ 15 s).
  - Misplaced passes and heavy touches are recorded as `possession_change`, no longer as `interception`.
- **Stats and ratings:** `live/stats.ts` computes team and player stats and role-aware ratings only from events. Possession comes from the share of open-play ticks.
- **Engine hooks:**
  - pass-rate shift, extra pass quality, a hold after receiving, scaled interception chance;
  - tackle-attempt gating and a carrier calibration in tackle duels;
  - a 7-player bench, manual substitutions (forced injuries stay automatic), chosen set-piece takers.
- **Worker:** `src/workers/liveMatch.worker.ts` with `live/client.ts`, so simulation runs off the main thread and is not tied to rendering.
- **Coordinates:** engine metres, x 0–105 and y 0–68. Ends swap at half-time.
- **Validation:** headless, 14 × Malaysian League XI mirror matches.
  - Every invariant passed: unique ids, ordered events, completed ≤ attempted passes, on target ≤ shots, goals = score, possession sums to 100.
  - The same seed gives identical events.

  | Per match (combined) | Result | Reference |
  | --- | --- | --- |
  | Goals | 2.1 | 2–4 |
  | Shots / on target | 28 / 11 | 18–30 / 6–12 |
  | Passes | 1,138 (69% completed) | 650–1,200 |
  | Tackles | 36 | 20–45 |
  | Interceptions | 40 | 15–40 |
  | Fouls | 17 | 15–30 |

  A 33-point OVR gap (Amateur vs World XI) averages about 6–0.
- **Limitations:**
  - No offside or woodwork in the library.
  - Ball height is derived only for display.
  - Pass completion (~69%) is below professional levels.
  - Huge mismatches can produce double-digit scores.
  - Formation changes re-scale fit but keep each player's registered attributes.

## Phase 4 — Simulation → Phaser integration (done; UI is wired up in Phase 8)
- **Pipeline:** `src/match/`:
  - `highlights.ts`: selection per mode, merging of overlapping windows, look-back only.
  - `commentary.ts`: text from canonical events, with player names.
  - `stage.ts`: `FrameStore` interpolation of 0.25 s engine frames, plus animation cues from events. Kick, pass, tackle and header start `contactDelay` before the event time, so the contact frame lands on the release. Keeper dives and catches, scorer celebration, dejected opponents, playstyle badges and scorer focus.
  - `session.ts`: `MatchSession` state machine.
- **Playback:**
  - Ordinary periods advance at a mode rate (Key 200×, Extended 110×) behind a held frame; highlights play at 1×/2×/4×; Full match runs at 9× visual.
  - Events are revealed only when playback reaches them.
  - The worker lookahead is ≤ 40 s with a 13 s safety margin, so a window is always known before playback reaches it.
  - The worker stops at half-time until the user continues.
- **Renderer:** `phaserRenderer.ts` now accepts live pitch metres (105 × 68), hides bench and dismissed players, and shows playstyle badges using the existing icons.
- **Thresholds:** calibrated to the chance-quality distribution (big save ≥ 0.66, big miss ≥ 0.68; extended ≥ 0.62). Headless check:
  - Key: 5–10 windows, 50–140 s of play.
  - Extended: 24–29 windows, about 4–5.5 minutes in total.
  - All goals covered.
- **Limitations:**
  - Woodwork moments don't exist (the engine has no posts).
  - Ball height is a visual approximation.
  - During ordinary periods the pitch holds the last highlight frame (dimmed), rather than animating 200× motion.

## Phase 5 — Opponents and scouting (done)
- `src/simulation/opponents/index.ts`: five fictional squads, 18 players each (11 starters + 7 substitutes).
  - Every player has a name, number, registered position, individual OVR and preferred foot.
  - Attributes come from the role profile, plus a team identity tilt and deterministic per-player variation. Every profile is within ±1 of the stated OVR.
  - Players have playstyles; each team has tactics, an identity and a manifest kit key.
  - `source: 'fictional' | 'verified'` is ready for future real-world data. Nothing real is presented.
- `src/match/kits.ts`: contrast-based kit choice. Mekal colours were measured from the sprite sheets; opponent kits come from the manifest. Keepers get the most distinct goalkeeper kit.
- `src/match/scouting.ts`:
  - squad validation: 11 unique registered players, a registered GK in goal, a captain from the XI, no duplicates, no placeholders (placeholders are allowed only in `import.meta.env.DEV` and flagged);
  - unit strengths using the squad builder's `unitScore` / `lineupStrength`;
  - matchups, threats, and tendencies taken from actual tactic values.
- **UI:** `OpponentSelect.vue` (team strip, identity, OVR, unit bars, formation preview, difficulty, style, kit preview) and `PreMatch.vue` (scouting, their XI with player inspection, your tactics, set pieces, highlight mode, validation).

## Phase 6 — Tactics and substitutions (done)
- `src/simulation/tactics.ts`: five dimensions and five presets that fill in the same controls. The mapping goes to the engine's own parameters (press, tempo, width, defensive line, compactness, focus, mentality).
- **Preset check:** 10 matches each against Balanced in a mirror fixture.
  - Gegenpress drains the most stamina.
  - Counterattack takes fewer shots but concedes little.
  - Park the Bus concedes the fewest goals.
  - None dominates within the sample.
  - The tempo range is deliberately narrow (47/56/70), because a very low pass rate in the library made carriers dribble and shoot more.
- **Live changes** go through worker commands and apply from the worker's current time. The UI reports when they take effect.
- **Substitutions:** 5 maximum, 3 in-play windows, half-time is free, applied at the next stoppage. Pending changes can be cancelled. A substituted player cannot return. Phaser sprites follow the roster index, so the incoming player appears and the outgoing one disappears.
- **Formation change:** auto-assignment by `autoPickLineup` over the players on the pitch. The squad-builder fit multiplier is re-applied to engine attributes and engine roles are updated.
- **Half-time checkpoint** (score, key stats, substitutions and tactics) before the second half. Set-piece takers have defaults from attributes and playstyles, are user-selectable, and the engine falls back when a taker is off the pitch.

## Phase 7 — Playstyles (done)
- **Central effects:** `src/simulation/playstyles/tuning.ts` plus `MekalEngine` hooks cover all 30 registered playstyles (see the audit table).
- **Tracking:** opportunities (the situation occurred for the owner) and activations (the condition was met and it changed the calculation) per player and playstyle, exposed in `snapshot.playstyles`.
  - Activations are linked to the canonical event they influenced, for the right participant within 4 s.
  - Successful outcomes are counted only through those linked events.
- **Visuals:** small icon badges above the player for significant linked events only (goal, save, penalty, block, tackle, interception, claim, set piece, aerial), plus icons in the commentary.
- **Analysis:** `src/match/playstyleReport.ts`. Passive traits (Quick Burst, Speedster, Relentless Press, Engine) are described as always active, not judged by counts; "No opportunity this match" is shown where relevant.
- **Balance recommendations** (no economy changes made):
  1. Aerial Threat and The Wall rarely get a chance, because aerial duels only occur on long goal kicks. Consider adding header contests for crosses and corners in the engine layer.
  2. Maestro applies to every pass and overlaps with Playmaker. Consider limiting it to progressive passes.
  3. Penalty Stopper, Penalty Taker and Free-kick Specialist are situational by design.
  4. Quick Reflexes is the strongest keeper trait; Safe Hands does not reduce spills (the spill rate is fixed in the library).

## Phase 8 — Match centre (done)
- `MatchCentre.vue`: full-screen overlay launched from the squad builder via "Play match". Stages: select → pre-match → live → report, plus history and replay.
- `LiveMatchView.vue`:
  - compact scoreboard and clock, the Phaser viewport (`MatchViewport.vue`, lazy);
  - commentary / stats / timeline tabs;
  - controls: pause, skip, 1×/2×/4×, mode, camera, fullscreen, Manage drawer (opening it pauses);
  - a goal banner (scorer and assist), half-time and full-time checkpoints, and goal replays from retained windows.
- **Exit:** leaving a live match asks for confirmation and states that matches can't be resumed. The session, worker and Phaser instance are destroyed on exit. A hidden tab pauses playback.

## Phase 9 — Reports, history, sharing (done)
- `MatchReportView.vue`, three tabs:
  - **Overview:** score, scorers and assists, POTM, a summary from recorded numbers, moments, key stats.
  - **Players:** role-aware ratings, minutes, G/A, shots, key passes, pass %, tackles, interceptions, blocks, saves, playstyle moments.
  - **Analysis:** tactics used, team comparison, shots per 15 minutes, a shot map from real shot coordinates, playstyle analysis.
  - Not shown: xG, heatmaps, momentum graphs.
- **Ratings** (`live/stats.ts`): start at 6.0, weighted by role (GK, DEF, MID, FWD), scaled by minutes, clamped 3–10. POTM is the highest rating among players with ≥ 30 minutes. Card ratings are never touched.
- **History** (`src/match/history.ts`, IndexedDB `mekal-xi`):
  - the latest 50 summaries, each with a full roster snapshot, tactics, stats, ratings, significant events and seed;
  - highlight frames only for the latest 8;
  - on a quota error it retries without highlights and tells the user.
  - Open, replay highlights, delete, and clear with confirmation. The device-only nature is stated in the UI.
- **Sharing** (`src/match/shareCard.ts`): a 1080 × 1350 card drawn on a canvas (crest, score, scorers, POTM, "simulated" label, seed). Web Share with the file, or download, or copy caption. Nothing is uploaded.
- **Rematch** uses a new seed and the same squad and tactics. Preferences (tactics, mode, opponent) are kept in localStorage.

## Phase 10 — Review (done)
- **Lazy loading:**
  - Phaser exists only in the `phaserRenderer` chunk (1.2 MB / 320 KB gzip), loaded when the match viewport mounts.
  - The engine lives in the `liveMatch.worker` chunk; `MatchCentre` is an async component.
  - The initial bundle is unchanged (127 KB).
- **Assets:** only the 5.8 MB subset in `dist/assets/mekal-xi`; no ZIP, no audio.
- **Cleanup:**
  - `MatchSession.destroy()` cancels requestAnimationFrame and terminates the worker.
  - `MatchViewport` destroys the Phaser game.
  - Replay cancels requestAnimationFrame; share URLs are revoked.
  - Starting a new match destroys the previous session first.
- **Integrity:**
  - No Supabase or server calls in the match code; no new tables.
  - Player and card data is read-only.
  - Placeholders are blocked outside development.
- **Removed:**
  - the whole-match runner (`simulate.ts`) and its worker and composables;
  - the old SVG match components and the old commentary module.
- **Checks run:** typecheck, production build, `tests/simulation.test.ts` (11/11), plus headless calibration, highlight and tactic scripts.
