import type { MatchCoreConfig } from '../config/index.js'
import { deflectBall, giveControl } from '../systems/ball.js'
import type { MatchState, PlayerState } from '../types.js'
import { angleOf, length, type Vec } from '../utils/geometry.js'
import { clamp01 } from '../utils/probability.js'

// Cutting out passes and blocking shots. Only players the ball physically passes within reach of get a roll
// (see systems/possession.ts), so an unreachable ball can never be intercepted.

/** `offset` is how far from the player's centre the ball passes, as a share of the reach (0 = straight at them). */
export const interceptChance = (player: PlayerState, ballSpeed: number, offset: number, config: MatchCoreConfig) => {
    const contests = config.decisions.contests
    const speed = clamp01(1 - Math.max(0, ballSpeed - contests.interceptSpeedComfort) / contests.interceptSpeedSoftness)
    return player.caps.intercept * speed * (1 - 0.5 * clamp01(offset))
}

export type InterceptResult = 'won' | 'deflected' | 'missed'

export const attemptIntercept = (state: MatchState, player: PlayerState, contact: Vec, offset: number, config: MatchCoreConfig): InterceptResult => {
    const ball = state.ball
    const speed = length(ball.vel)
    const chance = interceptChance(player, speed, offset, config)
    const roll = state.random()
    if (roll >= chance) return 'missed'
    ball.pos = { ...contact }
    const deflectShare = config.decisions.contests.deflectShare * clamp01(speed / 20)
    if (roll < chance * (1 - deflectShare)) {
        giveControl(state, player)
        return 'won'
    }
    deflectBall(state, player, angleOf(ball.vel) + Math.PI * (state.random() < 0.5 ? 0.5 : -0.5), speed * config.ball.deflection.retention, config)
    return 'deflected'
}

export const attemptBlock = (state: MatchState, player: PlayerState, contact: Vec, offset: number, config: MatchCoreConfig) => {
    const ball = state.ball
    const chance = player.caps.intercept * config.decisions.contests.blockFactor * (1 - 0.6 * clamp01(offset))
    if (state.random() >= chance) return false
    ball.pos = { ...contact }
    deflectBall(state, player, angleOf(ball.vel) + Math.PI + (state.random() - 0.5) * 2, length(ball.vel) * config.ball.deflection.retention, config, 1.5 * state.random())
    return true
}
