# Mekal XI — MatchCore Gameplay and Trait Calibration Audit

Read-only audit, 1 Dec 2026. No production gameplay logic, configuration, UI or data was changed.

**Evidence**
- `scripts/calibration-audit.ts`, run as:
  ```
  node --no-warnings --import ./tests/register.mjs scripts/calibration-audit.ts <section> [n]
  ```
  Sections: `activity`, `matchups`, `attributes`, `traits`, `presentation`, `experiments`, `attribution`.
- The `experiments` and `attribution` sections pass config overrides to `LiveMatch` only.
- Sample sizes are given with each table.
- **[C]** = confirmed by measurement or code. **[H]** = hypothesis.

**Squads used**
- **Representative Mekal side:** the existing placeholder test squad (`src/data/placeholderSquad.ts`) auto-picked into a 4-3-3.
  - Mean slot OVR is **75.1** (no guests), a little stronger than the ~70 described.
  - Mean outfield DEF is **55**, the weakest defence of any side tested.
  - It carries 25 traits.
- **Opponents:** the five existing fictional sides.
- **Tactics:** Balanced for every side.

---

## 1. Executive summary

> **Addendum:** §18 covers the reported 76 v 51 blowout (36–1): reproduction, integrity, rebounds, the weaker side being trapped, compounding, and the scaling experiments.

1. **The clock is not compressed.**
   - **[C]** One match minute is exactly 60 s of simulation (1,200 steps of 0.05 s); a full match is 108,000 steps.
   - There are no duplicated updates and no unit mismatch.
   - The density comes from what happens inside each minute:
     - the ball is **in play for 82–84 of 90 minutes** (real football: about 55–60);
     - restarts are taken **2.8 s** after the ball goes out;
     - carriers decide about **49 times per minute**;
     - the result is about **1,500–1,730 passes and 38–45 shots per match** in equal-strength games.
2. **Excess scoring is mainly an opportunity-creation problem.**
   - **[C]** 89% of shots come from 6–18 m.
   - Defenders win only 37% of 1-v-1 duels (86 tackles won against 148 times beaten).
   - Shots are blocked only 1.3 times per match.
   - **[C]** Conversion also beats the engine's own xG: 10 goals against 6.7 xG per match (+49%), with 63–75% of shots on target.
   - Widening shot error alone barely changes that (65% → 61% on target), because the shots are taken so close.
3. **The imbalance is compounding, not one runaway attribute.**
   - **[C]** Mekal 75 v World 89 averages **2.5–22.5**: 6/6 losses, all by 5+ goals, about 2 conceded in the first ten minutes.
   - **[C]** Per-contest edges are moderate: a 90 v 70 player is +11% top speed, +0.14 tackle probability and +0.07 first touch.
   - **[C]** Capping any single World attribute group at 75 leaves the result essentially unchanged (n = 3 per row).
   - **[H]** Many contests per minute compound small edges into near-certain outcomes.
   - **[C]** Calmer decisions reduce volume (World's tally falls from 23.5 to 17) but do not fix the imbalance alone.
4. **Traits are almost entirely missing.**
   - **[C]** Only 2 of 30 catalogue traits have any engine effect: Quick Burst and Ball Winner.
   - Data flows correctly from registration to the engine; nothing is lost.
   - The other 28 are stored, sent to the worker and then ignored.
   - Quick Burst works but is small (+0.7 m after 1 s) and triggers about 220 times per player per match.
   - Ball Winner works (front-on tackles 0.415 → 0.538), but its icon is shown on every won tackle, including the ~77% that would have succeeded without it.
   - The post-match report describes Speedster, Relentless Press and Engine as "always active" although **they do nothing**.
5. **Presentation is too long because there are too many goals.**
   - **[C]** Key highlights run **3.7–9.8 min** (target 1–2); extended highlights run **10–19 min** (target 3–5).
   - Full match is 10 min, which is within target.
   - Every goal adds an 18 s window. "Last-ditch defending" adds 20–32 windows per match in extended mode.

---

## 2. Clock and timing analysis

| Quantity | Source | Value |
| --- | --- | --- |
| Simulation step | `config/rules.ts` `timestep` | 0.05 s (20 Hz). `engine.step()` adds exactly this to `state.t`, rounded to 1e-6. |
| Official clock | `liveMatch.formatClock(t)` | Derived directly from `state.t`. Halves are `rules.halfLength` = 2,700 s. No added time. |
| Steps per match | measured | 108,000 [C] |
| Carrier decisions | `decisions.carrierInterval` [0.25, 0.40] s × tempo; `receiveSettle` 0.25 s; dribble commitment [0.55, 0.95] s | 4,418 decisions per match ≈ 49 per minute [C]: dribble 52%, pass 38%, hold 10%, shot 1% |
| Off-ball re-planning | `positioning.assignInterval` | 0.2 s |
| Restart preparation | `rules.deadBallPause` 1.2 s; `restartMinPrep` throw-in 1.5, goal kick 3, corner 3.5, kick-off 2.5 s | Out of play → restart taken: **2.8–2.9 s** mean (n = 59 and 45) [C] |
| After a goal | `goalCelebration` 4 s, then walk back | Goal + kick-off prep: 2.4–3.8 min per match [C] |
| Ball in play | measured | `open_play` **82.3 and 84.4 min** of 90 (2 seeds) [C] |
| Engine frames | `SIM_CONFIG.frameSeconds` | 0.2 s; separate from the simulation step |
| Playback | `MatchSession` | Visual only: key 200×, extended 110×, full 9×, highlights at 1/2/4× |

**Determinism and playback speed**
- **[C]** Identical events whether the worker advances 1 s or 120 s at a time (`scripts/matchcore-analysis.ts`).
- **[C]** Playback speed never reaches the engine.
- **[C] One caveat:** the worker runs up to `LOOKAHEAD` = 40 s ahead of playback (`src/match/session.ts`). A manager's command takes effect at the worker's simulation time, not at the clock the user sees. So the *same visible-clock decision* can land at different simulation times depending on mode and speed. Inputs that are identical in simulation time give identical outcomes.

**Conclusion [C]:** there is no clock conversion error. The density comes from little dead time, fast decision cadence and short possessions (see §3).

---

## 3. Football activity measurements

**Malaysian League XI mirror, 4 seeds, step-level instrumentation**

| Per match (combined) | Measured | Benchmark |
| --- | --- | --- |
| Goals | 10.0 | 2–4 |
| Shots / on target | 43 / 27 (63%) | 18–30 / 6–12 |
| Passes / completed | 1,730 / 1,205 (70%) | 650–1,200 |
| Tackles won | 86 | 20–45 |
| Times a defender was beaten (`dribble`) | 148.5 | — |
| Interceptions | 103 | 15–40 |
| Team control switches | 283 | — |
| `possession_change` events | 174 | — |
| Corners | 2.8 | 6–14 |
| Fouls | 0 (not modelled) | 15–30 |
| Restarts (throw-ins, goal kicks, corners, kick-offs) | 68 | — |
| Saves / blocks | 17 / 1.3 | — |

| Sequence metric | Value |
| --- | --- |
| Possession sequences | 1,543 over 4 matches (≈ 386 per match) |
| Sequence duration | mean 12.9 s, median 7 s |
| Completed passes per sequence | mean 3.1; ≥ 5 passes in 18% |
| Sequences ending in a shot | 11% |
| Time between shots | mean 117 s |
| Time between goals | mean 456 s |
| Kick-off → first shot | mean 244 s, median 188 s |
| Sequence start → shot | mean 13.9 s, median 9.7 s |
| Goals per 10-minute interval (total over 4 seeds) | 6 5 5 3 4 4 5 6 2 (no clustering) |
| Pass direction | sideways 47%, forward 34%, backward 19% |

**Findings**
- **[C] Players do recycle.** Two-thirds of passes are sideways or backward, so the "never passes back" hypothesis is false.
- **[C] What drives volume:**
  - a high action rate (49 carrier decisions per minute);
  - very little dead time;
  - many duels: a carrier faces a duel about every 15 s, and dribbling is the most-chosen action (52%).
- **[C] Possessions are short.** The median is 7 s and fewer than 1 in 5 has 5+ passes.
- **[C] Corners are rare.** 2.8 per match, because defenders seldom touch the ball last before it goes behind (blocks 1.3 per match).
- **[H] The dribble-dominant mix is a value-model effect.** A 6 m dribble step is valued against the full position value, while holding or recycling is valued at the current position. Small forward steps therefore keep looking slightly better.

---

## 4. Opponent matchup results

6 seeds per fixture (seeds 100–105), 90 minutes, Balanced v Balanced.

| Fixture | Avg | Median | W/D/L | Poss % (home) | Shots H/A | xG H/A | Pass % H/A | Duel win % H/A | Away goals 0–10′ | ≥5 margin | Total goals |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Mekal v Amateur (56) | 22.8–0.3 | 22–0 | 6/0/0 | 28 | 75.8/1 | 13.1/0.1 | 61/71 | 46/19 | 0.2 | 6 | 16–29 |
| Mekal v Malaysian League (67) | 13.8–2.7 | 13–2 | 6/0/0 | 44 | 53.7/17 | 8.9/2.5 | 65/67 | 42/32 | 0 | 5 | 13–21 |
| Mekal v Asian All-Stars (75) | 11.5–7 | 12–6 | 6/0/0 | 55 | 34/32 | 5.4/5.3 | 68/66 | 33/25 | 1.0 | 2 | 15–23 |
| Mekal v European Elite (83) | 4–12.8 | 3–14 | 0/0/6 | 58 | 16/55 | 2.6/8.5 | 71/65 | 28/45 | 1.0 | 5 | 10–24 |
| **Mekal v World (89)** | **2.5–22.5** | **2–21** | **0/0/6** | 61 | 13.7/78.7 | 2.2/13.4 | 70/64 | 28/45 | **2.0** | 6 | 20–32 |
| Malaysian League mirror | 7–7 | 7–6 | 3/1/2 | 47 | 22.5/22.8 | 3.5/3.5 | 69/71 | 36/35 | 0.8 | 1 | 10–20 |
| Mekal mirror | 7.8–9 | 7–9 | 2/0/4 | 49 | 35/40 | 6.0/6.5 | 67/68 | 33/34 | 1.0 | 0 | 14–20 |
| World v Mekal (ends swapped) | 21.8–2.3 | 22–1 | 6/0/0 | 40 | 78.8/12 | 12.9/1.9 | 64/69 | 42/25 | 0.3 | 6 | 10–33 |
| Mekal v World, **both sides without traits** | 2–20.5 | 2–20 | 0/0/6 | 59 | 11/78 | 1.4/12.5 | 69/63 | 23/40 | 2.7 | 6 | 17–28 |

"Duel win %" means tackles won / (tackles won + times beaten) for the defending side.

**Findings**
- **[C] No directional or home bias.** Swapping ends gives the mirror image, and mirror fixtures are even.
- **[C] Traits change nothing measurable** at this scale. The difference with and without traits is within noise.
- **[C] The stronger side creates far more chances.**
  - World takes about 6× the shots and xG of Mekal.
  - Yet the weaker side keeps *more* possession (59–61%): it recycles but cannot progress (Mekal's pass completion is 70%, but its shots are few).
- **[C] Mismatches are routine:** 5+ goal margins in 6/6 matches against Amateur, Malaysian League and World.
- **[C] The user's report is reproduced:** about 2 goals conceded to World in the first 10 minutes, and up to 2.7 without traits.

**Attribution test** (Mekal v World, n = 3 per row, seeds 900–902). One World attribute group is capped at 75 at a time:

| World variant | Score | Shots M/W |
| --- | --- | --- |
| as is | 2.7–18.3 | 12/70 |
| PAC ≤ 75 | 5.7–20.7 | 19/58 |
| SHO ≤ 75 | 2.3–20 | 10/88 |
| PAS ≤ 75 | 2.7–18.3 | 10/62 |
| DRI ≤ 75 | 4–19 | 10/55 |
| DEF ≤ 75 | 4–25.7 | 13/85 |
| PHY ≤ 75 | 4.3–18.3 | 12/63 |
| GK ≤ 75 | 3.3–15.7 | 10/55 |

- **[C] No single attribute explains the dominance.** PAC and DRI reduce World's shot count the most, and nothing changes the outcome class.
- The edge is spread across all actions and compounds. The sample is small, so treat the individual differences as indicative.

---

## 5. Attribute scaling analysis

Each attribute maps linearly to skill = (rating × fit − 40) / 59, clamped to [0, 1], and each capability is a linear `range`.
- **[C]** No overall-rating multiplier exists. `deriveCapabilities` is the only mapping, and every mapped capability is read by the engine.

| Rating (others 70) | 60 | 70 | 80 | 90 | 99 |
| --- | --- | --- | --- | --- | --- |
| PAC top speed m/s / acceleration m/s² | 7.45 / 4.15 | 7.87 / 4.57 | 8.29 / 4.99 | 8.72 / 5.42 | 9.10 / 5.80 |
| DRI turn rad/s · carry factor · first touch · press resistance | 4.95 · 0.83 · 0.83 · 0.11 | 5.53 · 0.86 · 0.87 · 0.16 | 6.11 · 0.88 · 0.90 · 0.22 | 6.68 · 0.91 · 0.94 · 0.27 | 7.20 · 0.93 · 0.97 · 0.32 |
| SHO lateral σ at 15 m · speed m/s | 2.44 m · 23.4 | 2.14 · 25.1 | 1.84 · 26.8 | 1.54 · 28.5 | 1.28 · 30 |
| PAS lateral σ at 25 m | 1.59 m | 1.33 | 1.06 | 0.79 | 0.55 |
| DEF tackle · intercept · reaction s | 0.41 · 0.46 · 0.34 | 0.46 · 0.54 · 0.30 | 0.52 · 0.63 · 0.26 | 0.57 · 0.71 · 0.22 | 0.62 · 0.78 · 0.18 |
| PHY stamina drain × · strength | 1.14 · 0.34 | 1.03 · 0.51 | 0.92 · 0.68 | 0.82 · 0.85 | 0.72 · 1.0 |
| GK (all six at rating) dive reach m · reflex · handling | 1.74 · 0.75 · 0.49 | 1.96 · 0.80 · 0.58 | 2.18 · 0.85 · 0.67 | 2.40 · 0.90 · 0.77 | 2.60 · 0.95 · 0.85 |

**Tackle duels** (both at the same rating vs against a 70): a defender rated 90 wins 0.53 against a 70 carrier; a 70 defender wins 0.29 against a 90 carrier.

**[C] Attributes that act in more than one place.** Each is documented and plausible, but they compound across a possession:
- **DRI:**
  - press resistance enters both the tackle chance and the dribble-risk estimate;
  - first touch is used on every reception.
- **DEF:**
  - `reaction` feeds every `arrivalTime` estimate, which drives who chases, who presses and pass-lane risk;
  - it also feeds tackles and interceptions.
- **PAC:**
  - the arrival time of every player;
  - outruns.
- **Strength (PHY):** tackles both ways.

**Opportunity vs execution.** In the matchups, xG per shot is similar for both sides: World 0.17, Mekal 0.16.
- **[C]** Stronger sides win mainly by **creating more shots**: possession progression and duels.
- The conversion edge is small (World 26%, Mekal 21–25%).

**Position fit [C]:** the fit multiplier scales the rating before normalisation. An "out of position" 0.65 fit turns a rating of 80 into 52 (skill 0.20), which is very steep near the floor.

**Other notes**
- **[C]** No attribute is defined but unused.
- The keeper's `tackle`, `intercept` and `shotError` are fixed constants (`systems/attributes.ts`), not attribute-driven. That is acceptable.

---

## 6. Shooting and goalkeeper analysis

League mirror, 4 seeds, 172 shots:

| Distance | Shots per match | Goal % | Save % | Miss % | Blocked % | Mean xG |
| --- | --- | --- | --- | --- | --- | --- |
| 0–6 m | 1.3 | 20 | 40 | 40 | 0 | 0.37 |
| 6–12 m | 30 | 20.8 | 40 | 38.3 | 0.8 | 0.17 |
| 12–18 m | 11.3 | **31.1** | 37.8 | 22.2 | 6.7 | 0.11 |
| 18–25 m | 0.5 | 0 | 50 | 50 | 0 | 0.04 |
| 25+ m | 0 | — | — | — | — | — |

**[C] Combination of causes**
1. **Too many shots.** They come from 2–3× too many final-third entries (see §3 and §4).
2. **Shots are too central and close.** Almost no shots from 18 m+; real football has about 40% from outside the box.
   - Shooting is limited to 30 m with a minimum visible angle of 0.18 rad.
   - The value model (`value.chance`) rewards carrying the ball closer.
3. **Conversion beats xG.**
   - 10 goals per match against 6.7 xG (+49%).
   - 12–18 m shots convert at 31% against 11% xG, so the engine's own outcomes disagree with its own chance model.
   - Saves are about 61% of shots on target (real: about 70%).
   - **[H]** The likely cause is keeper reach timing. A full dive needs `keeperDiveDelay` 0.1–0.35 s plus reach ramp-up, while a 12–18 m shot at 25 m/s arrives in 0.5–0.7 s and is aimed 0.55 m inside the far post. The keeper rarely sets before the shot (no pre-shot set position).
4. **Few blocks.** 1.3 per match (real: about 3–5). Defenders seldom stand in the shooting lane: covers sit on the carrier–goal-centre line, while shots go to the far post.

**What did not work.** The `experiments` section raised `attributes.outfield.shotError` to [0.30, 0.14] (≈ +75%). On-target fell only from 65% to 61%, and World still scored 16.8 (n = 4). **[C]** Reducing finishing does not address the cause, as the brief anticipated.

**Rebounds:** 18–30% of goals are tagged `rebound` (see the earlier phase traces). Parries go to `speed × 0.3` at 1–1.5 rad off the reverse direction, often into the six-yard area. **[H]** This is plausible but generous.

---

## 7. Complete trait implementation matrix

- **PP cost** is by tier (`src/config/playerBuild.ts`): situational 25, standard 40, high impact 60.
- **Requirements** come from `src/constants/playstyles.ts`. Goalkeeper requirement keys refer to the GK slots: sho = HAN, dri = REF, def = SPD, pas = KIC.
- **Engine consumption:** only Quick Burst (`systems/movement.ts` `burstMultiplier`) and Ball Winner (`actions/tackle.ts` `tackleChance`, `wantsToTackle`).

| Trait (id) | PP | Requires | Intended | Actual behaviour | Status | Mechanic needed / issues |
| --- | --- | --- | --- | --- | --- | --- |
| Clinical Finisher (`clinical-finisher`) | 60 | SHO 85 | Better execution of genuine chances | None | Not implemented | Shot execution exists. Needs a `shotExecution` mechanism (error × factor, eligible inside the box with xG ≥ threshold). |
| Fox in the Box (`fox-in-the-box`) | 40 | SHO 75 | Box movement; reacts to rebounds and loose balls | None | Not implemented | Needs a positioning hook (box spot selection) and a reaction bonus on loose balls in the box. Mechanics exist. |
| Long Shot Specialist (`long-shot-specialist`) | 40 | SHO 80 | Values and executes viable long shots | None | Not implemented | Shot evaluation stops at 30 m and long shots are very rare. Needs an evaluation modifier for 18–30 m plus execution. |
| Aerial Threat (`aerial-threat`) | 40 | PHY 80 | Dangerous from crosses and set pieces | None | Not implemented | Headers exist (`possession.header`). Needs header reach or header-shot error. |
| Acrobatic Finisher (`acrobatic-finisher`) | 25 | SHO 75, DRI 70 | Volleys, overheads | None | Depends on an unimplemented mechanic | No volley or air-control finishing. Balls between chest and head height are headed or controlled. |
| Trivela (`trivela`) | 25 | DRI 75, PAS 70 | Outside-of-boot bend | None | Depends on an unimplemented mechanic | No ball curve or spin. |
| Quick Burst (`quick-burst`) | 40 | PAC 80 | Explosive first steps | Acceleration ×1.35 for 1.1 s, 6 s cooldown, top speed unchanged | **Partially functional** | Effective but small. Triggers on urgency crossing the sprint threshold (not on real starts). About 220 activations per player per match. Not visible. |
| Speedster (`speedster`) | 40 | PAC 85 | Top-end pace over distance | None | Not implemented | Movement exists. Needs a top-speed modifier on long runs only. The report wrongly calls it "always active". |
| Trickster (`trickster`) | 40 | DRI 80 | Beats defenders 1-v-1 | None | Not implemented | Duel exists. Needs a duel-specific modifier on the tackle-resistance odds, and possibly a feint (defender commits). |
| Close Control (`close-control`) | 40 | DRI 80 | Ball glued in tight spaces | None | Not implemented | Needs `carryPressure.slowdown` or first touch under pressure. Mechanics exist. |
| Press Resistant (`press-resistant`) | 40 | DRI 75, PHY 70 | Composure under pressure | None | Not implemented | Needs hold-risk and pass-error-under-pressure reduction. Mechanics exist. |
| Playmaker (`playmaker`) | 60 | PAS 85 | Creative evaluation and execution | None | Not implemented | Needs `vision` (through-ball value) and lane-risk perception plus through-ball error. Mechanics exist. |
| Through Ball Specialist (`through-ball-specialist`) | 40 | PAS 80 | Weighted through balls | None | Not implemented | Overlaps with Playmaker. Needs through-ball execution: error and arrival speed. |
| Long Ball Specialist (`long-ball-specialist`) | 25 | PAS 75 | Accurate switches and long balls | None | Not implemented | Lofted error (`loftErrorFactor`) exists. |
| Pinpoint Crosser (`pinpoint-crosser`) | 25 | PAS 75 | Dangerous accurate crosses | None | Not implemented | Crosses exist. Needs cross error and target selection. |
| Maestro (`maestro`) | 60 | PAS 85, DRI 80 | Elegant creative passer | None | Not implemented | Definition overlaps Playmaker. Needs a distinct mechanism, e.g. first-time passing / reduced `receiveSettle`. |
| Ball Winner (`ball-winner`) | 40 | DEF 80 | Well-timed tackles | Front-on tackle odds ×1.6, cap ×2. Also raises the willingness to tackle. | **Functional** | The trait is credited on every won tackle (badge noise; see §10). |
| The Wall (`the-wall`) | 40 | DEF 80, PHY 75 | Hard to get past | None | Not implemented | Needs strength in duels and block chance. Mechanics exist. |
| Interceptor (`interceptor`) | 40 | DEF 75 | Reads passes | None | Not implemented | Needs `reaction` in `laneRisk`/`meetingPoint` and the interception roll. Mechanics exist. |
| Last Man (`last-man`) | 40 | DEF 80 | Emergency defending | None | Not implemented | Needs block/tackle odds when goal-side last defender inside the danger zone. |
| Enforcer (`enforcer`) | 25 | PHY 80 | Wins physical duels | None | Partly dependent on an unimplemented mechanic | Strength is used in tackles. "Sets the tone" implies fouls and intimidation, which are not modelled. |
| Engine (`engine`) | 60 | PHY 75 | Covers ground all match | None | Not implemented | Stamina exists; a drain multiplier would do. The report wrongly calls it "always active". |
| Relentless Press (`relentless-press`) | 40 | PHY 75, PAC 70 | Hunts the ball | None | Not implemented | Needs press radius / engagement eligibility plus press stamina. The report wrongly calls it "always active". |
| Penalty Taker (`penalty-taker`) | 25 | SHO 70 | Reliable penalties | None | Depends on an unimplemented mechanic | No fouls, so no penalties. |
| Free-kick Specialist (`free-kick-specialist`) | 25 | SHO 75 | Direct free-kick threat | None | Depends on an unimplemented mechanic | No fouls, so no free kicks. The taker UI exists but the engine ignores it. |
| Dead Ball Specialist (`dead-ball-specialist`) | 25 | PAS 75 | Corner / wide free-kick delivery | None | Partly dependent on an unimplemented mechanic | Corners exist (2.8 per match); free kicks do not. |
| Safe Hands (`safe-hands`) | 40 | HAN 80 | Holds rather than parries | None | Not implemented | Handling roll exists (`attemptSave`). |
| Quick Reflexes (`quick-reflexes`) | 60 | REF 85 | Close-range reaction saves | None | Not implemented | `keeperDiveDelay` / reflex at close range exist. |
| Sweeper Keeper (`sweeper-keeper`) | 40 | SPD 75, KIC 75 | Off the line | None | Not implemented | Keeper rush exists (`pressing.keeperRush`). Needs eligibility for balls in behind and a larger rush distance (with risk). |
| Penalty Stopper (`penalty-stopper`) | 25 | REF 75 | Saves penalties | None | Depends on an unimplemented mechanic | No penalties. |

**Totals**
- **[C]** Functional: 1. Partially functional: 1.
- **[C]** Not implemented on existing mechanics: 21.
- **[C]** Dependent on missing mechanics: 7. Fully dependent: Acrobatic Finisher, Trivela, Penalty Taker, Free-kick Specialist, Penalty Stopper. Partly dependent: Enforcer, Dead Ball Specialist.

---

## 8. Trait integration findings

| Pipeline stage | Code | Finding |
| --- | --- | --- |
| Registration | `utils/playerBuild.ts` `playstyleBlock`, `missingRequirements` | Requirements and costs are enforced. [C] |
| Stored data | Supabase `players.traits`; `usePlayers` → `sanitizePlaystyleIds` | Unknown ids are dropped; valid ids are kept. [C] |
| Squad → side | `squadAdapter.fromPlayer` → `playstyles: [...player.traits]` | Kept for starters and bench. [C] |
| Opponents | `simulation/opponents` | All ids are valid (30/30 catalogue ids used somewhere). [C] **18 opponent players hold traits below their requirements**, e.g. Malaysian League: Hakimi Ismail (Ball Winner), Amirul Hakim (Quick Burst). These are fictional data, not engine bugs. |
| Worker serialisation | `live/client.ts` JSON clone | Arrays survive; roster `playstyles` reach the main thread. [C] |
| Engine | `LiveMatch` → `CorePlayerSetup.traits` → `PlayerState.traits` | Present on every player. [C] |
| Registry | `config/traits.ts` | Only 2 entries. `traitsFor` filters by mechanism, so the other 28 ids are silently ignored. [C] |
| Events | `CoreEvent.traits` → `MatchEvent.playstyles` | Only tackles ever carry a trait id (Ball Winner). [C] |
| Presentation | `stage.ts` `BADGE_EVENTS`, `playstyleReport.ts` | Badges on tackle events. [C] `PASSIVE_PLAYSTYLES` labels Speedster, Relentless Press and Engine as passive and always active, **which misreports unimplemented traits**. Highlights have a "Playstyle moment" trigger only for `keeper_claim` and `blocked`, which no implemented trait produces. |

**Other checks [C]**
- No identifier mismatches.
- Nothing is lost in transformation or serialisation.
- No clamping neutralises an implemented modifier: the Ball Winner cap ×2 is above its ×1.6 value.
- There are no overlapping modifiers today, because only one trait exists per mechanism.

---

## 9. Controlled trait effectiveness measurements

**Quick Burst** (`traits` section). PAC 80 twins, identical except for the trait, sprinting 75 m.

| Case | t 2 m | t 5 m | t 10 m | t 20 m | t 30 m | Run at 1 s | Run at 3 s | Max speed |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Standing start, trait (eligible) | 0.80 | 1.35 | 2.05 | 3.25 | 4.45 | 3.05 m | 18.28 m | 8.29 |
| Standing start, twin | 0.95 | 1.55 | 2.25 | 3.50 | 4.70 | 2.35 m | 16.24 m | 8.29 |
| Rolling start at 5 m/s, trait (not eligible) | 0.40 | 0.85 | 1.45 | 2.65 | 3.85 | 6.50 m | 23.01 m | 8.29 |
| Rolling start, twin | identical | | | | | | | |

- **[C]** Separation is +0.7 m at 1 s and +2.0 m at 3 s. It is never faster at top speed, and correctly does not apply from a rolling start.
- **[C] Recovery bug:** in a stop–start course (three sprint starts in about 10 s with urgency held at 1), it fired only **once**. Eligibility is the urgency crossing the sprint threshold, not a real start from low speed.
- **[C] Frequency bug:** in matches the opposite happens. Urgency flips between roles (shape 0.5 → press 0.9) constantly, so it counted **977 opportunities and 662 applications per match** for 3 players (n = 3).

**Ball Winner** (`traits` section). Real `attemptTackle`; DEF 80 defender vs a DRI 75 carrier; 2,000 seeded attempts per cell; SE ≈ 0.011.

| Approach | Without trait | With trait |
| --- | --- | --- |
| Front-on (eligible) | 0.415 | **0.538** (+0.123, matches odds ×1.6) |
| From behind (not eligible) | 0.257 | 0.257 |

- **[C]** Effective and correctly gated.
- There is a second, decision-level effect: `wantsToTackle` uses the trait odds, so Ball Winner players commit to more tackles. This is intended specialisation, but it is not documented as such.

**Not measured:** the other 28 traits, because they have no mechanism to measure.

---

## 10. Trait frequency and match impact

Mekal v World, 3 matches with traits on both sides, plus 3 paired matches with all traits stripped (same seeds).

| Trait | Players | Opportunities per match | Applied per match | Event-credited per match |
| --- | --- | --- | --- | --- |
| Quick Burst | 3 | 977 | 662 | 0 (no event) |
| Ball Winner | 2 | 62 | 62 | 28.7 tackles carry the id |

**Paired result:** with traits 3–21.7, without 4–24. The difference is smaller than seed-to-seed variation; trait sequences diverge after the first difference.

**Classification**
- **Quick Burst:**
  - **too frequent** as counted, because the trigger is not a real start;
  - **too weak per use** to be seen (+0.7 m);
  - **too invisible**: no event.
- **Ball Winner:**
  - **meaningful per contest** (+12 points);
  - **over-credited**: about 77% of the 28.7 credited tackles would have succeeded at the base chance (0.415 / 0.538), so only about 6–7 per match are actually decided by the trait.
- **Everything else:** "no eligible mechanism".

---

## 11. Trait stacking and balance analysis

- **[C] Stacking is safe today.**
  - `traitEffect` multiplies only traits registered to the same mechanism, then caps the result at `TRAIT_CAPS[mechanism]`. The caps are 1.5 for sprint acceleration and 2 for tackle success.
  - Unrelated traits are never consulted.
  - Attribute and trait effects are applied once each: the trait multiplies the attribute-derived chance.
  - Quick Burst has a cooldown, but the trigger defect above makes the cooldown, not the eligibility, the real limit.
- **[C] Odds multipliers suit binary probabilistic contests:** tackles, interceptions, catch vs parry, first touch.
- **Modifier types by trait:**

| Mechanism type | Traits | Suggested modifier |
| --- | --- | --- |
| Movement | Quick Burst, Speedster, Engine, Relentless Press | Physical multipliers: acceleration, top speed on long runs, stamina drain, with duration and cooldown |
| Execution error | Clinical Finisher, Long Shot Specialist, the passing traits | Error-σ multipliers on eligible actions |
| Decision and positioning | Playmaker, Fox in the Box, Interceptor, Sweeper Keeper | Utility weights, reaction delay and role-eligibility changes |
| Probabilistic contests | Ball Winner, The Wall, Trickster, Safe Hands, Last Man | Odds multipliers |

- **Recommended caps per mechanism:**
  - odds ≤ ×2;
  - error σ ≥ ×0.7;
  - acceleration ≤ ×1.5;
  - top speed ≤ +5% (Speedster).
- **Lower-rated specialist vs generalist.** A DEF 70 Ball Winner (0.46 base → 0.58) out-tackles a DEF 90 generalist (0.57) front-on, but only front-on. That is about the right size for situational specialisation.
- **[H]** The planned Interceptor + Playmaker vision effects would stack with DEF `reaction` and PAS `vision`. They need separate caps on the same capability.

---

## 12. Trait visibility analysis

| Cause | Finding |
| --- | --- |
| Not implemented | **Primary cause.** 28 of 30 traits do nothing. [C] |
| Too weak | Quick Burst: +0.7 m after 1 s is below what a viewer notices at 9× or highlight zoom. [C] |
| Not visually distinguishable | Quick Burst has no event, so it can never be badged or narrated. [C] |
| Over-shown | A Ball Winner badge appears on every won tackle with the trait applied (28.7 per match), mostly on tackles that would have succeeded anyway. That is noise, not recognition. [C] |
| Highlights | No trait-specific trigger fires: "Playstyle moment" needs a `keeper_claim` or `blocked` event with traits. [C] |
| Commentary | No trait-aware lines; badge icons only. [C] |
| Misleading copy | The report says "always active" for three unimplemented traits. [C] |

**Recommended lightweight contract (no UI work now)**
- Credit a trait on an event **only when it was decisive**: the roll landed between the base and modified probability, or a movement trait produced measurable separation (e.g. the burst player gained ≥ 1.5 m on the nearest opponent within the burst window and then received or carried the ball).
- Engine side: add `decisive: true` to `CoreEvent.traits` entries, or a separate `decisiveTraits` list.
- Highlights and the report read only decisive credits.
- This keeps recognition occasional and genuine.

---

## 13. Match presentation duration analysis

Highlight windows are reconstructed with the production `triggerFor` / `addWindow` and `ORDINARY_RATE` (2 seeds per fixture). This is real-time duration at 1× highlight speed, excluding the half-time pause.

| Fixture | Key windows | Key highlight s | **Key total** | Extended windows | Extended highlight s | **Extended total** | Full match |
| --- | --- | --- | --- | --- | --- | --- | --- |
| League mirror | 12–16 | 196–256 | **3.7–4.7 min** | 49–60 | 569–685 | **10.2–12.1 min** | 10 min |
| Mekal v World | 31–33 | 495–561 | **8.7–9.8 min** | 73–85 | 1,010–1,097 | **17.5–18.9 min** | 10 min |

Targets: key 1–2 min, extended 3–5 min, full 8–12 min.

- **[C] Most of the time is goals.** Each goal is a key window of `pre 11 + post 7` = 18 s. With 10–25 goals, that is 180–450 s.
- **[C] Extended mode also adds:**
  - "Last-ditch defending": a tackle or interception within 14 m of the own goal. 20–32 per match, and many are routine.
  - "Counter-attack": 6–16 per match.
- **[C] Window merging works,** so overlapping sequences are not duplicated (`addWindow`).
- **[C] Ordinary-time fast-forward is negligible:** 27 s at 200×, 49 s at 110×.
- **[C] Nothing trait-related reaches highlights** (see §12).
- **[H] Once goal volume falls to 2–4,** key highlights would be about 5 + 3 × 18 + saves and chances ≈ 1.5–2 min without any presentation change. Extended mode would still need a stricter "Last-ditch defending" rule.

---

## 14. Confirmed root causes

| # | Issue | Root cause | Evidence | Where |
| --- | --- | --- | --- | --- |
| R1 | Too much activity per minute | Almost no dead time: 82–84 min ball in play; restarts after 2.8 s; goal pause 4 s | §2 | `config/rules.ts` `deadBallPause`, `restartMinPrep`, `goalCelebration` |
| R2 | Too much activity per minute | Very fast carrier cadence (49 decisions per minute) and short commitment: dribble chosen 52% of the time; 7 s median possession | §2–3; experiment: calmer cadence −36% shots, −18% passes | `config/decisions.ts` `carrierInterval`, `receiveSettle`, `dribbleCommit` |
| R3 | Too many chances | Defence loses 63% of duels; covers stand off the shot lane (1.3 blocks per match); 89% of shots from 6–18 m | §3, §6 | `systems/positioning.ts` `assignDefence`, `engagePoint`; `actions/tackle.ts` `wantsToTackle` (logic) |
| R4 | Goals above xG | Keeper reach timing on 12–18 m shots and the far-post aim produce 31% conversion where the model says 11% [H on the exact mechanism; C on the gap] | §6 | `actions/save.ts` `keeperReach`; `config/decisions.ts` `contests.keeperDiveDelay`; keeper set position in `decisions.keeperIntent` |
| R5 | Imbalance | Moderate per-contest edges compounded over hundreds of contests and chances; amplified by R2/R3 volume. No single attribute or hidden multiplier. | §4 attribution, §5 | Systemic |
| R6 | Traits invisible | 28 of 30 not implemented; Quick Burst trigger and event gap; Ball Winner over-credited; misleading "passive" copy | §7–12 | `config/traits.ts`, `systems/movement.ts` `burstMultiplier`, `actions/tackle.ts`, `match/playstyleReport.ts` |
| R7 | Long presentation | Goal volume (R1–R5), plus routine "Last-ditch defending" windows | §13 | `match/highlights.ts` `triggerFor` |
| — | Corners rare (2.8) | Follows from R3: last touch before going behind is rarely a defender | §3 | — |
| — | Command timing differs by playback speed | Worker lookahead of 40 s | §2 | `match/session.ts` `LOOKAHEAD` |

Not a cause [C]: the clock, duplicated updates, a direction or side bias, hidden OVR multipliers, or traits stacking.

---

## 15. Prioritised recommendations

1. **Restore dead time (R1), configuration only.**
   - **Expected:** about 20–25% less open play per match (in-play about 62–65 min) and proportionally fewer actions. Movement and football unchanged.
   - **Side effects:** more `restart_prep` walking time on screen. That is fine, as it is fast-forwarded outside highlights.
2. **Calmer decision cadence (R2), configuration only.**
   - **Measured** (n = 4): mirror shots 38 → 25, passes 1,539 → 1,258; World 23.5 → 17 goals.
   - **Side effect:** slightly slower ball circulation. Re-check pass completion and pressing.
3. **Defensive structure (R3), small logic changes.**
   - Cover players take the **shot lane** (carrier → far post) inside `dangerZone`, not the goal-centre line.
   - The presser approaches to jockey goal-side and only lunges with `wantsToTackle`.
   - When beaten, the next cover becomes presser immediately (re-assign on `dribble` events instead of waiting for `assignInterval`).
   - **Expected:** more blocks and corners, fewer 6–18 m shots.
   - This is the highest-impact item for both scoring and imbalance.
4. **Make the keeper match the xG model (R4).**
   - Add a "set" position: the keeper stops moving and squares up when the carrier is within shooting range.
   - Recalibrate `keeperDiveDelay` and `keeperReach` against a shot-only sweep (distance × angle × keeper rating) until simulated conversion ≈ xG.
   - Do **not** change SHO error first.
5. **Re-measure balance after 1–4 (R5)** before touching attribute ranges.
   - If 75 v 89 still loses by 5+ in most matches, flatten the decision-relevant capabilities first: `reaction`, then `pressResistance`. Leave the physical ones (PAC/DRI movement), which users can see and enjoy.
   - Also review the steep position-fit penalty near the floor.
6. **Trait foundation (R6), small logic changes.**
   - Fix the Quick Burst trigger: eligible when speed < `maxStartSpeed` and desired speed − current speed > 3 m/s, regardless of urgency transitions.
   - Add "decisive" crediting (§12) for Ball Winner.
   - Correct `PASSIVE_PLAYSTYLES` so it does not claim effects for unimplemented traits. That is a presentation-copy fix, done when presentation work is allowed.
7. **Implement traits on existing mechanics, in mechanism batches** (see §17).
8. **Highlights (R7).** After 1–4, require a nearby shot threat for "Last-ditch defending": the attacker had xG ≥ 0.1 available, or the event is inside the box. Then re-measure durations.

---

## 16. Proposed code-level configuration adjustments

All values are starting points to verify with `scripts/calibration-audit.ts`. None are applied.

| File → key | Current | Proposed | Unit | Expected effect |
| --- | --- | --- | --- | --- |
| `rules.deadBallPause` | 1.2 | 3 | s | Ball rolls out, players react |
| `rules.restartMinPrep` | throw-in 1.5, goal kick 3, corner 3.5, kick-off 2.5 | 7, 12, 15, 8 | s | Realistic stoppage time (~25% dead time) |
| `rules.goalCelebration` | 4 | 15 | s | Celebration time; kick-off prep also takes longer |
| `decisions.carrierInterval` | [0.25, 0.40] | [0.5, 0.85] | s | Fewer, more deliberate decisions |
| `decisions.receiveSettle` | 0.25 | 0.5 | s | Settle before acting (first-time play still possible under pressure) |
| `decisions.dribbleCommit` | [0.55, 0.95] | [0.9, 1.4] | s | Fewer stop–start dribble re-decisions |
| `positioning.pressing.dangerEngaged` | 3 | 3 (keep), with shot-lane logic | — | Logic change in recommendation 3 |
| `decisions.contests.keeperDiveDelay` | [0.10, 0.35] | Calibrate via shot sweep (expected lower) | s | Saves ≈ xG |
| `traits['quick-burst']` | ×1.35 for 1.1 s, cooldown 6 s | ×1.45 for 1.0 s, cooldown 8 s, new start-speed trigger | — | Visible first-step separation (~1 m at 1 s), about 20–40 genuine uses per match |
| New `traits` entries | — | One mechanism each (see §11) with caps in `TRAIT_CAPS` | — | Implemented traits |
| `match/highlights.ts` "Last-ditch defending" | any tackle or interception < 14 m | Inside the box **and** a shot was available (xG ≥ 0.1) | — | Extended mode about 3–5 min (after the scoring fix) |

**Keep centralised.**
- **Trait eligibility and recovery** belong in `config/traits.ts` next to each value, as Quick Burst does now.
- **Highlight thresholds** belong in a typed `HIGHLIGHT_RULES` object in `match/highlights.ts`.
- **No scattered magic numbers:** the keeper-hold, parry angle and `header` constants still inline in `actions/save.ts` and `systems/possession.ts` should move to `config/decisions.ts` `contests`.

---

## 17. Recommended implementation sequence

1. **Timing:** R1 and R2 config. Re-measure activity and presentation; expect about −30% actions.
2. **Defensive structure:** R3 logic. Re-measure shots, blocks, corners and the mirror goal rate.
3. **Keeper calibration:** R4. Build a shot-sweep harness, then tune until simulated conversion ≈ xG.
4. **Balance check:** R5, 10+ seeds per matchup. Flatten decision capabilities only if still needed.
5. **Trait foundation:** fix the Quick Burst trigger, add decisive crediting, and add an event hook for burst separation.
6. **Trait batch A** (existing mechanisms, high value):
   - Clinical Finisher, Long Shot Specialist (execution);
   - Interceptor, The Wall, Last Man (contests);
   - Safe Hands, Quick Reflexes (keeper);
   - Engine, Speedster (movement).
7. **Trait batch B** (decision and positioning): Playmaker, Through Ball Specialist, Pinpoint Crosser, Long Ball Specialist, Fox in the Box, Sweeper Keeper, Relentless Press, Press Resistant, Close Control, Trickster, Aerial Threat, Maestro.
   - Give Maestro a distinct definition first.
8. **New mechanics, then their traits:**
   - fouls, free kicks and penalties → Free-kick Specialist, Penalty Taker, Penalty Stopper, Enforcer, Dead Ball Specialist;
   - ball spin and air control → Trivela, Acrobatic Finisher.
9. **Presentation:** decisive-trait highlights and commentary, corrected report copy, a stricter extended-highlight rule.

After each step, rerun the `activity`, `matchups` and `traits` sections and compare against §3–4 and §9–10 of this report.

---

## 18. Addendum: the 76 v 51 blowout

This responds to the reported Mekal 76 v Amateur 51 match that finished 36–1.

**How it was reproduced**
- **Sides:** the placeholder Mekal test XI (slot OVR 75.1) against the existing Amateur XI (slot OVR 56.1; the reported 51 is presumably that side with position-fit penalties).
- **Seeds:** 1100–1104 with step-level tracking, plus seeds 1300–1303 and 1500–1503 for the experiments.
- **Sections:** `blowout`, `scaling`, `traitsamp` in `scripts/calibration-audit.ts`.
- **Experiments** pass config overrides to `LiveMatch` only.

### 18.1 Reproduction and integrity (items 1, 10)

| Seed | Score | Shots M/A | Keeper catches / parries | After a parry the ball went to: attacker, defender, keeper, out | Longest run of shots without Amateur crossing halfway | Goal routes |
| --- | --- | --- | --- | --- | --- | --- |
| 1100 | 28–0 | 82/0 | 14 / 24 | 8, 10, 5, 1 | 9 | open play 6, through ball 8, rebound 8, cross 5, set piece 1 |
| 1101 | 19–0 | 61/0 | 7 / 14 | 4, 8, 1, 1 | 11 | open play 10, through ball 6, rebound 2, cross 1 |
| 1102 | 24–0 | 78/0 | 9 / 27 | 7, 14, 4, 2 | 10 | open play 10, through ball 6, rebound 4, cross 3, own goal 1 |
| 1103 | 26–0 | 78/3 | 2 / 30 | 7, 12, 9, 2 | 6 | open play 15, rebound 6, cross 2, through ball 3 |
| 1104 | 15–0 | 71/1 | 6 / 23 | 11, 8, 3, 1 | 16 | open play 6, rebound 4, through ball 4, cross 1 |

- **[C] The blowout is reproduced:** 15–0 to 28–0, mean 22.4–0. Earlier samples ran 16–29 goals, with Amateur scoring 0–1.
- **[C] The scores are genuine simulation outcomes.** In every match:
  - goal events = score = stats goals;
  - goal events = transitions into the `goal` state, so each goal is a ball that physically crossed the line;
  - there are no duplicated goal events.
- **[C] Instant Result mode is not involved.** Its path (the worker advancing in 600 s chunks) gives the identical score for seed 1100 (28–0 both ways).

### 18.2 Repeated shooting, rebounds, keepers and clearances (items 2, 4)

| Measure (5 matches) | Value |
| --- | --- |
| Shooting spells: shots before Amateur carries the ball past halfway | 129 spells; mean 2.9 shots; 40% of spells have ≥ 3 shots; 24 spells have ≥ 5 |
| Keeper saves held vs parried | 38 held, **118 parried (76%)** |
| Parry → attacker shot within 10 s | **49 of 118 (42%)**, median 1.8 s later |
| Goals tagged `rebound` | 24 of 112 (21%) |
| Loose balls inside a penalty area | defenders collect 74% (1,163), attackers 26% (411) |
| Open-play clearances by Amateur | ≈ 0. The 5–11 counted per match were throw-in fallbacks (see the bug below), and all went out of play. |
| After a keeper catch | possession lost a median 9.1 s later (n = 38) |

**What this shows**
- **[C] Saves often don't end the attack.** Three-quarters of saves are parries. A parry sends the ball back out at 30% of the shot's speed, 0.6–1.4 rad either side of straight back (`actions/save.ts`, `attemptSave`), so it often lands in front of goal. 42% are followed by another shot within about 2 s.
- **[C] Keeper catches don't help much either:** the distribution is lost within about 9 s.
- **[C] Recovering loose balls is not the problem.** Defenders win most of them.
- **[C] Bug (minor):** when a throw-in taker has no valid pass option, `decideCarrier` falls back to a `clear` (`systems/decisions.ts`) and kicks the ball upfield out of play. This explains the "clearances" seen in the trace.

### 18.3 Is the weaker side trapped? (items 3, 5)

| Measure | Amateur | Mekal |
| --- | --- | --- |
| Open play spent with the ball in Amateur's defensive third | **52 of ~84 min** | — |
| Ball in Amateur's penalty area | 9.5 min | — |
| Regains in its own third, and share that reached halfway before being lost | 107 per match → **15%** | — |
| Defenders goal-side of the ball when defending their own half | **78%** | 96% |
| Roles while defending own half (presser / cover / marker / shape) | 9% / 9% / 18% / 54% | 9% / 2% / 13% / 68% |
| Defensive duels won (tackles won / (won + beaten)) | **19%** | 50% |
| Interceptions per match | 24 | 74 |
| Pass completion | 71% | — |

**How Amateur loses the ball in its own third** (2 matches, 113 losses):
- 59 interceptions of a short pass;
- 36 loose balls after a short pass;
- 18 after long or other passes.

**What Amateur's carriers do in their own third** (2 matches):

| Action | Count |
| --- | --- |
| Short passes | 1,777 |
| Dribble decisions | 825 |
| Hold | 503 |
| Goal-kick passes | 77 |
| Through balls | 57 |
| Long kicks | 51 |
| Switches of play | 19 |

The nearest Mekal player is a median **7.6 m** away when an Amateur carrier decides; only 12% of these decisions are made under real pressure (< 2.2 m).

**Findings**
- **[C] Yes, the weaker side is trapped.** It keeps more of the ball (up to 73% possession) but recycles short passes in its own third until they are intercepted.
- **[C] Defensive positioning still works at low ratings:** 78% goal-side, and roles are assigned normally.
- **[C] Low-rated defenders never commit to tackles away from goal.**
  - `wantsToTackle` (`actions/tackle.ts`) only commits when *the defender's own* chance is ≥ `tackleThreshold` 0.4, or within 25 m of goal.
  - Against a DRI 75 carrier, a defender front-on has 0.23 at DEF 45, 0.28 at 55, 0.32 at 65, 0.36 at 75 and 0.41 at 85. Only DEF 85 commits.
  - So weak defenders jockey all the way to the box, and then lose 81% of their desperate duels.
- **[C] Clearing under pressure barely exists in open play.**
  - `clearOption` needs pressure ≥ 0.45 inside 30 m, and its value is fixed at −0.012.
  - Weak carriers are rarely under that much pressure when they decide. They lose the ball one pass later.

### 18.4 Attribute compounding (item 6)

Mean outfield values from §5 (Mekal ≈ 75 / Amateur ≈ 56) and what each does:

| Mechanism | Mekal | Amateur | Edge |
| --- | --- | --- | --- |
| Top speed (PAC 78 / 56) | 8.19 m/s | 7.29 m/s | +12%: every press, chase and run, and every `arrivalTime` used for roles and lane risk |
| Reaction (DEF 55 / 47) | ~0.32 s | ~0.35 s | small |
| Interception (DEF) | 0.47 | 0.39 | moderate; plus faster arrivals → 74 v 24 interceptions |
| First touch (DRI 75 / 52) | 0.88 | 0.80 | +10% on every reception |
| Press resistance (DRI) | 0.22 | 0.08 | Tackles on Mekal are much harder, and they also lower Amateur's tackle chance below the commitment threshold |
| Shot error (SHO 66 / 49) | 0.149 rad | 0.181 rad | moderate |
| Keeper reflex | 0.88 | 0.74 | moderate |

- **[C]** Each edge is 10–30%, and none is unbounded.
- **[C] Compounding comes from three things:**
  1. One attribute feeding several mechanisms: PAC → movement and every arrival-time judgement; DRI → touch, carry, tackle resistance *and* the opponent's tackle-commitment decision.
  2. Attribute-gated decisions: tackle commitment, and `passRange` from PAS limiting which passes are even considered.
  3. The very high number of contests per match (§2–3), which turns a 10–30% per-contest edge into near-certainty.

### 18.5 Experiments: competency floor, compressed scaling and others (items 7, 8)

4 seeds per cell, seeds 1300–1303.

| Variant (override only) | Mekal v Amateur | Mekal v World | League mirror |
| --- | --- | --- | --- |
| Baseline | 25–1 (max margin 29) | 3.5–23 | 5.8–4 |
| **Competency floor:** technique and decision ranges start at their rating-60 value; physical unchanged | 23.3–0.3 | 3–24 | 10–6.3 |
| **Compressed scaling:** technique ranges ×0.5 and physical ×0.75 around the rating-70 value; keepers ×0.5 | **15.3–0.8** (max 20) | **3.5–14.8** | 5–4.8 |
| Keeper handling 0.55–0.90 (fewer parries) | 22–1 | 2.5–21.8 | 4–4 |
| Tackle commitment threshold 0.2 (not gated by own rating) | 28.3–0.3 | 4.5–21.8 | 7–6.5 |
| Option floor: all players consider 45–55 m passes, earlier clearances | 23.3–0.5 (Amateur possession 57%) | 2–21 | 6.5–5.8 |

**Paired seeds 1500–1503, Mekal v Amateur:** with traits 19.5–0 (22, 16, 19, 21); without traits 26–0.3.

- **[C] No single lever fixes it.**
  - Compressed scaling is the only one with a large effect: about −40% goals in both mismatches. Even then 75 v 56 averages about 15–1.
  - A competency floor on technique alone does nothing. Low-end technique is not the cause.
  - Making long passes and clearances available changes possession but not the outcome.
  - Better keeper handling barely matters with this shot volume.
  - Removing the tackle-commitment gate makes it worse: weak defenders commit and lose the duel.
- **[C] Traits do not amplify the imbalance today.** The difference is within seed variation, because only 2 traits act (§7).
- **Future-trait safeguards:**
  - each trait must have one mechanism, situational eligibility and a cap (§11);
  - every new trait must pass the paired-seed `traitsamp` check on a mismatch, so its effect on the mismatch can be measured.

### 18.6 Root causes of the blowout

| # | Cause | Evidence | Location |
| --- | --- | --- | --- |
| B1 | Too many contests per match turn moderate per-contest edges into certainty | §2–3: 49 decisions per minute, 92% ball in play. Compressed scaling and calmer cadence each cut the margin. | `config/rules.ts`, `config/decisions.ts` |
| B2 | Weak side trapped by short-pass recycling in its own third against a faster, better-reading press | 52/84 min in own third; 85% of own-third regains lost before halfway; 95 of 113 losses are short passes | `actions/pass.ts` (option set, `laneRisk`), `systems/evaluation.ts` |
| B3 | Parries feed the attack | 76% of saves parried; 42% followed by a shot within 2 s; 21% of goals are rebounds | `actions/save.ts` (parry speed 0.3×, angle back into play) |
| B4 | Tackle commitment gated by the defender's own rating, so weak teams only defend at the box edge | DEF < 85 never commits against DRI 75; 19% duel success | `actions/tackle.ts` `wantsToTackle` |
| B5 | Attribute fan-out: PAC and DRI each feed several mechanisms, including the *opponent's* decisions | §18.4 | `systems/movement.ts` `arrivalTime`, `actions/tackle.ts` |
| — | Not a cause | Duplicated events, wrong statistics, Instant Result mode, traits, hidden OVR modifiers, lack of positional shape | §18.1, 18.3, 18.5 |

### 18.7 Recommendations

All of these are code-level and centralised. None implies a cap, rubber-banding, forced possession, an OVR handicap or a scripted result.

1. **Apply the timing changes first** (§16, R1/R2). They are the largest lever on contest volume, which multiplies every other edge (B1). Then rerun `blowout` and `matchups`.
2. **Compressed, nonlinear attribute scaling** (B1/B5).
   - Add a `curve` to `config/attributes.ts`, for example skill = s^γ with a per-group `spread`.
   - Use a different spread for each group:
     - decision and perception capabilities (`reaction`, `vision`, `passRange`, `shotConfidence`): about 0.5;
     - technique (`firstTouch`, `passError`, `shotError`, `tackle`, `intercept`, `pressResistance`): about 0.6;
     - physical (`topSpeed`, `acceleration`): about 0.8, so PAC stays clearly visible.
   - Measured: halving technique and trimming physical cut the mismatch goal margin by about 40%. The tuned values must come from re-measuring after step 1.
3. **Baseline football intelligence, independent of attributes** (B2/B4). Attributes should change *how well* something is executed, not *whether* it is considered:
   - **Tackle commitment** should use the situation, not the defender's own rating: carrier facing away, heavy touch (ball > 1 m ahead), cover behind, or entering the danger zone. The rating then decides only the success.
   - **Build-up escape:** when the team's own-third pass options are all risky (best pass risk > threshold) *or* opponents press high, value a long ball or clearance by expected value. That means the landing-zone contest and the low turnover cost far from goal, instead of the constant −0.012 (`clearOption`). Every player considers it; PAS sets its accuracy.
   - **Goal kicks:** choose short or long by the same expected value, including how many opponents are near the short targets.
4. **Parries** (B3).
   - Direct parries wide, away from the goal mouth: a sideways component away from the centre, plus some chance of going behind for a corner.
   - Handling (HAN) decides how controlled the parry is.
   - Make the parry speed and angle configurable in `config/decisions.ts` `contests`; they are currently inline constants in `actions/save.ts`.
5. **Fix the throw-in fallback bug.** With no pass option, a throw-in should go to the nearest teammate even if risky, not "clear" off the pitch.
6. **Guard future traits.**
   - Run each new trait through `traitsamp` on Mekal v Amateur and Mekal v World before enabling it. A trait must not widen the mismatch beyond seed noise.
   - Credit a trait only when it was decisive (§12).

**Verification after each step:**
```
node --no-warnings --import ./tests/register.mjs scripts/calibration-audit.ts blowout 5
node --no-warnings --import ./tests/register.mjs scripts/calibration-audit.ts matchups 6
node --no-warnings --import ./tests/register.mjs scripts/calibration-audit.ts scaling 4
```
Mirror-fixture totals should stay near the §14 benchmarks. Mismatches should still be won convincingly, but 5+ goal margins should be the exception rather than every match.

### 18.8 Applied so far

Step 1 is applied: the timing configuration and the throw-in fallback fix. Before and after measurements are in `MEKAL_XI_IMPLEMENTATION_LOG.md`, Phase 14.

- **Equal-strength activity** is now inside or near the benchmarks: 1,143 passes, 31 shots, 61 tackles and 66 interceptions per match.
- **Mismatches are essentially unchanged:** Mekal v Amateur 18.6–0.6, Mekal v World 2–21.8.
- **The ball is still in play for 81–84 minutes,** because it goes out of play too rarely (21–27 times per match).
- **Remaining order:** recommendations 2–6 in §18.7.

Step 2 is applied: compressed attribute scaling, pivot 62 (`MEKAL_XI_IMPLEMENTATION_LOG.md`, Phase 15). Mismatch margins fell by about 25–40%; for example Mekal v World 2–21.8 → 3.8–13.3. Pace stays visible (60 m in 8.05 s vs 9.2 s). Next: recommendations 3–4 in §18.7.
