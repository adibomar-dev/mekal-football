# Mekal XI match simulator

The football is simulated by **MatchCore** (`src/matchcore/`), the project's own engine. See `src/matchcore/README.md` for:
- the lifecycle;
- the ball and possession model;
- decisions, movement formulas and attribute mappings;
- traits and configuration;
- how to reproduce the analysis.

## App layer (`src/simulation/`)

| File | Role |
| --- | --- |
| `adapters/squadAdapter.ts` | Turns the squad builder's lineup into a side, with formation id and slot x/y. Empty slots become labelled 60-rated **Guest** players. |
| `opponents/` | Five fictional sides: Amateur 56, Malaysian League 67, Asian All-Stars 75, European Elite 83, World 89. |
| `tactics.ts` | The five manager controls and presets. `toCoreTactics` passes them to MatchCore. |
| `live/liveMatch.ts` | One match in the worker. It drives MatchCore step by step and adds event ids, clock text, the substitution rules, the AI's fatigue substitutions and playback frames (`live/frames.ts`). |
| `live/stats.ts` | Team and player stats and ratings, counted only from events. |
| `src/workers/liveMatch.worker.ts` | Runs the match off the main thread. Nothing is persisted. |

Every scoreline, event, stat and position comes from MatchCore. Nothing is invented afterwards.
