import { runScenario, type Scenario } from '../matchcore/scenarios.js'
import { frameFromState } from '../simulation/live/frames.js'
import type { Frame, MatchEvent, RosterEntry } from '../simulation/live/types.js'
import { FrameStore } from './stage.js'

// Runs a MatchCore validation scenario up front and turns it into the same frames and events the match centre plays.
// The playback speed only changes how fast these are shown; the simulation never sees it.

const FRAME_SECONDS = 0.1

export const scenarioRoster = (scenario: Scenario): RosterEntry[] =>
    scenario.players.map((player, index) => ({
        index,
        id: player.id,
        side: player.side,
        number: player.number,
        name: player.name,
        position: player.goalkeeper ? 'GK' : 'CM',
        secondaryPositions: [],
        goalkeeper: player.goalkeeper,
        starter: true,
        playstyles: [],
        attributes: { pac: 0, sho: 0, pas: 0, dri: 0, def: 0, phy: 0 }
    }))

export const prepareScenario = (scenario: Scenario) => {
    const frames: Frame[] = []
    const events: MatchEvent[] = []
    let nextFrame = 0
    let id = 1
    runScenario(scenario, ({ t, events: stepEvents, cut, state }) => {
        stepEvents.forEach((event) => {
            events.push({ ...event, id: id++, period: state.period, clock: `${t.toFixed(1)}s`, score: { ...state.score }, playstyles: event.trait ? [event.trait.id] : [...event.traits] })
        })
        if (cut || t >= nextFrame - 1e-6) {
            frames.push(frameFromState(state, cut))
            nextFrame = t + FRAME_SECONDS
        }
    })
    const store = new FrameStore()
    store.push(frames)
    return { store, events, duration: scenario.duration, roster: scenarioRoster(scenario) }
}
