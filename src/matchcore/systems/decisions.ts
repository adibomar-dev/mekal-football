import { dribbleOptions, holdOption, startDribble, startHold, type DribbleOption, type HoldOption } from '../actions/dribble.js'
import { executePass, passOptions, type PassOption } from '../actions/pass.js'
import { executeShot, shotAim, shotOption, type ShotOption } from '../actions/shoot.js'
import type { MatchCoreConfig } from '../config/index.js'
import type { MatchState, PlayerState, RestartKind } from '../types.js'
import { add, distance, length, sub } from '../utils/geometry.js'
import { between, softmaxPick } from '../utils/random.js'
import { giveControl, kickBall, predictBall } from './ball.js'
import { attackDir, nearestOpponent, ownGoal, pressureOn, shotXg } from './evaluation.js'
import { engagePoint, markPoint, restartPoint, runPoint, shapePoint, supportSpot, urgencyFor } from './positioning.js'

// Turns team roles into individual intentions, and lets the ball carrier choose an action.
// Off-ball intents are refreshed with the role assignments; the carrier decides on its own cadence with commitment.

interface ClearOption {
    kind: 'clear'
    utility: number
}

type CarrierOption = PassOption | ShotOption | DribbleOption | HoldOption | ClearOption

const clearOption = (state: MatchState, carrier: PlayerState, config: MatchCoreConfig): ClearOption | null => {
    const clearance = config.decisions.clearance
    if (distance(carrier.pos, ownGoal(state, carrier.side, config)) > clearance.ownZone) return null
    if (pressureOn(state, carrier, config) < clearance.minPressure) return null
    return { kind: 'clear', utility: -config.decisions.turnover.base }
}

// Long kick upfield towards the nearer touchline: a last resort under pressure near the own goal.
const executeClear = (state: MatchState, carrier: PlayerState, config: MatchCoreConfig) => {
    const pitch = config.rules.pitch
    const side = carrier.pos.y < pitch.width / 2 ? -1 : 1
    const target = { x: carrier.pos.x + attackDir(state, carrier.side) * config.decisions.clearance.length, y: pitch.width / 2 + side * pitch.width * 0.3 }
    const flight = 2.2
    const offset = sub(target, state.ball.pos)
    if (state.ball.status !== 'controlled') giveControl(state, carrier)
    kickBall(state, carrier, { x: offset.x / flight, y: offset.y / flight }, (config.ball.gravity * flight) / 2, { kind: 'clearance', route: 'clearance', target, receiverId: null, xg: null }, config)
}

const execute = (state: MatchState, carrier: PlayerState, option: CarrierOption, config: MatchCoreConfig) => {
    const interval = between(state.random, ...config.decisions.carrierInterval) * config.tactics.tempo[state.teams[carrier.side].tactics.tempo].intervalFactor
    carrier.nextDecisionAt = state.t + interval
    switch (option.kind) {
        case 'pass':
            executePass(state, carrier, option, config)
            break
        case 'shot':
            executeShot(state, carrier, option.aim, option.xg, config)
            break
        case 'dribble':
            startDribble(state, carrier, option, config)
            carrier.nextDecisionAt = carrier.intent.until
            break
        case 'hold':
            startHold(state, carrier)
            break
        case 'clear':
            executeClear(state, carrier, config)
            break
    }
}

// A restart must be played to a teammate, even a risky one: with no option in range, the nearest teammate gets it.
// (Without this, a throw-in taker fell back to a clearance and kicked the ball off the pitch.)
const fallbackRestartPass = (state: MatchState, carrier: PlayerState, restart: RestartKind, config: MatchCoreConfig): PassOption | null => {
    const receiver = state.players
        .filter((player) => player.onPitch && player.side === carrier.side && player !== carrier)
        .sort((a, b) => distance(a.pos, carrier.pos) - distance(b.pos, carrier.pos))[0]
    if (!receiver) return null
    return { kind: 'pass', receiver, target: { ...receiver.pos }, route: restart, lofted: restart !== 'kickoff' && distance(receiver.pos, carrier.pos) > 12, arrivalHeight: 0, arrivalSpeed: config.ball.pass.arrivalSpeed, risk: 1, utility: 0 }
}

/** Scores every option for the carrier and picks one (softmax among the best). `restart` limits the choice to set-piece deliveries. */
export const decideCarrier = (state: MatchState, carrier: PlayerState, config: MatchCoreConfig, restart: RestartKind | null = null) => {
    const options: CarrierOption[] = [...passOptions(state, carrier, config, restart)]
    if (!restart) {
        const shot = shotOption(state, carrier, config)
        if (shot) options.push(shot)
        if (!state.ball.held) options.push(...dribbleOptions(state, carrier, config), holdOption(state, carrier, config))
        const clear = clearOption(state, carrier, config)
        if (clear) options.push(clear)
    }
    if (!options.length && restart) {
        // No teammate at all (small scenarios): the taker plays on.
        const fallback = fallbackRestartPass(state, carrier, restart, config)
        options.push(...(fallback ? [fallback] : [...dribbleOptions(state, carrier, config), holdOption(state, carrier, config)]))
    }
    if (!options.length) options.push({ kind: 'clear', utility: 0 })
    const best = options.sort((a, b) => b.utility - a.utility).slice(0, config.decisions.maxOptions)
    const choice = softmaxPick(state.random, best, (option) => option.utility, config.decisions.temperature)!
    execute(state, carrier, choice, config)
    return choice
}

// --- Scenario directives ------------------------------------------------------------------------------------------

const followWaypoints = (state: MatchState, player: PlayerState, waypoints: { x: number; y: number }[], urgency: number, kind: 'scripted' | 'dribble') => {
    while (waypoints.length > 1 && distance(player.pos, waypoints[0]!) < 1.2) waypoints.shift()
    const target = waypoints[0] ?? player.pos
    player.intent = { kind, target, urgency, until: state.t + 1 }
}

// Directives say what a scenario player attempts; the systems still decide how it turns out.
const applyDirective = (state: MatchState, player: PlayerState, config: MatchCoreConfig) => {
    const directive = player.directive!
    const carrying = state.ball.status === 'controlled' && state.ball.ownerId === player.id
    if ((directive.kind === 'moveTo' || directive.kind === 'dribbleTo') && directive.until !== undefined && state.t >= directive.until) {
        player.directive = null
        return false
    }
    switch (directive.kind) {
        case 'moveTo':
            followWaypoints(state, player, directive.waypoints, directive.urgency, 'scripted')
            return true
        case 'dribbleTo':
            if (!carrying) return false
            followWaypoints(state, player, directive.waypoints, directive.urgency, 'dribble')
            return true
        case 'hold':
            player.intent = { kind: 'scripted', target: player.pos, urgency: 0.2, until: state.t + 1 }
            return true
        case 'pass': {
            if (!carrying) return false
            if (state.t < directive.at) {
                player.intent = { kind: 'hold', target: player.pos, urgency: 0.2, until: directive.at }
                return true
            }
            const receiver = state.players.find((candidate) => candidate.id === directive.toId)
            const options = passOptions(state, player, config).filter((option) => option.receiver.id === directive.toId && (option.route === 'through_ball') === Boolean(directive.through))
            const option = options.sort((a, b) => b.utility - a.utility)[0]
            player.directive = null
            if (option) execute(state, player, option, config)
            else if (receiver) execute(state, player, { kind: 'pass', receiver, target: receiver.pos, route: 'short', lofted: false, arrivalHeight: 0, arrivalSpeed: config.ball.pass.arrivalSpeed, risk: 0, utility: 0 }, config)
            return true
        }
        case 'shoot': {
            if (!carrying) return false
            if (state.t < directive.at) return false
            player.directive = null
            const option = shotOption(state, player, config)
            executeShot(state, player, directive.aim ?? shotAim(state, player, config), option?.xg ?? shotXg(state, player, player.pos, config), config)
            player.nextDecisionAt = state.t + 0.5
            return true
        }
    }
}

// --- Off-ball intents ---------------------------------------------------------------------------------------------

const keeperIntent = (state: MatchState, keeper: PlayerState, config: MatchCoreConfig) => {
    const ball = state.ball
    if (ball.action?.kind === 'shot' && ball.action.side !== keeper.side) {
        // Move across to where the shot will pass the keeper's position.
        const path = predictBall(ball, config, 1.5, 0.05)
        const line = path.find((sample) => Math.abs(sample.pos.x - keeper.pos.x) < 0.6) ?? path.at(-1)
        keeper.intent = { kind: 'keeper', target: line ? { x: keeper.pos.x, y: line.pos.y } : keeper.pos, urgency: 1, until: state.t + 0.2 }
        return
    }
    const target = shapePoint(state, keeper, config)
    keeper.intent = { kind: 'keeper', target, urgency: Math.max(0.5, urgencyFor(distance(target, keeper.pos), config)), until: state.t + 0.2 }
}

const offBallIntent = (state: MatchState, player: PlayerState, config: MatchCoreConfig) => {
    const assignment = state.assignments.get(player.id) ?? { role: 'shape' as const }
    const ballOwner = state.players.find((candidate) => candidate.id === state.ball.ownerId)
    const focus = state.players.find((candidate) => candidate.id === assignment.focusId)
    const until = state.t + config.positioning.assignInterval
    switch (assignment.role) {
        case 'keeper':
            keeperIntent(state, player, config)
            return
        case 'receiver':
            player.intent = { kind: 'receive', target: assignment.point ?? player.pos, urgency: 0.9, until }
            return
        case 'interceptor':
            player.intent = { kind: 'intercept', target: assignment.point ?? player.pos, urgency: 1, until }
            return
        case 'chaser':
            player.intent = { kind: 'chase', target: assignment.point ?? state.ball.pos, urgency: 1, until }
            return
        case 'presser':
            if (focus) player.intent = { kind: 'press', target: engagePoint(state, player, focus, assignment.depth ?? config.positioning.pressing.goalSideOffset, config), urgency: 0.9, until }
            return
        case 'cover':
            if (focus) player.intent = { kind: 'cover', target: engagePoint(state, player, focus, assignment.depth ?? config.positioning.pressing.coverDistance, config), urgency: 0.8, until }
            return
        case 'marker':
            if (focus) {
                const target = markPoint(state, player, focus, config)
                player.intent = { kind: 'mark', target, urgency: Math.max(0.5, urgencyFor(distance(target, player.pos), config)), until }
            }
            return
        case 'support':
            if (ballOwner) {
                const target = supportSpot(state, player, ballOwner, config)
                player.intent = { kind: 'support', target, urgency: urgencyFor(distance(target, player.pos), config), until }
            }
            return
        case 'runner':
            if (player.intent.kind === 'run' && player.intent.until > state.t) return
            player.intent = { kind: 'run', target: runPoint(state, player, config), urgency: 0.9, until: state.t + between(state.random, ...config.positioning.runs.commit) }
            return
        default: {
            const target = shapePoint(state, player, config)
            const gap = distance(target, player.pos)
            // Recovery run: a defender caught on the wrong side of the ball sprints back goal-side (PAC decides how fast).
            const phase = state.teams[player.side].phase
            const goal = ownGoal(state, player.side, config)
            const beaten = distance(state.ball.pos, goal) < distance(player.pos, goal)
            const recovering = (phase === 'defensive_transition' || phase === 'defending') && beaten && gap > 5
            player.intent = { kind: 'shape', target, urgency: recovering ? 0.95 : urgencyFor(gap, config), until }
        }
    }
}

// Open play: every player either acts on the ball or follows the team role. Off-ball intents only change when
// roles are refreshed (`refresh`), so decision frequency stays separate from the simulation step.
export const updateDecisions = (state: MatchState, config: MatchCoreConfig, refresh: boolean) => {
    const ball = state.ball
    state.players.forEach((player) => {
        if (!player.onPitch) return
        if (player.directive && applyDirective(state, player, config)) return
        const carrying = ball.status === 'controlled' && ball.ownerId === player.id
        if (!carrying) {
            if (refresh || player.intent.kind === 'dribble' || player.intent.kind === 'hold') offBallIntent(state, player, config)
            return
        }
        const pressed = nearestOpponent(state, player).distance < config.decisions.interruptRadius && !ball.held
        const early = config.decisions.pressedEarlyDecision
        const due = state.t >= player.nextDecisionAt || (pressed && state.t >= player.nextDecisionAt - early && (player.intent.kind === 'dribble' || player.intent.kind === 'hold'))
        if (due) decideCarrier(state, player, config)
        else if (player.intent.kind !== 'dribble' && player.intent.kind !== 'hold') player.intent = { kind: 'hold', target: player.pos, urgency: 0.3, until: player.nextDecisionAt }
    })
}

// Dead-ball phases: players ease off while the ball is dead or in the net, then walk to the restart positions.
export const updateRestartIntents = (state: MatchState, config: MatchCoreConfig) => {
    state.players.forEach((player) => {
        if (!player.onPitch) return
        if (state.lifecycle === 'goal' || state.lifecycle === 'dead_ball') {
            const drift = add(player.pos, { x: player.vel.x * 0.6, y: player.vel.y * 0.6 })
            player.intent = { kind: state.lifecycle === 'goal' ? 'celebrate' : 'shape', target: drift, urgency: 0.2, until: state.t + 0.5 }
            return
        }
        const target = restartPoint(state, player, config)
        const gap = length(sub(target, player.pos))
        player.intent = { kind: 'restart', target, urgency: player.id === state.restart?.takerId ? Math.max(0.6, urgencyFor(gap, config)) : Math.min(0.6, urgencyFor(gap, config)), until: state.t + 0.5 }
    })
}
