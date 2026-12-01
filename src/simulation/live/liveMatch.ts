import type { Player as EnginePlayer, RealTimeMatchEvent, SimulatedPlayer } from '@bleckert/football-simulator'
import { FIT_MULTIPLIERS } from '../../config/squadRules.js'
import type { Position } from '../../types/player.js'
import { positionFit } from '../../utils/positionFit.js'
import { buildEngineTeam, toEngineAttributes, toEnginePosition } from '../adapters/engineAdapter.js'
import { seededRandom, SIM_CONFIG } from '../config.js'
import { MekalEngine, type SetPieceKind } from '../engines/mekalEngine.js'
import { toEngineTactics, type TeamTactics } from '../tactics.js'
import type { PlaystyleActivation, Side } from '../types.js'
import type { Chunk, CommandResult, EventType, Frame, LiveCommand, LiveSetup, MatchEvent, MatchSnapshot, RosterEntry, SubstitutionState } from './types.js'

const MAX_SUBSTITUTIONS = 5
const MAX_WINDOWS = 3
const LINK_WINDOW = 4
const HALF = SIM_CONFIG.matchLengthSeconds / 2

// Which playstyle hooks can be credited on which canonical events, and to which participant.
const LINKS: Partial<Record<EventType, { hooks: string[]; role: 'player' | 'secondary' }[]>> = {
    goal: [{ hooks: ['shot', 'penalty', 'set_piece'], role: 'player' }],
    save: [{ hooks: ['save', 'penalty_save'], role: 'player' }],
    penalty: [{ hooks: ['penalty'], role: 'player' }, { hooks: ['penalty_save'], role: 'secondary' }],
    blocked: [{ hooks: ['block'], role: 'player' }],
    tackle: [{ hooks: ['tackle'], role: 'player' }],
    interception: [{ hooks: ['interception'], role: 'player' }],
    keeper_claim: [{ hooks: ['sweep'], role: 'player' }],
    corner: [{ hooks: ['set_piece'], role: 'player' }],
    free_kick: [{ hooks: ['set_piece'], role: 'player' }],
    pass: [{ hooks: ['pass'], role: 'player' }],
    aerial_duel: [{ hooks: ['aerial'], role: 'player' }]
}

const DIRECT: Partial<Record<string, EventType>> = {
    dribble: 'dribble', tackle: 'tackle', shot: 'shot', goal: 'goal', save: 'save', miss: 'miss', blocked_shot: 'blocked',
    foul: 'foul', advantage: 'advantage', yellow_card: 'yellow_card', red_card: 'red_card', corner: 'corner', penalty: 'penalty',
    throw_in: 'throw_in', goal_kick: 'goal_kick', goalkeeper_claim: 'keeper_claim', goalkeeper_punch: 'keeper_claim', aerial_duel: 'aerial_duel',
    injury: 'injury', substitution: 'substitution', kickoff: 'kickoff', half_time: 'half_time', full_time: 'full_time', tactical_change: 'tactical_change'
}

export const formatClock = (time: number, period: 1 | 2) => {
    const end = period === 1 ? HALF : SIM_CONFIG.matchLengthSeconds
    if (time >= end) return `${end / 60}+${Math.floor((time - end) / 60) + 1}'`
    return `${Math.max(period === 1 ? 1 : HALF / 60 + 1, Math.floor(time / 60) + 1)}'`
}

const round = (value: number) => Math.round(value * 10) / 10

// One match, driven forward in small steps so tactics, substitutions and takers affect what happens next.
export class LiveMatch {
    readonly roster: RosterEntry[] = []
    private readonly engine: MekalEngine
    private readonly idOf = new Map<EnginePlayer, string>()
    private readonly entryOf = new Map<string, RosterEntry>()
    private readonly simOf = new Map<string, SimulatedPlayer>()
    private readonly simIndex = new Map<string, number>()
    private readonly slots = new Map<string, Position>()
    private readonly seconds = new Map<string, number>()
    private readonly linked = new Set<PlaystyleActivation>()
    private readonly tactics: Record<Side, TeamTactics>
    private readonly formation: Record<Side, string>
    private readonly subs: Record<Side, SubstitutionState> = { home: { used: 0, windows: 0, pending: [] }, away: { used: 0, windows: 0, pending: [] } }
    private readonly takers: MatchSnapshot['takers'] = { home: {}, away: {} }
    private outbox: MatchEvent[] = []
    private nextId = 1
    private period: 1 | 2 = 1
    private possession = { home: 0, away: 0 }
    private lastPassInaccurate = false
    private lastReceive: { receiver: string; passer: string; side: Side; t: number } | null = null
    private atHalfTime = false
    private finished = false

    private readonly setup: LiveSetup

    constructor(setup: LiveSetup) {
        this.setup = setup
        const built = { home: buildEngineTeam(setup.home, true), away: buildEngineTeam(setup.away, false) }
        ;(['home', 'away'] as Side[]).forEach((side) => {
            built[side].team.players.forEach((player, index) => {
                const source = built[side].lookup.get(player)
                if (!source) return
                const id = `${side}:${source.id}`
                this.idOf.set(player, id)
                const entry: RosterEntry = {
                    index: this.roster.length,
                    id,
                    side,
                    number: source.number,
                    name: source.name,
                    position: source.position,
                    secondaryPositions: source.secondaryPositions ?? [],
                    goalkeeper: source.position === 'GK',
                    starter: index < 11,
                    playstyles: source.playstyles,
                    attributes: source.attributes
                }
                this.roster.push(entry)
                this.entryOf.set(id, entry)
                if (index < 11) this.slots.set(id, source.slotPosition)
            })
        })
        this.tactics = { home: setup.tactics.home, away: setup.tactics.away }
        this.formation = { home: setup.home.formation, away: setup.away.formation }
        this.engine = new MekalEngine(built.home.team, built.away.team, {
            tickSeconds: SIM_CONFIG.tickSeconds,
            matchLengthSeconds: setup.matchLengthSeconds ?? SIM_CONFIG.matchLengthSeconds,
            random: seededRandom(setup.seed),
            homeTactics: toEngineTactics(setup.tactics.home, setup.home.formation),
            awayTactics: toEngineTactics(setup.tactics.away, setup.away.formation)
        }, (player) => this.entryOf.get(this.idOf.get(player) ?? '')?.playstyles ?? [], (player) => this.idOf.get(player) ?? '')
        setup.manual.forEach((side) => this.engine.manualSides.add(side))
        const register = (sim: SimulatedPlayer) => {
            const id = this.idOf.get(sim.player)
            if (!id) return
            this.simOf.set(id, sim)
            this.simIndex.set(sim.id, this.entryOf.get(id)!.index)
        }
        this.engine.state.players.forEach(register)
        this.engine.state.bench.home.forEach(register)
        this.engine.state.bench.away.forEach(register)
        ;(['home', 'away'] as Side[]).forEach((side) => {
            const takers = setup.takers?.[side]
            if (takers) this.setTakers(side, takers)
        })
        this.engine.start()
    }

    private clock(time = this.engine.state.time) {
        return formatClock(time, this.period)
    }

    private make(type: EventType, source: RealTimeMatchEvent | null, extra: Partial<MatchEvent> = {}): MatchEvent {
        const playerId = source?.player ? this.idOf.get(source.player) ?? null : null
        const secondaryId = source?.secondaryPlayer ? this.idOf.get(source.secondaryPlayer) ?? null : null
        const t = source?.time ?? this.engine.state.time
        const event: MatchEvent = {
            id: this.nextId++,
            t,
            period: this.period,
            clock: type === 'half_time' ? 'HT' : type === 'full_time' ? 'FT' : this.clock(t),
            type,
            side: source?.teamSide ?? null,
            playerId,
            secondaryId,
            outcome: source?.outcome ?? null,
            route: null,
            x: round(source?.position.x ?? this.engine.state.ball.x),
            y: round(source?.position.y ?? this.engine.state.ball.y),
            score: { ...(source?.score ?? this.engine.state.score) },
            chance: source?.chanceQuality === undefined ? null : Math.round(source.chanceQuality * 100) / 100,
            playstyles: [],
            ...extra
        }
        event.playstyles = this.link(event)
        return event
    }

    private link(event: MatchEvent) {
        const rules = LINKS[event.type]
        if (!rules) return []
        const found: string[] = []
        const activations = this.engine.activations
        for (let index = activations.length - 1; index >= 0; index -= 1) {
            const activation = activations[index]!
            if (activation.time < event.t - LINK_WINDOW) break
            if (activation.time > event.t || this.linked.has(activation)) continue
            const matches = rules.some(({ hooks, role }) => hooks.includes(activation.hook) && activation.playerId === (role === 'player' ? event.playerId : event.secondaryId))
            if (!matches) continue
            this.linked.add(activation)
            if (!found.includes(activation.playstyle)) found.push(activation.playstyle)
        }
        return found
    }

    private translate(source: RealTimeMatchEvent): MatchEvent | null {
        switch (source.type) {
            case 'pass': {
                this.lastPassInaccurate = Boolean(source.outcome?.endsWith('_inaccurate'))
                return this.make('pass', source, { route: source.outcome?.replace(/_inaccurate$/, '') ?? null, outcome: this.lastPassInaccurate ? 'inaccurate' : 'accurate' })
            }
            case 'receive': {
                const event = this.make('pass_completed', source)
                if (event.playerId && event.secondaryId && event.side) this.lastReceive = { receiver: event.playerId, passer: event.secondaryId, side: event.side, t: event.t }
                return event
            }
            case 'interception': {
                const misplaced = source.outcome === 'poor_first_touch' || this.lastPassInaccurate
                return this.make(misplaced ? 'possession_change' : 'interception', source, { outcome: source.outcome === 'poor_first_touch' ? 'heavy_touch' : misplaced ? 'misplaced_pass' : 'interception' })
            }
            case 'recovery':
            case 'second_ball':
                return this.make('possession_change', source, { outcome: 'loose_ball' })
            case 'free_kick':
                return this.make('free_kick', source, { outcome: source.outcome === 'direct_free_kick' ? 'direct' : 'indirect' })
            case 'role_change':
            case 'challenge':
            case 'match_start':
                return null
            default: {
                const type = DIRECT[source.type]
                if (!type) return null
                const route = type === 'goal' || type === 'miss' ? source.outcome?.replace(/_(goal|miss|deflected_behind)$/, '') ?? null : null
                const event = this.make(type, source, { route })
                if (type === 'goal' && source.outcome !== 'penalty_goal') {
                    const receive = this.lastReceive
                    if (receive && receive.receiver === event.playerId && receive.side === event.side && event.t - receive.t < 15) event.secondaryId = receive.passer
                }
                return event
            }
        }
    }

    private frame(): Frame {
        const state = this.engine.state
        const positions = new Array<number>(this.roster.length * 2).fill(-1)
        state.players.forEach((sim) => {
            const index = this.simIndex.get(sim.id)
            if (index === undefined) return
            positions[index * 2] = round(sim.x)
            positions[index * 2 + 1] = round(sim.y)
        })
        const action = state.activeBallAction as { type: string; origin: { x: number; y: number }; target: { x: number; y: number }; route?: string; targetKind?: string } | null
        let height = 0
        if (action?.origin && action.target) {
            const total = Math.hypot(action.target.x - action.origin.x, action.target.y - action.origin.y) || 1
            const progress = Math.min(1, Math.hypot(state.ball.x - action.origin.x, state.ball.y - action.origin.y) / total)
            const lofted = action.type === 'pass' && (action.targetKind === 'contest' || ['cross', 'switch_of_play', 'long_kick'].includes(action.route ?? ''))
            const peak = action.type === 'shot' ? (action.route === 'long_shot' ? 1.4 : 0.7) : lofted ? Math.min(6, Math.max(2, total * 0.12)) : 0.1
            height = 4 * peak * progress * (1 - progress)
        }
        return { t: state.time, ball: [round(state.ball.x), round(state.ball.y), round(height)], owner: state.ball.owner ? this.simIndex.get(state.ball.owner.id) ?? -1 : -1, positions }
    }

    private stoppage() {
        return this.atHalfTime || this.engine.state.phase !== 'open_play'
    }

    private applyPendingSubstitutions(halfTime: boolean) {
        ;(['home', 'away'] as Side[]).forEach((side) => {
            const state = this.subs[side]
            if (!state.pending.length) return
            let made = 0
            state.pending.forEach(({ outId, inId }) => {
                const out = this.simOf.get(outId)
                const incoming = this.simOf.get(inId)
                if (!out || !incoming || !out.onPitch) return
                const event = this.engine.substitute(out.id, incoming.id, 'manager')
                if (!event) return
                made += 1
                state.used += 1
                const slot = this.slots.get(outId) ?? null
                if (slot) this.slots.set(inId, slot)
                this.slots.delete(outId)
                this.outbox.push(this.make('substitution', event, { side }))
            })
            if (made && !halfTime) state.windows += 1
            state.pending = []
        })
    }

    advance(until: number): Chunk {
        const events: MatchEvent[] = this.outbox
        this.outbox = []
        const frames: Frame[] = []
        const engine = this.engine
        while (!this.finished && !this.atHalfTime && engine.state.time < until) {
            if (this.stoppage()) this.applyPendingSubstitutions(false)
            events.push(...this.outbox)
            this.outbox = []
            const slice = engine.tick()
            engine.snapshots.length = 0
            const owner = slice.state.ball.owner
            if (owner && slice.state.phase === 'open_play') this.possession[owner.side] += 1
            slice.state.players.forEach((sim) => {
                const id = this.idOf.get(sim.player)
                if (id) this.seconds.set(id, (this.seconds.get(id) ?? 0) + SIM_CONFIG.tickSeconds)
            })
            for (const source of slice.events) {
                const event = this.translate(source)
                if (!event) continue
                if (this.lastReceive && event.side && event.side !== this.lastReceive.side && ['interception', 'possession_change', 'tackle', 'keeper_claim', 'save'].includes(event.type)) this.lastReceive = null
                events.push(event)
                if (event.type === 'substitution') {
                    const out = event.secondaryId
                    if (out && event.playerId) {
                        const slot = this.slots.get(out)
                        if (slot) this.slots.set(event.playerId, slot)
                        this.slots.delete(out)
                        if (event.side && this.setup.manual.includes(event.side)) this.subs[event.side].used += 1
                    }
                }
                if (event.type === 'half_time') {
                    this.period = 2
                    this.atHalfTime = true
                }
                if (event.type === 'full_time') this.finished = true
            }
            frames.push(this.frame())
        }
        events.push(...this.outbox)
        this.outbox = []
        return { events, frames, snapshot: this.snapshot() }
    }

    resumeSecondHalf() {
        if (!this.atHalfTime) return
        this.applyPendingSubstitutions(true)
        this.atHalfTime = false
    }

    command(command: LiveCommand): CommandResult {
        if (this.finished) return { ok: false, message: 'The match is over.' }
        switch (command.kind) {
            case 'tactics': {
                this.tactics[command.side] = command.tactics
                const event = this.engine.applyTacticalChange(command.side, toEngineTactics(command.tactics, this.formation[command.side]), 'manager')
                this.outbox.push(this.make('tactical_change', event, { side: command.side }))
                return { ok: true, message: 'Tactics updated.', effectiveAt: this.clock() }
            }
            case 'formation':
                return this.changeFormation(command.side, command.formation, command.slots)
            case 'takers':
                this.setTakers(command.side, command.takers)
                return { ok: true, message: 'Set-piece takers updated.', effectiveAt: this.clock() }
            case 'cancelSubstitute': {
                const state = this.subs[command.side]
                state.pending = state.pending.filter((item) => item.outId !== command.outId)
                return { ok: true, message: 'Substitution cancelled.', effectiveAt: this.clock() }
            }
            case 'substitute':
                return this.requestSubstitution(command.side, command.outId, command.inId)
        }
    }

    private requestSubstitution(side: Side, outId: string, inId: string): CommandResult {
        const state = this.subs[side]
        const out = this.simOf.get(outId)
        const incoming = this.simOf.get(inId)
        if (!out || !out.onPitch || out.redCard) return { ok: false, message: 'That player is not on the pitch.' }
        if (!incoming || !this.engine.state.bench[side].includes(incoming)) return { ok: false, message: 'That player is not available on the bench.' }
        if (state.pending.some((item) => item.outId === outId || item.inId === inId)) return { ok: false, message: 'That change is already planned.' }
        if (state.used + state.pending.length >= MAX_SUBSTITUTIONS) return { ok: false, message: `All ${MAX_SUBSTITUTIONS} substitutions are used.` }
        if (!this.atHalfTime && state.windows >= MAX_WINDOWS && !state.pending.length) return { ok: false, message: 'All three in-play substitution windows are used. You can still change at half-time.' }
        state.pending.push({ outId, inId })
        return { ok: true, message: this.atHalfTime ? 'Comes on for the second half.' : 'Comes on at the next stoppage.', effectiveAt: this.atHalfTime ? `${HALF / 60}'` : 'next stoppage' }
    }

    private changeFormation(side: Side, formation: string, slots: Record<string, { position: Position; x: number }>): CommandResult {
        const active = this.engine.state.players.filter((sim) => sim.side === side)
        const ids = active.map((sim) => this.idOf.get(sim.player)!)
        if (ids.some((id) => !slots[id])) return { ok: false, message: 'Every player on the pitch needs a position.' }
        this.formation[side] = formation
        this.engine.applyTacticalChange(side, toEngineTactics(this.tactics[side], formation), 'manager_formation')
        active.forEach((sim) => {
            const id = this.idOf.get(sim.player)!
            const entry = this.entryOf.get(id)!
            const slot = slots[id]!
            this.slots.set(id, slot.position)
            const fit = FIT_MULTIPLIERS[positionFit(entry.position, slot.position, entry.secondaryPositions)]
            Object.assign(sim.attributes, toEngineAttributes({ attributes: entry.attributes, position: entry.position, fitMultiplier: fit }))
            this.engine.applyRoleChange(sim.id, toEnginePosition(slot.position, slot.x), 'manager_formation')
        })
        this.outbox.push(this.make('formation_change', null, { side, outcome: formation }))
        return { ok: true, message: 'Formation changed.', effectiveAt: this.clock() }
    }

    private setTakers(side: Side, takers: Partial<Record<SetPieceKind, string>>) {
        this.takers[side] = { ...takers }
        this.engine.takers[side] = Object.fromEntries(Object.entries(takers).flatMap(([kind, id]) => {
            const sim = id ? this.simOf.get(id) : undefined
            return sim ? [[kind, sim.id]] : []
        }))
    }

    snapshot(): MatchSnapshot {
        const state = this.engine.state
        const owned = this.possession.home + this.possession.away
        const home = owned ? Math.round((this.possession.home / owned) * 100) : 50
        return {
            t: state.time,
            period: state.period,
            phase: state.phase,
            clock: this.finished ? 'FT' : this.atHalfTime ? 'HT' : this.clock(),
            score: { ...state.score },
            possession: { home, away: 100 - home },
            players: this.roster.map((entry) => {
                const sim = this.simOf.get(entry.id)
                return {
                    id: entry.id,
                    onPitch: Boolean(sim?.onPitch && state.players.includes(sim)),
                    stamina: Math.round(sim?.stamina ?? 100),
                    yellow: sim?.yellowCards ?? 0,
                    red: Boolean(sim?.redCard),
                    slot: this.slots.get(entry.id) ?? null,
                    minutes: Math.round((this.seconds.get(entry.id) ?? 0) / 60)
                }
            }),
            subs: { home: { ...this.subs.home, pending: [...this.subs.home.pending] }, away: { ...this.subs.away, pending: [...this.subs.away.pending] } },
            tactics: { ...this.tactics },
            formation: { ...this.formation },
            takers: { home: { ...this.takers.home }, away: { ...this.takers.away } },
            playstyles: [...this.engine.usage.values()].map((entry) => ({ ...entry })),
            atHalfTime: this.atHalfTime,
            finished: this.finished
        }
    }

    get activations() {
        return this.engine.activations
    }

    get time() {
        return this.engine.state.time
    }

    get isFinished() {
        return this.finished
    }

    get isAtHalfTime() {
        return this.atHalfTime
    }
}
