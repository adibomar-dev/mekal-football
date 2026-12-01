# MatchCore

Mekal XI's own football simulation engine. Plain TypeScript, no dependencies, deterministic per seed.
One authoritative match state, advanced by a fixed 20 Hz step. Metres and seconds throughout.

## Folder structure

```
matchcore/
    engine.ts          createMatch(): state set-up and the step loop (the order of systems is the engine)
    types.ts           MatchState, PlayerState, BallState, events, directives
    scenarios.ts       validation scenarios A–H and runScenario()
    config/            every tuning value, typed and documented (see "Configuration")
    systems/
        attributes.ts  attributes → capabilities (the only attribute mapping)
        movement.ts    steering: velocity, acceleration, braking, turning, separation; arrivalTime()
        stamina.ts     effort drain and recovery
        ball.ts        ball physics, prediction, kick/deflect/gather, renderer cuts
        possession.ts  physical contacts (receive, intercept, block, save, claim), tackles, team phases
        positioning.ts team shape, support spots, runs, marking, pressing roles, restart positions
        decisions.ts   carrier decisions (softmax over expected values), off-ball intents, directives
        evaluation.ts  shared judgements: position value, xG, lane risk, turnover cost
        rules.ts       lifecycle state machine, goals, out of play, restarts, clock
        traits.ts      trait registry application and counters
        events.ts      event recording
    actions/           pass, shoot, dribble, receive, tackle, intercept, save
    utils/             geometry, seeded random, probability helpers
```

## Simulation lifecycle

`kickoff_prep → open_play ⇄ (dead_ball → restart_prep) → … → goal → kickoff_prep … → half_time → kickoff_prep → … → full_time`

Legal transitions are listed in `systems/rules.ts` (`LEGAL`); anything else throws.

- **Goal.** The ball has to cross the line between the posts and under the bar on its swept path. Play then stays in `goal` for `rules.goalCelebration` s, with the ball resting in the net. After that the ball is placed on the centre spot (a ball cut) and players **walk** back during `kickoff_prep`.
- **Out of play.** The restart side and spot come from the line the ball actually crossed: the goal line at x = 0 or x = 105, or a touchline. That gives a goal kick, corner or throw-in. The ball rolls on for `deadBallPause` s and is then placed (a ball cut). The taker walks to it and plays it once `restartMinPrep` has passed.
- **Teleports.** Only three exist, and each is marked as a renderer cut:
  - the half-time line-up;
  - a taker who is still not at the ball after `restartMaxPrep`;
  - kick-off stragglers after `kickoffMaxPrep`.

**Cuts.** `state.cut` is `'ball'` or `'all'`. `LiveMatch` writes it into `Frame.cut`, and `FrameStore` never interpolates into a cut frame: it holds the previous frame and then switches.

## Ball and possession

**Ball states**
- `controlled`: the owner carries it, and it sits just in front of them.
- `flight`: kicked, with no owner.
- `loose`: slow and unowned.
- `dead`: out of play or in the net.

**Ball state also includes:** position, velocity, height and vertical speed, owner, `held` (keeper's hands), last touch, and the current action (pass or shot, with route, target, intended receiver and xG).

**How control changes hands**
- A pass never gives the ball to its receiver. Every step, `possession.resolveContacts` finds the players the ball's swept segment passes within reach of: feet up to chest height, heads above that, and keeper's hands inside the box. They are taken in the order the ball reaches them, and each gets a roll:
  - first touch (DRI) for a teammate;
  - interception (DEF) for an opponent;
  - block for a shot;
  - save or claim for the keeper.
- A failed touch deflects the ball loose. A player cannot try again for `contests.retryDelay` s.
- Tackles (`actions/tackle.ts`) poke the ball loose. Whoever reaches it next controls it.

**Team possession**
- Team possession (`state.possession.side`) follows the last control.
- During a team's own pass, possession stays with that team.
- With nobody in control for `positioning.contestedAfter` s, it becomes contested.
- Team phases (`attacking`, `defending`, the two transitions, `contested`, `dead_ball`) follow from possession (`updatePhases`).

## Decisions

**Ball carrier** (`systems/decisions.ts`). On a cadence of `carrierInterval` (scaled by tempo), or earlier if an opponent comes within `interruptRadius`, the carrier scores every option. Each score is an expected value in goal-probability units:

| Option | Value |
| --- | --- |
| **Pass** (to feet, into space for a forward runner, lofted, cross, cutback) | `(1 − risk)·V(target) − risk·turnoverCost(target)` |
| **Shot** | `xG · shotConfidence + mentality bias`. xG accounts for distance and visible angle, blockers in the cone, pressure, and keeper coverage. |
| **Dribble** (7 directions) | `(1 − risk)·V(point) − risk·turnoverCost − boundary penalty` |
| **Hold** (shield) | The same form, with risk from the nearest opponent |
| **Clear** | A last resort near the own goal under pressure |

How the terms are worked out:
- **Pass risk** comes from every opponent's `arrivalTime` to points along the lane against the ball's arrival time. The receiver's own arrival competes at the end of the lane.
- **Pass value** is scaled by PAS vision for through balls and reduced by crowding around the target.
- **Dribble risk** is reduced by DRI press resistance.

**Choosing.** The best `maxOptions` options go into a softmax with `temperature`, so good options usually win but play varies. A dribble commits for `dribbleCommit` s unless interrupted. Shots are never a per-tick dice roll: they are chosen only when they beat the alternatives.

**Off the ball** (`systems/positioning.ts`). Every `assignInterval` s each team assigns roles:

| Role | Who | What they do |
| --- | --- | --- |
| Receiver | Intended receiver of a pass | Moves to the earliest point on the predicted ball path they can reach |
| Interceptor / chaser | The single best player per team, by predicted arrival on the ball path | Goes to meet the ball |
| Presser + covers | Defending team, ranked by arrival time plus a responsibility penalty | Engage goal-side of the carrier. More engage near the own goal; the keeper rushes out when nobody is goal-side. |
| Markers | Defenders whose zone contains an attacker | Stand goal-side of that attacker |
| Supporters | The two nearest teammates of the carrier | Pick the spot with the most open lane and space |
| Runners | Forwards | Make timed runs from level with the opponents' second-last player into space behind |
| Shape | Everyone else | Hold a reference that slides with the ball, compresses when defending and stretches when attacking |

Intents carry a target, an urgency (sprint when ≥ `movement.sprintUrgency`) and a commitment time.

## Movement formulas (`systems/movement.ts`)

- **Speed cap:** `topSpeed × fatigue × carry`.
  - `fatigue = 1 − fatigueSpeedLoss·(1 − stamina)`.
  - `carry = carrySpeed (DRI) × (1 − slowdown·closeness·(1 − pressResistance))` while carrying.
  - Below sprint urgency, the cap scales between `walkFraction` and `jogFraction`.
- **Acceleration:** `acceleration (PAC) × fatigue × Quick Burst × (1 − accelerationFalloff·speed/top)`.
- **Braking:** `acceleration × decelerationFactor`.
- **Arrival:** desired speed is `min(cap, √(2·braking·(distance − arriveRadius)))`, so players slow into their targets.
- **Turning:** above `pivotSpeed`, velocity rotates at most `turnRate (DRI) / (1 + speed/turnSpeedScale)` rad/s (×`carryTurnFactor` with the ball). Players brake into turns sharper than that.
- **Separation:** players closer than `separationRadius` push apart; same-team pushes are stronger.
- **Facing:** follows velocity, and turns towards the ball when standing.
- **Stamina:** drain per second is `(baseDrain + effortDrain·(speed/top)³) × staminaDrain (PHY)`. Walking recovers it.

## Attribute mappings (`config/attributes.ts`, applied in `systems/attributes.ts`)

Each attribute (after the position-fit multiplier) is normalised to a 0–1 skill between `ratingFloor` and `ratingCeiling`. Overall rating is never used.

**Compression.** Each capability's skill is then pulled towards a pivot rating by its group's spread (`scaling` in `config/attributes.ts`, `compress()` in `systems/attributes.ts`):

```
skill' = pivot + (skill − pivot) × spread
```

| Group | Capabilities | Spread |
| --- | --- | --- |
| physical | top speed, acceleration, strength, stamina, jump reach | 0.75 |
| technique | turn, carry, touch, press resistance, pass and shot error, shot speed, tackle, intercept | 0.5 |
| decision | vision, pass range, shot confidence, reaction, marking distance | 0.5 |
| goalkeeper | all keeper capabilities | 0.5 |

- **Why:** rating gaps act in many contests per match, and moderate per-contest edges compound into lopsided scores.
- **Spread** sets how large rating gaps are.
- **`pivotRating`** (62, the Malaysian League benchmark side) sets the absolute level: a player at the pivot is unchanged.

| Attribute | Capabilities | Used in |
| --- | --- | --- |
| PAC | topSpeed, acceleration | movement, arrivalTime (who reaches balls, recovery runs) |
| DRI | turnRate, carrySpeed, firstTouch, pressResistance | turning, carrying, receiving, dribble risk, tackle resistance |
| PHY | staminaDrain, strength, jumpReach | fatigue, tackle contests, header reach |
| SHO | shotError, shotSpeed, shotConfidence | shot execution and shot choice |
| PAS | passError, vision, passRange | pass execution, valuing through balls, options considered |
| DEF | tackle, intercept, reaction, markingDistance | tackles, interceptions and blocks, reading play, marking |
| GK | DIV → diveReach/diveSpeed, HAN → handling, KIC → passError/passRange, REF → reflex, SPD → topSpeed/acceleration, POS → claimReach/positioning | saves, catches vs parries, distribution, keeper movement, cross claims, angle play |

## Traits (`config/traits.ts`, `systems/traits.ts`)

- **Registry.** Each trait entry names one **mechanism**, plus its values.
- **Application.** `traitEffect(state, player, mechanism, config, eligible, value)`:
  - consults only that player's traits for that mechanism;
  - applies each one only if `eligible` holds;
  - multiplies the values and caps the result at `TRAIT_CAPS[mechanism]`;
  - counts opportunities and applications.
- **Counters.** `traitOpportunity` counts situations where a trait could not apply (for example on cooldown); `traitSuccess` counts outcomes. Counters reach the match snapshot as `playstyles`.

Implemented:
- **Quick Burst** (`sprintAcceleration`):
  - triggers when a sprint starts below `maxStartSpeed`;
  - multiplies acceleration for `duration` s, then has a `cooldown`;
  - never raises top speed.
- **Ball Winner** (`tackleSuccess`):
  - odds multiplier on front-on tackles only;
  - `p' = p·m / (1 − p + p·m)` (`utils/probability.oddsMultiply`).

Other catalogue traits have no gameplay effect yet.

## Configuration and manual tuning

| File | What it tunes |
| --- | --- |
| `config/rules.ts` | Pitch geometry, timestep, half length, restart and celebration timings |
| `config/movement.ts` | Sprint/jog/walk, acceleration falloff, braking, turning, separation, carry pressure, stamina |
| `config/ball.ts` | Gravity, drag, bounce, rolling, control heights, carry and gather, pass and shot execution |
| `config/attributes.ts` | Attribute → capability ranges |
| `config/decisions.ts` | Decision cadence, commitment, value model, xG model, passing, dribbling, shooting, contests (tackle, interception, keeper) |
| `config/positioning.ts` | Team shape, keeper depth, support, runs, pressing, marking |
| `config/tactics.ts` | What each manager control changes |
| `config/traits.ts` | Trait values and caps |

- **Changing a value.** Edit the file. Every value has its unit and effect next to it.
- **One-off overrides.** Pass a partial override to `createMatch(setup, overrides)` (or `new LiveMatch(setup, overrides)`) to change values for one match.
- **Checking a change.** Run the analysis script and the lab scenarios after a change. Judge play visually, not only by aggregate stats.

## Adding a football action

1. Put an `xxxOptions()` / `executeXxx()` pair in `actions/`:
   - "possible" checks come first (range, pitch, height);
   - then the value, built with `evaluation.ts` (`positionValue`, `turnoverCost`, `laneRisk`, `arrivalTime`);
   - execution goes through `ball.ts` (`kickBall` / `deflectBall` / `giveControl`).
2. Add the option to `decideCarrier` in `systems/decisions.ts`, and add its `case` to `execute`.
3. Put its tuning in `config/decisions.ts` or `config/ball.ts`. Emit an event with `emit()` if stats or commentary should see it.

## Adding a trait

1. Add an entry to `TRAITS` in `config/traits.ts`, with a `mechanism` and its values. If the mechanism is new, add it to `TraitMechanism` and `TRAIT_CAPS`.
2. At the single place that mechanism is computed, call `traitEffect(..., eligible, value)`. Apply the multiplier, or use `oddsMultiply` for probabilities.
3. Put the trait's ids into the event `traits` when the effect shaped that event, so the renderer can show its badge.

## Reproducing the analysis

```
node --no-warnings --import ./tests/register.mjs scripts/matchcore-analysis.ts
node --no-warnings --import ./tests/register.mjs --test tests/matchcore.test.ts tests/simulation.test.ts
```

**Visual check:** start the dev server and open `/lab/match-renderer` (dev builds only). Pick a scenario from the list; `SCENARIOS` in `scenarios.ts` is the source. Each scenario is simulated in full first, then played through the production stage and Phaser renderer. The playback speed buttons only change how fast those frames are shown.

## How Phaser consumes the simulation

```
Worker: LiveMatch → MatchCore.step() at 20 Hz → Frame every 0.2 s (+ cut frames) and canonical events
Main:   MatchSession → FrameStore (interpolates, respects cuts) → stage (animation cues from events) → Phaser
```

- **Phaser only draws.** It never changes positions and never decides outcomes.
- **Ball height** is the engine's own `z`.
- **Kick timing:** kick animations start before the pass or shot event, so the contact frame lands on the engine's release time.
