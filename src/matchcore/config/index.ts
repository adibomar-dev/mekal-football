import { ATTRIBUTES } from './attributes.js'
import { BALL } from './ball.js'
import { DECISIONS } from './decisions.js'
import { MOVEMENT } from './movement.js'
import { POSITIONING } from './positioning.js'
import { RULES } from './rules.js'
import { TACTICS } from './tactics.js'
import { TRAIT_CAPS, TRAITS } from './traits.js'

// The complete tuning surface. Pass a partial override to createMatch() to change any value for one match.
export const DEFAULT_CONFIG = {
    rules: RULES,
    movement: MOVEMENT,
    ball: BALL,
    attributes: ATTRIBUTES,
    decisions: DECISIONS,
    positioning: POSITIONING,
    tactics: TACTICS,
    traits: TRAITS,
    traitCaps: TRAIT_CAPS
}

export type MatchCoreConfig = typeof DEFAULT_CONFIG

export type ConfigOverrides<T = MatchCoreConfig> = { [K in keyof T]?: T[K] extends readonly unknown[] ? T[K] : T[K] extends object ? ConfigOverrides<T[K]> : T[K] }

const isPlainObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

const merge = (base: unknown, override: unknown): unknown => {
    if (!isPlainObject(base) || !isPlainObject(override)) return override === undefined ? base : override
    const result: Record<string, unknown> = { ...base }
    Object.entries(override).forEach(([key, value]) => (result[key] = merge(base[key], value)))
    return result
}

export const resolveConfig = (overrides: ConfigOverrides = {}): MatchCoreConfig => merge(DEFAULT_CONFIG, overrides) as MatchCoreConfig
