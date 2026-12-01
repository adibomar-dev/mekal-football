import type { MatchCoreConfig } from '../config/index.js'
import { deflectBall, giveControl } from '../systems/ball.js'
import type { MatchState, PlayerState } from '../types.js'
import { angleOf, length, type Vec } from '../utils/geometry.js'
import { clamp01, range } from '../utils/probability.js'

// Goalkeeping. Reach grows from standing reach to a full dive as reaction time allows (REF → diveDelay),
// DIV sets the dive reach, REF the stopping chance, HAN whether the ball is held or parried.

/** How far the keeper can reach right now, given the time since the shot was struck. m */
export const keeperReach = (state: MatchState, keeper: PlayerState, config: MatchCoreConfig) => {
    const contests = config.decisions.contests
    const since = state.t - (state.ball.action?.t ?? state.t)
    const delay = range(contests.keeperDiveDelay, 1 - keeper.caps.reflex)
    const ready = clamp01((since - delay * 0.4) / Math.max(0.05, delay))
    return contests.keeperBodyReach + keeper.caps.diveReach * ready
}

export type SaveResult = 'held' | 'parried' | 'beaten'

export const attemptSave = (state: MatchState, keeper: PlayerState, contact: Vec, gap: number, config: MatchCoreConfig): SaveResult => {
    const contests = config.decisions.contests
    const ball = state.ball
    const speed = length(ball.vel)
    const reach = keeperReach(state, keeper, config)
    const stretch = clamp01(gap / reach)
    const pace = clamp01(1 - Math.max(0, speed - contests.keeperSpeedComfort) / contests.keeperSpeedSoftness)
    const chance = keeper.caps.reflex * (1 - contests.keeperStretchPenalty * stretch * stretch) * pace
    if (state.random() >= chance) return 'beaten'
    ball.pos = { ...contact }
    if (state.random() < keeper.caps.handling * pace * (1 - 0.5 * stretch)) {
        giveControl(state, keeper, true)
        return 'held'
    }
    // Parried away from goal, wide of the keeper.
    const away = angleOf(ball.vel) + Math.PI + (state.random() < 0.5 ? 1 : -1) * (0.6 + state.random() * 0.8)
    deflectBall(state, keeper, away, speed * 0.3, config, 1 + state.random() * 2)
    return 'parried'
}

/** Catches or punches a high ball into the box. */
export const attemptClaim = (state: MatchState, keeper: PlayerState, contact: Vec, config: MatchCoreConfig) => {
    const ball = state.ball
    ball.pos = { ...contact }
    if (state.random() < keeper.caps.handling) {
        giveControl(state, keeper, true)
        return 'held' as const
    }
    deflectBall(state, keeper, angleOf(ball.vel) + Math.PI + (state.random() - 0.5), 9 + state.random() * 5, config, 3)
    return 'punched' as const
}
