import type { MatchCoreConfig } from '../config/index.js'
import type { MatchState, PlayerState } from '../types.js'
import { add, angleDiff, angleOf, clamp, distance, fromAngle, length, normalize, scale, sub, turnTowards, type Vec } from '../utils/geometry.js'
import { emit } from './events.js'
import { traitEffect, traitOpportunity } from './traits.js'

// Persistent steering: every player keeps a velocity and a facing. Speed changes are limited by acceleration and
// braking, direction changes by a turn rate that falls with speed. Nothing here jumps a player to a new position.

const fatigue = (player: PlayerState, loss: number) => 1 - loss * (1 - player.stamina)

export const isCarrying = (state: MatchState, player: PlayerState) => state.ball.status === 'controlled' && state.ball.ownerId === player.id

// Speed the player is allowed to reach for the current urgency. m/s
// Carrying slows a player (DRI sets how much), and more so with an opponent close by (close control).
const carryFactor = (state: MatchState, player: PlayerState, config: MatchCoreConfig) => {
    if (!isCarrying(state, player)) return 1
    const { radius, slowdown } = config.movement.carryPressure
    const nearest = Math.min(radius, ...state.players.filter((other) => other.onPitch && other.side !== player.side).map((other) => distance(other.pos, player.pos)))
    return player.caps.carrySpeed * (1 - slowdown * (1 - nearest / radius) * (1 - player.caps.pressResistance))
}

export const speedCap = (state: MatchState, player: PlayerState, config: MatchCoreConfig) => {
    const movement = config.movement
    const top = player.caps.topSpeed * fatigue(player, movement.stamina.fatigueSpeedLoss) * carryFactor(state, player, config)
    const urgency = player.intent.urgency
    if (urgency >= movement.sprintUrgency) return top
    const share = clamp(urgency / movement.sprintUrgency, 0, 1)
    return top * (movement.walkFraction + (movement.jogFraction - movement.walkFraction) * share)
}

const nearestOpponent = (state: MatchState, player: PlayerState) => {
    let best: { id: string; gap: number } | null = null
    state.players.forEach((other) => {
        if (!other.onPitch || other.side === player.side) return
        const gap = distance(other.pos, player.pos)
        if (!best || gap < best.gap) best = { id: other.id, gap }
    })
    return best as { id: string; gap: number } | null
}

// Intentions where pulling clear of an opponent matters to the play (not repositioning or walking back).
const BALL_INVOLVED = new Set(['dribble', 'run', 'receive', 'chase', 'intercept'])

// A burst that pulled clear of its marker while the player was involved in play is reported as a trait event once it ends.
const reportBurst = (state: MatchState, player: PlayerState, config: MatchCoreConfig) => {
    const marker = player.burst.marker
    player.burst.marker = null
    const opponent = marker && state.players.find((other) => other.id === marker.id)
    const involved = state.ball.ownerId === player.id || BALL_INVOLVED.has(player.intent.kind)
    if (!marker || !opponent || !involved) return
    const gained = distance(opponent.pos, player.pos) - marker.gap
    if (gained < config.traits['quick-burst'].separationGain) return
    emit(state, { type: 'trait', side: player.side, playerId: player.id, secondaryId: opponent.id, x: player.pos.x, y: player.pos.y, outcome: `gained ${gained.toFixed(1)} m`, trait: { id: 'quick-burst', related: 'sprint', result: 'success', decisive: true } })
}

// Quick Burst: extra acceleration when a sprint starts from (near) standing, then a cooldown. Never raises top speed.
// Eligibility is a genuine start from low speed, not every change of urgency, so it fires once per real burst of movement.
const burstMultiplier = (state: MatchState, player: PlayerState, sprinting: boolean, speed: number, config: MatchCoreConfig) => {
    const trait = config.traits['quick-burst']
    const eligible = sprinting && speed < trait.maxStartSpeed
    const starting = eligible && !player.burst.starting
    player.burst.starting = eligible
    if (player.burst.marker && state.t >= player.burst.until) reportBurst(state, player, config)
    if (starting && player.traits.includes('quick-burst')) {
        if (state.t >= player.burst.readyAt) {
            const effect = traitEffect(state, player, 'sprintAcceleration', config, () => true, () => trait.accelerationMultiplier)
            if (effect.applied.length) {
                player.burst.until = state.t + trait.duration
                player.burst.readyAt = state.t + trait.duration + trait.cooldown
                const marker = nearestOpponent(state, player)
                player.burst.marker = marker && marker.gap <= trait.markerRadius ? marker : null
            }
        } else traitOpportunity(state, player, 'quick-burst')
    }
    if (state.t >= player.burst.until || !sprinting) return 1
    return Math.min(config.traitCaps.sprintAcceleration, trait.accelerationMultiplier)
}

const separation = (state: MatchState, player: PlayerState, config: MatchCoreConfig): Vec => {
    const { separationRadius, separationStrength } = config.movement
    let push = { x: 0, y: 0 }
    state.players.forEach((other) => {
        if (other === player || !other.onPitch) return
        const gap = distance(player.pos, other.pos)
        if (gap >= separationRadius || gap < 1e-6) return
        const weight = (other.side === player.side ? 1 : 0.4) * (1 - gap / separationRadius)
        push = add(push, scale(normalize(sub(player.pos, other.pos)), weight * separationStrength))
    })
    return push
}

const approach = (current: number, target: number, up: number, down: number) => (target > current ? Math.min(target, current + up) : Math.max(target, current - down))

export const stepPlayer = (state: MatchState, player: PlayerState, config: MatchCoreConfig, dt: number) => {
    const movement = config.movement
    const pitch = config.rules.pitch
    const speed = length(player.vel)
    const stunned = state.t < player.stunnedUntil
    const sprinting = !stunned && player.intent.urgency >= movement.sprintUrgency
    const top = player.caps.topSpeed
    const cap = stunned ? 0 : speedCap(state, player, config)
    const acceleration = player.caps.acceleration * fatigue(player, movement.stamina.fatigueAccelerationLoss) * burstMultiplier(state, player, sprinting, speed, config)
    const braking = acceleration * movement.decelerationFactor
    const up = acceleration * Math.max(0.1, 1 - movement.accelerationFalloff * (speed / top)) * dt
    const down = braking * dt

    const target = { x: clamp(player.intent.target.x, 0, pitch.length), y: clamp(player.intent.target.y, 0, pitch.width) }
    const toTarget = sub(target, player.pos)
    const gap = length(toTarget)
    const arrival = Math.sqrt(2 * braking * Math.max(0, gap - movement.arriveRadius))
    const wantedSpeed = gap <= movement.arriveRadius ? 0 : Math.min(cap, arrival)
    const desired = add(scale(normalize(toTarget), wantedSpeed), stunned ? { x: 0, y: 0 } : separation(state, player, config))
    const desiredSpeed = Math.min(Math.max(cap, 0.5), length(desired))

    if (speed > movement.pivotSpeed && desiredSpeed > 0.1) {
        // Running: rotate the velocity at the turn rate, braking into sharp turns.
        const heading = angleOf(player.vel)
        const wanted = angleOf(desired)
        const turnRate = player.caps.turnRate * (isCarrying(state, player) ? movement.carryTurnFactor : 1) / (1 + speed / movement.turnSpeedScale)
        const nextHeading = turnTowards(heading, wanted, turnRate * dt)
        const misalignment = Math.abs(angleDiff(nextHeading, wanted))
        const targetSpeed = desiredSpeed * Math.max(0, 1 - movement.turnBrake * misalignment)
        player.vel = fromAngle(nextHeading, approach(speed, targetSpeed, up, down))
    } else {
        // Slow or stopping: velocity changes towards the desired velocity within the acceleration limit.
        const change = sub(desired, player.vel)
        const limit = length(desired) >= speed ? up : down
        const size = length(change)
        player.vel = size <= limit ? desired : add(player.vel, scale(change, limit / size))
    }

    player.pos = {
        x: clamp(player.pos.x + player.vel.x * dt, -pitch.runOff, pitch.length + pitch.runOff),
        y: clamp(player.pos.y + player.vel.y * dt, -pitch.runOff, pitch.width + pitch.runOff)
    }

    const moving = length(player.vel)
    if (moving > 1) player.facing = turnTowards(player.facing, angleOf(player.vel), movement.facingRate * 2 * dt)
    else player.facing = turnTowards(player.facing, angleOf(sub(state.ball.pos, player.pos)), movement.facingRate * dt)
}

export const stepMovement = (state: MatchState, config: MatchCoreConfig, dt: number) => {
    state.players.forEach((player) => {
        if (player.onPitch) stepPlayer(state, player, config, dt)
    })
}

// Rough time for a player to reach a point, using current velocity, acceleration, top speed and reaction delay.
export const arrivalTime = (player: PlayerState, point: Vec, reaction = player.caps.reaction) => {
    const toPoint = sub(point, player.pos)
    const gap = length(toPoint)
    if (gap < 0.3) return 0
    const top = player.caps.topSpeed
    const along = gap > 0 ? (player.vel.x * toPoint.x + player.vel.y * toPoint.y) / gap : 0
    const start = clamp(along, -top, top)
    // Time to accelerate from the current speed along the line to top speed, and the distance covered meanwhile.
    const rampTime = Math.max(0, (top - start) / player.caps.acceleration)
    const rampDistance = (start + top) / 2 * rampTime
    const running = gap <= rampDistance ? gap / Math.max(0.5, (start + top) / 2) : rampTime + (gap - rampDistance) / top
    const turn = Math.abs(angleDiff(player.facing, angleOf(toPoint))) / Math.max(1, player.caps.turnRate)
    return reaction + running + turn * 0.5
}
