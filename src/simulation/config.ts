import type { Formation } from '../data/formations.js'

export const SIM_CONFIG = {
    guestOverall: 60,
    tickSeconds: 0.25,
    matchLengthSeconds: 5400,
    frameEverySeconds: 1,
    playstyleLinkWindowSeconds: 4
} as const

// Calibration of the external engine to Mekal's 40–99 rating scale. Measured with scripts/simulate-balance.ts.
export const SIM_CALIBRATION = {
    attributeFloor: 40,
    shotQuality: 0.2,
    passRateShift: -0.14,
    passQuality: 0.14,
    tackleAttempt: 0.4,
    carrierDribbleBump: 5,
    receiveHoldSeconds: 0.6,
    interceptionScale: 0.6,
    benchSize: 7
}

const ENGINE_SHAPES: Record<string, string> = {
    '4-3-3': '4-3-3',
    '4-3-3-holding': '4-1-2-3',
    '4-4-2': '4-4-2',
    '4-2-3-1': '4-2-3-1',
    '4-1-2-1-2': '4-1-2-1-2',
    '3-5-2': '3-5-2',
    '3-4-3': '3-4-3',
    '5-3-2': '5-3-2'
}

export const engineFormation = (formation: Formation) => {
    if (ENGINE_SHAPES[formation.id]) return ENGINE_SHAPES[formation.id]!
    const rows = formation.slots
        .filter((slot) => slot.position !== 'GK')
        .map((slot) => slot.y)
        .sort((a, b) => b - a)
    const lines: number[] = []
    rows.forEach((y, index) => {
        if (index === 0 || (rows[index - 1] ?? y) - y > 8) lines.push(1)
        else lines[lines.length - 1]! += 1
    })
    return lines.join('-')
}

export const randomSeed = () => Math.floor(Math.random() * 2 ** 31)

export const seededRandom = (seed: number) => {
    let state = seed >>> 0
    return () => {
        state = (state + 0x6d2b79f5) >>> 0
        let t = state
        t = Math.imul(t ^ (t >>> 15), t | 1)
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
}
