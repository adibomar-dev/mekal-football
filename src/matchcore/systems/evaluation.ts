import type { MatchCoreConfig } from '../config/index.js'
import type { MatchState, PlayerState, Side } from '../types.js'
import { clamp, distance, sub, type Vec } from '../utils/geometry.js'
import { clamp01, logistic } from '../utils/probability.js'
import { arrivalTime } from './movement.js'

// Shared spatial judgements used by every decision: where the goals are, what a position is worth,
// how likely a chance is, and whether opponents can reach a ball before it arrives.

export const other = (side: Side): Side => (side === 'home' ? 'away' : 'home')

export const attackDir = (state: MatchState, side: Side) => state.teams[side].attackDir

/** Centre of the goal this side attacks. */
export const goalCentre = (state: MatchState, side: Side, config: MatchCoreConfig): Vec => ({
    x: attackDir(state, side) > 0 ? config.rules.pitch.length : 0,
    y: config.rules.pitch.width / 2
})

export const ownGoal = (state: MatchState, side: Side, config: MatchCoreConfig) => goalCentre(state, other(side), config)

/** Metres from the own goal line towards the opponent goal. */
export const progress = (state: MatchState, side: Side, point: Vec, config: MatchCoreConfig) =>
    attackDir(state, side) > 0 ? point.x : config.rules.pitch.length - point.x

/** Converts a progress value back to a pitch x coordinate. */
export const xFromProgress = (state: MatchState, side: Side, value: number, config: MatchCoreConfig) =>
    attackDir(state, side) > 0 ? value : config.rules.pitch.length - value

export const inPenaltyArea = (state: MatchState, defendingSide: Side, point: Vec, config: MatchCoreConfig) => {
    const pitch = config.rules.pitch
    const depth = progress(state, defendingSide, point, config)
    return depth >= -0.5 && depth <= pitch.penaltyAreaDepth && Math.abs(point.y - pitch.width / 2) <= pitch.penaltyAreaWidth / 2
}

/** Angle of the goal mouth seen from a point. rad */
export const visibleAngle = (point: Vec, goal: Vec, config: MatchCoreConfig) => {
    const half = config.rules.pitch.goalWidth / 2
    const a = Math.atan2(goal.y - half - point.y, Math.abs(goal.x - point.x) + 1e-6)
    const b = Math.atan2(goal.y + half - point.y, Math.abs(goal.x - point.x) + 1e-6)
    return Math.abs(b - a)
}

/** Unopposed chance quality from a spot (distance and angle only). */
export const baseXg = (state: MatchState, side: Side, point: Vec, config: MatchCoreConfig) => {
    const goal = goalCentre(state, side, config)
    const model = config.decisions.xg
    return logistic(model.intercept + model.angle * visibleAngle(point, goal, config) + model.distance * distance(point, goal))
}

export const nearestOpponent = (state: MatchState, player: PlayerState) => {
    let best: PlayerState | null = null
    let gap = Infinity
    state.players.forEach((candidate) => {
        if (!candidate.onPitch || candidate.side === player.side) return
        const d = distance(candidate.pos, player.pos)
        if (d < gap) {
            gap = d
            best = candidate
        }
    })
    return { player: best as PlayerState | null, distance: gap }
}

/** 0 = nobody near, 1 = opponent touching. */
export const pressureOn = (state: MatchState, player: PlayerState, config: MatchCoreConfig) =>
    clamp01(1 - nearestOpponent(state, player).distance / config.decisions.hold.pressureRadius)

/** Chance quality for a shot from `point`, including blockers, pressure and the keeper's coverage. */
export const shotXg = (state: MatchState, shooter: PlayerState, point: Vec, config: MatchCoreConfig) => {
    const model = config.decisions.xg
    const goal = goalCentre(state, shooter.side, config)
    let xg = baseXg(state, shooter.side, point, config)
    const toGoal = distance(point, goal)
    const angleWidth = visibleAngle(point, goal, config)
    const centreAngle = Math.atan2(goal.y - point.y, goal.x - point.x)
    state.players.forEach((opponent) => {
        if (!opponent.onPitch || opponent.side === shooter.side) return
        const gap = distance(opponent.pos, point)
        if (gap > toGoal) return
        const angle = Math.atan2(opponent.pos.y - point.y, opponent.pos.x - point.x)
        const off = Math.abs(Math.atan2(Math.sin(angle - centreAngle), Math.cos(angle - centreAngle)))
        if (opponent.goalkeeper) {
            // Share of the goal mouth the keeper covers from the shooter's view.
            const cover = clamp01((2 * Math.atan2(1 + opponent.caps.diveReach * 0.5, Math.max(1, gap))) / Math.max(0.05, angleWidth))
            const aligned = clamp01(1 - off / Math.max(0.05, angleWidth))
            xg *= 1 - (1 - model.keeperFactor) * cover * aligned
            return
        }
        if (off <= angleWidth / 2 + Math.atan2(0.6, Math.max(1, gap))) xg *= model.blockerFactor
    })
    const pressure = pressureOn(state, shooter, config)
    xg *= 1 - (1 - model.pressureFactor) * pressure
    return clamp(xg, 0.001, 0.95)
}

/** What it is worth for `side` to have the ball at `point` (goal-probability units). */
export const positionValue = (state: MatchState, side: Side, point: Vec, config: MatchCoreConfig) => {
    const value = config.decisions.value
    const tempo = config.tactics.tempo[state.teams[side].tactics.tempo]
    const share = clamp(progress(state, side, point, config) / config.rules.pitch.length, 0, 1)
    return value.base + value.progress * tempo.progressWeight * share * share + value.chance * baseXg(state, side, point, config)
}

/** Cost for `side` of losing the ball at `point`: the opponent's value there, scaled by mentality. */
export const turnoverCost = (state: MatchState, side: Side, point: Vec, config: MatchCoreConfig) => {
    const turnover = config.decisions.turnover
    const mentality = config.tactics.mentality[state.teams[side].tactics.mentality]
    return (turnover.base + turnover.weight * positionValue(state, other(side), point, config)) * mentality.turnoverWeight
}

/** Time for a ground ball kicked at v0 to travel s metres under constant rolling deceleration (Infinity if it stops first). */
export const groundTime = (v0: number, s: number, deceleration: number) => {
    const inside = v0 * v0 - 2 * deceleration * s
    return inside < 0 ? Infinity : (v0 - Math.sqrt(inside)) / deceleration
}

/** Kick speed so a ground ball arrives at distance d with the given speed. */
export const groundSpeedFor = (d: number, arrival: number, config: MatchCoreConfig) => {
    const pass = config.ball.pass
    return clamp(Math.sqrt(arrival * arrival + 2 * config.ball.rollDeceleration * d), pass.minGroundSpeed, pass.maxGroundSpeed)
}

/**
 * Probability that the opponents of `side` win a ball travelling from `from` to `to`.
 * `ballTime(s)` gives the ball's arrival time at distance s; `reachable(s)` says whether players can play it there
 * (lofted balls are only reachable near the landing point). The receiver's own arrival time competes at the end.
 */
export const laneRisk = (
    state: MatchState,
    side: Side,
    from: Vec,
    to: Vec,
    ballTime: (s: number) => number,
    reachable: (s: number) => boolean,
    receiverTime: number,
    config: MatchCoreConfig
) => {
    const passing = config.decisions.passing
    const total = distance(from, to)
    const direction = total > 0 ? sub(to, from) : { x: 0, y: 0 }
    let keep = 1
    state.players.forEach((opponent) => {
        if (!opponent.onPitch || opponent.side === side) return
        let worst = 0
        for (let index = 1; index <= passing.laneSamples; index += 1) {
            const share = index / passing.laneSamples
            const s = total * share
            if (!reachable(s)) continue
            const point = { x: from.x + direction.x * share, y: from.y + direction.y * share }
            const tBall = Math.min(ballTime(s), index === passing.laneSamples ? receiverTime : Infinity)
            const tOpponent = arrivalTime(opponent, point)
            const risk = logistic((tBall - tOpponent) / passing.riskScale) * (index === passing.laneSamples ? 1 : opponent.caps.intercept + 0.15)
            worst = Math.max(worst, risk)
        }
        keep *= 1 - clamp01(worst)
    })
    return 1 - keep
}
