import { contactDelay, type CharacterMetadata } from './metadata.js'
import type { ActionAnim, BallSegment, HighlightEvent, HighlightPlayer, HighlightScript, PlayerAction, Point, Side, TeamInfo, View, Waypoint } from './types.js'

export const PITCH = { length: 104, width: 68 }

const MAX_SPEED = 6.8
const GOAL_Y = PITCH.width / 2

export interface SquadSlot {
    number: number
    name: string
    base: Point
    goalkeeper?: boolean
}

export interface BuilderSetup {
    id: string
    title: string
    home: TeamInfo
    away: TeamInfo
    homeSquad: SquadSlot[]
    awaySquad: SquadSlot[]
    startClock: number
    startScore: { home: number; away: number }
}

type Moves = Record<string, Point>

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const round = (value: number) => Math.round(value * 1000) / 1000
const other = (side: Side): Side => (side === 'home' ? 'away' : 'home')

// Converts between a team's own frame (always attacking towards +x) and pitch coordinates.
const toPitch = (side: Side, point: Point): Point => (side === 'home' ? point : { x: PITCH.length - point.x, y: PITCH.width - point.y })

export const faceTowards = (from: Point, to: Point): View => {
    const dx = to.x - from.x
    const dy = to.y - from.y
    if (Math.abs(dx) >= Math.abs(dy) * 0.8) return dx >= 0 ? 'right' : 'left'
    return dy >= 0 ? 'down' : 'up'
}

export class ScriptBuilder {
    private time = 0
    private owner: string | null = null
    private heldSince = 0
    private heldInHands = false
    private readonly positions = new Map<string, Point>()
    private readonly tracks: Record<string, Waypoint[]> = {}
    private readonly actions: PlayerAction[] = []
    private readonly ball: BallSegment[] = []
    private readonly events: HighlightEvent[] = []
    private readonly players: HighlightPlayer[]
    private readonly bases = new Map<string, Point>()
    private score: { home: number; away: number }
    private lastBall: Point = { x: PITCH.length / 2, y: GOAL_Y }

    private readonly meta: CharacterMetadata
    private readonly setup: BuilderSetup

    constructor(meta: CharacterMetadata, setup: BuilderSetup) {
        this.meta = meta
        this.setup = setup
        this.score = { ...setup.startScore }
        const make = (side: Side, squad: SquadSlot[]) =>
            squad.map((slot) => {
                const id = `${side}-${slot.number}`
                this.bases.set(id, slot.base)
                return { id, side, number: slot.number, name: slot.name, goalkeeper: Boolean(slot.goalkeeper) }
            })
        this.players = [...make('home', setup.homeSquad), ...make('away', setup.awaySquad)]
    }

    get now() {
        return this.time
    }

    player(id: string) {
        const player = this.players.find((candidate) => candidate.id === id)
        if (!player) throw new Error(`Unknown player ${id}`)
        return player
    }

    at(id: string) {
        return { ...this.positions.get(id)! }
    }

    keeper(side: Side) {
        return this.players.find((player) => player.side === side && player.goalkeeper)!.id
    }

    // Where a player wants to be given the ball position and who has it.
    shape(id: string, ball: Point, possession: Side): Point {
        const player = this.player(id)
        const base = this.bases.get(id)!
        const own = player.side === 'home' ? ball : { x: PITCH.length - ball.x, y: PITCH.width - ball.y }
        if (player.goalkeeper) return toPitch(player.side, { x: clamp(base.x + (own.x - 52) * 0.1, 2.5, 14), y: GOAL_Y + (own.y - GOAL_Y) * 0.18 })
        const attacking = possession === player.side
        const target = attacking
            ? { x: base.x + (own.x - 40) * 0.55 + 4, y: base.y + (own.y - GOAL_Y) * 0.22 }
            : { x: base.x + (own.x - 52) * 0.5 - 5, y: GOAL_Y + (base.y - GOAL_Y) * 0.78 + (own.y - GOAL_Y) * 0.38 }
        return toPitch(player.side, { x: clamp(target.x, 3, 100), y: clamp(target.y, 3, 65) })
    }

    private waypoint(id: string, t: number, point: Point) {
        const track = (this.tracks[id] ??= [])
        const last = track.at(-1)
        let next = point
        if (last) {
            const reach = MAX_SPEED * Math.max(0.05, t - last.t)
            const gap = distance(last, point)
            if (gap > reach) next = { x: last.x + ((point.x - last.x) * reach) / gap, y: last.y + ((point.y - last.y) * reach) / gap }
        }
        const entry = { t: round(t), x: round(next.x), y: round(next.y) }
        if (last && Math.abs(last.t - entry.t) < 0.001) track[track.length - 1] = entry
        else track.push(entry)
        this.positions.set(id, { x: entry.x, y: entry.y })
    }

    private settle(t: number, ballAt: Point, moves: Moves = {}, possession: Side = this.possession()) {
        this.lastBall = ballAt
        this.players.forEach((player) => this.waypoint(player.id, t, moves[player.id] ?? this.shape(player.id, ballAt, possession)))
    }

    private possession(): Side {
        return this.owner ? this.player(this.owner).side : 'home'
    }

    private releaseBall(t: number) {
        if (this.owner) this.ball.push({ kind: 'held', t0: round(this.heldSince), t1: round(t), playerId: this.owner, hands: this.heldInHands })
        this.owner = null
    }

    private takeBall(id: string, t: number, hands = false) {
        this.owner = id
        this.heldSince = t
        this.heldInHands = hands
    }

    private act(playerId: string, anim: ActionAnim, t: number, face?: View, loop = false) {
        this.actions.push({ playerId, anim, t: round(t), face, loop })
    }

    say(text: string, offset = 0) {
        this.events.push({ kind: 'commentary', t: round(this.time + offset), text })
        return this
    }

    focus(id: string, duration: number, offset = 0) {
        this.events.push({ kind: 'focus', t: round(this.time + offset), playerId: id, duration })
        return this
    }

    start(ownerId: string, moves: Moves = {}) {
        const ownerBase = moves[ownerId] ?? this.shape(ownerId, toPitch(this.player(ownerId).side, this.bases.get(ownerId)!), this.player(ownerId).side)
        this.takeBall(ownerId, 0)
        this.settle(0, ownerBase, { ...moves, [ownerId]: ownerBase }, this.player(ownerId).side)
        return this
    }

    // The ball carrier dribbles (or holds) while everyone else moves into shape.
    carry(duration: number, to?: Point, moves: Moves = {}) {
        const ownerId = this.owner!
        const end = this.time + duration
        const target = to ?? this.at(ownerId)
        this.settle(end, target, { ...moves, [ownerId]: target })
        this.time = end
        return this
    }

    pass(fromId: string, toId: string, target: Point, options: { lofted?: boolean; anim?: ActionAnim; moves?: Moves } = {}) {
        const anim = options.anim ?? (options.lofted ? 'Kick' : 'Pass')
        const origin = this.at(fromId)
        const face = faceTowards(origin, target)
        this.act(fromId, anim, this.time, face)
        const release = this.time + contactDelay(this.meta, anim, face)
        this.waypoint(fromId, release, origin)
        this.releaseBall(release)
        const length = distance(origin, target)
        const flight = Math.max(0.45, options.lofted ? length / 17 : length / 15)
        const arrival = release + flight
        this.ball.push({ kind: 'flight', t0: round(release), t1: round(arrival), from: origin, to: target, peak: options.lofted ? clamp(length * 0.12, 2, 7) : 0.15 })
        this.settle(arrival, target, { ...options.moves, [toId]: target }, this.player(toId).side)
        this.takeBall(toId, arrival)
        this.time = arrival
        return this
    }

    intercept(fromId: string, defenderId: string, target: Point, moves: Moves = {}) {
        const origin = this.at(fromId)
        const face = faceTowards(origin, target)
        this.act(fromId, 'Pass', this.time, face)
        const release = this.time + contactDelay(this.meta, 'Pass', face)
        this.waypoint(fromId, release, origin)
        this.releaseBall(release)
        const arrival = release + Math.max(0.4, distance(origin, target) / 15)
        this.ball.push({ kind: 'flight', t0: round(release), t1: round(arrival), from: origin, to: target, peak: 0.15 })
        this.settle(arrival, target, { ...moves, [defenderId]: target }, this.player(defenderId).side)
        this.takeBall(defenderId, arrival)
        this.time = arrival
        return this
    }

    tackle(defenderId: string, moves: Moves = {}) {
        const victimId = this.owner!
        const spot = this.at(victimId)
        const start = this.at(defenderId)
        const face = faceTowards(start, spot)
        this.act(defenderId, 'SlideTackle', this.time, face)
        const contact = this.time + contactDelay(this.meta, 'SlideTackle', face)
        this.settle(contact, spot, { ...moves, [defenderId]: spot, [victimId]: spot })
        this.releaseBall(contact)
        this.takeBall(defenderId, contact)
        this.time = contact
        return this
    }

    shoot(shooterId: string, target: Point, outcome: 'goal' | 'save' | 'wide', moves: Moves = {}) {
        const shooter = this.player(shooterId)
        const keeperId = this.keeper(other(shooter.side))
        const origin = this.at(shooterId)
        const face = faceTowards(origin, target)
        this.act(shooterId, 'Kick', this.time, face)
        const release = this.time + contactDelay(this.meta, 'Kick', face)
        this.waypoint(shooterId, release, origin)
        this.releaseBall(release)
        const flight = Math.max(0.35, distance(origin, target) / 24)
        const arrival = release + flight
        const keeper = this.at(keeperId)
        const keeperFace: View = shooter.side === 'home' ? 'left' : 'right'
        const towardsLeftHand = shooter.side === 'home' ? target.y > keeper.y : target.y < keeper.y
        const dive: ActionAnim = outcome === 'save' && Math.abs(target.y - keeper.y) < 1.2 ? 'GKCatch' : towardsLeftHand ? 'GKDiveLeft' : 'GKDiveRight'
        const reaction = Math.max(release + 0.08, arrival - (dive === 'GKCatch' ? 0.25 : 0.42))
        this.waypoint(keeperId, reaction, keeper)
        this.act(keeperId, dive, reaction, keeperFace)
        const reach = outcome === 'save' ? { x: keeper.x, y: target.y } : { x: keeper.x, y: keeper.y + clamp(target.y - keeper.y, -1.6, 1.6) }
        this.ball.push({ kind: 'flight', t0: round(release), t1: round(arrival), from: origin, to: outcome === 'save' ? reach : target, peak: outcome === 'wide' ? 1.6 : 0.7 })
        this.settle(arrival, outcome === 'save' ? reach : target, { ...moves, [keeperId]: reach }, shooter.side)
        this.time = arrival
        if (outcome === 'save') {
            this.takeBall(keeperId, arrival, true)
            this.events.push({ kind: 'save', t: round(arrival), playerId: keeperId })
        } else {
            this.ball.push({ kind: 'rest', t0: round(arrival), t1: round(arrival + 30), at: target, height: outcome === 'goal' ? 0.4 : 0 })
            if (outcome === 'goal') {
                this.score = { ...this.score, [shooter.side]: this.score[shooter.side] + 1 }
                this.events.push({ kind: 'goal', t: round(arrival), side: shooter.side, playerId: shooterId, score: { ...this.score } })
            }
        }
        return this
    }

    celebrate(scorerId: string, spot: Point, duration: number) {
        const scorer = this.player(scorerId)
        const runEnd = this.time + Math.min(duration * 0.45, distance(this.at(scorerId), spot) / 7.5)
        const end = this.time + duration
        const moves: Moves = { [scorerId]: spot }
        this.players.forEach((player, index) => {
            if (player.id === scorerId) return
            const here = this.at(player.id)
            if (player.side === scorer.side && !player.goalkeeper && distance(here, spot) < 45) {
                const angle = (index / 11) * Math.PI * 2
                moves[player.id] = { x: spot.x + Math.cos(angle) * 2.2, y: spot.y + Math.sin(angle) * 2.2 }
            } else {
                moves[player.id] = here
            }
        })
        this.settle(runEnd, spot, moves, scorer.side)
        this.act(scorerId, 'Celebrate', runEnd, faceTowards(spot, { x: PITCH.length / 2, y: GOAL_Y }), true)
        this.players.filter((player) => player.side !== scorer.side).forEach((player) => this.act(player.id, 'Dejected', this.time + 0.6, undefined, true))
        this.settle(end, spot, moves, scorer.side)
        this.focus(scorerId, duration)
        this.time = end
        return this
    }

    hold(duration: number, moves: Moves = {}) {
        const end = this.time + duration
        const ballAt = this.owner ? this.at(this.owner) : this.lastBall
        this.settle(end, ballAt, moves)
        this.time = end
        return this
    }

    build(): HighlightScript {
        if (this.owner) this.releaseBall(this.time + 30)
        return {
            id: this.setup.id,
            title: this.setup.title,
            home: this.setup.home,
            away: this.setup.away,
            startClock: this.setup.startClock,
            startScore: this.setup.startScore,
            duration: round(this.time),
            players: this.players,
            tracks: this.tracks,
            actions: [...this.actions].sort((a, b) => a.t - b.t),
            ball: [...this.ball].sort((a, b) => a.t0 - b.t0),
            events: [...this.events].sort((a, b) => a.t - b.t)
        }
    }
}
