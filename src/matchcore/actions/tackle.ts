import type { MatchCoreConfig } from '../config/index.js'
import { deflectBall, giveControl } from '../systems/ball.js'
import { emit } from '../systems/events.js'
import { traitEffect, traitSuccess } from '../systems/traits.js'
import type { MatchState, PlayerState } from '../types.js'
import { angleDiff, angleOf, sub } from '../utils/geometry.js'
import { between } from '../utils/random.js'
import { clamp01, oddsMultiply } from '../utils/probability.js'

// Standing tackle. DEF sets the base, the carrier's DRI resists, PHY decides shoulder-to-shoulder contests,
// and tackling from behind is harder. Ball Winner raises the odds of front-on tackles only.
// A won tackle pokes the ball loose; whoever reaches it first controls it. A keeper smothers with the hands instead.

const approachAngle = (defender: PlayerState, carrier: PlayerState) => Math.abs(angleDiff(carrier.facing, angleOf(sub(defender.pos, carrier.pos)))) * (180 / Math.PI)

/** Success chance before traits. */
export const baseTackleChance = (defender: PlayerState, carrier: PlayerState, config: MatchCoreConfig) => {
    const contests = config.decisions.contests
    if (defender.goalkeeper) return clamp01(((defender.caps.reflex + defender.caps.handling) / 2) * (1 - carrier.caps.pressResistance))
    const chance = defender.caps.tackle * (1 - carrier.caps.pressResistance) + contests.strengthWeight * (defender.caps.strength - carrier.caps.strength)
    return clamp01(approachAngle(defender, carrier) > 100 ? chance * contests.behindFactor : chance)
}

// Applies Ball Winner (front-on tackles only) on top of the base chance. Counts the trait opportunity.
const tackleChance = (state: MatchState, defender: PlayerState, carrier: PlayerState, config: MatchCoreConfig) => {
    const base = baseTackleChance(defender, carrier, config)
    if (defender.goalkeeper) return { base, chance: base, traits: [] as string[] }
    const trait = config.traits['ball-winner']
    const front = approachAngle(defender, carrier) <= trait.maxApproachAngle
    const effect = traitEffect(state, defender, 'tackleSuccess', config, () => front, () => trait.oddsMultiplier)
    return { base, chance: oddsMultiply(base, effect.multiplier), traits: effect.applied }
}

/**
 * Whether a defender in range commits to a tackle now. Defenders jockey (stay goal-side) unless the tackle is a good bet,
 * or the carrier is close enough to goal that waiting is worse. Ball Winner players are more willing.
 */
export const wantsToTackle = (defender: PlayerState, carrier: PlayerState, distanceToGoal: number, config: MatchCoreConfig) => {
    const contests = config.decisions.contests
    if (distanceToGoal < contests.desperationDistance) return true
    const odds = defender.traits.includes('ball-winner') ? config.traits['ball-winner'].oddsMultiplier : 1
    return oddsMultiply(baseTackleChance(defender, carrier, config), odds) >= contests.tackleThreshold
}

export const attemptTackle = (state: MatchState, defender: PlayerState, carrier: PlayerState, config: MatchCoreConfig) => {
    const contests = config.decisions.contests
    const { base, chance, traits } = tackleChance(state, defender, carrier, config)
    defender.readyAt = state.t + contests.tackleCooldown
    const roll = state.random()
    const won = roll < chance
    // Decisive: the tackle only succeeded because of the trait (the roll fell between the base and boosted chance).
    const decisive = won && roll >= base
    // Every tackle the trait acted on is reported, with its real outcome; only decisive wins credit the trait on the tackle.
    traits.forEach((id) => emit(state, { type: 'trait', side: defender.side, playerId: defender.id, secondaryId: carrier.id, trait: { id, related: 'tackle', result: won ? 'success' : 'failure', decisive } }))
    if (won) {
        carrier.stunnedUntil = state.t + contests.tackledRecovery
        if (defender.goalkeeper) {
            giveControl(state, defender, true)
            emit(state, { type: 'keeper_claim', side: defender.side, playerId: defender.id, secondaryId: carrier.id, outcome: 'smother' })
            return true
        }
        const poke = angleOf(sub(defender.pos, carrier.pos)) + (state.random() - 0.5) * 1.6
        deflectBall(state, defender, poke, between(state.random, ...contests.pokeSpeed), config)
        defender.readyAt = state.t + 0.15
        if (decisive) traitSuccess(state, defender, traits)
        emit(state, { type: 'tackle', side: defender.side, playerId: defender.id, secondaryId: carrier.id, traits: decisive ? traits : [] })
        return true
    }
    defender.stunnedUntil = state.t + contests.missRecovery
    emit(state, { type: 'dribble', side: carrier.side, playerId: carrier.id, secondaryId: defender.id, outcome: 'beat_defender' })
    return false
}
