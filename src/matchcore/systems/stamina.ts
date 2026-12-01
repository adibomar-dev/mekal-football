import type { MatchCoreConfig } from '../config/index.js'
import type { MatchState } from '../types.js'
import { length } from '../utils/geometry.js'

// Effort drains stamina (cubic in relative speed, so sprinting is expensive); walking recovers it.
// PHY sets the drain multiplier (caps.staminaDrain). Low stamina lowers top speed and acceleration (movement.ts).
export const stepStamina = (state: MatchState, config: MatchCoreConfig, dt: number) => {
    const stamina = config.movement.stamina
    state.players.forEach((player) => {
        if (!player.onPitch) return
        player.seconds += dt
        const effort = length(player.vel) / player.caps.topSpeed
        if (effort < config.movement.walkFraction) {
            player.stamina = Math.min(1, player.stamina + stamina.recovery * dt)
            return
        }
        const drain = (stamina.baseDrain + stamina.effortDrain * effort ** 3) * player.caps.staminaDrain
        player.stamina = Math.max(stamina.floor, player.stamina - drain * dt)
    })
}

export const recoverAtHalfTime = (state: MatchState, config: MatchCoreConfig) => {
    state.players.forEach((player) => (player.stamina = Math.min(1, player.stamina + config.movement.stamina.halfTimeRecovery)))
}
