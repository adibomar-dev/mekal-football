import type { MatchCoreConfig } from '../config/index.js'
import { attackDir, nearestOpponent, positionValue, turnoverCost } from '../systems/evaluation.js'
import { arrivalTime } from '../systems/movement.js'
import type { MatchState, PlayerState } from '../types.js'
import { add, distance, fromAngle, normalize, sub, type Vec } from '../utils/geometry.js'
import { between } from '../utils/random.js'
import { clamp01, logistic } from '../utils/probability.js'

// Carrying the ball: a handful of directions are checked for space, risk of being caught and closeness to a line.
// Holding (shielding) is the fallback when nothing better exists.

export interface DribbleOption {
    kind: 'dribble'
    target: Vec
    risk: number
    utility: number
}

export interface HoldOption {
    kind: 'hold'
    utility: number
}

const boundaryPenalty = (point: Vec, config: MatchCoreConfig) => {
    const { boundaryDistance, boundaryPenalty: penalty } = config.decisions.dribbling
    const pitch = config.rules.pitch
    const edge = Math.min(point.x, pitch.length - point.x, point.y, pitch.width - point.y)
    return edge >= boundaryDistance ? 0 : penalty * (1 - Math.max(0, edge) / boundaryDistance)
}

export const dribbleOptions = (state: MatchState, carrier: PlayerState, config: MatchCoreConfig): DribbleOption[] => {
    const dribbling = config.decisions.dribbling
    const pitch = config.rules.pitch
    const forward = attackDir(state, carrier.side) > 0 ? 0 : Math.PI
    const carrySpeed = carrier.caps.topSpeed * carrier.caps.carrySpeed
    const options: DribbleOption[] = []
    dribbling.directions.forEach((degrees) => {
        const point = add(carrier.pos, fromAngle(forward + (degrees * Math.PI) / 180, dribbling.step))
        if (point.x < 0.5 || point.x > pitch.length - 0.5 || point.y < 0.5 || point.y > pitch.width - 0.5) return
        const tCarrier = dribbling.step / Math.max(1, carrySpeed * 0.85)
        let risk = 0
        state.players.forEach((opponent) => {
            if (!opponent.onPitch || opponent.side === carrier.side) return
            risk = Math.max(risk, logistic((tCarrier - arrivalTime(opponent, point)) / dribbling.riskScale))
        })
        risk = clamp01(risk * (1 - carrier.caps.pressResistance))
        const utility = (1 - risk) * positionValue(state, carrier.side, point, config) - risk * turnoverCost(state, carrier.side, carrier.pos, config) - boundaryPenalty(point, config)
        options.push({ kind: 'dribble', target: point, risk, utility })
    })
    return options
}

export const holdOption = (state: MatchState, carrier: PlayerState, config: MatchCoreConfig): HoldOption => {
    const hold = config.decisions.hold
    const near = nearestOpponent(state, carrier).distance
    const risk = hold.maxRisk * clamp01(1 - near / hold.pressureRadius) * (1 - carrier.caps.pressResistance)
    return { kind: 'hold', utility: (1 - risk) * positionValue(state, carrier.side, carrier.pos, config) - risk * turnoverCost(state, carrier.side, carrier.pos, config) }
}

export const startDribble = (state: MatchState, carrier: PlayerState, option: DribbleOption, config: MatchCoreConfig) => {
    const direction = normalize(sub(option.target, carrier.pos))
    carrier.intent = {
        kind: 'dribble',
        target: add(carrier.pos, { x: direction.x * config.decisions.dribbling.step * 1.5, y: direction.y * config.decisions.dribbling.step * 1.5 }),
        urgency: option.risk < 0.35 ? 0.85 : 0.6,
        until: state.t + between(state.random, ...config.decisions.dribbleCommit)
    }
}

// Shields the ball: a slow step away from the nearest opponent.
export const startHold = (state: MatchState, carrier: PlayerState) => {
    const threat = nearestOpponent(state, carrier).player
    const away = threat && distance(threat.pos, carrier.pos) > 0.01 ? normalize(sub(carrier.pos, threat.pos)) : fromAngle(carrier.facing)
    carrier.intent = { kind: 'hold', target: add(carrier.pos, { x: away.x * 1.5, y: away.y * 1.5 }), urgency: 0.3, until: state.t + 0.45 }
}
