import type { ConfigOverrides } from './config/index.js'
import { createMatch, type CorePlayerSetup, type CoreSetup } from './engine.js'
import type { Attributes, CoreEvent, Directive, MatchState, RoleGroup, Side, Vec } from './types.js'

// Validation scenarios: scripted starting conditions (and, where needed, what a player attempts), then the real
// MatchCore systems decide everything that happens. Used by the dev lab route and scripts/matchcore-analysis.ts.

export interface ScenarioPlayer {
    id: string
    side: Side
    number: number
    name: string
    goalkeeper: boolean
}

export interface Scenario {
    id: string
    title: string
    description: string
    /** Seconds of match time to simulate. */
    duration: number
    setup: CoreSetup
    overrides?: ConfigOverrides
    players: ScenarioPlayer[]
}

const average: Attributes = { pac: 70, sho: 70, pas: 70, dri: 70, def: 70, phy: 70 }
const keeperAttributes: Attributes = { pac: 75, sho: 75, pas: 70, dri: 75, def: 70, phy: 75 }

interface Spec {
    id: string
    side: Side
    number: number
    name: string
    pos: Vec
    role?: RoleGroup
    attributes?: Partial<Attributes>
    traits?: string[]
    vel?: Vec
    facing?: number
    directive?: Directive
    slot?: { depth: number; lateral: number }
}

const player = (spec: Spec): CorePlayerSetup => {
    const goalkeeper = spec.role === 'GK'
    return {
        id: spec.id,
        side: spec.side,
        goalkeeper,
        role: spec.role ?? 'MID',
        slot: spec.slot ?? { depth: 0.5, lateral: 0.5 },
        attributes: { ...(goalkeeper ? keeperAttributes : average), ...spec.attributes },
        fit: 1,
        traits: spec.traits ?? [],
        onPitch: true,
        pos: spec.pos,
        vel: spec.vel,
        facing: spec.facing,
        directive: spec.directive
    }
}

const build = (base: Omit<Scenario, 'setup' | 'players'> & { seed?: number; specs: Spec[]; openPlay?: CoreSetup['openPlay']; kickoff?: boolean }): Scenario => ({
    id: base.id,
    title: base.title,
    description: base.description,
    duration: base.duration,
    overrides: base.overrides,
    setup: { seed: base.seed ?? 1, players: base.specs.map(player), openPlay: base.kickoff ? undefined : base.openPlay ?? { ball: { x: 100, y: 66 } } },
    players: base.specs.map((spec) => ({ id: spec.id, side: spec.side, number: spec.number, name: spec.name, goalkeeper: spec.role === 'GK' }))
})

const keeper = (side: Side, x: number, number = 1): Spec => ({ id: `${side}:gk`, side, number, name: side === 'home' ? 'Home GK' : 'Away GK', pos: { x, y: 34 }, role: 'GK', slot: { depth: 0.11, lateral: 0.5 } })

export const SCENARIOS: Scenario[] = [
    build({
        id: 'sprint',
        title: 'A · Sprint race',
        description: 'PAC 95 (home) and PAC 60 (away) start from standing and sprint 60 m. Same everything else.',
        duration: 12,
        specs: [
            { id: 'home:fast', side: 'home', number: 7, name: 'PAC 95', pos: { x: 20, y: 30 }, attributes: { pac: 95 }, facing: 0, directive: { kind: 'moveTo', waypoints: [{ x: 85, y: 30 }], urgency: 1 } },
            { id: 'away:slow', side: 'away', number: 4, name: 'PAC 60', pos: { x: 20, y: 38 }, attributes: { pac: 60 }, facing: 0, directive: { kind: 'moveTo', waypoints: [{ x: 85, y: 38 }], urgency: 1 } }
        ]
    }),
    build({
        id: 'turning',
        title: 'B · Acceleration and turning',
        description: 'Same pace, DRI 92 (home) vs DRI 50 (away), sprinting the same zig-zag course in mirrored halves.',
        duration: 24,
        specs: [
            { id: 'home:agile', side: 'home', number: 10, name: 'DRI 92', pos: { x: 20, y: 30 }, attributes: { dri: 92 }, facing: 0, directive: { kind: 'moveTo', waypoints: [{ x: 45, y: 30 }, { x: 45, y: 12 }, { x: 25, y: 12 }, { x: 35, y: 26 }, { x: 70, y: 26 }], urgency: 1 } },
            { id: 'away:stiff', side: 'away', number: 5, name: 'DRI 50', pos: { x: 20, y: 38 }, attributes: { dri: 50 }, facing: 0, directive: { kind: 'moveTo', waypoints: [{ x: 45, y: 38 }, { x: 45, y: 56 }, { x: 25, y: 56 }, { x: 35, y: 42 }, { x: 70, y: 42 }], urgency: 1 } }
        ]
    }),
    ...([['dribble-elite', 'C1 · Dribbling: PAC 90 / DRI 90', 90, 90], ['dribble-basic', 'C2 · Dribbling: PAC 60 / DRI 55', 60, 55]] as const).map(([id, title, pac, dri]) =>
        build({
            id,
            title,
            description: 'The carrier dribbles a slalom towards goal; an average defender (AI) tries to win the ball.',
            duration: 14,
            openPlay: { ball: { x: 30.8, y: 34 }, ownerId: 'home:carrier' },
            specs: [
                { id: 'home:carrier', side: 'home', number: 11, name: title.split(': ')[1]!, pos: { x: 30, y: 34 }, attributes: { pac, dri }, facing: 0, directive: { kind: 'dribbleTo', waypoints: [{ x: 42, y: 28 }, { x: 52, y: 40 }, { x: 62, y: 28 }, { x: 74, y: 36 }], urgency: 0.9, until: 11 } },
                { id: 'away:defender', side: 'away', number: 5, name: 'Defender', pos: { x: 60, y: 34 }, role: 'DEF', slot: { depth: 0.3, lateral: 0.5 } },
                keeper('away', 102)
            ]
        })
    ),
    build({
        id: 'passing',
        title: 'D · Ground passing',
        description: 'Two teammates 25 m apart. Each pass travels along the ground and must be controlled.',
        duration: 10,
        openPlay: { ball: { x: 35.8, y: 34 }, ownerId: 'home:a' },
        specs: [
            { id: 'home:a', side: 'home', number: 6, name: 'Passer A', pos: { x: 35, y: 34 }, directive: { kind: 'pass', at: 1, toId: 'home:b' } },
            { id: 'home:b', side: 'home', number: 8, name: 'Passer B', pos: { x: 58, y: 44 }, directive: { kind: 'pass', at: 5, toId: 'home:a' } }
        ]
    }),
    build({
        id: 'through',
        title: 'E · Through ball',
        description: 'A midfielder plays into space for a striker already running; a defender tries to recover. Then AI.',
        duration: 10,
        openPlay: { ball: { x: 45.8, y: 34 }, ownerId: 'home:mid' },
        specs: [
            { id: 'home:mid', side: 'home', number: 8, name: 'Midfielder', pos: { x: 45, y: 34 }, attributes: { pas: 85 }, directive: { kind: 'pass', at: 0.6, toId: 'home:st', through: true } },
            { id: 'home:st', side: 'home', number: 9, name: 'Striker', pos: { x: 58, y: 28 }, role: 'FWD', attributes: { pac: 85, sho: 80 }, vel: { x: 6, y: 0 }, facing: 0, slot: { depth: 0.85, lateral: 0.45 }, directive: { kind: 'moveTo', waypoints: [{ x: 82, y: 30 }], urgency: 1, until: 1.2 } },
            { id: 'away:cb', side: 'away', number: 4, name: 'Defender', pos: { x: 66, y: 36 }, role: 'DEF', attributes: { pac: 75, def: 78 }, slot: { depth: 0.3, lateral: 0.55 } },
            keeper('away', 101)
        ]
    }),
    build({
        id: 'shot',
        title: 'F · Shooting',
        description: 'A forward shoots at the goal he attacks (x = 105) with the keeper set.',
        duration: 6,
        openPlay: { ball: { x: 87.8, y: 30 }, ownerId: 'home:st' },
        specs: [
            { id: 'home:st', side: 'home', number: 9, name: 'Striker', pos: { x: 87, y: 30 }, role: 'FWD', attributes: { sho: 85 }, facing: 0, directive: { kind: 'shoot', at: 0.8 } },
            keeper('away', 102)
        ]
    }),
    build({
        id: 'miss-right',
        title: 'G1 · Missed shot, right end',
        description: 'Home shoots wide at x = 105: goal kick to the away keeper at the right end.',
        duration: 24,
        openPlay: { ball: { x: 90.8, y: 34 }, ownerId: 'home:st' },
        specs: [
            { id: 'home:st', side: 'home', number: 9, name: 'Home striker', pos: { x: 90, y: 34 }, role: 'FWD', facing: 0, directive: { kind: 'shoot', at: 0.6, aim: { x: 105, y: 42 } } },
            { id: 'home:mid', side: 'home', number: 8, name: 'Home mid', pos: { x: 70, y: 30 }, slot: { depth: 0.55, lateral: 0.45 } },
            { id: 'away:cb', side: 'away', number: 4, name: 'Away defender', pos: { x: 80, y: 38 }, role: 'DEF', slot: { depth: 0.3, lateral: 0.5 } },
            keeper('away', 102)
        ]
    }),
    build({
        id: 'miss-left',
        title: 'G2 · Missed shot, left end',
        description: 'Away shoots wide at x = 0 (the end the old engine got wrong): goal kick to the home keeper at the left end.',
        duration: 24,
        openPlay: { ball: { x: 14.2, y: 34 }, ownerId: 'away:st' },
        specs: [
            { id: 'away:st', side: 'away', number: 9, name: 'Away striker', pos: { x: 15, y: 34 }, role: 'FWD', facing: Math.PI, directive: { kind: 'shoot', at: 0.6, aim: { x: 0, y: 26 } } },
            { id: 'away:mid', side: 'away', number: 8, name: 'Away mid', pos: { x: 35, y: 38 }, slot: { depth: 0.55, lateral: 0.45 } },
            { id: 'home:cb', side: 'home', number: 4, name: 'Home defender', pos: { x: 25, y: 30 }, role: 'DEF', slot: { depth: 0.3, lateral: 0.5 } },
            keeper('home', 3)
        ]
    }),
    build({
        id: 'small-sided',
        title: 'H · 3v3 with keepers',
        description: 'Three outfield players and a keeper each, from kick-off. Everything is AI: passing, pressing, shots, restarts.',
        duration: 150,
        kickoff: true,
        seed: 3,
        specs: (['home', 'away'] as Side[]).flatMap((side) => [
            { ...keeper(side, side === 'home' ? 3 : 102), slot: { depth: 0.11, lateral: 0.5 } },
            { id: `${side}:def`, side, number: 4, name: `${side === 'home' ? 'Home' : 'Away'} defender`, pos: { x: 52, y: 34 }, role: 'DEF' as const, attributes: { def: 76 }, slot: { depth: 0.3, lateral: 0.5 } },
            { id: `${side}:mid`, side, number: 8, name: `${side === 'home' ? 'Home' : 'Away'} midfielder`, pos: { x: 52, y: 34 }, role: 'MID' as const, attributes: { pas: 78 }, slot: { depth: 0.5, lateral: 0.3 } },
            { id: `${side}:fwd`, side, number: 9, name: `${side === 'home' ? 'Home' : 'Away'} forward`, pos: { x: 52, y: 34 }, role: 'FWD' as const, attributes: { sho: 78, pac: 78 }, slot: { depth: 0.75, lateral: 0.65 } }
        ])
    })
]

export interface ScenarioStep {
    t: number
    events: CoreEvent[]
    cut: 'ball' | 'all' | null
    state: MatchState
}

/** Runs a scenario to completion, calling `onStep` after every simulation step. */
export const runScenario = (scenario: Scenario, onStep: (step: ScenarioStep) => void) => {
    const engine = createMatch(scenario.setup, scenario.overrides)
    while (engine.state.t < scenario.duration && engine.state.lifecycle !== 'half_time' && engine.state.lifecycle !== 'full_time') {
        const events = engine.step()
        onStep({ t: engine.state.t, events: [...events], cut: engine.takeCut(), state: engine.state })
    }
    return engine
}
