# Mekal XI match simulator

## Engine

`@bleckert/football-simulator` 2.0.0 (MIT on GitHub; the npm package has no licence field). It is pinned exactly because the Mekal layer hooks into internal methods.
Evaluated first as the spec asked. It is a real-time 2D engine that runs 0.25 s ticks and simulates all 22 players, the ball, set pieces, cards and injuries. Every scoreline, event, stat and position comes from the engine. Nothing is invented afterwards.

## Architecture (`src/simulation/`)

| File | Role |
| --- | --- |
| `adapters/engineAdapter.ts` | Converts Mekal attributes (40–99) to engine attributes (1–20). Applies the position-fit multiplier, gives goalkeepers their own mapping (DIV/HAN/KIC/REF/SPD/POS) and maps roles. |
| `adapters/squadAdapter.ts` | Turns the squad builder's lineup into a side. Empty slots become labelled 60-rated **Guest** players. Requires at least 7 Mekalistas. |
| `engines/mekalEngine.ts` | Subclass of the engine. Applies playstyles inside the engine's own calculations and logs every activation. |
| `playstyles/tuning.ts` | Every playstyle effect, in one table. |
| `opponents/` | Five fictional sides (Amateur 56, Malaysian League 67, Asian All-Stars 75, European Elite 83, World 89). |
| `simulate.ts` | Seeded `runMatch`. Maps events, derives stats only from engine events, samples positions every second and keeps a per-minute stats timeline. |
| `commentary/` | Template commentary built from real events. No AI API is used. |
| `src/workers/simulation.worker.ts` | Runs the match off the main thread. Nothing is persisted. |

## How playstyles work

Each playstyle changes one engine calculation, only in its situation:

- **Finishing** adds shot quality: Clinical Finisher (≤18 m), Fox in the Box (≤11 m), Long Shot Specialist (≥24 m), Acrobatic Finisher (crosses), Trivela (cut-inside). Capped at +0.10.
- **Passing:**
  - route choice bonuses: Through Ball, Pinpoint Crosser, Long Ball, Playmaker;
  - pass quality under pressure or over distance: Playmaker, Maestro, Long Ball, Press Resistant.
- **Defending:**
  - interception chance: Interceptor, Ball Winner;
  - tackle duels: Ball Winner, Enforcer;
  - shot blocks: The Wall, Last Man;
  - aerial duels: Aerial Threat, The Wall.
- **Carrying:** dribbling in tackle duels (Trickster, Close Control, Press Resistant).
- **Movement:** sprint speed for specific intents (Quick Burst, Speedster, Relentless Press). Engine cuts stamina drain by 25%.
- **Set pieces:** penalty conversion (Penalty Taker), direct free kicks (Free-kick Specialist), corners and crosses (Dead Ball Specialist).
- **Goalkeeping:**
  - save probability: Quick Reflexes (≤16 m), Safe Hands;
  - sweeping: Sweeper Keeper;
  - penalty saves: Penalty Stopper.

Attribute boosts are applied only for the duration of that single action, then restored.
An event shows a playstyle only when that playstyle changed the calculation that produced that exact outcome, for that player.

## Calibration (`SIM_CALIBRATION`)

The raw engine is low-scoring: about 1.2 goals per match at equal ratings, and 6% of shots become goals. Two adapter-level adjustments were measured with `scripts/simulate-balance.ts`:

- `attributeFloor: 40`: 40 maps to 1 and 99 to 20, so the gaps in Mekal's ratings carry through to the engine.
- `shotQuality: +0.2`: a finishing calibration applied to every shot.

There is also one physics correction: the engine judges the goal line after a full ball step of up to 8.5 m. Angled shots therefore drifted wide before being judged. The adapter now interpolates the ball back to the point where it crossed the line.

Engine styles "counter" and "possession" cut shot volume to about 5 per match. Opponents therefore use "balanced", "direct" or "high press" only.

## Balance results

Run with `node --import ./tests/register.mjs scripts/simulate-balance.ts --matches 1000`. It uses the real published roster with auto-pick 4-3-3, and guests fill any gaps. Output: `reports/simulation-balance.json`.

Results from 1,000 matches per scenario (7,000 in total), seeds 1000–1999. Mekal plays at home with the auto-picked 4-3-3: 6 Mekalistas and 5 guests rated 60, because the run used the 8 published players.

| Scenario | Win | Draw | Loss | Goals (for–against) | Shots | Home possession |
| --- | --- | --- | --- | --- | --- | --- |
| Mekal XI vs Amateur XI (56) | 67.4% | 24.5% | 8.1% | 1.55–0.32 | 9.5–3.2 | 59% |
| Mekal XI vs Malaysian League XI (67) | 42.6% | 30.4% | 27.0% | 1.17–0.86 | 9.3–9.4 | 52% |
| Mekal XI vs Asian All-Stars (75) | 24.6% | 20.7% | 54.7% | 1.05–1.78 | 8.6–15.5 | 56% |
| Mekal XI vs European Elite XI (83) | 20.4% | 20.8% | 58.8% | 1.01–1.87 | 8.0–15.3 | 45% |
| Mekal XI vs World XI (89) | 5.7% | 12.1% | 82.2% | 0.62–2.73 | 5.0–20.6 | 45% |
| Malaysian League XI vs itself | 31.7% | 38.3% | 30.0% | 0.79–0.75 | 8.0–8.0 | 50% |
| European Elite XI, playstyles on vs off | 36.9% | 30.8% | 32.3% | 1.29–1.19 | 10.6–10.3 | 50% |

Findings:

- Results follow opponent strength in order. The World XI wins 82% of the time, the Amateur XI loses 67%, and nothing looks broken at either end.
- The mirror match is fair. The home side wins 31.7% against 30.0% for the away side, which is a small home edge.
- Playstyles help, but they don't decide matches: with the same ratings, the side with playstyles wins 36.9% and loses 32.3%. Most links come from Ball Winner interceptions and tackles (about 22 per match). Finishing and keeper playstyles show up a few times per match.
- Scoring is still on the low side: 1.5–3.4 goals per match, against about 2.7 in real football. To raise it further, increase `SIM_CALIBRATION.shotQuality`. No rating or PP economy values were changed.
- A full match takes 10–15 s to simulate when 6 run in parallel, and about 5 s on its own.

## Known limits

- A full 90-minute match takes about 5–6 s to simulate on a laptop, inside the worker; phones will be slower. The screen shows progress.
- Shot accuracy runs high (most shots hit the target) because of the finishing calibration. Interceptions are counted by the engine's broad definition, so totals are around 200 per team.
- Mekal always plays a "balanced" style. Tactics controls are out of scope for V1.
