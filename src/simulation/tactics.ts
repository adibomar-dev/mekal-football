import type { SimSideInput } from './types.js'

export type Mentality = 'defensive' | 'balanced' | 'attacking'
export type Level = 'low' | 'standard' | 'high'
export type Tempo = 'slow' | 'normal' | 'fast'
export type Width = 'narrow' | 'balanced' | 'wide'
export type Line = 'deep' | 'standard' | 'high'
export type PresetId = 'balanced' | 'counter' | 'gegenpress' | 'possession' | 'park-the-bus'

export interface TeamTactics {
    preset: PresetId | 'custom'
    mentality: Mentality
    pressing: Level
    tempo: Tempo
    width: Width
    line: Line
}

export const TACTIC_OPTIONS = {
    mentality: [['defensive', 'Defensive'], ['balanced', 'Balanced'], ['attacking', 'Attacking']],
    pressing: [['low', 'Low'], ['standard', 'Standard'], ['high', 'High']],
    tempo: [['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast']],
    width: [['narrow', 'Narrow'], ['balanced', 'Balanced'], ['wide', 'Wide']],
    line: [['deep', 'Deep'], ['standard', 'Standard'], ['high', 'High']]
} as const

export const TACTIC_LABELS: Record<keyof typeof TACTIC_OPTIONS, string> = { mentality: 'Mentality', pressing: 'Pressing', tempo: 'Tempo', width: 'Width', line: 'Defensive line' }

export const PRESETS: Record<PresetId, { label: string; description: string; tactics: Omit<TeamTactics, 'preset'> }> = {
    balanced: { label: 'Balanced', description: 'No extremes. Adapts to the game.', tactics: { mentality: 'balanced', pressing: 'standard', tempo: 'normal', width: 'balanced', line: 'standard' } },
    counter: { label: 'Counterattack', description: 'Sit compact, then break quickly into space.', tactics: { mentality: 'defensive', pressing: 'low', tempo: 'fast', width: 'balanced', line: 'deep' } },
    gegenpress: { label: 'Gegenpress', description: 'Win it back high. Tiring, and space opens behind.', tactics: { mentality: 'attacking', pressing: 'high', tempo: 'fast', width: 'balanced', line: 'high' } },
    possession: { label: 'Possession', description: 'Patient passing and short options.', tactics: { mentality: 'balanced', pressing: 'standard', tempo: 'slow', width: 'wide', line: 'standard' } },
    'park-the-bus': { label: 'Park the Bus', description: 'Deep and narrow. Hard to break down, little threat.', tactics: { mentality: 'defensive', pressing: 'low', tempo: 'slow', width: 'narrow', line: 'deep' } }
}

export const presetTactics = (id: PresetId): TeamTactics => ({ preset: id, ...PRESETS[id].tactics })

const LEVEL = { low: 30, standard: 55, high: 80 }
const TEMPO = { slow: 47, normal: 56, fast: 70 }
const WIDTH = { narrow: 32, balanced: 55, wide: 78 }
const LINE = { deep: 30, standard: 50, high: 72 }

// Maps the five manager controls onto the engine's own tactical parameters. Every value changes engine behaviour:
// press distance and stamina drain, pass frequency and risk, lateral spread, defensive line height and compactness.
export const toEngineTactics = (tactics: TeamTactics, formation: string) => ({
    formation,
    style: 'balanced' as SimSideInput['style'],
    mentality: tactics.mentality,
    press: LEVEL[tactics.pressing],
    tempo: TEMPO[tactics.tempo],
    width: WIDTH[tactics.width],
    defensiveLine: LINE[tactics.line],
    compactness: tactics.width === 'narrow' ? 72 : tactics.width === 'wide' ? 45 : 58,
    focus: tactics.width === 'wide' ? 'wide' as const : tactics.width === 'narrow' ? 'central' as const : 'balanced' as const
})

export const describeTactics = (tactics: TeamTactics) => (tactics.preset !== 'custom' ? PRESETS[tactics.preset].label : 'Custom')
