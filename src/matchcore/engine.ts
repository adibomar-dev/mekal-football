import { resolveConfig, type ConfigOverrides, type MatchCoreConfig } from './config/index.js'
import { DEFAULT_TACTICS, type CoreTactics } from './config/tactics.js'
import { deriveCapabilities } from './systems/attributes.js'
import { giveControl, markCut, stepBall } from './systems/ball.js'
import { decideCarrier, updateDecisions, updateRestartIntents } from './systems/decisions.js'
import { emit } from './systems/events.js'
import { stepMovement } from './systems/movement.js'
import { assignRoles, restartPoint } from './systems/positioning.js'
import { resolveContacts, resolveTackles, updatePhases, updatePossession } from './systems/possession.js'
import { checkBoundaries, chooseTaker, startSecondHalf, transition, updateClock, updateLifecycle } from './systems/rules.js'
import { stepStamina } from './systems/stamina.js'
import type { Attributes, CoreEvent, Directive, MatchState, PlayerState, Restart, RoleGroup, Side, Slot } from './types.js'
import { angleOf, sub, type Vec } from './utils/geometry.js'
import { seededRandom } from './utils/random.js'

// MatchCore: one authoritative match state advanced by a fixed timestep. The order of systems in step() is the
// whole engine loop; each system lives in its own module and only touches the state it owns.

export interface CorePlayerSetup {
    id: string
    side: Side
    goalkeeper: boolean
    role: RoleGroup
    slot: Slot
    attributes: Attributes
    /** Position-fit multiplier applied to every attribute (1 = natural position). */
    fit: number
    traits: readonly string[]
    onPitch: boolean
    /** Scenario overrides. By default players start in kick-off positions. */
    pos?: Vec
    vel?: Vec
    facing?: number
    directive?: Directive
}

export interface CoreSetup {
    seed: number
    players: CorePlayerSetup[]
    tactics?: Partial<Record<Side, CoreTactics>>
    /** Side that kicks off the first half. */
    kickoff?: Side
    /** +1: home attacks towards x = length in the first half. */
    homeDirection?: 1 | -1
    /** Chosen corner takers per side. */
    takers?: Partial<Record<Side, Partial<Record<'corner', string>>>>
    /** Scenarios start in open play with the ball placed (and optionally owned) here. */
    openPlay?: { ball: Vec; ownerId?: string; velocity?: Vec; height?: number; verticalSpeed?: number }
}

const blankIntent = (pos: Vec) => ({ kind: 'shape' as const, target: { ...pos }, urgency: 0.2, until: 0 })

const createPlayer = (setup: CorePlayerSetup, attackDir: number, config: MatchCoreConfig): PlayerState => {
    const pos = setup.pos ? { ...setup.pos } : { x: config.rules.pitch.length / 2, y: config.rules.pitch.width / 2 }
    return {
        id: setup.id,
        side: setup.side,
        goalkeeper: setup.goalkeeper,
        role: setup.role,
        slot: { ...setup.slot },
        attributes: { ...setup.attributes },
        caps: deriveCapabilities(setup.attributes, setup.goalkeeper, setup.fit, config.attributes),
        traits: [...setup.traits],
        onPitch: setup.onPitch,
        pos,
        vel: setup.vel ? { ...setup.vel } : { x: 0, y: 0 },
        facing: setup.facing ?? (attackDir > 0 ? 0 : Math.PI),
        intent: blankIntent(pos),
        stamina: 1,
        readyAt: 0,
        stunnedUntil: 0,
        nextDecisionAt: 0,
        burst: { until: 0, readyAt: 0, starting: false, marker: null },
        directive: setup.directive ? structuredClone(setup.directive) : null,
        seconds: 0
    }
}

// Lines everybody up for the prepared kick-off. Used at the start of each half only.
const placeForKickoff = (state: MatchState, config: MatchCoreConfig) => {
    state.players.forEach((player) => {
        if (!player.onPitch) return
        player.pos = restartPoint(state, player, config)
        player.vel = { x: 0, y: 0 }
        player.facing = angleOf(sub(state.ball.pos, player.pos))
        player.intent = { kind: 'restart', target: { ...player.pos }, urgency: 0.2, until: 0 }
    })
    markCut(state, 'all')
}

export const createMatch = (setup: CoreSetup, overrides: ConfigOverrides = {}) => {
    const config = resolveConfig(overrides)
    const homeDirection = setup.homeDirection ?? 1
    const kickoff = setup.kickoff ?? 'home'
    const centre = { x: config.rules.pitch.length / 2, y: config.rules.pitch.width / 2 }
    const takers = setup.takers ?? {}
    const state: MatchState = {
        t: 0,
        period: 1,
        lifecycle: setup.openPlay ? 'open_play' : 'kickoff_prep',
        lifecycleSince: 0,
        score: { home: 0, away: 0 },
        ball: { pos: { ...(setup.openPlay?.ball ?? centre) }, z: setup.openPlay?.height ?? 0, vel: { ...(setup.openPlay?.velocity ?? { x: 0, y: 0 }) }, vz: setup.openPlay?.verticalSpeed ?? 0, status: 'dead', ownerId: null, held: false, lastTouch: null, action: null },
        players: setup.players.map((player) => createPlayer(player, player.side === 'home' ? homeDirection : -homeDirection, config)),
        teams: {
            home: { side: 'home', attackDir: homeDirection, tactics: { ...DEFAULT_TACTICS, ...setup.tactics?.home }, phase: 'dead_ball' },
            away: { side: 'away', attackDir: homeDirection > 0 ? -1 : 1, tactics: { ...DEFAULT_TACTICS, ...setup.tactics?.away }, phase: 'dead_ball' }
        },
        possession: { side: null, since: 0, lastControl: 0, lastSide: null },
        possessionTime: { home: 0, away: 0 },
        restart: null,
        lastReception: null,
        firstKickoff: kickoff,
        lastGoal: null,
        assignments: new Map(),
        nextAssignAt: 0,
        supportSpots: new Map(),
        events: [],
        cut: null,
        traitCounters: new Map(),
        random: seededRandom(setup.seed)
    }

    if (setup.openPlay) {
        const owner = state.players.find((player) => player.id === setup.openPlay?.ownerId)
        if (owner) {
            giveControl(state, owner)
            state.possession = { side: owner.side, since: 0, lastControl: 0, lastSide: owner.side }
        } else state.ball.status = 'loose'
    } else {
        state.restart = { kind: 'kickoff', side: kickoff, spot: centre, takerId: chooseTaker(state, 'kickoff', kickoff, centre, takers).id }
        placeForKickoff(state, config)
    }

    // The taker plays the ball: open play resumes and the set-piece delivery is chosen like any other decision.
    const executeRestart = (restart: Restart) => {
        const taker = state.players.find((player) => player.id === restart.takerId)!
        state.ball.pos = { ...restart.spot }
        giveControl(state, taker)
        state.possession = { side: restart.side, since: state.t, lastControl: state.t, lastSide: restart.side }
        state.restart = null
        transition(state, 'open_play')
        emit(state, { type: restart.kind, side: restart.side, playerId: taker.id, x: restart.spot.x, y: restart.spot.y })
        decideCarrier(state, taker, config, restart.kind)
    }

    const step = (): CoreEvent[] => {
        const dt = config.rules.timestep
        state.events = []
        if (state.lifecycle === 'half_time' || state.lifecycle === 'full_time') return state.events
        state.t = Math.round((state.t + dt) * 1e6) / 1e6
        if (updateClock(state, config)) return state.events
        const restart = updateLifecycle(state, config, takers)
        if (restart) executeRestart(restart)
        const refresh = state.t >= state.nextAssignAt
        if (refresh) state.nextAssignAt = state.t + config.positioning.assignInterval
        updatePhases(state, config)
        if (state.lifecycle === 'open_play') {
            if (refresh) assignRoles(state, config)
            updateDecisions(state, config, refresh)
        } else if (refresh) updateRestartIntents(state, config)
        stepMovement(state, config, dt)
        stepStamina(state, config, dt)
        const segment = stepBall(state, config, dt)
        if (state.lifecycle === 'open_play') {
            if (!resolveContacts(state, segment, config)) checkBoundaries(state, segment, config, takers)
            if (state.lifecycle === 'open_play') resolveTackles(state, config)
        }
        updatePossession(state, config, dt)
        return state.events
    }

    const player = (id: string) => state.players.find((candidate) => candidate.id === id) ?? null

    return {
        state,
        config,
        step,
        player,
        startSecondHalf: () => startSecondHalf(state, config, () => placeForKickoff(state, config), takers),
        /** Takes the renderer discontinuity flag set since the last call. */
        takeCut: () => {
            const cut = state.cut
            state.cut = null
            return cut
        },
        isDeadBall: () => state.lifecycle !== 'open_play',
        setTactics: (side: Side, tactics: CoreTactics) => {
            state.teams[side].tactics = { ...tactics }
        },
        setTakers: (side: Side, chosen: Partial<Record<'corner', string>>) => {
            takers[side] = { ...chosen }
        },
        /** Swaps a bench player in for one on the pitch, taking over the slot. Intended for dead-ball moments. */
        substitute: (outId: string, inId: string) => {
            const out = player(outId)
            const incoming = player(inId)
            if (!out || !incoming || !out.onPitch || incoming.onPitch) return false
            out.onPitch = false
            Object.assign(incoming, { onPitch: true, pos: { ...out.pos }, vel: { x: 0, y: 0 }, facing: out.facing, slot: { ...out.slot }, role: incoming.goalkeeper ? 'GK' : out.role, intent: blankIntent(out.pos) })
            if (state.ball.ownerId === out.id) giveControl(state, incoming)
            if (state.restart?.takerId === out.id) state.restart.takerId = incoming.id
            return true
        },
        /** New formation references (and position-fit multipliers) for players on the pitch. */
        setFormation: (changes: Record<string, { slot: Slot; role: RoleGroup; fit: number }>) => {
            Object.entries(changes).forEach(([id, change]) => {
                const target = player(id)
                if (!target) return
                target.slot = { ...change.slot }
                target.role = target.goalkeeper ? 'GK' : change.role
                target.caps = deriveCapabilities(target.attributes, target.goalkeeper, change.fit, config.attributes)
            })
        }
    }
}

export type MatchEngine = ReturnType<typeof createMatch>
