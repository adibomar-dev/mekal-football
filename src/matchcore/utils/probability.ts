// Probability helpers shared by actions and traits.

export const clamp01 = (value: number) => Math.min(1, Math.max(0, value))

export const logistic = (x: number) => 1 / (1 + Math.exp(-x))

// Maps a 0–1 skill onto a [low, high] range. Works for decreasing ranges too (low > high).
export const range = ([low, high]: readonly [number, number], skill: number) => low + (high - low) * clamp01(skill)

// Scales the odds of a probability: p' = p·m / (1 − p + p·m). Never leaves (0, 1), so bonuses cannot guarantee success.
export const oddsMultiply = (probability: number, multiplier: number) => {
    const p = clamp01(probability)
    return (p * multiplier) / (1 - p + p * multiplier)
}
