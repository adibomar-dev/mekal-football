import type { MatchCoreConfig } from '../config/index.js'
import { giveControl, kickBall } from '../systems/ball.js'
import { emit } from '../systems/events.js'
import { goalCentre, pressureOn, shotXg, visibleAngle } from '../systems/evaluation.js'
import type { MatchState, PlayerState } from '../types.js'
import { angleOf, distance, fromAngle, sub, type Vec } from '../utils/geometry.js'
import { gaussian } from '../utils/random.js'
import { range } from '../utils/probability.js'

// Shooting: considered only from a sensible range and angle, valued by expected goals against the alternatives,
// executed with SHO-driven direction and height errors. A goal is only given when the ball physically crosses the line.

export interface ShotOption {
    kind: 'shot'
    aim: Vec
    xg: number
    utility: number
}

// Aims inside the post farther from the keeper.
export const shotAim = (state: MatchState, shooter: PlayerState, config: MatchCoreConfig): Vec => {
    const goal = goalCentre(state, shooter.side, config)
    const half = config.rules.pitch.goalWidth / 2 - config.ball.shot.postInset
    const keeper = state.players.find((player) => player.onPitch && player.goalkeeper && player.side !== shooter.side)
    const keeperY = keeper?.pos.y ?? goal.y
    return { x: goal.x, y: keeperY > goal.y ? goal.y - half : goal.y + half }
}

export const shotOption = (state: MatchState, shooter: PlayerState, config: MatchCoreConfig): ShotOption | null => {
    const shooting = config.decisions.shooting
    const goal = goalCentre(state, shooter.side, config)
    if (distance(shooter.pos, goal) > shooting.maxDistance) return null
    if (visibleAngle(shooter.pos, goal, config) < shooting.minAngle) return null
    const xg = shotXg(state, shooter, shooter.pos, config)
    const bias = config.tactics.mentality[state.teams[shooter.side].tactics.mentality].shotBias + shooting.bias
    return { kind: 'shot', aim: shotAim(state, shooter, config), xg, utility: xg * shooter.caps.shotConfidence + bias }
}

// How the chance came about, for commentary and highlights.
const shotRoute = (state: MatchState, shooter: PlayerState, header: boolean, d: number) => {
    const reception = state.lastReception
    const recent = reception && reception.playerId === shooter.id && state.t - reception.t < 6 ? reception.route : null
    if (header) return 'cross'
    if (recent && ['through_ball', 'cutback', 'cross', 'rebound', 'set_piece'].includes(recent)) return recent
    if (d > 20) return 'long_shot'
    return 'open_play'
}

export const executeShot = (state: MatchState, shooter: PlayerState, aim: Vec, xg: number, config: MatchCoreConfig, header = false) => {
    const shot = config.ball.shot
    const from = { ...state.ball.pos }
    const offset = sub(aim, from)
    const d = Math.max(1, distance(aim, from))
    const pressure = pressureOn(state, shooter, config)
    const sigma = shooter.caps.shotError * (1 + pressure * shot.pressureError) * (header ? shot.headerErrorFactor : 1)
    const angle = angleOf(offset) + gaussian(state.random) * sigma
    const speed = header ? shot.headerSpeed : shooter.caps.shotSpeed * (0.92 + 0.08 * state.random())
    const height = range(shot.aimHeight, state.random()) + gaussian(state.random) * sigma * d * shot.heightError
    const flight = d / speed
    const vz = Math.min(shot.maxRise, (height - state.ball.z + (config.ball.gravity * flight * flight) / 2) / flight)
    if (state.ball.status !== 'controlled' && !header) giveControl(state, shooter)
    const route = shotRoute(state, shooter, header, d)
    kickBall(state, shooter, fromAngle(angle, speed), vz, { kind: 'shot', route, target: aim, receiverId: null, xg }, config)
    emit(state, { type: 'shot', side: shooter.side, playerId: shooter.id, route, chance: Math.round(xg * 100) / 100, outcome: header ? 'header' : null, x: from.x, y: from.y })
}
