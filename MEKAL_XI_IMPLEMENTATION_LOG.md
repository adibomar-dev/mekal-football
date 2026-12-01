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

## Phase 11 — Gameplay audit (done)
- See `MEKAL_XI_GAMEPLAY_AUDIT.md`.
- **Root causes of the backwards shots:** wrong-end restarts after misses at x = 0, and goals resetting to kick-off within the same tick.
- **Decision:** abandon `@bleckert/football-simulator`.

## Phase 12 — MatchCore foundation (done; 11v11 calibration is the next phase)

**Removed**
- `@bleckert/football-simulator` (package and lockfile);
- `engineAdapter.ts`, `mekalEngine.ts` (private-method overrides) and `playstyles/tuning.ts`;
- `SIM_CALIBRATION` and `engineFormation`;
- the scripted highlight prototype (`scriptBuilder`, `scenarios`, `sampler`, `playback`);
- the library-specific diagnostics and tests.

**Implemented** (`src/matchcore/`; details in its README)
- **Engine:** fixed 20 Hz step, seeded, metres and seconds, one authoritative state.
- **Lifecycle:** kick-off prep, open play, dead ball, goal (the ball stays in the net for 4 s), restart prep, half-time, full-time. Transitions are checked. The only teleports are marked as renderer cuts.
- **Ball:** gravity, drag, bounces, rolling. Swept-segment checks for contacts and lines. The goal line used is the one actually crossed, at both ends.
- **Possession:** controlled, flight, loose or dead. Control is only gained by physical contact, through first-touch, interception, block, save or claim rolls, plus tackles that poke the ball loose. Passes have no owner in flight. Team phases follow possession.
- **Movement:** persistent velocity and facing, acceleration and braking, speed-dependent turning, arrival, separation, sprint/jog/walk, carry slowdown, fatigue.
- **Decisions:**
  - carrier: utility (expected value) over passes, through balls, crosses, shots, dribbles, hold and clear, with lane-risk, xG and turnover cost; softmax choice and commitment;
  - off-ball roles: receiver, interceptor or chaser by arrival time; presser and covers; keeper rush; markers; supporters; runners; shape.
- **Attributes:** centralised mapping. Every mapped capability is used.
- **Traits:** typed registry, eligibility, caps, counters. Implemented: Quick Burst (acceleration only) and Ball Winner (odds on front-on tackles).
- **Integration:** `LiveMatch` keeps its API (worker, session, stats, commentary, highlights, history and sharing are unchanged). `Frame.cut` and `FrameStore` never interpolate across discontinuities. Highlight and timeline thresholds now use xG.
- **Validation scenarios A–H** on the existing dev route `/lab/match-renderer`.

**Verification** (`scripts/matchcore-analysis.ts`, `tests/matchcore.test.ts`)

| Check | Result |
| --- | --- |
| Sprint 60 m: PAC 95 vs PAC 60 | 7.75 s vs 9.2 s (top speed 8.93 vs 7.45 m/s) |
| Quick Burst at 1 s | 4.97 vs 3.89 m/s; both top out at 7.87 m/s |
| Fatigue after 10 min of sprints | PHY 90 stamina 0.82, PHY 50 stamina 0.73 |
| Missed shots | Correct goal kick at both ends (99.5, 34) and (5.5, 34) |
| Full mirror match | 0 steps over top speed; 0 ball jumps > 2 m without a cut; 0 wrong-end goals, goal kicks or corners; control always gained within reach |
| Determinism | Identical events per seed; identical whether the worker advances 1 s or 120 s at a time |

**Temporary production limitations**
- 11v11 results are not calibrated: Malaysian League mirror matches average about 11 goals and 45 shots, and large quality gaps produce runaway scores (Amateur vs European Elite 0–32 to 0–43, with the weaker side never shooting).
- Not modelled yet:
  - fouls, cards, penalties, free kicks, offside, injuries and added time;
  - woodwork;
  - set-piece routines beyond simple corners and throw-ins.
- Only Quick Burst and Ball Winner have effects. Other playstyles are inert, and their activation counts are zero.
- The DRI effect on sprint turning is small (zig-zag course 18.2 s vs 18.65 s).

**Next phase:** 11v11 team intelligence and calibration — compact defending, goal-side jockeying, line management against balls in behind, build-up under pressure, and balanced results across quality gaps.

## Phase 13 — Calibration audit (done)
- See `MEKAL_XI_CALIBRATION_AUDIT.md`, §18 for the 76 v 51 blowout.
- Measurement script: `scripts/calibration-audit.ts`.

## Phase 14 — Calibration step 1: timing and the throw-in bug (done)

**Changes**
- **Config:**
  - `rules`: `goalCelebration` 4 → 15 s; `deadBallPause` 1.2 → 3 s; `restartMinPrep` kick-off/throw-in/goal kick/corner 2.5/1.5/3/3.5 → 8/7/12/15 s; `restartMaxPrep` 14 → 25 s; `kickoffMaxPrep` 22 → 30 s.
  - `decisions`: `carrierInterval` [0.25, 0.4] → [0.5, 0.85] s; `receiveSettle` 0.25 → 0.5 s; `dribbleCommit` [0.55, 0.95] → [0.9, 1.4] s; new `pressedEarlyDecision` 0.35 s.
- **Logic:**
  - A pressed carrier who is holding the ball (not only dribbling) may decide early.
  - A restart with no pass option in range goes to the nearest teammate (`fallbackRestartPass`). It no longer "clears" the ball off the pitch.
- **Scenarios:** G1/G2 now run 24 s so the goal kick is visible.

**Measured** (`calibration-audit.ts`)

| Measure | Before | After |
| --- | --- | --- |
| League mirror per match (4 seeds) | 10 goals, 43 shots, 1,730 passes, 86 tackles, 103 interceptions, 4,418 carrier decisions | 7 goals, 31 shots, 1,143 passes, 61 tackles, 66 interceptions, 2,620 decisions |
| Restart taken after the ball goes out | 2.8 s | 10–11 s |
| League mirror (matchups) | 7–7 | 4.5–5 |
| Mekal v Amateur | 22.4–0 (blowout seeds) | 18.6–0.6 |
| Mekal v World | 2.5–22.5 | 2–21.8 |
| Key highlights | 3.7–9.8 min | 3.2–7.6 min |
| Extended highlights | 10–19 min | 8.8–16.4 min |

**Continuity checks:** still clean (0 over-speed steps, 0 ball jumps, 0 wrong-end restarts). 14/14 focused tests pass.

**Still open**
- The ball remains in play for 81–84 of 90 minutes, because it only goes out about 21–27 times per match (real: 70+). That is a gap in the football itself, not in timing.
- Mismatches are still far too one-sided. Next steps from audit §18.7:
  - compressed attribute scaling;
  - situation-based tackle commitment and build-up escape;
  - wide parries.

## Phase 15 — Calibration step 2: compressed attribute scaling (done)

**Change**
- New `scaling` in `config/attributes.ts`: `pivotRating` 62; spread physical 0.75, technique 0.5, decision 0.5, goalkeeper 0.5.
- `compress()` in `systems/attributes.ts` applies it per capability group. There is still one attribute mapping, and nothing else changed.

**Why pivot 62.** With the pivot at 70, sides below 70 had every capability pulled upwards, and the League mirror got busier: 103 interceptions and 64 tackles, against 66 and 61 before. With 62 (the Malaysian League benchmark side) that side's level is preserved, and tackles and interceptions drop to 45 and 79. Spread decides the size of gaps; the pivot only decides the absolute level.

**Measured** (4 seeds per cell unless stated)

| Fixture | No compression | Compression, pivot 62 |
| --- | --- | --- |
| Mekal v Amateur | 16.3–0 (seeds 100–103); 19.5–0 (seeds 1500–1503) | 14.3–1.3 (seeds 100–103). At pivot 70: 14.5–0.6 over 10 seeds (1500–1509). |
| Mekal v Malaysian League | 13.3–3 | 10.3–1.8 |
| Mekal v European Elite | 2.5–13.3 | 2.5–9 |
| Mekal v World | 2–21.8 | 3.8–13.3 |
| Mekal v Asian All-Stars | 7.8–7.3 | 6.5–3.8 |
| League mirror | 4.5–5 | 4.3–4 |

- **Pace still visible:** PAC 95 vs PAC 60 runs 60 m in 8.05 s vs 9.2 s.
- **Checks:** continuity is clean; 14/14 focused tests pass.

**Limitations**
- About a 25–40% cut in mismatch margins. Mismatches are still decided by 5+ goals in most matches. Samples are small: differences of 2–3 goals between cells are within seed noise.
- League mirror activity on seeds 1–4: 10.8 goals, 34.5 shots, 1,322 passes. That is above the ~7 goals measured after step 1, which may partly be noise.
- **Next** (audit §18.7, items 3–4):
  - situation-based tackle commitment;
  - expected-value clearances and long balls for escaping pressure;
  - wide parries.

## Phase 16 — Gameplay presentation and match centre (done; visual quality not manually verified)

### Movement presentation

**Cause [confirmed]:** not the simulation and not interpolation. Rendered speed equals engine speed: in the sprint scenario at 0.2 s frames, 8.57 vs 8.58 m/s and 7.48 vs 7.47 m/s. After 6 s PAC 95 has run 42.7 m and PAC 60 36.4 m. Three things combined:
1. **Time-based leg animation.** The run cycle was `0.48 s / clamp(speed/6, 0.8, 1.5)` and the walk cycle a fixed 0.66 s. Ground covered per cycle swung from 0.33 m (legs moving while barely moving: "running in place") to 2.9 m (feet sliding).
2. **Camera pinned to the ball.** The follow camera was lerped onto the ball, so the carrier stayed fixed on screen and only the legs showed speed.
3. **Position rounding.** Frames rounded positions to 0.1 m, adding up to ±0.5 m/s of visible speed noise.

**Changes**
- **Stride-locked locomotion:**
  - `FrameStore` precomputes each player's cumulative distance per frame (`distance(slot, t)`), with jumps across cuts ignored.
  - The animator picks idle/walk/run from rendered world-space speed and advances walk/run frames by distance: one walk cycle per 1.5 m, one run cycle per 3.3 m.
  - A PAC 95 sprinter at 8.6 m/s runs 2.6 cycles/s; PAC 60 at 7.55 m/s runs 2.3. The difference shows as ground covered, not just faster legs.
  - Action animations (pass, kick, tackle, dives, celebrations) are unchanged and still timed to engine contact.
- **Camera:**
  - The follow camera has a deadzone (32% × 28% of the view) and zooms out a little (fit × 2.1, max 2.1), so runners visibly cross the screen. *The deadzone caused a regression and was replaced in Phase 16a.*
  - The frame-rate-dependent "lead" term was removed. Tactical mode shows the whole pitch; goals focus on the scorer.
- **Precision:** frames are stored at centimetre precision (`simulation/live/frames.ts`).
- **Config:** all of this is in `src/highlights/presentation.ts` (`locomotion`, `camera`, `traitBadges`).

### Genuine trait events
- **Contract:**
  - New event type `trait`, carrying `trait: { id, related: 'tackle' | 'sprint', result: 'success' | 'failure' | 'applied', decisive }` (`matchcore/types.ts` `TraitEffect`, `simulation/live/types.ts`).
  - "Applied" and "succeeded" are separate. `decisive` means the outcome would have been different without the trait.
- **Ball Winner** (`actions/tackle.ts`):
  - Every front-on tackle the trait acts on emits a `trait` event with its real result.
  - The tackle event credits Ball Winner only when decisive (the roll landed between the base and the boosted chance), so report counters no longer over-credit.
- **Quick Burst** (`systems/movement.ts`):
  - **Trigger fixed (audit bug):** it is now a genuine sprint start from below 3 m/s, not every urgency change.
  - **Reported** only when the burst gains at least 1.5 m on the nearest opponent within 6 m while the player is involved in play (carrying, running, receiving, chasing or intercepting).
  - New config in `config/traits.ts`: `markerRadius`, `separationGain`.
- **Measured** (one Mekal v Asian All-Stars match):
  - Quick Burst: 43 reported bursts.
  - Ball Winner: 6 decisive wins, 8 non-decisive wins, 11 failures.
  - No duplicate commentary for the same action. Identical events whether the worker advances 1 s or 120 s at a time.
- **Traits supported in presentation:** Quick Burst and Ball Winner, the only traits with engine effects. The other 28 still have no MatchCore effect (see the calibration audit §7) and are never shown.

### On-pitch indicators and commentary
- **Indicators:**
  - Come only from `trait` events: a won tackle (decisive ones have higher priority) or a reported burst. Failures show nothing.
  - One per player and trait at a time, at most 3 on screen, highest priority and newest first.
  - Visible 1.8 s with fade in and out computed from playback time (`stage.ts` `visibleBadges`). They never appear before their event, and skipped periods don't produce bursts of old icons.
  - Drawn at a constant on-screen size (22 px) at any zoom, using the existing playstyle icons. The player's name shows while an indicator is visible.
- **Commentary** (`match/commentary.ts`):
  - A decisive Ball Winner tackle gets one trait-flavoured line on the tackle itself.
  - A reported Quick Burst gets its own line ("… bursts clear of …").
  - Lines carry the trait icon and name.

### Match centre (`components/match/LiveMatchView.vue`)
- **Desktop layout:** viewport-filling grid with a scoreboard across the top, a large pitch, a 360 px information panel on the right, and the playback bar under the pitch. The panel scrolls on its own; the page does not.
- **Scoreboard:**
  - Mekal crest; the opponent gets a monogram ring in its kit colour, not an invented logo (`TeamInfo.colour`, from the existing kit choice).
  - Prominent score, clock, phase (kick-off, first/second half, paused, replay, half-time, full-time), and goal scorers.
  - Added time is not shown because it is not simulated.
- **Progress strip:** match progress with real goal and substitution markers; a goal marker replays its highlight. No momentum graph, since no momentum data exists.
- **Playback bar:** play/pause, skip, speed 1×/2×/4×, viewing mode (Result, Key, Extended, Full), camera (Follow, Tactical), fullscreen, Manage team. Segmented controls replace the native select.
- **Information panel:**
  - Commentary with a hierarchy: goal lines highlighted, major moments in full contrast, trait lines with icon, routine play quieter.
  - Stats with comparison bars, recorded stats only (fouls are noted as not simulated).
  - Key events with goal replays.
  - Mekal XI tab with stamina and live ratings.
- **Management drawer:** unchanged functionality; "Back to the match" closes it and resumes.
- **Transitions:** a brief goal card on the pitch; a half-time card with key stats and management shortcuts; a full-time result card with crests, score, scorers and a prominent "Match report" button.
- **Mobile (≤ 900 px):** sticky compact scoreboard (abbreviations), 16:10 pitch, wrapping controls, information panel below; the match body scrolls (`MatchCentre.vue`).

### Checks
Typecheck (app and scripts), production build, 14/14 focused tests, continuity checks (0 over-speed steps, 0 ball jumps, 0 wrong-end restarts). Visual quality and responsive layout have **not** been checked in a browser.

### Known limitations
- Only two traits have engine effects, so only two can ever appear.
- The lab scenarios don't pass trait icons, so indicators are only visible in real matches.
- A player's stride length is the same at every pace.
- Fouls, cards and added time are not simulated, so the scoreboard and stats don't show them.

## Phase 16a — Camera regression fix (done; not yet checked by eye)

**Regression:** after Phase 16 the follow camera visibly jumped instead of moving smoothly.

**Root cause [confirmed]:** the Phaser deadzone added in Phase 16.
- **Wrong units.** `camera.setDeadzone` takes *world* pixels, but it was sized from *screen* pixels. At the follow zoom (~2.1) the "32% × 28%" box covered about two-thirds of the visible pitch.
- **Stop-start motion.** The camera stood still while the ball was inside the box, chased only the overshoot when it left, and stopped dead when it re-entered. Every pass or shot became a lurch and a halt.
- **Edge jitter.** Phaser re-centres the deadzone on the previous frame's midpoint, adding oscillation at its edge.
- **Frame-rate dependence.** The per-frame lerp (0.09) behaved differently at different frame rates.

The simulation, frame interpolation, highlight logic, zoom, resize handling and session state were not involved. Nothing in the UI recreates the camera, and playback speed only changes how fast the interpolated target moves.

**Fix**
- Removed the Phaser deadzone.
- **New `src/highlights/cameraFollow.ts`:**
  - The camera centre glides after the interpolated rendered ball, using exponential easing in real seconds (`timeConstant` 0.32 s). It looks the same at any frame rate.
  - It trails a sprint by about speed × 0.32 s, so runners still visibly move across the screen.
  - It snaps only when the target jumps more than 20 m between rendered frames within the same camera mode (a cut between highlights or restarts). Switching between follow, tactical and goal-focus modes glides.
- **Single smoothing stage:** Phaser follows the smoothed point exactly (`startFollow` lerp 1).
- **Config:** `PRESENTATION.camera.follow` in `src/highlights/presentation.ts`. The `lerp` and `deadzone` keys were removed.

**Measured** (first 10 minutes of a seeded League mirror; rendered ball sampled at 60 and 144 fps; Phaser's deadzone logic replicated for the old model)

| Metric | Old | New |
| --- | --- | --- |
| Abrupt stops (moving > 2 m/s → still < 0.2 m/s within 3 frames) | 5 (60 fps), 7 (144 fps) | 0 at both |
| Worst camera acceleration outside cuts | 812 m/s² (60 fps), 4,675 m/s² (144 fps) | 83–84 m/s² at both |

**Not changed:** gameplay, attributes, ball physics, balance and the UI layout.


## Phase 17 — Gameplay experience redesign (done; not yet checked by eye)

The live match is now one persistent shell modelled on the three reference screens: match overview between highlights, full-pitch gameplay during them, and a Tactics & Formation workspace. MatchCore, balance, attribute formulas, traits, assets and Supabase are unchanged.

### Components (`src/components/match/`)
- **`LiveMatchView.vue`** — the shell: header, one content area, timeline, control bar. Always fills the viewport on desktop (no page scroll, no permanent commentary sidebar, no site navigation).
- **`MatchScoreboard.vue`** — title ("Mekal XI" / "Tactics & Formation"), crest, team names, score box, opponent monogram in its kit colour, scorers under each team, orange `mm:ss` clock with "1st Half" / "2nd Half" / "Paused" / "Replay" / "Half-time" / "Full-time". Compact form during gameplay.
- **`MatchOverview.vue`** — "Match Overview" with "Waiting for next highlight…" while play is fast-forwarded; Match Stats (possession, shots, on target, corners, pass accuracy) with home/away bars in the two kit colours; Current Formation mini pitch from the live slots; Live Commentary with goal rows tinted by team colour and trait rows showing the trait icon and name.
- **`CommentaryOverlay.vue`** — broadcast caption over the pitch (slanted dark bar, orange edges, team colour on goals, trait icon + name).
- **`MatchTimeline.vue`** — 0' / 45' / 90' track, progress knob, goal (ball), substitution and red-card markers; goals with a highlight window replay on click.
- **`MatchControls.vue`** — orange play/pause, skip, 1× / 2× / 4×, viewing-mode select (Instant / Key / Extended / Full), camera select (Follow / Tactical), fullscreen while the pitch is shown, orange "Tactics & Formation".
- **`TacticsWorkspace.vue`** — tabs Formation & Tactics / Substitutions / Set Pieces; Team Instructions (preset + the five instruction rows) and a substitutions list with stamina in the side column; "Return to Match" and "Apply Changes".
- **`FormationPitch.vue`** — shared vertical pitch with shirt markers (overview, current and preview pitches).
- **Logic:** `src/match/formationPlan.ts` (assignment planner, pure) and `src/match/matchClock.ts` (`mm:ss`, match fraction).

### State transitions
- **Content shown:** the pitch when `mode === 'full'`, or while a highlight or replay plays; otherwise the overview. Half-time and full-time cards sit over either. Loading shows the overview.
- **Kick-off:** key/extended start on the kick-off highlight (pitch); full starts on the pitch; instant goes straight to full-time.
- **Highlight starts/ends:** the session's `phase` flips between `highlight` and `simulating`; the shell swaps layers in the same frame. No timers or fades that could hide the start of a highlight.
- **Half-time:** card with score and three stats, "Tactics & Formation" and "Start second half".
- **Full-time:** final card with scorers and "Match report". The workspace closes itself if the match ends or fails.
- **Workspace:** opening it pauses the session and records whether it was running; closing it (Return or a successful Apply) resumes only in that case. Mode, speed and camera are never touched, so play continues exactly as before. The timeline and control bar are hidden while it is open (it has its own footer); the header switches to "Tactics & Formation · PAUSED" with the frozen clock.
- **Goals:** the goal card appears when playback reveals the goal (never ahead), as before. Substitutions and formation changes show up in the commentary and on the timeline when they happen in the match.
- **Exit:** unchanged (the back arrow asks MatchCentre to close).

### Camera
The Phaser viewport is mounted once for the whole match and never destroyed. The overview, workspace and break cards are opaque layers above it, so the renderer, its camera controller and the `cameraFollow` glide keep running underneath. Returning to the pitch therefore continues from the current camera position with no reset, new session or dropped frames. The previous `dimmed` flag is no longer used, because the overview now covers fast-forwarded play.

### Animation sync
Unchanged from Phase 16/16a: frames come from `session.renderFrame()`, interpolated by `FrameStore`, stride-locked animation, single smoothing stage for the camera.

### Commentary and trait presentation
- `SessionView.time` (playback or replay time) and `CommentaryLine.t` let the overlay show only lines with `t ≤ time`. It can never run ahead of the pictures, and a replay that jumps back hides a later caption at once.
- **Captions:** a caption stays up for 4.5 real seconds unless replaced, and lines older than 12 match seconds are ignored. In Full match mode routine lines (passes, throw-ins…) are filtered out unless they carry a trait. During highlights every revealed line is eligible.
- **Traits:** every trait shown comes from a genuine `trait` event (`MatchEvent.playstyles`, filled from `TraitEffect`); nothing is inferred. The on-pitch badges above players are the Phase 16 renderer badges.

### Formation management logic (`src/match/formationPlan.ts`)
- **`proposeAssignment(formation, players)`** is a Hungarian assignment (`solveAssignment`, now exported from `squadSelection.ts`) over slots × the current eleven.
  - **Score:** effective rating at the slot (squad-builder `positionFit` and multipliers), plus the auto-pick fit bonus, plus a small bonus for keeping the same position.
  - **Penalties:** −100 for fits the squad builder never auto-picks. −1000 for a keeper outfield or an outfielder in goal.
  - Players are sorted by id, so the result never depends on array order. A safety net fills any empty slot, so nobody is dropped.
- **`currentAssignment`** maps the arrangement on the pitch to the current formation's slots (nearest slot, same position preferred). Re-selecting the current formation therefore previews exactly what is on the pitch.
- **Manual changes:** `swapSlots` swaps two players (pick two shirts on the preview). `describePlan` gives fit, base and effective rating and the previous position for each slot. `suitabilityWarnings` lists everyone outside a natural/secondary position. `isCompletePlan` checks that all eleven appear exactly once.
- **Drafts:** formation, assignment, instructions, set-piece takers, new substitutions and cancellations of queued substitutions are all drafts. Return discards them.
- **Apply:** goes through the existing command path (`session.command`), in this order: cancellations → `formation` (slots keyed by player with position and squad-builder coordinates) → `tactics` → `takers` → `substitute`. Any rejection is shown and the workspace stays open.
- **Movement:** LiveMatch only changes formation targets, so players walk to the new shape (tested).
- **Substitution limits:** read from the new `SUBSTITUTION_RULES` in `live/types.ts`, which LiveMatch also uses. No counts are hard-coded in the UI; the LiveMatch error text now uses the constant too.

### MatchCore / live integration
- `PlayerLive` gains `slotX` / `slotY` (squad-builder coordinates), and LiveMatch keeps them for every slot (initial lineup, formation changes, substitutes inheriting a slot). The overview and workspace draw the real shape.
- `SessionView.time` and `CommentaryLine.t` added. No engine changes.

### Verification
- `npm run typecheck` is clean and `vite build` succeeds.
- `npm test`: 78 / 78 pass. The 8 new tests are in `tests/formationPlan.test.ts`:
  - all eleven exactly once in every formation, keeper in goal
  - no outfield keeper
  - the current formation previews unchanged
  - assignment follows fit, not list order
  - CM with CAM secondary moves to CAM in 4-2-3-1
  - swaps don't mutate the active plan, and swapping back restores it
  - planning works with a substitute who has no recorded spot
  - a live match accepts the plan, every slot updates, and no home player exceeds 12 m/s between continuous frames (no teleport)
- No browser automation or screenshot testing, as requested.

### Known limitations
- Visual quality, spacing and responsiveness have not been checked by eye yet.
- **Removed from the live screen:** the old Key events list and the squad tab with match ratings. Ratings still appear in the match report; key events live on the timeline.
- **Swap drafts after a stoppage:** a substitution that happens while the workspace is open re-plans the draft for the new eleven, so manual swaps made before it are lost.
- Fouls, cards and added time are still not simulated, so the timeline never shows cards in practice.
