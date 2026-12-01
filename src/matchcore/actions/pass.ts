import type { MatchCoreConfig } from '../config/index.js'
import { giveControl, kickBall } from '../systems/ball.js'
import { emit } from '../systems/events.js'
import { attackDir, groundSpeedFor, groundTime, inPenaltyArea, laneRisk, other, positionValue, pressureOn, progress, turnoverCost } from '../systems/evaluation.js'
import { arrivalTime } from '../systems/movement.js'
import type { MatchState, PlayerState, RestartKind } from '../types.js'
import { add, angleOf, clamp, distance, fromAngle, length, scale, sub, type Vec } from '../utils/geometry.js'
import { gaussian } from '../utils/random.js'

// Passing: which teammates (or spaces ahead of runners) are worth playing to, and how the kick is executed.
// Possible = within range and on the pitch. Desirable = expected value after the pass. Execution = PAS-driven error.

export interface PassOption {
    kind: 'pass'
    receiver: PlayerState
    target: Vec
    route: string
    lofted: boolean
    arrivalHeight: number
    arrivalSpeed: number
    risk: number
    utility: number
}

const inside = (point: Vec, config: MatchCoreConfig, margin: number) => ({
    x: clamp(point.x, margin, config.rules.pitch.length - margin),
    y: clamp(point.y, margin, config.rules.pitch.width - margin)
})

const routeFor = (state: MatchState, passer: PlayerState, target: Vec, lofted: boolean, through: boolean, restart: RestartKind | null, config: MatchCoreConfig) => {
    if (restart === 'throw_in' || restart === 'goal_kick' || restart === 'corner' || restart === 'kickoff') return restart
    if (through) return 'through_ball'
    const pitch = config.rules.pitch
    const zone = config.decisions.passing.crossZone
    const fromGoalLine = pitch.length - progress(state, passer.side, passer.pos, config)
    const wide = Math.abs(passer.pos.y - pitch.width / 2) >= zone.minWidthFromCentre
    if (wide && fromGoalLine <= zone.maxDistanceFromGoalLine && inPenaltyArea(state, other(passer.side), target, config)) {
        return lofted ? 'cross' : fromGoalLine < 10 && progress(state, passer.side, target, config) < progress(state, passer.side, passer.pos, config) ? 'cutback' : 'short'
    }
    if (lofted && Math.abs(target.y - passer.pos.y) > pitch.width * 0.45) return 'switch_of_play'
    return lofted ? 'long_kick' : 'short'
}

// Every reasonable pass for the carrier, scored. `restart` limits options for set pieces.
export const passOptions = (state: MatchState, carrier: PlayerState, config: MatchCoreConfig, restart: RestartKind | null = null): PassOption[] => {
    const passing = config.decisions.passing
    const ballConfig = config.ball
    const pitch = config.rules.pitch
    const options: PassOption[] = []
    const from = state.ball.pos
    const maxRange = restart === 'throw_in' ? 24 : restart === 'kickoff' ? 25 : carrier.caps.passRange * (restart === 'goal_kick' ? 1.3 : 1)
    const crossing = restart === 'corner' || (Math.abs(carrier.pos.y - pitch.width / 2) >= passing.crossZone.minWidthFromCentre && pitch.length - progress(state, carrier.side, carrier.pos, config) <= passing.crossZone.maxDistanceFromGoalLine)

    const consider = (receiver: PlayerState, rawTarget: Vec, through: boolean) => {
        const margin = passing.throughMargin
        const target = through
            ? { x: clamp(rawTarget.x, margin.goalLine, pitch.length - margin.goalLine), y: clamp(rawTarget.y, margin.touchline, pitch.width - margin.touchline) }
            : inside(rawTarget, config, 1)
        const d = distance(from, target)
        if (d < passing.minDistance || d > maxRange) return
        if (restart === 'kickoff' && progress(state, carrier.side, target, config) > pitch.length / 2 + 1) return
        const intoBox = inPenaltyArea(state, other(carrier.side), target, config)
        const lofted = restart === 'throw_in' || restart === 'corner' ? d > 12 || restart === 'corner' : d > passing.loftDistance || (crossing && intoBox && d > 12)
        const arrivalHeight = lofted && intoBox && crossing ? ballConfig.pass.crossArrivalHeight : 0
        const arrival = through ? ballConfig.pass.throughArrivalSpeed : ballConfig.pass.arrivalSpeed
        const receiverTime = arrivalTime(receiver, target, 0.1)
        let ballTime: (s: number) => number
        let reachable: (s: number) => boolean
        if (lofted) {
            const flight = clamp(d / ballConfig.pass.loftSpeed, ballConfig.pass.loftFlight[0], ballConfig.pass.loftFlight[1])
            ballTime = (s) => flight * (s / d)
            reachable = (s) => s > d * 0.85
        } else {
            const v0 = groundSpeedFor(d, arrival, config)
            ballTime = (s) => groundTime(v0, s, ballConfig.rollDeceleration)
            reachable = () => true
        }
        const risk = laneRisk(state, carrier.side, from, target, ballTime, reachable, receiverTime, config)
        const late = Math.max(0, receiverTime - ballTime(d))
        const crowd = state.players.reduce((sum, opponent) => (opponent.onPitch && opponent.side !== carrier.side ? sum + Math.max(0, 1 - distance(opponent.pos, target) / passing.spaceRadius) : sum), 0)
        const value = positionValue(state, carrier.side, target, config) * (through ? carrier.caps.vision : 1) - passing.spacePenalty * Math.min(1, crowd) - late * 0.01
        const adjustedRisk = Math.min(0.97, risk + (receiver.goalkeeper ? 0.05 : 0))
        const utility = (1 - adjustedRisk) * value - adjustedRisk * turnoverCost(state, carrier.side, target, config)
        options.push({ kind: 'pass', receiver, target, route: routeFor(state, carrier, target, lofted, through, restart, config), lofted, arrivalHeight, arrivalSpeed: arrival, risk: adjustedRisk, utility })
    }

    state.players.forEach((teammate) => {
        if (!teammate.onPitch || teammate.side !== carrier.side || teammate === carrier) return
        if (restart === 'corner' && !teammate.goalkeeper) {
            consider(teammate, teammate.pos, false)
            return
        }
        // To feet, leading a moving receiver by part of the ball's travel time.
        const travel = distance(from, teammate.pos) / ballConfig.pass.loftSpeed
        consider(teammate, add(teammate.pos, scale(teammate.vel, travel * 0.7)), false)
        // Into space ahead of a forward runner.
        const forward = teammate.vel.x * attackDir(state, carrier.side)
        if (!restart && !teammate.goalkeeper && forward >= passing.throughMinSpeed && progress(state, carrier.side, teammate.pos, config) > progress(state, carrier.side, carrier.pos, config) - 5) {
            const lead = passing.throughLead[0] + (passing.throughLead[1] - passing.throughLead[0]) * state.random()
            consider(teammate, add(teammate.pos, scale(teammate.vel, lead)), true)
        }
    })
    return options
}

// Kicks the ball towards the option's target with direction and length errors from PAS, pressure and distance.
export const executePass = (state: MatchState, carrier: PlayerState, option: PassOption, config: MatchCoreConfig) => {
    const ballConfig = config.ball
    const pass = ballConfig.pass
    const from = state.ball.pos
    const offset = sub(option.target, from)
    const d = length(offset)
    const pressure = pressureOn(state, carrier, config)
    const sigma = carrier.caps.passError * (1 + pressure * pass.pressureError) * (1 + d / pass.errorDistanceScale) * (option.lofted ? pass.loftErrorFactor : 1)
    const angle = angleOf(offset) + gaussian(state.random) * sigma
    const length2 = Math.max(2, d * (1 + gaussian(state.random) * sigma * pass.lengthErrorFactor))
    let velocity: Vec
    let vz = 0
    if (option.lofted) {
        const cap = option.route === 'throw_in' ? pass.throwSpeed : Infinity
        const flight = clamp(Math.max(length2 / pass.loftSpeed, length2 / cap), pass.loftFlight[0], pass.loftFlight[1])
        const horizontal = length2 / flight / (1 - ballConfig.airDrag * flight / 2)
        velocity = fromAngle(angle, horizontal)
        vz = (option.arrivalHeight + (ballConfig.gravity * flight * flight) / 2) / flight
    } else velocity = fromAngle(angle, groundSpeedFor(length2, option.arrivalSpeed, config))
    if (state.ball.status !== 'controlled') giveControl(state, carrier)
    kickBall(state, carrier, velocity, vz, { kind: 'pass', route: option.route, target: option.target, receiverId: option.receiver.id, xg: null }, config)
    emit(state, { type: 'pass', side: carrier.side, playerId: carrier.id, secondaryId: option.receiver.id, route: option.route, x: from.x, y: from.y })
}
