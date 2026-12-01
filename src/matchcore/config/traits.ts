// Trait (playstyle) effects. A trait only changes one mechanism, only when its eligibility condition holds.
// Ids match the playstyle catalogue. Traits not listed here have no gameplay effect yet.

export type TraitMechanism = 'sprintAcceleration' | 'tackleSuccess'

export const TRAITS = {
    'quick-burst': {
        mechanism: 'sprintAcceleration' as const,
        /** Eligible when a sprint starts from below this speed. m/s */
        maxStartSpeed: 3,
        /** Acceleration multiplier while the burst lasts. Top speed is not changed. */
        accelerationMultiplier: 1.35,
        /** Burst length and the recovery time before it can trigger again. s */
        duration: 1.1,
        cooldown: 6,
        /** The nearest opponent within this distance at the start of a burst is the marker it is measured against. m */
        markerRadius: 6,
        /** A burst is reported (event, indicator, commentary) only if it gains at least this much on the marker. m */
        separationGain: 1.5
    },
    'ball-winner': {
        mechanism: 'tackleSuccess' as const,
        /** Odds multiplier on tackle success. Eligible only for front-on tackles (see maxApproachAngle). */
        oddsMultiplier: 1.6,
        /** Tackles from more than this angle off the carrier's front are not eligible. degrees */
        maxApproachAngle: 100
    }
}

/** Combined limit per mechanism when several traits affect it (multipliers). */
export const TRAIT_CAPS: Record<TraitMechanism, number> = {
    sprintAcceleration: 1.5,
    tackleSuccess: 2
}

export type TraitsConfig = typeof TRAITS
