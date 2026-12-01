import { PITCH_METRES, type MatchEvent } from '../simulation/live/types.js'

export type HighlightMode = 'instant' | 'key' | 'extended' | 'full'

export const HIGHLIGHT_MODES: { id: HighlightMode; label: string; hint: string }[] = [
    { id: 'instant', label: 'Instant result', hint: 'Straight to full-time' },
    { id: 'key', label: 'Key highlights', hint: 'Goals and big moments' },
    { id: 'extended', label: 'Extended highlights', hint: 'More chances and set pieces' },
    { id: 'full', label: 'Full match', hint: 'Everything, sped up' }
]

// Match seconds that pass per real second outside highlights, and inside them at 1×.
export const ORDINARY_RATE: Record<HighlightMode, number> = { instant: Infinity, key: 200, extended: 110, full: 9 }
export const FULL_MATCH_VISUAL_RATE = 9

export interface HighlightWindow {
    start: number
    end: number
    eventIds: number[]
    reason: string
    key: boolean
}

// Calibrated against the engine's chance-quality distribution (median ≈ 0.55 for shots that end in a save or miss).
const BIG_SAVE = 0.66
const BIG_MISS = 0.68
const GOOD_CHANCE = 0.62

const nearGoal = (event: MatchEvent, defendingSide: 'left' | 'right') => (defendingSide === 'left' ? event.x < 14 : event.x > PITCH_METRES.length - 14)

export interface Trigger {
    event: MatchEvent
    reason: string
    key: boolean
    pre: number
    post: number
}

// Decides whether an event deserves to be shown. Only uses events up to and including `event` (no peeking ahead).
export const triggerFor = (event: MatchEvent, history: readonly MatchEvent[], mode: HighlightMode): Trigger | null => {
    if (mode === 'instant' || mode === 'full') return null
    const extended = mode === 'extended'
    switch (event.type) {
        case 'goal':
            return { event, reason: 'Goal', key: true, pre: 11, post: 7 }
        case 'penalty':
            return { event, reason: 'Penalty', key: true, pre: 4, post: 4 }
        case 'red_card':
            return { event, reason: 'Red card', key: true, pre: 6, post: 3 }
        case 'save':
            if ((event.chance ?? 0) >= BIG_SAVE) return { event, reason: 'Big save', key: true, pre: 9, post: 3 }
            return extended && (event.chance ?? 0) >= GOOD_CHANCE ? { event, reason: 'Save', key: false, pre: 7, post: 2 } : null
        case 'miss':
            if ((event.chance ?? 0) >= BIG_MISS) return { event, reason: 'Big chance', key: true, pre: 9, post: 2 }
            return extended && (event.chance ?? 0) >= GOOD_CHANCE ? { event, reason: 'Chance', key: false, pre: 7, post: 2 } : null
        default:
            break
    }
    if (!extended) return null
    if (event.type === 'free_kick' && event.outcome === 'direct') return { event, reason: 'Free kick', key: false, pre: 3, post: 4 }
    if ((event.type === 'tackle' || event.type === 'interception' || event.type === 'blocked') && event.side) {
        const ownGoal = event.side === 'home' ? (event.period === 1 ? 'left' : 'right') : event.period === 1 ? 'right' : 'left'
        if (nearGoal(event, ownGoal)) return { event, reason: event.type === 'blocked' ? 'Block' : 'Last-ditch defending', key: false, pre: 6, post: 2 }
    }
    if (event.type === 'shot' && event.side) {
        const recent = history.filter((item) => item.t > event.t - 12 && item.t <= event.t)
        const setPiece = recent.find((item) => (item.type === 'corner' || (item.type === 'free_kick' && item.outcome === 'indirect')) && item.side === event.side && event.t - item.t < 8)
        if (setPiece) return { event, reason: 'Set piece', key: false, pre: event.t - setPiece.t + 1.5, post: 3 }
        const turnover = recent.find((item) => (item.type === 'interception' || item.type === 'tackle') && item.side === event.side)
        if (turnover) return { event, reason: 'Counter-attack', key: false, pre: event.t - turnover.t + 2, post: 4 }
        const passes = recent.filter((item) => item.type === 'pass_completed' && item.side === event.side).length
        if (passes >= 6) return { event, reason: 'Team move', key: false, pre: 12, post: 4 }
    }
    if (event.playstyles.length && ['keeper_claim', 'blocked'].includes(event.type)) return { event, reason: 'Playstyle moment', key: false, pre: 5, post: 2 }
    return null
}

// Adds a trigger to the window list, merging overlaps so build-ups are never shown twice.
export const addWindow = (windows: HighlightWindow[], trigger: Trigger, floor: number) => {
    const start = Math.max(floor, trigger.event.t - trigger.pre)
    const end = trigger.event.t + trigger.post
    const last = windows.at(-1)
    if (last && start <= last.end + 2) {
        last.end = Math.max(last.end, end)
        last.eventIds.push(trigger.event.id)
        last.key ||= trigger.key
        if (trigger.key) last.reason = trigger.reason
        return
    }
    windows.push({ start, end, eventIds: [trigger.event.id], reason: trigger.reason, key: trigger.key })
}
