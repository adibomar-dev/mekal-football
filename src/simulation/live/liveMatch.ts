import { FIT_MULTIPLIERS } from '../../config/squadRules.js'
import { createMatch, type CorePlayerSetup, type MatchEngine } from '../../matchcore/engine.js'
import type { ConfigOverrides } from '../../matchcore/config/index.js'
import type { CoreEvent, RoleGroup, Slot } from '../../matchcore/types.js'
import type { Position } from '../../types/player.js'
import { positionGroup } from '../../utils/playerRating.js'
import { positionFit } from '../../utils/positionFit.js'
import { SIM_CONFIG } from '../config.js'
import { toCoreTactics, type TeamTactics } from '../tactics.js'
import type { Side, SimPlayerInput } from '../types.js'
import { frameFromState } from './frames.js'
import { SUBSTITUTION_RULES, type Chunk, type CommandResult, type Frame, type LiveCommand, type LiveSetup, type MatchEvent, type MatchSnapshot, type RosterEntry, type SubstitutionState } from './types.js'

const MAX_SUBSTITUTIONS = SUBSTITUTION_RULES.maximum
const MAX_WINDOWS = SUBSTITUTION_RULES.windows
/** Computer-controlled sides make up to this many fatigue changes after AUTO_SUB_AFTER seconds. */
const AUTO_SUBS = 3
const AUTO_SUB_AFTER = 3600
const AUTO_SUB_STAMINA = 0.62

export const formatClock = (time: number, period: 1 | 2, matchLength: number = SIM_CONFIG.matchLengthSeconds) => {
    const half = matchLength / 2
    const end = period === 1 ? half : matchLength
    if (time >= end) return `${end / 60}+${Math.floor((time - end) / 60) + 1}'`
    return `${Math.max(period === 1 ? 1 : half / 60 + 1, Math.floor(time / 60) + 1)}'`
}

const round = (value: number) => Math.round(value * 10) / 10

/** Squad-builder slot (x 0–100 left → right, y 0–100 attacking end → own goal) as a MatchCore formation reference. */
const toSlot = (x: number, y: number): Slot => ({ depth: (100 - y) / 100, lateral: x / 100 })

const roleOf = (position: Position): RoleGroup => positionGroup(position)

// One match, driven forward in small steps so tactics, substitutions and takers affect what happens next.
// MatchCore owns the football; this class only adds ids, clock text, the substitution rules and frames for playback.
export class LiveMatch {
    readonly roster: RosterEntry[] = []
    private readonly engine: MatchEngine
    private readonly entryOf = new Map<string, RosterEntry>()
    // Each player's formation slot: position plus squad-builder coordinates (x 0–100 left → right, y 0–100 attack → own goal).
    private readonly slots = new Map<string, { position: Position; x: number; y: number }>()
    private readonly tactics: Record<Side, TeamTactics>
    private readonly formation: Record<Side, string>
    private readonly subs: Record<Side, SubstitutionState> = { home: { used: 0, windows: 0, pending: [] }, away: { used: 0, windows: 0, pending: [] } }
    private readonly takers: MatchSnapshot['takers'] = { home: {}, away: {} }
    private readonly setup: LiveSetup
    private readonly matchLength: number
    private outbox: MatchEvent[] = []
    private nextId = 1
    private nextFrameAt = 0
    private atHalfTime = false
    private finished = false

    constructor(setup: LiveSetup, overrides: ConfigOverrides = {}) {
        this.setup = setup
        this.matchLength = setup.matchLengthSeconds ?? SIM_CONFIG.matchLengthSeconds
        const players: CorePlayerSetup[] = []
        ;(['home', 'away'] as Side[]).forEach((side) => {
            const input = setup[side]
            const register = (source: SimPlayerInput, starter: boolean) => {
                const id = `${side}:${source.id}`
                const entry: RosterEntry = {
                    index: this.roster.length,
                    id,
                    side,
                    number: source.number,
                    name: source.name,
                    position: source.position,
                    secondaryPositions: source.secondaryPositions ?? [],
                    goalkeeper: (starter ? source.slotPosition : source.position) === 'GK',
                    starter,
                    playstyles: source.playstyles,
                    attributes: source.attributes
                }
                this.roster.push(entry)
                this.entryOf.set(id, entry)
                if (starter) this.slots.set(id, { position: source.slotPosition, x: source.slotX, y: source.slotY })
                players.push({
                    id,
                    side,
                    goalkeeper: entry.goalkeeper,
                    role: roleOf(starter ? source.slotPosition : source.position),
                    slot: toSlot(source.slotX, source.slotY),
                    attributes: source.attributes,
                    fit: source.fitMultiplier,
                    traits: source.playstyles,
                    onPitch: starter
                })
            }
            input.starters.forEach((source) => register(source, true))
            input.bench.slice(0, SIM_CONFIG.benchSize).forEach((source) => register(source, false))
        })
        this.tactics = { home: setup.tactics.home, away: setup.tactics.away }
        this.formation = { home: setup.home.formation, away: setup.away.formation }
        this.engine = createMatch(
            {
                seed: setup.seed,
                players,
                tactics: { home: toCoreTactics(setup.tactics.home), away: toCoreTactics(setup.tactics.away) },
                takers: { home: { corner: setup.takers?.home?.corner }, away: { corner: setup.takers?.away?.corner } }
            },
            { ...overrides, rules: { ...overrides.rules, halfLength: this.matchLength / 2 } }
        )
        ;(['home', 'away'] as Side[]).forEach((side) => {
            if (setup.takers?.[side]) this.takers[side] = { ...setup.takers[side] }
        })
    }

    private get period(): 1 | 2 {
        return this.engine.state.period
    }

    private clock(time = this.engine.state.t) {
        return formatClock(time, this.period, this.matchLength)
    }

    private make(source: CoreEvent, extra: Partial<MatchEvent> = {}): MatchEvent {
        return {
            id: this.nextId++,
            t: source.t,
            period: this.period,
            clock: source.type === 'half_time' ? 'HT' : source.type === 'full_time' ? 'FT' : this.clock(source.t),
            type: source.type,
            side: source.side,
            playerId: source.playerId,
            secondaryId: source.secondaryId,
            outcome: source.outcome,
            route: source.route,
            x: source.x,
            y: source.y,
            score: { ...this.engine.state.score },
            chance: source.chance,
            playstyles: source.trait ? [source.trait.id] : [...source.traits],
            ...(source.trait ? { trait: { ...source.trait } } : {}),
            ...extra
        }
    }

    // Events that come from the manager or the substitution rules rather than from MatchCore.
    private appEvent(type: 'substitution' | 'tactical_change' | 'formation_change', side: Side, extra: Partial<MatchEvent> = {}) {
        const state = this.engine.state
        this.outbox.push({
            id: this.nextId++, t: state.t, period: this.period, clock: this.clock(), type, side, playerId: null, secondaryId: null, outcome: null, route: null,
            x: round(state.ball.pos.x), y: round(state.ball.pos.y), score: { ...state.score }, chance: null, playstyles: [], ...extra
        })
    }

    private applyPendingSubstitutions(halfTime: boolean) {
        ;(['home', 'away'] as Side[]).forEach((side) => {
            const state = this.subs[side]
            if (!state.pending.length) return
            let made = 0
            state.pending.forEach(({ outId, inId }) => {
                if (!this.engine.substitute(outId, inId)) return
                made += 1
                state.used += 1
                this.moveSlot(outId, inId)
                this.appEvent('substitution', side, { playerId: inId, secondaryId: outId, outcome: 'manager' })
            })
            if (made && !halfTime) state.windows += 1
            state.pending = []
        })
    }

    private moveSlot(outId: string, inId: string) {
        const slot = this.slots.get(outId) ?? null
        if (slot) this.slots.set(inId, slot)
        this.slots.delete(outId)
    }

    // Computer-managed sides replace their most tired outfield player late in the match, at dead balls only.
    private autoSubstitutions() {
        const state = this.engine.state
        if (state.t < AUTO_SUB_AFTER) return
        ;(['home', 'away'] as Side[]).forEach((side) => {
            if (this.setup.manual.includes(side) || this.subs[side].used >= AUTO_SUBS) return
            const tired = state.players.filter((player) => player.side === side && player.onPitch && !player.goalkeeper && player.stamina < AUTO_SUB_STAMINA).sort((a, b) => a.stamina - b.stamina)[0]
            if (!tired) return
            const group = tired.role
            const bench = state.players.filter((player) => player.side === side && !player.onPitch && player.seconds === 0 && !player.goalkeeper)
            const incoming = bench.find((player) => player.role === group) ?? bench[0]
            if (!incoming || !this.engine.substitute(tired.id, incoming.id)) return
            this.subs[side].used += 1
            this.moveSlot(tired.id, incoming.id)
            this.appEvent('substitution', side, { playerId: incoming.id, secondaryId: tired.id, outcome: 'fatigue' })
        })
    }

    advance(until: number): Chunk {
        const frames: Frame[] = []
        const engine = this.engine
        while (!this.finished && !this.atHalfTime && engine.state.t < until) {
            if (engine.isDeadBall()) {
                this.applyPendingSubstitutions(false)
                this.autoSubstitutions()
            }
            const events = engine.step()
            for (const source of events) {
                this.outbox.push(this.make(source))
                if (source.type === 'half_time') this.atHalfTime = true
                if (source.type === 'full_time') this.finished = true
            }
            const cut = engine.takeCut()
            if (cut || engine.state.t >= this.nextFrameAt - 1e-6) {
                frames.push(frameFromState(engine.state, cut))
                this.nextFrameAt = engine.state.t + SIM_CONFIG.frameSeconds
            }
        }
        const events = this.outbox
        this.outbox = []
        return { events, frames, snapshot: this.snapshot() }
    }

    resumeSecondHalf() {
        if (!this.atHalfTime) return
        this.applyPendingSubstitutions(true)
        this.engine.startSecondHalf()
        this.atHalfTime = false
    }

    command(command: LiveCommand): CommandResult {
        if (this.finished) return { ok: false, message: 'The match is over.' }
        switch (command.kind) {
            case 'tactics':
                this.tactics[command.side] = command.tactics
                this.engine.setTactics(command.side, toCoreTactics(command.tactics))
                this.appEvent('tactical_change', command.side, { outcome: 'manager' })
                return { ok: true, message: 'Tactics updated.', effectiveAt: this.clock() }
            case 'formation':
                return this.changeFormation(command.side, command.formation, command.slots)
            case 'takers':
                this.takers[command.side] = { ...command.takers }
                this.engine.setTakers(command.side, { corner: command.takers.corner })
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
        const out = this.engine.player(outId)
        const incoming = this.engine.player(inId)
        if (!out || !out.onPitch || out.side !== side) return { ok: false, message: 'That player is not on the pitch.' }
        if (!incoming || incoming.onPitch || incoming.seconds > 0 || incoming.side !== side) return { ok: false, message: 'That player is not available on the bench.' }
        if (state.pending.some((item) => item.outId === outId || item.inId === inId)) return { ok: false, message: 'That change is already planned.' }
        if (state.used + state.pending.length >= MAX_SUBSTITUTIONS) return { ok: false, message: `All ${MAX_SUBSTITUTIONS} substitutions are used.` }
        if (!this.atHalfTime && state.windows >= MAX_WINDOWS && !state.pending.length) return { ok: false, message: `All ${MAX_WINDOWS} in-play substitution windows are used. You can still change at half-time.` }
        state.pending.push({ outId, inId })
        return { ok: true, message: this.atHalfTime ? 'Comes on for the second half.' : 'Comes on at the next stoppage.', effectiveAt: this.atHalfTime ? `${this.matchLength / 120}'` : 'next stoppage' }
    }

    private changeFormation(side: Side, formation: string, slots: Record<string, { position: Position; x: number; y: number }>): CommandResult {
        const active = this.engine.state.players.filter((player) => player.side === side && player.onPitch)
        if (active.some((player) => !slots[player.id])) return { ok: false, message: 'Every player on the pitch needs a position.' }
        this.formation[side] = formation
        this.engine.setFormation(Object.fromEntries(active.map((player) => {
            const entry = this.entryOf.get(player.id)!
            const slot = slots[player.id]!
            this.slots.set(player.id, { position: slot.position, x: slot.x, y: slot.y })
            const fit = FIT_MULTIPLIERS[positionFit(entry.position, slot.position, entry.secondaryPositions)]
            return [player.id, { slot: toSlot(slot.x, slot.y), role: roleOf(slot.position), fit }]
        })))
        this.appEvent('formation_change', side, { outcome: formation })
        return { ok: true, message: 'Formation changed.', effectiveAt: this.clock() }
    }

    snapshot(): MatchSnapshot {
        const state = this.engine.state
        const owned = state.possessionTime.home + state.possessionTime.away
        const home = owned ? Math.round((state.possessionTime.home / owned) * 100) : 50
        return {
            t: state.t,
            period: this.finished ? 'ended' : state.period,
            phase: state.lifecycle,
            clock: this.finished ? 'FT' : this.atHalfTime ? 'HT' : this.clock(),
            score: { ...state.score },
            possession: { home, away: 100 - home },
            players: this.roster.map((entry, index) => {
                const player = state.players[index]!
                return {
                    id: entry.id,
                    onPitch: player.onPitch,
                    stamina: Math.round(player.stamina * 100),
                    yellow: 0,
                    red: false,
                    slot: this.slots.get(entry.id)?.position ?? null,
                    slotX: this.slots.get(entry.id)?.x ?? null,
                    slotY: this.slots.get(entry.id)?.y ?? null,
                    minutes: Math.round(player.seconds / 60)
                }
            }),
            subs: { home: { ...this.subs.home, pending: [...this.subs.home.pending] }, away: { ...this.subs.away, pending: [...this.subs.away.pending] } },
            tactics: { ...this.tactics },
            formation: { ...this.formation },
            takers: { home: { ...this.takers.home }, away: { ...this.takers.away } },
            playstyles: [...state.traitCounters.values()].map((counter) => ({ playerId: counter.playerId, playstyle: counter.trait, opportunities: counter.opportunities, activations: counter.applied })),
            atHalfTime: this.atHalfTime,
            finished: this.finished
        }
    }

    get time() {
        return this.engine.state.t
    }

    get isFinished() {
        return this.finished
    }

    get isAtHalfTime() {
        return this.atHalfTime
    }

    /** Read-only access for analysis scripts. */
    get core() {
        return this.engine
    }
}
