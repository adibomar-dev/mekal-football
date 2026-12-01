import type { MatchCoreConfig } from '../config/index.js'
import type { BallAction, BallState, Discontinuity, MatchState, PlayerState } from '../types.js'
import { add, angleOf, clamp, fromAngle, length, normalize, scale, sub, type Vec } from '../utils/geometry.js'
import { gaussian } from '../utils/random.js'
import { range } from '../utils/probability.js'

// Ball physics: gravity and drag in the air, damped bounces, constant rolling deceleration on the grass.
// A controlled ball sits just in front of its carrier. Every step returns the swept segment the ball travelled,
// which contact and boundary checks use so fast balls cannot skip past players or lines.

export interface BallSegment {
    from: Vec
    to: Vec
    z0: number
    z1: number
}

interface Body {
    pos: Vec
    z: number
    vel: Vec
    vz: number
}

// Advances a free ball body by dt. Shared by the simulation and by trajectory prediction.
const integrate = (body: Body, config: MatchCoreConfig['ball'], dt: number) => {
    if (body.z > 0 || body.vz > 0) {
        body.vz -= config.gravity * dt
        body.z += body.vz * dt
        body.vel = scale(body.vel, 1 - config.airDrag * dt)
        if (body.z <= 0) {
            body.z = 0
            if (-body.vz > config.bounceStop) {
                body.vz = -body.vz * config.bounceRestitution
                body.vel = scale(body.vel, config.bounceRetention)
            } else body.vz = 0
        }
    } else {
        const speed = length(body.vel)
        body.vel = speed > 0 ? scale(normalize(body.vel), Math.max(0, speed - config.rollDeceleration * dt)) : body.vel
    }
    body.pos = add(body.pos, scale(body.vel, dt))
}

export const markCut = (state: MatchState, kind: Discontinuity) => {
    state.cut = state.cut === 'all' || kind === 'all' ? 'all' : 'ball'
}

export const stepBall = (state: MatchState, config: MatchCoreConfig, dt: number): BallSegment => {
    const ball = state.ball
    const from = { ...ball.pos }
    const z0 = ball.z
    if (ball.status === 'controlled') {
        const owner = state.players.find((player) => player.id === ball.ownerId)
        if (owner) {
            const run = Math.min(1, length(owner.vel) / owner.caps.topSpeed)
            const offset = ball.held ? 0.35 : range(config.ball.carryOffset, run)
            const pitch = config.rules.pitch
            const spot = add(owner.pos, fromAngle(owner.facing, offset))
            const target = { x: clamp(spot.x, 0.1, pitch.length - 0.1), y: clamp(spot.y, 0.1, pitch.width - 0.1) }
            // The ball is gathered towards its spot at a limited speed, so it never jumps (stretch saves, sharp turns).
            const gap = sub(target, ball.pos)
            const reach = (length(owner.vel) + config.ball.gatherSpeed) * dt
            ball.pos = length(gap) <= reach ? target : add(ball.pos, scale(normalize(gap), reach))
            ball.vel = { ...owner.vel }
            ball.z = ball.held ? Math.min(1.1, ball.z + 4 * dt) : Math.max(0, ball.z - 4 * dt)
            ball.vz = 0
        }
        return { from, to: { ...ball.pos }, z0, z1: ball.z }
    }
    integrate(ball, config.ball, dt)
    if (ball.status === 'flight' && ball.z === 0 && ball.vz === 0 && length(ball.vel) < config.ball.looseSpeed) ball.status = 'loose'
    if (state.lifecycle === 'goal') keepInNet(ball, config)
    return { from, to: { ...ball.pos }, z0, z1: ball.z }
}

// A scored ball stays inside the goal: the net stops it at the back, the sides and the roof.
const keepInNet = (ball: BallState, config: MatchCoreConfig) => {
    const pitch = config.rules.pitch
    const back = ball.pos.x < pitch.length / 2 ? -pitch.goalDepth : pitch.length + pitch.goalDepth
    const line = ball.pos.x < pitch.length / 2 ? 0 : pitch.length
    const half = pitch.goalWidth / 2 - 0.15
    const inside = {
        x: clamp(ball.pos.x, Math.min(back, line), Math.max(back, line)),
        y: clamp(ball.pos.y, pitch.width / 2 - half, pitch.width / 2 + half)
    }
    if (inside.x !== ball.pos.x || inside.y !== ball.pos.y || ball.z > pitch.crossbar) {
        ball.pos = inside
        ball.vel = scale(ball.vel, 0.15)
        ball.vz = Math.min(0, ball.vz)
        ball.z = Math.min(ball.z, pitch.crossbar - 0.2)
    }
}

// Future ball positions without contacts, every `step` seconds up to `horizon`.
export const predictBall = (ball: BallState, config: MatchCoreConfig, horizon = 3, step = 0.1) => {
    const body: Body = { pos: { ...ball.pos }, z: ball.z, vel: { ...ball.vel }, vz: ball.vz }
    const path: { t: number; pos: Vec; z: number }[] = []
    if (ball.status === 'controlled') return [{ t: 0, pos: body.pos, z: body.z }]
    for (let t = step; t <= horizon + 1e-9; t += step) {
        integrate(body, config.ball, step)
        path.push({ t, pos: { ...body.pos }, z: body.z })
        if (length(body.vel) < 0.05 && body.z === 0) break
    }
    return path
}

// Places a dead ball at a restart spot. The jump is marked so the renderer does not slide the ball there.
export const placeBall = (state: MatchState, spot: Vec) => {
    const ball = state.ball
    ball.pos = { ...spot }
    ball.vel = { x: 0, y: 0 }
    ball.z = 0
    ball.vz = 0
    ball.status = 'dead'
    ball.ownerId = null
    ball.held = false
    ball.action = null
    markCut(state, 'ball')
}

export const giveControl = (state: MatchState, player: PlayerState, held = false) => {
    const ball = state.ball
    ball.status = 'controlled'
    ball.ownerId = player.id
    ball.held = held
    ball.vz = 0
    ball.lastTouch = { id: player.id, side: player.side }
    ball.action = null
}

// Releases the ball from the kicker with a velocity. The kicker cannot touch it again for kickRecovery seconds.
export const kickBall = (state: MatchState, kicker: PlayerState, velocity: Vec, vz: number, action: Omit<BallAction, 't' | 'origin' | 'byId' | 'side'>, config: MatchCoreConfig) => {
    const ball = state.ball
    ball.status = 'flight'
    ball.ownerId = null
    ball.held = false
    ball.vel = velocity
    ball.vz = vz
    ball.z = Math.max(0, ball.z)
    ball.lastTouch = { id: kicker.id, side: kicker.side }
    ball.action = { ...action, byId: kicker.id, side: kicker.side, t: state.t, origin: { ...ball.pos } }
    kicker.readyAt = state.t + config.ball.kickRecovery
}

// The ball comes off a player in a new, partly random direction (failed control, block, parry, poke).
export const deflectBall = (state: MatchState, player: PlayerState, direction: number, speed: number, config: MatchCoreConfig, vz = 0) => {
    const ball = state.ball
    const angle = direction + gaussian(state.random) * config.ball.deflection.spread * 0.5
    ball.status = speed > config.ball.looseSpeed ? 'flight' : 'loose'
    ball.ownerId = null
    ball.held = false
    ball.vel = fromAngle(angle, speed)
    ball.vz = vz
    ball.lastTouch = { id: player.id, side: player.side }
    ball.action = null
    player.readyAt = state.t + config.ball.kickRecovery
}

export const ballHeading = (ball: BallState) => angleOf(ball.vel)
