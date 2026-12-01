import type { MatchEvent, RosterEntry } from '../simulation/live/types.js'

// Traits that shape movement or stamina continuously; they have no discrete activation moments.
export const PASSIVE_PLAYSTYLES = new Set(['quick-burst', 'speedster', 'relentless-press', 'engine'])

export interface PlaystyleRow {
    playerId: string
    name: string
    playstyle: string
    passive: boolean
    opportunities: number
    activations: number
    successes: number
    moments: { clock: string; type: MatchEvent['type'] }[]
}

const SIGNIFICANT = new Set(['goal', 'save', 'penalty', 'blocked', 'keeper_claim', 'free_kick', 'corner'])

// Opportunities: situations where the trait could apply. Activations: its condition was met and it changed a calculation.
// Successes: the action it influenced ended well, as recorded by an event credited to that player.
export const playstyleReport = (usage: { playerId: string; playstyle: string; opportunities: number; activations: number }[], events: readonly MatchEvent[], roster: readonly RosterEntry[], side: 'home' | 'away') => {
    const rows = new Map<string, PlaystyleRow>()
    roster.filter((entry) => entry.side === side).forEach((entry) => entry.playstyles.forEach((playstyle) => {
        const used = usage.find((item) => item.playerId === entry.id && item.playstyle === playstyle)
        rows.set(`${entry.id}|${playstyle}`, { playerId: entry.id, name: entry.name, playstyle, passive: PASSIVE_PLAYSTYLES.has(playstyle), opportunities: used?.opportunities ?? 0, activations: used?.activations ?? 0, successes: 0, moments: [] })
    }))
    events.forEach((event) => event.playstyles.forEach((playstyle) => {
        const row = rows.get(`${event.playerId}|${playstyle}`)
        if (!row) return
        row.successes += 1
        if (SIGNIFICANT.has(event.type)) row.moments.push({ clock: event.clock, type: event.type })
    }))
    return [...rows.values()].sort((a, b) => b.moments.length - a.moments.length || b.successes - a.successes || b.activations - a.activations)
}
