# Mekal XI — Football Simulation Engine Audit (Phase 2)

Read-only audit of the code as of 1 Dec 2026. Paths are relative to the project root.

## 1. Architecture

| Part | Owner | Source |
| --- | --- | --- |
| Real-time 2D engine (`RealTimeEngine`) | Library `@bleckert/football-simulator` **2.0.0**, pinned. GitHub repo is MIT; the npm `package.json` has no `license` field. | `node_modules/@bleckert/football-simulator/dist/index.js` |
| Attribute adapter (Mekal 40–99 → engine 1–20, GK mapping, roles) | Project | `src/simulation/adapters/engineAdapter.ts` |
| Squad adapter, guests, opponent profiles | Project | `src/simulation/adapters/squadAdapter.ts`, `src/simulation/opponents/index.ts` |
| Playstyle hooks (subclass `MekalEngine`) | Project | `src/simulation/engines/mekalEngine.ts`, `src/simulation/playstyles/tuning.ts` |
| Calibration (`SIM_CALIBRATION`), seeded RNG (mulberry32) | Project | `src/simulation/config.ts` |
| Whole-match runner, event mapping, stats, frames | Project | `src/simulation/simulate.ts` |
| Commentary templates | Project | `src/simulation/commentary/index.ts` |
| Worker wrapper | Project | `src/workers/simulation.worker.ts`, `src/composables/useMatchSimulation.ts` |
| Current renderer | Project, SVG dots | `src/components/match/MatchPitch.vue`, `MatchPlayback.vue`, `MatchReport.vue`, `MatchCentre.vue` |
| Phaser prototype (scripted, separate) | Project | `src/highlights/**`, `src/views/lab/MatchRendererLab.vue` |
| Balance script | Project | `scripts/simulate-balance.ts` |

**Engine internals**
- **State:** `MatchState` holds time, period, phase, ball (with owner), 22 `SimulatedPlayer`s (role, x/y, target, stamina, intent, cards, injuries), tactics per side, restart, possession context, added time and bench.
- **Events:** `RealTimeMatchEvent` carries type, time, team side, player and secondary player, position, score, outcome, possession snapshot and chance quality.
- **Clock and ticks:** `tick()` advances 0.25 s; `matchLengthSeconds` defaults to 5400, with added time for goals, cards, injuries and substitutions.
- **Randomness:** an injectable `random()`. The project passes mulberry32, so matches are deterministic per seed (verified earlier: the same seed gives identical events).

## 2. Capabilities

| Capability | Status |
| --- | --- |
| Incremental simulation | **Yes** (`tick()`). The project currently runs the whole match at once in the worker; that is a project limitation, not the library's. |
| Pause / resume | Yes, if driven tick by tick. |
| Seeded determinism | Yes. |
| Player and ball coordinates | Yes, in metres on 105 × 68, every tick. The ball has no height (2D). |
| Movement and direction | Positions plus `target` and intent type. Facing must be derived from velocity. |
| Possession tracking | Yes (`ball.owner`, `PossessionContext.id`). |
| Passing / receiving | Yes: `pass`, `receive`, routes (through ball, cross, cutback…), accuracy flag. |
| Shooting | Yes: `shot`, `goal`, `save`, `miss`, `blocked_shot`, chance quality. |
| Tackles / interceptions | Yes, but the classification is too broad (see §3). |
| Goalkeeper actions | Saves, spills, claims, punches, sweeping. |
| Fouls / set pieces | Fouls, advantage, yellow and red cards, free kicks (direct and indirect), corners, throw-ins, goal kicks, penalties. |
| Offside | **No.** Not modelled anywhere in the library. |
| Woodwork | **No.** There is no "hit the post" outcome. |
| Tactical changes mid-match | Yes (`applyTacticalChange`, `applyRoleChange`). |
| Substitutions | Automatic only (fatigue or injury), drawn from `team.players[11..15]`. The user cannot choose who comes on without hooks. |
| Fatigue | Yes (stamina reduces speed; there is `injuryPerformancePenalty`). |
| Snapshots | Yes (`MatchSnapshot` per tick). These are not restorable state, so there is no rewind. |

## 3. Statistics investigation

Measured earlier: about 2,185 combined passes, about 370 interceptions, and 1–2 goals.

| Statistic | Root cause (source) |
| --- | --- |
| Passes (~2,000+) | **Decision frequency.** In `intentForBallOwner`, a player with possession passes on any 0.25 s tick with probability `0.12 + tempo/100·0.22 + styleBonus`, and the cooldown after a pass is only 0.7–1.5 s. The result is about one pass every 2 s of possession. Events are not duplicated: one `pass` event per `startPass`. |
| Interceptions (~150–210 per team) | **Classification.** `detectPassOutcome` emits `interception` both for genuine lane cuts (`random < interceptionChance`) and for every **inaccurate pass** that ends near an opponent (`t.inaccurate`). A second path, `poor_first_touch`, is also logged as `interception`. The chance is rolled while the ball travels, so long passes compound it. |
| Defensive actions | `challenge` fires every tick a defender is within 1.4 m (it is a contest, not a tackle). The project correctly counts only `tackle`. |
| Passes completed | Counted from `receive` events, so completion cannot exceed attempts. Restart passes (throw-ins and others) are separate event types and are not counted. |
| Shots on target | Goals plus opponent saves, so they cannot exceed shots. |
| Possession | Ticks with an owner during open play; this is coherent. |

No tick-duplication or renderer double counting was found: stats are computed once from engine events in `simulate.ts`.

## 4. Attributes and position compatibility

- **Overall rating is not used as a substitute for individual attributes.** `toEngineAttributes` maps each Mekal attribute to the relevant engine attributes:
  - PAC → pace and acceleration;
  - SHO → finishing, long shots and penalties;
  - PAS → passing, crossing, vision and set pieces;
  - DRI → dribbling, agility, balance and technique;
  - DEF → tackling, marking, positioning and anticipation;
  - PHY → strength, stamina, jumping and aggression.

  The engine then uses those per action, for example `shotQuality`, `passQuality`, `interceptionChance` and `playerSpeed`.
- **Mental attributes** (decisions, teamwork, leadership) come from the average of all six attributes. That's acceptable, but it is a derived mix.
- **Goalkeepers:** the registered stats map as DIV → agility and balance; HAN → handling; KIC → passing and throwing; REF → reflexes; SPD → pace and rushing out; POS → positioning and command of area. Save probability uses the keeper's `ratingAverage()`, which is a blend of those values.
- **Position fit:** one multiplier scales every attribute, the same penalty the squad builder uses. The multiplier is fixed at kick-off; a mid-match role change does not re-scale it.
- **Not used:** preferred foot, secondary positions (only through the fit multiplier), and player height (a default of 176 cm is sent).
- **Stamina:** the engine's own fatigue, driven by PHY (stamina) and tactics.

## 5. Playstyles

All 30 registered playstyles have a hook in `mekalEngine.ts`; none are purely cosmetic.

| Playstyle | Trigger / hook | Effect | Assessment |
| --- | --- | --- | --- |
| Clinical Finisher | Shot ≤ 18 m | +0.05 shot quality | Functional, moderate |
| Fox in the Box | Shot ≤ 11 m | +0.06 | Functional. The rebound idea is not modelled separately. |
| Long Shot Specialist | Shot ≥ 24 m | +0.07 | Functional. It does not increase the urge to shoot (decision). |
| Acrobatic Finisher | Shot after a cross | +0.06 | Functional, rare |
| Trivela | Shot after a cut-inside | +0.05 | Functional, rare |
| Aerial Threat / The Wall | Goal-kick aerial duels only | +3 heading and jumping | **Too rare.** Crosses and corners have no aerial duel in the engine. |
| Quick Burst / Speedster / Relentless Press | Intent-specific speed | ×1.05–1.06 | Functional, subtle; never shown as an event |
| Trickster / Close Control / Press Resistant | Tackle duels | +2–3 dribbling | Functional, but was over-claimed when credited on every survived challenge (fixed earlier) |
| Playmaker | Pass under pressure ≥ 0.3; picks through balls and cutbacks | +0.04 quality, +3 route preference | Functional |
| Through Ball / Pinpoint Crosser / Long Ball | Route selection, and quality for long balls | +5–6 route preference, +0.05 | Functional (decision plus execution) |
| Maestro | Every pass | +0.03 quality | Functional; a broad, permanent-feeling effect |
| Ball Winner / Enforcer | Tackle attempts | +3 / +2 tackling | Functional |
| Interceptor / Ball Winner | Interception roll | +0.06 / +0.03 | Functional. Credited on inflated interception counts (§3), so the activation count looks huge. |
| Last Man | Shot blocks | +3 positioning and bravery | Functional, rare |
| Engine | Stamina drain | −25% drain | Functional, invisible |
| Penalty Taker / Penalty Stopper | Penalty | +3 / +4 to the relevant attributes; also affects who takes it | Functional, very rare |
| Free-kick Specialist | Direct and indirect free kicks | +4 free kicks, technique and long shots; taker priority | Functional, rare (about 1–2 free kicks in range per match) |
| Dead Ball Specialist | Corners and free kicks | +4 corners and crossing | Functional |
| Safe Hands | Shot reaching the keeper | Lowers shot quality by 0.06 for the save roll | Functional. It does not reduce spills (the spill chance is a fixed 0.18 in the library). |
| Quick Reflexes | Shots from ≤ 16 m | Lowers shot quality by 0.12 for the save roll | Functional, strongest keeper trait |
| Sweeper Keeper | Through balls near goal | +4 rushing out and one-on-ones | Functional, rare |

## 6. Phaser readiness

| Requirement | Engine supply | Gap |
| --- | --- | --- |
| Automatic highlights | Events with time and chance quality | A rolling frame buffer and highlight selection are needed (project). |
| Continuous movement | Positions every 0.25 s | Interpolation in the renderer; facing from velocity. |
| Ball trajectories | Position, velocity and the active action (`pass`/`shot`, origin, target, route) | **No height.** It must be derived for display from the route (cross, long kick, shot) and flight progress. This is visual only. |
| Contact-frame sync | Event time of `pass` / `shot` = moment the ball leaves | Start the kick animation `contactDelay` seconds **before** the event. |
| Camera tracking | Ball and owner every tick | — |
| Goalkeeper reactions | `save` / `goalkeeper_claim` events with the keeper id | Trigger the dive or catch shortly before the event time. |
| Synchronised commentary | Event times | Reveal by playback time (project). |
| Tactical changes without replay | `applyTacticalChange` affects future ticks | Drive the engine incrementally with a bounded lookahead (project). |

## 7. Problems and recommendations

**Critical**
1. The match is precomputed in one call (`runMatch`), so tactics and substitutions cannot influence it. Replace the runner with an incremental live session in the worker and keep the library engine.
2. Pass and interception inflation:
   - lower the pass decision rate through a hook (`stylePassFrequencyBonus`) and a short hold after receiving;
   - reclassify inaccurate-pass recoveries and heavy-touch losses as possession changes, not interceptions;
   - scale `interceptionChance`.
3. There are no canonical event ids. Add a project event stream with unique ids and match timestamps.

**Important**
4. User-controlled substitutions, set-piece takers and mid-match formation/fit re-scaling need hooks (`selectSubstituteFor`, `detectSubstitutionEvents`, `selectRestartTaker`, `applyRoleChange`).
5. The ball has no height; derive it for display only.
6. Aerial Threat and The Wall almost never activate; document this rather than fabricate aerial duels.
7. Offside and woodwork are not modelled. Do not report them.

**Optional**
8. Preferred foot and height are unused.
9. Goalkeeper spill probability is fixed inside the library.

## 8. Retain / repair / replace

- **Retain:**
  - `RealTimeEngine` (incremental, seeded, rich events, set pieces, fatigue);
  - the attribute adapter;
  - the playstyle hooks;
  - the calibration constants;
  - opponent attribute profiling.
- **Repair:**
  - event mapping and stats (classification, ids);
  - calibration of pass and interception frequency;
  - substitution and taker control;
  - fit re-scaling on formation change.
- **Replace:**
  - the whole-match `runMatch` UI path → an incremental `LiveMatch` session in a worker;
  - the SVG dot renderer → the Phaser renderer;
  - the prototype's scripted outcomes → engine data.

## 9. Recommended integration

```
Worker: LiveMatch (MekalEngine) ──chunks of {canonical events, 0.25 s frames}──▶ main thread
Main:   rolling buffer ─▶ highlight selector ─▶ playback controller ─▶ animation/ball/camera/commentary ─▶ Phaser renderer
        tactics / subs / takers ──commands──▶ worker (applied from the worker's current time)
```

- The worker simulates at most about 30 s beyond the playback position, so later decisions still count.
- Frames and events stay renderer-independent (metres, ids, times). Phaser only draws them.
