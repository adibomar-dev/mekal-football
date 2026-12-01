import type { AttributesConfig, CapabilityGroup } from '../config/attributes.js'
import type { Attributes, Capabilities } from '../types.js'
import { range } from '../utils/probability.js'

// Normalises a 40–99 rating (after the position-fit multiplier) to a 0–1 skill.
export const skill = (rating: number, fit: number, config: AttributesConfig) =>
    Math.min(1, Math.max(0, (rating * fit - config.ratingFloor) / (config.ratingCeiling - config.ratingFloor)))

// Pulls a skill towards the pivot rating by the group's spread, so rating gaps are smaller in every contest.
export const compress = (value: number, group: CapabilityGroup, config: AttributesConfig) => {
    const pivot = skill(config.scaling.pivotRating, 1, config)
    return Math.min(1, Math.max(0, pivot + (value - pivot) * config.scaling.spread[group]))
}

// The single place where attributes become capabilities. Overall rating is never used.
export const deriveCapabilities = (attributes: Attributes, goalkeeper: boolean, fit: number, config: AttributesConfig): Capabilities => {
    const s = (value: number) => skill(value, fit, config)
    if (goalkeeper) {
        const keeper = config.goalkeeper
        const k = (value: number) => compress(s(value), 'goalkeeper', config)
        const [div, han, kic, ref, spd, pos] = [k(attributes.pac), k(attributes.sho), k(attributes.pas), k(attributes.dri), k(attributes.def), k(attributes.phy)]
        return {
            ...keeper.fixed,
            topSpeed: range(keeper.topSpeed, spd),
            acceleration: range(keeper.acceleration, spd),
            passError: range(keeper.passError, kic),
            passRange: range(keeper.passRange, kic),
            vision: 1,
            shotError: 0.2,
            shotSpeed: 18,
            shotConfidence: 0,
            tackle: 0.2,
            intercept: 0.4,
            markingDistance: 3,
            strength: pos,
            jumpReach: 0.3,
            diveReach: range(keeper.diveReach, div),
            diveSpeed: range(keeper.diveSpeed, div),
            handling: range(keeper.handling, han),
            reflex: range(keeper.reflex, ref),
            claimReach: range(keeper.claimReach, pos),
            positioning: range(keeper.positioning, pos)
        }
    }
    const out = config.outfield
    const [pac, sho, pas, dri, def, phy] = [s(attributes.pac), s(attributes.sho), s(attributes.pas), s(attributes.dri), s(attributes.def), s(attributes.phy)]
    // Each capability: its range, the attribute skill that drives it, and its compression group.
    const cap = (key: keyof typeof out, value: number, group: CapabilityGroup) => range(out[key], compress(value, group, config))
    return {
        topSpeed: cap('topSpeed', pac, 'physical'),
        acceleration: cap('acceleration', pac, 'physical'),
        turnRate: cap('turnRate', dri, 'technique'),
        carrySpeed: cap('carrySpeed', dri, 'technique'),
        firstTouch: cap('firstTouch', dri, 'technique'),
        pressResistance: cap('pressResistance', dri, 'technique'),
        passError: cap('passError', pas, 'technique'),
        vision: cap('vision', pas, 'decision'),
        passRange: cap('passRange', pas, 'decision'),
        shotError: cap('shotError', sho, 'technique'),
        shotSpeed: cap('shotSpeed', sho, 'technique'),
        shotConfidence: cap('shotConfidence', sho, 'decision'),
        tackle: cap('tackle', def, 'technique'),
        intercept: cap('intercept', def, 'technique'),
        reaction: cap('reaction', def, 'decision'),
        markingDistance: cap('markingDistance', def, 'decision'),
        strength: cap('strength', phy, 'physical'),
        staminaDrain: cap('staminaDrain', phy, 'physical'),
        jumpReach: cap('jumpReach', phy, 'physical'),
        diveReach: 0,
        diveSpeed: 0,
        handling: 0,
        reflex: 0,
        claimReach: 0,
        positioning: 0
    }
}
