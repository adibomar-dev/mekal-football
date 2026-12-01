// The five manager controls and what each changes inside the engine.

export interface CoreTactics {
    mentality: 'defensive' | 'balanced' | 'attacking'
    pressing: 'low' | 'standard' | 'high'
    tempo: 'slow' | 'normal' | 'fast'
    width: 'narrow' | 'balanced' | 'wide'
    line: 'deep' | 'standard' | 'high'
}

export const DEFAULT_TACTICS: CoreTactics = { mentality: 'balanced', pressing: 'standard', tempo: 'normal', width: 'balanced', line: 'standard' }

export const TACTICS = {
    /** A defender presses the carrier when the carrier is within this distance of the defender's reference position. m */
    pressRadius: { low: 14, standard: 20, high: 28 },
    /** Back-line height shift. m (positive = higher). */
    lineOffset: { deep: -7, standard: 0, high: 9 },
    /** Multiplier on team width. */
    width: { narrow: 0.82, balanced: 1, wide: 1.14 },
    /** Tempo scales the value of forward progress and how often the carrier re-decides. */
    tempo: {
        slow: { progressWeight: 0.85, intervalFactor: 1.2 },
        normal: { progressWeight: 1, intervalFactor: 1 },
        fast: { progressWeight: 1.2, intervalFactor: 0.85 }
    },
    /** Mentality shifts shooting appetite and how costly a lost ball feels. */
    mentality: {
        defensive: { shotBias: -0.01, turnoverWeight: 1.2 },
        balanced: { shotBias: 0, turnoverWeight: 1 },
        attacking: { shotBias: 0.01, turnoverWeight: 0.85 }
    }
}

export type TacticsConfig = typeof TACTICS
