import type { CoreTactics } from '../matchcore/config/tactics.js'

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

// The manager controls map one-to-one onto MatchCore tactics (see src/matchcore/config/tactics.ts for their effects).
export const toCoreTactics = ({ mentality, pressing, tempo, width, line }: TeamTactics): CoreTactics => ({ mentality, pressing, tempo, width, line })

export const describeTactics = (tactics: TeamTactics) => (tactics.preset !== 'custom' ? PRESETS[tactics.preset].label : 'Custom')
