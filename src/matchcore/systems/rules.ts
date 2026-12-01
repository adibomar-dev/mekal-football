import type { MatchCoreConfig } from '../config/index.js'
import type { Lifecycle, MatchState, PlayerState, RestartKind, Side } from '../types.js'
import { distance, type Vec } from '../utils/geometry.js'
import { markCut, placeBall, type BallSegment } from './ball.js'
import { emit } from './events.js'
import { other, ownGoal } from './evaluation.js'
import { recoverAtHalfTime } from './stamina.js'

// Match lifecycle and the laws the engine enforces: goals (only when the ball crosses the line between the posts
// and under the bar), balls out of play, restarts and the clock. Transitions are explicit and checked.

const LEGAL: Record<Lifecycle, Lifecycle[]> = {
    kickoff_prep: ['open_play', 'half_time', 'full_time'],
    open_play: ['dead_ball', 'goal', 'half_time', 'full_time'],
    dead_ball: ['restart_prep', 'half_time', 'full_time'],
    goal: ['kickoff_prep', 'half_time', 'full_time'],
    restart_prep: ['open_play', 'half_time', 'full_time'],
    half_time: ['kickoff_prep'],
    full_time: []
}

export const transition = (state: MatchState, next: Lifecycle) => {
    if (!LEGAL[state.lifecycle].includes(next)) throw new Error(`Illegal match transition ${state.lifecycle} → ${next}`)
    state.lifecycle = next
    state.lifecycleSince = state.t
}

/** Side defending the goal at x = goalX. */
const defenderOf = (state: MatchState, goalX: number) => (state.teams.home.attackDir > 0 ? (goalX === 0 ? 'home' : 'away') : goalX === 0 ? 'away' : 'home') as Side

const onPitch = (state: MatchState, side: Side) => state.players.filter((player) => player.onPitch && player.side === side)

const nearestTo = (players: PlayerState[], point: Vec) => players.slice().sort((a, b) => distance(a.pos, point) - distance(b.pos, point))[0]

// Chooses who takes a restart: the keeper for goal kicks, the chosen taker for corners, otherwise the nearest outfield player.
export const chooseTaker = (state: MatchState, kind: RestartKind, side: Side, spot: Vec, takers: Partial<Record<Side, Partial<Record<'corner', string>>>>) => {
    const players = onPitch(state, side)
    if (kind === 'goal_kick') return players.find((player) => player.goalkeeper) ?? nearestTo(players, spot)!
    if (kind === 'corner') {
        const chosen = players.find((player) => player.id === takers[side]?.corner)
        if (chosen) return chosen
    }
    if (kind === 'kickoff') return nearestTo(players.filter((player) => player.role === 'FWD' || player.role === 'MID'), spot) ?? nearestTo(players, spot)!
    return nearestTo(players.filter((player) => !player.goalkeeper), spot) ?? nearestTo(players, spot)!
}

const startRestart = (state: MatchState, kind: RestartKind, side: Side, spot: Vec, takers: Parameters<typeof chooseTaker>[4]) => {
    state.restart = { kind, side, spot, takerId: chooseTaker(state, kind, side, spot, takers).id }
}

// Finds where the ball's swept segment first leaves the pitch, if it does.
const crossing = (segment: BallSegment, config: MatchCoreConfig) => {
    const { length, width } = config.rules.pitch
    const { from, to } = segment
    let best: { s: number; line: 'goal' | 'touch'; value: number } | null = null
    // Leaving the pitch across `value`: from inside (or on the line) to strictly outside.
    const test = (start: number, end: number, value: number, line: 'goal' | 'touch', outward: 1 | -1) => {
        const wasInside = outward < 0 ? start >= value : start <= value
        const isOutside = outward < 0 ? end < value : end > value
        if (!wasInside || !isOutside) return
        const s = (value - start) / (end - start)
        if (!best || s < best.s) best = { s, line, value }
    }
    test(from.x, to.x, 0, 'goal', -1)
    test(from.x, to.x, length, 'goal', 1)
    test(from.y, to.y, 0, 'touch', -1)
    test(from.y, to.y, width, 'touch', 1)
    return best as { s: number; line: 'goal' | 'touch'; value: number } | null
}

/**
 * Checks the ball's path this step for a goal or the ball leaving the pitch. The goal line used is the one the
 * ball actually crossed — never inferred from its rounded position — so both ends behave the same.
 */
export const checkBoundaries = (state: MatchState, segment: BallSegment, config: MatchCoreConfig, takers: Parameters<typeof chooseTaker>[4]) => {
    if (state.lifecycle !== 'open_play' || state.ball.status === 'controlled') return
    const hit = crossing(segment, config)
    if (!hit) return
    const pitch = config.rules.pitch
    const point = { x: segment.from.x + (segment.to.x - segment.from.x) * hit.s, y: segment.from.y + (segment.to.y - segment.from.y) * hit.s }
    const z = segment.z0 + (segment.z1 - segment.z0) * hit.s
    const ball = state.ball
    const action = ball.action
    const lastTouch = ball.lastTouch?.side ?? 'home'

    if (hit.line === 'touch') {
        emitMiss(state, point)
        ball.status = 'dead'
        startRestart(state, 'throw_in', other(lastTouch), { x: Math.min(pitch.length - 0.5, Math.max(0.5, point.x)), y: hit.value }, takers)
        transition(state, 'dead_ball')
        state.possession = { side: null, since: state.t, lastControl: state.t, lastSide: null }
        return
    }

    const goalX = hit.value
    const defending = defenderOf(state, goalX)
    const attacking = other(defending)
    if (Math.abs(point.y - pitch.width / 2) < pitch.goalWidth / 2 && z < pitch.crossbar) {
        state.score[attacking] += 1
        state.lastGoal = attacking
        const scorer = action?.kind === 'shot' ? action.byId : ball.lastTouch?.id ?? null
        const ownGoal = ball.lastTouch?.side === defending
        const assist = !ownGoal && state.lastReception && state.lastReception.playerId === scorer && state.lastReception.fromId && state.t - state.lastReception.t < 15 ? state.lastReception.fromId : null
        emit(state, { type: 'goal', side: attacking, playerId: scorer, secondaryId: assist, route: ownGoal ? 'own_goal' : action?.route ?? 'open_play', outcome: ownGoal ? 'own_goal' : null, chance: action?.xg ?? null, x: point.x, y: point.y })
        ball.status = 'dead'
        state.restart = null
        transition(state, 'goal')
        state.possession = { side: null, since: state.t, lastControl: state.t, lastSide: null }
        return
    }
    emitMiss(state, point)
    ball.status = 'dead'
    if (lastTouch === defending) {
        const corner = { x: goalX === 0 ? 0.5 : pitch.length - 0.5, y: point.y < pitch.width / 2 ? 0.5 : pitch.width - 0.5 }
        startRestart(state, 'corner', attacking, corner, takers)
    } else {
        const goal = ownGoal(state, defending, config)
        const spot = { x: goal.x === 0 ? pitch.goalAreaDepth : pitch.length - pitch.goalAreaDepth, y: pitch.width / 2 }
        startRestart(state, 'goal_kick', defending, spot, takers)
    }
    transition(state, 'dead_ball')
    state.possession = { side: null, since: state.t, lastControl: state.t, lastSide: null }
}

// A shot that leaves the pitch without a goal is a miss.
const emitMiss = (state: MatchState, point: Vec) => {
    const action = state.ball.action
    if (action?.kind !== 'shot') return
    emit(state, { type: 'miss', side: action.side, playerId: action.byId, route: action.route, outcome: state.ball.lastTouch?.side !== action.side ? 'deflected_behind' : null, chance: action.xg, x: point.x, y: point.y })
}

/** True when everybody has reached their restart position (or the taker has, for set pieces). */
const ready = (state: MatchState, config: MatchCoreConfig) => {
    const restart = state.restart
    if (!restart) return false
    const taker = state.players.find((player) => player.id === restart.takerId)
    if (!taker || distance(taker.pos, restart.spot) > config.rules.arriveTolerance) return false
    if (restart.kind !== 'kickoff') return true
    return state.players.every((player) => !player.onPitch || distance(player.pos, player.intent.target) < config.rules.arriveTolerance * 2)
}

// Places anyone still walking when the preparation limit is reached. Marked as a full discontinuity.
const placeStragglers = (state: MatchState, config: MatchCoreConfig, everyone: boolean) => {
    const restart = state.restart
    state.players.forEach((player) => {
        if (!player.onPitch) return
        if (!everyone && player.id !== restart?.takerId) return
        if (distance(player.pos, player.intent.target) <= config.rules.arriveTolerance) return
        player.pos = { ...player.intent.target }
        player.vel = { x: 0, y: 0 }
    })
    markCut(state, 'all')
}

/**
 * Advances dead-ball phases. Returns the restart to execute now (taker plays the ball this step), or null.
 */
export const updateLifecycle = (state: MatchState, config: MatchCoreConfig, takers: Parameters<typeof chooseTaker>[4]) => {
    const rules = config.rules
    const elapsed = state.t - state.lifecycleSince
    if (state.lifecycle === 'goal' && elapsed >= rules.goalCelebration) {
        const centre = { x: rules.pitch.length / 2, y: rules.pitch.width / 2 }
        placeBall(state, centre)
        startRestart(state, 'kickoff', state.lastGoal ? other(state.lastGoal) : 'home', centre, takers)
        transition(state, 'kickoff_prep')
        return null
    }
    if (state.lifecycle === 'dead_ball' && elapsed >= rules.deadBallPause && state.restart) {
        placeBall(state, state.restart.spot)
        transition(state, 'restart_prep')
        return null
    }
    if ((state.lifecycle === 'restart_prep' || state.lifecycle === 'kickoff_prep') && state.restart) {
        const restart = state.restart
        const kickoff = restart.kind === 'kickoff'
        if (elapsed < rules.restartMinPrep[restart.kind]) return null
        if (ready(state, config)) return restart
        if (elapsed >= (kickoff ? rules.kickoffMaxPrep : rules.restartMaxPrep)) {
            placeStragglers(state, config, kickoff)
            return restart
        }
    }
    return null
}

// Half-time and full-time on the clock (no added time yet).
export const updateClock = (state: MatchState, config: MatchCoreConfig) => {
    const half = config.rules.halfLength
    if (state.period === 1 && state.t >= half && state.lifecycle !== 'half_time') {
        transition(state, 'half_time')
        emit(state, { type: 'half_time' })
        return true
    }
    if (state.period === 2 && state.t >= half * 2 && state.lifecycle !== 'full_time') {
        transition(state, 'full_time')
        emit(state, { type: 'full_time' })
        return true
    }
    return state.lifecycle === 'half_time' || state.lifecycle === 'full_time'
}

// Second half: ends swap, players line up for the kick-off (a marked discontinuity), the other side kicks off.
export const startSecondHalf = (state: MatchState, config: MatchCoreConfig, kickoffPositions: (state: MatchState) => void, takers: Parameters<typeof chooseTaker>[4]) => {
    if (state.lifecycle !== 'half_time') return
    state.period = 2
    state.teams.home.attackDir = state.teams.home.attackDir > 0 ? -1 : 1
    state.teams.away.attackDir = state.teams.away.attackDir > 0 ? -1 : 1
    recoverAtHalfTime(state, config)
    const centre = { x: config.rules.pitch.length / 2, y: config.rules.pitch.width / 2 }
    placeBall(state, centre)
    startRestart(state, 'kickoff', other(state.firstKickoff), centre, takers)
    transition(state, 'kickoff_prep')
    kickoffPositions(state)
    markCut(state, 'all')
}
