# Mekal XI — Gameplay Forensic Audit

Read-only audit, 1 Dec 2026. No application logic, UI, assets, dependencies or Supabase were changed.

**Evidence base**
- The library's original TypeScript-compiled source, recovered from `node_modules/@bleckert/football-simulator/dist/index.js.map` (`sourcesContent` → `RealTimeEngine.js`). Library line numbers below refer to that file. Minified equivalents are in `dist/index.js`.
- Two headless diagnostics, added for reproduction only:
  - `scripts/diagnostics/trace-gameplay.ts`
  - `scripts/diagnostics/shots-gameplay.ts`
  - Both drive `LiveMatch` one 0.25 s tick at a time: Malaysian League XI (home) v Asian All-Stars (away), Balanced v Balanced, fixed seeds.

```
node --no-warnings --import ./tests/register.mjs scripts/diagnostics/trace-gameplay.ts 7 11 23
node --no-warnings --import ./tests/register.mjs scripts/diagnostics/shots-gameplay.ts 1 2 3 4 5 7 11 23
NO_INTERP=1 node --no-warnings --import ./tests/register.mjs scripts/diagnostics/shots-gameplay.ts 1 2 3 4 5 7 11 23
```

Labels used below:
- **[C]** Confirmed by code and by measurement.
- **[H]** Hypothesis: plausible, but not measured.

---

## 1. Confirmed root causes (ranked)

| # | Symptom | Root cause | Layer |
| --- | --- | --- | --- |
| 1 | "Shoots backwards towards midfield" | **[C]** Misses at the x = 0 goal are restarted at the **opposite end** as a corner for the **defending** team. See §2.1. | Project hook plus library boundary bug |
| 2 | Same symptom, on every goal | **[C]** A goal resets the ball and all 22 players to kick-off **inside the same tick**. The frame after the shot already shows the ball on the centre spot, so playback slides the ball ~50 m back to midfield. See §2.2. | Library behaviour, unhandled by the project |
| 3 | Unnatural movement, players "jumping" | **[C]** Every restart teleports the taker and moves nearby players. The renderer interpolates straight across these jumps, so players slide 10–60 m in 0.25 s. | Library plus renderer |
| 4 | Runs at goal end in odd finishes | **[C]** 46% of shots (126 / 272) are taken **from the goal line itself** (< 1 m). Carriers dribble straight at goal, stop on the byline and then shoot or cut back from inside the goal mouth. | Library decision model |
| 5 | Poor off-ball movement, clustering | **[C]** Off-ball targets are fixed role slots plus small shifts. Every opponent within the press radius (~15–18 m) runs **straight at the carrier**. No space or lane evaluation. | Library decision model |
| 6 | PAC feels flat | **[C]** PAC does change top speed (PAC 95 is +48% over PAC 60). But movement has no acceleration, no velocity state, no turning cost and no dribbling penalty, and players rarely run at top speed. The difference shows up as slightly faster sliding, not as outpacing. | Library movement model |

None of these is a renderer coordinate problem. **[C]** `phaserRenderer.ts:28` maps metres linearly to stadium pixels with no inversion, and every rendered position equals the engine frame it came from.

---

## 2. Backwards shooting: trace and cause

### 2.1 Wrong-end corner after a missed shot (primary cause)

**Chain of code**
1. The library's `startShot` (RealTimeEngine.js:1208) aims at `goalCenterAgainst(side)`. Its direction is correct in both halves. The diagnostics found 0 shots aimed away from the attacked goal; 42 of 107 had origin x equal to target x because the shooter stood on the goal line.
2. The ball moves up to 8.5 m per tick (34 m/s). The project's `MekalEngine.interpolateToGoalLine` (`src/simulation/engines/mekalEngine.ts:272`) then pulls the ball back to the crossing point and sets **`ball.x = 0` exactly** for a team attacking −x.
3. The library's `detectShotOutcome` (l.1872) correctly treats `x <= 0` as crossed. On a plain miss it calls `prepareGoalLineRestart` (l.749):
   - `goalLineX = ball.x < 0 ? 0 : pitch.length`. Because `0 < 0` is false, the goal line becomes **105**.
   - `attackingSideForGoalLine(105)` is the team that was **defending**. Since the last touch was not theirs, they get a **corner at (105, 0) or (105, 68)**.
4. The ball, taker and nearby players are teleported to the far corner flag. The corner is taken on the next tick, into the wrong box.
5. `LiveMatch.frame()` (`src/simulation/live/liveMatch.ts:211`) records that tick. `FrameStore.sample` and `stage.ballAt` (`src/match/stage.ts:88`) interpolate linearly between the shot frame and the corner frame. On screen, the ball leaves the shooter towards goal and then flies through midfield to the other end.

**Why it is asymmetric**
- At the x = 105 goal, `ball.x` is 105 or more, so the check takes the correct branch.
- Only the team attacking towards x = 0 is affected: the **away side in the first half and the home side in the second half**. That matches the "half-time direction" suspicion.

**Measured over 8 seeds** (`shots-gameplay.ts`; restarts emitted in the same tick as a `miss`):

| Run | Corners after a miss | Wrong end and wrong team | Goal kicks after a miss | Wrong |
| --- | --- | --- | --- | --- |
| As shipped | 92 | **69** | 77 | 0 |
| `NO_INTERP=1` (project interpolation disabled) | 85 | **46** | 122 | 0 |

- The library bug exists on its own: shots taken from exactly x = 0 (finding 4) have no x velocity and stay at 0.
- The project's interpolation turns **every** ordinary miss at the x = 0 goal into the same bug.

**Shot trace, seed 7** (`trace-gameplay.ts`). The rendered column runs: frame before the outcome → interpolated point halfway → outcome frame.

| Time | Shooter | Team / attacks | Player = ball origin | Intended target | Engine result | Rendered ball | Events |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 53.8 s P1 | away:asian-all-stars-10 | away / −x | (9.1, 40.3) | (0, 29.1) | miss → ball (105, 0) | (3.8, 33.7) → **(54.4, 16.9)** → (105, 0) | #34 shot, #35 miss, #36 corner(goal_line), #37 corner(far_post) |
| 479.8 s P1 | away:asian-all-stars-3 | away / −x | (5.5, 52.8) | (0, 40.6) | miss → (105, 68) | (2, 45.1) → **(53.5, 56.6)** → (105, 68) | #332–#335 |
| 610.5 s P1 | away:asian-all-stars-7 | away / −x | (0, 33.8) | (0, 30.3) | miss → (105, 0) | (0, 33.8) → **(52.5, 16.9)** → (105, 0) | #414–#417 |
| 1243.3 s P1 | home:malaysian-league-9 | home / +x | (105, 34) | (105, 36.2) | miss → goal kick (99, 34) | (105, 34) → (102, 34) → (99, 34) | #834–#837 (correct end) |

### 2.2 Goal resets inside the scoring tick

- **What happens:**
  - `detectShotOutcome` → `resetForKickoff` (l.534) moves the ball to (52.5, 34). `resetPlayersToFormation` (l.877) moves all 22 players to their kick-off slots. Both happen before the tick's snapshot.
  - **[C]** In 21 of 21 goals, the goal-tick frame shows the ball on the centre spot; it never shows the ball at the goal line.
  - The jump from the frame before is 50–52 m.
- **Trace (seed 7):**
  - 236.3 s: away shot from (20.2, 42.3) towards (0, 35.2).
  - Frame before the goal: ball at (4.3, 36.7).
  - Goal frame: (52.5, 34).
  - Rendered halfway: (28.4, 35.4), i.e. moving back up the pitch.
- **Why it is visible:** the goal highlight window runs 7 s after the goal (`src/match/highlights.ts:44`). The slide back, the 22 players gliding to their kick-off slots and the celebration, which now plays in the centre circle, are all shown.

### 2.3 Other backward ball snaps (minor, confirmed)

- **Save:** the ball moves from the goal line to the keeper's position, up to 9.3 m, in 4 of 17 one-on-one saves.
- **Spill:** the ball is placed 2 m in front of the keeper, up to 16 m away.
- **Interception, tackle and claim:** the ball snaps to the new owner (`ball = owner position`). There were 23 jumps of more than 9 m in ticks with a `possession_change`.

### 2.4 Checked and not at fault

- Attack direction per period (l.2948).
- Goal coordinates (l.2961).
- Shot target calculation.
- Engine → Phaser mapping.
- Event ordering: the canonical ids are monotonic and the outcome follows the shot.
- Highlight look-back: windows only cut between periods. They do not cause in-window jumps.

---

## 3. Pipeline ownership

| Stage | Owner | Authoritative for |
| --- | --- | --- |
| Decisions (`decidePlayerIntents`, l.891) | Library; project hooks adjust probabilities | Intent type and target, recomputed for **all 22 players every 0.25 s** |
| Action selection (`resolveBallAction`, l.1146) | Library | Pass, shot or dribble |
| Execution and probability (`startPass` / `startShot`, `detect*`) | Library plus `MekalEngine` overrides | Outcome rolls, ball velocity, possession |
| Movement (`movePlayersAndBall`, l.1240) | Library | Player x/y and ball x/y |
| Restarts and kick-off (`prepareRestart`, `placePlayersForRestart`, `resetForKickoff`) | Library | **Also writes positions directly (teleport)** |
| Goal-line correction | **Project** (`interpolateToGoalLine`) | Writes ball x/y |
| Frames (`LiveMatch.frame`) | Project | Copy of the state after the tick; ball height derived for display |
| Canonical events, stats | Project | Ids, classification; no positions |
| Highlights, `MatchSession` | Project | Which time ranges are played |
| `FrameStore` and stage | Project | **Linear interpolation of positions, including across teleports**; facing from velocity; animation cues |
| Phaser | Project | Pixels only |

- **Positions are written by four places inside one tick:** movement, restarts, goal reset, and the project's goal-line interpolation.
- **[C]** Nothing marks a frame as discontinuous, so the renderer cannot tell a teleport from a run.
- **[C]** The renderer invents no outcomes or trajectories. The only things it adds are:
  - ball height, a parabola derived from origin and target in `liveMatch.ts:220`;
  - linear interpolation between frames.

---

## 4. Movement model

| Property | Present? | Notes |
| --- | --- | --- |
| Position | Yes | x/y in metres |
| Velocity | **No** (players) | Positions step straight towards the target; nothing persists between ticks |
| Acceleration | **No** | The `acceleration` attribute only adds to **top speed** (`playerSpeed`, l.2863) |
| Facing | **No** | Derived by the renderer from displacement |
| Movement target | Yes, per tick | `currentIntent.target`, rebuilt every 0.25 s. Same-intent targets moved > 5 m between ticks only 0.2% of the time, so the targets themselves are not erratic. |
| Current action | Yes | Intent type plus `actionCooldown` |
| Max speed | Yes | `(3.2 + pace·2.4 + accel·1.2) × stamina(0.55–1) × 1.12 for "intense" intents × injury` |
| Stamina | Yes | Drain depends on intent and tactics only; **the stamina attribute is never read** (see §7) |
| Formation responsibility | Yes | Role slot plus a ball-side shift (`updateTacticalTargetPositions`, l.853) |

- **Continuous vs. jumping.** In open play, movement is continuous. **[C]** There were 0 player jumps of more than 3 m per tick in ticks without events. All jumps (≈ 620 over 3 matches) happen in restart, kick-off and goal ticks: for example, 146 at goal + kick-off and 112 at foul + free kick.
- **Direction changes and dribbling.**
  - Direction changes are instant and free.
  - The ball carrier moves at full speed ×1.12, the same as a presser: carrying the ball costs nothing.
  - The ball is glued to the carrier: there are no touches and no loose-ball moments while dribbling.
- **[C] Carrier path.** The dribble target is always `x + 8·direction` with a slight pull towards the centre (l.956). Carriers moved forward in 93.6% of carrier ticks and spent 7.2% of possession on the byline. This is the run-at-goal half of the reported symptom.
- **[H] Stationary or clustered players.** Not reproduced as stated:
  - only 5.5% of player-ticks are stationary;
  - the mean distance to the nearest teammate is 9.9 m.
  - What does reproduce: an average of 6.5 players are within 10 m of the ball and ~18% of all intents are `press` (about 4 players at once). Each of them targets the carrier's exact position, which reads as swarming.
  - Missing evidence: a recording of the specific moments the tester saw.

## 5. Football intelligence

| Decision | Mechanism | Spatial? |
| --- | --- | --- |
| Shoot | Per-tick random roll inside 21 m (25 m for midfielders). Chance 0.3–4.5% per tick, from distance band, finishing, composure, nearest-opponent pressure and lateral angle. | Partly. No keeper position, blockers or visible-goal check. The low per-tick chance lets carriers reach the byline before the roll succeeds (finding 4). |
| Pass or not | Per-tick roll `0.12 + tempo·0.22 + style` (shifted −0.14 by the project) | No. Independent of space or danger. |
| Who to pass to | Scores every teammate: forward value, distance from the receiver to their nearest opponent, distance, route bonus, + random 0–4 | Partly. **No passing-lane check at selection**; lanes only affect the interception roll afterwards. |
| Dribble | The default when no roll fires; always straight at goal | No opponent avoidance |
| Cross / cutback | Route chosen by zone. On the byline, 915 of 916 passes are cutbacks. | Zone-based |
| Supporting runs | Fixed by role: overlap, underlap, attack_box, forward run, drift wide, support, drop between lines | Fixed targets relative to the carrier or role; no space search |
| Press | Every opponent inside `pressDistance` (≈ 7 + press·0.16 + …) runs at the carrier | Distance only; no cover or shadow |
| Mark / track | Defenders within 22 m use `track_runner`; midfielders use `cover_passing_lane` | No marking assignment; the `marking` attribute is unused |
| Intercept | A roll while the ball passes near a defender (anticipation, positioning, pass quality) | Spatially gated, probabilistic |
| Recover | `recover_shape` back to the slot; the closest player chases a loose ball | Yes, simple |

**Verdict [C]:** decisions use real coordinates for gating, but the choices themselves are probability rolls with fixed targets. Space, lanes, the defensive line and teammate availability are not evaluated. Shape in and out of possession is a role-slot template shifted by ball position.

## 6. Ball model

| Property | Present? |
| --- | --- |
| Position, 2D velocity, friction (0.985 per tick) | Yes |
| Height | No. Derived for display in `liveMatch.ts` |
| Owner | Yes. The ball **copies the owner's position** every tick |
| Intended receiver and destination | Yes (`activeBallAction.targetPlayer` / `target`) |
| Action state | Yes (`pass` / `shot` with route, quality, ETA) |

- Passes and shots travel continuously during flight. **[C]** 0 shots were aimed the wrong way.
- Interceptions are rolled while the ball is near a defender. They are spatially plausible, but the ball then **snaps** to the interceptor.
- Restarts, goals and saves move the ball discontinuously (§2).

## 7. Attribute effectiveness

**Counting attribute reads** in `RealTimeEngine.js`:
- **Read:**
  - `pace` and `acceleration` (speed only);
  - finishing, longShots, composure, technique (shots and passes);
  - passing, crossing, dribbling (tackle duel only);
  - tackling, positioning, anticipation, heading, jumpingReach, strength, aggression, bravery, decisions;
  - keeper: reflexes, handling, oneOnOnes, rushingOut.
- **Never read for outfielders:** agility, balance, vision, marking, offTheBall, flair, teamwork, workRate, concentration and **stamina**. `ratingAverage()` blends some of these, but it is used only for the keeper's save chance.

| Mekal | Physical | Decision | Execution | Unused or cosmetic |
| --- | --- | --- | --- | --- |
| PAC | **Top speed** (pace + acceleration) | — | — | No acceleration phase |
| SHO | — | Shoot roll (finishing, composure; tiny, ≤ +1% per tick) | Shot quality; penalties | — |
| PAS | — | — | Pass quality (passing, technique); crossing | `vision` unused; target choice ignores PAS |
| DRI | — | — | Carrier side of the tackle roll (−0.06 at most); first touch | `agility` and `balance` unused; no effect on carry speed or evasion |
| DEF | — | Press radius is tactical, not DEF-based | Tackle chance, interception chance | `marking` and `concentration` unused |
| PHY | — | — | Aerial duels, foul and booking risk (aggression) | **`stamina` is never read: fatigue does not depend on PHY.** The Phase 2 audit's claim is invalid. |
| GK | — | — | Save chance uses `ratingAverage()` (mostly DIV/HAN/REF/SPD blend); claims, sweeping | Fixed spill rate |

**Can PAC 95 outrun PAC 60?** **[C] Yes, physically**, under equal conditions:

| Intent | PAC 60 | PAC 95 |
| --- | --- | --- |
| Normal | 4.5 m/s | 6.6 m/s |
| Press / dribble | 5.0 m/s | 7.4 m/s |

- At 55% stamina, PAC 95 drops to 4.1 m/s.
- Observed open-play speeds, median / 90th percentile:
  - PAC < 65: 2.9 / 4.4 m/s;
  - PAC 75–84: 3.6 / 5.6 m/s.
- **Why the difference is hard to see:**
  - Players are capped below real sprint speeds (8–9 m/s).
  - Targets are usually close, so players arrive early and idle.
  - There is no acceleration, so a slower player is never left behind off the mark.
  - Carriers are not slowed by the ball.
  - Chases are rare because the ball is glued to its owner.
  - The run animation rate is capped at 0.8–1.5× (`src/highlights/animation.ts`), so sprite cadence barely differs.

## 8. Library suitability

- **Classification: hybrid simulation.** It is a 2D spatial, tick-based agent model whose actions are resolved by probability rolls. It is not a physics or steering simulation, and not a pure event generator.
- **Strengths:**
  - deterministic and incremental;
  - a complete rules layer: fouls, cards, set pieces, injuries, substitutions, added time;
  - routes and chance quality.
- **Limits for believable continuous play, all in the core:**
  - no velocity or acceleration;
  - per-tick re-decision by rolls;
  - fixed run templates;
  - teleporting restarts;
  - an in-tick goal reset;
  - the goal-line boundary bug.
- **Project coupling:** `MekalEngine` reaches into **private** methods of a pinned, minified package through an `EngineInternals` cast. Fixing the core means overriding `decidePlayerIntents`, `movePlayersAndBall`, the restart placement and `detectShotOutcome`, which is most of `tick()`.

| Option | Fixes 1–3 | Fixes 4–6 | Maintainability |
| --- | --- | --- | --- |
| A. Retain and repair | Yes, small hooks | Only by overriding most private internals | Poor: fragile private overrides; upstream changes break silently |
| B. Retain the rules, replace movement and decisions | Yes | Yes | Medium: two models share one mutable state, and the library still teleports during restarts |
| **C. Lightweight custom spatial core behind the existing `LiveMatch` contract** | Yes | Yes | **Best:** the project owns every position writer; the rules being reused are small |

**Recommendation: C, staged.** First apply the P0 fixes to the current engine so testing can continue. Then build a project-owned core that keeps the `Chunk` / `Frame` / `MatchEvent` contracts, so stats, highlights, stage, commentary and Phaser stay unchanged. Keep the library as a reference and as an A/B baseline until the new core matches its calibration. Phaser stays.

## 9. Retain / replace

- **Retain:**
  - the `LiveMatch` API and worker protocol;
  - canonical events and `stats.ts`;
  - highlight selection;
  - `MatchSession`;
  - `FrameStore` (plus a discontinuity flag);
  - the stage's animation cues;
  - the Phaser renderer;
  - attribute and squad adapters (their outputs will need re-targeting);
  - playstyle tuning values;
  - the tactics model;
  - the seeded RNG;
  - the diagnostics.
- **Replace:**
  - player movement (velocity, acceleration, turning, carry penalty);
  - decision-making (utility scoring over space, lanes and goal view, with commitment times);
  - restart and kick-off staging (players walk into place during a dead-ball phase);
  - goal-line and outcome resolution;
  - ball possession (touches instead of gluing).
- **Remove once replaced:** `MekalEngine`'s private-method overrides.

## 10. Recovery architecture

```
Worker: LiveMatch (unchanged API)
  └─ MatchCore (project)  fixed 0.1 s physics step, 0.25 s frame output
       ├─ Rules        restarts, fouls, cards, subs, clock (ported from the library's behaviour)
       ├─ Brain        per player: utility(options) with 0.5–1.5 s commitment
       │               on ball: shoot (xG with keeper and blockers), pass (lane-safe), carry (space), cross
       │               off ball: role zone + space finding + marking assignments + press triggers
       ├─ Motion       velocity, acceleration from PAC, max speed from PAC × stamina(PHY), turn rate (DRI), carry penalty
       └─ Ball         owner touches, flight with height, interception by lane geometry
  Frame { …, cut?: true } marks discontinuities; dead-ball phases are simulated, not jumped
Main: FrameStore (no interpolation across `cut`) → Stage → Phaser
```

## 11. Prioritised repair plan

| Priority | Fix | Where |
| --- | --- | --- |
| **P0** | Use the side-aware goal line on misses: stop clamping to exactly 0 and 105 (e.g. leave the ball beyond the line), or decide the goal line from `goalCenterAgainst(action.teamSide)` | `mekalEngine.ts` (`interpolateToGoalLine` / `detectShotOutcome`) |
| **P0** | Hold a dead-ball phase after a goal (ball in the net for 2–3 s, players jog back) before resetting for kick-off | Engine hook |
| **P0** | Mark discontinuous frames (restarts, kick-off, goal) and cut instead of interpolating | `liveMatch.ts` `frame()`, `stage.ts` `FrameStore` |
| P1 | Stop carriers at about 6 m from the byline: force a shot, cross or cutback decision near the box | Decision layer |
| P1 | Stage restarts over time instead of teleporting the taker | Rules |
| P2 | Movement with acceleration, turning and carry penalty; widen the speed range; read the stamina attribute | Motion |
| P2 | Pressing limited to 1–2 players with cover roles; marking assignments; space-seeking support runs | Brain |
| P3 | Spatial pass and shot selection (lanes, keeper, blockers) | Brain |
| P3 | Wire the unused attributes: DRI → turn and evasion, DEF → marking, PAS → vision and option range | Brain and adapter |

## 12. Not reproduced or open

- **"Players stationary":** not reproduced in aggregate (5.5% stationary ticks). Missing evidence: a seed and time for the observed clip.
- **"Highlights not coherent":** explained by findings 1–3 and the fixed shot rolls. No separate highlight-selection defect was found.
- **"PAC no visible effect":** partly contradicted. There is a real speed difference of +48%, but it is masked as described in §7.
- **Validity of the earlier audit and log:**
  - The Phase 2 audit's "fatigue driven by PHY" is wrong.
  - The DRI→agility/balance and DEF→marking mappings have no gameplay effect for outfielders.
  - Phase 3's healthy match statistics (~28 shots per match) hid that nearly half the shots come from the goal line.
  - The goal-line interpolation added in later phases created most occurrences of finding 1.
