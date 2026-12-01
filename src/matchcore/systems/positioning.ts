import type { MatchCoreConfig } from '../config/index.js'
import type { Assignment, MatchState, PlayerState, Side } from '../types.js'
import { add, clamp, closestOnSegment, distance, fromAngle, lerpVec, normalize, sub, type Vec } from '../utils/geometry.js'
import { predictBall } from './ball.js'
import { attackDir, other, ownGoal, positionValue, progress, xFromProgress } from './evaluation.js'
import { arrivalTime } from './movement.js'

// Where players without the ball should be, and which of them engage the ball. Formation slots are references:
// the block slides with the ball, compresses when defending and stretches when attacking.

const inside = (point: Vec, config: MatchCoreConfig, margin = config.movement.boundaryMargin) => ({
    x: clamp(point.x, margin, config.rules.pitch.length - margin),
    y: clamp(point.y, margin, config.rules.pitch.width - margin)
})

const teammates = (state: MatchState, side: Side) => state.players.filter((player) => player.onPitch && player.side === side)

const isAttacking = (state: MatchState, side: Side) => {
    const phase = state.teams[side].phase
    if (phase === 'attacking' || phase === 'attacking_transition') return true
    if (phase === 'dead_ball') return state.restart?.side === side
    return false
}

/** Progress of the opponents' second-last player: attackers wait level with it until they make a run. */
export const offsideLine = (state: MatchState, side: Side, config: MatchCoreConfig) => {
    const depths = teammates(state, other(side)).map((player) => progress(state, side, player.pos, config)).sort((a, b) => b - a)
    return depths[1] ?? config.rules.pitch.length / 2
}

const keeperPoint = (state: MatchState, keeper: PlayerState, focus: Vec, config: MatchCoreConfig) => {
    const settings = config.positioning.goalkeeper
    const goal = ownGoal(state, keeper.side, config)
    const closeness = 1 - clamp(distance(focus, goal) / settings.activeDistance, 0, 1)
    const depth = (settings.depth[0] + (settings.depth[1] - settings.depth[0]) * closeness) * keeper.caps.positioning
    const toward = normalize(sub(focus, goal))
    const half = config.rules.pitch.goalWidth / 2 + 1.5
    const point = add(goal, { x: toward.x * depth, y: toward.y * depth })
    return { x: point.x, y: clamp(point.y, goal.y - half, goal.y + half) }
}

/** The player's reference position for the current ball position and phase. */
export const shapePoint = (state: MatchState, player: PlayerState, config: MatchCoreConfig, focus: Vec = state.ball.pos): Vec => {
    if (player.goalkeeper) return keeperPoint(state, player, focus, config)
    const shape = config.positioning.shape
    const pitch = config.rules.pitch
    const team = state.teams[player.side]
    const attacking = isAttacking(state, player.side)
    const lineSettings = attacking ? shape.attackingLine : shape.defendingLine
    const lineOffset = config.tactics.lineOffset[team.tactics.line]
    const ballProgress = progress(state, player.side, focus, config)
    const line = clamp(ballProgress - lineSettings.behindBall, lineSettings.min + lineOffset, lineSettings.max + lineOffset)
    const outfield = teammates(state, player.side).filter((mate) => !mate.goalkeeper).map((mate) => mate.slot.depth)
    const low = Math.min(...outfield)
    const high = Math.max(...outfield)
    const share = high > low ? (player.slot.depth - low) / (high - low) : 0.5
    let depth = line + share * (attacking ? shape.attackingSpan : shape.defendingSpan)
    if (attacking) depth = Math.min(depth, Math.max(offsideLine(state, player.side, config) - config.positioning.runs.lineMargin, ballProgress))
    const width = (attacking ? shape.attackingWidth : shape.defendingWidth) * config.tactics.width[team.tactics.width]
    const lateral = attackDir(state, player.side) > 0 ? player.slot.lateral : 1 - player.slot.lateral
    const shift = (focus.y - pitch.width / 2) * (attacking ? shape.attackingBallShift : shape.defendingBallShift)
    return inside({ x: xFromProgress(state, player.side, depth, config), y: pitch.width / 2 + (lateral - 0.5) * pitch.width * width + shift }, config)
}

/** Movement urgency for getting back into position. */
export const urgencyFor = (gap: number, config: MatchCoreConfig) => {
    const urgency = config.positioning.urgency
    if (gap < 2) return urgency.near
    if (gap < urgency.far) return 0.5
    if (gap < urgency.sprint) return 0.7
    return 0.85
}

/** First point on the ball's predicted path the player can reach in time (or where it stops). */
export const meetingPoint = (state: MatchState, player: PlayerState, config: MatchCoreConfig) => {
    const path = predictBall(state.ball, config, 4, 0.1)
    const height = player.goalkeeper ? config.rules.pitch.crossbar : config.ball.chestHeight
    for (const sample of path) {
        if (sample.z > height) continue
        const time = arrivalTime(player, sample.pos)
        if (time <= sample.t) return { point: inside(sample.pos, config, 0.3), time: sample.t }
    }
    const last = path.at(-1) ?? { pos: state.ball.pos, t: 0 }
    return { point: inside(last.pos, config, 0.3), time: Math.max(last.t, arrivalTime(player, last.pos)) }
}

/** Goal-side of an attacker, at the marker's marking distance. */
export const markPoint = (state: MatchState, marker: PlayerState, attacker: PlayerState, config: MatchCoreConfig) => {
    const toGoal = normalize(sub(ownGoal(state, marker.side, config), attacker.pos))
    return inside(add(attacker.pos, { x: toGoal.x * marker.caps.markingDistance, y: toGoal.y * marker.caps.markingDistance }), config)
}

/** Point between the carrier and the own goal: close for the presser, deeper for the cover. */
export const engagePoint = (state: MatchState, defender: PlayerState, carrier: PlayerState, depth: number, config: MatchCoreConfig) => {
    const toGoal = normalize(sub(ownGoal(state, defender.side, config), carrier.pos))
    const lead = { x: carrier.vel.x * 0.3, y: carrier.vel.y * 0.3 }
    return inside(add(add(carrier.pos, lead), { x: toGoal.x * depth, y: toGoal.y * depth }), config, 0.3)
}

/** Best nearby spot that offers the carrier an open passing lane. */
export const supportSpot = (state: MatchState, player: PlayerState, carrier: PlayerState, config: MatchCoreConfig) => {
    const support = config.positioning.support
    const reference = shapePoint(state, player, config)
    const forward = attackDir(state, player.side) > 0 ? 0 : Math.PI
    const previous = state.supportSpots.get(player.id)
    const opponents = state.players.filter((candidate) => candidate.onPitch && candidate.side !== player.side)
    let best = reference
    let bestScore = -Infinity
    support.radii.forEach((radius) => {
        support.angles.forEach((degrees) => {
            const spot = inside(add(carrier.pos, fromAngle(forward + (degrees * Math.PI) / 180, radius)), config, 2)
            const lane = Math.min(6, ...opponents.map((opponent) => closestOnSegment(opponent.pos, carrier.pos, spot).distance))
            const space = Math.min(10, ...opponents.map((opponent) => distance(opponent.pos, spot)))
            let score = 0.01 * lane + 0.005 * space + 0.3 * positionValue(state, player.side, spot, config) - support.referencePull * distance(spot, reference)
            if (previous && distance(previous, spot) < 3) score += support.hysteresis
            if (score > bestScore) {
                bestScore = score
                best = spot
            }
        })
    })
    state.supportSpots.set(player.id, best)
    return best
}

/** A run in behind the opponents' last line, along the player's lane. */
export const runPoint = (state: MatchState, player: PlayerState, config: MatchCoreConfig) => {
    const pitch = config.rules.pitch
    const depth = Math.min(pitch.length - 8, offsideLine(state, player.side, config) + config.positioning.runs.depth)
    const lane = lerpVec(player.pos, shapePoint(state, player, config), 0.5).y * 0.6 + (pitch.width / 2) * 0.4
    return inside({ x: xFromProgress(state, player.side, depth, config), y: lane }, config, 3)
}

// --- Restarts ---------------------------------------------------------------------------------------------------

/** Attacking corner targets, in the attacking side's frame: near post, far post, penalty spot, edge of the box. */
const boxSpots = (state: MatchState, side: Side, config: MatchCoreConfig) => {
    const pitch = config.rules.pitch
    const centre = pitch.width / 2
    const near = state.restart && state.restart.spot.y < centre ? -1 : 1
    return [[5.5, centre + near * 3], [6.5, centre - near * 3.5], [11, centre], [15, centre + near * 6], [16, centre - near * 7]].map(([back, y]) => ({ x: xFromProgress(state, side, pitch.length - back!, config), y: y! }))
}

const byAerial = (players: PlayerState[]) => players.slice().sort((a, b) => b.caps.jumpReach + b.caps.strength - (a.caps.jumpReach + a.caps.strength) || a.id.localeCompare(b.id))

const keepAway = (point: Vec, spot: Vec, gap: number) => {
    const offset = sub(point, spot)
    const size = Math.hypot(offset.x, offset.y)
    if (size >= gap) return point
    const direction = size > 0.01 ? normalize(offset) : { x: 0, y: 1 }
    return add(spot, { x: direction.x * gap, y: direction.y * gap })
}

/** Where a player stands while a restart is being prepared. */
export const restartPoint = (state: MatchState, player: PlayerState, config: MatchCoreConfig): Vec => {
    const restart = state.restart
    if (!restart) return shapePoint(state, player, config)
    if (player.id === restart.takerId) return restart.spot
    const pitch = config.rules.pitch
    const kicking = player.side === restart.side
    if (restart.kind === 'kickoff') {
        const point = shapePoint(state, player, config, restart.spot)
        const own = Math.min(progress(state, player.side, point, config), pitch.length / 2 - 1.5)
        const placed = { x: xFromProgress(state, player.side, own, config), y: point.y }
        return kicking ? placed : keepAway(placed, restart.spot, pitch.restartDistance + 0.5)
    }
    if (restart.kind === 'corner' && !player.goalkeeper) {
        const attackers = byAerial(teammates(state, restart.side).filter((mate) => !mate.goalkeeper && mate.id !== restart.takerId)).slice(0, 4)
        const spots = boxSpots(state, restart.side, config)
        const index = attackers.indexOf(player)
        if (kicking) return index >= 0 ? spots[index]! : shapePoint(state, player, config, restart.spot)
        const defenders = byAerial(teammates(state, player.side).filter((mate) => !mate.goalkeeper))
        const order = defenders.indexOf(player)
        if (order >= 0 && order < attackers.length) return markPoint(state, player, { ...attackers[order]!, pos: spots[order]! }, config)
        if (order === attackers.length) return spots[0]!
    }
    let point = shapePoint(state, player, config, restart.spot)
    if (!kicking) {
        point = keepAway(point, restart.spot, restart.kind === 'throw_in' ? 3 : pitch.restartDistance)
        if (restart.kind === 'goal_kick' && !player.goalkeeper) {
            const minimum = pitch.length - pitch.penaltyAreaDepth - 1
            if (progress(state, player.side, point, config) > minimum) point = { x: xFromProgress(state, player.side, minimum, config), y: point.y }
        }
    }
    return inside(point, config)
}

// --- Team roles -------------------------------------------------------------------------------------------------

const assignAttack = (state: MatchState, carrier: PlayerState, roles: Map<string, Assignment>, config: MatchCoreConfig) => {
    const settings = config.positioning
    const mates = teammates(state, carrier.side).filter((player) => player !== carrier && !player.goalkeeper)
    mates
        .slice()
        .sort((a, b) => distance(a.pos, carrier.pos) - distance(b.pos, carrier.pos))
        .slice(0, settings.support.maxSupporters)
        .filter((player) => distance(player.pos, carrier.pos) < 32)
        .forEach((player) => roles.set(player.id, { role: 'support' }))
    const ballProgress = progress(state, carrier.side, state.ball.pos, config) / config.rules.pitch.length
    if (ballProgress < settings.runs.minBallProgress || state.ball.held) return
    const limit = settings.runs.maxRunners[state.teams[carrier.side].tactics.mentality]
    const committed = mates.filter((player) => player.intent.kind === 'run' && player.intent.until > state.t)
    const fresh = mates
        .filter((player) => !roles.has(player.id) && !committed.includes(player) && (player.role === 'FWD' || (player.role === 'MID' && player.slot.depth > 0.6)))
        .sort((a, b) => progress(state, carrier.side, b.pos, config) - progress(state, carrier.side, a.pos, config))
    ;[...committed, ...fresh].slice(0, limit).forEach((player) => roles.set(player.id, { role: 'runner' }))
}

const assignDefence = (state: MatchState, side: Side, ball: Vec, carrier: PlayerState | null, roles: Map<string, Assignment>, config: MatchCoreConfig) => {
    const settings = config.positioning
    const team = state.teams[side]
    const defenders = teammates(state, side).filter((player) => !player.goalkeeper && !roles.has(player.id))
    if (carrier && !state.ball.held) {
        const pressing = settings.pressing
        const radius = config.tactics.pressRadius[team.tactics.pressing]
        const goal = ownGoal(state, side, config)
        const danger = distance(ball, goal) < pressing.dangerZone
        const ranked = defenders
            .map((player) => ({ player, score: arrivalTime(player, ball) + pressing.responsibility * distance(shapePoint(state, player, config), ball) }))
            .sort((a, b) => a.score - b.score)
        const presser = ranked[0]
        const engage = presser && (danger || team.phase === 'defensive_transition' || distance(shapePoint(state, presser.player, config), ball) <= radius)
        if (engage) {
            roles.set(presser.player.id, { role: 'presser', focusId: carrier.id, depth: pressing.goalSideOffset })
            const extra = danger ? pressing.dangerEngaged - 1 : team.tactics.pressing === 'high' ? pressing.maxEngaged - 1 : 0
            ranked.slice(1, 1 + extra).forEach(({ player }, index) => roles.set(player.id, { role: 'cover', focusId: carrier.id, depth: pressing.coverDistance * (index + 1) * 0.6 }))
        }
        // Keeper comes out when the carrier is close and no defender is goal-side of him.
        const keeper = teammates(state, side).find((player) => player.goalkeeper)
        const goalSide = defenders.some((player) => distance(player.pos, goal) < distance(ball, goal) && closestOnSegment(player.pos, ball, goal).distance < 2)
        if (keeper && !goalSide && distance(ball, goal) < pressing.keeperRush) roles.set(keeper.id, { role: 'presser', focusId: carrier.id, depth: 0.5 })
    }
    // Markers: each attacker near a defender's zone is picked up once, most advanced attackers first.
    const attackers = teammates(state, other(side))
        .filter((player) => !player.goalkeeper && player.id !== carrier?.id)
        .sort((a, b) => progress(state, other(side), b.pos, config) - progress(state, other(side), a.pos, config))
    const free = defenders.filter((player) => !roles.has(player.id) && player.role !== 'FWD')
    attackers.forEach((attacker) => {
        const marker = free
            .filter((player) => !roles.has(player.id) && distance(shapePoint(state, player, config), attacker.pos) <= settings.marking.radius)
            .sort((a, b) => distance(a.pos, attacker.pos) - distance(b.pos, attacker.pos))[0]
        if (marker) roles.set(marker.id, { role: 'marker', focusId: attacker.id })
    })
}

// Picks the one player per team best placed to win a free ball (plus the intended receiver of a pass).
const assignChase = (state: MatchState, roles: Map<string, Assignment>, config: MatchCoreConfig) => {
    const action = state.ball.action
    ;(['home', 'away'] as Side[]).forEach((side) => {
        if (action?.kind === 'pass' && action.side === side) {
            const receiver = state.players.find((player) => player.id === action.receiverId && player.onPitch)
            if (receiver) {
                roles.set(receiver.id, { role: 'receiver', point: meetingPoint(state, receiver, config).point })
                return
            }
        }
        const options = teammates(state, side)
            .filter((player) => !roles.has(player.id) && player.id !== action?.byId && state.t >= player.stunnedUntil)
            .map((player) => ({ player, meet: meetingPoint(state, player, config) }))
            .sort((a, b) => a.meet.time - b.meet.time)
        const best = options[0]
        if (best && (!best.player.goalkeeper || distance(best.meet.point, ownGoal(state, side, config)) < 18)) {
            roles.set(best.player.id, { role: action?.kind === 'pass' ? 'interceptor' : 'chaser', point: best.meet.point })
        }
    })
}

export const assignRoles = (state: MatchState, config: MatchCoreConfig) => {
    const roles = new Map<string, Assignment>()
    state.players.forEach((player) => {
        if (player.onPitch && player.goalkeeper) roles.set(player.id, { role: 'keeper' })
    })
    const ball = state.ball
    const carrier = ball.status === 'controlled' ? state.players.find((player) => player.id === ball.ownerId) ?? null : null
    if (carrier) {
        roles.set(carrier.id, { role: 'carrier' })
        assignAttack(state, carrier, roles, config)
        assignDefence(state, other(carrier.side), ball.pos, carrier, roles, config)
    } else if (ball.action?.kind !== 'shot') {
        assignChase(state, roles, config)
        const side = state.possession.side ?? ball.lastTouch?.side
        if (side) assignDefence(state, other(side), ball.pos, null, roles, config)
    }
    state.players.forEach((player) => {
        if (player.onPitch && !roles.has(player.id)) roles.set(player.id, { role: 'shape' })
    })
    state.assignments = roles
}
