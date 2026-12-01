import type { MatchCoreConfig } from '../config/index.js'
import { deflectBall, giveControl } from '../systems/ball.js'
import { pressureOn } from '../systems/evaluation.js'
import type { MatchState, PlayerState } from '../types.js'
import { angleOf, length, sub, type Vec } from '../utils/geometry.js'
import { clamp01 } from '../utils/probability.js'

// First touch: DRI sets the base, a fast or high ball and nearby opponents make it harder.

export const controlChance = (state: MatchState, player: PlayerState, config: MatchCoreConfig) => {
    const contests = config.decisions.contests
    const ball = state.ball
    const relative = length(sub(ball.vel, player.vel))
    const speed = clamp01(1 - Math.max(0, relative - contests.controlSpeedComfort) / contests.controlSpeedSoftness)
    const height = ball.z <= config.ball.footHeight ? 1 : ball.z <= config.ball.chestHeight ? contests.chestControlFactor : 0
    const pressure = 1 - (1 - contests.pressureControlFactor) * pressureOn(state, player, config)
    return player.caps.firstTouch * speed * height * pressure
}

// Tries to bring the ball under control at the contact point. A failed touch knocks it loose.
export const attemptControl = (state: MatchState, player: PlayerState, contact: Vec, config: MatchCoreConfig) => {
    const ball = state.ball
    if (state.random() < controlChance(state, player, config)) {
        ball.pos = { ...contact }
        giveControl(state, player)
        return true
    }
    ball.pos = { ...contact }
    deflectBall(state, player, angleOf(ball.vel), length(ball.vel) * config.ball.deflection.retention, config)
    return false
}
