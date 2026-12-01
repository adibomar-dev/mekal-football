// Seeded randomness. The engine never calls Math.random, so a seed and the same inputs always replay the same match.

export type Random = () => number

// mulberry32: fast, 32-bit state, good enough for gameplay.
export const seededRandom = (seed: number): Random => {
    let state = seed >>> 0
    return () => {
        state = (state + 0x6d2b79f5) >>> 0
        let t = state
        t = Math.imul(t ^ (t >>> 15), t | 1)
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
}

// Standard normal sample (Box–Muller).
export const gaussian = (random: Random) => {
    const u = Math.max(1e-12, random())
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * random())
}

export const between = (random: Random, min: number, max: number) => min + (max - min) * random()

// Picks one item with probability proportional to exp(score / temperature).
export const softmaxPick = <T>(random: Random, items: readonly T[], score: (item: T) => number, temperature: number): T | null => {
    if (!items.length) return null
    const best = Math.max(...items.map(score))
    const weights = items.map((item) => Math.exp((score(item) - best) / Math.max(1e-6, temperature)))
    let roll = random() * weights.reduce((sum, weight) => sum + weight, 0)
    for (let index = 0; index < items.length; index += 1) {
        roll -= weights[index]!
        if (roll <= 0) return items[index]!
    }
    return items.at(-1)!
}
