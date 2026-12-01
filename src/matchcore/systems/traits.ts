import type { MatchCoreConfig } from '../config/index.js'
import type { TraitMechanism } from '../config/traits.js'
import type { MatchState, PlayerState, TraitCounter } from '../types.js'

type TraitId = keyof MatchCoreConfig['traits']

const counter = (state: MatchState, player: PlayerState, trait: string): TraitCounter => {
    const key = `${player.id}|${trait}`
    let entry = state.traitCounters.get(key)
    if (!entry) {
        entry = { playerId: player.id, trait, opportunities: 0, applied: 0, successes: 0 }
        state.traitCounters.set(key, entry)
    }
    return entry
}

// Traits of this player that act on the mechanism. Unrelated traits are never consulted.
const traitsFor = (player: PlayerState, mechanism: TraitMechanism, config: MatchCoreConfig) =>
    player.traits.filter((id): id is TraitId => id in config.traits && config.traits[id as TraitId].mechanism === mechanism)

export interface TraitEffect {
    /** Combined multiplier (capped). 1 = no effect. */
    multiplier: number
    applied: string[]
}

// Applies every eligible trait for one mechanism. `eligible` decides per trait; opportunities and applications are counted.
export const traitEffect = (state: MatchState, player: PlayerState, mechanism: TraitMechanism, config: MatchCoreConfig, eligible: (trait: TraitId) => boolean, value: (trait: TraitId) => number): TraitEffect => {
    const applied: string[] = []
    let multiplier = 1
    traitsFor(player, mechanism, config).forEach((trait) => {
        if (!eligible(trait)) return
        const entry = counter(state, player, trait)
        entry.opportunities += 1
        entry.applied += 1
        multiplier *= value(trait)
        applied.push(trait)
    })
    return { multiplier: Math.min(config.traitCaps[mechanism], multiplier), applied }
}

// Counts a situation where a trait would have applied but could not (e.g. on cooldown).
export const traitOpportunity = (state: MatchState, player: PlayerState, trait: string) => {
    counter(state, player, trait).opportunities += 1
}

export const traitSuccess = (state: MatchState, player: PlayerState, traits: readonly string[]) => {
    traits.forEach((trait) => (counter(state, player, trait).successes += 1))
}

export const hasTrait = (player: PlayerState, trait: string) => player.traits.includes(trait)
